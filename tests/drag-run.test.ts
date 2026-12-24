// SlotForge Stage drag engine: one run (renderer/drag/run.ts): staging, the tree start, timing, fouls and the commands, option by option.
// Every time is in µs. The strip is the Clubhouse Strip (1/24, 1/8 mile) unless a test gives another.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/drag/run.js');
const S = require('../renderer/drag/strip.js');
const U = require('../renderer/drag/units.js');

type Lane = 'L' | 'R';
interface Cmd {
  cmd: string;
  lane?: Lane;
  on?: boolean;
  at?: number;
  state?: string;
  foul?: string;
  start?: number;
  greens?: Record<Lane, number>;
  relay?: boolean;
}
interface Figures {
  s60?: number;
  s330?: number;
  et: number;
  mph?: number;
  finishClear?: number;
}
const REF: Record<Lane, Figures & { rt: number }> = {
  L: { rt: 43000, s60: 392100, s330: 811400, et: 1087400, mph: 24.61 },
  R: { rt: 71000, s60: 387400, s330: 802000, et: 1081200, mph: 24.93 }
};

function harness(profile: Record<string, unknown> = {}, o: { strip?: unknown; rnd?: () => number; pair?: unknown; dials?: unknown } = {}) {
  const run = R.create({ profile, strip: o.strip, rnd: o.rnd || (() => 0.5) });
  const cmds: Cmd[] = [];
  const take = (c: Cmd[]) => {
    cmds.push(...c);
    return c;
  };
  const strip = run.strip;
  const pos = (lane: Lane, role: string) => S.posOf(strip, lane, role);
  const h = {
    run,
    cmds,
    strip,
    call: (t = 0) =>
      take(run.call(o.pair || { L: { id: 'jeroen', name: 'Jeroen Bakker' }, R: { id: 'sanne', name: 'Sanne de Vries' } }, t, o.dials)),
    open: (t = 1000) => take(run.startStaging(t)),
    ev: (lane: Lane, role: string, edge: 'block' | 'clear', us: number) => take(run.sensor({ lane, role, edge, us })),
    // prestage at `at`, stage 100 ms later
    stage(lane: Lane, at: number) {
      if (pos(lane, 'prestage') !== null) h.ev(lane, 'prestage', 'block', at);
      h.ev(lane, 'stage', 'block', at + 100000);
    },
    go: (t: number, force = false) => take(run.go(t, { force })),
    tick: (t: number) => take(run.tick(t)),
    green: (lane: Lane, us: number) => take(run.treeGreen(lane, us)),
    // a pass whose stage beam releases at `release`
    pass(lane: Lane, release: number, f: Figures, o2: { deep?: boolean; skip?: string[] } = {}) {
      const skip = o2.skip || [];
      if (!o2.deep && pos(lane, 'prestage') !== null && !skip.includes('prestage')) h.ev(lane, 'prestage', 'clear', release - 5000);
      if (pos(lane, 'start') !== null) h.ev(lane, 'start', 'block', release - 4000);
      if (!skip.includes('stage')) h.ev(lane, 'stage', 'clear', release);
      if (pos(lane, 'guard') !== null) h.ev(lane, 'guard', 'block', release + 2000);
      if (f.s60 && pos(lane, 's60') !== null) h.ev(lane, 's60', 'block', release + f.s60);
      if (f.s330 && pos(lane, 's330') !== null) h.ev(lane, 's330', 'block', release + f.s330);
      if (f.mph && pos(lane, 'trapIn') !== null) {
        const trap = S.between(strip, lane, 'trapIn', 'finish');
        h.ev(lane, 'trapIn', 'block', release + f.et - Math.round((trap / U.mphToMmps(f.mph)) * 1e6));
      }
      if (!skip.includes('finish')) h.ev(lane, 'finish', 'block', release + f.et);
      if (f.finishClear) h.ev(lane, 'finish', 'clear', release + f.et + f.finishClear);
    },
    // both lanes staged and the tree started at t; gives the green moments
    ready(t = 3000000) {
      h.call(0);
      if (run.state === 'called') h.open(1000);
      h.stage('L', 1000000);
      h.stage('R', 1500000);
      h.go(t);
      return { L: run.result().lanes.L.green as number, R: run.result().lanes.R.green as number };
    },
    judge: () => {
      const j = run.judge();
      take(j.commands);
      return j.verdict;
    },
    lane: (l: Lane) => run.result().lanes[l],
    find: (cmd: string, f: (c: Cmd) => boolean = () => true) => cmds.filter(c => c.cmd === cmd && f(c))
  };
  return h;
}

test('the reference holeshot pass: Left RT 0.043 ET 1.0874 beats Right RT 0.071 ET 1.0812 by 0.0218', () => {
  const h = harness({ tree: 'pro' });
  const g = h.ready();
  assert.equal(g.L, 3400000, 'Pro tree: green 0.4 s after the tree start');
  h.pass('L', g.L + REF.L.rt, REF.L);
  h.pass('R', g.R + REF.R.rt, REF.R);
  assert.equal(h.run.state, 'finished');
  const v = h.judge();
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'holeshot');
  assert.equal(v.mov.us, 21800);
  assert.equal(U.fmt(v.mov.us), '0.0218');
  assert.equal(v.perLane.L.rt, 43000);
  assert.equal(v.perLane.L.et, 1087400);
  assert.equal(v.perLane.L.package, 1130400);
  assert.equal(v.perLane.R.package, 1152200);
  assert.equal(v.perLane.L.splits.s60, 392100);
  assert.equal(v.perLane.R.splits.s330, 802000);
  assert.equal(U.fmtSpeed(v.perLane.L.speed.realMph), '24.61');
  assert.equal(U.fmtSpeed(v.perLane.R.speed.realMph), '24.93');
  assert.ok(v.mov.carLengths > 1 && v.mov.carLengths < 1.5);
  assert.equal(h.run.state, 'judged');
  assert.deepEqual(h.find('win'), [{ cmd: 'win', lane: 'L', at: g.R + REF.R.rt + REF.R.et }]);
  // the same pass with a faster RT for Right: Right wins on a lower ET (not a holeshot)
  const h2 = harness({ tree: 'pro' });
  const g2 = h2.ready();
  h2.pass('L', g2.L + 43000, REF.L);
  h2.pass('R', g2.R + 40000, REF.R);
  const v2 = h2.judge();
  assert.equal(v2.winner, 'R');
  assert.equal(v2.reason, 'faster');
});

