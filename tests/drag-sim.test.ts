// SlotForge Stage drag engine end to end: the simulator (renderer/drag/sim.ts) drives DragRun through whole runs and whole events (qualifying +
// ladder) with a seeded random generator, and the time slip (slip.ts) of a judged run.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Sim = require('../renderer/drag/sim.js');
const S = require('../renderer/drag/strip.js');
const U = require('../renderer/drag/units.js');
const Slip = require('../renderer/drag/slip.js');
const E = require('../renderer/drag/event.js');

const NAMES = [
  'Jeroen Bakker',
  'Sanne de Vries',
  'Pieter Jansen',
  'Lotte Visser',
  'Bram Mulder',
  'Eva de Boer',
  'Tom Hendriks',
  'Iris Smit',
  'Kees Dekker',
  'Mila Bos',
  'Daan Vos',
  'Noor Peters',
  'Ruben Meijer',
  'Fleur Kok',
  'Sem Willems',
  'Julia de Graaf'
];
// a field of Pro Stock cars from 1.076 to 1.143, with some red lights and deslots
const field = (n: number, o: Record<string, number> = {}) =>
  NAMES.slice(0, n).map((name, i) =>
    Sim.car({
      id: 'p' + (i + 1),
      name,
      etUs: 1076000 + i * 4500,
      s60Us: 390000 + i * 800,
      speedMph: 25.4 - i * 0.06,
      redChance: 0.04,
      deslotChance: 0.03,
      ...o
    })
  );
const REF_CARS = {
  L: Sim.car({ id: 'jeroen', name: 'Jeroen Bakker', s60Us: 392100, etUs: 1087400, speedMph: 24.61 }),
  R: Sim.car({ id: 'sanne', name: 'Sanne de Vries', s60Us: 387400, etUs: 1081200, speedMph: 24.93 })
};
const REF_FIXED = {
  L: { rt: 43000, et: 1087400, deslotAt: null, noShow: false },
  R: { rt: 71000, et: 1081200, deslotAt: null, noShow: false }
};

test('the seeded random generator is repeatable and spread over [0, 1)', () => {
  const a = Sim.rng(42),
    b = Sim.rng(42),
    c = Sim.rng(43);
  const xs = Array.from({ length: 1000 }, () => a());
  assert.deepEqual(
    xs.slice(0, 5),
    Array.from({ length: 5 }, () => b())
  );
  assert.notEqual(xs[0], c());
  assert.ok(xs.every(x => x >= 0 && x < 1));
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(Math.abs(mean - 0.5) < 0.05);
});

test('a simulated pass hits the car profile: 60 ft and ET as given, the trap from the speed, beams in order', () => {
  const sp = Sim.pass(REF_CARS.L, S.SAMPLE, 'L', Sim.rng(1), REF_FIXED.L);
  assert.equal(sp.et, 1087400);
  assert.ok(Math.abs(sp.blocks.s60 - 392100) <= 1, '60 ft on the curve');
  assert.ok(sp.blocks.s330 > sp.blocks.s60 && sp.blocks.trapIn > sp.blocks.s330 && sp.blocks.finish === 1087400);
  const mph = U.speeds(U.mmps(838, sp.blocks.finish - sp.blocks.trapIn), 24).realMph;
  assert.ok(Math.abs(mph - 24.61) < 0.02);
  const evs = Sim.passEvents(sp, S.SAMPLE, 'L', 5000000);
  assert.deepEqual(
    evs.slice(0, 2).map((e: { role: string; edge: string }) => e.role + ':' + e.edge),
    ['prestage:clear', 'stage:clear']
  );
  assert.ok(
    evs.every((e: { us: number }, i: number) => i === 0 || e.us >= evs[i - 1].us),
    'in time order'
  );
  const des = Sim.passEvents({ ...sp, deslotAt: 500000 }, S.SAMPLE, 'L', 0);
  assert.ok(!des.some((e: { role: string }) => e.role === 'finish' || e.role === 's330'), 'a deslotted car does not reach the later beams');
});

