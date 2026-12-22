// What a drag race shows (UI-SPEC WP3): the frame made from the session, the Drag widgets, the ready-made layouts, the time slips and result
// screens, and the messages to the second screens and phones. The race is the sample event of the previews: a real session, driven by the simulator.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/dragframe.js'),
  Sample = require('../renderer/dragsample.js'),
  DW = require('../renderer/dragwidgets.js'),
  W = require('../renderer/widgets.js'),
  Lay = require('../renderer/draglayouts.js'),
  Slip = require('../renderer/dragslipui.js'),
  Share = require('../renderer/liveshare.js'),
  Calls = require('../renderer/dragcalls.js');

const FT_MM = 304.8,
  MPH = 447.04; // (1 mph in mm/s)
const LANES = ['L', 'R'] as const;
const keys = (l: unknown[]) => l.map(x => String(Array.isArray(x) ? x[0] : x));

test('the frame: ET, reaction, splits, package and speed of a run fit each other', () => {
  for (const kind of ['ladder', 'bracket'] as const) {
    const f = Sample.frame('finish', '', kind);
    assert.ok(f.verdict && f.verdict.winner, kind);
    for (const l of LANES) {
      const x = f.lane[l];
      assert.equal(x.package, x.rt + x.et, 'the package is reaction + ET');
      const roles = F.splitRoles(f).map((r: { role: string }) => x.splits[r.role]);
      assert.ok(
        roles.length >= 2 && roles.every((v: number, i: number) => v > 0 && v < x.et && (!i || v > roles[i - 1])),
        'splits rise to the ET'
      );
      // the car speeds up all the way: the trap speed is above the average of the last half, and not more than half as much again
      const last = ((330 / 24) * FT_MM) / ((x.et - x.splits.s330) / 1e6);
      assert.ok(x.mmps > last && x.mmps < last * 1.5, `${x.mmps / MPH} mph against ${last / MPH} mph over the last half`);
    }
    const w = f.lane[f.verdict.winner],
      lo = f.lane[f.verdict.winner === 'L' ? 'R' : 'L'];
    if (kind === 'ladder') assert.equal(f.verdict.movUs, lo.package - w.package, 'heads-up: the margin is the difference of the packages');
  }
});

test('the frame at the moments of a run: what is known then, and no more', () => {
  const called = Sample.frame('called'),
    tree = Sample.frame('tree'),
    red = Sample.frame('red');
  assert.equal(called.verdict, null);
  assert.equal(called.lane.L.et, null);
  assert.equal(tree.state, 'tree');
  assert.equal(tree.lane.L.rt, null);
  assert.ok(red.lane.L.fouls.includes('redLight') && red.lane.L.rt < 0 && red.lane.R.win);
  assert.equal(red.verdict.movUs, null, 'the winner crossed the line second: no margin of victory');
  assert.deepEqual(JSON.parse(JSON.stringify(red)), red, 'the frame is plain data: it can be sent as JSON');
});

test('text variables, composer values and rule fields: ET in 4 decimals, reaction in 3', () => {
  const f = Sample.frame('finish'),
    v = F.laneVars(f, 'L', f.at),
    r = F.raceVars(f, f.at);
  for (const k of keys(F.LANE_VARS)) assert.ok(k in v, 'lane variable ' + k);
  for (const k of keys(F.RACE_VARS)) assert.ok(k in r, 'race variable ' + k);
  assert.match(String(v.et), /^\d\.\d{4}$/);
  assert.match(String(v.rt), /^-?\d\.\d{3}$/);
  assert.ok(Object.keys(F.values(f, 'L', f.at)).length > 10);
});

