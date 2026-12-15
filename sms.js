'use strict';
// Single persistent process. No imports of player profiles or address books.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const interval = 7200000;
const texts = [
  'Breach Point: время для 5×5! Выбери карту и заходи. Отмена: STOP',
  'Breach Point: как насчёт раунда на Базаре? Отмена: STOP',
  'Breach Point: проверь свой рекорд в тренировке! Отмена: STOP'
];
module.exports = function createSms(dir, env=process.env, request=fetch, now=Date.now) {
  const {TWILIO_ACCOUNT_SID:sid, TWILIO_AUTH_TOKEN:key, TWILIO_FROM:number, SMS_WEBHOOK:url}=env;
  if (env.SMS_ENABLED !== 'true' || !sid || !key || !/^\+[1-9]\d{7,14}$/.test(number)
      || !/^https:\/\/[^/]+\/api\/sms\/inbound$/.test(url)) return null;
  const file=path.join(dir,'sms.json');
  fs.mkdirSync(dir,{recursive:true});
  const subs=new Map(fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[]);
  function save() {
    fs.writeFileSync(file+'.tmp',JSON.stringify([...subs]),{mode:0o600});
    fs.renameSync(file+'.tmp',file);
  }
  function inbound(raw,signature) {
    const params=new URLSearchParams(raw);
    const fields=Object.fromEntries(params);
    if (Object.keys(fields).length!==params.size) return false;
    const payload=url+Object.keys(fields).sort().map(k=>k+fields[k]).join('');
    const expected=crypto.createHmac('sha1',key).update(payload).digest();
    const actual=Buffer.from(signature || '','base64');
    if (expected.length!==actual.length || !crypto.timingSafeEqual(expected,actual)) return false;
    const {From:phone,To,Body,AccountSid,MessageSid}=fields;
    if (AccountSid!==sid || To!==number || !/^\+[1-9]\d{7,14}$/.test(phone) || !MessageSid) return false;
    const word=(fields.OptOutType || Body || '').trim().toUpperCase();
    if (['STOP','STOPALL','UNSUBSCRIBE','CANCEL','END','QUIT','СТОП'].includes(word)) {
      subs.delete(phone);
      save();
    } else if (word==='BPSTART' && !subs.has(phone)) {
      subs.set(phone,{since:now(),next:now()+interval,index:0,consent:MessageSid});
      save();
    }
    return true;
  }
  let busy=false;
  async function tick() {
    if (busy) return;
    busy=true;
    try {
      for (const [phone,state] of subs) {
        if (state.next>now()) continue;
        const Body=texts[state.index++ % texts.length];
        state.next=now()+interval;
        save(); // Never replay missed messages or retry ambiguous sends.
        try {
          const response=await request('https://api.twilio.com/2010-04-01/Accounts/'+sid+'/Messages.json',{
            method:'POST',headers:{Authorization:'Basic '+Buffer.from(sid+':'+key).toString('base64')},
            body:new URLSearchParams({To:phone,From:number,Body}),
            signal:AbortSignal.timeout(10000)
          });
          if (!response.ok) {
            const error=await response.json();
            if (error.code===21610 && subs.get(phone)===state) { subs.delete(phone); save(); }
            console.warn('SMS provider error',response.status,error.code);
          }
        } catch { console.warn('SMS delivery unavailable'); }
      }
    } finally { busy=false; }
  }
  return {number,inbound,tick};
};
