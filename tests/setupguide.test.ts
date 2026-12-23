'use strict';
// 2.4.0: the setup guide reworked (renderer/setupwizard.js, SlotForgeRestyle.md "Start Lights"): connect inside the guide (the remembered device, or a port
// chosen there), the Lanes & sensors step with the Lane Check, a Commentary step whose set the test race uses, and a pill
// that brings you back to the guide from the page it sent you to.
const test = require('node:test'),
  assert = require('node:assert/strict');
const WZ = require('../renderer/setupwizard.js');
const { code, has } = require('./source.cjs');

test('the steps are a tree on its side: two small bulbs, five ambers, the green', () => {
  assert.deepEqual(
    WZ.STEPS.map((s: string[]) => s[1]),
    ['Welcome', 'Your strip', 'Racers', 'Cars', 'Timing hardware', 'Beams & tree', 'Commentary', 'Test pass']
  );
  const now = WZ.gantry(5);
  assert.equal((now.match(/wz-step w/g) || []).length, 2);
  assert.equal((now.match(/wz-step a/g) || []).length, 5);
  assert.equal((now.match(/wz-step g/g) || []).length, 1);
  assert.equal((now.match(/wz-done/g) || []).length, 5, 'the finished steps stay lit');
  assert(/wz-step a wz-now" aria-current="step"/.test(now) && !now.includes(' go"'));
  const timed = WZ.gantry(7, true);
  assert.equal((timed.match(/wz-done/g) || []).length, 8);
  assert(timed.includes('drw-steps go'), 'timed: every light is green');
});

test('the guide shows on an empty app, and keeps its place', () => {
  assert.equal(WZ.shouldShow({}, { setups: 0 }), true);
  assert.equal(WZ.shouldShow({}, { setups: 2 }), false);
  assert.equal(WZ.shouldShow({ setupGuide: { step: 7 } }, { setups: 1 }), true, 'the test pass made a race setup: the guide goes on');
  assert.equal(WZ.shouldShow({ setupGuide: 'done' }, { setups: 0 }), false);
  assert.equal(WZ.shouldShow({ setupGuide: 'skipped' }, { setups: 0 }), false);
  const p = WZ.progressOf({
    setupGuide: {
      v: 2,
      step: 99,
      trackId: 's1',
      driverIds: ['a', '', 4, 'b'],
      carIds: ['c1', '', 'c3'],
      setupId: 'x',
      audio: { preset: 'Loud' }
    }
  });
  assert.equal(p.step, 7);
  assert.deepEqual(p.driverIds, ['a', 'b']);
  assert.deepEqual(p.carIds, ['c1', '', 'c3'], 'a car per racer, in place');
  assert.equal(p.setupId, 'x');
  assert.equal(p.audio.preset, 'Club', 'an unknown preset: Club');
});

test('the test pass is a Test & Tune session on the strip; its racers keep their cars', () => {
  const r = WZ.setupRecord(require('../main/schema.js'), 's1');
  assert.equal(r.name, 'Test pass');
  assert.equal(r.sessionType, 'testTune');
  assert.equal(r.track, 's1');
  assert.deepEqual(WZ.assignmentRows(3, ['a', 'b', 'c'], ['x', '', 'z']), [
    { driverId: 'a', carId: 'x' },
    { driverId: 'b', carId: '' },
    { driverId: 'c', carId: 'z' }
  ]);
  assert.deepEqual(WZ.namesOf([' Eva ', '', 'eva', 'Tom']), ['Eva', 'Tom']);
});

test('the guide is wired: the pill, the board, and the lap boards are gone', () => {
  const g = code('renderer/setupwizard.js');
  assert(has(g, '← Back to the guide'));
  assert(has(code('renderer/app.js'), 'SetupWizard.pill()'));
  assert(has(g, 'BeamCheck.mount(') && has(g, 'TimingDesk.download()'));
  assert(!/mgUsePort|SlotForge (Mega|Nano|Uno)/.test(g), 'the old lap firmware is not offered');
});
