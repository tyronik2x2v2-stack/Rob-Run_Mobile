'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const SIM = require('../js/sim');

test('existing snapshot indices stay stable', () => {
  assert.deepEqual(SIM.W_IDS.slice(0, 9), ['knife', 'p9', 'grom', 'magnum', 'hornet', 'ram', 'storm', 'falcon', 'hawk']);
});

for (const map of SIM.MAP_IDS) {
  test(map + ' • inventory, snapshot and round transitions', () => {
    const m = new SIM.Match({ map, firstId: 100 });
    m.addHuman(1, 'Alpha', 'ct');
    m.addHuman(2, 'Bravo', 't');
    m.tick(0.05);
    assert.equal(m.snapshot().pl.length, 10);
    for (const id of [1, 2]) {
      const me = m.players.get(id);
      assert.equal(m.buy(id, 'pulse'), 'Не хватает денег');
      me.money = 5000;
      assert.equal(m.buy(id, 'pulse'), null);
      assert.equal(m.buy(id, 'pulse'), 'Уже есть');
      assert.equal(m.meState(id).m, 3200);
      assert.equal(m.meState(id).inv[0], 'pulse');
      const wi = m.snapshot().pl.find(row => row[0] === id)[8];
      assert.equal(SIM.W_IDS[wi], 'pulse');
    }
    m.players.get(1).alive = false;
    m.startRound();
    assert.deepEqual(m.meState(1).inv, [null, 'p9']);
    assert.deepEqual(m.meState(2).inv, ['pulse', 'grom']);
  });
  test(map + ' • four simulated minutes of 5v5', () => {
    const m = new SIM.Match({ map });
    m.fillBots();
    for (let i = 0; i < 4800; i++) {
      m.tick(0.05);
      m.events.length = 0;
      if (i % 20) continue;
      assert.equal(m.snapshot().pl.length, 10);
      for (const row of m.snapshot().pl) assert.ok(row.every(Number.isFinite));
    }
  });
}

test('both teams can purchase the new rifles with distinct snapshot IDs', () => {
  for (const team of ['ct','t']) {
    const m = new SIM.Match({map:'sand',firstId:100});
    m.addHuman(1,'Alpha',team);
    m.tick(0.05);
    const p=m.players.get(1);
    p.money=16000;
    for (const id of ['ak','awp']) {
      m.buy(1,id);
      assert.equal(p.inv[1],id);
      assert.equal(SIM.W_IDS[m.snapshot().pl.find(row=>row[0]===1)[8]],id);
    }
  }
});


test('new armory weapons can be purchased and survive the compact network snapshot', () => {
  const m = new SIM.Match({ map:'sand', firstId:100 });
  m.addHuman(1,'Arsenal','ct'); m.tick(0.05);
  const p = m.players.get(1); p.money = 16000;
  for (const id of ['viper','marksman']) {
    assert.ok(SIM.BUY_ORDER.some(([, ids]) => ids.includes(id)));
    assert.equal(m.buy(1,id), null);
    assert.equal(p.inv[1], id);
    assert.equal(SIM.WEAPONS[id].slot, 1);
    assert.equal(SIM.W_IDS[m.snapshot().pl.find(row => row[0]===1)[8]], id);
  }
  assert.equal(SIM.WEAPONS.viper.auto, true);
  assert.equal(SIM.WEAPONS.marksman.auto, false);
  assert.equal(SIM.WEAPONS.marksman.scope, true);
});

test('ranked matchmaking simulation waits for ten humans and never adds bots', () => {
  const m = new SIM.Match({ map: 'sand', firstId: 1000, noBots: true });
  for (let i = 1; i <= 9; i++) m.addHuman(i, 'Ranked' + i, 'auto');
  m.tick(0.05);
  assert.equal(m.phase, 'wait');
  assert.equal(m.snapshot().pl.length, 9);
  m.addHuman(10, 'Ranked10', 'auto');
  m.tick(0.05);
  assert.equal(m.phase, 'freeze');
  assert.equal(m.snapshot().pl.length, 10);
  assert.equal(m.list().filter(p => p.bot).length, 0);
  assert.equal(m.list('t').length, 5);
  assert.equal(m.list('ct').length, 5);
});

