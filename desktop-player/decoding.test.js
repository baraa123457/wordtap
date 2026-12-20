const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(__dirname + '/main.js','utf8');
const code = source.slice(source.indexOf('const softwareFlag'),source.indexOf('\n}', source.indexOf('async function chooseVideoDecoder')) + 2);
test('automatic decoding respects GPU compatibility and persists software choice across launches',async()=>{
  assert.ok(!source.includes('ignore-gpu-blocklist'));
  let saved=false, response=1, message;
  function launch(disabled=false) {
    const switches=new Set(disabled?['disable-accelerated-video-decode']:[]);
    const choose=vm.runInNewContext(code+'\nchooseVideoDecoder',{
      path:require('node:path'),DATA_DIR:'test',mainWindow:{},
      app:{commandLine:{hasSwitch:k=>switches.has(k),appendSwitch:k=>switches.add(k)},
        getGPUFeatureStatus:()=>({video_decode:'enabled'})},
      fs:{existsSync:()=>saved,writeFileSync:()=>{saved=true},rmSync:()=>{saved=false}},
      dialog:{showMessageBox:async(_,options)=>{message=options.message;return {response}}}
    });
    return {choose,switches};
  }
  const auto=launch();
  assert.ok(auto.switches.has('enable-accelerated-video-decode'));
  assert.match(await auto.choose(),/restarting/);
  assert.match(message,/available for supported/);
  assert.equal(auto.switches.size,1);
  const software=launch();
  assert.ok(software.switches.has('disable-accelerated-video-decode'));
  response=2;
  await software.choose();
  assert.match(message,/disabled/);
  assert.ok(saved);
  response=0;
  await software.choose();
  assert.ok(!saved);
  assert.ok(!launch(true).switches.has('enable-accelerated-video-decode'));
});
