'use strict';
// Review 2026-12-24: the Layout Editor, the Widget Builder, the links between saved widgets and layouts, and what the race widgets show.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const F = require('../renderer/dragframe.js'),
  Sample = require('../renderer/dragsample.js'),
  DW = require('../renderer/dragwidgets.js'),
  W = require('../renderer/widgets.js'),
  Frame = require('../renderer/frame.js'),
  T = require('../renderer/timing.js'),
  WL = require('../renderer/widgetlinks.js');

type Any = any; // any: the page's own objects and records, read by name in these tests
const copy = <V>(v: V): V => JSON.parse(JSON.stringify(v));

// ---- the page with its scripts, on stand-in elements that keep their html as text ----
function page() {
  const R = path.join(__dirname, '..', 'renderer') + '/';
  const els: Record<string, Any> = {};
  const mk = (): Any =>
    new Proxy(
      {
        innerHTML: '',
        textContent: '',
        style: { setProperty() {} },
        dataset: {},
        hidden: false,
        value: '',
        checked: false,
        classList: { add() {}, remove() {}, toggle() {} },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 562 })
      } as Record<string, unknown>,
      {
        get: (t, k) => (k in t ? t[k as string] : k === 'parentElement' ? mk() : () => mk()),
        set: (t, k, v) => {
          t[k as string] = v;
          return true;
        }
      }
    );
  const document = {
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => mk(),
    querySelectorAll: () => [],
    getElementById: (id: string) => els[id] || (els[id] = mk()),
    documentElement: { dataset: {}, style: { setProperty() {} } },
    body: { contains: () => true, appendChild() {} },
    createElement: () => mk()
  };
  const store: Record<string, Any[]> = { layouts: [], customwidgets: [], imagesets: [] };
  const h: Any = { store, els, fail: '' };
  const api: Any = {
    schema: async () => require('../main/schema.js'),
    getSettings: async () => ({ theme: 'dark' }),
    setSettings: async (p: object) => p,
    list: async (e: string) => copy(store[e] || []),
    getRecord: async (e: string, id: string) => copy((store[e] || []).find(r => r.id === id) || null),
    customFields: async () => [],
    add: async (e: string, item: object) => {
      if (h.fail) throw Error(h.fail);
      const row = { ...copy(item), id: e + (store[e].length + 1) };
      store[e].push(row);
      return copy(row);
    },
    // (as both stores do: only the fields that are given change)
    update: async (e: string, id: string, patch: object) => {
      if (h.fail) throw Error(h.fail);
      return copy(
        Object.assign(
          store[e].find(r => r.id === id),
          copy(patch)
        )
      );
    }
  };
  const ctx: Any = vm.createContext({
    navigator: {},
    document,
    api,
    console,
    Intl,
    URL,
    Image: function () {},
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval() {},
    performance,
    addEventListener() {},
    removeEventListener() {}
  });
  ctx.window = ctx;
  const skip = ['webapi.js', 'editorcanvas.js', 'garage.js', 'carmakers.js', 'database/garageactions.js', 'generalpage.js'];
  skip.push('settingsoverview.js', 'settingspage.js', 'settingssheet.js', 'systemsheet.js');
  for (const f of require('./renderer-scripts.cjs').order.filter((x: string) => !skip.includes(x)))
    vm.runInContext(fs.readFileSync(R + f, 'utf8'), ctx, { filename: f });
  h.run = (s: string) => vm.runInContext(s, ctx);
  h.E = document.getElementById;
  h.click = (box: string, dataset: Record<string, string>, id = '') =>
    h.E(box).onclick({ target: { closest: () => ({ id, dataset, hasAttribute: () => false }) } });
  h.list = async () => {
    h.run("state.editing=null; state.tab='custom'; state.customSub='layouts'");
    await h.run('render()');
  };
  // opens a layout of the store in the editor
  h.open = async (id: string) => {
    await h.list();
    await h.click('setupbox', { edit: id });
    await new Promise(r => setTimeout(r, 20));
    return h.run('state.editing.draft');
  };
  return h;
}
const layout = (more: object = {}) => ({ id: 'a', name: 'Mine', ratioW: 16, ratioH: 9, widgets: [], ...more });

