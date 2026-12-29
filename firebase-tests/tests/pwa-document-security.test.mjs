import test from 'node:test';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const index = await readFile(new URL('../../app/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('../../app/js/app.js', import.meta.url), 'utf8');
const sw = await readFile(new URL('../../app/sw.js', import.meta.url), 'utf8');

function block(startNeedle,endNeedle){
  const start=sw.indexOf(startNeedle);
  const end=sw.indexOf(endNeedle,start);
  assert.ok(start>=0 && end>start,`Missing block: ${startNeedle}`);
  return sw.slice(start,end);
}

test('document defines a restrictive CSP for the actual Firebase dependency set',()=>{
  assert.match(index,/http-equiv="Content-Security-Policy"/);
  assert.match(index,/default-src 'self'/);
  assert.match(index,/base-uri 'self'/);
  assert.match(index,/object-src 'none'/);
  assert.match(index,/script-src 'self' https:\/\/www\.gstatic\.com https:\/\/apis\.google\.com https:\/\/www\.google\.com https:\/\/www\.recaptcha\.net/);
  assert.match(index,/connect-src 'self' https:\/\/\*\.googleapis\.com/);
  assert.match(index,/https:\/\/\*\.firebaseapp\.com/);
  assert.match(index,/wss:\/\/\*\.firebaseio\.com/);
  assert.match(index,/frame-src 'self'/);
  assert.match(index,/worker-src 'self' blob:/);
  assert.match(index,/manifest-src 'self'/);
  assert.match(index,/form-action 'self'/);
  assert.match(index,/upgrade-insecure-requests/);
  const csp=index.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
  const scriptDirective=csp.split(';').map(part=>part.trim()).find(part=>part.startsWith('script-src')) || '';
  assert.doesNotMatch(scriptDirective,/'unsafe-inline'/);
  assert.doesNotMatch(scriptDirective,/'unsafe-eval'/);
});

test('strict referrer policy remains present beside CSP',()=>{
  assert.match(index,/meta name="referrer" content="strict-origin-when-cross-origin"/);
});

test('Firebase runtime config is excluded from the offline shell',()=>{
  const shell=block('const SHELL = [','];');
  assert.doesNotMatch(shell,/firebase-config\.js/);
  assert.match(sw,/isFirebaseRuntimeConfig/);
  assert.match(sw,/fetch\(request, \{ cache:'no-store' \}\)/);
});

test('runtime config is handled before navigation/static caching',()=>{
  const fetchBlock=sw.slice(sw.indexOf("self.addEventListener('fetch'"));
  const configIndex=fetchBlock.indexOf('isFirebaseRuntimeConfig(url)');
  const navigationIndex=fetchBlock.indexOf('isNavigationRequest(request)');
  const staticIndex=fetchBlock.indexOf('staticAssetResponse(request)');
  assert.ok(configIndex>=0 && navigationIndex>configIndex && staticIndex>navigationIndex);
});

test('HTML fallback is limited to navigation requests',()=>{
  const navigation=block('async function navigationResponse','async function staticAssetResponse');
  const staticAssets=block('async function staticAssetResponse',"self.addEventListener('install'");
  assert.match(navigation,/caches\.match\('\.\/offline\.html'\)/);
  assert.doesNotMatch(staticAssets,/offline\.html/);
  assert.doesNotMatch(staticAssets,/index\.html/);
  assert.match(staticAssets,/caches\.match\(request\)/);
  assert.doesNotMatch(sw,/hit \|\| caches\.match\('\.\/index\.html'\)/);
});

test('static asset cache stores only successful same-origin basic responses',()=>{
  const staticAssets=block('async function staticAssetResponse',"self.addEventListener('install'");
  assert.match(staticAssets,/response\.ok/);
  assert.match(staticAssets,/response\.type === 'basic'/);
  assert.match(staticAssets,/saveAsset\(request, response\.clone\(\)\)/);
  assert.match(staticAssets,/cache\.put\(request, response\)/);
});

test('offline shell explicitly includes direct and transitive startup modules',()=>{
  const shell=block('const SHELL = [','];');
  const entryPoint = index.match(/src="(js\/app\.js\?v=\d+)"/)?.[1];
  const dataService = app.match(/from '(\.\/services\/data-service\.js\?v=\d+)'/)?.[1];
  assert.ok(entryPoint && shell.includes(`'./${entryPoint}'`));
  assert.ok(dataService && shell.includes(`'./js/${dataService.slice(2)}'`));
  for(const path of [
    './js/firebase-client.js',
    './js/services/auth-service.js?v=82',
    './js/services/account-bootstrap-service.js',
    './js/services/demo-data.js',
    './js/services/public-profile-service.js'
  ]){
    assert.ok(shell.includes(path),`offline shell missing ${path}`);
  }
});

test('PWA shell remains versioned after later completion steps',()=>{
  assert.match(sw,/tefsen-web-shell-v\d+/);
});

const startup = await readFile(new URL('../../app/js/startup.js', import.meta.url), 'utf8');

test('first paint is independent of blocking styles and the application graph', () => {
  const first = index.indexOf('id="first-paint"');
  assert.ok(first > 0 && first < index.indexOf('rel="stylesheet"'));
  assert.ok(first < index.indexOf('src="js/config/firebase-config.js"'));
  assert.match(index, /#app-root:not\(:empty\) \+ #first-paint\s*\{ display:none/);
  assert.match(index, /id="first-paint" role="status"[\s\S]*Opening Tefsen…/);
  assert.match(index, /data-reload-app/);
  assert.match(app, /closest\('\[data-retry-boot\]'\)\)\{location\.reload\(\)/);
  assert.match(app, /class="signal-launch"[\s\S]*data-reload-app/);
  const script = index.match(/<script async src="(js\/startup\.js\?v=\d+)"/)?.[1];
  assert.ok(script && sw.includes("'./"+script+"'"));
});

test('failed imports and slow account startup offer a route-preserving retry, never auto-reload', () => {
  for (const phase of ['import','missing','auth','ready']) {
    const listeners = {}, page = {dataset:{}};
    let reloads=0, timeout;
    function register(name,fn) {listeners[name]=fn;}
    runInNewContext(startup,{
      window:{addEventListener:register},
      document:{documentElement:page,addEventListener:register,getElementById:()=>({
        childElementCount:phase==='missing'?0:1,querySelector:()=>phase==='auth'||phase==='import'
      })},
      location:{reload(){reloads++;}},setTimeout(fn,ms){assert.equal(ms,10000); timeout=fn;}
    });
    if(phase==='import') listeners.error({target:{matches:()=>true}});
    else timeout();
    assert.equal(page.dataset.slowStart,phase==='ready'?undefined:'true');
    assert.equal(reloads,0);
    listeners.click({target:{closest:()=>null}});
    assert.equal(reloads,0);
    if(phase!=='ready') {
      listeners.click({target:{closest:()=>true},preventDefault(){}});
      assert.equal(reloads,1);
    }
  }
});

test('a full cache cannot replace a successful app download or block page rendering', async () => {
  const listeners={}, writes=[];
  const response={ok:true,type:'basic',clone(){return {body:'copy'};}};
  runInNewContext(sw,{
    location:{origin:'https://www.tefsen.com'},self:{addEventListener(name,fn){listeners[name]=fn;}},
    URL,fetch:async()=>response, caches:{
      open:async()=>({put:async(req,copy)=>{writes.push(copy.body);throw Error('quota');}}),
      match:async()=>{throw Error('Successful downloads must not use the fallback');}
    }
  });
  for(const destination of ['document','script','style']){
    let result,background;
    listeners.fetch({request:{method:'GET',destination,url:'https://www.tefsen.com/app/'},
      respondWith(p){result=p;},waitUntil(p){background=p;}});
    assert.equal(await result,response);
    await background;
  }
  assert.deepEqual(writes,['copy','copy']);
});
