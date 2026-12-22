'use strict';
// 2026-12: the SlotForge Mega (docs/slotforge-mega/PROTOCOL.md): the guide's pin layouts, the names, the parser, the link's clock, the virtual Mega's own
// reactions (calls, yellow, the safe state, the finder, tests) and the race glue.
const test = require('node:test'),
  assert = require('node:assert/strict');
const M = require('../renderer/megalink.js'),
  Sim = require('../renderer/megasim.js'),
  Race = require('../renderer/megarace.js');

const roles = (lay: Record<string, { role: string; arg: number }>) =>
  Object.fromEntries(Object.entries(lay).map(([pin, p]) => [pin, p.arg ? `${p.role}${p.arg}` : p.role]));
const ALL = { laneCalls: true, central: true, yellow: true, startLight: true, flags: true };

test("the guide's layouts: two lanes with everything (step 8B), the pins of the guide", () => {
  const lay = roles(M.layout(2, { ...ALL, sectors: true }));
  assert.deepEqual(lay, {
    A8: 'finish1',
    A9: 'finish2',
    A10: 'sector11',
    A11: 'sector21',
    A12: 'sector12',
    A13: 'sector22',
    D40: 'lanecall1',
    D41: 'lanecall2',
    D2: 'central',
    D3: 'yellow',
    D24: 'power',
    D25: 'full',
    D4: 'greens',
    D5: 'yellows',
    D6: 'red1',
    D7: 'red2',
    D8: 'red3',
    D9: 'red4',
    D10: 'red5',
    D11: 'flagred',
    D12: 'flagyellow'
  });
  assert.equal(M.guideStep(2, { ...ALL, sectors: true }), '8B');
  assert.equal(M.layoutName(2, { ...ALL, sectors: true }), '2-Lane Laptiming, Sectors, Lane Calls, Central Call, Yellow Call, Startlights, Flags');
  assert.equal(M.layoutName(2, {}), '2-Lane Laptiming');
  assert.deepEqual(M.check(M.layout(2, { ...ALL, sectors: true })), [], 'every sensor on a fast pin, nothing twice');
});

test('more lanes: 3, 4, 6 and 8 keep every other pin; sectors above two lanes move everything off the fast pins; 9-16 lanes is the expert layout', () => {
  const six = M.layout(6, ALL);
  assert.equal(six.A13.role, 'finish');
  assert.equal(six.A13.arg, 6);
  assert.equal(six.D45.role, 'lanecall');
  assert.equal(six.D2.role, 'central');
  assert.equal(six.D4.role, 'greens');
  assert.equal(M.guideStep(6, ALL), '8 on 6 lanes');
  assert.equal(M.guideStep(4, { laneCalls: true, central: true, yellow: true }), '4 on 4 lanes');
  const s8 = M.layout(8, { ...ALL, sectors: true });
  assert.equal(M.variantOf(8, { sectors: true }), 'sectors');
  assert.deepEqual([s8.D50.role, s8.D50.arg, s8.D13.arg, s8.D2.role, s8.D2.arg, s8.D15.arg], ['sector1', 1, 8, 'sector2', 1, 8]);
  assert.deepEqual([s8.D35.role, s8.D36.role, s8.D26.role, s8.D27.role, s8.D32.arg, s8.D33.role, s8.D34.role], ['central', 'yellow', 'greens', 'yellows', 5, 'flagred', 'flagyellow']);
  assert.deepEqual(M.check(s8), [], 'the sector page uses all 24 fast pins for its sensors');
  assert.equal(M.guideStep(8, { ...ALL, sectors: true }), 'Sector timing, eight lanes');
  const s16 = M.layout(16, ALL);
  assert.deepEqual([s16.D50.role, s16.D50.arg, s16.D13.arg, s16.A0.role, s16.A0.arg, s16.A7.arg], ['finish', 9, 16, 'lanecall', 9, 16]);
  assert.deepEqual([s16.D2.role, s16.D26.role, s16.D33.role], ['central', 'greens', 'flagred']);
  assert.ok(M.problemsOf(12, { sectors: true }).length, 'no sectors beyond 8 lanes');
  assert.deepEqual(M.problemsOf(8, { sectors: true }), []);
});

test('a layout is cleaned and checked: unknown pins and roles go, the serial pins are never used, a lane twice and a slow sensor pin are named', () => {
  const lay = M.cleanLayout({ D0: { role: 'finish', arg: 1 }, X9: { role: 'finish', arg: 1 }, A8: { role: 'finish', arg: 1 }, D30: { role: 'finish', arg: 1 }, D6: { role: 'red', arg: 9 }, D7: { role: 'bogus' } });
  assert.deepEqual(Object.keys(lay), ['A8', 'D30']);
  const w = M.check(lay);
  assert.ok(w.some((x: string) => /Lane 1 · finish line is on A8 and D30/.test(x)));
  assert.ok(w.some((x: string) => /D30 is not a fast pin/.test(x)));
  assert.deepEqual(M.check(M.cleanLayout({ A10: { role: 'sector1', arg: 3 } })), ['Lane 3 has a sector sensor but no finish-line sensor.']);
});

