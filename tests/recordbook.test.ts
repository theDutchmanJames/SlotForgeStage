'use strict';
// 2.4.0: Results and Records as a Record Book (renderer/recordbook.js, database/recordbookview.js, SlotForgeRestyle.md "Record Book"): track records as cards
// with their history, the races by month with filters, a driver's history, a result corrected after it was saved (also in SQLite), the list as CSV.
const test = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/recordbook.js');
const { code, has } = require('./source.cjs');

/** A time in the history of a track record (RecordBook.history). */
interface RecBookTestRecordTime { time: number; name: string }
/** A kind of session and how many there are (RecordBook.kinds). */
interface RecBookTestKind { id: string; n: number }
/** The sessions of one month (RecordBook.months). */
interface RecBookTestMonth { label: string; sessions: SF.Session[] }
/** A track record a driver holds (RecordBook.profile held). */
interface RecBookTestHeld { trackId: string }
/** A car a driver raced, with the counts (RecordBook.profile cars). */
interface RecBookTestCar { carId: string; races: number; wins: number; podiums: number }
/** A track a driver raced on (RecordBook.profile tracks). */
interface RecBookTestTrack { trackId: string }
/** A driver a driver raced against (RecordBook.profile rivals). */
interface RecBookTestRival { driverId: string }
const S = (id: string, date: string, type: string, trackId: string, rows: SF.Standing[], o: Record<string, unknown> = {}) => ({
  id,
  date,
  sessionType: type,
  trackId,
  trackName: trackId === 't1' ? 'Club Oval' : 'Garage Ring',
  setupName: o.name || 'Club night',
  standings: rows,
  ...o
});
const row = (pos: number, driverId: string, best: number, o: Partial<SF.Standing> = {}) => ({
  pos,
  driverId,
  driverName: ({ a: 'Anna', b: 'Bjorn', c: 'Chris' } as Record<string, string>)[driverId],
  carId: 'c' + driverId,
  carName: 'Car ' + driverId,
  laps: 20,
  total: 100000 + pos * 1000,
  best,
  ...o
});
const sessions = [
  S('s1', '2026-09-01T19:00:00Z', 'race', 't1', [row(1, 'a', 5200), row(2, 'b', 5300)]),
  S('s2', '2026-10-01T19:00:00Z', 'practice', 't1', [row(1, 'b', 5100), row(2, 'a', 5150)]),
  S('s3', '2026-11-10T19:00:00Z', 'race', 't1', [row(1, 'b', 5050), row(2, 'a', 4990), row(3, 'c', 5500)], {
    champ: { id: 'ch1', round: 5 }
  }),
  S('s4', '2026-11-12T19:00:00Z', 'heats', 't2', [row(1, 'c', 6000), row(2, 'a', 6100)]),
  { id: 'tok', date: '2026-11-13T10:00:00Z', sessionType: 'tokens', standings: [] }
];

test('the history of a track record: each time it was beaten, a lap taken out of the records left out, the record of now at the end', () => {
  const h = R.history(sessions, 't1', { time: 5050, driverId: 'b', driverName: 'Bjorn', date: '2026-11-10T19:00:00Z', sessionId: 's3' });
  assert.deepEqual(
    h.map((x: RecBookTestRecordTime) => [x.time, x.name]),
    [
      [5200, 'Anna'],
      [5100, 'Bjorn'],
      [5050, 'Bjorn']
    ],
    "Anna's 4.990 was taken out of the records, so it is not in the history"
  );
  const card = R.recordCard(
    { track: { id: 't1', name: 'Club Oval', lanes: 4 }, races: 3, history: h },
    { now: '2026-11-11T19:00:00Z', trackSvg: () => '<svg></svg>', helmet: () => '' }
  );
  assert.match(card, /^<article class="rb-rec" data-rec="t1"/);
  assert.match(card, /<span class="rb-new">New<\/span>/);
  assert.match(card, /<div class="rb-time">5\.050<\/div>/);
  assert.match(card, /Beaten 2×/);
  assert.match(card, /data-rec-more="t1" aria-haspopup="menu"/);
  assert.doesNotMatch(card, /danger|Remove/);
});

