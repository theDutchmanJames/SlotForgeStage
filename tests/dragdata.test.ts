// SlotForge Stage: the database records read as the drag engine wants them (renderer/dragdata.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/dragdata.js');
const S = require('../renderer/drag/strip.js');
const P = require('../renderer/drag/profile.js');

test('kinds: the nine drag session kinds, an unknown or missing kind is Test & Tune', () => {
  assert.deepEqual(
    D.KINDS.map((k: { id: string }) => k.id),
    ['testTune', 'qualifying', 'ladder', 'bracket', 'index', 'koth', 'match', 'proxy', 'program']
  );
  assert.equal(D.kindOf({ sessionType: 'koth' }), 'koth');
  assert.equal(D.kindOf({ sessionType: 'heats' }), 'testTune');
  assert.equal(D.kindOf(null), 'testTune');
});

test('stripOf: a 1/24 1/8-mile strip record gives the recommended beams for both lanes', () => {
  const s = D.stripOf({ id: 't1', name: 'Clubhouse Strip', scale: '1:24', timedFt: '660', lanes: 2 });
  const rec = S.create({ scale: 24, timedFt: 660 });
  assert.equal(s.id, 't1');
  assert.equal(s.name, 'Clubhouse Strip');
  assert.equal(s.scale, 24);
  assert.equal(s.timedFt, 660);
  assert.deepEqual(s.beams.L, rec.beams.L);
  assert.deepEqual(s.beams.R, rec.beams.R);
});

test('stripOf: HO is 1/64, the custom distance, the chosen roles and own positions; one lane has no Right beams', () => {
  const s = D.stripOf({
    scale: 'HO',
    timedFt: 'custom',
    customFt: '500',
    lanes: '1',
    beamRoles: ['stage', 'finish', 's60'],
    posFinish: '2400'
  });
  assert.equal(s.scale, 64);
  assert.equal(s.timedFt, 500);
  assert.deepEqual(
    s.beams.L.map((b: { role: string; posMm: number }) => b.role),
    ['stage', 's60', 'finish']
  );
  assert.equal(s.beams.L.find((b: { role: string; posMm: number }) => b.role === 'finish').posMm, 2400);
  assert.deepEqual(s.beams.R, []);
  assert.deepEqual(D.laneIds({ lanes: 1 }), ['L']);
  assert.deepEqual(D.laneIds({ lanes: 2 }), ['L', 'R']);
  assert.deepEqual(D.laneIds(null), ['L', 'R']);
});

test('stripOf: optional sizes and a comma-separated role list from a form', () => {
  const s = D.stripOf({ scale: '1:32', timedFt: '1320', beamRoles: 'prestage, stage, trapIn, finish', stagingMm: '400', carLengthMm: '' });
  assert.equal(s.scale, 32);
  assert.equal(s.stagingMm, 400);
  assert.deepEqual(
    s.beams.L.map((b: { role: string; posMm: number }) => b.role),
    ['prestage', 'stage', 'trapIn', 'finish']
  );
  assert.ok(s.carLengthMm > 10);
  assert.equal(D.stripOf(null).scale, 24);
});

test('profileOf: a stored record is cleaned; none is the standard rules', () => {
  const p = D.profileOf({ id: 'p1', name: 'Pro', tree: 'pro', amberMs: '450', randomDelayMs: [700, 900], bogus: 1 });
  assert.equal(p.tree, 'pro');
  assert.equal(p.amberMs, 450);
  assert.deepEqual(p.randomDelayMs, [700, 900]);
  assert.equal(p.id, 'p1');
  const d = D.profileOf(null);
  assert.equal(d.name, 'Standard');
  assert.equal(d.tree, P.DEFAULTS.tree);
  assert.deepEqual(d.points, P.DEFAULTS.points);
});

test('setupOpts: defaults and the phases of every kind', () => {
  const t = D.setupOpts({ sessionType: 'testTune' });
  assert.deepEqual(
    { ...t },
    {
      kind: 'testTune',
      qualifySessions: 2,
      fieldSize: 0,
      bestOf: 3,
      programSteps: ['testTune'],
      dialsBy: 'racer',
      proxyRuns: 2,
      askConditions: true
    }
  );
  assert.deepEqual(D.setupOpts({ sessionType: 'ladder', qualifySessions: 3 }).programSteps, ['qualifying', 'ladder']);
  assert.deepEqual(D.setupOpts({ sessionType: 'ladder', qualifySessions: '0' }).programSteps, ['ladder']);
  assert.deepEqual(D.setupOpts({ sessionType: 'bracket', qualifySessions: 0 }).programSteps, ['bracket']);
  assert.deepEqual(D.setupOpts({ sessionType: 'bracket', qualifySessions: 1 }).programSteps, ['qualifying', 'bracket']);
  assert.deepEqual(D.setupOpts({ sessionType: 'index' }).programSteps, ['qualifying', 'index']);
  for (const k of ['koth', 'match', 'proxy', 'qualifying']) assert.deepEqual(D.setupOpts({ sessionType: k }).programSteps, [k]);
  assert.equal(D.setupOpts({ sessionType: 'match', bestOf: 4 }).bestOf, 5, 'best of is odd');
  assert.equal(D.setupOpts({ fieldSize: '16' }).fieldSize, 16);
  assert.equal(D.setupOpts({ fieldSize: 'auto' }).fieldSize, 0);
  assert.equal(D.setupOpts({ fieldSize: 12 }).fieldSize, 0);
  assert.equal(D.setupOpts({ dialsBy: 'car', askConditions: 'no', proxyRuns: '3' }).dialsBy, 'car');
  assert.equal(D.setupOpts({ askConditions: 'no' }).askConditions, false);
  assert.equal(D.setupOpts({ proxyRuns: '3' }).proxyRuns, 3);
});

test('setupOpts: a program keeps its own steps, one eliminations step, last', () => {
  assert.deepEqual(D.setupOpts({ sessionType: 'program', programSteps: ['ladder', 'testTune', 'qualifying'] }).programSteps, [
    'testTune',
    'qualifying',
    'ladder'
  ]);
  assert.deepEqual(D.setupOpts({ sessionType: 'program', programSteps: 'qualifying,bracket,ladder,koth' }).programSteps, [
    'qualifying',
    'bracket'
  ]);
  assert.deepEqual(D.setupOpts({ sessionType: 'program' }).programSteps, ['testTune', 'qualifying', 'ladder']);
});

test('cars: the default dial-in, the class index (own or from the class) and the tyre sets', () => {
  assert.equal(D.dialOf({ dialIn: '1,1250' }), 1125000);
  assert.equal(D.dialOf({ dialIn: '' }), null);
  assert.equal(D.dialOf(null), null);
  const classes = [{ id: 'c1', indexEt: 1.15 }];
  assert.equal(D.classIndexOf({ raceClass: 'c1' }, classes), 1150000);
  assert.equal(D.classIndexOf({ raceClass: 'c1', classIndex: '1.2' }, classes), 1200000);
  assert.equal(D.classIndexOf({ raceClass: 'c2' }, classes), null);
  assert.equal(D.classIndexOf(null, classes), null);
  const sets = D.tyreSetsOf({ tyreSets: [{ compound: 'Soft', passes: '14', life: 72, notes: ' set B ' }, null, { id: 'x', life: 140 }] });
  assert.deepEqual(sets, [
    { id: 'set1', compound: 'Soft', mounted: '', passes: 14, life: 72, notes: 'set B' },
    { id: 'x', compound: '', mounted: '', passes: 0, life: 100, notes: '' }
  ]);
  assert.deepEqual(D.tyreSetsOf({}), []);
});
