// Loot Dash — онлайн-сервер: аккаунты (регистрация / вход), онлайн-матчи, чат, рейтинг
// Запуск:  npm install && node server.js      →  http://localhost:3000
//
// Переменные окружения:
//   PORT            порт (по умолчанию 3000)
//   SESSION_SECRET  секрет для подписи токенов входа (обязательно задать на хостинге)
//   OWNER_PASSWORD  пароль владельца: только с ним можно создать аккаунт «Qweeky»
//   DATABASE_URL    PostgreSQL (Neon / Render / Supabase). Без него — файл data/accounts.json
//   DATA_DIR        папка для файла аккаунтов (по умолчанию ./data)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const ROUND_MS = 150000;
const ROOM_SIZE = 16;
const OWNER_NICK = 'qweeky';
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
let SECRET = process.env.SESSION_SECRET || '';

/* ======================= Хранилище аккаунтов ======================= */
// account: { nick, key, salt, hash, created, stats: {cash, best, arrests, robs, rounds, wins} }
const store = {
  pg: null,
  mem: new Map(),
  file: path.join(DATA_DIR, 'accounts.json'),
  dirty: false,

  async init() {
    if (process.env.DATABASE_URL) {
      const { Pool } = require('pg');
      this.pg = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
        max: 4
      });
      await this.pg.query('CREATE TABLE IF NOT EXISTS ld_accounts (key TEXT PRIMARY KEY, data JSONB NOT NULL)');
      await this.pg.query('CREATE TABLE IF NOT EXISTS ld_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
      const { rows } = await this.pg.query('SELECT data FROM ld_accounts');
      rows.forEach((r) => this.mem.set(r.data.key, r.data));
      if (!SECRET) SECRET = await this.meta('session_secret', () => crypto.randomBytes(32).toString('hex'));
      console.log(`🗄  PostgreSQL: аккаунтов ${this.mem.size}`);
    } else {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      if (fs.existsSync(this.file)) {
        try { JSON.parse(fs.readFileSync(this.file, 'utf8')).forEach((a) => this.mem.set(a.key, a)); } catch (e) {}
      }
      const sf = path.join(DATA_DIR, 'secret.txt');
      if (!SECRET) {
        if (!fs.existsSync(sf)) fs.writeFileSync(sf, crypto.randomBytes(32).toString('hex'));
        SECRET = fs.readFileSync(sf, 'utf8').trim();
      }
      setInterval(() => this.flush(), 5000).unref();
      console.log(`🗄  Файл ${this.file}: аккаунтов ${this.mem.size}`);
    }
  },
  async meta(k, make) {
    const r = await this.pg.query('SELECT v FROM ld_meta WHERE k=$1', [k]);
    if (r.rows.length) return r.rows[0].v;
    const v = make();
    await this.pg.query('INSERT INTO ld_meta(k,v) VALUES($1,$2) ON CONFLICT (k) DO NOTHING', [k, v]);
    return v;
  },
  get(key) { return this.mem.get(key) || null; },
  async save(acc) {
    this.mem.set(acc.key, acc);
    if (this.pg) {
      await this.pg.query('INSERT INTO ld_accounts(key,data) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET data=$2', [acc.key, acc]);
    } else {
      this.dirty = true;
    }
  },
  flush() {
    if (!this.dirty || this.pg) return;
    this.dirty = false;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify([...this.mem.values()]));
    fs.renameSync(tmp, this.file);
  },
  top(n) {
    return [...this.mem.values()]
      .sort((a, b) => (b.stats.cash + b.stats.arrests * 300) - (a.stats.cash + a.stats.arrests * 300))
      .slice(0, n)
      .map((a) => ({ nick: a.nick, cash: a.stats.cash, arrests: a.stats.arrests, wins: a.stats.wins, owner: a.key === OWNER_NICK }));
  }
};

