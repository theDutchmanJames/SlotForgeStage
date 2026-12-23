'use strict';
// Phase 3 (data, 2.3.0): the automatic backups.
process.env.TZ = 'Europe/Amsterdam';
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const AB = require('../main/auto-backup.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-autobackup-'));

// ---- automatic backups ----
test('automatic backups are on by standard, every day, keeping 7, in the standard folder', () => {
  assert.deepEqual(AB.config({}, 'D:\\Backups'), { on: true, every: 'day', keep: 7, folder: 'D:\\Backups' });
  assert.deepEqual(
    AB.config({ autoBackup: { on: false, every: 'week', keep: 3, folder: 'relative' } }, 'D:\\B'),
    {
      on: false,
      every: 'week',
      keep: 3,
      folder: 'D:\\B'
    },
    'a folder that is not a whole path is not used'
  );
  assert.equal(AB.config({ autoBackup: { keep: 500 } }, 'x').keep, 7);
});

test('a backup is due a day (or a week) after the last one, with an hour of slack', () => {
  const day = 24 * 3600e3,
    at = Date.parse('2026-11-10T20:05:00Z'),
    cfg = AB.config({}, 'x');
  assert.equal(AB.due(cfg, '', at), true, 'never made one');
  assert.equal(AB.due(cfg, new Date(at).toISOString(), at + day - 2 * 3600e3), false);
  assert.equal(AB.due(cfg, new Date(at).toISOString(), at + day - 1800e3), true, 'club night half an hour earlier than yesterday');
  assert.equal(AB.due({ ...cfg, every: 'week' }, new Date(at).toISOString(), at + 3 * day), false);
  assert.equal(AB.due({ ...cfg, on: false }, '', at), false);
});

test('only the automatic backups are ever removed, the oldest first', () => {
  const dir = tmp();
  const names = ['2026-11-01-200000', '2026-11-02-200000', '2026-11-03-200000'].map(d => 'SlotForge-Stage-auto-' + d + '.json');
  names.forEach(n => fs.writeFileSync(path.join(dir, n), '{}'));
  ['my-own-backup.json', 'SlotForge-Stage-auto-notes.txt', 'SlotForge-Stage-auto-2026-11-01.json'].forEach(n =>
    fs.writeFileSync(path.join(dir, n), 'x')
  );
  assert.deepEqual(AB.prune(dir, 2), [names[0]]);
  assert.deepEqual(fs.readdirSync(dir).sort(), [
    'SlotForge-Stage-auto-2026-11-01.json',
    'SlotForge-Stage-auto-2026-11-02-200000.json',
    'SlotForge-Stage-auto-2026-11-03-200000.json',
    'SlotForge-Stage-auto-notes.txt',
    'my-own-backup.json'
  ]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a run makes the backup, keeps the newest, says what happened; a failure leaves no half backup; a race waits', async () => {
  const dir = tmp(),
    stateFile = path.join(dir, 'state', 'auto-backup.json');
  let t = Date.parse('2026-11-10T19:00:00Z'),
    fail = false,
    busy = '';
  const changes = [];
  const ab = AB.createAutoBackup({
    settings: () => ({ autoBackup: { keep: 2, folder: path.join(dir, 'out') } }),
    defaultFolder: path.join(dir, 'unused'),
    stateFile,
    busy: () => busy,
    now: () => t,
    make: async (target: string) => {
      fs.writeFileSync(target, fail ? 'half' : '{"app":"slotforge-stage-backup"}');
      if (fail) throw Error('Disk full');
    },
    onChange: (st: unknown) => changes.push(st)
  });
  for (let i = 0; i < 3; i++) {
    const r = await ab.run();
    assert.equal(r.ok, true);
    t += 24 * 3600e3;
  }
  assert.equal(AB.own(path.join(dir, 'out')).length, 2);
  assert.equal(ab.status().count, 2);
  assert(ab.status().bytes > 0);
  fail = true;
  const bad = await ab.run();
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'Disk full');
  assert.equal(AB.own(path.join(dir, 'out')).length, 2, 'the failed one is gone, the good ones stay');
  assert.equal(ab.status().lastAt, new Date(t - 24 * 3600e3).toISOString(), 'the last good one is still named');
  assert.equal(await ab.tick(), null, 'a failure is not tried again at once');
  fail = false;
  busy = 'a race is open';
  t += 7 * 3600e3;
  assert.deepEqual(await ab.tick(), { skipped: 'a race is open' });
  busy = '';
  assert.equal((await ab.tick()).ok, true);
  assert(changes.length >= 5);
  fs.rmSync(dir, { recursive: true, force: true });
});
