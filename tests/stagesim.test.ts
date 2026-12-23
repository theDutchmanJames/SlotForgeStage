'use strict';
// The virtual SlotForge Stage board (renderer/stagesim.ts): the sketch's logic ported (firmware/SlotForgeStage/stage_core.h), checked with the same cases
// as its host test (tools/stagehost/test.cpp): the tree's timing (full / pro, offsets, ambers that stay lit), red lights, the beams' glitch filter and
// lockout, launch relays and power at green, tests, the safe state, the configuration; and a whole run through the link (renderer/stagelink.ts).
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/stagelink.js'),
  Sim = require('../renderer/stagesim.js');

// a board on a fake clock (ms); lines() takes what it sent since the last call
function board(o: { board?: string; layout?: any } = {}) {
  // any: a StageLink layout
  let now = 0;
  const sim = Sim.createSim({ now: () => now, board: o.board, layout: o.layout === undefined ? K.layout(o.board || 'mega') : o.layout }),
    out: string[] = [];
  sim.onData((b: Uint8Array) =>
    out.push(
      ...String.fromCharCode(...b)
        .split('\n')
        .filter(Boolean)
        .map(l => {
          const u = K.unseal(l);
          assert.equal(u.ok, true, 'every line has a right check: ' + l);
          return u.text;
        })
    )
  );
  sim.start();
  const B = {
    sim,
    us: () => Math.round(now * 1000),
    to(us: number) {
      now = us / 1000;
      sim.tick();
    },
    run(ms: number) {
      B.to(B.us() + Math.round(ms * 1000));
    },
    send(s: string) {
      sim.write(Uint8Array.from(Array.from(s + '\n', c => c.charCodeAt(0))));
    },
    lines() {
      const l = out.filter(x => !x.startsWith('T '));
      out.length = 0;
      return l;
    },
    // a lane's bulbs prestage..red as seven 0/1
    bulbs: (lane: string) => K.BULBS.map((r: string) => (sim.outputs[lane + ' ' + r] ? 1 : 0)).join(''),
    out: (lane: string, role: string) => !!sim.outputs[lane + ' ' + role]
  };
  return B;
}

test('start: HELLO, the beams, the state; an empty board says so', () => {
  const b = board();
  assert.deepEqual(b.lines().slice(0, 2), [
    'HELLO SFSTAGE 1.2.0 1 mega lanes=2 pins=70 q=32 res=4 store=eeprom chk=1',
    'BEAM L prestage c'
  ]);
  const e = board({ board: 'esp32', layout: null });
  const l = e.lines();
  assert.deepEqual(l, ['HELLO SFSTAGE 1.2.0 1 esp32 lanes=2 pins=40 q=32 res=1 store=nvs chk=1', 'I config empty', 'Q 0 0 0 i 0 0']);
});

test('the full tree: one amber after another 500 ms apart, green at 1500 ms, G with its time; ambers that stay lit; a lane not in the run', () => {
  const b = board();
  b.sim.stageCar('L');
  b.sim.stageCar('R');
  b.to(2000000);
  b.lines();
  b.send('TREE full 500 400 0 0 0');
  assert.deepEqual(b.lines(), ['TS 2000000', 'Q 0 0 0 r 0 0']);
  assert.equal(b.bulbs('L'), '1110000');
  b.to(2499999);
  assert.equal(b.bulbs('L'), '1110000');
  b.to(2500000);
  assert.equal(b.bulbs('L'), '1101000', 'amber 2, amber 1 out');
  b.to(3000000);
  assert.equal(b.bulbs('R'), '1100100');
  b.to(3499999);
  assert.deepEqual(b.lines(), []);
  b.to(3500000);
  assert.deepEqual(b.lines(), ['G L 3500000', 'G R 3500000', 'Q 0 0 0 d 0 0']);
  assert.equal(b.bulbs('L'), '1100010');
  b.send('TREE CLEAR');
  b.send('TREE full 500 400 0 - 1');
  b.run(1000);
  assert.equal(b.bulbs('L'), '1111100', 'ambers that stay lit add up');
  assert.equal(b.bulbs('R'), '1100000', 'lane R not in the run: only its staging bulbs');
  b.run(500);
  assert.equal(b.bulbs('L'), '1100010', '...and go out with the green');
  assert.equal(b.lines().filter(l => l.startsWith('G ')).length, 1);
});