/* ======================= Пароли и токены ======================= */
const NICK_RE = /^[A-Za-zА-Яа-яЁё0-9_]{3,16}$/;
const nickKey = (n) => String(n || '').trim().toLowerCase();
function hashPassword(pw, salt) {
  return crypto.scryptSync(String(pw), salt, 64).toString('hex');
}
function makeToken(key) {
  const body = Buffer.from(JSON.stringify({ k: key, t: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}
function readToken(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const { k } = JSON.parse(Buffer.from(body, 'base64url').toString());
    return store.get(k);
  } catch (e) { return null; }
}
function publicAccount(a) {
  return { nick: a.nick, owner: a.key === OWNER_NICK, stats: a.stats, created: a.created };
}

// защита от перебора паролей: не больше 12 попыток в минуту с одного IP
const attempts = new Map();
function tooMany(ip) {
  const t = Date.now();
  const list = (attempts.get(ip) || []).filter((x) => t - x < 60000);
  list.push(t);
  attempts.set(ip, list);
  return list.length > 12;
}
setInterval(() => attempts.clear(), 10 * 60000).unref();

async function register(nick, password) {
  nick = String(nick || '').trim();
  if (!NICK_RE.test(nick)) return { error: 'Ник: 3–16 символов, буквы, цифры или _' };
  if (String(password || '').length < 6) return { error: 'Пароль — минимум 6 символов' };
  const key = nickKey(nick);
  if (key === OWNER_NICK) {
    if (!OWNER_PASSWORD) return { error: 'Этот ник зарезервирован' };
    if (String(password) !== OWNER_PASSWORD) return { error: 'Этот ник зарезервирован владельцем' };
  }
  if (store.get(key)) return { error: 'Такой ник уже занят' };
  if (key === OWNER_NICK) nick = 'Qweeky';
  const salt = crypto.randomBytes(16).toString('hex');
  const acc = {
    nick, key, salt, hash: hashPassword(password, salt), created: Date.now(),
    stats: { cash: 0, best: 0, arrests: 0, robs: 0, rounds: 0, wins: 0 }
  };
  await store.save(acc);
  console.log(`🆕 регистрация: ${nick}`);
  return { token: makeToken(key), account: publicAccount(acc) };
}

function login(nick, password) {
  const acc = store.get(nickKey(nick));
  if (!acc) return { error: 'Нет такого игрока — зарегистрируйся' };
  const h = hashPassword(password, acc.salt);
  if (!crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(acc.hash, 'hex'))) return { error: 'Неверный пароль' };
  return { token: makeToken(acc.key), account: publicAccount(acc) };
}

/* ======================= HTTP: API + статика ======================= */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary',
  '.md': 'text/markdown; charset=utf-8'
};
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};
function sendJson(res, code, obj) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS));
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 4096) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}

async function handleApi(req, res, urlPath) {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  try {
    if (urlPath === '/api/health') return sendJson(res, 200, { ok: true, online: players.size, rooms: rooms.size, app: 'loot-dash' });
    if (urlPath === '/api/top') return sendJson(res, 200, { top: store.top(20) });
    if (urlPath === '/api/me') {
      const acc = readToken(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      return acc ? sendJson(res, 200, { account: publicAccount(acc) }) : sendJson(res, 401, { error: 'Войди заново' });
    }
    if (req.method === 'POST' && (urlPath === '/api/register' || urlPath === '/api/login')) {
      if (tooMany(clientIp(req))) return sendJson(res, 429, { error: 'Слишком много попыток, подожди минуту' });
      const b = await readBody(req);
      const r = urlPath === '/api/register' ? await register(b.nick, b.password) : login(b.nick, b.password);
      return sendJson(res, r.error ? 400 : 200, r);
    }
    sendJson(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    sendJson(res, 500, { error: 'Ошибка сервера' });
  }
}

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); res.end(); return; }
  if (urlPath.startsWith('/api/')) { handleApi(req, res, urlPath); return; }
  if (urlPath === '/') urlPath = '/index.html';

  const clean = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(__dirname, clean);
  const rel = path.relative(__dirname, file);
  const allowed = ['index.html', 'sw.js', 'manifest.webmanifest', 'version.json'];
  const dirs = ['vendor', 'assets', 'icons', 'js'];
  const blocked = rel.startsWith('..') || rel.split(path.sep).some((p) => p.startsWith('.'));
  if (blocked || (!allowed.includes(rel) && !dirs.some((d) => rel.startsWith(d + path.sep))) ||
      !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, Object.assign({
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  }, CORS));
  fs.createReadStream(file).pipe(res);
});

