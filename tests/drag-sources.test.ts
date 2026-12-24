// SlotForge Stage timing sources (renderer/dragsources.ts, devices.ts) with a drag session: the virtual SlotForge Stage board (stagesim.ts, the
// protocol of stagelink.ts) runs the tree and times the beams; board µs map to the app clock; the reaction time and the ET come out exact; a red
// light, the win light; manual entry and the finish judge through the app's own tree; the registry and the choice of source.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const g: any = globalThis; // any: the page globals the modules read
g.StageLink = require('../renderer/stagelink.js');
g.StageSim = require('../renderer/stagesim.js');
g.DragStrip = require('../renderer/drag/strip.js');
g.Hardware = require('../renderer/hardware.js');
const Devices = require('../renderer/devices.js');
g.Devices = Devices;
const Sources = require('../renderer/dragsources.js');
const Session = require('../renderer/drag/session.js');
const S = g.DragStrip;

const strip = S.create({ id: 'clubhouse', name: 'Clubhouse Strip', scale: 24, timedFt: 660 });
const entrants = [
  { id: 'a', name: 'Jeroen Bakker' },
  { id: 'b', name: 'Sanne de Vries' }
];

// a session on the virtual board with a fake clock (ms); advance() moves time 1 ms at a time
// o.lag: ms every command takes to reach the board; o.old: a sketch that sends no TS; o.dials: dial-ins (us) of lane L and R
function rig(profile: Record<string, unknown> = {}, o: { lag?: number; old?: boolean; dials?: { L: number; R: number } } = {}) {
  let ms = 1000;
  const now = () => ms;
  const sim = g.StageSim.createSim({
    now,
    board: 'mega',
    layout: g.StageLink.layout('mega'),
    version: o.old ? '1.0.1' : undefined
  });
  const link = g.StageLink.createLink({ now, board: 'mega' });
  let cut = false; // (the cable is out)
  sim.onData((b: Uint8Array) => {
    if (!cut && !(o.old && String.fromCharCode(...b).startsWith('TS '))) link.feed(b);
  });
  const later: { at: number; f: () => void }[] = [];
  link.setSender((b: Uint8Array) => {
    if (o.lag) later.push({ at: ms + o.lag, f: () => sim.write(b) });
    else sim.write(b);
  });
  link.setConnected(true);
  sim.start();
  const ses = Session.create({
    kind: 'match',
    steps: ['match'],
    strip,
    entrants,
    profile
  });
  const faults: string[] = [];
  const sent: any[] = []; // any: the commands the run gave
  const bind = Sources.boardBinding(
    link,
    {
      lanes: () => (ses.plan ? ['L', 'R'].filter(l => ses.plan.lanes[l]) : []),
      now: () => ms * 1000,
      emit: (e: any) => {
        // any: a source event
        if (e.type === 'sensor') take(ses.sensor(e.ev));
        else if (e.type === 'green') take(ses.treeGreen(e.lane, e.us));
        else if (e.type === 'fault') faults.push(e.text);
      },
      carFor: () => ({ etMs: 1100, rtMs: 50 }),
      strip: () => ses.strip,
      profile: () => ses.profileFor('match')
    },
    { sim, name: 'Virtual strip', later: (d: number, f: () => void) => later.push({ at: ms + d, f }) }
  );
  function take(c: any[]) {
    // any: run commands
    for (const x of c) {
      sent.push(x);
      bind.send(x);
    }
  }
  function advance(n: number) {
    for (let i = 0; i < n; i++) {
      ms += 1;
      sim.tick();
      for (const x of later.filter(y => y.at <= ms)) {
        later.splice(later.indexOf(x), 1);
        x.f();
      }
      const nx = ses.next();
      if (nx !== null && nx <= ms * 1000) take(ses.tick(ms * 1000));
    }
  }
  // both cars staged with these reaction times, and the tree started
  function start(L: number, R: number) {
    bind.force({ lane: 'L', rtMs: L, etMs: 1100 });
    bind.force({ lane: 'R', rtMs: R, etMs: 1120 });
    take(ses.call(ms * 1000, o.dials ? { ...ses.upcoming(1)[0], dials: o.dials } : null));
    take(ses.startStaging(ms * 1000));
    advance(1700);
    assert.equal(ses.run.state, 'staged');
    take(ses.go(ms * 1000));
  }
  const rts = () => ['L', 'R'].map(l => ses.run.result().lanes[l].rt);
  return { ses, sim, link, bind, take, advance, sent, faults, start, rts, cut: (on: boolean) => (cut = on), t: () => ms * 1000 };
}

