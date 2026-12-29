'use strict';
// The review of 0.10.0, timing hardware: what the page and the race do with a board, a TrackMate or a DragPro that is wired, plugged in or answering
// differently than expected. The pages run for real against a stand-in page; the board is the virtual one (stagesim.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const g: any = globalThis; // any: the page globals the modules read
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
// a stand-in element: any method answers, any part of it is another one
const el = (): any => {
  // any: a stand-in element
  const parts: Record<string, any> = {}; // any: as above
  const e: any = {
    innerHTML: '',
    dataset: {},
    style: {},
    isConnected: true,
    contains: () => true,
    appendChild() {},
    querySelectorAll: () => [],
    querySelector: (s: string) => (s === '[data-t-live]' ? null : (parts[s] ||= el())),
    parts
  };
  return e;
};
g.document = {
  activeElement: null,
  getElementById: () => null,
  querySelector: () => el(),
  querySelectorAll: () => [],
  createElement: () => el(),
  addEventListener() {},
  head: el(),
  body: el()
};
g.StageLink = require('../renderer/stagelink.js');
g.StageSim = require('../renderer/stagesim.js');
g.DragUnits = require('../renderer/drag/units.js');
g.DragStrip = require('../renderer/drag/strip.js');
g.DragProfile = require('../renderer/drag/profile.js');
g.DragData = require('../renderer/dragdata.js');
g.DragUI = require('../renderer/dragui.js');
g.Hardware = require('../renderer/hardware.js');
g.Trackmate = require('../renderer/trackmate.js');
g.Devices = require('../renderer/devices.js');
g.DragSources = require('../renderer/dragsources.js');
g.TrackmateDrag = require('../renderer/trackmatedrag.js');
g.LampBoard = require('../renderer/lampboard.js');
g.LampBoardUI = require('../renderer/lampboardui.js');
const Desk = require('../renderer/timingdesk.js'),
  Beams = require('../renderer/strippage.js'),
  Detect = require('../renderer/hwdetect.js'),
  Session = require('../renderer/drag/session.js'),
  K = g.StageLink,
  S = g.DragStrip;

let racing = false,
  asked: string[] = [],
  answer = true,
  onAsk = () => {};
g.raceKept = () => racing;
g.Dialog = {
  confirm: async (t: string) => {
    asked.push(t);
    onAsk();
    return answer;
  },
  alert: async () => {}
};
g.setTimingHw = async () => {};
g.api = {
  list: async () => [],
  setSettings: async (p: object) => ({ ...g.state.settings, ...p })
};
// the page, on this board (none: not connected)
async function desk(settings: object, sub = 'stage') {
  racing = false;
  asked = [];
  answer = true;
  onAsk = () => {};
  g.state = { settings, settingsSub: 'hardware', hwSub: sub, tab: 'settings' };
  const box = el();
  await Desk.render(box);
  const press = async (data: Record<string, string>) => {
    const b = { dataset: data };
    box.onclick({ target: { closest: () => b } });
    for (let i = 0; i < 12; i++) await Promise.resolve();
    await wait(5);
  };
  return {
    box,
    press,
    leave: () => (box.isConnected = false),
    html: () => box.parts['[data-t-hero]'].innerHTML + box.parts['[data-t-body]'].innerHTML
  };
}
// a virtual board on the link of the real one. sent: what the app told it
function board() {
  const sim = g.StageSim.createSim({ board: 'mega', layout: K.layout('mega') }),
    link = g.DragSources.boardLink(),
    sent: string[] = [];
  sim.onData((b: Uint8Array) => link.feed(b));
  link.setSender((b: Uint8Array) => {
    sent.push(
      String.fromCharCode(...b)
        .trim()
        .replace(/ \*[0-9A-F]{2}$/, '')
    );
    sim.write(b);
  });
  link.setConnected(true);
  sim.start();
  sim.tick();
  return { sim, link, sent, off: () => link.setConnected(false) };
}

