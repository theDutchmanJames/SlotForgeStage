// SlotForge Stage: a result corrected after the event was saved (renderer/drag/correct.ts), on events that were really run with the simulator, and the
// write in both storages: the passes, the event and the standings together, checked once more.
const tidy = require('./tidy.cjs');
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const C = require('../renderer/drag/correct.js'),
  Session = require('../renderer/drag/session.js'),
  Sim = require('../renderer/drag/sim.js'),
  E = require('../renderer/drag/event.js'),
  S = require('../renderer/drag/strip.js');
const Database = require('../main/db'),
  Repository = require('../main/data-repository'),
  { migrateCopy } = require('../main/sqlite-migration'),
  { forkCopy, WorkingStore } = require('../main/sqlite-working');
const strip = S.create({ id: 'clubhouse', name: 'Clubhouse Strip', scale: 24, timedFt: 660 });

// a whole event: left is quicker unless fixed says otherwise. n: the entrants, stop: the runs after which it is saved halfway
function raced(steps: string[], n: number, o: { opts?: object; stop?: number; fixed?: (i: number) => object } = {}) {
  const rnd = Sim.rng(11),
    list = Array.from({ length: n }, (_x, i) => ({
      id: 'e' + (i + 1),
      name: 'Racer ' + (i + 1),
      driverId: 'd' + (i + 1),
      carId: 'c' + (i + 1)
    })),
    cars = Object.fromEntries(list.map((e, i) => [e.id, Sim.car({ entry: e, etUs: 1070000 + i * 9000, rtUs: 50000 })]));
  const ses = Session.create({ kind: steps[0], steps, opts: { qualifySessions: 1, ...o.opts }, strip, entrants: list, rnd, eventId: 'ev' });
  for (let i = 0; !ses.state.done && i < (o.stop ?? 99); i++) {
    const t0 = (i + 1) * 60e6;
    ses.call(t0);
    const p = ses.plan,
      on = Object.fromEntries(['L', 'R'].filter(l => p.lanes[l]).map(l => [l, cars[p.lanes[l]]]));
    Sim.drive(ses.run, on, rnd, {
      t0,
      dials: p.dials,
      fixed: o.fixed ? o.fixed(i) : { L: { rt: 50000, et: 1050000 + i * 100 }, R: { rt: 60000, et: 1150000 } }
    });
    ses.finishCommands();
    assert.ok(ses.accept(t0 + 9e6, new Date(1.8e12 + t0 / 1000).toISOString()).ok);
  }
  const ev = JSON.parse(JSON.stringify(ses.eventRecord({ sessionId: 's' }))),
    passes = JSON.parse(JSON.stringify(ses.state.passes)).map((p: object, i: number) => ({ id: 'p' + i, sessionId: 's', ...p })),
    standings = JSON.parse(JSON.stringify(ses.standings()));
  return { ses, ev, passes, standings, plan: (runId: string, w: object) => C.plan(ev, passes, standings, runId, w) };
}
const placeOf = (rows: any[], id: string) => rows.find(r => r.entryId === id).pos; // any: standings rows

