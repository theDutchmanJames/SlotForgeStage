// The Live Race pages (liveview.ts) and the link that feeds them (liveshare.ts), with a lap race shared by a stand-in for the window that runs it, against a stand-in for the app window.
// (The race window itself is the drag window: drag-window.test.ts.)
// A message of the live share as the stand-in link passed it on (JSON) is wire data: each kind (static part, changing part, a command) has its own fields.
/** What the race window shared through the api stand-in: the messages as they were sent, and the whole state they make (merge). */
interface LiveTestSent extends SF.ScreenTestSent<any, any, any> { // any: wire data (the static part, read deep by the checks); any: wire data (the whole changing state, read deep by the checks); any: wire data (the messages as they were sent)
  last: any; // any: wire data (the last message as it was sent)
  /** a static part came: the next message is the first of it */
  fresh: boolean;
  /** the first message after each static part */
  full: Set<unknown>;
}
/** What a receiver of the live share gives back (liveshare.ts applyDynamic): whether the message fitted, and the state it makes. */
interface LiveTestApplied {
  ok: boolean;
  /** the message was older than the state */
  stale?: boolean;
  state: any; // any: wire data (the whole changing state, read deep by the checks)
}
/** A viewer of the live share (liveshare.ts viewer): another window that is fed the messages and draws from them. */
interface LiveTestViewer {
  feedStatic(m: unknown): void;
  /** false: the message did not fit (missed, or older) */
  feedDynamic(m: unknown, now: number): boolean;
  needsSync(): boolean;
  engine(): SF.Race;
  stat(): any; // any: wire data (the static part it was fed)
}
/** liveshare.ts LiveShare as the test calls it on its own. */
interface LiveTestShare {
  sender(): { pack(cx: object, now: number): unknown; reset(): void };
  applyDynamic(state: unknown, m: unknown): LiveTestApplied;
  packStatic(input: object): any; // any: wire data (the static part, read deep by the checks)
  packDynamic(cx: object): unknown;
  viewer(): LiveTestViewer;
  /** a time with 3 decimals at most (anything else as it is) */
  cap<T>(v: T): T;
  /** a time as the display shows it */
  shown(ms: number): string;
}
/** A list of a car in a message of the live share (liveshare.ts sender): the items from index from on. */
interface LiveWireList {
  from: number;
  tail: number[];
}
/** A car in a message of the live share (liveshare.ts sender): its new laps and flags of too slow laps, and the other figures of the car. */
interface LiveWireCar {
  laps: LiveWireList;
  bad: LiveWireList;
  [field: string]: unknown;
}
/** A car of the whole changing state a receiver builds (liveshare.ts applyDynamic, packDynamic): all its laps and flags, and the other figures of the car. */
interface LiveStateCar {
  laps: number[];
  bad: number[];
  [field: string]: unknown;
}
/** engine.ts RaceEngine as the test calls it on its own. */
interface LiveTestEngine {
  createRace(cfg: object): SF.Race;
  fmtTime(ms: number): string;
}
/** A command a page sent the race window through the api stand-in (api.liveCommand): its type, and the fields of that type. */
interface LiveTestCommand {
  type: string;
  lane?: number;
  how?: string;
  group?: string;
  amount?: number;
  [field: string]: unknown;
}
/** A listener of the document stand-in's keydown (the race page's keys). */
type LiveKeyListener = (e: object) => void;
/** The page's document stand-in: the elements it gives are stand-ins too (mk), one for each id. */
interface LiveTestDocument {
  addEventListener(t: string, f: LiveKeyListener): void;
  removeEventListener(t: string, f: LiveKeyListener): void;
  querySelector(sel: string): SF.ScreenTestElement;
  querySelectorAll(sel: string): SF.ScreenTestElement[];
  getElementById(id: string): SF.ScreenTestElement;
  documentElement: { dataset: Record<string, string>; style: { setProperty(): void } };
  /** appended: what the page put in the body (and took out again) */
  body: { contains(e: unknown): boolean; appended: SF.ScreenTestElement[]; appendChild(e: SF.ScreenTestElement): SF.ScreenTestElement };
  createElement(tag: string): SF.ScreenTestElement;
}
/** A function of the page, called by the test with what the page would be given. */
type LiveTestFn = (...a: unknown[]) => unknown;
/** The records of the api stand-in, by kind. */
interface LiveTestStore {
  tracks: SF.Track[];
  drivers: SF.Driver[];
  slotcars: SF.Slotcar[];
  [kind: string]: unknown[];
}
/** A widget of the race screen as live.nodes holds it (race.ts): the widget, its box, its title and the element that shows its value. */
interface LiveTestNode {
  w: SF.Widget;
  el: SF.ScreenTestElement;
  val: SF.ScreenTestElement;
  /** (null: the widget shows no title) */
  tit: SF.ScreenTestElement | null;
}
// The saved results as this test reads them back. A figure only some races save is optional: the test reads it in the races that save it,
// and checks that it is missing (=== undefined) in the others.
/** A row of the standings of a saved session. */
interface LiveSavedStanding extends SF.Standing {
  pos: number;
  laps: number;
  points: number;
  best: number;
  total: number;
  score?: number;
  counted?: number;
  heats?: number;
  finalName?: string;
  /** a driver of a final: the score of the heats and the points of the final */
  heatScore?: number;
  finalPoints?: number;
  pits?: number;
  pitTime?: number;
  penaltyPoints?: number;
}
/** A row of a heat result of a saved session. */
interface LiveSavedHeatRow extends SF.HeatResultRow {
  bonus?: number;
  /** the time the driver spent on the track, without and with the penalties (ms): the figures of the Total Time widget */
  spent: number;
  spentPen: number;
}
/** A heat result of a saved session. */
interface LiveSavedHeat extends SF.HeatResult {
  /** a final: its letter */
  final?: string;
  rows: LiveSavedHeatRow[];
}
/** A session the race page saved (api.saveSession). */
interface LiveSavedSession extends SF.NewSession {
  standings: LiveSavedStanding[];
  heatResults: LiveSavedHeat[];
  /** how a heat race counts its results */
  scoring?: { countBy: string; dropWorst: boolean; fastestBonus: number; tieBreak: string; byTime: boolean };
  /** a heat race with finals: how they count */
  finals?: { finalMode: string };
}
/** A lap the race page saved, as this test reads it back. */
interface LiveSavedLap extends SF.NewLap {
  driverId: string;
  lane: number;
  /** a heat race: the heat (a final counts on from the heats) */
  heat?: number;
  final?: string;
}
const vm = require('vm'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
let fails = 0;
process.on('unhandledRejection', (e: unknown) => { console.log('UNHANDLED:', (e as Error).stack || (e as Error).message); process.exit(1); });
const fakeStyle=()=>({borderRadius:'',get cssText(): string{return (this as Record<string, string>)._cssText||'';},set cssText(text){(this as Record<string, string>)._cssText=text;for(const field of text.split(';')){const colon=field.indexOf(':');if(colon<0)continue;const k=field.slice(0,colon).trim().replace(/-([a-z])/g,(_: string,c: string)=>c.toUpperCase());(this as Record<string, string>)[k]=field.slice(colon+1).trim();}}});
const mk = (): SF.ScreenTestElement => new Proxy({ innerHTML: '', style: fakeStyle(), dataset: {}, hidden: false, value: '', checked: false, disabled: false, classList: { add() {}, remove() {}, toggle() {} } },
  { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()), set: (t, k, v) => { (t as Record<string | symbol, unknown>)[k] = v; return true; } });
