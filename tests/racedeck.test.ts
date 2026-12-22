'use strict';
// 2.4.0: the Lane Desk on the race screen (renderer/racedeck.js). Its moves need a real page (checked in the app); here: that every tab is a folder of the race screen, that it stays out of the folders setting and of pages without a real DOM, and its styles.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path');
const R = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const race = R('renderer/race.js'),
  css = R('renderer/styles.css'),
  html = R('renderer/index.html');
(global as Record<string, unknown>).window = global;
const D = require('../renderer/racedeck.js');

test('every tab of the desk is a folder of the race screen (none is left after the clean-up: the folders were of the removed race systems)', () => {
  for (const [id] of D.TABS) assert.ok(race.includes(`folderHtml('${id}'`), id);
  assert.equal(D.TABS.length, 0);
  assert.ok(!/racesystems\.js/.test(html), 'the race systems page is gone');
});

test('without a real page (the screen tests, a stand-in document) the desk does nothing', () => {
  assert.equal(D.mount({ querySelector: () => null }, {}), null);
});

test('the styles: the Race Director box sits in the grid, the lanes follow their number, the tabs show one table', () => {
  assert.ok(css.includes('html .rdeck>:is(#lcpanel,#dir-cards),html .rdeck .lc,html .rdeck .lc-main{display:contents}'));
  assert.ok(css.includes('html .rdeck[data-n="4"] .lc-cards{grid-template-columns:repeat(2,minmax(0,1fr))}'));
  assert.ok(css.includes('html .rdeck:is([data-n="7"],[data-n="8"]) .lc-cards{grid-template-columns:repeat(4,minmax(0,1fr))}'));
  assert.ok(css.includes('html .rd-panes>.rd-pane.rd-off,html .rd-panes>.rd-pane[hidden]{display:none}'));
  assert.ok(css.includes('html .rt-folders.rd-on>.dirfolder.rd-gone{display:none}'));
});

test('the Race Director page of Live Race has the same desk, with its own commands', () => {
  const lv = R('renderer/liveview.js');
  assert.match(lv, /useCards && typeof RaceDeck !== 'undefined'\s*\? RaceDeck\.mount\(body, \{\s*page: 'director'/);
  assert.ok(!lv.includes('tyrenext'), 'no tyre command on the page');
  assert.match(lv, /if \(deck\) deck\.update\(\);/);
  assert.ok(css.includes('html #lv-dir>.lv-ctl.rd-strip{'));
  assert.ok(
    /@media \(max-width:760px\)\{\s*html \.rdeck>:is\(#lcpanel,#dir-cards\)\{display:block/.test(css),
    'a phone keeps the one-lane view of the cards'
  );
});

test('the tables of the race and the results after the race have their own styles (Race Sheet, Scrutineering)', () => {
  assert.ok(css.includes('html .rd-sheet table.fields th{'));
  assert.ok(css.includes('html .race-finish .rv-lap{display:flex;flex-wrap:nowrap'));
  assert.ok(css.includes('html .race-finish .rv-pads .pad-plus{'));
});
