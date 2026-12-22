// SlotForge Stage: Race Setup › Rule Profiles, the pure part (renderer/ruleprofiles.ts): the sections and rows of the editor, reading and changing a
// setting, the chips and rows of a card, which race setups use a profile, names, and a new profile from a ready-made one.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/ruleprofiles.js');
const P = require('../renderer/drag/profile.js');

test('the editor has the eight sections, simple ones first, and every row names a real setting', () => {
  assert.deepEqual(
    R.GROUPS.map((g: { id: string; simple: boolean }) => [g.id, g.simple]),
    [
      ['tree', true],
      ['staging', true],
      ['timing', true],
      ['fouls', true],
      ['winner', true],
      ['lanes', false],
      ['power', false],
      ['points', false]
    ]
  );
  const keys = Object.keys(P.DEFAULTS);
  for (const r of R.ROWS) {
    const k = r.key.startsWith('points.') ? 'points' : r.key === 'lockout' ? 'lockoutMs' : r.key;
    assert.ok(keys.includes(k), 'a setting of the profile: ' + r.key);
    if (r.type === 'seg') {
      const v = String(R.valueOf(P.DEFAULTS, r.key));
      assert.ok(
        r.options.some((o: string[]) => o[0] === v),
        `the standard value of ${r.key} (${v}) is one of its buttons`
      );
    }
  }
});

test('reading and changing settings: seconds kept as ms, lists, the lockout for every beam, points, cleaned', () => {
  let p = P.clean(P.DEFAULTS);
  p = R.setValue(p, 'tree', 'pro');
  p = R.setValue(p, 'proDelayMs', 450);
  p = R.setValue(p, 'order', 'redLight,deslot,breakout');
  p = R.setValue(p, 'decimals', '3');
  p = R.setValue(p, 'lockout', 120);
  p = R.setValue(p, 'points.rounds', '10, 20,30');
  p = R.setValue(p, 'randomDelayMs', [900, 500]);
  p = R.setValue(p, 'amberMs', 99999);
  assert.equal(p.tree, 'pro');
  assert.equal(p.proDelayMs, 450);
  assert.deepEqual(p.order, ['redLight', 'deslot', 'breakout']);
  assert.equal(p.decimals, 3);
  assert.equal(p.lockoutMs.finish, 120);
  assert.equal(p.lockoutMs.s60, 120);
  assert.equal(R.valueOf(p, 'lockout'), 120);
  assert.deepEqual(p.points.rounds, [10, 20, 30]);
  assert.deepEqual(p.randomDelayMs, [500, 900], 'a range is put in order');
  assert.equal(p.amberMs, 2000, 'clamped by the profile');
  assert.equal(R.valueOf(p, 'order'), 'redLight,deslot,breakout');
  assert.deepEqual(R.changed(p).sort(), ['fouls', 'points', 'staging', 'timing', 'tree']);
  assert.deepEqual(R.changed(P.clean(P.DEFAULTS)), []);
});

test('a card: chips and four rows in plain words', () => {
  const pro = P.ready('pro');
  assert.deepEqual(R.chips(pro).slice(0, 2), ['Pro tree 0.400', 'Auto-start 10 s']);
  const f = R.facts(P.ready('bracket'));
  assert.deepEqual(
    f.map((x: string[]) => x[0]),
    ['Tree', 'Staging', 'Fouls', 'Winner']
  );
  assert.match(f[0][1], /slower dial-in/);
  assert.match(f[3][1], /breakouts lose/);
  assert.equal(R.facts(P.DEFAULTS)[2][1], 'Deslot › red light', 'breakout is left out of the order when the breakout rule is off');
});

test('used by: a setup without a profile, or with one that is gone, races the standard rules', () => {
  const setups = [
    { name: 'A', ruleProfile: 'p1' },
    { name: 'B', ruleProfile: '' },
    { name: 'C', ruleProfile: 'gone' },
    { name: '', ruleProfile: 'p1' }
  ];
  assert.deepEqual(R.usedBy(setups, 'p1', ['p1']), ['A', 'Race setup']);
  assert.deepEqual(R.usedBy(setups, '', ['p1']), ['B', 'C']);
  assert.deepEqual(R.usedBy(null, 'p1'), []);
});

test('names: needed, short, not the standard rules, not taken twice; a new profile gets a free name and no id', () => {
  assert.equal(R.nameError(''), 'Give the profile a name.');
  assert.equal(R.nameError('x'.repeat(61)), 'Use 60 letters or fewer.');
  assert.equal(R.nameError('Standard rules'), 'That name is kept for the standard rules.');
  assert.equal(R.nameError(' pro ', ['Pro']), 'Another profile has that name.');
  assert.equal(R.nameError('Club night'), '');
  const n = R.fresh(P.ready('pro'), ['Heads-up Pro tree']);
  assert.equal(n.name, 'Heads-up Pro tree (2)');
  assert.equal(n.tree, 'pro');
  assert.equal('id' in n, false);
  assert.equal(R.fresh(null).name, 'New rule profile');
});
