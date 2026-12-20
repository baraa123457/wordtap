const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {control,launch} = require('./native-player');

test('mpv only receives typed playback controls',()=>{
  assert.deepEqual(control('seek',12.1),['seek',12.1,'absolute+exact']);
  assert.deepEqual(control('pause',true),['set_property','pause',true]);
  for (const [k,v] of [['pause',1],['seek',NaN],['volume',151],['run','file'],
    ['loadfile',1],['speed',0],['seek',-1],['__proto__',1],['sub-delay',Infinity]]) {
    assert.equal(control(k,v),null);
  }
});

test('missing native binary closes the session without hanging',async()=>{
  const event=await new Promise(resolve=>launch(path.join(__dirname,'missing-mpv-bin'),'unused',{start:0},resolve,true));
  assert.equal(event.type,'closed');
  assert.match(event.error,/mpv/);
});

test('real mpv queues early seek, plays and pauses', {
  skip:!process.env.WORDTAP_TEST_MPV || !process.env.WORDTAP_TEST_CLIP,timeout:15000
},async()=>{
  await new Promise((resolve,reject)=>{
    let reached=false;
    const session=launch(process.env.WORDTAP_TEST_MPV,process.env.WORDTAP_TEST_CLIP,
      {start:0,paused:false,volume:0},msg=>{
        if(msg.type==='closed' && msg.error) reject(Error(msg.error));
        if(msg.type==='time-pos' && msg.value>=12 && !reached) {
          reached=true;
          session.send('pause',true);
        }
        if(reached && msg.type==='pause' && msg.value) {
          session.close();
          resolve();
        }
      },true);
    session.send('seek',12);
  });
});
