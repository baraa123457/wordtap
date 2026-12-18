const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createOfflineTranslator} = require('./offline-translation');

function fixture(t, runner, present = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'WordTap offline ü '));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const runtime = path.join(root, 'runtime');
  const exe = path.join(runtime, process.platform === 'win32' ? 'wordtap-offline.exe' : 'wordtap-offline');
  if (present) {
    fs.mkdirSync(runtime);
    fs.writeFileSync(exe,'');
  }
  return {engine:createOfflineTranslator(root, runner, runtime),root,exe};
}

const ok = (translation = 'مرحبا') => JSON.stringify({ok:true,ready:true,translation});
const missing = JSON.stringify({ok:false,ready:false,code:'pack_missing',error:'Download the en → ar offline language pack in Options.'});

test('missing runtime, unsupported languages and invalid input are distinct errors', async t => {
  const {engine} = fixture(t, () => { throw Error('unexpected launch'); }, false);
  assert.equal((await engine.status('ar')).code, 'runtime_missing');
  assert.equal((await engine.translate('hello','ar')).code, 'runtime_missing');
  assert.equal((await engine.translate('hello','../../bad')).code, 'invalid_language');
  assert.equal((await engine.translate('hello','ar','auto')).code, 'invalid_language');
  assert.equal((await engine.translate('x'.repeat(2001),'ar')).code, 'invalid_text');
  assert.equal((await engine.translate('hello','en')).translation, 'hello');
});

test('ready requires successful actual inference; no false Ready or missing-pack errors', async t => {
  let reply = missing;
  const {engine} = fixture(t, async () => reply);
  assert.equal((await engine.status('ar')).ready, false);
  reply = JSON.stringify({ready:true});
  assert.equal((await engine.status('ar')).ready, false);
  reply = JSON.stringify({ok:true,ready:true,translation:' '});
  assert.equal((await engine.status('ar')).ready, false);
  reply = ok();
  assert.equal((await engine.status('ar')).ready, true);
});

test('runtime path is independent of system Python, preserves existing models and Unicode stdin', async t => {
  const calls = [];
  const {engine,root,exe} = fixture(t, async (file,args,env,timeout,input) => {
    calls.push({file,args,env,timeout,input});
    return ok('Olá');
  });
  assert.equal((await engine.install('pt','de')).ok,true);
  assert.equal((await engine.translate('Grüße','pt','de')).translation,'Olá');
  assert.equal(calls[0].file,exe);
  assert.deepEqual(calls[0].args,['install','pt','de']);
  assert.deepEqual(calls[1].args,['translate','pt','de']);
  assert.deepEqual(JSON.parse(calls[1].input),{text:'Grüße'});
  assert.equal(calls[1].env.WORDTAP_OFFLINE_MODELS,path.join(root,'models'));
  assert.equal(calls[1].env.PYTHONPATH,undefined);
});

test('concurrent subtitle clicks queue instead of reporting missing packs', async t => {
  let concurrent = 0, peak = 0;
  const {engine} = fixture(t, async (_file,_args,_env,_timeout,input) => {
    concurrent++; peak = Math.max(peak,concurrent);
    await new Promise(resolve => setTimeout(resolve,10));
    concurrent--;
    return ok(JSON.parse(input).text);
  });
  const result = await Promise.all(['one','two','three'].map(text => engine.translate(text,'ar')));
  assert.deepEqual(result.map(r => r.translation),['one','two','three']);
  assert.equal(peak,1);
});

test('transient process failure retries once, missing models do not retry', async t => {
  let count = 0;
  const {engine} = fixture(t, async () => { count++; if(count === 1) throw Error('process failed'); return ok(); });
  assert.equal((await engine.translate('hello','ar')).translation,'مرحبا');
  assert.equal(count,2);
  let attempts = 0;
  const absent = fixture(t, async () => { attempts++; return missing; }).engine;
  assert.equal((await absent.translate('hello','ar')).code,'pack_missing');
  assert.equal(attempts,1);
});

test('deduplicates parallel health checks and distinguishes download in progress', async t => {
  let calls = 0;
  const {engine} = fixture(t, async () => { calls++; await new Promise(resolve => setTimeout(resolve,10)); return ok(); });
  const [a,b] = await Promise.all([engine.status('ar'),engine.status('ar')]);
  assert.equal(a.ready,true); assert.equal(b.ready,true); assert.equal(calls,1);
  const installation = engine.install('ar');
  assert.equal((await engine.translate('hello','ar')).code,'installing');
  assert.equal((await engine.install('fr')).code,'installing');
  assert.equal((await installation).ok,true);
});

test('mac releases select exactly the native CLI architecture rather than both arches', () => {
  const { build } = require('./package.json');
  assert.deepEqual(build.mac.target, ['dmg', 'zip']);
});
