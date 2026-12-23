'use strict';
// 2.4.0: a backup of a large history (1.1 GB working database) took 200 s for Timing's part, and Timing could not read or save anything
// meanwhile: VACUUM INTO rebuilt every index (54 s), then the full check of the copy ran in the database worker (140 s). Now the file is
// copied after its write log was moved into it, and the same checks run in a helper thread while the worker answers Timing.
const tidy = require('./tidy.cjs');
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Database = require('../main/db'),
  Bulk = require('../main/sqlite-bulk'),
  Client = require('../main/sqlite-client');
const { migrateCopy } = require('../main/sqlite-migration'),
  { WorkingStore, forkCopy } = require('../main/sqlite-working');
const { code, has } = require('./source.cjs');

test('a backup made through the database worker is checked aside, holds the latest saves and restores', async (t: import('node:test').TestContext) => {
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-backupspeed-'))),
    db = new Database(path.join(dir, 'source.json'));
  db.data.drivers = [{ id: 'd', name: 'Driver' }];
  db.data.tracks = [{ id: 't', name: 'Track' }];
  db.data.sessions = [{ id: 's', trackId: 't', standings: [{ driverId: 'd', laps: 3 }] }];
  db.data.laps = [0, 1, 2].map(i => ({ id: 'l' + i, sessionId: 's', driverId: 'd', trackId: 't', time: 5000 + i, valid: true }));
  db.saveNow();
  migrateCopy({ source: db.file, destination: path.join(dir, 'copy') });
  const work = path.join(dir, 'work');
  forkCopy(path.join(dir, 'copy'), work);
  const client = new Client();
  t.after(async () => {
    await client.close();
    await db.writesIdle();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await client.openWorking(work);
  await client.command({
    id: 'edit',
    type: 'updateRecord',
    entity: 'drivers',
    recordId: 'd',
    expectedRevision: 0,
    patch: { name: 'Latest' }
  });
  const target = path.join(dir, 'backup');
  // another request while the backup is being checked: both answer
  const [report, page] = await Promise.all([client.backupSnapshot(target, { version: 'test' }), client.page('sessions', -1, 10)]);
  assert.equal(page.length, 1);
  assert.equal(report.state, 'verified');
  assert.equal(report.appVersion, 'test');
  assert.ok(report.records >= 6);
  assert.deepEqual(fs.readdirSync(target).sort(), ['manifest.json', 'snapshot.sqlite'], 'a sealed copy: no write log beside it');
  const dest = path.join(dir, 'restore');
  Bulk.restore(target, dest);
  const restored = new WorkingStore(dest);
  try {
    assert.equal(restored.get('drivers', 'd').value.name, 'Latest');
    assert.equal(restored.sessionLaps('s').length, 3);
  } finally {
    restored.close();
  }
  await assert.rejects(client.backupSnapshot(target, {}), /EEXIST/, 'never over an existing backup');
});

test('the worker answers a request that finishes later, and the backup is published only after its checks', () => {
  const W = code('main/sqlite-worker.js');
  assert.ok(has(W, "if (value && typeof value.then === 'function')"));
  const B = code('main/sqlite-bulk.js');
  assert.ok(has(B, "const done = free * 10 <= pages ? store.statement('PRAGMA wal_checkpoint(TRUNCATE)').get() : null;"));
  assert.ok(
    has(
      W,
      "operation === 'backupSnapshot' && store instanceof WorkingStore ? store.backupSnapshotAside(...args) : store[operation](...args);"
    )
  );
  assert.ok(has(B, "else store.db.prepare('VACUUM INTO ?').run(staging);"), 'the old copy when the log cannot be emptied');
  assert.ok(has(B, 'return publish(destination, staging, checked.counts, checked.sha256, info);'));
  assert.ok(has(code('main/sqlite-bulk-check.js'), 'const counts = Bulk.verify(workerData.file);'));
});


