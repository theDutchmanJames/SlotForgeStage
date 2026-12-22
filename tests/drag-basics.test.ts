// SlotForge Stage drag engine: units (renderer/drag/units.ts), the rule profile (profile.ts), the strip (strip.ts) and the tree (tree.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const U = require('../renderer/drag/units.js');
const P = require('../renderer/drag/profile.js');
const S = require('../renderer/drag/strip.js');
const T = require('../renderer/drag/tree.js');

test('units: times are integer µs, formatted with 4 decimals (ET) and 3 (RT), negative RTs keep their minus', () => {
  assert.equal(U.fmt(1087400), '1.0874');
  assert.equal(U.fmt(1087449, 4), '1.0874');
  assert.equal(U.fmt(1087450, 4), '1.0875', 'half away from zero');
  assert.equal(U.fmt(1087400, 3), '1.087');
  assert.equal(U.fmtRt(43000), '0.043');
  assert.equal(U.fmtRt(-6000), '-0.006');
  assert.equal(U.fmtRt(-400), '0.000', 'a time that rounds to zero has no minus');
  assert.equal(U.fmt(null), '–');
  assert.equal(U.fmt(Number.NaN), '–');
  assert.equal(U.fmt(21800), '0.0218');
  assert.equal(U.fmtGap(21800), '+0.0218');
  assert.equal(U.fmt(12345678, 4), '12.3457');
  assert.equal(U.fmt(999999, 3), '1.000', 'rounding carries into the seconds');
  assert.equal(U.fromSec(1.0874), 1087400);
  assert.equal(U.fromMs(500), 500000);
  assert.equal(U.toSec(1087400), 1.0874);
});

test('units: scale distances and speeds (1/24 1/8 mile = 27.5 ft = 8382 mm; 24.61 mph real = scale 591 mph)', () => {
  assert.equal(U.scaleOf(24), 24);
  assert.equal(U.scaleOf('1/32'), 32);
  assert.equal(U.scaleOf('1:24'), 24);
  assert.equal(U.scaleOf('HO'), 64);
  assert.equal(U.scaleOf('nonsense'), 24);
  assert.equal(Math.round(U.scaleFtToMm(660, 24)), 8382);
  assert.equal(Math.round(U.scaleFtToMm(60, 24)), 762, '60 ft at 1/24 is 2.50 ft real');
  assert.equal(Math.round(U.mmToScaleFt(8382, 24)), 660);
  const v = U.mphToMmps(24.61);
  const sp = U.speeds(v, 24);
  assert.ok(Math.abs(sp.realMph - 24.61) < 1e-9);
  assert.equal(Math.round(sp.scaleMph), 591);
  assert.ok(Math.abs(sp.realKmh - 24.61 * 1.609344) < 1e-9);
  assert.equal(U.speeds(0, 24), null);
  assert.equal(U.mmps(838, 0), null);
  assert.equal(U.mmps(1000, 100000), 10000);
  assert.equal(U.fmtSpeed(24.6123), '24.61');
});

test('units: car lengths per scale and a margin in car lengths', () => {
  assert.equal(U.carLengthMm(24), 196);
  assert.equal(U.carLengthMm(64), 73);
  // 0.0218 s at 11 000 mm/s = 239.8 mm, with a 200 mm car = 1.2 car lengths
  assert.ok(Math.abs(U.carLengths(21800, 11000, 200) - 1.199) < 1e-9);
  assert.equal(U.carLengths(21800, null, 200), null);
  assert.equal(U.carLengths(21800, 11000, 0), null);
});

