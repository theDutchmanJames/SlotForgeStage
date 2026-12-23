'use strict';
// 2.4.0: the first start with a large race history (2,500 races, 450,000 laps) sat on the opening screen for a long time. Now: the laps of a race
// are found through the race (one query took 273 ms, it takes under 1 ms), and the opening screen says what it is doing.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { code } = require('./source.cjs');
const LAP_FILES = [
  'sqlite-bulk.js',
  'drag-passes.js',
  'sqlite-records.js',
  'sqlite-store.js',
  'sqlite-working.js'
];

test('the passes of a session, a racer or a strip are found through the lap index first', () => {
  for (const f of LAP_FILES) {
    const S = code('main/' + f);
    assert.ok(!S.includes('FROM lap_index l JOIN records r'), f + ' still lets SQLite walk every lap in order');
    assert.ok(S.includes('FROM lap_index l CROSS JOIN records r'), f);
  }
  // the reason, on a small copy of the working tables: with a plain JOIN and ORDER BY r.ordinal SQLite walks the records in order
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE records(entity TEXT NOT NULL,id TEXT NOT NULL,ordinal INTEGER NOT NULL,shape TEXT NOT NULL,PRIMARY KEY(entity,id),UNIQUE(entity,ordinal));
    CREATE TABLE lap_index(id TEXT PRIMARY KEY,entity TEXT NOT NULL DEFAULT 'laps',sessionId TEXT,carId TEXT,driverId TEXT,trackId TEXT,time REAL,valid INTEGER,pit INTEGER);
    CREATE INDEX lap_session ON lap_index(sessionId,id);CREATE INDEX lap_driver ON lap_index(driverId,valid,pit,time);`);
  const addRecord = db.prepare("INSERT INTO records VALUES('laps',?,?,'[]')"),
    addLap = db.prepare('INSERT INTO lap_index(id,sessionId,driverId) VALUES(?,?,?)');
  db.exec('BEGIN');
  for (let i = 0; i < 6000; i++) {
    addRecord.run('lap' + i, i);
    addLap.run('lap' + i, 's' + (i % 300), 'd' + (i % 40));
  }
  db.exec('COMMIT;ANALYZE');
  const plan = (sql: string) =>
    db
      .prepare('EXPLAIN QUERY PLAN ' + sql)
      .all('s7', -1, 101)
      .map((r: { detail: string }) => r.detail)[0];
  const q = (j: string) =>
    `SELECT r.id,r.ordinal FROM lap_index l ${j} records r ON r.entity='laps' AND r.id=l.id WHERE l.sessionId=? AND r.ordinal>? ORDER BY r.ordinal LIMIT ?`;
  assert.match(plan(q('CROSS JOIN')), /^SEARCH l USING COVERING INDEX lap_session/);
  const rows = (j: string) => db.prepare(q(j)).all('s7', -1, 101);
  assert.deepEqual(rows('CROSS JOIN'), rows('JOIN'), 'the same laps in the same order');
  assert.equal(rows('CROSS JOIN').length, 20);
});



test('the opening screen shows a new status line and title, the newest replacing the one before', async () => {
  const { EventEmitter } = require('node:events');
  let win;
  const inserted = new Map();
  let key = 0;
  class Window extends EventEmitter {
    constructor(_options: unknown) {
      super();
      win = this;
      this.webContents = new EventEmitter();
      this.webContents.setWindowOpenHandler = () => {};
      this.webContents.insertCSS = async (css: string) => {
        inserted.set(++key, css);
        return key;
      };
      this.webContents.removeInsertedCSS = async (k: number) => inserted.delete(k);
    }
    loadFile() {
      return Promise.resolve();
    }
    show() {}
    isVisible() {
      return true;
    }
    setTitle(t: string) {
      this.title = t;
    }
    isDestroyed() {
      return false;
    }
    destroy() {}
  }
  const f = require('../main/startup-feedback').create({ BrowserWindow: Window, quit: () => {} });
  f.status('Copying your cars into the car library: 10 of 800');
  await new Promise(r => setImmediate(r));
  f.status('Copying your race history into the car library: 5 of 2,500 races');
  await new Promise(r => setImmediate(r));
  assert.equal(win!.title, 'Opening SlotForge Stage · Copying your race history into the car library: 5 of 2,500 races');
  assert.equal(inserted.size, 1, 'one status at a time');
  assert.match([...inserted.values()][0], /\.status::after\{content:"Copying your race history into the car library: 5 of 2,500 races"/);
  f.dispose();
});


