// The settings of a widget in folders with subfolders (renderer/widgetpanel.ts): every option has its place, a setting shows only when it
// counts, the dot and Back to standard follow the widget's own settings.
const assert = require('assert/strict');
const g = globalThis as any; // any: the page's modules, by name
g.Frame = require('../renderer/frame');
g.Widgets = require('../renderer/widgets');
g.WidgetThemes = require('../renderer/widgetthemes');
g.WidgetDesign = require('../renderer/widgetdesign');
g.WidgetFonts = require('../renderer/widgetfonts');
g.WidgetSettings = require('../renderer/widgetsettings');
const P = require('../renderer/widgetpanel');

const layout = (o = {}) => ({ name: 'L', ratioW: 16, ratioH: 9, widgets: [], laneColors: [], ...o }) as any;
const make = (type: string, opt = {}, lane: number | null = 0) => {
  const w = g.Widgets.newWidget(type, lane, 0, 0);
  w.opt = { ...w.opt, ...opt };
  return w;
};
const items = (w: any) =>
  (g.Widgets.def(w.type).options || []).map((o: any) => ({
    key: o.key,
    type: o.type,
    label: String(o.label || ''),
    html: `<label>${o.label}</label><input data-opt="${o.key}">`
  }));
const pieces = {
  ...Object.fromEntries(
    ['title', 'titleAlign', 'showTitle', 'italic', 'align', 'theme', 'touches', 'borrowed', 'slant', 'angle', 'laneStyle', 'fx'].map(k => [k, `<i>${k}</i>`])
  ),
  glow: { text: '<i>gt</i>', border: '<i>gb</i>', stripe: '<i>gs</i>' },
  slanted: false
};

// every subject names options that exist, and no option is ever lost
for (const d of g.Widgets.REGISTRY) {
  const keys = new Set((d.options || []).map((o: any) => o.key));
  for (const [, main, more = ''] of P.SUBJECTS[d.type] || [])
    for (const k of `${main} ${more}`.split(' '))
      if (k && k[0] !== '@' && !['showName', 'holdSeconds', 'measure', 'compare', 'targetLane', 'leftShows', 'showsystems'].includes(k))
        assert.ok(keys.has(k), `${d.type}: ${k} is an option`);
  const w = make(d.type, { pair: 'lanes', columns: 3 }),
    c = P.content(d.type, items(w), w.opt, { '@iconSize': '' }),
    html = c.quick + c.subs.map((s: any) => s.main + (s.more || '')).join('');
  for (const o of d.options || [])
    if (o.type !== 'note' && !/^(lights|lightcol)_/.test(o.key)) assert.ok(html.includes(`data-opt="${o.key}"`), `${d.type}: ${o.key} has a place`);
}

// a widget with a few options shows them directly, with a short name that keeps the full one as its tooltip
{
  const c = P.content('avatar', items(make('avatar')), {});
  assert.equal(c.subs.length, 0);
  assert.match(c.quick, /<span title="[^"]+">Mirror the picture</);
}
// what stands directly in a folder has its way back too
{
  const w = make('avatar');
  w.typography = { iconSize: 90 };
  const c = P.content('avatar', items(w), w.opt, { '@iconSize': '<input>' });
  const html = P.folder('opts', '', c, [w], layout(), { folder: () => true, sub: () => false, more: () => false });
  assert.match(html, /ws-quick[^]*data-keys="[^"]*typography.iconSize/);
  P.reset(w, ['typography.iconSize']);
  assert.equal(w.typography, undefined);
}

// what counts for this widget
{
  const lane = P.shared([make('name')], layout(), pieces),
    race = P.shared([make('logo', {}, null)], layout(), pieces);
  const stripe = (s: any) => s.look.subs.find((x: any) => x.name === 'Stripe').main;
  assert.ok(stripe(lane).includes('value="lane"') && !stripe(race).includes('value="lane"'), 'no lane colour without a lane');
  const off = make('name');
  off.showTitle = false;
  const title = P.shared([off], layout(), pieces).text.subs[0];
  assert.equal(title.state, 'Off');
  assert.ok(!title.main.includes('<i>title</i>') && !title.more);
  const two = P.shared([make('name'), { ...make('name'), appearance: { border: 'none' } }], layout(), pieces);
  assert.equal(two.look.subs.find((x: any) => x.name === 'Border').state, 'Different');
}

// its own, and back to standard
{
  const L = layout({ widgetAppearance: { borderWidth: 5 } }),
    w = make('carpicture', { carMirror: true });
  w.appearance = { borderWidth: 5, fill: 'gradient' };
  w.textSize = 40;
  w.glow = { text: true };
  assert.equal(P.isOwn(w, 'appearance.borderWidth', L), false, 'as the layout has it');
  assert.equal(P.isOwn(w, 'appearance.fill', L), true);
  assert.equal(P.isOwn(w, 'opt.frame', L), false, 'as a new widget has it');
  assert.equal(P.isOwn(w, 'opt.carMirror', L), true);
  P.reset(w, ['appearance.fill', 'opt.carMirror', 'opt.frame', 'textSize', 'glow', 'effects.trail']);
  assert.deepEqual([w.appearance, w.opt, w.textSize, w.glow], [{ borderWidth: 5 }, {}, '', undefined]);
  for (const d of g.Widgets.REGISTRY) {
    const fresh = make(d.type, {}, d.perLane ? 0 : null),
      s = P.shared([fresh], layout(), pieces);
    for (const f of Object.values(s) as any[])
      for (const x of f.subs) for (const k of x.keys || []) assert.equal(P.isOwn(fresh, k, layout()), false, `${d.type}: a new widget has no dot (${k})`);
  }
}

// the HTML: one open at a time is the editor's; here: the open one, the dot, More settings and Back to standard
{
  const w = make('name');
  w.appearance = { border: 'none' };
  const html = P.folder('frame', '<b>Look</b>', { subs: [{ name: 'Border', main: 'M', more: '<select></select><button></button>', keys: ['appearance.border'], find: 'Old Name' }] }, [w], layout(), {
    folder: () => true,
    sub: () => true,
    more: () => false
  });
  assert.match(html, /<details class="sidegroup sg-subs" data-side="frame" open>/);
  assert.match(html, /data-sub="frame\|Border" data-find="old name" open>/);
  assert.match(html, /More settings \(2\)/);
  assert.match(html, /data-ws-action="sub-reset" data-keys="appearance.border"/);
  assert.equal(P.folder('x', '', { subs: [{ name: 'Empty', main: '' }] }, [w], layout(), { folder: () => true, sub: () => true, more: () => true }), '');
}
console.log('widgetpanel: ok');