for (const tree of ['full', 'pro'])
  test(`${tree} tree, a start command that takes 7 ms: exact reaction times for one red, both red and none`, () => {
    for (const [l, r] of [
      [-12, 60],
      [40, -3],
      [-20, -5],
      [30, 45]
    ]) {
      const R = rig({ tree }, { lag: 7 });
      R.advance(300);
      R.start(l, r);
      R.advance(3500);
      assert.deepEqual(R.rts(), [l * 1000, r * 1000], `${l} / ${r}`);
      const lanes = R.ses.run.result().lanes;
      assert.deepEqual([lanes.L.red, lanes.R.red], [l < 0, r < 0]);
      assert.equal(lanes.L.greenFrom, 'board');
      assert.equal(lanes.R.greenFrom, 'board');
      assert.deepEqual(R.faults, []);
    }
  });

test('a sketch without TS works as before: exact with one red, off by the delay of the start command with two', () => {
  const one = rig({ tree: 'pro' }, { lag: 7, old: true });
  one.advance(300);
  one.start(-12, 60);
  // (the virtual cars go at TS: here they are sent by hand)
  one.advance(10);
  one.sim.car('L', { reactionMs: -12, etMs: 1100 });
  one.sim.car('R', { reactionMs: 60, etMs: 1120 });
  one.advance(3500);
  assert.deepEqual(one.rts(), [-12000, 60000]);
  const two = rig({ tree: 'pro' }, { lag: 7, old: true });
  two.advance(300);
  two.start(-20, -12);
  two.advance(10);
  two.sim.car('L', { reactionMs: -20, etMs: 1100 });
  two.sim.car('R', { reactionMs: -12, etMs: 1120 });
  two.advance(3500);
  assert.deepEqual(two.rts(), [-13000, -5000], '7 ms too late: what TS mends');
  assert.equal(two.ses.run.result().lanes.L.greenFrom, 'computed');
});

test('a handicap start with both lanes red: each against its own due green', () => {
  const R = rig({ tree: 'full', amberMs: 412.5, handicap: 'dial' }, { lag: 7, dials: { L: 1400000, R: 1100000 } });
  R.advance(300);
  R.start(-15, -8);
  R.advance(4000);
  assert.deepEqual(R.rts(), [-15000, -8000]);
  const l = R.ses.run.result().lanes;
  assert.equal(l.R.green - l.L.green, 300000, 'the quicker dial-in waits for the difference');
});

test('an abort before the green, then a rerun: the second tree is timed by its own start', () => {
  const R = rig({ tree: 'full' }, { lag: 7 });
  R.advance(300);
  R.start(40, 50);
  R.advance(500);
  R.take(R.ses.abort(R.t()));
  R.advance(20);
  assert.equal(R.sim.tree.state, 'i');
  assert.deepEqual(R.faults, [], 'a stop the app asked for is no fault');
  R.sim.events.length = 0; // (the virtual cars stay)
  R.start(-9, -4);
  R.advance(3500);
  assert.deepEqual(R.rts(), [-9000, -4000]);
});

test('a second TREE is refused and changes nothing; a tree that is not of this race is not timed', () => {
  const R = rig({ tree: 'pro' }, { lag: 7 });
  R.advance(300);
  R.link.send(g.StageLink.C.tree({ mode: 'pro' })); // (the Timing Hardware page tries the tree)
  R.advance(600);
  R.start(-9, -4);
  R.advance(50);
  R.link.send(g.StageLink.C.tree({ mode: 'pro' }));
  R.advance(3000);
  assert.deepEqual(R.rts(), [-9000, -4000]);
  assert.deepEqual(R.faults, []);
});

