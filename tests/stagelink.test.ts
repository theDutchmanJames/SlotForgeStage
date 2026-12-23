'use strict';
// The SlotForge Stage board's protocol, app side (renderer/stagelink.ts, docs/slotforge-stage/PROTOCOL.md): the boards' pins, the recommended layouts, the
// command builders, the line parser, the clock mapping and the link's events.
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/stagelink.js');

const str = (b: Uint8Array) => String.fromCharCode(...b);
const bytes = (s: string) => Array.from(s, c => c.charCodeAt(0));

test('pins: each board names its own pins; ESP32 spellings; chain bits', () => {
  assert.equal(K.normPin('d2', 'mega'), 'D2');
  assert.equal(K.normPin('A15', 'mega'), 'A15');
  assert.equal(K.normPin('A16', 'mega'), null);
  assert.equal(K.normPin('D0', 'mega'), null, 'the serial port is no pin of ours');
  assert.equal(K.normPin('A6', 'nano'), null, "the Nano's A6/A7 read analog only");
  assert.equal(K.normPin('gpio13', 'esp32'), 'IO13');
  assert.equal(K.normPin('G39', 'esp32'), 'IO39');
  assert.equal(K.normPin('D5', 'esp32'), 'IO5');
  assert.equal(K.normPin('IO6', 'esp32'), null, 'GPIO 6-11 are the flash');
  assert.equal(K.normPin('IO0', 'esp32'), null, 'GPIO 0 is the BOOT button');
  assert.equal(K.normPin('q7'), 'Q7');
  assert.equal(K.normPin('Q32'), null);
  assert.equal(K.pinLabel('Q13'), 'Q13 (595 #2, QF)');
  assert.equal(K.pinLabel('IO13'), 'GPIO 13');
  assert.equal(K.problemOf('IO34', false, 'esp32'), 'IO34 cannot be an output');
  assert.equal(K.problemOf('IO12', true, 'esp32', 0), 'IO12 cannot be an input');
  assert.equal(K.problemOf('D10', true, 'uno'), 'D10 drives the 74HC595 chain', 'an Uno has a chain of three by default');
  assert.equal(K.problemOf('D10', true, 'uno', 0), '');
  assert.equal(K.problemOf('Q23', false, 'uno'), '');
  assert.equal(K.problemOf('Q24', false, 'uno'), 'Q24 is not on the 74HC595 chain (3 registers)');
  assert.equal(
    K.problemOf('Q0', false, 'mega'),
    'Q0 is not on the 74HC595 chain (0 registers)',
    'a Mega drives its outputs from its own pins'
  );
  assert.equal(K.problemOf('D13', false, 'mega'), 'D13 cannot be an output');
  assert.equal(K.problemOf('Q1', true, 'mega', 1), 'Q1 is an output of the 74HC595 chain');
});

test('recommended layouts: valid on their board, every beam of a Mega on a fast pin, the chain on an Uno and an ESP32', () => {
  for (const b of K.BOARDS) {
    const lay = K.layout(b);
    assert.deepEqual(K.cleanLayout(lay, b), lay, `${b}: the recommended layout survives cleaning`);
    const pins = [
      ...Object.values(lay.inputs.L),
      ...Object.values(lay.inputs.R),
      ...Object.values(lay.outputs.L),
      ...Object.values(lay.outputs.R)
    ].map((p: any) => p.pin); // any: a pin entry
    assert.equal(new Set(pins).size, pins.length, `${b}: every pin once`);
    const warn = K.check(lay, b);
    if (b === 'esp32')
      assert.ok(warn.length && warn.every((w: string) => /no pull-up/.test(w)), 'ESP32: only the pull-up notes for IO34-IO39');
    else assert.deepEqual(warn, [], `${b}: nothing to warn about`);
  }
  const mega = K.layout('mega');
  assert.equal(Object.keys(mega.inputs.L).length, 10, 'a Mega has room for all ten beams per lane');
  assert.equal(mega.outputs.R.green.pin, 'D37');
  assert.equal(mega.sr, 0);
  const uno = K.layout('uno');
  assert.deepEqual(K.beamsOf('uno'), ['prestage', 'stage', 's60', 's330', 's660', 'finish']);
  assert.equal(uno.outputs.L.green.pin, 'Q5');
  assert.equal(uno.outputs.R.power.pin, 'Q17');
  assert.equal(uno.sr, 3);
  const small = K.layout('mega', { beams: ['prestage', 'stage', 'finish'], launch: false });
  assert.deepEqual(Object.keys(small.inputs.L), ['prestage', 'stage', 'finish']);
  assert.equal(small.outputs.L.launch, undefined);
  assert.deepEqual(
    K.check(
      {
        inputs: { L: { s60: { pin: 'D30', inv: 0, lockoutMs: 300 } }, R: { prestage: { pin: 'A8', inv: 0, lockoutMs: 0 } } },
        outputs: { L: {}, R: {} },
        sr: 0
      },
      'mega'
    ),
    [
      'Lane L s60: D30 is not a fast pin, so the beam is timed less exactly there.',
      'Lane L has beams but no finish line beam.',
      'Lane R has beams but no finish line beam.',
      'Lane R has a prestage beam but no stage beam.'
    ]
  );
});

