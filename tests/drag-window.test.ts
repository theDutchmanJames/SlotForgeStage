// The race window of SlotForge Stage (renderer/race.ts) run for real against a stand-in page and app interface: what must hold whatever the window looks
// like. The computer stays awake during a race and is let go after it; a race that never started is not kept; an interrupted race comes back from its
// checkpoint; the results are saved once and are not lost when saving fails; the second screens get the race and get all of it
// again when they ask; the commentary never breaks the race and stops with it; the hardware is left safe; TrackMate gives an ET.
const { test, afterEach } = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const R = path.join(__dirname, '..') + '/';
const LiveShare = require('../renderer/liveshare.js');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const copy = (v: unknown) => JSON.parse(JSON.stringify(v));

const pages: { live(): any }[] = []; // any: the race window (live)
// a page with the race window's scripts; over: other settings, records or app calls
function page(over: { settings?: Record<string, unknown>; store?: Record<string, unknown[]>; api?: Record<string, unknown> } = {}) {
  const log: [name: string, ...args: any[]][] = []; // any: what the app interface was given
  const cbs: { resync: (() => void)[] } = { resync: [] };
  const store: Record<string, unknown[]> = {
    drivers: [
      { id: 'd1', name: 'Jeroen' },
      { id: 'd2', name: 'Sanne' }
    ],
    slotcars: [
      { id: 'c1', name: 'Pro Stock 1' },
      { id: 'c2', name: 'Pro Stock 2' }
    ],
    audiosets: [{ id: 'a1', name: 'Club', calls: {} }],
    ...over.store
  };
  const note =
    (name: string, answer?: unknown) =>
    (...a: unknown[]) => {
      a.forEach(v => typeof v !== 'function' && structuredClone(v)); // (Electron refuses what cannot be cloned)
      log.push([name, ...a.map(v => (typeof v === 'function' ? v : copy(v ?? null)))]);
      return answer;
    };
  const api: Record<string, unknown> = {
    list: async (e: string) => copy(store[e] || []),
    setSettings: async (p: object) => {
      log.push(['setSettings', copy(p)]);
      return { ...ctx.state.settings, ...p };
    },
    raceAwake: note('awake', Promise.resolve(true)),
    saveResume: note('saveResume', Promise.resolve(true)),
    clearResume: note('clearResume', Promise.resolve(true)),
    saveSession: note('saveSession', Promise.resolve('s1')),
    rescueResults: note('rescue', Promise.resolve({ saved: true, path: 'C:/rescued.json' })),
    liveStatic: note('static'),
    livePush: note('push'),
    liveClosed: note('closed'),
    onLiveResync: (f: () => void) => {
      cbs.resync.push(f);
      return () => cbs.resync.splice(cbs.resync.indexOf(f), 1);
    },
    ...over.api
  };
  const parts: Record<string, any> = {}; // any: a stand-in element
  const el = () => ({ innerHTML: '', dataset: {}, style: { setProperty() {} }, contains: () => false });
  const host = {
    innerHTML: '',
    isConnected: true,
    querySelector: (s: string) => {
      const m = /data-dr-part="(\w+)"/.exec(s);
      return m ? (parts[m[1]] ||= el()) : null;
    },
    querySelectorAll: () => []
  };
  const keys = new Set<(ev: unknown) => void>();
  const document = {
    getElementById: () => host,
    querySelector: () => null,
    activeElement: null,
    addEventListener: (_t: string, f: (ev: unknown) => void) => keys.add(f),
    removeEventListener: (_t: string, f: (ev: unknown) => void) => keys.delete(f)
  };
  const ctx: any = vm.createContext({
    // any: the page's globals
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
    Dialog: {
      alert: note('alert', Promise.resolve()),
      confirm: note('confirm', Promise.resolve(true))
    },
    Sound: { normalize: (x: object) => x, say: note('say'), stop: note('stopTalk'), resetCool: note('resetCool') },
    state: { tab: 'race', race: null, settings: { timingHw: 'manual', ...over.settings } }
  });
  ctx.window = ctx;
  for (const f of require('./renderer-scripts.cjs').expand(['carmakers.js', 'audiocalls.js', 'hardware.js', 'race.js']))
    if (f !== 'dialogs.js') vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
  const live = () => vm.runInContext('live', ctx);
  const names = (n: string) => log.filter(x => x[0] === n);
  const p = { ctx, log, names, live, cbs, parts, keys, host };
  pages.push(p);
  return p;
}
type Page = ReturnType<typeof page>;
const strip = { id: 't1', name: 'Clubhouse Strip', scale: '1:24', timedFt: 660, lanes: 2 };
const race = (extra: object = {}) => ({
  setup: { id: 'x1', name: 'Club Night', sessionType: 'match', bestOf: 1, track: 't1', audioSet: 'a1', askConditions: 'no' },
  track: strip,
  rows: [
    { driverId: 'd1', carId: 'c1' },
    { driverId: 'd2', carId: 'c2' }
  ],
  ...extra
});
async function open(p: Page, r: object = race()) {
  p.ctx.state.race = r;
  p.ctx.state.tab = 'race';
  await vm.runInContext('renderRace()', p.ctx);
  assert.ok(p.live() && p.live().alive, 'the race window is open');
  return p.live();
}
// one pair on typed slips, up to its verdict
function runPair(p: Page) {
  const L = p.live();
  L.act('call');
  Object.assign(L.man, { 'L:rt': '0.050', 'L:et': '1.0874', 'R:rt': '0.071', 'R:et': '1.1012' });
  L.act('arm');
  assert.ok(L.ses.judge(), 'the pair is judged');
}
const close = (p: Page) => {
  p.live().leave();
  p.live().alive = false;
};
// (a check that fails leaves its race open: its timers would keep the test running for ever)
afterEach(() => pages.splice(0).forEach(p => p.live() && p.live().alive && (p.live().leave(), (p.live().alive = false))));