test('the parser: the lines of the protocol, and noise is nothing', () => {
  assert.deepEqual(M.parseLine('X 2 1 12345.678'), { type: 'hit', lane: 1, sector: 1, ms: 12345.678 });
  assert.deepEqual(M.parseLine('C 0 10.5'), { type: 'call', lane: null, ms: 10.5 });
  assert.deepEqual(M.parseLine('C 3 10'), { type: 'call', lane: 2, ms: 10 });
  assert.deepEqual(M.parseLine('Q 1 0 Y y'), { type: 'state', q: { power: true, full: false, lights: 'Y', cause: 'y' } });
  assert.deepEqual(M.parseLine('F A8 0'), { type: 'finder', pin: 'A8', level: 0 });
  assert.equal(M.parseLine('X 17 0 5'), null, 'no lane 17');
  assert.equal(M.parseLine('X 1 3 5'), null, 'no sector 3');
  assert.equal(M.parseLine('X 1 0 abc'), null);
  assert.equal(M.parseLine('garbage'), null);
  assert.equal(M.parseLine('F Z9 1'), null);
  const read = M.lineReader();
  assert.deepEqual(read([...Buffer.from('T 25')]), []);
  assert.deepEqual(read([...Buffer.from('0.000\r\nK\n')]), ['T 250.000', 'K']);
});

test("the link: the Mega's clock to the PC's from the fastest tick, a restarted Mega starts again, the dump becomes the layout", () => {
  let now = 1000;
  const L = M.createLink({ now: () => now });
  const ev: any[] = []; // any: link events of every type
  L.on((e: any) => ev.push(e));
  L.setConnected(true);
  const feed = (s: string) => L.feed([...Buffer.from(s + '\n')]);
  feed('HELLO SFMEGA 1.0.0 1');
  now = 1260;
  feed('T 250.000'); // 10 ms on the way
  now = 1503;
  feed('T 500.000'); // 3 ms: the best
  now = 1600;
  feed('X 1 0 590.500');
  assert.equal(ev.find(e => e.type === 'hit').at, 590.5 + 1003);
  // a reset: the clock starts at 0 again
  now = 9000;
  feed('T 0.000');
  now = 9100;
  feed('X 2 0 99.000');
  assert.equal(ev.filter(e => e.type === 'hit')[1].at, 9099);
  feed('P A8 1 1 0');
  feed('P D24 10 0 0');
  feed('O blackout 300');
  feed('D.');
  assert.deepEqual(L.layout, { A8: { role: 'finish', arg: 1, flags: 0 }, D24: { role: 'power', arg: 0, flags: 0 } });
  assert.equal(L.options.blackout, 300);
  assert.deepEqual(ev.find(e => e.type === 'hello'), { type: 'hello', version: '1.0.0', proto: 1, board: 'mega' });
});

// a virtual Mega wired to a link, with a hand-driven clock
function rig(layout?: Record<string, unknown>) {
  let now = 0;
  const sim = Sim.createSim({ now: () => now, cars: [], layout });
  const L = M.createLink({ now: () => now });
  const ev: any[] = []; // any: link events
  L.on((e: any) => ev.push(e));
  sim.onData((b: Uint8Array) => L.feed(b));
  L.setSender((b: Uint8Array) => sim.write(b));
  L.setConnected(true);
  sim.running = true;
  sim.start();
  return {
    sim,
    L,
    ev,
    at: (t: number) => {
      now = t;
      sim.tick();
    },
    send: (b: Uint8Array) => L.send(b)
  };
}

test('the virtual Mega: a beam gives one lap (the blackout stops a bounce), a sector beam its sector', () => {
  const r = rig(M.layout(2, { ...ALL, sectors: true }));
  r.at(1000);
  r.sim.press('A8', 0);
  r.sim.press('A8', 1);
  r.at(1100);
  r.sim.press('A8', 0); // (a bounce 100 ms later: inside the 300 ms blackout)
  r.sim.press('A8', 1);
  r.sim.press('A12', 0);
  const hits = r.ev.filter(e => e.type === 'hit');
  assert.deepEqual(
    hits.map(e => [e.lane, e.sector]),
    [
      [0, 0],
      [1, 1]
    ]
  );
});

test('the central call cuts the track and shows red at once; pulled out, the track stays off until Timing resumes', () => {
  const r = rig();
  r.send(M.C.power(true));
  r.send(M.C.full(true));
  r.send(M.C.lights('G'));
  assert.deepEqual(r.L.q, { power: true, full: true, lights: 'G', cause: '-' });
  r.sim.press('D2', 0);
  assert.deepEqual(r.L.q, { power: false, full: true, lights: 'S', cause: 'c' });
  assert.equal(r.sim.state().outputs.D11, 1, 'the red flag lights');
  assert.equal(r.sim.state().outputs.D6 + r.sim.state().outputs.D10, 2, 'all five reds');
  assert.ok(r.ev.some(e => e.type === 'call' && e.lane === null));
  r.send(M.C.power(true));
  assert.equal(r.L.q.power, false, 'nothing switches the track on while it is pushed in');
  assert.ok(r.ev.some(e => e.type === 'message' && /power refused/.test(e.text)));
  r.sim.press('D2', 1);
  assert.ok(r.ev.some(e => e.type === 'callReleased'));
  assert.equal(r.L.q.power, false, 'still off after it is pulled out');
  r.send(M.C.resume());
  assert.deepEqual(r.L.q, { power: false, full: true, lights: 'S', cause: '-' }, 'resumed: still off and red until Timing asks');
  r.send(M.C.power(true));
  r.send(M.C.lights('G'));
  assert.deepEqual(r.L.q, { power: true, full: true, lights: 'G', cause: '-' });
});

test('a lane call latches until Timing resumes; the yellow button lowers the voltage and shows yellow, and gives it back', () => {
  const r = rig();
  ['power', 'full'].forEach(k => r.send(M.C[k](true)));
  r.send(M.C.lights('G'));
  r.sim.press('D41', 0);
  r.sim.press('D41', 1);
  assert.equal(r.ev.find(e => e.type === 'call').lane, 1);
  assert.deepEqual([r.L.q.power, r.L.q.cause], [false, 'l']);
  r.send(M.C.resume());
  r.send(M.C.power(true));
  r.send(M.C.lights('G'));
  assert.equal(r.L.q.power, true);
  r.sim.press('D3', 0);
  assert.deepEqual(r.L.q, { power: true, full: false, lights: 'Y', cause: 'y' });
  assert.deepEqual([r.sim.state().outputs.D5, r.sim.state().outputs.D12, r.sim.state().outputs.D4], [1, 1, 0], 'the yellows and the yellow flags, not the greens');
  r.sim.press('D3', 1);
  assert.deepEqual(r.L.q, { power: true, full: true, lights: 'G', cause: '-' });
  assert.deepEqual(
    r.ev.filter(e => e.type === 'yellow').map(e => e.on),
    [true, false]
  );
});

