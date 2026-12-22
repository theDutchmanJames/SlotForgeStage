'use strict';
// (2026-12) Sector times from the sector sensors of a SlotForge Nano, Uno or Mega (renderer/sectors.ts), the sector cards (allinone.ts)
// and Timing Colours (frame.ts): hits become sector times at the finish line, hits of another lap are never counted, the bests and colours
// follow the laps that count, and a widget's own colours reach its style.
const test = require('node:test'),
  assert = require('node:assert/strict');
const S = require('../renderer/sectors.js');
const E = require('../renderer/engine.js');

// a car as the engine has it after its first crossing (only the fields the sectors read)
const car = (o: Record<string, unknown> = {}) =>
  ({ started: true, done: false, last: 1000, laps: [], bad: [], invalid: [], removed: [], best: null, ...o }) as any; // any: a stand-in car
// the engine's crossing, as race.ts calls it: the lap's time, then the sectors
const cross = (c: any, at: number, bad = false) => {
  // any: a stand-in car
  const before = c.laps.length,
    start = c.last;
  c.laps.push(at - c.last);
  c.bad.push(bad);
  c.last = at;
  if (!bad && (c.best == null || at - start < c.best)) c.best = at - start;
  S.lap(c, before, start);
};

test('three sectors from two sensor hits and the finish line', () => {
  const c = car();
  assert.equal(S.hit(c, 1, 2400), true);
  assert.equal(S.hit(c, 2, 3900), true);
  cross(c, 5200);
  assert.deepEqual(c.sectors, [[1400, 1500, 1300]]);
  assert.equal(c.sectorRun, null);
});

test('a missed sensor leaves its sectors empty; a lap without hits has none', () => {
  const c = car();
  S.hit(c, 2, 3900); // (sector 1's sensor missed the car)
  cross(c, 5200);
  assert.deepEqual(c.sectors[0], [null, null, 1300]);
  cross(c, 9400); // (no hits at all)
  assert.equal(c.sectors[1], null);
  assert.equal(c.sectors.length, c.laps.length);
});

test('hits of another lap are dropped: a hit before the line, a sensor firing twice, sector 1 after sector 2', () => {
  const c = car();
  assert.equal(S.hit(c, 1, 900), false, 'before the lap started');
  assert.equal(S.hit(c, 1, 2400), true);
  assert.equal(S.hit(c, 1, 2450), false, 'the sensor fired twice: the first moment counts');
  assert.equal(S.hit(c, 2, 3900), true);
  assert.equal(S.hit(c, 1, 4000), false, 'sector 1 cannot end after sector 2');
  // the lap start moved (a pause): the hits belong to another lap and are not counted at the line
  c.last = 1500;
  cross(c, 5200);
  assert.equal(c.sectors?.[0] ?? null, null);
  // a car that has not started, or has finished, takes no hits
  assert.equal(S.hit(car({ started: false }), 1, 2000), false);
  assert.equal(S.hit(car({ done: true }), 1, 2000), false);
  assert.equal(S.hit(car(), 3, 2000), false, 'only sectors 1 and 2 have sensors');
});

test('a crossing that does not count drops the hits so far (the next pass starts clean)', () => {
  const c = car();
  S.hit(c, 1, 2400);
  S.hit(c, 2, 3900);
  S.lap(c, 0, 1000); // (the engine kept no lap: c.laps did not grow)
  assert.equal(c.sectorRun, null);
  assert.equal(S.hit(c, 1, 6400), true, 'the next pass takes its own hits');
});

