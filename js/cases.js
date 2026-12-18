'use strict';

// Weapon-finish cases bought with in-game credits (КР) only. The odds are shown
// on the page. A duplicate returns 60% of the finish's value in credits.
const cases = (() => {
  const TIERS = [
    { name: 'Обычное', color: '#4b8bff', chance: 70 },
    { name: 'Редкое', color: '#8a52ff', chance: 20 },
    { name: 'Особое', color: '#d63ae8', chance: 7 },
    { name: 'Тайное', color: '#ec4b4b', chance: 2.4 },
    { name: 'Реликвия ★', color: '#f0b93a', chance: 0.6 }
  ];
  const DROPS = [['tide', 0], ['orchid', 0], ['toxic', 1], ['ruby', 1], ['sunset', 2], ['solar', 2], ['aurora', 3], ['gold', 4]];
  const PRICE = 150, WIN = 48, COUNT = 56;
  let rolling = false, built = false, anim = null, last = -1;
  const skin = id => collection.skins.find(([key]) => key === id);
  function roll() {
    let r = Math.random() * 100, tier = 0;
    for (let i = TIERS.length - 1; i >= 0; i--) { if (r < TIERS[i].chance) { tier = i; break; } r -= TIERS[i].chance; }
    const pool = DROPS.filter(([, t]) => t === tier);
    return pick(pool)[0];
  }
  const tierOf = id => DROPS.find(([key]) => key === id)[1];
  function thumb(id, w = 240, h = 120) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(equipment.pattern(id).image, 0, 38, 1024, 341, 0, 0, w, h);
    return c;
  }
  function card(id, cls = 'caseItem') {
    const tier = TIERS[tierOf(id)];
    const el = document.createElement('div');
    el.className = cls;
    el.style.setProperty('--rare', tier.color);
    el.append(thumb(id));
    const name = document.createElement('b'); name.textContent = skin(id)[1];
    const sub = document.createElement('small'); sub.textContent = tier.name;
    el.append(name, sub);
    return el;
  }
  function build() {
    built = true;
    $('caseOdds').replaceChildren(...TIERS.map(t => {
      const row = document.createElement('div');
      row.style.setProperty('--rare', t.color);
      row.innerHTML = '<i></i><span>' + t.name + '</span><b>' + String(t.chance).replace('.', ',') + '%</b>';
      return row;
    }));
    $('caseContents').replaceChildren(...DROPS.map(([id]) => card(id)));
    $('caseBuy').onclick = () => open_(false);
    $('caseFree').onclick = () => open_(true);
    $('caseDone').onclick = () => { sfx.click(); $('caseResult').classList.add('hidden'); refresh(); };
    $('caseAgain').onclick = () => { $('caseResult').classList.add('hidden'); open_(false); };
  }
  function refresh() {
    $('credits').textContent = collection.credits;
    const free = collection.freeCase();
    $('caseFree').disabled = rolling || !free;
    $('caseFree').textContent = free ? 'Бесплатный кейс дня' : 'Бесплатный кейс — завтра';
    $('caseBuy').disabled = rolling || collection.credits < PRICE;
    $('caseBuy').textContent = collection.credits < PRICE ? 'Не хватает ' + (PRICE - collection.credits) + ' КР' : 'Открыть · ' + PRICE + ' КР';
    [...$('caseContents').children].forEach((el, i) => el.classList.toggle('owned', collection.owns(DROPS[i][0])));
  }
  function open() {
    if (!built) build();
    $('caseResult').classList.add('hidden');
    if (!rolling) $('caseRoll').classList.add('hidden');
    refresh();
  }
  function open_(free) {
    if (rolling) return;
    if (free ? !collection.freeCase() : !collection.spend(PRICE)) return;
    if (free) collection.useFree();
    audio(); sfx.click();
    rolling = true; refresh();
    const prize = roll();
    const strip = $('caseStrip');
    strip.replaceChildren(...Array.from({ length: COUNT }, (_, i) => card(i === WIN ? prize : roll(), 'caseItem rollItem')));
    $('caseRoll').classList.remove('hidden');
    const first = strip.children[0], step = first.offsetWidth + parseFloat(getComputedStyle(strip).columnGap || getComputedStyle(strip).gap || 0);
    const view = $('caseWindow').clientWidth;
    const target = WIN * step + first.offsetWidth * (0.5 + rand(-0.38, 0.38)) - view / 2;
    last = -1;
    anim = strip.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(' + (-target) + 'px)' }],
      { duration: 6200, easing: 'cubic-bezier(.06,.62,.1,1)', fill: 'forwards' });
    const watch = () => {
      if (!anim || anim.playState === 'finished') return;
      const m = new DOMMatrixReadOnly(getComputedStyle(strip).transform);
      const under = Math.floor((-m.m41 + view / 2) / step);
      if (under !== last) { last = under; sfx.tick?.(); }
      requestAnimationFrame(watch);
    };
    watch();
    anim.onfinish = () => { anim = null; setTimeout(() => reveal(prize), 450); };
  }
  function reveal(id) {
    rolling = false;
    const result = collection.grant(id);
    const tier = tierOf(id);
    const box = $('caseResult');
    box.style.setProperty('--rare', TIERS[tier].color);
    $('casePrize').replaceChildren(thumb(id, 640, 300));
    $('casePrizeTier').textContent = TIERS[tier].name;
    $('casePrizeName').textContent = skin(id)[1];
    $('casePrizeNote').textContent = result.dup ? 'Уже в инвентаре · возвращено ' + result.credits + ' КР' : 'Новое оформление оружия добавлено в инвентарь';
    const equip = $('caseEquip');
    equip.disabled = SET.finish === id;
    equip.textContent = SET.finish === id ? '✓ Применено' : 'Применить';
    equip.onclick = () => { collection.equip(id); equip.disabled = true; equip.textContent = '✓ Применено'; sfx.buy(); };
    $('caseRoll').classList.add('hidden');
    box.classList.remove('hidden');
    box.querySelector('.casePrizeCard').animate([{ transform: 'scale(.7) rotate(-2deg)', opacity: 0, filter: 'brightness(3)' }, { transform: 'scale(1)', opacity: 1, filter: 'brightness(1)' }], { duration: 520, easing: 'cubic-bezier(.2,1.3,.4,1)' });
    sfx.reveal?.(tier);
    refresh();
  }
  function frame() {}
  return { open, frame, TIERS, DROPS, PRICE };
})();
