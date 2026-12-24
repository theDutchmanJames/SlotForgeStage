'use strict';
// Review of 0.10.0, storage: light lists, every pass, a backup on a drive without hard links, imports that link to what is here, events with their
// passes, pruning, beam flicker, short writes, deleted classes, deleted races after a conversion, and a rescued race that is saved after all.
const tidy = require('./tidy.cts');
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Database = require('../main/db'),
  Repository = require('../main/data-repository'),
  Bulk = require('../main/sqlite-bulk'),
  Transfer = require('../main/transfer'),
  DragPasses = require('../main/drag-passes'),
  Auto = require('../main/auto-backup');
const { JsonBulkStorage } = require('../main/bulk-storage'),
  { SqliteCompatibilityReads } = require('../main/compatibility-read'),
  { migrateCopy } = require('../main/sqlite-migration'),
  { forkCopy, WorkingStore } = require('../main/sqlite-working');

type T = import('node:test').TestContext;
type Row = Record<string, any>; // any: a stored row of any kind, read by name
interface Backend {
  name: string;
  save(s: Row, rows: Row[]): string;
  import(bundle: unknown): Row;
  get(entity: string, id: string): Row | null;
  all(entity: string): Row[];
  remove(entity: string, id: string): void;
  passes(q: unknown): Row[];
  dependencies(picks: unknown): Row;
  collect(picks: unknown): Row;
}
const PIC = 'data:image/png;base64,' + Buffer.from('picture').toString('base64');
const fail = (code: string) => Object.assign(Error(code), { code });
const folder = () => tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-review-storage-')));
const session = (over: Row = {}): Row => ({
  kind: 'drag',
  setupName: 'Club night',
  date: '2026-12-22T20:00:00.000Z',
  eventId: 'ev',
  trackId: 's1',
  standings: [],
  event: { id: 'ev', name: 'Club night', stripId: 's1', status: 'done', entries: [{ id: 'e1', driverId: 'd1', carId: 'c1' }] },
  ...over
});
const pass = (over: Row = {}): Row => ({
  kind: 'pass',
  runId: 'r1',
  eventId: 'ev',
  driverId: 'd1',
  carId: 'c1',
  trackId: 's1',
  lane: 1,
  laneId: 'L',
  etUs: 1000000,
  rtUs: 20000,
  time: 1000,
  invalid: false,
  result: 'win',
  fouls: [],
  treeStartUs: 100000000,
  date: '2026-12-22T20:10:00.000Z',
  ...over
});
function backends(t: T, change: (data: Row) => void = () => {}, resume?: Row): { dir: string; db: any; store: any; list: Backend[] } {
  // any: db.ts's Database and the working store, required without their types
  const dir = folder(),
    db = new Database(path.join(dir, 'a.json'));
  db.data.tracks = [{ id: 's1', name: 'Strip', custom: {} }];
  db.data.drivers = [{ id: 'd1', name: 'Jeroen', custom: {} }];
  db.data.slotcars = [{ id: 'c1', model: 'Camaro', lapsDriven: 3, lapsSinceService: 3, custom: {} }];
  change(db.data);
  db.saveNow();
  if (resume) db.setResume(resume);
  migrateCopy({ source: db.file, destination: path.join(dir, 'copy') });
  forkCopy(path.join(dir, 'copy'), path.join(dir, 'work'));
  const store = new WorkingStore(path.join(dir, 'work'));
  t.after(() => store.close());
  let n = 0;
  const command = (c: Row) => store.command({ id: 'c' + ++n, ...c });
  return {
    dir,
    db,
    store,
    list: [
      {
        name: 'json',
        save: (s, rows) => db.saveSession(structuredClone(s), structuredClone(rows)),
        import: b => Transfer.apply(db, structuredClone(b)),
        get: (e, id) => db.getRecord(e, id),
        all: e => db.list(e),
        remove: (e, id) => (e === 'sessions' ? db.removeSession(id) : db.remove(e, id)),
        passes: q => DragPasses.jsonPasses(db, q),
        dependencies: p => Transfer.dependencies(db.data, p),
        collect: p => Transfer.collect(db.data, p, false)
      },
      {
        name: 'sqlite',
        save: (s, rows) => command({ type: 'finalizeSession', session: s, laps: rows }).sessionId,
        import: b => command({ type: 'importItems', bundle: b }),
        get: (e, id) => store.get(e, id, true)?.value ?? null,
        all: e =>
          store
            .statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal')
            .all(e)
            .map((r: { id: string }) => store.get(e, r.id, true).value),
        remove: (e, id) => command({ type: 'removeRecord', entity: e, recordId: id, expectedRevision: store.revision(e, id) }),
        passes: q => store.dragPasses(q),
        dependencies: p => Bulk.dependencies(store, p),
        collect: p => Bulk.collect(store, p, false)
      }
    ]
  };
}
const file = (items: Row, more: Row = {}) => ({ format: Transfer.FORMAT, fileVersion: 1, items, customFields: {}, ...more });
// the results file of a race that could not be saved (main.ts results:rescue), linked to the car, racer and strip that are here
const rescued = (rows: Row[], key = 'run-key') => {
  const { event, ...s } = session({ id: 'rescued-1', rescueKey: key, saveKey: key });
  return file(
    { dragevents: [event], sessions: [s], laps: rows.map((r, i) => ({ ...r, id: 'l' + i, sessionId: 'rescued-1' })) },
    { keep: { slotcars: { c1: 'c1' }, drivers: { d1: 'd1' }, tracks: { s1: 's1' } } }
  );
};

