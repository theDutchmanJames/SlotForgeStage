'use strict';
// 2.5.0 the second screen before a race (SlotForgeRestyle.md "Audience Home"): Home read-only for the audience until a race is there, Race timing when
// Start race is pressed, Home again when the race computer leaves the race; the line-up follows Home on the race computer.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

test('Home can be drawn read-only into another element, with nothing that acts', () => {
  const H = code('renderer/draghome.js');
  for (const s of [
    'const display = !!opts.into,',
    'const resume = !display && !v.live && api.getResume ?',
    'if (!display && !v.live && typeof SetupWizard',
    "${display ? '' : `<button type=\"button\" class=\"btn drh-custom\" data-h-custom>",
    'if (display) return;'
  ])
    assert(has(H, s), s);
  // nothing is wired before the second screen's Home returns, and the race computer says when its Home changed
  const stop = H.indexOf('if (display) return;'),
    draw = H.lastIndexOf('box.innerHTML =', stop);
  assert(draw > 0 && !/onclick|addEventListener/.test(H.slice(draw, stop).replace(/`[^`]*`/g, '')), 'no handlers');
  assert(H.includes('api.homeChanged'), 'the race computer says that its Home changed');
});

test('the second screen: Home first, Race timing on a new race, Home again when the race is left', () => {
  const V = code('renderer/liveview.js');
  assert(has(V, "if (second && page === 'tiles') page = live() ? 'timing' : 'home';"));
  assert(has(V, "if (second && page === 'home') return go('timing');"));
  assert(has(V, 'api.onLiveClosed(() => {') && has(V, "go('home');"));
  assert(has(V, 'if (second && api.onHomeChanged) offs.push(api.onHomeChanged(homeAgain));'));
  assert(has(V, "setClean((['timing', 'results'].includes(page) && !!dragNow()) || page === 'home');"), 'the header hides until the mouse moves');
  assert(has(V, '<button class="btn" id="lv-pages">Live Race pages</button>'));
});

test('the race computer says when its race is left and when Home changed; only the main window may', () => {
  const M = code('main/main.js');
  assert(has(M, "ipcMain.handle('live:get', () => ({ stat: live.stat, dyn: live.dyn, ...(live.closed ? { closed: true } : {}) }));"));
  assert((M.match(/if \(!mainWin \|\| e\.sender !== mainWin\.webContents\) return;/g) || []).length >= 2);
  assert(has(M, "if (liveWin && !liveWin.isDestroyed()) liveWin.webContents.send('home:changed');"));
  const P = code('main/preload.js');
  assert(has(P, "liveClosed: () => ipcRenderer.send('live:closed'),") && has(P, "homeChanged: () => ipcRenderer.send('home:changed'),"));
  assert(has(code('renderer/app.js'), 'if (api.liveClosed) api.liveClosed();'));
});