test('the countdown lights, the keep-alive and the safe state, the finder and the output test', () => {
  const r = rig();
  r.send(M.C.lights('3'));
  const o = r.sim.state().outputs;
  assert.deepEqual([o.D6, o.D7, o.D8, o.D9, o.D10, o.D4], [1, 1, 1, 0, 0, 0], 'three reds of five');
  r.send(M.C.keepalive());
  r.send(M.C.power(true));
  r.at(2000);
  assert.equal(r.L.safe, false);
  r.at(3100);
  assert.equal(r.L.safe, true, 'three seconds without a keep-alive');
  assert.deepEqual([r.L.q.power, r.L.q.lights, r.L.q.cause], [false, 'S', 's']);
  r.send(M.C.keepalive());
  assert.equal(r.L.safe, false);
  assert.equal(r.L.q.power, false, 'after the safe state Timing switches the power on again');
  r.send(M.C.power(true));
  assert.equal(r.L.q.power, true);
  r.send(M.C.finder(true));
  r.sim.press('D30', 0);
  assert.deepEqual(r.ev.filter(e => e.type === 'finder').pop(), { type: 'finder', pin: 'D30', level: 0 });
  r.send(M.C.test('A8', 500));
  assert.ok(r.ev.some(e => e.type === 'message' && /A8 is an input/.test(e.text)), 'an input is never driven');
  r.send(M.C.test('D30', 500));
  assert.equal(r.sim.state().outputs.D30, 1, 'a free pin is driven for the test');
  r.at(3700);
  assert.equal(r.sim.state().outputs.D30, undefined, 'and let go after it');
});

test('the race glue: laps, a call and the yellow button raise the flags; the flags and the countdown drive the lights, the power and the voltage', () => {
  const r = rig();
  let phase = 'ready',
    flag = '',
    lights = 0;
  const laps: [number, number][] = [],
    did: string[] = [],
    sectors: number[] = [];
  const box = Race.bind({
    link: r.L,
    cars: () => [{ lane: 0 }, { lane: 1 }],
    crossCar: (i: number, at: number) => laps.push([i, at]),
    actions: {
      red: () => {
        did.push('red');
        flag = flag === 'red' ? '' : 'red';
      },
      yellow: () => {
        did.push('yellow');
        flag = flag === 'yellow' ? '' : 'yellow';
      },
      call: (lane: number) => did.push('call' + lane)
    },
    phase: () => phase,
    lights: () => lights,
    flag: () => flag,
    setup: { startPower: 'off' },
    onSector: (_i: number, s: number) => sectors.push(s),
    keepalive: false
  });
  assert.deepEqual([r.L.q.power, r.L.q.lights], [false, '0']);
  phase = 'countdown';
  lights = 4;
  box.sync();
  assert.equal(r.L.q.lights, '4');
  phase = 'running';
  box.sync();
  assert.deepEqual([r.L.q.power, r.L.q.full, r.L.q.lights], [true, true, 'G'], 'lights out: power and both greens');
  r.sim.press('A8', 0);
  assert.equal(laps.length, 1);
  // the yellow button: the race's yellow flag, cleared on release
  r.sim.press('D3', 0);
  assert.deepEqual([did.pop(), flag], ['yellow', 'yellow']);
  box.sync();
  r.sim.press('D3', 1);
  assert.deepEqual([did.pop(), flag], ['yellow', '']);
  box.sync();
  // a yellow raised on the screen switches the Mega too
  flag = 'yellow';
  box.sync();
  assert.deepEqual([r.L.q.full, r.L.q.lights], [false, 'Y']);
  flag = '';
  box.sync();
  // the central call: the red flag
  r.sim.press('D2', 0);
  assert.deepEqual([did.pop(), flag], ['red', 'red']);
  phase = 'paused';
  box.sync();
  assert.deepEqual([r.L.q.power, r.L.q.lights], [false, 'S']);
  r.sim.press('D2', 1);
  phase = 'running';
  flag = '';
  box.sync();
  assert.deepEqual([r.L.q.power, r.L.q.lights, r.L.q.cause], [true, 'G', '-'], 'Timing restarted: resume and power');
  // a lane call: which lane, and the red flag
  r.sim.press('D41', 0);
  assert.deepEqual(did.slice(-2), ['call1', 'red']);
  box.off();
  assert.deepEqual([r.L.q.power, r.L.q.full, r.L.q.lights], [false, false, '0']);
});

test('the sketch Timing hands out is the firmware as it is (node tools/pack-mega-sketch.ts after every change), and its version is the one Timing expects', () => {
  const fs = require('node:fs'),
    path = require('node:path');
  const S = require('../renderer/megasketch.js'),
    dir = path.join(__dirname, '..', 'firmware', 'SlotForge');
  const files = fs.readdirSync(dir).filter((f: string) => /\.(ino|h|cpp|md|txt)$/.test(f));
  assert.deepEqual(Object.keys(S.files).sort(), files.map((f: string) => 'SlotForge/' + f).sort());
  files.forEach((f: string) => assert.equal(S.files['SlotForge/' + f], fs.readFileSync(path.join(dir, f), 'utf8'), f + ' is packed as it is'));
  assert.equal(S.version, M.VERSION);
});

