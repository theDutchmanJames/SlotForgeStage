'use strict';
// The review of December 2026: Home, the event pages, the setup guide, the Record Book, Statistics, the rule profile editor and the Database lists.
// The page scripts run in a small stand-in page that reads the html they write (its elements, attributes and handlers), so a click or a typed value goes
// through the app's own code.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const schema = require('../main/schema.js'),
  { order } = require('./renderer-scripts.cjs');
const R = path.join(__dirname, '..', 'renderer') + path.sep;
type Any = any; // any: values of the page's own context, read as the page has them
const tick = (ms = 0) => new Promise(r => setTimeout(r, ms));

// ---- the small page ----
const VOID = new Set(['input', 'img', 'br', 'hr', 'path', 'circle', 'rect', 'line', 'use', 'source', 'meta', 'link']);
const plain = (t: string) =>
  t
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const camel = (k: string) => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
class El {
  [key: string]: Any;
  constructor(tag: string) {
    Object.assign(this, { tag, kids: [], up: null, attrs: {}, root: false, on: {}, style: { setProperty() {} } });
    const key = (k: string | symbol) => 'data-' + camel(String(k));
    this.dataset = new Proxy({} as Record<string, string>, {
      get: (_t, k) => this.attrs[key(k)],
      set: (_t, k, v) => ((this.attrs[key(k)] = String(v)), true),
      has: (_t, k) => key(k) in this.attrs,
      deleteProperty: (_t, k) => delete this.attrs[key(k)]
    });
    const words = () =>
      String(this.attrs.class || '')
        .split(/\s+/)
        .filter(Boolean);
    this.classList = {
      add: (...c: string[]) => (this.attrs.class = [...new Set([...words(), ...c])].join(' ')),
      remove: (...c: string[]) =>
        (this.attrs.class = words()
          .filter(x => !c.includes(x))
          .join(' ')),
      contains: (c: string) => words().includes(c),
      toggle: (c: string, f?: boolean) => this.classList[(f ?? !words().includes(c)) ? 'add' : 'remove'](c)
    };
  }
  flag(k: string, v: unknown) {
    if (v) this.attrs[k] = '';
    else delete this.attrs[k];
  }
  get tagName() {
    return this.tag.toUpperCase();
  }
  get id() {
    return this.attrs.id || '';
  }
  set id(v) {
    this.attrs.id = v;
  }
  get className() {
    return this.attrs.class || '';
  }
  set className(v) {
    this.attrs.class = v;
  }
  get type() {
    return this.attrs.type || '';
  }
  get src() {
    return this.attrs.src || '';
  }
  set src(v) {
    this.attrs.src = v;
  }
  get disabled() {
    return 'disabled' in this.attrs;
  }
  set disabled(v) {
    this.flag('disabled', v);
  }
  get hidden() {
    return 'hidden' in this.attrs;
  }
  set hidden(v) {
    this.flag('hidden', v);
  }
  get checked() {
    return 'checked' in this.attrs;
  }
  set checked(v) {
    this.flag('checked', v);
  }
  get value(): string {
    if (this.typed !== undefined) return this.typed;
    if (this.tag !== 'select') return this.attrs.value ?? (this.tag === 'textarea' ? this.textContent : '');
    const all = this.querySelectorAll('option'),
      o = all.find((x: El) => 'selected' in x.attrs) || all[0];
    return o ? (o.attrs.value ?? o.textContent) : '';
  }
  set value(v) {
    this.typed = String(v);
  }
  get textContent(): string {
    return this.kids.map((k: El | string) => (typeof k === 'string' ? k : k.textContent)).join('');
  }
  set textContent(v) {
    this.empty();
    this.kids = [String(v)];
  }
  empty() {
    this.kids.forEach((k: El | string) => {
      if (typeof k !== 'string') k.up = null;
    });
    this.kids = [];
  }
  get innerHTML(): string {
    return this.html ?? '';
  }
  set innerHTML(v) {
    this.html = String(v);
    this.empty();
    this.read(this.html);
  }
  replaceWith(x: El) {
    const at = this.up ? this.up.kids.indexOf(this) : -1;
    if (at >= 0) this.up.kids[at] = Object.assign(x, { up: this.up });
    this.up = null;
  }
  insertAdjacentHTML(_where: string, v: string) {
    this.read(v);
  }
  read(html: string) {
    let at: Any = this,
      last = 0;
    const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
    for (let m = re.exec(html); m; m = re.exec(html)) {
      if (m.index > last) at.kids.push(plain(html.slice(last, m.index)));
      last = re.lastIndex;
      if (!m[2]) continue;
      const tag = m[2].toLowerCase();
      if (m[1]) {
        for (let e = at; e && e !== this; e = e.up)
          if (e.tag === tag) {
            at = e.up;
            break;
          }
        continue;
      }
      const el = new El(tag);
      for (const a of m[3].matchAll(/([^\s=>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g))
        el.attrs[a[1]] = plain(a[2] ?? a[3] ?? a[4] ?? '');
      el.up = at;
      at.kids.push(el);
      if (!VOID.has(tag) && !m[3].trim().endsWith('/')) at = el;
    }
    if (last < html.length) at.kids.push(plain(html.slice(last)));
  }
  get parentElement() {
    return this.up;
  }
  get isConnected() {
    let e: Any = this;
    while (e.up) e = e.up;
    return !!e.root;
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = String(v);
  }
  hasAttribute(k: string) {
    return k in this.attrs;
  }
  removeAttribute(k: string) {
    delete this.attrs[k];
  }
  appendChild(k: El) {
    k.up = this;
    this.kids.push(k);
    return k;
  }
  append(...k: (El | string)[]) {
    k.forEach(x => (typeof x === 'string' ? this.kids.push(x) : this.appendChild(x)));
  }
  remove() {
    if (this.up) this.up.kids = this.up.kids.filter((x: unknown) => x !== this);
    this.up = null;
  }
  contains(k: El | null) {
    for (let e: Any = k; e; e = e.up) if (e === this) return true;
    return false;
  }
  one(s: string) {
    const m = /^([a-z][\w-]*)?((?:#[\w-]+|\.[\w-]+|\[[^\]]+\])*)$/i.exec(s);
    if (!m || (m[1] && m[1].toLowerCase() !== this.tag)) return false;
    return [...m[2].matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="?([^"\]]*)"?)?\]/g)].every(p =>
      p[1]
        ? this.id === p[1]
        : p[2]
          ? this.classList.contains(p[2])
          : p[3] in this.attrs && (p[4] === undefined || this.attrs[p[3]] === p[4])
    );
  }
  matches(sel: string) {
    return sel.split(',').some(s => {
      const parts = s.trim().split(/\s+/);
      if (!this.one(parts.pop()!)) return false;
      let e = this.up;
      for (let p = parts.pop(); p; p = parts.pop()) {
        while (e && !e.one(p)) e = e.up;
        if (!e) return false;
        e = e.up;
      }
      return true;
    });
  }
  closest(sel: string) {
    for (let e: Any = this; e; e = e.up) if (e.matches(sel)) return e;
    return null;
  }
  querySelectorAll(sel: string): El[] {
    const out: El[] = [],
      walk = (e: El) =>
        e.kids.forEach((k: El | string) => {
          if (typeof k !== 'string') {
            if (k.matches(sel)) out.push(k);
            walk(k);
          }
        });
    walk(this);
    return out;
  }
  querySelector(sel: string) {
    return this.querySelectorAll(sel)[0] || null;
  }
  addEventListener(t: string, f: unknown) {
    (this.on[t] ||= []).push(f);
  }
  removeEventListener() {}
  fire(t: string, ev: object = {}) {
    (this.on[t] || []).forEach((f: Any) => f({ target: this, preventDefault() {}, ...ev }));
  }
  focus() {}
  scrollIntoView() {}
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 100, height: 100 };
  }
}

