const assert = require('assert/strict');
const test = require('node:test');
require('../renderer/frame');
const WT = require('../renderer/widgetthemes');
const WV = require('../renderer/widgetview');
require('../renderer/widgets');

test('a widget takes its own theme, else the layout theme; Classic on a themed layout is a choice of its own', () => {
  assert.equal(WT.of({}, {}), '');
  assert.equal(WT.of({}, { widgetTheme: 'endurance' }), 'endurance');
  assert.equal(WT.of({ theme: 'heritage' }, { widgetTheme: 'endurance' }), 'heritage');
  assert.equal(WT.of({ theme: 'classic' }, { widgetTheme: 'nightrace' }), '');
  assert.equal(WT.of({ theme: '<script>' }, { widgetTheme: 'nightrace' }), 'nightrace', 'an unknown theme follows the layout');
  assert.equal(WT.layoutTheme({ widgetTheme: 'disco' }), '', 'an unknown layout theme is Classic');
  assert.deepEqual(
    WT.THEMES.map((t: string[]) => t[0]),
    ['', 'endurance', 'nightrace', 'heritage', 'grandprix']
  );
});

test('a themed widget has its class, kind, lane and lane colour; a Classic one has nothing extra', () => {
  const l = { widgetTheme: 'endurance', laneColors: [{ bg: '#123456' }] };
  const name = { type: 'name', lane: 0 },
    tree = { type: 'drrt', lane: null };
  assert.equal(
    WT.classOf(name, l),
    ' wt wt-endurance wt-x-italic wt-x-plate',
    'with its touches (italic, the car-number plate) on; the door plate is off to begin with'
  );
  assert.equal(WT.classOf({ ...name, themeExtras: { plate: false } }, l), ' wt wt-endurance wt-x-italic', 'a touch switched off');
  assert.match(WT.classOf({ ...name, themeExtras: { door: true } }, l), / wt-x-door/, 'a touch that is off to begin with, switched on');
  assert.equal(
    WT.attrText(name, l),
    ' data-wt-k="name" data-wt-lane="1" data-wt-own="1" data-wt-fill="1"',
    'on its own lane colour: a look of its own, and filled with that colour'
  );
  assert.equal(WT.attrText(name, { widgetTheme: 'endurance' }), ' data-wt-k="name" data-wt-lane="1"');
  assert.match(WT.styleText(name, l), /^;--lanec:#123456;/);
  assert.match(
    WT.styleText(name, l),
    /;--panel:#f3f5f8;;--ink:#0c1a2e;/,
    "the theme's colours as the app's tokens: a row of Endurance, a name"
  );
  assert.equal(WT.attrText(tree, l), ' data-wt-k="drrt"');
  assert.doesNotMatch(WT.styleText(tree, l), /--lanec/);
  assert.match(WT.styleText(tree, l), /;--panel:#16304f;/, 'the header tiles of Endurance');
  assert.equal(WT.classOf(name, {}), '');
  assert.equal(WT.attrText(name, {}), '');
  assert.match(
    WT.styleText({ type: 'name', lane: 2 }, { widgetTheme: 'heritage' }),
    /^;--lanec:#[0-9a-f]{6};/i,
    'a lane without its own colour gets the standard one'
  );
});

test('the widget HTML of WidgetView carries the theme', () => {
  const l = { name: 'L', ratioW: 16, ratioH: 9, widgets: [], widgetTheme: 'nightrace' };
  const html = WV.html({ id: 'a', type: 'name', lane: 1, x: 0, y: 0, w: 100, h: 40 }, l, 'Kim');
  assert.match(html, /class="lw[^"]* wt wt-nightrace/);
  assert.match(html, /data-wt-k="name" data-wt-lane="2"/);
  assert.match(html, /--lanec:#[0-9a-f]{6};/i);
  assert.doesNotMatch(
    WV.html({ id: 'b', type: 'name', lane: 1, x: 0, y: 0, w: 100, h: 40 }, { ...l, widgetTheme: '' }, 'Kim'),
    /class="[^"]*wt|data-wt|--panel:/
  );
  // a lane stripe ends its style without a ; the theme's lane colour must still be a declaration of its own
  const striped = WV.html(
    { id: 'c', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 },
    { ...l, laneColorStyle: 'side', laneColors: [{ bg: '#ff0000' }] },
    'Kim'
  );
  const style = /style="([^"]*)"/.exec(striped)![1];
  assert.match(style, /(^|;)--lanec:#[0-9a-f]{6};/i, style);
  assert.match(style, /--lane-size:[\d.]+cqw;/, 'the stripe is there and ends before the lane colour');
  assert.doesNotMatch(style, /cqw--lanec/);
  // (2026-12) a row cell takes the theme the Leaderboard Editor previews it in, as the live rows take the leaderboard's; none without one
  assert.match(
    WV.html({ id: 'd', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 }, l, 'Kim', { row: true }),
    /class="lw[^"]* wt wt-nightrace/
  );
  assert.doesNotMatch(
    WV.html({ id: 'e', type: 'name', lane: 0, x: 0, y: 0, w: 100, h: 40 }, { ...l, widgetTheme: '' }, 'Kim', { row: true }),
    /class="[^"]*wt|data-wt|--panel:/,
    'a row cell without a theme is not themed'
  );
});