/* ======================= Онлайн-матчи ======================= */
const LOOT = { bank: 900, shop1: 400, shop2: 450, atm: 200 };
const LOOT_COOLDOWN = 14000;
const players = new Map();   // ws -> player
const rooms = new Map();     // id -> room
let nextId = 1, nextRoom = 1;

function newRoom() {
  const room = { id: nextRoom++, players: new Set(), roundEndsAt: Date.now() + ROUND_MS, loot: {}, team: { cop: 0, robber: 0 } };
  rooms.set(room.id, room);
  return room;
}
function findRoom() {
  let best = null;
  for (const r of rooms.values()) if (r.players.size < ROOM_SIZE && (!best || r.players.size > best.players.size)) best = r;
  return best || newRoom();
}
function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function roomCast(room, obj, except) {
  const data = JSON.stringify(obj);
  room.players.forEach((ws) => { if (ws !== except && ws.readyState === 1) ws.send(data); });
}
function playerList(room) {
  return [...room.players].map((ws) => players.get(ws)).filter(Boolean)
    .map((p) => ({ id: p.id, name: p.name, color: p.color, role: p.role, owner: p.owner, money: p.money, arrests: p.arrests, skin: p.skin }));
}
function pickRole(room, role) {
  const list = playerList(room);
  const cops = list.filter((p) => p.role === 'cop').length, robbers = list.length - cops;
  if (role === 'cop' && cops <= robbers + 1) return 'cop';
  if (role === 'robber' && robbers <= cops + 2) return 'robber';
  return cops < Math.ceil((robbers + 1) / 3) ? 'cop' : 'robber';   // ~1 коп на 2–3 грабителя
}

async function endRound(room) {
  const list = playerList(room);
  room.team = { cop: 0, robber: 0 };
  list.forEach((p) => { room.team[p.role] += p.role === 'cop' ? p.arrests * 300 : p.money; });
  const winner = room.team.cop >= room.team.robber ? 'cop' : 'robber';
  roomCast(room, { type: 'round_end', winner, team: room.team, players: list });
  for (const ws of room.players) {
    const p = players.get(ws);
    if (!p) continue;
    const acc = store.get(p.key);
    if (acc) {
      acc.stats.rounds++;
      if (p.role === winner) acc.stats.wins++;
      acc.stats.best = Math.max(acc.stats.best, p.money);
      await store.save(acc).catch(() => {});
    }
    p.money = 0; p.arrests = 0;
  }
  room.roundEndsAt = Date.now() + ROUND_MS + 8000;
  room.loot = {};
  setTimeout(() => roomCast(room, { type: 'round_start', roundEndsAt: room.roundEndsAt, serverNow: Date.now() }), 8000);
}
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.players.size === 0) { rooms.delete(room.id); continue; }
    if (Date.now() >= room.roundEndsAt && !room.ending) {
      room.ending = true;
      endRound(room).finally(() => { room.ending = false; });
    }
  }
}, 1000).unref();

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

