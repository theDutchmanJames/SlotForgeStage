// The commentary: how soon a call is said, what makes way, what a pair and a result say, and what happens to the audio sets saved before 0.10.1.
const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const A = require('../renderer/announcer.js');
const C = require('../renderer/dragcalls.js');
const S = require('../renderer/sound.js');

type Said = { call: string; vars: Record<string, string> };
const names: Record<string, string> = { a: 'Ann', b: 'Bob', c: 'Cas', d: 'Dee' };
const nm = (id: string) => names[id] || '';
let said: string[] = [],
  ends: (() => void)[] = [],
  clock = 0;
beforeEach(() => {
  S.stop();
  S.resetCool();
  said = [];
  ends = [];
  clock = 0;
  S.state.now = () => clock;
  S.state.backend = {
    stop() {},
    file: (_u: string, _o: unknown, done: () => void) => (said.push('[file]'), ends.push(done)),
    speak: (t: string, _o: unknown, done: () => void) => (said.push(t), ends.push(done))
  };
});
after(() => {
  S.stop();
  S.state.backend = null;
  S.state.now = () => Date.now();
});
const first = () => 0;
const say = (calls: Said[], set = S.defaultSet()) => calls.forEach(c => S.say(set, c.call, c.vars, first));
const drain = () => {
  for (let i = 0; i < 50 && S.state.busy; i++) ends[ends.length - 1]();
};
const ids = (calls: Said[]) => calls.map(c => c.call);
const lane = (o: Record<string, unknown> = {}) => ({
  rt: 43000,
  et: 1087000,
  fouls: [],
  dialUs: null,
  speed: { realMph: 38, realKmh: 61 },
  ...o
});
const win = {
  winner: 'L',
  loser: 'R',
  reason: 'faster',
  mov: { us: 29000 },
  perLane: { L: lane(), R: lane({ rt: 61000, et: 1098000 }) },
  rerun: false
};
const both = { L: 'Ann', R: 'Bob' };
const pair = (L: string | null, R: string | null, o: Record<string, unknown> = {}) => ({
  step: 'qualifying',
  session: 1,
  round: null,
  lanes: { L, R },
  dials: {},
  label: 'Qualifying · Session 1 · pair 1',
  chooser: null,
  ...o
});

test('every call has a title of its own, at least two sentences, and only words it knows', () => {
  for (const c of A.CALLS) {
    assert.ok(c.lines.length >= 2, c.id + ' has two sentences');
    for (const l of [...c.lines, ...(c.spare || [])]) assert.deepEqual(A.catalogue.inspect(l, c, null).unknown, [], c.id + ': ' + l);
    for (const v of c.vars) assert.ok(A.VARS[v] && A.SAMPLE[v], `${c.id}: {${v}} is explained and has an example`);
    assert.ok([1, 2, 3, 4].includes(S.rank(c.id)));
    assert.ok(A.catalogue.title(c).length <= 28, c.id + ' has a short title');
  }
  const known = A.CALLS.map((c: { id: string }) => c.id);
  for (const id of [
    ...Object.keys(A.catalogue.REPLACES),
    ...Object.values(A.catalogue.REPLACES).flat(),
    ...Object.values(A.catalogue.LIKE)
  ])
    assert.ok(known.includes(id), id + ' exists');
});

test('a qualifying pair: the winner, who is next, the news, and only then the figures that are left', () => {
  say(C.verdictCalls(win, both));
  say(
    C.noteCalls(
      [
        { kind: 'newNo1', entryId: 'a', et: 1087000 },
        { kind: 'bump', entryId: 'b', et: 1190000 },
        { kind: 'onDeck', pair: pair('c', 'd') }
      ],
      nm
    )
  );
  drain();
  assert.match(said[0], /^Ann wins/);
  assert.equal(said[1], 'On deck: Cas and Dee.');
  assert.match(said[2], /number one/);
  assert.match(said[3], /bump spot/);
});