test('cleanLayout drops what the board would refuse: pins twice, wrong kinds, chain bits past the chain, bad lockouts', () => {
  const lay = K.cleanLayout(
    {
      sr: 1,
      inputs: { L: { stage: { pin: 'a1', lockoutMs: 99999 }, finish: { pin: 'Q0' } }, R: { stage: { pin: 'A1' }, finish: { pin: 'D10' } } },
      outputs: { L: { green: { pin: 'Q7', inv: 3 }, red: { pin: 'Q8' } }, R: { power: { pin: 'D13' } } }
    },
    'uno'
  );
  assert.deepEqual(lay, {
    sr: 1,
    stageUs: 2000,
    buttons: {},
    inputs: { L: { stage: { pin: 'A1', inv: 0, lockoutMs: 0 } }, R: {} },
    outputs: { L: { green: { pin: 'Q7', inv: 1 } }, R: {} }
  });
});

test('commands: the tree and the rest, as the board reads them', () => {
  assert.equal(str(K.C.tree()), 'TREE full 500 400 0 0 0 s 0 0\n');
  assert.equal(
    str(
      K.C.tree({
        mode: 'pro',
        proDelayMs: 500,
        offsetUs: { L: 0, R: 312500 },
        ambersStayLit: true,
        leave: 'start',
        launch: ['R', 'L'],
        powerAtGreen: ['R']
      })
    ),
    'TREE pro 500 500 0 312500 1 t LR R\n'
  );
  assert.equal(str(K.C.tree({ offsetUs: { L: null, R: 0 } })), 'TREE full 500 400 - 0 0 s 0 0\n', 'a bye run: lane L not in the run');
  assert.equal(
    str(K.C.tree({ amberMs: 20, offsetUs: { L: -5, R: 1e9 } })),
    'TREE full 100 400 0 60000000 0 s 0 0\n',
    'out of range: clamped'
  );
  assert.equal(str(K.C.treeAbort()), 'TREE ABORT\n');
  assert.equal(str(K.C.power(['L', 'R'], true)), 'P LR 1\n');
  assert.equal(str(K.C.launch('r', false)), 'LAUNCH R 0\n');
  assert.equal(str(K.C.win([])), 'W 0\n');
  assert.equal(str(K.C.bulb(['L'], 'amber2', true)), 'B L amber2 1\n');
  assert.equal(str(K.C.testBulbs(99999)), 'TEST BULBS 10000\n');
  assert.equal(str(K.C.testOutput('R', 'power', 300)), 'TEST R power 300\n');
  assert.equal(str(K.C.input('L', 'trapin', { pin: 'D2', inv: 1, lockoutMs: 250 })), 'IN L trapIn D2 1 250\n');
  assert.equal(str(K.C.input('L', 'guard', null)), 'IN L guard -\n');
  assert.equal(str(K.C.output('R', 'green', { pin: 'Q13', inv: 0 })), 'OUT R green Q13 0\n');
  const cmds = K.layoutCommands(K.layout('uno', { beams: ['stage', 'finish'], launch: false }), 'uno').map(str);
  assert.deepEqual(cmds.slice(0, 5), ['FORGET\n', 'O sr 3\n', 'O stagefilter 2000\n', 'IN L stage A1 0 0\n', 'IN L finish A2 0 300\n']);
  assert.equal(cmds.length, 3 + 2 * (2 + 9));
  assert.ok(
    !K.layoutCommands(K.layout('uno'), 'uno', '1.0.1').map(str).includes('O stagefilter 2000\n'),
    'a sketch before 1.1 does not know it'
  );
});