test('8: a light list has every record without its pictures, however large they are, and changes nothing', async (t: T) => {
  const f = backends(t, d => {
    d.slotcars[0].picture = PIC;
    d.slotcars[0].extraPictures = [PIC, PIC];
    d.slotcars.push({ id: 'c2', model: 'Vega', raceClass: 'k', custom: { x: 1 } });
  });
  const json = new Repository(f.db),
    sql = new SqliteCompatibilityReads({ compatibilityRead: async (...a: unknown[]) => f.store.compatibilityRead(...a) });
  const want = [
    { id: 'c1', model: 'Camaro', lapsDriven: 3, lapsSinceService: 3, custom: {}, picture: null, extraPictures: [null, null] },
    { id: 'c2', model: 'Vega', raceClass: 'k', custom: { x: 1 } }
  ];
  assert.deepEqual(await json.list('slotcars', { light: true }), want);
  assert.deepEqual(await sql.list('slotcars', { light: true }), want);
  for (const repo of [json, sql])
    for (const options of [undefined, null, {}])
      assert.equal((await repo.list('slotcars', options))[0].picture, PIC, 'without the option nothing changes');
  // a car with more pictures than a full list may carry
  const big = 'data:image/jpeg;base64,' + Buffer.alloc(8 * 1024 * 1024, 7).toString('base64');
  f.store.command({ id: 'big', type: 'updateRecord', entity: 'slotcars', recordId: 'c1', patch: { picture: big }, expectedRevision: 0 });
  for (let i = 0; i < 6; i++)
    f.store.transaction(() => {
      f.store.changed = new Map();
      require('../main/sqlite-records').setPath(f.store, 'slotcars', 'c1', ['p' + i], big);
    });
  await assert.rejects(sql.list('slotcars'), /too large/, 'the full list still refuses');
  assert.deepEqual(
    (await sql.list('slotcars', { light: true })).map((c: Row) => [c.id, c.picture ?? null]),
    [
      ['c1', null],
      ['c2', null]
    ]
  );
  assert.equal((await sql.get('slotcars', 'c1')).picture, big);
});

