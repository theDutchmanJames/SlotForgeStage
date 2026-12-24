// The speed unit of App Settings (finding 120 of the review of 0.10.0) on everything that shows or takes a speed: the race window, the race screen and
// its widgets, the time slips and their PDF, the result screens, the phones and the commentary. Stored speeds stay in mm per second.
const { test, afterEach } = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const R = path.join(__dirname, '..') + '/';
const U = require('../renderer/drag/units.js'),
  F = require('../renderer/dragframe.js'),
  SL = require('../renderer/dragslipui.js'),
  Result = require('../renderer/dragresult.js'),
  Phone = require('../renderer/dragphone.js'),
  Screen = require('../renderer/dragscreen.js'),
  Calls = require('../renderer/dragcalls.js'),
  Control = require('../renderer/dragcontrol.js'),
  W = require('../renderer/widgets.js'),
  DW = require('../renderer/dragwidgets.js'),
  Layouts = require('../renderer/draglayouts.js'),
  LiveShare = require('../renderer/liveshare.js'),
  Sample = require('../renderer/dragsample.js');
type Bag = any; // any: stand-ins of the page, and plain data read by key
const copy = (v: unknown) => JSON.parse(JSON.stringify(v ?? null));
const setting = (speedUnit?: string) => ((globalThis as Bag).state = { settings: speedUnit ? { speedUnit } : {} });

// the sample race with the left lane at 24.61 mph (39.61 km/h, scale 591 mph = 951 km/h)
const MMPS = U.mphToMmps(24.61);
function race(unit?: string) {
  const p = Sample.play({ moment: 'finish' });
  const f = copy(F.make(p.ses, { ...Sample.ctx(p.now), ...(unit ? { speedUnit: unit } : {}) }));
  for (const l of ['L', 'R']) {
    f.lane[l].mmps = MMPS;
    f.lane[l].hist.forEach((h: Bag) => (h.mmps = MMPS));
  }
  f.marks.topSpeed = { ...(f.marks.topSpeed || { label: 'Top speed', name: 'A', car: '', where: '' }), mmps: MMPS };
  f.qual = {
    session: 1,
    sessions: 2,
    field: 8,
    showBump: false,
    bump: null,
    need: null,
    rows: [
      { pos: 1, id: f.lane.L.entryId, name: 'A', car: 'Car', et: 1087400, rt: 43000, mmps: MMPS, passes: 1, inField: true, bump: false }
    ]
  };
  const b = Screen.bookOf(p.ses, {
    cars: [],
    classes: [],
    labels: { L: 'L', R: 'R' },
    club: '',
    recordUs: null,
    ...(unit ? { speedUnit: unit } : {})
  });
  const cur = SL.fromFrame(f);
  if (!b.slips.some((s: Bag) => s.runId === cur.runId)) b.slips.unshift(cur);
  b.slips.forEach((s: Bag) => ['L', 'R'].forEach(l => s.lanes[l] && (s.lanes[l].mmps = MMPS)));
  return { f, b: copy(b) };
}
const shared = (f: Bag) => F.shared(f, { nowUs: f.at, layout: { widgets: [] }, pics: {} });
const draw = (type: string, opt: object, f: Bag, lane: number | null = 0): string =>
  DW.content({ ...W.newWidget(type, lane, 0, 0), opt }, shared(f)).html;
const row = (id: string, pos: number, word: string) => ({
  pos,
  word,
  id,
  name: 'Racer ' + id,
  car: 'Car',
  seed: pos,
  lane: 'L',
  note: '',
  rt: 43000,
  et: 1087400,
  mmps: MMPS,
  record: false,
  etWord: 'Final ET'
});
// every page with a speed on it
function pages(f: Bag, b: Bag): Record<string, string> {
  const s = b.slips[0],
    rows = [row('a', 1, 'WIN'), row('b', 2, 'R-UP')];
  const out: Record<string, string> = {
    slip: SL.card(b, s),
    receipt80: SL.receipt(b, s, 80),
    receipt58: SL.receipt(b, s, 58),
    picture: SL.picture(b, s),
    pdf: SL.pdfDoc(b, [s], { head: 'Event report', report: { rows, qual: f.qual.rows, facts: Result.facts({ book: b }) } }),
    beside: Screen.slipCard(b, s),
    phoneBoard: Phone.html('board', { dyn: { drag: f, book: b }, now: 0, send() {} }),
    phoneSlips: Phone.html('slips', { dyn: { drag: f, book: { ...b, slips: [s] } }, now: 0, send() {} })
  };
  Phone.mem.run = s.runId;
  out.phoneSlip = Phone.html('slips', { dyn: { drag: f, book: b }, now: 0, send() {} });
  Phone.mem.run = '';
  const over = { ...f, state: 'done', ladder: null, event: { ...f.event, done: true } };
  for (const view of ['result', 'next', 'standings', 'over', 'wall'])
    out['result ' + view] = Result.html({
      frame: ['over', 'wall'].includes(view) ? over : { ...f, ladder: null, round: { ...f.round, step: 'qualifying' } },
      book: b,
      rows,
      view,
      runId: s.runId,
      over: ['over', 'wall'].includes(view)
    });
  return out;
}
const WIDGETS: [string, object, string][] = [
  ['drboard', {}, 'KM/H'],
  ['drrunbar', {}, 'KM/H'],
  ['drsplit', { split: 'speed' }, 'km/h'],
  ['drqual', {}, 'KM/H'],
  ['drhist', {}, 'KM/H'],
  ['drchart', { metric: 'mph' }, 'km/h'],
  ['drlow', { show: 'topSpeed' }, 'km/h'],
  ['drslip', {}, 'KM/H']
];
afterEach(() => setting());

