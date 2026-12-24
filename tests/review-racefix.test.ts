// The findings of the review of 0.10.0 in the race window (race.ts, dragscreen.ts, dragcontrol.ts, dragcalls.ts, dragphone.ts), played against a
// stand-in page and board, as in drag-window.test.ts.
const { test, afterEach } = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const R = path.join(__dirname, '..') + '/';
const Screen = require('../renderer/dragscreen.js'),
  Control = require('../renderer/dragcontrol.js'),
  Calls = require('../renderer/dragcalls.js'),
  Sample = require('../renderer/dragsample.js');
const book = () =>
  Screen.bookOf(Sample.play({ moment: 'finish' }).ses, { cars: [], classes: [], labels: { L: 'L', R: 'R' }, club: '', recordUs: null });
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const copy = (v: unknown) => JSON.parse(JSON.stringify(v ?? null));

type Bag = any; // any: stand-ins of the page, the board and the race window's live state
const pages: Bag[] = [];
function page(over: { settings?: object; store?: Record<string, unknown[]>; api?: Record<string, unknown> } = {}) {
  const log: Bag[] = [];
  const store: Record<string, Bag[]> = {
    drivers: ['A', 'B', 'C', 'D'].map((n, i) => ({ id: 'd' + (i + 1), name: 'Racer ' + n, picture: 'data:face' + (i + 1) })),
    slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, name: 'Car ' + i, picture: 'data:car' + i })),
    dragprofiles: [
      { id: 'p1', name: 'P', tree: 'pro', startBy: 'director', repairPauseMs: 60000 },
      { id: 'win', name: 'W', tree: 'pro', startBy: 'director', etWindow: [2000, 3000] },
      { id: 'cut', name: 'C', tree: 'pro', startBy: 'director', cutAfterFinishMs: 150 },
      { id: 'dial', name: 'B', tree: 'full', startBy: 'director', handicap: 'dial' }
    ],
    audiosets: [{ id: 'a1', name: 'Club', calls: {} }],
    ...over.store
  };
  const note =
    (name: string, answer?: unknown) =>
    (...a: unknown[]) => {
      log.push([name, ...a.map(v => (typeof v === 'function' ? v : copy(v)))]);
      return answer;
    };
  const api: Bag = {
    list: async (e: string, o?: { light?: boolean }) => {
      log.push(['list', e, !!(o && o.light)]);
      return copy((store[e] || []).map(x => (o && o.light ? { ...x, picture: null } : x)));
    },
    getRecord: async (e: string, id: string) => {
      log.push(['getRecord', e, id]);
      return copy((store[e] || []).find(x => x.id === id));
    },
    setSettings: async (p: object) => ({ ...ctx.state.settings, ...p }),
    raceAwake: note('awake', Promise.resolve(true)),
    saveResume: note('saveResume', Promise.resolve(true)),
    clearResume: note('clearResume', Promise.resolve(true)),
    saveSession: note('saveSession', Promise.resolve('s1')),
    liveStatic: note('static'),
    livePush: note('push'),
    liveClosed: note('closed'),
    onCommand: (f: unknown) => {
      p.command = f;
      return () => {};
    },
    ...over.api
  };
  const parts: Record<string, Bag> = {};
  const el = () => ({ innerHTML: '', dataset: {}, style: { setProperty() {} }, contains: () => false, querySelector: () => null });
  const host: Bag = {
    innerHTML: '',
    isConnected: true,
    querySelector: (s: string) => {
      const m = /data-dr-part="(\w+)"/.exec(s);
      return m ? (parts[m[1]] ||= el()) : null;
    },
    querySelectorAll: () => []
  };
  const on: Record<string, Set<(ev: unknown) => void>> = {};
  const document = {
    getElementById: () => host,
    querySelector: () => null,
    activeElement: null,
    addEventListener: (t: string, f: (ev: unknown) => void) => (on[t] ||= new Set()).add(f),
    removeEventListener: (t: string, f: (ev: unknown) => void) => on[t]?.delete(f)
  };
  const ctx: Bag = vm.createContext({
    console: { ...console, error: () => log.push(['error']) },
    document,
    api,
    performance,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    structuredClone,
    view: host,
    render: () => log.push(['render']),
    esc: String,
    Dialog: { alert: note('alert', Promise.resolve()), confirm: note('confirm', Promise.resolve(true)) },
    Sound: {
      normalize: (x: object) => x,
      say: note('say'),
      stop: note('stopAll'),
      stopVoice: note('stopVoice'),
      resetCool: note('resetCool')
    },
    state: { tab: 'race', race: null, refs: {}, settings: { timingHw: 'rig', ...over.settings } }
  });
  ctx.window = ctx;
  for (const f of require('./renderer-scripts.cjs').expand(['carmakers.js', 'audiocalls.js', 'audiobooth.js', 'hardware.js', 'race.js']))
    if (f !== 'dialogs.js') vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
  const live = () => vm.runInContext('live', ctx);
  const sent: Bag[] = [];
  ctx.Devices.register({
    id: 'rig',
    name: 'Rig',
    note: '',
    caps: { tree: 'app', beams: true, rt: true, et: true, keys: 'none', manual: false, autoStage: true },
    connected: () => true,
    bind: (c: Bag) => {
      p.emit = c.emit;
      p.now = c.now;
      return { send: (x: unknown) => sent.push(copy(x)), off: () => {}, status: () => ({ text: 'Rig', tone: 'on' }) };
    }
  });
  const fire = (type: string, ev: object) => (on[type] || new Set()).forEach(f => f(ev));
  const press = (key: string, o: Bag = {}) => {
    const ev = { key, code: '', target: { tagName: 'BODY', closest: () => null }, stopped: 0, preventDefault: () => ev.stopped++, ...o };
    fire('keydown', ev);
    return ev;
  };
  const p: Bag = { ctx, log, live, parts, host, on, sent, fire, press, names: (n: string) => log.filter(x => x[0] === n) };
  pages.push(p);
  return p;
}
const race = (setup: object = {}, extra: object = {}) => ({
  setup: { id: 'x1', name: 'Night', sessionType: 'match', bestOf: 5, track: 't1', ruleProfile: 'p1', askConditions: 'no', ...setup },
  track: { id: 't1', name: 'Strip', scale: '1:24', timedFt: 660, lanes: 2 },
  rows: [
    { driverId: 'd1', carId: 'c1' },
    { driverId: 'd2', carId: 'c2' }
  ],
  ...extra
});
async function open(p: Bag, r: object = race()) {
  p.ctx.state.race = r;
  p.ctx.state.tab = 'race';
  await vm.runInContext('renderRace()', p.ctx);
  return p.live();
}
const beam = (p: Bag, lane: string, role: string, edge: string, us: number) => p.emit({ type: 'sensor', ev: { lane, role, edge, us } });
const stage = (p: Bag) => {
  for (const lane of ['L', 'R']) for (const role of ['prestage', 'stage']) beam(p, lane, role, 'block', p.now());
};
// the pair that is called runs: the left lane wins with 1.05 (or the figures given)
function run(p: Bag, et: { L: number; R: number } = { L: 1050000, R: 1100000 }) {
  const L = p.live();
  if (!L.ses.busy()) L.act('call');
  stage(p);
  L.act('arm');
  const d = L.ses.run.result().lanes;
  for (const lane of ['L', 'R']) beam(p, lane, 'stage', 'clear', d[lane].green + 50000);
  for (const lane of ['L', 'R'] as const) beam(p, lane, 'finish', 'block', d[lane].green + 50000 + et[lane]);
  return L;
}
const power = (p: Bag) => p.sent.filter((c: Bag) => c.cmd === 'power').map((c: Bag) => c.lane + (c.on ? '+' : '-'));
afterEach(() => pages.splice(0).forEach(p => p.live() && p.live().alive && (p.live().leave(), (p.live().alive = false))));

