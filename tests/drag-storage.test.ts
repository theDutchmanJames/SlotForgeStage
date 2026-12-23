'use strict';
// SlotForge Stage: drag sessions, passes and events in both storages (drag-passes.ts, db.ts, sqlite-working.ts), and what an export carries along.
const tidy = require('./tidy.cjs');
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Database = require('../main/db'),
  Repository = require('../main/data-repository'),
  Transfer = require('../main/transfer');
const { migrateCopy } = require('../main/sqlite-migration'),
  { forkCopy, WorkingStore } = require('../main/sqlite-working');

const pass = (o: Record<string, unknown> = {}) => ({
  kind: 'pass',
  runId: 'r1',
  pairId: 'r1s0',
  eventId: 'ev',
  lane: 1,
  laneId: 'L',
  driverId: 'd1',
  carId: 'c1',
  classId: 'k1',
  trackId: 's1',
  etUs: 1087400,
  time: 1087.4,
  rtUs: 43000,
  speedMmps: 11000,
  invalid: false,
  result: 'win',
  fouls: [],
  beams: [{ role: 'stage', t: 1 }],
  date: '2026-12-22T20:41:00.000Z',
  ...o
});
const session = (o: Record<string, unknown> = {}) => ({
  kind: 'drag',
  setupId: 'set',
  setupName: 'Club night',
  sessionType: 'ladder',
  trackId: 's1',
  trackName: 'Strip',
  eventId: 'ev',
  date: '2026-12-22T20:00:00.000Z',
  standings: [{ pos: 1, driverId: 'd1', carId: 'c1', classId: 'k1' }],
  event: {
    id: 'ev',
    name: 'Club night',
    stripId: 's1',
    entries: [{ id: 'e1', driverId: 'd1', carId: 'c1', classId: 'k1' }],
    sessionIds: []
  },
  ...o
});
function fixture(t: import('node:test').TestContext) {
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'stage-drag-'))),
    db = new Database(path.join(dir, 'source.json'));
  db.data.tracks = [{ id: 's1', name: 'Strip' }];
  db.data.drivers = [
    { id: 'd1', name: 'Jeroen' },
    { id: 'd2', name: 'Sanne' }
  ];
  db.data.slotcars = [
    { id: 'c1', model: 'Camaro' },
    { id: 'c2', model: 'Vega' }
  ];
  db.data.raceclasses = [{ id: 'k1', name: 'Pro Stock' }];
  db.saveNow();
  const copy = path.join(dir, 'copy'),
    work = path.join(dir, 'work');
  migrateCopy({ source: db.file, destination: copy });
  forkCopy(copy, work);
  const store = new WorkingStore(work),
    repo = new Repository(db);
  let n = 0;
  t.after(async () => {
    store.close();
    await db.writesIdle();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  // the same three things on each backend
  return [
    {
      name: 'json',
      save: async (s: unknown, rows: unknown[]) => repo.saveSession(s, rows),
      events: () => db.list('dragevents'),
      session: (id: string) => db.getRecord('sessions', id),
      passes: (q: unknown) => repo.dragPasses(q),
      removeSession: async (id: string) => repo.removeSession(id)
    },
    {
      name: 'sqlite',
      save: async (s: unknown, rows: unknown[]) =>
        store.command({ id: 'save' + ++n, type: 'finalizeSession', session: s, laps: rows }).sessionId,
      events: () =>
        store
          .statement("SELECT id FROM records WHERE entity='dragevents' ORDER BY ordinal")
          .all()
          .map((r: { id: string }) => store.get('dragevents', r.id, true).value),
      session: (id: string) => store.get('sessions', id, true).value,
      passes: (q: unknown) => store.dragPasses(q),
      removeSession: async (id: string) =>
        store.command({ id: 'del' + ++n, type: 'deleteSession', sessionId: id, expectedRevision: store.revision('sessions', id) })
    }
  ];
}

test('the event of a drag session is stored as its own record, and its sessions add up', async (t: import('node:test').TestContext) => {
  for (const b of fixture(t)) {
    const a = await b.save(session(), [pass(), pass({ lane: 2, laneId: 'R', driverId: 'd2', carId: 'c2', result: 'loss' })]);
    const second = await b.save(session({ date: '2026-12-22T21:00:00.000Z' }), [pass({ runId: 'r2', date: '2026-12-22T21:10:00.000Z' })]);
    const events = b.events();
    assert.equal(events.length, 1, b.name);
    assert.deepEqual(events[0].sessionIds, [a, second], b.name);
    assert.equal(events[0].entries[0].driverId, 'd1');
    const kept = b.session(a);
    assert.equal(kept.event, undefined, 'the session keeps only the id of its event');
    assert.equal(kept.eventId, 'ev');
    assert.equal(kept.passCount, 2);
    await b.removeSession(a);
    assert.deepEqual(b.events()[0].sessionIds, [second], 'a removed session leaves its event');
    assert.equal(b.passes({}).length, 1);
  }
});
test('api.dragPasses filters, orders newest first, limits, and gives the raw beams for one session only', async (t: import('node:test').TestContext) => {
  for (const b of fixture(t)) {
    const a = await b.save(session(), [
      pass(),
      pass({ lane: 2, laneId: 'R', driverId: 'd2', carId: 'c2', result: 'loss' }),
      pass({ runId: 'r2', date: '2026-12-22T20:50:00.000Z' })
    ]);
    assert.deepEqual(
      b.passes({ driverId: 'd1' }).map((p: { runId: string }) => p.runId),
      ['r2', 'r1'],
      b.name
    );
    for (const q of [{ carId: 'c2' }, { eventId: 'ev', limit: 1 }, { stripId: 's1', classId: 'k1', limit: 1 }])
      assert.equal(b.passes(q).length, 1);
    assert.equal(b.passes({ stripId: 'other' }).length, 0);
    assert.equal(b.passes({ driverId: 'd1' })[0].beams, undefined);
    assert.equal(b.passes({ sessionId: a })[0].beams.length, 1);
    assert.throws(() => b.passes({ limit: 0 }), /Invalid pass query/);
    assert.throws(() => b.passes({ carId: 5 }), /Invalid pass query/);
  }
});
test('a wrong pass saves nothing at all', async (t: import('node:test').TestContext) => {
  for (const b of fixture(t)) {
    await assert.rejects(async () => b.save(session(), [pass(), pass({ lane: 3 })]), /Invalid pass 2 \(lane\)/);
    await assert.rejects(async () => b.save(session({ eventId: 'other' }), [pass()]), /does not match/);
    assert.equal(b.passes({}).length, 0, b.name);
    assert.equal(b.events().length, 0, b.name);
  }
});
test('an export carries the event, the rule profile and the classes, and every link is new after the import', async () => {
  const data: Record<string, unknown[]> = {
    tracks: [{ id: 's1', name: 'Strip' }],
    drivers: [{ id: 'd1', name: 'Jeroen' }],
    slotcars: [{ id: 'c1', model: 'Camaro' }],
    raceclasses: [{ id: 'k1', name: 'Pro Stock' }],
    dragprofiles: [{ id: 'p1', name: 'Club rules' }],
    racesetups: [{ id: 'set', name: 'Club night', track: 's1', ruleProfile: 'p1', classes: ['k1'] }],
    dragevents: [
      {
        id: 'ev',
        name: 'Club night',
        stripId: 's1',
        setupId: 'set',
        profileId: 'p1',
        entries: [{ id: 'e1', driverId: 'd1', carId: 'c1', classId: 'k1' }],
        sessionIds: ['S', 'gone']
      }
    ],
    sessions: [{ ...session(), id: 'S', event: undefined }],
    laps: [{ ...pass(), id: 'P', sessionId: 'S' }]
  };
  const file = JSON.parse(JSON.stringify(Transfer.collect(data, { sessions: ['S'] })));
  assert.deepEqual(
    Object.keys(file.items).sort(),
    ['dragevents', 'dragprofiles', 'laps', 'raceclasses', 'racesetups', 'sessions', 'slotcars', 'drivers', 'tracks'].sort()
  );
  const d: Record<string, any> = { customFields: {} }; // any: a stand-in for db.ts's data (rows of every kind)
  for (const e of Transfer.ORDER) {
    d[e] = [];
    d.customFields[e] = [];
  }
  Transfer.apply({ data: d, saveNow() {} }, file);
  const ev = d.dragevents[0];
  assert.notEqual(ev.id, 'ev');
  assert.deepEqual(ev.sessionIds, [d.sessions[0].id]);
  assert.equal(ev.entries[0].driverId, d.drivers[0].id);
  assert.equal(ev.entries[0].id, 'e1', 'an entry keeps its own number: the ladder and the passes use it');
  assert.equal(d.sessions[0].eventId, ev.id);
  assert.equal(d.laps[0].eventId, ev.id);
  assert.equal(d.laps[0].classId, d.raceclasses[0].id);
  assert.equal(d.racesetups[0].ruleProfile, d.dragprofiles[0].id);
  assert.deepEqual(d.racesetups[0].classes, [d.raceclasses[0].id]);
});