test('(review) the restart lights after a red flag keep the track off until lights out; a normal countdown follows the start-power setting', () => {
  assert.equal(Race.powerFor('countdown', 'red', true), false);
  assert.equal(Race.powerFor('countdown', '', true), true);
  assert.equal(Race.powerFor('countdown', '', false), false);
  assert.equal(Race.powerFor('running', 'red', true), false);
  assert.equal(Race.powerFor('paused', '', true), false);
});

test("(1.0.1) the restart guard: nothing goes to a real Mega while it is silent (its bootloader would stay), it waits and goes out once the Mega is heard", () => {
  let now = 0;
  const L = M.createLink({ now: () => now }),
    sent: string[] = [];
  L.setSender((b: Uint8Array) => sent.push(Buffer.from(b).toString().trim()));
  L.setGuard(true);
  L.setConnected(true);
  const feed = (s: string) => L.feed([...Buffer.from(s + '\n')]);
  L.send(M.C.keepalive());
  L.send(M.C.keepalive());
  L.send(M.C.power(true));
  assert.deepEqual(sent, [], 'the port just opened: the Mega resets and nothing is sent yet');
  now = 1100;
  feed('HELLO SFMEGA 1.0.1 1');
  assert.deepEqual(sent, ['!', 'M 1'], 'heard: what waited goes out, the same bytes once');
  now = 1300;
  feed('T 200.000');
  L.send(M.C.keepalive());
  assert.equal(sent.length, 3, 'a Mega that is talking gets everything at once');
  now = 1800; // 500 ms without a line: it may be restarting
  L.send(M.C.keepalive());
  assert.equal(sent.length, 3, 'silent: held');
  L.send(M.C.power(false));
  L.send(M.C.power(true));
  now = 1900;
  feed('HELLO SFMEGA 1.0.1 1');
  assert.deepEqual(sent.slice(3), ['!', 'M 0', 'M 1'], 'the same bytes again join the end: the last wish wins');
  sent.splice(3);
  now = 2000;
  feed('T 0.100');
  now = 2600;
  L.send(M.C.keepalive());
  assert.equal(sent.length, 3, 'silent again: held');
  now = 5100; // silent for 3 s: not a restart; the keep-alive goes on
  L.send(M.C.keepalive());
  assert.deepEqual(sent.slice(3), ['!', '!']);
  const V = M.createLink({ now: () => now }),
    vs: string[] = [];
  V.setSender(() => vs.push('x'));
  V.setConnected(true);
  V.send(M.C.keepalive());
  assert.equal(vs.length, 1, 'without the guard (the virtual Mega) nothing waits');
});

test('(1.0.1) D13 takes no relay or light: the bootloader blinks it at every reset', () => {
  assert.deepEqual(M.cleanLayout({ D13: { role: 'power', arg: 0, flags: 0 }, D12: { role: 'power', arg: 0, flags: 0 } }), { D12: { role: 'power', arg: 0, flags: 0 } });
  assert.deepEqual(M.cleanLayout({ D13: { role: 'finish', arg: 1, flags: 0 } }), { D13: { role: 'finish', arg: 1, flags: 0 } });
});

// ---- (1.1.0) SlotForge Nano and Uno: the guide's chapter "The Arduino Uno R3 or Nano V3 instead of the Mega" ----
test('(1.1.0) Uno / Nano layout A, step 8: everything of parts 1 and 2 on two lanes, the pins of the guide (page 65)', () => {
  const lay = roles(M.layout(2, ALL, 'uno'));
  assert.deepEqual(lay, {
    A0: 'finish1', A1: 'finish2', A2: 'lanecall1', A3: 'lanecall2', D2: 'central', D3: 'yellow', A4: 'power', A5: 'full',
    D4: 'greens', D5: 'yellows', D6: 'red1', D7: 'red2', D8: 'red3', D9: 'red4', D10: 'red5', D11: 'flagred', D12: 'flagyellow'
  });
  assert.equal(M.guideStep(2, ALL, 'uno'), 'A, step 8');
  assert.deepEqual(M.problemsOf(2, ALL, 'nano'), []);
});
test('(1.1.0) Uno / Nano layout A, step 3B: sectors on D4-D7; with the start light bridge they cannot both fit', () => {
  const lay = roles(M.layout(2, { sectors: true, central: true, yellow: true }, 'nano'));
  assert.deepEqual(lay, { A0: 'finish1', A1: 'finish2', D4: 'sector11', D5: 'sector21', D6: 'sector12', D7: 'sector22', D2: 'central', D3: 'yellow', A4: 'power', A5: 'full' });
  assert.equal(M.guideStep(2, { sectors: true, central: true, yellow: true }, 'nano'), 'A, step 3B');
  assert.equal(M.problemsOf(2, { ...ALL, sectors: true }, 'uno').length, 1);
});
test('(1.1.0) Uno / Nano layout B: eight lanes on A0-A5, D8, D9, the relays on D6 and D7; no room for sectors, lane calls or the start light', () => {
  const lay = roles(M.layout(8, { central: true, yellow: true, flags: true }, 'uno'));
  assert.deepEqual(lay, {
    A0: 'finish1', A1: 'finish2', A2: 'finish3', A3: 'finish4', A4: 'finish5', A5: 'finish6', D8: 'finish7', D9: 'finish8',
    D2: 'central', D3: 'yellow', D6: 'power', D7: 'full', D11: 'flagred', D12: 'flagyellow'
  });
  assert.equal(M.guideStep(8, { central: true, yellow: true, flags: true }, 'uno'), 'B, flag lights');
  assert.equal(M.problemsOf(8, { central: true, laneCalls: true }, 'uno').length, 1);
  assert.equal(M.problemsOf(9, {}, 'uno').length, 1, 'nine lanes do not fit an Uno');
});
test('(1.1.0) the boards: Uno / Nano pins, every pin fast, 8 lanes; a pin the Uno lacks is cleaned out; HELLO says the board', () => {
  assert.equal(M.pinsOf('uno').length, 20);
  assert.ok(M.fastOf('nano').has('D9') && !M.fastOf('nano').has('D0'));
  assert.deepEqual(M.cleanLayout({ A8: { role: 'finish', arg: 1, flags: 0 }, A0: { role: 'finish', arg: 9, flags: 0 }, A1: { role: 'finish', arg: 2, flags: 0 } }, 'uno'), { A1: { role: 'finish', arg: 2, flags: 0 } });
  assert.deepEqual(M.check({ A0: { role: 'finish', arg: 1, flags: 0 } }, 'uno'), [], 'every Uno pin is fast');
  assert.equal(M.parseLine('HELLO SFMEGA 1.1.0 1 nano').board, 'nano');
  assert.equal(M.parseLine('HELLO SFMEGA 1.0.1 1').board, 'mega', 'a sketch before 1.1.0 is a Mega');
});
test('(1.1.0) the virtual Uno says it is an Uno and refuses a pin it does not have', () => {
  let now = 0;
  const sim = Sim.createSim({ now: () => now, cars: [], board: 'uno' }),
    L = M.createLink({ now: () => now }),
    hello: unknown[] = [];
  L.setConnected(true);
  L.on((e: { type: string; board?: string }) => e.type === 'hello' && hello.push(e.board));
  sim.onData((b: Uint8Array) => L.feed(b));
  sim.start();
  now = 10;
  sim.tick();
  assert.deepEqual(hello, ['uno']);
  assert.equal(L.version.board, 'uno');
});

