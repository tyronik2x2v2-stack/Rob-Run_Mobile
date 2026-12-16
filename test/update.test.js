'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const pkg = require('../package.json');
const lock = require('../package-lock.json');
const release = require('../version.json');
const game = fs.readFileSync(require.resolve('../js/game.js'), 'utf8');
const worker = fs.readFileSync(require.resolve('../sw.js'), 'utf8');

test('app, OTA manifest and service-worker cache use the same release version', () => {
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.equal(release.version, pkg.version);
  assert.ok(game.includes("const APP_VERSION = '" + pkg.version + "';"));
  assert.ok(worker.includes("const VERSION = 'bp-v" + pkg.version + "';"));
});

test('web updater precaches the runtime and the weapon/model modules', () => {
  for (const asset of ['./index.html','./js/game.js','./js/sim.js','./js/models.js','./js/presentation.js','./version.json'])
    assert.ok(worker.includes("'" + asset + "'"), `missing service-worker asset ${asset}`);
});
