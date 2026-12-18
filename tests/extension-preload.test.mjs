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
    location: { href: "test" }, document: { querySelectorAll: () => [] },
    preloadReady: true, isContextValid: () => true, findActiveVideo: () => video,
    setInterval() {}, lineAtTarget() {}, resolveSubtitleLanguage: () => "en",
    safeSendMessage(msg, done) { sent.push(msg); done({ ok: true, provider: "wordtap", translation: "test" }); },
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
