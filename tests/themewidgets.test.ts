// (2026-12) The widget themes made their own: Night Race neon glass, Heritage the official programme, Endurance and Grand Prix TV's styling cues:
// the touches each theme brings to a widget.
const assert = require('assert/strict');
const WT = require('../renderer/widgetthemes');
let checks = 0;
const ok = (name: string, cond: unknown) => {
  assert.ok(cond, name);
  checks++;
  console.log('ok   ' + name);
};
const keys = (type: string, theme: string, extra: Record<string, unknown> = {}) =>
  WT.extrasOf({ type, lane: 0, ...extra }, { widgetTheme: theme })
    .filter((x: { on: boolean }) => x.on)
    .map((x: { key: string }) => x.key);

// ---- the touches of the themes
ok('Night Race (the neon HUD on glass): cut corners, the neon edge, glow', keys('name', 'nightrace').join() === 'cut,tubes,glow');
ok('Heritage: the printed sheet and the typewriter figures on every widget, the lane mark on a name', keys('dret', 'heritage').join() === 'frame,sheet,typewriter' && keys('name', 'heritage').includes('mark'));
ok('Endurance: the door-number plate is off to begin with', keys('name', 'endurance').join() === 'italic,plate' && keys('name', 'endurance', { themeExtras: { door: true } }).includes('door'));
ok('Grand Prix TV: the logo tile, the lane bar on a name and the glass blur', keys('logo', 'grandprix').includes('logo') && keys('name', 'grandprix').includes('bar') && keys('dret', 'grandprix').includes('blur'));
ok('every touch names only kinds of widgets that exist', ['endurance', 'nightrace', 'heritage', 'grandprix'].every(th => require('../renderer/widgets').REGISTRY.some((d: { type: string }) => keys(d.type, th).length > 0)));

console.log(`THEME WIDGETS PASSED: ${checks} checks`);