test('states: idle → called → prestage → staged → tree → running → finished → judged, with state commands', () => {
  const h = harness({});
  assert.equal(h.run.state, 'idle');
  h.call(0);
  assert.equal(h.run.state, 'called', 'startBy director: staging waits for the director');
  h.stage('L', 500);
  assert.equal(h.run.state, 'called', 'a car on the beams before staging opens changes nothing yet');
  h.open(1000);
  assert.equal(h.run.state, 'prestage', 'staging opens and reads the beams as they are');
  assert.equal(h.run.snapshot(1000).lanes.L.staged, true);
  h.stage('R', 2000000);
  assert.equal(h.run.state, 'staged');
  assert.deepEqual(h.go(2500000).length > 0, true);
  assert.equal(h.run.state, 'tree');
  h.tick(2500000 + 1500000);
  assert.equal(h.run.state, 'running', 'running from the green');
  h.pass('L', 4040000, REF.L);
  h.pass('R', 4070000, REF.R);
  assert.equal(h.run.state, 'finished');
  h.judge();
  assert.equal(h.run.state, 'judged');
  const states = h.find('state').map(c => c.state);
  assert.deepEqual(states, ['called', 'prestage', 'staged', 'tree', 'running', 'finished', 'judged']);
  assert.deepEqual(h.run.call({ L: { id: 'x' } }, 9e9), [], 'a run is called once');
});

test('go() needs a staged car unless forced; a lane not staged at the tree is red (prestaged) or a no-show', () => {
  const h = harness({});
  h.call(0);
  h.open(1000);
  assert.deepEqual(h.go(2000), [], 'nobody staged: the tree does not start');
  h.stage('L', 10000);
  h.ev('R', 'prestage', 'block', 20000);
  h.go(500000);
  assert.equal(h.run.state, 'tree');
  assert.equal(h.lane('R').red, true, 'prestaged but not staged when the tree started: red light');
  assert.equal(h.lane('R').stagedAtTree, false);
  assert.ok(h.find('foul', c => c.lane === 'R' && c.foul === 'redLight').length === 1);
  const h2 = harness({});
  h2.call(0);
  h2.open(1000);
  h2.stage('L', 10000);
  h2.go(500000);
  assert.equal(h2.lane('R').noShow, true, 'never prestaged: no-show');
  h2.pass('L', 500000 + 1500000 + 50000, REF.L);
  assert.equal(h2.run.state, 'finished');
  const v = h2.judge();
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'noShow');
});

test('red light: leaving before green is a red light (negative RT), the power of that lane is cut', () => {
  const h = harness({});
  const g = h.ready();
  h.pass('L', g.L - 6000, REF.L);
  h.pass('R', g.R + 71000, REF.R);
  const v = h.judge();
  assert.equal(v.perLane.L.rt, -6000);
  assert.equal(U.fmtRt(v.perLane.L.rt), '-0.006');
  assert.deepEqual(v.perLane.L.fouls, ['redLight']);
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'redLight');
  assert.ok(h.find('power', c => c.lane === 'L' && c.on === false).length === 1, 'cutOnFoul: the red-lit lane loses power');
  assert.equal(h.find('power', c => c.lane === 'R' && c.on === false).length, 0);
  // a red light is decided at the moment of leaving, before any finish
  const h2 = harness({});
  const g2 = h2.ready();
  h2.ev('L', 'prestage', 'clear', g2.L - 20000);
  h2.ev('L', 'stage', 'clear', g2.L - 15000);
  assert.equal(h2.run.snapshot(g2.L - 15000).lanes.L.red, true);
  assert.equal(h2.run.snapshot(g2.L - 15000).lanes.L.bulbs.red, true);
});

test('red light: cutOnFoul false keeps the power on; redToleranceMs allows a small negative RT', () => {
  const h = harness({ cutOnFoul: false });
  const g = h.ready();
  h.pass('L', g.L - 6000, REF.L);
  assert.equal(h.find('power', c => c.on === false).length, 0);
  assert.equal(h.lane('L').red, true);
  const h2 = harness({ redToleranceMs: 10 });
  const g2 = h2.ready();
  h2.pass('L', g2.L - 6000, REF.L);
  h2.pass('R', g2.R + 71000, REF.R);
  assert.equal(h2.lane('L').red, false, 'within the tolerance');
  assert.equal(h2.judge().winner, 'L');
});

test('both red: the first to red-light loses (bothRedLight firstLoses), or the pair runs again (rerun)', () => {
  const h = harness({});
  const g = h.ready();
  h.pass('L', g.L - 3000, REF.L);
  h.pass('R', g.R - 9000, REF.R);
  const v = h.judge();
  assert.equal(v.winner, 'L', 'Right left first');
  assert.equal(v.reason, 'redLight');
  const h2 = harness({ bothRedLight: 'rerun' });
  const g2 = h2.ready();
  h2.pass('L', g2.L - 3000, REF.L);
  h2.pass('R', g2.R - 9000, REF.R);
  const v2 = h2.judge();
  assert.equal(v2.winner, null);
  assert.equal(v2.reason, 'rerun');
  assert.equal(v2.rerun, true);
  // the same moment: unclear → rerun
  const h3 = harness({ cutOnFoul: false });
  const g3 = h3.ready();
  h3.pass('L', g3.L - 5000, REF.L);
  h3.pass('R', g3.R - 5000, REF.R);
  assert.equal(h3.judge().reason, 'rerun');
});

test('first or worse: a deslot is worse than a red light (the red-lit car is reinstated); the profile order can say otherwise', () => {
  const h = harness({ cutOnFoul: false });
  const g = h.ready();
  h.pass('L', g.L - 6000, REF.L);
  h.pass('R', g.R + 50000, { s60: 390000, et: 1080000 }, { skip: ['finish'] });
  h.run.deslot('R', g.R + 700000);
  const v = h.judge();
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'deslot');
  assert.deepEqual(v.perLane.L.fouls, ['redLight']);
  assert.deepEqual(v.perLane.R.fouls, ['deslot']);
  const h2 = harness({ cutOnFoul: false, order: ['redLight', 'deslot', 'breakout'] });
  const g2 = h2.ready();
  h2.pass('L', g2.L - 6000, REF.L);
  h2.pass('R', g2.R + 50000, { et: 1080000 }, { skip: ['finish'] });
  h2.run.deslot('R', g2.R + 700000);
  assert.equal(h2.judge().winner, 'R', 'red light worst: the deslotted car wins');
});