test('120: slips, PDF, results and phones show the speed in the unit of the race computer, with the right label', () => {
  setting('mph'); // (the phone or second screen has another setting: the race computer decides)
  const { f, b } = race('kmh');
  assert.equal(f.speedUnit, 'kmh');
  assert.equal(b.speedUnit, 'kmh');
  for (const [k, html] of Object.entries(pages(f, b))) {
    assert.doesNotMatch(html, /mph\b|24\.61|\b591\b/i, k + ' has no mph left');
    if (k === 'phoneSlips') continue; // (the list of slips has times only)
    if (k !== 'result next') assert.match(html, /39\.61/, k);
    if (k !== 'result next') assert.match(html, /km\/h/i, k);
  }
  const p = pages(f, b);
  assert.match(p.slip, /<dt class="">km\/h<\/dt><dd class="">39\.61<small>scale 951 km\/h<\/small>/);
  assert.match(p.receipt58, /\nKM\/H +39\.61 +39\.61\n/);
  assert.match(p.pdf, /<th>km\/h<\/th>/);
  assert.match(p.pdf, /speeds in real km\/h\./);
  assert.match(p.beside, /39\.61 <small>km\/h<\/small>/);
  assert.match(p['result result'], /<dt>km\/h<\/dt><dd class=""><small>scale 951<\/small>39\.61/);
  assert.match(p['result over'], /km\/h · scale 951/);
  assert.match(p.phoneBoard, /<th>km\/h<\/th>/);
});

test('120: with mph every page reads as it did', () => {
  setting('kmh');
  const { f, b } = race('mph');
  const p = pages(f, b);
  for (const [k, html] of Object.entries(p)) assert.doesNotMatch(html, /km\/h/i, k);
  assert.match(p.slip, /<dt class="">MPH<\/dt><dd class="">24\.61<small>scale 591 mph<\/small>/);
  assert.match(p.receipt58, /\nMPH +24\.61 +24\.61\n/);
  assert.match(p.picture, /<span class="dpr-v">MPH<\/span>/);
  assert.match(p.pdf, /<th>MPH<\/th>/);
  assert.match(p.pdf, /Times in seconds, speeds in real mph\.</);
  assert.match(p.beside, /24\.61 <small>mph<\/small>/);
  assert.match(p['result result'], /<dt>MPH<\/dt><dd class=""><small>scale 591<\/small>24\.61/);
  assert.match(p['result over'], /mph · scale 591/);
  assert.match(p['result over'], /<small>MPH<\/small>24\.61/);
  assert.match(p['result wall'], /<span>MPH<\/span><strong>24\.61/);
  assert.match(p.phoneBoard, /<th>MPH<\/th>/);
  assert.match(p.phoneSlip, /MPH/);
});

test('120: a frame or a book without the unit takes the setting, and mph without one', () => {
  const { f, b } = race();
  assert.ok(!('speedUnit' in f) && !('speedUnit' in b));
  for (const [set, text] of [
    ['', '24.61'],
    ['mph', '24.61'],
    ['nonsense', '24.61'],
    ['kmh', '39.61']
  ]) {
    setting(set);
    assert.ok(SL.card(b, b.slips[0]).includes(text), `${set}: slip`);
    assert.ok(draw('drrunbar', {}, f).includes(text), `${set}: widget`);
  }
  // no speed is no figure, in both units
  assert.equal(F.speedText(null, 'kmh'), '–');
  assert.equal(F.scaleText(0, 24, 'kmh'), '–');
});

