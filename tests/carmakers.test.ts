'use strict';
// 2026-12: car make logos (renderer/carmakers.js, SlotForgeRestyle.md "Car Make Logo"): one logo for every car of a make, found by the make's name whatever
// its capitals or spaces; the race brings each car its logo (race-read.ts makers), and the Car Make Logo widget shows it, its name, or nothing.
const test = require('node:test'),
  assert = require('node:assert/strict');
const CM = require('../renderer/carmakers.js'),
  RR = require('../race-read.js'),
  T = require('../renderer/timing.js'),
  Wd = require('../renderer/widgets.js'),
  { createRace } = require('../renderer/engine.js');
const SVG = 'data:image/svg+xml;base64,PHN2Zy8+',
  PNG = 'data:image/png;base64,AAAA';
const makes = [
  { id: 'm1', name: 'Mercedes', logo: SVG },
  { id: 'm2', name: 'McLaren', logo: PNG },
  { id: 'm3', name: 'Porsche', logo: '' }
];

test('a make is found by its name, whatever its capitals or spaces; only a picture is a logo', () => {
  assert.equal(CM.key('  MERCEDES   Benz '), 'mercedes benz');
  assert.equal(CM.logoOf(' mercedes ', makes), SVG);
  assert.equal(CM.logoOf('McLaren', makes), PNG);
  assert.equal(CM.logoOf('Porsche', makes), '', 'a make without a logo');
  assert.equal(CM.logoOf('Ferrari', makes), '', 'a make not in the list');
  assert.equal(CM.logoOf('', makes), '');
  assert.equal(CM.logoOf('Bad', [{ id: 'x', name: 'Bad', logo: 'javascript:alert(1)' }]), '', 'only a picture address');
});

test('the badge in the Garage and the row in the form', () => {
  assert.match(CM.badgeHtml('mercedes', makes), /^<img class="cm-badge" src="data:image\/svg\+xml;base64,PHN2Zy8\+"/);
  assert.equal(CM.badgeHtml('Porsche', makes), '');
  CM.noteCars([{ manufacturer: 'Mercedes' }, { manufacturer: ' mercedes' }, { manufacturer: 'McLaren' }, {}]);
  assert.equal(CM.countOf('MERCEDES'), 2);
  assert.match(CM.rowHtml(''), /Fill in the Car make/);
  const none = CM.rowHtml('Ferrari', { count: 3 });
  assert.match(none, /Upload logo…/);
  assert.doesNotMatch(none, /data-cm-clear/);
  const shared = CM.rowHtml('Mercedes', { pending: SVG, count: 2 });
  assert.match(shared, /Shared by the 2 Mercedes cars/);
  assert.match(shared, /Change…/);
  assert.match(shared, /data-cm-clear/);
  assert.match(shared, /Saved when you save the car/);
  assert.match(CM.rowHtml('Mercedes', { pending: SVG, count: 1 }), /Every Mercedes car shows this logo/);
  assert.doesNotMatch(CM.rowHtml('<b>x</b>', {}), /<b>x<\/b>/, 'the make is escaped');
});

test('the race reads the logos of the makes of its cars only', () => {
  const cars = [{ id: 'c1', manufacturer: 'mercedes ' }, { id: 'c2', manufacturer: 'Porsche' }, { id: 'c3' }];
  let asked: unknown[] = [];
  const got = RR.makers(cars, (keep: (n: unknown) => boolean) => {
    asked = makes.map(m => keep(m.name));
    return makes.filter(m => keep(m.name));
  });
  assert.deepEqual(asked, [true, false, true]);
  assert.deepEqual(
    got.map((m: { id: string }) => m.id),
    ['m1'],
    'Porsche has no logo: not sent'
  );
  assert.deepEqual(
    RR.makers([{ id: 'c' }], () => {
      throw Error('not read without a make');
    }),
    []
  );
});

test('the Car Make Logo widget: the logo, its colour, the name without one, or nothing', () => {
  const d = Wd.def('makelogo');
  assert.equal(d.group, 'Slotcar');
  assert.ok(d.perLane);
  const people = [
    { lane: 0, driverId: 'd0', driverName: 'Alex', carName: 'NSR Mercedes', carMake: 'Mercedes', makeLogo: SVG },
    { lane: 1, driverId: 'd1', driverName: 'Sam', carName: 'Scaleauto Porsche', carMake: 'Porsche', makeLogo: '' },
    { lane: 2, driverId: 'd2', driverName: 'Kim', carName: 'Car', carMake: '', makeLogo: '' }
  ];
  const eng = createRace({ type: 'race', laps: 5, endRule: 'all', entries: people });
  eng.start(0);
  const S = {
    eng,
    now: 1000,
    phase: 'running',
    lights: 0,
    setup: { sessionType: 'race', laps: 5 },
    heat: null,
    carByLane: (l: number) => eng.cars.find((c: SF.Car) => c.lane === l) || null,
    rowOf: () => null,
    flashOf: () => null,
    personalBest: () => Infinity
  };
  const html = (lane: number, opt: Record<string, unknown> = {}) => T.content({ type: 'makelogo', lane, opt }, S).html;
  assert.match(html(0), /^<span class="mklogo"><img class="flagimg" src="data:image\/svg\+xml;base64,PHN2Zy8\+"/);
  assert.match(html(0, { tone: 'light' }), /class="mklogo mk-light"/);
  assert.match(html(0, { tone: 'dark' }), /class="mklogo mk-dark"/);
  assert.match(html(0, { tone: 'bogus' }), /class="mklogo"/);
  assert.match(html(0, { fit: 'cover' }), /object-fit:cover/);
  assert.equal(html(1), '<span class="mkname">Porsche</span>');
  assert.equal(html(1, { noLogo: 'none' }), '');
  assert.equal(html(2), '', 'no make: nothing');
});