test('4, 11: only a race that started clears the recovery; one that was only looked at leaves an interrupted race alone', async () => {
  const p = page();
  let L = await open(p);
  L.act('home');
  await wait(10);
  assert.equal(L.alive, false);
  assert.equal(p.names('clearResume').length, 0, 'opened and left');
  L = await open(p);
  L.act('save'); // (finished without a pass)
  await wait(10);
  assert.equal(L.saved, true);
  assert.equal(p.names('clearResume').length, 0);
  L.leave();
  L.alive = false;
  L = await open(p);
  L.act('call');
  L.act('abort');
  L.act('home');
  await wait(10);
  assert.equal(p.names('clearResume').length, 1, 'its own recovery goes');
});

test('6, 14: a foul called before or while a run is held for review is in the result, and is seen before it is accepted', async () => {
  for (const when of ['before', 'during']) {
    const p = page();
    const L = await open(p, race({ ruleProfile: 'win' }));
    if (when === 'before') {
      L.act('call');
      L.act('lanefoul', 'L', 'redLight');
    }
    run(p);
    assert.equal(L.ses.run.state, 'review');
    if (when === 'during') L.act('lanefoul', 'L', 'redLight');
    L.act('accept');
    assert.equal(L.ses.state.runs.length, 0, 'the first Enter shows it');
    assert.equal(L.review, true);
    assert.match(L.msg, /accept/);
    assert.equal(L.ses.judge().winner, 'R');
    // 69: the win light is that of the changed result
    assert.deepEqual(
      p.sent.filter((c: Bag) => c.cmd === 'win').map((c: Bag) => c.lane),
      ['R']
    );
    L.act('accept');
    assert.equal(L.ses.state.runs.length, 1);
    assert.equal(L.ses.state.runs[0].reason, 'redLight');
    assert.equal(L.ses.state.passes.find((x: Bag) => x.laneId === 'R').winner, true);
  }
});