wss.on('connection', (ws) => {
  let me = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', async (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }

    if (m.type === 'join') {
      if (me) return;
      const acc = readToken(m.token);
      if (!acc) { send(ws, { type: 'auth_error', error: 'Войди в аккаунт заново' }); ws.close(); return; }
      // один аккаунт — одно подключение
      for (const [other, p] of players) if (p.key === acc.key) { send(other, { type: 'kicked', reason: 'Вход с другого устройства' }); other.close(); }
      const room = findRoom();
      me = {
        id: nextId++, key: acc.key, name: acc.nick, owner: acc.key === OWNER_NICK,
        color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#ef4444',
        role: 'robber', room, money: 0, arrests: 0, x: 0, z: 0, jailUntil: 0,
        skin: Math.max(0, Math.min(9, parseInt(m.skin, 10) || 0))
      };
      me.role = pickRole(room, m.role);
      players.set(ws, me);
      room.players.add(ws);
      send(ws, {
        type: 'welcome', id: me.id, role: me.role, room: room.id, account: publicAccount(acc),
        players: playerList(room), roundEndsAt: room.roundEndsAt, serverNow: Date.now(),
        loot: Object.keys(room.loot).filter((k) => room.loot[k] > Date.now())
      });
      roomCast(room, { type: 'player_join', player: playerList(room).find((p) => p.id === me.id) }, ws);
      roomCast(room, { type: 'players', players: playerList(room) });
      console.log(`🟢 ${me.name} (${me.role}) → комната ${room.id}. Онлайн: ${players.size}`);
      return;
    }
    if (!me) return;
    const room = me.room;

    if (m.type === 'chat') {
      const text = String(m.text || '').replace(/\s+/g, ' ').slice(0, 120).trim();
      if (!text) return;
      const t = Date.now();
      if (me.lastChat && t - me.lastChat < 700) return;   // антиспам
      me.lastChat = t;
      roomCast(room, { type: 'chat', from: me.name, text, color: me.color, owner: me.owner }, ws);

    } else if (m.type === 'pos') {
      const x = Math.max(-60, Math.min(60, +m.x || 0)), z = Math.max(-60, Math.min(60, +m.z || 0));
      me.x = x; me.z = z;
      roomCast(room, {
        type: 'pos', id: me.id, name: me.name, color: me.color, role: me.role, owner: me.owner, skin: me.skin,
        x, z, money: me.money, arrests: me.arrests, carry: !!m.carry, jail: Date.now() < me.jailUntil
      }, ws);

    } else if (m.type === 'act' && m.kind === 'rob' && me.role === 'robber') {
      const amount = LOOT[m.loot];
      if (!amount || (room.loot[m.loot] || 0) > Date.now()) { send(ws, { type: 'rob_denied', loot: m.loot }); return; }
      room.loot[m.loot] = Date.now() + LOOT_COOLDOWN;
      roomCast(room, { type: 'act', kind: 'rob', id: me.id, name: me.name, loot: m.loot, amount, x: me.x, z: me.z }, ws);

    } else if (m.type === 'act' && m.kind === 'deposit' && me.role === 'robber') {
      const amount = Math.max(0, Math.min(5000, Math.round(+m.amount || 0)));
      me.money += amount;
      const acc = store.get(me.key);
      if (acc) { acc.stats.cash += amount; acc.stats.robs++; store.save(acc).catch(() => {}); }
      roomCast(room, { type: 'players', players: playerList(room) });

    } else if (m.type === 'arrest' && me.role === 'cop') {
      let target = null;
      for (const ws2 of room.players) { const p = players.get(ws2); if (p && p.id === m.targetId) target = { ws: ws2, p }; }
      if (!target || target.p.role !== 'robber' || Date.now() < target.p.jailUntil) return;
      if (Math.hypot(target.p.x - me.x, target.p.z - me.z) > 6) return;   // слишком далеко
      target.p.jailUntil = Date.now() + 6000;
      me.arrests++;
      const acc = store.get(me.key);
      if (acc) { acc.stats.arrests++; store.save(acc).catch(() => {}); }
      roomCast(room, { type: 'jailed', id: target.p.id, by: me.name });
      roomCast(room, { type: 'players', players: playerList(room) });
    }
  });

  ws.on('close', () => {
    if (!me) return;
    players.delete(ws);
    me.room.players.delete(ws);
    roomCast(me.room, { type: 'player_leave', id: me.id, name: me.name });
    roomCast(me.room, { type: 'players', players: playerList(me.room) });
    console.log(`🔴 ${me.name} вышел. Онлайн: ${players.size}`);
  });
});

// отключаем «зависшие» соединения
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  });
}, 30000).unref();

store.init().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('\n🚔 LOOT DASH — онлайн-сервер');
    console.log(`   Игра:  http://localhost:${PORT}`);
    console.log(`   API:   /api/register  /api/login  /api/me  /api/top  /api/health`);
    console.log(`   Онлайн: ws://localhost:${PORT}/ws`);
    if (!OWNER_PASSWORD) console.log('   ⚠ OWNER_PASSWORD не задан — ник Qweeky зарегистрировать нельзя');
    console.log('');
  });
}).catch((e) => { console.error('Не удалось открыть хранилище:', e); process.exit(1); });

process.on('SIGTERM', () => { store.flush(); process.exit(0); });
process.on('SIGINT', () => { store.flush(); process.exit(0); });
