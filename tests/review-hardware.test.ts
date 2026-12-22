'use strict';
// 2.4.0 review: timing hardware fixes. Connect presses connect also with "connect when the app starts" off, a plugged-in device respects that choice, the Plugin Interface page does not edit the saved lane map,
// a port question survives a redraw, the SlotForge board's start-up commands and late bytes belong to their own connection.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

test('Timing Desk Connect connects also when "connect when the app starts" is off', () => {
  const desk = code('renderer/hwdeskview.js');
  assert(has(desk, 'tmAutoConnect(true)'));
  assert(has(desk, 'mgAutoConnect(true)'));
  assert(has(desk, "plugin: () => typeof ptConnect === 'function' && ptConnect()"));
  assert(has(code('renderer/hardwareui.js'), '(!t.auto && !force)'));
  assert(has(code('renderer/megaui.js'), '(!t.auto && !force)'));
});

test('a remembered device is not connected by itself when its auto-connect is off', () => {
  const D = require('../renderer/hwdetect.js'),
    info = { usbVendorId: 0x2341, usbProductId: 0x43 },
    dev = { vid: 0x2341, pid: 0x43 };
  assert.equal(D.decide({ tmDevice: dev }, info, { chosen: 'trackmate' }).action, 'connect');
  assert.equal(D.decide({ tmDevice: dev, tmAuto: false }, info, { chosen: 'trackmate' }).action, 'none');
  assert.equal(D.decide({ mgDevice: dev, mgAuto: false }, info, { chosen: 'mega' }).action, 'none'); // (1.1.0: a SlotForge board; the retired box's abDevice is not offered)
  assert.equal(D.decide({ dsDevice: dev }, info, { chosen: 'ds' }).action, 'ask', 'a DS device remembered before is not one SlotForge Stage knows');
});

test('the Plugin Interface draft does not share the saved lane maps', () => {
  const T = require('../renderer/timingplugin.js'),
    saved = { id: 'a.b', lanes: 2, lapMap: [0, 1, 2, 3, 4, 5, 6, 7], pitMap: [0, 1, 2, 3, 4, 5, 6, 7] },
    s = T.config(saved);
  s.lapMap[0] = 1;
  s.pitMap[0] = 1;
  assert.equal(saved.lapMap[0], 0);
  assert.equal(saved.pitMap[0], 0);
});

test('the port question of the Trackmate page is kept for a redraw, and a dropped one answers nothing', () => {
  const tm = code('renderer/hardwareui.js');
  assert(has(tm, 'hw.pick = { list, res };') && has(tm, 'function tmDrawPick()') && has(tm, 'if (hw.pick) hw.pick.res(null);'));
  assert(has(tm, 'if (id !== null) api.hwChosen(id);'));
});

test('SlotForge board start-up commands and bytes read after Disconnect belong to their own connection', () => {
  const mg = code('renderer/megaui.js');
  assert(has(mg, 'if (!mg.open || mg.gen !== gen) return;'));
  assert(has(mg, 'if (mg.open && mg.gen === gen && value && value.length) L.feed(value);'));
  assert(has(code('renderer/hardwareui.js'), 'if (hw.open && value && value.length) tmReceive(value);'));
});