test('end to end: the reference pair driven by the simulator gives the holeshot win by 0.0218 (director, auto, countdown, board greens)', () => {
  for (const profile of [
    { tree: 'pro' },
    { tree: 'pro', startBy: 'auto' },
    { tree: 'pro', startBy: 'countdown' },
    { tree: 'full', startBy: 'auto' }
  ]) {
    for (const board of [false, true]) {
      const r = Sim.runPair(REF_CARS, { profile, rnd: Sim.rng(7), fixed: REF_FIXED, board });
      const v = r.verdict;
      assert.equal(v.winner, 'L', JSON.stringify(profile));
      assert.equal(v.reason, 'holeshot');
      assert.equal(v.mov.us, 21800);
      assert.equal(v.perLane.L.rt, 43000);
      assert.equal(v.perLane.R.et, 1081200);
      assert.equal(U.fmtSpeed(v.perLane.L.speed.realMph), '24.61');
      assert.equal(r.run.state, 'judged');
      assert.ok(r.commands.some((c: { cmd: string; lane?: string }) => c.cmd === 'win' && c.lane === 'L'));
      if (board) assert.equal(r.result.lanes.L.greenFrom, 'board');
    }
  }
});

test('end to end: red lights, deslots, no-shows, relay launch and car-length speed through the simulator', () => {
  const red = Sim.runPair(REF_CARS, { rnd: Sim.rng(3), fixed: { L: { rt: -12000, et: 1087400, deslotAt: null }, R: REF_FIXED.R } });
  assert.equal(red.verdict.winner, 'R');
  assert.equal(red.verdict.reason, 'redLight');
  const des = Sim.runPair(REF_CARS, { rnd: Sim.rng(3), fixed: { L: REF_FIXED.L, R: { rt: 30000, et: 1081200, deslotAt: 600000 } } });
  assert.equal(des.verdict.winner, 'L');
  assert.equal(des.verdict.reason, 'deslot');
  assert.equal(des.result.lanes.R.deslotWhy, 'director');
  const ns = Sim.runPair(REF_CARS, { profile: { startBy: 'auto' }, rnd: Sim.rng(3), fixed: { L: REF_FIXED.L, R: { noShow: true } } });
  assert.equal(ns.verdict.winner, 'L');
  assert.equal(ns.verdict.reason, 'noShow');
  const proxy = Sim.runPair(REF_CARS, {
    profile: { launch: 'relay', powerOn: 'atGreen', winBy: 'etOnly', tree: 'pro', startBy: 'countdown' },
    rnd: Sim.rng(3),
    fixed: REF_FIXED
  });
  assert.equal(proxy.verdict.winner, 'R', 'relay launch, ET only: the lower ET wins');
  assert.ok(
    proxy.commands.filter((c: { cmd: string; on?: boolean }) => c.cmd === 'power' && c.on).length === 2,
    'power on at green for both lanes'
  );
  const len = Sim.runPair(REF_CARS, { profile: { speedFrom: 'carLength' }, rnd: Sim.rng(3), fixed: REF_FIXED });
  assert.ok(Math.abs(len.verdict.perLane.L.speed.realMph - 24.61) < 0.05, 'car length / finish block time');
  const single = Sim.runPair({ L: REF_CARS.L, R: null }, { rnd: Sim.rng(3), fixed: { L: REF_FIXED.L } });
  assert.equal(single.verdict.reason, 'bye');
});