test('Slant: any widget can have a slanted side at an angle', () => {
  const plain = { type: 'name', w: 200, h: 50 },
    endurance = { widgetTheme: 'endurance' };
  assert.equal(WT.slantOf(plain, endurance), '', 'no theme slants a widget by itself');
  assert.equal(WT.slantOf(plain, {}), '', 'no slant by default');
  assert.equal(WT.slantOf({ ...plain, slant: 'right' }, {}), 'right', 'also on a Classic widget');
  assert.equal(WT.classOf({ ...plain, slant: 'right' }, {}), ' wt-slant-right');
  assert.equal(WT.slantOf({ ...plain, slant: 'none' }, endurance), '');
  assert.equal(WT.slantOf({ ...plain, slant: 'oblique' }, endurance), '', 'an unknown slant is none');
  assert.equal(WT.angleOf({}), 12);
  assert.equal(WT.angleOf({ slantAngle: '90' }), 40);
  assert.equal(WT.angleOf({ slantAngle: 1 }), 3);
  // tan(12°) x 50/200 = 5.31% of the width; a steeper angle or a taller widget comes in further
  assert.equal(WT.slantShare(plain), 5.31);
  assert(WT.slantShare({ ...plain, slantAngle: 30 }) > WT.slantShare(plain));
  assert.match(WT.styleText({ ...plain, slant: 'left' }, {}), /;--wt-slant:5\.31%;/);
  assert.equal(WT.styleText(plain, {}), '');
});

test('apply() keeps a mounted widget up to date: a resize changes the slant, no theme and no slant clear it', () => {
  const props = new Map<string, string>();
  const el = {
    dataset: {} as Record<string, string | undefined>,
    style: { setProperty: (k: string, v: string) => props.set(k, v), removeProperty: (k: string) => props.delete(k) }
  };
  const w = { type: 'name', lane: 0, w: 200, h: 50, slant: 'left' },
    l = { widgetTheme: 'endurance' };
  WT.apply(el, w, l);
  assert.equal(props.get('--wt-slant'), '5.31%');
  assert.equal(el.dataset.wtK, 'name');
  assert(props.has('--lanec'));
  w.h = 100; // (taller: the same angle comes in twice as far)
  WT.apply(el, w, l);
  assert.equal(props.get('--wt-slant'), '10.63%');
  WT.apply(el, { ...w, slant: 'none' }, {});
  assert(!props.has('--wt-slant') && !props.has('--lanec') && el.dataset.wtK === undefined);
  assert.equal(WT.angleOf({ slantAngle: null }), 12, 'no angle is the standard one');
});

