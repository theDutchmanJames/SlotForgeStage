'use strict';
// The lamp board (renderer/lampboard.ts): its pins, what a board is for, telling two boards with the same USB numbers apart, and what its lamps show in a
// race; with simulated boards (stagesim.ts) behind simulated ports.
const test = require('node:test'),
  assert = require('node:assert/strict');
const g: any = globalThis; // any: the app's globals, put there by the test
const K = require('../renderer/stagelink.js'),
  Sim = require('../renderer/stagesim.js'),
  LB = require('../renderer/lampboard.js'),
  Detect = require('../renderer/hwdetect.js');
g.DragStrip = require('../renderer/drag/strip.js');
require('../renderer/devices.js');
const Sources = require('../renderer/dragsources.js');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const DARK = { prestage: false, stage: false, amber: [false, false, false], green: false, red: false };

test('the pins: every lamp its own valid pin on every board, and no beam, button or relay', () => {
  for (const b of K.BOARDS)
    for (const fit of ['both', 'tree', 'win'])
      for (const chain of [false, true]) {
        const lay = LB.layout(b, fit, chain);
        assert.deepEqual(K.cleanLayout(lay, b), lay, `${b} ${fit} ${chain}: the board takes it as it is`);
        assert.equal(LB.kindOf(lay), 'lamps');
        assert.equal(LB.fitIn(lay), fit);
        assert.equal(Object.keys(lay.outputs.L).length + Object.keys(lay.outputs.R).length, { both: 16, tree: 14, win: 2 }[fit as 'both']);
      }
  assert.equal(LB.layout('nano').sr, 0, 'no shift registers needed');
});

test('what a board is for', () => {
  assert.equal(LB.kindOf(K.layout('mega')), 'timing');
  assert.equal(LB.kindOf(K.cleanLayout({}, 'mega')), 'blank');
  const one = (o: object) => LB.kindOf(K.cleanLayout(o, 'mega'));
  assert.equal(one({ outputs: { L: { power: { pin: 'D30' }, green: { pin: 'D27' } } } }), 'timing', 'a relay');
  assert.equal(one({ buttons: { stop: { pin: 'D5' } }, outputs: { L: { green: { pin: 'D27' } } } }), 'timing', 'a button');
  assert.equal(LB.kindOf(LB.onlyLamps(K.layout('mega'), 'mega')), 'lamps');
});

test('another choice of lamps keeps the pins that stay', () => {
  const lay = LB.layout('nano', 'win');
  lay.outputs.L.win = { pin: 'D2', inv: 1 };
  lay.outputs.R.win.inv = 1;
  const both = LB.refit(lay, 'both', 'nano');
  assert.equal(both.outputs.L.win.pin, 'D2');
  const pins = [...Object.values(both.outputs.L), ...Object.values(both.outputs.R)] as { pin: string; inv: number }[];
  assert.equal(new Set(pins.map(p => p.pin)).size, 16);
  assert.ok(
    pins.every(p => p.inv === 1),
    'new lamps switch the same way'
  );
  assert.deepEqual(LB.refit(both, 'win', 'nano').outputs.L, { win: { pin: 'D2', inv: 1 } });
});

test('from one look to the next: on before off, both lanes in one command, never a tree or a relay', () => {
  const text = (a: Uint8Array[]) => a.map(b => String.fromCharCode(...b).trim());
  const a1 = LB.litOf({ L: { ...DARK, amber: [true, false, false] }, R: { ...DARK, amber: [true, false, false] } }),
    a2 = LB.litOf({ L: { ...DARK, amber: [false, true, false] }, R: { ...DARK, red: true }, win: ['L'] });
  assert.deepEqual(text(LB.changes(new Set(), a1)), ['B LR amber1 1']);
  assert.deepEqual(text(LB.changes(a1, a2)), ['B L amber2 1', 'B R red 1', 'B LR amber1 0', 'W L']);
  assert.deepEqual(text(LB.changes(a2, new Set())), ['B L amber2 0', 'B R red 0', 'W 0']);
  assert.deepEqual(LB.changes(a2, a2), []);
});

