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
    async fetch(url, opts) {
      calls.push(JSON.parse(opts.body));
      return {ok: true, json: async () => ({translation: '1. مرحبا\n2. عالم'})};
    },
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