test("a theme's colours are tokens per part, and the Lane Colour widget is its lane colour", () => {
  const e = { widgetTheme: 'endurance' };
  assert.equal(WT.tokens({ type: 'logo' }, e).panel, '#16304f');
  assert.equal(WT.tokens({ type: 'textrace' }, e).panel, '#0c1a2e', 'a column name');
  assert.equal(WT.tokens({ type: 'textrace', lane: 0 }, e).panel, '#f3f5f8', 'a text in a lane row');
  assert.equal(WT.tokens({ type: 'name', lane: 0 }, e).ink, '#0c1a2e');
  assert.equal(WT.tokens({ type: 'dret', lane: 0 }, e).panel, '#16304f', 'a Drag widget marks its lane itself: a panel of the theme');
  const red = { laneColors: [{ bg: '#e5484d' }] };
  for (const [theme, ink] of [
    ['endurance', '#1d2b40'],
    ['nightrace', '#e9f6ff'],
    ['heritage', '#1d2a44']
  ])
    for (const type of ['callsign', 'teamname'])
      assert.equal(
        WT.tokens({ type, lane: 0 }, { widgetTheme: theme, ...red }).ink,
        ink,
        `${theme}: a ${type} on its lane colour is readable`
      );
  assert.equal(WT.tokens({ type: 'lanecolor', lane: 0 }, { ...e, laneColors: [{ bg: '#00ff00' }] }).panel, '#00ff00');
  assert.equal(WT.tokens({ type: 'logo' }, {}), null, 'Classic has none');
  const night = WT.tokens({ type: 'textlane', lane: 1 }, { widgetTheme: 'nightrace' });
  assert.equal(night.panelHex, '#141830', 'a see-through surface has a plain colour for the automatic text colour');
  assert.equal(night.page, '#07060d');
  assert.deepEqual(
    WT.extrasOf({ type: 'name', lane: 0, themeExtras: { trail: false } }, { widgetTheme: 'nightrace' })
      .filter((x: { from: string }) => !x.from)
      .map((x: { key: string; on: boolean }) => [x.key, x.on]),
    [
      ['cut', true],
      ['tubes', true],
      ['glow', true]
    ],
    'the light trail is an Effect now; the neon HUD on glass (2026-12) has cut corners and the neon edge'
  );
});