test('the bests and the colours: purple the fastest of all, green the own best, yellow slower; only laps that count', () => {
  const a = car(),
    b = car();
  S.hit(a, 1, 2400);
  S.hit(a, 2, 3900);
  cross(a, 5200); // a: 1400 1500 1300
  S.hit(b, 1, 2300);
  S.hit(b, 2, 3900);
  cross(b, 5300); // b: 1300 1600 1400
  S.hit(a, 1, 6700);
  S.hit(a, 2, 8150);
  cross(a, 9500, true); // a too slow lap (bad): 1500 1450 1350 does not count for the bests
  assert.deepEqual(S.bestsOf(a), [1400, 1500, 1300]);
  assert.deepEqual(S.overall([a, b]), [1300, 1500, 1300]);
  assert.equal(S.kindOf(1300, 1300, 1300), 'best');
  assert.equal(S.kindOf(1400, 1400, 1300), 'pb');
  assert.equal(S.kindOf(1450, 1400, 1300), 'slow');
  assert.equal(S.kindOf(null, 1400, 1300), 'none');
  // a disqualified car and a virtual rival do not set the fastest of all
  assert.deepEqual(S.overall([a, { ...b, dq: true }]), [1400, 1500, 1300]);
  // invalid and removed laps do not count either
  const c = car();
  S.hit(c, 1, 2000);
  S.hit(c, 2, 3000);
  cross(c, 4000);
  c.invalid = [0];
  assert.deepEqual(S.bestsOf(c), [null, null, null]);
});

test('the view: the lap being driven, the sector in progress against the own best, the ideal lap', () => {
  const c = car();
  S.hit(c, 1, 2400);
  S.hit(c, 2, 3900);
  cross(c, 5200); // 1400 1500 1300, best 4200
  S.hit(c, 1, 6550); // this lap: sector 1 in 1350 (a new best), now in sector 2
  const v = S.view(c, [c], 7300);
  assert.deepEqual(
    v.now.map((x: { kind: string }) => x.kind),
    ['best', 'run', 'none']
  );
  assert.equal(v.now[0].ms, 1350);
  assert.equal(v.now[1].ms, 750);
  assert.equal(v.now[1].progress, 0.5, 'half of the best sector 2');
  assert.deepEqual(
    v.last!.map((x: { ms: number }) => x.ms),
    [1400, 1500, 1300]
  );
  assert.equal(v.ideal, 4200);
  assert.equal(v.bestLap, 4200);
  assert.equal(v.any, true);
  // a car without sensors: nothing, and the card can say so
  assert.equal(S.view(car(), [car()], 2000).any, false);
});

test('a lap taken out of the race takes its sectors with it (the engine)', () => {
  const R = E.createRace({ type: 'practice', entries: [{ lane: 0, driverId: 'd', carId: 'c', driverName: 'A', carName: 'Car' }] });
  R.start(0);
  const c = R.cars[0];
  R.cross(0, 1000);
  const first = c.laps.length;
  for (const [a, b, end] of [
    [2400, 3900, 5200],
    [6400, 7900, 9500]
  ]) {
    S.hit(c, 1, a);
    S.hit(c, 2, b);
    const before = c.laps.length,
      start = c.last;
    R.cross(0, end);
    S.lap(c, before, start);
  }
  assert.equal(c.sectors.length, c.laps.length);
  assert.deepEqual(c.sectors.slice(first), [
    [1400, 1500, 1300],
    [1200, 1500, 1600]
  ]);
  const second = c.sectors[first + 1];
  assert.equal(R.removeLap(0, first, true), true);
  assert.equal(c.sectors.length, c.laps.length);
  assert.deepEqual(c.sectors[first], second);
});

