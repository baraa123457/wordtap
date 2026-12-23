import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8')
  .replace(/^import .*?from "\.\/config\.js";\r?\n/m, '');

const user = id => ({
  user_id: id, access_token: id + '-access', refresh_token: id + '-refresh',
  expires_at: Math.floor(Date.now() / 1000) + 3600, email: id + '@example.test', owned: true,
});
const login = id => ({ ...user(id), user: { id, email: id + '@example.test' } });
const entry = { text: 'hello', translation: 'مرحبا', lang: 'ar', src: 'en', sentence: 'Hello there.' };
const key = 'en|ar|hello';
const response = (data, status = 200) => Response.json(data, { status });

async function harness(fetcher = async () => { throw new Error('offline'); }, initial = {}) {
  const values = structuredClone(initial);
  const syncValues = {};
  const local = {
    async get(keys) {
      if (typeof keys === 'string') return { [keys]: structuredClone(values[keys]) };
      const defaults = Array.isArray(keys) ? Object.fromEntries(keys.map(k => [k, undefined])) : keys;
      return structuredClone(Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, values[k] ?? v])));
    },
    async set(patch) { Object.assign(values, structuredClone(patch)); },
    async remove(key) { delete values[key]; },
  };
  const event = { addListener() {} };
  let handleMessage;
  const context = vm.createContext({
    CONFIG: { SUPABASE_URL: 'https://example.test', SUPABASE_ANON_KEY: 'public' },
    getWebsiteUrl: async () => 'https://wordtap.test', normalizePdfUrl: v => v,
    chrome: {
      storage: { local, sync: { get: async defaults => ({ ...defaults, ...syncValues }), set: async patch => Object.assign(syncValues, patch) }, onChanged: event },
      alarms: { onAlarm: event, get: async () => ({}), create: async () => {} },
      runtime: { onInstalled: event, onStartup: event, onMessage: { addListener(fn) { handleMessage = fn; } } },
      tabs: { onUpdated: event }, commands: { onCommand: event },
    },
    fetch: fetcher, URL, URLSearchParams, AbortSignal, Response, console,
    setTimeout, clearTimeout,
  });
  vm.runInContext(source + '\n;globalThis.testApi = {saveLocal, saveWord, doFlush, getToken, finalizeSignIn, signOut, pullCloudWords, pushEntry, deleteCloudWord, translate, sharedTranslation};', context);
  // Let the service worker's initial reconnect finish while signed out.
  await new Promise(resolve => setImmediate(resolve));
  return { api: context.testApi, values, local, syncValues, tabs: context.chrome.tabs, handleMessage };
}

test('re-saving a deleted word removes the tombstone and preserves subtitle context', async () => {
  const { api, values, local } = await harness(async () => response({}));
  await local.set({ session: user('alice'), lastUserId: 'alice', deleted: ['hello'] });
  await api.saveLocal(entry, 'alice');
  assert.deepEqual(values.deleted, []);
  assert.equal(values.words[key].sentence, entry.sentence);
  await api.doFlush();
  assert.equal(values.words[key].pending, 0);
});

test('connection errors do not retry an identical save using legacy signatures', async () => {
  let saves = 0;
  const { api, values, local } = await harness(async () => { saves++; throw new Error('offline'); });
  await local.set({ session: user('alice'), lastUserId: 'alice' });
  await api.saveLocal(entry, 'alice');
  await assert.rejects(api.doFlush(), /offline/);
  assert.equal(saves, 1);
  assert.equal(values.words[key].pending, 1);
});

test('a rejected save remains pending rather than being reported as synced', async () => {
  const { api, values, local } = await harness(async () => response({ message: 'invalid' }, 422));
  await local.set({ session: user('alice'), lastUserId: 'alice' });
  const result = await api.saveWord(entry);
  assert.equal(result.cloud, 'queued');
  assert.equal(values.words[key].pending, 1);
  assert.equal(values.words[key].rejected, true);
});

test('late refresh cannot replace a newly signed-in account', async () => {
  let finishRefresh;
  let entered;
  const refreshing = new Promise(resolve => { entered = resolve; });
  const { api, values, local } = await harness(async url => {
    if (url.includes('grant_type=refresh_token')) {
      entered();
      return new Promise(resolve => { finishRefresh = resolve; });
    }
    throw new Error('offline');
  });
  await local.set({ session: {...user('alice'), expires_at: 0}, lastUserId: 'alice' });
  const pending = api.getToken();
  await refreshing;
  await api.finalizeSignIn(login('bob'));
  finishRefresh(response(login('alice')));
  assert.equal(await pending, null);
  assert.equal(values.session.user_id, 'bob');
});

