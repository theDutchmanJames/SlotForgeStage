'use strict';
// The pages of SlotForge Stage: the figures and rules behind Home, the strip wizard, Beam Check, the calculators, the series table, the Record Book,
// head to head and the tyre sets. The screens themselves are looked at in Electron.
const test = require('node:test'),
  assert = require('node:assert/strict');
const Home = require('../renderer/draghome.js'),
  Strip = require('../renderer/strippage.js'),
  Calc = require('../renderer/calculationsui.js'),
  Sys = require('../renderer/dragsystems.js'),
  Cards = require('../renderer/dragcards.js'),
  Book = require('../renderer/recordpage.js'),
  Stats = require('../renderer/statspage.js'),
  D = require('../renderer/dragdata.js'),
  S = require('../renderer/drag/strip.js'),
  Profile = require('../renderer/drag/profile.js');
let n = 0;
const pass = (o: Record<string, unknown>) => ({
  id: 'p' + ++n,
  kind: 'pass',
  runId: 'r' + n,
  eventId: 'e1',
  sessionId: 's1',
  laneId: 'L',
  lane: 1,
  driverId: 'a',
  carId: 'c1',
  classId: 'k',
  trackId: 't',
  etUs: 1100000,
  rtUs: 50000,
  speedMmps: 17000,
  fouls: [],
  result: 'win',
  reason: 'faster',
  date: `2026-12-22T20:00:${String(n % 60).padStart(2, '0')}.000Z`,
  ...o
});
const data = (o: Record<string, unknown> = {}) => ({
  strips: [{ id: 't', name: 'Clubhouse Strip', scale: '1:24' }],
  racers: [
    { id: 'a', name: 'Anna' },
    { id: 'b', name: 'Bob' }
  ],
  cars: [
    { id: 'c1', model: 'Camaro', weight: 90, raceClass: 'k' },
    { id: 'c2', model: 'Vega', weight: 120, raceClass: 'k' }
  ],
  classes: [{ id: 'k', name: 'Pro Stock', minWeight: 100 }],
  profiles: [],
  events: [],
  passes: [],
  setups: [],
  tyresystems: [],
  trackweather: [],
  series: [],
  ...o
});

test('Home: what stops a start and what is only good to know', () => {
  const base = {
    setup: { id: 's', sessionType: 'ladder', track: 't' },
    strip: { id: 't', scale: '1:24' },
    d: data(),
    profile: Profile.ready('racehaven'),
    conditions: null
  };
  const texts = (x: { text: string }[]) => x.map(q => q.text).join(' | ');
  assert.match(texts(Home.check({ ...base, setup: null, rows: [] }).bad), /Choose a race setup/);
  assert.match(texts(Home.check({ ...base, rows: [{ driverId: 'a', carId: 'c1' }] }).bad), /at least two cars/);
  assert.match(
    texts(
      Home.check({
        ...base,
        rows: [
          { driverId: 'a', carId: 'c1' },
          { driverId: 'b', carId: '' }
        ]
      }).bad
    ),
    /Bob has no car/
  );
  assert.match(
    texts(
      Home.check({
        ...base,
        rows: [
          { driverId: 'a', carId: 'c1' },
          { driverId: 'b', carId: 'c1' }
        ]
      }).bad
    ),
    /entered twice/
  );
  const good = Home.check({
    ...base,
    rows: [
      { driverId: 'a', carId: 'c1' },
      { driverId: 'b', carId: 'c2' }
    ]
  });
  assert.equal(good.bad.length, 0, texts(good.bad));
  // pairs need two lanes; practice does not
  const one = {
    ...base,
    strip: { id: 't', scale: '1:24', lanes: 1 },
    rows: [
      { driverId: 'a', carId: 'c1' },
      { driverId: 'b', carId: 'c2' }
    ]
  };
  assert.match(texts(Home.check(one).bad), /two lanes/);
  assert.doesNotMatch(texts(Home.check({ ...one, setup: { id: 's', sessionType: 'testTune', track: 't' } }).bad), /two lanes/);
  assert.match(texts(good.know), /Camaro/, 'a car under the minimum weight is a warning, not a stop');
});