test('6: Foul / DQ opens the review of a held run', async () => {
  const p = page();
  const L = await open(p, race({ ruleProfile: 'win' }));
  run(p);
  L.act('foul');
  assert.ok(L.review && p.parts.review.innerHTML.includes('Finalize'));
  assert.equal(L.ses.state.runs.length, 0);
});

test('69: a held run without fouls is accepted at once, with its win light; a rerun of it lights none', async () => {
  const p = page();
  const L = await open(p, race({ ruleProfile: 'win' }));
  run(p);
  L.act('rerun');
  assert.equal(p.sent.filter((c: Bag) => c.cmd === 'win').length, 0);
  run(p);
  L.act('accept');
  assert.equal(L.ses.state.runs.filter((x: Bag) => !x.rerun).length, 1);
  assert.deepEqual(
    p.sent.filter((c: Bag) => c.cmd === 'win').map((c: Bag) => c.lane),
    ['L']
  );
});

test('7, 64: abort, and a rerun during the run, switch the power of both lanes off', async () => {
  for (const how of ['abort', 'rerun']) {
    const p = page();
    const L = await open(p);
    L.act('call');
    stage(p);
    L.act('arm');
    p.sent.length = 0;
    L.act(how);
    assert.ok(
      p.sent.some((c: Bag) => c.cmd === 'treeAbort'),
      how
    );
    assert.deepEqual([...new Set(power(p))].sort(), ['L-', 'R-'], how);
  }
});

test('8: the pictures are left out of the lists and read for the entered racers and cars; cars that cannot be read are said', async () => {
  const p = page();
  await open(p);
  for (const e of ['drivers', 'slotcars', 'teams'])
    assert.deepEqual(
      p
        .names('list')
        .filter((x: Bag) => x[1] === e)
        .map((x: Bag) => x[2]),
      [true],
      e
    );
  assert.deepEqual(
    p
      .names('getRecord')
      .map((x: Bag) => x[2])
      .sort(),
    ['c1', 'c2', 'd1', 'd2'],
    'only who is in the race'
  );
  assert.match(JSON.stringify(p.names('static')[0][1].pics), /data:face1.*data:car1/);
  const q = page({
    api: {
      list: async (e: string) => {
        if (e === 'slotcars') throw Error('This collection is too large');
        return [];
      }
    }
  });
  const L = await open(q);
  assert.ok(!L, 'no race without its cars');
  assert.match(q.names('alert')[0][1], /cars could not be read: This collection is too large/);
  assert.equal(q.ctx.state.tab, 'home');
  assert.equal(q.names('clearResume').length, 0);
});