test('the board leaves the run by itself: a restart, the safe state and a refused tree are said, and no relay comes on after it', () => {
  const R = rig({ tree: 'full' });
  R.advance(300);
  R.start(40, 50);
  R.advance(200);
  assert.ok(R.sim.wantPower.L);
  // the cable comes out and goes in again: the board starts anew
  R.cut(true);
  R.link.setConnected(false);
  R.advance(100);
  R.cut(false);
  R.link.setConnected(true);
  R.sim.start();
  R.advance(2500);
  assert.equal(R.faults.length, 1, R.faults.join());
  assert.match(R.faults[0], /restarted/);
  assert.ok(!R.sim.wantPower.L && !R.sim.wantPower.R && !R.sim.launchOn.L, 'the relays stay off');
  assert.equal(R.sim.tree.state, 'i');
  // the next call works, on the new clock
  R.take(R.ses.abort(R.t()));
  R.start(-9, -4);
  R.advance(3500);
  assert.deepEqual(R.rts(), [-9000, -4000]);

  const S2 = rig({ tree: 'full' });
  S2.advance(300);
  S2.link.send(g.StageLink.C.keepalive());
  S2.start(40, 50);
  S2.advance(1400); // (no more keep-alives: safe 3 s after the first)
  assert.match(S2.faults.join(), /stopped the tree/);
  S2.take(S2.ses.abort(S2.t()));
  S2.start(40, 50);
  assert.match(S2.faults[1], /did not start the tree \(refused: safe state\)/);
});

test('power at green: a board that dropped out during the tree gets no power command of that run any more', () => {
  for (const how of ['restart', 'safe']) {
    const R = rig({ tree: 'full', powerOn: 'atGreen' });
    R.advance(300);
    if (how === 'safe') R.link.send(g.StageLink.C.keepalive());
    R.start(40, 50);
    if (how === 'restart') {
      R.advance(300);
      R.link.setConnected(false);
      R.advance(50);
      R.sim.start();
      R.link.setConnected(true);
    } else {
      R.advance(1350); // (the safe state, 3 s after the only keep-alive: before the green)
      assert.equal(R.sim.safe, true);
      R.link.send(g.StageLink.C.keepalive());
    }
    let on = false;
    for (let i = 0; i < 3000; i++) {
      R.advance(1);
      on = on || R.sim.wantPower.L || R.sim.wantPower.R;
    }
    assert.ok(
      R.sent.some((c: { cmd: string; on: boolean }) => c.cmd === 'power' && c.on),
      'the run did ask for it'
    );
    assert.equal(on, false, how + ': no lane comes on by itself');
    // the next pair has its power again
    R.link.send(g.StageLink.C.keepalive());
    R.take(R.ses.abort(R.t()));
    R.sim.events.length = 0;
    R.start(40, 50);
    R.link.send(g.StageLink.C.keepalive());
    R.advance(1600);
    assert.ok(R.sim.wantPower.L && R.sim.wantPower.R);
  }
});

test('the serial port: a keep-alive before any relay, a line error does not end the connection, a lost port can be opened again', async () => {
  const wait = (n = 5) => new Promise(r => setTimeout(r, n));
  const enc = (s: string) => Uint8Array.from(Array.from(s, c => c.charCodeAt(0)));
  let ctrl: any = null, // any: the stream's controller
    opens = 0;
  const out: string[] = [];
  const stream = () => new ReadableStream({ start: c => void (ctrl = c) });
  const port: any = {
    // any: a Web Serial port
    readable: null,
    writable: null,
    async open() {
      if (port.readable || port.writable) throw new Error('already open');
      opens++;
      port.readable = stream();
      port.writable = new WritableStream({ write: b => void out.push(String.fromCharCode(...b).trim()) });
    },
    async close() {
      if ((port.readable && port.readable.locked) || (port.writable && port.writable.locked)) throw new Error('locked');
      port.readable = port.writable = null;
    }
  };
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { serial: { getPorts: async () => [port] } }, configurable: true });
  const stage = Devices.get('stage');
  try {
    await stage.connect(false, port);
    const link = Sources.boardLink();
    link.send(g.StageLink.C.power('L', true));
    ctrl.enqueue(enc('HELLO SFSTAGE 1.0.1 1 esp32 lanes=2 pins=40 q=32 res=1 store=nvs\nT 250000\n'));
    await wait();
    assert.deepEqual(out, ['!', '?', 'DUMP', 'P L 1']);
    // a framing error: the stream ends, the port gives a new one
    const old = ctrl;
    port.readable = stream();
    old.error(new Error('FramingError'));
    await wait();
    assert.equal(link.connected, true);
    ctrl.enqueue(enc('T 500000\n'));
    await wait();
    assert.equal(link.ticks, 2);
    // the cable comes out
    port.readable = null;
    ctrl.error(new Error('NetworkError'));
    await wait();
    assert.equal(link.connected, false);
    await stage.connect(false, port);
    assert.equal(opens, 2);
    assert.equal(link.connected, true);
    await stage.close();
    assert.equal(link.connected, false);
    assert.equal(port.writable, null, 'the port is closed');
  } finally {
    await stage.close();
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
    else delete (globalThis as any).navigator; // any: put there above
  }
});

