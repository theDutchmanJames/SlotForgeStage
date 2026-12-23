const assert = require('assert/strict');
const W = require('../renderer/widgets');
let groups = 0;
const test = (name: string, fn: () => void) => { fn(); groups++; console.log('ok  ' + name); };


test('layer order moves a selected group predictably while keeping its internal order', () => {
  const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' }, d = { id: 'd' }, all = [a, b, c, d];
  assert.deepEqual(W.stackWidgets(all, [b, d], 'front'), [a, c, b, d]);
  assert.deepEqual(W.stackWidgets(all, [b, d], 'back'), [b, d, a, c]);
  assert.deepEqual(W.stackWidgets(all, [b, d], 'forward'), [a, c, b, d]);
  assert.deepEqual(W.stackWidgets(all, [b, d], 'backward'), [b, a, d, c]);
  assert.deepEqual(all, [a, b, c, d]);
});
test('title overlays and the displayed value owns the full visual centre of every widget', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '../renderer/styles.css'), 'utf8');
  assert.match(W.titleStyleOf({ type: 'dret', titleAlign: 'left', titleSpace: true }), /left:12px;right:12px;top:6px;text-align:left/);
  assert.match(W.titleStyleOf({ type: 'dret', titleAlign: 'right', titleSpace: true }), /left:12px;right:12px;top:6px;text-align:right/);
  assert.match(W.titleStyleOf({ type: 'dret', titleAlign: 'center' }), /left:12px;right:12px;top:6px;text-align:center/);
  assert.match(W.valueStyleOf({ type: 'dret', valueAlign: 'left' }), /justify-content:flex-start;text-align:left/);
  assert.match(W.valueStyleOf({ type: 'dret', valueAlign: 'right' }), /justify-content:flex-end;text-align:right/);
  assert(css.includes('.lw-val{position:absolute;inset:0;'));
  assert(!css.includes('.lw.lcstripe-top .lw-title,.lw.lcstripe-top .lw-lane,.lw.lcstripe-side .lw-title,.lw.lcstripe-side .lw-lane,.lw.lcstripe-right .lw-title,.lw.lcstripe-right .lw-lane{position:relative'));
});
test('a lane stripe follows the widget corner setting instead of imposing a separate curve', () => {
  const F = require('../renderer/frame');
  assert.equal(F.corner({ w: 100, h: 100 }, { radius: 2 }, 1000), '0.2cqw');
  assert.equal(F.corner({ w: 100, h: 100 }, { radius: 14 }, 1000), '1.4cqw');
  assert.equal(typeof F.stripeCorner, 'undefined');
});

console.log('Widget polish: ' + groups + ' groups passed.');
