// SlotForge Stage: what the independent review of 2026-12-22 found, each kept right by a test. The recovery and the event records are tested against
// the real storages, not a stand-in.
const tidy = require('./tidy.cjs');
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Session = require('../renderer/drag/session.js'),
  Sim = require('../renderer/drag/sim.js'),
  S = require('../renderer/drag/strip.js'),
  P = require('../renderer/drag/profile.js'),
  E = require('../renderer/drag/event.js');
const Database = require('../main/db'),
  Repository = require('../main/data-repository');
const { StorageLifecycle, JsonLifecycleBackend, validResume } = require('../main/storage-lifecycle');
const { migrateCopy } = require('../main/sqlite-migration'),
  { forkCopy, WorkingStore } = require('../main/sqlite-working');
type T = import('node:test').TestContext;

const strip = S.create({ id: 's1', name: 'Clubhouse Strip', scale: 24, timedFt: 660 });
const entrants = (n: number) =>
  Array.from({ length: n }, (_x, i) => ({
    id: 'e' + (i + 1),
    name: 'Racer ' + (i + 1),
    driverId: 'd' + (i + 1),
    carId: 'c' + (i + 1),
    dialUs: 1100000
  }));
type Fixed = Record<string, { rt?: number; et?: number }>;
function make(kind: string, n = 2, o: Record<string, unknown> = {}, profile: Record<string, unknown> = {}) {
  const ses = Session.create({
    kind,
    steps: [kind],
    opts: { bestOf: 5, ...o },
    strip,
    entrants: entrants(n),
    profile: P.clean({ ...P.DEFAULTS, ...profile }),
    rnd: Sim.rng(3)
  });
  let t = 0;
  // one pair up to its verdict (not accepted)
  const run = (fixed: Fixed) => {
    ses.call((t += 60e6));
    const cars: Record<string, unknown> = {};
    for (const l of ['L', 'R'])
      if (ses.plan.lanes[l]) cars[l] = Sim.car({ entry: ses.entry(ses.plan.lanes[l]), etUs: 1080000, etSpreadUs: 0, rtUs: 50000 });
    Sim.drive(ses.run, cars, Sim.rng(5), { t0: t, dials: ses.plan.dials, fixed });
    ses.finishCommands();
    return ses.judge();
  };
  return { ses, run, accept: () => ses.accept(t) };
}
const FAIR = { L: { rt: 50000, et: 1080000 }, R: { rt: 60000, et: 1090000 } };

test('the same foul for both lanes is judged again: worse red loses, nobody wins a double no-show or disqualification', () => {
  const { ses, run } = make('match');
  assert.equal(run(FAIR).winner, 'L');
  for (const f of ['noShow', 'dq']) {
    const v = ses.setChange({ fouls: { L: f, R: f } });
    assert.equal(v.winner, null, f);
    assert.equal(v.reason, f);
    assert.equal(v.mov, null);
  }
  const v = ses.setChange({ fouls: { L: 'redLight', R: 'redLight' } });
  assert.equal(v.reason, 'redLight');
  assert.equal(v.winner, 'R', 'the left lane left first');
  const back = ses.setChange(null);
  assert.equal(back.winner, 'L');
  assert.ok(back.mov.us > 0);
});

test('a winner set by the race director has no margin and is no holeshot; the winner of the clock keeps his', () => {
  const { ses, run } = make('match');
  const judged = run(FAIR);
  const v = ses.setChange({ winner: 'R' });
  assert.deepEqual([v.winner, v.loser, v.reason, v.mov], ['R', 'L', 'director', null]);
  assert.deepEqual(ses.setChange({ winner: 'L' }).mov, judged.mov);
  ses.setChange(null);
  ses.setChange({ winner: 'R' });
  const row = ses.accept(1).passes.find((p: { winner: boolean }) => p.winner);
  assert.deepEqual([row.laneId, row.movUs, row.holeshot, row.reason], ['R', null, false, 'director']);
});

