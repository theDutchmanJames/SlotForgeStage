const assert = require('node:assert/strict');
const A = require('../renderer/announcer');
require('../renderer/dragcalls');
const S = require('../renderer/sound');
let count = 0;
function test(name: string, fn: () => void) {
  S.stop();
  S.resetCool();
  fn();
  count++;
  console.log('ok ' + name);
}
// a voice that says what it is given and waits until the test says it is done
function voice() {
  const played: string[] = [],
    pending: (() => void)[] = [];
  S.state.backend = {
    stop() {},
    file(_u: string, _o: unknown, done: () => void) {
      played.push('file');
      pending.push(done);
    },
    speak(t: string, _o: unknown, done: () => void) {
      played.push(t);
      pending.push(done);
    }
  };
  return { played, pending, next: () => pending.shift()!() };
}
test('normalisation preserves recordings, custom wording, conditions and settings, also of calls the app does not know', () => {
  const file = 'data:audio/wav;base64,AA',
    old = {
      id: 'old',
      name: 'Club',
      futureOption: 42,
      calls: {
        dragrun: { on: false, lines: [{ text: 'My words', file, only: { driver: 'a' } }] },
        tyrenew: { on: true, lines: [{ text: 'A call of another version', file: '' }] }
      }
    };
  const d = S.normalize(old);
  assert.equal(d.futureOption, 42);
  assert.deepEqual(d.calls.dragrun, old.calls.dragrun);
  assert.deepEqual(d.calls.tyrenew, old.calls.tyrenew);
  assert.equal(d.calls.dragmov.on, true, 'a call the set does not have yet comes with its own sentences');
  assert.equal(S.profile(d, 'Broadcast').calls.dragrun.lines[0].file, file);
  assert.equal(old.calls.dragrun.on, false, 'the stored set itself is not changed');
});
test('unsupported or missing values choose a valid fallback', () => {
  const d = S.defaultSet();
  d.calls.dragmov.lines = [{ text: 'Bad {speed}', only: { driver: 'a' } }, { text: 'By {margin}' }];
  assert.equal(S.choose(d, 'dragmov', { driver: 'Alex', margin: 'a tenth' }, () => 0, { driverId: 'a' }).text, 'By a tenth');
});
test('sound then speech completes in order; expired commentary cannot displace an essential call', () => {
  const d = S.defaultSet(),
    v = voice();
  let clock = 0;
  S.state.now = () => clock;
  d.calls.dragmov.lines = [{ text: '{driver}', file: 'data:audio/wav;base64,AA', mode: 'both' }];
  S.say(d, 'dragmov', { driver: 'Alex' });
  assert.deepEqual(v.played, ['file']);
  v.next();
  assert.deepEqual(v.played, ['file', 'Alex']);
  S.say(d, 'dragrun', { driver: 'Sam', rt: 'perfect', et: '1.1', speed: '24 miles per hour' });
  S.say(d, 'dragroundwinner', { driver: 'Alex', round: 'semi-final' });
  clock = 20000;
  v.next();
  assert.match(v.played.at(-1)!, /^Alex (is through to the next round|moves on from semi-final)\.$/);
  v.next();
  assert.equal(v.played.length, 3);
  assert.ok(S.diagnostics.some((x: { call: string; why: string }) => x.call === 'dragrun' && x.why === 'Expired while waiting'));
  S.state.now = () => Date.now();
});
test('the winners and the next pair wait their turn, in the order they came, and the figures make way', () => {
  const d = S.defaultSet(),
    v = voice();
  d.calls.dragfinal.lines = [{ text: 'The winner is {driver}.' }];
  S.say(d, 'dragbye', { driver: 'Kim' });
  S.say(d, 'dragrun', { driver: 'Kim', rt: 'perfect', et: '1.1', speed: '24 miles per hour' });
  S.say(d, 'dragroundwinner', { driver: 'Alex', round: 'semi-final' });
  S.say(d, 'dragroundwinner', { driver: 'Sam', round: 'semi-final' });
  S.say(d, 'dragfinal', { driver: 'Alex' });
  S.say(d, 'dragondeck', { driver: 'Lee', other: 'Max' });
  while (v.pending.length) v.next();
  assert.equal(v.played.length, 5);
  assert.match(v.played[0], /^Kim (takes the bye run|is through on a bye)\.$/);
  assert.match(v.played[1], /^Alex /);
  assert.match(v.played[2], /^Sam /);
  assert.equal(v.played[3], 'The winner is Alex.');
  assert.match(v.played[4], /Lee and Max/);
});
test('the settings of a set that are numbers stay in their range', () => {
  assert.deepEqual(A.catalogue.cleanSettings({ queueAge: 900 }), { queueAge: 120 });
  assert.deepEqual(A.catalogue.cleanSettings({ queueAge: 'x' }), { queueAge: 12 });
});
S.stop();
console.log(`${count} audio redesign integration groups passed`);