test('16: without beams a car leaves every beam at one moment, whatever the rules start the ET from', () => {
  for (const etStart of ['prestageRelease', 'stageRelease', 'startTrigger']) {
    const strip = S.create({
      id: 's',
      name: 'S',
      scale: 24,
      timedFt: 660,
      roles: ['prestage', 'stage', ...(etStart === 'startTrigger' ? ['start'] : []), 's60', 'finish']
    });
    const ses = Session.create({
      kind: 'match',
      steps: ['match'],
      strip,
      entrants: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' }
      ],
      profile: { etStart }
    });
    let us = 5_000_000;
    const bind = g.DragSources.appBinding(
      {
        lanes: () => (ses.plan ? ['L', 'R'].filter(l => ses.plan.lanes[l]) : []),
        now: () => us,
        emit: (e: any) => e.type === 'sensor' && take(ses.sensor(e.ev)), // any: a source event
        carFor: () => null,
        strip: () => ses.strip,
        profile: () => ses.profileFor('match')
      },
      { name: 'Manual', leaveAtGreen: false, manual: true }
    );
    const take = (c: any[]) => c.forEach(x => bind.send(x)); // any: run commands
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        us += 1000;
        const nx = ses.next();
        if (nx !== null && nx <= us) take(ses.tick(us));
      }
    };
    us = g.DragSources.nowUs();
    take(ses.call(us, null));
    take(ses.startStaging(us));
    run(3000);
    take(ses.go(us));
    run(4000);
    bind.manual({ L: { rt: 1000, et: 1087400 }, R: { rt: 50000, et: 1100000 } }, us);
    run(20000);
    const r = ses.run.result().lanes;
    assert.deepEqual([r.L.rt, r.L.et, r.R.rt, r.R.et], [1000, 1087400, 50000, 1100000], etStart);
    bind.off();
  }
});

test('25: the recommended wiring is refused while a race is open, also when it opened behind the question', async () => {
  const b = board(),
    d = await desk({ timingHw: 'stage' });
  racing = true;
  b.sent.length = 0;
  await d.press({ tAct: 'rec|stage' });
  assert.deepEqual([asked.length, b.sent.filter(x => x === 'FORGET').length], [0, 0]);
  assert.match(d.html(), /Finish or leave the race first/);
  racing = false;
  onAsk = () => (racing = true);
  await d.press({ tAct: 'rec|stage' });
  assert.deepEqual([asked.length, b.sent.filter(x => x === 'FORGET').length], [1, 0]);
  racing = false;
  d.leave();
  await wait(200);
  b.off();
});

test('25: a stop stays until RESUME, also when the pins or the stop button change', () => {
  for (const change of ['FORGET', 'BTN stop D21', 'BTN stop -']) {
    const lay = K.layout('mega');
    lay.buttons = { stop: { pin: 'D20', inv: 0 } };
    let ms = 0;
    const sim = g.StageSim.createSim({ now: () => ms, board: 'mega', layout: lay }),
      link = K.createLink({ now: () => ms, board: 'mega' });
    sim.onData((x: Uint8Array) => link.feed(x));
    const run = (n: number) => {
      for (; n > 0; n--) {
        ms++;
        sim.tick();
      }
    };
    const say = (t: string) => sim.write(Uint8Array.from(Array.from(t + '\n', c => c.charCodeAt(0))));
    link.setConnected(true);
    sim.start();
    sim.button('stop', true);
    run(50);
    assert.equal(link.stopped, true);
    say(change);
    run(5);
    assert.equal(link.stopped, true, change);
    say('P LR 1');
    run(5);
    assert.deepEqual(link.q.power, [], change);
    assert.equal(!!link.pressed.stop, false, 'the button that was down counts as let go, so Continue works');
    say('RESUME');
    run(5);
    assert.equal(link.stopped, false);
  }
});

