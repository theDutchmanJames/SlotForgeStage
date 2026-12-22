// Audit fixes (2.2.5) for the Trackmate's serial stream: a lost byte must not create a lap or a pit release.
const assert = require('assert/strict');
const HW = require('../renderer/hardware.js'), TM = require('../renderer/trackmate.js');
let groups = 0; const test = (n: string, f: () => void) => { f(); groups++; console.log('ok   ' + n); };
/** a message a parser of a timing box read from the bytes (trackmate.ts feed): a tick with its time, a line of the box */
interface BoxMessage {
  type: string;
  ms?: number;
  text?: string;
  raw?: number[];
}
const enc = (s: string) => Uint8Array.from([...s].map(c => c.charCodeAt(0)));
const ticks = (P: { feed(b: Uint8Array): BoxMessage[] }, s: string) => P.feed(enc(s)).filter((m) => m.type === 'tick').map((m) => m.ms);

test('Trackmate: a normal tick is one tick, as before (also a tick without its LF)', () => {
  const P = HW.trackmateParser();
  assert.deepEqual(ticks(P, '200\n\r'), [200]); assert.deepEqual(ticks(P, '56\n\r'), [56]); assert.deepEqual(ticks(P, '0\n\r'), [0]); assert.deepEqual(ticks(P, '170\r'), [170]);
  const m = P.feed(enc('200\n\r'))[0]; assert.deepEqual(m.raw, [50, 48, 48, 10, 13]);
});
test('Trackmate: two ticks that arrive as one because a CR was lost count as two ticks', () => {
  const P = HW.trackmateParser();
  assert.deepEqual(ticks(P, '200\n200\n\r'), [200, 200]);
  assert.deepEqual(ticks(P, '\n92\n\r'), [92]); // (a stray LF before the digits)
});
test('Trackmate: three ticks merged by lost CRs still count, and the monitor sees the bytes as they came', () => {
  const P = HW.trackmateParser();
  assert.deepEqual(ticks(P, '200\n200\n200\n\r'), [200, 200, 200]);
  const m = P.feed(enc('200\r\n56\n\r')); // (CR LF in the wrong order: still two ticks, the stray LF goes with the second)
  assert.deepEqual(m.map((x: BoxMessage) => x.ms), [200, 56]); assert.deepEqual(m[1].raw, [10, 53, 54, 10, 13]);
  const raw = P.feed(enc('\n\n92\n\r'))[0].raw; assert.deepEqual(raw, [10, 10, 57, 50, 10, 13]);
});
test('Trackmate: something that cannot be a clock step is no tick (the clock does not jump)', () => {
  const P = HW.trackmateParser();
  for (const s of ['200200\n\r', '99999\r', '\n\r', '6000\n\r']) assert.deepEqual(ticks(P, s), [], s);
  assert.equal(P.feed(enc('200200\n\r'))[0].type, 'other');
  assert.deepEqual(ticks(P, '5000\n\r'), [5000]);
});
test('Trackmate: a car that stands on the pit sensor stays there when a CR is lost (no release dated in the past, no extra lap)', () => {
  let t = 0; const L = TM.createLink({ now: () => t }); L.setConnected(true); L.setHold(2000);
  const ev: string[] = []; L.on((e: { type: string }) => ev.push(e.type));
  const tick = (ms: number, cr = true) => { t += ms; L.feed(enc(String(ms) + '\n' + (cr ? '\r' : ''))); };
  for (let i = 0; i < 20; i++) tick(200);
  for (let i = 0; i < 20; i++) { tick(200); L.feed(enc('A')); }
  assert.deepEqual(ev, ['hit', 'block']); ev.length = 0;
  tick(200, false); t += 200; L.feed(enc('200\n\r')); L.feed(enc('A'));
  for (let i = 0; i < 5; i++) { tick(200); L.feed(enc('A')); }
  assert.deepEqual(ev, []);
  for (let i = 0; i < 5; i++) tick(200); // the car drives off: one release, at the right time
  assert.deepEqual(ev, ['free']);
});
console.log(`HARDWARE AUDIT TESTS PASSED (${groups} groups)`);