test('the filters: track, driver, kind, period and search; the kinds with counts; the months; a row', () => {
  const now = '2026-11-20T12:00:00Z';
  assert.deepEqual(
    R.filter(sessions, {}, now).map((s: SF.Session) => s.id),
    ['s4', 's3', 's2', 's1'],
    'newest first, no token stints'
  );
  assert.deepEqual(
    R.filter(sessions, { track: 't1', driver: 'c' }, now).map((s: SF.Session) => s.id),
    ['s3']
  );
  assert.deepEqual(
    R.filter(sessions, { kind: 'champ' }, now).map((s: SF.Session) => s.id),
    ['s3']
  );
  assert.deepEqual(
    R.filter(sessions, { period: 'month' }, now).map((s: SF.Session) => s.id),
    ['s4', 's3']
  );
  assert.deepEqual(
    R.filter(sessions, { q: 'chris' }, now).map((s: SF.Session) => s.id),
    ['s4', 's3'],
    'a driver name finds their races'
  );
  assert.deepEqual(
    R.kinds(R.filter(sessions, {}, now)).map((k: RecBookTestKind) => k.id + ':' + k.n),
    ['all:4', 'race:2', 'heats:1', 'practice:1', 'champ:1']
  );
  assert.deepEqual(
    R.months(R.filter(sessions, {}, now)).map((g: RecBookTestMonth) => g.label + ':' + g.sessions.length),
    ['November 2026:2', 'October 2026:1', 'September 2026:1']
  );
  const r = R.rowHtml(sessions[2], { champName: () => 'Winter Cup' });
  assert.match(r, /^<button type="button" class="rb-row" data-open-race="s3">/);
  assert.match(r, /<span class="rb-tag ch">Winter Cup · R5<\/span>/);
  assert.match(r, /<span class="rb-pos p1">1<\/span><b>Bjorn<\/b><\/span><small>Anna · Chris<\/small>/);
  assert.match(r, /<span class="rb-best">4\.990/);
  assert.match(R.rowHtml(sessions[1]), /<b>Bjorn<\/b><\/span><small>fastest<\/small>/, 'practice: the fastest, not a winner');
});

test("a driver's history: races, wins, podiums, best lap, form, the places as a line; the list and the driver as CSV", () => {
  const d = R.driver(sessions, 'a');
  assert.deepEqual([d.races, d.wins, d.podiums, d.best, d.last], [4, 1, 3, 4990, '2026-11-12T19:00:00Z']);
  assert.deepEqual(d.form, [2, 2, 1], 'races and heats only, newest first');
  const line = R.formLine([2, 1, 3]);
  assert.equal(line.points.length, 3);
  assert.equal(line.points[0].pos, 3, 'oldest on the left');
  const csv = R.csv(R.filter(sessions, {}, '2026-11-20T12:00:00Z'));
  assert.match(csv, /^Date,Session,Kind,Track,Championship round,Winner,Second,Third,Best lap,Best lap by\r\n/);
  assert.match(csv, /2026-11-10 19:00,Club night,Race,Club Oval,5,Bjorn,Anna,Chris,4\.990,Anna\r\n/);
  assert.match(R.driverCsv(d, 'Anna'), /2026-11-12 19:00,Club night,Heats,Garage Ring,2,20,6\.100,/);
});

