// SlotForge Stage drag engine: the judge (renderer/drag/judge.ts), a pure function of the run data, the profile and the dial-ins.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const J = require('../renderer/drag/judge.js');
const P = require('../renderer/drag/profile.js');

// a lane that ran cleanly: green at 1.0 s, leave green + rt, finish leave + et
function lane(o: Record<string, unknown> = {}) {
  const rt = (o.rt as number) ?? 50000,
    et = (o.et as number) ?? 1100000,
    green = (o.green as number) ?? 1000000;
  const leave = green + rt;
  return {
    entry: { id: (o.id as string) || 'x', dialUs: o.dialUs ?? null },
    prestaged: true,
    staged: true,
    stagedAtTree: true,
    deep: false,
    green,
    greenFrom: 'computed',
    leave,
    leaveFrom: 'stage',
    rt,
    red: rt < 0,
    beams: { finish: leave + et },
    splits: {},
    et,
    finishAt: o.noFinish ? null : leave + et,
    speed: { mmps: 11000, mps: 11, realMph: 24.6, realKmh: 39.6, scaleMph: 590, scaleKmh: 950 },
    deslot: false,
    deslotAt: null,
    deslotWhy: null,
    deslotAfterFinish: false,
    dq: false,
    dqWhy: null,
    noShow: false,
    noStart: false,
    warnings: [],
    problems: [],
    ...o
  };
}
const data = (L: unknown, R: unknown) => ({
  id: 'r',
  profileId: 'p',
  stripId: 's',
  treeStart: 0,
  schedule: null,
  lanes: { L, R },
  events: [],
  aborted: false,
  abortWhy: null
});
const judge = (L: unknown, R: unknown, profile: Record<string, unknown> = {}, opts: Record<string, unknown> = {}) =>
  J.judge(data(L, R), P.clean(profile), opts);

test('first to the finish wins; a slower ET with a better RT is a holeshot; the margin is the finish-line difference', () => {
  const v = judge(lane({ rt: 43000, et: 1087400 }), lane({ rt: 71000, et: 1081200 }), {}, { strip: { carLengthMm: 200 } });
  assert.equal(v.winner, 'L');
  assert.equal(v.loser, 'R');
  assert.equal(v.reason, 'holeshot');
  assert.equal(v.mov.us, 21800);
  assert.ok(Math.abs(v.mov.carLengths - (21800 * 11000) / 1e6 / 200) < 1e-9, 'how far the trailing car still had to go');
  assert.equal(J.words(v), 'Left wins by 0.0218 · holeshot');
  assert.equal(J.words(v, { labels: { L: 'Lane 1', R: 'Lane 2' }, decimals: 3 }), 'Lane 1 wins by 0.022 · holeshot');
  const f = judge(lane({ rt: 40000, et: 1080000 }), lane({ rt: 60000, et: 1090000 }));
  assert.equal(f.reason, 'faster');
  assert.equal(J.words(f), 'Left wins by 0.0300');
});

test('winBy etOnly: the lower ET wins whatever the RT; closestToDial: the ET nearest the dial', () => {
  const v = judge(lane({ rt: 10000, et: 1100000 }), lane({ rt: 200000, et: 1090000 }), { winBy: 'etOnly' });
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'faster');
  const d = judge(lane({ et: 1105000, dialUs: 1100000 }), lane({ et: 1097000, dialUs: 1100000 }), { winBy: 'closestToDial' });
  assert.equal(d.winner, 'R', '3 ms under beats 5 ms over without breakout rules');
  assert.equal(d.perLane.R.dialDelta, -3000);
  const missing = judge(lane({ et: 1105000, dialUs: 1100000 }), lane({ et: 1097000 }), { winBy: 'closestToDial' });
  assert.equal(missing.winner, 'L', 'only one lane has a dial: it wins');
  assert.ok(missing.notes.length);
});

test('breakout: under the dial loses (breakout on); both break out: the smaller breakout wins; off in heads-up', () => {
  const b = judge(lane({ et: 1095000, dialUs: 1100000 }), lane({ rt: 90000, et: 1120000, dialUs: 1100000 }), { breakout: true });
  assert.equal(b.winner, 'R');
  assert.equal(b.reason, 'breakout');
  assert.deepEqual(b.perLane.L.fouls, ['breakout']);
  const both = judge(lane({ et: 1095000, dialUs: 1100000 }), lane({ et: 1098000, dialUs: 1100000 }), { breakout: true });
  assert.equal(both.winner, 'R', 'Right broke out by less');
  assert.equal(both.reason, 'breakout');
  const off = judge(lane({ et: 1095000, dialUs: 1100000 }), lane({ et: 1120000, dialUs: 1100000 }));
  assert.equal(off.winner, 'L', 'breakout off: no foul');
  const dials = judge(lane({ et: 1095000 }), lane({ rt: 90000, et: 1120000 }), { breakout: true }, { dials: { L: 1100000, R: 1110000 } });
  assert.equal(dials.reason, 'breakout', 'dials given to the judge');
  const tie = judge(lane({ rt: 40000, et: 1095000, dialUs: 1100000 }), lane({ rt: 50000, et: 1095000, dialUs: 1100000 }), {
    breakout: true
  });
  assert.equal(tie.winner, 'L', 'the same breakout: the tie rules (better RT)');
});