test('a race that never started is not kept: no checkpoint, the computer may sleep, leaving its tab closes it', async () => {
  const p = page();
  const L = await open(p);
  assert.equal(L.phase, 'ready');
  assert.equal(vm.runInContext('raceActive()', p.ctx), false);
  await wait(20);
  assert.equal(p.names('saveResume').length, 0, 'Home must not offer a race that never started');
  assert.equal(p.names('awake').length, 0);
  L.act('call');
  assert.equal(L.phase, 'running');
  assert.equal(vm.runInContext('raceActive()', p.ctx), true);
  assert.equal(p.names('saveResume').length, 1, 'the first pair is kept');
  close(p);
});

test('the computer stays awake from the first pair until the results are saved, or the race is left', async () => {
  const p = page();
  const L = await open(p);
  L.act('call');
  assert.deepEqual(
    p.names('awake').map(x => x[1]),
    [true]
  );
  L.act('abort');
  assert.equal(L.phase, 'between');
  assert.equal(p.names('awake').length, 1, 'still awake between two runs');
  runPair(p);
  L.act('accept');
  await wait(30);
  assert.equal(L.saved, true);
  assert.deepEqual(
    p.names('awake').map(x => x[1]),
    [true, false],
    'saved: it may sleep again'
  );
  close(p);
  const q = page();
  (await open(q)).act('call');
  close(q);
  assert.deepEqual(
    q.names('awake').map(x => x[1]),
    [true, false],
    'left in the middle of a run: it may sleep again'
  );
  assert.equal(q.keys.size, 0, 'the race keys are gone');
});

test('an interrupted race comes back from its checkpoint: the passes, the pair that was on, one storage id', async () => {
  const p = page();
  const L = await open(p, race({ setup: { ...race().setup, bestOf: 3 } }));
  runPair(p);
  L.act('accept');
  L.act('call'); // (a pair is on when the app stops)
  await wait(20);
  const snaps = p.names('saveResume');
  const snap = snaps[snaps.length - 1][1];
  assert.equal(snap.race.setup.name, 'Club Night');
  close(p);
  // the app starts again; Home gives the race back with its snapshot (landing.ts, resumego)
  const q = page();
  const M = await open(q, { setup: snap.race.setup, track: snap.race.track, rows: snap.race.rows, resume: snap });
  assert.equal(M.phase, 'between', 'it waits for the director');
  assert.equal(vm.runInContext('raceActive()', q.ctx), true, 'and it is kept behind another tab');
  assert.equal(M.ses.state.passes.length, 2);
  assert.ok(M.ses.state.current, 'the pair that was on is called again');
  await wait(20);
  runPair(q);
  M.act('accept');
  if (!M.ses.state.done) {
    runPair(q);
    M.act('accept');
  }
  await wait(30);
  const saved = q.names('saveSession');
  assert.equal(saved.length, 1);
  assert.equal(saved[0][1].saveKey, snap.race.drag.storageRunId, 'the same storage id: main never keeps the race twice');
  assert.equal(saved[0][1].resumed, 1);
  close(q);
});