test('120: a widget without a choice follows the setting, an explicit choice stays', () => {
  const k = race('kmh').f,
    m = race('mph').f;
  for (const [type, opt, label] of WIDGETS) {
    const html = draw(type, opt, k),
      old = draw(type, opt, m);
    assert.match(html, /39\.61/, type);
    assert.ok(html.includes(label), `${type}: ${label}`);
    assert.doesNotMatch(html.replace(/dw-sb-mph/g, ''), /mph|24\.61/i, type);
    assert.match(old, /24\.61/, type);
    assert.ok(old.includes(label === 'KM/H' ? 'MPH' : 'mph'), type);
    assert.doesNotMatch(old, /km\/h/i, type);
  }
  // no stored choice, the choice of the setting and a fixed unit are the same picture when the unit is the same
  for (const type of ['drboard', 'drrunbar']) {
    assert.equal(draw(type, {}, m), draw(type, { speed: 'mph' }, m), type + ': nothing changes with mph');
    assert.equal(draw(type, { speed: 'app' }, m), draw(type, {}, m));
    assert.equal(draw(type, { speed: 'mph' }, k), draw(type, { speed: 'mph' }, m), 'a fixed mph stays mph');
    assert.equal(draw(type, { speed: 'kmh' }, m), draw(type, { speed: 'kmh' }, k), 'a fixed km/h stays km/h');
    const speed = DW.KINDS.find((x: Bag) => x.type === type).options.find((x: Bag) => x.key === 'speed');
    assert.deepEqual([speed.default, speed.choices[0]], ['app', ['app', 'As in App Settings']]);
  }
  assert.match(draw('drsplit', { split: 'mph' }, k), /Speed \(mph\)[^]*24\.61/);
  assert.match(draw('drsplit', { split: 'kmh' }, m), /Speed \(km\/h\)[^]*39\.61/);
  // the scale speed is in the same unit
  assert.match(draw('drsplit', { split: 'scale' }, m), /Scale speed \(mph\)[^]*>591</);
  assert.match(draw('drsplit', { split: 'scale' }, k), /Scale speed \(km\/h\)[^]*>951</);
  assert.match(draw('drrunbar', { speed: 'scale' }, k), /Scale km\/h[^]*>951</);
  assert.match(draw('drrunbar', { speed: 'scale' }, m), /Scale mph[^]*>591</);
  assert.match(draw('drslip', {}, k), /Scale km\/h[^]*>951</);
  // the ready-made layouts keep no unit of their own
  for (const { id } of Layouts.LIST)
    for (const w of Layouts.make(id).widgets) assert.ok(!('speed' in w.opt) && !/mph|kmh/.test(JSON.stringify(w.opt)), id);
});

test('120: a variable with the unit in its name, and top speed, keep their meaning', () => {
  const k = race('kmh').f,
    m = race('mph').f;
  assert.deepEqual(F.laneVars(k, 'L', k.at), F.laneVars(m, 'L', m.at));
  assert.deepEqual(F.raceVars(k, k.at), F.raceVars(m, m.at));
  const v = F.values(k, 'L', k.at);
  assert.deepEqual([v.mph.toFixed(2), v.kmh.toFixed(2), Math.round(v.scalemph), v.topspeed.toFixed(2)], ['24.61', '39.61', 591, '24.61']);
});

test('120: the commentary says the unit of the number', () => {
  const v = {
    perLane: { L: { rt: 43000, et: 1087400, fouls: [], speed: U.speeds(MMPS, 24) } },
    winner: null,
    reason: ''
  };
  const said = (...a: string[]) => Calls.verdictCalls(v, { L: 'A' }, ...a).find((c: Bag) => c.call === 'dragrun').vars.speed;
  assert.equal(said(), '24.6 miles per hour');
  assert.equal(said('mph'), '24.6 miles per hour');
  assert.equal(said('kmh'), '39.6 kilometres per hour');
});