test('Connect opens the board that is remembered, never just the first port, and asks when it is not sure', async () => {
  const opened: string[] = [];
  const port = (name: string, vid?: number, pid?: number): any => ({
    // any: a Web Serial port
    name,
    readable: null,
    writable: null,
    getInfo: () => (vid === undefined ? {} : { usbVendorId: vid, usbProductId: pid }),
    async open() {
      opened.push(name);
      this.readable = new ReadableStream({});
      this.writable = new WritableStream({});
    },
    async close() {
      this.readable = this.writable = null;
    }
  });
  const com1 = port('com1'),
    trackmate = port('trackmate', 0x0403, 0x6001),
    board = port('board', 0x2341, 0x42),
    twin = port('twin', 0x2341, 0x42);
  let ports = [com1, trackmate, board],
    asked = 0,
    answer: any = null; // any: the port the person chooses, null for Cancel
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    was = { state: g.state, api: g.api },
    stage = Devices.get('stage');
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      serial: {
        getPorts: async () => ports,
        requestPort: async () => {
          asked++;
          if (!answer) throw Object.assign(new Error('No port'), { name: 'NotFoundError' });
          return answer;
        }
      }
    },
    configurable: true
  });
  g.state = { settings: {} };
  g.api = { setSettings: async (p: object) => ({ ...g.state.settings, ...p }) };
  try {
    assert.equal(await stage.connect(false), false, 'nothing is remembered: nothing is opened by itself');
    assert.equal(await stage.connect(true), false, 'Cancel');
    assert.deepEqual([opened, asked], [[], 1]);
    answer = board;
    assert.equal(await stage.connect(true), true);
    await new Promise(r => setTimeout(r, 0));
    assert.equal(g.state.settings.stageDevice.pid, 0x42, 'the chosen board is remembered');
    await stage.close();
    assert.equal(await stage.connect(false), true, 'and connects by itself from then on');
    await stage.close();
    assert.deepEqual([opened, asked], [['board', 'board'], 2]);
    ports = [com1, twin, board];
    assert.equal(await stage.connect(false), false, 'two of the same kind: not guessed');
    assert.equal(await stage.connect(false, twin), true, 'the one that was plugged in');
    await stage.close();
    ports = [board];
    answer = twin;
    assert.equal(await stage.connect('choose'), true, 'another port: always asked');
    await stage.close();
    assert.deepEqual([opened, asked], [['board', 'board', 'twin', 'twin'], 3]);
  } finally {
    await stage.close();
    Object.assign(g, was);
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
    else delete (globalThis as any).navigator; // any: put there above
  }
});