test('a perfect light and two breakouts never push out who won; the bigger breakout loses', () => {
  const v = {
    ...win,
    reason: 'breakout',
    mov: null,
    perLane: {
      L: lane({ rt: 500, et: 1080000, dialUs: 1090000, fouls: ['breakout'] }),
      R: lane({ et: 1050000, dialUs: 1090000, fouls: ['breakout'] })
    }
  };
  const calls = C.verdictCalls(v, both);
  assert.deepEqual(ids(calls), ['dragfoulwin', 'dragperfect', 'dragrun', 'dragrun']);
  say(calls);
  assert.equal(said[0], 'Ann wins: the bigger breakout for Bob.');
});

test('a stopped run ends everything; a lost connection waits for who won, and cuts off the figures', () => {
  say(C.verdictCalls(win, both));
  say([{ call: 'dragstop', vars: {} }]);
  assert.equal(said.at(-1), 'Run stopped. Hands off the controllers.');
  drain();
  assert.equal(said.length, 2);
  say(C.verdictCalls(win, both)); // who won is being said
  say([{ call: 'draglost', vars: {} }]);
  assert.match(said.at(-1)!, /^Ann wins/);
  ends[ends.length - 1]();
  assert.match(said.at(-1)!, /connection lost/);
  ends[ends.length - 1]();
  assert.match(said.at(-1)!, /^Ann: /); // the figures
  say([{ call: 'draglanecall', vars: { driver: 'Bob', lane: 'right' } }]);
  assert.equal(said.at(-1), 'Bob calls. Please wait.');
});

test('a new pair replaces the older "on deck" and the figures that wait, not the winner', () => {
  say([{ call: 'dragresume', vars: {} }, ...C.verdictCalls(win, both), ...C.noteCalls([{ kind: 'onDeck', pair: pair('c', 'd') }], nm)]);
  say(C.pairCalls(pair('c', 'd'), pair('a', 'b'), 'qualifying:1', nm));
  drain();
  assert.deepEqual(said.slice(1), [
    'Ann wins by three hundredths.',
    'To the strip: Cas on the left, Dee on the right.',
    'On deck: Ann and Bob.'
  ]);
});

test('what must be heard does not get too old, the figures do', () => {
  say(C.verdictCalls(win, both));
  say(C.noteCalls([{ kind: 'roundWinner', entryId: 'a', roundName: 'Semi-final' }], nm));
  clock = 60000;
  drain();
  assert.deepEqual(said, ['Ann wins by three hundredths.', 'Ann is through to the next round.']);
});

test('when a figure is missing the ready-made sentences get shorter; own sentences do not change', () => {
  const run = { driver: 'Ann', rt: 'point one', et: '1.087', speed: '' };
  assert.equal(S.choose(S.defaultSet(), 'dragrun', run, first).text, 'Ann: point one light, 1.087.');
  assert.equal(S.choose(S.defaultSet(), 'dragondeck', { driver: 'Cas', other: '' }, first).text, 'On deck: Cas.');
  assert.equal(S.choose(S.defaultSet(), 'dragcall', { driver: 'Cas', other: '' }, first).text, 'To the strip: Cas.');
  const own = S.defaultSet();
  own.calls.dragrun.lines = [{ text: '{driver} at {speed}', file: '' }];
  assert.equal(S.choose(own, 'dragrun', run, first), null);
});

test('calling a pair: what begins is said once, a round by its name, lane choice and the dial-ins', () => {
  assert.deepEqual(ids(C.pairCalls(pair('a', 'b'), pair('c', 'd'), '', nm)), ['dragphase', 'dragcall', 'dragondeck']);
  assert.deepEqual(ids(C.pairCalls(pair('a', 'b'), null, C.phaseOf(pair('c', 'd')).key, nm)), ['dragcall']);
  const semi = pair('a', 'b', {
    step: 'bracket',
    session: null,
    round: 2,
    label: 'Bracket · Semi-final · pair 1',
    chooser: 'b',
    dials: { L: 1087000, R: 1120000 }
  });
  const calls: Said[] = C.pairCalls(semi, null, 'bracket:1', nm);
  assert.deepEqual(ids(calls), ['dragphase', 'dragcall', 'draglanechoice', 'dragdial']);
  assert.equal(calls[0].vars.phase, 'the semi-final');
  assert.deepEqual(calls[2].vars, { driver: 'Bob', lane: 'right' });
  assert.deepEqual(calls[3].vars, { driver: 'Ann', dial: '1.087', other: 'Bob', otherdial: '1.120' });
  const tune = (round: number) =>
    pair('a', 'b', { step: 'testTune', session: null, round, label: `Test & Tune · Round ${round} · pair 1` });
  assert.equal(C.phaseOf(tune(1)).key, C.phaseOf(tune(2)).key, 'test and tune does not begin again every round');
});

