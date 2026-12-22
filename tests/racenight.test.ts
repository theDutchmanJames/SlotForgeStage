'use strict';
// Phase 2 (race night, 2.3.0): the sensor test, timing hardware that is found when it is plugged in, and the setup guide of a fresh install.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const ST = require('../renderer/sensortest.js'),
  HD = require('../renderer/hwdetect.js'),
  WZ = require('../renderer/setupwizard.js'),
  SCHEMA = require('../schema.js');

// ---- the sensor test ----
test('the sensor test counts crossings per lane, ignores a bouncing sensor, and names the lanes that saw no car', () => {
  const T = ST.createTally(4);
  assert.equal(ST.summary(T).text, 'No lane has seen a car yet. Drive a car over the line in every lane.');
  ST.hit(T, 0, 1000);
  ST.hit(T, 0, 1100); // (a bounce: 100 ms later)
  ST.hit(T, 0, 6200);
  ST.hit(T, 2, 1500);
  assert.deepEqual(T.hits, [2, 0, 1, 0]);
  assert.equal(T.lap[0], 5200, 'the lap time is from the first crossing, not the bounce');
  assert.deepEqual(ST.summary(T), { ok: false, text: 'Lanes 2 and 4 have not seen a car yet.' });
  ST.hit(T, 1, 2000);
  assert.equal(ST.summary(T).text, 'Lane 4 has not seen a car yet.');
  ST.hit(T, 3, 2500);
  ST.hit(T, 5, 2600); // (a sensor of a lane that this race does not have)
  const s = ST.summary(T);
  assert.equal(s.ok, true);
  assert.match(s.text, /Every lane has seen a car\..*lane 6, which this race does not have/);
});

test('a lap time the hardware measured itself (DS) is used as it is', () => {
  const T = ST.createTally(2);
  ST.hit(T, 1, 500, undefined);
  ST.hit(T, 1, 520, 5432.1); // (a DS frame can arrive right after the previous one: its own measured time counts)
  assert.equal(T.hits[1], 2);
  assert.equal(T.lap[1], 5432.1);
});

test('every timing interface reports a crossing in the same shape: lane from 0', () => {
  const link = () => {
    const fs = new Set<(e: unknown) => void>();
    return { connected: true, on: (f: (e: unknown) => void) => (fs.add(f), () => fs.delete(f)), emit: (e: unknown) => fs.forEach(f => f(e)), count: () => fs.size };
  };
  const g = { Trackmate: { link: link(), laneMap: (m?: number[]) => m || [0, 1] }, SlotMega: { link: link() } };
  const seen: (string | number)[][] = [];
  const offT = ST.source('trackmate', { tmLaneMap: [1, 0] }, g).listen((lane: number, at: number) => seen.push(['tm', lane, at]));
  g.Trackmate.link.emit({ type: 'hit', lane: 0, at: 10 });
  g.Trackmate.link.emit({ type: 'block', lane: 0, at: 11 }); // (not a crossing)
  const offA = ST.source('mega', {}, g).listen((lane: number, at: number) => seen.push(['mg', lane, at]));
  g.SlotMega.link.emit({ type: 'hit', lane: 2, sector: 0, at: 20 });
  g.SlotMega.link.emit({ type: 'hit', lane: 2, sector: 1, at: 21 }); // (a sector beam is not a crossing of the line)
  assert.deepEqual(seen, [
    ['tm', 1, 10],
    ['mg', 2, 20]
  ]);
  [offT, offA].forEach(f => f());
  assert.equal(g.Trackmate.link.count() + g.SlotMega.link.count(), 0, 'closing stops listening');
  assert.equal(ST.source('ds', {}, g), null, 'DS Electronics is not supported (SlotForge Stage)');
  assert.equal(ST.source('none', {}, g), null, 'no hardware: nothing to test');
});

// ---- hardware found when it is plugged in ----
test('a plugged-in USB device: the remembered one connects, another remembered one is offered, a new one is asked about', () => {
  const ch340 = { usbVendorId: 0x1a86, usbProductId: 0x7523 },
    ftdi = { usbVendorId: 0x0403, usbProductId: 0x6001 };
  const S = { tmDevice: { vid: 0x0403, pid: 0x6001 } };
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', open: false }), { action: 'connect', hw: 'trackmate' });
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', open: true }), { action: 'none' }, 'already connected');
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'trackmate', racing: true }), { action: 'none' }, 'never in the middle of a race');
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'plugin', open: false }), { action: 'switch', hw: 'trackmate' });
  assert.deepEqual(HD.decide(S, ftdi, { chosen: 'plugin', open: true }), { action: 'none' }, 'the hardware in use works: no question');
  assert.deepEqual(HD.decide(S, ch340, { chosen: 'plugin' }), { action: 'ask', hw: null });
  assert.deepEqual(
    HD.decide(S, { usbVendorId: 0x2341, usbProductId: 0x43 }, { chosen: 'plugin' }),
    { action: 'ask', hw: 'mega' },
    'an Arduino says so: probably a SlotForge board (Mega, Nano or Uno)'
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
  ['data-detect-use="trackmate"', 'data-detect-use="mega"', 'data-detect-later', 'data-detect-ignore'].forEach(
    x => assert(ask.includes(x), x)
  );
  assert(!ask.includes('data-detect-use="arduino"') && !ask.includes('data-detect-use="ds"'), 'the retired SlotForge box and DS Electronics are no answer');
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
    carIds: ['c']
  });
  assert.equal(WZ.progressOf({ setupGuide: { step: 99 } }).step, WZ.STEPS.length - 1);
});

test('the test race is a 3-lap race on the track, with every other setting as a new race setup starts', () => {
  const r = WZ.setupRecord(SCHEMA, 't1');
  assert.equal(r.name, 'Test race (3 laps)');
  assert.equal(r.sessionType, 'race');
  assert.equal(r.raceBy, 'laps');
  assert.equal(r.laps, 3);
  assert.equal(r.track, 't1');
  const withDefault = SCHEMA.racesetups.fields.filter(
    (f: { key: string; default?: unknown }) => f.key && f.default !== undefined && !['name', 'sessionType', 'raceBy', 'laps', 'track'].includes(f.key)
  );
  assert(withDefault.length > 10);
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