// ---- (1.2.0) pit stops on the finish-line sensor, as on a Trackmate: the board says when a beam stays broken (B 1) and when it is clear again (B 0) ----
test('(1.2.0) the parser: B <lane> <1|0> <ms> is a car standing on (or gone from) the finish-line beam; a bad one is nothing', () => {
  assert.deepEqual(M.parseLine('B 2 1 1234.500'), { type: 'held', lane: 1, on: true, ms: 1234.5 });
  assert.deepEqual(M.parseLine('B 1 0 99.000'), { type: 'held', lane: 0, on: false, ms: 99 });
  assert.equal(M.parseLine('B 0 1 99.000'), null);
  assert.equal(M.parseLine('B 1 2 99.000'), null);
  assert.equal(M.parseLine('B 17 1 99.000'), null);
  assert.ok(M.newerOrSame('1.2.0', '1.2.0') && M.newerOrSame('1.10.0', '1.2.0') && !M.newerOrSame('1.1.0', '1.2.0') && !M.newerOrSame('', '1.2.0'));
});

test('(2.10.3) the calls follow the Track Call: a lane call is a yellow flag and a Race Director call, the central call is the Track Call; the track comes back as the race wants', () => {
  const r = rig();
  let phase = 'running',
    flag = '';
  const did: string[] = [];
  const box = Race.bind({
    link: r.L,
    cars: () => [{ lane: 0 }, { lane: 1 }],
    crossCar: () => {},
    actions: {
      red: () => {
        did.push('red');
        flag = flag === 'red' ? '' : 'red';
      },
      yellow: () => {
        did.push('yellow');
        flag = flag === 'yellow' ? '' : 'yellow';
      },
      call: (lane: number) => {
        did.push('call' + lane);
        if (!flag) flag = 'yellow';
      }
    },
    trackcall: () => {
      did.push('trackcall');
      flag = 'red';
      phase = 'paused';
    },
    followPower: true,
    phase: () => phase,
    lights: () => 0,
    flag: () => flag,
    setup: {},
    keepalive: false
  });
  r.at(10);
  assert.deepEqual([r.L.q.power, r.L.q.lights], [true, 'G']);
  // a lane call: the Mega cuts the track; the race makes it a yellow flag and the track comes back slowed
  r.sim.press('D40', 0);
  r.sim.press('D40', 1);
  assert.deepEqual(did, ['call0'], 'no red flag');
  assert.deepEqual([r.L.q.power, r.L.q.full, r.L.q.lights], [true, false, 'Y'], 'power back, lowered voltage, yellow lights');
  flag = '';
  box.sync();
  // the central call: the Track Call (here a red flag, with Track power during Red: On)
  r.sim.press('D2', 0);
  assert.deepEqual(did.slice(1), ['trackcall']);
  assert.equal(r.L.q.power, false, 'still pushed in: the track stays off');
  r.sim.press('D2', 1);
  assert.deepEqual([r.L.q.power, r.L.q.lights], [true, 'S'], 'pulled out: the race wants power during the red flag');
  // Track power during Red: Off (race.js asks power(false))
  box.power(false);
  assert.equal(r.L.q.power, false);
  assert.equal(box.powerWanted(), false);
  // Track power during Yellow: Off: a lane call leaves the track off, with the yellow lights (not the call's red)
  phase = 'running';
  flag = '';
  box.sync();
  r.sim.press('D41', 0);
  r.sim.press('D41', 1);
  assert.deepEqual([r.L.q.power, r.L.q.lights], [false, 'Y']);
  // the Track Call "track power": switched off while racing shows the reds
  flag = '';
  box.sync();
  assert.deepEqual([r.L.q.power, r.L.q.lights], [false, 'S']);
  box.power(true);
  assert.deepEqual([r.L.q.power, r.L.q.lights], [true, 'G']);
  // the yellow button held, then a lane call: releasing the button leaves the call's yellow
  r.sim.press('D3', 0);
  assert.equal(flag, 'yellow');
  r.sim.press('D40', 0);
  r.sim.press('D40', 1);
  r.sim.press('D3', 1);
  assert.equal(flag, 'yellow', 'the call is still open for the Race Director');
});