test('the virtual board runs the tree: exact reaction times and ETs, the win light', () => {
  const R = rig({ tree: 'pro' });
  R.advance(300); // (a few ticks: the board clock is known)
  R.bind.force({ lane: 'L', rtMs: 40, etMs: 1087.4 });
  R.bind.force({ lane: 'R', rtMs: 71, etMs: 1081.2 });
  R.take(R.ses.call(R.t()));
  R.take(R.ses.startStaging(R.t()));
  R.advance(1600); // (the cars stage)
  assert.equal(R.ses.run.state, 'staged');
  R.take(R.ses.go(R.t()));
  R.advance(2500);
  const v = R.ses.judge();
  assert.ok(v, 'the run is judged');
  assert.equal(v.perLane.L.rt, 40000);
  assert.equal(v.perLane.R.rt, 71000);
  assert.equal(v.perLane.L.et, 1087400);
  assert.equal(v.perLane.R.et, 1081200);
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'holeshot');
  // the trap speed fits the run: above the average speed over the strip, below 3 times it (it was 58 mph on a 17 mph run)
  const avg = S.timedMm(strip) / 1.0874;
  assert.ok(v.perLane.L.speed.mmps > avg && v.perLane.L.speed.mmps < 3 * avg, String(v.perLane.L.speed.mmps));
  assert.ok(v.perLane.L.splits.s60 < v.perLane.L.splits.s330 && v.perLane.L.splits.s330 < v.perLane.L.et);
  assert.equal(R.ses.run.result().lanes.L.greenFrom, 'board');
  assert.ok(R.sent.some((c: { cmd: string; lane: string }) => c.cmd === 'win' && c.lane === 'L'));
  R.advance(20);
  assert.equal(R.sim.win.L, true, 'the board lit the win light');
  const a = R.ses.accept(R.t());
  assert.equal(a.passes.length, 2);
  assert.ok(a.passes[0].beams.length >= 6);
});

test('a red light on the virtual board: the board reports it and the engine judges it', () => {
  const R = rig({ tree: 'full' });
  R.advance(300);
  R.bind.force({ lane: 'L', rtMs: -12, etMs: 1100 });
  R.bind.force({ lane: 'R', rtMs: 60, etMs: 1120 });
  R.take(R.ses.call(R.t()));
  R.take(R.ses.startStaging(R.t()));
  R.advance(1600);
  R.take(R.ses.go(R.t()));
  R.advance(3500);
  const v = R.ses.judge();
  assert.ok(v);
  assert.equal(v.perLane.L.rt, -12000);
  assert.deepEqual(v.perLane.L.fouls, ['redLight']);
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'redLight');
});

test('manual entry and the finish judge go through the app tree', () => {
  const ses = Session.create({ kind: 'testTune', steps: ['testTune'], strip, entrants });
  const ctx = {
    lanes: () => ['L', 'R'],
    now: () => 0,
    emit: (e: any) => e.type === 'sensor' && ses.sensor(e.ev), // any: a source event
    carFor: () => null,
    strip: () => ses.strip,
    profile: () => ses.profile
  };
  const man = Sources.appBinding(ctx, { name: 'Manual entry', leaveAtGreen: false, manual: true });
  const T = Math.round(performance.now() * 1000);
  const send = (c: any[]) => c.forEach((x: any) => man.send(x)); // any: run commands
  send(ses.call(T));
  send(ses.startStaging(T));
  assert.equal(ses.run.state, 'staged', 'the cars count as staged');
  send(ses.go(T + 1000, { force: true }));
  man.manual({ L: { rt: 43000, et: 1087400, mph: 24.61 }, R: { rt: 71000, et: 1081200, mph: 24.93 } }, T + 1000);
  ses.finishCommands();
  const v = ses.judge();
  assert.equal(v.perLane.L.rt, 43000);
  assert.equal(v.perLane.L.et, 1087400);
  assert.ok(Math.abs(v.perLane.L.speed.realMph - 24.61) < 0.05);
  assert.equal(v.reason, 'holeshot');
  ses.accept(T + 5e6);

  const judge = Sources.appBinding(ctx, { name: 'Finish judge', leaveAtGreen: false, finishKeys: true });
  const send2 = (c: any[]) => c.forEach((x: any) => judge.send(x)); // any: run commands
  const T2 = T + 10e6;
  send2(ses.call(T2));
  send2(ses.startStaging(T2));
  send2(ses.go(T2, { force: true }));
  const green = ses.run.result().lanes.L.green;
  // (leaveAtGreen is off here, so the leave edges are given as the source would at the green)
  for (const l of ['L', 'R']) ses.sensor({ lane: l, role: 'stage', edge: 'clear', us: green });
  assert.equal(judge.press('L', green + 1100000), true);
  assert.equal(judge.press('R', green + 1150000), true);
  ses.finishCommands();
  const v2 = ses.judge();
  assert.equal(v2.perLane.L.et, 1100000);
  assert.equal(v2.winner, 'L');
});