test('10, 47: a layout keeps its theme, and a setting that is cleared stays cleared', async () => {
  const p = page();
  await p.list();
  p.store.layouts.push(layout());
  let d = await p.open('a');
  assert.equal(p.run('WidgetThemes.layoutTheme(state.editing.draft)'), '', 'a layout from before has no theme: Classic, as it was');
  d.widgetTheme = 'nightrace';
  d.laneColorStyle = 'top';
  d.widgetAppearance = { fill: 'gradient' };
  d.widgetFonts = { value: 'inter' };
  assert.equal(await p.run('editorSave()'), true);
  assert.equal(p.store.layouts[0].widgetTheme, 'nightrace');
  d = await p.open('a');
  assert.equal(d.widgetTheme, 'nightrace', 'also when it is opened again');
  await p.list();
  await p.click('setupbox', { dup: 'a' });
  assert.equal(p.store.layouts[1].widgetTheme, 'nightrace', 'and in its copy');

  d = await p.open('a');
  delete d.widgetTheme;
  d.laneColorStyle = 'full';
  delete d.widgetAppearance;
  delete d.widgetFonts;
  await p.run('editorSave()');
  const s = p.store.layouts[0];
  assert.equal(s.laneColorStyle, 'full');
  assert.equal(s.widgetTheme, '');
  assert.deepEqual([s.widgetAppearance, s.widgetFonts, s.widgetStyles], [{}, {}, []]);
  // a widget on it is drawn exactly as on a layout that never had these settings
  const w = W.newWidget('drrt', 0, 0, 0);
  assert.equal(Frame.css('#336699', w, 'var(--line)', s, 1000), Frame.css('#336699', w, 'var(--line)', layout(), 1000));
});

test('10: a layout saved without a theme gets no theme field from pickLayout', () => {
  assert.equal('widgetTheme' in Frame.pickLayout(layout()), false);
  assert.equal('widgetTheme' in Frame.pickLayout(layout({ widgetTheme: 'disco' })), false);
  assert.equal(Frame.pickLayout(layout({ widgetTheme: 'heritage' })).widgetTheme, 'heritage');
});

test('45: a page height typed key by key, or width and height one after the other, does not squash the widgets', async () => {
  const p = page();
  await p.list();
  const at = { x: 10, y: 300, w: 200, h: 250 };
  p.store.layouts.push(layout({ ratioW: 4, ratioH: 3, widgets: [{ id: 'w', type: 'drrt', lane: 0, opt: {}, ...at }] }));
  const d = await p.open('a'),
    type = (id: string, text: string) => {
      for (let i = 1; i <= text.length; i++) {
        p.E(id).value = text.slice(0, i);
        p.E(id).oninput({ target: p.E(id) });
      }
      p.E(id).onchange({ target: p.E(id) });
    };
  p.E('e-rh').value = '3';
  type('e-rw', '16'); // (16:3 for a moment)
  assert.ok(d.widgets[0].h < 250);
  type('e-rh', '10');
  assert.deepEqual([d.ratioW, d.ratioH], [16, 10]);
  assert.deepEqual([d.widgets[0].y, d.widgets[0].h], [300, 250]);
  // a widget that was changed on the low page stays as it was made there
  type('e-rh', '3');
  d.widgets[0].h = 50;
  type('e-rh', '10');
  assert.equal(d.widgets[0].h, 50);
});

test('91: a save that fails says why, and the work stays unsaved', async () => {
  const p = page();
  await p.list();
  p.store.layouts.push(layout());
  const d = await p.open('a');
  d.note = 'x';
  p.run('state.editing.dirty=true');
  p.fail = 'disk full';
  assert.equal(await p.run('editorSave()'), false);
  assert.equal(p.E('e-msg').textContent, 'Could not save: disk full');
  assert.equal(p.run('state.editing.dirty'), true);
  p.fail = '';
  assert.equal(await p.run('editorSave()'), true, 'and it can be tried again');

  p.run("state.editing=null; wbEd={id:null,draft:{...wbNew(),name:'Line'},dirty:true}");
  p.run("renderWidgetBuilder(document.getElementById('setupbox'))");
  p.fail = 'disk full';
  await p.E('wb-save').onclick();
  assert.equal(p.run('wbEd.id'), null);
  assert.equal(p.E('wb-msg').textContent, 'Could not save: disk full');

  p.run("imgEd={id:null,draft:{name:'Faces',kind:'avatars',images:{}},dirty:true}");
  p.run("renderImageSetEditor(document.getElementById('setupbox'))");
  await p.E('is-save').onclick();
  assert.equal(p.E('is-msg').textContent, 'Could not save: disk full');
});