// a race that only keeps its phase, its flag and its start lights, as race.ts does
function lightsRig(o: { startPower?: string } = {}) {
  const r = rig();
  const g = { phase: 'ready', flag: '', lights: 0, notes: [] as string[], restarting: false };
  const box = Race.bind({
    link: r.L,
    cars: () => [{ lane: 0 }, { lane: 1 }],
    crossCar: () => {},
    actions: {
      red: () => {
        if (g.phase === 'countdown') g.phase = g.restarting ? 'paused' : 'ready';
        else {
          g.flag = 'red';
          g.phase = 'paused';
        }
        g.restarting = false;
        g.lights = 0;
        box.sync();
      },
      yellow: () => {
        g.flag = g.flag === 'yellow' ? '' : 'yellow';
        box.sync();
      },
      call: () => {}
    },
    trackcall: () => {},
    followPower: true,
    phase: () => g.phase,
    lights: () => g.lights,
    flag: () => g.flag,
    onNotice: (t: string) => g.notes.push(t),
    setup: { startPower: o.startPower },
    keepalive: false
  });
  const to = (phase: string, flag = '', lights = 0) => {
    Object.assign(g, { phase, flag, lights });
    box.sync();
  };
  return { r, g, box, to };
}

test('(2.10.3) a call during the start lights, with the track off before the start: the next countdown lights its reds one by one, not all five', () => {
  const { r, g, to } = lightsRig({ startPower: 'off' });
  to('countdown', '', 2);
  assert.equal(r.L.q.lights, '2');
  r.sim.press('D40', 0);
  r.sim.press('D40', 1);
  assert.equal(g.phase, 'ready', 'the start is aborted');
  to('countdown', '', 1);
  assert.deepEqual([r.L.q.lights, r.L.q.power], ['1', false]);
  to('countdown', '', 2);
  assert.equal(r.L.q.lights, '2');
});

test('(2.10.3) a call during the restart lights after a red flag calls the restart off', () => {
  const { r, g, to } = lightsRig();
  to('running');
  to('paused', 'red');
  g.restarting = true;
  to('countdown', 'red', 3);
  r.sim.press('D41', 0);
  r.sim.press('D41', 1);
  assert.deepEqual([g.phase, g.flag, r.L.q.lights], ['paused', 'red', 'S']);
});

test('(2.10.3) the yellow button pushed in before the start: the race gets its yellow flag at lights out, and releasing it clears the flag', () => {
  const { r, g, to } = lightsRig();
  r.sim.press('D3', 0);
  to('countdown', '', 3);
  assert.equal(g.flag, '');
  to('running');
  assert.deepEqual([g.flag, r.L.q.lights], ['yellow', 'Y']);
  r.sim.press('D3', 1);
  assert.deepEqual([g.flag, r.L.q.lights], ['', 'G']);
  // released before the start: no yellow
  r.sim.press('D3', 0);
  to('paused', 'red');
  r.sim.press('D3', 1);
  to('running');
  assert.equal(g.flag, '');
});

test('(2.10.3) the central call still pushed in when the start lights begin: the race screen says so', () => {
  const { r, g, to } = lightsRig();
  r.sim.press('D2', 0);
  g.notes.length = 0;
  to('countdown', '', 0);
  assert.equal(g.notes.length, 1);
  assert.match(g.notes[0], /still pushed in/);
  r.sim.press('D2', 1);
  assert.equal(g.notes[g.notes.length - 1], '', 'pulled out: the word goes');
});

test('(1.2.0) flashing flag lights: the red ones for a red flag and a call, not for a pause; the five reds stay on; a sketch before 1.2.0 is told S', () => {
  const { r, to } = lightsRig();
  const out = (role: string) => Object.entries(r.sim.layout as Record<string, { role: string }>).filter(([, p]) => p.role === role).map(([pin]) => r.sim.state().outputs[pin]);
  // how often a role's lamps change in 2 s
  let t = 1000;
  const changes = (role: string) => {
    let n = 0,
      was = out(role).join('');
    for (let i = 0; i < 200; i++) {
      r.at((t += 10));
      const now = out(role).join('');
      if (now !== was) n++;
      was = now;
    }
    return n;
  };
  r.sim.options.safe = 0;
  to('running');
  to('paused', 'red');
  assert.equal(r.L.q.lights, 'S', 'the board says S, as before');
  assert.equal(changes('flagred'), 0, 'steady unless it is chosen');
  r.L.send(M.C.option('flashred', 1));
  assert.ok(changes('flagred') >= 7, '2 Hz');
  assert.equal(changes('red'), 0, 'the start light reds stay on');
  to('running', 'yellow');
  assert.equal(changes('flagyellow'), 0, 'yellow has its own choice');
  r.L.send(M.C.option('flash', 1));
  assert.ok(changes('flagyellow') >= 7);
  to('paused');
  assert.equal(changes('flagred'), 0, 'a pause is steady');
  assert.deepEqual(out('flagred'), [1]);
  // a call (the central call, pushed in) and lost contact: the board flashes by itself
  r.sim.press('D2', 0);
  assert.ok(changes('flagred') >= 7, 'a call');
  r.sim.press('D2', 1);
  assert.equal(changes('flagred'), 0);
  r.sim.safe = true;
  assert.ok(changes('flagred') >= 7, 'the safe state');
  r.sim.safe = false;
  // switched off in its dark half: the lamps come back on
  to('paused', 'red');
  while (out('flagred')[0] === 1) r.at((t += 10));
  r.L.send(M.C.option('flashred', 0));
  assert.deepEqual(out('flagred'), [1]);
  r.L.send(M.C.option('flashred', 1));
  assert.equal(Race.lightsFor('paused', 0, 'red'), 'R');
  assert.equal(Race.lightsFor('finished', 0, 'red'), 'S');
  // the options are part of the dump; an older sketch has no flashred
  r.L.send(M.C.dump());
  assert.equal(r.L.layoutRead, true);
  assert.deepEqual([r.L.options.flash, r.L.options.flashred], [1, 1]);
  r.L.setConnected(false);
  assert.equal(r.L.layoutRead, false, 'read again after a reconnect');
  const old = pitRig({ version: '1.1.0' });
  old.L.send(M.C.dump());
  assert.ok(!('flashred' in old.L.options));
});