test('12: after an abort the lane card shows the new dial-in, and the pair runs on it', async () => {
  const p = page();
  const L = await open(p, race({ sessionType: 'bracket', ruleProfile: 'dial', qualifySessions: 0 }));
  L.act('call');
  const id = L.ses.plan.lanes.L;
  L.act('abort');
  p.command({ type: 'drag', op: 'dial', entryId: id, us: 1234000, cid: 'c1' });
  assert.match(p.parts.lanes.innerHTML, /1\.234/);
  assert.equal(L.frame().lane.L.dialUs, 1234000);
  L.act('call');
  assert.equal(L.ses.plan.dials.L, 1234000);
});

test('22: the power still goes off after the finish when the run is accepted, run again or undone before that; a new call keeps its power', async () => {
  for (const how of ['accept', 'rerun', 'undo']) {
    const p = page();
    const L = await open(p, race({ ruleProfile: 'cut' }));
    run(p, { L: 60000, R: 70000 });
    p.sent.length = 0;
    L.act(how);
    assert.deepEqual(power(p), [], 'not yet');
    await wait(1200);
    assert.deepEqual(power(p).sort(), ['L-', 'R-'], how);
  }
  const p = page();
  const L = await open(p, race({ ruleProfile: 'cut' }));
  run(p, { L: 60000, R: 70000 });
  L.act('accept');
  L.act('call');
  p.sent.length = 0;
  await wait(1200);
  assert.deepEqual(power(p), []);
});

test('23: the Race Director phone can accept, rerun or stop a run that is held for review', async () => {
  const frame = { ...Sample.frame('finish'), state: 'review', verdict: null, call: null };
  const s = { raceId: 'r1', frame, judged: false, manual: false, canUndo: false, entry: () => true };
  for (const op of ['accept', 'rerun', 'abort']) assert.equal(Screen.refuse({ op, raceId: 'r1', run: frame.runId }, s), '', op);
  assert.notEqual(Screen.refuse({ op: 'abort', raceId: 'r1', run: frame.runId }, { ...s, judged: true }), '');
  const Phone = require('../renderer/dragphone.js');
  const html = Phone.html('director', { dyn: { drag: frame, book: book() }, now: 0, send() {} });
  for (const op of ['accept', 'rerun', 'abort']) assert.match(html, new RegExp(`data-dph-op="${op}">`), op);
  // and in the window: the foul of the phone is in the result before it is accepted
  const p = page();
  const L = await open(p, race({ ruleProfile: 'win' }));
  run(p);
  const cmd = (o: object) => p.command({ type: 'drag', run: L.frame().runId, ...o });
  cmd({ op: 'foul', lane: 'L', foul: 'redLight', cid: 'f1' });
  cmd({ op: 'accept', cid: 'a1' });
  assert.equal(L.ses.judge().winner, 'R');
  cmd({ op: 'accept', cid: 'a2' });
  assert.equal(L.ses.state.runs[0].reason, 'redLight');
});

test('24: a foul called before the abort does not give the stopped run a winner', async () => {
  const p = page();
  const L = await open(p);
  L.act('call');
  L.act('lanefoul', 'L', 'redLight');
  L.act('abort');
  assert.equal(L.review, false);
  assert.ok(!L.ses.judge() || !L.ses.judge().winner);
  L.act('accept');
  assert.equal(L.ses.state.runs.length, 0);
  assert.equal(p.sent.filter((c: Bag) => c.cmd === 'win').length, 0);
  L.act('call');
  L.act('lanefoul', 'L', 'redLight');
  p.emit({ type: 'button', button: 'stop' });
  assert.equal(L.review, false);
  assert.deepEqual(copy(L.pending), {});
});

