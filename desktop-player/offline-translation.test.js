const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'); const os=require('node:os'); const path=require('node:path'); const {createOfflineTranslator}=require('./offline-translation');
test('requires language pack, validates inputs, and passes text via stdin',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'wordtap-offline-test-'));
  const python=path.join(root,'venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
  const calls=[];
  const engine=createOfflineTranslator(root,async(exe,args,env,_timeout,input)=>{calls.push({exe,args,env,input});return JSON.stringify({ready:true,translation:'مرحبا'});});
  assert.equal((await engine.translate('hello','ar')).ok,false);
  assert.equal((await engine.translate('hello','../../bad')).ok,false);
  assert.equal((await engine.translate('x'.repeat(2001),'ar')).ok,false);
  fs.mkdirSync(path.dirname(python),{recursive:true});fs.writeFileSync(python,'');
  assert.equal((await engine.status('ar')).ready,true);
  assert.equal((await engine.translate('hello','ar')).translation,'مرحبا');
  assert.equal(JSON.parse(calls.at(-1).input).text,'hello');
  assert.equal(calls.at(-1).env.ARGOS_MODEL_PROVIDER,'OPENNMT');
  assert.equal(calls.at(-1).env.ARGOS_CHUNK_TYPE,'NONE');
  assert.equal((await engine.translate('Guten Morgen','pt','de')).ok,true);
  assert.deepEqual(calls.at(-1).args.slice(-2),['pt','de']);
  assert.equal((await engine.translate('hello','ar','auto')).ok,false);
});