test('Home: the cards that were saved are cleaned; a rain delay is the same all through its minutes and never without a chance', () => {
  const list = Home.cardsOf([{ k: 'weather', w: 2 }, { k: 'weather', w: 1 }, { k: 'nope' }, { k: 'tyres', w: 9 }]);
  assert.deepEqual(
    list.map((x: { k: string }) => x.k),
    ['weather', 'tyres']
  );
  assert.equal(list[0].w, 2);
  assert.ok(
    Home.cardsOf(null).some((x: { k: string }) => x.k === 'weather') && Home.cardsOf(null).some((x: { k: string }) => x.k === 'tyres')
  );
  const now = new Date(2026, 11, 22, 20, 30);
  assert.equal(Home.rainAt({ id: 'x', rainChance: 0, rainMin: 15 }, now), null);
  let hits = 0;
  for (let m = 0; m < 24 * 60; m += 5) {
    const at = new Date(2026, 11, 22, 0, m),
      r = Home.rainAt({ id: 'x', rainChance: 100, rainMin: 20 }, at);
    if (!r) continue;
    hits++;
    assert.ok(+r.until > +at && +r.until - +at <= 20 * 60000);
  }
  assert.ok(hits > 20, 'a chance of 100 % rains every hour');
});

test('the strip wizard: what is typed is what is stored, per lane, and the beams follow the scale', () => {
  const v = Strip.valuesOf({});
  assert.equal(v.timedFt, '660');
  const rec = Strip.recordOf({ ...v, name: ' Club ', 'L:finish': '8380', 'R:finish': '8391', roomM: '14.5' });
  assert.equal(rec.name, 'Club');
  assert.equal(rec.posFinish, 8380);
  assert.equal(rec.rightBeams.finish, 8391);
  assert.equal(rec.roomMm, 14500);
  const strip = D.stripOf(rec);
  assert.equal(S.posOf(strip, 'L', 'finish'), 8380);
  assert.equal(S.posOf(strip, 'R', 'finish'), 8391);
  const again = Strip.recordOf(Strip.valuesOf(rec));
  assert.deepEqual(again.rightBeams, rec.rightBeams, 'opened and saved again: the same strip');
  assert.equal(again.posFinish, 8380);
  assert.equal(again.stagingMm, rec.stagingMm);
  for (const [scale, m] of [
    ['1:24', 8.382],
    ['1:32', 6.2865],
    ['HO', 3.143]
  ] as [string, number][])
    assert.ok(Math.abs(S.posOf(D.stripOf(Strip.recordOf({ ...v, name: 'x', scale })), 'L', 'finish') / 1000 - m) < 0.002, scale);
});

test('Beam Check: a good roll, two beams swapped, a dead beam and a beam in the other lane', () => {
  const roll = (order: [string, string][]) => {
    const r = Strip.createRoll(D.stripOf({ scale: '1:24' }), 'L');
    order.forEach(([lane, role], i) => Strip.hit(r, lane, role, 1000000 + i * 400000));
    return Strip.judge(r);
  };
  const all = ['prestage', 'stage', 's60', 's330', 'trapIn', 'finish'].map((r): [string, string] => ['L', r]);
  assert.deepEqual(roll(all), []);
  const swap = all.slice();
  [swap[2], swap[3]] = [swap[3], swap[2]];
  assert.equal(roll(swap)[0].kind, 'swap');
  assert.deepEqual(roll(all.filter(x => x[1] !== 's330')), [{ kind: 'dead', role: 's330' }]);
  assert.deepEqual(roll(all.map((x): [string, string] => (x[1] === 's330' ? ['R', x[1]] : x))), [{ kind: 'lanes', role: 's330' }]);
});