test('the parser: every board line, and nothing else', () => {
  const p = K.parseLine;
  assert.deepEqual(p('HELLO SFSTAGE 1.0.0 1 nano lanes=2 pins=20 q=32 res=4 store=eeprom'), {
    type: 'hello',
    version: '1.0.0',
    proto: 1,
    board: 'nano',
    caps: { lanes: '2', pins: '20', q: '32', res: '4', store: 'eeprom' }
  });
  assert.equal(p('HELLO SFMEGA 1.2.0 1 mega'), null, 'a lap-timing sketch is not a Stage board');
  assert.deepEqual(p('T 5000000123'), { type: 'tick', us: 5000000123 });
  assert.deepEqual(p('X R trapIn b 1234567'), { type: 'edge', lane: 'R', role: 'trapIn', edge: 'block', us: 1234567 });
  assert.deepEqual(p('X L stage c 99'), { type: 'edge', lane: 'L', role: 'stage', edge: 'clear', us: 99 });
  assert.equal(p('X L stage x 99'), null);
  assert.equal(p('X L bogus b 99'), null);
  assert.equal(p('X L stage b 12.5'), null, 'whole microseconds only');
  assert.deepEqual(p('BEAM L prestage b'), { type: 'beam', lane: 'L', role: 'prestage', blocked: true });
  assert.deepEqual(p('TS 2000000'), { type: 'treeStart', us: 2000000 });
  assert.deepEqual(p('G R 3500001'), { type: 'green', lane: 'R', us: 3500001 });
  assert.deepEqual(p('RL L 3200000'), { type: 'redLight', lane: 'L', us: 3200000 });
  assert.deepEqual(p('TA 77'), { type: 'treeAbort', us: 77 });
  assert.deepEqual(p('Q LR L 0 d 0 1'), {
    type: 'state',
    q: { power: ['L', 'R'], launch: ['L'], win: [], tree: 'done', safe: false, test: true }
  });
  assert.equal(p('Q LR L 0 x 0 1'), null);
  assert.deepEqual(p('F IO17 0'), { type: 'finder', pin: 'IO17', level: 0 });
  assert.deepEqual(p('IN L finish A11 0 300'), { type: 'in', lane: 'L', role: 'finish', pin: 'A11', inv: 0, lockoutMs: 300 });
  assert.deepEqual(p('OUT R red - 1'), { type: 'out', lane: 'R', role: 'red', pin: null, inv: 1 });
  assert.deepEqual(p('O glitch 100'), { type: 'option', key: 'glitch', value: 100 });
  assert.deepEqual(p('D.'), { type: 'dumpEnd' });
  assert.deepEqual(p('S 1'), { type: 'safe', on: true });
  assert.deepEqual(p('K'), { type: 'ack' });
  assert.deepEqual(p('I saved'), { type: 'info', text: 'saved' });
  assert.deepEqual(p('E bad pin x'), { type: 'message', text: 'bad pin x' });
  assert.equal(p('rst:0x1 (POWERON_RESET),boot:0x13'), null, "an ESP32's boot banner is ignored");
  assert.equal(p(''), null);
});

test('the clock: the lowest (arrival - tick) of the recent ticks; a board that restarted starts a new window', () => {
  const c = K.createClock();
  assert.equal(c.toPc(1000), null);
  c.tick(250000, 1253); // (3 ms on the way)
  c.tick(500000, 1501); // (1 ms: the best)
  c.tick(750000, 1760);
  assert.equal(c.offset(), 1001);
  assert.equal(c.toPc(600000), 1601);
  c.tick(250000, 9000); // (a restart: its clock is at 0.25 s again)
  assert.equal(c.offset(), 8750);
});

