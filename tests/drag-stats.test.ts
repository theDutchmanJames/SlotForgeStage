'use strict';
// SlotForge Stage: the figures of the pages from stored passes (renderer/drag/stats.ts)
const test = require('node:test'),
  assert = require('node:assert/strict');
const S = require('../renderer/drag/stats.js');
let n = 0;
const p = (o: Record<string, unknown> = {}) => {
  n++;
  return {
    id: 'p' + n,
    kind: 'pass',
    runId: 'r' + n,
    eventId: 'e1',
    sessionId: 's1',
    lane: 1,
    laneId: 'L',
    driverId: 'd1',
    carId: 'c1',
    classId: 'k',
    trackId: 't',
    etUs: 1100000,
    rtUs: 50000,
    speedMmps: 11000,
    invalid: false,
    result: 'win',
    reason: 'first',
    fouls: [],
    date: `2026-12-22T20:${String(n % 60).padStart(2, '0')}:00.000Z`,
    ...o
  };
};
test('figures: reruns count for nothing, a foul sets no best, red lights are apart from the average light', () => {
  const f = S.figures([
    p(),
    p({ etUs: 1080000, rtUs: 30000, result: 'loss' }),
    p({ etUs: 1000000, rerun: true, result: 'rerun' }),
    p({ etUs: 1050000, rtUs: -6000, fouls: ['redLight'], result: 'loss' }),
    p({ reason: 'holeshot', etUs: 1120000 })
  ]);
  assert.equal(f.passes, 4);
  assert.equal(f.all, 5);
  assert.equal(f.bestEtUs, 1080000);
  assert.equal(f.redLights, 1);
  assert.equal(f.redPct, 25);
  assert.equal(Math.round(f.avgRtUs), 43333);
  assert.equal(f.bestRtUs, 30000);
  assert.deepEqual([f.wins, f.losses, f.holeshotWins], [2, 2, 1]);
  assert.equal(S.figures([]).avgEtUs, null);
});
test('runs: both lanes of a run together, with the winner, the reason and the margin', () => {
  const r = S.runs([
    p({ runId: 'x', reason: 'holeshot', movUs: 21800 }),
    p({ runId: 'x', lane: 2, laneId: 'R', result: 'loss', movUs: -21800 }),
    p({ runId: 'x', sessionId: 's2', result: 'rerun', rerun: true })
  ]);
  assert.equal(r.length, 2, 'the same run number in another session is another run');
  assert.equal(r[0].winner, 'L');
  assert.equal(r[0].R.lane, 2);
  assert.equal(r[0].reason, 'holeshot');
  assert.equal(r[0].movUs, 21800);
  assert.equal(r[1].rerun, true);
  assert.equal(r[1].winner, null);
});
test('lights: ten-millisecond bars, red before zero, the far ends in the outer bars', () => {
  const b = S.lights([p({ rtUs: -1 }), p({ rtUs: 0 }), p({ rtUs: 9999 }), p({ rtUs: 900000 }), p({ rtUs: -90000 })]);
  assert.equal(b.length, 15);
  assert.deepEqual([b[0].n, b[1].n, b[2].n, b[14].n], [1, 1, 2, 1]);
  assert.ok(b[1].red && !b[2].red);
});
test('lanes: each car against itself, so a fast car in one lane does not make the lane fast', () => {
  const l = S.lanes([
    p({ etUs: 1000000 }),
    p({ etUs: 1000000 }), // (a quick car that ran the Left lane only)
    p({ carId: 'c2', etUs: 1200000 }),
    p({ carId: 'c2', etUs: 1196000, laneId: 'R', lane: 2 })
  ]);
  assert.equal(l.quicker, 'R');
  assert.equal(l.gapUs, 4000);
  assert.equal(l.cars, 1);
  assert.equal(l.L.winPct, 75);
  assert.equal(S.lanes([]).quicker, null);
});
test('the records: a backup within 2 % by the same car in the same event, and what missed it stays in the list', () => {
  const list = [
    p({ eventId: 'e1', etUs: 1100000, date: '2026-01-01T10:00' }),
    p({ eventId: 'e1', etUs: 1110000, date: '2026-01-01T11:00' }),
    p({ eventId: 'e2', etUs: 1070000, date: '2026-02-01T10:00' }),
    p({ eventId: 'e2', etUs: 1095100, date: '2026-02-01T11:00' }), // (1.0914 was needed)
    p({ eventId: 'e2', etUs: 1071000, carId: 'c2', date: '2026-02-01T12:00' }), // (another car is no backup)
    p({ eventId: 'e3', etUs: 1080000, date: '2026-03-01T10:00' }),
    p({ eventId: 'e3', etUs: 1090000, date: '2026-03-01T11:00' }),
    p({ eventId: 'e4', etUs: 1060000, date: '2026-04-01T10:00' })
  ];
  const b = S.recordBook(list)[0].et;
  assert.equal(b.now.value, 1080000);
  assert.equal(b.now.backup.etUs, 1090000);
  assert.equal(b.now.by, 15100);
  assert.deepEqual(
    b.steps.map((x: { value: number; backup: unknown }) => [x.value, !!x.backup]),
    [
      [1100000, true],
      [1070000, false],
      [1095100, true], // (backed up by the quicker one: the engine's rule)
      [1080000, true],
      [1060000, false]
    ]
  );
  assert.equal(b.pending.value, 1060000);
  assert.equal(b.pending.needs, 1081200);
  assert.equal(b.beaten, 2);
  // the same answer as the engine's own rule
  const R = require('../renderer/drag/records.js').records(
    list.map(x => ({ id: x.id, carId: x.carId, classId: x.classId, stripId: x.trackId, eventId: x.eventId, et: x.etUs, fouls: x.fouls }))
  )['t|k'];
  assert.equal(R.et.value, b.now.value);
  assert.equal(R.pendingEt.value, b.pending.value);
  const v = S.recordBook([p({ speedMmps: 11000 }), p({ speedMmps: 10800 })])[0].speed;
  assert.equal(v.now.value, 11000);
});
test('the dial-in advice: the last three clean ETs, moved for the temperature, never far', () => {
  const at = (c: number, et: number) => p({ etUs: et, conditions: { trackC: c } });
  const list = [18, 19, 20, 21, 22, 23, 24, 25].map(c => at(c, 1080000 + (c - 18) * 1100));
  const t = S.temperature(list);
  assert.equal(Math.round(t.usPerC), 1100);
  const a = S.dialAdvice(list, { usPerC: t.usPerC, trackC: 27 });
  assert.equal(a.avgUs, 1086600);
  assert.equal(a.moveUs, 3300);
  assert.equal(a.us, 1090000);
  assert.equal(S.dialAdvice(list, { usPerC: 900000, trackC: 60 }).moveUs, 10866, 'one per cent at most');
  assert.equal(S.dialAdvice([]), null);
  assert.equal(S.temperature(list.slice(0, 7)).usPerC, null);
});
test('tyres and the track are only simulated: life by compound, grip between 0 and 100', () => {
  assert.equal(S.tyre({ id: 'a', compound: 'Soft', passes: 40 }, 24).used, 80);
  assert.equal(S.tyre({ id: 'a', compound: 'Soft', passes: 40 }, 24).state, 'near');
  assert.equal(S.tyre({ id: 'a', compound: 'Medium', passes: 0 }, 0).state, 'new');
  assert.equal(S.tyre({ id: 'a', compound: 'Club foam', passes: 30 }, 0, [{ name: 'club foam', passes: 60 }]).used, 50);
  const g = S.grip({ passesPerHour: 40, minutes: 120, trackC: 24, preps: [60] });
  assert.ok(g[0].grip === 60 && g[6].grip > g[5].grip + 8 && g.every((x: { grip: number }) => x.grip >= 0 && x.grip <= 100));
  assert.ok(S.grip({ trackC: 40 })[0].grip < 60);
});
