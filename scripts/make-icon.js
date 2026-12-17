#!/usr/bin/env node
// Собирает build/icon.ico из готовой PNG-иконки (нужен только при сборке ПК-версии).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

async function main() {
  let png2icons;
  try {
    png2icons = require('png2icons');
  } catch (e) {
    console.log('png2icons не установлен — пропускаю сборку иконки (используется иконка Electron)');
    return;
  }
  const sources = ['icons/icon-512.png', 'icons/icon-256.png', 'icons/icon-192.png']
    .map((p) => path.join(root, p))
    .filter((p) => fs.existsSync(p));
  if (!sources.length) {
    console.log('Нет исходных PNG для иконки');
    process.exit(1);
  }
  const ico = png2icons.createICO(fs.readFileSync(sources[0]), png2icons.BILINEAR, 0, true, false);
  if (!ico) {
    console.error('Не удалось собрать иконку');
    process.exit(1);
  }
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), ico);
  console.log('✅ build/icon.ico создан (' + ico.length + ' байт)');
}

main().catch((e) => { console.error(e); process.exit(1); });