test('the link: events with the board time and the PC time, beams, the dump, the state', () => {
  let now = 10000;
  const link = K.createLink({ now: () => now }),
    ev: any[] = []; // any: link events
  link.on((e: any) => ev.push(e)); // any: as above
  link.setConnected(true);
  const feed = (s: string) => link.feed(bytes(s));
  feed('HELLO SFSTAGE 1.0.0 1 uno lanes=2 pins=20 q=32 res=4 store=eeprom\nBEAM L stage b\n');
  assert.equal(link.board(), 'uno');
  assert.equal(link.beams.L.stage, true);
  now = 10250;
  feed('T 250000\n');
  now = 10500;
  feed('T 500000\nX L stage c 400123\nG R 450000\n');
  const edge = ev.find(e => e.type === 'edge');
  assert.equal(edge.boardUs, 400123);
  assert.equal(edge.at, 400.123 + 10000, 'on the PC clock: board ms + the offset of the best tick');
  assert.equal(link.beams.L.stage, false);
  assert.deepEqual(
    ev.filter(e => e.type === 'green').map(e => [e.lane, e.boardUs]),
    [['R', 450000]]
  );
  feed('Q R 0 L r 0 0\n');
  assert.deepEqual(link.q, { power: ['R'], launch: [], win: ['L'], tree: 'running', safe: false, test: false });
  feed('IN L stage A1 0 0\nIN L finish A2 1 250\nIN R guard - 0 0\nOUT L green Q5 0\nO sr 3\nO glitch 100\nD.\n');
  const lay = ev.find(e => e.type === 'layout');
  assert.deepEqual(lay.layout, {
    sr: 3,
    stageUs: 2000,
    buttons: {},
    inputs: { L: { stage: { pin: 'A1', inv: 0, lockoutMs: 0 }, finish: { pin: 'A2', inv: 1, lockoutMs: 250 } }, R: {} },
    outputs: { L: { green: { pin: 'Q5', inv: 0 } }, R: {} }
  });
  assert.equal(link.options.glitch, 100);
  feed('S 1\nE refused: safe state\nK\n');
  assert.equal(link.safe, true);
  assert.ok(ev.some(e => e.type === 'message' && e.text === 'refused: safe state'));
  // sending, and the restart guard: nothing goes out while an AVR board is silent after the port opened
  const sent: string[] = [];
  link.setSender((b: Uint8Array) => sent.push(str(b)));
  link.send(K.C.hello());
  assert.deepEqual(sent, ['?\n']);
  link.setConnected(false);
  link.setConnected(true);
  link.setGuard(true);
  link.send(K.C.keepalive());
  link.send(K.C.keepalive());
  assert.deepEqual(sent, ['?\n'], 'held while the board has not been heard');
  feed('HELLO SFSTAGE 1.0.0 1 mega lanes=2 pins=70 q=32 res=4 store=eeprom\n');
  assert.deepEqual(sent, ['?\n', '!\n'], 'sent (once) the moment it is heard');
});

test('the due green per lane, from the options as the board gets them; the longest command fits the board line', () => {
  const o = { mode: 'full', amberMs: 412.5, offsetUs: { L: 0, R: 312500 } };
  assert.equal(K.greenDueUs(o, 'L'), 1239000, 'the board gets whole milliseconds: 413');
  assert.equal(K.greenDueUs(o, 'R'), 1551500);
  assert.equal(K.greenDueUs({ mode: 'pro', proDelayMs: 400, offsetUs: { L: null, R: 7 } }, 'L'), null);
  assert.equal(K.greenDueUs({ mode: 'pro', proDelayMs: 400, offsetUs: { L: null, R: 7 } }, 'R'), 400007);
  const long = K.C.tree({
    mode: 'full',
    amberMs: 9e9,
    proDelayMs: 9e9,
    offsetUs: { L: 9e9, R: 9e9 },
    ambersStayLit: true,
    leave: 'start',
    launch: ['L', 'R'],
    powerAtGreen: ['L', 'R']
  });
  assert.ok(long.length - 1 + 4 <= 63, String(long.length)); // (and its check)
});

