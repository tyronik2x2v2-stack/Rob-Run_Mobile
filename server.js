// Breach Point — онлайн-сервер: аккаунты (регистрация / вход), матчи 5×5, чат, рейтинг
// Запуск:  npm install && node server.js      →  http://localhost:3000
//
// Переменные окружения:
//   PORT            порт (по умолчанию 3000)
//   SESSION_SECRET  секрет для подписи токенов входа (обязательно задать на хостинге)
//   OWNER_PASSWORD  пароль владельца: только с ним можно создать аккаунт «YT_Tyronik»
//   DATABASE_URL    PostgreSQL (Neon / Render / Supabase). Без него — файл data/accounts.json
//   DATA_DIR        папка для файла аккаунтов (по умолчанию ./data)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const OWNER_NICK = 'yt_tyronik';
const isOwnerKey = (key) => key === OWNER_NICK;
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '';
const WORKSHOP_DIR = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'workshop');
const WORKSHOP_MAX_FILE = 12 * 1024 * 1024;
const WORKSHOP_MAX_TOTAL = 64 * 1024 * 1024;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
let SECRET = process.env.SESSION_SECRET || '';

/* ======================= Хранилище аккаунтов ======================= */
// account: { nick, key, salt, hash, created, stats: {kills, deaths, heads, wins, matches, rounds, roundWins, plants, defuses} }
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
    const score = (a) => normStats(a).rating;
    return [...this.mem.values()]
      .sort((a, b) => score(b) - score(a) || b.stats.wins - a.stats.wins || b.stats.kills - a.stats.kills)
      .slice(0, n)
      .map((a) => ({ nick: a.nick, score: score(a), rating: score(a), rankedMatches: a.stats.rankedMatches, rankedWins: a.stats.rankedWins, kills: a.stats.kills, deaths: a.stats.deaths, wins: a.stats.wins, matches: a.stats.matches, owner: isOwnerKey(a.key) }));
  }
};

// статистика шутера (старые аккаунты получают недостающие поля)
const STAT_KEYS = ['kills', 'deaths', 'heads', 'wins', 'matches', 'rounds', 'roundWins', 'plants', 'defuses', 'rating', 'rankedMatches', 'rankedWins'];
function normStats(acc) {
  acc.stats = acc.stats || {};
  STAT_KEYS.forEach((k) => { if (typeof acc.stats[k] !== 'number') acc.stats[k] = 0; });
  if (acc.stats.rating === 0 && !acc.stats.rankedMatches) acc.stats.rating = 1000;
  return acc.stats;
}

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
  normStats(a);
  return { nick: a.nick, owner: isOwnerKey(a.key), stats: a.stats, created: a.created };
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
  if (key === OWNER_NICK) nick = 'YT_Tyronik';
  const salt = crypto.randomBytes(16).toString('hex');
  const acc = {
    nick, key, salt, hash: hashPassword(password, salt), created: Date.now(),
    stats: {}
  };
  normStats(acc);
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
  '.woff2': 'font/woff2', '.hdr': 'application/octet-stream', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary',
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
function readJsonLimited(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0, tooLarge = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) { tooLarge = true; chunks.length = 0; return; }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(Object.assign(new Error('Файл слишком большой'), { status: 413 }));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(Object.assign(new Error('Некорректный JSON'), { status: 400 })); }
    });
    req.on('error', () => reject(Object.assign(new Error('Ошибка загрузки'), { status: 400 })));
  });
}
function workshopItems() {
  fs.mkdirSync(WORKSHOP_DIR, { recursive: true });
  return fs.readdirSync(WORKSHOP_DIR).filter(name => /^[a-f0-9]{24}\.(?:glb|json)$/.test(name)).flatMap(name => {
    const id = name.split('.')[0], file = path.join(WORKSHOP_DIR, name);
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(WORKSHOP_DIR, id + '.meta.json'), 'utf8'));
      return [{ ...meta, id, size: fs.statSync(file).size, url: '/api/workshop/files/' + id }];
    } catch { return []; }
  }).sort((a, b) => a.created - b.created);
}
function workshopOwner(req) {
  const acc = readToken(String(req.headers.authorization || '').replace(/^Bearer /, ''));
  return !!(acc && isOwnerKey(acc.key));
}
function workshopWelcome() {
  for (const item of workshopItems().filter(entry => entry.type === 'plugin').reverse()) {
    try {
      const plugin = JSON.parse(fs.readFileSync(path.join(WORKSHOP_DIR, item.id + '.json'), 'utf8'));
      const text = plugin.settings?.welcomeMessage;
      if (typeof text === 'string' && text.trim()) return text.trim().slice(0, 120);
    } catch {}
  }
  return '';
}
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}

