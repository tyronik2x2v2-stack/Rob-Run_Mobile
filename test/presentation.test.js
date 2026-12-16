'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const sound = require('../js/sound');
const SIM = require('../js/sim');

test('stereo follows the listener and obstruction softens remote audio', () => {
  const close = sound.spatial(3, 0, 0, 21, false);
  const far = sound.spatial(15, 0, 0, 21, false);
  const blocked = sound.spatial(3, 0, 0, 21, true);
  assert.ok(close.pan > 0 && sound.spatial(3, 0, Math.PI, 21, false).pan < 0);
  assert.ok(close.gain > far.gain && close.gain > blocked.gain);
  assert.ok(close.cutoff > blocked.cutoff);
  assert.equal(sound.spatial(21, 0, 0, 21, false).gain, 0);
  assert.equal(sound.surface(SIM.MAPS.bazaar, 0, 0, 6), 'timber');
  assert.equal(sound.surface(SIM.MAPS.sand, 0, 0, 0), 'asphalt');
  assert.equal(sound.surface(SIM.MAPS.bazaar, 0, 0, -30), 'stone');
});
test('all generated samples are finite, audible and fade out', () => {
  for (const id of [...SIM.W_IDS,'land','metal','stone','timber','asphalt','release','seat','lock','hit','head','boom','hurt']) {
    const pcm = sound.render(id, SIM.WEAPONS[id]?.snd);
    assert.ok(pcm.every(x => Math.abs(x) <= 1),id);
    assert.ok(pcm.some(x => Math.abs(x) > 0.1),id);
    assert.ok(Math.abs(pcm.at(-1)) < 0.01,id);
  }
});

test('native updater ignores partial files, retries and only restarts outside a match', async () => {
  const src = fs.readFileSync(require.resolve('../js/game.js'),'utf8');
  const updater = src.slice(src.indexOf('const APP_VERSION'), src.indexOf('/* ---------- Онлайн-сервер'));
  const version = '99.0.0', name = 'loot-dash-update-' + version + '.zip';
  const url = 'https://github.com/tyronik2x2v2-stack/Rob-Run_Mobile/releases/download/v' + version + '/' + name;
  const elements = { updateBar: {style:{setProperty(){}}, classList:{remove(){},toggle(){}},setAttribute(){}}, updateTitle:{}, updateStatus:{} };
  const G = {running:true};
  let listener, attempts = 0, next, active;
  const plugin = {
    list: async () => ({bundles:[{id:'partial',version,status:'downloading'}]}),
    addListener: async (key, fn) => { listener = fn; return {remove:async()=>{ listener = null; }}; },
    download: async input => {
      attempts++;
      assert.equal(input.url,url);
      listener({bundle:{version},percent:42});
      assert.match(elements.updateStatus.textContent,/42%/);
      if (attempts === 1) throw Error('Disconnected');
      return {id:'whole',version,status:'pending'};
    },
    next: async ({id}) => {next = id;},
    set: async ({id}) => {active = id;}
  };
  const context = vm.createContext({window:{Capacitor:{isNativePlatform:()=>true,Plugins:{CapacitorUpdater:plugin}}},
    navigator:{onLine:true}, G, $:id=>elements[id], setTimeout,clearTimeout,AbortController,
    fetch: async () => ({ok:true,json:async()=>[{tag_name:'v'+version,assets:[{name,browser_download_url:url}]}]})});
  vm.runInContext(updater,context);
  await context.checkUpdate(false);
  assert.equal(next,undefined);
  assert.match(elements.updateStatus.textContent,/повтор/);
  await context.applyUpdate();
  assert.equal(attempts,2);
  assert.equal(listener,null);
  assert.equal(next,'whole');
  await context.applyUpdate();
  assert.equal(active,undefined);
  G.running = false;
  await context.applyUpdate();
  assert.equal(active,'whole');
});