// a session on a source with the app's own tree: called, staged and the tree started; press / manual through the binding
function appRig(
  o: { profile?: Record<string, unknown>; source: Record<string, unknown>; dials?: { L: number; R: number }; strip?: unknown },
  b: object
) {
  const ses = Session.create({ kind: 'match', steps: ['match'], strip: o.strip || strip, entrants, profile: o.profile });
  ses.setSource(o.source);
  const T = Math.round(performance.now() * 1000);
  const bind = Sources.appBinding(
    {
      lanes: () => ['L', 'R'],
      now: () => T,
      emit: (e: any) => e.type === 'sensor' && ses.sensor(e.ev), // any: a source event
      carFor: () => null,
      strip: () => ses.strip,
      profile: () => ses.profile
    },
    { name: 'test', leaveAtGreen: false, ...b }
  );
  const send = (c: any[]) => c.forEach((x: any) => bind.send(x)); // any: run commands
  send(ses.call(T, o.dials ? { ...ses.upcoming(1)[0], dials: o.dials } : null));
  send(ses.startStaging(T));
  send(ses.go(T + 1000, { force: true }));
  const lanes = ses.run.result().lanes;
  return { ses, bind, green: { L: lanes.L.green as number, R: lanes.R.green as number }, T };
}

test('a typed slip: an empty reaction time and an empty speed stay empty, down to the stored pass; a typed speed is kept as typed', () => {
  for (const speedFrom of ['trap', 'lastSegment', 'carLength']) {
    const R = appRig({ profile: { speedFrom }, source: { id: 'manual', rt: true, et: true } }, { manual: true });
    R.bind.manual({ L: { rt: null, et: 1087400, mph: null }, R: { rt: 71000, et: 1181200, mph: 30.5 } }, R.T + 1000);
    R.ses.finishCommands();
    const v = R.ses.judge();
    assert.ok(v, speedFrom);
    assert.equal(v.perLane.L.rt, null, speedFrom);
    assert.equal(v.perLane.L.speed, null, speedFrom);
    assert.equal(v.perLane.L.et, 1087400);
    assert.equal(v.perLane.L.package, null);
    assert.equal(v.perLane.R.rt, 71000);
    assert.ok(Math.abs(v.perLane.R.speed.realMph - 30.5) < 0.01, speedFrom + ' ' + v.perLane.R.speed.realMph);
    const a = R.ses.accept(R.T + 9e6);
    const L = a.passes.find((p: { laneId: string }) => p.laneId === 'L');
    assert.deepEqual([L.rtUs, L.speedMmps, L.etUs, L.invalid], [null, null, 1087400, false]);
  }
});

test('the finish block lasts as long as the car at the given speed takes; a finish without a speed gives none', () => {
  const R = appRig({ profile: { speedFrom: 'carLength' }, source: { id: 'manual', rt: true, et: true } }, { manual: true });
  R.bind.manual({ L: { rt: 40000, et: 1087400, mph: 20 }, R: { rt: 71000, et: 1181200, mph: 40 } }, R.T + 1000);
  const block = (l: string) => {
    const e = R.ses.run.result().events.filter((x: { lane: string; role: string }) => x.lane === l && x.role === 'finish');
    return e[1].us - e[0].us;
  };
  const mmps = (20 * 1609344) / 3600;
  assert.equal(block('L'), Math.round((R.ses.strip.carLengthMm / mmps) * 1e6));
  assert.ok(Math.abs(block('L') - 2 * block('R')) <= 2);
  for (const speedFrom of ['trap', 'carLength']) {
    const J = appRig({ profile: { speedFrom }, source: { id: 'judge', rt: false, et: true } }, { finishKeys: true });
    for (const l of ['L', 'R'] as const) J.ses.sensor({ lane: l, role: 'stage', edge: 'clear', us: J.green[l] });
    J.bind.press('L', J.green.L + 1100000);
    J.bind.press('R', J.green.R + 1150000);
    J.ses.finishCommands();
    assert.equal(J.ses.judge().perLane.L.speed, null, speedFrom);
    assert.equal(J.ses.judge().perLane.L.et, 1100000);
  }
});