test('a recovery that cannot be read is a new race: the director is told, and nothing is written before the first pair', async () => {
  for (const drag of [undefined, { storageRunId: 'old', state: { passes: 5 } }]) {
    const p = page();
    const L = await open(p, race({ resume: { v: 1, race: { drag } } }));
    assert.equal(L.phase, 'ready');
    assert.match(L.msg, /could not be brought back/);
    await wait(20);
    assert.equal(p.names('saveResume').length, 0);
    runPair(p);
    L.act('accept');
    await wait(30);
    assert.equal(L.saved, true);
    assert.notEqual(p.names('saveSession')[0][1].saveKey, 'old');
    close(p);
  }
});

test('the results are saved once; the recovery goes', async () => {
  const p = page();
  const L = await open(p, race());
  runPair(p);
  L.act('foul'); // (Change…)
  assert.ok(L.review && p.parts.review.innerHTML, 'the director judges the pair');
  L.act('accept');
  assert.ok(
    !L.review && !p.parts.review.innerHTML && p.parts.lanes.innerHTML + p.parts.over.innerHTML,
    'the review closes, and the page is not left empty'
  );
  L.finish(); // (pressed again while it is being saved)
  await wait(30);
  L.act('save');
  L.finish();
  await wait(10);
  const saved = p.names('saveSession');
  assert.equal(saved.length, 1);
  assert.equal(saved[0][2].length, 2, 'a pass per lane');
  assert.equal(saved[0][1].kind, 'drag');
  assert.equal(p.names('clearResume').length, 1);
  assert.equal(L.phase, 'finished');
  close(p);
});

test('saving that fails loses nothing: the race stays, the results go to a file, and another try saves the same race', async () => {
  let fail = true;
  const p = page({
    api: {
      saveSession: async (s: unknown, l: unknown) => {
        p.log.push(['saveSession', copy(s), copy(l)]);
        if (fail) throw Error('the disk is full');
        return 's1';
      }
    }
  });
  const L = await open(p);
  runPair(p);
  L.act('accept');
  await wait(30);
  assert.equal(L.saved, false);
  assert.ok(L.msg.includes('the disk is full') && L.msg.includes('Nothing is lost'), L.msg);
  assert.equal(p.names('clearResume').length, 0, 'the recovery stays');
  assert.equal(vm.runInContext('raceActive()', p.ctx), true);
  assert.deepEqual(
    p.names('awake').map(x => x[1]),
    [true],
    'the computer stays awake while the results wait'
  );
  assert.ok(p.parts.barin.innerHTML.includes('data-dr="rescue"'), 'Save to a file is offered');
  L.act('rescue');
  await wait(10);
  const file = p.names('rescue');
  assert.equal(file.length, 1);
  assert.ok(Array.isArray(file[0][1].standings) && file[0][2].length === 2);
  assert.ok(L.msg.includes('C:/rescued.json'));
  fail = false;
  L.act('save');
  await wait(30);
  assert.equal(L.saved, true);
  const saved = p.names('saveSession');
  assert.equal(saved.length, 2);
  assert.equal(saved[0][1].saveKey, saved[1][1].saveKey);
  assert.equal(p.names('clearResume').length, 1);
  close(p);
});

test('leaving on purpose before a pass was run clears the recovery; the second screen is told', async () => {
  const p = page();
  const L = await open(p);
  L.act('call');
  L.act('home');
  await wait(20);
  assert.equal(p.ctx.state.race, null);
  assert.equal(p.ctx.state.tab, 'home');
  assert.equal(p.names('clearResume').length, 1);
  assert.equal(p.names('closed').length, 1);
  assert.equal(L.alive, false);
});

