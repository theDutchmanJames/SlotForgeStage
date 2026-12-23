'use strict';
// The Timing Desk of SlotForge Stage (renderer/timingdesk.ts): the live strip, finding the beams, changing a pin, and the sketch the app hands out.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const T = require('../renderer/timingdesk.js'),
  K = require('../renderer/stagelink.js'),
  D = require('../renderer/dragdata.js');
const strip = D.stripOf({ scale: '1:24', lanes: 2 });

test('the live strip: the ET runs from leaving the stage beam, and the speed over the trap agrees with the distances', () => {
  const l = T.newLane();
  T.edge(l, 'prestage', 'block', 0);
  T.edge(l, 'stage', 'block', 500000);
  T.edge(l, 'stage', 'clear', 2000000);
  T.edge(l, 's60', 'block', 2392000);
  T.edge(l, 's330', 'block', 2816000);
  T.edge(l, 'trapIn', 'block', 3051300);
  T.edge(l, 'finish', 'block', 3100200);
  const p = T.passOf(l, strip, 'L');
  assert.equal(p.etUs, 1100200);
  assert.equal(p.trapUs, 48900);
  // 66 scale ft in 1/24 is 838.2 mm; in 48.9 ms that is 17.14 m/s, 38.3 mph
  assert.ok(Math.abs(p.speedMmps - 838.2 / 0.0489) < 5);
  assert.ok(Math.abs(p.speedMmps * 0.00223694 - 38.34) < 0.05);
  const total = p.gaps.filter((g: number | null) => g !== null).reduce((a: number, b: number) => a + b, 0);
  assert.equal(total, p.etUs, 'the times from beam to beam add up to the ET');
  T.edge(l, 'stage', 'block', 9000000);
  assert.equal(T.passOf(l, strip, 'L').etUs, null, 'the next car starts a new pass');
});

test('Find the beams: the order in which inputs light is the order of the beams; a pin of the other lane is refused', () => {
  const lay = K.recommended ? K.recommended('mega') : K.layout('mega'),
    roles = { L: ['prestage', 'stage', 'finish'], R: ['prestage', 'stage', 'finish'] };
  const f = T.newFinder(roles),
    pins = ['prestage', 'stage', 'finish'].map(r => lay.inputs.L[r].pin),
    right = ['prestage', 'stage', 'finish'].map(r => lay.inputs.R[r].pin);
  // the left lane is wired with stage and finish the other way round
  assert.equal(T.found(f, 'L', pins[0]), true);
  assert.equal(T.found(f, 'L', pins[2]), true);
  assert.equal(T.found(f, 'L', pins[2]), false, 'the same input twice counts once');
  assert.equal(T.found(f, 'L', pins[1]), true);
  assert.equal(T.found(f, 'R', pins[0]), false);
  assert.match(f.say, /right slot/);
  right.forEach((p: string) => assert.equal(T.found(f, 'R', p), true));
  assert.equal(T.finderDone(f), true);
  const next = T.finderLayout(f, lay, 'mega');
  assert.equal(next.inputs.L.stage.pin, pins[2]);
  assert.equal(next.inputs.L.finish.pin, pins[1]);
  assert.equal(next.inputs.R.stage.pin, right[1]);
  assert.equal(T.finderSays(f, lay).length, 2, 'two changes, in words');
});

test('changing a pin: not a pin, in use, and good', () => {
  const lay = K.recommended ? K.recommended('mega') : K.layout('mega'),
    other = lay.inputs.R.stage.pin;
  assert.match(T.setPin(lay, 'mega', 'inputs', 'L', 'stage', 'Z99').error, /is not a pin/);
  assert.equal(T.setPin(lay, 'mega', 'inputs', 'L', 'stage', '19').layout.inputs.L.stage.pin, 'D19', 'a bare number is that digital pin');
  assert.match(T.setPin(lay, 'mega', 'inputs', 'L', 'stage', other).error, /is in use: Right lane/);
  assert.equal(T.setPin(lay, 'mega', 'inputs', 'L', 's330', '').layout.inputs.L.s330, undefined);
  assert.ok(lay.inputs.L.stage, 'the layout it was given stays as it was');
});

