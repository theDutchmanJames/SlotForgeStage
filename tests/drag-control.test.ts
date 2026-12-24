// SlotForge Stage race window parts: the Race Control bar states and key caps (renderer/dragcontrol.ts, race-control.html section 2), the Lane
// Desk, the review, and the drag commentary (renderer/dragcalls.ts): the calls of the staging, of a verdict and of the event, silent between
// staged and green.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../renderer/dragcontrol.js');
const Calls = require('../renderer/dragcalls.js');
const A = require('../renderer/announcer.js');

test('the bar: every state with its stripe colour and the key caps it allows', () => {
  const st = (o: Record<string, unknown>) => C.stateOf({ lanes: 2, ...o }).key;
  assert.equal(st({}), 'between');
  assert.equal(st({ runState: 'called' }), 'called');
  assert.equal(st({ runState: 'prestage', prestaged: [] }), 'called');
  assert.equal(st({ runState: 'prestage', prestaged: ['L'] }), 'prestage');
  assert.equal(st({ runState: 'armed' }), 'staged');
  assert.equal(st({ runState: 'tree' }), 'tree');
  assert.equal(st({ runState: 'tree', red: 'L' }), 'red');
  assert.equal(st({ runState: 'running' }), 'running');
  assert.equal(st({ runState: 'judged', reason: 'holeshot' }), 'result');
  assert.equal(st({ runState: 'judged', reason: 'redLight', loser: 'L' }), 'red');
  assert.equal(st({ runState: 'review' }), 'review');
  assert.equal(st({ aborted: true, runState: 'aborted' }), 'aborted');
  assert.equal(st({ done: true }), 'done');
  for (const k of ['between', 'called', 'prestage', 'staged', 'tree', 'running', 'result', 'red', 'review', 'aborted'])
    assert.ok(C.COLOR[k], k);
  const on = (key: string) =>
    C.controlsOf(key)
      .filter((x: { disabled: boolean }) => !x.disabled)
      .map((x: { act: string }) => x.act);
  assert.deepEqual(on('between'), ['call', 'next']);
  assert.deepEqual(on('staged'), ['arm', 'foul', 'abort']);
  assert.deepEqual(on('tree'), ['abort'], 'during the tree only Abort');
  assert.deepEqual(on('result'), ['accept', 'rerun', 'foul']);
  assert.deepEqual(on('aborted'), ['call', 'rerun', 'next']);
  const caps = C.controlsOf('result');
  assert.equal(caps.length, 7, 'every key cap is always there');
  assert.equal(caps.filter((x: { cls: string }) => x.cls === 'primary').length, 1, 'one red button');
  assert.deepEqual(
    caps.map((x: { key: string }) => x.key),
    ['C', 'Space', 'Enter', 'R', 'N', 'F', 'Esc']
  );
  assert.equal(C.controlsOf('called', { manual: true }).find((x: { act: string }) => x.act === 'arm').label, 'Enter slip');
  const lane = {
    lane: 'L',
    label: 'L',
    entryId: 'a',
    name: 'Jeroen <b>',
    sub: "'69 Camaro",
    bulbs: { prestage: true, stage: true, amber: [false, false, false], green: true, red: false },
    tag: 'win',
    badges: [{ text: 'Winner', cls: 'wnr' }],
    stagingText: 'Run complete',
    dial: '',
    dialNote: 'Heads-up',
    dialEdit: false,
    run: { rt: '0.043', s60: '0.3921', s330: '0.8114', et: '1.0874', mph: '24.61' },
    best: '1.0838',
    bestNote: 'Q2',
    tyres: '',
    can: { press: false, deslot: false, foul: true, bye: true }
  };
  const bar = C.barHtml({
    race: 'Club Night',
    state: C.stateOf({ lanes: 2, runState: 'judged', reason: 'holeshot', title: 'Jeroen wins' }),
    clock: '0.0218',
    clockNote: 'margin',
    lanes: [lane],
    controls: caps,
    pills: ''
  });
  assert.match(bar, /rc-flag chq/, 'the result has the chequer stripe');
  assert.match(bar, /class="win">WIN/);
  assert.match(bar, /Jeroen &lt;b&gt;/, 'names are escaped');
  const card = C.laneCard(lane, { keys: 'finish', n: 1 });
  assert.match(card, /Finish · judge/);
  assert.match(card, /data-foul="redLight"/);
  assert.match(card, /data-foul="noShow"/);
  assert.match(card, /data-dr="bye"/);
});