test('50: behind another tab the second screen still goes back to the race when the next pair is called', async () => {
  const p = page();
  const L = await open(p);
  run(p);
  p.ctx.state.tab = 'database';
  const show = () => p.names('push').at(-1)[1].show;
  L.act('accept');
  assert.equal(show().view, 'result');
  L.act('call');
  await wait(150);
  assert.equal(show().view, '');
});

test('60: a pass that was run again is not the best of today, but it wears the tyres', async () => {
  const p = page();
  p.ctx.DragData.tyreSetsOf = () => [{ id: 'set', compound: 'Soft', passes: 3, life: null }];
  const L = await open(p);
  L.ses.state.entrants.forEach((e: Bag) => (e.tyreSetId = 'set'));
  run(p, { L: 400000, R: 1200000 });
  L.act('rerun');
  L.act('call');
  assert.doesNotMatch(p.parts.lanes.innerHTML, /<i>Best today<\/i><span class="mono">0\.40/);
  assert.match(p.parts.lanes.innerHTML, /Soft · 4 passes/);
});

test('61: the strip record leaves out passes that were run again', async () => {
  const pass = (id: string, etUs: number, o: object = {}) => ({
    id,
    kind: 'pass',
    trackId: 't1',
    eventId: 'old',
    carId: 'c1',
    driverId: 'd1',
    etUs,
    speedMmps: 5000,
    rtUs: 40000,
    fouls: [],
    ...o
  });
  const p = page({
    store: {
      laps: [
        pass('1', 900000, { rerun: true, result: 'rerun' }),
        pass('2', 905000, { result: 'rerun' }),
        pass('3', 910000, { invalid: true }),
        pass('4', 1100000),
        pass('5', 1105000)
      ]
    }
  });
  const L = await open(p);
  await wait(20);
  assert.equal(L.screen.record().us, 1100000);
});

test('66, 70: Enter and Space press a button that was reached with Tab; after a mouse click they stay shortcuts', async () => {
  const p = page();
  const L = await open(p);
  run(p);
  const button = { tagName: 'BUTTON', closest: (s: string) => (s.includes('button') ? {} : null) };
  p.press('Tab');
  for (const k of ['Enter', ' ']) assert.equal(p.press(k, { target: button }).stopped, 0, 'left to the button');
  assert.equal(L.ses.state.runs.length, 0);
  p.press('Enter', { target: { tagName: 'BODY', closest: () => null } });
  assert.equal(L.ses.state.runs.length, 1, 'no button: the shortcut');
  run(p);
  p.press('Tab');
  p.fire('pointerdown', {});
  assert.equal(p.press('Enter', { target: button }).stopped, 1);
  assert.equal(L.ses.state.runs.length, 2);
  L.leave();
  L.alive = false;
  assert.equal(p.on.keydown.size + p.on.pointerdown.size, 0);
});

test('67: the repair pause: once per racer and pair, it holds the shot clock, ends with Continue or by itself, also from the Race Director page', async () => {
  const p = page({
    store: {
      dragprofiles: [
        { id: 'p1', name: 'P', startBy: 'director', shotClockMs: 100, repairPauseMs: 400 },
        { id: 'none', name: 'N', startBy: 'director', repairPauseMs: 0 }
      ]
    }
  });
  const L = await open(p);
  assert.match(p.parts.lanes.innerHTML, /data-dr="repair" data-lane="L"[^>]* disabled/);
  L.act('call');
  assert.match(p.parts.lanes.innerHTML, /data-dr="repair" data-lane="L"[^>]*[^d]>Repair pause/);
  L.act('repair', 'L');
  assert.equal(L.frame().call.kind, 'repair');
  assert.match(p.parts.barin.innerHTML, /Repair pause · Racer A/);
  L.act('arm');
  assert.match(L.msg, /Continue/);
  await wait(200);
  assert.ok(!L.ses.run.snapshot(p.now()).lanes.L.noShow, 'the shot clock waits');
  L.act('resume');
  assert.equal(L.frame().call, null);
  L.act('repair', 'L');
  assert.equal(L.frame().call, null, 'only once');
  p.command({ type: 'drag', op: 'repair', lane: 'R', run: L.frame().runId, cid: 'r1' });
  assert.equal(L.frame().call.kind, 'repair');
  assert.ok(!L.frame().repair.length);
  await wait(300);
  assert.equal(L.repair.lane, 'R');
  await wait(400);
  assert.equal(L.repair, null, 'over by itself');
  assert.ok(L.ses.run.snapshot(p.now()).lanes.L.noShow, 'and the shot clock went on');
  L.leave();
  L.alive = false;
  const q = page({ store: { dragprofiles: [{ id: 'p1', name: 'N', startBy: 'director', repairPauseMs: 0 }] } });
  (await open(q)).act('call');
  assert.doesNotMatch(q.parts.lanes.innerHTML, /data-dr="repair"/);
  const M = q.live();
  M.act('repair', 'L');
  assert.equal(M.repair, null);
});