test('no winner, a rerun, a decision of the race director, records and own bests', () => {
  assert.deepEqual(
    ids(C.verdictCalls({ ...win, winner: null, reason: 'none', perLane: { L: lane({ et: null }), R: lane({ et: null }) } }, both)),
    ['dragnowin']
  );
  assert.deepEqual(C.verdictCalls({ ...win, winner: null, reason: 'rerun', rerun: true, perLane: {} }, both), []);
  assert.equal(C.verdictCalls({ ...win, reason: 'director' }, both)[0].call, 'dragdirector');
  const rerun = C.noteCalls([{ kind: 'rerun' }], nm, { pair: pair('a', 'b') });
  assert.deepEqual(rerun, [{ call: 'dragrerun', vars: { driver: 'Ann', other: 'Bob' } }]);
  const rec = C.verdictCalls(win, both, 'mph', { recordUs: 1100000, best: { L: 1090000, R: 1099000 } });
  assert.deepEqual(ids(rec), ['dragmov', 'dragrecord', 'dragbest', 'dragrun', 'dragrun']);
  assert.equal(rec[1].vars.driver, 'Ann', 'one record a run: the quicker car');
  assert.equal(rec[2].vars.driver, 'Bob');
  const foul = { ...win, perLane: { ...win.perLane, L: lane({ fouls: ['redLight'] }) } };
  assert.ok(!ids(C.verdictCalls(foul, both, 'mph', { recordUs: 1090000 })).includes('dragrecord'), 'no record with a foul');
});

test('a racer who is out, a changed result, the end of qualifying', () => {
  const s = (o: object) => ({
    state: 'staged',
    treeStart: null,
    lanes: { L: { entry: { name: 'Ann' }, ...o }, R: { entry: { name: 'Bob' } } }
  });
  assert.deepEqual(C.observe(s({}), s({ dq: true, dqWhy: 'shotClock' })), [
    { call: 'dragout', vars: { driver: 'Ann', reason: 'not staged in time' } }
  ]);
  assert.deepEqual(C.observe(s({ dq: true, dqWhy: 'shotClock' }), s({ dq: true, dqWhy: 'shotClock' })), []);
  assert.equal(C.observe(s({}), s({ noShow: true }))[0].vars.reason, 'no-show');
  assert.equal(S.choose(S.defaultSet(), 'dragchanged', { driver: '' }, first).text, 'The result is changed: no winner.');
  say(C.verdictCalls(win, both));
  say(C.verdictCalls(win, both));
  say([{ call: 'dragchanged', vars: { driver: 'Bob' } }]);
  ends[ends.length - 1]();
  assert.equal(said[1], 'The result is changed: the win goes to Bob.', 'the old winner is not said any more');
  const notes = [
    { kind: 'newNo1', entryId: 'a', et: 1087000 },
    { kind: 'step', step: 'ladder', done: false },
    { kind: 'onDeck', pair: pair('c', 'd') }
  ];
  assert.deepEqual(ids(C.noteCalls(notes, nm, { pole: { entryId: 'a', et: 1087000 } })), ['dragqualyend', 'dragondeck']);
});

test('a match race: the score until it is decided', () => {
  const score = (a: number, b: number) =>
    C.noteCalls([{ kind: 'result', step: 'match', winner: 'a' }], nm, { match: { a: 'a', b: 'b', bestOf: 5, wins: { a, b } } });
  assert.deepEqual(score(1, 1)[0].vars, { driver: '', score: 'one all' });
  assert.deepEqual(score(1, 2)[0].vars, { driver: 'Bob', score: 'two one' });
  assert.deepEqual(score(3, 1), [], 'the winner of the match is said by its own call');
});

