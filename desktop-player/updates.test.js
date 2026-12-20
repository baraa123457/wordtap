const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {newerRelease,assetFor,download,verified} = require('./updates');
const data = 'test installer';
const name = 'WordTap-Setup-x64.exe';
const asset = {name, size:data.length, state:'uploaded',
  digest:'sha256:' + createHash('sha256').update(data).digest('hex'),
  browser_download_url:'https://github.com/baraa123457/wordtap/releases/download/v1.0.26/' + name};
const release = {tag_name:'v1.0.26',assets:[asset]};

test('only newer stable player releases qualify', () => {
  assert.ok(newerRelease(release,'1.0.9'));
  for (const version of ['1.0.26','1.0.27','1.1.0','2.0.0']) assert.ok(!newerRelease(release,version));
  for (const fields of [{draft:true},{prerelease:true},{tag_name:'v2.0.0-beta'},{tag_name:'extension-3.0.0'}])
    assert.ok(!newerRelease({...release,...fields},'1.0.25'));
});
test('rejects unexpected asset origin, missing digest and oversized downloads', () => {
  assert.equal(assetFor(release),asset);
  for (const fields of [{browser_download_url:'https://example.com/a.exe'},{digest:null},{size:1e10}])
    assert.throws(()=>assetFor({...release,assets:[{...asset,...fields}]}));
});
test('verifies before staging and again on exit, reuses only intact downloads', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'wt-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for (const bad of ['short',data.toUpperCase(),data+'!']) {
    await assert.rejects(download(dir,asset,async()=>new Response(bad)));
    assert.deepEqual(fs.readdirSync(dir),[]);
  }
  const file = await download(dir,asset,async()=>new Response(data));
  assert.ok(verified(file,asset));
  assert.equal(await download(dir,asset,()=>assert.fail()),file);
  fs.writeFileSync(file,data.toUpperCase());
  assert.ok(!verified(file,asset));
});
test('resumes interrupted transfers at the first missing byte', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'wt-update-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let calls = 0;
  const file = await download(dir,asset,async (_,options)=>{
    if (++calls === 1) return {status:200,body:(async function*(){
      yield Buffer.from(data.slice(0,5));
      throw new Error('interrupted',{cause:{code:'UND_ERR_SOCKET'}});
    })()};
    assert.equal(options.headers.Range,'bytes=5-');
    return new Response(data.slice(5),{status:206,headers:{'Content-Range':'bytes 5-13/14'}});
  });
  assert.equal(calls,2);
  assert.ok(verified(file,asset));
});

test('automatic check stages only for setup installs and waits until clean quit', async t => {
  const vm = require('node:vm');
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'wt-update-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for (const installed of [false,true]) {
    const launches = [], messages = [];
    if (installed) fs.writeFileSync(path.join(root,'wordtap-nsis'),'');
    let quit, initial;
    const context = {module:{},AbortSignal,Buffer,
      process:{platform:'win32',arch:'x64',resourcesPath:root},
      require:id=>id==='node:child_process'?{spawn:(file,args)=>{
        launches.push([file,...args]); return {on(){},unref(){}};
      }}:require(id),
      setTimeout:fn=>{initial=fn;return {unref(){}}},
      setInterval:()=>({unref(){}})};
    vm.runInNewContext(fs.readFileSync(require.resolve('./updates'),'utf8'),context);
    context.module.exports.startUpdates({
      app:{getVersion:()=> '1.0.25',getPath:()=>root,once:(event,fn)=>{assert.equal(event,'quit');quit=fn}},
      getWindow:()=>({isDestroyed:()=>false,webContents:{send:(_,msg)=>messages.push(msg)}}),
      request:async url=>url.endsWith('/latest')?Response.json(release):new Response(data)
    });
    await initial();
    assert.equal(launches.length,0);
    assert.match(messages[0],installed?/install when you quit/:/Check for Updates/);
    quit(null,0);
    assert.equal(launches.length,Number(installed));
    if (installed) assert.deepEqual(launches[0],[path.join(root,'updates',name),'--updated','/S']);
  }
});
