// The drag engine (renderer/drag/*.ts), the findings of the review of 0.10.0: a dial-in typed after an abort, King of the Hill with a skipped
// challenger, breakouts on the standard rules, the power at an abort and after the finish, both red, both timed out, the countdown after a pause,
// a red light with a later finish, a flickering beam, void passes in the standings, no qualifying, the red lights in the statistics.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Session = require('../renderer/drag/session.js');
const Run = require('../renderer/drag/run.js');
const Sim = require('../renderer/drag/sim.js');
const S = require('../renderer/drag/strip.js');
const P = require('../renderer/drag/profile.js');
const E = require('../renderer/drag/event.js');
const F = require('../renderer/drag/stats.js');
const D = require('../renderer/dragdata.js');
const Sources = require('../renderer/dragsources.js');

const strip = S.create({ id: 's1', name: 'Clubhouse Strip', scale: 24, timedFt: 660 });
type Fixed = Record<string, { rt?: number; et?: number }>;
const LANES = ['L', 'R'] as const;
const own = (p: Record<string, unknown> = {}) => P.clean({ ...P.DEFAULTS, id: 'mine', ...p });
function make(kind: string, n: number, profile: unknown, o: Record<string, unknown> = {}) {
  const ses = Session.create({
    kind,
    steps: [kind],
    opts: { bestOf: 5 },
    strip,
    entrants: Array.from({ length: n }, (_x, i) => ({
      id: 'e' + (i + 1),
      name: 'Racer ' + (i + 1),
      dialUs: 1100000,
      indexUs: 1200000 - i * 50000
    })),
    profile,
    rnd: Sim.rng(3),
    ...o
  });
  const x = {
    ses,
    t: 0,
    drive(fixed: Fixed) {
      const cars: Record<string, unknown> = {};
      for (const l of LANES)
        if (ses.plan.lanes[l]) cars[l] = Sim.car({ entry: ses.entry(ses.plan.lanes[l]), etUs: 1080000, etSpreadUs: 0, rtUs: 50000 });
      Sim.drive(ses.run, cars, Sim.rng(5), { t0: x.t, dials: ses.plan.dials, fixed });
    },
    run(fixed: Fixed) {
      ses.call((x.t += 60e6));
      x.drive(fixed);
      ses.finishCommands();
      return ses.judge();
    },
    accept: () => ses.accept(x.t)
  };
  return x;
}
const FAIR: Fixed = { L: { rt: 50000, et: 1080000 }, R: { rt: 60000, et: 1090000 } };
const RWINS: Fixed = { L: { rt: 60000, et: 1090000 }, R: { rt: 50000, et: 1080000 } };

test('1/12: a dial-in typed after an abort or before a rerun is the one the pair runs on', () => {
  for (const how of ['abort', 'rerun']) {
    const m = make('bracket', 4, own({ breakout: true }));
    m.run(FAIR);
    if (how === 'abort') {
      m.ses.rerun(m.t);
      m.ses.call((m.t += 60e6));
      m.ses.abort(m.t + 1);
    }
    const id = m.ses.plan.lanes.L;
    m.ses.setDial(id, 1300000);
    if (how === 'abort') {
      assert.equal(m.ses.snapshot(m.t).plan.dials.L, 1300000, 'the lane card shows it');
      m.ses.clearRun();
    } else {
      assert.equal(m.ses.snapshot(m.t).plan.dials.L, 1100000, 'the run that is judged keeps its own');
      m.ses.rerun(m.t);
    }
    m.ses.call((m.t += 60e6));
    assert.equal(m.ses.plan.lanes.L, id, how);
    assert.equal(m.ses.plan.dials.L, 1300000, how);
  }
});

test('2/5: King of the Hill, another challenger: against the king, the skipped one comes after him', () => {
  const m = make('koth', 4, own());
  const ups = m.ses.upcoming(8);
  m.ses.choose(ups[1]);
  assert.deepEqual(m.ses.state.current.lanes, { L: 'e1', R: 'e3' });
  m.ses.choose(ups[2]);
  assert.deepEqual(m.ses.state.current.lanes, { L: 'e1', R: 'e4' }, 'pressed again: the one after that');
  m.ses.choose(ups[1]);
  m.ses.swapLanes(1);
  assert.deepEqual(m.ses.state.current.lanes, { L: 'e3', R: 'e1' }, 'a swap keeps both cars');
  m.run(FAIR);
  assert.deepEqual(m.ses.plan.lanes, { L: 'e3', R: 'e1' });
  assert.equal(m.ses.plan.id, 'k1', 'the first run of the hill, as the correction after the race reads it');
  m.accept();
  const k = m.ses.state.koth;
  assert.equal(k.king, 'e3');
  assert.deepEqual(k.history, [{ king: 'e1', challenger: 'e3', winner: 'e3' }]);
  assert.deepEqual(k.order.slice(k.next), ['e2', 'e4']);
  assert.deepEqual(m.ses.upcoming(1)[0].lanes, { L: 'e3', R: 'e2' }, 'the skipped one is next, in his own lane');
});