test('the final: another winner is the champion, and the standings follow; the times stay', () => {
  const x = raced(['ladder'], 8),
    L = x.ev.ladder,
    final = L.pairs.find((p: { round: number }) => p.round === L.rounds);
  const runs = x.passes.filter((p: { pairId: string }) => p.pairId === final.id),
    was = runs.find((p: { winner: boolean }) => p.winner),
    other = runs.find((p: { winner: boolean }) => !p.winner);
  const r = x.plan(was.runId, { winner: other.laneId, fouls: { [was.laneId]: 'deslot' } });
  assert.equal(r.error, undefined);
  assert.equal(E.champion(r.event.ladder), other.entryId);
  assert.deepEqual([placeOf(r.standings, other.entryId), placeOf(r.standings, was.entryId)], [1, 2]);
  assert.deepEqual(r.event.results, r.standings);
  const p = Object.fromEntries(r.passes.map((q: { id: string; patch: object }) => [q.id, q.patch]));
  assert.deepEqual([p[other.id].result, p[other.id].winner, p[other.id].reason, p[other.id].director], ['win', true, 'deslot', true]);
  assert.deepEqual([p[was.id].result, p[was.id].invalid, p[was.id].fouls, p[was.id].movUs], ['loss', true, ['deslot'], null]);
  assert.ok(!('etUs' in p[was.id]) && !('rtUs' in p[was.id]));
  assert.deepEqual(L.entrants[was.entryId].wins, 3, 'the event that was read is left alone');
});
test('an earlier round: the winner is fixed once the next round ran, a foul is not', () => {
  const x = raced(['ladder'], 8),
    first = x.passes.filter((p: { pairId: string }) => p.pairId === 'r1s0'),
    lost = first.find((p: { winner: boolean }) => !p.winner);
  assert.match(x.plan(lost.runId, { winner: lost.laneId }).error, /next round was already run/);
  const r = x.plan(lost.runId, { fouls: { [lost.laneId]: 'redLight' } });
  assert.equal(r.error, undefined);
  assert.equal(r.event.ladder.pairs.find((p: { id: string }) => p.id === 'r1s0').reason, 'redLight');
  assert.deepEqual(
    r.standings.map((s: { entryId: string }) => s.entryId),
    x.standings.map((s: { entryId: string }) => s.entryId)
  );
  // saved halfway, before the next round: the winner can still change, and the other one goes on
  const half = raced(['ladder'], 8, { stop: 2 }),
    l2 = half.passes.find((p: { pairId: string; winner: boolean }) => p.pairId === 'r1s0' && !p.winner);
  const h = half.plan(l2.runId, { winner: l2.laneId });
  assert.equal(h.event.ladder.pairs.find((p: { id: string }) => p.id === 'r2s0').a.entryId, l2.entryId);
  assert.match(x.plan(lost.runId, {}).error, /Nothing/);
  assert.match(x.plan('nope', { winner: 'L' }).error, /not there/);
});
test('a ladder replayed without a change is the same ladder: byes, a no-winner pair, seeded again', () => {
  for (const [n, ladder] of [
    [5, null],
    [6, { reseed: true }],
    [8, { reseed: true }]
  ] as const) {
    // (in the second pair both leave the slot: nobody goes on)
    const x = raced(['ladder'], n, {
      opts: { ladder },
      fixed: i =>
        i === 1
          ? { L: { rt: 50000, deslotAt: 60 }, R: { rt: 50000, deslotAt: 60 } }
          : { L: { rt: 50000, et: 1050000 }, R: { rt: 60000, et: 1150000 } }
    });
    const again = E.replay(x.ev.ladder, {});
    assert.ok(again, 'n ' + n);
    assert.deepEqual(again.pairs, x.ev.ladder.pairs, 'n ' + n);
    for (const id of x.ev.ladder.seeds)
      assert.deepEqual(
        [again.entrants[id].wins, again.entrants[id].out],
        [x.ev.ladder.entrants[id].wins, x.ev.ladder.entrants[id].out],
        id
      );
  }
});
test('qualifying: a foul on the best pass changes the order; the ladder stays as it was raced', () => {
  const x = raced(['qualifying', 'ladder'], 4),
    top = x.ev.qualifying.rows[0],
    run = top.best.runId,
    lane = x.passes.find((p: { runId: string; entryId: string }) => p.runId === run && p.entryId === top.entryId).laneId;
  const r = x.plan(run, { fouls: { [lane]: 'deslot' } });
  assert.equal(r.error, undefined);
  assert.notEqual(r.event.qualifying.rows[0].entryId, top.entryId);
  assert.equal(r.event.qualifying.rows.find((q: { entryId: string }) => q.entryId === top.entryId).best, null);
  assert.equal(r.event.ladder, undefined);
  assert.equal(r.event.qualifying.sessions, 1);
});
test('a match race and King of the Hill: the last run can turn, a run that others followed on can not', () => {
  const m = raced(['match'], 2, { opts: { bestOf: 3 } }), // (the left lane wins and the lanes swap: 1-1, then the third)
    ids = [...new Set(m.passes.map((p: { runId: string }) => p.runId))] as string[];
  assert.equal(ids.length, 3);
  const turn = m.plan(ids[2], { winner: 'R' });
  assert.notEqual(E.matchWinner(turn.event.match), E.matchWinner(m.ev.match));
  assert.equal(placeOf(turn.standings, E.matchWinner(turn.event.match)), 1);
  assert.match(m.plan(ids[1], { winner: 'R' }).error, /over before its last run/);
  const k = raced(['koth'], 3),
    kr = [...new Set(k.passes.map((p: { runId: string }) => p.runId))] as string[];
  assert.match(k.plan(kr[0], { winner: 'R' }).error, /next challenger/);
  assert.notEqual(k.plan(kr[1], { winner: 'R' }).event.koth.king, k.ev.koth.king);
});