test('67: an abort ends the repair pause; the pair that is called again does not give a second one', async () => {
  const p = page();
  const L = await open(p);
  L.act('call');
  L.act('repair', 'L');
  L.act('abort');
  assert.equal(L.repair, null);
  assert.notEqual(L.frame().call.kind, 'repair');
  L.act('call');
  assert.deepEqual(copy(L.frame().repair), ['R']);
});

test('71: times typed for a stopped run are gone when a pair is called', async () => {
  const p = page({ settings: { timingHw: 'manual' } });
  const L = await open(p);
  L.act('call');
  L.man['L:et'] = '1.05';
  L.act('abort');
  L.act('call');
  assert.deepEqual(copy(L.man), {});
});

test('72: saving with a stopped run on the strip goes on to the results', async () => {
  const p = page();
  const L = await open(p);
  run(p);
  L.act('accept');
  L.act('call');
  L.act('abort');
  L.act('save');
  await wait(20);
  assert.equal(L.saved, true);
  assert.doesNotMatch(p.parts.barin.innerHTML, /nothing saved/);
  assert.match(p.parts.barin.innerHTML, /Show results/);
});

test('73: a key that is held down works once, and still does not scroll the page', async () => {
  const p = page();
  const L = await open(p);
  for (let i = 0; i < 2; i++) run(p).act('accept');
  assert.equal(L.ses.state.runs.length, 2);
  p.press('u');
  for (let i = 0; i < 4; i++) assert.equal(p.press('u', { repeat: true }).stopped, 1);
  assert.equal(L.ses.state.runs.length, 1);
  assert.equal(p.press(' ', { repeat: true }).stopped, 1);
  assert.equal(p.press('c', { repeat: true, ctrlKey: true }).stopped, 0, 'copying is not ours');
});

test('74: a disqualification is called one', () => {
  const k = (o: object) => Control.stateOf({ lanes: 2, runState: 'judged', names: { L: 'Jeroen' }, ...o }).kicker;
  assert.equal(k({ reason: 'dq', loser: 'L' }), 'Disqualified · Jeroen');
  assert.equal(k({ reason: 'dq', loser: null }), 'Disqualified');
  assert.equal(k({ reason: 'redLight', loser: 'L' }), 'Red light · Jeroen');
  assert.equal(k({ reason: 'redLight', loser: null }), 'Red light');
});

test('75: nothing changes the race while its results are being saved', async () => {
  let answer: (id: string) => void = () => {};
  const p = page({ api: { saveSession: () => new Promise(r => (answer = r)) } });
  const L = await open(p, race({ bestOf: 1 }));
  run(p);
  L.act('accept');
  await wait(20);
  assert.equal(L.saving, true);
  for (const a of ['undo', 'call', 'next', 'swap', 'home', 'newsession']) L.act(a);
  await wait(10);
  assert.equal(L.alive, true);
  assert.equal(L.ses.state.runs.length, 1);
  assert.match(L.msg, /being saved/);
  p.command({ type: 'drag', op: 'undo', cid: 'u1' });
  p.command({ type: 'drag', op: 'dial', entryId: L.ses.state.entrants[0].id, us: 1100000, cid: 'd1' });
  assert.equal(L.ses.state.entrants[0].dialUs, null);
  assert.match(p.names('push').at(-1)[1].acks.at(-1)[2], /being saved/);
  answer('s1');
  await wait(20);
  assert.equal(L.saved, true);
  assert.equal(L.ses.state.passes.length, 2);
});