test('26: the ambers of both lanes light on the real tree, and go out by themselves and when the page closes', async () => {
  const b = board(),
    d = await desk({ timingHw: 'stage' }, 'overview');
  await d.press({ tTree: 'ambers' });
  b.sim.tick();
  const lit = (l: string) => ['prestage', 'stage', 'amber1', 'amber2', 'amber3', 'green'].filter(r => b.sim.state().outputs[l][r]);
  assert.deepEqual(lit('L'), ['prestage', 'stage', 'amber1', 'amber2', 'amber3']);
  assert.deepEqual(lit('R'), lit('L'));
  assert.ok(!b.link.lastLines.some((x: string) => /busy/.test(x)));
  await d.press({ tTree: 'red' });
  b.sim.tick();
  assert.deepEqual([lit('L'), lit('R'), b.sim.state().outputs.L.red], [[], ['green'], true]);
  await wait(2100);
  b.sim.tick();
  assert.deepEqual([lit('R'), b.sim.state().outputs.L.red], [[], false], 'two seconds');
  await d.press({ tTree: 'staged' });
  d.leave();
  await wait(200);
  b.sim.tick();
  assert.deepEqual([lit('L'), lit('R')], [[], []], 'the page is gone');
  b.off();
});

test('78, 83: the wire finder goes off when the page is left, and a race switches it off as well', async () => {
  const b = board(),
    d = await desk({ timingHw: 'stage' });
  await d.press({ tAct: 'wire|stage' });
  assert.equal(b.sim.finder, true);
  d.leave();
  await wait(200);
  assert.equal(b.sim.finder, false);
  const again = await desk({ timingHw: 'stage' });
  assert.match(again.html(), /Find a wire/, 'and the button does not say it still listens');
  again.leave();
  b.link.send(K.C.finder(true));
  const bind = g.DragSources.boardBinding(
    b.link,
    ctx(() => {}),
    { name: 'Stage board' }
  );
  assert.equal(b.sim.finder, false);
  bind.off();
  await wait(150);
  b.off();
});
const ctx = (emit: (e: any) => void) => ({
  // any: a source event
  lanes: () => ['L', 'R'],
  now: () => 0,
  emit,
  carFor: () => null,
  strip: () => S.create({ id: 's', name: 'S', scale: 24, timedFt: 660 }),
  profile: () => ({ tree: 'full', amberMs: 500, proDelayMs: 400, maxRunMs: 0, etStart: 'stageRelease', powerOn: 'staged' })
});

test('34: the board that is chosen keeps its pins; another one asks before pins of your own are replaced', async () => {
  const own = K.layout('mega');
  own.outputs.L.power = { pin: 'D31', inv: 1 };
  const mine = { type: 'mega', layout: K.cleanLayout(own, 'mega') },
    d = await desk({ timingHw: 'stage', stageBoard: mine });
  await d.press({ tBoard: 'mega' });
  assert.equal(g.state.settings.stageBoard, mine);
  answer = false;
  await d.press({ tBoard: 'nano' });
  assert.deepEqual([asked.length, g.state.settings.stageBoard], [1, mine]);
  answer = true;
  await d.press({ tBoard: 'nano' });
  assert.equal(g.state.settings.stageBoard.type, 'nano');
  await d.press({ tBoard: 'uno' });
  assert.deepEqual([asked.length, g.state.settings.stageBoard.type], [2, 'uno'], 'nothing of your own: no question');
  d.leave();
  await wait(150);
});

test('65: the pin map and the sensor test never tell an ESP32 to use 5 V on a signal', async () => {
  const strip = g.DragData.stripOf({ scale: '1:24', lanes: 2 }),
    esp = Desk.pinMapHtml(strip, null, K.layout('esp32'), 'esp32'),
    mega = Desk.pinMapHtml(strip, null, K.layout('mega'), 'mega');
  assert.match(esp, /each sensor signal to 3\.3 V, never to 5 V/);
  assert.match(esp, /10 k resistor to 3\.3 V/);
  assert.match(esp, /Feed the 74HC595s from 3\.3 V, not 5 V/);
  assert.match(esp, /relay module must switch on at 3\.3 V/);
  assert.match(mega, /each sensor signal to 5 V keeps/);
  assert.doesNotMatch(mega, /3\.3 V/);
  // the sensor test, with an ESP32 connected
  const sim = g.StageSim.createSim({ board: 'esp32', layout: K.layout('esp32') }),
    link = g.DragSources.boardLink();
  sim.onData((x: Uint8Array) => link.feed(x));
  link.setSender((x: Uint8Array) => sim.write(x));
  link.setConnected(true);
  sim.start();
  const d = await desk({ timingHw: 'stage' });
  await d.press({ tTab: 'diag' });
  assert.match(d.html(), /no resistor to 3\.3 V/);
  assert.doesNotMatch(d.html(), /resistor to 5 V/);
  await d.press({ tTab: 'pins' });
  d.leave();
  await wait(150);
  link.setConnected(false);
});