test('the pro tree and handicap offsets', () => {
  const b = board();
  b.to(1000000);
  b.send('TREE pro 500 400 0 312500 0');
  assert.equal(b.bulbs('L'), '0011100');
  assert.equal(b.bulbs('R'), '0000000', 'lane R starts 312.5 ms later');
  b.to(1312500);
  assert.equal(b.bulbs('R'), '0011100');
  b.to(1400000);
  assert.equal(b.bulbs('L'), '0000010');
  b.to(1712500);
  assert.deepEqual(
    b.lines().filter(l => l.startsWith('G ')),
    ['G L 1400000', 'G R 1712500']
  );
});

test('a red light: X, then RL with the leave time; only the red burns; the other lane still gets its green', () => {
  const b = board();
  b.send('O stagefilter 100'); // (the staging filter has its own test)
  b.sim.beam('L', 'stage', true);
  b.sim.beam('R', 'stage', true);
  b.to(2000000);
  b.send('TREE full 500 400 0 0 0');
  b.to(3200000);
  b.lines();
  b.sim.beam('L', 'stage', false);
  assert.deepEqual(b.lines(), []);
  b.run(0.1); // (after the glitch time)
  assert.deepEqual(b.lines(), ['X L stage c 3200000', 'RL L 3200000']);
  assert.equal(b.bulbs('L'), '0000001');
  assert.equal(b.bulbs('R'), '0100100');
  b.to(3500000);
  assert.deepEqual(b.lines(), ['G R 3500000', 'Q 0 0 0 d 0 0']);
  // leave 't': the start beam's block is the leave
  b.send('TREE CLEAR');
  b.sim.beam('L', 'stage', true);
  b.run(1);
  b.send('TREE pro 500 400 0 0 0 t');
  b.run(100);
  b.lines();
  b.sim.beam('L', 'stage', false);
  b.run(1);
  assert.equal(b.lines().filter(l => l.startsWith('RL')).length, 0);
  const t = b.us();
  b.sim.beam('L', 'start', true);
  b.run(1);
  assert.ok(b.lines().includes(`RL L ${t}`));
  b.send('TREE ABORT');
  assert.equal(b.lines()[0], `TA ${b.us()}`);
  assert.equal(b.bulbs('L'), '0000001', 'the red stays after an abort');
});

test('the beams: every edge with its time; a 50 us spike is nothing; a second block within the lockout is not reported', () => {
  const b = board();
  b.to(5000123);
  b.lines();
  b.sim.beam('L', 'finish', true);
  b.run(1);
  b.sim.beam('L', 'finish', false);
  b.run(1);
  assert.deepEqual(b.lines(), ['X L finish b 5000123', 'X L finish c 5001123']);
  b.run(50);
  b.sim.beam('L', 'finish', true);
  b.run(1);
  b.sim.beam('L', 'finish', false);
  b.run(1);
  assert.deepEqual(b.lines(), [], 'within 300 ms of the last reported block');
  b.to(5400123);
  b.sim.beam('L', 'finish', true);
  b.run(1);
  assert.deepEqual(b.lines(), ['X L finish b 5400123']);
  const t = b.us();
  b.sim.beam('R', 'stage', true, t);
  b.sim.beam('R', 'stage', false, t + 50);
  b.run(1);
  assert.deepEqual(b.lines(), [], 'a 50 us spike');
  b.send('O glitch 0');
  b.sim.beam('R', 'finish', true);
  assert.deepEqual(b.lines(), [`X R finish b ${b.us()}`], 'glitch 0: at once');
});

test('launch relays at the green, letting go at the finish; power at green; the win light', () => {
  const b = board();
  b.send('P LR 1');
  b.to(1000000);
  b.send('TREE pro 500 400 0 0 0 s L R');
  assert.equal(b.out('R', 'power'), false, 'power at green: off until the green');
  assert.equal(b.out('L', 'power'), true);
  b.to(1400000);
  assert.ok(b.out('L', 'launch') && b.out('R', 'power') && !b.out('R', 'launch'));
  assert.ok(b.lines().includes('Q LR L 0 d 0 0'));
  b.sim.beam('L', 'finish', true);
  b.run(1);
  assert.equal(b.out('L', 'launch'), false);
  b.send('W R');
  assert.ok(b.out('R', 'win') && !b.out('L', 'win'));
  b.send('O launchmax 1000');
  b.send('LAUNCH R 1');
  b.run(1001);
  assert.equal(b.out('R', 'launch'), false, 'launchmax');
});