test('the foul order is the profile’s: red light before breakout by default, breakout first when the profile says so', () => {
  const L = lane({ rt: -5000, et: 1110000, dialUs: 1100000 }),
    R = lane({ et: 1090000, dialUs: 1100000 });
  assert.equal(judge(L, R, { breakout: true }).winner, 'R', 'red light is worse than a breakout');
  assert.equal(judge(L, R, { breakout: true, order: ['breakout', 'redLight', 'deslot'] }).winner, 'L');
  assert.deepEqual(J.foulsOf(lane({ rt: -5000, deslot: true, et: 1090000 }), P.clean({ breakout: true }), 1100000), [
    'deslot',
    'redLight',
    'breakout'
  ]);
});

test('dq and no-show beat every foul; both: no winner (no rerun)', () => {
  const dq = judge(lane({ dq: true, dqWhy: 'overshoot' }), lane({ rt: -9000, deslot: true, deslotAt: 2000000 }));
  assert.equal(dq.winner, 'R');
  assert.equal(dq.reason, 'dq');
  const ns = judge(lane({ noShow: true, leave: null, rt: null, et: null, finishAt: null }), lane({ rt: -9000 }));
  assert.equal(ns.winner, 'R');
  assert.equal(ns.reason, 'noShow');
  const nst = judge(
    lane({ noStart: true, leave: null, rt: null, et: null, finishAt: null }),
    lane({ deslot: true, deslotAt: 1500000, finishAt: null })
  );
  assert.equal(nst.winner, 'R', 'a car that never left loses to one that deslotted');
  assert.equal(nst.reason, 'noShow');
  const both = judge(lane({ dq: true }), lane({ dq: true }));
  assert.equal(both.winner, null);
  assert.equal(both.reason, 'dq');
  assert.equal(both.rerun, false);
  assert.equal(J.words(both), 'No winner · disqualified');
  const out = judge(lane({ dq: true }), lane({ noShow: true, leave: null, rt: null, et: null, finishAt: null }));
  assert.equal(out.winner, null, 'a dq against a no-show: both out, nobody wins');
  assert.equal(out.reason, 'dq');
});

test('deslot: both deslot, the first loses; no moments: a rerun (unclear)', () => {
  const v = judge(lane({ deslot: true, deslotAt: 1600000, finishAt: null }), lane({ deslot: true, deslotAt: 1500000, finishAt: null }));
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'deslot');
  const u = judge(lane({ deslot: true, deslotAt: null, finishAt: null }), lane({ deslot: true, deslotAt: null, finishAt: null }));
  assert.equal(u.reason, 'rerun');
  assert.equal(u.rerun, true);
  assert.equal(J.words(u), 'Rerun');
  const after = judge(lane({ deslot: true, deslotAt: 2600000, deslotAfterFinish: true, rt: 40000 }), lane({ rt: 60000 }));
  assert.equal(after.winner, 'L', 'a deslot after the finish is ignored by default');
  assert.equal(
    judge(lane({ deslot: true, deslotAt: 2600000, deslotAfterFinish: true, rt: 40000 }), lane({ rt: 60000 }), {
      deslotAfterFinish: 'counts'
    }).winner,
    'R'
  );
});

test('both red: the first leave (absolute) loses, also across a handicap start', () => {
  // Left's green is 50 ms later (handicap): Left leaves 5 ms early at 1.045, Right 20 ms early at 0.980 → Right was first
  const v = judge(lane({ green: 1050000, rt: -5000 }), lane({ green: 1000000, rt: -20000 }));
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'redLight');
});

test('bye: free wins at once, mustStage needs the staged single run, an aborted run is a rerun, an empty run no-show', () => {
  const single = { ...data(lane(), undefined), lanes: { L: lane() } };
  assert.equal(J.judge(single, P.clean({})).reason, 'bye');
  const notStaged = { ...single, lanes: { L: lane({ stagedAtTree: false, staged: false }) } };
  assert.equal(J.judge(notStaged, P.clean({})).winner, null);
  assert.equal(J.judge(notStaged, P.clean({ byeRun: 'free' })).winner, 'L');
  assert.equal(J.judge({ ...single, aborted: true, abortWhy: 'x' }, P.clean({})).reason, 'rerun');
  assert.equal(J.judge({ ...single, lanes: {} }, P.clean({})).reason, 'noShow');
  assert.equal(J.words(J.judge(single, P.clean({}))), 'Left wins · bye run');
});

test('missing data: no finish time without a foul gives the win to the car with a time; none at all: rerun', () => {
  const v = judge(lane({ noFinish: true }), lane());
  assert.equal(v.winner, 'R');
  assert.ok(v.notes.includes('A finish time is missing.'));
  assert.equal(v.mov, null);
  assert.equal(judge(lane({ noFinish: true }), lane({ noFinish: true })).reason, 'rerun');
});