test('the sketch in the app is the firmware (node tools/pack-stage-sketch.ts after a change)', () => {
  const S = require('../renderer/stagesketch.js'),
    dir = path.join(__dirname, '..', 'firmware', 'SlotForgeStage');
  const root = fs.existsSync(dir) ? dir : path.join(__dirname, '..', '..', 'firmware', 'SlotForgeStage');
  const names = Object.keys(S.files);
  assert.ok(names.some(n => n.endsWith('.ino')));
  for (const n of names)
    assert.equal(S.files[n], fs.readFileSync(path.join(root, n.replace('SlotForgeStage/', '')), 'utf8').replace(/\r\n/g, '\n'), n);
  assert.ok(names.some(n => S.files[n].includes(S.version)));
});

test('the sensor test counts breaks and the length of the last one; a new pin switches the way the others of its kind do', () => {
  const c = T.newCounts();
  T.tally(c, 'L', 'finish', 'clear', 5);
  assert.deepEqual(c.L.finish, { n: 0, from: null, us: null }, 'a clear alone is no break');
  T.tally(c, 'L', 'finish', 'block', 1000);
  T.tally(c, 'L', 'finish', 'clear', 21500);
  T.tally(c, 'L', 'finish', 'block', 400000);
  assert.deepEqual(c.L.finish, { n: 2, from: 400000, us: 20500 });
  const lay = K.layout('mega');
  for (const l of ['L', 'R']) lay.outputs[l].power.inv = lay.outputs[l].launch.inv = 1;
  delete lay.outputs.R.power;
  assert.equal(T.invOf(lay, 'outputs', 'power'), 1);
  assert.equal(T.invOf(lay, 'outputs', 'green'), 0);
  assert.equal(T.setPin(lay, 'mega', 'outputs', 'R', 'power', 'D40').layout.outputs.R.power.inv, 1);
});

test('the pin map says how the lane power is wired, only when there is a relay for it', () => {
  const lay = K.layout('mega');
  assert.match(T.pinMapHtml(strip, null, lay, 'mega'), /Lane power, per lane[\s\S]*D30 to IN/);
  for (const l of ['L', 'R']) delete lay.outputs[l].power;
  assert.doesNotMatch(T.pinMapHtml(strip, null, lay, 'mega'), /Lane power, per lane/);
});

test('the pins of the buttons: free pins only, the contact is kept, an empty field clears it, and no beam can take the pin', () => {
  const lay = K.layout('mega');
  assert.match(T.setButton(lay, 'mega', 'stop', 'D25').error, /is in use: Left lane/);
  assert.match(T.setButton(lay, 'mega', 'stop', 'D99').error, /is not a pin/);
  const a = T.setButton(lay, 'mega', 'stop', '19', true).layout;
  assert.deepEqual(a.buttons, { stop: { pin: 'D19', inv: 1 } });
  assert.deepEqual(lay.buttons, {}, 'the old layout is not touched');
  const b = T.setButton(a, 'mega', 'stop', 'D20').layout;
  assert.deepEqual(b.buttons, { stop: { pin: 'D20', inv: 1 } });
  assert.match(T.setButton(b, 'mega', 'next', 'D20').error, /is in use: Stop button/);
  assert.match(T.setPin(b, 'mega', 'inputs', 'L', 'stage', 'D20').error, /is in use: Stop button/);
  assert.deepEqual(T.setButton(b, 'mega', 'stop', ' ').layout.buttons, {});
  assert.ok(T.freePins(lay, 'mega').includes('D19') && !T.freePins(b, 'mega').includes('D20'));
  assert.deepEqual(T.freePins(K.layout('uno'), 'uno'), ['D8']);
});