test('a car down the strip: its beams, its reaction time from the board times', () => {
  const b = board();
  const link = K.createLink({ now: () => b.us() / 1000 }),
    ev: any[] = []; // any: link events
  link.on((e: any) => ev.push(e)); // any: as above
  link.setConnected(true);
  b.sim.onData((x: Uint8Array) => link.feed(x));
  b.sim.stageCar('L');
  b.sim.stageCar('R');
  b.to(1000000);
  b.send('TREE pro 500 400 0 0 0');
  assert.ok(b.sim.car('L', { reactionMs: 42, etMs: 1100 }));
  assert.ok(b.sim.car('R', { reactionMs: -10, etMs: 1050 }));
  b.to(4000000);
  const green = ev.find(e => e.type === 'green' && e.lane === 'L'),
    leaveL = ev.find(e => e.type === 'edge' && e.lane === 'L' && e.role === 'stage' && e.edge === 'clear'),
    finL = ev.find(e => e.type === 'edge' && e.lane === 'L' && e.role === 'finish' && e.edge === 'block');
  assert.equal(leaveL.boardUs - green.boardUs, 42000, 'reaction time 0.042');
  assert.equal(finL.boardUs - leaveL.boardUs, 1100000, 'ET 1.100');
  const red = ev.find(e => e.type === 'redLight');
  assert.equal(red.lane, 'R', 'lane R left 10 ms before its green');
  assert.ok(!ev.some(e => e.type === 'green' && e.lane === 'R'));
  assert.equal(ev.filter(e => e.type === 'edge' && e.role === 's60' && e.edge === 'block').length, 2);
});

test('tests, the safe state, the configuration and refusals', () => {
  const b = board();
  b.send('TEST BULBS 500');
  assert.equal(b.bulbs('L'), '1111111');
  assert.ok(b.out('R', 'win') && !b.out('R', 'power'));
  b.run(510);
  assert.equal(b.bulbs('L'), '0000000');
  b.send('TEST PIN A9 100');
  assert.ok(b.lines().includes('E A9 is a beam: not tested'));
  // the keep-alive
  b.send('O safe 2000');
  b.send('!');
  b.send('P LR 1');
  b.send('TREE full 1000 400 0 0 0');
  b.lines();
  b.run(1999);
  assert.equal(b.sim.safe, false);
  b.run(2);
  const l = b.lines();
  assert.ok(l.includes('S 1') && l.some(x => x.startsWith('TA ')) && l.includes('Q 0 0 0 i 1 0'), l.join(' | '));
  assert.equal(b.bulbs('L'), '0000001');
  b.send('P L 1');
  b.send('TREE full 500 400 0 0 0');
  assert.deepEqual(b.lines(), ['E refused: safe state', 'E refused: safe state']);
  b.send('!');
  assert.deepEqual(b.lines(), ['S 0', 'K', 'Q 0 0 0 i 0 0']);
  // configuration
  b.send('IN R stage A9');
  b.send('OUT L power Q0');
  b.send('IN L bogus A0');
  b.send('TREE full 50 400 0 0 0');
  b.send('TREE pro 500 400 - - 0');
  b.send('NOPE');
  assert.deepEqual(b.lines(), [
    'E A9 is in use',
    'E Q0 is not on the 74HC595 chain (O sr)',
    'E bad role bogus',
    'E bad amberMs 50',
    'E bad command: no lane in the run',
    'E unknown command NOPE'
  ]);
  b.send('IN L guard D19 1 50');
  b.send('O sr 1');
  b.send('OUT L power Q0');
  b.send('DUMP');
  const d = b.lines();
  assert.ok(
    d.includes('BEAM L guard b') &&
      d.includes('IN L guard D19 1 50') &&
      d.includes('OUT L power Q0 0') &&
      d.includes('O sr 1') &&
      d[d.length - 1] === 'D.',
    d.join(' | ')
  );
  b.send('SAVE');
  b.send('FORGET');
  b.sim.start();
  b.lines();
  b.send('DUMP');
  assert.ok(b.lines().includes('IN L guard D19 1 50'), 'saved: back after a restart');
});

