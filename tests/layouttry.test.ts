'use strict';
// 2.4.0: the Layout Editor reworked (renderer/layouttry.js, layoutcheck.js, widgetpreview.js, editor.js, SlotForgeRestyle.md "Try It"): a sample race
// that moves on the canvas, the race setups that use a layout, the words a custom text does not know, Delete that names the setups and asks what they
// use instead, and the libraries (Audio sets, Picture sets) named as libraries.
const test = require('node:test'),
  assert = require('node:assert/strict');
const P = require('../renderer/widgetpreview.js');
const C = require('../renderer/layoutcheck.js');
const { code, has } = require('./source.cjs');

test('the sample race moves, from the call to the result, at every moment', () => {
  const at = (t: number, moment = 'called') => P.play({ t, moment });
  assert.deepEqual([0, 1500, 3000, 4000, 7000].map(t => at(t).clock), ['Pair called', 'Prestage', 'Staged', 'Tree', 'Result']);
  assert(at(1500).left < at(0).left, 'the time to the end counts down');
  const html = (t: number, moment: string) => P.content({ type: 'dret', lane: 0 }, { play: at(t, moment).shared }).html;
  assert.notEqual(html(200, 'green'), html(700, 'green'), 'the running ET widget moves');
  assert.equal(html(1500, 'finish'), html(3000, 'finish'), 'and stands still at the result');
  const { MOMENTS } = require('../renderer/dragsample.js');
  for (const [m] of MOMENTS) assert(at(0, m).clock && at(0, m).shared.drag.lane.L, m);
  assert.equal(at(0, 'red').shared.drag.state, 'red');
  // through the editor's preview context, as the canvas asks for it
  const b = at(300, 'green');
  assert.equal(P.content({ type: 'drrt', lane: 0, previewContext: { play: b.shared } }).html, P.content({ type: 'drrt', lane: 0 }, { play: b.shared }).html);
  assert.equal(P.content({ type: 'dret', lane: 0 }).html, P.content({ type: 'dret', lane: 0 }).html, 'without a play the still sample of before');
});

test('the words a custom text does not know, and what to use', () => {
  const w = { type: 'textlane', lane: 0, title: 'Round', opt: { text: '{et} in {round} {nmae} {xyz} {name}' } };
  assert.deepEqual(
    C.unknownWords(w).map((x: { word: string; other: string; suggest: string }) => [x.word, x.other, x.suggest]),
    [
      ['round', 'race', ''],
      ['nmae', '', 'name'],
      ['xyz', '', '']
    ]
  );
  assert.equal(
    C.advice(C.unknownWords(w)[0], 'textlane'),
    '{round} is a word of the whole race, not of a lane. Put it in a race text widget.'
  );
  assert.equal(C.advice(C.unknownWords(w)[1], 'textlane'), '{nmae} is not a word of a lane. Did you mean {name}? It shows as typed.');
  assert.deepEqual(
    C.unknownWords({ type: 'textrace', opt: { text: '{et}' } }).map((x: { other: string }) => x.other),
    ['lane']
  );
  assert.deepEqual(
    C.unknownWords({ type: 'textlane', opt: { text: '{round}', composition: { root: {} } } }),
    [],
    'a composed text is left alone'
  );
  assert.deepEqual(C.unknownWords({ type: 'drtree' }), []);
  assert.deepEqual(C.unknownWords({ type: 'textlane' }), [], 'the default text is fine');
  const pr = C.problems({ widgets: [{ type: 'drtree' }, w] });
  assert.deepEqual(
    pr.map((p: { index: number; title: string; lane: number; words: string[] }) => [p.index, p.title, p.lane, p.words.length]),
    [[1, 'Round', 1, 3]]
  );
});

test('who uses a layout, and what deleting it changes', () => {
  const setups = [
    { id: 'a', name: 'QA finals', layout: 'L' },
    { id: 'b', name: 'Bracket night', layout2: 'L' },
    { id: 'c', name: 'Both', layout: 'L', layout2: 'L' },
    { id: 'd', name: 'Other', layout: 'X' }
  ];
  assert.deepEqual(
    C.usedBy(setups, 'L').map((u: { name: string; screen: string }) => [u.name, u.screen]),
    [
      ['QA finals', 'main'],
      ['Bracket night', 'second'],
      ['Both', 'main'],
      ['Both', 'second']
    ]
  );
  assert.deepEqual(C.deletePlan(setups, 'L', 'M'), [
    { id: 'a', patch: { layout: 'M' } },
    { id: 'b', patch: { layout2: 'M' } },
    { id: 'c', patch: { layout: 'M', layout2: 'M' } }
  ]);
  assert.deepEqual(C.deletePlan(setups, 'L', ''), [
    { id: 'a', patch: { layout: '' } },
    { id: 'b', patch: { layout2: '' } },
    { id: 'c', patch: { layout: '', layout2: '' } }
  ]);
  assert.deepEqual(C.deletePlan(setups, 'L', 'L')[0].patch, { layout: '' }, 'never the layout that goes');
  assert.deepEqual(C.usedBy(setups, 'none'), []);
});

test('the editor, the list and the libraries', () => {
  const ed = code('renderer/editor.js'),
    lt = code('renderer/layouttry.js');
  assert(has(ed, "play: LayoutTry.shared(ed)"));
  assert(has(ed, "(LayoutTry.off(state.editing, w) ? ' lt-off' : '') +"));
  assert(has(ed, '<div class="lt-bar" id="e-try" role="region" aria-label="Try it with a sample race"></div>'));
  assert(has(ed, '<button class="btn" data-try="${esc(l.id)}" title="Open it and play a sample race">Try it</button>'));
  assert(has(ed, 'if ((await LayoutTry.remove(l, layouts)) && box.isConnected !== false && !state.editing) renderLayoutList(box);'));
  assert(has(lt, "const r = await api.backupMake({ kind: 'safety', note: `Before deleting the layout ${l.name}` })"));
  assert(has(lt, "for (const p of plan) await api.update('racesetups', p.id, p.patch);"));
  assert(
    has(lt, "if (changed.length && typeof fitEditorWidgets === 'function') fitEditorWidgets(changed);"),
    'a frame fits only what changed'
  );
  assert(has(ed, "['audio', 'Audio sets', 'say', 'Libraries'],"));
  assert(has(ed, "['images', 'Picture sets', 'paint'],"));
  const html = code('renderer/index.html');
  assert(has(html, '<script src="layoutcheck.js"></script>') && has(html, '<script src="layouttry.js"></script>'));
});
