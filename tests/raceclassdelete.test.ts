// Deleting a class: it goes from the cars, racers and teams that have it, and from nothing else: past events and a race that is kept to be carried
// on have their own copy.
const tidy = require('./tidy.cjs');
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const DB = require('../main/db');
test('a deleted class leaves the current records only', (t: import('node:test').TestContext) => {
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'slt-class-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'db.json'),
    db = new DB(file),
    get = (d: typeof db, e: string, id: string) => d.list(e).find((x: SF.RecordBase) => x.id === id);
  const a = db.add('raceclasses', { name: 'Super Stock' }),
    b = db.add('raceclasses', { name: 'Pro' });
  const linked: [string, string][] = [
    ['slotcars', db.add('slotcars', { brand: 'NSR', raceClass: a.id }).id],
    ['drivers', db.add('drivers', { name: 'James', raceClass: a.id }).id],
    ['teams', db.add('teams', { name: 'Team', raceClass: a.id }).id]
  ];
  const other = db.add('slotcars', { brand: 'Other', raceClass: b.id });
  db.add('dragevents', { name: 'Friday', classId: a.id, className: 'Super Stock', entries: [{ racerId: linked[1][1], classId: a.id, className: 'Super Stock' }] });
  db.saveSession({ date: '2026-10-28', standings: [{ driverId: linked[1][1], classId: a.id, className: 'Super Stock' }] }, []);
  const resume = { v: 1, race: { drag: { state: { v: 1, seq: 3, entries: [{ classId: a.id, className: 'Super Stock' }] } } }, eng: {} };
  db.setResume(resume);
  const names = (d: typeof db) => [d.list('dragevents')[0].entries[0].className, d.list('sessions')[0].standings[0].className];
  db.remove('raceclasses', a.id);
  for (const d of [db, new DB(file)]) {
    assert.deepEqual(d.list('raceclasses').map((x: SF.RaceClass) => x.name), ['Pro']);
    for (const [table, id] of linked) assert.equal(get(d, table, id).raceClass, '', table);
    assert.equal(get(d, 'slotcars', other.id).raceClass, b.id, 'another class stays');
    assert.deepEqual(names(d), ['Super Stock', 'Super Stock'], 'the name in past events and results stays');
    assert.deepEqual(d.getResume(), resume);
  }
  const before = JSON.stringify(db.data.sessions);
  db.remove('raceclasses', 'missing');
  assert.equal(JSON.stringify(db.data.sessions), before);
});