test('tree only: no ET, so no breakout against a dial-in; the better reaction time wins, also with a handicap; a red light loses', () => {
  const src = { id: 'treeonly', rt: true, et: false };
  const profile = { breakout: true, handicap: 'dial' };
  const run = (rl: number, rr: number) => {
    const R = appRig({ profile, source: src, dials: { L: 1300000, R: 1100000 } }, { launchKeys: true });
    assert.equal(R.green.R - R.green.L, 200000);
    R.bind.press('L', R.green.L + rl);
    R.bind.press('R', R.green.R + rr);
    R.ses.finishCommands();
    return R;
  };
  const R = run(90000, 50000); // (R leaves later on the clock, but reacts better)
  const v = R.ses.judge();
  assert.deepEqual([v.perLane.L.et, v.perLane.R.et], [null, null]);
  assert.deepEqual([v.perLane.L.fouls, v.perLane.R.fouls], [[], []]);
  assert.equal(v.winner, 'R');
  const a = R.ses.accept(R.T + 9e6);
  assert.deepEqual(
    a.passes.map((p: any) => [p.rtUs, p.etUs, p.invalid, p.speedMmps]), // any: a stored pass
    [
      [90000, null, false, null],
      [50000, null, false, null]
    ]
  );
  const red = run(90000, -5000).ses.judge();
  assert.equal(red.winner, 'L');
  assert.equal(red.reason, 'redLight');
});

test('the registry: every drag source, the choice of source and the timing hardware list', () => {
  const ids = Devices.all().map((d: { id: string }) => d.id);
  assert.deepEqual(ids, ['stage', 'virtual', 'trackmate', 'plugin', 'treeonly', 'manual', 'judge']);
  assert.equal(Devices.chosen({}), 'virtual', 'nothing chosen: the virtual strip');
  assert.equal(Devices.chosen({ timingHw: 'mega' }), 'virtual', 'a lap board is not a drag source');
  assert.equal(Devices.chosen({ timingHw: 'manual' }), 'manual');
  assert.ok(
    g.Hardware.TIMING.some((t: string[]) => t[0] === 'judge'),
    'the sources join the timing hardware choice'
  );
  assert.equal(g.Hardware.timingChosen({ timingHw: 'stage' }), 'stage');
  for (const d of Devices.all()) {
    assert.ok(d.name && d.sub && d.note, d.id);
    assert.equal(typeof d.bind, 'function');
  }
  assert.equal(Devices.get('trackmate').caps.rt, false, 'TrackMate is ET only');
  assert.equal(Devices.get('treeonly').caps.et, false, 'tree only has no ET');
});

test('the choice of timing hardware: only what can time a pass, a retired board falls back with words, and ready asks the source', () => {
  const ids = g.Hardware.TIMING.map((t: string[]) => t[0]);
  assert.ok(!ids.includes('mega') && !ids.includes('none'), ids.join());
  assert.deepEqual(
    [...ids].sort(),
    Devices.all()
      .map((d: { id: string }) => d.id)
      .sort()
  );
  for (const id of ['virtual', 'treeonly', 'manual', 'judge']) {
    assert.equal(Devices.ready(id), true, id);
    assert.equal(g.Hardware.timingChosen({ timingHw: id }), id);
    assert.equal(Devices.notice({ timingHw: id }), '');
  }
  for (const id of ['stage', 'trackmate', 'plugin', 'nothing']) assert.equal(Devices.ready(id), false, id);
  g.Trackmate = { link: { connected: true } };
  assert.equal(Devices.ready('trackmate'), true);
  delete g.Trackmate;
  assert.equal(Devices.chosen({ timingHw: 'mega', mgBoard: 'nano' }), 'virtual');
  assert.match(Devices.notice({ timingHw: 'mega', mgBoard: 'nano' }), /SlotForge Nano \(lap sketch\).*SlotForge Stage sketch.*simulated/);
  assert.match(Devices.notice({ timingHw: 'phidget' }), /^Phidget/);
  assert.equal(Devices.notice({}), '', 'nothing chosen yet is no fault');
});