test('52: { all: true } gives every pass, also beyond 20,000', (t: T) => {
  const f = backends(t);
  const rows = Array.from({ length: 20002 }, (_, i) =>
    pass({ runId: 'r' + i, date: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(), beams: [{ role: 'stage', us: 1 }] })
  );
  for (const b of f.list) {
    b.save(session(), rows);
    assert.equal(b.passes({ limit: 20000 }).length, 20000);
    const all = b.passes({ all: true });
    assert.equal(all.length, 20002, b.name);
    assert.equal(all.at(-1)!.runId, 'r0', 'the oldest pass is there');
    assert.ok(!('beams' in all[0]));
    assert.throws(() => b.passes({ limit: 20001 }), /Invalid pass query/);
  }
});

test('9/35: a backup is written to a drive without hard links, and never over a file that is there', (t: T) => {
  const f = backends(t),
    out = path.join(f.dir, 'usb.json');
  for (const code of ['EISDIR', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL', 'UNKNOWN']) {
    const m = t.mock.method(fs, 'linkSync', () => {
      throw fail(code);
    });
    Bulk.exportLegacy(f.store, out);
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).data.drivers[0].name, 'Jeroen', code);
    assert.throws(() => Bulk.exportLegacy(f.store, out), /not overwritten/);
    // another program makes the file while the backup is being written: it stays as it is
    fs.unlinkSync(out);
    assert.throws(
      () => Bulk.exportLegacy(f.store, out, {}, (stage: string) => stage === 'before-publish' && fs.writeFileSync(out, 'mine')),
      { code: 'EEXIST' }
    );
    assert.equal(fs.readFileSync(out, 'utf8'), 'mine', code);
    fs.unlinkSync(out);
    m.mock.restore();
    assert.deepEqual(
      fs.readdirSync(f.dir).filter((x: string) => x.startsWith('usb')),
      [],
      'no pending file stays'
    );
  }
});
test('9/35: a full disk, or a rename that fails too, leaves nothing that looks like a backup', (t: T) => {
  const f = backends(t),
    out = path.join(f.dir, 'usb.json');
  const link = t.mock.method(fs, 'linkSync', () => {
      throw fail('EISDIR');
    }),
    rename = t.mock.method(fs, 'renameSync', () => {
      throw fail('ENOSPC');
    });
  assert.throws(() => Bulk.exportLegacy(f.store, out), { code: 'ENOSPC' });
  rename.mock.restore();
  link.mock.restore();
  const full = t.mock.method(fs, 'linkSync', () => {
    throw fail('ENOSPC');
  });
  assert.throws(() => Bulk.exportLegacy(f.store, out), { code: 'ENOSPC' });
  full.mock.restore();
  assert.deepEqual(
    fs.readdirSync(f.dir).filter((x: string) => x.startsWith('usb')),
    []
  );
});