test('the same seed gives the same event; another seed another one', () => {
  const a = Sim.event({ cars: field(8), profile: { tree: 'pro', startBy: 'auto' }, rnd: Sim.rng(2026), sessions: 2 });
  const b = Sim.event({ cars: field(8), profile: { tree: 'pro', startBy: 'auto' }, rnd: Sim.rng(2026), sessions: 2 });
  const c = Sim.event({ cars: field(8), profile: { tree: 'pro', startBy: 'auto' }, rnd: Sim.rng(2027), sessions: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  assert.notDeepEqual(
    a.passes.map((p: { et: number }) => p.et),
    c.passes.map((p: { et: number }) => p.et)
  );
});

test('a full 16-car event: 3 qualifying sessions, a 16 ladder, every pair judged, a champion', () => {
  const ev = Sim.event({ cars: field(16), profile: { tree: 'pro', startBy: 'auto' }, rnd: Sim.rng(12), sessions: 3, field: 16 });
  assert.equal(ev.passes.length, 48, '16 cars × 3 sessions');
  assert.equal(ev.qualifying.rows.length, 16);
  assert.equal(ev.qualifying.showBump, false);
  assert.equal(ev.ladder.size, 16);
  assert.ok(E.done(ev.ladder));
  assert.equal(ev.elim.length, 15 + ev.reruns, 'eight + four + two + one pairs, plus reruns');
  assert.ok(ev.elim.every((e: { verdict: { reason: string } | null }) => e.verdict && e.verdict.reason));
  assert.ok(ev.champion);
  assert.equal(ev.standings[0].entryId, ev.champion);
  assert.equal(ev.standings.length, 16);
  // the qualifying order is by best ET
  const ets = ev.qualifying.rows.filter((r: { best: unknown }) => r.best).map((r: { best: { et: number } }) => r.best.et);
  assert.deepEqual(
    ets,
    ets.slice().sort((x: number, y: number) => x - y)
  );
  // round 1 pairs follow the seeds (1 v 16 first)
  const r1 = ev.ladder.pairs.filter((p: { round: number }) => p.round === 1)[0];
  assert.deepEqual([r1.a.seed, r1.b.seed], [1, 16]);
  // the reasons are drag reasons; the field is quick enough for some holeshots
  const reasons = new Set(ev.elim.map((e: { verdict: { reason: string } }) => e.verdict.reason));
  for (const r of reasons) assert.ok(['faster', 'holeshot', 'redLight', 'deslot', 'rerun', 'noShow', 'dq', 'bye'].includes(r as string));
});

test('a full 13-car event with a 12-car field cut: a 16 ladder, byes for seeds 1–3 run as single runs, the bump spot is 12', () => {
  const ev = Sim.event({
    cars: field(13),
    profile: { startBy: 'director', byeRun: 'mustStage' },
    rnd: Sim.rng(99),
    sessions: 3,
    field: 12
  });
  assert.equal(ev.passes.length, 39);
  assert.equal(ev.qualifying.showBump, true);
  assert.equal(ev.qualifying.bumpSpot, 12);
  assert.equal(ev.qualifying.rows.filter((r: { inField: boolean }) => r.inField).length, 12);
  assert.equal(ev.ladder.seeds.length, 12);
  assert.equal(ev.ladder.size, 16);
  const byes = ev.ladder.pairs.filter((p: { round: number; bye: boolean }) => p.round === 1 && p.bye);
  assert.deepEqual(byes.map((p: { a: { seed: number } | null; b: { seed: number } | null }) => (p.a || p.b)!.seed).sort(), [1, 2, 3, 4]);
  const byeRuns = ev.elim.filter((e: { lanes: { L: string | null; R: string | null } }) => !e.lanes.L || !e.lanes.R);
  assert.equal(byeRuns.length, 4, 'every bye made its single run');
  assert.ok(byeRuns.every((e: { verdict: { reason: string } }) => e.verdict.reason === 'bye'));
  assert.ok(E.done(ev.ladder));
  assert.ok(ev.champion);
  assert.equal(ev.standings.length, 12);
  // 13 entrants straight into a 16 ladder: byes for seeds 1, 2 and 3
  const ev13 = Sim.event({ cars: field(13), profile: { startBy: 'auto', byeRun: 'free' }, rnd: Sim.rng(5), sessions: 1 });
  const b13 = ev13.ladder.pairs.filter((p: { round: number; bye: boolean }) => p.round === 1 && p.bye);
  assert.deepEqual(b13.map((p: { a: { seed: number } | null; b: { seed: number } | null }) => (p.a || p.b)!.seed).sort(), [1, 2, 3]);
  assert.ok(
    b13.every((p: { done: boolean; reason: string }) => p.done && p.reason === 'bye'),
    'free byes advance without a run'
  );
  assert.ok(ev13.champion);
});

test('a bracket event: dial-ins from qualifying, the handicap tree, breakouts', () => {
  const ev = Sim.event({
    cars: field(8, { etSpreadUs: 6000 }),
    profile: { handicap: 'dial', breakout: true, startBy: 'auto' },
    rnd: Sim.rng(8),
    sessions: 2,
    dialMarginUs: 4000
  });
  assert.ok(E.done(ev.ladder));
  const reasons = ev.elim.map((e: { verdict: { reason: string } }) => e.verdict.reason);
  assert.ok(reasons.includes('breakout'), 'with a 4 ms margin someone breaks out');
  const withDial = ev.elim.find(
    (e: { verdict: { perLane: { L?: { dialUs: number | null } } } }) => e.verdict.perLane.L && e.verdict.perLane.L.dialUs
  );
  assert.ok(withDial, 'the dials reach the judge');
});

test('time slip: rows by strip (1/8: "ET · 1/8"; 1/4: 1/8 ET, 1/8 MPH, 1000 ft), values, badge, receipt text', () => {
  const r = Sim.runPair(REF_CARS, { profile: { tree: 'pro' }, rnd: Sim.rng(7), fixed: REF_FIXED });
  const slip = Slip.fromVerdict(r.verdict, r.result, {
    strip: r.run.strip,
    profile: r.run.profile,
    title: 'Club Night #12 — Pro Stock',
    meta: ['Round 2']
  });
  assert.deepEqual(
    slip.rows.map((x: { label: string }) => x.label),
    ['R/T', '60 ft', '330 ft', 'ET · 1/8', 'MPH', 'Margin']
  );
  assert.equal(slip.lanes.L.values.rt, '0.043');
  assert.equal(slip.lanes.L.values.et, '1.0874');
  assert.equal(slip.lanes.R.values.et, '1.0812');
  assert.equal(slip.lanes.L.values.s60, '0.3921');
  assert.equal(slip.lanes.L.values.mph, '24.61');
  assert.equal(slip.lanes.L.scaleMph, 'scale 591 mph');
  assert.equal(slip.lanes.L.values.mov, '0.0218');
  assert.equal(slip.lanes.R.values.mov, '');
  assert.equal(slip.lanes.L.win, true);
  assert.equal(slip.badge, 'Holeshot');
  assert.equal(slip.lanes.L.badge, 'Holeshot');
  assert.equal(slip.lanes.L.name, 'Jeroen Bakker');
  const text = Slip.text(slip, 32);
  assert.match(text, /LEFT WINS BY 0\.0218/);
  assert.match(text, /HOLESHOT/);
  assert.match(text, /R\/T\s+0\.043\s+0\.071/);
  assert.ok(text.split('\n').every((l: string) => l.length <= 32));
  const quarter = S.create({ scale: 24, timedFt: 1320 });
  assert.deepEqual(
    Slip.rows(quarter, { dial: true }).map((x: { label: string }) => x.label),
    ['R/T', '60 ft', '330 ft', '1/8 ET', '1/8 MPH', '1000 ft', 'ET', 'MPH', 'Dial-in', 'Margin']
  );
  // a quarter-mile run: the 1/8 speed over 330 ft → 1/8
  const q = Sim.runPair(REF_CARS, { strip: quarter, rnd: Sim.rng(7) });
  const qs = Slip.fromVerdict(q.verdict, q.result, { strip: q.run.strip, profile: q.run.profile });
  assert.match(qs.lanes.L.values.s660mph, /^\d+\.\d\d$/);
  const red = Sim.runPair(REF_CARS, { rnd: Sim.rng(3), fixed: { L: { rt: -12000, et: 1087400, deslotAt: null }, R: REF_FIXED.R } });
  const rs = Slip.fromVerdict(red.verdict, red.result, { strip: red.run.strip, profile: red.run.profile });
  assert.equal(rs.lanes.L.badge, 'Red light');
  assert.equal(rs.lanes.L.values.rt, '-0.012');
  assert.match(Slip.text(rs, 40, { L: 'LANE 1', R: 'LANE 2' }), /LANE 2 WINS\n\s+RED LIGHT/);
});