test('(1.2.0) a race on a sketch before 1.2.0 sends S for a red flag, never R', () => {
  for (const [version, want] of [['1.1.0', 'L S'], ['1.2.0', 'L R']] as const) {
    const sent: string[] = [];
    let flag = '',
      phase = 'running';
    const box = Race.bind({
      link: { send: (b: Uint8Array) => sent.push(new TextDecoder().decode(b).trim()), on: () => () => {}, canHold: () => version === '1.2.0' },
      cars: () => [],
      crossCar: () => {},
      actions: { red() {}, yellow() {} },
      phase: () => phase,
      flag: () => flag,
      keepalive: false
    });
    flag = 'red';
    phase = 'paused';
    box.sync();
    assert.ok(sent.includes(want) && !sent.includes(want === 'L S' ? 'L R' : 'L S'), version + ': ' + sent.join(','));
  }
});

test('(2.10.3) the old way without a Track Call (a test or an older caller): every call is a red flag, the power off while paused', () => {
  assert.equal(Race.powerFor('paused', 'red', true), false);
  assert.equal(Race.powerFor('paused', 'red', true, true), true, 'following the race: its red flag power');
  assert.equal(Race.powerFor('paused', '', true, true), false, 'a pause is off');
  assert.equal(Race.powerFor('running', 'yellow', false, true), false, 'Track power during Yellow: Off');
  assert.equal(Race.powerFor('countdown', 'red', true, true), false, 'the restart lights: off until lights out');
});

// the virtual board and a race glued to it: the pit stops and the laps it is given
function pitRig(o: { version?: string; pitMs?: number; cars?: any[] } = {}) {
  let now = 0;
  const sim = Sim.createSim({ now: () => now, cars: [], layout: M.layout(2, ALL), version: o.version });
  const L = M.createLink({ now: () => now });
  L.holdQuietMs = 0; // (gone at once: the quiet time is tested on its own)
  const ev: any[] = []; // any: link events
  L.on((e: any) => ev.push(e));
  sim.onData((b: Uint8Array) => L.feed(b));
  L.setSender((b: Uint8Array) => sim.write(b));
  L.setConnected(true);
  sim.running = true;
  sim.start();
  const did: (string | number)[][] = [];
  const box = Race.bind({
    link: L,
    cars: () => o.cars || [{ lane: 0 }, { lane: 1 }],
    crossCar: (i: number, at: number) => did.push(['lap', i, at]),
    holdCar: (i: number, at: number) => did.push(['hold', i, at]),
    unblockCar: (i: number, at: number) => did.push(['free', i, at]),
    pitMs: o.pitMs ?? 250,
    now: () => now,
    actions: { red() {}, yellow() {}, call() {} },
    phase: () => 'running',
    lights: () => 0,
    flag: () => '',
    setup: {},
    keepalive: false
  });
  return { sim, L, ev, did, box, at: (t: number) => ((now = t), sim.tick()) };
}

test('(1.2.0) a car that stops on the finish-line beam: its lap counts when it arrives, the pit stop starts after the pit hold time, and it ends when the beam is clear', () => {
  const r = pitRig();
  r.at(1000);
  r.sim.press('A8', 0); // lane 1's finish line: the car arrives and stays
  r.at(1100);
  assert.deepEqual(r.did.map(d => d[0]), ['lap'], 'the crossing counts at once; not held yet');
  r.at(1260);
  const held = r.ev.find(e => e.type === 'held');
  assert.ok(held && held.lane === 0 && held.on, 'held after 250 ms');
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold'], 'a pit hold time of 250 ms: the stop starts');
  assert.equal(r.did[1][2], r.did[0][2], 'counted from when the car arrived');
  assert.deepEqual(r.L.sensorLevels()[0], { lane: 0, on: true });
  r.at(4000);
  r.sim.press('A8', 1); // it drives off
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold', 'free']);
  assert.deepEqual(r.L.sensorLevels()[0], { lane: 0, on: false });
});

test('(1.2.0) a car driving through is no pit stop; one that stands shorter than the pit hold time neither', () => {
  const r = pitRig({ pitMs: 2000 });
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1030);
  r.sim.press('A8', 1);
  r.at(1500);
  assert.ok(!r.ev.some(e => e.type === 'held'), 'a pass says nothing about standing');
  r.at(3000);
  r.sim.press('A8', 0);
  r.at(3300); // held (on the board after 250 ms), but the pit hold time is 2 s
  r.sim.press('A8', 1);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'lap'], 'no hold, no free');
  r.box.off();
});

test('(1.2.0) a car taken off the track during its stop and put back: gone and back again (the Service Stop sees both), with no lap', () => {
  const r = pitRig();
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1260);
  r.sim.press('A8', 1); // lifted off
  r.at(1280);
  r.sim.press('A8', 0); // put back inside the 300 ms blackout: no lap (later it is a crossing, as on a Trackmate; the Service Stop ignores those)
  r.at(1600);
  const on = r.ev.filter(e => e.type === 'held').map(e => e.on);
  assert.deepEqual(on, [true, false, true]);
  assert.equal(r.did.filter(d => d[0] === 'lap').length, 1);
});