test('46: a canvas widget that was made simple is saved as a simple widget', async () => {
  const p = page();
  await p.list();
  const simple = { name: 'Line', type: 'textlane', text: 'ET {et}', w: 300, h: 60, textSize: 30 };
  p.store.customwidgets.push({ ...copy(WL.toCanvas(simple)), id: 'c' });
  p.run(`wbEd={id:'c',draft:WidgetLinks.toSimple(${JSON.stringify(p.store.customwidgets[0])}),dirty:true}; wbEd.draft.text='NEW {rt}'`);
  p.run("renderWidgetBuilder(document.getElementById('setupbox'))");
  await p.E('wb-save').onclick();
  const g = p.run(`wbToWidget(${JSON.stringify(p.store.customwidgets[0])},0)`);
  assert.deepEqual(copy(g.opt), { text: 'NEW {rt}' });
});

test('48: a copy in a layout follows a saved widget that changed kind', () => {
  const toWidget = (r: Any, lane: number) => ({
    ...W.newWidget(r.type, lane, 20, 20),
    opt: r.text ? { text: r.text } : { image: r.image }
  });
  const mine = { id: 'w', type: 'textlane', lane: 1, follow: 'leader', x: 5, y: 6, w: 70, h: 80, opt: { text: '{name}' }, src: 's' };
  const to = (r: object) => WL.updateCopies([mine], { id: 's', name: 'X', ...r }, toWidget, null).widgets[0];
  const race = to({ type: 'textrace', text: '{round}' });
  assert.deepEqual([race.type, race.lane, 'follow' in race, race.opt.text, race.x], ['textrace', null, false, '{round}', 5]);
  const pic = to({ type: 'imagelane', image: 'data:x' });
  assert.deepEqual([pic.type, pic.lane, pic.follow], ['imagelane', 1, 'leader']);
  const back = WL.updateCopies([race], { id: 's', name: 'X', type: 'textlane', text: '{et}' }, toWidget, null).widgets[0];
  assert.deepEqual([back.type, back.lane], ['textlane', 0]);
});

test('49: a Drag widget offers only the text settings that do something', () => {
  const g = globalThis as Any;
  g.Frame = Frame;
  g.Widgets = W;
  for (const [k, f] of Object.entries({
    WidgetThemes: 'widgetthemes',
    WidgetDesign: 'widgetdesign',
    WidgetFonts: 'widgetfonts',
    WidgetSettings: 'widgetsettings'
  }))
    g[k] = require('../renderer/' + f + '.js');
  const P = require('../renderer/widgetpanel.js'),
    keys = 'title titleAlign showTitle italic align theme touches borrowed slant angle fx'.split(' '),
    pieces = { ...Object.fromEntries(keys.map(k => [k, `<i>${k}</i>`])), glow: {}, slanted: false };
  const text = (...types: string[]) =>
    P.shared(
      types.map(t => W.newWidget(t, 0, 0, 0)),
      layout(),
      pieces
    ).text.subs;
  const own = text('drrt', 'dret');
  assert.deepEqual(
    own.map((s: Any) => s.name),
    ['Title']
  );
  assert.equal(own[0].main, '<i>showTitle</i><i>title</i>');
  assert.equal(own[0].more, '');
  assert.deepEqual(
    text('drrt', 'name').map((s: Any) => s.name),
    ['Title', 'Size', 'Font and colour'],
    'they count for the other widget of the selection'
  );
});

test('51: a rule below zero matches the minus sign of a red light and a breakout', () => {
  const rule = (op: string, value: string) => ({ var: 'rt', op, value, image: 'x' });
  const red = { rt: '\u22120.008' };
  assert.equal(W.ruleHolds(rule('<', '0'), red), true);
  assert.equal(W.ruleHolds(rule('=', '-0.008'), red), true);
  assert.equal(W.ruleHolds(rule('!=', '-0.008'), red), false);
  assert.equal(W.ruleHolds(rule('<', '\u22120.005'), red), true);
  assert.equal(W.ruleHolds(rule('<', '0'), { rt: '0.043' }), false);
  assert.equal(W.ruleHolds(rule('<', '0'), { rt: '\u2013' }), false, 'no time yet');
  const f = Sample.frame('red');
  assert.equal(W.ruleHolds(rule('<', '0'), F.laneVars(f, 'L', f.at)), true);
});

test('92: Duplicate on a widget of the right lane makes one for the left lane', () => {
  const pair = [W.newWidget('drrt', 0, 0, 0), W.newWidget('drrt', 1, 500, 0)];
  assert.deepEqual(
    W.duplicateWidgets(pair, null, 1000, 562).map((w: Any) => w.lane),
    [1, 0]
  );
});