test('profile: the defaults of ENGINE-SPEC.md', () => {
  const d = P.clean();
  assert.equal(d.tree, 'full');
  assert.equal(d.amberMs, 500);
  assert.equal(d.proDelayMs, 400);
  assert.equal(d.ambersStayLit, false);
  assert.equal(d.redShowsStaging, false);
  assert.equal(d.handicap, 'none');
  assert.equal(d.startBy, 'director');
  assert.equal(d.autoArm, 'threeBulbs');
  assert.equal(d.autoTimeoutMs, 10000);
  assert.equal(d.stageHoldMs, 600);
  assert.deepEqual(d.randomDelayMs, [600, 1100]);
  assert.equal(d.prestageLimitMs, 0);
  assert.equal(d.stageLimitMs, 0);
  assert.equal(d.shotClockMs, 90000);
  assert.equal(d.repairPauseMs, 120000);
  assert.equal(d.overshoot, 'recoverable');
  assert.equal(d.courtesy, 'off');
  assert.equal(d.deepStage, 'allowed');
  assert.equal(d.guardBeam, false);
  assert.equal(d.etStart, 'stageRelease');
  assert.equal(d.speedFrom, 'trap');
  assert.equal(d.decimals, 4);
  assert.equal(d.rtDecimals, 3);
  assert.equal(d.lockoutMs.finish, 300);
  assert.deepEqual(d.etWindow, [0, 0]);
  assert.deepEqual(d.order, ['deslot', 'redLight', 'breakout']);
  assert.equal(d.bothRedLight, 'firstLoses');
  assert.equal(d.deslotAfterFinish, 'ignore');
  assert.equal(d.unclear, 'rerun');
  assert.equal(d.noShow, 'opponentWins');
  assert.equal(d.winBy, 'firstToFinish');
  assert.equal(d.breakout, false);
  assert.equal(d.bothBreakout, 'closestToDial');
  assert.deepEqual(d.tie, ['rt', 'rerun']);
  assert.equal(d.laneChoice, 'betterLastEt');
  assert.equal(d.byeRun, 'mustStage');
  assert.equal(d.passBye, 'losesLaneChoice');
  assert.equal(d.powerOn, 'always');
  assert.equal(d.cutOnFoul, true);
  assert.equal(d.cutAfterFinishMs, 0);
  assert.equal(d.launch, 'driver');
  assert.equal(d.backupPct, 2);
  assert.deepEqual(d.qualifyTie, ['et', 'speed', 'rt']);
});

test('profile: clean() clamps numbers, refuses unknown values and completes lists', () => {
  const p = P.clean({
    tree: 'pro',
    amberMs: 5,
    proDelayMs: '450',
    startBy: 'magic',
    randomDelayMs: [1200, 700],
    order: ['redLight', 'nonsense'],
    tie: ['et', 'et', 'bogus'],
    lockoutMs: { finish: 20, s60: 'x' },
    decimals: 9,
    backupPct: -3,
    ambersStayLit: 'yes',
    points: { rounds: [1, 2, 3] }
  });
  assert.equal(p.tree, 'pro');
  assert.equal(p.amberMs, 100, 'clamped to the minimum');
  assert.equal(p.proDelayMs, 450, 'a number in text');
  assert.equal(p.startBy, 'director', 'unknown: the default');
  assert.deepEqual(p.randomDelayMs, [700, 1200], 'a range the wrong way round is turned');
  assert.deepEqual(p.order, ['redLight', 'deslot', 'breakout'], 'the missing fouls are added after, in the default order');
  assert.deepEqual(p.tie, ['et']);
  assert.equal(p.lockoutMs.finish, 20);
  assert.equal(p.lockoutMs.s60, 300);
  assert.equal(p.decimals, 4);
  assert.equal(p.backupPct, 0);
  assert.equal(p.ambersStayLit, true);
  assert.deepEqual(p.points.rounds, [1, 2, 3]);
  assert.deepEqual(p.points.qualifying, [5, 4, 3, 2, 1]);
  assert.equal(P.clean({ lockoutMs: 50 }).lockoutMs.stage, 50, 'one number: every beam');
  assert.deepEqual(P.clean(null), P.clean({}));
  assert.deepEqual(
    P.clean(P.clean({ tree: 'pro', order: ['breakout'] })),
    P.clean({ tree: 'pro', order: ['breakout'] }),
    'clean is stable'
  );
});

test('profile: the ready-made profiles and the plain-words description', () => {
  const ids = P.READY.map((p: { id: string }) => p.id);
  assert.deepEqual(ids, ['home', 'pro', 'bracket', 'index', 'proxy', 'racehaven', 'match']);
  assert.equal(P.ready('bracket').handicap, 'dial');
  assert.equal(P.ready('bracket').breakout, true);
  assert.equal(P.ready('index').handicap, 'index');
  assert.equal(P.ready('proxy').launch, 'relay');
  assert.equal(P.ready('pro').tree, 'pro');
  assert.equal(P.ready('racehaven').shotClockMs, 90000);
  assert.equal(P.ready('nope'), null);
  const words = P.describe(P.ready('pro')).join(' ');
  assert.match(words, /Pro tree: all three ambers light together, green 0\.4 s later/);
  assert.match(words, /Auto-start: arms when one car is staged and the other prestaged; the tree starts 0\.6 s–1\.1 s after/);
  assert.match(P.describe({}).join(' '), /Full tree: the ambers light one after another, 0\.5 s apart/);
  assert.match(P.describe({ breakout: true }).join(' '), /breakout and loses/);
  assert.match(P.describe({ overshoot: 'dq' }).join(' '), /disqualification/);
  assert.match(P.describe({ etStart: 'startTrigger' }).join(' '), /triggers the start beam/);
  assert.ok(
    P.describe({}).every((s: string) => /[.)]$/.test(s)),
    'every sentence ends'
  );
});