test('every Drag widget draws at every moment, in every lane, with no undefined or NaN', () => {
  assert.equal(DW.KINDS.length, 26);
  for (const kind of ['ladder', 'bracket'] as const)
    for (const m of ['called', 'staged', 'tree', 'green', 'finish', 'red', 'breakout', 'rerun']) {
      const f = Sample.frame(m, '', kind),
        S = F.shared(f, { nowUs: f.at, layout: { widgets: [] }, pics: {}, trackName: 'Clubhouse Strip' });
      for (const k of DW.KINDS)
        for (const lane of k.perLane ? [0, 1] : [null]) {
          const html = DW.content(W.newWidget(k.type, lane, 0, 0), S).html;
          assert.doesNotMatch(html, /undefined|NaN|\[object/, [k.type, m, kind].join(' '));
        }
    }
});

test('the lamps: fixed colours, the win light is white-blue, a red lane shows no green', () => {
  assert.equal(new Set(Object.values(DW.LAMP)).size >= 4, true);
  const f = Sample.frame('red'),
    S = F.shared(f, { nowUs: f.at, layout: { widgets: [] }, pics: {}, trackName: '' });
  const sb = DW.content(W.newWidget('drboard', null, 0, 0), S).html;
  assert.match(sb, /Red light/i);
  assert.equal((sb.match(/dw-sb-win dw-on|sb-win on/g) || []).length, 1, 'one win light');
});

test('the six ready-made layouts: on the page, no widget on another, only widgets a drag race can fill', () => {
  assert.deepEqual(
    Lay.LIST.map((x: { name: string }) => x.name),
    ['Practice', 'Match race', 'Bracket', 'Eliminations', 'Driver tree screen', 'Audience scoreboard']
  );
  for (const { id, name } of Lay.LIST) {
    const L = Lay.make(id),
      H = W.heightOf(L);
    for (const w of L.widgets) {
      assert.ok(W.def(w.type) && !W.def(w.type).lapOnly, `${name}: ${w.type}`);
      assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.w <= W.U + 1 && w.y + w.h <= H + 1, `${name}: ${w.type} is on the page`);
      for (const o of L.widgets)
        if (o !== w)
          assert.ok(w.x + w.w <= o.x || o.x + o.w <= w.x || w.y + w.h <= o.y || o.y + o.h <= w.y, `${name}: ${w.type} on ${o.type}`);
    }
  }
});

test('a slip: the low ET takes a run that lost by a foul, never a car that did not finish', () => {
  const x = (o: object) => ({ et: 1080000, fouls: [], ...o });
  assert.equal(Slip.counts(x({})), true);
  assert.equal(Slip.counts(x({ fouls: ['redLight'] })), true);
  assert.equal(Slip.counts(x({ fouls: ['deslot'] })), false);
  assert.equal(Slip.counts(x({ et: null })), false);
});

test('the sender: a change once, a heartbeat, the book only when it changed; the viewer asks again after a gap', () => {
  const s = Share.dragSender({ heartbeat: 1000 }),
    f = Sample.frame('staged');
  const msg = (o: object = {}) => ({
    raceId: 'r1',
    frame: f,
    phase: 'ready',
    bookVer: 1,
    book: { slips: [] },
    rows: [],
    show: { view: '' },
    over: false,
    canUndo: false,
    notice: '',
    acks: [],
    ...o
  });
  const a = s.pack(msg(), 0);
  assert.ok(a.book && a.seq === 1 && Array.isArray(a.cars));
  assert.equal(s.pack(msg(), 500), null, 'nothing changed');
  const b = s.pack(msg({ phase: 'running' }), 600);
  assert.ok(b && !('book' in b));
  assert.ok(s.pack(msg({ phase: 'running' }), 1700), 'the heartbeat');
  const c = s.pack(msg({ bookVer: 2, book: { slips: [1] } }), 1800);
  assert.deepEqual(c.book.slips, [1]);
  const one = Share.applyDynamic(null, a),
    two = Share.applyDynamic(one.state, b);
  assert.ok(one.ok && two.ok && two.state.book === one.state.book && two.state.phase === 'running');
  assert.equal(Share.applyDynamic(two.state, a).stale, true, 'an older message changes nothing');
  assert.equal(Share.applyDynamic(null, b).ok, false, 'without its book it does not fit');
  const { book: _b, ...lost } = c;
  assert.equal(Share.applyDynamic(two.state, lost).ok, false, 'the message with the new book was missed');
});

test('ambient sounds of a judged run', () => {
  const v = (o: object) => ({ winner: 'L', rerun: false, perLane: { L: { fouls: [] }, R: { fouls: [] } }, ...o });
  assert.deepEqual(Calls.verdictAmbients(null), []);
  assert.deepEqual(Calls.verdictAmbients(v({})), ['finished', 'winner']);
  assert.deepEqual(Calls.verdictAmbients(v({ perLane: { L: { fouls: [] }, R: { fouls: ['redLight'] } } })), [
    'finished',
    'penalty',
    'winner'
  ]);
  assert.ok(!Calls.verdictAmbients(v({ winner: null, rerun: true })).includes('winner'));
});
export type {};
