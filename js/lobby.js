'use strict';
const lobby = (() => {
  const skills = {easy:[.28,.48],normal:[.5,.82],hard:[.84,.99]};
  let purchases, previousBuy, round, dealt, received, streak;
  function reset() {
    previousBuy = {};
    purchases = {};
    round = -1;
    $('timeline').replaceChildren();
    $('report').textContent = '';
    newRound(0);
  }
  function newRound(n) {
    if (round === n) return;
    round = n;
    lobby.previous = 3;
    if (Object.keys(purchases).length) previousBuy = purchases;
    purchases = {};
    dealt = received = streak = 0;
    $('repeatBuy').disabled = !Object.keys(previousBuy).length;
  }
  function event(e) {
    if (e.e === 'matchstart') reset();
    if (e.e === 'round') newRound(e.n);
    if (e.e === 'buy' && e.id === G.myId) {
      const key = WEAPONS[e.it]?.slot || (e.it === 'kit' ? 'kit' : 'armor');
      purchases[key] = e.it;
    }
    if (e.e === 'hit') {
      if (e.by === G.myId && e.id !== G.myId) dealt += e.d;
      if (e.id === G.myId) received += e.d;
    }
    if (e.e === 'kill' && e.k === G.myId && e.kt !== e.vt && ++streak >= 2) {
      $('multi').textContent = streak === 5 ? 'ЭЙС · 5' : 'СЕРИЯ × ' + streak;
      $('multi').animate([{opacity:1},{opacity:1,offset:.7},{opacity:0}],2100);
    }
    if (e.e !== 'end') return;
    const badge = document.createElement('span');
    badge.className = e.win;
    badge.textContent = ({elim:'✕',bomb:'◆',defuse:'✓',time:'◷'})[e.why] || '•';
    badge.title = TEAM_NAME[e.win] + ' · ' + ({elim:'Устранение',bomb:'Взрыв',defuse:'Обезвреживание',time:'Время'})[e.why];
    $('timeline').append(badge);
    $('report').textContent = 'Раунд ' + (round || G.round) + '  ·  Урон нанесён ' + dealt +
      '  /  получен ' + received + (e.mvp ? '  ·  ★ ' + e.mvp : '');
  }
  function swap() {
    if (!G.running || G.paused || !L.alive || lobby.editing) return;
    const n = lobby.previous;
    setSlot(n === 3 || L.inv[n-1] ? n : L.slot === 3 ? 2 : 3);
  }

  // Positions are fractions of the distance the whole button can travel.
  const ids = ['fireBtnL','fireBtn','aimBtn','jumpBtn','crouchBtn','reloadBtn','useBtn','buyBtn','swapBtn','topBtns','slots'];
  function position(el,pos) {
    if (!pos) {
      for (const k of ['left','top','right','bottom']) el.style.removeProperty(k);
      return;
    }
    Object.assign(el.style,{right:'auto',bottom:'auto',
      left:Math.max(0,innerWidth-el.offsetWidth)*pos[0]+'px',
      top:Math.max(0,innerHeight-el.offsetHeight)*pos[1]+'px'});
  }
  function layout() {
    for (const id of ids) position($(id),SET.layout?.[id]);
  }
  function edit() {
    lobby.editing = true;
    const box = document.createElement('div');
    box.className = 'overlay editor';
    box.innerHTML = '<nav>Перетащи кнопки <button>Сброс</button><button>Отмена</button><button>Готово</button></nav>';
    document.body.append(box);
    let draft = {...SET.layout};
    const list = ids.map(id=>{
      const el = $(id).cloneNode(true);
      el.removeAttribute('id');
      el.querySelectorAll('[id]').forEach(child=>child.removeAttribute('id'));
      el.classList.remove('hidden');
      if (id === 'slots') el.textContent = 'Слоты';
      if (id === 'topBtns') el.textContent = 'Счёт / чат / пауза';
      el.dataset.control = id;
      box.append(el);
      const source = $(id);
      const style = getComputedStyle(source);
      for (const key of ['width','height','borderRadius','fontSize']) el.style[key]=style[key];
      if (id === 'buyBtn') el.style.width='92px';
      if (id === 'slots' || id === 'topBtns') {
        el.style.fontSize='12px'; el.style.width='128px'; el.style.height='34px';
      }
      let start;
      el.onpointerdown = e=>{
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        start = [e.clientX-el.offsetLeft,e.clientY-el.offsetTop];
      };
      el.onpointermove = e=>{
        if (!el.hasPointerCapture(e.pointerId)) return;
        draft[id] = [clamp((e.clientX-start[0])/Math.max(1,innerWidth-el.offsetWidth),0,1),
                     clamp((e.clientY-start[1])/Math.max(1,innerHeight-el.offsetHeight),0,1)];
        position(el,draft[id]);
      };
      return el;
    });
    function render() {
      list.forEach(el=>{
        const id = el.dataset.control;
        position(el,draft[id]);
        if (!draft[id]) {
          const probe=$(id).cloneNode(false);
          probe.classList.remove('hidden');
          probe.style.cssText='visibility:hidden;position:absolute';
          probe.textContent=el.textContent;
          if (id==='useBtn'||id==='buyBtn') probe.style.width=id==='useBtn'?'64px':'92px';
          document.body.append(probe);
          const s=getComputedStyle(probe);
          el.style.left=s.left; el.style.top=s.top;
          if(id==='slots'||id==='topBtns') el.style.left=innerWidth-128-parseFloat(s.right)+'px';
          probe.remove();
        }
      });
    }
    function finish() {
      removeEventListener('resize', render);
      box.remove(); lobby.editing=false; layout();
    }
    const [clear,cancel,save] = box.querySelectorAll('nav button');
    clear.onclick=()=>{draft={};render();};
    cancel.onclick=finish;
    save.onclick=()=>{SET.layout=draft;saveSettings();finish();};
    addEventListener('resize', render);
    render();
  }
  let last=0, timeout;
  function motion(e) {
    const r=e.rotationRate;
    if (!r || ![r.alpha,r.beta,r.gamma].every(Number.isFinite)) return;
    clearTimeout(timeout);
    if (!last) $('motionStatus').textContent='Датчик активен';
    const dt=last ? clamp((e.timeStamp-last)/1000,0,.05) : 0;
    last=e.timeStamp;
    if (!G.running || G.paused || !L.alive || document.hidden ||
        document.querySelector('.overlay:not(.hidden), #chatPanel:not(.hidden)')) return;
    const angle=(screen.orientation?.angle ?? window.orientation ?? 0)*Math.PI/180;
    const gain=(SET.gyroGain || 1)*dt*Math.PI/180*(L.aim ? .45 : 1);
    const filter=x=>Math.abs(x)<.35 ? 0 : x;
    L.yaw += filter(r.alpha)*gain;
    L.pitch = clamp(L.pitch+filter(r.beta*Math.cos(angle)-r.gamma*Math.sin(angle))*gain,-1.45,1.45);
  }
  async function gyro() {
    const button=$('gyro'), status=$('motionStatus');
    removeEventListener('devicemotion',motion);
    clearTimeout(timeout); last=0; status.textContent='';
    if (!button.checked) return;
    button.disabled=true;
    try {
      if (!window.DeviceMotionEvent || !isSecureContext) throw Error();
      if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission()!=='granted') throw Error();
      addEventListener('devicemotion',motion);
      status.textContent='Ожидание датчика…';
      timeout=setTimeout(()=>{
        removeEventListener('devicemotion',motion);
        button.checked=false; status.textContent='Датчик не передаёт данные';
      },4000);
    } catch {
      button.checked=false; status.textContent='Нет доступа к датчику. Проверь HTTPS и разрешения.';
    } finally { button.disabled=false; }
  }
  async function sms() {
    const state=$('smsState');
    state.textContent='Проверяем доступность…';
    try {
      await serverReady;
      if (!apiBase()) throw Error();
      const res=await fetch(apiBase()+'/api/sms',{signal:AbortSignal.timeout(4500)});
      const {number}=await res.json();
      if (!/^\+[1-9]\d{7,14}$/.test(number)) throw Error();
      state.textContent=number+' ';
      for(const [word,label] of [['BPSTART','Подписаться'],['STOP','Отписаться']]) {
        const link=document.createElement('a');
        link.href='sms:'+number+(/iPhone|iPad/.test(navigator.userAgent)?'&':'?')+'body='+word;
        link.textContent=label; state.append(link);
      }
    } catch { state.textContent='SMS-сервис пока недоступен'; }
  }
  function init() {
    reset();
    for (const id of ['infinite','headsOnly']) {
      $(id).checked=!!SET[id];
      $(id).onchange=e=>{SET[id]=e.target.checked; saveSettings();};
    }
    $('level').value=SET.level || 'normal';
    $('level').onchange=e=>{SET.level=e.target.value;saveSettings();};
    $('gyroGain').value=SET.gyroGain || 1;
    $('gyroGain').oninput=e=>{SET.gyroGain=+e.target.value;saveSettings();};
    $('gyro').onchange=gyro;
    $('editLayout').onclick=edit;
    $('swapBtn').onclick=swap;
    $('repeatBuy').onclick=()=>{
      if (G.me?.buy) Object.values(previousBuy).forEach(buyItem);
    };
    const observer=new ResizeObserver(layout);
    ids.forEach(id=>observer.observe($(id)));
    addEventListener('resize',layout);
  }
  return {init,event,reset,newRound,swap,layout,sms,editing:false,skill:()=>skills[SET.level] || skills.normal};
})();