test('36/86: imported passes count on a car that is here, and deleting them takes off what was added', (t: T) => {
  const f = backends(t, d => {
    d.dragevents = [{ id: 'mine', name: 'Mine', sessionIds: ['old'], custom: {} }];
  });
  const b1 = rescued([pass(), pass({ runId: 'r2' }), pass({ runId: 'r3', carId: 'new' })]);
  delete b1.items.dragevents;
  b1.items.slotcars = [{ id: 'new', model: 'Nova', lapsDriven: 7 }];
  (b1 as Row).keep.dragevents = { ev: 'mine' };
  for (const b of f.list) {
    b.import(b1);
    const car = b.get('slotcars', 'c1')!;
    assert.deepEqual([car.lapsDriven, car.lapsSinceService], [5, 5], b.name);
    assert.equal(b.all('slotcars').find(c => c.model === 'Nova')!.lapsDriven, 7, 'a car of the file brings its own count');
    const s = b.all('sessions')[0];
    assert.deepEqual(b.get('dragevents', 'mine')!.sessionIds, ['old', s.id], 'the event here has the session');
    b.remove('sessions', s.id);
    const after = b.get('slotcars', 'c1')!;
    assert.deepEqual([after.lapsDriven, after.lapsSinceService], [3, 3], b.name);
    assert.deepEqual(b.get('dragevents', 'mine')!.sessionIds, ['old']);
    b.import({ ...b1, replaced: ['slotcars:c1'] });
    assert.equal(b.get('slotcars', 'c1')!.lapsDriven, 3, 'a replaced car brings its own count');
  }
});
test('36: an import that fails takes the counts and the event back', (t: T) => {
  const f = backends(t, d => {
    d.dragevents = [{ id: 'ev', name: 'Mine', sessionIds: ['old'], custom: {} }];
  });
  const b1 = rescued([pass()]);
  delete b1.items.dragevents;
  (b1 as Row).keep.dragevents = { ev: 'ev' };
  f.store.checkpoint = (stage: string) => {
    if (stage === 'before-commit') throw fail('ENOSPC');
  };
  const m = t.mock.method(f.db, 'saveSync', () => {
    f.db.fileChunks(); // (the text of each item is made before the disk refuses)
    throw fail('ENOSPC');
  });
  for (const b of f.list) {
    assert.throws(() => b.import(b1), { code: 'ENOSPC' });
    assert.equal(b.get('slotcars', 'c1')!.lapsDriven, 3, b.name);
    assert.deepEqual(b.get('dragevents', 'ev')!.sessionIds, ['old'], b.name);
    assert.equal(b.all('sessions').length, 0);
  }
  m.mock.restore();
  f.db.commit();
  const kept = JSON.parse(fs.readFileSync(f.db.file, 'utf8'));
  assert.deepEqual([kept.dragevents[0].sessionIds, kept.slotcars[0].lapsDriven], [['old'], 3], 'nor does the next save write them');
});
test('36: an event that is replaced from a file keeps the sessions it has here', () => {
  const b = file({ dragevents: [{ id: 'x', name: 'New name', sessionIds: ['theirs'] }] });
  const p = Transfer.plan(b, [{ e: 'dragevents', id: 'x', title: '', match: { id: 'mine', title: '' }, how: 'id' }], {
    'dragevents:x': 'replace'
  });
  assert.equal(p.replace[0].row.name, 'New name');
  assert.ok(!('sessionIds' in p.replace[0].row));
});

test('37: an import larger than 64 MiB goes into SQLite; other commands keep their limit', (t: T) => {
  const f = backends(t),
    pic = 'data:image/jpeg;base64,' + Buffer.alloc(3600000, 9).toString('base64');
  const cars = Array.from({ length: 15 }, (_, i) => ({ id: 'x' + i, model: 'Car ' + i, picture: pic }));
  assert.equal(f.list[1].import(file({ slotcars: cars })).slotcars, 15);
  assert.equal(f.store.statement("SELECT count(*) n FROM records WHERE entity='slotcars'").get().n, 16);
  assert.throws(() => f.store.command({ id: 'y', type: 'addRecord', entity: 'slotcars', item: { cars } }), /64 MiB/);
});

test('38: an event is exported with its sessions and passes; a session does not bring the other sessions of its event', (t: T) => {
  const f = backends(t);
  const there: Row[] = [];
  for (const b of f.list) {
    const one = b.save(session(), [pass()]),
      two = b.save(session({ date: '2026-12-22T22:00:00.000Z' }), [pass({ runId: 'r2' })]);
    const deps = b.dependencies({ dragevents: ['ev'] });
    assert.deepEqual(
      deps.sessions,
      [
        { id: one, required: true },
        { id: two, required: true }
      ],
      b.name
    );
    assert.deepEqual(deps.slotcars, [{ id: 'c1', required: true }]);
    assert.equal(b.dependencies({ sessions: [one] }).sessions, undefined, 'one session stays one session');
    // as the page sends them back (main.ts transfer:export)
    const picks: Row = { dragevents: ['ev'] };
    for (const [e, list] of Object.entries<{ id: string }[]>(deps)) picks[e] = list.map(x => x.id);
    const bundle = b.collect(picks);
    assert.equal(bundle.items.laps.length, 2, b.name);
    there.push(bundle);
  }
  const other = backends(t);
  other.list.forEach((b, i) => {
    b.import(there[i]);
    assert.equal(b.all('dragevents')[0].sessionIds.length, 2);
    assert.equal(b.passes({ eventId: b.all('dragevents')[0].id }).length, 2);
  });
});