test('the second screens get the race: numbered messages that fit, the phase for the main process, everything again on request', async () => {
  const p = page();
  const L = await open(p);
  await wait(150);
  L.act('call');
  await wait(200);
  assert.equal(p.names('static').length, 1);
  const raceId = p.names('static')[0][1].raceId;
  const take = (from: number) => {
    let dyn: any = null; // any: the state main keeps (main.ts live:push)
    for (const [, d] of p.names('push').slice(from)) {
      const r = LiveShare.applyDynamic(dyn, d);
      assert.ok(r.ok, 'the message fits');
      dyn = r.state;
    }
    return dyn;
  };
  const dyn = take(0);
  assert.equal(dyn.raceId, raceId);
  assert.equal(dyn.phase, 'running', 'main waits with backups, updates and settings while this says a race is on');
  assert.ok(dyn.drag.runId && dyn.drag.lane.L.name && dyn.drag.lane.R.name, 'the pair and the run');
  assert.ok(dyn.book && Array.isArray(dyn.book.slips), 'the time slips');
  const sent = p.names('push').length;
  p.cbs.resync.forEach(f => f());
  await wait(150);
  assert.equal(p.names('static').length, 2);
  assert.equal(take(sent).raceId, p.names('static')[1][1].raceId);
  // parked behind another tab it still publishes, but does not paint
  p.ctx.state.tab = 'home';
  p.parts.barin.innerHTML = 'parked';
  const before = p.names('push').length;
  L.act('abort');
  await wait(150);
  assert.ok(p.names('push').length > before);
  assert.equal(p.parts.barin.innerHTML, 'parked');
  p.ctx.state.tab = 'race';
  L.repaintNow();
  assert.notEqual(p.parts.barin.innerHTML, 'parked');
  close(p);
  const n = p.names('push').length;
  await wait(120);
  assert.equal(p.names('push').length, n, 'nothing after the race was left');
  assert.equal(p.cbs.resync.length, 0);
});

test('the commentary: a new race silences the old one, leaving stops it, and a voice that fails never breaks the race', async () => {
  const p = page();
  p.ctx.Sound.say = () => {
    p.log.push(['say']);
    throw Error('no voice');
  };
  const L = await open(p);
  assert.equal(p.names('stopTalk').length, 1);
  assert.equal(p.names('resetCool').length, 1);
  runPair(p);
  L.act('accept');
  await wait(30);
  assert.ok(p.names('say').length > 0, 'it was asked to speak');
  assert.equal(L.saved, true, 'and the race went on to its results');
  const n = p.names('stopTalk').length;
  close(p);
  assert.equal(p.names('stopTalk').length, n + 1);
});

test('the hardware is left safe: the tree stopped, the lane power off, the source let go, also when the source fails', async () => {
  const p = page({ settings: { timingHw: 'rig' } });
  const sent: any[] = []; // any: run commands
  let off = 0,
    broken = false;
  p.ctx.Devices.register({
    id: 'rig',
    name: 'Rig',
    note: '',
    caps: { tree: 'board', beams: true, rt: true, et: true, keys: 'none', manual: false, autoStage: true },
    connected: () => true,
    bind: () => ({
      send: (c: unknown) => {
        sent.push(copy(c));
        if (broken) throw Error('the port is gone');
      },
      off: () => off++,
      status: () => ({ text: 'Rig', tone: 'on' })
    })
  });
  const L = await open(p);
  L.act('call');
  L.act('arm');
  assert.ok(
    sent.some(c => c.cmd === 'tree'),
    'the tree was started'
  );
  broken = true;
  sent.length = 0;
  close(p);
  assert.ok(sent.some(c => c.cmd === 'treeAbort'));
  assert.deepEqual(
    sent
      .filter(c => c.cmd === 'power')
      .map(c => [c.lane, c.on])
      .slice(-2),
    [
      ['L', false],
      ['R', false]
    ]
  );
  assert.equal(off, 1);
});

