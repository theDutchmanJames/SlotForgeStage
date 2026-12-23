// (2.11.1, from Grid 1.1.5) What can be read on the background that is really drawn (frame.ts surfaceOf, readableOn, readable).
const test = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/frame.js');

test('the surface: what is behind shows through, a gradient counts as the mean of its stops, nothing known is nothing', () => {
  const layer = (color: string, image = 'none') => ({ color, image });
  assert.equal(F.surfaceOf([layer('rgb(255, 0, 0)')]), '#ff0000');
  assert.equal(F.surfaceOf([layer('rgba(255, 255, 255, 0.5)'), layer('rgb(0, 0, 0)')]), '#808080');
  assert.equal(F.surfaceOf([layer('rgba(0, 0, 0, 0)'), layer('rgb(18, 52, 86)')]), '#123456');
  assert.equal(F.surfaceOf([layer('color(srgb 1 1 1 / 0.5)'), layer('rgb(0, 0, 0)')]), '#808080');
  assert.equal(F.surfaceOf([layer('rgb(0, 0, 0)', 'linear-gradient(90deg, rgb(255, 0, 0), rgb(0, 0, 255))')]), '#800080');
  assert.equal(F.surfaceOf([layer('rgb(1, 2, 3)', 'url("a.png")')]), '#010203');
  assert.equal(F.surfaceOf([layer('rgba(0, 0, 0, 0)')]), '');
});

test('a title keeps its own colour where it reads, and else goes as far as it takes', () => {
  assert.equal(F.readableOn('#5b6b82', '#f3f5f8', 3), '#5b6b82');
  for (const [title, on] of [
    ['#5b6b82', '#7b3fe4'],
    ['#5b6b82', '#e03131'],
    ['#6f6350', '#e03131'],
    ['#5b6b82', '#1f3d66']
  ]) {
    const c = F.readableOn(title, on, 3);
    assert.notEqual(c, title);
    assert.ok(F.contrast(c, on) >= 3 && F.contrast(c, on) < 3.8, `${title} on ${on}: ${c}`);
  }
  // (the value is white: the title goes lighter too, although darker would be nearer)
  const up = F.readableOn('#5b6b82', '#e03131', 3.2, '#ffffff');
  assert.ok(F.contrast(up, '#000000') > F.contrast('#e03131', '#000000') && F.contrast(up, '#e03131') >= 3.2);
});