test('a red light says how much too soon; a run that is stopped is said once', () => {
  const s = (state: string, red: boolean, rt: number | null) => ({
    state,
    treeStart: 1,
    lanes: { L: { entry: { name: 'Ann' }, staged: true, red, rt }, R: { entry: { name: 'Bob' }, staged: true } }
  });
  const red = C.observe(s('tree', false, null), s('tree', true, -6000));
  assert.equal(S.choose(S.defaultSet(), red[0].call, red[0].vars, first).text, 'Red light! Ann leaves six thousandths too soon.');
  assert.deepEqual(ids(C.observe(s('running', false, null), s('aborted', false, null))), ['dragstop']);
  assert.deepEqual(C.observe(s('aborted', false, null), s('aborted', false, null)), []);
});

test('a set of before: ready-made sentences are renewed, own ones and the switches stay, a new call follows the one it belongs to', () => {
  const line = (text: string, o = {}) => ({ text, file: '', ...o });
  const old = {
    id: 'x',
    name: 'Club night',
    calls: {
      prerace: { on: true, lines: [line('Racers, get ready. The race is about to start!')] },
      dragmov: { on: true, cooldown: 9, lines: [line('{driver} wins by {margin}.')] },
      dragrun: { on: false, lines: [line('{driver}: {rt} light, {et} at {speed}.')] },
      dragbye: { on: true, lines: [line('{driver} takes the bye run.'), line('Mine!')] },
      dragfinal: { on: true, lines: [line('{driver} wins the final!', { only: { driver: 'a' } })] },
      dragprestaged: { on: true, lines: [line('{driver} is prestaged.')] },
      dragondeck: { on: false, lines: [line('On deck: {driver} and {other}.')] },
      dragno1: { on: true, lines: [] }
    }
  };
  const before = JSON.stringify(old),
    d = S.normalize(old),
    fresh = S.defaultSet().calls;
  assert.equal(JSON.stringify(old), before, 'the stored set is not changed');
  assert.deepEqual(d.calls.dragmov, { on: true, cooldown: 9, lines: fresh.dragmov.lines });
  assert.deepEqual(d.calls.dragrun, { on: false, lines: fresh.dragrun.lines });
  assert.deepEqual(d.calls.dragbye, old.calls.dragbye);
  assert.deepEqual(d.calls.dragfinal, old.calls.dragfinal);
  assert.equal(d.calls.dragprestaged.on, true, 'on stays on, also when a new set has it off');
  assert.deepEqual(d.calls.dragno1, old.calls.dragno1, 'emptied stays empty');
  assert.equal(d.calls.dragcall.on, false, 'the pair to the strip follows "on deck"');
  assert.equal(d.calls.dragstop.on, true);
  assert.deepEqual(S.normalize(d), d, 'a second time changes nothing');
  d.calls.dragcall.on = true;
  assert.equal(S.normalize(d).calls.dragcall.on, true);
});

test('the presets: what stops the race is always on, a new set is Club, Broadcast says everything', () => {
  const on = (name: string) =>
    A.CALLS.filter((c: { id: string }) => S.profile(S.defaultSet(), name).calls[c.id].on).map((c: { id: string }) => c.id);
  for (const p of ['Essential', 'Club', 'Broadcast'])
    for (const id of ['prerace', 'dragstop', 'draglost']) assert.ok(on(p).includes(id), p + ' ' + id);
  assert.equal(on('Broadcast').length, A.CALLS.length);
  assert.ok(!on('Essential').includes('dragrun'));
  const fresh = S.defaultSet().calls;
  assert.deepEqual(
    on('Club'),
    A.CALLS.map((c: { id: string }) => c.id).filter((id: string) => fresh[id].on)
  );
  assert.equal(S.profile(S.defaultSet(), 'Broadcast').calls.dragmov.cooldown, undefined, 'who won is never held back');
});
