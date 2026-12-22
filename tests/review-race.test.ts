'use strict';
// 2.4.0 review: the race screen, after the race and the live views (R1-R9 of the bug review).
// SlotForge Stage: R1, R2, R4, R7 and R8 checked the lap race window, which the drag race window replaced; they are gone.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');
const lv = () => code('renderer/liveview.js');

test('R5: the notes of the title fight are text, never markup', () => {
  global.RaceEngine = require('../renderer/engine.js');
  const RaceOver = require('../renderer/raceover.js');
  const view = {
    state: 'race',
    round: 1,
    total: 3,
    name: 'Club cup',
    after: { drivers: [{ id: 'a', pos: 1, name: 'Sam', total: 10 }], cols: [] },
    rows: [],
    notes: ['<img src=x onerror=alert(1)> is a guest: no points.']
  };
  const h = RaceOver.champCard(view, { awarded: true });
  assert(!h.includes('<img src=x'), 'the name is not a picture');
  assert(h.includes('&lt;img src=x onerror=alert(1)&gt; is a guest'));
});

test('R6: the second screen goes back to its page when the next heat starts', () => {
  const c = lv();
  assert(has(c, "if (followedFrom !== null && page === 'results' && ['countdown', 'running'].includes(d.phase)) {"));
  assert(
    has(c, "const from = followedFrom !== null ? followedFrom : page; go('results'); followedFrom = from === 'results' ? null : from;")
  );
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