test('strip: recommended beams for 1/24 1/8 mile (the Clubhouse Strip)', () => {
  const s = S.SAMPLE;
  assert.equal(s.scale, 24);
  assert.equal(s.timedFt, 660);
  const pos = (r: string) => S.posOf(s, 'L', r);
  assert.equal(pos('prestage'), -20);
  assert.equal(pos('stage'), 0);
  assert.equal(pos('s60'), 762);
  assert.equal(pos('s330'), 4191);
  assert.equal(pos('s660'), null, 'the 1/8 split is the finish on a 1/8-mile strip');
  assert.equal(pos('s1000'), null);
  assert.equal(pos('trapIn'), 7544);
  assert.equal(pos('finish'), 8382);
  assert.equal(S.between(s, 'L', 'trapIn', 'finish'), 838, 'the speed trap: the last 66 scale ft');
  assert.deepEqual(S.splitRoles(s, 'L'), ['s60', 's330', 'trapIn']);
  assert.deepEqual(S.beamsOf(s, 'R'), S.beamsOf(s, 'L'), 'both lanes alike');
  assert.equal(S.label('finish', s), 'ET · 1/8');
  assert.equal(S.label('finish', S.create({ timedFt: 1320 })), 'ET');
  assert.deepEqual(S.validate(s), []);
});

test('strip: other scales and distances, room needed, the run timeout', () => {
  const ho = S.create({
    scale: 'HO',
    timedFt: 1320,
    roles: ['prestage', 'stage', 'start', 's60', 's330', 's660', 's1000', 'trapIn', 'finish']
  });
  assert.equal(S.posOf(ho, 'L', 'prestage'), -8, '20 mm at 1/24 is 7.5 mm at HO');
  assert.equal(S.posOf(ho, 'L', 'start'), 2);
  assert.equal(S.posOf(ho, 'L', 'finish'), 6287, 'HO quarter mile: 20 ft 7.5 in');
  assert.equal(S.posOf(ho, 'L', 's660'), 3143);
  assert.equal(S.posOf(ho, 'L', 's1000'), 4763);
  assert.equal(S.stagingCount(ho, 'L'), 3);
  const r = S.room(S.SAMPLE);
  assert.equal(r.timedMm, 8382);
  assert.equal(r.stagingMm, S.SAMPLE.carLengthMm * 2, 'staging area: two car lengths');
  assert.equal(r.totalMm, r.stagingMm + r.timedMm + r.shutdownMm);
  assert.equal(S.maxRunUs(S.SAMPLE), 8382000);
  assert.equal(S.maxRunUs(S.create({ scale: 64, timedFt: 660 })), 3143000);
  // roles: stage and prestage
  const two = S.create({ roles: ['stage', 'finish'] });
  assert.equal(S.stageRole(two, 'L'), 'stage');
  assert.equal(S.prestageRole(two, 'L'), null);
  const preOnly = S.create({ roles: ['prestage', 'finish'] });
  assert.equal(S.stageRole(preOnly, 'L'), 'prestage', 'a strip with only a prestage beam stages on it');
  assert.equal(S.prestageRole(preOnly, 'L'), null);
});