test('Effects: any widget, in any theme, can have a Light trail, a Lane wash and Outlined text, each at its own strength', () => {
  const night = { widgetTheme: 'nightrace' };
  // Night Race: the lane wash on names (the HUD on glass, 2026-12: no light trail)
  assert.match(WT.classOf({ type: 'name', lane: 0 }, night), / wfx-wash$/);
  assert.doesNotMatch(WT.classOf({ type: 'name', lane: 0 }, night), /wfx-trail/);
  assert.doesNotMatch(WT.classOf({ type: 'textlane', lane: 0 }, night), /wfx/);
  // a Night Race trail switched off before this was an Effect stays off, with its wash
  assert.doesNotMatch(WT.classOf({ type: 'name', lane: 0, themeExtras: { trail: false } }, night), /wfx/);
  // the widget's own switch wins, both ways
  assert.doesNotMatch(WT.classOf({ type: 'name', lane: 0, effects: { wash: false } }, night), /wfx/);
  assert.match(WT.classOf({ type: 'name', lane: 0, effects: { trail: true } }, night), / wfx-trail wfx-wash$/);
  const w = {
    type: 'textlane',
    lane: 1,
    effects: {
      trail: true,
      trailStrength: 90,
      trailLength: 'short',
      wash: true,
      washFrom: 'right',
      washReach: 'full',
      outline: true,
      outlineStrength: 5
    }
  };
  assert.equal(WT.classOf(w, {}), ' wfx-trail wfx-wash wfx-outline', 'also on a Classic widget');
  assert.deepEqual(WT.effectsOf(w, {}), {
    trail: true,
    trailStrength: 90,
    trailLength: 'short',
    wash: true,
    washStrength: 60,
    washFrom: 'right',
    washReach: 'full',
    outline: true,
    outlineStrength: 10
  });
  const style = WT.styleText(w, { laneColors: [{ bg: '#ff0000' }, { bg: '#00ff00' }] });
  assert.match(style, /;--lanec:#00ff00;/, 'a Classic widget with an effect gets its lane colour');
  assert.match(
    style,
    /;--wfx-trail-s:0\.9;;--wfx-trail-end:55%;;--wfx-wash-s:0\.6;;--wfx-wash-dir:270deg;;--wfx-wash-reach:100%;;--wfx-outline-s:0\.1;/
  );
  assert.doesNotMatch(
    WT.styleText({ type: 'textlane', lane: 1 }, { laneColors: [{}, { bg: '#00ff00' }] }),
    /--lanec|--wfx/,
    'nothing without an effect'
  );
  // odd values fall back
  assert.deepEqual(
    (({ trailLength, washFrom, washReach }) => [trailLength, washFrom, washReach])(
      WT.effectsOf({ type: 'name', effects: { trailLength: 'x', washFrom: 1, washReach: null } }, {})
    ),
    ['long', 'left', 'half']
  );
  assert.equal(WT.classOf({ type: 'name', effects: { trail: 'yes' } }, {}), '', 'only true switches an effect on');
  assert.deepEqual(
    WT.extrasOf({ type: 'callsign', lane: 0 }, night)
      .filter((x: { from: string }) => !x.from)
      .map((x: { key: string }) => x.key),
    ['cut', 'tubes', 'glow'],
    'the neon HUD on glass (2026-12): cut corners, the neon edge and the glow'
  );
});

test('Neon glow: any widget, in any theme, can glow its text, border and stripe, each at its own strength', () => {
  const w = { type: 'textlane', lane: 0, glow: { text: true, border: true, textStrength: 30, borderStrength: 90 } };
  assert.deepEqual(WT.glowOf(w), { text: true, border: true, stripe: false, textStrength: 30, borderStrength: 90, stripeStrength: 60 });
  assert.equal(WT.classOf(w, {}), ' wg-text wg-border', 'also on a Classic widget');
  assert.match(WT.classOf(w, { widgetTheme: 'heritage' }), / wt wt-heritage wt-x-frame wt-x-sheet wt-x-typewriter wg-text wg-border$/);
  assert.match(WT.styleText(w, {}), /;--wg-text-s:0\.3;;--wg-border-s:0\.9;/);
  assert.doesNotMatch(WT.styleText(w, {}), /--wg-stripe-s/, 'only the parts that glow');
  assert.equal(WT.glowOf({ glow: { stripe: true, stripeStrength: 500 } }).stripeStrength, 100);
  assert.equal(WT.glowOf({ glow: { stripe: true } }).stripeStrength, 60, 'the standard strength');
  assert.equal(WT.glowOf({ glow: { text: true, strength: 40 } }).textStrength, 40, 'a shared strength of before is the fallback');
  assert.equal(WT.glowOf({ glow: { textStrength: 50 } }).text, false, 'a strength alone does not glow');
  assert.equal(WT.classOf({ type: 'textlane', glow: { text: 'yes' } }, {}), '', 'only true switches a part on');
});

test("a widget with a look of its own (its own or the lane's surface, see-through, its own text colour) is marked, so the theme's touches stand back", () => {
  const e = { widgetTheme: 'endurance' };
  assert.equal(WT.ownLook({ type: 'callsign', lane: 0 }, e), false, "the theme's own surface");
  assert.equal(WT.ownLook({ type: 'callsign', lane: 0, appearance: { fill: 'none' } }, e), true, 'Fill none');
  assert.equal(WT.ownLook({ type: 'callsign', lane: 0, appearance: { surfaceOpacity: 20 } }, e), true, 'a low opacity');
  assert.equal(
    WT.ownLook({ type: 'callsign', lane: 0, appearance: { source: 'custom', baseColor: '#ff0000' } }, e),
    true,
    'its own colour'
  );
  assert.equal(WT.ownLook({ type: 'callsign', lane: 0, textColor: '#00ff00' }, e), true, 'its own text colour');
  assert.equal(WT.ownLook({ type: 'callsign', lane: 0, transparency: 80 }, e), true, 'Transparency');
  assert.equal(WT.ownLook({ type: 'callsign', lane: 0, appearance: { fill: 'none' } }, {}), false, 'Classic: nothing to stand back from');
});