test('2/5: the hill never goes to somebody who was not in the pair', () => {
  const k = E.createKoth(['a', 'b', 'c']);
  assert.deepEqual(E.kothRecord(k, 'c'), k);
  assert.equal(E.kothRecord(k, null).king, 'b', 'both out: the challenger, as before');
});

test('3/13: without a rule profile of its own a bracket and an index race count breakouts; a chosen profile is respected', () => {
  const broke: Fixed = { L: { rt: 50000, et: 1000000 }, R: { rt: 50000, et: 1250000 } };
  for (const kind of ['bracket', 'index']) {
    const std = make(kind, 4, D.profileOf(null)),
      v = std.run(broke);
    assert.deepEqual([v.winner, v.reason, v.perLane.L.fouls], ['R', 'breakout', ['breakout']], kind);
    assert.deepEqual(make(kind, 4, own({ breakout: false })).run(broke).perLane.L.fouls, [], kind + ', switched off');
    assert.equal(P.forStep(own({ breakout: true }), kind).breakout, true);
  }
  for (const s of ['qualifying', 'testTune', 'proxy', 'ladder', 'koth', 'match', null])
    assert.equal(P.forStep(D.profileOf(null), s).breakout, false, String(s));
});

test('17/59: an index profile gives every heads-up step the class index', () => {
  for (const kind of ['koth', 'match', 'ladder']) {
    const m = make(kind, 4, P.ready('index')),
      of = (id: string) => 1200000 - (Number(id.slice(1)) - 1) * 50000,
      p = m.ses.upcoming(1)[0],
      L = of(p.lanes.L),
      R = of(p.lanes.R);
    assert.notEqual(L, R);
    assert.deepEqual(p.dials, { L, R }, kind);
    m.run(FAIR);
    const g = m.ses.run.result().lanes;
    assert.equal(g.R.green - g.L.green, L - R, kind);
    m.ses.rerun(m.t);
    m.ses.swapLanes(m.t);
    assert.deepEqual(m.ses.upcoming(1)[0].dials, { L: R, R: L }, kind);
  }
  const none = make('match', 2, P.ready('index'), {
    entrants: [
      { id: 'e1', dialUs: 1100000 },
      { id: 'e2', dialUs: 1000000, indexUs: 1200000 }
    ]
  });
  assert.deepEqual(none.ses.upcoming(1)[0].dials, { L: null, R: 1200000 }, 'no index: none, not the dial-in');
  none.run(FAIR);
  assert.equal(none.ses.judge().perLane.L.dialUs, null);
});

// a run by hand: both staged at 1.0 s, the tree at 2.0 s; edges by lane and role
function hand(profile: Record<string, unknown>, o: Record<string, unknown> = {}) {
  const run = Run.create({ profile, strip, rnd: () => 0, ...o });
  const out: any[] = [], // any: run commands
    b = (lane: string, role: string, edge: string, us: number) => out.push(...run.sensor({ lane, role, edge, us }));
  out.push(...run.call({ L: { id: 'a', dialUs: 1200000 }, R: { id: 'b', dialUs: 1000000 } }, 0));
  out.push(...run.startStaging(1000));
  const stage = (l: string, us = 1000000) => {
    b(l, 'prestage', 'block', us - 1000);
    b(l, 'stage', 'block', us);
  };
  const until = (end: number) => {
    for (let n = run.next(); n !== null && n <= end; n = run.next()) out.push(...run.tick(n));
    out.push(...run.tick(end));
  };
  return { run, out, b, stage, until };
}

