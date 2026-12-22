const assert = require('assert/strict');
const test = require('node:test');
const fs = require('fs'),
  path = require('path');
require('../renderer/frame');
const WT = require('../renderer/widgetthemes');
require('../renderer/widgets');

test('the borrowed touches style sheet is up to date with the themes (run tools/gen-borrowed-css.cts after changing a touch)', () => {
  const { generate } = require('../tools/gen-borrowed-css.cts');
  assert.equal(fs.readFileSync(path.join(__dirname, '../renderer/widgetborrow.css'), 'utf8'), generate());
});

test('a widget lists its own theme touches, then every touch of the other themes, off to begin with', () => {
  const night = { widgetTheme: 'nightrace' };
  const list = WT.extrasOf({ type: 'name', lane: 0 }, night);
  assert.deepEqual(
    list.filter((x: { from: string }) => !x.from).map((x: { key: string }) => x.key),
    ['cut', 'tubes', 'glow']
  );
  const borrowed = list.filter((x: { from: string }) => x.from);
  assert.ok(borrowed.some((x: { key: string }) => x.key === 'endurance:plate'));
  assert.ok(borrowed.some((x: { key: string }) => x.key === 'heritage:sheet'));
  assert.ok(borrowed.every((x: { on: boolean; std: boolean }) => !x.on && !x.std));
  assert.ok(!borrowed.some((x: { from: string }) => x.from === 'nightrace'), 'not its own theme twice');
  assert.match(borrowed.find((x: { key: string }) => x.key === 'endurance:plate').label, /\(Endurance\)$/);
});

test('a borrowed touch switched on: its class, the theme it comes from, and the marks a Classic widget needs', () => {
  const w = { type: 'name', lane: 1, themeExtras: { 'endurance:plate': true } };
  assert.match(WT.classOf(w, { widgetTheme: 'nightrace' }), / wt-b-endurance-plate/);
  assert.match(WT.classOf(w, { widgetTheme: 'nightrace' }), / wtb wtb-endurance/);
  assert.doesNotMatch(WT.classOf(w, { widgetTheme: 'nightrace' }), /wt-x-plate/);
  // Classic: no theme, but the touch and what the style sheet reads (the kind, the lane, the lane colour)
  const classic = WT.classOf(w, {});
  assert.match(classic, / wt-b-endurance-plate/);
  assert.doesNotMatch(classic, / wt wt-/);
  assert.equal(WT.attrs(w, {}).data.wtK, 'name');
  assert.equal(WT.attrs(w, {}).data.wtLane, '2');
  assert.equal(WT.borrows(w, {}), true);
  assert.equal(WT.borrows({ type: 'name', lane: 1 }, {}), false);
  assert.deepEqual(WT.attrs({ type: 'name', lane: 1 }, {}).data, {}, 'Classic without a borrowed touch is not marked');
});

