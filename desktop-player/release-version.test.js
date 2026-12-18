const {test} = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('./package.json');
const lock = require('./package-lock.json');

test('installer and package lock share a stable semantic version', () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[''].version, manifest.version);
});