function autoBackup(t: T, extra: Row = {}) {
  const dir = folder();
  let at = Date.UTC(2026, 0, 1, 12);
  const a = Auto.createAutoBackup({
    settings: () => ({ autoBackup: { keep: 1, folder: dir } }),
    defaultFolder: dir,
    stateFile: path.join(dir, 'state', 'state.json'),
    now: () => (at += 60000),
    make: async (target: string) => fs.writeFileSync(target, 'good'),
    ...extra
  });
  t.after(() => a.stop());
  return { dir, a };
}
test('39: an old backup that cannot be removed does not cost the new one, and is tried again', async (t: T) => {
  const { dir, a } = autoBackup(t);
  const first = path.basename((await a.run()).lastPath),
    rm = fs.rmSync;
  const m = t.mock.method(fs, 'rmSync', (p: string, ...r: unknown[]) => {
    if (path.basename(p) === first) throw fail('EPERM');
    return rm.call(fs, p, ...r);
  });
  const s = await a.run();
  assert.equal(s.ok, true);
  assert.equal(s.removed, 0);
  assert.equal(fs.readFileSync(s.lastPath, 'utf8'), 'good');
  assert.ok(s.mine.includes(first));
  m.mock.restore();
  const last = await a.run();
  assert.equal(last.removed, 2);
  assert.deepEqual(Auto.own(dir), [path.basename(last.lastPath)]);
});
test('39: a complete backup stays when noting it fails; a half one goes', async (t: T) => {
  const noted = autoBackup(t, {
    afterMake: async () => {
      throw Error('index');
    }
  });
  assert.equal((await noted.a.run()).ok, false);
  assert.equal(Auto.own(noted.dir).length, 1);
  const half = autoBackup(t, {
    make: async (target: string) => {
      fs.writeFileSync(target, 'ha');
      throw fail('ENOSPC');
    }
  });
  assert.equal((await half.a.run()).ok, false);
  assert.equal(Auto.own(half.dir).length, 0);
});

test('40: a pass of a flickering beam is saved, with the run itself whole', (t: T) => {
  const f = backends(t),
    tree = 100000000;
  const flicker = Array.from({ length: 9000 }, (_, i) => ({
      lane: 'L',
      role: 'prestage',
      edge: i % 2 ? 'off' : 'on',
      us: 1000000 + i * 5000
    })),
    run = [
      { lane: 'L', role: 'stage', edge: 'on', us: 2000001 },
      { lane: 'L', role: 'stage', edge: 'off', us: tree + 500000 },
      { lane: 'L', role: 'finish', edge: 'on', us: tree + 1500000 }
    ];
  const early = [...flicker, ...run].sort((a, b) => a.us - b.us),
    during = [...flicker.map(e => ({ ...e, us: e.us + tree })), ...run].sort((a, b) => a.us - b.us);
  for (const b of f.list) {
    const id = b.save(session(), [
        pass({ beams: early }),
        pass({ runId: 'r2', beams: during }),
        pass({ runId: 'r3', beams: run, treeStartUs: null })
      ]),
      got = (runId: string) => b.passes({ sessionId: id }).find(p => p.runId === runId)!.beams;
    for (const r of ['r1', 'r2']) {
      assert.ok(got(r).length <= 5000 && got(r).length > 900, b.name);
      for (const e of run)
        assert.ok(
          got(r).some((x: Row) => x.us === e.us && x.role === e.role),
          `${b.name} ${r} ${e.role}`
        );
      assert.deepEqual(
        got(r).map((x: Row) => x.us),
        got(r)
          .map((x: Row) => x.us)
          .sort((x: number, y: number) => x - y)
      );
    }
    assert.deepEqual(
      got('r1')
        .filter((x: Row) => x.role === 'prestage')
        .at(-1),
      flicker.at(-1),
      'the last staging edges stay'
    );
    assert.deepEqual(got('r3'), run, 'an ordinary pass is as it was');
  }
  const exact = pass({ beams: early.slice(0, 5000) });
  assert.equal(DragPasses.trimmed(exact), exact);
  const { performance } = require('node:perf_hooks'),
    t0 = performance.now();
  DragPasses.trimmed(pass({ beams: Array.from({ length: 300000 }, (_, i) => ({ role: 'guard', us: tree + i })) }));
  assert.ok(performance.now() - t0 < 5000);
});