test('switching accounts preserves unsynced vocabulary separately and clears old tombstones', async () => {
  const { api, values, local } = await harness();
  await local.set({ session: user('alice'), lastUserId: 'alice', deleted: ['other'] });
  await api.saveLocal(entry, 'alice');
  await api.finalizeSignIn(login('bob'));
  assert.equal(Object.keys(values.words).length, 0);
  assert.deepEqual(values.deleted, []);
  assert.equal(values.session.user_id, 'bob');
  assert.equal(values['wordtapAccountQueue:alice'].words[key].pending, 1);
  await api.saveLocal({ ...entry, text: 'new word' }, 'bob');
  await api.finalizeSignIn(login('alice'));
  assert.equal(values.words[key].pending, 1);
  assert.equal(Object.keys(values.words).length, 1);
  assert.deepEqual(values.deleted, ['other']);
});

test('an in-flight save never acknowledges pending words in a different account', async () => {
  let finishSave;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const { api, values, local } = await harness(async url => {
    if (url.includes('save_word')) {
      entered();
      return new Promise(resolve => { finishSave = resolve; });
    }
    throw new Error('offline');
  });
  await local.set({ session: user('alice'), lastUserId: 'alice' });
  await api.saveLocal(entry, 'alice');
  const flush = api.doFlush();
  await started;
  // Simulate the atomic account/queue change while the network request is pending.
  await local.set({ session: user('bob'), lastUserId: 'bob', words: {} });
  await api.saveLocal(entry, 'bob');
  finishSave(response({}));
  await flush;
  assert.equal(values.words[key].pending, 1);
});

test('literal delete never sends an unescaped wildcard table deletion', async () => {
  const calls = [];
  const { api, local } = await harness(async (url, opts) => { calls.push([url, opts]); return response(true); });
  await local.set({ session: user('alice'), lastUserId: 'alice' });
  await api.deleteCloudWord('a%b', 'en');
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /rpc\/delete_word_by_text$/);
  assert.equal(JSON.parse(calls[0][1].body).p_text, 'a%b');
});


test('WordTap selection calls the shared gateway and caches only actual WordTap inference', async () => {
  const requests = [];
  let engine = 'google';
  const { api } = await harness(async (url, options) => {
    requests.push({url, body: JSON.parse(options.body)});
    assert.equal(url, 'https://wordtap.test/api/translate');
    return response({ translation: 'مرحبا', provider: engine, detectedSrcLang: 'en', partsOfSpeech: ['noun'] });
  });
  const first = await api.translate('I am learning English.', 'ar', 'en', '', 'wordtap');
  assert.equal(first.provider, 'google');
  engine = 'wordtap';
  const second = await api.translate('I am learning English.', 'ar', 'en', '', 'wordtap');
  assert.equal(second.provider, 'wordtap');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].body.provider, 'wordtap');
  const cached = await api.translate('I am learning English.', 'ar', 'en', '', 'wordtap');
  assert.equal(cached.provider, 'wordtap');
  assert.equal(requests.length, 2);
});


test('old WordTap cache cannot return corrupted hello translation after upgrade', async () => {
  const staleKey = 'v5|' + JSON.stringify(['wordtap', 'en', 'ar', 'hello', '']);
  let calls = 0;
  const { api } = await harness(async () => {
    calls++;
    return response({ translation: 'مرحبا', provider: 'google', detectedSrcLang: 'en', partsOfSpeech: ['interjection'] });
  }, { tr_cache: { [staleKey]: { text: '1 - ف 1', provider: 'wordtap' } } });
  const result = await api.translate('hello', 'ar', 'en', '', 'wordtap');
  assert.equal(result.text, 'مرحبا');
  assert.equal(result.provider, 'google');
  assert.equal(calls, 1);
});

test('Google rate limit retries through WordTap and switches subsequent translations', async () => {
  const calls = [];
  const { api, syncValues } = await harness(async (url, opts) => {
    if (url.includes('translate.googleapis.com')) {
      calls.push('google');
      return response({}, 429);
    }
    assert.equal(url, 'https://wordtap.test/api/translate');
    const body = JSON.parse(opts.body);
    calls.push(body.provider);
    assert.equal(body.context, 'the river bank');
    return response({ translation: 'ضفة', provider: 'google', partsOfSpeech: ['noun'] });
  });
  const result = await api.translate('bank', 'ar', 'en', 'the river bank');
  assert.equal(result.text, 'ضفة');
  assert.equal(result.provider, 'google');
  assert.equal(syncValues.translationProvider, 'wordtap');
  await api.translate('river', 'ar', 'en', 'the river bank');
  assert.deepEqual(calls, ['google', 'wordtap', 'wordtap']);
});

test('failed gateway and speculative translations never change the selection', async () => {
  let available = false;
  const { api, syncValues } = await harness(async url => {
    if (url.includes('translate.googleapis.com')) return response([], 200);
    return response({ translation: available ? 'ضفة' : ' ', partsOfSpeech: ['noun'] });
  });
  await assert.rejects(api.translate('bank', 'ar', 'en'), /providers failed/);
  assert.equal(syncValues.translationProvider, undefined);
  available = true;
  await api.translate('bank', 'ar', 'en', '', 'google', true);
  assert.equal(syncValues.translationProvider, undefined);
});