test('the commentary: staging calls, silent between staged and green, the verdict and the event', () => {
  const ids = A.CALLS.map((c: { id: string }) => c.id);
  for (const id of [
    'dragprestaged',
    'dragstaged',
    'dragredlight',
    'dragperfect',
    'dragbreakout',
    'dragholeshot',
    'dragmov',
    'dragbye',
    'dragno1',
    'dragbump',
    'dragroundwinner',
    'dragfinal',
    'dragondeck',
    'dragrun',
    'dragcall',
    'dragrerun',
    'dragstop',
    'draglost'
  ])
    assert.ok(ids.includes(id), id + ' joins the announcer');
  const lane = (o: Record<string, unknown>) => ({ entry: { name: o.n }, prestaged: false, staged: false, red: false, rt: null, ...o });
  const s1 = { state: 'prestage', treeStart: null, lanes: { L: lane({ n: 'Jeroen', prestaged: true }), R: lane({ n: 'Sanne' }) } };
  assert.deepEqual(
    Calls.observe(null, s1).map((c: { call: string }) => c.call),
    ['dragprestaged']
  );
  const s2 = {
    state: 'prestage',
    treeStart: null,
    lanes: { L: lane({ n: 'Jeroen', prestaged: true, staged: true }), R: lane({ n: 'Sanne', prestaged: true }) }
  };
  assert.deepEqual(
    Calls.observe(s1, s2).map((c: { call: string }) => c.call),
    ['dragstaged', 'dragprestaged']
  );
  const s3 = { state: 'staged', treeStart: null, lanes: { L: s2.lanes.L, R: lane({ n: 'Sanne', prestaged: true, staged: true }) } };
  assert.deepEqual(Calls.observe(s2, s3), [], 'both staged: nothing more is said');
  assert.equal(Calls.quiet(s3), true);
  const s4 = { state: 'tree', treeStart: 5, lanes: { L: { ...s2.lanes.L, red: true, rt: -6000 }, R: s3.lanes.R } };
  const red = Calls.observe(s3, s4);
  assert.equal(red[0].call, 'dragredlight');
  assert.equal(red[0].vars.rt, 'minus point zero zero six');
  const per = (o: Record<string, unknown>) => ({
    rt: 43000,
    et: 1087400,
    splits: {},
    speed: { realMph: 24.61 },
    finishAt: 1,
    package: 1,
    dialUs: null,
    dialDelta: null,
    fouls: [],
    ...o
  });
  const v = {
    winner: 'L',
    loser: 'R',
    reason: 'holeshot',
    mov: { us: 21800, carLengths: 1.2 },
    perLane: { L: per({}), R: per({ rt: 71000, et: 1081200 }) },
    rerun: false,
    notes: []
  };
  const vc = Calls.verdictCalls(v, { L: 'Jeroen', R: 'Sanne' });
  assert.deepEqual(
    vc.map((c: { call: string }) => c.call),
    ['dragholeshot', 'dragrun', 'dragrun']
  );
  assert.equal(vc[1].vars.rt, 'point zero four three');
  assert.equal(vc[1].vars.et, '1.087');
  assert.equal(
    A.fill('{driver}: {rt} light, {et} at {speed}.', vc[1].vars),
    'Jeroen: point zero four three light, 1.087 at 24.6 miles per hour.'
  );
  const perfect = Calls.verdictCalls(
    { ...v, reason: 'faster', perLane: { L: per({ rt: 400 }), R: per({ fouls: ['breakout'] }) } },
    { L: 'Jeroen', R: 'Sanne' }
  );
  assert.ok(perfect.some((c: { call: string }) => c.call === 'dragperfect'));
  assert.ok(perfect.some((c: { call: string }) => c.call === 'dragbreakout'));
  const names: Record<string, string> = { a: 'Pieter', b: 'Julia', c: 'Lotte' };
  const nc = Calls.noteCalls(
    [
      { kind: 'newNo1', entryId: 'a', et: 1076100 },
      { kind: 'bump', entryId: 'b', et: 1140800, out: 'c' },
      { kind: 'roundWinner', entryId: 'a', roundName: 'Quarter-final' },
      { kind: 'final', entryId: 'a' },
      { kind: 'champion', entryId: 'a' },
      { kind: 'onDeck', pair: { lanes: { L: 'b', R: 'c' } } }
    ],
    (id: string) => names[id]
  );
  assert.deepEqual(
    nc.map((c: { call: string }) => c.call),
    ['dragno1', 'dragbump', 'dragroundwinner', 'dragfinal', 'dragondeck']
  );
  assert.equal(Calls.speakMargin(21800), 'two hundredths');
});

test('the event is over: there is always a way on, and the desk uses none of the lap race classes', () => {
  const caps = (o: Record<string, unknown>) =>
    C.controlsOf('done', o)
      .filter((x: { disabled: boolean }) => !x.disabled)
      .map((x: { act: string }) => x.act);
  assert.deepEqual(caps({ saved: true, hasResults: true }), ['results', 'newsession', 'setup']);
  assert.deepEqual(caps({ saved: true, hasResults: false }), ['newsession', 'setup'], 'nothing was run: no results to show');
  assert.deepEqual(caps({ saved: false }), ['save', 'newsession', 'setup'], 'saving failed: it can be tried again');
  for (const o of [{ saved: true, hasResults: true }, { saved: true }, { saved: false }])
    assert.equal(C.controlsOf('done', o).filter((x: { cls: string }) => x.cls === 'primary').length, 1, 'one red button');
  const over = C.overHtml({ title: 'Jeroen <b> wins', facts: [{ k: 'Low ET', v: '1.0750', note: 'Jeroen' }] });
  assert.match(over, /Jeroen &lt;b&gt; wins/);
  // styles.css dissolves .rdeck .lc (display:contents) for the lap race: the drag desk must not carry those names
  const fs = require('node:fs'),
    path = require('node:path');
  const src = ['dragcontrol.ts', 'race.ts'].map(f => fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8')).join('');
  assert.doesNotMatch(src, /class="(rdeck|lc|lc-h|rd-box)[ "]/);
});