test('correct a saved result: time added, laps taken, a car out; the new order; what is saved and what the report says', () => {
  const s = sessions[2];
  assert.equal(R.canCorrect(s), true);
  assert.equal(R.canCorrect(sessions[3]), false, 'heats take their order from the heats');
  assert.equal(R.canCorrect({ ...s, resultBy: 'points' }), false);
  const time = R.correct(s.standings, { 0: { ms: 1500 } });
  assert.deepEqual(
    time.map((x: SF.Standing) => [x.driverId, x.pos, x.wasPos]),
    [
      ['a', 1, 2],
      ['b', 2, 1],
      ['c', 3, 3]
    ]
  );
  assert.equal(time.find((x: SF.Standing) => x.driverId === 'b').adjMs, 1500);
  const laps = R.correct(s.standings, { 0: { laps: 2 } });
  assert.deepEqual([laps[2].driverId, laps[2].laps, laps[2].adjLaps], ['b', 18, -2]);
  const out = R.correct(s.standings, { 1: { dq: true } });
  assert.deepEqual(
    out.map((x: SF.Standing) => x.driverId + (x.dq ? ' out' : '')),
    ['b', 'c', 'a out']
  );
  const c = R.correction(s, { 0: { ms: 1500 } }, 'Jump start', '2026-11-20T10:00:00Z');
  assert.deepEqual(
    c.standings.map((x: SF.Standing) => [x.driverId, x.pos, 'wasPos' in x]),
    [
      ['a', 1, false],
      ['b', 2, false],
      ['c', 3, false]
    ]
  );
  assert.deepEqual(c.entry, {
    date: '2026-11-20T10:00:00Z',
    reason: 'Jump start',
    changes: [
      { driverId: 'a', name: 'Anna', from: 2, to: 1 },
      { driverId: 'b', name: 'Bjorn', from: 1, to: 2, ms: 1500 }
    ]
  });
  assert.equal(R.correctionText({ correction: [c.entry] }), 'Corrected on 20 Nov: Jump start (Anna 2 → 1, Bjorn 1 → 2).');
});

test('the page: the Record Book for Racing Records, a race opened in place, Correct the result, and the backends that save it', () => {
  const res = code('renderer/database/results.js'),
    view = code('renderer/database/recordbookview.js'),
    html = code('renderer/index.html');
  assert(
    has(
      res,
      "if (pool === 'racing' && api.historyPage && typeof RecordBook !== 'undefined' && typeof renderRecordBook === 'function') return renderRecordBook(body);"
    )
  );
  assert(has(res, 'if (supplied && supplied.only) box.innerHTML = sessionCards;'), 'a race opened from the book shows only its report');
  assert(has(res, 'data-correct=') && has(res, 'return rbCorrect(corr.dataset.correct, reload);'));
  assert(has(res, 'RecordBook.correctionText(s)'), 'the report says it was corrected');
  assert(
    has(view, "await api.update('laps', lapId, isTrack ? { noTrackRecord: true } : { noPersonalBest: true });"),
    'take a lap out of the records, from a menu'
  );
  assert(has(view, "rbSaveCsv(RecordBook.csv(list), 'SlotForge results.csv')"));
  assert(
    html.indexOf('recordbook.js') < html.indexOf('database/results.js') &&
      html.indexOf('database/recordbookview.js') > html.indexOf('database/results.js')
  );
  assert(has(code('sqlite-records.js'), 'function correctResult(s, { sessionId, standings, correction, expectedRevision }) {'));
  assert(has(code('sqlite-app-repository.js'), "await this.commands.execute(commandId, 'correctResult', {"));
  assert(
    has(
      code('sqlite-editor-save.js'),
      "command('correctResult', { sessionId: id, standings: value.standings, correction: value.correction || [], expectedRevision });"
    )
  );
});

