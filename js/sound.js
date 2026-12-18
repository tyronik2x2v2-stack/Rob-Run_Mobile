'use strict';

// Original effects, rendered once per sound into mono PCM. One Web Audio
// voice per event even for layered effects. No downloads or audio codecs.
const soundDesign = (() => {
  const hz = 32000;
  function render(id, profile, take = 0) {
    let seed = 412 + take;
    for (const char of id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1);
    const out = new Float32Array(Math.ceil(hz * (profile ? 0.49 + profile[0] * 1.8 : id === 'boom' ? 1.9 : 0.48)));
    const tau = 2 * Math.PI;
    // Envelopes use time constants, with a separate attack for soft sounds.
    function layer(start, volume, decay, wave, attack = 0.00055) {
      const first = Math.round(start * hz);
      const n = Math.min(out.length - first, Math.ceil(8 * decay * hz));
      const release = Math.exp(-1 / (decay * hz));
      let env = volume;
      for (let i = 0; i < n; i++) {
        const t = i / hz;
        out[first + i] += wave(t) * env * Math.min(1, t / attack, (n - i) / 120);
        env *= release;
      }
    }
    function ring(start, volume, decay, f, drop = 0, sweep = 0.01) {
      layer(start, volume, decay, t => Math.sin(tau * (f * t + drop * sweep * (1 - Math.exp(-t / sweep)))));
    }
    function wash(start, volume, decay, low, high, attack) {
      const a = 1 - Math.exp(-tau * low / hz), b = 1 - Math.exp(-tau * high / hz);
      let slow = 0, fast = 0;
      layer(start, volume, decay, () => {
        fast += b * (random() - fast);
        slow += a * (fast - slow);
        return fast - slow;
      }, attack);
    }
    function clack(start, v, f) {
      wash(start, v, 0.009, 540, 9800);
      wash(start + 0.007, v * 0.62, 0.016, 200, 1900);
      for (const ratio of [1, 2.38, 4.12]) ring(start, v * 0.22 / ratio, 0.018, f * ratio);
    }
    if (profile) {
      const [length, cutoff, pitch] = profile;
      const weight = Math.min(1.6, 0.35 + length * 4);
      wash(0, 1.48, 0.0085, 800, cutoff * 4.5, 0.00018);
      wash(0.002, 2.35, length * 0.215, 120, cutoff * 0.81);
      wash(0.008, 1.55, length * 0.51, 40, 510);
      ring(0.001, 0.62, 0.022, pitch * 0.74, 760, 0.0025);
      ring(0.003, weight * 0.65, length * 0.32, 39 + pitch * 0.16, pitch, 0.012);
      clack(0.018 + length * 0.14, 0.44, pitch * 3);
      if (id === 'pulse') {
        ring(0, 0.7, 0.064, 130, 1760, 0.034);
        ring(0.019, 0.23, 0.09, 568, 1320, 0.055);
      } else if (id === 'wasp') {
        ring(0, 0.5, 0.05, 880, 2600, 0.03);
        ring(0.012, 0.18, 0.06, 420, 1800, 0.04);
      } else if (id === 'vulcan') {
        ring(0, 0.62, 0.09, 96, 900, 0.07);
        ring(0.03, 0.2, 0.07, 210, 640, 0.09);
      } else if (id === 'skif') {
        ring(0.02, 0.3, 0.05, 240, 1180, 0.06);
      }
      // Short reflections, then a diffuse dark tail.
      for (const delay of [0.038, 0.069, 0.126, 0.203]) {
        wash(delay + random() * 0.005, 0.75 * Math.exp(-delay * 8), 0.041, 145, cutoff, 0.003);
      }
      wash(0.045, 0.82, 0.08 + length * 0.4, 76, 1100, 0.027);
    } else if (['asphalt', 'stone', 'timber', 'metal', 'land'].includes(id)) {
      const wood = id === 'timber', metal = id === 'metal';
      const f = wood ? 135 : metal ? 236 : 87;
      for (const [t, v] of [[0, 1], [0.046 + random() * 0.01, 0.49]]) {
        wash(t, v * 1.4, 0.024, 38, 600, 0.004);
        ring(t, v * 0.24, wood ? 0.045 : 0.023, f, 93);
        if (metal || wood) ring(t, v * 0.065, 0.055, f * 2.67);
        if (metal) ring(t, v * 0.035, 0.064, 1387);
      }
      const grit = id === 'asphalt' ? 32 : 12;
      for (let i = 0; i < grit; i++) wash(0.081 + random() * 0.072, 0.075, 0.004, 930, 6700);
      wash(0.042, 0.126, 0.048, 500, 3560, 0.019);
      if (id === 'land') wash(0.01, 2.2, 0.067, 36, 380);
    } else if (id === 'knife' || id === 'draw' || id === 'release') {
      wash(0, 0.88, 0.061, 120, 1100, 0.047);
      wash(0.037, 0.35, 0.049, 850, 5400, 0.042);
      if (id !== 'knife') clack(0.078, 0.62, id === 'draw' ? 856 : 515);
    } else if (id === 'seat' || id === 'lock') {
      clack(0, 0.88, id === 'seat' ? 364 : 1265);
      clack(id === 'seat' ? 0.035 : 0.086, 0.89, 675);
      wash(0.003, 0.74, 0.03, 140, 3200);
    } else if (id === 'nadeboom') {
      // Низкий раскат, глубже обычного заряда.
      const n = this.hz * 0.6;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / this.hz, k = 1 - t / 0.6;
        out[i] = (Math.random() * 2 - 1) * Math.pow(k, 2.4) * Math.sin(t * 34) * 0.92 + Math.sin(t * 52) * Math.pow(k, 3) * 0.3;
      }
      return out;
    } else if (id === 'pin') {
      const n = this.hz * 0.09;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / this.hz, k = 1 - t / 0.09;
        out[i] = Math.sin(t * 2200 * Math.PI) * k * k * 0.4;
      }
      return out;
    } else if (id === 'boom' || id === 'hurt') {
      const d = id === 'boom' ? 0.33 : 0.049;
      wash(0, 2, d, 25, 690);
      wash(0, 0.88, d * 0.46, 432, 3250);
      ring(0, 0.74, d, 40, 125, 0.033);
    } else if (id === 'hit' || id === 'head') {
      wash(0, 0.8, 0.012, 1750, 7500);
      ring(0.005, 0.23, 0.028, 890, 570);
      if (id === 'head') for (const f of [1720, 2560, 4100]) ring(0.012, 0.16, 0.073, f);
    } else if (id === 'click' || id === 'empty') {
      clack(0, 0.4, id === 'click' ? 970 : 1450);
    } else {
      const f = Number(id);
      ring(0, 0.28, 0.058, f);
      ring(0, 0.09, 0.027, f * 2.01);
      wash(0, 0.08, 0.008, 600, 5200);
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.4);
    return out;
  }

  function surface(map, x, y, z) {
    if (y > 0.1) return 'metal';
    const pads = map.theme.pads || [];
    for (let i = pads.length - 1; i >= 0; i--) {
      const [cx, cz, w, d, tex] = pads[i];
      if (Math.abs(x - cx) > w / 2 || Math.abs(z - cz) > d / 2) continue;
      if (tex === 'planks') return map.id === 'sand' ? 'asphalt' : 'timber';
      return tex === 'asphalt' ? tex : 'stone';
    }
    return map.id === 'port' ? 'asphalt' : 'stone';
  }
  function spatial(dx, dz, yaw, range, blocked) {
    const d = Math.hypot(dx, dz);
    return {
      pan: (dx * Math.cos(yaw) - dz * Math.sin(yaw)) * 0.92 / Math.max(1, d),
      gain: Math.max(0, 1 - d / range) / (1 + d * 0.061) * (blocked ? 0.48 : 1),
      cutoff: (blocked ? 1340 : 15500) / (1 + d * 0.062)
    };
  }
  return { render, hz, surface, spatial };
})();

