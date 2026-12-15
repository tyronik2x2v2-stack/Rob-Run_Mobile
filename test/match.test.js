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