test('the sector cards: tiles in the Timing Colours, the tower in race order, a note without sensors', () => {
  const A = require('../renderer/allinone.js');
  for (const type of ['aiosectors', 'aiobestsectors', 'aiosectortower']) assert.ok(A.TYPES.has(type), type);
  const cell = (ms: number | null, kind: string, progress: number | null = null) => ({ ms, kind, progress });
  const bar = A.html('aiosectors', {
    lane: 1,
    status: 'On track',
    last: '4.318',
    lastGap: 44,
    sec: { any: true, now: [cell(1402, 'best'), cell(1515, 'pb'), cell(840, 'run', 0.62)] }
  });
  assert.match(bar, /aio-sector aio-tc-best"[^>]*><small>S1<\/small><b>1\.402/);
  assert.match(bar, /aio-tc-run" style="[^"]*;--p:62%"><small>S3<\/small><b>0\.8</);
  assert.match(bar, /aio-tc-slow"[^>]*><small>To best<\/small><b>\+0\.044</);
  assert.doesNotMatch(bar, /aio-sec-none/);
  const none = A.html('aiobestsectors', { lane: 2, status: 'On track', sec: { any: false, best: [null, null, null], ideal: null } });
  assert.match(none, /Best S1/);
  assert.match(none, /Sector times need sector sensors/);
  const tower = A.html('aiosectortower', {
    tower: true,
    any: true,
    status: 'On track',
    rows: [{ position: 1, name: 'Anna', colour: '#e5484d', cells: [cell(1300, 'best'), cell(400, 'run'), cell(null, 'none')], last: '4.192' }]
  });
  assert.match(tower, /data-aio="aiosectortower"/);
  assert.match(tower, /--aio-lane:#e5484d/);
  assert.match(tower, /aio-sec-c aio-tc-best">1\.300<\/span><span class="aio-sec-c aio-tc-run">…<\/span>/);
  assert.match(A.html('aiosectortower', { tower: true, any: true, status: 'On track', rows: [] }, { sectorlap: false }), /aio-sec-nolap/);
});

test('Timing Colours: theme colours add nothing; My colours put the four colours (and text that reads on them) on the widget', () => {
  const F = require('../renderer/frame.js');
  assert.equal(F.timingColours({}, {}), '');
  const css = F.timingColours({ appearance: { tcSource: 'custom', tcSlowColor: '#ff8a1f', tcBestColor: 'red;}' } }, {});
  assert.match(css, /--tc-slow:#ff8a1f;--tc-slow-ink:#0b0d10/);
  assert.match(css, /--tc-best:#a44bf5;--tc-best-ink:#ffffff/, 'a damaged colour falls back to the default');
  // the layout's colours, and a widget's own winning over them
  assert.match(F.timingColours({}, { widgetAppearance: { tcSource: 'custom', tcPbColor: '#00ff00' } }), /--tc-pb:#00ff00/);
  // setting them keeps a widget's original frame (as Lap Highlights do)
  assert.equal(F.timingColours({ appearance: { tcSource: 'theme' } }, {}), '');
});

test('the whole way: the virtual SlotForge Mega with sector sensors, its link, the race glue and the engine give sector times', () => {
  const M = require('../renderer/megalink.js'),
    Sim = require('../renderer/megasim.js'),
    Race = require('../renderer/megarace.js');
  let now = 0;
  const layout = M.layout(2, { sectors: true }),
    sim = Sim.createSim({ now: () => now, cars: [], layout }),
    L = M.createLink({ now: () => now });
  sim.onData((b: Uint8Array) => L.feed(b));
  L.setSender((b: Uint8Array) => sim.write(b));
  L.setConnected(true);
  sim.running = true;
  sim.start();
  const R = E.createRace({ type: 'practice', entries: [{ lane: 0, driverId: 'd', carId: 'c', driverName: 'A', carName: 'Car' }] });
  R.start(0);
  // as race.ts: crossCar keeps the lap's start and gives the lap its sectors; onSector hands each hit to the sector times
  Race.bind({
    link: L,
    cars: () => R.cars,
    crossCar: (i: number, at: number) => {
      const c = R.cars[i],
        before = c.laps.length,
        start = c.last;
      R.cross(i, at);
      S.lap(c, before, start);
    },
    actions: { red() {}, yellow() {}, call() {} },
    phase: () => 'running',
    lights: () => 0,
    flag: () => '',
    setup: { startPower: 'off' },
    onSector: (i: number, s: number, at: number) => S.hit(R.cars[i], s, at),
    keepalive: false
  });
  const pin = (role: string) => Object.keys(layout).find(p => layout[p].role === role && layout[p].arg === 1)!;
  const beam = (role: string, t: number) => {
    now = t;
    sim.tick();
    sim.press(pin(role), 0);
    sim.press(pin(role), 1);
  };
  for (const [role, t] of [
    ['finish', 1000],
    ['sector1', 2400],
    ['sector2', 3900],
    ['finish', 5200]
  ] as const)
    beam(role, t);
  const c = R.cars[0];
  assert.ok(c.laps.length >= 1, 'the finish line counted a lap');
  const s = c.sectors[c.laps.length - 1];
  assert.ok(s && s.every((x: number | null) => typeof x === 'number' && x > 0), 'all three sectors: ' + JSON.stringify(s));
  assert.equal(
    s.reduce((n: number, x: number) => n + x, 0),
    c.laps[c.laps.length - 1],
    'the three sectors add up to the lap'
  );
});