test("the style sheet draws a borrowed touch as its theme does, without the theme's fonts or colours", () => {
  const css = fs.readFileSync(path.join(__dirname, '../renderer/widgetborrow.css'), 'utf8');
  for (const k of ['endurance-plate', 'nightrace-cut', 'nightrace-diamond', 'heritage-sheet', 'heritage-pennant', 'grandprix-bar', 'grandprix-flash'])
    assert.ok(css.includes(`.wt-b-${k}.wt-b-${k}`), k);
  assert.doesNotMatch(css, /\.wtb-[a-z]+[^{]*\{[^}]*--wt-font/, "a borrowed theme never changes the widget's font");
  assert.doesNotMatch(css, /\.wtb-[a-z]+[^{]*\{[^}]*--panel:/, "...nor its colours");
  assert.doesNotMatch(css, /\.wt-(endurance|nightrace|heritage|grandprix)(?![\w-])/, 'no rule needs the theme it comes from');
});

test("a borrowed touch keeps the widget's own text colour, and a borrowed surface brings a text colour that reads on it", () => {
  const css = fs.readFileSync(path.join(__dirname, '../renderer/widgetborrow.css'), 'utf8');
  const rule = (k: string) => css.split('\n').filter((l: string) => l.includes(k) && />\.lw-val\{/.test(l));
  assert.ok(rule('wt-b-heritage-typewriter').every((l: string) => !/[{;]color:/.test(l)), 'typewriter: the figures, not their colour');
  assert.ok(rule('wt-b-nightrace-glow').every((l: string) => !/[{;]color:/.test(l)), 'glow: the glow, not a white or cyan text');
  assert.match(css, /wt-b-heritage-sheet[^{]*\{[^}]*--panel:#fbf7ee!important[^}]*--ink:#1d2a44!important/);
});

// (a selector list split at its top-level commas)
const split = (list: string) => {
  const out: string[] = [];
  let depth = 0,
    cur = '';
  for (const ch of list) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  return [...out, cur];
};
test('every rule of the borrowed style sheet needs a touch the widget switched on (nothing leaks onto other widgets)', () => {
  const css = fs.readFileSync(path.join(__dirname, '../renderer/widgetborrow.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = [...css.matchAll(/([^{}]+)\{[^{}]*\}/g)].map(m => m[1].trim()).filter(s => s && !s.startsWith('@'));
  assert.ok(sels.length > 50);
  for (const list of sels)
    for (const sel of split(list)) {
      const bare = sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
      assert.match(bare, /\.wt-b-[a-z]+-[a-z0-9]+|\.wtb-[a-z]+/, sel);
    }
});
test('a borrowed key for a touch that is not for this kind, or of the theme the widget has, is not used', () => {
  assert.equal(WT.borrows({ type: 'info', themeExtras: { 'endurance:plate': true } }, {}), false, 'the plate is for names');
  assert.equal(WT.borrows({ type: 'name', themeExtras: { 'nightrace:cut': true } }, { widgetTheme: 'nightrace' }), false, 'its own theme');
  assert.equal(WT.borrows({ type: 'name', themeExtras: { 'endurance:plate': false } }, {}), false);
  assert.equal(WT.borrows({ type: 'name', themeExtras: { 'endurance:plate': true } }, null), true);
});

test('a standard widget part of a Widget Studio widget: only the touches switched on for it, in the theme of the widget around it', () => {
  const night = { widgetTheme: 'nightrace' },
    outer = { type: 'textlane', lane: 2 };
  assert.deepEqual(WT.partLook({ component: 'position' }, outer, night), { cls: '', attr: '' }, 'none to begin with: no panel of its own');
  const own = WT.partLook({ component: 'position', themeExtras: { 'nightrace:diamond': true } }, outer, night);
  assert.match(own.cls, / lw wc-part/);
  assert.match(own.cls, / wt wt-nightrace/);
  assert.match(own.cls, /wt-x-diamond/, "the widget's own theme: its touch");
  assert.doesNotMatch(own.cls, /wt-x-(cut|tubes|glow)/, "the theme's other touches stay off on a part");
  assert.match(own.attr, /data-wt-k="position"/);
  assert.match(own.attr, /data-wt-lane="3"/);
  const borrowed = WT.partLook({ component: 'position', themeExtras: { 'nightrace:diamond': true } }, outer, { widgetTheme: '' });
  assert.match(borrowed.cls, /wt-b-nightrace-diamond/, 'Classic: borrowed');
  assert.match(borrowed.cls, /wtb wtb-nightrace/);
});

test('the touches of a part are kept when a composition is cleaned, true only', () => {
  const C = require('../renderer/widgetcompose');
  const doc = C.clean({ root: { kind: 'row', children: [{ id: 'p', kind: 'component', component: 'position', themeExtras: { 'nightrace:diamond': true, 'x:y': false, bad: true } }] } });
  assert.deepEqual(doc.root.children[0].themeExtras, { 'nightrace:diamond': true });
  const none = C.clean({ root: { kind: 'row', children: [{ id: 'p', kind: 'component', component: 'position' }] } });
  assert.equal(none.root.children[0].themeExtras, undefined);
});