function page(store: Record<string, Any[]>, more: Record<string, Any> = {}) {
  const body = new El('body');
  body.root = true;
  body.innerHTML = '<div id="view"></div><dialog id="dlg"></dialog>';
  const asked: Any[][] = [];
  const document = {
    body,
    head: new El('head'),
    documentElement: new El('html'),
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
    createElement: (t: string) => new El(t),
    getElementById: (id: string) => body.querySelector('#' + id),
    querySelector: (s: string) => (s.startsWith('link[') ? {} : body.querySelector(s)),
    querySelectorAll: (s: string) => body.querySelectorAll(s)
  };
  let epoch = 0;
  const api: Record<string, Any> = {
    list: async (e: string, o: unknown) => (asked.push(['list', e, o]), structuredClone(store[e] || [])),
    getRecord: async (e: string, id: string) => structuredClone((store[e] || []).find(x => x.id === id) || null),
    dragPasses: async (q: unknown) => (asked.push(['passes', q]), structuredClone(store.passes || [])),
    writeEpoch: () => epoch,
    customFields: async () => [],
    linkedLaps: async () => 0,
    setSettings: async (p: object) => (asked.push(['settings', p]), epoch++, { ...ctx.state.settings, ...p }),
    getResume: async () => null,
    clearResume: async () => void asked.push(['clearResume']),
    add: async (e: string, x: object) => ({ ...x, id: (asked.push(['add', e, x]), 'new' + asked.length) }),
    ...more
  };
  const ctx: Any = vm.createContext({
    document,
    api,
    console,
    Intl,
    URL,
    structuredClone,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    performance,
    Image: function () {},
    confirm: () => true,
    alert() {},
    view: body.querySelector('#view')
  });
  ctx.window = ctx;
  ctx.addEventListener = () => {};
  ctx.removeEventListener = () => {};
  ctx.IntersectionObserver = class {
    f: Any;
    constructor(f: Any) {
      this.f = f;
    }
    observe(target: El) {
      this.f([{ isIntersecting: true, target }]);
    }
    unobserve() {}
    disconnect() {}
  };
  ctx.state = { tab: 'home', settings: { theme: 'dark', setupGuide: 'done' }, schema, refs: {}, custom: {} };
  const files = [...order.slice(order.indexOf('quiet.js'), order.indexOf('database.js') + 1), 'cataloguethumbnails.js', 'stagelink.js'];
  for (const f of files) vm.runInContext(fs.readFileSync(R + f, 'utf8'), ctx, { filename: f });
  Object.assign(ctx, {
    esc: (x: unknown) =>
      String(x ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/"/g, '&quot;'),
    titleOf: (e: string, x: Any) =>
      schema[e].title
        .map((k: string) => x[k])
        .filter(Boolean)
        .join(' ') || '(unnamed)',
    timingReady: async () => true,
    raceKept: () => null,
    homeHeaderHtml: () => '',
    welcomeOf: () => 'Hello',
    render: async () => {},
    Devices: { notice: () => '', chosen: (s: Any) => s.timingHw || 'virtual', get: () => ({ name: 'x', caps: {} }), ready: () => true }
  });
  return { ctx, body, api, asked, run: (s: string) => vm.runInContext(s, ctx), $: (s: string): Any => body.querySelector(s) };
}
type Page = ReturnType<typeof page>;
let n = 0;
const pass = (o: object): Any => ({
  id: 'p' + ++n,
  runId: 'r' + n,
  sessionId: 's1',
  eventId: 'e1',
  laneId: 'L',
  lane: 1,
  driverId: 'a',
  carId: 'c1',
  classId: 'k',
  trackId: 't',
  etUs: 1100000,
  rtUs: 50000,
  speedMmps: 17000,
  fouls: [],
  date: `2026-12-22T20:00:${String(n % 60).padStart(2, '0')}.000Z`,
  ...o
});
const base = (o: Record<string, Any[]> = {}): Record<string, Any[]> => ({
  tracks: [{ id: 't', name: 'Clubhouse', scale: '1:24', lanes: '2', timedFt: '660' }],
  drivers: [
    { id: 'a', name: 'Anna' },
    { id: 'b', name: 'Bob' }
  ],
  slotcars: [
    { id: 'c1', model: 'Camaro', raceClass: 'k', dialIn: 1.1 },
    { id: 'c2', model: 'Vega', raceClass: 'k', dialIn: 1.2 }
  ],
  raceclasses: [{ id: 'k', name: 'Pro', indexEt: 1.1 }],
  racesetups: [{ id: 'r', name: 'Friday', sessionType: 'match', track: 't' }],
  ...o
});
const lined = (p: Page) =>
  Object.assign(p.ctx.state.settings, {
    lastSetupId: 'r',
    assignments: {
      r: [
        { driverId: 'a', carId: 'c1' },
        { driverId: 'b', carId: 'c2' }
      ]
    }
  });
const press = (_p: Page, box: El, sel: string) => {
  const target = box.querySelector(sel);
  assert.ok(target, sel + ' is on the page');
  return box.onclick({ target, stopPropagation() {}, preventDefault() {} });
};
const night = {
  id: 'e',
  name: 'Night',
  setupId: 'r',
  entries: [
    { id: '1', driverId: 'a', carId: 'c1', checkedIn: true },
    { id: '2', driverId: 'b', carId: 'c2', checkedIn: true }
  ]
};

// ---- 3 / 13 / 62 ----
test('Home and the setup words say what the breakout of the race really is', async () => {
  const said: Record<string, string> = {};
  for (const kind of ['index', 'bracket'])
    for (const own of [null, false, true]) {
      const p = page(
        base({
          racesetups: [{ id: 'r', name: 'x', sessionType: kind, track: 't', ruleProfile: own === null ? '' : 'q' }],
          dragprofiles: [{ id: 'q', name: 'Mine', breakout: own === true }]
        })
      );
      lined(p);
      await p.run('DragHome.render()');
      said[kind + own] = p.$('#view').textContent.replace(/Mine|Standard/g, '');
    }
  for (const kind of ['index', 'bracket']) {
    assert.equal(said[kind + 'null'], said[kind + 'true'], kind + ': no profile is a counted breakout');
    assert.notEqual(said[kind + 'false'], said[kind + 'true'], kind + ': a profile with breakout off is respected');
  }
  const W = require('../renderer/setupwords.js');
  for (const sessionType of ['index', 'bracket']) {
    assert.match(W.describe({ sessionType }, {}).wins, /is a breakout/);
    assert.doesNotMatch(W.describe({ sessionType }, { profile: 'Mine', breakout: false }).wins, /breakout/);
  }
});

// ---- 63 ----
test('0 qualifying sessions: an index race and a program go straight on', () => {
  const D = require('../renderer/dragdata.js'),
    W = require('../renderer/setupwords.js');
  const steps = (s: object) => D.setupOpts({ qualifySessions: 0, ...s }).programSteps;
  assert.deepEqual(steps({ sessionType: 'index' }), ['index']);
  assert.deepEqual(steps({ sessionType: 'program' }), ['testTune', 'ladder']);
  assert.deepEqual(steps({ sessionType: 'program', programSteps: ['qualifying', 'bracket'] }), ['bracket']);
  assert.deepEqual(steps({ sessionType: 'program', programSteps: ['qualifying'] }), ['qualifying'], 'all there is');
  assert.doesNotMatch(W.describe({ sessionType: 'program', qualifySessions: 0 }, {}).ends, /qualifying/);
});

// ---- 4 / 11 ----
test('a race that was interrupted: every start asks before it is written over', async () => {
  const kept = { name: 'Club Night', trackName: 'Clubhouse', race: { setup: { id: 'old' }, track: {}, rows: [] } };
  const starts: [string, (p: Page) => Promise<unknown>][] = [
    [
      'Home',
      async p => {
        lined(p);
        await p.run('DragHome.render()');
        return press(p, p.$('#view'), '[data-h-start]');
      }
    ],
    [
      'an event',
      async p => {
        p.ctx.ev = night;
        return p.run('DragUI.read().then(d => EventPages.start(d, ev))');
      }
    ],
    [
      'the setup guide',
      async p => {
        p.ctx.state.settings.setupGuide = { step: 7, trackId: 't', driverIds: ['a', 'b'], carIds: ['c1', 'c2'], v: 2 };
        p.ctx.lists = { tracks: base().tracks, drivers: base().drivers, cars: base().slotcars };
        await p.run('SetupWizard.render(view, lists)');
        return press(p, p.$('#view'), '[data-wz="next"]');
      }
    ]
  ];
  // the app cannot tell if a race is waiting: starting would write over it, so it asks
  for (const [who, start] of starts)
    for (const go of [false, true]) {
      const p = page(base(), {
        getResume: async () => {
          throw new Error('disk');
        }
      });
      p.ctx.Dialog.confirm = async (_t: string, o: Any) => (assert.ok(o.danger, who), go);
      await start(p);
      assert.equal(!!p.ctx.state.race, go, who + ': the answer decides');
    }
  for (const [who, start] of starts)
    for (const answer of ['back', null, 'drop', 'not sure']) {
      const p = page(base(), { getResume: async () => kept });
      const said: string[] = [];
      p.ctx.Dialog.choose = async () => (said.push('choose'), answer === 'not sure' ? 'drop' : answer);
      p.ctx.Dialog.confirm = async (_t: string, o: Any) => (said.push(o.danger ? 'danger' : 'confirm'), answer !== 'not sure');
      await start(p);
      const cleared = p.asked.some(x => x[0] === 'clearResume'),
        race = p.ctx.state.race;
      assert.equal(said[0], 'choose', who + ' asks');
      if (answer === 'back') assert.ok(race.resume === kept && !cleared, who + ': the old race opens');
      else if (answer === 'drop') assert.ok(cleared && said[1] === 'danger' && race && race.resume !== kept, who + ': deleted and started');
      else assert.ok(!race && !cleared, who + ': nothing happens');
    }
  const p = page(base());
  p.ctx.Dialog.choose = () => assert.fail('no question without an interrupted race');
  await starts[0][1](p);
  assert.ok(p.ctx.state.race);
});

// ---- 8 / 52 ----
test('Home reads the lists without pictures and every pass, and brings in the pictures it shows', async () => {
  const p = page(base(), {
    catalogue: async () => ({ items: [], revision: 'v1', next: null }),
    cataloguePicture: async (e: string, id: string) => (e === 'drivers' && id === 'a' ? 'data:image/png;base64,AAAA' : null)
  });
  lined(p);
  await p.run('DragHome.render()');
  assert.ok(p.asked.filter(x => x[0] === 'list').every(x => x[2]?.light === true));
  assert.equal(p.asked.find(x => x[0] === 'passes')![1].all, true);
  await tick(5);
  assert.ok(p.body.querySelectorAll('img').some(x => x.src === 'data:image/png;base64,AAAA'));
});
test('a list of cars that cannot be read is an error on Home, not an empty garage', async () => {
  let broken = true;
  const store = base(),
    p = page(store, {
      list: async (e: string) => {
        if (broken && e === 'slotcars') throw Error('This collection is too large.');
        return store[e] || [];
      }
    });
  lined(p);
  await p.run('DragHome.render()');
  assert.match(p.$('[role="alert"]').textContent, /could not be read/);
  assert.equal(p.$('[data-h-start]'), null);
  assert.ok(!p.asked.some(x => x[0] === 'settings'), 'the line-up is not rewritten');
  broken = false;
  await press(p, p.$('#view'), '[data-h-again]');
  await tick(5);
  assert.ok(p.$('[data-h-start]') && !p.$('[data-h-start]').disabled);
});

// ---- 32 / 34 ----
test('the setup guide: the chosen board keeps its pins, another board asks, a DragPro is not told that beams are missing', async () => {
  const p = page(base()),
    L = p.ctx.StageLink;
  p.ctx.TimingDesk = { boardNow: () => 'mega' };
  p.ctx.lists = { tracks: base().tracks, drivers: [], cars: [] };
  Object.assign(p.ctx.Devices, { get: () => ({ name: 'Board', caps: { beams: true }, sub: '', note: '' }), ready: () => false });
  const layout = L.layout('mega', { beams: ['prestage', 'stage', 'finish'] });
  Object.assign(p.ctx.state.settings, {
    timingHw: 'stage',
    setupGuide: { step: 4, trackId: 't', v: 2 },
    stageBoard: { type: 'mega', layout }
  });
  let questions = 0,
    yes = false;
  p.ctx.Dialog.confirm = async () => (questions++, yes);
  await p.run('SetupWizard.render(view, lists)');
  const saves = () => p.asked.filter(x => x[0] === 'settings' && 'stageBoard' in x[1]).length;
  await press(p, p.$('#view'), '[data-wz-board="mega"]');
  assert.deepEqual([saves(), questions], [0, 0]);
  await press(p, p.$('#view'), '[data-wz-board="uno"]');
  assert.deepEqual([saves(), questions], [0, 1]);
  yes = true;
  await press(p, p.$('#view'), '[data-wz-board="uno"]');
  assert.deepEqual([saves(), p.ctx.state.settings.stageBoard.type], [1, 'uno']);
  p.ctx.BeamCheck = { mount: () => ({ close() {}, done: () => false }) };
  for (const [hw, asks] of [
    ['stage', 1],
    ['dragpro', 0]
  ] as const) {
    questions = 0;
    Object.assign(p.ctx.state.settings, { timingHw: hw, setupGuide: { step: 5, trackId: 't', v: 2 } });
    await p.run('SetupWizard.render(view, lists)');
    await press(p, p.$('#view'), '[data-wz="next"]');
    assert.equal(questions, asks, hw);
  }
});

// ---- 53 ----
test('deleting a race class says which setups are for every class after it', () => {
  const S = require('../renderer/dragsystems.js');
  const d = {
    setups: [
      { name: 'Pro only', classes: ['k'] },
      { name: 'Two', classes: ['k', 'm'] },
      { name: 'All', classes: [] }
    ]
  };
  assert.deepEqual(S.onlyClass(d, 'k'), ['Pro only']);
});

// ---- 54 / 68 ----
test('Statistics of a car open on the strip it ran on, with the car in the list', async () => {
  const p = page(
    base({
      tracks: [
        { id: 't', name: 'Busy', scale: '1:24' },
        { id: 'u', name: 'Quiet', scale: '1:24' }
      ],
      passes: [pass({}), pass({}), pass({}), pass({ carId: 'c2', trackId: 'u', rtUs: -3000 })]
    })
  );
  await p.run("StatsPage.open('cars', 'c2')");
  await p.run('StatsPage.render(view)');
  assert.equal(p.$('select[data-sel="strip"]').value, 'u');
  assert.equal(p.$('select[data-sel="id"]').value, 'c2');
  // (a start inside the tolerance of the rules is not a red light)
  await press(p, p.$('#view'), '[data-tab2="passes"]');
  await tick(20);
  assert.match(p.$('#view').textContent, /0\.003/);
  assert.equal(p.$('#view').querySelectorAll('tr.click td.red').length, 0);
});
test('the time slip and the runs of an event mark a red light by the call, not by the figure', () => {
  const G = require('../renderer/dragui.js'),
    Ev = require('../renderer/eventpages.js');
  const d = { strips: base().tracks, racers: base().drivers, cars: base().slotcars, classes: [] };
  const row = (o: object) => {
    const L = pass(o);
    return {
      runId: L.runId,
      sessionId: 's1',
      phase: 'match',
      round: null,
      session: null,
      pairId: 'x',
      date: L.date,
      L,
      R: null,
      winner: 'L',
      reason: 'faster',
      trackId: 't'
    };
  };
  const inside = row({ rtUs: -3000 }),
    red = row({ rtUs: -9000, fouls: ['redLight'] });
  assert.doesNotMatch(G.slip(inside, d), /class="red"/);
  assert.match(G.slip(red, d), /class="red"/);
  assert.doesNotMatch(Ev.pairsList(d, { entries: [], passes: [] }, [inside]), /class="n red"/);
  assert.match(Ev.pairsList(d, { entries: [], passes: [] }, [red]), /class="n red"/);
});

// ---- 55 ----
test('the Record Book judges by the rules the event was raced with', () => {
  const Book = require('../renderer/recordpage.js');
  const d = {
    passes: [pass({ etUs: 1000000 }), pass({ etUs: 1030000 })],
    events: [{ id: 'e1', profileId: 'q', profile: { id: 'q', backupPct: 5 } }],
    profiles: [] as object[]
  };
  assert.equal(Book.books(d)[0].pct, 5);
  d.profiles = [{ id: 'q', backupPct: 2 }];
  assert.equal(Book.books(d)[0].pct, 5);
});

// ---- 56 ----
test('a Garage list counts, sorts and filters the whole library and shows it a page at a time', async () => {
  const cars = Array.from({ length: 130 }, (_x, i) => ({ id: 'c' + i, model: 'Car ' + String(i).padStart(3, '0') }));
  let changed = 1;
  const p = page(base({ slotcars: cars, passes: [pass({ carId: 'c120', etUs: 900000 }), pass({ carId: 'c3', etUs: 1000000 })] }), {
    catalogue: async (_e: string, o: Any) => {
      const at = o.cursor || 0;
      if (at && changed-- > 0) throw Error('The catalogue changed. Refresh the list before continuing.');
      return {
        items: cars.slice(at, at + o.limit).map(record => ({ record, hasPicture: false, galleryCount: 0 })),
        revision: 'v',
        next: at + o.limit < cars.length ? at + o.limit : null
      };
    }
  });
  p.run("CarMakers.load = async () => {}; garageView.sort.slotcars = 'best'");
  const box = p.$('#view'),
    shown = () => box.querySelectorAll('.gx-card').map((x: El) => x.dataset.view);
  await p.run("mountManager(view, 'slotcars')");
  assert.match(box.querySelector('.gx-top').textContent, /130/);
  assert.equal(shown().length, 48);
  assert.deepEqual(shown().slice(0, 2), ['c120', 'c3']);
  assert.match(box.querySelector('.catalogue-navigation').textContent, /Page 1 of 3/);
  for (const count of [48, 34]) {
    await press(p, box, '[data-catalogue-next]');
    assert.equal(shown().length, count);
  }
  assert.ok(box.querySelector('[data-catalogue-next]').disabled);
});

// ---- 103 / 117 ----
test('a weight typed with its unit is checked; more cars than a ladder holds only stop when nothing cuts them', () => {
  const Home = require('../renderer/draghome.js'),
    G = require('../renderer/dragui.js'),
    Ev = require('../renderer/eventpages.js'),
    P = require('../renderer/drag/profile.js');
  require('../renderer/dragcards.js'); // (a global of the page)
  assert.deepEqual(['92 g', '92', 92, '92,5 grams', 'heavy', '', null].map(G.gramsOf), [92, 92, 92, 92.5, null, null, null]);
  const many = Array.from({ length: 36 }, (_x, i) => i);
  const d = {
    strips: base().tracks,
    racers: many.map(i => ({ id: 'd' + i, name: 'D' + i })),
    cars: many.map(i => ({ id: 'c' + i, model: 'C' + i, raceClass: 'k', weight: '92 g' })),
    classes: [{ id: 'k', name: 'Pro', minWeight: 100 }],
    profiles: [],
    events: [],
    passes: [],
    tyresystems: [],
    trackweather: [],
    series: [],
    setups: [] as object[]
  };
  const rows = many.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));
  for (const [sessionType, qualifySessions, fieldSize, stop] of [
    ['ladder', 1, 16, false],
    ['ladder', 1, '', false],
    ['ladder', 0, 16, false],
    ['ladder', 0, '', true],
    ['bracket', 0, '', true],
    ['index', 1, '', false],
    ['index', 0, '', true]
  ] as const) {
    const setup = { id: 's', sessionType, qualifySessions, fieldSize, track: 't' },
      what = `${sessionType} ${qualifySessions} ${fieldSize}`;
    d.setups = [setup];
    const c = Home.check({ setup, strip: d.strips[0], rows, d, profile: P.clean({}), conditions: null });
    assert.equal(
      c.bad.some((x: { text: string }) => /32 cars/.test(x.text)),
      stop,
      'Home: ' + what
    );
    assert.match(JSON.stringify(c), /minimum weight/);
    const ev = { setupId: 's', program: [{ kind: sessionType }], entries: rows.map((r, i) => ({ id: 'x' + i, ...r, checkedIn: true })) };
    assert.equal(/32 cars/.test(Ev.missing(d, ev)), stop, 'event: ' + what);
  }
});