test('a disqualified car does not go through on a bye', () => {
  const { ses, run, accept } = make('ladder', 3, {}, { byeRun: 'mustStage' });
  const p = ses.upcoming(1)[0];
  assert.equal(p.bye, true);
  const v = run(FAIR);
  assert.deepEqual([v.winner, v.reason], ['L', 'bye']);
  const out = ses.setChange({ fouls: { L: 'dq' } });
  assert.deepEqual([out.winner, out.reason], [null, 'dq']);
  accept();
  while (!ses.state.done) {
    assert.ok(!Object.values(ses.upcoming(1)[0].lanes).includes(p.lanes.L), 'out of the ladder');
    run(FAIR);
    accept();
  }
  assert.notEqual(E.champion(ses.state.ladder), p.lanes.L);
});

test('a holeshot in a bracket is read against the dial-ins, not the bare ET', () => {
  // the slower-dialled car (1.500) against the quicker one (1.000)
  const go = (slowRun: { rt: number; et: number }, quickRun: { rt: number; et: number }) => {
    const { ses, run } = make('bracket', 4);
    const p = ses.upcoming(1)[0];
    ses.setDial(p.lanes.L, 1500000);
    ses.setDial(p.lanes.R, 1000000);
    return run({ L: slowRun, R: quickRun });
  };
  const plain = go({ rt: 50000, et: 1510000 }, { rt: 40000, et: 1030000 });
  assert.deepEqual([plain.winner, plain.reason], ['L', 'faster'], 'the worse light: no holeshot');
  const hole = go({ rt: 20000, et: 1510000 }, { rt: 60000, et: 1005000 });
  assert.deepEqual([hole.winner, hole.reason], ['L', 'holeshot']);
});

test('without a reaction time the clock decides, with a handicap against the dial-ins; without an ET the reaction time does', () => {
  const J = require('../renderer/drag/judge.js');
  const lane = (rt: number | null, et: number | null, dialUs: number | null, finishAt: number | null) => ({
    rt,
    et,
    splits: {},
    speed: null,
    finishAt,
    package: null,
    dialUs,
    dialDelta: dialUs && et ? et - dialUs : null,
    fouls: []
  });
  const go = (L: object, R: object, o: object) =>
    J.decide({ lanes: { L: {}, R: {} } }, { L, R }, P.clean({ ...P.DEFAULTS, ...o }), { strip });
  const v = go(lane(null, 1100000, null, 1100000), lane(30000, 1090000, null, 1120000), {});
  assert.deepEqual([v.winner, v.reason, v.mov], ['R', 'faster', null]);
  assert.equal(go(lane(null, 1510000, 1500000, 0), lane(30000, 1030000, 1000000, 0), { handicap: 'dial' }).winner, 'L');
  for (const winBy of ['etOnly', 'closestToDial', 'firstToFinish'])
    assert.equal(go(lane(40000, null, null, null), lane(30000, null, null, null), { winBy }).winner, 'R', winBy);
});

test('test & tune: no staggered tree and no breakout', () => {
  const { run, accept } = make('testTune', 2, {}, { handicap: 'dial', breakout: true });
  const v = run(FAIR);
  assert.deepEqual([v.perLane.L.fouls, v.perLane.R.fouls], [[], []]);
  assert.ok(accept().passes.every((p: { invalid: boolean }) => !p.invalid));
});

test('undo drops a result that waits before it takes back an accepted run, and leaves the dial-ins of now', () => {
  const { ses, run, accept } = make('bracket', 4);
  run(FAIR);
  accept();
  assert.equal(ses.state.passes.length, 2);
  run(FAIR);
  assert.equal(ses.canUndo(), true);
  assert.equal(ses.undo(1), true);
  assert.equal(ses.state.passes.length, 2, 'the accepted run is still there');
  assert.equal(ses.run, null);
  ses.setDial('e4', 1234000);
  assert.equal(ses.undo(2), true);
  assert.equal(ses.state.passes.length, 0);
  assert.equal(ses.entry('e4').dialUs, 1234000);
  const p = ses.upcoming(9).find((x: { lanes: Record<string, string> }) => Object.values(x.lanes).includes('e4'));
  assert.equal(p.dials[p.lanes.L === 'e4' ? 'L' : 'R'], 1234000);
});

