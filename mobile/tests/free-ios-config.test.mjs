import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseSelectionUrl } from '../src/core.ts';

const require = createRequire(import.meta.url);
const configPath = require.resolve('../app.config.js');
function getConfig(free) {
  const prior = process.env.EXPO_PUBLIC_WORDTAP_IOS_FREE_TEST;
  try {
    if (free) process.env.EXPO_PUBLIC_WORDTAP_IOS_FREE_TEST = '1';
    else delete process.env.EXPO_PUBLIC_WORDTAP_IOS_FREE_TEST;
    delete require.cache[configPath];
    return require(configPath).expo;
  } finally {
    if (prior === undefined) delete process.env.EXPO_PUBLIC_WORDTAP_IOS_FREE_TEST;
    else process.env.EXPO_PUBLIC_WORDTAP_IOS_FREE_TEST = prior;
    delete require.cache[configPath];
  }
}

test('free iPhone build omits share target and App Group, retains deep link', () => {
  const free = getConfig(true);
  assert.equal(free.ios.bundleIdentifier, 'tech.wordtap.mobile.freetest');
  assert.equal(free.ios.infoPlist.AppGroup, undefined);
  assert.ok(!free.plugins.some(p => Array.isArray(p) && p[0] === 'expo-share-extension'));
  assert.ok(free.plugins.includes('expo-secure-store'));
  assert.equal(free.scheme, 'wordtap');
});
test('full iOS build preserves original Share Extension and App Group', () => {
  const full = getConfig(false);
  assert.equal(full.ios.bundleIdentifier, 'tech.wordtap.mobile');
  assert.equal(full.ios.infoPlist.AppGroup, 'group.tech.wordtap.mobile');
  assert.ok(full.plugins.some(p => Array.isArray(p) && p[0] === 'expo-share-extension'));
  assert.ok(full.plugins.includes('./plugins/withProcessText'));
});
test('iPhone Shortcut URL preserves selected Arabic, English, and reserved characters', () => {
  const text = 'Take it easy & enjoy! مرحبًا';
  assert.deepEqual(parseSelectionUrl('wordtap://translate?text=' + encodeURIComponent(text) + '&from=selection'), {text, fromSelection:true});
});
