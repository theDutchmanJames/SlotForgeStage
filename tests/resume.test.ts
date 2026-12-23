// A race that is interrupted (a crash, a power cut) can be carried on: the file next to the database that keeps the snapshot of the race.
// (What is in the snapshot, and how the race goes on from it: drag-run and drag-window.)
const tidy = require('./tidy.cjs');
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const Database = require('../main/db.js'),
  { code } = require('./source.cjs');
// (eng: what the snapshot also had before the drag race was looked for by itself)
const snap = {
  v: 1,
  savedAt: '2026-10-16T10:00:00.000Z',
  name: 'Race day',
  race: { setup: { name: 'Race day' }, track: { id: 't1' }, rows: [], drag: { state: { v: 1, seq: 12, entries: [{ id: 'a' }] } } },
  eng: {}
};
const fresh = (t: import('node:test').TestContext) => {
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'slt-resume-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return new Database(path.join(dir, 'db.json'));
};

test('the snapshot is kept in a file of its own and comes back the same', (t: import('node:test').TestContext) => {
  const db = fresh(t);
  assert.equal(db.getResume(), null, 'nothing in a new database');
  assert.equal(db.setResume(snap), true);
  assert(fs.existsSync(path.join(path.dirname(db.file), 'race-resume.json')) && !fs.existsSync(db.file + '.tmp'));
  assert.deepEqual(db.getResume(), snap);
  assert(!JSON.stringify(db.data).includes('Race day'), 'the database itself does not hold it');
  assert.equal(db.clearResume(), true);
  assert.equal(db.getResume(), null);
  assert(!fs.existsSync(db.resumeFile()));
  assert.equal(db.clearResume(), true, 'clearing twice is fine');
});
test('what is not a snapshot is not kept, and a damaged file is nothing, not an error', (t: import('node:test').TestContext) => {
  const db = fresh(t);
  db.setResume(snap);
  for (const bad of [null, { v: 2 }, 'x']) assert.equal(db.setResume(bad), false);
  assert.deepEqual(db.getResume(), snap, 'the kept one stays');
  for (const text of ['{"v":1,"race":', JSON.stringify({ v: 1, name: 'no race' }), JSON.stringify({ v: 1, race: { setup: {}, track: {} } })]) {
    fs.writeFileSync(db.resumeFile(), text);
    assert.equal(db.getResume(), null, text);
  }
});
test('the main program and the preload script have the three calls: get, save, clear', () => {
  const main = code('main/main.js'),
    pre = code('main/preload.js');
  for (const c of ['get', 'save', 'clear']) {
    assert(main.includes("ipcMain.handle('resume:" + c + "'"), c);
    assert(pre.includes("call('resume:" + c + "'"), c);
  }
});