test('lines lost during a run: the times stay exact; too many lost, or a beam that keeps switching, is said', () => {
  const R = rig({ tree: 'pro' });
  R.link.send(g.StageLink.C.hello());
  R.advance(300);
  R.start(40, -3);
  // (every fourth line gets lost on the way, from the tree start on)
  let n = 0;
  const off = R.sim.onData(() => {
    if (++n % 4 === 0) R.sim.lose(1);
  });
  R.advance(3500);
  off();
  assert.ok(R.link.lost > 3, String(R.link.lost));
  assert.deepEqual(R.rts(), [40000, -3000]);
  assert.equal(R.ses.run.result().lanes.L.et, 1100000);
  assert.deepEqual(R.faults, []);

  const M = rig({ tree: 'pro' });
  M.link.send(g.StageLink.C.hello());
  M.advance(300);
  M.start(40, 50);
  M.sim.lose(20);
  M.link.send(g.StageLink.C.dump());
  M.advance(20);
  assert.match(M.faults.join(), /did not arrive/);

  const N = rig({ tree: 'pro' });
  N.advance(300);
  N.start(40, 50);
  const pin = g.StageLink.layout('mega').inputs.L.guard.pin;
  for (let i = 0; i < 150; i++) {
    N.sim.press(pin, i & 1);
    N.advance(6);
  }
  assert.match(N.faults.join(), /The Guard beam of the left lane keeps switching/);
});

test('the stop button: the board cuts the power itself, the app hears it, and RESUME only works once it is let go', () => {
  const lay = g.StageLink.cleanLayout(
    { ...g.StageLink.layout('mega'), buttons: { stop: { pin: 'D19', inv: 1 }, callL: { pin: 'D20', inv: 0 } } },
    'mega'
  );
  assert.deepEqual(lay.buttons, { stop: { pin: 'D19', inv: 1 }, callL: { pin: 'D20', inv: 0 } });
  let ms = 0;
  const sim = g.StageSim.createSim({ now: () => ms, board: 'mega' });
  const link = g.StageLink.createLink({ now: () => ms, board: 'mega' });
  sim.onData((b: Uint8Array) => link.feed(b));
  link.setSender((b: Uint8Array) => sim.write(b));
  link.setConnected(true);
  sim.press('D19', 0); // (an NC contact at rest)
  sim.start();
  const go = (n: number) => {
    for (let i = 0; i < n; i++) {
      ms++;
      sim.tick();
    }
  };
  const got: string[] = [];
  link.on((e: any) => {
    // any: a link event
    if (e.type === 'button') got.push(e.button + (e.on ? '+' : '-'));
    if (e.type === 'stopped') got.push('stopped ' + e.on);
    if (e.type === 'message') got.push(e.text);
  });
  g.StageLink.layoutCommands(lay, 'mega').forEach((c: Uint8Array) => link.send(c));
  link.send(g.StageLink.C.save());
  link.send(g.StageLink.C.dump());
  go(300);
  assert.deepEqual(link.layout.buttons, lay.buttons, 'they come back as they were sent');
  link.send(g.StageLink.C.power(['L', 'R'], true));
  go(5);
  assert.deepEqual(link.q.power, ['L', 'R']);
  sim.button('stop', true);
  go(10);
  assert.deepEqual(link.q.power, []);
  assert.equal(link.stopped, true);
  link.send(g.StageLink.C.resume());
  link.send(g.StageLink.C.power(['L'], true));
  go(5);
  sim.button('stop', false);
  go(50);
  link.send(g.StageLink.C.resume());
  sim.button('callL', true);
  go(10);
  assert.equal(link.stopped, false);
  assert.deepEqual(got.sort(), [
    'callL+',
    'refused: stop button',
    'refused: stop button still pressed',
    'stop+',
    'stop-',
    'stopped false',
    'stopped true'
  ]);
  // an older sketch gets no command it does not know
  const text = (v: string) => g.StageLink.layoutCommands(lay, 'mega', v).map((b: Uint8Array) => String.fromCharCode(...b));
  assert.equal(
    text('1.1.0').some((x: string) => x.startsWith('BTN')),
    false
  );
  assert.equal(text('1.2.0').filter((x: string) => x.startsWith('BTN')).length, 2);
});