test('both storages write a correction as one, keep a note of it, and refuse what does not fit', async (t: import('node:test').TestContext) => {
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'stage-fix-'))),
    db = new Database(path.join(dir, 'source.json'));
  db.saveNow();
  migrateCopy({ source: db.file, destination: path.join(dir, 'copy') });
  forkCopy(path.join(dir, 'copy'), path.join(dir, 'work'));
  const store = new WorkingStore(path.join(dir, 'work')),
    repo = new Repository(db);
  t.after(async () => {
    store.close();
    await db.writesIdle();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const x = raced(['ladder'], 4),
    { sessionIds: _s, ...event } = x.ev,
    session = {
      kind: 'drag',
      sessionType: 'ladder',
      eventId: 'ev',
      date: '2026-12-22T20:00:00.000Z',
      standings: x.standings,
      event: { ...event, sessionIds: [] }
    },
    rows = x.passes.map(({ id: _i, sessionId: _q, ...p }: Record<string, unknown>) => p);
  let n = 0;
  const backs = [
    {
      name: 'json',
      save: async () => repo.saveSession(session, rows),
      fix: async (id: string, v: unknown) => repo.correctPass(id, v),
      get: (e: string, id: string) => db.getRecord(e, id),
      passes: (id: string) => repo.dragPasses({ sessionId: id })
    },
    {
      name: 'sqlite',
      save: async () => store.command({ id: 'a' + ++n, type: 'finalizeSession', session, laps: rows }).sessionId,
      fix: async (id: string, v: unknown) =>
        store.command({
          id: 'a' + ++n,
          type: 'correctPass',
          sessionId: id,
          correction: v,
          expectedRevision: store.revision('sessions', id)
        }),
      get: (e: string, id: string) => store.get(e, id, true).value,
      passes: (id: string) => store.dragPasses({ sessionId: id })
    }
  ];
  for (const b of backs) {
    const id = await b.save(),
      ev = b.get('dragevents', 'ev'),
      stored = (await b.passes(id)).slice().reverse(),
      final = stored.filter((p: { pairId: string }) => p.pairId === 'r2s0'),
      lost = final.find((p: { winner: boolean }) => !p.winner);
    const plan = C.plan(ev, stored, b.get('sessions', id).standings, lost.runId, { winner: lost.laneId });
    assert.equal(plan.error, undefined, b.name);
    const input = { runId: lost.runId, text: 'Winner changed', ...plan };
    const before = JSON.stringify([b.get('dragevents', 'ev'), b.get('sessions', id), await b.passes(id)]);
    const et = { ...input, passes: [{ id: lost.id, patch: { etUs: 1 } }] };
    for (const [bad, why] of [
      [et, /Only fouls and results/],
      [{ ...input, passes: [{ id: 'nope', patch: {} }] }, /not in the saved session/],
      [{ ...input, passes: [{ id: lost.id, patch: { result: 'champion' } }] }, /Invalid pass/],
      [{ ...input, standings: input.standings.slice(1) }, /same entries/],
      [{ ...input, event: { ...input.event, name: 'Mine' } }, /Invalid correction/],
      [{ ...input, text: '' }, /Invalid correction/]
    ] as const)
      await assert.rejects(b.fix(id, bad), why, b.name);
    assert.equal(
      JSON.stringify([b.get('dragevents', 'ev'), b.get('sessions', id), await b.passes(id)]),
      before,
      b.name + ': nothing was written'
    );
    await b.fix(id, input);
    const now = b.get('dragevents', 'ev');
    assert.equal(E.champion(now.ladder), lost.entryId, b.name);
    assert.equal(now.corrections.length, 1);
    assert.equal(now.corrections[0].text, 'Winner changed');
    assert.deepEqual(now.sessionIds, [id]);
    assert.equal(b.get('sessions', id).standings[0].entryId, lost.entryId);
    const p = (await b.passes(id)).find((q: { id: string }) => q.id === lost.id);
    assert.deepEqual([p.result, p.etUs, p.director], ['win', lost.etUs, true]);
    assert.equal((await b.passes(id)).length, stored.length);
  }
});