test('WordTap fallback never retries the same failed gateway', async () => {
  let gatewayCalls = 0;
  const { api } = await harness(async url => {
    if (url.includes('/api/translate')) gatewayCalls++;
    return response({}, 403);
  });
  await assert.rejects(api.translate('hello world', 'ar', 'en', '', 'wordtap'));
  assert.equal(gatewayCalls, 1);
});

test('slow WordTap subtitle lookup can finish through direct translation before gateway timeout', async () => {
  let release;
  const { api } = await harness(async url => {
    if (url.includes('/api/translate')) return new Promise(resolve => { release = resolve; });
    assert.match(url, /translate.googleapis.com/);
    return response([[['غير متناسب']], [['adjective', []]], 'en']);
  });
  const result = await api.translate('disproportionate', 'ar', 'en', 'a disproportionate amount', 'wordtap', false, null, false, true);
  assert.equal(result.text, 'غير متناسب');
  release(response({ translation: 'غير متناسب', provider: 'google', partsOfSpeech: ['adjective'] }));
});

test('blocked direct access keeps a slower successful WordTap reply available', async () => {
  let release;
  const { api } = await harness(async url => {
    if (url.includes('/api/translate')) return new Promise(resolve => { release = resolve; });
    setTimeout(() => release(response({ translation: 'بدون', provider: 'google', partsOfSpeech: ['preposition'] })), 10);
    return response({}, 403);
  });
  const result = await api.translate('without', 'ar', 'en', 'without', 'wordtap', false, null, false, true);
  assert.equal(result.text, 'بدون');
});

test('clicking a slow WordTap preload promotes it without starting a second gateway request', async () => {
  let gatewayCalls = 0;
  let release;
  const { api } = await harness(async url => {
    if (url.includes('/api/translate')) {
      gatewayCalls++;
      return new Promise(resolve => { release = resolve; });
    }
    return response([[['غير متناسب']], [['adjective', []]], 'en']);
  });
  const msg = { text: 'disproportionate', target: 'ar', srcLang: 'en', provider: 'wordtap', context: 'a disproportionate amount' };
  const task = api.sharedTranslation({ ...msg, preload: true });
  assert.equal(api.sharedTranslation({ ...msg, previewToken: 'clicked' }), task);
  assert.equal((await task).text, 'غير متناسب');
  assert.equal(gatewayCalls, 1);
  release(response({ translation: 'غير متناسب', provider: 'google', partsOfSpeech: ['adjective'] }));
});

test('dashboard opens the selected word once and reports tab creation failures', async () => {
  const { handleMessage, tabs } = await harness();
  const open = word => new Promise(resolve => handleMessage({ type: 'open:dashboard', word }, {}, resolve));
  const calls = [];
  tabs.create = async opts => { calls.push(opts); };
  const result = await open('without & بدون');
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].active, true);
  const target = new URL(calls[0].url);
  assert.equal(target.pathname, '/dashboard');
  assert.equal(target.searchParams.get('q'), 'without & بدون');
  tabs.create = async () => { throw new Error('Tab unavailable'); };
  assert.equal((await open('without')).ok, false);
});

test('OCR persists the exact language pair and reports rejected or offline saves separately', async () => {
  let mode = 'offline';
  const sent = [];
  const { local, handleMessage, values } = await harness(async (url, opts) => {
    if (mode === 'offline') throw Error('offline');
    if (mode === 'reject') return response({ message:'bad translation' },422);
    sent.push(JSON.parse(opts.body));
    return response({});
  });
  const phrase = { text:'INTERVAL ESTIMATION', translation:'تقدير الفاصل الزمني', src:'en', lang:'ar', ocr:true };
  const save = () => new Promise(resolve=>handleMessage({type:'ocr:save',entry:phrase},{},resolve));
  assert.equal((await save()).cloud,'signed-out');
  await local.set({session:user('alice'),lastUserId:'alice',words:{
    'en|de|interval estimation':{...phrase,lang:'de',pending:0,translation:'Intervallschätzung'}
  }});
  assert.equal((await save()).cloud,'queued');
  assert.equal(values.words['en|ar|interval estimation'].translation,phrase.translation);
  mode = 'reject';
  assert.equal((await save()).ok,false);
  mode = 'ok';
  assert.equal((await save()).cloud,'synced');
  assert.equal(sent.at(-1).p_text,phrase.text);
  assert.equal(sent.at(-1).p_translation,phrase.translation);
  assert.equal(values.words['en|ar|interval estimation'].pending,0);
  assert.equal(values.words['en|de|interval estimation'].translation,'Intervallschätzung');
});