test('a dial-in that is cleared in a later round stays cleared', () => {
  let L = E.createLadder(['a', 'b', 'c', 'd'], P.clean({ handicap: 'dial' }));
  L = E.setDial(L, 'a', 1, 1100000);
  assert.equal(E.dialFor(L, 'a', 2), 1100000);
  L = E.setDial(L, 'a', 2, null);
  assert.equal(E.dialFor(L, 'a', 2), null);
  assert.equal(E.dialFor(JSON.parse(JSON.stringify(L)), 'a', 3), null, 'also from the recovery');
  assert.equal(E.dialFor(L, 'a', 1), 1100000);
});

test('conditions take a decimal comma, and a wrong figure leaves the old one', () => {
  const { ses } = make('match');
  assert.equal(ses.setConditions({ trackC: '24,5', humidity: '55' }), true);
  assert.equal(ses.state.conditions.trackC, 24.5);
  assert.equal(ses.setConditions({ trackC: 'warm', airC: '' }), false);
  assert.deepEqual([ses.state.conditions.trackC, ses.state.conditions.airC, ses.state.conditions.humidity], [24.5, null, 55]);
});

test('the event keeps the rules it was raced with', () => {
  const { ses } = make('match', 2, {}, { name: 'Club', backupPct: 3 });
  const ev = ses.eventRecord({});
  assert.equal(ev.profile.name, 'Club');
  assert.deepEqual(ev.profile.points, ses.profile.points);
  assert.equal(ev.profile.backupPct, 3);
});