test('7/64: abort switches the power of both lanes off, whatever the run knows', () => {
  for (const powerOn of ['always', 'atStage', 'atGreen'])
    for (const tree of [false, true]) {
      const h = hand({ powerOn });
      for (const l of LANES) h.stage(l);
      if (tree) h.run.go(2000000);
      const off = h.run.abort(2100000).filter((c: any) => c.cmd === 'power');
      assert.deepEqual(
        off.map((c: any) => [c.lane, c.on]),
        [
          ['L', false],
          ['R', false]
        ],
        powerOn
      );
      assert.equal(h.run.next(), null);
    }
});

test('15: both red: a car that was not staged was red when the tree started', () => {
  const both = (l: number | null) => {
    const h = hand({ cutOnFoul: false, maxRunMs: 3000 });
    h.b('L', 'prestage', 'block', 900000);
    h.stage('R');
    h.run.go(2000000);
    const g = h.run.result().lanes.R.green;
    if (l !== null) {
      h.b('L', 'stage', 'block', g + l - 500);
      h.b('L', 'stage', 'clear', g + l);
    }
    h.b('R', 'stage', 'clear', g - 1000);
    for (const x of LANES) h.b(x, 'finish', 'block', g + 1200000);
    h.until(g + 9e6);
    h.run.resolve(g + 9e6);
    return h.run.judge().verdict;
  };
  for (const l of [null, 100000]) {
    const v = both(l);
    assert.deepEqual([v.perLane.L.fouls[0], v.perLane.R.fouls[0]], ['redLight', 'redLight']);
    assert.deepEqual([v.winner, v.reason], ['R', 'redLight'], String(l));
  }
});

test('18: Continue after a lane call gives the whole countdown', () => {
  const h = hand({ startBy: 'countdown', countdownMs: 3000 });
  for (const l of LANES) h.stage(l);
  h.run.pause(2000000, true);
  h.run.resume(60e6);
  assert.equal(h.run.next(), 63e6);
  h.run.tick(60e6 + 1000);
  assert.equal(h.run.state, 'armed');
  h.until(63e6);
  assert.equal(h.run.state, 'tree');
});

test('19: a red-lit car keeps the time of its typed slip, whoever finishes first', () => {
  const typed = (values: any, source = 'manual') => {
    const ses = Session.create({
      kind: 'qualifying',
      steps: ['qualifying'],
      strip,
      entrants: [{ id: 'e1' }, { id: 'e2' }]
    });
    ses.setSource({ id: source, rt: true, et: true });
    const T = Math.round(performance.now() * 1000);
    const bind = Sources.appBinding(
      {
        lanes: () => ['L', 'R'],
        now: () => T,
        emit: (e: any) => e.type === 'sensor' && ses.sensor(e.ev), // any: a source event
        carFor: () => null,
        strip: () => ses.strip,
        profile: () => ses.profile
      },
      { name: 'Manual entry', leaveAtGreen: false, manual: true }
    );
    const send = (c: any[]) => c.forEach((x: any) => bind.send(x)); // any: run commands
    send(ses.call(T));
    send(ses.startStaging(T));
    send(ses.go(T + 1000, { force: true }));
    bind.manual(values, T + 1000);
    return { ses, T };
  };
  const red = { rt: -10000, et: 1200000, mph: null },
    slow = { rt: 50000, et: 1100000, mph: null };
  for (const id of ['manual', 'Manual entry']) {
    const { ses, T } = typed({ L: red, R: slow }, id);
    const { passes } = ses.accept(T + 5e6);
    assert.deepEqual([passes[0].etUs, passes[0].fouls], [1200000, ['redLight']], id);
    assert.equal(ses.qualifying().rows.find((r: any) => r.entryId === 'e1').best.et, 1200000);
  }
  const two = typed({ L: red, R: { ...red, et: 1300000 } });
  assert.deepEqual(
    LANES.map(l => two.ses.judge().perLane[l].et),
    [1200000, 1300000],
    'both red'
  );
  // no ET typed for the red-lit car: the slip is judged at once, without a deslot on top
  const half = typed({ L: { ...red, et: null }, R: slow });
  assert.ok(half.ses.next() <= half.T + 1000);
  half.ses.tick(half.T + 2000);
  assert.deepEqual(half.ses.judge().perLane.L.fouls, ['redLight']);
});