const sms = require('./sms')(DATA_DIR);
async function handleApi(req, res, urlPath) {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  try {
    if (urlPath === '/api/sms') return sendJson(res,200,{number:sms?.number || null});
    if (sms && req.method === 'POST' && urlPath === '/api/sms/inbound') {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 16384) return sendJson(res,413,{});
      }
      if (!sms.inbound(raw,req.headers['x-twilio-signature'])) return sendJson(res,403,{});
      res.writeHead(200,{'Content-Type':'text/xml'});
      return res.end('<Response/>');
    }
    if (urlPath === '/api/health') return sendJson(res, 200, { ok: true, serverName: 'Public', online: players.size, rooms: rooms.size, app: 'breach-point' });
    if (urlPath === '/api/workshop' && req.method === 'GET') return sendJson(res, 200, { serverName: 'Public', items: workshopItems() });
    if (urlPath.startsWith('/api/workshop/files/') && req.method === 'GET') {
      const id = urlPath.slice('/api/workshop/files/'.length);
      if (!/^[a-f0-9]{24}$/.test(id)) return sendJson(res, 404, { error: 'Файл не найден' });
      const item = workshopItems().find(entry => entry.id === id);
      if (!item) return sendJson(res, 404, { error: 'Файл не найден' });
      const ext = item.type === 'model' ? '.glb' : '.json';
      res.writeHead(200, Object.assign({
        'Content-Type': ext === '.glb' ? 'model/gltf-binary' : 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${id}${ext}"`, 'Cache-Control': 'public, max-age=300'
      }, CORS));
      return fs.createReadStream(path.join(WORKSHOP_DIR, id + ext)).pipe(res);
    }
    if (urlPath === '/api/workshop/upload' && req.method === 'POST') {
      if (!workshopOwner(req)) return sendJson(res, 403, { error: 'Загрузка доступна только владельцу YT_Tyronik' });
      const body = await readJsonLimited(req, Math.ceil(WORKSHOP_MAX_FILE * 4 / 3) + 128 * 1024);
      if (!['model', 'plugin'].includes(body.type) || typeof body.data !== 'string') return sendJson(res, 400, { error: 'Выбери GLB-модель или JSON-плагин' });
      const bytes = Buffer.from(body.data, 'base64');
      if (!bytes.length || bytes.length > WORKSHOP_MAX_FILE || bytes.toString('base64').replace(/=+$/, '') !== body.data.replace(/=+$/, ''))
        return sendJson(res, 413, { error: 'Пустой файл, неверный формат или размер больше 12 МБ' });
      let meta, ext, fileBytes = bytes;
      if (body.type === 'model') {
        if (bytes.length < 12 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2)
          return sendJson(res, 400, { error: 'Модель должна быть бинарным glTF 2.0 (.glb)' });
        ext = '.glb';
        meta = { type: 'model', name: String(body.name || '').trim().slice(0, 48) || 'Модель ' + new Date().toLocaleDateString('ru-RU'), created: Date.now() };
      } else {
        if (bytes.length > 64 * 1024) return sendJson(res, 413, { error: 'JSON-плагин не должен превышать 64 КБ' });
        let plugin;
        try { plugin = JSON.parse(bytes.toString('utf8')); } catch { return sendJson(res, 400, { error: 'Плагин должен быть корректным JSON' }); }
        if (!plugin || plugin.kind !== 'plugin' || typeof plugin.name !== 'string' || plugin.name.trim().length < 2 || plugin.name.length > 48 ||
            typeof plugin.version !== 'string' || plugin.version.length > 24 ||
            (plugin.description != null && (typeof plugin.description !== 'string' || plugin.description.length > 240)) ||
            (plugin.settings != null && (!plugin.settings || Array.isArray(plugin.settings) || typeof plugin.settings !== 'object' || Object.keys(plugin.settings).some(k => k !== 'welcomeMessage'))))
          return sendJson(res, 400, { error: 'Формат плагина: kind="plugin", name, version, description и settings с разрешёнными параметрами' });
        if (plugin.settings?.welcomeMessage != null && (typeof plugin.settings.welcomeMessage !== 'string' || plugin.settings.welcomeMessage.length > 120))
          return sendJson(res, 400, { error: 'settings.welcomeMessage: максимум 120 символов' });
        fileBytes = Buffer.from(JSON.stringify(plugin, null, 2)); ext = '.json';
        meta = { type: 'plugin', name: plugin.name.trim(), version: plugin.version, description: plugin.description || '', created: Date.now() };
      }
      const items = workshopItems();
      const used = items.reduce((n, item) => n + item.size, 0);
      if (used + fileBytes.length > WORKSHOP_MAX_TOTAL) return sendJson(res, 413, { error: 'В мастерской Public закончилось место (лимит 64 МБ)' });
      const id = crypto.randomBytes(12).toString('hex');
      fs.mkdirSync(WORKSHOP_DIR, { recursive: true });
      fs.writeFileSync(path.join(WORKSHOP_DIR, id + ext), fileBytes, { flag: 'wx' });
      fs.writeFileSync(path.join(WORKSHOP_DIR, id + '.meta.json'), JSON.stringify(meta), { flag: 'wx' });
      return sendJson(res, 201, { item: { ...meta, id, size: fileBytes.length, url: '/api/workshop/files/' + id } });
    }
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
    if (e.status) return sendJson(res, e.status, { error: e.message });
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
  const allowed = ['index.html', 'sw.js', 'manifest.webmanifest', 'version.json', 'server.json'];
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
// Матч считает сервер (js/sim.js — тот же код, что и в игре): раунды, деньги, урон, заряд, боты.
// Пустые места в командах занимают боты, поэтому играть можно даже вдвоём.
const SIM = require('./js/sim.js');
const TICK = 0.05;                 // 20 раз в секунду
const ROOM_HUMANS = 10;
const players = new Map();         // ws -> active player
const waiting = new Map();         // ws -> queued player
const queues = new Map();          // map id -> waiting sockets
const rooms = new Map();           // id -> room
let nextId = 1, nextRoom = 1;

