'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const SIM=require('../js/sim');
const createSms=require('../sms');
const match=new SIM.Match();
const a=match.addHuman(1,'First','t');
const b=match.addHuman(2,'Second','t');
const v=match.addHuman(3,'Other','ct');
match.tick(.05);
match.damage(v,a,41,false,'p9',true);
match.damage(v,b,110,true,'p9',true);
match.endRound('t','elim');
const board=match.board();
const stats=id=>board.find(p=>p.id===id);
assert.equal(stats(1).assists,1);
assert.equal(stats(2).hs,100);
assert.equal(stats(2).adr,59);
assert.equal(stats(2).stars,1);
match.startRound();
match.headsOnly=true;
match.damage(v,a,35,false,'p9',true);
assert.equal(v.hp,100);
match.damage(v,b,100,true,'p9',true);
assert.equal(a.assists,1);
assert.equal(v.hp,0);
console.log('Round statistics, overkill, round reset and practice OK');
async function test() {
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'bp-sms-'));
  try {
    const env={SMS_ENABLED:'true',TWILIO_ACCOUNT_SID:'ACtest',TWILIO_AUTH_TOKEN:'test',
      TWILIO_FROM:'+12025550121',SMS_WEBHOOK:'https://example.org/api/sms/inbound'};
    let time=0;
    const sent=[];
    const boot=()=>createSms(dir,env,async (_,opts)=>{sent.push(opts.body.get('Body'));return {ok:true};},()=>time);
    let service=boot();
    const send=word=>{
      const fields={AccountSid:'ACtest',To:env.TWILIO_FROM,From:'+12025550122',Body:word,MessageSid:word};
      const payload=env.SMS_WEBHOOK+Object.keys(fields).sort().map(k=>k+fields[k]).join('');
      const sign=crypto.createHmac('sha1','test').update(payload).digest('base64');
      const body=new URLSearchParams(fields).toString();
      assert.equal(service.inbound(body,'wrong'),false);
      assert(service.inbound(body,sign));
    };
    send('BPSTART');
    time=7199999;
    await service.tick();
    assert.equal(sent.length,0);
    service=boot();
    time++;
    await Promise.all([service.tick(),service.tick()]);
    assert.equal(sent.length,1);
    time+=7200000;
    await service.tick();
    assert.equal(sent.length,2);
    assert.notEqual(sent[0],sent[1]);
    send('STOP');
    time+=7200000;
    await boot().tick();
    assert.equal(sent.length,2);
    console.log('Mock SMS consent, timing, restart, rotation and STOP OK');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