test('deslot: the director button before the finish; both deslot: the first loses; a deslot before the tree is ignored', () => {
  const h = harness({});
  h.call(0);
  h.open(1000);
  h.stage('L', 10000);
  h.run.deslot('L', 20000);
  assert.deepEqual(h.lane('L').warnings, ['deslotInStaging']);
  assert.equal(h.lane('L').deslot, false);
  h.stage('R', 30000);
  h.go(500000);
  const gL = h.lane('L').green;
  h.pass('L', gL + 40000, REF.L, { skip: ['finish'] });
  h.pass('R', gL + 60000, REF.R, { skip: ['finish'] });
  h.run.deslot('R', gL + 500000);
  h.run.deslot('L', gL + 600000);
  assert.equal(h.run.state, 'finished');
  const v = h.judge();
  assert.equal(v.winner, 'L', 'Right deslotted first');
  assert.equal(v.reason, 'deslot');
});

test('deslot after the finish: ignored by default, counts with deslotAfterFinish counts', () => {
  for (const [opt, winner, reason] of [
    ['ignore', 'L', 'holeshot'],
    ['counts', 'R', 'deslot']
  ]) {
    const h = harness({ tree: 'pro', deslotAfterFinish: opt });
    const g = h.ready();
    h.pass('L', g.L + REF.L.rt, REF.L);
    h.run.deslot('L', g.L + 1400000);
    h.pass('R', g.R + REF.R.rt, REF.R);
    assert.equal(h.lane('L').deslotAfterFinish, true);
    const v = h.judge();
    assert.equal(v.winner, winner, opt);
    assert.equal(v.reason, reason, opt);
  }
});

test('overshoot dq: rolling through the stage beam while staging disqualifies', () => {
  const h = harness({ overshoot: 'dq' });
  h.call(0);
  h.open(1000);
  h.stage('L', 10000);
  h.ev('L', 'prestage', 'clear', 200000); // deep
  h.ev('L', 'stage', 'clear', 300000); // and through
  assert.equal(h.lane('L').dq, true);
  assert.equal(h.lane('L').dqWhy, 'overshoot');
  assert.ok(h.find('power', c => c.lane === 'L' && c.on === false).length === 1);
  h.stage('R', 400000);
  assert.equal(h.run.state, 'staged', 'the other lane runs alone');
  h.go(1000000);
  h.pass('R', h.lane('R').green + 50000, REF.R);
  const v = h.judge();
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'dq');
  // a timed beam blocked during staging is through as well; backing out (prestage still blocked) is not
  const h2 = harness({ overshoot: 'dq' });
  h2.call(0);
  h2.open(1000);
  h2.stage('L', 10000);
  h2.ev('L', 'stage', 'clear', 200000);
  assert.equal(h2.lane('L').dq, false, 'stage clears with the prestage beam blocked: backing out');
  assert.equal(h2.run.snapshot(200000).lanes.L.staged, false);
  h2.ev('R', 's60', 'block', 250000);
  assert.equal(h2.lane('R').dq, true);
});

test('overshoot recoverable: a temporary red until the car backs up; still through when the tree starts is a red light', () => {
  const h = harness({});
  h.call(0);
  h.open(1000);
  h.stage('L', 10000);
  h.stage('R', 20000);
  h.ev('L', 'prestage', 'clear', 200000);
  h.ev('L', 'stage', 'clear', 300000);
  let snap = h.run.snapshot(300000);
  assert.equal(snap.lanes.L.rolledOut, true);
  assert.equal(snap.lanes.L.red, true, 'temporary red');
  assert.equal(snap.lanes.L.bulbs.red, true);
  assert.equal(h.lane('L').dq, false);
  assert.equal(h.run.state, 'prestage');
  h.ev('L', 'stage', 'block', 400000); // backs up onto the stage beam
  snap = h.run.snapshot(400000);
  assert.equal(snap.lanes.L.rolledOut, false);
  assert.equal(snap.lanes.L.red, false);
  assert.equal(h.run.state, 'staged');
  // through again, and the director starts the tree anyway
  h.ev('L', 'stage', 'clear', 500000);
  h.go(600000, true);
  assert.equal(h.lane('L').red, true);
  assert.ok(h.lane('L').rt < 0, 'the leave is the rollout moment, before the green');
  h.pass('R', h.lane('R').green + 70000, REF.R);
  const v = h.judge();
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'redLight');
});

test('overshoot with a start beam: blocking the start beam while staging is through', () => {
  const strip = S.create({ roles: ['prestage', 'stage', 'start', 's60', 'trapIn', 'finish'] });
  const h = harness({}, { strip });
  h.call(0);
  h.open(1000);
  h.stage('L', 10000);
  h.ev('L', 'start', 'block', 200000);
  assert.equal(h.run.snapshot(200000).lanes.L.rolledOut, true);
  h.ev('L', 'start', 'clear', 300000);
  assert.equal(h.run.snapshot(300000).lanes.L.rolledOut, false, 'back off the start beam, still on the stage beam');
});

test('deep stage: allowed (staged, prestage bulb off) or not allowed (not staged until the car backs up)', () => {
  const h = harness({});
  h.call(0);
  h.open(1000);
  h.stage('L', 10000);
  h.ev('L', 'prestage', 'clear', 300000);
  let s = h.run.snapshot(300000).lanes.L;
  assert.equal(s.deep, true);
  assert.equal(s.staged, true);
  assert.equal(s.bulbs.prestage, false, 'the deep-stage indicator: the prestage bulb goes out');
  assert.equal(s.bulbs.stage, true);
  const h2 = harness({ deepStage: 'notAllowed' });
  h2.call(0);
  h2.open(1000);
  h2.stage('L', 10000);
  h2.stage('R', 20000);
  h2.ev('L', 'prestage', 'clear', 300000);
  s = h2.run.snapshot(300000).lanes.L;
  assert.equal(s.deep, true);
  assert.equal(s.staged, false);
  assert.ok(s.warnings.includes('deep'));
  assert.equal(h2.run.state, 'prestage');
  h2.ev('L', 'prestage', 'block', 400000);
  assert.equal(h2.run.state, 'staged', 'backed up: staged');
});

