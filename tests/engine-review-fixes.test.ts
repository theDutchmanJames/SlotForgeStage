// Review fixes: a penalty-point DQ is undone by taking the point back, heats by total time with uneven heat counts, fmtTime never prints "-0.000".
const E = require('../renderer/engine.js'); require('../renderer/heats.js');
let fails = 0;
const ok = (name: string, cond: unknown) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

// 1. a disqualification by penalty points
{
  const ent = [0, 1].map(i => ({ lane: i, driverName: 'D' + i, driverId: 'd' + i }));
  const P = E.createRace({ type: 'race', laps: 5, entries: ent, penalty: E.penaltyConfig({ everyPoints: 5, everySeconds: 5, dqOn: 'on', dqPoints: 3 }) });
  P.start(0); P.cross(0, 5000); P.addPoints(0, 3, 6000);
  const dqd = P.cars[0].dq; P.addPoints(0, -1, 7000);
  ok('a disqualification by penalty points is still undone by taking a point back', dqd === true && P.cars[0].dq === false);
}

// 2. heats by total time with a driver who races more heats
{
  const parts = [0, 1, 2].map(i => ({ driverId: 'd' + i, driverName: 'D' + i })), pace = [1200, 1000, 1100];
  const run = (schedule: SF.HeatPlace[][], countBy: string) => {
    const H = E.createHeatRace({ participants: parts, schedule, lanes: 2, resultBy: 'time', countBy });
    while (H.hasNext()) { const ents = H.entries(), R = E.createRace({ type: 'race', laps: 3, entries: ents }); R.start(0); const t = ents.map(() => 0); for (let k = 0; k < 3; k++) ents.forEach((e: { participant: number }, i: number) => { t[i] += pace[e.participant]; R.cross(i, t[i]); }); H.record(R); }
    return H.overall();
  };
  const uneven = [[{ p: 1, lane: 0 }, { p: 0, lane: 1 }], [{ p: 1, lane: 0 }, { p: 2, lane: 1 }]];
  const o = run(uneven, 'total');
  ok('uneven heats: the driver with more heats that count ranks first, the others by time', o.map((x: { driverName: string }) => x.driverName).join() === 'D1,D2,D0' && o[0].heats === 2);
  const a = run(uneven, 'average');
  ok('average per heat: the fastest per heat wins', a.map((x: { driverName: string }) => x.driverName).join() === 'D1,D2,D0' && a[0].timeScore === 3000);
  const even = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 1, lane: 0 }, { p: 2, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }]];
  ok('equal heat counts: still the lowest total time first', run(even, 'total').map((x: { driverName: string }) => x.driverName).join() === 'D1,D2,D0');
}
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '../renderer/heats.js'), 'utf8');
  ok('the warning for uneven heats explains the time result', /adds the heat times up, and a driver with more heats that count ranks above those with fewer/.test(src));
}

// 5. fmtTime never prints a minus before zero
ok('fmtTime: -0.4 ms is 0.000; real negatives keep the minus', E.fmtTime(-0.4) === '0.000' && E.fmtTime(-0) === '0.000' && E.fmtTime(-1) === '-0.001' && E.fmtTime(-61000) === '-1:01.000' && E.fmtTime(1234) === '1.234');

if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
console.log('PASS engine-review-fixes');
