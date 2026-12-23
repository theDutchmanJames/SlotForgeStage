'use strict';
// 2026-12 design review: the Empty Card (renderer/emptycard.js, SlotForgeRestyle.md "Empty Card"): what an empty list page shows. Every kind says what it
// adds and has the one New button (it clicks the page's own button).
const test = require('node:test'),
  assert = require('node:assert/strict');
const EC = require('../renderer/emptycard.js');

test('every kind: a title, a lead, what it adds and the New button that clicks the page’s own', () => {
  for (const [k, d] of Object.entries(EC.KINDS) as [string, { one: string; adds: string[] }][]) {
    const html = EC.html(k, { proxy: 'the-button' });
    assert.match(html, new RegExp(`<h3>No ${d.one} yet</h3>`), k);
    assert.match(html, /data-ec-proxy="the-button"/, k);
    assert.ok(d.adds.length >= 2 && d.adds.every(a => html.includes(a.replace(/’/g, '&#39;')) || html.includes(a)), k);
    assert.doesNotMatch(html, /undefined|null/, k);
  }
  assert.equal(EC.html('nothing-like-this', { proxy: 'x' }), '');
});
