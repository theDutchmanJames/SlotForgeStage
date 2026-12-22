'use strict';
// 2.4.0 review: the race engine and the saved results. A retired car stays behind in a correction, a lap given counts towards the finish, the "leader
// finishes" rule waits for a car that can still pass, and a car reinstated after a disqualification races on.
const test = require('node:test'),
  assert = require('node:assert/strict');
const E = require('../renderer/engine.js');
const RB = require('../renderer/recordbook.js');
const ent = (n: number) => Array.from({ length: n }, (_, i) => ({ lane: i, driverName: 'D' + i, driverId: 'd' + i }));

test('a correction keeps a retired car behind every car still running, whatever its laps', () => {
  const st = [
    { pos: 1, driverName: 'Fin', laps: 25, total: 300000 },
    { pos: 2, driverName: 'Fin2', laps: 24, total: 301000 },
    { pos: 3, driverName: 'Ret', laps: 28, total: 250000, retired: true }
  ];
  assert.deepEqual(
    RB.correct(st, { 1: { ms: 1000 } }).map((x: { driverName: string }) => x.driverName),
    ['Fin', 'Fin2', 'Ret']
  );
});

test('a lap given during the race counts towards the finish, and finishes the car when it completes the distance', () => {
  const r = E.createRace({ type: 'race', laps: 3, entries: ent(2) });
  r.start(0);
  r.cross(0, 1000);
  r.cross(0, 2000);
  r.adjust(0, { laps: 1 }, 2500);
  assert.equal(r.cars[0].done, true, 'two laps driven and one given: the three laps are done');
  assert.equal(r.lapsOf(r.cars[0]), 3);
  r.cross(0, 3000);
  assert.equal(r.lapsOf(r.cars[0]), 3, 'no fourth lap after the finish');
  const t = E.createRace({ type: 'race', laps: 3, entries: ent(2) });
  t.start(0);
  t.cross(0, 1000);
  t.adjust(0, { laps: -1 }, 1500);
  t.cross(0, 2000);
  t.cross(0, 3000);
  assert.equal(t.cars[0].done, false, 'a lap taken: the car drives one more');
  t.cross(0, 4000);
  assert.equal(t.cars[0].done, true);
});

test('"the leader finishes" waits while a car still racing can pass a leader penalised by a lap', () => {
  const P = E.penaltyConfig({ rules: [{ from: 1, laps: 1 }] });
  const r = E.createRace({ type: 'race', laps: 2, endRule: 'leader', entries: ent(2), penalty: P });
  r.start(0);
  r.cross(0, 1000);
  r.cross(1, 1100);
  r.addPoints(0, 1, 1200);
  r.cross(0, 2000);
  assert.equal(r.status, 'running', 'car 1 has as many scoring laps and is still racing');
  r.cross(1, 2100);
  assert.equal(r.status, 'finished');
  assert.equal(r.standings()[0].car.driverName, 'D1');
  const plain = E.createRace({ type: 'race', laps: 2, endRule: 'leader', entries: ent(2) });
  plain.start(0);
  plain.cross(0, 1000);
  plain.cross(1, 1100);
  plain.cross(0, 2000);
  assert.equal(plain.status, 'finished', 'without penalties the race ends when the leader finishes, as before');
});

test('a car reinstated after a disqualification is in the race again', () => {
  const r = E.createRace({ type: 'race', laps: 3, entries: ent(2) });
  r.start(0);
  r.cross(0, 1000);
  r.cross(1, 1100);
  r.stop(4000);
  assert.equal(r.setDq(0, true), true);
  assert.equal(r.cars[0].dq, true);
  r.setDq(0, false);
  assert.equal(r.cars[0].dq, false);
  assert.equal(r.cars[0].retired, false);
});
