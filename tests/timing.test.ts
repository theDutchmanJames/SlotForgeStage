// What each widget shows (renderer/timing.ts): the racer, the car, the team and the pictures of a lane, and the custom texts and images.
// The Drag widgets have tests of their own (drag-widgets, drag-displays).
const test = require('node:test'),
  assert = require('node:assert/strict');
const T = require('../renderer/timing.js'),
  W = require('../renderer/widgets.js'),
  P = require('../renderer/widgetpreview.js'),
  Av = require('../renderer/avatars.js');
const PIC = 'data:image/png;base64,AAA';
type Opt = Record<string, unknown>;
const cars = [
  {
    lane: 0,
    driverName: 'Alex <b>',
    nickname: 'Speedy',
    callsign: 'ALX',
    flag: 'NL',
    avatar: PIC,
    carName: 'NSR Mosler',
    carMake: 'NSR',
    carPicture: PIC,
    teamName: 'Blue & Co',
    teamPicture: PIC
  },
  {
    lane: 1,
    driverName: 'Sam',
    nickname: '',
    callsign: '',
    flag: '',
    avatar: '',
    carName: '',
    carMake: '',
    carPicture: '',
    teamName: '',
    teamPicture: ''
  }
];
const S = (o: Opt = {}) => ({
  carByLane: (l: number) => cars[l] || null,
  layout: { widgets: [] },
  imageSets: [],
  teams: [{ id: 't1', name: 'Red', picture: '' }],
  ...o
});
const show = (type: string, lane: number | null, opt?: Opt, o?: Opt) => T.content({ type, lane, opt }, S(o)).html as string;

