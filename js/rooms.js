'use strict';
// One simulation per room. PeerJS only negotiates the data channels.
function roomEngine(sim, map, code) {
  const match = new sim.Match({map, firstId: 100000});
  const members = new Map();
  let running = false, next = 1, frame = 0;
  function all(packet) {
    for (const member of members.values()) member.send(packet);
  }
  function roster() {
    all({type:'roster',map,code,running,names:[...members.values()].map(x=>x.p.name)});
  }
  function welcome(member) {
    member.send({type:'welcome',id:member.p.id,room:code,map,team:member.p.team,board:match.board()});
  }
  function join(profile, send) {
    const name = String(profile.name || '').replace(/[^а-яёa-z0-9_ -]/gi,'').trim().slice(0,16) || 'Игрок '+next;
    const p = match.addHuman(next++, name, profile.team, false);
    if (!p) { send({type:'full'}); return null; }
    const member = {p,send,lastChat:0};
    members.set(p.id,member);
    roster();
    if (running) {
      welcome(member);
      all({type:'board',l:match.board()});
      all({type:'chat',sys:true,text:name+' в игре'});
    }
    return p.id;
  }
  function leave(id) {
    const who = members.get(id);
    if (!who) return;
    members.delete(id);
    match.removePlayer(id);
    if (running) all({type:'chat',sys:true,text:who.p.name+' вышел'});
    roster();
  }
  function input(id,m) {
    const member = members.get(id);
    if (!running || !member || !m) return;
    const {p,send} = member;
    if (m.type==='in') {
      if ([m.x,m.y,m.z,m.ya,m.pi,m.dt].every(Number.isFinite)) match.setInput(id,m);
    } else if (m.type==='shot') {
      if (Array.isArray(m.hits) && m.hits.length<=4 && m.hits.every(h=>Number.isInteger(h?.id)))
        match.shot(id,m);
    } else if (m.type==='buy' && typeof m.it==='string' &&
        (Object.hasOwn(sim.WEAPONS,m.it) || Object.hasOwn(sim.GEAR,m.it))) {
      const msg = match.buy(id,m.it);
      if (msg) send({type:'buyerr',msg});
    } else if (m.type==='ping') {
      p.ping = Math.round(Math.min(9999,Math.max(0,+m.rtt||0)));
      send({type:'pong',t:m.t});
    } else if (m.type==='chat' && Date.now()-member.lastChat>700) {
      const text=String(m.text||'').replace(/\s+/g,' ').trim().slice(0,120);
      if (!text) return;
      member.lastChat=Date.now();
      all({type:'chat',team:p.team,from:p.name,text});
    }
  }
  function start() {
    if (running || !members.size) return;
    running=true;
    match.tick(.05);
    roster();
    for (const member of members.values()) welcome(member);
  }
  function tick() {
    if (!running) return;
    match.tick(.05);
    if (match.events.length) all({type:'ev',l:match.events.splice(0)});
    const snap=match.snapshot();
    for (const {p,send} of members.values())
      send({...snap,type:'s',me:match.meState(p.id)});
    if (++frame%20===0) all({type:'board',l:match.board()});
  }
  return {join,leave,input,start,tick,count:()=>members.size};
}