test('33: a port that is open but silent says so, for the board and for the TrackMate', async () => {
  let ms = 0;
  for (const make of [() => K.createLink({ now: () => ms }), () => g.Trackmate.createLink({ now: () => ms })]) {
    const l = make();
    ms = 10000;
    assert.equal(l.silent(), false, 'not connected');
    l.setConnected(true);
    ms += 2900;
    assert.equal(l.silent(), false, 'a board may still be starting');
    ms += 200;
    assert.equal(l.silent(), true);
    l.feed([13]);
    assert.equal(l.silent(), false);
    ms += 3100;
    assert.equal(l.silent(), true, 'it stopped');
  }
  const l = K.createLink({ now: () => ms }),
    says: string[] = [];
  l.setConnected(true);
  const bind = g.DragSources.boardBinding(
    l,
    ctx((e: any) => e.type === 'fault' && says.push(e.text)),
    { name: 'Stage board' }
  ); // any: a source event
  assert.equal(bind.status().tone, 'on');
  ms += 4000;
  assert.deepEqual(bind.status(), { text: 'Stage board · no answer', tone: 'warn' });
  await wait(600);
  l.feed([13]);
  await wait(600);
  assert.equal(says.length, 2);
  assert.match(says[0], /The board does not answer/);
  assert.match(says[1], /answers again/);
  bind.off();
  // the source itself, and the page
  const tm = g.Trackmate.link,
    was = tm.silent;
  tm.setConnected(true);
  tm.silent = () => true;
  const b2 = g.Devices.get('trackmate').bind(ctx(() => {}));
  assert.deepEqual(b2.status(), { text: 'TrackMate · no answer', tone: 'warn' });
  b2.off();
  g.renderHardwareSettings = () => {};
  const d = await desk({ timingHw: 'trackmate' }, 'trackmate');
  assert.match(d.html(), /Connected · no answer/);
  assert.doesNotMatch(d.html(), /Connected · timing/);
  d.leave();
  await wait(150);
  tm.silent = was;
  tm.setConnected(false);
});

test('19: a board without lane power relays says so to the race', () => {
  const none = K.layout('mega'),
    one = K.layout('mega');
  for (const l of ['L', 'R']) delete none.outputs[l].power;
  delete one.outputs.L.power;
  const info = (layout: object | null, stageBoard?: object) => {
    g.state = { settings: { stageBoard } };
    const sim = g.StageSim.createSim({ board: 'mega', layout }),
      l = K.createLink({ board: 'mega' });
    sim.onData((x: Uint8Array) => l.feed(x));
    l.setSender((x: Uint8Array) => sim.write(x));
    l.setConnected(true);
    sim.start();
    if (!stageBoard) l.send(K.C.dump());
    const bind = g.DragSources.boardBinding(
        l,
        ctx(() => {}),
        { name: 'Stage board' }
      ),
      i = bind.info();
    bind.off();
    return i.power;
  };
  assert.equal(info(none), false);
  assert.equal(info(K.layout('mega')), undefined);
  assert.equal(info(one), undefined, 'one lane has a relay');
  assert.equal(info(none, { type: 'mega', layout: none }), false, 'the pins kept in the app, before the board has said its own');
  assert.equal(info(none, { type: 'nano', layout: none }), undefined, 'of another board: not known');
});

