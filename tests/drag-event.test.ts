// SlotForge Stage drag engine: event formats (renderer/drag/event.ts) and records (records.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const E = require('../renderer/drag/event.js');
const P = require('../renderer/drag/profile.js');
const Rec = require('../renderer/drag/records.js');

type Lane = 'L' | 'R';
interface Seat {
  entryId: string;
  seed: number;
}
interface LPair {
  id: string;
  round: number;
  slot: number;
  a: Seat | null;
  b: Seat | null;
  done: boolean;
  winner: string | null;
  bye: boolean;
  reason: string | null;
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => 'e' + (i + 1));
const win = (lane: Lane | null, reason = 'faster', et: Partial<Record<Lane, number>> = {}) => ({
  winner: lane,
  reason,
  rerun: reason === 'rerun',
  perLane: { L: { et: et.L ?? 1100000 }, R: { et: et.R ?? 1110000 } }
});
// runs every open pair with the better seed winning (or a chooser of the winner)
/** a ladder (event.ts createLadder), the parts the tests read */
interface Lad {
  size: number;
  rounds: number;
  pairs: (LPair & { runs: number })[];
  entrants: Record<string, { wins: number; out: number | null; passedBye: boolean }>;
}
function runAll(
  L: Lad,
  pick: (p: LPair, lanes: { L: string | null; R: string | null }) => string | null = p =>
    p.a && p.b ? (p.a.seed < p.b.seed ? p.a.entryId : p.b.entryId) : (p.a || p.b)!.entryId
) {
  let lad: Lad = L;
  for (let i = 0; i < 100 && !E.done(lad); i++) {
    const open: LPair[] = E.nextPairs(lad);
    if (!open.length) break;
    const p = open[0],
      lanes = E.lanesFor(lad, p.id),
      w = pick(p, lanes);
    const lane: Lane | null = w === null ? null : lanes.L === w ? 'L' : 'R';
    lad = E.record(lad, p.id, win(lane, lane ? (p.a && p.b ? 'faster' : 'bye') : 'dq'), { L: lanes.L, R: lanes.R });
  }
  return lad;
}