function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function roomCast(room, obj) {
  const data = JSON.stringify(obj);
  room.sockets.forEach((ws) => { if (ws.readyState === 1) ws.send(data); });
}
function newRoom(map, ranked = false) {
  map = SIM.MAPS[map] ? map : 'sand';
  const room = { id: nextRoom++, map, ranked, sockets: new Set(), match: new SIM.Match({ firstId: 100000, map, noBots: ranked, serverShots: true }), boardT: 0 };
  rooms.set(room.id, room);
  return room;
}
function findRoom(map) {
  map = SIM.MAPS[map] ? map : 'sand';
  let best = null;
  for (const r of rooms.values()) if (!r.ranked && r.match.phase !== 'over' && r.map === map && r.sockets.size < ROOM_HUMANS && (!best || r.sockets.size > best.sockets.size)) best = r;
  return best || newRoom(map);
}

function queueStatus(map) {
  const list = queues.get(map) || [];
  const packet = JSON.stringify({ type: 'queue', state: 'searching', map, players: list.length, required: ROOM_HUMANS });
  for (const ws of list) if (ws.readyState === 1) ws.send(packet);
}
function removeFromQueue(ws) {
  const entry = waiting.get(ws);
  if (!entry) return false;
  waiting.delete(ws);
  const list = queues.get(entry.map) || [];
  const next = list.filter((item) => item !== ws);
  if (next.length) queues.set(entry.map, next); else queues.delete(entry.map);
  queueStatus(entry.map);
  return true;
}
function startRankedMatch(map) {
  const list = queues.get(map) || [];
  if (list.length < ROOM_HUMANS) return;
  const selected = list.splice(0, ROOM_HUMANS);
  if (list.length) queues.set(map, list); else queues.delete(map);
  const room = newRoom(map, true);
  const members = [];
  const rankedEntries = selected
    .map((ws) => ({ ws, entry: waiting.get(ws) }))
    .filter((item) => {
      const valid = item.entry && item.ws.readyState === 1;
      if (!valid) waiting.delete(item.ws);
      return valid;
    })
    .sort((a, b) => normStats(b.entry.acc).rating - normStats(a.entry.acc).rating);
  const snakeTeams = ['t', 'ct', 'ct', 't', 't', 'ct', 'ct', 't', 't', 'ct'];
  for (const [index, item] of rankedEntries.entries()) {
    const { ws, entry } = item;
    const id = nextId++;
    const preferredTeam = snakeTeams[index];
    const p = room.match.addHuman(id, entry.acc.nick, preferredTeam, isOwnerKey(entry.acc.key));
    if (!p) { waiting.delete(ws); send(ws, { type: 'queue', state: 'error', error: 'Не удалось распределить команду. Попробуй снова.' }); continue; }
    p.key = entry.acc.key;
    const me = { id, key: entry.acc.key, name: entry.acc.nick, room, lastChat: 0 };
    players.set(ws, me);
    waiting.delete(ws);
    room.sockets.add(ws);
    members.push({ ws, me, p, entry });
  }
  if (members.length !== ROOM_HUMANS) {
    for (const member of members) {
      players.delete(member.ws);
      room.sockets.delete(member.ws);
      send(member.ws, { type: 'queue', state: 'error', error: 'Поиск матча прерван. Попробуй снова.' });
    }
    rooms.delete(room.id);
    queueStatus(map);
    return;
  }
  room.match.startMatch();
  for (const member of members) {
    send(member.ws, {
      type: 'welcome', id: member.me.id, room: room.id, map: room.map,
      team: member.p.team, ranked: true, account: publicAccount(member.entry.acc),
      board: room.match.board()
    });
  }
  roomCast(room, { type: 'chat', sys: true, text: 'Рейтинговый матч найден. 10 игроков · без ботов.' });
  queueStatus(map);
  console.log(`🏆 рейтинговый матч #${room.id} «${map}»: 10 игроков`);
  if ((queues.get(map) || []).length >= ROOM_HUMANS) startRankedMatch(map);
}
function joinRankedQueue(ws, acc, map) {
  map = SIM.MAPS[map] ? map : 'sand';
  if (waiting.has(ws) || players.has(ws)) return;
  const list = queues.get(map) || [];
  if (list.some((other) => waiting.get(other)?.acc.key === acc.key)) {
    send(ws, { type: 'queue', state: 'error', error: 'Этот аккаунт уже ищет матч.' });
    return;
  }
  const entry = { acc, map, joinedAt: Date.now() };
  waiting.set(ws, entry);
  list.push(ws);
  queues.set(map, list);
  queueStatus(map);
  startRankedMatch(map);
}
function bumpStats(key, fn) {
  const acc = store.get(key);
  if (!acc) return;
  normStats(acc);
  fn(acc.stats);
  store.save(acc).catch(() => {});
}
function handleEvents(room, evs) {
  const m = room.match;
  for (const e of evs) {
    if (e.e === 'kill') {
      const k = m.players.get(e.k), v = m.players.get(e.v);
      if (k && k.key && e.k !== e.v && e.kt !== e.vt) bumpStats(k.key, (st) => { st.kills++; if (e.h) st.heads++; });
      if (v && v.key) bumpStats(v.key, (st) => { st.deaths++; });
    } else if (e.e === 'end') {
      for (const p of m.players.values()) if (p.key) bumpStats(p.key, (st) => { st.rounds++; if (p.team === e.win) st.roundWins++; });
    } else if (e.e === 'match') {
      for (const p of m.players.values()) if (p.key) bumpStats(p.key, (st) => { st.matches++; if (p.team === e.win) st.wins++; });
      if (room.ranked) {
        const humans = [...m.players.values()].filter((p) => p.key && !p.bot);
        const t = humans.filter((p) => p.team === 't'), ct = humans.filter((p) => p.team === 'ct');
        const average = (team) => team.length ? team.reduce((sum, p) => sum + normStats(store.get(p.key)).rating, 0) / team.length : 1000;
        const rt = average(t), rct = average(ct);
        const expectedT = 1 / (1 + Math.pow(10, (rct - rt) / 400));
        const actualT = e.win === 't' ? 1 : 0;
        const deltaT = Math.round(32 * (actualT - expectedT));
        for (const p of humans) {
          const change = p.team === 't' ? deltaT : -deltaT;
          bumpStats(p.key, (st) => { st.rating = Math.max(100, st.rating + change); st.rankedMatches++; if (p.team === e.win) st.rankedWins++; });
        }
      }
    } else if (e.e === 'plant' || e.e === 'defused') {
      const p = m.players.get(e.id);
      if (p && p.key) bumpStats(p.key, (st) => { if (e.e === 'plant') st.plants++; else st.defuses++; });
    }
  }
}
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.sockets.size === 0) { rooms.delete(room.id); continue; }
    const m = room.match;
    m.tick(TICK);
    const evs = m.events.splice(0);
    if (evs.length) { handleEvents(room, evs); roomCast(room, { type: 'ev', l: evs }); }
    const snap = m.snapshot();
    room.sockets.forEach((ws) => {
      const p = players.get(ws);
      if (p) send(ws, Object.assign({ type: 's', me: m.meState(p.id) }, snap));
    });
    room.boardT -= TICK;
    if (room.boardT <= 0) { room.boardT = 1; roomCast(room, { type: 'board', l: m.board() }); }
  }
}, TICK * 1000).unref();

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