test('an Uno: its chain pins are taken, Q bits past the chain refused', () => {
  const b = board({ board: 'uno' });
  b.lines();
  b.send('IN L guard D10');
  b.send('OUT L win Q24');
  b.send('IN L guard D1');
  assert.deepEqual(b.lines(), [
    'E D10 drives the 74HC595 chain (O sr 0 frees it)',
    'E Q24 is not on the 74HC595 chain (O sr)',
    'E bad pin D1'
  ]);
  b.send('O sr 0');
  assert.deepEqual(b.lines(), ['E Q0 is in use: free it first']);
});

test('a leave in the last moment before a green that both lanes share is still a red light: the green, the relay and the power go off again', () => {
  const b = board();
  b.send('O stagefilter 100');
  b.sim.beam('L', 'stage', true);
  b.sim.beam('R', 'stage', true);
  b.to(1000000);
  b.send('TREE pro 500 400 0 0 0 s LR LR');
  b.to(1399950);
  b.lines();
  b.sim.beam('L', 'stage', false); // (50 us before the green: known only after the glitch time, with the tree done)
  b.to(1400000);
  assert.equal(b.sim.tree.state, 'd');
  b.run(1);
  assert.ok(b.lines().includes('RL L 1399950'));
  assert.equal(b.bulbs('L'), '0000001');
  assert.ok(!b.out('L', 'launch') && !b.out('L', 'power'));
  assert.ok(b.out('R', 'launch') && b.out('R', 'power') && b.out('R', 'green'), 'the other lane runs on');
  b.sim.beam('R', 'stage', false);
  b.run(1);
  assert.equal(b.lines().filter(l => l.startsWith('RL')).length, 0, 'a leave after the green is none');
});

test('the safe state puts out a green the app lit; SAVE waits for the tree', () => {
  const b = board();
  b.send('!');
  b.send('B LR green 1');
  assert.ok(b.out('L', 'green'));
  b.run(3001);
  assert.equal(b.sim.safe, true);
  assert.ok(!b.out('L', 'green') && !b.out('R', 'green') && b.out('L', 'red'));
  b.send('!');
  assert.ok(!b.out('L', 'green'), 'and it does not come back by itself');
  b.send('TREE pro 500 400 0 0 0');
  b.lines();
  b.send('SAVE');
  assert.deepEqual(b.lines(), ['E refused: tree running']);
});

test('the staging filter: a flicker while the car stands there is no red light, a car that leaves is one, at the moment it left', () => {
  const b = board();
  b.sim.beam('L', 'stage', true);
  b.to(1000000);
  b.send('TREE pro 500 400 0 - 0');
  b.to(1100000);
  b.lines();
  b.sim.beam('L', 'stage', false);
  b.run(1);
  b.sim.beam('L', 'stage', true);
  b.run(10);
  assert.deepEqual(b.lines(), []);
  const t = b.us();
  b.sim.beam('L', 'stage', false);
  b.run(3);
  assert.deepEqual(
    b.lines().filter(l => !l.startsWith('Q')),
    [`X L stage c ${t}`, `RL L ${t}`]
  );
  const old = Sim.createSim({ now: () => 0, board: 'mega', version: '1.0.1' }),
    out: string[] = [];
  old.onData((x: Uint8Array) => out.push(String.fromCharCode(...x).trim()));
  old.start();
  assert.equal(out[0], 'HELLO SFSTAGE 1.0.1 1 mega lanes=2 pins=70 q=32 res=4 store=eeprom', 'an older sketch: plain lines');
});

test('a beam that keeps switching is named once, and again when it is quiet', () => {
  const b = board();
  b.run(300);
  b.lines();
  const p = K.layout('mega').inputs.R.finish.pin;
  for (let i = 0; i < 150; i++) {
    b.sim.press(p, i & 1);
    b.run(6);
  }
  b.sim.press(p, 1);
  assert.deepEqual(
    b.lines().filter(l => l.startsWith('N')),
    ['N R finish 1']
  );
  for (let i = 0; i < 8; i++) b.run(100);
  assert.deepEqual(
    b.lines().filter(l => l.startsWith('N')),
    ['N R finish 0']
  );
});