test('96: a phone says that the race was closed, until the next race', () => {
  const file = require.resolve('../renderer/dragphone.js');
  let closed: () => void = () => {};
  (globalThis as Bag).api = { onLiveClosed: (f: () => void) => (closed = f) };
  delete require.cache[file];
  const Phone = require(file);
  const f = Sample.frame('called'),
    c = (frame: object) => ({ dyn: { drag: frame, book: book() }, now: 0, authed: true, send() {} });
  Phone.tilesHtml({ frame: f, locked: false });
  assert.doesNotMatch(Phone.html('dial', c(f)), /closed/);
  closed();
  for (const pg of ['dial', 'director', 'pairs', 'slips', 'board'])
    assert.match(Phone.html(pg, c(f)), /was closed on the race computer/, pg);
  assert.doesNotMatch(Phone.html('director', c(f)), /<button/);
  assert.equal(Phone.airFacts(f), '');
  assert.equal(Phone.phaseWords(f), 'Closed');
  assert.doesNotMatch(Phone.html('director', c({ ...f, at: f.at + 1 })), /was closed/);
  delete (globalThis as Bag).api;
  delete require.cache[file];
});

test('110: when both cars are staged only the voice stops', async () => {
  const p = page();
  const L = await open(p);
  L.act('call');
  const all = p.names('stopAll').length;
  stage(p);
  assert.equal(p.names('stopVoice').length, 1);
  assert.equal(p.names('stopAll').length, all);
});

test('115: a reaction of just under a second is not a perfect light', () => {
  assert.equal(Calls.speakRt(999400), 'point nine nine nine');
  assert.equal(Calls.speakRt(999700), '1.000');
  assert.equal(Calls.speakRt(-999700), 'minus 1.000');
});

test('118: after a restart the log keeps the clock times of before', async () => {
  const p = page();
  const L = await open(p);
  run(p);
  L.act('accept');
  await wait(20);
  const snap = p.names('saveResume').at(-1)[1],
    drag = snap.race.drag;
  assert.equal(drag.timeOrigin, performance.timeOrigin);
  const line = drag.state.log.at(-1),
    ran = drag.state.runs[0];
  drag.timeOrigin -= 3600000; // (the app was started an hour earlier)
  const q = page();
  const M = await open(q, race({}, { resume: snap }));
  assert.equal(M.ses.state.log.at(-1).at, line.at - 3600e6);
  assert.equal(M.ses.state.runs[0].at, ran.at - 3600e6);
  delete drag.timeOrigin;
  const N = await open(page(), race({}, { resume: snap }));
  assert.equal(N.ses.state.log.at(-1).at, line.at, 'a recovery without it stays as it is');
});
test('the win light goes along with every change of the result, and off when there is no winner', async () => {
  const wins = (p: Bag) => p.sent.filter((c: Bag) => c.cmd === 'win').map((c: Bag) => c.lane);
  const p = page();
  const L = await open(p);
  run(p);
  assert.deepEqual(wins(p), ['L']);
  L.act('lanefoul', 'L', 'deslot');
  assert.equal(L.ses.judge().winner, 'R');
  assert.deepEqual(wins(p), ['L', 'R']);
  L.act('revert');
  assert.deepEqual(wins(p), ['L', 'R', 'L']);
  L.ses.setChange({ rerun: true });
  L.act('foul'); // (any change of the page)
  assert.deepEqual(wins(p), ['L', 'R', 'L', null]);
});