test('ET start: stage release (default), prestage release, start trigger', () => {
  const strip = S.create({ roles: ['prestage', 'stage', 'start', 's60', 's330', 'trapIn', 'finish'] });
  const figs = { s60: 392100, et: 1087400 };
  const expect: Record<string, { leaveFrom: string; offset: number }> = {
    stageRelease: { leaveFrom: 'stage', offset: 0 },
    prestageRelease: { leaveFrom: 'prestage', offset: -5000 },
    startTrigger: { leaveFrom: 'start', offset: -4000 }
  };
  for (const [etStart, e] of Object.entries(expect)) {
    const h = harness({ etStart }, { strip });
    const g = h.ready();
    h.pass('L', g.L + 50000, figs);
    h.pass('R', g.R + 60000, figs);
    const d = h.lane('L');
    assert.equal(d.leaveFrom, e.leaveFrom, etStart);
    assert.equal(d.rt, 50000 + e.offset, etStart + ': RT ends at the leave');
    assert.equal(d.et, 1087400 - e.offset, etStart + ': ET starts at the leave');
    assert.equal(d.splits.s60, 392100 - e.offset);
  }
});

test('ET start falls back by sensor count when the strip lacks the beam (research.md §2)', () => {
  // no start beam, two staging beams: start trigger → prestage release
  const h = harness({ etStart: 'startTrigger' });
  const g = h.ready();
  h.pass('L', g.L + 50000, REF.L);
  assert.equal(h.lane('L').leaveFrom, 'prestage');
  // one staging beam: stage release
  const one = S.create({ roles: ['stage', 's60', 'finish'] });
  const h2 = harness({ etStart: 'prestageRelease' }, { strip: one });
  const g2 = h2.ready();
  h2.pass('L', g2.L + 50000, REF.L);
  assert.equal(h2.lane('L').leaveFrom, 'stage');
  assert.equal(h2.lane('L').rt, 50000);
  // a deep car has already left the prestage beam: prestage release falls back to the stage release
  const h3 = harness({ etStart: 'prestageRelease' });
  h3.call(0);
  h3.open(1000);
  h3.stage('L', 10000);
  h3.ev('L', 'prestage', 'clear', 200000);
  h3.stage('R', 300000);
  h3.go(1000000);
  const g3 = h3.lane('L').green;
  h3.pass('L', g3 + 30000, REF.L, { deep: true });
  assert.equal(h3.lane('L').leaveFrom, 'stage');
  assert.equal(h3.lane('L').rt, 30000);
});

test('guard beam: a missed stage release is taken from the guard beam (guardBeam on); without it from another edge, with a warning', () => {
  const strip = S.create({ roles: ['prestage', 'stage', 'guard', 's60', 'trapIn', 'finish'] });
  const h = harness({ guardBeam: true }, { strip });
  const g = h.ready();
  h.pass('L', g.L + 50000, REF.L, { skip: ['stage'] });
  assert.equal(h.lane('L').leaveFrom, 'guard');
  assert.equal(h.lane('L').rt, 52000);
  assert.ok(h.lane('L').warnings.includes('leaveFallback'));
  const h2 = harness({ guardBeam: false }, { strip });
  const g2 = h2.ready();
  h2.pass('L', g2.L + 50000, REF.L, { skip: ['stage'] });
  assert.equal(h2.lane('L').leaveFrom, 'prestage', 'the prestage release as a last resort');
  // no fallback is used while the main edge may still come: the prestage release alone is not yet a leave
  const h3 = harness({});
  const g3 = h3.ready();
  h3.ev('L', 'prestage', 'clear', g3.L - 2000);
  assert.equal(h3.lane('L').red, false, 'the prestage beam released before green, the stage beam not (yet): no red light');
  h3.ev('L', 'stage', 'clear', g3.L + 3000);
  assert.equal(h3.lane('L').red, false);
  assert.equal(h3.lane('L').rt, 3000);
});

test('speed: trap (default), last segment, car length; the trap falls back to the last segment', () => {
  const trap = harness({});
  let g = trap.ready();
  trap.pass('L', g.L + 50000, { s60: 390000, s330: 810000, et: 1087400, mph: 24.61, finishClear: 18000 });
  assert.equal(U.fmtSpeed(trap.lane('L').speed.realMph), '24.61');
  const seg = harness({ speedFrom: 'lastSegment' });
  g = seg.ready();
  seg.pass('L', g.L + 50000, { s60: 390000, s330: 810000, et: 1087400, mph: 24.61 });
  assert.equal(U.fmtSpeed(seg.lane('L').speed.realMph), '24.61', 'the last split before the finish is the trap');
  const noTrap = S.create({ roles: ['prestage', 'stage', 's60', 's330', 'finish'] });
  const seg2 = harness({}, { strip: noTrap });
  g = seg2.ready();
  seg2.pass('L', g.L + 50000, { s60: 390000, s330: 810000, et: 1087400 });
  const mm = S.between(noTrap, 'L', 's330', 'finish');
  assert.ok(Math.abs(seg2.lane('L').speed.mmps - (mm * 1e6) / (1087400 - 810000)) < 1e-6, 'no trap: speed over 330 ft → finish');
  const len = harness({ speedFrom: 'carLength' });
  g = len.ready();
  len.pass('L', g.L + 50000, { s60: 390000, et: 1087400, finishClear: 17818 });
  assert.equal(len.run.state, 'running', 'carLength: waits for the finish clear of the other lane too');
  len.pass('R', g.R + 50000, { s60: 390000, et: 1087400, finishClear: 20000 });
  assert.ok(Math.abs(len.lane('L').speed.mmps - (len.strip.carLengthMm * 1e6) / 17818) < 1e-6);
  assert.equal(len.run.state, 'finished');
});

test('lockout: a bounce on the finish beam; carLength takes the last clear within the lockout', () => {
  const h = harness({ speedFrom: 'carLength', lockoutMs: 30 });
  const g = h.ready();
  const rel = g.L + 50000;
  h.pass('L', rel, { et: 1000000 });
  h.ev('L', 'finish', 'clear', rel + 1000000 + 200); // bounce
  h.ev('L', 'finish', 'block', rel + 1000000 + 400);
  h.ev('L', 'finish', 'clear', rel + 1000000 + 18000); // the tail of the car
  h.pass('R', g.R + 50000, { et: 1100000, finishClear: 20000 });
  assert.ok(Math.abs(h.lane('L').speed.mmps - (h.strip.carLengthMm * 1e6) / 18000) < 1e-6);
  assert.equal(h.lane('L').finishAt, rel + 1000000, 'the re-block within the lockout is not a second finish');
});

