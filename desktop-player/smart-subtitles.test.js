const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('./renderer.js'), 'utf8');

function player() {
  const calls = [];
  const env = {
    video: { paused: false, currentTime: 12 }, subtitleDelayMs: 2000, document: { hidden: false },
    targetLang: 'ar', sourceLang: 'en', translationProvider: 'wordtap', connectionIssue: null,
    isOfflinePackReady: () => false, translationKey: w => w, navigator: { onLine: true },
    WEBSITE_URL: 'https://test', AbortSignal, translationCache: new Map(),
    cues: [{ start: 0, end: 9, text: 'past' }, { start: 10, end: 12, text: 'hello hello' },
      { start: 70, end: 72, text: 'world' }, { start: 70.1, end: 75, text: 'later' }],
    activeWordData: null, subtitlesVisible: true, popoverFooterText: {}, popoverHideTimer: null,
    wordPopover: { dataset: {} }, setInterval() {}, clearTimeout() { env.timer = null; },
    setTimeout(fn, delay) { env.timer = {fn, delay}; }, closePopover() { env.closed = true; },
    userSession: null, offlinePackDownloading: false,
    window: {WordTapAPI: { async translateOnline(opts) {
      calls.push(opts);
      return {translation: '1. مرحبا\n2. عالم'};
    } } },
  };
  vm.runInNewContext(source.slice(source.indexOf('// Smart subtitle previews:'), source.indexOf('// Word Click Handler - Options')), env);
  return { env, calls };
}

test('lookahead respects subtitle delay, exact 60s boundary, duplicates and seeks', async () => {
  const {env, calls} = player();
  await env.prepareNextMinute();
  assert.equal(calls[0].text, '1. hello\n2. world');
  assert.deepEqual([...env.upcomingWords(env.cues, 71, () => false, 10)], ['later']);
  assert.deepEqual([...env.upcomingWords(env.cues, 0, w => w === 'hello', 10)], ['past']);
  assert.equal(env.splitPreviews('2. b\n1. a', 2).length, 0);
  assert.equal(env.splitPreviews('1. a', 2).length, 0);
  assert.equal(env.translationCache.size, 0);
});

test('hidden captions and pending clicks suspend speculative network work', async () => {
  const {env, calls} = player();
  env.subtitlesVisible = false;
  await env.prepareNextMinute();
  env.subtitlesVisible = true;
  env.activeWordData = { settled: false };
  await env.prepareNextMinute();
  assert.equal(calls.length, 0);
});

test('popover waits for translation, then one second and the end of the clicked cue', () => {
  const {env} = player();
  env.currentCue = env.cues[1];
  env.activeWordData = {cue: env.currentCue, settled: false};
  env.schedulePopoverClose();
  assert.equal(env.timer, null);
  env.activeWordData.settled = true;
  env.schedulePopoverClose();
  assert.equal(env.timer.delay, 1000);
  env.timer.fn();
  assert.equal(env.closed, undefined);
  env.currentCue = env.cues[2];
  env.timer.fn();
  assert.equal(env.closed, true);
});

test('short cue still gets a second and pausing or hovering keeps the popup open', () => {
  const {env} = player();
  env.activeWordData = {cue: env.cues[0], settled: true};
  env.currentCue = null;
  env.schedulePopoverClose();
  assert.equal(env.timer.delay, 1000);
  env.video.paused = true;
  env.timer.fn();
  assert.equal(env.closed, undefined);
  env.video.paused = false;
  env.wordPopover.dataset.hovered = '1';
  env.schedulePopoverClose();
  assert.equal(env.timer, null);
  delete env.wordPopover.dataset.hovered;
  env.schedulePopoverClose();
  env.timer.fn();
  assert.equal(env.closed, true);
});

test('offline preload shares a real multiline request with a click, without an Options visit', async () => {
  const {env, calls} = player();
  env.navigator.onLine = false;
  let n = 0, release;
  env.window.WordTapAPI.translateOffline = (text, target, source) => {
    n++;
    assert.equal(text, 'hello\nworld');
    assert.equal(target, 'ar');
    assert.equal(source, 'en');
    return new Promise(resolve => { release = resolve; });
  };
  const batch = env.prepareNextMinute();
  const click = env.localWord('world', 'ar', 'en');
  release({ok:true, translation:'مرحبا\nعالم'});
  await batch;
  assert.equal((await click).translation, 'عالم');
  assert.equal((await env.localWord('hello', 'ar', 'en')).translation, 'مرحبا');
  assert.equal(n, 1);
  assert.equal(calls.length, 0);
});

test('manual offline mode never sends captions online even with a network connection', async () => {
  const {env, calls} = player();
  vm.runInContext('localPlayback = true', env);
  env.window.WordTapAPI.translateOffline = async () => ({ok:true, translation:'مرحبا\nعالم'});
  await env.prepareNextMinute();
  assert.equal(calls.length, 0);
  assert.equal(vm.runInContext('previewWords.size', env), 2);
});

test('online previews are consumed by the word key and bad batches retry with smaller groups', async () => {
  const {env} = player();
  env.window.WordTapAPI.translateOnline = async () => ({translation:'unmatched'});
  await env.prepareNextMinute();
  assert.equal(vm.runInContext('previewWords.size', env), 0);
  assert.equal(vm.runInContext('batchLimit', env), 1);
  vm.runInContext('previewAfter = 0', env);
  env.window.WordTapAPI.translateOnline = async request => {
    assert.equal(request.text, 'hello');
    return {translation:'مرحبا'};
  };
  await env.prepareNextMinute();
  assert.equal(vm.runInContext("previewWords.get(previewKey('Hello', sourceLang, targetLang, translationProvider))", env), 'مرحبا');
});
