// SlotForge Stage drag session (renderer/drag/session.ts): whole race setups run pair after pair with the simulator (DragSim) driving every run:
// qualifying and an 8-car ladder, a red light, a rerun, undo, the checkpoint state brought back, bracket dial-ins, KOTH, match race, proxy,
// test & tune and a one-lane strip.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Session = require('../renderer/drag/session.js');
const Sim = require('../renderer/drag/sim.js');
const S = require('../renderer/drag/strip.js');
const E = require('../renderer/drag/event.js');

const strip = S.create({ id: 'clubhouse', name: 'Clubhouse Strip', scale: 24, timedFt: 660 });
const NAMES = [
  'Jeroen Bakker',
  'Sanne de Vries',
  'Pieter Jansen',
  'Lotte Visser',
  'Bram Mulder',
  'Eva de Boer',
  'Tom Hendriks',
  'Iris Smit'
];
const entrants = (n = 8) =>
  NAMES.slice(0, n).map((name, i) => ({
    id: 'e' + (i + 1),
    name,
    car: 'Car ' + (i + 1),
    driverId: 'd' + (i + 1),
    carId: 'c' + (i + 1),
    dialUs: 1100000 + i * 5000
  }));
const simCars = (list: { id: string; name: string }[]) =>
  Object.fromEntries(list.map((e, i) => [e.id, Sim.car({ entry: e, etUs: 1076000 + i * 9000, etSpreadUs: 3000, rtUs: 50000 })]));

// runs the pair the session calls next with the simulator; fixed: figures per lane (rt, et, deslotAt, noShow)
function runNext(ses: any, cars: Record<string, any>, rnd: () => number, t0: number, fixed?: any) {
  // any: the session and the simulated cars (the test drives them by name)
  ses.call(t0);
  const plan = ses.plan;
  assert.ok(plan, 'a pair is called');
  const pc: Record<string, unknown> = {};
  for (const l of ['L', 'R']) if (plan.lanes[l]) pc[l] = cars[plan.lanes[l]];
  Sim.drive(ses.run, pc, rnd, { t0, dials: plan.dials, fixed });
  ses.finishCommands();
  return plan;
}

test('an eliminations setup: 2 qualifying sessions, then an 8-car ladder to a champion', () => {
  const rnd = Sim.rng(7);
  const list = entrants(8);
  const ses = Session.create({
    kind: 'ladder',
    steps: ['qualifying', 'ladder'],
    opts: { qualifySessions: 2 },
    strip,
    entrants: list,
    rnd,
    eventId: 'ev1'
  });
  const cars = simCars(list);
  assert.equal(ses.step(), 'qualifying');
  assert.equal(ses.upcoming(10).length, 8, 'two sessions of 4 pairs ahead');
  let t = 0,
    guard = 0;
  while (ses.step() === 'qualifying' && guard++ < 50) {
    runNext(ses, cars, rnd, (t += 60e6));
    const r = ses.accept(t);
    assert.ok(r.ok);
    assert.equal(r.passes.length, 2);
  }
  assert.equal(ses.step(), 'ladder');
  assert.equal(ses.state.qual.passes.length, 16);
  const q = ses.qualifying();
  assert.equal(q.rows.length, 8);
  // the No. 1 qualifier is in the first ladder pair with No. 8
  const first = ses.upcoming(1)[0];
  assert.deepEqual([first.lanes.L, first.lanes.R].sort(), [q.rows[0].entryId, q.rows[7].entryId].sort());
  const notes: string[] = [];
  while (ses.step() === 'ladder' && guard++ < 100) {
    runNext(ses, cars, rnd, (t += 60e6));
    const r = ses.accept(t);
    r.notes.forEach((n: { kind: string }) => notes.push(n.kind));
  }
  assert.equal(ses.state.done, true);
  assert.ok(E.champion(ses.state.ladder));
  assert.ok(notes.includes('final') && notes.includes('champion') && notes.includes('roundWinner'));
  // 16 qualifying passes + 7 ladder pairs (14 passes)
  assert.equal(ses.state.passes.length, 30);
  const st = ses.standings();
  assert.equal(st[0].entryId, E.champion(ses.state.ladder));
  assert.equal(st[0].pos, 1);
  const ev = ses.eventRecord({ setupId: 's1' });
  assert.equal(ev.id, 'ev1');
  assert.equal(ev.status, 'done');
  assert.equal(
    ev.program.every((p: { status: string }) => p.status === 'done'),
    true
  );
  assert.equal(ev.qualifying.rows.length, 8);
  // every pass row has the fields the storage keeps
  const p = ses.state.passes[0];
  for (const k of [
    'runId',
    'pairId',
    'eventId',
    'phase',
    'entryId',
    'driverId',
    'carId',
    'trackId',
    'lane',
    'laneId',
    'rtUs',
    'etUs',
    'speedMmps',
    'splits',
    'time',
    'result',
    'fouls',
    'beams',
    'conditions'
  ])
    assert.ok(k in p, k);
  assert.equal(p.eventId, 'ev1');
  assert.ok(p.beams.length > 4 && p.beams.every((b: { lane: string }) => b.lane === p.laneId));
});