test('after an abort the bar offers no Enter, and nothing waits for Accept', async () => {
  const p = page();
  const L = await open(p);
  L.act('call');
  stage(p);
  L.act('arm');
  L.act('abort');
  assert.match(p.parts.barin.innerHTML, /nothing saved/);
  assert.doesNotMatch(p.parts.barin.innerHTML, /Enter saves it/);
  run(p);
  assert.match(p.parts.barin.innerHTML, /Enter saves it/);
});

test('a pair that was called before an update is raced on its class indexes', async () => {
  const P0 = require('../renderer/drag/profile.js');
  const store = {
    dragprofiles: [{ ...P0.ready('index'), id: 'ix', name: 'IX' }],
    raceclasses: [
      { id: 'k1', name: 'A', indexEt: 1.2 },
      { id: 'k2', name: 'B', indexEt: 1.0 }
    ],
    slotcars: [
      { id: 'c1', name: 'Car 1', raceClass: 'k1', dialIn: 1.1 },
      { id: 'c2', name: 'Car 2', raceClass: 'k2', dialIn: 1.1 }
    ]
  };
  const p = page({ store });
  const L = await open(p, race({ ruleProfile: 'ix' }));
  L.act('call');
  const dials = copy(L.ses.plan.dials);
  assert.ok(Object.keys(dials).length === 2);
  await wait(20);
  const snap = p.names('saveResume').at(-1)[1];
  snap.race.drag.state.current.dials = {}; // (as 0.10.0 wrote it)
  const M = await open(page({ store }), race({ ruleProfile: 'ix' }, { resume: snap }));
  M.act('call');
  assert.deepEqual(copy(M.ses.plan.dials), dials);
});
export type {};

test('the commentary of a whole pair: the calls come in the order they have to be heard, stops and waiting included', async () => {
  let there = true;
  const p = page();
  const L = await open(p, race({ audioSet: 'a1', bestOf: 3 }));
  L.source.connected = () => there;
  const said = () =>
    p.log
      .splice(0)
      .filter((x: Bag) => x[0] === 'say')
      .map((x: Bag) => x[2]);
  L.act('call');
  assert.deepEqual(said(), ['prerace', 'dragphase', 'dragcall'], 'get ready first: it does not wipe out what follows');
  p.emit({ type: 'button', button: 'callR' });
  L.act('resume');
  assert.deepEqual(said(), ['draglanecall', 'dragresume']);
  L.act('abort');
  assert.deepEqual(said(), ['dragstop']);
  run(p);
  let calls = said();
  assert.deepEqual(
    calls.filter((c: string) => !/staged/.test(c)),
    ['dragcall', 'dragmov', 'dragrun', 'dragrun'],
    'nothing begins a second time'
  );
  L.act('bye', 'R');
  assert.deepEqual(said(), ['dragchanged']);
  L.act('revert');
  assert.deepEqual(said(), ['dragchanged']);
  L.act('rerun');
  assert.deepEqual(said(), ['dragrerun']);
  L.act('swap');
  L.act('swap');
  assert.deepEqual(said(), ['dragswap', 'dragswap']);
  L.act('call');
  said();
  L.act('repair', 'L');
  L.act('resume');
  assert.deepEqual(said(), ['dragrepair', 'dragresume']);
  L.act('lanefoul', 'R', 'noShow');
  assert.deepEqual(
    said().filter((c: string) => c === 'dragout'),
    ['dragout']
  );
  L.act('abort');
  run(p);
  said();
  L.act('accept');
  calls = said();
  assert.deepEqual(calls, ['dragscore', 'dragondeck']);
  L.act('undo');
  assert.deepEqual(said(), ['dragundo']);
  run(p);
  L.act('accept');
  said();
  await wait(150);
  there = false;
  await wait(150);
  there = true;
  await wait(150);
  assert.deepEqual(said(), ['draglost', 'dragback']);
  p.emit({ type: 'button', button: 'stop' });
  assert.deepEqual(said(), ['dragstop'], 'also between two pairs');
  L.act('resume');
  run(p);
  L.act('accept');
  run(p);
  said();
  L.act('accept');
  assert.deepEqual(said(), ['dragfinal', 'dragover']);
});
