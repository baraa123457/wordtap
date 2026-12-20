const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('fs').readFileSync(__dirname + '/renderer.js','utf8');
function block(start,end) {
  const offset = source.indexOf(start);
  assert.ok(offset >= 0 && source.indexOf(end,offset)>offset);
  return source.slice(offset,source.indexOf(end,offset));
}
for (const separate of [false,true]) for (const paused of [true,false]) {
  test('slider commits once, separate audio=' + separate + ', paused=' + paused, async () => {
    const noop = () => {};
    const events = {}, seeks = [], streams = [];
    const emitter = {addEventListener(key,fn){events[key]=fn},removeEventListener:noop};
    const video = {...emitter, paused, duration:100, pause(){this.paused=true},
      async play(){this.paused=false}, get currentTime(){return seeks.at(-1)||0},
      set currentTime(t){seeks.push(t)}};
    const audio = {...emitter, pause:noop, paused:true, async play(){this.paused=false}};
    const context = {nativePlayback:null,video,compatibleAudio:audio,window:{...emitter,WordTapAPI:{
      getAudioStreamUrl: async args => {streams.push(args.startTime);return 'audio'}
    }},scrubberContainer:{...emitter,classList:{add:noop,remove:noop},getBoundingClientRect:()=>({left:0,width:100})},
      scrubberPlayed:{style:{}},scrubberThumb:{style:{}},timeTooltip:{style:{}},currentTimeEl:{},
      formatTime:String,resetControlsTimeout:noop,isAudioTranscoded:separate,currentFilePath:'video',
      activeAudioTrackIndex:1,ensureAudioNodes:noop,resumeAudioContext:noop,userMuted:false,
      updateAudioMenuState:noop,updateVolumeDisplay:noop,clearTimeout:noop,setTimeout:noop,
      liveAudioResyncing:false,audioSyncLoop:1,console};
    vm.runInNewContext([
      block('let isScrubbing = false;', 'let resumeAfterScrub = false;')+'let resumeAfterScrub = false;',
      block('let liveStreamSeq =','async function transcodeAndAttachAudio'),
      block("video.addEventListener('seeked'", "video.addEventListener('ratechange'"),
      block('function previewScrub','// Scrubber Tooltip')
    ].join('\n'),context);
    events.mousedown({button:0,clientX:10,preventDefault:noop});
    for(let i=11;i<70;i++) events.mousemove({clientX:i});
    assert.deepEqual(seeks,[]);
    events.mouseup({type:'mouseup',clientX:72});
    assert.deepEqual(seeks,[72]);
    assert.deepEqual(streams,[]);
    events.seeked();
    await new Promise(setImmediate);
    assert.deepEqual(streams,separate?[72]:[]);
    if (separate) {
      assert.equal(video.paused,true);
      assert.equal(audio.paused,paused);
      if (!paused) events.playing();
    }
    assert.equal(video.paused,paused);
    assert.deepEqual(seeks,[72]);
  });
}