test('auto-start (threeBulbs): arms with one car staged and the other prestaged; the tree starts stageHold/random delay after both are staged', () => {
  for (const [r, delay] of [
    [0, 600000],
    [0.5, 850000],
    [0.999999, 1100000]
  ]) {
    const h = harness({ startBy: 'auto' }, { rnd: () => r });
    h.call(0);
    assert.equal(h.run.state, 'prestage', 'auto: staging opens at the call');
    h.ev('L', 'prestage', 'block', 100000);
    h.ev('L', 'stage', 'block', 200000);
    assert.equal(h.run.state, 'prestage', 'one car staged, the other not prestaged: not armed');
    h.ev('R', 'prestage', 'block', 300000);
    assert.equal(h.run.state, 'armed');
    h.ev('R', 'stage', 'block', 400000);
    const at = h.run.next();
    assert.equal(Math.round(at - 400000), delay, `random ${r}`);
    h.tick(at - 1);
    assert.equal(h.run.state, 'armed');
    h.tick(at);
    assert.equal(h.run.state, 'tree');
    assert.equal(h.find('tree')[0].start, at);
  }
  // a minimum stage hold longer than the random draw wins
  const h = harness({ startBy: 'auto', stageHoldMs: 900 }, { rnd: () => 0 });
  h.call(0);
  h.stage('L', 100000);
  h.stage('R', 300000);
  assert.equal(h.run.next() - 400000, 900000);
});

test('auto-start: the timeout starts the tree with a car not staged (red light); backing out disarms; bothStaged arms only when both are', () => {
  const h = harness({ startBy: 'auto', autoTimeoutMs: 8000 });
  h.call(0);
  h.stage('L', 100000);
  h.ev('R', 'prestage', 'block', 1000000);
  assert.equal(h.run.state, 'armed');
  assert.equal(h.run.next(), 1000000 + 8000000);
  h.tick(9000000);
  assert.equal(h.run.state, 'tree');
  assert.equal(h.lane('R').red, true);
  assert.equal(h.lane('R').stagedAtTree, false);
  // disarm
  const h2 = harness({ startBy: 'auto' });
  h2.call(0);
  h2.stage('L', 100000);
  h2.ev('R', 'prestage', 'block', 1000000);
  assert.equal(h2.run.state, 'armed');
  h2.ev('R', 'prestage', 'clear', 2000000);
  assert.equal(h2.run.state, 'prestage', 'the arm condition is gone');
  assert.equal(h2.run.next(), 90000000, 'only the shot clock is waiting');
  // bothStaged
  const h3 = harness({ startBy: 'auto', autoArm: 'bothStaged' });
  h3.call(0);
  h3.stage('L', 100000);
  h3.ev('R', 'prestage', 'block', 1000000);
  assert.equal(h3.run.state, 'prestage');
  h3.ev('R', 'stage', 'block', 1100000);
  assert.equal(h3.run.state, 'armed');
});

test('countdown: the tree starts countdownMs after both cars are staged', () => {
  const h = harness({ startBy: 'countdown', countdownMs: 3000 });
  h.call(0);
  h.stage('L', 100000);
  h.stage('R', 500000);
  assert.equal(h.run.state, 'armed');
  assert.equal(h.run.next(), 600000 + 3000000);
  h.tick(3600000);
  assert.equal(h.run.state, 'tree');
});

test('staging limits: prestage limit, stage limit, shot clock (no-show / dq), the repair pause stops the clock', () => {
  const h = harness({ prestageLimitMs: 5000 });
  h.call(0);
  h.open(0);
  h.stage('L', 100000);
  h.tick(5000000);
  assert.equal(h.lane('R').dq, true);
  assert.equal(h.lane('R').dqWhy, 'prestageLimit');
  const h2 = harness({ stageLimitMs: 2000 });
  h2.call(0);
  h2.open(0);
  h2.stage('L', 100000);
  h2.ev('R', 'prestage', 'block', 1000000);
  assert.equal(h2.run.next(), 3000000);
  h2.tick(3000000);
  assert.equal(h2.lane('R').dqWhy, 'stageLimit');
  const h3 = harness({ shotClockMs: 90000 });
  h3.call(0);
  h3.open(0);
  h3.stage('L', 100000);
  assert.equal(h3.run.snapshot(30000000).shotClockLeftUs, 60000000);
  h3.tick(90000000);
  assert.equal(h3.lane('R').noShow, true, 'never prestaged when the shot clock ran out: no-show');
  assert.equal(h3.run.state, 'staged', 'the staged car runs alone');
  const h4 = harness({ shotClockMs: 90000, repairPauseMs: 120000 });
  h4.call(0);
  h4.open(0);
  h4.stage('L', 100000);
  h4.ev('R', 'prestage', 'block', 200000);
  h4.run.pause(10000000);
  assert.equal(h4.run.snapshot(50000000).shotClockLeftUs, 80000000, 'paused: the clock stands still');
  h4.run.resume(40000000);
  assert.equal(h4.run.next(), 120000000, 'the clock runs 30 s later');
  h4.tick(120000000);
  assert.equal(h4.lane('R').dqWhy, 'shotClock', 'prestaged but not staged: disqualified');
  // the pause ends by itself
  const h5 = harness({ shotClockMs: 90000, repairPauseMs: 60000 });
  h5.call(0);
  h5.open(0);
  h5.run.pause(1000000);
  assert.equal(h5.run.next(), 61000000);
  h5.tick(61000000);
  assert.equal(h5.run.snapshot(61000000).paused, false);
});

test('courtesy staging: warn, warnThenDq', () => {
  const h = harness({ courtesy: 'warn' });
  h.call(0);
  h.open(0);
  h.stage('L', 100000);
  assert.ok(h.lane('L').warnings.includes('courtesy'));
  assert.equal(h.lane('L').dq, false);
  const h2 = harness({ courtesy: 'warnThenDq' });
  h2.call(0);
  h2.open(0);
  h2.stage('L', 100000);
  assert.equal(h2.lane('L').dq, false, 'the first time a warning');
  h2.ev('L', 'stage', 'clear', 300000);
  h2.ev('L', 'stage', 'block', 400000);
  assert.equal(h2.lane('L').dq, true, 'the second time: disqualified');
  assert.equal(h2.lane('L').dqWhy, 'courtesy');
  const h3 = harness({ courtesy: 'warnThenDq' });
  h3.call(0);
  h3.open(0);
  h3.ev('R', 'prestage', 'block', 50000);
  h3.stage('L', 100000);
  assert.deepEqual(h3.lane('L').warnings, [], 'the other car was prestaged: courteous');
});