test('93: a saved widget is added inside the page, on a free place of its own size when there is one', async () => {
  const p = page();
  await p.list();
  p.store.customwidgets.push({ id: 'wide', name: 'Wide', type: 'textlane', text: 'x', w: 900, h: 200 });
  p.store.layouts.push(layout({ widgets: [{ id: 'w', type: 'drrt', lane: 0, opt: {}, x: 0, y: 0, w: 700, h: 300 }] }));
  await p.open('a');
  p.run(`state.editing.customWidgets=${JSON.stringify(p.store.customwidgets)}; editorAddCustom('wide')`);
  const g = p.run('state.editing.sel[0]');
  assert.deepEqual([g.w, g.h], [900, 200]);
  assert.ok(g.x >= 0 && g.x + g.w <= 1000 && g.y >= 300 && g.y + g.h <= 563, JSON.stringify(g));

  const to = (r: object) => WL.addTo([], r, (x: Any) => ({ ...x, opt: {} }), { width: 1000, height: 562 })[0];
  const full = to({ type: 'textrace', w: 1000, h: 562 });
  assert.deepEqual([full.x, full.y, full.w, full.h], [0, 0, 1000, 562]);
  assert.deepEqual([to({ type: 'textrace', w: 300, h: 60 }).x, to({ type: 'textrace', w: 300, h: 60 }).y], [20, 20]);
});

const shared = (f: Any) => F.shared(f, { nowUs: f.at, layout: { widgets: [] }, pics: {} });
const draw = (type: string, opt: object, f: Any, lane: number | null = null) =>
  DW.content({ ...W.newWidget(type, lane, 0, 0), opt }, shared(f)).html as string;

test('94: names in a custom text widget are text, once made safe', () => {
  const f = copy(Sample.frame('finish'));
  f.lane.L.name = '<b style=font-size:90px>Bob</b> & "Co"';
  f.event.name = 'A & B <img src=x>';
  const show = (type: string, text: string, lane: number | null) =>
    T.content({ ...W.newWidget(type, lane, 0, 0), opt: { text } }, shared(f)).html;
  assert.equal(show('textlane', '{name} <i>', 0), '&lt;b style=font-size:90px&gt;Bob&lt;/b&gt; &amp; &quot;Co&quot; &lt;i&gt;');
  assert.equal(show('textrace', '{event}', null), 'A &amp; B &lt;img src=x&gt;');
  const composition = { version: 1, root: { id: 'c', kind: 'free', frame: { x: 0, y: 0, w: 100, h: 100 }, children: [] as object[] } };
  composition.root.children.push({ id: 't', kind: 'text', text: '{event}', frame: { x: 0, y: 0, w: 100, h: 100 } });
  const canvas = T.content({ ...W.newWidget('textrace', null, 0, 0), opt: { composition } }, shared(f)).html;
  assert.ok(canvas.includes('A &amp; B &lt;img src=x&gt;') && !canvas.includes('&amp;amp;'));
  assert.equal(W.ruleHolds({ var: 'team', op: '=', value: 'A & B' }, { team: 'A & B' }), true);
});

// ---- the tree ----
const ambers = (html: string) => html.split('#ffb000').length - 1;
/** the sample race with its tree running, `ms` after the start of it */
const treeAt = (ms: number, tree = 'full') => Sample.play({ moment: 'tree', t: ms, tree });

test("95: the tree of the screens runs with the board's own tree", () => {
  const p = treeAt(100),
    late = 80000;
  for (const l of ['L', 'R']) p.ses.treeGreen(l, p.ses.run.result().lanes[l].green + late);
  const f = F.make(p.ses, Sample.ctx(p.now)),
    start = f.tree.startAt,
    sch = f.tree.schedule.L;
  assert.equal(F.at(f, start + sch.green + 30000).lane.L.bulbs.green, false, 'the lamp at the strip is not green yet');
  assert.equal(F.at(f, start + sch.green + late).lane.L.bulbs.green, true);
  assert.deepEqual(copy(f), f, 'it can be sent to the other screens');
  // the ambers that stay lit follow the same clock
  const just = { ...f, at: start + sch.green + 30000 },
    done = { ...f, at: start + sch.green + late };
  assert.ok(ambers(draw('drtree', { ambers: 'stay' }, just)) > ambers(draw('drtree', { ambers: 'stay' }, done)));
  // without a green of the board: on the schedule
  const g = treeAt(100).frame;
  assert.equal(F.at(g, g.tree.startAt + g.tree.schedule.L.green).lane.L.bulbs.green, true);
});

