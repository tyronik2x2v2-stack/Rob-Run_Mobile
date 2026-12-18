'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const SIM = require('../js/sim');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const core = [...read('sw.js').matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean);

function load(file, names) {
  const context = {};
  vm.runInNewContext(read(file) + '\n;this.__out={' + names.join(',') + '};', context);
  return context.__out;
}

test('offline cache lists every page script and stylesheet, and every listed file exists', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1]);
  for (const ref of refs) assert.ok(core.includes(ref), ref + ' is not cached');
  for (const file of core) assert.ok(fs.existsSync(path.join(root, file)), file + ' is missing');
  for (const file of ['js/sim.core.js', 'js/sim.match.js']) assert.ok(core.includes(file));
});

test('lobby models are valid binary glTF files and cached offline', () => {
  const { HQ_MODELS } = load('js/hq.js', ['HQ_MODELS']);
  assert.ok(HQ_MODELS.length >= 20);
  for (const name of HQ_MODELS) {
    const file = 'assets/fps/hq/' + name + '.glb';
    const data = fs.readFileSync(path.join(root, file));
    assert.equal(data.readUInt32LE(0), 0x46546C67, file);
    assert.equal(data.readUInt32LE(8), data.length, file);
    const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
    assert.ok(json.meshes[0].primitives.every(p => p.attributes.POSITION != null && p.attributes.NORMAL != null), file);
    assert.ok(core.includes(file), file + ' is not cached');
  }
  assert.match(read('assets/fps/hq/License.txt'), /CC0/);
});

test('case odds add up to 100% and every drop is a real finish', () => {
  const { cases } = load('js/cases.js', ['cases']);
  const total = cases.TIERS.reduce((sum, t) => sum + t.chance, 0);
  assert.ok(Math.abs(total - 100) < 1e-9, String(total));
  for (let tier = 0; tier < cases.TIERS.length; tier++) assert.ok(cases.DROPS.some(([, t]) => t === tier), 'tier ' + tier + ' is empty');
  const finishes = read('js/presentation.js');
  const skins = read('js/game.js');
  for (const [id] of cases.DROPS) {
    assert.match(finishes, new RegExp('\\b' + id + ': \\['), id + ' has no pattern');
    assert.match(skins, new RegExp("\\['" + id + "','[^']+',\\d+"), id + ' is not in the collection');
  }
});

test('every map has a menu thumbnail and an open quick-match room', () => {
  const rooms = read('js/rooms.js');
  const pattern = new RegExp(rooms.match(/if \(!\/(.*?)\/\.test\(code\)\)/)[1]);
  for (const id of SIM.MAP_IDS) {
    assert.ok(fs.existsSync(path.join(root, 'assets/fps/' + id + '-view.jpg')), id + ' thumbnail');
    assert.ok(pattern.test('OPEN-' + id.toUpperCase()), id + ' quick match code');
  }
});