test('stage limit: a car that was staged longer than the limit and rolls out for a moment gets the whole limit again', () => {
  const h = harness({ stageLimitMs: 2000 });
  h.call(0);
  h.open(0);
  h.stage('L', 100000);
  h.ev('L', 'stage', 'clear', 10000000);
  h.tick(10000001);
  assert.equal(h.lane('L').dq, false);
  assert.equal(h.run.next(), 12000000);
  h.ev('L', 'stage', 'block', 10500000);
  h.tick(20000000);
  assert.equal(h.lane('L').dq, false);
  h.ev('L', 'stage', 'clear', 21000000);
  h.tick(23000000);
  assert.equal(h.lane('L').dqWhy, 'stageLimit');
  // a car that rolls out during a repair pause has the whole limit from the end of the pause, not more
  const p = harness({ stageLimitMs: 2000 });
  p.call(0);
  p.open(0);
  p.stage('L', 100000);
  p.run.pause(5000000);
  p.ev('L', 'stage', 'clear', 8000000);
  p.run.resume(9000000);
  assert.equal(p.run.next(), 11000000);
});

test('power: always / atStage / atGreen, relay launch, cutAfterFinishMs', () => {
  const a = harness({});
  a.call(0);
  assert.deepEqual(
    a.find('power').map(c => [c.lane, c.on, c.at]),
    [
      ['L', true, 0],
      ['R', true, 0]
    ]
  );
  const s = harness({ powerOn: 'atStage' });
  s.call(0);
  assert.deepEqual(
    s.find('power').map(c => [c.lane, c.on]),
    [
      ['L', false],
      ['R', false]
    ],
    'off until staging opens, whatever the run before left on'
  );
  s.open(5000);
  assert.deepEqual(
    s.find('power', c => c.on === true).map(c => [c.lane, c.on, c.at]),
    [
      ['L', true, 5000],
      ['R', true, 5000]
    ]
  );
  const g = harness({ powerOn: 'atGreen', tree: 'pro' });
  const greens = g.ready();
  assert.deepEqual(
    g.find('power').map(c => [c.lane, c.on, c.at]),
    [
      ['L', false, 0],
      ['R', false, 0]
    ],
    'off at the call: the run before left it on (no cut after the finish)'
  );
  assert.equal(g.run.next(), greens.L);
  g.tick(greens.L);
  assert.deepEqual(
    g.find('power', c => c.on === true).map(c => [c.lane, c.on, c.at]),
    [
      ['L', true, greens.L],
      ['R', true, greens.R]
    ]
  );
  const relay = harness({ launch: 'relay', tree: 'pro' });
  relay.ready();
  assert.equal(relay.find('tree')[0].relay, true);
  assert.equal(relay.find('power', c => c.on === true).length, 0, 'relay launch: no power before green');
  // a bye: the empty lane does not stay live either; staging that opens at the call does not make the relay click off and on
  const bye = harness({}, { pair: { L: { id: 'jeroen', name: 'Jeroen Bakker' } } });
  bye.call(0);
  assert.deepEqual(
    bye.find('power').map(c => [c.lane, c.on]),
    [
      ['R', false],
      ['L', true]
    ]
  );
  const auto = harness({ powerOn: 'atStage', startBy: 'auto' });
  auto.call(0);
  assert.deepEqual(
    auto.find('power').map(c => c.on),
    [true, true]
  );
  const cut = harness({ cutAfterFinishMs: 1000, tree: 'pro' });
  const gc = cut.ready();
  cut.pass('L', gc.L + 43000, REF.L);
  cut.pass('R', gc.R + 71000, REF.R);
  const finL = gc.L + 43000 + REF.L.et;
  assert.equal(cut.run.next(), finL + 1000000);
  cut.tick(finL + 1000000);
  assert.deepEqual(
    cut.find('power', c => c.on === false).map(c => [c.lane, c.at]),
    [['L', finL + 1000000]]
  );
});

test('timeouts: a car that never leaves is noStart, one that stops is a deslot, one that passed the trap had its finish missed (review)', () => {
  const h = harness({ maxRunMs: 3000 });
  const g = h.ready();
  h.pass('R', g.R + 60000, REF.R);
  assert.equal(h.run.next(), g.L + 3000000);
  h.tick(g.L + 3000000);
  assert.equal(h.lane('L').noStart, true);
  const v = h.judge();
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'noShow');
  const h2 = harness({ maxRunMs: 3000 });
  const g2 = h2.ready();
  h2.pass('L', g2.L + 40000, { s60: 390000, et: 1000000 }, { skip: ['finish'] });
  h2.pass('R', g2.R + 60000, REF.R);
  h2.tick(g2.L + 3000000);
  assert.equal(h2.lane('L').deslot, true, 'stopped before the trap');
  assert.equal(h2.lane('L').deslotWhy, 'timeout');
  const h3 = harness({ maxRunMs: 3000 });
  const g3 = h3.ready();
  h3.pass('L', g3.L + 40000, REF.L, { skip: ['finish'] });
  h3.pass('R', g3.R + 60000, REF.R);
  h3.tick(g3.L + 3000000);
  assert.equal(h3.run.state, 'review');
  assert.deepEqual(h3.lane('L').problems, ['finishMissed']);
  assert.equal(h3.run.judge().verdict, null, 'under review there is no verdict yet');
  h3.run.deslot('L', g3.L + 3100000);
  assert.equal(h3.run.state, 'finished', 'the director decides: a deslot');
  assert.equal(h3.judge().winner, 'R');
});

test('etWindow: an implausible ET sends the run to review; resolve() accepts it', () => {
  const h = harness({ etWindow: [800, 3000] });
  const g = h.ready();
  h.pass('L', g.L + 40000, { et: 500000 });
  h.pass('R', g.R + 60000, REF.R);
  assert.equal(h.run.state, 'review');
  assert.deepEqual(h.lane('L').problems, ['etWindow']);
  h.run.resolve(g.L + 2000000);
  assert.equal(h.run.state, 'finished');
  assert.equal(h.judge().winner, 'L');
});

test('board green: treeGreen replaces the computed green and re-checks the red light (taken back, power restored)', () => {
  const h = harness({ tree: 'pro' });
  const g = h.ready();
  h.pass('L', g.L - 1000, REF.L);
  assert.equal(h.lane('L').red, true, 'left 1 ms before the computed green');
  h.green('L', g.L - 3000);
  assert.equal(h.lane('L').red, false, 'the real green was 3 ms earlier: no red light');
  assert.equal(h.lane('L').rt, 2000);
  assert.equal(h.lane('L').greenFrom, 'board');
  assert.ok(h.lane('L').warnings.includes('redCleared'));
  const ons = h.cmds.filter(c => c.cmd === 'power' && c.lane === 'L').map(c => c.on);
  assert.deepEqual(ons, [true, false, true]);
  h.pass('R', g.R + 71000, REF.R);
  assert.equal(h.judge().winner, 'L');
  // the other way: a later real green makes an early leave a red light
  const h2 = harness({ tree: 'pro' });
  const g2 = h2.ready();
  h2.pass('L', g2.L + 1000, REF.L);
  assert.equal(h2.lane('L').red, false);
  h2.green('L', g2.L + 2000);
  assert.equal(h2.lane('L').red, true);
});

