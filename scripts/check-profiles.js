'use strict';
const assert = require('node:assert/strict');
const db = new Map();
global.localStorage = {
  getItem: k=>db.get(k) ?? null,
  setItem: (k,v)=>db.set(k,v),
  removeItem: k=>db.delete(k)
};
global.fetch = ()=>{throw Error('Local profiles must work offline');};
const profiles = require('../js/profiles');
(async()=>{
  const password='test-password-652';
  const user=await profiles.authenticate('Тест42',password,true);
  assert(user.local && !user.token && !user.owner);
  assert(![...db.values()].join('').includes(password));
  assert.deepEqual(profiles.restore(),user);
  profiles.record(user,{e:'kill',k:1,v:2,kt:'ct',vt:'t'},1,'ct');
  profiles.record(user,{e:'match',win:'ct'},1,'ct');
  profiles.logout();
  assert.equal(profiles.restore(),null);
  await assert.rejects(profiles.authenticate('ТЕСТ42',password,true),/уже есть/);
  await assert.rejects(profiles.authenticate('Тест42','invalid',false),/Неверный/);
  await assert.rejects(profiles.authenticate('Неизвестный',password,false),/нет такого/);
  assert.equal(profiles.restore(),null);
  const restored=await profiles.authenticate('тест42',password,false);
  assert.equal(restored.nick,'Тест42');
  assert.deepEqual(restored.stats,{kills:1,matches:1,wins:1});
  profiles.logout();
  require('../vendor/profile-kdf');
  const saved=global.crypto;
  Object.defineProperty(global,'crypto',{configurable:true,value:{getRandomValues:saved.getRandomValues.bind(saved)}});
  global.Capacitor={isNativePlatform:()=>true};
  assert.equal((await profiles.authenticate('Тест42',password,false)).nick,'Тест42');
  Object.defineProperty(global,'crypto',{configurable:true,value:saved});
  profiles.logout();
  const another=await profiles.authenticate('Тест43',password,true);
  assert.deepEqual(another.stats,{});
  console.log('Offline registration, restoration, sign-out, stats and separate profiles OK');
})().catch(e=>{console.error(e);process.exitCode=1;});
