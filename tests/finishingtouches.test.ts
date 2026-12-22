'use strict';
// 2.4.0: the last screens in the new look: the startup window (start lights), Circuit design (the file as a drop card, no ring around the body), the
// record tables (a note wraps), an empty Results and Records (a card), the race folders with the Lane Desk off.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path');
const R = path.join(__dirname, '..', 'renderer');
const read = (f: string) => fs.readFileSync(path.join(R, f), 'utf8');

test('the startup window: the checkered strip, the little drag tree (prestage and stage pairs, three ambers, green; no red) instead of the bar, the font of the app allowed, the tree held when motion is reduced', () => {
  const html = read('startup.html'),
    css = read('startup.css');
  assert.match(html, /font-src 'self'/);
  assert.ok(
    html.includes(
      '<div class="tree" aria-hidden="true"><span class="pair"><i class="w pre"></i><i class="w pre"></i><i class="w stg"></i><i class="w stg"></i></span><span class="sep"></span><i class="a a1"></i><i class="a a2"></i><i class="a a3"></i><span class="sep"></span><i class="g gr"></i></div>'
    ),
    'the little tree'
  );
  assert.ok(html.includes('<h1>Starting SlotForge Stage…</h1>') && html.includes('assets/brand/stage-wordmark-dark.svg'));
  assert.ok(html.includes('<div class="check" aria-hidden="true"></div>'));
  assert.ok(!html.includes('class="progress"') && !html.includes('class="lights"'));
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.tree :is\(\.pre,\.stg,\.a1,\.a2,\.a3,\.gr\)\{animation:none\}/);
  assert.match(css, /BarlowCondensed-BoldItalic\.ttf/);
});

test('Results and Records: a note in the record tables wraps; an empty page is a card; the race folders with the Lane Desk off', () => {
  const css = read('styles.css'),
    res = fs.readFileSync(path.join(R, 'database', 'results.js'), 'utf8');
  assert.ok(css.includes('td.actions{white-space:normal;min-width:84px;max-width:150px}'));
  assert.match(res, /card\(\s*'tokens',\s*'No stints yet',\s*'No token results yet\./);
  assert.match(res, /card\(\s*'flag',\s*'No races yet',\s*'No results yet\./);
  assert.ok(css.includes('html .rt-folders:not(.rd-on)>.dbfolder.dirfolder{margin:0;border:1px solid var(--line);border-left:3px solid var(--fc)'));
  assert.ok(css.includes('html .rt-folders:not(.rd-on) table.boptable th{'));
});