// ---- which board is which, without ports ----
const usb = (name: string, vid = 0x1a86, pid = 0x7523) => ({ name, getInfo: () => ({ usbVendorId: vid, usbProductId: pid }) });
const CH = { vid: 0x1a86, pid: 0x7523 };
function finderOf(says: Record<string, string | null>, used: { lamps: any; timing: any[] } = { lamps: null, timing: [] }) {
  // any: stand-in ports
  const asked: string[] = [];
  const f = LB.createFinder({
    probe: async (p: { name: string }) => {
      asked.push(p.name);
      return says[p.name] ?? null;
    },
    inUse: () => used
  });
  return { f, asked, used };
}
test('two boards with the same USB numbers', async () => {
  const a = usb('a'),
    b = usb('b'),
    c = usb('c'),
    all = [a, b];
  let x = finderOf({ a: 'timing', b: 'lamps' });
  assert.equal(await x.f.pick('lamps', all, CH, { vid: 1, pid: 2 }), null, 'two that match and no timing board like it: not guessed');
  assert.equal(await x.f.pick('lamps', [a, usb('z', 1, 2)], CH, { vid: 1, pid: 2 }), a);
  assert.deepEqual(x.asked, [], 'different numbers: nothing is asked');
  assert.deepEqual(await Promise.all([x.f.pick('timing', all, CH, CH), x.f.pick('lamps', all, CH, CH)]), [a, b]);
  assert.deepEqual(x.asked, ['a', 'b'], 'each asked once');
  x.f.forget(a);
  await x.f.pick('timing', all, CH, CH);
  assert.deepEqual(x.asked, ['a', 'b', 'a'], 'unplugged: asked again');
  // the lamp board alone is never taken for the timing board, and the other way round
  x = finderOf({ a: 'timing', b: 'lamps' });
  assert.equal(await x.f.pick('timing', [b], CH, CH), null);
  assert.equal(await x.f.pick('lamps', [a], CH, CH), null);
  // no answer once: asked again the next time
  const says: Record<string, string | null> = { b: 'lamps' };
  x = finderOf(says);
  assert.equal(await x.f.pick('timing', all, CH, CH), null, 'silent: not taken as our board');
  says.a = 'timing';
  assert.equal(await x.f.pick('timing', all, CH, CH), a);
  // a board without pins is taken only when the other one is known
  assert.equal(await finderOf({ a: 'timing', b: 'blank' }).f.pick('lamps', all, CH, CH), b);
  assert.equal(await finderOf({ a: 'blank', b: 'blank' }).f.pick('lamps', all, CH, CH), null);
  assert.equal(await finderOf({ a: 'timing', b: 'blank' }).f.pick('lamps', [a, b, c], CH, CH), null, 'a silent third one');
  assert.equal(await finderOf({ a: 'lamps', b: 'lamps' }).f.pick('lamps', all, CH, CH), null, 'two lamp boards');
  // timing hardware of another make never answers
  assert.equal(await finderOf({ b: 'lamps' }).f.pick('timing', all, CH, CH, true), a);
  assert.equal(await finderOf({ b: 'lamps' }).f.pick('timing', [a, b, c], CH, CH, true), null);
  // the lamp board is connected and said what it is: a timing board put back in a race is not kept waiting
  x = finderOf({}, { lamps: b, timing: [] });
  assert.equal(await x.f.pick('timing', all, CH, CH), null, 'it did not say what it is yet');
  x = finderOf({}, { lamps: b, timing: [] });
  x.f.claim(b, 'lamps');
  assert.equal(await x.f.pick('timing', all, CH, CH), a);
  assert.deepEqual(x.asked, []);
  // the one port that is left is no lamp board because something else times the race
  assert.equal(await finderOf({ a: 'timing' }, { lamps: null, timing: [usb('dp', 9, 9)] }).f.pick('lamps', [a], CH, CH), null);
  assert.equal(await finderOf({}, { lamps: null, timing: [b] }).f.pick('lamps', [a, b], CH, CH), null, 'a printer');
});

// ---- simulated boards behind ports ----
function board(name: string, lay: object | null, type = 'nano', mute = false, version = K.VERSION) {
  const sim = Sim.createSim({ board: type, version });
  const p: any = {
    // any: a stand-in Web Serial port
    name,
    sim,
    opened: 0,
    wrote: [] as string[],
    readable: null,
    writable: null,
    getInfo: () => ({ usbVendorId: CH.vid, usbProductId: CH.pid })
  };
  let ctl: any = null, // any: the stream's controller
    timer: any = null; // any: a timer
  sim.onData((b: Uint8Array) => ctl && !mute && ctl.enqueue(b));
  p.open = async () => {
    if (p.readable) throw new Error('already open');
    p.opened++;
    p.readable = new ReadableStream({ start: c => void (ctl = c), cancel: () => void (ctl = null) });
    p.writable = {
      getWriter: () => ({
        write: async (b: Uint8Array) => {
          p.wrote.push(String.fromCharCode(...b).trim());
          sim.write(b);
        },
        releaseLock() {}
      })
    };
    sim.start(); // (an Arduino restarts when its port opens)
    timer = setInterval(() => sim.tick(), 5);
  };
  p.close = async () => {
    clearInterval(timer);
    ctl = null;
    p.readable = p.writable = null;
  };
  p.pull = () => {
    const c = ctl;
    p.close();
    if (c) c.close();
  };
  if (lay) {
    sim.start();
    [...K.layoutCommands(lay, type), K.C.save()].forEach((c: Uint8Array) => sim.write(c));
    sim.tick();
  }
  return p;
}
const lit = (p: any) => p.sim.pcBulb; // any: the simulated board

