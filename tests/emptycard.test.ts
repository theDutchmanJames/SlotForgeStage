'use strict';
// 2026-12 design review: the Empty Card (renderer/emptycard.js, SlotForgeRestyle.md "Empty Card"): what an empty list page shows. Every kind says what it
// adds and has the one New button (it clicks the page's own button); the race systems of the Database form have ready-made starts, and every start only
// fills in fields the form has, with values the form offers.
const test = require('node:test'),
  assert = require('node:assert/strict');
const EC = require('../renderer/emptycard.js'),
  schema = require('../schema.js');
const S = schema.schema || schema.SCHEMA || schema.default || schema;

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

test('the ready-made starts show only when the page asks, and give a copy of their values', () => {
  assert.doesNotMatch(EC.html('fuelrules', { proxy: 'add' }), /data-ec-start/);
  const html = EC.html('fuelrules', { proxy: 'add', starts: true });
  assert.equal((html.match(/data-ec-start="/g) || []).length, 3);
  const a = EC.startOf('fuelrules', 0);
  a.tank = 1;
  assert.equal(EC.startOf('fuelrules', 0).tank, 100, 'a copy: the form may change it');
  assert.equal(EC.startOf('fuelrules', 9), null);
  assert.equal(EC.startOf('rotation', 0), null, 'the pages with their own editor have no starts');
});

test('every start fills in fields its form has, with values the form offers', () => {
  for (const [k, d] of Object.entries(EC.KINDS) as [string, { starts?: { name: string; values: Record<string, unknown> }[] }][]) {
    if (!d.starts) continue;
    const ent = S[k];
    assert.ok(ent && Array.isArray(ent.fields), `${k} is a form of the Database`);
    for (const st of d.starts)
      for (const [key, v] of Object.entries(st.values)) {
        const f = ent.fields.find((x: { key: string }) => x.key === key);
        assert.ok(f, `${k} · ${st.name}: the form has ${key}`);
        if (f.type === 'select') {
          const opts = (f.options || []).map((o: unknown) => (Array.isArray(o) ? o[0] : o));
          assert.ok(opts.includes(v), `${k} · ${st.name}: ${key} = ${v} is one of ${opts.join(', ')}`);
        }
        if (f.type === 'number') assert.equal(typeof v, 'number', `${k} · ${st.name}: ${key} is a number`);
      }
  }
});

test('the fuel starts say what their numbers give (a tank divided by the use per lap, the refuel from empty)', () => {
  const laps = (i: number) => EC.startOf('fuelrules', i).tank / EC.startOf('fuelrules', i).perLap,
    fill = (i: number) => EC.startOf('fuelrules', i).tank / EC.startOf('fuelrules', i).rate;
  assert.equal(laps(0), 20);
  assert.equal(laps(1), 40);
  assert.equal(fill(1), 20);
  assert.match(EC.KINDS.fuelrules.starts[0].say, /20 laps/);
  assert.match(EC.KINDS.fuelrules.starts[1].say, /40 laps.*20 seconds/);
});
