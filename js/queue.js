'use strict';

// Match search flow for the menu: search banner with a timer, a "match found"
// card that must be accepted, and a loading screen with the map. Training
// matches go through all three steps; server queues drive the banner.
const matchQueue = (() => {
  let state = 'idle', started = 0, timer = 0, steps = [], onCancel = null, deadline = 0;
  const later = (fn, ms) => { const id = setTimeout(fn, ms); steps.push(id); return id; };
  const clear = () => { steps.forEach(clearTimeout); steps = []; clearInterval(timer); timer = 0; };
  const TIPS = [
    'Купленное оружие теряется после смерти: экономь деньги в проигранных раундах.',
    'Набор сапёра сокращает разминирование с 8 до 4 секунд.',
    'Граната F-1 наносит до 118 урона в радиусе 8 метров.',
    'Стрельба на бегу сильно увеличивает разброс. Остановись перед выстрелом.',
    'Шлем спасает от смертельного выстрела в голову из пистолета.',
    'Звук шагов слышен через стены: приседай, чтобы подкрасться.',
    'После проигрыша подряд бонус за поражение растёт до $3400.'
  ];
  function clock() {
    const s = Math.floor((performance.now() - started) / 1000);
    $('mmTime').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function banner(title, sub, cancel) {
    onCancel = cancel;
    $('mmTitle').textContent = title;
    $('mmSub').textContent = sub || '';
    if ($('mmBar').classList.contains('hidden')) {
      started = performance.now();
      clearInterval(timer); timer = setInterval(clock, 250); clock();
      $('mmBar').classList.remove('hidden');
      $('menu').classList.add('searching');
    }
    $('mmCancel').classList.toggle('hidden', !cancel);
  }
  function hideBanner() { $('menu').classList.remove('searching'); $('mmBar').classList.add('hidden'); clearInterval(timer); timer = 0; onCancel = null; }
  function idle() { clear(); hideBanner(); $('mmFound').classList.add('hidden'); state = 'idle'; }

  // Training: short search, accept card, then loading.
  function solo() {
    if (state !== 'idle' || G.running) return;
    state = 'search';
    const size = clamp(Number($('teamSize')?.value || 5), 1, 5);
    banner('Поиск матча', 'Тренировка · ' + size + ' × ' + size + ' · ' + SIM.MAPS[G.prefMap].name, () => { idle(); sfx.click(); });
    later(() => found(size * 2, startSolo), rand(1300, 2600));
  }
  function found(count, start) {
    state = 'found';
    hideBanner();
    const card = $('mmFound');
    $('mmMap').src = 'assets/fps/' + G.prefMap + '-view.jpg';
    $('mmMapName').textContent = SIM.MAPS[G.prefMap].name;
    $('mmMode').textContent = $('menu').dataset.mode === 'solo' ? 'Тренировка с ботами' : 'Соревновательный';
    const dots = $('mmDots');
    dots.replaceChildren(...Array.from({ length: count }, () => document.createElement('i')));
    const accept = $('mmAccept');
    accept.disabled = false; accept.textContent = 'Принять';
    card.classList.remove('hidden');
    card.querySelector('.mmCard').animate([{ transform: 'scale(.86)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)' });
    sfx.found?.();
    deadline = performance.now() + 15000;
    const bar = $('mmLeft');
    const tick = () => {
      if (state !== 'found') return;
      const left = Math.max(0, deadline - performance.now());
      bar.style.transform = 'scaleX(' + (left / 15000) + ')';
      if (left <= 0) { idle(); toast('Матч не принят'); return; }
      requestAnimationFrame(tick);
    };
    tick();
    accept.onclick = () => {
      if (state !== 'found') return;
      state = 'accepted';
      sfx.click();
      accept.disabled = true; accept.textContent = 'Принято';
      const list = [...dots.children];
      list[0].className = 'ok';
      // the bots confirm one by one
      let delay = 0;
      list.slice(1).forEach(dot => { delay += rand(90, 420); later(() => { dot.className = 'ok'; sfx.tick?.(); }, delay); });
      later(() => { $('mmFound').classList.add('hidden'); loading(start); }, delay + 650);
    };
  }
  function loading(start) {
    state = 'loading';
    const M = SIM.MAPS[G.prefMap];
    $('mmLoadImg').style.backgroundImage = 'url(assets/fps/' + G.prefMap + '-view.jpg)';
    $('mmLoadMap').textContent = M.name;
    $('mmLoadDesc').textContent = M.desc;
    $('mmLoadTip').textContent = pick(TIPS);
    const fill = $('mmLoadBar');
    fill.style.transition = 'none'; fill.style.transform = 'scaleX(0)';
    $('mmLoad').classList.remove('hidden');
    $('mmLoad').style.opacity = 1;
    requestAnimationFrame(() => { fill.style.transition = 'transform 1.5s cubic-bezier(.3,.1,.3,1)'; fill.style.transform = 'scaleX(.82)'; });
    later(() => { try { start(); } finally { state = 'idle'; } }, 1300);
  }
  // Called when a match actually begins (any mode).
  function reveal() {
    idle();
    const L0 = $('mmLoad');
    if (L0.classList.contains('hidden')) {
      const M = MAP;
      $('mmLoadImg').style.backgroundImage = 'url(assets/fps/' + M.id + '-view.jpg)';
      $('mmLoadMap').textContent = M.name; $('mmLoadDesc').textContent = M.desc; $('mmLoadTip').textContent = pick(TIPS);
      L0.classList.remove('hidden');
    }
    $('mmLoadBar').style.transition = 'transform .35s'; $('mmLoadBar').style.transform = 'scaleX(1)';
    const team = G.me?.team || G.team;
    $('mmLoadTeam').textContent = team ? 'Твоя команда: ' + TEAM_NAME[team] : '';
    $('mmLoadTeam').style.color = TEAM_COLOR[team] || '';
    L0.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: 1500, easing: 'ease-in' })
      .onfinish = () => { L0.classList.add('hidden'); $('mmLoadTeam').textContent = ''; };
  }
  // Server-side rated queue: mirror its status in the banner.
  function queue(players, required, cancel) {
    banner('Рейтинговый поиск', players + ' / ' + required + ' игроков', cancel);
  }
  function init() {
    $('mmCancel').onclick = () => onCancel && onCancel();
    $('btnSolo').onclick = () => { sfx.click(); audio(); solo(); };
  }
  return { init, solo, idle, reveal, queue, busy: () => state !== 'idle' };
})();