test('a device that drops out in the middle of a race: said at once, the race goes on, and it may connect itself again', async () => {
  const p = page({ settings: { timingHw: 'trackmate' } });
  const link = { connected: true, onSensor: () => () => {} };
  p.ctx.Trackmate = { link };
  const L = await open(p);
  L.act('call');
  await wait(80);
  assert.equal(L.linkFault, '');
  link.connected = false;
  await wait(80);
  assert.equal(L.linkFault, 'trackmate', 'app.ts lets hwdetect connect exactly this device again during the race');
  assert.match(L.msg, /lost its connection/);
  assert.equal(L.alive, true);
  assert.ok(L.ses.plan, 'the pair is still there');
  link.connected = true;
  await wait(80);
  assert.equal(L.linkFault, '');
  assert.match(L.msg, /connected again/);
  close(p);
});

test('a cable that drops during a run: not "nothing is lost", and what the source says itself stays', async () => {
  for (const own of ['', 'Abort the run and call the pair again.']) {
    const p = page({ settings: { timingHw: 'rig' } });
    let on = true,
      power = true,
      emit: (e: unknown) => void = () => {};
    p.ctx.Devices.register({
      id: 'rig',
      name: 'Rig',
      note: '',
      caps: { tree: 'board', beams: true, rt: true, et: true, keys: 'none', manual: false, autoStage: true },
      connected: () => on,
      bind: (c: { emit: typeof emit }) => {
        emit = c.emit;
        return { send() {}, off() {}, info: () => ({ power }), status: () => ({ text: 'Rig', tone: 'on' }) };
      }
    });
    const L = await open(p),
      told: { power?: boolean }[] = [],
      tell = L.ses.setSource;
    L.ses.setSource = (x: { power?: boolean }) => (told.push(x), tell(x));
    power = false;
    emit({ type: 'status' });
    assert.equal(told.at(-1)?.power, false, 'what the board says later about its relays reaches the race');
    await wait(80); // (the window has seen that the source is there)
    L.act('call');
    for (const lane of ['L', 'R'])
      for (const role of ['prestage', 'stage'])
        emit({ type: 'sensor', ev: { lane, role, edge: 'block', us: Math.round(performance.now() * 1000) } });
    L.act('arm');
    assert.equal(L.ses.run.state, 'tree');
    if (own) emit({ type: 'fault', text: own });
    on = false;
    await wait(80);
    assert.match(L.msg, own ? /^Abort the run/ : /during the run, so a time may be missing/);
    on = true;
    await wait(80);
    assert.match(L.msg, own ? /^Abort the run/ : /connected again/);
    close(p);
  }
});

// (left, right: the sensors of the two lanes, as chosen on the TrackMate page)
const trackmateRun = async (tmLaneMap: number[] | undefined, left: number, right: number) => {
  const p = page({
    settings: { timingHw: 'trackmate', ...(tmLaneMap ? { tmLaneMap } : {}) },
    store: { dragprofiles: [{ id: 'p1', name: 'Pro', tree: 'pro', startBy: 'director' }] }
  });
  let sensor: (s: { lane: number; on: boolean; at: number }) => void = () => {};
  p.ctx.Trackmate = {
    laneMap: require('../renderer/trackmate.js').laneMap,
    link: { connected: true, onSensor: (f: typeof sensor) => ((sensor = f), () => {}) }
  };
  const L = await open(p, race({ setup: { ...race().setup, ruleProfile: 'p1' } }));
  L.act('call');
  L.act('arm');
  for (let i = 0; i < 100 && L.ses.run.state !== 'running'; i++) await wait(20);
  assert.equal(L.ses.run.state, 'running');
  const greens = L.ses.run.result().lanes;
  const at = (lane: 'L' | 'R', et: number) => (greens[lane].green + et * 1000) / 1000;
  if (tmLaneMap && left > 1) sensor({ lane: 0, on: true, at: at('L', 900) }); // (a sensor that counts for another lane)
  sensor({ lane: left, on: true, at: at('L', 1100) });
  sensor({ lane: right, on: true, at: at('R', 1180) });
  L.ses.finishCommands();
  const v = L.ses.judge();
  assert.ok(v, 'the run is judged, state ' + L.ses.run.state);
  assert.equal(v.perLane.L.et, 1100000);
  assert.equal(v.perLane.R.et, 1180000);
  assert.equal(v.winner, 'L');
  close(p);
};
test('TrackMate: its lane sensors are the finish beams, the ET runs from the green', () => trackmateRun(undefined, 0, 1));
test('TrackMate: a sensor counts for the lane chosen on its page', async () => {
  await trackmateRun([1, 0, 2, 3, 4, 5, 6, 7], 1, 0);
  await trackmateRun([4, 1, 2, 3, 0, 5, 6, 7], 4, 1);
});

