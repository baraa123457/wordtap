import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../extension/select-translate.js', import.meta.url), 'utf8');
const draw = source.slice(source.indexOf('    function drawSelection('), source.indexOf('    function resumeVideos()', source.indexOf('    function drawSelection(')));

test('OCR box follows viewport coordinates on scaled, shifted and scrolled pages in either drag direction', () => {
  for (const [left, top, scale] of [[0, 0, 1], [0, -24, 1], [15, -300, 0.9], [-30, 20, 1.25]]) {
    const overlay = {
      offsetWidth: 1200, offsetHeight: 800,
      getBoundingClientRect: () => ({ left, top, width: 1200 * scale, height: 800 * scale }),
    };
    for (const reverse of [false, true]) {
      const style = {};
      const env = { overlay, box: { style }, startX: reverse ? 180 : 40, startY: reverse ? 240 : 216 };
      vm.runInNewContext(draw, env);
      env.drawSelection(reverse ? 40 : 180, reverse ? 216 : 240);
      assert.equal(Math.round(left + parseFloat(style.left) * scale), 40);
      assert.equal(Math.round(top + parseFloat(style.top) * scale), 216);
      assert.equal(Math.round(parseFloat(style.width) * scale), 140);
      assert.equal(Math.round(parseFloat(style.height) * scale), 24);
    }
  }
});
