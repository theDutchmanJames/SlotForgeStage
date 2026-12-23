'use strict';
// 2.4.0: the Home cards for a USB device that was plugged in (renderer/hwdetect.js, SlotForgeRestyle.md "Plugged In"): why they ask, a failed connect that
// stays on the card with what went wrong, Undo after "Not timing hardware", and when a remembered device was last used.
const test = require('node:test'),
  assert = require('node:assert/strict');
const HD = require('../renderer/hwdetect.js');
const { code, has } = require('./source.cjs');

const ch340 = { key: '1A86:7523', info: { usbVendorId: 0x1a86, usbProductId: 0x7523 } };
const arduino = { key: '2341:0043', info: { usbVendorId: 0x2341, usbProductId: 0x0043 } };

test('a new device: why it asks, the two answers (the likely one first)', () => {
  const r = HD.reason({ ...ch340, action: 'ask' });
  assert.equal(r.kicker, 'Plugged in · new to SlotForge Stage');
  assert.deepEqual(r.chips, ['CH340 USB serial', '1A86:7523', 'Many Arduino and ESP32 boards use this chip']);
  const html = HD.homeHtml([{ ...arduino, action: 'ask', hw: 'stage' }]);
  assert.match(html, /What is this device\?/);
  assert(html.indexOf('data-detect-use="stage"') < html.indexOf('data-detect-use="trackmate"'), 'the likely one first');
  assert.match(html, /<em>Likely<\/em>/);
  assert(!html.includes('data-detect-ds') && !html.includes('data-detect-use="ds"'), 'no DS Electronics answer (SlotForge Stage)');
  assert(html.includes('data-detect-ignore') && html.includes('data-detect-later'));
});

test('a remembered device: what races use now, and when it was last used', () => {
  const ctx = { chosen: 'trackmate', chosenOn: false, names: { trackmate: 'Trackmate Interface' }, lastUsed: (id: string) => (id === 'stage' ? '12 Nov' : '') };
  const r = HD.reason({ ...arduino, action: 'switch', hw: 'stage' }, ctx);
  assert.deepEqual(r.chips, ['Races use: Trackmate Interface (not connected)', 'SlotForge Stage board last used 12 Nov']);
  const html = HD.homeHtml([{ ...arduino, action: 'switch', hw: 'stage' }], ctx);
  assert.match(html, /The SlotForge Stage board is here/);
  assert.match(html, /Use SlotForge Stage board for races/);
  assert.match(html, /Keep the Trackmate/);
});

test('a failed connect stays on the card, in plain words, with Try again and It is something else', () => {
  const html = HD.homeHtml([{ ...ch340, action: 'failed', hw: 'trackmate', error: 'Failed to open serial port.' }]);
  assert.match(html, /Could not connect the Trackmate/);
  assert.match(html, /The port is in use by another program/);
  assert(html.includes('data-detect-use="trackmate"') && html.includes('data-detect-other') && html.includes('data-detect-page="trackmate"'));
  assert.match(HD.failText('stage', 'no answer'), /did not answer as a SlotForge Stage board/);
});

test('set aside: Undo and Forgotten devices on the card', () => {
  const html = HD.homeHtml([{ ...ch340, action: 'aside' }]);
  assert.match(html, /is set aside: SlotForge Stage will not ask about it again/);
  assert(html.includes('data-detect-undo') && html.includes('data-detect-forgotten'));
});

test('the app: the use answers ok or the error, Undo takes the device off the list, the day it was used is noted', () => {
  const app = code('renderer/app.js');
  assert(!app.includes('dsType'), 'no DS model (SlotForge Stage)');
  assert(has(app, 'if (!ok) return { ok: false, error };'));
  assert(has(app, "state.settings = await api.setSettings({ hwIgnored: (state.settings.hwIgnored || []).filter(k => k !== offer.key) });"));
  assert(has(app, 'hwNoteUsed(id).catch(() => {});'));
  assert(has(app, 'lastUsed: hwLastUsed'));
});