test('the calculators: speeds, dial-in and margin agree with each other', () => {
  const s = Calc.speedOf({ scale: 24, ft: 660, et: 1.1, trapFt: 66, trap: 0.0489 });
  assert.equal(Math.round(s.mm), 8382);
  assert.ok(Math.abs(s.avg.realMph - 8.382 / 1.1 / 0.44704) < 0.01);
  assert.ok(Math.abs(s.trap.scaleMph - s.trap.realMph * 24) < 0.5, 'scale speed is the real speed times the scale');
  const d = Calc.dialFrom([1.1, 1.102, 1.104, 1.5, 1.106]);
  assert.equal(d.left, 1, 'the bad pass is left out');
  assert.equal(d.dial, 1.103);
  // a holeshot: the slower ET wins on the better light
  const h = Calc.margin(
    { rt: 0.02, et: 1.11, dial: null, mph: 38 },
    { rt: 0.06, et: 1.08, dial: null, mph: 39 },
    { scale: 24, breakout: false }
  );
  assert.equal(h.win, 'L');
  assert.equal(h.gap, 10000);
  // bracket: the slower car leaves first by the difference of the dial-ins; under the dial-in loses
  const b = Calc.margin(
    { rt: 0.05, et: 1.195, dial: 1.2, mph: 34 },
    { rt: 0.05, et: 1.102, dial: 1.1, mph: 38 },
    { scale: 24, breakout: true }
  );
  assert.equal(b.win, 'R', 'left broke out by 0.005');
  assert.equal(
    Calc.margin({ rt: -0.01, et: 1.0, dial: null, mph: null }, { rt: 0.2, et: 1.3, dial: null, mph: null }, { scale: 24, breakout: false })
      .win,
    'R',
    'a red light loses'
  );
});

test('the series table: the best so many events count, a tie goes to the wins, equal is an equal place', () => {
  const r = (scores: Record<string, number>, winner: string) => ({
    scores: Object.fromEntries(Object.entries(scores).map(([k, t]) => [k, { total: t }])),
    winner
  });
  const rounds = [r({ a: 90, b: 50 }, 'a'), r({ a: 30, b: 90 }, 'b'), r({ a: 60, b: 40, c: 90 }, 'c')];
  const all = Sys.table(rounds);
  assert.deepEqual(
    all.map((x: { id: string; total: number }) => [x.id, x.total]),
    [
      ['a', 180],
      ['b', 180],
      ['c', 90]
    ]
  );
  assert.deepEqual(
    all.map((x: { place: number }) => x.place),
    [1, 1, 3]
  );
  const best2 = Sys.table(rounds, 2);
  assert.deepEqual(
    best2.map((x: { id: string; total: number }) => [x.id, x.total]),
    [
      ['a', 150],
      ['b', 140],
      ['c', 90]
    ]
  );
  assert.deepEqual(best2[0].dropped, [false, true, false]);
});

test('the Record Book: a record waits until the same car backs it up within 2 % at the same event', () => {
  const one = Book.books(data({ passes: [pass({ etUs: 1080000 }), pass({ etUs: 1110000 })] }))[0];
  assert.equal(one.et.now.value, 1110000, '1.0800 has no backup, but it backs up the 1.1100');
  assert.equal(one.et.pending.value, 1080000);
  assert.equal(one.et.pending.needs, 1101600);
  const two = Book.books(data({ passes: [pass({ etUs: 1080000 }), pass({ etUs: 1101000 })] }))[0];
  assert.equal(two.et.now.value, 1080000);
  const other = Book.books(data({ passes: [pass({ etUs: 1080000 }), pass({ etUs: 1081000, eventId: 'e2' })] }))[0];
  assert.equal(other.et.now, null, 'a backup from another event does not count');
});