test('a red light loses; a rerun keeps the pair and its passes as reruns; undo takes an accept back', () => {
  const rnd = Sim.rng(3);
  const list = entrants(2);
  const ses = Session.create({ kind: 'match', steps: ['match'], opts: { bestOf: 3 }, strip, entrants: list, rnd });
  const cars = simCars(list);
  const plan = runNext(ses, cars, rnd, 1e6, { L: { rt: -12000 }, R: { rt: 40000 } });
  const rv = ses.review();
  assert.equal(rv.verdict.winner, 'R');
  assert.equal(rv.verdict.reason, 'redLight');
  // the director takes the red light away: the times decide
  ses.setChange({ fouls: { L: null } });
  assert.notEqual(ses.review().verdict.reason, 'redLight');
  assert.equal(ses.review().changed, true);
  // ... and asks for a rerun instead
  const rr = ses.rerun(2e6);
  assert.ok(rr.ok);
  assert.equal(rr.passes.length, 2);
  assert.ok(rr.passes.every((p: { result: string; rerun: boolean }) => p.result === 'rerun' && p.rerun));
  assert.equal(ses.state.current.id, plan.id, 'the same pair again');
  assert.equal(ses.state.match.runs.length, 0, 'a rerun does not count');
  runNext(ses, cars, rnd, 60e6, { L: { rt: -5000 }, R: { rt: 40000 } });
  const a = ses.accept(61e6);
  assert.ok(a.ok);
  assert.equal(ses.state.match.runs.length, 1);
  assert.equal(ses.state.match.wins[plan.lanes.R], 1);
  const red = a.passes.find((p: { laneId: string }) => p.laneId === 'L');
  assert.deepEqual(red.fouls, ['redLight']);
  assert.ok(red.rtUs < 0);
  assert.equal(red.invalid, true);
  assert.equal(red.result, 'loss');
  // the lanes swap for run 2
  assert.equal(ses.upcoming(1)[0].lanes.L, plan.lanes.R);
  assert.ok(ses.undo(62e6));
  assert.equal(ses.state.match.runs.length, 0);
  assert.equal(ses.state.passes.length, 2, 'only the rerun passes are left');
});

test('the checkpoint state brings a session back; a run that was on is called again', () => {
  const rnd = Sim.rng(11);
  const list = entrants(4);
  const ses = Session.create({
    kind: 'ladder',
    steps: ['qualifying', 'ladder'],
    opts: { qualifySessions: 1 },
    strip,
    entrants: list,
    rnd,
    eventId: 'evX'
  });
  const cars = simCars(list);
  runNext(ses, cars, rnd, 1e6);
  ses.accept(2e6);
  ses.call(3e6); // (a pair is called when the app stops)
  const saved = JSON.parse(JSON.stringify(ses.state));
  const back = Session.create({ strip, rnd, state: saved });
  assert.equal(back.state.resumed, 1);
  assert.equal(back.run, null);
  assert.equal(back.state.passes.length, 2);
  assert.equal(back.state.current.id, 'q1-2', 'the pair that was on is the current one');
  runNext(back, cars, rnd, 10e6);
  back.accept(11e6);
  assert.equal(back.step(), 'ladder');
  assert.equal(back.state.ladder.seeds.length, 4);
});

test('bracket: dial-ins per round go into the tree and the breakout rule', () => {
  const rnd = Sim.rng(5);
  const list = entrants(4);
  const ses = Session.create({ kind: 'bracket', steps: ['bracket'], profile: { breakout: true }, strip, entrants: list, rnd });
  assert.equal(ses.profileFor('bracket').handicap, 'dial');
  const p = ses.upcoming(1)[0];
  assert.ok(p.dials.L && p.dials.R, 'the cars default dial-ins');
  ses.setDial(p.lanes.L, 1300000);
  assert.equal(ses.upcoming(1)[0].dials.L, 1300000);
  const cars = simCars(list);
  runNext(ses, cars, rnd, 1e6, { L: { et: 1250000, rt: 50000 }, R: { et: p.dials.R + 20000, rt: 60000 } });
  const v = ses.review().verdict;
  assert.ok(v.perLane.L.fouls.includes('breakout'));
  assert.equal(v.winner, 'R');
});