test('(1.2.0) the link: a beam clear for less than the quiet time and broken again is one stay', async () => {
  const L = M.createLink();
  L.holdQuietMs = 40;
  const ev: any[] = []; // any: link events
  L.on((e: any) => ev.push(e));
  L.setConnected(true);
  L.feed(new TextEncoder().encode('HELLO SFMEGA 1.2.0 1 mega\nB 1 1 10.000\nB 1 0 20.000\nB 1 1 25.000\n'));
  await new Promise(res => setTimeout(res, 80));
  assert.deepEqual(ev.filter(e => e.type === 'held').map(e => e.on), [true], 'still standing');
  L.feed(new TextEncoder().encode('B 1 0 30.000\n'));
  assert.deepEqual(ev.filter(e => e.type === 'held').map(e => e.on), [true], 'not yet gone');
  await new Promise(res => setTimeout(res, 80));
  assert.deepEqual(ev.filter(e => e.type === 'held').map(e => e.on), [true, false], 'gone once it stayed clear');
  L.setConnected(false);
});

test('(1.2.0) a board on an older sketch never says a car stands: no pit stop from the sensor, and the Service Stop knows it cannot tell', () => {
  const r = pitRig({ version: '1.1.0' });
  assert.equal(r.L.canHold(), false);
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(5000);
  assert.ok(!r.ev.some(e => e.type === 'held'));
  assert.deepEqual(r.did.map(d => d[0]), ['lap']);
  assert.equal(r.L.sensorLevels()[0].on, null);
  const n = pitRig();
  assert.equal(n.L.canHold(), true);
});

const pause = (ms: number) => new Promise(f => setTimeout(f, ms));

test('(1.2.0, audit) the cable is pulled while a car stands in the pits: the stop stays (as with a Trackmate); back with the car still there, it goes on', async () => {
  const r = pitRig();
  const seen: boolean[] = [];
  r.L.onSensor((e: { lane: number; on: boolean }) => e.lane === 0 && seen.push(e.on));
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1300);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold']);
  r.L.holdQuietMs = 60;
  r.L.setConnected(false);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold'], 'a cable does not end (and judge) the stop');
  assert.deepEqual(r.L.sensorLevels()[0].on, null, 'and the sketch is not known until the board says HELLO again');
  r.L.setConnected(true);
  r.sim.start(); // HELLO; the beam is still broken: the board reports it again
  r.at(1700);
  await pause(120);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold'], 'still in the pits');
  assert.deepEqual(seen, [true, true], 'the Service Stop hears again that the car stands');
  r.at(3000);
  r.sim.press('A8', 1);
  await pause(120);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold', 'free'], 'it ends when the car drives off');
});

test('(1.2.0, audit) the car left while the cable was out: when the board is back and does not report it, its stop ends', async () => {
  const r = pitRig();
  const seen: boolean[] = [];
  r.L.onSensor((e: { lane: number; on: boolean }) => e.lane === 0 && seen.push(e.on));
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1300);
  r.L.holdQuietMs = 60;
  r.L.setConnected(false);
  r.sim.press('A8', 1); // it drives off meanwhile
  r.L.setConnected(true);
  r.sim.start();
  r.at(1400);
  await pause(120);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold', 'free'], 'no stop stays stuck');
  assert.deepEqual(seen, [true, false], 'the Service Stop hears that it has gone');
  r.at(5000);
  r.sim.press('A8', 0); // a later stop on the same lane
  r.at(5300);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold', 'free', 'lap', 'hold'], 'the lane can pit again');
});

test('(1.2.0, review) the board restarts (or answers a ?) while a car stands in the pits: the stop goes on', async () => {
  const r = pitRig();
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1300);
  r.L.holdQuietMs = 60;
  r.sim.start(); // HELLO on a link that stayed open
  r.at(1560); // the board reports the broken beam again 250 ms after it starts (well within the link's quiet time)
  await pause(120);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold'], 'not freed while the beam is still broken');
  r.sim.press('A8', 1);
  await pause(120);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold', 'free']);
});

test('(1.2.0, audit) the board answers a ? while a car stands in the pits: it reports the car again, and the stop goes on', async () => {
  const r = pitRig();
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1300);
  r.L.holdQuietMs = 60;
  r.sim.write(new TextEncoder().encode('?\n'));
  r.at(1320);
  await pause(120);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold'], 'not freed: the board said again that the car stands');
  assert.equal(r.L.lastLines.filter((l: string) => /^B 1 1/.test(l)).length, 2);
  const tail = r.L.lastLines.slice(-3).map((l: string) => l.split(' ')[0]);
  assert.ok(tail.indexOf('B') < tail.indexOf('HELLO'), 'as the sketch: the report comes before the HELLO (' + tail.join(',') + ')');
});

test('(1.2.0, audit) a stop ended by the Pit button: the next stay on the beam is a new stop', () => {
  const cars = [
    { lane: 0, blockAt: null as number | null },
    { lane: 1, blockAt: null as number | null }
  ];
  const r = pitRig({ cars });
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1300);
  cars[0].blockAt = 1000;
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold']);
  cars[0].blockAt = null; // released by the Race Director while the beam was still broken (the board then misses the clear: a car lifted and put back)
  r.sim.press('A8', 1);
  r.at(1310);
  r.sim.press('A8', 0);
  r.at(1700);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold', 'free', 'lap', 'hold'], 'the new stay is a stop again');
});

test('(1.2.0, audit) a pit hold time of 0 in the race setup: the shortest stay the board reports (250 ms), not 2 s', () => {
  const r = pitRig({ pitMs: 0 });
  r.at(1000);
  r.sim.press('A8', 0);
  r.at(1260);
  assert.deepEqual(r.did.map(d => d[0]), ['lap', 'hold']);
});