test('41: a disk that takes only a part of a write: the rest is written, or it is an error and the good file stays', async (t: T) => {
  const dir = folder(),
    target = path.join(dir, 'x.json'),
    text = JSON.stringify({ name: 'Zoë 日本 🏁'.repeat(50) }),
    write = fs.writeSync;
  let room = Infinity;
  const short = (fd: number, data: string | Buffer, offset?: number, length?: number) => {
    const bytes = typeof data === 'string' ? Buffer.from(data) : data.subarray(offset || 0, (offset || 0) + (length ?? data.length)),
      n = Math.min(7, bytes.length, room);
    room -= n;
    return n ? write.call(fs, fd, bytes, 0, n) : 0;
  };
  const db = new Database(path.join(dir, 'db.json'));
  db.add('drivers', { name: 'Zoë 日本 🏁' });
  const bulk = new JsonBulkStorage(db);
  t.mock.method(fs, 'writeSync', short);
  Database.writeAtomic(target, text);
  assert.equal(fs.readFileSync(target, 'utf8'), text);
  Database.writeChunksSync(target, [text, text]);
  assert.equal(fs.readFileSync(target, 'utf8'), text + text);
  assert.equal(JSON.parse(fs.readFileSync(await bulk.safetyCopy(), 'utf8')).data.drivers[0].name, 'Zoë 日本 🏁');
  // the disk is full
  fs.writeFileSync(target, 'good');
  for (const go of [() => Database.writeAtomic(target, text), () => Database.writeChunksSync(target, [text])]) {
    room = 20;
    assert.throws(go, { code: 'ENOSPC' });
    assert.equal(fs.readFileSync(target, 'utf8'), 'good');
    assert.ok(!fs.existsSync(target + '.tmp'));
  }
  const copies = () => fs.readdirSync(dir).filter((n: string) => n.includes('before-restore')).length,
    before = copies();
  room = 20;
  await assert.rejects(bulk.safetyCopy(), { code: 'ENOSPC' });
  assert.equal(copies(), before);
});

test('53: a deleted class leaves the race setups', (t: T) => {
  const f = backends(t, d => {
    d.raceclasses = [
      { id: 'pro', name: 'Pro', custom: {} },
      { id: 'st', name: 'Stock', custom: {} }
    ];
    d.racesetups = [
      { id: 'a', name: 'A', classes: ['pro'], custom: {} },
      { id: 'b', name: 'B', classes: ['st', 'pro'], custom: {} },
      { id: 'c', name: 'C', custom: {} }
    ];
  });
  for (const b of f.list) {
    b.remove('raceclasses', 'pro');
    assert.deepEqual(
      b.all('racesetups').map(r => r.classes),
      [[], ['st'], undefined],
      b.name
    );
  }
  assert.ok(f.db.removalTables('raceclasses').includes('racesetups'), 'a removal that cannot be written is put back');
  const m = t.mock.method(f.db, 'saveSync', () => {
    throw fail('ENOSPC');
  });
  assert.throws(() => f.db.remove('raceclasses', 'st'), { code: 'ENOSPC' });
  m.mock.restore();
  assert.deepEqual(f.db.getRecord('racesetups', 'b').classes, ['st']);
});