test('King of the Hill, proxy, test & tune and a one-lane strip', () => {
  const rnd = Sim.rng(9);
  const list = entrants(3);
  const cars = simCars(list);
  const k = Session.create({ kind: 'koth', steps: ['koth'], strip, entrants: list, rnd });
  let t = 0;
  while (!k.state.done && t < 1e9) {
    runNext(k, cars, rnd, (t += 60e6));
    k.accept(t);
  }
  assert.equal(k.state.koth.history.length, 2);
  assert.equal(k.standings()[0].entryId, k.state.koth.king);

  const px = Session.create({
    kind: 'proxy',
    steps: ['proxy'],
    opts: { proxyRuns: 2 },
    profile: { launch: 'relay' },
    strip,
    entrants: list,
    rnd
  });
  t = 0;
  while (!px.state.done && t < 1e9) {
    runNext(px, cars, rnd, (t += 60e6));
    px.accept(t);
  }
  assert.equal(px.state.passes.length, 6, '3 cars × 2 runs');
  assert.equal(px.standings().length, 3);

  const tt = Session.create({ kind: 'testTune', steps: ['testTune'], strip, entrants: list, rnd });
  for (let i = 0; i < 5; i++) {
    runNext(tt, cars, rnd, (t += 60e6));
    tt.accept(t);
  }
  assert.equal(tt.state.done, false, 'test & tune goes on until the director ends it');
  assert.ok(tt.endStep(t));
  assert.equal(tt.state.done, true);

  const one = S.create({ id: 'one', name: 'Test strip', scale: 24, timedFt: 660 });
  one.beams.R = [];
  const solo = Session.create({
    kind: 'qualifying',
    steps: ['qualifying', 'ladder'],
    opts: { qualifySessions: 1 },
    lanes: ['L'],
    strip: one,
    entrants: list,
    rnd
  });
  const ups = solo.upcoming(10);
  assert.equal(ups.length, 3);
  assert.ok(ups.every((p: { lanes: { R: unknown } }) => p.lanes.R === null));
  t = 0;
  while (!solo.state.done && t < 1e9) {
    runNext(solo, cars, rnd, (t += 60e6));
    solo.accept(t);
  }
  assert.equal(solo.state.passes.length, 3);
  assert.equal(solo.state.ladder, null, 'the ladder needs two lanes: skipped');
});

test('a ladder bye that must stage runs as a single; abort leaves the pair to call again', () => {
  const rnd = Sim.rng(2);
  const list = entrants(3);
  const ses = Session.create({ kind: 'ladder', steps: ['ladder'], strip, entrants: list, rnd });
  const cars = simCars(list);
  const p = ses.upcoming(1)[0];
  assert.equal(p.bye, true, 'seed 1 has a bye in a 3-car ladder (size 4)');
  ses.call(1e6);
  ses.abort(1.5e6);
  assert.ok(ses.clearRun());
  assert.equal(ses.state.current.id, p.id);
  runNext(ses, cars, rnd, 2e6);
  const a = ses.accept(3e6);
  assert.equal(a.passes.length, 1);
  assert.equal(a.passes[0].result, 'bye');
});

test('swap lanes: the next pair only, with its dial-ins; a rerun keeps it, and the result counts for who really ran there', () => {
  const rnd = Sim.rng(3),
    list = entrants(2),
    cars = simCars(list);
  const fixed = { L: { rt: 50000, et: 1050000 }, R: { rt: 60000, et: 1150000 } }; // (the left lane always wins)
  const m = Session.create({ kind: 'match', steps: ['match'], opts: { bestOf: 3 }, strip, entrants: list, rnd });
  assert.equal(m.upcoming(1)[0].lanes.L, 'e1');
  assert.ok(m.swapLanes(1));
  assert.deepEqual(m.upcoming(1)[0].lanes, { L: 'e2', R: 'e1' });
  assert.ok(m.swapLanes(2) && m.upcoming(1)[0].lanes.L === 'e1', 'and back');
  m.swapLanes(3);
  let p = runNext(m, cars, rnd, 60e6, fixed);
  assert.equal(p.lanes.L, 'e2');
  assert.equal(m.swapLanes(61e6), false, 'not while a result waits');
  assert.ok(m.rerun(62e6).ok);
  assert.equal(m.upcoming(1)[0].lanes.L, 'e2', 'a rerun is in the same lanes');
  runNext(m, cars, rnd, 120e6, fixed);
  m.accept(121e6);
  assert.deepEqual(m.state.match.wins, { e1: 0, e2: 1 }, 'the racer who was in the left lane won');
  assert.deepEqual(m.upcoming(1)[0].lanes, { L: 'e2', R: 'e1' }, 'the run after it has the lanes of the format');

  const b = Session.create({ kind: 'bracket', steps: ['bracket'], strip, entrants: entrants(4), rnd });
  const was = b.upcoming(1)[0];
  b.swapLanes(1);
  const now = b.upcoming(1)[0];
  assert.deepEqual([now.lanes.L, now.lanes.R, now.dials.L, now.dials.R], [was.lanes.R, was.lanes.L, was.dials.R, was.dials.L]);
  b.setDial(now.lanes.L!, 1234000);
  assert.equal(b.upcoming(1)[0].dials.L, 1234000, 'a new dial-in stays with its racer');
  const again = Session.create({
    kind: 'bracket',
    steps: ['bracket'],
    strip,
    entrants: entrants(4),
    rnd,
    state: JSON.parse(JSON.stringify(b.state))
  });
  assert.equal(again.upcoming(1)[0].lanes.L, now.lanes.L, 'the recovery keeps the swap');
  const one = Session.create({ kind: 'testTune', steps: ['testTune'], lanes: ['L'], strip, entrants: list, rnd });
  assert.equal(one.swapLanes(1), false, 'one lane: nothing to swap');
});