test("(2.5.4) a driver's page: shares, average place, laps and distance, first win, winning run, and by car, by track and by rival", () => {
  const ss = [
    S('p1', '2026-03-01T20:00:00Z', 'race', 't1', [row(1, 'a', 6500, { lane: 0 }), row(2, 'b', 6600, { lane: 1 })]),
    S('p2', '2026-03-08T20:00:00Z', 'race', 't1', [row(1, 'a', 6450, { lane: 1 }), row(2, 'b', 6550, { lane: 0 })]),
    S('p3', '2026-03-15T20:00:00Z', 'race', 't2', [row(1, 'b', 7000), row(2, 'a', 7100, { carId: 'cx', lane: 0 }), row(3, 'c', 7200)]),
    S('p4', '2026-03-22T20:00:00Z', 'practice', 't2', [row(1, 'a', 6900, { carId: 'cx', laps: 30 })]),
    S('p5', '2026-03-29T20:00:00Z', 'race', 't1', [row(1, 'a', 6480), row(2, 'c', 6700, { dq: true })])
  ];
  const records = [
    { trackId: 't1', driverId: 'a', carId: 'ca', time: 6450 },
    { trackId: 't2', driverId: 'b', carId: 'cb', time: 6800 }
  ];
  const personal = [{ trackId: 't2', driverId: 'a', carId: 'cx', time: 6900, id: 'pb2' }];
  const p = R.profile(ss, 'a', { records, personal, lenOf: (t: string, lane: number | null) => (t === 't1' ? (lane === null ? 10.5 : 10 + lane) : null) });
  assert.equal(p.races, 5);
  assert.equal(p.racing, 4);
  assert.equal(p.wins, 3);
  assert.equal(p.winShare, 0.75);
  assert.equal(p.avgPlace, 1.25);
  assert.equal(p.laps, 20 * 4 + 30);
  assert.equal(p.metres, 20 * 10 + 20 * 11 + 20 * 10.5, 'the length of the lane, else of the track; a track without a length is left out');
  assert.equal(p.first.s.id, 'p1');
  assert.equal(p.firstWin.s.id, 'p1');
  assert.equal(p.streak, 2, 'won p1 and p2, second in p3, won p5');
  assert.deepEqual(p.held.map((l: RecBookTestHeld) => l.trackId), ['t1']);
  assert.equal(p.trackCount, 2);
  assert.deepEqual(p.cars.map((c: RecBookTestCar) => [c.carId, c.races, c.wins, c.podiums]), [['ca', 3, 3, 3], ['cx', 2, 0, 1]]);
  assert.equal(p.mostWins, 3);
  const ca = p.cars[0];
  assert.equal(ca.first, '2026-03-01T20:00:00Z');
  assert.equal(ca.last, '2026-03-29T20:00:00Z');
  assert.deepEqual(ca.tracks, [{ trackId: 't1', best: 6450, races: 3, record: true }]);
  const t1 = p.tracks.find((t: RecBookTestTrack) => t.trackId === 't1'),
    t2 = p.tracks.find((t: RecBookTestTrack) => t.trackId === 't2');
  assert.equal(t1.holds, true);
  assert.equal(t1.gap, null);
  assert.equal(t2.best, 6900, 'the personal best of the records counts, not only the races');
  assert.equal(t2.carId, 'cx');
  assert.equal(t2.gap, 100);
  assert.equal(t2.avg, 2);
  const b = p.rivals.find((r: RecBookTestRival) => r.driverId === 'b'),
    c = p.rivals.find((r: RecBookTestRival) => r.driverId === 'c');
  assert.deepEqual([b.races, b.ahead], [3, 2]);
  assert.deepEqual([c.races, c.ahead], [1, 1], 'a disqualified rival is left out');
  const none = R.profile(ss, 'zz');
  assert.equal(none.races, 0);
  assert.equal(none.avgPlace, null);
  assert.equal(none.first, null);
  assert.deepEqual(none.cars, []);
});