test('19: a cut lane is done at once only when the source really cuts the power', () => {
  const go = (cuts: string, late: number) => {
    const h = hand({ maxRunMs: 5000 }, { cuts });
    for (const l of LANES) h.stage(l);
    h.run.go(2000000);
    const g = h.run.result().lanes.L.green;
    h.b('L', 'stage', 'clear', g - 10000);
    h.b('R', 'stage', 'clear', g + 50000);
    h.b('R', 'finish', 'block', g + 1100000);
    h.run.judge(); // (as the session does as soon as the run is finished)
    if (late) h.b('L', 'finish', 'block', g + late);
    else h.until(g + 6e6);
    return { state: h.run.state, lane: h.run.result().lanes.L };
  };
  assert.equal(go('power', 1300000).lane.et, null);
  assert.equal(go('none', 1300000).lane.et, 1310000);
  const next = (source: Record<string, unknown> | null) => {
    const m = make('match', 2, own());
    m.ses.setSource(source);
    m.ses.call(0);
    m.ses.startStaging(0);
    const b = (lane: string, role: string, edge: string, us: number) => m.ses.sensor({ lane, role, edge, us });
    for (const l of LANES) b(l, 'stage', 'block', 1000);
    m.ses.go(1000000);
    const g = m.ses.run.result().lanes.L.green;
    b('L', 'stage', 'clear', g - 10000);
    b('R', 'stage', 'clear', g + 50000);
    b('R', 'finish', 'block', g + 1100000);
    return m.ses.run.state;
  };
  assert.deepEqual([null, { id: 'stage' }, { id: 'stage', power: false }, { id: 'dragpro' }].map(next), [
    'judged',
    'judged',
    'running',
    'running'
  ]);
  const never = go('none', 0);
  assert.deepEqual([never.state, never.lane.deslot, never.lane.red], ['finished', false, true], 'no deslot on top of the red light');
});

test('20: both cars timed out in a handicap race: a rerun; one marked by the director stays as it was', () => {
  for (const marked of [false, true]) {
    const h = hand({ handicap: 'dial', maxRunMs: 5000 });
    for (const l of LANES) h.stage(l);
    h.run.go(2000000);
    const L = h.run.result().lanes;
    for (const l of LANES) h.b(l, 'stage', 'clear', L[l].green + 50000);
    if (marked) h.run.deslot('R', L.R.green + 500000);
    h.until(20e6);
    const v = h.run.judge().verdict;
    assert.deepEqual([v.winner, v.reason], marked ? ['L', 'deslot'] : [null, 'rerun']);
  }
});

test('21: after an undo a new dial-in also counts for the rounds after it', () => {
  const m = make('bracket', 4, own());
  for (let i = 0; i < 2; i++) {
    m.run(FAIR);
    m.accept();
  }
  const id = m.ses.upcoming(1)[0].lanes.L;
  m.ses.setDial(id, 1200000);
  m.ses.undo(m.t);
  m.ses.setDial(id, 1150000);
  m.run(FAIR);
  m.accept();
  const p = m.ses.upcoming(1)[0];
  assert.equal(p.round, 2);
  assert.equal(p.dials[LANES.find(l => p.lanes[l] === id)!], 1150000);
});

test('22: the power that still has to go off after the finish is there to be read before the run is let go', () => {
  const m = make('match', 2, own({ cutAfterFinishMs: 60000 }));
  assert.deepEqual(m.ses.openCuts(), []);
  m.run(FAIR);
  const lanes = m.ses.run.result().lanes;
  assert.deepEqual(
    m.ses.openCuts(),
    LANES.map(lane => ({ cmd: 'power', lane, on: false, at: lanes[lane].finishAt + 60e6 }))
  );
  m.ses.tick(lanes.L.finishAt + 60e6);
  assert.deepEqual(
    m.ses.openCuts().map((c: any) => c.lane),
    ['R'],
    'what was sent is not open any more'
  );
  m.accept();
  assert.deepEqual(m.ses.openCuts(), []);
});