test('lines lost on the way: the app gets the last events again, in order, each once; a dump that lost a line is asked for again', () => {
  const b = board(),
    link = K.createLink({ now: () => b.us() / 1000 }),
    ev: any[] = []; // any: link events
  link.on((e: any) => ev.push(e)); // any: as above
  link.setConnected(true);
  b.sim.onData((x: Uint8Array) => link.feed(x));
  link.setSender((x: Uint8Array) => b.sim.write(x));
  link.send(K.C.hello());
  b.run(600);
  ev.length = 0;
  const t = b.us();
  b.sim.beam('L', 'finish', true);
  b.sim.lose(1); // (the block)
  b.run(1);
  b.sim.beam('L', 'finish', false);
  b.run(1);
  const edges = ev.filter(e => e.type === 'edge');
  assert.deepEqual(
    edges.map(e => [e.edge, e.boardUs]),
    [
      ['block', t],
      ['clear', t + 1000]
    ]
  );
  assert.equal(link.lost, 1);
  assert.deepEqual(
    ev.filter(e => e.type === 'lost').map(e => [e.lines, e.sure]),
    [[1, true]]
  );
  assert.equal(link.beams.L.finish, false);
  // an app that connects later does not take the events from before for new ones
  link.setSender(() => {}); // (one app talks to the board at a time)
  const late = K.createLink({ now: () => b.us() / 1000 }),
    lateEv: any[] = []; // any: link events
  b.run(3000);
  late.on((e: any) => lateEv.push(e)); // any: as above
  late.setConnected(true);
  const offLate = b.sim.onData((x: Uint8Array) => late.feed(x));
  late.setSender((x: Uint8Array) => b.sim.write(x));
  b.run(600);
  b.sim.lose(1);
  b.run(600);
  assert.equal(late.lost, 1);
  assert.ok(late.lastLines.includes('A.'), 'the board repeated its last events');
  assert.equal(lateEv.filter(e => e.type === 'edge').length, 0);
  offLate();
  link.setSender((x: Uint8Array) => b.sim.write(x));
  // the dump
  ev.length = 0;
  b.sim.lose(3);
  link.send(K.C.dump());
  b.run(1000);
  const lay = ev.filter(e => e.type === 'layout');
  assert.equal(lay.length, 1);
  assert.deepEqual(lay[0].layout, K.layout('mega'), 'whole, although its first lines were lost');
  // its end lost: asked for again once the lines stop
  ev.length = 0;
  let n = 0;
  const off = b.sim.onData((x: Uint8Array) => {
    if (String.fromCharCode(...x).startsWith('O sr') && !n++) b.sim.lose(2);
  });
  link.send(K.C.dump());
  for (let i = 0; i < 12; i++) b.run(100);
  off();
  assert.equal(ev.filter(e => e.type === 'layout').length, 1);
});

test('a command that came in damaged is not done, and given again when that is safe', () => {
  const b = board(),
    link = K.createLink({ now: () => b.us() / 1000 }),
    ev: any[] = []; // any: link events
  link.on((e: any) => ev.push(e)); // any: as above
  link.setConnected(true);
  b.sim.onData((x: Uint8Array) => link.feed(x));
  let spoil = false;
  link.setSender((x: Uint8Array) => {
    const y = Uint8Array.from(x);
    if (spoil) y[2] ^= 1;
    spoil = false;
    b.sim.write(y);
  });
  link.send(K.C.hello());
  link.send(K.C.power('LR', true));
  b.run(600);
  assert.ok(b.out('L', 'power'));
  spoil = true;
  link.send(K.C.power('LR', false));
  b.run(1);
  assert.ok(!b.out('L', 'power') && !b.out('R', 'power'), 'the power went off all the same');
  spoil = true;
  link.send(K.C.tree({ mode: 'pro' }));
  b.run(1);
  assert.equal(b.sim.tree.state, 'i', 'a tree never starts by itself');
  assert.ok(ev.some(e => e.type === 'message' && /^damaged/.test(e.text)));
});