test('head to head, and the tyre sets by their passes', () => {
  const pair = (w: 'L' | 'R', reason = 'faster', rerun = false) => {
    const runId = 'x' + ++n;
    return [
      pass({ runId, driverId: 'a', result: rerun ? 'rerun' : w === 'L' ? 'win' : 'loss', reason, rerun }),
      pass({ runId, driverId: 'b', carId: 'c2', laneId: 'R', lane: 2, result: rerun ? 'rerun' : w === 'R' ? 'win' : 'loss', reason, rerun })
    ];
  };
  const list = [...pair('L', 'holeshot'), ...pair('R'), ...pair('L'), ...pair('L', 'faster', true)];
  const rows = Stats.versus(
    list.filter(p => p.driverId === 'a'),
    list,
    'a'
  );
  assert.deepEqual([rows[0].key, rows[0].met, rows[0].won, rows[0].hole], ['b', 3, 2, 1], 'the rerun is not a meeting');
  const car = {
    id: 'c1',
    tyreSets: [
      { id: 's1', name: 'Set A', compound: 'Soft' },
      { id: 's2', name: 'Set B', compound: 'Hard', mounted: '2026-12-20' }
    ],
    tyreSetId: 's2'
  };
  const sets = Cards.tyreRows(car, [pass({ tyreSetId: 's1' }), pass({ tyreSetId: 's2' }), pass({ tyreSetId: 's2' })], null);
  assert.deepEqual(
    sets.map((x: { id: string }) => x.id),
    ['s1', 's2']
  );
  assert.equal(sets.filter((x: { on: boolean }) => x.on).length, 1);
});

test('the points of a finished event for the result screens: the same as the series table, a racer with two cars once', () => {
  const g = globalThis as any; // any: the page's globals
  g.EventPages = require('../renderer/eventpages.js');
  const E = require('../renderer/drag/event.js');
  const make = (id: string, date: string, winner: 'a' | 'b') => {
    let ladder = E.createLadder(['e1', 'e2', 'e3'], { laneChoice: 'betterLastEt', byeRun: 'free', passBye: 'keepsLaneChoice' });
    const who: Record<string, string> = { e1: 'a', e2: 'b', e3: 'a' };
    for (let p = E.nextPairs(ladder)[0]; p; p = E.nextPairs(ladder)[0]) {
      const lanes = E.lanesFor(ladder, p.id);
      ladder = E.record(ladder, p.id, { winner: who[lanes.L] === winner ? 'L' : 'R', reason: 'faster', rerun: false }, lanes);
    }
    const order = E.standings(ladder);
    return {
      id,
      name: id,
      date,
      status: 'done',
      stripId: 't',
      profile: Profile.ready('racehaven'),
      seriesId: 'w',
      ladder,
      entries: Object.keys(who).map(k => ({ id: k, driverId: who[k] })),
      results: order.map((x: { entryId: string; place: number }) => ({ entryId: x.entryId, pos: x.place }))
    };
  };
  const d = data({ events: [make('n1', '2026-12-01', 'a'), make('n2', '2026-12-08', 'b')], series: [{ id: 'w', name: 'Winter Cup' }] });
  const pts = Sys.afterEvent(d, 'n2'),
    rows = Sys.table(Sys.roundsOf(d, d.series[0]));
  const shown = Object.entries(pts as Record<string, { points: number; place: number; total: number; series: string }>);
  assert.equal(shown.length, 2, 'two racers, three cars');
  for (const [entry, p] of shown) {
    const r = rows.find((x: { id: string }) => x.id === (entry === 'e2' ? 'b' : 'a'));
    assert.deepEqual([p.series, p.total, p.place, p.points], ['Winter Cup', r.total, r.place, r.points[1]]);
  }
  assert.equal(Sys.afterEvent({ ...d, events: [{ ...(d.events[1] as object), status: 'open' }] }, 'n2'), null, 'not finished: no points');
  assert.equal(Sys.afterEvent({ ...d, series: [] }, 'n2').e2.series, undefined, 'without a series only the points of the evening');
});
