'use strict';
const assert=require('node:assert/strict');
const sim=require('../js/sim');
const roomEngine=require('../js/rooms');
for (const map of sim.MAP_IDS) {
  const room=roomEngine(sim,map,'ROOM');
  const output=[];
  function player(i) {
    const inbox=output[i]=[];
    return room.join({name:'Player '+i,team:'auto'}, packet=>inbox.push(structuredClone(packet)));
  }
  const one=player(0), two=player(1);
  room.start();
  room.tick();
  assert.notEqual(one,two);
  const last=(i,type)=>output[i].filter(x=>x.type===type).at(-1);
  assert.equal(last(0,'welcome').map,map);
  assert.equal(last(1,'welcome').id,two);
  assert.deepEqual(last(0,'s').pl,last(1,'s').pl);
  assert.equal(last(1,'s').pl.length,10);
  assert.notEqual(last(0,'s').me.team,last(1,'s').me.team);
  room.input(two,{type:'chat',text:'Привет!',from:'fake'});
  assert.equal(last(0,'chat').from,'Player 1');
  room.input(one,{type:'buy',it:'vest'});
  room.tick();
  assert.equal(last(0,'s').me.ar,100);
  assert.equal(last(1,'s').me.ar,0);
  for(let i=2;i<10;i++) assert.ok(player(i));
  assert.equal(player(10),null);
  assert.equal(last(10,'full').type,'full');
  for(let i=0;i<130;i++) room.tick();
  const before=last(0,'s').pl.find(p=>p[0]===two);
  room.input(two,{type:'in',x:1,y:0,z:2,ya:1,pi:0,dt:.05});
  room.tick();
  const after=last(0,'s').pl.find(p=>p[0]===two);
  const step=Math.hypot(after[1]-before[1],after[3]-before[3]);
  const dBefore=Math.hypot(before[1]-1,before[3]-2);
  const dAfter=Math.hypot(after[1]-1,after[3]-2);
  assert.ok(after[6]&1,'player two must stay alive');
  assert.ok(step>0.1,'server must move the player toward the requested point');
  assert.ok(step<=sim.RULES.walk*1.2*0.2+0.06,'server must clamp the per-tick step');
  assert.ok(dAfter<dBefore,'movement must approach the requested point');
  room.leave(two);room.tick();
  assert.equal(room.count(),9);
  assert(!last(0,'s').pl.some(p=>p[0]===two));
  console.log(map,'OK');
}