test('84: a race that was saved and deleted in JSON storage stays deleted after the conversion', (t: T) => {
  const f = backends(
    t,
    d => {
      d.deletedSaveKeys = ['run-key', '', 5, null];
    },
    { v: 1, race: { name: 'x', storageRunId: 'run-key', drag: { state: {} } } }
  );
  const check = (s: { command(c: Row): unknown; get(e: string, id: string): Row | null }, id: string) => {
    assert.deepEqual(s.command({ id: id + 1, type: 'importItems', bundle: rescued([pass()]) }), { dragevents: 1 });
    assert.throws(
      () => s.command({ id: id + 2, type: 'finalizeSession', session: session({ saveKey: 'run-key' }), laps: [pass()] }),
      /deleted/
    );
    assert.equal(s.get('@meta', 'raceResume')!.value, null, 'its old recovery is gone');
  };
  check(f.store, 'a');
  // a database that was converted before this: it is remembered at the next opening, and opening again changes nothing
  f.store.statement('DELETE FROM session_finalizations').run();
  for (const id of ['b', 'c']) {
    const again = new WorkingStore(path.join(f.dir, 'work'));
    check(again, id);
    assert.equal(again.statement('SELECT count(*) n FROM session_finalizations').get().n, 1);
    again.close();
  }
});

test('85: a rescued race that is imported and then saved from the race screen is there once, and no later pass is lost', (t: T) => {
  const f = backends(t),
    three = [pass(), pass({ runId: 'r2' }), pass({ runId: 'r3', etUs: null, time: 0, invalid: true, fouls: ['redLight'] })],
    more = [...three, pass({ runId: 'r4' })];
  for (const b of f.list) {
    b.import(rescued(three));
    const id = b.all('sessions')[0].id,
      driven = b.get('slotcars', 'c1')!.lapsDriven;
    assert.equal(b.save(session({ saveKey: 'run-key' }), three), id, b.name);
    assert.equal(b.all('sessions').length, 1);
    assert.equal(b.passes({ all: true }).length, 3);
    assert.equal(b.get('slotcars', 'c1')!.lapsDriven, driven);
    // the race went on after the file was written, or a run was undone or judged again: never reported as saved
    for (const rows of [more, three.slice(0, 2), [three[0], three[1], { ...three[2], result: 'loss' }]])
      assert.throws(() => b.save(session({ saveKey: 'run-key' }), rows), /Delete that session/, b.name);
    assert.equal(b.passes({ all: true }).length, 3, 'nothing changed');
    b.remove('sessions', id);
    const saved = b.save(session({ saveKey: 'run-key' }), more);
    assert.equal(b.all('sessions').length, 1);
    assert.equal(b.passes({ sessionId: saved }).length, 4);
    assert.equal(b.save(session({ saveKey: 'run-key' }), more), saved, 'saving again is still the same session');
    assert.equal(b.import(rescued(more)).sessions, undefined, 'and its file is skipped');
    assert.ok(b.save(session({ saveKey: 'other' }), three) !== saved);
  }
});
export type {}; // (TypeScript: a module of its own)

test('a busy database: many requests at once wait their turn, none is refused', async () => {
  const SqliteClient = require('../main/sqlite-client.js');
  const c = new SqliteClient();
  try {
    // (nothing is open: every request is answered with that, and none with a full queue)
    const said = await Promise.all(
      Array.from({ length: 200 }, () =>
        c.lifecycleDiagnostics().then(
          () => 'ok',
          (x: Error) => x.message
        )
      )
    );
    assert.equal(said.length, 200);
    assert.ok(!said.some(x => /queue is full/.test(x)));
  } finally {
    await c.close();
  }
});