test('two simulated boards: both connect by themselves, each as what it is, and the lamps follow a race', async () => {
  const timing = board('timing', K.layout('nano')),
    lamps = board('lamps', LB.layout('nano')),
    mute = board('mute', null, 'nano', true);
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    was = { state: g.state, api: g.api };
  let ports = [timing, lamps];
  Object.defineProperty(globalThis, 'navigator', {
    value: { serial: { getPorts: async () => ports, addEventListener() {} } },
    configurable: true
  });
  g.state = { settings: { timingHw: 'stage', stageDevice: CH, lampDevice: CH } };
  const stage = g.Devices.get('stage');
  let race: any = null; // any: the binding of a race
  try {
    assert.deepEqual(await Promise.all([stage.connect(false), LB.connect(false)]), [true, true]);
    assert.deepEqual([Sources.openPort().name, LB.openPort().name], ['timing', 'lamps']);
    for (let i = 0; i < 100 && !LB.driver.ready(); i++) await wait(10);
    assert.equal(LB.driver.ready(), true);

    let look: any = { L: { ...DARK, prestage: true, stage: true }, R: { ...DARK, prestage: true }, win: [] }; // any: as bindRace takes it
    const said: boolean[] = [];
    race = LB.bindRace(
      () => look,
      (gone: boolean) => said.push(gone)
    );
    await wait(80);
    assert.deepEqual([lit(lamps).L.stage, !!lit(lamps).R.stage, lit(lamps).R.prestage], [true, false, true]);
    look = { L: { ...DARK, green: true }, R: { ...DARK, red: true }, win: ['L'], tree: true };
    await wait(120);
    assert.deepEqual([lit(lamps).L.green, lit(lamps).R.red, !!lit(lamps).L.stage, lamps.sim.win.L], [true, true, false, true]);
    look = null; // (the run is accepted: the lamps stay until the next pair is called)
    await wait(80);
    assert.equal(lit(lamps).L.green, true);

    // the cable is pulled and put back: the lamps come back as they were wanted, the timing board is not touched
    lamps.pull();
    await wait(20);
    assert.equal(LB.link.connected, false);
    look = { L: { ...DARK, amber: [true, true, true] }, R: { ...DARK }, win: [] };
    assert.equal(await LB.connect(false), true);
    for (let i = 0; i < 100 && !lit(lamps).L.amber1; i++) await wait(10);
    assert.deepEqual([lit(lamps).L.amber1, !!lit(lamps).L.green, lamps.sim.win.L], [true, false, false]);
    assert.deepEqual(said, [true, false]);
    assert.equal(timing.opened, 2, 'asked once, then connected');
    race.off();
    race = null;
    await wait(20);
    assert.equal(!!lit(lamps).L.amber1, false, 'all off after the race');
    assert.ok(!lamps.wrote.some((x: string) => /^(TREE (full|pro)|P |LAUNCH)/i.test(x)), 'no tree, no relay');

    // presses during an attempt: joined, not a second port.open; Forget during one: it does not connect after all
    await stage.close();
    await LB.close();
    LB.finder.forget(timing);
    LB.finder.forget(lamps);
    assert.deepEqual(await Promise.all([stage.connect(false), stage.connect(true), stage.connect(false)]), [true, true, true]);
    const late = LB.connect(false);
    await LB.close();
    assert.equal(await late, false);
    assert.deepEqual([LB.openPort(), lamps.readable], [null, null]);
    // the lamp board is not taken as the timing board when its port is chosen by hand
    await stage.close();
    await assert.rejects(stage.connect(true, lamps), /lamp board/);
    assert.equal(lamps.readable, null);

    // only listened to: nothing is written to a device that does not speak our protocol
    assert.equal(await LB.probe(mute), null);
    assert.deepEqual([mute.wrote, mute.readable], [[], null]);

    // found by itself on Home: with the same numbers the boards say which one times, and the lamp board is never offered
    await stage.close();
    await LB.close();
    ports = [lamps];
    const used: string[] = [];
    const ctx = () => ({
      settings: g.state.settings,
      chosen: 'stage',
      open: false,
      faulted: true,
      find: async () => LB.timingPort(ports, CH, 'stage')
    });
    await Detect.start({ context: ctx, connect: async (_: string, p: { name: string }) => used.push(p.name) });
    assert.deepEqual(used, [], 'the lamp board alone');
    ports = [lamps, timing];
    await Detect.consider(lamps);
    assert.deepEqual(used, ['timing']);
    assert.deepEqual(Detect.offers, []);
  } finally {
    if (race) race.off();
    await stage.close();
    await LB.close();
    Object.assign(g, was);
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
  }
});

test('a board with a sketch before 1.1, which does not check its lines, says what it is as well', async () => {
  assert.equal(await LB.probe(board('old', K.layout('nano'), 'nano', false, '1.0.1')), 'timing');
});

test('a timing board that was chosen by mistake gets nothing', async () => {
  const wrong = board('wrong', K.layout('nano'));
  assert.equal(await LB.connect(false, wrong), false, 'no Web Serial here');
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { serial: { getPorts: async () => [wrong] } }, configurable: true });
  try {
    assert.equal(await LB.connect(false, wrong), true);
    for (let i = 0; i < 200 && !LB.link.layoutRead; i++) await wait(10);
    const race = LB.bindRace(() => ({ L: { ...DARK, green: true }, R: DARK, win: ['L'] }));
    await wait(80);
    race.off();
    assert.ok(!wrong.wrote.some((x: string) => /^(B|W|TREE|P|LAUNCH) /.test(x)), wrong.wrote.join());
  } finally {
    await LB.close();
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
  }
});
