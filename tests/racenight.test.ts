'use strict';
// Phase 2 (race night, 2.3.0): the sensor test, timing hardware that is found when it is plugged in, and the setup guide of a fresh install.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const HD = require('../renderer/hwdetect.js'), WZ = require('../renderer/setupwizard.js'), SCHEMA = require('../main/schema.js');




// ---- hardware found when it is plugged in ----
test('a plugged-in USB device: the remembered one connects, another remembered one is offered, a new one is asked about', () => {
  const ch340 = { usbVendorId: 0x1a86, usbProductId: 0x7523 },
    ftdi = { usbVendorId: 0x0403, usbProductId: 0x6001 };
  const S = { tmDevice: { vid: 0x0403, pid: 0x6001 } };
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', open: false }), { action: 'connect', hw: 'trackmate' });
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', open: true }), { action: 'none' }, 'already connected');
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', racing: true }), { action: 'connect', hw: 'trackmate' }, 'a race may get it later');
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'plugin', racing: true }), { action: 'none' }, 'never another one in the middle of a race');
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'plugin', open: false }), { action: 'switch', hw: 'trackmate' });
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'plugin', open: true }), { action: 'none' }, 'the hardware in use works: no question');
  assert.deepEqual(HD.decide(S, ch340, { chosen: 'plugin' }), { action: 'ask', hw: null });
  assert.deepEqual(
    HD.decide(S, { usbVendorId: 0x2341, usbProductId: 0x43 }, { chosen: 'plugin' }),
    { action: 'ask', hw: 'stage' },
    'an Arduino says so: probably a SlotForge Stage board'
  );
  assert.deepEqual(
    HD.decide({ hwIgnored: ['1A86:7523'] }, ch340, { chosen: 'plugin' }),
    { action: 'none' },
    '"not timing hardware" is remembered'
  );
  assert.deepEqual(HD.decide(S, {}, { chosen: 'plugin' }), { action: 'none' }, 'a COM port without USB numbers cannot be told apart');
  assert.deepEqual(HD.decide(S, { ...ch340, virtual: true }, { chosen: 'plugin' }), { action: 'none' }, 'nor the virtual boxes');
});

test('the Home card asks what a new device is, or offers the remembered one for races', () => {
  const ask = HD.homeHtml([{ key: '1A86:7523', info: { usbVendorId: 0x1a86, usbProductId: 0x7523 }, action: 'ask', hw: null }]);
  assert.match(ask, /A USB device was plugged in: CH340 USB serial \(1A86:7523\)/);
  ['data-detect-use="trackmate"', 'data-detect-use="stage"', 'data-detect-later', 'data-detect-ignore'].forEach(x =>
    assert(ask.includes(x), x)
  );
  assert(
    ['arduino', 'ds', 'mega'].every(x => !ask.includes('data-detect-use="' + x + '"')),
    'the boards of lap racing are no answer'
  );
  const sw = HD.homeHtml([{ key: '0403:6001', info: { usbVendorId: 0x0403, usbProductId: 0x6001 }, action: 'switch', hw: 'trackmate' }]);
  assert.match(sw, /Trackmate Interface is plugged in/); // (2.4.0: "The Trackmate is here", with why it asks)
  assert(sw.includes('Use Trackmate Interface for races'));
});

// ---- the setup guide ----
test('the setup guide shows for a fresh install until it is finished or skipped, and comes back to the step it was at', () => {
  assert.equal(WZ.shouldShow({}, { setups: 0 }), true, 'a fresh install');
  assert.equal(WZ.shouldShow({}, { setups: 2 }), false, 'someone who already races');
  assert.equal(WZ.shouldShow({ setupGuide: 'skipped' }, { setups: 0 }), false);
  assert.equal(WZ.shouldShow({ setupGuide: 'done' }, { setups: 0 }), false);
  assert.equal(WZ.shouldShow({ setupGuide: { step: 3 } }, { setups: 5 }), true, 'started again from App Settings');
  assert.deepEqual(WZ.progressOf({ setupGuide: { step: 4, trackId: 't', driverIds: ['a', '', 7], carIds: ['c'] } }), {
    step: 4,
    trackId: 't',
    driverIds: ['a'],
    carIds: ['c'],
    setupId: ''
  });
  assert.equal(WZ.progressOf({ setupGuide: { step: 99 } }).step, WZ.STEPS.length - 1);
});

test('the test pass is a Test & Tune session on the strip, with every other setting as a new race setup starts (SlotForge Stage)', () => {
  const r = WZ.setupRecord(SCHEMA, 't1');
  assert.equal(r.name, 'Test pass');
  assert.equal(r.sessionType, 'testTune');
  assert.equal(r.track, 't1');
  const withDefault = SCHEMA.racesetups.fields.filter(
    (f: { key: string; default?: unknown }) => f.key && f.default !== undefined && !['name', 'sessionType', 'track'].includes(f.key)
  );
  assert(withDefault.length > 5);
  withDefault.forEach((f: { key: string; default?: unknown }) => assert.deepEqual(r[f.key], f.default, f.key));
});

test('the guide puts the drivers on their lanes in order, with their cars, and never adds a name twice', () => {
  assert.deepEqual(WZ.assignmentRows(4, ['a', 'b'], ['x']), [
    { driverId: 'a', carId: 'x' },
    { driverId: 'b', carId: '' }
  ]);
  assert.deepEqual(WZ.assignmentRows(2, ['a', 'b', 'c'], []).length, 2, 'more drivers than lanes: the first ones race');
  assert.deepEqual(WZ.namesOf([' Anna ', '', 'anna', 'Bjorn']), ['Anna', 'Bjorn']);
});