// ---- the race window itself ----
const open: Bag[] = [];
async function window_(speedUnit?: string) {
  const log: Bag[] = [];
  const store: Record<string, unknown[]> = {
    drivers: [
      { id: 'd1', name: 'Racer A' },
      { id: 'd2', name: 'Racer B' }
    ],
    slotcars: [
      { id: 'c1', name: 'Car 1' },
      { id: 'c2', name: 'Car 2' }
    ],
    audiosets: [{ id: 'a1', name: 'Club', calls: {} }]
  };
  const note =
    (name: string, answer?: unknown) =>
    (...a: unknown[]) => {
      log.push([name, ...a.map(v => (typeof v === 'function' ? v : copy(v)))]);
      return answer;
    };
  const api = {
    list: async (e: string) => copy(store[e] || []),
    setSettings: async (p: object) => ({ ...ctx.state.settings, ...p }),
    raceAwake: note('awake', Promise.resolve(true)),
    saveResume: note('saveResume', Promise.resolve(true)),
    clearResume: note('clearResume', Promise.resolve(true)),
    saveSession: note('saveSession', Promise.resolve('s1')),
    liveStatic: note('static'),
    livePush: note('push'),
    liveClosed: note('closed')
  };
  const parts: Record<string, Bag> = {};
  const el = () => ({ innerHTML: '', dataset: {}, style: { setProperty() {} }, contains: () => false, querySelector: () => null });
  const host = {
    innerHTML: '',
    isConnected: true,
    querySelector: (s: string) => {
      const m = /data-dr-part="(\w+)"/.exec(s);
      return m ? (parts[m[1]] ||= el()) : null;
    },
    querySelectorAll: () => []
  } as Bag;
  const ctx: Bag = vm.createContext({
    console: { ...console, error: () => log.push(['error']) },
    document: {
      getElementById: () => host,
      querySelector: () => null,
      activeElement: null,
      addEventListener() {},
      removeEventListener() {}
    },
    api,
    performance,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    structuredClone,
    view: host,
    render() {},
    esc: String,
    Dialog: { alert: note('alert', Promise.resolve()), confirm: note('confirm', Promise.resolve(true)) },
    AudioBooth: { spoken: (_names: unknown, _id: string, name: string) => name },
    Sound: {
      normalize: (x: object) => x,
      say: note('say'),
      stop: note('stop'),
      stopVoice: note('stopVoice'),
      resetCool: note('resetCool')
    },
    state: { tab: 'race', race: null, refs: {}, settings: { timingHw: 'manual', ...(speedUnit ? { speedUnit } : {}) } }
  });
  ctx.window = ctx;
  for (const f of require('./renderer-scripts.cjs').expand(['carmakers.js', 'audiocalls.js', 'hardware.js', 'race.js']))
    if (f !== 'dialogs.js') vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
  ctx.state.race = {
    setup: { id: 'x1', name: 'Night', sessionType: 'match', bestOf: 3, track: 't1', audioSet: 'a1', askConditions: 'no' },
    track: { id: 't1', name: 'Strip', scale: '1:24', timedFt: 660, lanes: 2 },
    rows: [
      { driverId: 'd1', carId: 'c1' },
      { driverId: 'd2', carId: 'c2' }
    ]
  };
  await vm.runInContext('renderRace()', ctx);
  const L = vm.runInContext('live', ctx);
  open.push(L);
  const type = (values: Record<string, string>) =>
    Object.entries(values).forEach(([drMan, value]) => host.oninput({ target: { dataset: { drMan }, value } }));
  const last = (n: string) => log.filter(x => x[0] === n).slice(-1)[0];
  return { L, ctx, log, parts, type, last };
}
afterEach(() => open.splice(0).forEach(L => L.alive && (L.leave(), (L.alive = false))));
const fields = (html: string) =>
  [...html.matchAll(/<label>([^<]+)<input[^>]*data-dr-man="L:(\w+)" placeholder="([^"]+)"/g)].map(m => m.slice(1));

test('120: a slip typed in km/h goes to the timing source as mph, and the race window shows it in km/h', async () => {
  const p = await window_('kmh');
  p.L.act('call');
  assert.deepEqual(fields(p.parts.lanes.innerHTML), [
    ['RT', 'rt', '0.050'],
    ['ET', 'et', '1.0874'],
    ['km/h', 'kmh', '39.61']
  ]);
  const given: Bag[] = [],
    manual = p.L.binding.manual;
  p.L.binding.manual = (v: Bag, t: number) => (given.push(copy(v)), manual(v, t));
  p.type({ 'L:rt': '0,050', 'L:et': '1.0874', 'L:kmh': '39,61', 'R:rt': '0.071', 'R:et': '1.1012' });
  p.L.act('arm');
  assert.ok(Math.abs(given[0].L.mph - 39.61 / 1.609344) < 1e-9, String(given[0].L.mph));
  assert.equal(given[0].R.mph, null, 'nothing typed is no speed');
  assert.match(p.parts.lanes.innerHTML, /<small>km\/h<\/small>39\.61/);
  assert.match(p.parts.barin.innerHTML, /1\.0874 @ 39\.61/);
  assert.equal(p.log.find((x: Bag) => x[0] === 'say' && x[2] === 'dragrun')[3].speed, '39.6 kilometres per hour');
  const push = p.last('push')[1];
  assert.equal(push.drag.speedUnit, 'kmh', 'the other screens get the unit');
  assert.equal(p.L.screen.book().speedUnit, 'kmh');
  p.L.act('accept');
  assert.ok(Math.abs(p.L.ses.state.passes.find((x: Bag) => x.laneId === 'L').speedMmps - 39.61 / 0.0036) < 1, 'kept in mm per second');
  const runs = p.parts.runs.innerHTML;
  assert.equal(runs.split('>km/h</th>').length - 1, 2);
  assert.match(runs, />39\.61</);
  assert.doesNotMatch(runs, /mph/i);
  p.L.tab = 'standings';
  p.L.act('swap');
  assert.match(p.parts.runs.innerHTML, />km\/h<\/th>[^]*>39\.61</);
});