test('what the window sends as its recovery is taken by the real storage, and a refusal is shown', async () => {
  const { validResume } = require('../main/storage-lifecycle.js');
  const p = page();
  await open(p);
  runPair(p);
  p.live().act('accept');
  await wait(20);
  const sent = p.names('saveResume');
  assert.ok(sent.length);
  sent.forEach(x => assert.equal(validResume(x[1]), true));
  const last = sent[sent.length - 1][1];
  assert.equal(last.trackName, 'Clubhouse Strip');
  assert.ok(last.name && last.race.storageRunId);
  close(p);
  const no = page({ api: { saveResume: async () => false } });
  await open(no);
  runPair(no);
  no.live().act('accept');
  await wait(20);
  assert.equal(no.live().cpFail, true);
  close(no);
});

test('a result that is not accepted yet is not thrown away by C, N, saving or leaving', async () => {
  const p = page();
  await open(p, race({ setup: { ...race().setup, bestOf: 5 } }));
  runPair(p);
  const L = p.live();
  for (const a of ['call', 'next', 'save', 'home', 'endstep']) {
    L.act(a);
    assert.ok(L.ses.judge(), a);
    assert.match(L.msg, /not accepted yet/, a);
  }
  L.act('accept');
  assert.equal(L.ses.state.passes.length, 2);
  close(p);
});

test('a rain delay holds the next pair, never the pair on the strip; it ends by itself or is skipped', async () => {
  const p = page({ store: { trackweather: [{ id: 'w1', name: 'Wet', rainChance: 100, rainMin: 20 }] } });
  const L = await open(p, race({ setup: { ...race().setup, bestOf: 3, trackWeather: 'w1' } }));
  const base = new Date(2026, 5, 1, 20, 0, 0).getTime(),
    Home = require('../renderer/draghome.js'),
    rains = (ms: number) => Home.rainAt({ id: 'w1', rainChance: 100, rainMin: 20 }, new Date(ms));
  p.ctx.DragHome = { rainAt: (w: object, d: Date) => Home.rainAt(w, new Date(+d)) };
  // a dry minute with rain after it
  let dry = base;
  while (rains(dry)) dry += 60000;
  let wet = dry;
  while (!rains(wet)) wet += 60000;
  // (the window looks at the real clock itself: it is told the time here)
  const clock = (ms: number) => vm.runInContext(`Date.now = () => ${ms}`, p.ctx);
  clock(dry);
  L.checkRain();
  assert.equal(L.rain, 0);
  L.act('call');
  assert.ok(L.ses.busy(), 'dry: the pair is called');
  clock(wet);
  L.checkRain();
  assert.ok(L.rain > wet);
  Object.assign(L.man, { 'L:rt': '0.050', 'L:et': '1.0874', 'R:rt': '0.071', 'R:et': '1.1012' });
  L.act('arm');
  assert.ok(L.ses.judge(), 'the pair on the strip finishes');
  L.act('accept');
  assert.equal(L.ses.state.runs.length, 1);
  L.act('call');
  assert.equal(L.ses.busy(), false, 'the next pair waits');
  assert.equal(L.frame().call.kind, 'rain', 'the other screens say why');
  L.act('rainskip');
  assert.equal(L.rain, 0);
  L.act('call');
  assert.ok(L.ses.busy(), 'Go on anyway');
  L.act('abort');
  L.rainSkip = 0;
  L.checkRain();
  assert.ok(L.rain);
  let after = L.rain;
  while (rains(after)) after += 60000;
  clock(after);
  L.checkRain();
  assert.equal(L.rain, 0, 'over by itself');
  close(p);
});

