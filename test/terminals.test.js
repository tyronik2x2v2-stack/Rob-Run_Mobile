'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const SIM = require('../js/sim');

function training(map) {
  const match = new SIM.Match({ map, terminalTraining: true, teamSize: 1 });
  const t = match.addHuman(1, 'T', 't');
  const ct = match.addHuman(2, 'CT', 'ct');
  match.tick(0.05);
  match.phase = 'live';
  match.timer = 100;
  return { match, t, ct, sites: SIM.MAPS[map].sites };
}

function at(player, position) {
  player.x = position.x;
  player.z = position.z;
}

function advance(match, n) {
  for (let i = 0; i < n; ++i) match.tick(0.05);
}

test('ordinary matches keep their rules and wire snapshot', () => {
  const match = new SIM.Match({ teamSize: 1 });
  match.addHuman(1, 'T', 't');
  match.tick(0.05);
  assert.equal(match.terminal, null);
  assert.equal(match.radarJamRemaining('t'), 0);
  assert.equal(match.bomb.s, 'carried');
  assert.deepEqual(Object.keys(match.snapshot()), ['ph', 'tm', 'el', 'rd', 'sc', 'b', 'pl']);
});

for (const map of SIM.MAP_IDS) {
  test(map + ': terminal capture jams only the other squad for 12 seconds', () => {
    const { match, t, ct, sites } = training(map);
    at(t, sites.A);
    ct.x = -999; ct.z = -999;
    advance(match, 59);
    assert.equal(match.terminal.sites.A.owner, null);
    advance(match, 1);
    assert.equal(match.terminal.sites.A.owner, 't');
    assert.equal(match.radarJamRemaining('t'), 0);
    assert.ok(Math.abs(match.radarJamRemaining('ct') - 12) < 1e-8);
    advance(match, 241);
    assert.equal(match.radarJamRemaining('ct'), 0);
    assert.equal(match.events.filter(e => e.e === 'terminalCapture').length, 1);

    at(ct, sites.A); t.x = -999; t.z = -999;
    advance(match, 60);
    assert.equal(match.terminal.sites.A.owner, 'ct');
    assert.ok(match.radarJamRemaining('t') > 11);
    match.startRound();
    assert.equal(match.terminal.sites.A.owner, null);
    assert.equal(match.radarJamRemaining('t'), 0);
  });
}

test('contesting the terminal or leaving its zone clears capture progress', () => {
  const { match, t, ct, sites } = training('sand');
  at(t, sites.B);
  ct.x = -999; ct.z = -999;
  advance(match, 30);
  assert.ok(match.terminal.sites.B.progress > 1);
  at(ct, sites.B);
  advance(match, 1);
  assert.equal(match.terminal.sites.B.contested, true);
  assert.equal(match.terminal.sites.B.progress, 0);
  ct.x = -999; ct.z = -999;
  advance(match, 32);
  assert.equal(match.terminal.sites.B.owner, null);
  t.alive = false;
  match.updateTerminals(0.05);
  assert.equal(match.terminal.sites.B.progress, 0);
});