test('120: with mph the slip is typed and shown as before', async () => {
  for (const unit of [undefined, 'mph']) {
    const p = await window_(unit);
    p.L.act('call');
    assert.deepEqual(fields(p.parts.lanes.innerHTML)[2], ['MPH', 'mph', '24.61']);
    p.type({ 'L:rt': '0.050', 'L:et': '1.0874', 'L:mph': '24.61', 'R:rt': '0.071', 'R:et': '1.1012' });
    const manual = p.L.binding.manual;
    let mph = 0;
    p.L.binding.manual = (v: Bag, t: number) => ((mph = v.L.mph), manual(v, t));
    p.L.act('arm');
    assert.equal(mph, 24.61);
    assert.match(p.parts.lanes.innerHTML, /<small>MPH<\/small>24\.61/);
    assert.equal(p.last('push')[1].drag.speedUnit, 'mph');
    p.L.act('accept');
    assert.equal(p.parts.runs.innerHTML.split('>MPH</th>').length - 1, 2);
    assert.match(p.parts.runs.innerHTML, />24\.61</);
  }
});

test('120: the unit can change during a race: the screens follow, and a typed speed is not read in the other unit', async () => {
  const p = await window_('kmh');
  p.L.act('call');
  p.type({ 'L:rt': '0.050', 'L:et': '1.0874', 'L:kmh': '39.61', 'R:rt': '0.071', 'R:et': '1.1012' });
  const was = p.L.screen.book();
  p.ctx.state.settings.speedUnit = 'mph';
  p.L.changed ? p.L.changed() : p.L.screen.paint();
  assert.notEqual(p.L.screen.book(), was, 'a new book goes out');
  assert.equal(p.L.screen.book().speedUnit, 'mph');
  let mph: unknown = 0;
  const manual = p.L.binding.manual;
  p.L.binding.manual = (v: Bag, t: number) => ((mph = v.L.mph), manual(v, t));
  p.L.act('arm');
  assert.equal(mph, null, 'not 39.61 mph');
  assert.equal(p.last('push')[1].drag.speedUnit, 'mph');
});

test('120: a change of the unit alone is sent to the other screens', () => {
  const send = LiveShare.sender(),
    a = race('mph'),
    base = { raceId: 'r', phase: 'x', rows: [], show: {}, over: false, canUndo: false, notice: '', acks: [] };
  assert.ok(send.pack({ ...base, frame: a.f, book: a.b, bookVer: 1 }, 0));
  assert.equal(send.pack({ ...base, frame: a.f, book: a.b, bookVer: 1 }, 1), null);
  const msg = send.pack({ ...base, frame: { ...a.f, speedUnit: 'kmh' }, book: { ...a.b, speedUnit: 'kmh' }, bookVer: 2 }, 2);
  assert.equal(msg.drag.speedUnit, 'kmh');
  assert.equal(msg.book.speedUnit, 'kmh');
});

test('120: the lane card without a unit is the mph card', () => {
  const lane = {
    lane: 'L',
    label: 'L',
    entryId: 'e',
    name: 'A',
    sub: '',
    bulbs: { prestage: false, stage: false, amber: [false, false, false], green: false, red: false },
    tag: '',
    badges: [],
    stagingText: '',
    dial: '',
    dialNote: '',
    dialEdit: false,
    run: { rt: '', s60: '', s330: '', et: '', mph: '24.61' },
    best: '',
    bestNote: '',
    tyres: '',
    can: { press: false, deslot: false, foul: false, bye: false }
  };
  const html = Control.laneCard(lane, { manual: true, n: 1 });
  assert.match(html, /<small>MPH<\/small>24\.61/);
  assert.match(html, /data-dr-man="L:mph"/);
});