test('the racer: name (escaped), nickname or the name without one, callsign, country flag', () => {
  assert.equal(show('name', 0), 'Alex &lt;b&gt;');
  assert.equal(show('nickname', 0), 'Speedy');
  assert.equal(show('nickname', 1), 'Sam');
  assert.equal(show('callsign', 0), 'ALX');
  assert.equal(show('driverflag', 0), '<span class="fi fi-nl"></span>');
  assert.equal(show('driverflag', 1), '');
  assert.equal(show('name', 0, { code: true }), 'ALX', 'the code of a racer is the callsign');
  assert.equal(show('name', 1, { code: true }), 'SAM', '...else the first three letters of the name, in capitals');
});
test('the avatar: his own picture, else the one of the lane, a picture set lane by lane, or the first letter', () => {
  assert(show('avatar', 0).includes(PIC));
  assert(show('avatar', 1).includes(Av.STANDARD[1]), 'no picture: the standard avatar of the lane');
  assert.equal(show('avatar', 1, { imageSet: 'none' }), '<span class="av">S</span>');
  const set = { id: 's', kind: 'avatars', images: { lane2: 'data:image/png;base64,SET' } };
  assert(
    show('avatar', 1, { imageSet: 's' }, { imageSets: [{ ...set, kind: 'logo' }] }).includes(Av.STANDARD[1]),
    'a set of another kind is not used'
  );
  assert(show('avatar', 1, { imageSet: 'gone' }).includes(Av.STANDARD[1]), 'a deleted set falls back to the standard avatars');
});
test('the car: name, picture (also mirrored), and nothing without a picture', () => {
  assert.equal(show('carname', 0), 'NSR Mosler');
  assert(show('carpicture', 0).includes(PIC));
  assert.notEqual(show('carpicture', 0, { carMirror: true }), show('carpicture', 0));
  assert.equal(show('carpicture', 1, { carMirror: true }), '');
});
test('the team: of the lane, or the one chosen in the widget (whatever the lane has, also on an empty lane)', () => {
  assert.equal(show('teamname', 0), 'Blue &amp; Co');
  assert.equal(show('teamname', 1), '');
  assert.equal(show('teamname', 0, { team: 't1' }), 'Red');
  assert.equal(show('teamname', 5, { team: 't1' }), 'Red');
  assert(show('teampicture', 0).includes(PIC));
  assert.equal(show('teampicture', 0, { team: 't1' }), '', 'a team without a picture');
  assert.equal(show('teamname', 0, { team: 'gone' }), '');
});
test('an empty lane shows nothing; the lane colour goes with the lane style', () => {
  for (const d of W.REGISTRY.filter((x: SF.WidgetKind) => x.perLane && x.group !== 'Drag' && !/^plugin/.test(x.type)))
    assert.equal(show(d.type, 7), '', d.type);
  const o = { laneColorsOf: () => ({ bg: '#e5484d' }) };
  assert.equal(T.content({ type: 'lanecolor', lane: 0 }, S(o)).bg, '#e5484d');
  assert.equal(T.content({ type: 'lanecolor', lane: 0, bgColor: '#111111' }, S(o)).bg, undefined, 'its own background wins');
  assert.equal(
    T.content({ type: 'lanecolor', lane: 0 }, S({ ...o, layout: { widgets: [], laneColorStyle: 'top' } })).bg,
    undefined,
    'a stripe is drawn by the frame'
  );
});
test('the logo: its own picture, else the club logo of App Settings, else nothing', () => {
  assert.equal(show('logo', null), '');
  assert(show('logo', null, {}, { clubLogo: PIC }).includes(PIC));
  const own = show('logo', null, { image: 'data:image/png;base64,OWN', fit: 'cover' }, { clubLogo: PIC });
  assert(own.includes('OWN') && !own.includes(PIC) && own.includes('object-fit:cover'));
});
test('the custom texts: every variable of the list gets a value in a race that is run, and it is safe text', () => {
  const Sx = P.state({}, {});
  const html = (type: string, vars: [string, string][]) =>
    T.content({ type, lane: 0, opt: { text: vars.map(([k]) => k + '={' + k + '}').join('|') } }, Sx).html as string;
  const L = html('textlane', W.DRAG_LANE_VARS),
    R = html('textrace', W.DRAG_RACE_VARS);
  for (const h of [L, R]) assert(!/[{}]|undefined|NaN|\[object/.test(h), h);
  assert.equal(L.split('|').length, W.DRAG_LANE_VARS.length);
  assert(L.includes('name=') && !L.includes('name=|'));
  assert.equal(T.content({ type: 'textlane', lane: 9, opt: { text: '{name}' } }, Sx).html, '');
});
test('the custom image: the first rule that holds picks its picture, otherwise the fixed one', () => {
  const Sx = P.state({}, {}),
    at = (rules: object[]) =>
      T.content({ type: 'imagelane', lane: 0, opt: { image: 'data:image/png;base64,FIX', rules } }, Sx).html as string;
  const name = Sx.carByLane(0).driverName;
  assert(at([{ var: 'name', op: '=', value: name, image: PIC }]).includes(PIC));
  assert(at([{ var: 'name', op: '=', value: 'nobody', image: PIC }]).includes('FIX'));
  const v = { n: '10', t: 'Red light', p: '25%' };
  assert(W.ruleHolds({ var: 'n', op: '>', value: '9' }, v) && !W.ruleHolds({ var: 'n', op: '<', value: '9' }, v), 'numbers as numbers');
  assert(W.ruleHolds({ var: 't', op: '=', value: 'red LIGHT' }, v) && W.ruleHolds({ var: 'p', op: '<=', value: '30' }, v));
  assert(!W.ruleHolds({ var: 'zzz', op: '=', value: '' }, v) && !W.ruleHolds({ var: 't', op: '<', value: 'x' }, v));
});
test('the text styles: the value bold and the title normal unless asked, a new widget the same', () => {
  assert(
    W.valueStyleOf({}).includes('600') &&
      W.valueStyleOf({ valueBold: false }).includes('400') &&
      W.valueStyleOf({ valueItalic: true }).includes('italic')
  );
  assert(
    !W.titleStyleOf({}).includes('bold') &&
      W.titleStyleOf({ titleBold: true }).includes('700') &&
      W.titleStyleOf({ titleSize: 20 }).includes('2cqw')
  );
  const nw = W.newWidget('name', 0, 0, 0);
  assert(!Object.hasOwn(nw, 'titleSpace') && nw.titleBold === false && nw.valueBold === true && nw.valueItalic === false);
});
