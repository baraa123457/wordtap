const test = require('node:test');
const assert = require('node:assert/strict');
const {parseTime, validRange} = require('./playback-tools');
const fs = require('node:fs');
test('timestamp parsing', () => {
  assert.equal(parseTime('90'), 90);
  assert.equal(parseTime('01:30.5'), 90.5);
  assert.equal(parseTime('1:02:03'), 3723);
  for (const value of ['', '-1', '1:60', 'abc', '1:2:3:4', 'Infinity']) assert.equal(parseTime(value), null);
});
test('repeat interval must be finite and within media', () => {
  assert.equal(validRange(0, 1, 10), true);
  for (const [a,b,d] of [[null,1,10],[1,1,10],[1,1.1,10],[-1,2,10],[1,11,10],[1,2,NaN]]) assert.equal(validRange(a,b,d), false);
});
test('all static advanced playback controls exist and script ships', () => {
  const html = fs.readFileSync(__dirname + '/index.html','utf8');
  const js = fs.readFileSync(__dirname + '/playback-tools.js','utf8');
  for (const match of js.matchAll(/(?:\$|bind)\('([\w-]+)'/g)) assert.ok(html.includes('id="ap-' + match[1] + '"'), match[1]);
  assert.ok(JSON.parse(fs.readFileSync(__dirname + '/package.json','utf8')).build.files.includes('playback-tools.js'));
});
