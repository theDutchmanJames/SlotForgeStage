'use strict';
// 2.4.0: the last screens in the new look: the startup window (start lights), Circuit design (the file as a drop card, no ring around the body), and
// the pages with nothing in them (a card).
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

test('an event, a record book and a series with nothing in them say so in a card, with what to do', () => {
  const ui = read('dragui.ts'),
    ev = read('eventpages.ts');
  assert.match(ui, /const none = \(title: string, text: string, button = ''\)/);
  assert.match(ev, /G\.none\('No results yet', 'The standings, the ladder and every time slip show here once the event has been raced\.'\)/);
  assert.match(read('recordpage.ts'), /G\.none\('No passes yet', 'Every pass goes in the Record Book by itself/);
  assert.match(read('dragsystems.ts'), /G\.none\('No round raced yet', '/);
});
