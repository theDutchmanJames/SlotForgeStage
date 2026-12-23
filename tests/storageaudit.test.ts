// Audit fixes (2.2.5) in storage: a failed JSON save is taken back, a half-applied restore puts the old file back, the app can close after the
// SQLite worker failed, a list that needs several pages can be read during a race, the conversion to SQLite treats race recovery as JSON
// storage does, and a confirmed editor save lets go of a stale retry identity of the same record.
const tidy = require('./tidy.cjs');
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const R = path.join(__dirname, '..') + path.sep;
const Database = require(R + 'main/db'), Repo = require(R + 'main/data-repository');
const { migrateCopy } = require(R + 'main/sqlite-migration'), { forkCopy, WorkingStore } = require(R + 'main/sqlite-working');
const Client = require(R + 'main/sqlite-client'), Life = require(R + 'main/storage-lifecycle'), { SqliteCompatibilityReads } = require(R + 'main/compatibility-read');
/** A save the editor sent to the main process through preload.js (db:editor-save): its retry identity and what it asked for. */
interface StorageAuditSave { id: string; args: unknown }
/** The database api preload.js puts in the page (contextBridge), the calls this test makes. */
interface StorageAuditApi { update(entity: string, id: string, patch: Record<string, unknown>): Promise<unknown>; add(entity: string, rec: Record<string, unknown>): Promise<unknown> }
let groups = 0; const done = (n: string) => { groups++; console.log('ok   ' + n); };
const tmp = (name: string) => tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'sa-' + name + '-')));
const onDisk = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const quiet = <T>(f: () => T) => { const e = console.error; console.error = () => {}; try { return f(); } finally { console.error = e; } };