test('97: an aborted tree has no amber lit, whatever the setting', () => {
  const p = treeAt(700);
  p.ses.abort(p.now);
  const f = F.make(p.ses, Sample.ctx(p.now)),
    off = draw('drtree', {}, f);
  assert.equal(f.state, 'aborted');
  for (const a of ['stay', 'out']) assert.equal(draw('drtree', { ambers: a }, f), off, a);
});

test('97: after a red light the other lane keeps its own ambers', () => {
  const f = copy(treeAt(700).frame);
  f.state = 'red';
  f.lane.L.red = true;
  assert.ok(ambers(draw('drtree', { ambers: 'stay' }, f)) > ambers(draw('drtree', { ambers: 'out' }, f)));
});

test('100: a Pro tree drawn as a Full one lights all three ambers', () => {
  const f = treeAt(100, 'pro').frame;
  assert.equal(draw('drtree', { tree: 'full', ambers: 'out' }, f), draw('drtree', { tree: 'full' }, f));
});

test('98: the run feed names no winner when nobody won', () => {
  const p = Sample.play({ moment: 'finish' });
  const run = copy(p.ses.state.runs[0]);
  Object.assign(run, { winner: null, reason: 'dq', rerun: false, pairId: 'r1s1' });
  p.ses.state.runs.unshift(run);
  const f = F.make(p.ses, Sample.ctx(p.now)),
    html = draw('drfeed', { rows: 1 }, f);
  assert.equal(f.feed[0].noWinner, true);
  assert.ok(html.includes('No winner') && !html.includes(' beat ') && !html.includes('Disqualified'), html);
  assert.ok(html.includes(` and ${f.feed[0].lose}`));
});

/** the sample race with many passes of the racer in the left lane */
function longNight(n: number) {
  const p = Sample.play({ moment: 'finish' }),
    id = p.ses.plan.lanes.L,
    one = p.ses.state.passes.find((x: Any) => x.entryId === id);
  p.ses.state.passes = Array.from({ length: n }, (_, i) => ({ ...copy(one), rtUs: 50000 + i, runId: 'x' + i }));
  return p;
}
test('99, 101: the Pass Chart gets 24 passes, and the average says how many reactions it is made of', () => {
  const p = longNight(26);
  p.ses.state.passes[3].result = 'rerun';
  p.ses.state.passes[4].rtUs = -8000;
  const f = F.make(p.ses, Sample.ctx(p.now));
  assert.equal(f.lane.L.hist.length, 24);
  assert.equal(draw('drchart', { rows: 20 }, f).split('<circle').length - 1 >= 20, true);
  assert.equal(draw('drhist', { rows: 24 }, f, 0).split('<tr').length - 2, 12, 'the pass list keeps its own most');
  assert.equal(f.lane.L.stats.passes, 26);
  assert.ok(draw('drrt', { show: 'avg' }, f, 0).includes('average of 24 passes'));
  const one = longNight(2);
  one.ses.state.passes[0].rtUs = -1;
  assert.ok(draw('drrt', { show: 'avg' }, F.make(one.ses, Sample.ctx(one.now)), 0).includes('average of 1 pass<'));
});

test('102: Qualifying Order keeps the racers on the strip in view while they qualify', () => {
  const f = copy(Sample.frame('finish')),
    rows = f.qual.rows;
  f.round.step = 'qualifying';
  f.lane.L.entryId = rows[7].id;
  f.lane.R.entryId = rows[2].id;
  const names = (g: Any) => [...draw('drqual', { rows: 3 }, g).matchAll(/qn">([^<]+)<\/td>/g)].map(m => m[1]);
  assert.deepEqual(
    names(f),
    [rows[0].name, rows[2].name, rows[7].name],
    'in their order, and not at the cost of the other racer on the strip'
  );
  f.round.step = 'ladder';
  assert.deepEqual(
    names(f),
    rows.slice(0, 3).map((r: Any) => r.name)
  );
});

test('12: after an abort the lanes show the dial-in the pair will run on', () => {
  const p = Sample.play({ moment: 'tree', kind: 'bracket' }),
    id = p.ses.plan.lanes.L;
  p.ses.abort(p.now);
  p.ses.setDial(id, 1234000);
  const f = F.make(p.ses, Sample.ctx(p.now));
  assert.equal(f.state, 'aborted');
  assert.equal(f.lane.L.entryId, id);
  assert.equal(f.lane.L.dialUs, 1234000);
});
