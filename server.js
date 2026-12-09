// Rob Run Mobile — сервер: статика + WebSocket (чат и позиции игроков)
// Запуск:  npm install && node server.js
// Открыть: http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const players = new Map(); // ws -> {id, name, color}
let nextId = 1;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8' };

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  // защита: только файлы игры, без node_modules/.git и выхода из папки
  const clean = path.normalize(urlPath).replace(/^(\.\.[\/\\])+/, '');
  const file = path.join(__dirname, clean);
  const rel = path.relative(__dirname, file);
  const allowed = ['index.html', 'README.md', 'sw.js', 'manifest.webmanifest'];
  const blocked = rel.startsWith('..') || rel.split(path.sep).some(p => p.startsWith('.')) || rel.startsWith('node_modules');
  const dirs = ['vendor', 'assets', 'icons', 'docs'];
  if (blocked || (!allowed.includes(rel) && !dirs.some(d => rel.startsWith(d + path.sep))) ||
      !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws' });

function broadcast(obj, except) {
  const data = JSON.stringify(obj);
  wss.clients.forEach(c => { if (c !== except && c.readyState === 1) c.send(data); });
}
function playerList() {
  return [...players.values()].map(p => ({ id: p.id, name: p.name, color: p.color }));
}

wss.on('connection', ws => {
  let me = null;
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.type === 'join') {
      me = { id: nextId++, name: String(m.name || 'Игрок').slice(0, 14), color: String(m.color || '#3b82f6') };
      players.set(ws, me);
      ws.send(JSON.stringify({ type: 'welcome', id: me.id, players: playerList() }));
      broadcast({ type: 'player_join', player: me }, ws);
      broadcast({ type: 'players', players: playerList() });
      console.log(`🟢 ${me.name} (#${me.id}) зашёл. Онлайн: ${players.size}`);
    } else if (m.type === 'chat' && me) {
      const text = String(m.text || '').slice(0, 120).trim();
      if (!text) return;
      broadcast({ type: 'chat', from: me.name, text, color: me.color }, ws);
      console.log(`💬 ${me.name}: ${text}`);
    } else if (m.type === 'pos' && me) {
      broadcast({ type: 'pos', id: me.id, name: me.name, color: me.color, x: m.x, y: m.y, lane: m.lane, sliding: m.sliding, speed: m.speed, score: m.score }, ws);
    }
  });
  ws.on('close', () => {
    if (me) {
      players.delete(ws);
      broadcast({ type: 'player_leave', id: me.id, name: me.name });
      broadcast({ type: 'players', players: playerList() });
      console.log(`🔴 ${me.name} вышел. Онлайн: ${players.size}`);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🏃 ROB RUN MOBILE`);
  console.log(`   Игра:  http://localhost:${PORT}`);
  console.log(`   Сеть:  ws://localhost:${PORT}/ws  (чат + игроки)`);
  console.log(`   Одиночный режим работает и без сервера.\n`);
});
