// Run with Node 22+ after npm ci. Never register accounts on a live service.
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'bp-'));
const port = 33000 + Math.floor(Math.random()*10000);
const base = 'http://127.0.0.1:' + port;
const sockets = [];
async function player(nick) {
  const response = await fetch(base+'/api/register', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({nick,password:'LocalTest123'})
  });
  const {token,error} = await response.json();
  assert.ok(token,error);
  const ws = new WebSocket(base.replace('http:', 'ws:')+'/ws');
  sockets.push(ws);
  return new Promise((resolve,reject)=>{
    let room;
    const timer = setTimeout(()=>reject(Error('No match snapshot')),5000);
    ws.onerror = reject;
    ws.onopen = ()=>ws.send(JSON.stringify({type:'join',token}));
    ws.onmessage = ({data})=>{
      const msg = JSON.parse(data);
      if (msg.type==='welcome') room=msg.room;
      if (msg.type==='s' && msg.me && room!=null) {
        clearTimeout(timer);
        resolve(room);
      }
    };
  });
}
async function test() {
  const server=spawn(process.execPath,['server.js'],{
    env:{BP_BIND:'127.0.0.1',PORT:String(port),DATA_DIR:dir,PATH:process.env.PATH,NODE_PATH:process.env.NODE_PATH},
    stdio:['ignore','pipe','inherit']
  });
  const exited=once(server,'exit');
  try {
    for(let i=0;i<50;i++){
      if(server.exitCode!=null) throw Error('Server exited');
      if(await fetch(base+'/api/health').then(r=>r.ok).catch(()=>false)) break;
      await new Promise(r=>setTimeout(r,100));
    }
    const [a,b]=await Promise.all(['PilotOne','PilotTwo'].map(player));
    assert.equal(a,b);
    const h=await (await fetch(base+'/api/health')).json();
    assert.equal(h.app,'breach-point');
    assert.equal(h.online,2);
    assert.equal(h.rooms,1);
    console.log('OK: two clients receiving match state in room',a);
  } finally {
    sockets.forEach(ws=>ws.close());
    server.kill();
    await exited;
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
test().catch(e=>{console.error(e);process.exitCode=1;});