const els: Record<string, SF.ScreenTestElement> = {};
const keyListeners = new Set<LiveKeyListener>(); const document: LiveTestDocument = { addEventListener(t: string, f: LiveKeyListener) { if (t === 'keydown') keyListeners.add(f); }, removeEventListener(t: string, f: LiveKeyListener) { if (t === 'keydown') keyListeners.delete(f); }, querySelector: () => mk(), querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk()), documentElement: { dataset: {}, style: { setProperty() {} } }, body: { contains: () => true, appended: [] as SF.ScreenTestElement[], appendChild(e: SF.ScreenTestElement) { this.appended.push(e); const body = this; try { e.parentNode = { removeChild(c: SF.ScreenTestElement) { body.appended = body.appended.filter(x => x !== c); return c; } }; } catch (x) { /* not settable */ } return e; } }, createElement: () => mk() };
const store: LiveTestStore = {
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }, { id: 't4', name: 'Big track', lanes: 4 }],
  drivers: [{ id: 'd1', name: 'Alex', nickname: 'Speedy', flag: 'NL' }, { id: 'd2', name: 'Sam' }, { id: 'd3', name: 'Kim' }, { id: 'd4', name: 'Lee' }],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i })), racesetups: [], layouts: [], rowdesigns: [], sessions: [], laps: []
};
const saved: [LiveSavedSession, LiveSavedLap[]][] = [];
const sent: LiveTestSent = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0, fresh: false, full: new Set() }, cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] }, cmds: LiveTestCommand[] = []; // what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const plain = (d: { seq?: number }) => { const x = { ...d }; delete x.seq; return x; }; // a whole state without a message number (what an older race window sends): always accepted
const api: any = { liveStatic: (s: unknown) => { sent.stat = JSON.parse(JSON.stringify(structuredClone(s))); sent.dyn = null; sent.last = null; sent.fresh = true; }, livePush: (d: unknown) => { const m: unknown = JSON.parse(JSON.stringify(structuredClone(d))); sent.last = m; sent.log.push(m); if (sent.fresh) { sent.full.add(m); sent.fresh = false; } // any: test fake (the app interface: its functions are wrapped and more are added by name below). (the first message after a static part holds the whole lists: a heat race shares its static part again when the last heat is recorded, 1.68.0)
    sent.n++; const r = merge(sent.dyn, m); if (r.ok) { if (!r.stale) sent.dyn = r.state; } else { sent.dyn = null; sent.gaps++; } },
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })), onLive: (f: SF.ScreenTestListener) => { cbs.dyn.push(f); return () => {}; }, onLiveStatic: (f: SF.ScreenTestListener) => { cbs.stat.push(f); return () => {}; }, liveOpen: async () => ({ second: true }), windowFullscreen: async (on: boolean) => ({ on: !!on, was: false }), liveCommand: (c: LiveTestCommand) => { cmds.push(c); cbs.cmd.forEach((f) => f(JSON.parse(JSON.stringify(c)))); }, onCommand: (f: SF.ScreenTestListener) => { cbs.cmd.push(f); return () => { cbs.cmd = cbs.cmd.filter((x) => x !== f); }; },
  schema: async () => schema, getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }), setSettings: async (p: Record<string, unknown>) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }), dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])), customFields: async () => [], linkedLaps: async () => 0,
  saveSession: async (s: LiveSavedSession, l: LiveSavedLap[]) => { saved.push([s, l]); }, add: async () => ({}), update: async () => ({}), remove: async () => {} };
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = { ...console, expected: false, seen: 0, error: (...a: unknown[]) => { if (appConsole.expected) { appConsole.seen++; return; } console.log('FAIL the app reported an error: ' + a.map(x => (x && (x as Error).stack) || x).join(' ').slice(0, 300)); fails++; } };
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) { const f = api[k]; if (typeof f === 'function') api[k] = (...x: unknown[]) => { x.forEach(v => { if (typeof v !== 'function') structuredClone(v); }); return f(...x); }; }
const ctx = vm.createContext({ document, api, console: appConsole, Intl, URL, Image: function () {}, confirm: () => true, alert() {}, setTimeout, clearTimeout, setInterval, clearInterval, performance });
ctx.__ready = true; ctx.window = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand(['listnum.js', 'racelimit.js', 'multiclass.js', 'engine.js', 'heats.js', 'rotation.js', 'championship.js', 'champpoints.js', 'season.js', 'speed.js', 'distance.js','stats.js','homestats.js','carstats.js','viewset.js','picture.js','uiscale.js','depth.js','theme.js','banner.js', 'icons.js', 'delta.js','avatars.js', 'picmemo.js', 'boardorder.js', 'allinone.js', 'chartextras.js', 'chartwidgets.js', 'widgets.js', 'frame.js', 'laphighlights.js', 'widgetview.js', 'backdrop.js','audiocalls.js','announcer.js','sound.js', 'timing.js', 'rows.js', 'richtext.js', 'canvas.js', 'liveshare.js','widgetpreview.js', 'review.js', 'resultsview.js', 'adjustpad.js', 'adjustui.js', 'dirfolder.js', 'penaltyui.js', 'rotationwords.js', 'championshipwords.js', 'rotationdrag.js','padui.js','livegrid.js', 'homegrid.js', 'drivergrid.js', 'homecards.js', 'liveview.js', 'setupwords.js', 'systemwords.js', 'formui.js', 'railform.js', 'database.js', 'landing.js', 'race.js', 'undo.js', 'editordata.js', 'editor.js', 'charteditor.js', 'rotationui.js', 'championshipui.js', 'audiostudio.js','audioedit.js','widgetbuilder.js','transferui.js','themeui.js','hardware.js','trackmate.js','hardwareui.js', 'app.js'])) vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx), E = (id: string) => document.getElementById(id);
const say: (m: string, c: unknown, ...note: unknown[]) => void = (m, c) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const rows = (...ids: (number | string)[]) => ids.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));

/** A lap race shared with the other windows the way a race window does it: the engine, the sender of liveshare.ts and the api link. */
const shareRace = (setup: Record<string, unknown>, track: SF.Track, r: { driverId: string; carId: string }[], title: string) => {
  const RE = run<LiveTestEngine>('RaceEngine'), LS = run<LiveTestShare>('LiveShare'), raceId = 'shared' + Math.random().toString(36).slice(2), sender = LS.sender();
  const eng = RE.createRace({ type: 'race', laps: setup.laps, endRule: 'all', minLap: 20, entries: r.map((x, lane) => ({ lane, ...x, driverName: store.drivers.find(d => d.id === x.driverId)!.name, carName: 'Car' + (lane + 1) })) });
  const bests = { flash: new Map(), bestAll: Infinity, bestAllName: '', bestBy: new Map() };
  let phase = 'ready';
  const push = () => { const t = performance.now(), msg = sender.pack({ raceId, eng, phase, calling: false, lights: 5, heat: null, champ: null, now: t, ...bests }, t); if (msg) api.livePush(msg); };
  api.liveStatic(LS.packStatic({ raceId, title, eng, setup, layout: run('Widgets.defaultLayout()'), track, lanes: track.lanes, rowDesigns: store.rowdesigns, clubLogo: run('state.settings.clubLogo'), base: { personal: new Map(), track: Infinity, trackName: '' } }));
  push();
  const beat = setInterval(push, 100);
  return { start() { eng.start(performance.now()); phase = 'running'; push(); }, cross(lane: number) { eng.cross(lane, performance.now()); push(); }, finish() { phase = 'finished'; push(); }, close: () => clearInterval(beat) };
};