test('a restart in the middle of a connection: what would switch something on is not sent afterwards, by HELLO, by a tick that went back, or by silence', () => {
  let now = 10000;
  const link = K.createLink({ now: () => now }),
    sent: string[] = [],
    ev: any[] = []; // any: link events
  link.on((e: any) => ev.push(e)); // any: as above
  link.setSender((b: Uint8Array) => sent.push(str(b).trim()));
  link.setGuard(true);
  link.setConnected(true);
  const feed = (s: string) => link.feed(bytes(s));
  // asked while the board boots after the port opened: it goes
  link.send(K.C.power('L', true));
  now += 1500;
  feed('HELLO SFSTAGE 1.0.1 1 mega lanes=2 pins=70 q=32 res=4 store=eeprom\n');
  assert.deepEqual(sent, ['P L 1']);
  const ask = () => {
    sent.length = ev.length = 0;
    now += 1000; // (silent for a second)
    link.send(K.C.power('L', true));
    link.send(K.C.launch('R', true));
    link.send(K.C.tree({}));
    link.send(K.C.power('R', false));
    link.send(K.C.keepalive());
    assert.deepEqual(sent, []);
  };
  const safe = () => {
    assert.deepEqual(sent, ['P R 0', '!'], 'only what is safe');
    assert.equal(ev.filter(e => e.type === 'notSent').length, 3);
  };
  feed('T 9000000\n');
  ask();
  feed('HELLO SFSTAGE 1.0'); // (half a line decides nothing, also not for a command that comes now)
  link.send(K.C.power('L', true));
  assert.deepEqual(sent, []);
  feed('.1 1 mega lanes=2 pins=70 q=32 res=4 store=eeprom\n');
  safe();
  feed('T 250000\n');
  assert.equal(ev.filter(e => e.type === 'restart').length, 1);
  feed('T 9000000\n');
  ask();
  feed('SFSTAGE 1.0.1 1 mega\nBEAM L stage c\nT 250000\n'); // (the start of the HELLO got lost)
  safe();
  // the board was only slow: everything goes, in order
  ask();
  feed('T 1500000\n');
  assert.equal(sent.length, 5);
  assert.equal(ev.filter(e => e.type === 'restart' || e.type === 'notSent').length, 0);
  // gone for longer than a boot takes
  sent.length = ev.length = 0;
  now += 5000;
  link.send(K.C.power('L', true));
  link.send(K.C.keepalive());
  assert.deepEqual(sent, ['!']);
  assert.equal(ev[0].type, 'notSent');
});

test('the clock: a board that restarted within seconds of its start is noticed too', () => {
  const c = K.createClock();
  c.tick(250000, 1250);
  c.tick(500000, 1500);
  c.tick(250000, 2750);
  assert.equal(c.offset(), 2500);
});

test('board times past 2^32 us (71.6 minutes) stay exact', () => {
  assert.deepEqual(K.parseLine('TS 4294967295'), { type: 'treeStart', us: 4294967295 });
  assert.equal(K.parseLine('RL L 4296467297').us - 4294967295, 1500002);
});

test('the check behind a line: the number and the CRC-8, as the sketch works them out; a damaged line is not believed', () => {
  assert.equal(K.crc8('123456789'), 0xf4);
  const l = K.seal('X L finish b 5000123', 10);
  assert.deepEqual(K.unseal(l), { text: 'X L finish b 5000123', seq: 10, ok: true });
  assert.equal(K.unseal(l.replace('5000123', '5000133')).ok, false);
  assert.equal(K.unseal('X L finish b 5000123').ok, null);
  const link = K.createLink({ now: () => 0 }),
    ev: any[] = []; // any: link events
  link.on((e: any) => ev.push(e)); // any: as above
  link.setConnected(true);
  const hello = 'HELLO SFSTAGE 1.1.0 1 mega lanes=2 pins=70 q=32 res=4 store=eeprom chk=1';
  link.feed(bytes(K.seal(hello, 0) + '\n'));
  assert.equal(link.checked(), true);
  link.feed(bytes(l.replace('5000123', '5000133') + '\nX L finish b 77\n'));
  assert.equal(ev.filter(e => e.type === 'edge').length, 0, 'a damaged line, and one without its check');
  assert.ok(link.lastLines.some((x: string) => x.endsWith('(damaged)')));
  // the board restarted: it counts from 0 again, and nothing was lost
  link.feed(bytes(K.seal(hello, 0) + '\n'));
  assert.equal(link.lost, 0);
  assert.equal(K.newer('1.1.0', '1.1.0') && K.newer('1.10.0', '1.9.0') && !K.newer('1.0.9', '1.1.0'), true);
});
