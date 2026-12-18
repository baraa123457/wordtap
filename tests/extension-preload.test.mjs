import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../extension/content.js", import.meta.url), "utf8");
const block = source.slice(source.indexOf("// Subtitle preloading."), source.indexOf("function translateAndShowSubtitleTip"));
function setup() {
  const cues = [0, 10, 70, 120].map(startTime => ({ startTime, endTime: startTime + 5, text: "word" + startTime }));
  const video = { readyState: 4, currentTime: 0, textTracks: [{ mode: "showing", kind: "subtitles", cues }] };
  const sent = [];
  const env = {
    settings: { enabled: true, subtitlePreload: "smart", targetLang: "ar", translationProvider: "wordtap" },
    chrome: { runtime: { onMessage: { addListener() {} } }, storage: { local: { get() {} }, onChanged: { addListener() {} } } },
    location: { href: "test" }, document: { querySelectorAll: () => [] },
    preloadReady: true, isContextValid: () => true, findActiveVideo: () => video,
    pendingPreview: null, setTimeout, clearTimeout, setInterval() {}, lineAtTarget() {}, resolveSubtitleLanguage: () => "en",
    safeSendMessage(msg, done) { if (msg.type === "subtitle:hints") return;
      sent.push(msg);
      if (msg.type === "subtitle:batch") return done({ ok: true, hints: msg.words.map(w => "hint-" + w) });
      done({ ok: true, provider: "wordtap", text: "test", translation: "test" }); },
  };
  vm.runInNewContext(block, env);
  return { env, video, cues, sent };
}

test("Smart limits lookahead and seeks, Full wraps, words retain punctuation inside", () => {
  const { env, cues } = setup();
  const lines = (t, full) => [...env.upcomingLines(cues, t, full, { cursor: 0 })];
  assert.deepEqual(lines(0, false), ["word0", "word10"]);
  assert.deepEqual(lines(65, false), ["word70", "word120"]);
  assert.deepEqual(lines(71, true), ["word70", "word120", "word0", "word10"]);
  assert.equal(env.nextWord("we're here!", new Map()), "we're");
});

test("Off sends nothing and only exact context and language reuse a warmed result", () => {
  const { env, sent } = setup();
  env.settings.translationProvider = "udictionary";
  env.settings.subtitlePreload = "off";
  env.preloadTick();
  assert.equal(sent.length, 0);
  env.settings.subtitlePreload = "smart";
  env.preloadTick();
  assert.equal(sent.length, 1);
  env.subtitleTranslation(sent[0], r => assert.equal(r.translation, "test"));
  assert.equal(sent.length, 1);
  env.subtitleTranslation({ ...sent[0], context: "different" }, () => {});
  env.settings.targetLang = "fr";
  env.subtitleTranslation(sent[0], () => {});
  assert.equal(sent.length, 3);
});

test("one request warms multiple preview words, isolated by provider and language", () => {
  const { env, sent } = setup();
  env.preloadTick();
  assert.equal(sent.length, 1);
  assert.deepEqual([...sent[0].words], ["word0", "word10"]);
  assert.equal(env.preview("WORD10", "en"), "hint-word10");
  assert.equal(env.preview("word10", "fr"), undefined);
  env.settings.translationProvider = "google";
  assert.equal(env.preview("word10", "en"), undefined);
  assert.equal(env.preview("Hello", "en"), "مرحبًا");
  env.settings.targetLang = "en";
  assert.equal(env.preview("مرحبا", "ar"), "hello");
});

const worker = readFileSync(new URL("../extension/background.js", import.meta.url), "utf8");
function workerSetup() {
  const env = { calls: 0, translate: async () => { env.calls++; return { text: "test" }; } };
  vm.runInNewContext(worker.slice(worker.indexOf("// Word-only hints"), worker.indexOf("chrome.runtime.onMessage.addListener((msg, sender")), env);
  return env;
}

test("reject malformed and reordered batch lines", () => {
  const env = workerSetup();
  assert.deepEqual([...env.parseHints("1. جبل\n2. النهر", 2)], ["جبل", "النهر"]);
  assert.equal(env.parseHints("2. a\n1. b", 2).length, 0);
  assert.equal(env.parseHints("1. a", 2).length, 0);
});

test("click shares an in-flight preload only for matching context and clears after completion", async () => {
  const env = workerSetup();
  const msg = { text: "bank", context: "river bank", provider: "wordtap", target: "ar", srcLang: "en" };
  const task = env.sharedTranslation({ ...msg, preload: true });
  assert.equal(env.sharedTranslation(msg), task);
  await env.sharedTranslation({ ...msg, context: "bank account" });
  await task;
  assert.equal(env.calls, 2);
  await env.sharedTranslation(msg);
  assert.equal(env.calls, 3);
});

test("late click gets the available meaning before slow enrichment finishes", async () => {
  const env = workerSetup();
  const updates = [];
  env.chrome = { tabs: { sendMessage: async (...args) => updates.push(args) } };
  let release;
  env.translate = (...args) => {
    args[6]("جبل");
    return new Promise(resolve => { release = resolve; });
  };
  const msg = { text: "mountain", srcLang: "en", target: "ar" };
  const task = env.sharedTranslation({ ...msg, preload: true });
  env.sharedTranslation({ ...msg, previewToken: "click" }, { tab: { id: 8 }, frameId: 5 });
  assert.equal(updates[0][1].meaning, "جبل");
  assert.equal(updates[0][2].frameId, 5);
  release({ text: "جبل", pos: "noun" });
  assert.equal((await task).pos, "noun");
});

test("late batch previews reach the selected word and lost replies settle once", () => {
  const { env } = setup();
  const updates = [];
  env.pendingPreview = { key: env.hintKey("disproportionate", "en"), render: value => updates.push(value) };
  env.remember([[env.hintKey("without", "en"), "بدون"], [env.pendingPreview.key, "غير متناسب"]]);
  assert.deepEqual(updates, ["غير متناسب"]);
  let expire, reply;
  env.setTimeout = cb => { expire = cb; };
  env.clearTimeout = () => {};
  env.safeSendMessage = (_, cb) => { reply = cb; };
  env.subtitleTranslation({text:"disproportionate", srcLang:"en"}, res => updates.push(res));
  expire();
  reply({ok:true, text:"late"});
  assert.deepEqual(updates, ["غير متناسب", null]);
});
