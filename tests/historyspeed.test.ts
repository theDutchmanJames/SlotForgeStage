'use strict';
// 2.4.0: Results and Records (and the Setup pages that read the race list) took 167 s with 2,500 races: the records of this computer ranked
// every one of its 450,000 laps. Now a record is the first lap of its group in the lap index.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { RECORDS } = require('../sqlite-history');

// (audit 2026-11: a Guest has no personal best in either list)
const OLD = (group: string, field: string, _token: number) =>
  `WITH winners AS (SELECT *,ROW_NUMBER() OVER(PARTITION BY ${group} ORDER BY time,ordinal) AS place,MIN(ordinal) OVER(PARTITION BY ${group}) AS firstOrdinal FROM history_laps WHERE token=? AND ${field}=1 AND time>0 ${field === 'personal' ? "AND driverId<>''" : ''}) SELECT w.id FROM winners w LEFT JOIN catalogue_index c ON c.entity='tracks' AND c.id=w.trackId WHERE w.place=1 ORDER BY COALESCE(c.sortKey,?),w.time,w.firstOrdinal LIMIT ? OFFSET ?`;

test('the records of this computer are the same laps in the same order as when every lap was ranked', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE history_laps(id TEXT PRIMARY KEY,ordinal INTEGER NOT NULL,token INTEGER NOT NULL,trackId TEXT NOT NULL,driverId TEXT NOT NULL,time REAL,track INTEGER NOT NULL,personal INTEGER NOT NULL,heat REAL NOT NULL,lap REAL NOT NULL);
    CREATE INDEX history_track ON history_laps(token,track,trackId,time,ordinal);
    CREATE INDEX history_personal ON history_laps(token,personal,trackId,driverId,time,ordinal);
    CREATE TABLE catalogue_index(entity TEXT,id TEXT,sortKey TEXT,PRIMARY KEY(entity,id));`);
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const add = db.prepare('INSERT INTO history_laps VALUES(?,?,?,?,?,?,?,?,0,0)');
  for (let i = 0; i < 4000; i++) {
    const odd = rnd(30);
    add.run(
      'l' + i,
      i,
      rnd(4) ? 0 : 1,
      't' + rnd(9),
      rnd(7) ? 'd' + rnd(6) : '',
      odd === 0 ? null : odd === 1 ? 0 : 4000 + rnd(300),
      rnd(5) ? 1 : 0,
      rnd(4) ? 1 : 0
    );
  }
  // equal times in a group (the earlier lap wins), tracks without a name (deleted), two tracks with the same name
  for (let k = 0; k < 7; k++)
    db.prepare("INSERT INTO catalogue_index VALUES('tracks',?,?)").run('t' + k, k === 3 ? 'track b' : 'track ' + 'abcab'[k % 5]);
  for (const token of [0, 1])
    for (const [field, group] of [
      ['track', 'trackId'],
      ['personal', 'trackId,driverId']
    ])
      for (const [limit, offset] of [
        [41, 0],
        [5, 3],
        [100000, 0]
      ]) {
        const run = (sql: string) =>
          db
            .prepare(sql)
            .all(token, '~deleted', limit, offset)
            .map((x: { id: string }) => x.id);
        const a = run(OLD(group, field, token));
        assert.deepEqual(run(RECORDS(group, field, token)), a, [token, field, limit, offset].join(' '));
        if (limit > 1000) assert.ok(a.length > 5);
      }
});
