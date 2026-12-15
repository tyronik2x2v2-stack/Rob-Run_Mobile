// Rob Run Mobile — сервер: статика + WebSocket (роли, позиции, ограбления, чат)
// Запуск:  npm install && node server.js      →  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const ROUND_MS = 150000;

const players = new Map(); // ws -> {id, name, color, role}
let nextId = 1;
let roundEndsAt = Date.now() + ROUND_MS;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8'
};

const server = http.createServer((req, res) => {
  // Хостинги используют этот endpoint для проверки доступности сервиса.
  if (req.method === 'GET' && req.url.split('?')[0] === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, players: players.size, uptime: Math.floor(process.uptime()) }));
    return;
  }

  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); }
  catch (e) { res.writeHead(400); res.end('Bad request'); return; }
  if (urlPath === '/') urlPath = '/index.html';

  const clean = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(__dirname, clean);
  const rel = path.relative(__dirname, file);

  const allowed = ['index.html', 'README.md', 'sw.js', 'manifest.webmanifest', 'version.json', 'CHANGELOG.md'];
  const dirs = ['vendor', 'assets', 'icons', 'docs', 'js'];
  const blocked = rel.startsWith('..') ||
    rel.split(path.sep).some((p) => p.startsWith('.')) ||
    rel.startsWith('node_modules');

  if (blocked || (!allowed.includes(rel) && !dirs.some((d) => rel.startsWith(d + path.sep))) ||
      !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*'
  });
  fs.createReadStream(file).pipe(res);
});

// Публичный WebSocket endpoint используется одновременно всеми игроками.
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

function broadcast(obj, except) {
  const data = JSON.stringify(obj);
  wss.clients.forEach((c) => {
    if (c !== except && c.readyState === 1) c.send(data);
  });
}
function playerList() {
  return [...players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, role: p.role }));
}
function pickRole(role) {
  if (role === 'cop' || role === 'robber') return role;
  return Math.random() < 0.5 ? 'cop' : 'robber';
}
function byId(id) {
  for (const [ws, p] of players) if (p.id === id) return { ws, player: p };
  return null;
}

wss.on('connection', (ws) => {
  let me = null;

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }

    if (m.type === 'join') {
      if (players.size === 0) roundEndsAt = Date.now() + ROUND_MS;
      me = {
        id: nextId++,
        name: String(m.name || 'Игрок').slice(0, 14),
        color: String(m.color || '#ef4444').slice(0, 20),
        role: pickRole(m.role)
      };
      players.set(ws, me);
      ws.send(JSON.stringify({
        type: 'welcome', id: me.id, role: me.role,
        players: playerList(), roundEndsAt, serverNow: Date.now()
      }));
      broadcast({ type: 'player_join', player: me }, ws);
      broadcast({ type: 'players', players: playerList() });
      console.log(`🟢 ${me.name} (${me.role}) зашёл. Онлайн: ${players.size}`);

    } else if (!me) {
      return;

    } else if (m.type === 'chat') {
      const text = String(m.text || '').slice(0, 120).trim();
      if (!text) return;
      broadcast({ type: 'chat', from: me.name, text, color: me.color }, ws);
      console.log(`💬 ${me.name}: ${text}`);

    } else if (m.type === 'pos') {
      broadcast({
        type: 'pos', id: me.id, name: me.name, color: me.color,
        role: me.role, x: m.x, z: m.z,
        money: m.money, arrests: m.arrests, carry: m.carry, jail: m.jail
      }, ws);

    } else if (m.type === 'act') {
      broadcast({
        type: 'act', kind: m.kind, id: me.id, name: me.name,
        loot: m.loot, amount: m.amount
      }, ws);

    } else if (m.type === 'arrest') {
      const target = byId(m.targetId);
      if (!target) return;
      broadcast({ type: 'jailed', id: target.player.id, by: me.name });
      console.log(`🚔 ${me.name} арестовал ${target.player.name}`);
    }
  });

  ws.on('close', () => {
    if (me) {
      players.delete(ws);
      broadcast({ type: 'player_leave', id: me.id, name: me.name });
      broadcast({ type: 'players', players: playerList() });
      console.log(`🔴 ${me.name} вышел. Онлайн: ${players.size}`);
      if (players.size === 0) roundEndsAt = Date.now() + ROUND_MS;
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n🚔 ROB RUN MOBILE — полицейские и грабители');
  console.log(`   HTTP:  порт ${PORT} (health check: /healthz)`);
  console.log(`   WebSocket: /ws (общая публичная игра)`);
  console.log('   Одиночный режим с ботами работает и без сервера.\n');
});

function shutdown() {
  console.log('Останавливаем сервер…');
  for (const client of wss.clients) client.close(1001, 'Server restart');
  wss.close(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