const directRooms = (() => {
  let current;
  const prefix='bp-651-tyronik-';
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>alphabet[n%32]).join('');
  const invitation=()=>location.href.split(/[?#]/)[0]+'#room='+$('roomCode').textContent;
  function status(s) { $('roomState').textContent=s; }
  function stop(reason='') {
    const c=current;
    current=null;
    if (c) {
      clearTimeout(c.deadline); clearInterval(c.timer); clearInterval(c.watch);
      clearTimeout(c.retry);
      c.peer?.destroy();
      if (G.ws===c.socket) { G.ws=null; if (G.running) leaveGame(); }
    }
    $('roomForm').classList.remove('hidden');
    $('waiting').classList.add('hidden');
    $('roomPause').textContent='';
    status(reason);
    if (reason) $('rooms').classList.remove('hidden');
  }
  function open() {
    $('roomNick').value=(ACC.local || ACC.token ? ACC.nick : localStorage.getItem('bp_nickname')) || 'Игрок '+random().slice(0,3);
    $('roomMap').textContent=SIM.MAPS[G.prefMap].name;
    $('rooms').classList.remove('hidden');
    status('');
  }
  function connect(mode) {
    if (current) return;
    audio();
    if (!window.Peer || !window.RTCPeerConnection) return status('Открой игру в браузере с WebRTC.');
    const code=mode==='join' ? $('inviteCode').value.toUpperCase().trim() :
      mode==='quick' ? 'OPEN-'+G.prefMap.toUpperCase() : random();
    if (!/^[A-HJ-NP-Z2-9]{8}$|^OPEN-(SAND|BAZAAR|PORT|TOWER|METRO)$/.test(code))
      return status('Проверь код комнаты.');
    const name=$('roomNick').value.trim().slice(0,16);
    if (!name) return status('Введи имя игрока.');
    localStorage.setItem('bp_nickname',name);
    const profile={name,team:G.prefTeam};
    const c=current={code,mode,live:false,host:false,last:Date.now()};
    const id=prefix+code.toLowerCase();
    $('roomMap').textContent=mode==='join'?'':SIM.MAPS[G.prefMap].name;
    $('roomForm').classList.add('hidden');
    $('waiting').classList.remove('hidden');
    $('roomCode').textContent=code;
    $('roomRoster').textContent='';
    $('beginRoom').classList.add('hidden');
    $('copyRoom').disabled=true;
    status('Устанавливаем соединение…');
    const fail=s=>{ if (current===c) stop(s); };
    c.deadline=setTimeout(()=>fail('Соединение не установлено. Проверь код и попробуй другую сеть или общий Wi-Fi.'),20000);
    const receive=m=>{
      if (current!==c || !m) return;
      c.last=Date.now();
      if (m.type==='full') return fail('Комната заполнена. Создай другую.');
      if (m.type==='roster') {
        if (!SIM.MAP_IDS.includes(m.map) || !Array.isArray(m.names)) return;
        clearTimeout(c.deadline);
        $('roomMap').textContent=SIM.MAPS[m.map].name;
        $('copyRoom').disabled=false;
        const count=m.names.length+' / 10';
        $('roomRoster').textContent=SIM.MAPS[m.map].name+' · '+count+'   —   '+m.names.join(', ');
        $('roomPause').textContent='Комната '+code+' · '+count;
        status(c.host?'Пригласи друзей или начни с ботами. Оставь игру открытой.':'Подключено. Ждём старта от ведущего.');
        $('beginRoom').classList.toggle('hidden',!c.host);
        return;
      }
      if (m.type==='welcome' && !c.live && SIM.MAP_IDS.includes(m.map)) {
        c.live=true;
        clearTimeout(c.deadline);
        $('rooms').classList.add('hidden');
        G.ws=c.socket;
        G.phase='wait';
        acceptMatch({...m,account:null,room:code});
        $('netStatus').textContent='';
      } else if (c.live) {
        if (m.type==='s') {
          if (!Array.isArray(m.pl) || m.pl.length>10 || !Array.isArray(m.b) || !m.me) return;
          const waiting=!c.first && !m.me.al;
          c.first=true;
          applySnapshot(m,m.me);
          if (waiting) { onMyDeath(); toast('Вход в бой со следующего раунда',4500); }
        } else if (m.type==='board') G.board=m.l;
        else if (m.type==='ev') handleEvents(m.l);
        else if (m.type==='chat') addChat(m.from,m.text,TEAM_COLOR[m.team],false,!!m.sys);
        else if (m.type==='buyerr') toast(m.msg);
        else if (m.type==='pong') G.rtt=Math.round(performance.now()-m.t);
      }
    };
    c.socket={readyState:1,close:()=>{if (current===c) stop();},send:data=>{
      if (current!==c) return;
      const msg=JSON.parse(data);
      if (c.host) c.engine.input(c.local,msg);
      else if (c.link?.open) c.link.send(msg);
    }};
    function host() {
      c.host=true;
      c.engine=roomEngine(SIM,G.prefMap,code);
      c.local=c.engine.join(profile,receive);
      c.timer=setInterval(()=>c.engine.tick(),50);
      c.peer.on('connection',link=>{
        let player, busy=false;
        const expire=setTimeout(()=>{if (!player) link.close();},12000);
        link.on('data',m=>{
          if (current!==c || busy || !link.open) return;
          try {
            if (!player && m?.type==='join') {
              busy=true;
              player=c.engine.join(m,packet=>{
                if (!link.open) return;
                if (packet.type==='s' && link.dataChannel?.bufferedAmount>32000) return;
                link.send(packet);
              });
              if (!player) return;
              busy=false;
              clearTimeout(expire);
              if (mode==='quick' && c.engine.count()>=2) c.engine.start();
            } else if (player) c.engine.input(player,m);
          } catch { link.close(); }
        });
        const leave=()=>{clearTimeout(expire); if (current===c && player) c.engine.leave(player); player=null;};
        link.on('close',leave);
        link.on('error',leave);
      });
    }
    function guest(peer) {
      status('Соединяемся с ведущим…');
      const link=c.link=peer.connect(id,{serialization:'json',reliable:true});
      link.on('open',()=>link.send({type:'join',...profile}));
      link.on('data',packet=>{try {receive(packet);} catch {fail('Некорректные данные комнаты. Подключись заново.');}});
      link.on('close',()=>fail('Ведущий закрыл комнату или сеть прервалась.'));
      link.on('error',()=>fail('Нет связи с ведущим. Попробуй другую сеть.'));
      c.watch=setInterval(()=>{if(c.live && Date.now()-c.last>16000) fail('Ведущий не отвечает.');},2000);
    }
    function setup(claim) {
      let peer;
      try { peer=c.peer=claim ? new Peer(id) : new Peer(); }
      catch { return fail('Браузер не поддерживает сетевой режим.'); }
      peer.on('open',()=>{
        if (current!==c || c.peer!==peer) return;
        if (c.host) {status('Комната снова доступна.');return;}
        if (c.link) return;
        if (claim) host(); else guest(peer);
      });
      peer.on('error',e=>{
        if (current!==c || c.peer!==peer) return;
        if (claim && mode==='quick' && e.type==='unavailable-id' && !c.host) {
          peer.destroy(); setup(false); return;
        }
        if (c.host && (e.type==='webrtc' || e.type==='peer-unavailable')) return;
        if (c.live && !peer.destroyed) return;
        fail(e.type==='peer-unavailable'?'Комната не найдена. Сверь код с ведущим.':'Сервис соединения недоступен. Попробуй ещё раз.');
      });
      peer.on('close',()=>{if (current===c && c.peer===peer && c.host) fail('Связь с комнатой прервалась.');});
      peer.on('disconnected',()=>{
        if (current!==c || c.peer!==peer || peer.destroyed || !c.host) return;
        status('Восстанавливаем подключение комнаты…');
        c.retry=setTimeout(()=>{
          if (current===c && peer.disconnected && !peer.destroyed) peer.reconnect();
        },2000);
      });
    }
    setup(mode!=='join');
  }
  function init() {
    $('btnNet').onclick=open;
    $('inviteCode').onkeydown=e=>{if (e.key==='Enter') connect('join');};
    $('quickRoom').onclick=()=>connect('quick');
    $('createRoom').onclick=()=>connect('create');
    $('joinRoom').onclick=()=>connect('join');
    $('beginRoom').onclick=()=>current?.engine?.start();
    $('backRoom').onclick=()=>{stop();$('rooms').classList.add('hidden');};
    $('rankedRoom').onclick=()=>{$('rooms').classList.add('hidden');startNet();};
    $('copyRoom').onclick=async()=>{
      try {
        await navigator.clipboard.writeText(isNativeApp() ? $('roomCode').textContent : invitation());
        status(isNativeApp()?'Код скопирован':'Ссылка скопирована');
      } catch { status('Передай другу код над списком игроков.'); }
    };
    const code=new URLSearchParams(location.hash.slice(1)).get('room');
    if (code) { open(); $('inviteCode').value=code.slice(0,12); }
    addEventListener('pagehide',()=>stop());
  }
  return {init};
})();
if (typeof module!=='undefined' && module.exports) module.exports=roomEngine;