test('the due green of every lane, told at the tree start: ahead of time it changes no state; both red get exact reaction times', () => {
  const h = harness({ tree: 'pro' });
  const g = h.ready();
  h.green('L', g.L + 5000); // (the board started its tree 5 ms after the app asked)
  h.green('R', g.R + 5000);
  assert.equal(h.run.state, 'tree', 'due is not lit');
  assert.equal(h.run.snapshot(g.L + 4000).lanes.L.bulbs.green, false, 'the screen follows the board');
  assert.equal(h.run.snapshot(g.L + 5000).lanes.L.bulbs.green, true);
  h.pass('L', g.L - 10000, REF.L);
  h.pass('R', g.R + 2000, REF.R); // (after the app's own green, but before the board's)
  assert.equal(h.lane('L').rt, -15000);
  assert.equal(h.lane('R').rt, -3000);
  assert.ok(h.lane('L').red && h.lane('R').red);
  // no red: the run goes 'running' at the board's green
  const h2 = harness({ tree: 'pro' });
  const g2 = h2.ready();
  h2.green('L', g2.L + 5000);
  h2.green('R', g2.R + 5000);
  assert.equal(h2.run.next(), g2.L + 5000);
  h2.tick(g2.L + 4999);
  assert.equal(h2.run.state, 'tree');
  h2.tick(g2.L + 5000);
  assert.equal(h2.run.state, 'running');
});

test('events out of order give the same result as in order', () => {
  const evs: [Lane, string, 'block' | 'clear', number][] = [];
  const rec = harness({ tree: 'pro' });
  const g = rec.ready();
  rec.pass('L', g.L + 43000, REF.L);
  rec.pass('R', g.R + 71000, REF.R);
  for (const e of rec.run.result().events) if (e.us >= g.L - 400000) evs.push([e.lane, e.role, e.edge, e.us]);
  const inOrder = rec.judge();
  const shuffled = evs.slice().sort((a, b) => ((a[3] * 7919) % 1000) - ((b[3] * 7919) % 1000) || a[3] - b[3]);
  const h = harness({ tree: 'pro' });
  h.ready();
  for (const [l, r, e, us] of shuffled) h.ev(l, r, e, us);
  const v = h.judge();
  assert.deepEqual(v.perLane, inOrder.perLane);
  assert.equal(v.winner, inOrder.winner);
  assert.equal(v.mov.us, inOrder.mov.us);
});

test('simultaneous: a dead heat goes to the better RT (tie rt), else a rerun; tie et uses the lower ET', () => {
  const h = harness({ tree: 'pro' });
  const g = h.ready();
  h.pass('L', g.L + 40000, { et: 1100000 });
  h.pass('R', g.R + 50000, { et: 1090000 });
  const v = h.judge();
  assert.equal(v.mov.us, 0);
  assert.equal(v.winner, 'L', 'the better reaction time');
  const h2 = harness({ tree: 'pro', tie: ['et', 'rerun'] });
  const g2 = h2.ready();
  h2.pass('L', g2.L + 40000, { et: 1100000 });
  h2.pass('R', g2.R + 50000, { et: 1090000 });
  assert.equal(h2.judge().winner, 'R');
  const h3 = harness({ tree: 'pro' });
  const g3 = h3.ready();
  h3.pass('L', g3.L + 40000, { et: 1100000 });
  h3.pass('R', g3.R + 40000, { et: 1100000 });
  const v3 = h3.judge();
  assert.equal(v3.reason, 'rerun');
  assert.equal(v3.winner, null);
});

test('bye run: mustStage wins once staged and the tree started; not staged: no winner; free: wins without a run', () => {
  const single = { L: { id: 'pieter' }, R: null };
  const h = harness({}, { pair: single });
  h.call(0);
  h.open(0);
  h.stage('L', 100000);
  assert.equal(h.run.state, 'staged');
  h.go(1000000);
  h.pass('L', h.lane('L').green - 2000, REF.L);
  const v = h.judge();
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'bye', 'a red light on a single run still advances');
  assert.equal(v.loser, null);
  const h2 = harness({ shotClockMs: 1000 }, { pair: single });
  h2.call(0);
  h2.open(0);
  h2.tick(1000000);
  assert.equal(h2.run.state, 'finished');
  const v2 = h2.judge();
  assert.equal(v2.winner, null);
  assert.equal(v2.reason, 'noShow');
  const h3 = harness({ byeRun: 'free', shotClockMs: 1000 }, { pair: single });
  h3.call(0);
  h3.open(0);
  h3.tick(1000000);
  assert.equal(h3.judge().reason, 'bye');
  assert.equal(h3.judge().winner, 'L');
});

test('handicap (bracket): the slower dial gets the earlier green, the first to the finish wins, under the dial is a breakout', () => {
  const pair = { L: { id: 'a', dialUs: 1150000 }, R: { id: 'b', dialUs: 1100000 } };
  const h = harness({ handicap: 'dial', breakout: true }, { pair });
  const g = h.ready();
  assert.equal(g.R - g.L, 50000);
  h.pass('L', g.L + 20000, { et: 1152000 });
  h.pass('R', g.R + 25000, { et: 1101000 });
  let v = h.judge();
  assert.equal(v.winner, 'L');
  assert.equal(v.perLane.L.dialDelta, 2000);
  const h2 = harness({ handicap: 'dial', breakout: true }, { pair });
  const g2 = h2.ready();
  h2.pass('L', g2.L + 20000, { et: 1149000 });
  h2.pass('R', g2.R + 25000, { et: 1101000 });
  v = h2.judge();
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'breakout');
  assert.deepEqual(v.perLane.L.fouls, ['breakout']);
  // dials given at the call override the entries'
  const h3 = harness({ handicap: 'dial' }, { pair, dials: { L: 1100000, R: 1100000 } });
  const g3 = h3.ready();
  assert.equal(g3.R - g3.L, 0);
});

