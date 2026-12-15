'use strict';
// Device profiles never issue server tokens. The saved session is local convenience,
// not proof of identity to other players or to a dedicated server.
const deviceProfiles = (() => {
  const active = 'bp_device_session';
  const key = nick => 'bp_device_profile:' + nick.toLowerCase();
  function read(nick) {
    const raw = localStorage.getItem(key(nick));
    if (!raw) return null;
    const profile = JSON.parse(raw);
    if (key(profile.nick) !== key(nick) || !profile.hash || !profile.salt) {
      throw Error('Не удалось прочитать профиль на этом устройстве.');
    }
    return profile;
  }
  const view = p => ({local:true,token:'',server:'',nick:p.nick,owner:false,stats:p.stats || {}});
  async function authenticate(nick, password, register) {
    nick=nick.trim();
    if (!/^[A-Za-zА-Яа-яЁё0-9_]{3,16}$/.test(nick)) {
      throw Error('Ник — от 3 до 16 букв, цифр или знаков подчёркивания.');
    }
    if (!password || (register && password.length < 6)) throw Error('Пароль должен содержать минимум 6 символов.');
    if (!globalThis.crypto?.subtle && !globalThis.Capacitor?.isNativePlatform?.()) throw Error('Для сохранения пароля открой игру по HTTPS или в приложении.');
    const old=read(nick);
    if (register && old) throw Error('Этот ник уже есть на устройстве. Выбери «Вход».');
    if (!register && !old) throw Error('На устройстве нет такого профиля. Выбери «Регистрация» или вход на сервер.');
    const salt=old ? Uint8Array.from(old.salt) : crypto.getRandomValues(new Uint8Array(16));
    const input=new TextEncoder().encode(password);
    const iterations=600000;
    let bits;
    if (crypto.subtle) {
      const material=await crypto.subtle.importKey('raw',input,'PBKDF2',false,['deriveBits']);
      bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations},material,256);
    } else {
      // Some embedded WebViews have crypto.getRandomValues but no SubtleCrypto.
      bits=await globalThis.profileKdf(input,salt,iterations);
    }
    const hash=btoa(String.fromCharCode(...new Uint8Array(bits)));
    if (old && old.hash!==hash) throw Error('Неверный пароль профиля.');
    const profile=old || {nick,salt:[...salt],hash,stats:{}};
    if (!old) {
      if (read(nick)) throw Error('Этот профиль уже создан. Выбери «Вход».');
      localStorage.setItem(key(nick),JSON.stringify(profile));
    }
    localStorage.setItem(active,profile.nick);
    return view(profile);
  }
  function restore() {
    const nick=localStorage.getItem(active);
    const p=nick && read(nick);
    return p ? view(p) : null;
  }
  function record(account,e,id,team) {
    if (!account.local) return;
    const changes=[];
    if (e.e==='kill') {
      if (e.k===id && e.kt!==e.vt) {
        changes.push('kills');
        if (e.h) changes.push('heads');
      }
      if (e.v===id) changes.push('deaths');
    }
    if (e.e==='plant' && e.id===id) changes.push('plants');
    if (e.e==='defused' && e.id===id) changes.push('defuses');
    if (e.e==='end') { changes.push('rounds'); if (e.win===team) changes.push('roundWins'); }
    if (e.e==='match') { changes.push('matches'); if (e.win===team) changes.push('wins'); }
    if (!changes.length) return;
    const p=read(account.nick);
    if (!p) return;
    for (const k of changes) p.stats[k]=(p.stats[k]||0)+1;
    localStorage.setItem(key(p.nick),JSON.stringify(p));
    account.stats=p.stats;
  }
  return {authenticate,restore,record,logout:()=>localStorage.removeItem(active)};
})();
if (typeof module!=='undefined' && module.exports) module.exports=deviceProfiles;