(async () => {
  { // ---- JSON: written in the program's own time ----
    const dir = tmp('sync'), file = path.join(dir, 'slotforge-stage.json'), db = new Database(file);
    fs.mkdirSync(file + '.tmp'); // the disk will not take it
    assert.throws(() => quiet(() => db.add('drivers', { name: 'Alice' })));
    assert.throws(() => quiet(() => db.add('drivers', { name: 'Alice' })));
    assert.equal(db.data.drivers.length, 0);
    fs.rmdirSync(file + '.tmp');
    db.add('drivers', { name: 'Alice' });
    assert.deepEqual(onDisk(file).drivers.map((d: SF.Driver) => d.name), ['Alice']);
    done('JSON: an "Add" whose write fails leaves nothing behind; retrying it gives one record, not two');

    const id = db.data.drivers[0].id;
    db.add('tracks', { name: 'T' }); const track = db.data.tracks[0].id;
    db.data.sessions.push({ id: 's1', trackId: track, standings: [{ driverId: id }] }); db.data.laps.push({ id: 'l1', sessionId: 's1', driverId: id, trackId: track, time: 1 }); db.save();
    fs.mkdirSync(file + '.tmp');
    assert.throws(() => quiet(() => db.remove('drivers', id)));
    fs.rmdirSync(file + '.tmp');
    assert.deepEqual(db.data.drivers.map((d: SF.Driver) => d.id), [id]); assert.equal(db.data.laps.length, 1); assert.equal(db.data.sessions[0].standings.length, 1);
    done('JSON: a removal whose write fails is taken back with everything it changed (laps, standings)');

    fs.mkdirSync(file + '.tmp');
    assert.throws(() => quiet(() => db.addCustomField('drivers', { label: 'Club', type: 'text' })));
    fs.rmdirSync(file + '.tmp');
    assert.equal(db.data.customFields.drivers.length, 0);
    done('JSON: an extra field whose write fails is not kept');
  }
  { // ---- JSON: written in the background (through DataRepository) ----
    const dir = tmp('bg'), file = path.join(dir, 'slotforge-stage.json'), db = new Database(file);
    const repo = new Repo(db); const row = await repo.add('drivers', { name: 'Alice' }); db.bg = true;
    await db.fileIdle();
    fs.mkdirSync(file + '.bg.tmp');
    await assert.rejects(quiet(() => repo.update('drivers', row.id, { name: 'Renamed', nickname: 'R' })));
    fs.rmdirSync(file + '.bg.tmp');
    assert.equal(db.data.drivers[0].name, 'Alice'); assert.equal(Object.hasOwn(db.data.drivers[0], 'nickname'), false);
    await repo.add('tracks', { name: 'Another' });
    assert.equal(onDisk(file).drivers[0].name, 'Alice');
    done('JSON (background): a rejected update is taken back and never written later');

    await db.fileIdle();
    fs.mkdirSync(file + '.bg.tmp');
    const first = quiet(() => repo.update('drivers', row.id, { name: 'One' }));
    db.data.drivers[0].name = 'Two'; db.touch(db.data.drivers[0]); // (someone changed it again before the failure came back)
    await assert.rejects(first);
    fs.rmdirSync(file + '.bg.tmp');
    assert.equal(db.data.drivers[0].name, 'Two');
    done('...but a value that was changed again since is left as it is');

    await db.fileIdle();
    fs.mkdirSync(file + '.bg.tmp');
    await assert.rejects(quiet(() => repo.remove('drivers', row.id)));
    fs.rmdirSync(file + '.bg.tmp');
    assert.equal(db.data.drivers.length, 1);
    await db.fileIdle();
    fs.mkdirSync(file + '.bg.tmp');
    const gone = quiet(() => repo.remove('drivers', row.id)); db.data.tracks[0].name = 'X'; db.touch(db.data.tracks[0]); quiet(() => db.commit()); // (another change is saved after the removal)
    await assert.rejects(gone);
    fs.rmdirSync(file + '.bg.tmp');
    assert.equal(db.data.drivers.length, 0);
    done('JSON (background): a rejected removal comes back, unless anything was changed after it (then nothing is overwritten)');
  }
  { // ---- JSON (background): failures of one write together, and a write that was already on its way ----
    const dir = tmp('bg2'), file = path.join(dir, 'db.json'), db = new Database(file), repo = new Repo(db);
    const row = await repo.add('drivers', { name: 'Orig' }); db.bg = true;
    const realOpen = fs.promises.open; let release, mode = 'gate';
    fs.promises.open = async (...a: unknown[]) => { if (mode === 'gate') { mode = 'fail'; await new Promise(r => { release = r; }); return realOpen(...a); } if (mode === 'fail') throw Object.assign(Error('disk full'), { code: 'ENOSPC' }); return realOpen(...a); };
    const w0 = repo.add('tracks', { name: 'T' }), a = quiet(() => repo.update('drivers', row.id, { name: 'A' })), b = quiet(() => repo.update('drivers', row.id, { name: 'B' }));
    release!(); await w0; await assert.rejects(a); await assert.rejects(b);
    assert.equal(db.data.drivers[0].name, 'Orig');
    done('JSON (background): two changes of the same field that fail in one write are both taken back (the latest first)');
    mode = 'ok'; await db.fileIdle();
    let n = 0, open2; fs.promises.open = async (...x: unknown[]) => { if (n++ === 0) { await new Promise(r => { open2 = r; }); throw Object.assign(Error('locked'), { code: 'EBUSY' }); } return realOpen(...x); };
    const fa = quiet(() => repo.update('drivers', row.id, { name: 'Failed' })), fb = repo.add('tracks', { name: 'Queued' });
    await new Promise(r => setTimeout(r, 20)); open2!(); await assert.rejects(fa); await fb;
    await db.fileIdle();
    assert.equal(db.data.drivers[0].name, 'Orig'); assert.equal(onDisk(file).drivers[0].name, 'Orig');
    fs.promises.open = realOpen;
    done('...and a change reported as failed is not left in the file by a write that was already on its way (the file is written again)');
    assert.ok(!db.removalTables('penaltysystems').includes('slotcars') && !db.removalTables('layouts').includes('sessions') && db.removalTables('drivers').includes('sessions'));
    done('JSON: removing a record that races never use does not copy the cars and sessions first');
  }
  { // ---- JSON restore that can not write the settings ----
    const dir = tmp('restore'), file = path.join(dir, 'slotforge-stage.json'), db = new Database(file);
    db.add('drivers', { name: 'Current' });
    fs.mkdirSync(db.settingsPath + '.tmp');
    assert.throws(() => quiet(() => db.replaceAll({ drivers: [{ id: 'x', name: 'FromBackup' }], settings: { theme: 'light' } })));
    fs.rmdirSync(db.settingsPath + '.tmp');
    assert.deepEqual(db.data.drivers.map((d: SF.Driver) => d.name), ['Current']); assert.deepEqual(onDisk(file).drivers.map((d: SF.Driver) => d.name), ['Current']);
    assert.deepEqual(new Database(file).data.drivers.map((d: SF.Driver) => d.name), ['Current']);
    done('JSON restore: when the settings can not be written, the earlier database file is put back too');
  }
  { // ---- SQLite: closing after the worker failed ----
    const dir = tmp('fail'), file = path.join(dir, 'slotforge-stage.json');
    new Database(file); migrateCopy({ source: file, destination: path.join(dir, 'copy') }); forkCopy(path.join(dir, 'copy'), path.join(dir, 'work'));
    const client = new Client(); await client.openWorking(path.join(dir, 'work'));
    const life = await new Life.StorageLifecycle(new Life.SqliteLifecycleBackend(client)).initialize(); client.timeoutMs = 30;
    const big = { v: 1, race: { name: 'x', rows: Array.from({ length: 200000 }, (_, i) => ({ i, s: 'lap' + i })) }, eng: { v: 1 } };
    await assert.rejects(life.saveResume(big), /timed out/);
    await life.shutdown(); await life.shutdown();
    done('SQLite: after the worker failed (a time-out), the app can still close');
    const c2 = new Client(); await c2.openWorking(path.join(dir, 'work')); await c2.close();
    done('...and the database opens again afterwards');
  }
  { // ---- SQLite: a list of several pages while a race saves its recovery point ----
    const dir = tmp('list'), file = path.join(dir, 'slotforge-stage.json'), db = new Database(file);
    db.data.tracks = Array.from({ length: 100 }, (_, i) => ({ id: 't' + i, name: 'Track ' + i, custom: {} })); db.saveNow();
    migrateCopy({ source: file, destination: path.join(dir, 'copy') }); forkCopy(path.join(dir, 'copy'), path.join(dir, 'work'));
    const store = new WorkingStore(path.join(dir, 'work'));
    const writeBetween = (mode: string) => { let pages = 0; return { compatibilityRead: async (...a: unknown[]) => { const v = store.compatibilityRead(...a); if (++pages === 1 && a[0] === 'page') {
      if (mode === 'resume') store.command({ id: 'resume-' + pages + Math.random(), type: 'setRaceResume', snapshot: { v: 1, race: { name: 'x' }, eng: { v: 1 } }, expectedRevision: store.revision('@meta', 'raceResume') });
      else store.command({ id: 'edit-' + Math.random(), type: 'updateRecord', entity: 'tracks', recordId: 't5', patch: { name: 'Renamed' }, expectedRevision: store.revision('tracks', 't5') }); }
      return structuredClone(v); } }; };
    const a = await new SqliteCompatibilityReads(writeBetween('resume')).list('tracks');
    assert.equal(a.length, 100);
    done('SQLite: a list of several pages is read while the race saves its recovery point (another collection)');
    const b = await new SqliteCompatibilityReads(writeBetween('track')).list('tracks');
    assert.equal(b.length, 100); assert.equal(b.find((t: SF.Track) => t.id === 't5').name, 'Renamed');
    done('...and when its own collection changes between two pages it is read again from the start, with the change');
    const p1 = store.compatibilityRead('page', 'tracks', { mode: 'full' });
    store.command({ id: 'resume-direct', type: 'setRaceResume', snapshot: { v: 1, race: { name: 'y' }, eng: { v: 1 } }, expectedRevision: store.revision('@meta', 'raceResume') });
    assert.ok(store.compatibilityRead('page', 'tracks', { mode: 'full', cursor: p1.next }).items.length > 0);
    store.command({ id: 'edit-direct', type: 'updateRecord', entity: 'tracks', recordId: 't6', patch: { name: 'Again' }, expectedRevision: store.revision('tracks', 't6') });
    assert.throws(() => store.compatibilityRead('page', 'tracks', { mode: 'full', cursor: p1.next }), (e: NodeJS.ErrnoException) => e.code === 'CATALOGUE_CHANGED');
    done('...a page cursor is only stale when its own collection changed (checked page by page, without a retry)');
    const Cat = require('../main/sqlite-catalogue');
    const c1 = store.catalogue('tracks', { limit: 10 }), rev1 = c1.revision;
    store.command({ id: 'resume-cat', type: 'setRaceResume', snapshot: { v: 1, race: { name: 'z' }, eng: { v: 1 } }, expectedRevision: store.revision('@meta', 'raceResume') });
    assert.ok(store.catalogue('tracks', { limit: 10, cursor: c1.next }).items.length === 10);
    assert.doesNotThrow(() => store.cataloguePicture('tracks', 't1', rev1));
    done('...the Database catalogue pages and pictures stay usable while a race saves (another record changes)');
    const seq = Number(Cat.revision(store).split(':').pop());
    store.statement('INSERT INTO command_receipts VALUES(?,?,?)').run('fake-cf', 'x', '{}');
    store.statement('INSERT INTO changes(commandId,kind,changed) VALUES(?,?,?)').run('fake-cf', 'test', JSON.stringify({ records: [{ entity: '@meta', id: 'customFields' }], counts: { '@meta': 1 }, requiresRefresh: false }));
    assert.throws(() => store.catalogue('tracks', { limit: 10, cursor: c1.next }), (e: NodeJS.ErrnoException) => e.code === 'CATALOGUE_CHANGED');
    assert.ok(Cat.unchangedSince(store, ['tracks'], Cat.revision(store).replace(/:\d+$/, ':' + seq)));
    assert.ok(!Cat.unchangedSince(store, [['@meta', 'customFields']], Cat.revision(store).replace(/:\d+$/, ':' + seq)));
    assert.ok(Cat.unchangedSince(store, [['@meta', 'paddock']], Cat.revision(store).replace(/:\d+$/, ':' + seq)));
    store.command({ id: 'edit-cat', type: 'updateRecord', entity: 'tracks', recordId: 't7', patch: { name: 'Third' }, expectedRevision: store.revision('tracks', 't7') });
    assert.throws(() => store.cataloguePicture('tracks', 't1', rev1), (e: NodeJS.ErrnoException) => e.code === 'CATALOGUE_CHANGED');
    done('...but they are stale when the custom fields or the collection itself changed');
    store.close();
  }
  { // ---- conversion to SQLite and race recovery ----
    const convert = (main: unknown, sidecar?: string | null) => { const dir = tmp('conv'), file = path.join(dir, 'slotforge-stage.json'); fs.writeFileSync(file, JSON.stringify(main));
      if (sidecar !== undefined) fs.writeFileSync(path.join(dir, 'race-resume.json'), sidecar);
      migrateCopy({ source: file, destination: path.join(dir, 'copy') }); forkCopy(path.join(dir, 'copy'), path.join(dir, 'work'));
      const store = new WorkingStore(path.join(dir, 'work')); try { return store.snapshot('@meta', 'raceResume', true).record?.value ?? null; } finally { store.close(); } };
    const side = { v: 1, race: { name: 'interrupted' }, eng: { v: 1 } }, old = { v: 1, race: { name: 'from an old backup' }, eng: { v: 1 } };
    assert.deepEqual(convert({ raceResume: null, drivers: [] }, JSON.stringify(side)), side);
    assert.deepEqual(convert({ raceResume: old, drivers: [] }, JSON.stringify(side)), side);
    done('conversion: a "raceResume" key in the JSON file no longer blocks the conversion; the recovery file is the race to resume, as in JSON storage');
    assert.equal(convert({ raceResume: old, drivers: [] }), null);
    done('...and a database without a recovery file does not offer to resume a race from an old backup');
    assert.equal(convert({ drivers: [] }, '{not json'), null); assert.equal(convert({ drivers: [] }, JSON.stringify({ v: 2 })), null);
    done('...a damaged or unknown recovery file does not block the conversion either (JSON storage ignores it too)');
  }
  { // ---- editor saves: retry identities ----
    const store = new Map(), sent: StorageAuditSave[] = [], api = {} as StorageAuditApi;
    const localStorage = { get length() { return store.size; }, key: (n: number) => [...store.keys()][n] ?? null, getItem: (k: string) => store.has(k) ? store.get(k) : null, setItem: (k: string, v: string) => store.set(k, String(v)), removeItem: (k: string) => store.delete(k) };
    let lose = false, hold: { wait: Promise<unknown> } | null = null;
    const ipcRenderer = { invoke: async (ch: string, ...a: StorageAuditSave[]) => { if (ch === 'db:editor-scope') return 'scope'; if (ch === 'db:editor-save') { sent.push(a[0]); if (hold && JSON.stringify(a[0].args).includes('slow')) { const h = hold; hold = null; await h.wait; throw Error('lost'); } if (lose) throw Error('lost'); return { ok: true, value: a[0].args }; } return null; }, send() {}, on() {}, removeListener() {} };
    const ctx = { require: (m: string) => m === 'electron' ? { contextBridge: { exposeInMainWorld: (_n: string, v: unknown) => Object.assign(api, v) }, ipcRenderer, webUtils: {} } : require(m), localStorage, crypto: require('crypto').webcrypto, TextEncoder, console, setTimeout, clearTimeout, Promise, structuredClone, process: { platform: process.platform } };
    ctx.crypto.randomUUID = () => require('crypto').randomUUID();
    vm.createContext(ctx); vm.runInContext(fs.readFileSync(R + 'main/preload.js', 'utf8'), ctx);
    lose = true; await assert.rejects(api.update('drivers', 'd1', { flag: true })); lose = false;
    const retained = sent.at(-1)!.id;
    await api.update('drivers', 'd1', { flag: true });
    assert.equal(sent.at(-1)!.id, retained);
    done('editor save: retrying a save whose answer was lost uses the same identity (the database can tell it was done)');
    lose = true; await assert.rejects(api.update('drivers', 'd1', { flag: true })); lose = false;
    const again = sent.at(-1)!.id;
    await api.update('drivers', 'd1', { flag: false });
    await api.update('drivers', 'd1', { flag: true });
    assert.notEqual(sent.at(-1)!.id, again);
    done('...but after a confirmed save of the same record, repeating the older edit is a new save (not answered with the old receipt)');
    lose = true; await assert.rejects(api.add('drivers', { name: 'A' })); lose = false; const addId = sent.at(-1)!.id;
    await api.update('drivers', 'd2', { name: 'B' }); await api.add('drivers', { name: 'A' });
    assert.equal(sent.at(-1)!.id, addId);
    done('...an unconfirmed "Add" keeps its identity (it is about no known record yet)');
    let open; hold = { wait: new Promise(r => { open = r; }) };
    const before = sent.length, slow = api.update('drivers', 'd3', { slow: 1 }); while (sent.length === before) await new Promise(r => setTimeout(r, 1)); const slowId = sent.at(-1)!.id;
    await api.update('drivers', 'd3', { fast: 1 }); open!(); await assert.rejects(slow);
    await api.update('drivers', 'd3', { slow: 1 });
    assert.equal(sent.at(-1)!.id, slowId);
    done('...a confirmed save does not drop the identity of another save of the same record that is still on its way');
  }
  console.log(`STORAGE AUDIT TESTS PASSED (${groups} checks)`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