test('abort: a tree abort command, the verdict is a rerun', () => {
  const h = harness({});
  h.ready();
  assert.ok(h.run.snapshot(3100000).lanes.L.bulbs.amber.some(Boolean) || h.run.snapshot(3100000).lanes.L.bulbs.green, 'the tree runs');
  const c = h.run.abort(3100000, 'tree fault');
  for (const t of [3100000, 9000000]) {
    const b = h.run.snapshot(t).lanes.L.bulbs;
    assert.deepEqual([...b.amber, b.green], [false, false, false, false], 'the tree is off, and no green comes later');
  }
  assert.deepEqual(
    c.map((x: Cmd) => x.cmd),
    ['treeAbort', 'power', 'power', 'state']
  );
  assert.equal(h.run.state, 'aborted');
  const v = h.judge();
  assert.equal(v.reason, 'rerun');
  assert.ok(v.notes[0].includes('tree fault'));
});

test('snapshot: the tree bulbs while it runs, live timers, the auto-start moment', () => {
  const h = harness({ startBy: 'auto' }, { rnd: () => 0 });
  h.call(0);
  h.stage('L', 100000);
  h.stage('R', 200000);
  const s0 = h.run.snapshot(250000);
  assert.equal(s0.treeAt, 900000);
  assert.equal(s0.lanes.L.bulbs.stage, true);
  h.tick(900000);
  const s1 = h.run.snapshot(900000 + 600000);
  assert.deepEqual(s1.lanes.L.bulbs.amber, [false, true, false]);
  const g = h.lane('L').green;
  h.ev('L', 'prestage', 'clear', g + 30000);
  h.ev('L', 'stage', 'clear', g + 35000);
  const s2 = h.run.snapshot(g + 535000);
  assert.equal(s2.lanes.L.bulbs.green, true);
  assert.equal(s2.lanes.L.launched, true);
  assert.equal(s2.lanes.L.rt, 35000);
  assert.equal(s2.lanes.L.elapsed, 500000, 'the live ET clock');
  assert.equal(s2.lanes.R.launched, false);
});

test('bad input: unknown lanes and roles, sensor events before the call, non-numbers are ignored', () => {
  const h = harness({});
  assert.deepEqual(h.ev('L', 'stage', 'block', 0), []);
  h.call(0);
  assert.deepEqual(h.run.sensor({ lane: 'X', role: 'stage', edge: 'block', us: 1 }), []);
  assert.deepEqual(h.run.sensor({ lane: 'L', role: 'nose', edge: 'block', us: 1 }), []);
  assert.deepEqual(h.run.sensor({ lane: 'L', role: 'stage', edge: 'up', us: 1 }), []);
  assert.deepEqual(h.run.sensor({ lane: 'L', role: 'stage', edge: 'block', us: Number.NaN }), []);
  assert.deepEqual(h.run.sensor(null), []);
  assert.equal(h.run.result().events.length, 0);
  const one = harness({}, { pair: { L: { id: 'x' } } });
  one.call(0);
  assert.deepEqual(one.ev('R', 'stage', 'block', 5), [], 'a lane without a car');
});

test('a stray finish block before the leave does not hide the real finish; a late event from before the tree start changes nothing', () => {
  const h = harness({ tree: 'pro' });
  const g = h.ready();
  h.ev('L', 'finish', 'block', g.L - 100000); // (noise on the finish beam while the tree runs)
  h.pass('L', g.L + 43000, REF.L);
  h.pass('R', g.R + 71000, REF.R);
  assert.equal(h.lane('L').et, REF.L.et);
  assert.equal(h.judge().reason, 'holeshot');
  const h2 = harness({ tree: 'pro' });
  const g2 = h2.ready();
  h2.ev('L', 'stage', 'clear', g2.L - 500000); // from before the tree start, delivered late
  assert.equal(h2.lane('L').red, false);
  assert.equal(h2.run.snapshot(g2.L).lanes.L.staged, true);
});

test('a rerun is a new run: the same pair called again gives an independent result', () => {
  const first = harness({ tree: 'pro', cutOnFoul: false });
  const g = first.ready();
  first.pass('L', g.L - 5000, REF.L);
  first.pass('R', g.R - 5000, REF.R);
  assert.equal(first.judge().reason, 'rerun');
  const again = harness({ tree: 'pro' });
  const g2 = again.ready();
  again.pass('L', g2.L + 43000, REF.L);
  again.pass('R', g2.R + 71000, REF.R);
  assert.equal(again.judge().winner, 'L');
  assert.equal(first.run.verdict.reason, 'rerun', 'the first run keeps its own verdict');
  assert.deepEqual(first.run.judge().commands, [], 'judged once');
});

test('the director can disqualify a lane at any moment; under review that settles the run', () => {
  const h = harness({ etWindow: [800, 0] });
  const g = h.ready();
  h.pass('L', g.L + 40000, { et: 500000 });
  h.pass('R', g.R + 60000, REF.R);
  assert.equal(h.run.state, 'review');
  h.run.dq('L', 'illegal car', g.L + 2000000);
  assert.equal(h.run.state, 'finished');
  const v = h.judge();
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'dq');
  assert.equal(h.lane('L').dqWhy, 'illegal car');
});

test('missing beams: no leave edge at all but the finish saw the car → review (noLeave) at the timeout', () => {
  const h = harness({ maxRunMs: 3000 });
  const g = h.ready();
  h.pass('L', g.L + 40000, REF.L, { skip: ['prestage', 'stage'] });
  h.pass('R', g.R + 60000, REF.R);
  assert.equal(h.run.state, 'running', 'without a leave the finish block waits');
  h.tick(g.L + 3000000);
  assert.equal(h.run.state, 'review');
  assert.deepEqual(h.lane('L').problems, ['noLeave']);
  assert.equal(h.lane('L').et, null);
  h.run.resolve(g.L + 3100000);
  const v = h.judge();
  assert.equal(v.winner, 'L', 'first to the finish all the same');
  assert.equal(v.perLane.L.rt, null);
});

test('a red light: its computed green moves with the real green of the other lane, so R/T, ET and the margin agree', () => {
  const h = harness({ tree: 'pro' });
  const g = h.ready();
  h.pass('R', g.R - 15000, REF.R); // (left 15 ms before the computed green)
  h.green('L', g.L + 2200); // (the board started its tree 2.2 ms later than the app asked)
  h.pass('L', g.L + 41000, REF.L);
  const L = h.lane('L'),
    R = h.lane('R');
  assert.equal(R.red, true);
  assert.equal(R.greenFrom, 'computed');
  assert.equal(R.rt, -17200, 'one tree: one green');
  const v = h.judge();
  assert.equal(v.winner, 'L');
  assert.equal(L.rt, 38800);
  assert.equal(v.mov, null, 'the winner crossed the line second: no margin');
});