(async () => {
  await wait(50);
  // ---------- batch H: the race shared with the Live Race pages ----------
  const sharedRaceLogStart = sent.log.length;
  run("state.settings.clubLogo = 'data:image/png;base64,CLUBLOGO'");
  ctx.__fits = 0; run('(() => { const f = Rows.fitText; Rows.fitText = (r, m) => { __fits++; return f(r, m); }; })()');
  store.rowdesigns = [{ ...run<object>('Rows.defaultDesign()'), id: 'RD1', name: 'Wide rows' }];
  const race = shareRace({ name: 'Shared', sessionType: 'race', laps: 9, endRule: 'all' }, store.tracks[0], rows(1, 2), 'Shared · Race on Living room · 9 laps');
  say('the static part of a shared race reaches the other windows', !!sent.stat && sent.stat.title.includes('Shared') && sent.stat.lanes === 2 && sent.stat.cfg.entries.length === 2);
  race.start(); await wait(60); race.cross(0); await wait(60); race.cross(1); await wait(60); race.cross(0); await wait(200);
  say('and the changing part many times', sent.n > 3 && sent.dyn!.cars[0].laps.length === 2 && sent.dyn!.cars[1].laps.length === 1 && sent.dyn!.phase === 'running');
  say('the changing part is small: no pictures or layout in it', JSON.stringify(sent.dyn).length < 2500 && JSON.stringify(sent.last).length < 2500 && !('layout' in sent.dyn!) && !('layout' in sent.last!));
  // ---- the changing part sends only what changed: new laps, and only when something happened ----
  say('the first message after the static part holds everything of the lists (from 0), and the messages are numbered one after the other', sent.log.length > 1 && sent.log[0].cars.every((c: LiveWireCar) => c.laps.from === 0 && c.bad.from === 0) && sent.log[0].events.from === 0 && sent.log.every((m, i: number) => i === 0 || m.seq === sent.log[i - 1].seq + 1 || m.raceId !== sent.log[i - 1].raceId));
  // Earlier scenarios include accelerated simulations and corrections, which can
  // legitimately send more than two laps in a batch. Check this controlled race.
  const sharedRaceMessages = sent.log.slice(sharedRaceLogStart);
  say('after that a message holds the new laps only: one, or two that came within the same tenth of a second (a lap list is never sent again, however long)', sharedRaceMessages.filter((m) => !sent.full.has(m)).every((m) => m.cars.every((c: LiveWireCar) => c.laps.tail.length <= 2 && c.bad.tail.length <= 2)) && sharedRaceMessages.some((m) => m.cars.some((c: LiveWireCar) => c.laps.tail.length === 1)));
  say('the app (here: the test stand-in for it) never lost track of the messages of the race window', sent.gaps === 0);
  { const n0 = sent.n; await wait(1500); const dn = sent.n - n0; say('a quiet race sends about one message a second (the clocks of the other screens run by themselves in between)', dn >= 1 && dn <= 3); }
  ctx.__sent = sent;
  const host = document.createElement('div');
  await run<LiveTestFn>('LiveView.mount')(host, {}); const body = () => E('lv-body');
  say('Live Race landing page: a tile for every page, including Race Results and the Race Director', /Race timing/.test(body().innerHTML) && /Leaderboard/.test(body().innerHTML) && /Race results/.test(body().innerHTML) && /Driver stats/.test(body().innerHTML) && /data-go="director"/.test(body().innerHTML) && !/data-go="director" disabled/.test(body().innerHTML));
  run<LiveTestFn>('LiveView.go')('timing');
  say('Live Race timing page builds the layout read-only (no control buttons)', run<LiveTestNode[]>('LiveView.nodes()').length > 0 && run<LiveTestNode[]>('LiveView.nodes()').every((n) => !n.w.type.match(/^(start|pause|stop|yellow|red)$/)));
  // ---------- the Race timing page of Live Race: only the widgets, as large as the window allows ----------
  { const cls = new Set(), hostC: SF.ScreenTestBox = { innerHTML: '', classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c), contains: (c: string) => cls.has(c) } };
    await run<LiveTestFn>('LiveView.mount')(hostC, {});
    say('the landing page of Live Race keeps its bar and is not the clean page', !cls.has('lv-clean') && E('lv-body').innerHTML.includes('lv-tiles'));
    run<LiveTestFn>('LiveView.go')('timing');
    say('the Race timing page of a running race is the clean page: the widgets in a full window view, no bar (it is a bar over the widgets that shows when the pointer moves)', cls.has('lv-clean') && !cls.has('lv-show') && E('lv-body').innerHTML.includes('class="fullview"') && E('lv-body').innerHTML.includes('id="lv-canvas"') && !E('lv-body').innerHTML.includes('rt-stage'));
    say('...and it is as large as the window allows: no space kept free below the page (the width follows the whole height of the window)', /100vh - 0px/.test(E('lv-canvas').style.width));
    say('...without any button: the control widgets are left out', run<LiveTestNode[]>('LiveView.nodes()').length > 0 && run<LiveTestNode[]>('LiveView.nodes()').every((n) => !run<(type: string) => SF.WidgetKind>('Widgets.def')(n.w.type).button));
    hostC.onpointermove(); say('a movement of the pointer shows the bar', cls.has('lv-show'));
    hostC.onpointerdown(); say('so does a touch (a phone has no pointer to move)', cls.has('lv-show'));
    await wait(2700); say('...and it goes away again after a moment', !cls.has('lv-show') && cls.has('lv-clean'));
    run<LiveTestFn>('LiveView.go')('board'); say('the other pages have their bar as before', !cls.has('lv-clean') && !cls.has('lv-show'));
    run<LiveTestFn>('LiveView.go')('timing'); hostC.onpointermove(); say('back on the timing page it is clean again, and the bar can be shown again', cls.has('lv-clean') && cls.has('lv-show'));
    run<LiveTestFn>('LiveView.unmount')(); say('leaving the Live Race pages takes the clean look and the pointer handling away', !cls.has('lv-clean') && !cls.has('lv-show') && hostC.onpointermove === null && hostC.onpointerdown === null);
    await run<LiveTestFn>('LiveView.mount')(document.createElement('div'), {}); // (the page that follows uses its own host)
  }
  run<LiveTestFn>('LiveView.go')('board');
  say('Leaderboard page shows the drivers', E('lv-board').innerHTML.includes('Alex') && E('lv-board').innerHTML.includes('Sam'));
  say('...and the size slider is not offered there (the page has no widget frame to fit)', !body().innerHTML.includes('Size of the rows') && !body().innerHTML.includes('id="lb-scale'));
  say('the shared race carries the picture sets', Array.isArray(sent.stat!.imageSets));
  say('the shared race carries the club logo', sent.stat!.clubLogo === 'data:image/png;base64,CLUBLOGO');
  say('a viewer draws a Logo widget without a picture with the club logo, and one with a picture of its own with that', run<string[]>(`(() => { const V = LiveShare.viewer(); V.feedStatic(__sent.stat); V.feedDynamic(__sent.dyn, performance.now()); const S = V.shared(performance.now()); return [Timing.content({ type: 'logo', opt: {} }, S).html, Timing.content({ type: 'logo', opt: { image: 'data:OWN' } }, S).html]; })()`).join('|').match(/CLUBLOGO.*\|.*data:OWN/) && !run<string[]>(`(() => { const V = LiveShare.viewer(); V.feedStatic(__sent.stat); V.feedDynamic(__sent.dyn, performance.now()); return Timing.content({ type: 'logo', opt: { image: 'data:OWN' } }, V.shared(performance.now())).html; })()`).includes('CLUBLOGO'));
  { const st = run<{ cfg: { type: string; laps: number; entries: unknown[] } }>(`LiveShare.packStatic({ eng: { cfg: { type: 'race', laps: 5, rnd: Math.random, entries: [{ lane: 0 }] } }, base: { personal: new Map(), track: Infinity, trackName: '' } })`);
    let cloned = true; try { structuredClone(st); } catch { cloned = false; }
    say('1.9.1: the engine settings sent to the other windows hold no function (a random generator can not travel through Electron: "An object could not be cloned"), the other settings stay', cloned && !('rnd' in st.cfg) && st.cfg.type === 'race' && st.cfg.laps === 5 && st.cfg.entries.length === 1); }
  { // the damage factor of a car (a field of the car that is kept) is not sent for a game system any more: a car sends no damage figures
    const RE = run<LiveTestEngine>('RaceEngine'), LS = run<LiveTestShare>('LiveShare'), wire = (m: unknown) => JSON.parse(JSON.stringify(m));
    const r = RE.createRace({ type: 'timed', duration: 600, minLap: 800, entries: [0, 1].map(i => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i, carName: 'C' + i, damageFactor: i ? 2 : 1 })) }); r.start(0);
    const cx = (t: number) => ({ raceId: 'x', eng: r, phase: 'running', calling: false, lights: 5, heat: null, flash: new Map(), bestAll: Infinity, bestAllName: '', bestBy: new Map(), now: t, champ: null });
    const m1 = wire(LS.sender().pack(cx(1000), 1000)), st = LS.packStatic({ eng: r, base: { personal: new Map(), track: Infinity, trackName: '' } });
    say('no damage figures go to the other windows (the Damage System is gone), and the settings of the race have no damage rules', m1.cars.every((c: LiveWireCar) => !('dmg' in c) && !('repairs' in c) && !('dmgLvl' in c)) && !st.cfg.damage); }
  say('a race that is shared without a club logo sends none', run(`LiveShare.packStatic({ eng: __sent.stat.cfg && { cfg: __sent.stat.cfg }, base: { personal: new Map(), track: Infinity, trackName: '' } }).clubLogo`) === '');
  { // ---- the sender and the receiver of the changing part, on their own ----
    const RE = run<LiveTestEngine>('RaceEngine'), LS = run<LiveTestShare>('LiveShare'), wire = (m: unknown) => JSON.parse(JSON.stringify(m));
    const entries = [0, 1].map(i => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i, carName: 'C' + i }));
    const mkRace = (laps = 0) => { const r = RE.createRace({ type: 'practice', entries, minLap: 800 }); r.start(0); for (let k = 0; k < laps; k++) { r.cross(0, 5000 + k * 6000 + (k * k % 97) + 0.123456); r.cross(1, 5500 + k * 6100 + 0.7 * (k % 3) + (k * k % 89)); } return r; };
    const cx = (r: SF.Race, t: number, extra = {}) => ({ raceId: 'x', eng: r, phase: 'running', calling: false, lights: 5, heat: null, flash: new Map(), bestAll: Infinity, bestAllName: '', bestBy: new Map(), now: t, champ: null, ...extra });
    const lapsOf = (st: { cars: LiveStateCar[] }) => st.cars.map((c: LiveStateCar) => c.laps);
    const r1 = mkRace(30), S1 = LS.sender(), m1 = wire(S1.pack(cx(r1, 200000), 200000)), a1 = LS.applyDynamic(null, m1);
    say('the first message of a sender holds all the laps, and a receiver with nothing builds the state from it', m1.seq === 1 && m1.cars.every((c: LiveWireCar) => c.laps.from === 0 && c.laps.tail.length === 30) && a1.ok && lapsOf(a1.state).every((l: number[]) => l.length === 30) && a1.state.cars[0].laps[0] === 5000.123 && a1.state.cars[0].laps[1] === LS.cap(r1.cars[0].laps[1]));
    say('...the state is what packDynamic gives (the whole thing in one go)', JSON.stringify(a1.state.cars.map((c: LiveStateCar) => [c.laps, c.bad])) === JSON.stringify(wire(LS.packDynamic(cx(r1, 200000))).cars.map((c: LiveStateCar) => [c.laps, c.bad])));
    say('when nothing changes, nothing is sent (not even once, after the message that told the change)', S1.pack(cx(r1, 200100), 200100) === null && S1.pack(cx(r1, 200200), 200200) === null && S1.pack(cx(r1, 200900), 200900) === null);
    const hb = wire(S1.pack(cx(r1, 201000), 201000));
    say('...but a small message goes out every second, with no laps in it, so that the clocks of the other screens stay right', hb && hb.seq === 2 && hb.sentNow === 201000 && hb.cars.every((c: LiveWireCar) => c.laps.from === 30 && c.laps.tail.length === 0) && JSON.stringify(hb).length < 2500);
    r1.cross(0, 300000); const m3 = wire(S1.pack(cx(r1, 300050), 300050));
    say('a new lap is sent at once, and only that lap', m3 && m3.cars[0].laps.from === 30 && m3.cars[0].laps.tail.length === 1 && m3.cars[1].laps.tail.length === 0 && m3.cars[0].bad.tail.length === 1);
    const long = mkRace(3000), SL = LS.sender(), big = wire(SL.pack(cx(long, 1e7), 1e7)); long.cross(0, 1e7 + 5000); const oneMore = wire(SL.pack(cx(long, 1e7 + 5100), 1e7 + 5100));
    say('however long the race, a new lap makes a small message: 3000 laps a car, and the message is under 2.5 KB (all of it would be over 50 KB)', JSON.stringify(oneMore).length < 2500 && JSON.stringify(wire(LS.packDynamic(cx(long, 1e7)))).length > 50000 && big.cars[0].laps.tail.length === 3000);
    { // many messages in a row: the receiver always ends up with the laps of the race
      const r = mkRace(2), S = LS.sender(); let st = null, all = true, n = 0, t = 20000;
      for (let k = 0; k < 150; k++) { t += 3000 + (k % 7) * 100; r.cross(k % 2, t); if (k % 5 === 0) r.cross((k + 1) % 2, t + 900); const m = S.pack(cx(r, t + 1), t + 1); if (m) { const a = LS.applyDynamic(st, wire(m)); if (!a.ok) all = false; else st = a.state; n++; } }
      say('150 messages one after the other: the receiver has exactly the laps of the race (also the flags of too slow laps), and none was refused', all && n > 100 && JSON.stringify(lapsOf(st)) === JSON.stringify(r.cars.map((c) => c.laps.map(LS.cap))) && JSON.stringify(st.cars.map((c: LiveStateCar) => c.bad)) === JSON.stringify(r.cars.map((c) => c.bad))); }
    { // a lap removed from the middle (the race gets one lap fewer)
      const r = mkRace(10), S = LS.sender(), a = LS.applyDynamic(null, wire(S.pack(cx(r, 100000), 100000)));
      r.removeLap(0, 3, true); const m = wire(S.pack(cx(r, 100100), 100100)), b = LS.applyDynamic(a.state, m);
      say('a lap taken out of the middle: the message says from where the list is different, and the receiver has the same list again', m.cars[0].laps.from === 3 && m.cars[0].laps.tail.length === 6 && m.cars[1].laps.tail.length === 0 && b.ok && b.state.cars[0].laps.length === 9 && JSON.stringify(lapsOf(b.state)) === JSON.stringify(r.cars.map((c: SF.Car) => c.laps.map(LS.cap))));
      r.setInvalid(1, 2, true); const m2 = wire(S.pack(cx(r, 100200), 100200)), c2 = LS.applyDynamic(b.state, m2);
      say('a lap marked invalid is a change too (the list of invalid laps is small and is sent whole)', m2 && c2.ok && JSON.stringify(c2.state.cars[1].invalid) === '[2]'); }
    { // an entry in the race log is a change by itself
      const r = mkRace(3), S = LS.sender(); S.pack(cx(r, 40000), 40000); r.events.push({ type: 'call', car: 0, t: 40100 } as SF.RaceEvent); // (a deliberately partial event: the race log entry has only what the sender compares)
      const m = wire(S.pack(cx(r, 40200), 40200));
      say('a new entry in the race log is a change by itself (no lap, nothing else): it is sent at once, and only that entry', m && m.events.tail.length === 1 && m.events.from === 0 && m.cars.every((c: LiveWireCar) => c.laps.tail.length === 0) && m.seq === 2);
      const m2 = wire(S.pack(cx(r, 40300), 40300)); r.events.push({ type: 'callend', car: 0, t: 40400 } as SF.RaceEvent); const m3 = wire(S.pack(cx(r, 40500), 40500)); // (a deliberately partial event, as above)
      say('...and the next entry is sent as an addition to the log, not the whole log again', m2 === null && m3.events.from === 1 && m3.events.tail.length === 1 && m3.events.tail[0].type === 'callend'); }
    { // a race does not send swap keys (Endurance is gone)
      const plain = wire(LS.sender().pack(cx(mkRace(3), 40000), 40000));
      say('a race does not send the swap keys at all', plain.cars.every((c: LiveWireCar) => !('en' in c) && !('swapLaps' in c))); }
    { // a message that is missed
      const r = mkRace(5), S = LS.sender(), a = LS.applyDynamic(null, wire(S.pack(cx(r, 50000), 50000)));
      r.cross(0, 60000); const lost = wire(S.pack(cx(r, 60001), 60001)); r.cross(1, 61000); const next = wire(S.pack(cx(r, 61001), 61001));
      const bad = LS.applyDynamic(a.state, next);
      say('a message that was missed is noticed (the next one does not fit), instead of being applied to a list that lacks a lap', !bad.ok && bad.state === a.state);
      { // a lost message that removed a lap and added one: the list is as long as before, so only the numbers can tell
        const r2 = mkRace(10), S2 = LS.sender(), a2 = LS.applyDynamic(null, wire(S2.pack(cx(r2, 80000), 80000)));
        r2.removeLap(0, 3, true); r2.cross(0, 90000); const lost2 = wire(S2.pack(cx(r2, 90001), 90001)); r2.cross(1, 91000); const next2 = wire(S2.pack(cx(r2, 91001), 91001));
        say('a lost message is also noticed when the lists are as long as they were (a lap removed and one added): by the numbers of the messages', lost2.cars[0].laps.from === 3 && next2.cars[0].laps.from === 10 && next2.cars[0].laps.tail.length === 0 && !LS.applyDynamic(a2.state, next2).ok && LS.applyDynamic(a2.state, lost2).ok); }
      const odd = wire(next); odd.seq = a.state.seq + 1; odd.cars[0].laps.from = 8; // numbered right, but its list continues a list that is longer than the one the receiver has
      say('...and so is a message that has the right number but a list that continues after entries the receiver does not have', !LS.applyDynamic(a.state, odd).ok);
      const V = LS.viewer(); V.feedStatic(wire(LS.packStatic({ raceId: 'x', title: 'T', eng: { cfg: r.cfg }, setup: {}, layout: {}, track: {}, lanes: 2, base: { personal: new Map(), track: Infinity, trackName: '' } })));
      const ok1 = V.feedDynamic(wire(a.state), 1000), okMiss = V.feedDynamic(next, 2000);
      say('a viewer that misses a message does not draw it, and says it needs the whole state', ok1 && !okMiss && V.needsSync());
      const whole = LS.applyDynamic(null, wire(LS.packDynamic(cx(r, 61001)))), ok3 = V.feedDynamic({ ...wire(whole.state), seq: next.seq }, 3000);
      say('...given the whole state it carries on, and the engine of the viewer has the laps of the race', ok3 && !V.needsSync() && JSON.stringify(V.engine().cars.map((c: SF.Car) => c.laps)) === JSON.stringify(r.cars.map((c: SF.Car) => c.laps.map(LS.cap))));
      r.cross(0, 70000); const after = wire(S.pack(cx(r, 70001), 70001)); after.seq = next.seq + 1; // the sender is a few messages further than that state, as it would be in the real thing
      const stale = V.feedDynamic(wire(lost), 4000);
      say('a message that is older than the state is ignored (it is in there already)', !stale && !V.needsSync());
      const V2 = LS.viewer(); V2.feedStatic(V.stat());
      say('a window that opens late and is handed one of the small messages (not the whole state) cannot use it, and knows it', !V2.feedDynamic(next, 1) && V2.needsSync() && V2.engine().cars.every((c: SF.Car) => c.laps.length === 0)); }
    { // a new race, and a new start of the sender
      const r = mkRace(4), S = LS.sender(); S.pack(cx(r, 10000), 10000); r.cross(0, 20000); S.pack(cx(r, 20001), 20001);
      const n1 = wire(S.pack(cx(r, 20002, { raceId: 'y' }), 20002));
      say('for another race (another id) the first message holds everything again', n1 && n1.raceId === 'y' && n1.cars.every((c: LiveWireCar) => c.laps.from === 0));
      S.reset(); const n2 = wire(S.pack(cx(r, 20003, { raceId: 'y' }), 20003));
      say('...and after reset() as well (the app asked for everything again)', n2 && n2.cars.every((c: LiveWireCar) => c.laps.from === 0) && n2.cars[0].laps.tail.length === r.cars[0].laps.length); }
    { // 3 decimals
      const r = mkRace(0); r.cross(0, 5000); r.cross(0, 5000 + 6713.334441091514); r.cross(1, 5100.123456789); r.cross(1, 11000.7654321);
      const m = wire(LS.sender().pack(cx(r, 12000.123456789), 12000.123456789));
      say('numbers are sent with 3 decimals at most (the lap time 6713.334441091514 as 6713.334)', m.cars[0].laps.tail[1] === 6713.334 && m.cars.every((c: LiveWireCar) => c.laps.tail.every((v: number) => String(v).split('.')[1] === undefined || String(v).split('.')[1].length <= 3)) && m.sentNow === 12000.123);
      let seed = 99, rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296, differs = 0, cut = 0, same = 0;
      for (let i = 0; i < 200000; i++) { const x = i % 4 === 0 ? Math.floor(rnd() * 100000) + 0.5 + (rnd() - 0.5) * 0.002 : rnd() * 300000, c = LS.cap(x); if (RE.fmtTime(c) !== RE.fmtTime(x)) differs++; if (c === x) same++; else cut++; }
      say('cutting a time short never changes what is shown (200,000 times, a quarter of them right on the edge between two thousandths of a second)', differs === 0 && cut > 150000 && same > 0);
      say('...the digits that are compared are the digits of the time display', Array.from({ length: 2000 }, () => rnd() * 400000).every(x => { const t = RE.fmtTime(x), min = Math.floor(x / 60000); return LS.shown(x).split(':')[0] === String(min) && Number(LS.shown(x).split(':')[1]) === Number(t.split(':').pop()); }));
      say('a number that is not a number (nothing yet, infinity) is left as it is', LS.cap(null) === null && LS.cap(Infinity) === Infinity && LS.cap('x') === 'x' && LS.cap(5) === 5); }
  }
  run('delete state.settings.clubLogo');
  say('the shared race carries the row designs and the page offers them', sent.stat!.rowDesigns.length === 1 && body().innerHTML.includes('data-lbcell="0"') && body().innerHTML.includes('Wide rows'));
  const viaViewer = run<string>(`(() => { const V = LiveShare.viewer(); V.feedStatic(__sent.stat); V.feedDynamic(__sent.dyn, performance.now()); return Timing.content({ type: 'leaderboard', opt: { design: 'RD1' } }, V.shared(performance.now())).html; })()`);
  say('a viewer draws the leaderboard widget with the row design', viaViewer.includes('rrows') && viaViewer.includes('Alex') && viaViewer.includes('Sam') && !viaViewer.includes('<table'));
  const fits0 = ctx.__fits;
  run("state.settings.liveBoard = { design: 'RD1' }"); run<LiveTestFn>('LiveView.go')('board');
  say('Leaderboard page with a row design chosen shows the rows and hides the column choices', E('lv-board').innerHTML.includes('rrows') && !body().innerHTML.includes('data-lb="colLast"') && body().innerHTML.includes('value="RD1" selected'));
  say('...its text is fitted to the cells, and there is no size slider on that page', ctx.__fits > fits0 && !body().innerHTML.includes('Size of the rows'));
  run("state.settings.liveBoard = {}"); run<LiveTestFn>('LiveView.go')('board');
  const chg = (dataset: object, value: string, type?: string) => body().onchange({ target: { dataset, value, type } });
  const clk = (dataset: object) => body().onclick({ target: { closest: () => ({ dataset }) } });
  const boards = () => E('lv-board').innerHTML.split('class="lv-board"').slice(1);
  const cnt = (h: string, re: RegExp) => (h.match(re) || []).length;
  say('1.11.0: the page offers a grid: 24 squares to pick it (6 by 4), its size in words, and one cell with the classic table', cnt(body().innerHTML, /data-lbgrid=/g) === 24 && body().innerHTML.includes('1 column × 1 row') && body().innerHTML.includes('data-lbcell="0"') && boards().length === 1 && boards()[0].includes('<table class="lb">') && body().innerHTML.includes('data-lb="colLast"'));
  say('...the Customize list is closed when the page opens', body().innerHTML.includes('<details class="lv-opts"><summary>'));
  await clk({ lbgrid: '4,1' }); await wait(20);
  say('picking 4 columns by 1 row gives four cells: the board stays in the first, three are empty', body().innerHTML.includes('4 columns × 1 row') && cnt(body().innerHTML, /data-lbadd=/g) === 3 && boards().length === 1 && run('state.settings.liveGrid.cols') === 4 && run('state.settings.liveGrid.rows') === 1);
  say('...the grid is saved as a grid (the old settings are not touched), and the list stays open while you work in it', run('state.settings.liveGrid.boards.length') === 1 && body().innerHTML.includes('<details class="lv-opts" open>'));
  await chg({ lbadd: '2,1' }, 'RD1'); await wait(20);
  say('a row design for an empty cell makes a board there, next to the first', boards().length === 2 && boards()[0].includes('<table class="lb">') && boards()[1].includes('rrows') && boards()[1].includes('grid-column:2 / span 1') && cnt(body().innerHTML, /data-lbadd=/g) === 2);
  await chg({ lbadd: '3,1' }, '~classic'); await chg({ lbadd: '4,1' }, 'RD1'); await wait(20);
  say('four boards side by side, each in its own column', boards().length === 4 && E('lv-board').innerHTML.includes('grid-template-columns:repeat(4,minmax(0,1fr))') && boards().map((b: string) => b.includes('rrows') ? 'R' : 'C').join('') === 'CRCR' && cnt(body().innerHTML, /data-lbadd=/g) === 0);
  say('...with a cell of its own in the Customize list: the leaderboard of every board is chosen there', cnt(body().innerHTML, /data-lbcell="\d"/g) === 4 && body().innerHTML.includes('aria-label="Leaderboard in column 3, row 1"'));
  // places from .. to, per board
  const names = (h: string) => ['Alex', 'Sam'].filter(n => h.includes(n)).join();
  await clk({ lbsel: '0' }); await chg({ lb: 'from' }, '2', 'number'); await wait(20);
  say('board 1 with From place 2 shows the second place only; the other boards still show everybody', run('state.settings.liveGrid.boards[0].opt.from') === '2' && names(boards()[0]) !== '' && names(boards()[0]).split(',').length === 1 && names(boards()[2]).split(',').length === 2 && names(boards()[1]).split(',').length === 2);
  const second = names(boards()[0]);
  await chg({ lb: 'from' }, '', 'number'); await chg({ lb: 'to' }, '1', 'number'); await wait(20);
  say('...and with To place 1 the first place only', names(boards()[0]).split(',').length === 1 && names(boards()[0]) !== second);
  await chg({ lb: 'to' }, '', 'number'); await wait(20);
  say('...both empty: everybody again', names(boards()[0]).split(',').length === 2);
  { // 1.19.0: a board in the order of a value
    const seq = (h: string) => ['Alex', 'Sam'].map(n => [n, h.indexOf(n)] as [string, number]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]).map(x => x[0]).join();
    const raceOrder = seq(boards()[2]); // (a board that is not changed)
    say('1.19.0: every board has "Order by" with the race position chosen, and no "Best or worst on top" until a value is chosen', body().innerHTML.includes('id="lb-orderBy"') && body().innerHTML.includes('Race position (as the race runs)') && body().innerHTML.includes('Best lap') && body().innerHTML.includes('Championship points')
      && !body().innerHTML.includes('id="lb-orderDir"') && raceOrder.split(',').length === 2);
    await chg({ lb: 'orderBy' }, 'name'); await wait(20);
    say('...ordering board 1 by the driver name: saved in the settings of that board, the list opens "Best or worst on top", Alex first', run('state.settings.liveGrid.boards[0].opt.orderBy') === 'name' && body().innerHTML.includes('id="lb-orderDir"') && body().innerHTML.includes('value="name" selected') && body().innerHTML.includes('<details class="lv-opts" open>') && seq(boards()[0]) === 'Alex,Sam');
    await chg({ lb: 'orderDir' }, 'worst'); await wait(20);
    say('...Worst first turns it round (Sam first), and the other boards still follow the race', run('state.settings.liveGrid.boards[0].opt.orderDir') === 'worst' && seq(boards()[0]) === 'Sam,Alex' && seq(boards()[2]) === raceOrder);
    await chg({ lb: 'from' }, '2', 'number'); await wait(20);
    say('...and From place counts in that order: place 2 of Sam, Alex is Alex', seq(boards()[0]) === 'Alex');
    await chg({ lb: 'from' }, '', 'number'); await chg({ lb: 'orderBy' }, 'position'); await wait(20);
    say('...back to the race position: the board follows the race again and "Best or worst on top" is gone', seq(boards()[0]) === raceOrder && !body().innerHTML.includes('id="lb-orderDir"') && run('state.settings.liveGrid.boards[0].opt.orderBy') === 'position');
  }
  await clk({ lbsel: '1' }); await wait(20);
  say('the settings of another board are shown on its own button (a row design has no column choices)', body().innerHTML.includes('Board 2 (column 2, row 1)') && !body().innerHTML.includes('data-lb="colLast"') && body().innerHTML.includes('id="lb-from"') && body().innerHTML.includes('id="lb-to"'));
  await clk({ lbsel: '2' }); await wait(20);
  say('...and a classic board has them', body().innerHTML.includes('Board 3 (column 3, row 1)') && body().innerHTML.includes('data-lb="colLast"') && body().innerHTML.includes('id="lb-w"') && body().innerHTML.includes('id="lb-h"'));
  body().onchange({ target: { dataset: { lb: 'colLast' }, checked: true, type: 'checkbox' } }); await wait(20);
  say('...a column choice is for that board only', run('state.settings.liveGrid.boards[2].opt.colLast') === true && !run('state.settings.liveGrid.boards[0].opt.colLast') && boards()[2].includes('lb-last') && !boards()[0].includes('lb-last'));
  // boards that cover more cells
  say('a board that has another board next to it cannot be wider (only 1 is offered)', !/<select id="lb-w"[^>]*><option value="1" selected>1<\/option><option value="2"/.test(body().innerHTML));
  await chg({ lbspan: 'w' }, '2'); await wait(20);
  say('...and asking for it anyway changes nothing', boards().length === 4 && run('state.settings.liveGrid.boards[2].w') === 1);
  await chg({ lbcell: '3' }, ''); await wait(20);
  say('a leaderboard of "(empty)" takes the board out of its cell', boards().length === 3 && cnt(body().innerHTML, /data-lbadd=/g) === 1 && run('state.settings.liveGrid.boards.length') === 3);
  await clk({ lbsel: '2' }); await wait(20);
  say('...now that the cell next to it is free, the board can be wider', /<select id="lb-w"[^>]*><option value="1" selected>1<\/option><option value="2">2<\/option><\/select>/.test(body().innerHTML));
  await chg({ lbspan: 'w' }, '2'); await wait(20);
  say('a board over two columns: drawn once, over both', boards().length === 3 && boards()[2].includes('grid-column:3 / span 2') && cnt(body().innerHTML, /data-lbadd=/g) === 0);
  say('...and in the list of cells it is one cell, as wide as the board', body().innerHTML.includes('grid-column:3 / span 2;grid-row:1 / span 1"><select'));
  await clk({ lbgrid: '4,2' }); await wait(20);
  await chg({ lbspan: 'h' }, '2'); await wait(20);
  say('a taller board in a grid of two rows covers both', run('state.settings.liveGrid.boards[2].h') === 2 && boards()[2].includes('grid-row:1 / span 2') && cnt(body().innerHTML, /data-lbadd=/g) === 2);
  await clk({ lbgrid: '2,1' }); await wait(20);
  say('a smaller grid drops the boards outside it and cuts back what sticks out', boards().length === 2 && run('state.settings.liveGrid.cols') === 2 && run('state.settings.liveGrid.rows') === 1 && boards().every((b: string) => b.includes('span 1;grid-row:1 / span 1')));
  // the old two boards are read as a grid
  run("state.settings.liveGrid = undefined; state.settings.liveBoards = { count: 2, side: true }; state.settings.liveBoard = {}; state.settings.liveBoard2 = { design: 'RD1' }"); run<LiveTestFn>('LiveView.go')('board');
  say('the old settings (two boards side by side) are a grid of 2 columns until a grid is saved', body().innerHTML.includes('2 columns × 1 row') && boards().length === 2 && boards()[0].includes('<table class="lb">') && boards()[1].includes('rrows') && !body().innerHTML.includes('<details class="lv-opts" open>'));
  run("state.settings.liveBoards = { count: 2 }"); run<LiveTestFn>('LiveView.go')('board');
  say('...and two boards one under the other are 1 column and 2 rows', body().innerHTML.includes('1 column × 2 rows') && boards()[1].includes('grid-row:2 / span 1'));
  // a row design that is gone
  run("state.settings.liveBoards = {}; state.settings.liveBoard = { design: 'GONE' }"); run<LiveTestFn>('LiveView.go')('board');
  say('a board with a row design that does not exist any more is the classic table, and says so in its list', boards()[0].includes('<table class="lb">') && /<option value="~classic" selected>/.test(body().innerHTML));
  // no board at all
  run("state.settings.liveBoard = {}; state.settings.liveGrid = { cols: 2, rows: 1, boards: [{ c: 1, r: 1, w: 1, h: 1, opt: {} }] }"); run<LiveTestFn>('LiveView.go')('board');
  await chg({ lbcell: '0' }, ''); await wait(20);
  say('with no board in the grid the page says so, and the list says to pick one', E('lv-board').innerHTML.includes('No leaderboard in the grid yet') && body().innerHTML.includes('Pick a leaderboard for a cell') && cnt(body().innerHTML, /data-lbadd=/g) === 2 && boards().length === 0);
  await chg({ lbadd: '1,1' }, '~classic'); await wait(20);
  say('...and a leaderboard for a cell brings a board back', boards().length === 1 && boards()[0].includes('<table class="lb">'));
  run("state.settings.liveGrid = undefined; state.settings.liveBoards = {}; state.settings.liveBoard2 = undefined; state.settings.liveBoard = {}"); run<LiveTestFn>('LiveView.go')('board');
  say('...and back to the classic table', E('lv-board').innerHTML.includes('<table class="lb">') && body().innerHTML.includes('data-lb="colLast"'));
  { // the places in the widget itself (also for a viewer on a phone)
    const html = (o: object) => run<string>(`(() => { const V = LiveShare.viewer(); V.feedStatic(__sent.stat); V.feedDynamic(__sent.dyn, performance.now()); return Timing.content({ type: 'leaderboard', opt: ${JSON.stringify(o)} }, V.shared(performance.now())).html; })()`);
    const who = (h: string) => ['Alex', 'Sam'].filter(n => h.includes(n));
    say('the Leaderboard widget with From place and To place shows those places: the classic table', who(html({})).length === 2 && who(html({ from: 2 })).length === 1 && who(html({ to: 1 })).length === 1 && who(html({ from: 2 }))[0] !== who(html({ to: 1 }))[0] && who(html({ from: 3 })).length === 0);
    say('...and a row design', who(html({ design: 'RD1', from: 2 })).length === 1 && who(html({ design: 'RD1', to: 1 })).length === 1 && who(html({ design: 'RD1', from: 2 }))[0] !== who(html({ design: 'RD1', to: 1 }))[0] && who(html({ design: 'RD1' })).length === 2);
  }
  run<LiveTestFn>('LiveView.go')('driver');
  say('Driver stats page shows the picked driver with laps and best lap', E('lv-dstats').innerHTML.includes('Alex') && E('lv-dstats').innerHTML.includes('Best lap') && E('lv-dstats').innerHTML.includes('Laps'));
  // ---------- 1.36.0: the Driver stats grid ----------
  { const dh = () => E('lv-dstats').innerHTML, panel = () => E('lv-dgpanel').innerHTML, cellsIn = (h: string) => [...h.matchAll(/data-cell="(\w+)"/g)].map(m => m[1]), nQuiet = (h: string) => (h.match(/lv-dg quiet/g) || []).length;
    const dclk = (dataset: object) => body().onclick({ target: { closest: () => ({ dataset, disabled: false }) } }), dchg = (dataset: object, props = {}) => body().onchange({ target: { dataset, value: '', ...props } });
    const mine = () => run('state.settings.driverGrid'), saved = () => JSON.parse(JSON.stringify(run('state.settings.driverGrid') ?? null)), settle = () => wait(40);
    const getWas = api.getSettings; api.getSettings = async () => JSON.parse(JSON.stringify(run('state.settings'))); // (the stand-in keeps nothing: this one hands back what the page saved, as the app does)
    const fresh = async () => { run('state.settings.driverGrid = undefined; state.settings.driverLane = undefined; state.settings.driverRemember = undefined'); run<LiveTestFn>('LiveView.unmount')(); const h = document.createElement('div'); await run<LiveTestFn>('LiveView.mount')(h, {}); run<LiveTestFn>('LiveView.go')('driver'); await settle(); };
    await fresh();
    say('Driver stats: with no grid saved the default is drawn: the position, last lap, best lap, gap, laps to go, pit stop, flag and the lap list; the cells a plain race has nothing for are not there',
      cellsIn(dh()).join() === 'position,last,bestlap,gap,lapstogo,pitstop,flag,laplist' && !/data-cell="(swapsignal|swaptimer|fuel|damage|penalty)"/.test(dh()));
    say('...the position is in the first row and the lap list in the sixth; the penalty (the race has no penalties) is blank, the flag is the whole fifth row',
      dh().includes('data-cell="position" style="grid-column:1 / span 2;grid-row:1 / span 2') && dh().includes('data-cell="laplist" style="grid-column:1 / span 4;grid-row:6 / span 3') && nQuiet(dh()) === 1 && dh().includes('data-cell="flag" style="grid-column:1 / span 4;grid-row:5 / span 1'));
    say('...every cell has its label above the number, the lap list its list', dh().includes('<span class="muted">Position</span><strong>') && dh().includes('<span class="muted">Last lap</span>') && dh().includes('<span class="muted">Laps to go</span><strong>') && /<span class="muted">Lap list<\/span><div class="lv-laps">/.test(dh()) && dh().includes('Alex'));
    say('...the last lap and the best lap are the times of the car; laps to go is just the number', (() => { const m = /data-cell="last"[^>]*><span[^>]*>Last lap<\/span><strong>([^<]*)</.exec(dh()), b = /data-cell="bestlap"[^>]*><span[^>]*>Best lap<\/span><strong>([^<]*)</.exec(dh()), l = /data-cell="lapstogo"[^>]*><span[^>]*>Laps to go<\/span><strong>([^<]*)</.exec(dh());
      return m && b && l && /^\d+\.\d{3}$/.test(m[1]) && /^\d+\.\d{3}$/.test(b[1]) && /^\d+$/.test(l[1]); })());
    say('...Customize is a list of its own above the stats, closed to begin with; it says this layout is the default for all devices, and has the grid of 4 columns by 8 rows, a button for each of the 32 squares and for each of the 9 cells',
      body().innerHTML.includes('<details class="lv-opts" id="lv-dgtool"><summary>Customize</summary>') && panel().includes('This layout is the default for all devices') && panel().includes('4 columns × 8 rows') && cnt(panel(), /data-dggrid=/g) === 32 && cnt(panel(), /data-dgsel=/g) === 9);
    say('...the cell that is picked first (the position) needs nothing, so it says nothing about when it shows, and the cells are big, small or neither by the room they have', panel().includes('<legend>Position (column 1, row 1)</legend>') && !panel().includes('<p class="muted">Shows in') && dh().includes('lv-dg lv-stat big" data-cell="position"') && dh().includes('lv-dg lv-stat" data-cell="last"') && dh().includes('lv-dg lv-stat big list" data-cell="laplist"'));
    say('...the button to go back to the standard layout is there and cannot be used while nothing of your own is saved; lanes are remembered', panel().includes('data-dgreset="1" disabled>Use the standard layout again') && /data-dgremember="1" checked/.test(panel()));

    // the lane
    await dclk({ lane: '1' }); await settle();
    say('picking a lane shows that driver and is remembered by the device', dh().includes('Sam') && !dh().includes('>Alex<') && run('state.settings.driverLane') === 1 && body().innerHTML.includes('data-lane="1" aria-pressed="true"'));
    run<LiveTestFn>('LiveView.unmount')(); { const h = document.createElement('div'); await run<LiveTestFn>('LiveView.mount')(h, {}); run<LiveTestFn>('LiveView.go')('driver'); await settle(); }
    say('...and when the page is opened again the device is on that lane (not on the first one)', dh().includes('Sam') && body().innerHTML.includes('data-lane="1" aria-pressed="true"') && body().innerHTML.includes('data-lane="0" aria-pressed="false"'));
    await dchg({ dgremember: '1' }, { checked: false }); await settle();
    say('turning "Remember my lane" off forgets it', run('state.settings.driverRemember') === false && run('state.settings.driverLane') === null && !/data-dgremember="1" checked/.test(panel()));
    await dclk({ lane: '0' }); await settle(); await dclk({ lane: '1' }); await settle();
    say('...and the lanes picked after that are not remembered', run('state.settings.driverLane') === null);
    run<LiveTestFn>('LiveView.unmount')(); { const h = document.createElement('div'); await run<LiveTestFn>('LiveView.mount')(h, {}); run<LiveTestFn>('LiveView.go')('driver'); await settle(); }
    say('...so the page opens on the first lane', body().innerHTML.includes('data-lane="0" aria-pressed="true"') && dh().includes('Alex'));
    await dchg({ dgremember: '1' }, { checked: true }); await settle();
    say('...and turning it on again remembers the lane that is on now', run('state.settings.driverRemember') === true && run('state.settings.driverLane') === 0 && /data-dgremember="1" checked/.test(panel()));

    // Customize: the grid
    await fresh();
    await dclk({ dggrid: '2,2' }); await settle();
    say('a square of the picker makes a smaller grid: the cells that no longer fit are gone, the others are cut back, and it is saved as the grid of this device (a computer: of all)',
      saved().cols === 2 && saved().rows === 2 && saved().boards.map((b: { c: number; r: number; w: number; h: number; opt: { cell: string } }) => `${b.c}.${b.r}:${b.w}x${b.h}=${b.opt.cell}`).join() === '1.1:2x2=position' && panel().includes('2 columns × 2 rows') && cellsIn(dh()).join() === 'position');
    say('...the page draws it, the list stays on the page and the reset button can be used now', dh().includes('data-cell="position" style="grid-column:1 / span 2;grid-row:1 / span 2') && body().innerHTML.includes('id="lv-dgtool"') && /data-dgreset="1">Use the standard layout again/.test(panel()));
    await dclk({ dgsel: '1,1' });
    say('a cell of the map is picked: its settings are below, with its number, how many columns and rows it covers and its label', panel().includes('<legend>Position (column 1, row 1)</legend>') && panel().includes('<option value="position" selected>Position</option>') && /data-dgspan="w">.*<option value="2" selected>2<\/option>/.test(panel()) && /data-dglabel="1" checked/.test(panel()) && panel().includes('aria-pressed="true"') );
    await dchg({ dgshow: '1' }, { value: 'avglap' }); await settle();
    say('another number for the cell', saved().boards[0].opt.cell === 'avglap' && cellsIn(dh()).join() === 'avglap' && dh().includes('Average lap') && panel().includes('<legend>Average lap (column 1, row 1)</legend>'));
    await dchg({ dgspan: 'w' }, { value: '1' }); await settle();
    say('...fewer columns for it (and the same rows)', saved().boards[0].w === 1 && saved().boards[0].h === 2 && dh().includes('data-cell="avglap" style="grid-column:1 / span 1;grid-row:1 / span 2'));
    await dchg({ dgspan: 'h' }, { value: '1' }); await settle();
    say('...fewer rows (and the same columns), and a cell of one cell is small', saved().boards[0].w === 1 && saved().boards[0].h === 1 && dh().includes('lv-dg lv-stat small" data-cell="avglap" style="grid-column:1 / span 1;grid-row:1 / span 1'));
    await dchg({ dglabel: '1' }, { checked: false }); await settle();
    say('...without its label', saved().boards[0].opt.label === false && !dh().includes('Average lap') && !/data-dglabel="1" checked/.test(panel()));
    await dclk({ dgsel: '2,2' });
    say('an empty cell asks what it shows, and has no more settings', panel().includes('<legend>Empty cell (column 2, row 2)</legend>') && panel().includes('Pick what this cell shows') && !panel().includes('data-dgspan') && !panel().includes('data-dglabel'));
    await dchg({ dgshow: '1' }, { value: 'gap' }); await settle();
    say('...and a number for it makes a cell there', saved().boards.length === 2 && saved().boards[1].c === 2 && saved().boards[1].r === 2 && saved().boards[1].opt.cell === 'gap' && saved().boards[1].opt.label === true && cellsIn(dh()).join() === 'avglap,gap');
    await dchg({ dgshow: '1' }, { value: '' }); await settle();
    say('...(empty) takes the cell away again', saved().boards.length === 1 && cellsIn(dh()).join() === 'avglap' && panel().includes('<legend>Empty cell (column 2, row 2)</legend>'));
    const was = JSON.stringify(saved()); await dchg({ dgshow: '1' }, { value: '' }); await settle();
    say('...and (empty) for a cell that is empty changes nothing', JSON.stringify(saved()) === was);
    await dchg({ dgshow: '1' }, { value: 'bestlap' }); await dclk({ dgsel: '1,1' }); await settle();
    say('the list of numbers has every cell, in groups (none of the removed race systems)', ['Race', 'Car', 'Track', 'Other'].every(g => panel().includes(`<optgroup label="${g}">`)) && !panel().includes('<optgroup label="Swaps">') && cnt(panel(), /<option value="[a-z]+"/g) >= 19 && !panel().includes('<option value="swapsignal"') && !panel().includes('<option value="fuel"') && panel().includes('<option value="lights">Start lights</option>'));
    await dchg({ dgshow: '1' }, { value: 'nope' }); await settle();
    say('a number that is not one is no change', saved().boards[0].opt.cell === 'avglap');
    await dclk({ dgsel: '2,2' }); run<LiveTestFn>('LiveView.go')('rules'); run<LiveTestFn>('LiveView.go')('driver'); await settle();
    say('leaving the page and coming back closes Customize and picks the first cell again', body().innerHTML.includes('id="lv-dgtool"><summary>') && panel().includes('<legend>Average lap (column 1, row 1)</legend>'));
    await dclk({ dgreset: '1' }); await settle();
    say('the reset button goes back to the standard layout: the saved grid is dropped, and the page and the list show the default again', run('state.settings.driverGrid') === null && cellsIn(dh()).join() === 'position,last,bestlap,gap,lapstogo,pitstop,flag,laplist' && panel().includes('4 columns × 8 rows') && panel().includes('data-dgreset="1" disabled'));

    // a grid that is not much
    run('state.settings.driverGrid = 5'); await fresh_(); 
    say('a saved grid that is not a grid is not used: the default is', cellsIn(dh()).join() === 'position,last,bestlap,gap,lapstogo,pitstop,flag,laplist');
    run('state.settings.driverGrid = { cols: 2, rows: 2, boards: [] }'); await fresh_();
    say('a grid with no cells says so, and says how to put some in', dh().includes('Nothing in the grid yet. Open Customize') && cellsIn(dh()).length === 0 && cnt(panel(), /data-dgsel=/g) === 4 && panel().includes('aria-label="Empty cell, column 1, row 1"'));
    run('state.settings.driverGrid = { cols: 2, rows: 1, boards: [{ c: 1, r: 1, w: 2, h: 1, opt: { cell: "penalty", label: true } }] }'); await fresh_();
    say('a grid that has nothing to show in this race (penalties are off) says so', dh().includes('Nothing in the grid has anything to show in this race.') && nQuiet(dh()) === 0);
    run('state.settings.driverGrid = { cols: 2, rows: 1, boards: [{ c: 1, r: 1, w: 1, h: 1, opt: { cell: "penalty", label: true } }, { c: 2, r: 1, w: 1, h: 1, opt: { cell: "position", label: true } }, { c: 1, r: 2, w: 1, h: 1, opt: { cell: "nope" } }, { c: 1, r: 2, w: 1, h: 1, opt: { cell: "fuel" } }] }'); await fresh_();
    say('a cell that does not exist (also a cell of a removed system, fuel) is left out, a cell the race has nothing for is blank in a row that is drawn', cellsIn(dh()).join() === 'position' && nQuiet(dh()) === 1);

    run('state.settings.driverGrid = { cols: 4, rows: 3, boards: [' + [['position', 1, 1, 1, 3], ...['penalty', 'champpoints', 'distance', 'distleft'].map((k, i) => [k, 2 + i % 3, 1 + Math.floor(i / 3), 1, 1])].map(([k, c, r, w, h]) => `{ c: ${c}, r: ${r}, w: ${w}, h: ${h}, opt: { cell: '${k}', label: true } }`).join(',') + '] }'); await fresh_();
    say('in a plain race (no penalties, championship or lane lengths) four cells have nothing to show and are blank, the position is the only one that shows', cellsIn(dh()).join() === 'position' && nQuiet(dh()) === 4);

    // another device
    api.web = true; let ownNow = {}; api.ownSettings = () => ownNow;
    run('state.settings.driverGrid = { cols: 1, rows: 1, boards: [{ c: 1, r: 1, w: 1, h: 1, opt: { cell: "bestlap", label: true } }] }'); run<LiveTestFn>('LiveView.go')('rules'); run<LiveTestFn>('LiveView.go')('driver'); await settle();
    say('a phone that gets a grid from the computer draws it, and says it is the computer\'s (it is not the phone\'s own, so there is nothing to reset yet)', cellsIn(dh()).join() === 'bestlap' && panel().includes("You are using the computer's layout.") && /data-dgreset="1" disabled>Use the computer's layout again/.test(panel()));
    run('state.settings.driverGrid = undefined'); run<LiveTestFn>('LiveView.go')('rules'); run<LiveTestFn>('LiveView.go')('driver'); await settle();
    say('a phone that has no layout of its own says it uses the computer\'s, with a reset button that is not needed yet', panel().includes("You are using the computer's layout.") && panel().includes('data-dgreset="1" disabled>Use the computer&#39;s layout again') === false && /data-dgreset="1" disabled>Use the computer's layout again/.test(panel()));
    await dclk({ dggrid: '3,2' }); ownNow = { driverGrid: mine() }; await settle(); run<LiveTestFn>('LiveView.go')('rules'); run<LiveTestFn>('LiveView.go')('driver'); await settle();
    say('...a layout it keeps itself says "This device only"; the reset button works', panel().includes('This device only.') && !panel().includes('default for all devices') && /data-dgreset="1">Use the computer's layout again/.test(panel()) && saved().cols === 3);
    ownNow = {}; await dclk({ dgreset: '1' }); await settle();
    say('...and "Use the computer\'s layout again" drops it (the phone asks for null, which webapi.js takes out of its own settings)', run('state.settings.driverGrid') === null && cellsIn(dh()).join() === 'position,last,bestlap,gap,lapstogo,pitstop,flag,laplist');
    api.web = false; delete api.ownSettings;
    api.getSettings = getWas; run('state.settings.driverGrid = undefined; state.settings.driverLane = undefined; state.settings.driverRemember = undefined');
    run<LiveTestFn>('LiveView.unmount')(); { const h = document.createElement('div'); await run<LiveTestFn>('LiveView.mount')(h, {}); } run<LiveTestFn>('LiveView.go')('driver');
    async function fresh_() { run<LiveTestFn>('LiveView.go')('rules'); run<LiveTestFn>('LiveView.go')('driver'); await settle(); }
  }
  run<LiveTestFn>('LiveView.go')('rules');
  say('Racing rules page shows the rules', body().innerHTML.includes('No bumping'));
  // on another device (browser): the Race Director asks for the password first
  let authed = false; api.web = true; api.directorAuthed = () => authed; api.directorInfo = async () => ({ passwordSet: true });
  api.directorLogin = async (pw: string) => { if (pw !== 'pw') { const e: NodeJS.ErrnoException = new Error('wrong'); e.code = 'wrong'; throw e; } authed = true; };
  run<LiveTestFn>('LiveView.go')('director'); await wait(30);
  say('in a browser the Race Director page asks for the password', body().innerHTML.includes('id="lv-login"') && body().innerHTML.includes('type="password"') && !body().innerHTML.includes('data-cmd="start"'));
  document.getElementById('lv-pass').value = 'nope'; await E('lv-login').onsubmit({ preventDefault() {} }); await wait(20);
  say('a wrong password is explained', E('lv-loginmsg').textContent === 'Wrong password.' && !authed);
  document.getElementById('lv-pass').value = 'pw'; await E('lv-login').onsubmit({ preventDefault() {} }); await wait(20);
  say('the right password opens the Race Director', authed && body().innerHTML.includes('data-cmd="start"'));
  authed = false; api.directorInfo = async () => ({ passwordSet: false }); run<LiveTestFn>('LiveView.go')('director'); await wait(30);
  say('with no password set the page says it is for the main computer only', body().innerHTML.includes('main computer') && !body().innerHTML.includes('type="password"'));
  delete api.web; run<LiveTestFn>('LiveView.go')('rules');
  cbs.dyn.forEach((f) => f(plain(sent.dyn))); say('a new message from the race repaints without errors', true);
  race.finish(); await wait(100);
  { // the pages still open when the race data cannot be fetched (they used to stay blank and fail)
    const realGet = api.liveGet; api.liveGet = async () => { throw new Error('host not reachable'); };
    let err = null; try { await run<LiveTestFn>('LiveView.mount')(document.createElement('div'), {}); } catch (x) { err = x; }
    say('the Live Race pages open even when the race data cannot be fetched', !err && body().innerHTML.includes('lv-tiles')); api.liveGet = realGet;
  }
  { // the seven tiles draw the pictures of icons.js, the same ones the tabs use, at the size they always had (the Tokens tile went with the Time Token Sessions)
    const ids = ['timing', 'board', 'results', 'driver', 'database', 'rules', 'director'];
    await run<LiveTestFn>('LiveView.mount')(host, {}); const tiles = body().innerHTML;
    const badge = '<span class="lv-badge">Control</span>', control = (id: string) => id === 'director';
    const hasTileIcon = (id: string) => id === 'results'
      ? tiles.includes('<button class="lv-tile" data-go="results"><svg class="trophy" viewBox="0 0 24 24" width="40" height="40"')
      : tiles.includes(`<button class="lv-tile${control(id) ? ' special' : ''}" data-go="${id}">${control(id) ? badge : ''}<svg class="lv-ico" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${run(`Icons.PATHS.${id}`)}</svg><strong>`);
    say('the Live Race page has seven tiles, each with its own picture (40 pixels; the Results tile uses its gold trophy) in front of the title', (tiles.match(/<button class="lv-tile( special)?"/g) || []).length === 7 && ids.every(hasTileIcon) && !tiles.includes('data-go="tokens"'));
    say('the Race Director tile is the special one: a Control badge and the class special, and no other tile has either', (tiles.match(/lv-tile special/g) || []).length === 1 && (tiles.match(/class="lv-badge"/g) || []).length === 1 && ['director'].every(id => tiles.includes(`<button class="lv-tile special" data-go="${id}">${badge}`)) && ['timing', 'board', 'driver', 'database', 'rules'].every(id => tiles.includes(`<button class="lv-tile" data-go="${id}">`)));
    { const css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'styles.css'), 'utf8');
      say('...the style sheet tints the special tile and header with the theme accent (so it follows every theme), and draws the badge in the accent colours', /\.lv-tile\.special\{[^}]*border-left:4px solid var\(--accent\)[^}]*color-mix\(in srgb,var\(--accent\)/.test(css) && /\.lv-head\.special\{[^}]*border-left:4px solid var\(--accent\)[^}]*color-mix/.test(css) && /\.lv-badge\{[^}]*background:var\(--accent-fill,var\(--accent\)\);color:var\(--on-accent\)/.test(css)); }
    for (const id of ['director']) { run<LiveTestFn>('LiveView.go')(id); say(`...the ${id} page has a tinted header with the Control badge and a way back`, host.innerHTML.includes('class="lv-head special"') && host.innerHTML.includes(badge) && host.innerHTML.includes('id="lv-back"')); }
    for (const id of ['timing', 'board', 'results', 'driver', 'rules']) { run<LiveTestFn>('LiveView.go')(id); say(`...and the ${id} page keeps the plain header`, host.innerHTML.includes('class="lv-head"') && !host.innerHTML.includes('lv-badge')); }
    run<LiveTestFn>('LiveView.go')('board');
    // the shared race of this test may still be racing, be in its review (over, not saved yet) or have finished by now (it depends on how fast
    // the computer is; 2.5.0: a slow Mac on GitHub was in the review): the line shows whichever phase it is in, as a pill, and the screen reader gets the same words
    const stLine = () => E('lv-stline'), stSr = () => E('lv-status');
    const stParts = () => (stLine() && stLine().innerHTML.match(/^<span class="lv-st-t">Shared · Race on Living room · 9 laps<\/span><span class="lv-st-ph" data-phase="(running|review|finished)">(Racing|Race review|Finished)<\/span>$/)) || null;
    for (let i = 0; i < 150 && !stParts(); i++) await wait(20);
    const stM = stParts();
    const stOk = host.innerHTML.includes('<div class="lv-titles"><strong class="lv-title">Leaderboard</strong><span class="lv-sr" id="lv-status" role="status">') && host.innerHTML.includes('id="lv-stline" aria-hidden="true"') && !!stM && ({ running: 'Racing', review: 'Race review', finished: 'Finished' } as Record<string, string>)[stM[1]] === stM[2] && stSr().textContent === 'Shared · Race on Living room · 9 laps · ' + stM[2];
    say('2.4.0 Live Pages: the bar of a page has the page over the race (the words of the status for a screen reader, a line with the phase as a pill for the eye: "Racing", "Race review" or "Finished")' + (stOk ? '' : ` [line: ${stLine() && stLine().innerHTML} | status: ${stSr() && stSr().textContent}]`), stOk);
    run<LiveTestFn>('LiveView.go')('driver'); say('...on Driver stats every driver is a pill with the number of the lane in its lane colour (Alex lane 1 red, Sam lane 2 blue)', body().innerHTML.includes('<button class="btn" data-lane="0" aria-pressed="true" style="--c:#e5484d" aria-label="Alex, lane 1"><i>1</i>Alex</button>') && body().innerHTML.includes('style="--c:#3b82f6" aria-label="Sam, lane 2"><i>2</i>Sam</button>'));
    run<LiveTestFn>('LiveView.go')('tiles');
    say('...and the Database and Racing rules tiles show the same pictures as the Database and Racing Rules tabs', ['database', 'rules'].every(id => tiles.includes(run(`Icons.PATHS.${id}`)) && run(`TAB_ICONS.${id}`) === id));
  }
  race.close(); sent.stat = null; sent.dyn = null; await run<LiveTestFn>('LiveView.mount')(host, {}); run<LiveTestFn>('LiveView.go')('timing');
  say('with no race running the pages say so', body().innerHTML.includes('No race is running'));
  run<LiveTestFn>('LiveView.unmount')();

  console.log(fails ? fails + ' LIVE PAGE TESTS FAILED' : 'ALL LIVE PAGE TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