test('76: lines the board could not send during a run are said, as lost edges are', () => {
  for (const text of ['capture buffer full: edges lost', 'serial queue full: lines lost']) {
    const says: string[] = [],
      l = K.createLink({}),
      say = (t: string) => l.feed(Uint8Array.from(Array.from(t + '\n', c => c.charCodeAt(0))));
    l.setConnected(true);
    const bind = g.DragSources.boardBinding(
      l,
      ctx((e: any) => e.type === 'fault' && says.push(e.text)),
      { name: 'Stage board' }
    ); // any: a source event
    say('E ' + text);
    assert.equal(says.length, 0, 'no run');
    bind.send({ cmd: 'tree', greens: { L: 1, R: 1 }, schedule: { L: { offsetUs: 0 }, R: { offsetUs: 0 } }, relay: false });
    say('TS 1000');
    say('E ' + text);
    assert.equal(says.length, 1, text);
    assert.match(says[0], /a time of this run may be missing/);
    bind.off();
  }
});

test('77: the chain of an ESP32 is never enabled before its first image: OE is an input when it is written', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'firmware', 'SlotForgeStage', 'board_esp32.h'), 'utf8'),
    setup = src.slice(src.indexOf('digitalWrite(sfs::SR_OE, HIGH)') - 60, src.indexOf('pinMode(sfs::SR_OE, OUTPUT)'));
  assert.match(setup, /pinMode\(sfs::SR_OE, INPUT\);\s+digitalWrite\(sfs::SR_OE, HIGH\);/);
});

// ---- the DragPro ----
function pro() {
  let ms = 1000;
  const heard: string[] = [],
    events: any[] = [], // any: source events
    jobs: { at: number; every: number; f: () => void }[] = [];
  const link = g.TrackmateDrag.createLink({
    now: () => ms,
    every: (f: () => void, every: number) => {
      const j = { at: ms + every, every, f };
      jobs.push(j);
      return () => void jobs.splice(jobs.indexOf(j), 1);
    }
  });
  let beams = '0\r\n0\r\n!';
  const open = () =>
    link.open('3000', (b: Uint8Array) => {
      const c = String.fromCharCode(...b).trim();
      if (c === 'T') link.feed(Uint8Array.from(Array.from(beams, x => x.charCodeAt(0))));
      else heard.push(c);
    });
  const bind = g.TrackmateDrag.bind(
    link,
    ctx(e => events.push(e)),
    () => g.TrackmateDrag.conf({ model: '3000' }),
    { later: () => () => {} }
  );
  const run = (n: number) => {
    for (; n > 0; n--) {
      ms++;
      for (const j of jobs.slice())
        if (j.at <= ms) {
          j.at += j.every;
          j.f();
        }
    }
  };
  return {
    link,
    bind,
    heard,
    events,
    open,
    run,
    block: () => (beams = '60\r\n0\r\n!'),
    faults: () => events.filter(e => e.type === 'fault').map(e => e.text)
  };
}
test('28: a DragPro that drops out while the cars stage goes on where it was; during a run the times are lost and it says so', () => {
  const p = pro();
  p.open();
  p.bind.send({ cmd: 'state', state: 'called' });
  p.bind.send({ cmd: 'state', state: 'prestage' });
  p.run(500);
  p.link.close();
  assert.deepEqual(p.faults(), [], 'nothing is lost');
  p.heard.length = 0;
  p.open();
  p.block();
  p.run(1000);
  const seen = p.events.filter(e => e.type === 'sensor' && e.ev.edge === 'block').map(e => e.ev.lane + ' ' + e.ev.role);
  assert.deepEqual(seen.sort(), ['L prestage', 'L stage', 'R prestage', 'R stage']);
  assert.ok(p.heard.includes('K5000'), 'it got the settings again');
  p.bind.send({ cmd: 'tree', greens: { L: 1, R: 1 }, schedule: { L: { offsetUs: 0, green: 1 }, R: { offsetUs: 0, green: 1 } } });
  p.run(500);
  p.link.close();
  assert.match(p.faults().join(), /was lost. Abort the run/);
});
test('29: a DragPro that is connected after the call gets the settings of the race before its tree', () => {
  const p = pro();
  p.bind.send({ cmd: 'state', state: 'called' });
  p.open();
  p.bind.send({ cmd: 'state', state: 'prestage' });
  p.run(1000);
  p.bind.send({ cmd: 'tree', greens: { L: 1, R: 1 }, schedule: { L: { offsetUs: 0, green: 1 }, R: { offsetUs: 0, green: 1 } } });
  p.run(1000);
  for (const c of ['K5000', 'B4000', 'U1', 'X', 'R', 'I']) assert.equal(p.heard.filter(x => x === c).length, 1, c);
  assert.ok(p.heard.indexOf('K5000') < p.heard.indexOf('N'));
});