test('strip: validate() finds missing and misplaced beams; clean() fills a half strip', () => {
  const bad = S.clean({
    beams: {
      L: [
        { role: 'stage', posMm: 0 },
        { role: 's60', posMm: 900 },
        { role: 's330', posMm: 800 }
      ],
      R: [{ role: 'finish', posMm: 8000 }]
    }
  });
  const texts = S.validate(bad).map((p: { text: string }) => p.text);
  assert.ok(texts.some((t: string) => /Left lane: there is no finish beam/.test(t)));
  assert.ok(texts.some((t: string) => /Left lane: 330 ft \(800 mm\) must be after 60 ft \(900 mm\)/.test(t)));
  assert.ok(texts.some((t: string) => /Right lane: there is no stage beam/.test(t)));
  const half = S.clean({
    beams: {
      L: [
        { role: 'stage', posMm: 0 },
        { role: 'finish', posMm: 5000 },
        { role: 'finish', posMm: 6000 },
        { role: 'bogus', posMm: 1 }
      ]
    }
  });
  assert.deepEqual(
    half.beams.L,
    [
      { role: 'stage', posMm: 0 },
      { role: 'finish', posMm: 5000 }
    ],
    'one beam per role, known roles only'
  );
  assert.deepEqual(half.beams.R, half.beams.L, 'the other lane copies it');
  assert.ok(
    S.validate(
      S.clean({
        beams: {
          L: [
            { role: 'stage', posMm: 0 },
            { role: 'finish', posMm: 10 }
          ]
        }
      })
    ).some((p: { text: string }) => /too close/.test(p.text))
  );
});

test('tree: Full tree (ambers 0.5 s apart, green at 1.5 s) and Pro tree (green 0.4 s after the ambers)', () => {
  const full = T.schedule(P.clean({}));
  assert.deepEqual(full.L.amberOn, [0, 500000, 1000000]);
  assert.deepEqual(full.L.amberOff, [500000, 1000000, 1500000], 'each amber goes out when the next lights');
  assert.equal(full.L.green, 1500000);
  assert.equal(full.endUs, 1500000);
  const stay = T.schedule(P.clean({ ambersStayLit: true }));
  assert.deepEqual(stay.L.amberOff, [1500000, 1500000, 1500000], 'ambersStayLit: until green');
  const pro = T.schedule(P.clean({ tree: 'pro' }));
  assert.deepEqual(pro.R.amberOn, [0, 0, 0]);
  assert.equal(pro.R.green, 400000);
  assert.equal(T.schedule(P.clean({ tree: 'pro', proDelayMs: 500 })).L.green, 500000);
  assert.equal(T.schedule(P.clean({ amberMs: 400 })).L.green, 1200000);
});

test('tree: handicap (dial / index) gives the slower dial the earlier green; none ignores dials', () => {
  const p = P.clean({ handicap: 'dial' });
  const s = T.schedule(p, { L: 1150000, R: 1100000 });
  assert.equal(s.L.offsetUs, 0, 'the slower dial starts first');
  assert.equal(s.R.offsetUs, 50000);
  assert.equal(s.R.green - s.L.green, 50000);
  assert.deepEqual(T.offsets(P.clean({ handicap: 'index' }), { L: 1000000, R: 1020000 }), { L: 20000, R: 0 });
  assert.deepEqual(T.offsets(P.clean({}), { L: 1000000, R: 1020000 }), { L: 0, R: 0 });
  assert.deepEqual(T.offsets(p, { L: 1000000, R: null }), { L: 0, R: 0 }, 'a missing dial: no handicap');
});

test('tree: bulbs at a moment (staging, ambers, green, red light, deep stage, redShowsStaging)', () => {
  const s = T.schedule(P.clean({}));
  const st = { prestaged: true, staged: true };
  assert.deepEqual(T.bulbs(null, 'L', null, st), { prestage: true, stage: true, amber: [false, false, false], green: false, red: false });
  assert.deepEqual(T.bulbs(s, 'L', 600000, st).amber, [false, true, false]);
  assert.deepEqual(T.bulbs(s, 'L', 1499999, st).amber, [false, false, true]);
  assert.equal(T.bulbs(s, 'L', 1500000, st).green, true);
  assert.deepEqual(T.bulbs(s, 'L', 1500000, st).amber, [false, false, false]);
  assert.equal(T.bulbs(s, 'L', 0, { prestaged: true, staged: true, deep: true }).prestage, false, 'deep: the prestage bulb goes out');
  const red = T.bulbs(s, 'L', 1600000, { ...st, red: true });
  assert.deepEqual(
    red,
    { prestage: false, stage: false, amber: [false, false, false], green: false, red: true },
    'only the red bulb burns'
  );
  const red2 = T.bulbs(s, 'L', 1600000, { ...st, red: true }, { redShowsStaging: true });
  assert.equal(red2.stage, true);
  assert.equal(red2.green, false, 'a red-lit lane never shows green');
  const pro = T.schedule(P.clean({ tree: 'pro' }));
  assert.deepEqual(T.bulbs(pro, 'R', 100, st).amber, [true, true, true]);
  assert.deepEqual(T.changes(pro), [0, 400000]);
});
