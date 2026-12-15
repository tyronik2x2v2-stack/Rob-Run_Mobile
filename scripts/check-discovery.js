const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync('js/game.js','utf8');
const section = source.slice(source.indexOf('const DEFAULT_SERVER'),source.indexOf('async function requestApi'));
async function check(local,remote,manual,expected) {
  const context = {
    URL, URLSearchParams, AbortSignal,
    location:new URL('https://game.example/play'),
    isNativeApp:()=>false, localStorage:{getItem:()=>manual},
    fetch:async url=>{
      const data = url==='server.json' ? {server:'bundle.example'} :
        url.endsWith('/server.json') ? {server:'remote.example'} :
        {ok:true, app: ((url.startsWith('https://game.') && !local) ||
          (url.startsWith('https://remote.') && !remote)) ? 'other' : 'breach-point'};
      return {ok:true,json:async()=>data};
    }
  };
  const base=await vm.runInNewContext(section+';loadServerConfig().then(apiBase)',context);
  assert.equal(base,'https://'+expected+'.example');
}
(async()=>{
  await check(true,true,'','game');
  await check(false,true,'','remote');
  await check(false,false,'','bundle');
  await check(true,true,'custom.example','custom');
  console.log('OK: same origin, static site, bundled fallback, manual override');
})();
