'use strict';
// 2.4.0 review: the race screen, after the race and the live views (R1-R9 of the bug review).
// SlotForge Stage: R1, R2, R4, R7 and R8 checked the lap race window, which the drag race window replaced; they are gone.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');
const lv = () => code('renderer/liveview.js');


test('R6: the second screen goes back to its page when the next heat starts', () => {
  const c = lv();
  // (SlotForge Stage: back to the race screen when the race window takes its result screen away; played in live.test.ts)
  assert(has(c, "if (!up && page === 'results' && followedFrom !== null) { go(followedFrom);"));
  assert(has(c, 'page = p; followedFrom = null;'), 'a page that is picked by hand is kept');
});

test('R9: a Live Race mount that waits ends when it was unmounted meanwhile', () => {
  const c = lv();
  assert(has(c, 'function unmount() { mountN++;'));
  assert(has(c, 'unmount(); const my = mountN;'));
  assert.equal((c.match(/if \(my !== mountN\) return;/g) || []).length, 3);
  assert(has(c, 'const mine = V;'));
  assert(has(c, 'if (V && V === mine && g && g.stat) {'));
});
