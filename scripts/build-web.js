#!/usr/bin/env node
// Собирает веб-ассеты игры в папку www/ для нативной сборки (Capacitor → iOS)
const fs = require('fs');
const path = require('path');

const root = __dirname.replace(/scripts$/, '');
const out = path.join(root, 'www');

const files = ['index.html', 'manifest.webmanifest', 'sw.js'];
const dirs = ['vendor', 'icons', 'assets', 'js'];

function copyRec(p, dest) {
  const st = fs.statSync(p);
  if (st.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const name of fs.readdirSync(p)) copyRec(path.join(p, name), path.join(dest, name));
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(p, dest);
  }
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const f of files) {
  if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(out, f));
}
for (const d of dirs) {
  if (fs.existsSync(path.join(root, d))) copyRec(path.join(root, d), path.join(out, d));
}

// version.json для автообновления (веб и нативная сборка)
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const versionInfo = {
  version: pkg.version,
  build: Number(process.env.GITHUB_RUN_NUMBER || 0) || Date.now(),
  updated: new Date().toISOString().slice(0, 10),
  notes: 'Vexorium RP 3.8: 143 модели, районы с новыми домами, промзона с мусором, пляжный клуб с танцовщицами, животные и птицы.'
};
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify(versionInfo, null, 2));
console.log(`🔖 версия ${versionInfo.version} (build ${versionInfo.build})`);

let bytes = 0;
(function walk(p) {
  for (const name of fs.readdirSync(p)) {
    const f = path.join(p, name);
    const st = fs.statSync(f);
    if (st.isDirectory()) walk(f);
    else bytes += st.size;
  }
})(out);

console.log(`✅ www/ собран: ${(bytes / 1024 / 1024).toFixed(2)} МБ`);
console.log('   Дальше: npx cap sync ios && npx cap open ios');