test('40: a flickering beam is trimmed in the saved pass, the edges of the times stay', () => {
  const ses = make('match', 2, own()).ses;
  ses.call(0);
  ses.startStaging(0);
  let t = 1000;
  const b = (lane: string, role: string, edge: string, us: number) => ses.sensor({ lane, role, edge, us });
  for (let i = 0; i < 3000; i++) for (const e of ['block', 'clear']) b('L', 'prestage', e, (t += 5000));
  for (const l of LANES) {
    b(l, 'prestage', 'block', (t += 1000));
    b(l, 'stage', 'block', (t += 1000));
  }
  ses.go((t += 1000));
  const g = ses.run.result().lanes.L.green;
  // the finish beam flickers from the start of the tree, long before the car leaves
  for (let i = 0; i < 100; i++) for (const e of ['block', 'clear']) b('L', 'finish', e, t + i * 4000 + (e === 'clear' ? 2000 : 0));
  for (const l of LANES) b(l, 'stage', 'clear', g + 600000);
  for (const l of LANES) b(l, 'finish', 'block', g + 1700000);
  const [L, R] = ses.accept(t + 9e6).passes;
  assert.equal(L.etUs, 1100000);
  assert.ok(L.beams.length < 1500, String(L.beams.length));
  for (const [role, us] of [
    ['stage', g + 600000],
    ['finish', g + 1700000]
  ])
    assert.ok(
      L.beams.some((e: any) => e.role === role && e.us === us),
      String(role)
    );
  assert.ok(L.beams.some((e: any) => e.role === 'stage' && e.edge === 'block'));
  assert.equal(R.beams.length, 4, 'a normal pass keeps everything');
});

test('60: a pass that was run again counts for nothing in the standings', () => {
  const m = make('testTune', 2, own());
  m.run({ L: { rt: 1000, et: 400000 }, R: { rt: 50000, et: 1200000 } });
  m.ses.rerun(m.t);
  m.run({ L: { rt: 50000, et: 1150000 }, R: { rt: 50000, et: 1100000 } });
  m.accept();
  const [a, b] = m.ses.standings();
  assert.deepEqual([a.entryId, a.bestEtUs, b.bestEtUs, b.bestRtUs, b.passes], ['e2', 1100000, 1150000, 50000, 1]);
});

test('63: 0 qualifying sessions: no qualifying, unless it is all there is', () => {
  const steps = (s: string[], qualifySessions: number) => make('index', 4, own(), { steps: s, opts: { qualifySessions } }).ses.state.steps;
  assert.deepEqual(steps(['qualifying', 'index'], 0), ['index']);
  assert.deepEqual(steps(['testTune', 'qualifying', 'ladder'], 0), ['testTune', 'ladder']);
  assert.deepEqual(steps(['qualifying'], 0), ['qualifying']);
  assert.deepEqual(steps(['qualifying', 'index'], 2), ['qualifying', 'index']);
});

test('68: the statistics count the red lights as they were judged', () => {
  const p = (rtUs: number, fouls: string[]) => ({ kind: 'pass', runId: 'r' + rtUs, result: 'win', rtUs, etUs: 1100000, fouls });
  const f = F.figures([p(-3000, []), p(-9000, ['redLight'])]);
  assert.deepEqual([f.redLights, f.redPct, f.lights], [1, 50, 2]);
});

test('6/14/69: resolve gives the win light of a run under review, after a foul given before it', () => {
  for (const foul of [null, 'redLight']) {
    const m = make('match', 2, own({ etWindow: [2000, 3000] }));
    m.ses.call(0);
    m.ses.startStaging(0);
    const b = (lane: string, role: string, edge: string, us: number) => m.ses.sensor({ lane, role, edge, us });
    for (const l of LANES) {
      b(l, 'prestage', 'block', 1000);
      b(l, 'stage', 'block', 2000);
    }
    m.ses.go(1000000);
    const g = m.ses.run.result().lanes.L.green;
    for (const l of LANES) b(l, 'stage', 'clear', g + 50000);
    b('L', 'finish', 'block', g + 1100000);
    b('R', 'finish', 'block', g + 1200000);
    m.t = g + 2e6;
    assert.equal(m.ses.run.state, 'review');
    if (foul) m.ses.setChange({ fouls: { L: foul } });
    const wins = m.ses.resolve(m.t + 9e6).filter((c: any) => c.cmd === 'win');
    const w = foul ? 'R' : 'L';
    assert.deepEqual(
      wins.map((c: any) => c.lane),
      [w]
    );
    assert.equal(m.ses.run.state, 'judged');
    assert.equal(m.ses.judge().winner, w);
    assert.ok(m.accept().ok);
  }
});

test('2/5: the race goes on after a hill with a skipped challenger, to the last one', () => {
  const m = make('koth', 4, own());
  m.ses.choose(m.ses.upcoming(8)[2]);
  while (!m.ses.state.done) {
    m.run(RWINS);
    assert.ok(m.accept().ok);
  }
  assert.deepEqual(
    m.ses.state.koth.history.map((h: any) => h.challenger),
    ['e4', 'e2', 'e3']
  );
});
export type {}; // (TypeScript: a module of its own)
