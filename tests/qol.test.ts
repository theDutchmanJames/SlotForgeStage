'use strict';
// The small quality-of-life batch of 2.5.2 (docs/qol-2026-11-26.md: A1–A6, B1, C1, C2, D1; B2 and B3, Draw lanes and Clear all, were taken out again).
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

test('A1: the computer stays awake while a race is on, and is let go when the race is left', () => {
  const main = code('main/main.js');
  assert(has(main, "awakeId = powerSaveBlocker.start('prevent-display-sleep');"));
  assert(has(main, 'if (awakeId !== null && powerSaveBlocker.isStarted(awakeId)) powerSaveBlocker.stop(awakeId);'));
  assert(has(main, "wc.on('render-process-gone', off);") && has(main, "wc.on('did-start-navigation', nav);"), 'a reload or a crash of the window lets go too');
  assert(has(code('main/preload.js'), "raceAwake: on => call('race:awake', !!on),"));
  // (when the race window asks for it, and lets go: drag-window.test.ts runs it)
});



test('A4–A6: the race in the phone header, a quick reconnect, Saving the results…', () => {
  const view = code('renderer/liveview.js'),
    web = code('renderer/webapi.js');
  assert(has(view, '<span class="lv-st-t">${esc(V.stat().title)}</span>'), 'the race and its phase');
  assert(has(web, 'liveReconnect: () => reconnectNow(true),'));
  assert(has(web, "window.addEventListener('online', () => {"));
  assert(has(view, 'el.onclick = () => api.liveReconnect();'));
  assert(has(code('renderer/race.js'), "L.msg = 'Saving the results…';"));
});

test('C2: in a choice dialog the arrow keys move the choice and Enter answers', () => {
  const D = code('renderer/dialogs.js');
  assert(has(D, "const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];"));
  assert(has(D, "} else if (ev.key === 'Enter') {"));
});

test('a light theme says so on the page: the header takes the logo in dark ink', () => {
  assert(has(code('renderer/themeui.js'), "root.dataset.headerBrandInk = custom"), 'the page says when its panels are light');
  assert(has(code('renderer/styles.css'), '[data-header-brand-ink="dark"] .header-wordmark .header-dark-ink{display:block}'));
});

