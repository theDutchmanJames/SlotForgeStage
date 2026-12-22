'use strict';
// The engine's decisions on a track call (renderer/engine.ts): a lap given or taken, the red flag, a note, and racing that resumes after the last call.
const test = require('node:test'),
  assert = require('node:assert/strict');
const E = require('../renderer/engine.js');

test('the engine: a lap given or taken, the red flag, a note; racing resumes after the last call when the yellow was of a call', () => {
  const race = () => {
    const r = E.createRace({ entries: [{ lane: 0 }, { lane: 1 }, { lane: 2 }], lapLimit: 50 });
    r.start(0);
    r.cross(0, 5000);
    r.cross(1, 5100);
    return r;
  };
  let r = race();
  r.call(0, 6000);
  assert.equal(r.flag, 'yellow');
  assert.equal(r.resolveCall(1, 'lapplus', 7000, { note: '  Deslot in the hairpin ', resume: true }), true);
  assert.equal(r.cars[0].adjLaps, 1, 'a lap given');
  assert.equal(r.flag, '', 'the last call settled: the yellow of the call goes in, racing resumes');
  const end = r.events.find((e: SF.RaceEvent) => e.type === 'callend');
  assert.deepEqual([end.how, end.note], ['lapplus', 'Deslot in the hairpin']);
  assert(r.events.some((e: SF.RaceEvent) => e.type === 'raceflag' && e.flag === '' && e.by === 'call'));
  // two calls: the yellow stays until the last is settled
  r = race();
  r.call(0, 6000);
  r.call(1, 6100);
  r.resolveCall(1, 'resume', 6500, { resume: true });
  assert.equal(r.flag, 'yellow', 'another call still waits');
  r.resolveCall(2, 'lapminus', 6600, { resume: true });
  assert.deepEqual([r.flag, r.cars[1].adjLaps], ['', -1]);
  // the Race Director raised the yellow himself: a call does not take it in
  r = race();
  r.setFlag('yellow', 5500);
  r.call(2, 6000);
  r.resolveCall(1, 'resume', 6500, { resume: true });
  assert.equal(r.flag, 'yellow');
  // without resume (the Race Director page, as before) the flag stays
  r = race();
  r.call(0, 6000);
  r.resolveCall(1, 'dismiss', 6500);
  assert.equal(r.flag, 'yellow');
  // red: the red flag goes out and the race pauses
  r = race();
  r.call(0, 6000);
  assert.equal(r.resolveCall(1, 'red', 6500, { resume: true }), true);
  assert.deepEqual([r.flag, r.status], ['red', 'paused']);
  // a lap can not be taken from a car that has none: the call waits
  r = E.createRace({ entries: [{ lane: 0 }], lapLimit: 5 });
  r.start(0);
  r.call(0, 1000);
  assert.equal(r.resolveCall(1, 'lapminus', 1500, { resume: true }), false);
  assert.equal(r.calls[0].open, true);
});