// ---- storage ----
function stores(t: T) {
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'stage-review-'))),
    db = new Database(path.join(dir, 'source.json'));
  db.data.tracks = [
    { id: 's1', name: 'Strip' },
    { id: 's2', name: 'Other' }
  ];
  db.data.drivers = [
    { id: 'd1', name: 'Jeroen' },
    { id: 'd2', name: 'Sanne' },
    { id: 'd3', name: 'Jeroen B.' }
  ];
  db.data.dragevents = [
    {
      id: 'ev',
      name: 'Night',
      status: 'done',
      stripId: 's1',
      entries: [
        { id: 'e1', driverId: 'd3', name: 'Jeroen B.', ownerId: 'd3', ownerName: 'Jeroen B.' },
        { id: 'e2', driverId: 'd2', name: 'Sanne' }
      ],
      results: [{ entryId: 'e1', driverId: 'd3', driverName: 'Jeroen B.', carName: 'Camaro' }],
      sessionIds: ['x']
    },
    { id: 'plan', name: 'Next', status: 'planned', stripId: 's1', entries: [], sessionIds: [] },
    { id: 'else', name: 'Away', status: 'done', stripId: 's2', entries: [], sessionIds: [] }
  ];
  db.data.sessions = [{ id: 'x', kind: 'drag', eventId: 'ev', trackId: 's1', date: '2026-12-01', standings: [] }];
  db.saveNow();
  const copy = path.join(dir, 'copy'),
    work = path.join(dir, 'work');
  migrateCopy({ source: db.file, destination: copy });
  forkCopy(copy, work);
  const store = new WorkingStore(work);
  t.after(async () => {
    store.close();
    await db.writesIdle();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { db, store };
}
const eventsOf = (store: any) =>
  // any: the working store
  store
    .statement("SELECT id FROM records WHERE entity='dragevents' ORDER BY ordinal")
    .all()
    .map((r: { id: string }) => store.get('dragevents', r.id, true).value);

test('the recovery of a drag race is kept and read back by both storages', async (t: T) => {
  const { ses, run, accept } = make('match');
  run(FAIR);
  accept();
  const snap = JSON.parse(
    JSON.stringify({
      v: 1,
      at: 'now',
      name: 'Night',
      race: { setup: {}, track: {}, rows: [], drag: { storageRunId: 'k', state: ses.state } }
    })
  );
  assert.equal(validResume(snap), true);
  assert.equal(validResume({ ...snap, v: undefined }), false);
  const { db, store } = stores(t);
  const life = await new StorageLifecycle(new JsonLifecycleBackend(db)).initialize();
  assert.notEqual(await life.saveResume(snap), false);
  const back = await life.resume();
  assert.equal(back.race.drag.state.passes.length, 2);
  const again = Session.create({ kind: 'match', steps: ['match'], strip, entrants: entrants(2), state: back.race.drag.state });
  assert.equal(again.state.passes.length, 2);
  store.command({ id: 'r', type: 'setRaceResume', snapshot: snap, expectedRevision: store.revision('@meta', 'raceResume') });
  assert.deepEqual(store.get('@meta', 'raceResume', true).value.race.drag.state.passes, snap.race.drag.state.passes);
});

test('results that were saved to a file come back with their event', (t: T) => {
  const Transfer = require('../main/transfer'),
    Passes = require('../main/drag-passes');
  const { ses, run, accept } = make('match', 2, { bestOf: 1 });
  run(FAIR);
  accept();
  const s: any = {
    id: 'resc',
    kind: 'drag',
    eventId: ses.state.eventId,
    trackId: 's1',
    date: '2026-12-22',
    standings: [],
    event: ses.eventRecord({})
  }; // any: a session as the race window sends it
  const bundle = {
    format: Transfer.FORMAT,
    fileVersion: 1,
    items: {
      dragevents: [Passes.eventRecord(s, s.id, null)],
      sessions: [{ ...s, event: undefined }],
      laps: ses.state.passes.map((p: object, i: number) => ({ ...p, id: 'l' + i, sessionId: 'resc' }))
    }
  };
  const { db } = stores(t),
    had = db.data.dragevents.length;
  Transfer.apply(db, bundle);
  const ev = db.data.dragevents[had],
    kept = db.data.sessions[db.data.sessions.length - 1];
  assert.equal(kept.eventId, ev.id);
  assert.deepEqual(ev.sessionIds, [kept.id]);
  assert.ok(db.data.laps.every((l: { eventId: string }) => l.eventId === ev.id));
});

test('two racers merged into one: past events follow, with the name', async (t: T) => {
  const { db, store } = stores(t);
  await new Repository(db).mergeDrivers('d3', 'd1');
  store.command({
    id: 'm',
    type: 'mergeDrivers',
    fromId: 'd3',
    intoId: 'd1',
    expectedFromRevision: store.revision('drivers', 'd3'),
    expectedIntoRevision: store.revision('drivers', 'd1')
  });
  for (const ev of [db.list('dragevents')[0], eventsOf(store)[0]]) {
    assert.deepEqual(ev.entries[0], { id: 'e1', driverId: 'd1', name: 'Jeroen', ownerId: 'd1', ownerName: 'Jeroen' });
    assert.deepEqual(ev.entries[1], { id: 'e2', driverId: 'd2', name: 'Sanne' });
    assert.deepEqual(ev.results[0], { entryId: 'e1', driverId: 'd1', driverName: 'Jeroen', carName: 'Camaro' });
  }
});

test('a deleted strip takes its raced events along; a planned one stays without a strip', (t: T) => {
  const { db, store } = stores(t);
  db.remove('tracks', 's1');
  store.command({ id: 'd', type: 'removeRecord', entity: 'tracks', recordId: 's1', expectedRevision: store.revision('tracks', 's1') });
  for (const list of [db.list('dragevents'), eventsOf(store)])
    assert.deepEqual(
      list.map((e: { id: string; stripId: string }) => [e.id, e.stripId]),
      [
        ['plan', ''],
        ['else', 's2']
      ]
    );
});