wss.on('connection', (ws) => {
  let me = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }

    if (m.type === 'join') {
      if (me || waiting.has(ws)) return;
      const acc = readToken(m.token);
      if (!acc) { send(ws, { type: 'auth_error', error: 'Войди в аккаунт заново' }); ws.close(); return; }
      // один аккаунт — одно подключение
      for (const [other, p] of players) if (p.key === acc.key) { send(other, { type: 'kicked', reason: 'Вход с другого устройства' }); other.close(); }
      for (const [other, entry] of waiting) if (entry.acc.key === acc.key) { removeFromQueue(other); other.close(); }
      if (m.mode === 'ranked') { joinRankedQueue(ws, acc, String(m.map || '')); return; }
      let room = findRoom(String(m.map || ''));
      const id = nextId++;
      let p = room.match.addHuman(id, acc.nick, m.team, isOwnerKey(acc.key));
      if (!p) { room = newRoom(room.map); p = room.match.addHuman(id, acc.nick, m.team, isOwnerKey(acc.key)); }
      p.key = acc.key;
      me = { id, key: acc.key, name: acc.nick, room, lastChat: 0 };
      players.set(ws, me);
      room.sockets.add(ws);
      normStats(acc);
      send(ws, { type: 'welcome', id, room: room.id, map: room.map, team: p.team, account: publicAccount(acc), board: room.match.board() });
      roomCast(room, { type: 'chat', sys: true, text: '🟢 ' + acc.nick + ' в игре (' + (p.team === 't' ? 'налётчики' : 'спецназ') + ')' });
      const welcome = workshopWelcome();
      if (welcome) roomCast(room, { type: 'chat', sys: true, text: welcome });
      console.log(`🟢 ${me.name} → комната ${room.id} «${room.map}» (${p.team}). Онлайн: ${players.size}`);
      return;
    }
    if (m.type === 'cancel_queue') {
      if (removeFromQueue(ws)) send(ws, { type: 'queue', state: 'cancelled' });
      return;
    }
    if (!me) return;
    const room = me.room, match = room.match;

    if (m.type === 'in') match.setInput(me.id, m);
    else if (m.type === 'shot') match.shot(me.id, m);
    else if (m.type === 'buy') {
      const err = match.buy(me.id, String(m.it || ''));
      if (err) send(ws, { type: 'buyerr', msg: err });
    } else if (m.type === 'reload') {
      const wid = String(m.w || '');
      const err = match.reload(me.id, wid);
      if (err) send(ws, { type: 'buyerr', msg: err });
      else send(ws, { type: 'reload', w: wid, duration: SIM.WEAPONS[wid].reload });
    } else if (m.type === 'ping') {
      const p = match.players.get(me.id);
      if (p && m.rtt) p.ping = Math.max(0, Math.min(999, m.rtt | 0));
      send(ws, { type: 'pong', t: m.t });
    } else if (m.type === 'chat') {
      const text = String(m.text || '').replace(/\s+/g, ' ').slice(0, 120).trim();
      if (!text) return;
      const t = Date.now();
      if (t - me.lastChat < 700) return;   // антиспам
      me.lastChat = t;
      const p = match.players.get(me.id);
      const msg = { type: 'chat', from: me.name, text, team: p ? p.team : '', owner: isOwnerKey(me.key), teamOnly: !!m.teamOnly };
      if (m.teamOnly && p) {
        const data = JSON.stringify(msg);
        room.sockets.forEach((w2) => { const q = players.get(w2); const qp = q && match.players.get(q.id); if (qp && qp.team === p.team && w2.readyState === 1) w2.send(data); });
      } else roomCast(room, msg);
    }
  });

  ws.on('close', () => {
    if (waiting.has(ws)) removeFromQueue(ws);
    if (!me) return;
    players.delete(ws);
    me.room.sockets.delete(ws);
    me.room.match.removePlayer(me.id);
    if (me.room.ranked && me.room.match.phase !== 'over') {
      const humansT = me.room.match.list('t').filter((p) => p.key && !p.bot).length;
      const humansCT = me.room.match.list('ct').filter((p) => p.key && !p.bot).length;
      if (humansT < 5) me.room.match.forfeit('ct');
      else if (humansCT < 5) me.room.match.forfeit('t');
    }
    roomCast(me.room, { type: 'chat', sys: true, text: '🔴 ' + me.name + ' вышел' });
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
  server.listen(PORT, process.env.BP_BIND || '0.0.0.0', () => {
    if (sms) setInterval(()=>sms.tick().catch(()=>console.error('SMS storage failure')),30000).unref();
    console.log('\n🎯 BREACH POINT — онлайн-сервер');
    console.log(`   Игра:  http://localhost:${PORT}`);
    console.log(`   API:   /api/register  /api/login  /api/me  /api/top  /api/health`);
    console.log(`   Онлайн: ws://localhost:${PORT}/ws`);
    if (!OWNER_PASSWORD) console.log('   ⚠ OWNER_PASSWORD не задан — ник YT_Tyronik зарегистрировать нельзя');
    console.log('');
  });
}).catch((e) => { console.error('Не удалось открыть хранилище:', e); process.exit(1); });

process.on('SIGTERM', () => { store.flush(); process.exit(0); });
process.on('SIGINT', () => { store.flush(); process.exit(0); });