test('server validates aim rays and consumes authoritative ammunition', () => {
  const m = new SIM.Match({ map: 'sand', firstId: 1000, noBots: true });
  m.addHuman(1, 'Shooter', 'ct');
  m.addHuman(2, 'Target', 't');
  const shooter = m.players.get(1), target = m.players.get(2);
  m.phase = 'live';
  m.time = 1;
  shooter.x = 0; shooter.y = 0; shooter.z = 0;
  shooter.yaw = 0; shooter.pitch = 0; shooter.slot = 2;
  shooter.inv[2] = 'p9';
  shooter.ammo = { p9: { mag: 1, res: 12 } };
  shooter.lastShot = 0;
  target.x = 0; target.y = 0; target.z = -4;
  target.alive = true;
  const hp = target.hp;
  m.shot(1, { w: 'p9', rays: [{ x: 0, y: 0, z: -1 }], ya: 0, pi: 0 });
  assert.ok(target.hp < hp);
  assert.equal(shooter.ammo.p9.mag, 0);
  const afterValidShot = target.hp;
  m.shot(1, { w: 'p9', hits: [{ id: 2, head: true, n: 1 }] });
  assert.equal(target.hp, afterValidShot);
});

test('server reload refills magazine and preserves reserve ammunition', () => {
  const m = new SIM.Match({ map: 'sand', firstId: 1000, noBots: true });
  m.addHuman(1, 'Shooter', 'ct');
  const p = m.players.get(1);
  p.alive = true;
  p.inv[2] = 'p9';
  p.ammo = { p9: { mag: 2, res: 20 } };
  assert.equal(m.reload(1, 'p9'), null);
  m.tick(SIM.WEAPONS.p9.reload + 0.1);
  assert.deepEqual(p.ammo.p9, { mag: 13, res: 9 });
});

test('server clamps client movement and simulates jump height', () => {
  const m = new SIM.Match({ map: 'sand', firstId: 1000, noBots: true });
  m.addHuman(1, 'Runner', 'ct');
  const p = m.players.get(1);
  m.phase = 'live';
  p.x = 0; p.z = 0; p.y = 0; p.vy = 0; p.ground = true;
  const realNow = Date.now;
  let clock = 5000;
  Date.now = () => clock;
  p.lastInputAt = clock - 50;
  try { m.setInput(1, { x: 100, y: 0.5, z: 0, ya: 0, pi: 0, dt: 0.05 }); }
  finally { Date.now = realNow; }
  assert.ok(Math.abs(p.x) <= SIM.RULES.walk * 1.2 * 0.05 + 0.04);
  assert.ok(p.y > 0);
  assert.equal(p.ground, false);
});


test('ranked server generates its own shot spread and ignores client trajectories', () => {
  const m = new SIM.Match({ map: 'sand', firstId: 1000, noBots: true, serverShots: true });
  m.addHuman(1, 'Shooter', 'ct');
  m.addHuman(2, 'Target', 't');
  const shooter = m.players.get(1), target = m.players.get(2);
  m.phase = 'live'; m.time = 1;
  shooter.x = 0; shooter.y = 0; shooter.z = 0;
  shooter.yaw = 0; shooter.pitch = 0; shooter.aim = true; shooter.ground = true;
  shooter.slot = 2; shooter.inv[2] = 'p9'; shooter.ammo = { p9: { mag: 2, res: 12 } };
  target.x = 0; target.y = 0; target.z = -4; target.alive = true;
  const before = target.hp;
  const originalRandom = Math.random;
  Math.random = () => 0.5;
  try {
    m.shot(1, { w: 'p9', rays: [{ x: 1, y: 0, z: 0 }], hits: [{ id: 2, head: true, n: 1 }] });
  } finally {
    Math.random = originalRandom;
  }
  assert.ok(target.hp < before, 'server-generated centre ray should hit the target');
  assert.equal(shooter.ammo.p9.mag, 1, 'server consumes one round');
});

test('ranked match remains finished instead of restarting after result timer', () => {
  const m = new SIM.Match({ map: 'sand', firstId: 1000, noBots: true });
  m.addHuman(1, 'One', 't');
  m.addHuman(2, 'Two', 'ct');
  m.startMatch();
  m.forfeit('t');
  const finalScore = { ...m.score };
  m.tick(SIM.RULES.over + 0.1);
  assert.equal(m.phase, 'over');
  assert.deepEqual(m.score, finalScore);
});