// a board with buttons, as race.ts sees it
async function buttons(settings: Record<string, unknown> = {}, prof: Record<string, unknown> = {}) {
  const p = page({
    settings: { timingHw: 'rig', ...settings },
    store: { dragprofiles: [{ id: 'p1', name: 'P', tree: 'pro', startBy: 'director', ...prof }] }
  });
  const hw: any = { sent: [], halted: false, held: false, emit: null }; // any: the pretend board
  p.ctx.Devices.register({
    id: 'rig',
    name: 'Rig',
    note: '',
    caps: { tree: 'board', beams: true, rt: true, et: true, keys: 'none', manual: false, autoStage: true },
    connected: () => true,
    bind: (c: any) => {
      // any: the context of the race
      hw.emit = c.emit;
      return {
        send: (x: any) => {
          // any: a run command; both cars roll in when the staging opens
          hw.sent.push(copy(x));
          if (x.cmd === 'state' && x.state === 'prestage')
            setTimeout(() => {
              for (const lane of ['L', 'R'])
                for (const role of ['prestage', 'stage']) c.emit({ type: 'sensor', ev: { lane, role, edge: 'block', us: c.now() } });
            }, 5);
        },
        off: () => {},
        status: () => ({ text: 'Rig', tone: 'on' }),
        stopped: () => hw.halted,
        resume: () => {
          if (hw.held) return false;
          hw.halted = false;
          hw.emit({ type: 'stopped', on: false });
          return true;
        }
      };
    }
  });
  const L = await open(p, race({ setup: { ...race().setup, ruleProfile: 'p1' } }));
  const press = (button: string) => hw.emit({ type: 'button', button });
  return { p, L, hw, press };
}

test('the stop button ends the run, and nothing starts until Continue', async () => {
  const { p, L, hw, press } = await buttons();
  L.act('call');
  await wait(30);
  L.act('arm');
  assert.equal(L.ses.run.state, 'tree');
  hw.sent.length = 0;
  hw.halted = hw.held = true;
  press('stop');
  assert.equal(L.stopped, true);
  assert.equal(L.ses.run.state, 'aborted');
  assert.ok(hw.sent.some((c: any) => c.cmd === 'treeAbort')); // any: a run command
  assert.equal(L.frame().call.kind, 'stop', 'every screen says so');
  L.act('call');
  assert.equal(L.ses.busy(), false);
  assert.match(L.msg, /Continue/);
  L.act('resume');
  assert.equal(L.stopped, true, 'still pressed');
  hw.held = false;
  L.act('resume');
  assert.equal(L.stopped, false);
  L.act('call');
  assert.equal(L.ses.busy(), true);
  close(p);
});

test('a lane call holds the start before the tree and does nothing once it runs; it can be shown only, or off', async () => {
  const { p, L, press } = await buttons({}, { startBy: 'countdown', countdownMs: 100, repairPauseMs: 20 });
  L.act('call');
  press('callR');
  assert.equal(L.frame().call.kind, 'lanecall');
  await wait(250);
  assert.ok(!['tree', 'running'].includes(L.ses.run.state), 'it waits, also longer than a repair pause');
  L.act('arm');
  assert.match(L.msg, /Continue/);
  L.act('resume');
  assert.equal(L.frame().call, null);
  L.act('arm');
  for (let i = 0; i < 100 && !['tree', 'running'].includes(L.ses.run.state); i++) await wait(10);
  assert.ok(['tree', 'running'].includes(L.ses.run.state));
  press('callL');
  assert.deepEqual(copy(L.calls), {}, 'too late');
  close(p);
  for (const how of ['show', 'off']) {
    const b = await buttons({ laneCall: how });
    b.L.act('call');
    b.press('callL');
    assert.equal(b.L.frame().call, null);
    assert.equal(/calls/.test(b.L.msg), how === 'show');
    close(b.p);
  }
});

test('the buttons next pair and swap lanes; a call between the pairs holds the next one too', async () => {
  const { p, L, press } = await buttons();
  const before = copy(L.ses.upcoming(1)[0].lanes);
  press('swap');
  const after = copy(L.ses.upcoming(1)[0].lanes);
  assert.deepEqual([after.L, after.R], [before.R, before.L]);
  press('callL');
  press('next');
  assert.equal(L.ses.busy(), false);
  L.act('resume');
  press('next');
  assert.equal(L.ses.busy(), true);
  press('next');
  assert.equal(L.ses.busy(), true, 'a second press does nothing');
  close(p);
});