test("(2.5.4) the driver's page: in place of the window, its tabs, a race opened from it goes back to it, Open in Drivers, car photos", () => {
  const v = code('renderer/database/recordbookview.js');
  assert.ok(!v.includes('function rbDriverWindow'), 'the window is gone');
  assert.ok(has(v, 'function rbDriverPage(box, id, o)'));
  assert.ok(has(v, "if (o.driver) return openDriver(o.driver);"), 'a personal best taken out reads the book again and opens the page');
  for (const t of ["['overview', 'Overview', '']", "['cars', 'Cars', p.cars.length]", "['tracks', 'Tracks', p.tracks.length]", "['rivals', 'Head to head', p.rivals.length]", "['races', 'Every race', p.races]"])
    assert.ok(has(v, t), t);
  assert.ok(has(v, 'async function rbOpenRace(box, id, back)'));
  assert.ok(has(v, "(back ? back() : renderRecordBook(box))"), 'Back from a race opened on the page goes to the page');
  assert.ok(has(v, 'if (!b || !box.contains(b)) return;'), 'the click that drew the page does not also press its buttons');
  assert.ok(has(v, "state.focusDriver = id;"));
  assert.ok(has(code('renderer/database/manager.js'), "if (e === 'drivers' && state.focusDriver) {"));
  assert.ok(has(v, "api.cataloguePicture('slotcars', id, revision)"));
  assert.ok(v.includes(String.raw`!/^data:image\//i.test(pic)`), 'only a picture in the file itself goes into the page');
  const css = code('renderer/styles.css');
  assert.ok(has(css, "html[data-header-brand-ink='dark'] .dv-hero{"), 'the hero is light in a light theme');
  assert.match(R.driverCsv(R.driver([S('q1', '2026-11-12T19:00:00Z', 'race', 't1', [row(1, 'a', 6100, { lane: 2 })])], 'a'), 'Anna'), /,6\.100,,Car a,3\r\n$/);
});

test('(2.5.4 review) the lane is saved with a result; a personal best without a race here keeps its track; no gap below the record', () => {
  assert.ok(has(code('renderer/race.js'), '...(!solo && Number.isInteger(x.car.lane) && x.car.lane >= 0 ? { lane: x.car.lane } : {}),'));
  assert.ok(has(code('shared-library-results.js'), '...(Number.isInteger(lane) && lane >= 0 ? { lane } : {}),'));
  const ss = [S('k1', '2026-03-01T20:00:00Z', 'race', 't1', [row(1, 'a', 6500)])];
  const p = R.profile(ss, 'a', {
    records: [{ trackId: 't1', driverId: 'b', carId: 'cb', time: 6600 }],
    personal: [
      { trackId: 't1', driverId: 'a', carId: 'ca', time: 6500, id: 'x1' },
      { trackId: 't9', driverId: 'a', carId: 'ca', time: 5000, id: 'x2', readOnly: true }
    ]
  });
  const t1 = p.tracks.find((t: RecBookTestTrack) => t.trackId === 't1'),
    t9 = p.tracks.find((t: RecBookTestTrack) => t.trackId === 't9');
  assert.equal(t1.gap, null, 'faster than a record it is not (taken out of the records only): no gap of -0.100');
  assert.equal(t1.holds, false);
  assert.ok(t9 && t9.races === 0 && t9.best === 5000 && t9.pb.readOnly, 'a personal best from another source still shows its track');
  assert.ok(has(code('renderer/database/recordbookview.js'), 'const run = ++subRun;'), 'a second driver clicked while one opens wins');
});

test('(2.5.4) Personal bests has a heading as Track records has: the title, a line beside it, the cards of both on one line', () => {
  const v = code('renderer/database/recordbookview.js'),
    css = code('renderer/styles.css');
  assert.ok(has(v, `<div class="rb-h rb-th"><h3>Personal bests</h3><span>The fastest drivers on \${esc(topTrack.track.name || 'this track')}</span></div>`));
  assert.ok(has(v, '<div class="rb-top side" style="--n:${shownRecs.length}">${recHead}${topsHead}${asOf}${recsHtml}${topsRow}</div>'), 'side by side: both headings in one row of a grid');
  assert.ok(!v.includes('rb-tops-h') && !css.includes('.rb-tops-h'), 'the small grey label is gone');
  assert.ok(has(css, "grid-template-areas:'rh th as' 'rc tc tc'"), 'the headings and Refresh in one row, the cards under them');
  assert.ok(has(css, "@container (max-width:900px){html .rb-top.side{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'rh as' 'rc rc' 'th th' 'tc tc'}"), 'narrow: Refresh stays at the top');
});
