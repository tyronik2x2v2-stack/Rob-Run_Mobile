#!/usr/bin/env node
// Собирает build/icon.ico из готовых PNG-иконок (нужен только при сборке ПК-версии).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

async function main() {
  let pngToIco;
  try {
    pngToIco = require('png-to-ico');
  } catch (e) {
    console.log('png-to-ico не установлен — пропускаю сборку иконки (используется иконка Electron)');
    return;
  }
  const sources = ['icons/icon-256.png', 'icons/icon-512.png']
    .map((p) => path.join(root, p))
    .filter((p) => fs.existsSync(p));
  if (!sources.length) {
    console.log('Нет исходных PNG для иконки');
    process.exit(1);
  }
  const buf = await pngToIco(sources);
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), buf);
  console.log('✅ build/icon.ico создан (' + buf.length + ' байт)');
}

main().catch((e) => { console.error(e); process.exit(1); });