test('79, 80: the DragPro page offers another port, and sends a changed setting at once', async () => {
  const link = g.TrackmateDrag.link,
    out: string[] = [];
  let d = await desk({ timingHw: 'dragpro' }, 'dragpro');
  assert.doesNotMatch(d.html(), /choose\|dragpro/);
  d.leave();
  d = await desk({ timingHw: 'dragpro', tmDragDevice: { vid: 1, pid: 2 } }, 'dragpro');
  assert.match(d.html(), /data-t-act="choose\|dragpro"/);
  link.open('3000', (b: Uint8Array) => out.push(String.fromCharCode(...b).trim()));
  await d.press({ seg: 'dpinvs', val: '1' });
  await wait(400);
  assert.ok(out.includes('Y'), 'the sensors the other way round: ' + out.join(' '));
  d.leave();
  await wait(300);
  link.close();
});

test('32: Beam Check says it cannot listen to a DragPro', () => {
  g.state = { settings: { timingHw: 'dragpro' } };
  const box = el(),
    was = g.TrackmateDrag.def.connected;
  g.TrackmateDrag.def.connected = () => true;
  const m = Beams.mount(box, { strip: { name: 'S', scale: '1:24', lanes: 2 } });
  assert.match(box.innerHTML, /needs a SlotForge Stage board or the virtual strip/);
  assert.doesNotMatch(box.innerHTML, /Push a car by hand|data-bc-step/);
  m.close();
  g.TrackmateDrag.def.connected = was;
});

test('82: a wire swap in Beam Check is kept in the app too', async () => {
  const b = board();
  racing = false;
  g.state = { settings: { timingHw: 'stage', stageBoard: { type: 'mega', layout: K.layout('mega') } } };
  const box = el(),
    m = Beams.mount(box, { strip: { name: 'S', scale: '1:24', lanes: 2 } }),
    old = K.layout('mega').inputs.L;
  assert.equal(b.link.layoutRead, true);
  await box.onclick({ target: { closest: () => ({ dataset: { bcSwap: 'L|prestage|L|stage' } }) } });
  const now = g.state.settings.stageBoard.layout.inputs.L;
  assert.deepEqual([now.prestage.pin, now.stage.pin], [old.stage.pin, old.prestage.pin]);
  assert.deepEqual(g.state.settings.stageBoard.layout, b.link.layout, 'as the board has it');
  m.close();
  b.off();
});

// ---- found by itself ----
test('27, 31: the chosen device connects in a race too, but never one of two that look the same', async () => {
  const port = (name: string) => ({ name, getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }) }),
    a = port('a'),
    b = port('b');
  let ports = [a, b],
    ctxNow: object = {};
  const used: string[] = [],
    nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    settings = { stageDevice: { vid: 0x1a86, pid: 0x7523 } };
  Object.defineProperty(globalThis, 'navigator', {
    value: { serial: { addEventListener() {}, getPorts: async () => ports } },
    configurable: true
  });
  const start = async (c: object) => {
    used.length = 0;
    ctxNow = { settings, chosen: 'stage', open: false, ...c };
    await Detect.start({ context: () => ctxNow, connect: async (_: string, p: { name: string }) => used.push(p.name) });
    return used.slice();
  };
  try {
    assert.deepEqual(await start({}), [], 'two of the same kind');
    await Detect.consider(b);
    assert.deepEqual(used, []);
    ports = [b];
    assert.deepEqual(await start({}), ['b']);
    assert.deepEqual(await start({ racing: true }), ['b'], 'connect it later');
    ports = [a, b];
    used.length = 0;
    ctxNow = { settings, chosen: 'stage', open: false, racing: true, faulted: true };
    await Detect.consider(a);
    assert.deepEqual(used, ['a'], 'the one the race lost');
  } finally {
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
  }
});