let AC, master;
function audio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      const limiter = AC.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 6;
      limiter.ratio.value = 10;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.14;
      master = AC.createGain();
      master.gain.value = SET.vol;
      limiter.connect(master);
      master.connect(AC.destination);
      AC.mix = limiter;
    } catch { AC = null; return null; }
  }
  if (AC.state === 'suspended' || AC.state === 'interrupted') AC.resume().catch(() => {});
  return AC;
}

const sfx = (() => {
  const bank = new Map(), voices = new Set();
  let step = 0;
  function play(id, volume, x, z, range = 94, rate = 1, delay = 0, take = 0) {
    if (!(SET.vol > 0) || voices.size >= 32 || (x != null && voices.size >= 24)) return;
    let space;
    if (x != null) {
      const p = camera.position, dx = x - p.x, dz = z - p.z;
      if (dx * dx + dz * dz >= range * range) return;
      const muffled = !SIM.lineOfSight(p.x, p.y, p.z, x, 1.4, z);
      space = soundDesign.spatial(dx, dz, camera.rotation.y, range, muffled);
      volume *= space.gain;
      if (volume < 0.007) return;
    }
    const ac = audio();
    if (!ac) return;
    const key = id + '/' + take;
    if (!bank.has(key)) {
      const data = soundDesign.render(id, WEAPONS[id]?.snd, take);
      const buffer = ac.createBuffer(1, data.length, soundDesign.hz);
      buffer.getChannelData(0).set(data);
      bank.set(key, buffer);
    }
    const source = ac.createBufferSource(), gain = ac.createGain();
    source.buffer = bank.get(key);
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    source.connect(gain);
    let output = gain;
    if (space) {
      const filter = ac.createBiquadFilter();
      filter.frequency.value = space.cutoff;
      output.connect(filter);
      output = filter;
      if (ac.createStereoPanner) {
        const stereo = ac.createStereoPanner();
        stereo.pan.value = space.pan;
        output.connect(stereo);
        output = stereo;
      }
    }
    output.connect(ac.mix);
    voices.add(source);
    source.onended = () => { voices.delete(source); output.disconnect(); };
    source.start(ac.currentTime + delay);
  }
  const cue = (...notes) => notes.forEach((f, i) => play(String(f), 0.28, null, null, 0, 1, i * 0.113));
  return {
    volume() { if (AC) master.gain.setTargetAtTime(SET.vol, AC.currentTime, 0.007); },
    stop() { for (const s of voices) s.stop(); voices.clear(); },
    shot(wid, x, z) {
      if (WEAPONS[wid]?.snd) play(wid, x == null ? 0.69 : 0.54, x, z, 94, rand(0.952, 1.049), 0, Math.random() < 0.5 ? 1 : 0);
    },
    step(a, local = false) {
      const type = soundDesign.surface(MAP, a.x, a.y, a.z);
      play(type, local ? 0.24 : 0.43, local ? null : a.x, a.z, 21, rand(0.91, 1.08), 0, step++ % 3);
    },
    land: () => play('land', 0.42),
    click: () => play('click', 0.16),
    knife: (x, z) => play('knife', 0.55, x, z, 14),
    empty: () => play('empty', 0.26),
    draw: () => play('draw', 0.31),
    reload: (id, w) => play(id, 0.41, null, null, 0, w.slot === 2 ? 1.15 : 0.93),
    hit: () => play('hit', 0.34), head: () => play('head', 0.49),
    hurt: () => play('hurt', 0.4), boom: () => play('boom', 0.88),
    nadeBoom: (x, z) => play('nadeboom', 0.82, x, z, 62),
    nadePin: (x, z) => play('pin', 0.3, x, z, 18),
    beep: v => play('1780', 0.45 * Math.max(0.25, v)),
    buy: () => cue(880, 1320), win: () => cue(523, 784, 988, 1175),
    lose: () => cue(392, 330, 247), start: () => cue(523, 784),
    plant: () => cue(1350, 1350, 1750), msg: () => cue(1024), cash: () => cue(1470),
    found: () => cue(784, 1047, 1319, 1568), tick: () => play('click', 0.08, null, null, 0, 1.7),
    spawn: () => play('draw', 0.1, null, null, 0, 0.7),
    reveal: tier => tier >= 3 ? cue(523, 659, 784, 1047, 1319) : tier >= 1 ? cue(659, 880, 1175) : cue(880, 1175)
  };
})();
if (typeof module !== 'undefined') module.exports = soundDesign;