test('ladder seed order: 1v16, 8v9, 4v13, 5v12, 2v15, 7v10, 3v14, 6v11; sizes 4/8/16/32', () => {
  assert.deepEqual(E.seedOrder(16), [1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]);
  assert.deepEqual(E.seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(E.seedOrder(4), [1, 4, 2, 3]);
  assert.equal(E.seedOrder(32).length, 32);
  assert.deepEqual(E.seedOrder(32).slice(0, 4), [1, 32, 16, 17]);
  assert.deepEqual([3, 4, 5, 8, 9, 13, 16, 17, 32, 40].map(E.ladderSize), [4, 4, 8, 8, 16, 16, 16, 32, 32, 32]);
  assert.equal(E.roundName(4, 4), 'Final');
  assert.equal(E.roundName(3, 4), 'Semi-final');
  assert.equal(E.roundName(2, 4), 'Quarter-final');
  assert.equal(E.roundName(1, 4), 'Round 1');
});

test('16-car ladder: pairs from the seeds, winners advance to the right slot, the champion and the standings', () => {
  const lad = E.createLadder(ids(16), P.clean({}));
  assert.equal(lad.size, 16);
  assert.equal(lad.rounds, 4);
  const r1 = lad.pairs.filter((p: LPair) => p.round === 1).map((p: LPair) => `${p.a!.seed}v${p.b!.seed}`);
  assert.deepEqual(r1, ['1v16', '8v9', '4v13', '5v12', '2v15', '7v10', '3v14', '6v11']);
  assert.equal(E.nextPairs(lad).length, 8);
  const done = runAll(lad);
  assert.equal(E.champion(done), 'e1');
  const final = done.pairs.find((p: LPair) => p.round === 4);
  assert.deepEqual([final!.a!.seed, final!.b!.seed], [1, 2]);
  const st = E.standings(done);
  assert.deepEqual(
    st.slice(0, 2).map((s: { entryId: string; place: number }) => [s.entryId, s.place]),
    [
      ['e1', 1],
      ['e2', 2]
    ]
  );
  assert.deepEqual(
    st.slice(2, 4).map((s: { place: number }) => s.place),
    [3, 3],
    'the two semi-final losers share third'
  );
  assert.equal(st[4].place, 5);
  assert.equal(st[15].place, 9);
  assert.equal(done.entrants.e1.wins, 4);
  assert.equal(
    lad.pairs.every((p: LPair) => !p.done),
    true,
    'record() gives a new ladder; the old one is unchanged'
  );
});

test('13-entrant ladder: a 16 ladder with byes for seeds 1, 2 and 3 (mustStage: they make a single run; free: they advance at once)', () => {
  const lad = E.createLadder(ids(13), P.clean({ byeRun: 'mustStage' }));
  assert.equal(lad.size, 16);
  const byes = lad.pairs.filter((p: LPair) => p.round === 1 && (!p.a || !p.b));
  assert.deepEqual(byes.map((p: LPair) => (p.a || p.b)!.seed).sort(), [1, 2, 3]);
  assert.ok(
    byes.every((p: LPair) => p.bye && !p.done),
    'a bye run still has to be made'
  );
  const lanes = E.lanesFor(lad, byes[0].id);
  assert.equal(lanes.L, 'e1');
  assert.equal(lanes.R, null);
  const after = E.record(lad, byes[0].id, win('L', 'bye'), lanes);
  assert.equal(after.pairs.find((p: LPair) => p.id === byes[0].id).winner, 'e1');
  assert.equal(after.entrants.e1.wins, 1, 'a bye counts as a round won');
  const free = E.createLadder(ids(13), P.clean({ byeRun: 'free' }));
  const fb = free.pairs.filter((p: LPair) => p.round === 1 && p.bye);
  assert.ok(fb.every((p: LPair) => p.done && p.reason === 'bye'));
  assert.equal(E.nextPairs(free).length, 5, 'only the five real pairs of round 1 are open');
  assert.equal(free.entrants.e1.passedBye, true);
  const done = runAll(free);
  assert.equal(E.champion(done), 'e1');
  assert.equal(E.standings(done).length, 13);
});

test('short and odd fields: 2, 3, 5 entrants; a pair where both are out gives the next round a bye', () => {
  const two = E.createLadder(ids(2), P.clean({ byeRun: 'free' }));
  assert.equal(two.size, 4);
  assert.equal(E.nextPairs(two).length, 1, 'straight to the final');
  assert.equal(E.champion(runAll(two)), 'e1');
  const five = E.createLadder(ids(5), P.clean({ byeRun: 'free' }));
  assert.equal(five.size, 8);
  assert.equal(E.champion(runAll(five)), 'e1');
  // both out (dq) in 4v5: seed 1 gets a bye in round 2
  let lad = E.createLadder(ids(5), P.clean({ byeRun: 'free' }));
  const p45 = E.nextPairs(lad).find((p: LPair) => p.a && p.b && [p.a.seed, p.b.seed].includes(4));
  const lanes = E.lanesFor(lad, p45.id);
  lad = E.record(lad, p45.id, { winner: null, reason: 'dq', rerun: false }, lanes);
  const semi = lad.pairs.find((p: LPair) => p.round === 2 && p.slot === 0);
  assert.equal(semi.done, true, 'free bye in round 2');
  assert.equal(semi.winner, 'e1');
  assert.equal(lad.entrants.e4.out, 1);
  assert.equal(lad.entrants.e5.out, 1);
});

test('reruns keep the pair open; a winner who is not in the pair is refused', () => {
  let lad = E.createLadder(ids(4), P.clean({}));
  const p = E.nextPairs(lad)[0];
  const lanes = E.lanesFor(lad, p.id);
  lad = E.record(lad, p.id, win(null, 'rerun'), lanes);
  const again = lad.pairs.find((x: LPair) => x.id === p.id);
  assert.equal(again.done, false);
  assert.equal(again.runs, 1);
  lad = E.record(lad, p.id, win('R'), lanes);
  assert.equal(lad.pairs.find((x: LPair) => x.id === p.id).winner, lanes.R);
  const bad = E.record(E.createLadder(ids(4), P.clean({})), p.id, win('L'), { L: 'stranger', R: 'e4' });
  assert.equal(bad.pairs.find((x: LPair) => x.id === p.id).winner, null);
  assert.equal(E.record(lad, 'nope', win('L'), lanes).pairs.length, lad.pairs.length);
});

test('lane choice: betterQualifier, betterLastEt (the lower ET of the last round), passBye loses lane choice, alternate', () => {
  const prof = (laneChoice: string, extra: Record<string, unknown> = {}) => P.clean({ laneChoice, byeRun: 'mustStage', ...extra });
  // round 1: the better qualifier chooses (default preference Left)
  let lad = E.createLadder(ids(4), prof('betterLastEt'));
  const p1 = lad.pairs[0];
  assert.deepEqual(E.lanesFor(lad, p1.id), { L: 'e1', R: 'e4', chooser: 'e1' });
  lad = E.setPreference(lad, 'e1', 'R');
  assert.deepEqual(E.lanesFor(lad, p1.id), { L: 'e4', R: 'e1', chooser: 'e1' });
  // round 2: e1 ran 1.1200, e2 ran 1.0900 → e2 chooses
  lad = E.createLadder(ids(4), prof('betterLastEt'));
  const [a, b] = lad.pairs;
  lad = E.record(lad, a.id, win('L', 'faster', { L: 1120000, R: 1130000 }), { L: 'e1', R: 'e4' });
  lad = E.record(lad, b.id, win('L', 'faster', { L: 1090000, R: 1095000 }), { L: 'e2', R: 'e3' });
  const fin = E.nextPairs(lad)[0];
  assert.equal(E.lanesFor(lad, fin.id).chooser, 'e2');
  // betterQualifier: e1 chooses whatever the ETs
  let lq = E.createLadder(ids(4), prof('betterQualifier'));
  lq = E.record(lq, lq.pairs[0].id, win('L', 'faster', { L: 1120000 }), { L: 'e1', R: 'e4' });
  lq = E.record(lq, lq.pairs[1].id, win('L', 'faster', { L: 1090000 }), { L: 'e2', R: 'e3' });
  assert.equal(E.lanesFor(lq, E.nextPairs(lq)[0].id).chooser, 'e1');
  // passBye: e1 had a free bye (no run), e2 ran: e2 chooses
  let lb = E.createLadder(ids(3), prof('betterLastEt', { byeRun: 'free' }));
  const real = E.nextPairs(lb)[0];
  lb = E.record(lb, real.id, win('L', 'faster', { L: 1200000 }), E.lanesFor(lb, real.id));
  assert.equal(E.lanesFor(lb, E.nextPairs(lb)[0].id).chooser, 'e2');
  let lk = E.createLadder(ids(3), prof('betterLastEt', { byeRun: 'free', passBye: 'keepsLaneChoice' }));
  lk = E.record(lk, E.nextPairs(lk)[0].id, win('L', 'faster', { L: 1200000 }), E.lanesFor(lk, E.nextPairs(lk)[0].id));
  assert.equal(E.lanesFor(lk, E.nextPairs(lk)[0].id).chooser, 'e2', 'kept, but e1 has no ET to compare: the one with an ET chooses');
  // alternate: each takes the other lane than last time
  let la = E.createLadder(ids(4), prof('alternate'));
  la = E.record(la, la.pairs[0].id, win('L'), { L: 'e1', R: 'e4' });
  la = E.record(la, la.pairs[1].id, win('R'), { L: 'e3', R: 'e2' });
  assert.deepEqual(E.lanesFor(la, E.nextPairs(la)[0].id), { L: 'e2', R: 'e1', chooser: null });
});

test('bracket dial-ins per round: the last one set counts; dialsFor gives them by lane', () => {
  let lad = E.createLadder(ids(4), P.clean({ handicap: 'dial' }));
  lad = E.setDial(lad, 'e1', 1, 1150000);
  lad = E.setDial(lad, 'e4', 1, 1100000);
  assert.deepEqual(E.dialsFor(lad, lad.pairs[0].id), { L: 1150000, R: 1100000 });
  lad = E.setDial(lad, 'e1', 2, 1140000);
  assert.equal(E.dialFor(lad, 'e1', 1), 1150000);
  assert.equal(E.dialFor(lad, 'e1', 3), 1140000, 'a later round keeps the last dial');
  assert.equal(E.dialFor(lad, 'e2', 1), null);
  lad = E.setDial(lad, 'e1', 2, null);
  assert.equal(E.dialFor(lad, 'e1', 2), null, 'cleared for that round: not back to the earlier one');
  assert.equal(E.dialFor(lad, 'e1', 1), 1150000);
});

test('qualifying: best ET per entrant, tie-breaks ET → speed → RT, field and bump spot (only when entrants outnumber it)', () => {
  const entries = ids(5).map(id => ({ id }));
  const passes = [
    { entryId: 'e1', et: 1100000, speedMmps: 11000, rt: 50000 },
    { entryId: 'e1', et: 1090000, speedMmps: 11000, rt: 50000 },
    { entryId: 'e2', et: 1080000, speedMmps: 11000, rt: 50000, fouls: ['deslot'] },
    { entryId: 'e2', et: 1095000, speedMmps: 11100, rt: 50000 },
    { entryId: 'e3', et: 1095000, speedMmps: 11200, rt: 70000 },
    { entryId: 'e4', et: 1095000, speedMmps: 11200, rt: 40000, fouls: ['redLight'] },
    { entryId: 'e5', et: null }
  ];
  const q = E.qualify(entries, passes, P.clean({}), { field: 4 });
  assert.deepEqual(
    q.rows.map((r: { entryId: string }) => r.entryId),
    ['e1', 'e4', 'e3', 'e2', 'e5']
  );
  assert.equal(q.rows[0].best.et, 1090000);
  assert.equal(q.rows[3].best.et, 1095000, 'a deslot pass does not count');
  assert.equal(q.rows[4].best, null);
  assert.equal(q.showBump, true);
  assert.equal(q.bumpSpot, 4);
  assert.equal(q.rows[3].bump, true);
  assert.equal(q.rows[4].inField, false);
  const q2 = E.qualify(entries, passes, P.clean({}), { field: 8 });
  assert.equal(q2.showBump, false, 'no bump line when everyone is in');
  assert.equal(q2.bumpSpot, null);
  const tie = E.qualify(entries, passes, P.clean({ qualifyTie: ['et', 'rt', 'speed'] }));
  assert.deepEqual(
    tie.rows.slice(1, 4).map((r: { entryId: string }) => r.entryId),
    ['e4', 'e2', 'e3'],
    'RT before speed'
  );
});

test('qualifying by package, RT and index; session pairs swap lanes', () => {
  const entries = [
    { id: 'a', dialUs: 1100000 },
    { id: 'b', dialUs: 1050000 }
  ];
  const passes = [
    { entryId: 'a', et: 1102000, rt: 80000 },
    { entryId: 'b', et: 1049000, rt: 10000 }
  ];
  assert.equal(E.qualify(entries, passes, P.clean({ qualifyBy: 'package' })).rows[0].entryId, 'b');
  assert.equal(E.qualify(entries, passes, P.clean({ qualifyBy: 'rt' })).rows[0].entryId, 'b');
  const idx = E.qualify(entries, passes, P.clean({ qualifyBy: 'index' }));
  assert.equal(idx.rows[0].entryId, 'a', 'b ran under its index');
  const sp = E.sessionPairs(
    ids(5).map(id => ({ id })),
    1
  );
  assert.deepEqual(
    sp.map((p: { L: { id: string } | null; R: { id: string } | null }) => [p.L && p.L.id, p.R && p.R.id]),
    [
      ['e1', 'e2'],
      ['e3', 'e4'],
      ['e5', null]
    ]
  );
  const sp2 = E.sessionPairs(
    ids(5).map(id => ({ id })),
    2
  );
  assert.deepEqual(
    sp2.map((p: { L: { id: string } | null; R: { id: string } | null }) => [p.L && p.L.id, p.R && p.R.id]),
    [
      ['e2', 'e1'],
      ['e4', 'e3'],
      ['e5', null]
    ]
  );
});

test('King of the Hill and match race (best of 3, lanes swap, reruns do not count)', () => {
  let k = E.createKoth(['a', 'b', 'c', 'd']);
  assert.deepEqual(E.kothNext(k), { king: 'a', challenger: 'b' });
  k = E.kothRecord(k, 'a');
  k = E.kothRecord(k, 'c');
  k = E.kothRecord(k, null, true);
  assert.deepEqual(E.kothNext(k), { king: 'c', challenger: 'd' });
  k = E.kothRecord(k, 'c');
  assert.equal(E.kothNext(k), null);
  assert.equal(k.king, 'c');
  assert.deepEqual(k.defenses, { a: 1, c: 1 });
  let m = E.createMatch('jeroen', 'sanne', 3);
  assert.deepEqual(E.matchLanes(m), { L: 'jeroen', R: 'sanne' });
  m = E.matchRecord(m, win('L'));
  assert.deepEqual(E.matchLanes(m), { L: 'sanne', R: 'jeroen' }, 'the lanes swap');
  m = E.matchRecord(m, win(null, 'rerun'));
  assert.equal(m.runs.length, 1);
  m = E.matchRecord(m, win('L'));
  assert.equal(E.matchWinner(m), null, '1 – 1');
  m = E.matchRecord(m, win('L'));
  assert.equal(E.matchWinner(m), 'jeroen');
  assert.equal(E.matchRecord(m, win('R')).runs.length, 3, 'decided: nothing more is recorded');
  assert.equal(E.createMatch('a', 'b', 4).bestOf, 5, 'best of an odd number');
});

test('series points: by rounds won, qualifying bonus, record bonus, attendance; the series table', () => {
  const lad = runAll(E.createLadder(ids(4), P.clean({})));
  const q = E.qualify(
    ids(5).map(id => ({ id })),
    ids(5).map((id, i) => ({ entryId: id, et: 1100000 + i * 1000 })),
    P.clean({})
  );
  const pts = E.eventPoints(P.clean({}).points, { ladder: lad, qualifying: q, records: ['e1'], attendees: ['e5'] });
  assert.deepEqual(pts.e1, { total: 60 + 5 + 10 + 5, rounds: 60, qualifying: 5, record: 10, attendance: 5 });
  assert.equal(pts.e2.rounds, 40, 'runner-up: one round won');
  assert.equal(pts.e4.rounds, 20);
  assert.equal(pts.e5.rounds, 0, 'not in the ladder');
  assert.equal(pts.e5.qualifying, 1);
  const series = E.seriesStandings([pts, pts]);
  assert.equal(series[0].entryId, 'e1');
  assert.equal(series[0].total, 160);
  assert.equal(series[0].events, 2);
});

test('records: the 2 % backup rule, pending records, personal bests', () => {
  const runs = [
    { id: 'r1', carId: 'camaro', classId: 'ps', stripId: 'club', eventId: 'n12', et: 1069800, speedMmps: 11360 },
    { id: 'r2', carId: 'camaro', classId: 'ps', stripId: 'club', eventId: 'n12', et: 1089000, speedMmps: 11200 }, // within 2 % of 1.0698 (≤ 1.0912)
    { id: 'r3', carId: 'vega', classId: 'ps', stripId: 'club', eventId: 'n12', et: 1060000, speedMmps: 11500 }, // no backup
    { id: 'r4', carId: 'vega', classId: 'ps', stripId: 'club', eventId: 'n11', et: 1070000, speedMmps: 11400 }, // another event
    { id: 'r5', carId: 'nova', classId: 'ps', stripId: 'club', eventId: 'n12', et: 1050000, fouls: ['redLight'] }
  ];
  const rec = Rec.records(runs, 2)['club|ps'];
  assert.equal(rec.et.value, 1069800);
  assert.equal(rec.et.runId, 'r1');
  assert.equal(rec.et.backupRunId, 'r2');
  assert.equal(rec.pendingEt.runId, 'r3', 'quicker, but not backed up at the same event');
  assert.equal(rec.speed.value, 11360, 'r2 backs up 11360 within 2 % (≥ 11132.8)');
  assert.equal(Rec.backedUp(runs[0], 'et', runs, 1.5), null, '1.5 %: 1.0890 is too slow to back up 1.0698');
  assert.equal(Rec.backedUp(runs[0], 'et', runs, 2).id, 'r2');
  const chk = Rec.check(
    { id: 'r6', carId: 'vega', classId: 'ps', stripId: 'club', eventId: 'n12', et: 1068000, speedMmps: 11300, rt: 20000 },
    runs,
    2
  );
  assert.equal(chk.record.et, 'new', 'r6 beats 1.0698 and is backed up by r3 (1.0600)');
  assert.equal(chk.pb.et, false, 'vega already ran 1.0600');
  assert.equal(chk.pb.rt, true);
  const chk2 = Rec.check({ id: 'r7', carId: 'nova', classId: 'ps', stripId: 'club', eventId: 'n13', et: 1065000 }, runs, 2);
  assert.equal(chk2.record.et, 'pending');
  assert.equal(Rec.check({ id: 'r8', carId: 'nova', et: 1000000, fouls: ['deslot'] }, runs).record.et, null, 'a fouled run sets nothing');
  const pb = Rec.personalBests(runs);
  assert.equal(pb['vega|club'].et.value, 1060000);
  assert.equal(pb['nova|club'].et, null, 'a red-light run is not a best');
  const best = Rec.bests([
    { id: 'a', et: 1, rt: -3000 },
    { id: 'b', et: 2, rt: 0 }
  ]);
  assert.equal(best.rt.value, 0, 'the best RT is the lowest non-negative one');
  const row = Rec.fromVerdict(
    { rt: 43000, et: 1087400, splits: { s60: 392100 }, speed: { mmps: 11000 }, fouls: [] },
    { id: 'x', carId: 'camaro' }
  );
  assert.deepEqual([row.et, row.s60, row.speedMmps, row.carId], [1087400, 392100, 11000, 'camaro']);
});
