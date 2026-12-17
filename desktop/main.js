#!/usr/bin/env node
// Breach Point — настольная версия (Windows): окно Electron + локальный веб-сервер для игры.
// Игра полностью клиентская, поэтому сервер здесь только раздаёт файлы сборки www/.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.hdr': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8'
};

function findWww() {
  const candidates = [
    process.resourcesPath && path.join(process.resourcesPath, 'www'),
    path.join(__dirname, '..', 'www')
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'index.html'))) return c;
  }
  return null;
}

function createServer(root) {
  return http.createServer((req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = path.normalize(path.join(root, p.replace(/^\/+/, '')));
      if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store'
        });
        res.end(data);
      });
    } catch (e) {
      res.writeHead(400); res.end();
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let server = null;

function start() {
  const www = findWww();
  if (!www) {
    dialog.showErrorBox(
      'Breach Point',
      'Не найдена игровая сборка (папка www).\nЗапусти «npm run build:web» перед сборкой приложения.'
    );
    app.quit();
    return;
  }
  Menu.setApplicationMenu(null);
  server = createServer(www);
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port;
    const win = new BrowserWindow({
      width: 1280,
      height: 760,
      minWidth: 900,
      minHeight: 520,
      title: 'Breach Point',
      backgroundColor: '#07090d',
      autoHideMenuBar: true,
      icon: path.join(__dirname, '..', 'build', 'icon.ico'),
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false
      }
    });
    win.loadURL('http://127.0.0.1:' + port + '/');
    win.webContents.setWindowOpenHandler(({ url }) => {
      shell.openExternal(url);
      return { action: 'deny' };
    });
    win.on('closed', () => {
      if (server) server.close();
      app.quit();
    });
  });
}

app.on('window-all-closed', () => {
  if (server) server.close();
  app.quit();
});

app.whenReady().then(start);
