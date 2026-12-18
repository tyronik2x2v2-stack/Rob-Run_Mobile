'use strict';

// The game loads the hub before its model library is ready. WebGL is only
// needed here when a player first opens the collection.
const hub = (() => {
  let page='home', selected, model=0, yaw=0, pitch=0, holding=false;
  let gl, scene, camera, pivot, drift=0;
  const models=['falcon','storm','hawk','hornet','ram','p9','magnum'];
  const active=()=>page==='locker'||page==='shop'||page==='cases';
  const item=()=>collection.skins.find(([id])=>id===selected);
  function drag(node, rotate) {
    let x,y,pointer;
    node.onpointerdown=e=>{
      if (e.target.closest('button') || pointer!=null) return;
      pointer=e.pointerId; node.setPointerCapture(pointer);
      holding=true; x=e.clientX; y=e.clientY;
    };
    node.onpointermove=e=>{
      if(e.pointerId!==pointer)return;
      rotate((e.clientX-x)*.016,(e.clientY-y)*.016);
      x=e.clientX; y=e.clientY;
    };
    node.onlostpointercapture=e=>{if(pointer===e.pointerId){holding=false;pointer=null;}};
  }
  function init(){
    const index=Number(localStorage.getItem('bp_operator'));
    if(SHOW_LIST[index]) showcase.idx=index;
    function change(delta) {
      showcase.idx=(showcase.idx+delta+SHOW_LIST.length)%SHOW_LIST.length;
      localStorage.setItem('bp_operator',showcase.idx);
      showcase.yaw=0; buildShowcase(); sfx.click();
    }
    $('opPrev').onclick=()=>change(-1);
    $('opNext').onclick=()=>change(1);
    drag($('operatorStage'),dx=>showcase.yaw+=dx);
    drag($('preview'),(dx,dy)=>{yaw+=dx; pitch=clamp(pitch+dy,-1.5,1.5);});
    function mode(value){
      $('menu').dataset.mode=value;
      document.querySelectorAll('.queue button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===value));
      summary();
    }
    const saved=localStorage.getItem('bp_queue');
    mode(['solo','net','ranked'].includes(saved)?saved:'solo');
    document.querySelectorAll('.queue button').forEach(b=>b.onclick=()=>{
      mode(b.dataset.mode); localStorage.setItem('bp_queue',b.dataset.mode); sfx.click();
    });
    $('teamSize').addEventListener('change',summary);
    $('level').addEventListener('change',summary);
    $('homeMode').onclick=()=>{sfx.click();open('play');};
    $('ppBack').onclick=()=>{sfx.click();open('home');};
    $('ppGo').onclick=$('homeGo').onclick=go;
    $('ppServer').onclick=()=>$('menuServer').click();
    checkServer();
    document.querySelectorAll('#menu nav [data-page]').forEach(b=>b.onclick=()=>{sfx.click();open(b.dataset.page);});
    function step(delta){
      model=(model+delta+models.length)%models.length;
      inspect(); sfx.click();
    }
    $('modelPrev').onclick=()=>step(-1);
    $('modelNext').onclick=()=>step(1);
  }
  // What the lobby's "find match" button will start, by mode.
  const MODES={
    solo:{name:'Тренировка с ботами',sub:()=>$('teamSize').value+' × '+$('teamSize').value+' · '+$('level').selectedOptions[0].text},
    net:{name:'Онлайн с друзьями',sub:()=>'Быстрый матч или комната по коду'},
    ranked:{name:'Рейтинговый 5×5',sub:()=>server===true?'Выделенный сервер':'Сервер не подключён'}
  };
  let server=null;
  function summary(){
    const m=MODES[$('menu').dataset.mode]||MODES.solo;
    $('homeModeName').textContent=m.name;
    $('homeModeSub').textContent=m.sub()+' · '+SIM.MAPS[G.prefMap||'sand'].name;
    const ranked=$('menu').dataset.mode==='ranked';
    $('ppGo').textContent=$('homeGo').textContent=ranked&&server!==true?'Подключить сервер':$('menu').dataset.mode==='net'?'Играть онлайн':'Найти матч';
  }
  async function checkServer(){
    const state=$('ppRankedState'), text=$('ppServerText');
    server=null; state.className=''; state.textContent='Проверка…';
    try{
      await serverReady;
      const base=apiBase();
      if(!base) throw Error('none');
      await verifyServer(base);
      server=true; state.className='ok'; state.textContent='Сервер онлайн';
      text.textContent='Подключено: '+base.replace(/^https?:\/\//,'')+'. Нужен аккаунт этого сервера.';
    }catch(e){
      server=false; state.className='off'; state.textContent='Нет сервера';
      text.textContent=e.message==='none'
        ? 'Выделенный сервер ещё не запущен. Тренировка и «Онлайн с друзьями» работают без него. Чтобы включить рейтинг, запусти сервер (инструкция в README) и укажи его адрес.'
        : 'Сервер не отвечает: '+e.message+' Бесплатный сервер просыпается до минуты — попробуй ещё раз.';
    }
    summary();
  }
  function go(){
    sfx.click(); audio();
    const m=$('menu').dataset.mode;
    if(m==='net'){ $('btnNet').click(); return; }
    if(m==='ranked'){
      if(server!==true){ $('menuServer').click(); return; }
      open('home'); $('btnRanked').click(); return;
    }
    open('home'); $('btnSolo').click();
  }
  function open(next){
    if(next==='play'&&page==='play')next='home';
    page=next;
    document.querySelectorAll('#menu nav [data-page]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.page===page));
    $('menu').dataset.page=page;
    $('playPanel').classList.toggle('hidden',page!=='play');
    if(page==='play')checkServer();
    summary();
    $('playPage').classList.toggle('hidden',page!=='home');
    $('storePage').classList.toggle('hidden',!active() || page==='cases');
    $('casesPage').classList.toggle('hidden',page!=='cases');
    $('hqTags').classList.toggle('hidden',page!=='home');
    $('credits').textContent=collection.credits;
    if (page==='cases') { equipment.remove(pivot); pivot=null; cases.open(); return; }
    if (!active()) { equipment.remove(pivot); pivot=null; return; }
    selected=page==='locker'?SET.finish:collection.skins.find(([id,,cost])=>cost&&!collection.owns(id))?.[0] || SET.finish;
    $('skinList').scrollTop=0;
    sync();
  }
  function sync(){
    $('credits').textContent=collection.credits;
    if(!active()||page==='cases')return;
    const locker=page==='locker';
    const visible=collection.skins.filter(([id,,price])=>locker?collection.owns(id):price);
    if(!visible.some(([id])=>selected===id))selected=visible[0][0];
    $('credits').textContent=collection.credits;
    $('catalogTitle').textContent=(locker?'МОИ ОБЛИКИ':'КОЛЛЕКЦИЯ  /  01')+'   ·   '+visible.length;
    const list=$('skinList');
    list.replaceChildren();
    for(const [id,name,price] of visible){
      const b=document.createElement('button');
      b.dataset.skin=id;
      b.innerHTML='<canvas width="360" height="120"></canvas><b>'+name+'</b><small>'+
        (SET.finish===id?'✓ Выбрано':collection.owns(id)?'В наличии':price+' КР')+'</small>';
      b.querySelector('canvas').getContext('2d').drawImage(equipment.pattern(id).image,0,38,1024,341,0,0,360,120);
      b.onclick=()=>{selected=id; inspect(); sfx.click();};
      list.appendChild(b);
    }
    inspect();
  }
  function inspect(){
    const [id,name,price]=item();
    $('series').textContent=price?'Спектр':'Базовая';
    $('skinName').textContent=name;
    $('storePage').style.setProperty('--tone',equipment.tone(id));
    document.querySelectorAll('#skinList button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.skin===id));
    $('modelName').textContent=WEAPONS[models[model]].name;
    actions();
    if (!gl) {
      gl=new THREE.WebGLRenderer({alpha:true,antialias:true});
      gl.outputEncoding=THREE.sRGBEncoding;
      $('preview').appendChild(gl.domElement);
      scene=new THREE.Scene();
      camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,8); camera.position.z=3;
      const key=new THREE.DirectionalLight(0xfff4ee,1.8);
      key.position.set(-1,2,3);
      scene.add(new THREE.HemisphereLight(0xffffff,0xb3d1f7,1.6),key);
    }
    equipment.remove(pivot);
    pivot=new THREE.Group(); scene.add(pivot);
    const gun=makeGun(models[model],1,true,id);
    if(gun){gun.position.x=.5; pivot.add(gun);}
    else {
      const plane=new THREE.Mesh(new THREE.PlaneGeometry(1,.5),new THREE.MeshBasicMaterial({map:equipment.pattern(id)}));
      pivot.add(plane);
    }
    yaw=.14; pitch=-.12; drift=0;
  }
  function frame(dt){
    if(page==='cases'){cases.frame(dt);return;}
    const w=$('preview').clientWidth,h=$('preview').clientHeight;
    if(!w || !h || !pivot)return;
    const ratio=Math.min(devicePixelRatio,2);
    if(gl.domElement.width!==Math.floor(w*ratio)||gl.domElement.height!==Math.floor(h*ratio)){
      gl.setSize(w*ratio,h*ratio,false);
      const scale=Math.max(.58,.32*w/h);
      camera.right=scale; camera.left=-scale;
      camera.top=scale*h/w; camera.bottom=-camera.top;
      camera.updateProjectionMatrix();
    }
    if(!holding)drift+=dt*.75;
    pivot.rotation.set(pitch,yaw+.26*Math.sin(drift),-.10,'YXZ');
    gl.render(scene,camera);
  }
  function actions(confirm){
    const [id,,price]=item(),bar=$('trade'),owned=collection.owns(id);
    bar.replaceChildren();
    function button(label,click,primary=false){
      const b=document.createElement('button');
      b.textContent=label; b.disabled=!click; b.onclick=click;
      if(primary)b.className='gold';
      bar.appendChild(b);
    }
    const resale=Math.floor(price*.7);
    if(confirm){
      button('Отмена',()=>actions());
      button(confirm==='sell'?'Продать за '+resale+' КР?':'Купить за '+price+' КР?',()=>{
        collection.trade(id,confirm); sync();
      },true);
    } else if(owned){
      if(price)button('Продать · '+resale+' КР',()=>actions('sell'));
      if(id===SET.finish)button('✓ Выбрано',null);
      else button('Применить',()=>{collection.trade(id,'equip');sync();},true);
    } else if(item()[3]==='case')button('Только из кейса',null);
    else if(price>collection.credits)button('Не хватает '+(price-collection.credits)+' КР',null);
    else button('Купить · '+price+' КР',()=>actions('buy'),true);
  }
  return {open,init,frame,active,sync,summary,checkServer};
})();