// ---- 104 ----
test('a race setup: a wrong number in a setting that is hidden is switched off, so it does not block Save', async () => {
  const p = page(base({ racesetups: [] }));
  p.ctx.state.refs = { tracks: base().tracks };
  p.run("openForm('racesetups', null, { sessionType: 'match' })");
  const best = p.$('#f-bestOf'),
    kind = p.$('#f-sessionType');
  assert.equal(best.disabled, false);
  best.value = '4';
  kind.value = 'bracket';
  await p.$('#dlg').onchange({ target: kind });
  assert.equal(best.disabled, true);
  kind.value = 'match';
  await p.$('#dlg').onchange({ target: kind });
  assert.deepEqual([best.disabled, best.value], [false, '4']);
});

// ---- 105 / 106 ----
test('the rule profile editor: a click after typing arrives, the search stays, an emptied box keeps its value', async () => {
  const p = page(base({ dragprofiles: [{ id: 'q', name: 'Mine', amberMs: 500, shotClockMs: 60000 }] }));
  await p.run('RuleProfiles.render(view)');
  press(p, p.$('#view'), '[data-rp-edit="q"]');
  const d = p.$('dialog.rp-dlg'),
    amber = d.querySelector('[data-rp-num="amberMs"]'),
    dial = d.querySelector('[data-rp-set="handicap"][data-val="dial"]'),
    search = d.querySelector('[data-rp-search]');
  assert.ok(amber && dial && search);
  search.value = 'amber';
  d.oninput({ target: search });
  const hidden = () => d.querySelectorAll('[data-rp-row]').filter((x: El) => x.hidden).length,
    was = hidden();
  assert.ok(was > 5);
  const words = d.querySelector('[data-rp-plain]').innerHTML;
  d.fire('pointerdown');
  amber.value = '0.7';
  d.onchange({ target: amber });
  assert.ok(dial.isConnected && amber.isConnected && search.isConnected, 'nothing under the mouse was replaced');
  assert.equal(d.querySelector('[data-rp-plain]').innerHTML, words, 'nor moved, until the button is up');
  d.fire('pointerup');
  await d.onclick({ target: dial });
  await tick(5);
  assert.equal(dial.getAttribute('aria-pressed'), 'true');
  assert.notEqual(d.querySelector('[data-rp-plain]').innerHTML, words);
  assert.deepEqual([search.value, hidden()], ['amber', was]);
  amber.value = '';
  d.onchange({ target: amber });
  assert.equal(Number(amber.value), 0.7);
});