// ---- the TrackMate page ----
function tmPage(settings: object, ports: object[] = []) {
  const els: Record<string, any> = {}, // any: stand-in elements by id
    wrote: number[][] = [];
  const c: any = vm.createContext({
    // any: the page's globals
    console,
    performance,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    document: {
      getElementById: (id: string) => (els[id] ||= Object.assign(el(), { disabled: false, classList: { toggle() {} }, setAttribute() {} })),
      querySelectorAll: () => []
    },
    navigator: { serial: { getPorts: async () => ports } },
    api: { setSettings: async (p: object) => ({ ...c.state.settings, ...p }) },
    esc: String,
    raceKept: () => c.race,
    race: false,
    state: { settings: { timingHw: 'trackmate', ...settings } }
  });
  c.window = c;
  c.DragSources = g.DragSources;
  for (const f of ['hardware.js', 'trackmate.js', 'trackmatesim.js', 'devices.js', 'hardwareui.js'])
    vm.runInContext(require('./source.cjs').code('renderer/' + f), c, { filename: f });
  c.Hardware.timingChosen = () => 'trackmate';
  const hw = vm.runInContext('hw', c);
  const draw = () => {
    for (const k of Object.keys(els)) delete els[k];
    c.renderHardwareSettings(el());
  };
  const open = () => Object.assign(hw, { open: true, kind: 'serial', writer: { write: async (b: Uint8Array) => wrote.push([...b]) } });
  return { c, els, hw, wrote, draw, open };
}
test('27: while a race is open the TrackMate can still be connected, and stays locked once it is', () => {
  const p = tmPage({});
  p.c.race = true;
  p.draw();
  assert.deepEqual([p.els['hw-serial'].disabled, p.els['hw-virtual'].disabled, p.els['hw-conn'].disabled], [false, false, false]);
  assert.deepEqual([p.els['hw-lanes'].disabled, p.els['hw-nc'].disabled, p.els['hw-baud'].disabled], [true, true, true]);
  assert.match(p.els['hw-msg'].textContent, /you can connect the Trackmate now/);
  p.open();
  p.draw();
  assert.deepEqual([p.els['hw-serial'].disabled, p.els['hw-virtual'].disabled, p.els['hw-conn'].disabled], [true, true, true]);
});
test('30: a new sensor type or debounce goes to the connected TrackMate at once', async () => {
  const p = tmPage({});
  p.open();
  p.draw();
  await p.els['hw-nc'].onchange({ target: { value: '0' } });
  const want = [...p.c.Hardware.trackmateInit({ lanes: 2, closed: false, debounce: 1 })].map((b: Uint8Array) => [...b]);
  assert.deepEqual(p.wrote, want);
  p.wrote.length = 0;
  await p.els['hw-deb'].onchange({ target: { value: '4' } });
  assert.equal(p.wrote.length, want.length);
  p.c.race = true;
  p.wrote.length = 0;
  await p.els['hw-deb'].onchange({ target: { value: '7' } });
  assert.deepEqual([p.wrote.length, p.c.state.settings.tmDeb], [0, 4], 'not in a race');
});
test('31: two adapters of the same kind: the TrackMate does not connect to the first by itself', async () => {
  const opened: number[] = [],
    port = (n: number) => ({
      getInfo: () => ({ usbVendorId: 1, usbProductId: 2 }),
      open: async () => {
        opened.push(n);
        throw Error('no port');
      }
    }),
    s = { tmDevice: { vid: 1, pid: 2 } };
  await tmPage(s, [port(1), port(2)]).c.tmAutoConnect();
  assert.deepEqual(opened, []);
  await tmPage(s, [port(3)]).c.tmAutoConnect();
  assert.deepEqual(opened, [3]);
});
test('81: the TrackMate page says what its call button does in a race', () => {
  const src = require('./source.cjs').code('renderer/hardwareui.js');
  assert.ok(!src.includes('A drag race does not use it'));
  assert.ok(src.includes('In a race this button stops the run'));
});
