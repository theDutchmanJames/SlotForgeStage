'use strict';
// 2.4.0 review, speed: the widget list is a map, the second screen's Results page is built again only when it changed, and a running clock whose
// digits alone changed keeps its fit.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');



test('the widget list is looked up in a map', () => {
  const W = code('renderer/widgets.js');
  assert.ok(has(W, 'const DEF_MAP = new Map();'));
  assert.ok(!has(W, 'const def = type => REGISTRY.find(d => d.type === type);'));
});

test('the second screen builds its Results page again only when it changed, and paints once per tick', () => {
  const V = code('renderer/liveview.js');
  assert.ok(has(V, "if (el._drr === html && body.querySelector('.drr-tvfit')) return;"));
  assert.ok(has(V, 'performance.now() - lastPaint >= 90'));
});

test('a running clock does not measure itself on every frame', () => {
  const C = code('renderer/canvas.js');
  assert.ok(has(C, "out.html.replace(/\\d/g, '0') === L[0].replace(/\\d/g, '0')"));
  assert.ok(has(code('renderer/frame.js'), 'v._sfDigitsFit = simple && tabular ? fontEpoch : null;'));
});