// ---- 107 ----
test('App Settings: the overview reads the settings that are saved', () => {
  const O = require('../renderer/settingsoverview.js');
  assert.notEqual(JSON.stringify(O.tiles({ widgetLayers: false }, {})), JSON.stringify(O.tiles({}, {})));
});

// ---- 119 ----
test('a planned event counts passes on a tyre set only when it is on the car', async () => {
  const sets = [
      { id: 'x', compound: 'S' },
      { id: 'y', compound: 'H' }
    ],
    p = page(
      base({
        slotcars: [
          { id: 'c1', model: 'A', tyreSets: sets },
          { id: 'c2', model: 'B', tyreSets: [sets[0], { ...sets[1], mounted: '2026-12-01' }] }
        ]
      })
    );
  p.ctx.ev = night;
  await p.run('DragUI.read().then(d => EventPages.start(d, ev))');
  const all = JSON.stringify(p.ctx.state.race);
  assert.deepEqual(
    [...all.matchAll(/"tyreSetId":"(\w*)"/g)].map(x => x[1]),
    ['', 'y']
  );
});

test('the setup guide keeps the picture of a strip that is there already', async () => {
  const { withoutMedia } = require('../main/compatibility-read.js');
  const store = base();
  store.tracks[0].picture = 'data:image/jpeg;base64,' + 'A'.repeat(40);
  const sent: Any[] = [];
  const p = page(store, {
    list: async (e: string, o: Any) => (o?.light ? withoutMedia(store[e] || []) : store[e] || []),
    update: async (e: string, id: string, d: Any) => (sent.push([e, id, d]), d)
  });
  p.ctx.state.settings.setupGuide = { step: 1, trackId: 't', v: 2 };
  p.ctx.lists = await p.run('DragUI.read(true).then(d => ({ tracks: d.strips, drivers: d.racers, cars: d.cars }))');
  await p.run('SetupWizard.render(view, lists)');
  await press(p, p.$('#view'), '[data-wz="next"]');
  const up = sent.filter(x => x[0] === 'tracks');
  assert.equal(up.length, 1);
  assert.equal('picture' in up[0][2], false);
});

test('the car picker on Home shows a photo that was changed or taken away since', async () => {
  let pic: Any = 'data:image/png;base64,OLD0',
    epoch = 1;
  const p = page(base(), {
    writeEpoch: () => epoch,
    catalogue: async () => ({ items: [], revision: 'v' + epoch, next: null }),
    cataloguePicture: async (e: string, id: string) => (e === 'slotcars' && id === 'c1' ? pic : null)
  });
  lined(p);
  await p.run('DragHome.render()');
  const shown = async () => {
    await press(p, p.$('#view'), '[data-h-car="0"]');
    await tick(20);
    return p.body
      .querySelectorAll('dialog')
      .pop()!
      .querySelectorAll('img')
      .map((x: Any) => x.src);
  };
  await shown();
  assert.ok((await shown()).some((s: string) => s.endsWith('OLD0')));
  pic = 'data:image/png;base64,NEW0';
  epoch = 2;
  assert.ok((await shown()).some((s: string) => s.endsWith('NEW0')));
  pic = '';
  epoch = 3;
  const gone = await shown();
  assert.ok(
    !gone.some((s: string) => s.endsWith('NEW0')) && gone.some((s: string) => s.startsWith('data:image/svg+xml,')),
    'the drawn car'
  );
});
