// The Live Race pages (liveview.ts) and the link that feeds them (liveshare.ts), with a lap race shared by a stand-in for the window that runs it, against a stand-in for the app window.
// (The race window itself is the drag window: drag-window.test.ts.)
// A message of the live share as the stand-in link passed it on (JSON) is wire data: each kind (static part, changing part, a command) has its own fields.
/** What the race window shared through the api stand-in: the messages as they were sent, and the whole state they make (merge). */
interface LiveTestSent extends SF.ScreenTestSent<any, any, any> {
  // any: wire data (the static part, read deep by the checks); any: wire data (the whole changing state, read deep by the checks); any: wire data (the messages as they were sent)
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
const vm = require('vm'),
  fs = require('fs'),
  path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
let fails = 0;
process.on('unhandledRejection', (e: unknown) => {
  console.log('UNHANDLED:', (e as Error).stack || (e as Error).message);
  process.exit(1);
});
const fakeStyle = () => ({
  borderRadius: '',
  get cssText(): string {
    return (this as Record<string, string>)._cssText || '';
  },
  set cssText(text) {
    (this as Record<string, string>)._cssText = text;
    for (const field of text.split(';')) {
      const colon = field.indexOf(':');
      if (colon < 0) continue;
      const k = field
        .slice(0, colon)
        .trim()
        .replace(/-([a-z])/g, (_: string, c: string) => c.toUpperCase());
      (this as Record<string, string>)[k] = field.slice(colon + 1).trim();
    }
  }
});
const mk = (): SF.ScreenTestElement =>
  new Proxy(
    {
      innerHTML: '',
      style: fakeStyle(),
      dataset: {},
      hidden: false,
      value: '',
      checked: false,
      disabled: false,
      classList: { add() {}, remove() {}, toggle() {} }
    },
    {
      get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()),
      set: (t, k, v) => {
        (t as Record<string | symbol, unknown>)[k] = v;
        return true;
      }
    }
  );
const els: Record<string, SF.ScreenTestElement> = {};
const keyListeners = new Set<LiveKeyListener>();
const document: LiveTestDocument = {
  addEventListener(t: string, f: LiveKeyListener) {
    if (t === 'keydown') keyListeners.add(f);
  },
  removeEventListener(t: string, f: LiveKeyListener) {
    if (t === 'keydown') keyListeners.delete(f);
  },
  querySelector: () => mk(),
  querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk()),
  documentElement: { dataset: {}, style: { setProperty() {} } },
  body: {
    contains: () => true,
    appended: [] as SF.ScreenTestElement[],
    appendChild(e: SF.ScreenTestElement) {
      this.appended.push(e);
      const body = this;
      try {
        e.parentNode = {
          removeChild(c: SF.ScreenTestElement) {
            body.appended = body.appended.filter(x => x !== c);
            return c;
          }
        };
      } catch (x) {
        /* not settable */
      }
      return e;
    }
  },
  createElement: () => mk()
};
const store: LiveTestStore = {
  tracks: [
    { id: 't1', name: 'Living room', lanes: 2 },
    { id: 't4', name: 'Big track', lanes: 4 }
  ],
  drivers: [
    { id: 'd1', name: 'Alex', nickname: 'Speedy', flag: 'NL' },
    { id: 'd2', name: 'Sam' },
    { id: 'd3', name: 'Kim' },
    { id: 'd4', name: 'Lee' }
  ],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i })),
  racesetups: [],
  layouts: [],
  rowdesigns: [],
  sessions: [],
  laps: []
};
const saved: [LiveSavedSession, LiveSavedLap[]][] = [];
const sent: LiveTestSent = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0, fresh: false, full: new Set() },
  cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] },
  cmds: LiveTestCommand[] = []; // what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const plain = (d: { seq?: number }) => {
  const x = { ...d };
  delete x.seq;
  return x;
}; // a whole state without a message number (what an older race window sends): always accepted
const api: any = {
  liveStatic: (s: unknown) => {
    sent.stat = JSON.parse(JSON.stringify(structuredClone(s)));
    sent.dyn = null;
    sent.last = null;
    sent.fresh = true;
  },
  livePush: (d: unknown) => {
    const m: unknown = JSON.parse(JSON.stringify(structuredClone(d)));
    sent.last = m;
    sent.log.push(m);
    if (sent.fresh) {
      sent.full.add(m);
      sent.fresh = false;
    } // any: test fake (the app interface: its functions are wrapped and more are added by name below). (the first message after a static part holds the whole lists: a heat race shares its static part again when the last heat is recorded, 1.68.0)
    sent.n++;
    const r = merge(sent.dyn, m);
    if (r.ok) {
      if (!r.stale) sent.dyn = r.state;
    } else {
      sent.dyn = null;
      sent.gaps++;
    }
  },
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })),
  onLive: (f: SF.ScreenTestListener) => {
    cbs.dyn.push(f);
    return () => {};
  },
  onLiveStatic: (f: SF.ScreenTestListener) => {
    cbs.stat.push(f);
    return () => {};
  },
  liveOpen: async () => ({ second: true }),
  windowFullscreen: async (on: boolean) => ({ on: !!on, was: false }),
  liveCommand: (c: LiveTestCommand) => {
    cmds.push(c);
    cbs.cmd.forEach(f => f(JSON.parse(JSON.stringify(c))));
  },
  onCommand: (f: SF.ScreenTestListener) => {
    cbs.cmd.push(f);
    return () => {
      cbs.cmd = cbs.cmd.filter(x => x !== f);
    };
  },
  schema: async () => schema,
  getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }),
  setSettings: async (p: Record<string, unknown>) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }),
  dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])),
  customFields: async () => [],
  linkedLaps: async () => 0,
  saveSession: async (s: LiveSavedSession, l: LiveSavedLap[]) => {
    saved.push([s, l]);
  },
  add: async () => ({}),
  update: async () => ({}),
  remove: async () => {}
};
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = {
  ...console,
  expected: false,
  seen: 0,
  error: (...a: unknown[]) => {
    if (appConsole.expected) {
      appConsole.seen++;
      return;
    }
    console.log(
      'FAIL the app reported an error: ' +
        a
          .map(x => (x && (x as Error).stack) || x)
          .join(' ')
          .slice(0, 300)
    );
    fails++;
  }
};
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) {
  const f = api[k];
  if (typeof f === 'function')
    api[k] = (...x: unknown[]) => {
      x.forEach(v => {
        if (typeof v !== 'function') structuredClone(v);
      });
      return f(...x);
    };
}
const ctx = vm.createContext({
  document,
  api,
  console: appConsole,
  Intl,
  URL,
  Image: function () {},
  confirm: () => true,
  alert() {},
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  performance
});
ctx.__ready = true;
ctx.window = ctx;
ctx.addEventListener = () => {};
ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand([
  'listnum.js',
  'racelimit.js',
  'multiclass.js',
  'engine.js',
  'heats.js',
  'rotation.js',
  'championship.js',
  'champpoints.js',
  'season.js',
  'speed.js',
  'distance.js',
  'stats.js',
  'homestats.js',
  'carstats.js',
  'viewset.js',
  'picture.js',
  'uiscale.js',
  'depth.js',
  'theme.js',
  'banner.js',
  'icons.js',
  'delta.js',
  'avatars.js',
  'picmemo.js',
  'boardorder.js',
  'allinone.js',
  'chartextras.js',
  'chartwidgets.js',
  'widgets.js',
  'frame.js',
  'laphighlights.js',
  'widgetview.js',
  'backdrop.js',
  'audiocalls.js',
  'announcer.js',
  'sound.js',
  'timing.js',
  'rows.js',
  'richtext.js',
  'canvas.js',
  'liveshare.js',
  'widgetpreview.js',
  'review.js',
  'resultsview.js',
  'adjustpad.js',
  'rotationwords.js',
  'championshipwords.js',
  'rotationdrag.js',
  'padui.js',
  'livegrid.js',
  'homegrid.js',
  'homecards.js',
  'liveview.js',
  'setupwords.js',
  'systemwords.js',
  'formui.js',
  'railform.js',
  'database.js',
  'landing.js',
  'race.js',
  'undo.js',
  'editordata.js',
  'editor.js',
  'charteditor.js',
  'rotationui.js',
  'championshipui.js',
  'audiostudio.js',
  'audioedit.js',
  'widgetbuilder.js',
  'transferui.js',
  'themeui.js',
  'hardware.js',
  'trackmate.js',
  'hardwareui.js',
  'app.js'
]))
  vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx),
  E = (id: string) => document.getElementById(id);
const say: (m: string, c: unknown, ...note: unknown[]) => void = (m, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const rows = (...ids: (number | string)[]) => ids.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));

/** A lap race shared with the other windows the way a race window does it: the engine, the sender of liveshare.ts and the api link. */
const shareRace = (setup: Record<string, unknown>, track: SF.Track, r: { driverId: string; carId: string }[], title: string) => {
  const RE = run<LiveTestEngine>('RaceEngine'),
    LS = run<LiveTestShare>('LiveShare'),
    raceId = 'shared' + Math.random().toString(36).slice(2),
    sender = LS.sender();
  const eng = RE.createRace({
    type: 'race',
    laps: setup.laps,
    endRule: 'all',
    minLap: 20,
    entries: r.map((x, lane) => ({
      lane,
      ...x,
      driverName: store.drivers.find(d => d.id === x.driverId)!.name,
      carName: 'Car' + (lane + 1)
    }))
  });
  const bests = { flash: new Map(), bestAll: Infinity, bestAllName: '', bestBy: new Map() };
  let phase = 'ready';
  const push = () => {
    const t = performance.now(),
      msg = sender.pack({ raceId, eng, phase, calling: false, lights: 5, heat: null, champ: null, now: t, ...bests }, t);
    if (msg) api.livePush(msg);
  };
  api.liveStatic(
    LS.packStatic({
      raceId,
      title,
      eng,
      setup,
      layout: run('Widgets.defaultLayout()'),
      track,
      lanes: track.lanes,
      rowDesigns: store.rowdesigns,
      clubLogo: run('state.settings.clubLogo'),
      base: { personal: new Map(), track: Infinity, trackName: '' }
    })
  );
  push();
  const beat = setInterval(push, 100);
  return {
    start() {
      eng.start(performance.now());
      phase = 'running';
      push();
    },
    cross(lane: number) {
      eng.cross(lane, performance.now());
      push();
    },
    finish() {
      phase = 'finished';
      push();
    },
    close: () => clearInterval(beat)
  };
};

(async () => {
  await wait(50);
  // ---------- batch H: the race shared with the Live Race pages ----------
  const sharedRaceLogStart = sent.log.length;
  run("state.settings.clubLogo = 'data:image/png;base64,CLUBLOGO'");
  ctx.__fits = 0;
  run('(() => { const f = Rows.fitText; Rows.fitText = (r, m) => { __fits++; return f(r, m); }; })()');
  store.rowdesigns = [{ ...run<object>('Rows.defaultDesign()'), id: 'RD1', name: 'Wide rows' }];
  const race = shareRace(
    { name: 'Shared', sessionType: 'race', laps: 9, endRule: 'all' },
    store.tracks[0],
    rows(1, 2),
    'Shared · Race on Living room · 9 laps'
  );
  say(
    'the static part of a shared race reaches the other windows',
    !!sent.stat && sent.stat.title.includes('Shared') && sent.stat.lanes === 2 && sent.stat.cfg.entries.length === 2
  );
  race.start();
  await wait(60);
  race.cross(0);
  await wait(60);
  race.cross(1);
  await wait(60);
  race.cross(0);
  await wait(200);
  say(
    'and the changing part many times',
    sent.n > 3 && sent.dyn!.cars[0].laps.length === 2 && sent.dyn!.cars[1].laps.length === 1 && sent.dyn!.phase === 'running'
  );
  say(
    'the changing part is small: no pictures or layout in it',
    JSON.stringify(sent.dyn).length < 2500 &&
      JSON.stringify(sent.last).length < 2500 &&
      !('layout' in sent.dyn!) &&
      !('layout' in sent.last!)
  );
  // ---- the changing part sends only what changed: new laps, and only when something happened ----
  say(
    'the first message after the static part holds everything of the lists (from 0), and the messages are numbered one after the other',
    sent.log.length > 1 &&
      sent.log[0].cars.every((c: LiveWireCar) => c.laps.from === 0 && c.bad.from === 0) &&
      sent.log[0].events.from === 0 &&
      sent.log.every((m, i: number) => i === 0 || m.seq === sent.log[i - 1].seq + 1 || m.raceId !== sent.log[i - 1].raceId)
  );
  // Earlier scenarios include accelerated simulations and corrections, which can
  // legitimately send more than two laps in a batch. Check this controlled race.
  const sharedRaceMessages = sent.log.slice(sharedRaceLogStart);
  say(
    'after that a message holds the new laps only: one, or two that came within the same tenth of a second (a lap list is never sent again, however long)',
    sharedRaceMessages
      .filter(m => !sent.full.has(m))
      .every(m => m.cars.every((c: LiveWireCar) => c.laps.tail.length <= 2 && c.bad.tail.length <= 2)) &&
      sharedRaceMessages.some(m => m.cars.some((c: LiveWireCar) => c.laps.tail.length === 1))
  );
  say('the app (here: the test stand-in for it) never lost track of the messages of the race window', sent.gaps === 0);
  {
    const n0 = sent.n;
    await wait(1500);
    const dn = sent.n - n0;
    say('a quiet race sends about one message a second (the clocks of the other screens run by themselves in between)', dn >= 1 && dn <= 3);
  }
  ctx.__sent = sent;
  say('the shared race carries the picture sets', Array.isArray(sent.stat!.imageSets));
  say('the shared race carries the club logo', sent.stat!.clubLogo === 'data:image/png;base64,CLUBLOGO');
  say(
    'a viewer draws a Logo widget without a picture with the club logo, and one with a picture of its own with that',
    run<string[]>(
      `(() => { const V = LiveShare.viewer(); V.feedStatic(__sent.stat); V.feedDynamic(__sent.dyn, performance.now()); const S = V.shared(performance.now()); return [Timing.content({ type: 'logo', opt: {} }, S).html, Timing.content({ type: 'logo', opt: { image: 'data:OWN' } }, S).html]; })()`
    )
      .join('|')
      .match(/CLUBLOGO.*\|.*data:OWN/) &&
      !run<string[]>(
        `(() => { const V = LiveShare.viewer(); V.feedStatic(__sent.stat); V.feedDynamic(__sent.dyn, performance.now()); return Timing.content({ type: 'logo', opt: { image: 'data:OWN' } }, V.shared(performance.now())).html; })()`
      ).includes('CLUBLOGO')
  );
  {
    const st = run<{ cfg: { type: string; laps: number; entries: unknown[] } }>(
      `LiveShare.packStatic({ eng: { cfg: { type: 'race', laps: 5, rnd: Math.random, entries: [{ lane: 0 }] } }, base: { personal: new Map(), track: Infinity, trackName: '' } })`
    );
    let cloned = true;
    try {
      structuredClone(st);
    } catch {
      cloned = false;
    }
    say(
      '1.9.1: the engine settings sent to the other windows hold no function (a random generator can not travel through Electron: "An object could not be cloned"), the other settings stay',
      cloned && !('rnd' in st.cfg) && st.cfg.type === 'race' && st.cfg.laps === 5 && st.cfg.entries.length === 1
    );
  }
  {
    // the damage factor of a car (a field of the car that is kept) is not sent for a game system any more: a car sends no damage figures
    const RE = run<LiveTestEngine>('RaceEngine'),
      LS = run<LiveTestShare>('LiveShare'),
      wire = (m: unknown) => JSON.parse(JSON.stringify(m));
    const r = RE.createRace({
      type: 'timed',
      duration: 600,
      minLap: 800,
      entries: [0, 1].map(i => ({
        lane: i,
        driverId: 'd' + i,
        carId: 'c' + i,
        driverName: 'D' + i,
        carName: 'C' + i,
        damageFactor: i ? 2 : 1
      }))
    });
    r.start(0);
    const cx = (t: number) => ({
      raceId: 'x',
      eng: r,
      phase: 'running',
      calling: false,
      lights: 5,
      heat: null,
      flash: new Map(),
      bestAll: Infinity,
      bestAllName: '',
      bestBy: new Map(),
      now: t,
      champ: null
    });
    const m1 = wire(LS.sender().pack(cx(1000), 1000)),
      st = LS.packStatic({ eng: r, base: { personal: new Map(), track: Infinity, trackName: '' } });
    say(
      'no damage figures go to the other windows (the Damage System is gone), and the settings of the race have no damage rules',
      m1.cars.every((c: LiveWireCar) => !('dmg' in c) && !('repairs' in c) && !('dmgLvl' in c)) && !st.cfg.damage
    );
  }
  say(
    'a race that is shared without a club logo sends none',
    run(
      `LiveShare.packStatic({ eng: __sent.stat.cfg && { cfg: __sent.stat.cfg }, base: { personal: new Map(), track: Infinity, trackName: '' } }).clubLogo`
    ) === ''
  );
  {
    // ---- the sender and the receiver of the changing part, on their own ----
    const RE = run<LiveTestEngine>('RaceEngine'),
      LS = run<LiveTestShare>('LiveShare'),
      wire = (m: unknown) => JSON.parse(JSON.stringify(m));
    const entries = [0, 1].map(i => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i, carName: 'C' + i }));
    const mkRace = (laps = 0) => {
      const r = RE.createRace({ type: 'practice', entries, minLap: 800 });
      r.start(0);
      for (let k = 0; k < laps; k++) {
        r.cross(0, 5000 + k * 6000 + ((k * k) % 97) + 0.123456);
        r.cross(1, 5500 + k * 6100 + 0.7 * (k % 3) + ((k * k) % 89));
      }
      return r;
    };
    const cx = (r: SF.Race, t: number, extra = {}) => ({
      raceId: 'x',
      eng: r,
      phase: 'running',
      calling: false,
      lights: 5,
      heat: null,
      flash: new Map(),
      bestAll: Infinity,
      bestAllName: '',
      bestBy: new Map(),
      now: t,
      champ: null,
      ...extra
    });
    const lapsOf = (st: { cars: LiveStateCar[] }) => st.cars.map((c: LiveStateCar) => c.laps);
    const r1 = mkRace(30),
      S1 = LS.sender(),
      m1 = wire(S1.pack(cx(r1, 200000), 200000)),
      a1 = LS.applyDynamic(null, m1);
    say(
      'the first message of a sender holds all the laps, and a receiver with nothing builds the state from it',
      m1.seq === 1 &&
        m1.cars.every((c: LiveWireCar) => c.laps.from === 0 && c.laps.tail.length === 30) &&
        a1.ok &&
        lapsOf(a1.state).every((l: number[]) => l.length === 30) &&
        a1.state.cars[0].laps[0] === 5000.123 &&
        a1.state.cars[0].laps[1] === LS.cap(r1.cars[0].laps[1])
    );
    say(
      '...the state is what packDynamic gives (the whole thing in one go)',
      JSON.stringify(a1.state.cars.map((c: LiveStateCar) => [c.laps, c.bad])) ===
        JSON.stringify(wire(LS.packDynamic(cx(r1, 200000))).cars.map((c: LiveStateCar) => [c.laps, c.bad]))
    );
    say(
      'when nothing changes, nothing is sent (not even once, after the message that told the change)',
      S1.pack(cx(r1, 200100), 200100) === null && S1.pack(cx(r1, 200200), 200200) === null && S1.pack(cx(r1, 200900), 200900) === null
    );
    const hb = wire(S1.pack(cx(r1, 201000), 201000));
    say(
      '...but a small message goes out every second, with no laps in it, so that the clocks of the other screens stay right',
      hb &&
        hb.seq === 2 &&
        hb.sentNow === 201000 &&
        hb.cars.every((c: LiveWireCar) => c.laps.from === 30 && c.laps.tail.length === 0) &&
        JSON.stringify(hb).length < 2500
    );
    r1.cross(0, 300000);
    const m3 = wire(S1.pack(cx(r1, 300050), 300050));
    say(
      'a new lap is sent at once, and only that lap',
      m3 &&
        m3.cars[0].laps.from === 30 &&
        m3.cars[0].laps.tail.length === 1 &&
        m3.cars[1].laps.tail.length === 0 &&
        m3.cars[0].bad.tail.length === 1
    );
    const long = mkRace(3000),
      SL = LS.sender(),
      big = wire(SL.pack(cx(long, 1e7), 1e7));
    long.cross(0, 1e7 + 5000);
    const oneMore = wire(SL.pack(cx(long, 1e7 + 5100), 1e7 + 5100));
    say(
      'however long the race, a new lap makes a small message: 3000 laps a car, and the message is under 2.5 KB (all of it would be over 50 KB)',
      JSON.stringify(oneMore).length < 2500 &&
        JSON.stringify(wire(LS.packDynamic(cx(long, 1e7)))).length > 50000 &&
        big.cars[0].laps.tail.length === 3000
    );
    {
      // many messages in a row: the receiver always ends up with the laps of the race
      const r = mkRace(2),
        S = LS.sender();
      let st = null,
        all = true,
        n = 0,
        t = 20000;
      for (let k = 0; k < 150; k++) {
        t += 3000 + (k % 7) * 100;
        r.cross(k % 2, t);
        if (k % 5 === 0) r.cross((k + 1) % 2, t + 900);
        const m = S.pack(cx(r, t + 1), t + 1);
        if (m) {
          const a = LS.applyDynamic(st, wire(m));
          if (!a.ok) all = false;
          else st = a.state;
          n++;
        }
      }
      say(
        '150 messages one after the other: the receiver has exactly the laps of the race (also the flags of too slow laps), and none was refused',
        all &&
          n > 100 &&
          JSON.stringify(lapsOf(st)) === JSON.stringify(r.cars.map(c => c.laps.map(LS.cap))) &&
          JSON.stringify(st.cars.map((c: LiveStateCar) => c.bad)) === JSON.stringify(r.cars.map(c => c.bad))
      );
    }
    {
      // a lap removed from the middle (the race gets one lap fewer)
      const r = mkRace(10),
        S = LS.sender(),
        a = LS.applyDynamic(null, wire(S.pack(cx(r, 100000), 100000)));
      r.removeLap(0, 3, true);
      const m = wire(S.pack(cx(r, 100100), 100100)),
        b = LS.applyDynamic(a.state, m);
      say(
        'a lap taken out of the middle: the message says from where the list is different, and the receiver has the same list again',
        m.cars[0].laps.from === 3 &&
          m.cars[0].laps.tail.length === 6 &&
          m.cars[1].laps.tail.length === 0 &&
          b.ok &&
          b.state.cars[0].laps.length === 9 &&
          JSON.stringify(lapsOf(b.state)) === JSON.stringify(r.cars.map((c: SF.Car) => c.laps.map(LS.cap)))
      );
      r.setInvalid(1, 2, true);
      const m2 = wire(S.pack(cx(r, 100200), 100200)),
        c2 = LS.applyDynamic(b.state, m2);
      say(
        'a lap marked invalid is a change too (the list of invalid laps is small and is sent whole)',
        m2 && c2.ok && JSON.stringify(c2.state.cars[1].invalid) === '[2]'
      );
    }
    {
      // an entry in the race log is a change by itself
      const r = mkRace(3),
        S = LS.sender();
      S.pack(cx(r, 40000), 40000);
      r.events.push({ type: 'call', car: 0, t: 40100 } as SF.RaceEvent); // (a deliberately partial event: the race log entry has only what the sender compares)
      const m = wire(S.pack(cx(r, 40200), 40200));
      say(
        'a new entry in the race log is a change by itself (no lap, nothing else): it is sent at once, and only that entry',
        m && m.events.tail.length === 1 && m.events.from === 0 && m.cars.every((c: LiveWireCar) => c.laps.tail.length === 0) && m.seq === 2
      );
      const m2 = wire(S.pack(cx(r, 40300), 40300));
      r.events.push({ type: 'callend', car: 0, t: 40400 } as SF.RaceEvent);
      const m3 = wire(S.pack(cx(r, 40500), 40500)); // (a deliberately partial event, as above)
      say(
        '...and the next entry is sent as an addition to the log, not the whole log again',
        m2 === null && m3.events.from === 1 && m3.events.tail.length === 1 && m3.events.tail[0].type === 'callend'
      );
    }
    {
      // a race does not send swap keys (Endurance is gone)
      const plain = wire(LS.sender().pack(cx(mkRace(3), 40000), 40000));
      say(
        'a race does not send the swap keys at all',
        plain.cars.every((c: LiveWireCar) => !('en' in c) && !('swapLaps' in c))
      );
    }
    {
      // a message that is missed
      const r = mkRace(5),
        S = LS.sender(),
        a = LS.applyDynamic(null, wire(S.pack(cx(r, 50000), 50000)));
      r.cross(0, 60000);
      const lost = wire(S.pack(cx(r, 60001), 60001));
      r.cross(1, 61000);
      const next = wire(S.pack(cx(r, 61001), 61001));
      const bad = LS.applyDynamic(a.state, next);
      say(
        'a message that was missed is noticed (the next one does not fit), instead of being applied to a list that lacks a lap',
        !bad.ok && bad.state === a.state
      );
      {
        // a lost message that removed a lap and added one: the list is as long as before, so only the numbers can tell
        const r2 = mkRace(10),
          S2 = LS.sender(),
          a2 = LS.applyDynamic(null, wire(S2.pack(cx(r2, 80000), 80000)));
        r2.removeLap(0, 3, true);
        r2.cross(0, 90000);
        const lost2 = wire(S2.pack(cx(r2, 90001), 90001));
        r2.cross(1, 91000);
        const next2 = wire(S2.pack(cx(r2, 91001), 91001));
        say(
          'a lost message is also noticed when the lists are as long as they were (a lap removed and one added): by the numbers of the messages',
          lost2.cars[0].laps.from === 3 &&
            next2.cars[0].laps.from === 10 &&
            next2.cars[0].laps.tail.length === 0 &&
            !LS.applyDynamic(a2.state, next2).ok &&
            LS.applyDynamic(a2.state, lost2).ok
        );
      }
      const odd = wire(next);
      odd.seq = a.state.seq + 1;
      odd.cars[0].laps.from = 8; // numbered right, but its list continues a list that is longer than the one the receiver has
      say(
        '...and so is a message that has the right number but a list that continues after entries the receiver does not have',
        !LS.applyDynamic(a.state, odd).ok
      );
      const V = LS.viewer();
      V.feedStatic(
        wire(
          LS.packStatic({
            raceId: 'x',
            title: 'T',
            eng: { cfg: r.cfg },
            setup: {},
            layout: {},
            track: {},
            lanes: 2,
            base: { personal: new Map(), track: Infinity, trackName: '' }
          })
        )
      );
      const ok1 = V.feedDynamic(wire(a.state), 1000),
        okMiss = V.feedDynamic(next, 2000);
      say('a viewer that misses a message does not draw it, and says it needs the whole state', ok1 && !okMiss && V.needsSync());
      const whole = LS.applyDynamic(null, wire(LS.packDynamic(cx(r, 61001)))),
        ok3 = V.feedDynamic({ ...wire(whole.state), seq: next.seq }, 3000);
      say(
        '...given the whole state it carries on, and the engine of the viewer has the laps of the race',
        ok3 &&
          !V.needsSync() &&
          JSON.stringify(V.engine().cars.map((c: SF.Car) => c.laps)) === JSON.stringify(r.cars.map((c: SF.Car) => c.laps.map(LS.cap)))
      );
      r.cross(0, 70000);
      const after = wire(S.pack(cx(r, 70001), 70001));
      after.seq = next.seq + 1; // the sender is a few messages further than that state, as it would be in the real thing
      const stale = V.feedDynamic(wire(lost), 4000);
      say('a message that is older than the state is ignored (it is in there already)', !stale && !V.needsSync());
      const V2 = LS.viewer();
      V2.feedStatic(V.stat());
      say(
        'a window that opens late and is handed one of the small messages (not the whole state) cannot use it, and knows it',
        !V2.feedDynamic(next, 1) && V2.needsSync() && V2.engine().cars.every((c: SF.Car) => c.laps.length === 0)
      );
    }
    {
      // a new race, and a new start of the sender
      const r = mkRace(4),
        S = LS.sender();
      S.pack(cx(r, 10000), 10000);
      r.cross(0, 20000);
      S.pack(cx(r, 20001), 20001);
      const n1 = wire(S.pack(cx(r, 20002, { raceId: 'y' }), 20002));
      say(
        'for another race (another id) the first message holds everything again',
        n1 && n1.raceId === 'y' && n1.cars.every((c: LiveWireCar) => c.laps.from === 0)
      );
      S.reset();
      const n2 = wire(S.pack(cx(r, 20003, { raceId: 'y' }), 20003));
      say(
        '...and after reset() as well (the app asked for everything again)',
        n2 && n2.cars.every((c: LiveWireCar) => c.laps.from === 0) && n2.cars[0].laps.tail.length === r.cars[0].laps.length
      );
    }
    {
      // 3 decimals
      const r = mkRace(0);
      r.cross(0, 5000);
      r.cross(0, 5000 + 6713.334441091514);
      r.cross(1, 5100.123456789);
      r.cross(1, 11000.7654321);
      const m = wire(LS.sender().pack(cx(r, 12000.123456789), 12000.123456789));
      say(
        'numbers are sent with 3 decimals at most (the lap time 6713.334441091514 as 6713.334)',
        m.cars[0].laps.tail[1] === 6713.334 &&
          m.cars.every((c: LiveWireCar) =>
            c.laps.tail.every((v: number) => String(v).split('.')[1] === undefined || String(v).split('.')[1].length <= 3)
          ) &&
          m.sentNow === 12000.123
      );
      let seed = 99,
        rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296,
        differs = 0,
        cut = 0,
        same = 0;
      for (let i = 0; i < 200000; i++) {
        const x = i % 4 === 0 ? Math.floor(rnd() * 100000) + 0.5 + (rnd() - 0.5) * 0.002 : rnd() * 300000,
          c = LS.cap(x);
        if (RE.fmtTime(c) !== RE.fmtTime(x)) differs++;
        if (c === x) same++;
        else cut++;
      }
      say(
        'cutting a time short never changes what is shown (200,000 times, a quarter of them right on the edge between two thousandths of a second)',
        differs === 0 && cut > 150000 && same > 0
      );
      say(
        '...the digits that are compared are the digits of the time display',
        Array.from({ length: 2000 }, () => rnd() * 400000).every(x => {
          const t = RE.fmtTime(x),
            min = Math.floor(x / 60000);
          return LS.shown(x).split(':')[0] === String(min) && Number(LS.shown(x).split(':')[1]) === Number(t.split(':').pop());
        })
      );
      say(
        'a number that is not a number (nothing yet, infinity) is left as it is',
        LS.cap(null) === null && LS.cap(Infinity) === Infinity && LS.cap('x') === 'x' && LS.cap(5) === 5
      );
    }
  }
  run('delete state.settings.clubLogo');
  // ---------- the pages of a drag race: the sample event, sent the way the drag window sends it ----------
  const Sample = require('../renderer/dragsample.js'),
    sample = Sample.play({ moment: 'finish', t: Sample.length('finish') });
  const book = require('../renderer/dragscreen.js').bookOf(sample.ses, {
    cars: Sample.CARS,
    classes: Sample.CLASSES,
    labels: sample.frame.labels,
    club: '',
    recordUs: null
  });
  const dragSend = run<LiveTestFn>('LiveShare.dragSender')() as { pack(c: object, now: number): unknown };
  const pushDrag = (frame: object, o: object = {}) => {
    const m = dragSend.pack(
      {
        raceId: 'drag1',
        phase: 'review',
        frame,
        bookVer: 1,
        book,
        rows: [],
        show: { view: '' },
        over: false,
        canUndo: false,
        notice: '',
        acks: [],
        ...o
      },
      performance.now()
    );
    if (m) {
      api.livePush(m);
      cbs.dyn.forEach(f => f(plain(m)));
    }
  };
  race.close();
  api.liveStatic({
    drag: true,
    raceId: 'drag1',
    title: 'Club Final Night',
    layout: run('DragLayouts.make("match")'),
    look: '',
    lanes: 2,
    imageSets: []
  });
  pushDrag(sample.frame);
  const names = (['L', 'R'] as const).map(l => String(sample.frame.lane[l].name));
  const host = document.createElement('div');
  // (the box of a page: what is drawn in the inner box of a phone page counts as the page)
  const inner = mk(),
    box = E('lv-body');
  box.firstElementChild = mk();
  box.querySelector = (sel: string) => (sel === '[data-dph-in]' ? inner : box.innerHTML.includes(sel.slice(1)) ? mk() : null);
  const body = () => ({ innerHTML: box.innerHTML + (box.innerHTML.includes('data-dph-in') ? inner.innerHTML : '') });
  await run<LiveTestFn>('LiveView.mount')(host, {});
  const pages = ['timing', 'board', 'slips', 'pairs', 'database', 'rules', 'director', 'dial'];
  say(
    'the Live Race landing page has a tile for every page of a drag race, and none that counts laps',
    pages.every(p => body().innerHTML.includes(`data-go="${p}"`)) && !/data-go="driver"|\blaps?\b/i.test(body().innerHTML)
  );
  say('...with the race on air on top', E('lv-air').innerHTML.includes('Club Final Night'));
  {
    const cls = new Set(),
      hostC: SF.ScreenTestBox = {
        innerHTML: '',
        classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c), contains: (c: string) => cls.has(c) }
      };
    await run<LiveTestFn>('LiveView.mount')(hostC, {});
    say(
      'the landing page of Live Race keeps its bar and is not the clean page',
      !cls.has('lv-clean') && E('lv-body').innerHTML.includes('lv-desk')
    );
    run<LiveTestFn>('LiveView.go')('timing');
    say(
      'the Race timing page of a running race is the clean page: the widgets in a full window view, no bar',
      cls.has('lv-clean') &&
        !cls.has('lv-show') &&
        E('lv-body').innerHTML.includes('class="fullview"') &&
        E('lv-body').innerHTML.includes('id="lv-canvas"')
    );
    say('...and it is as large as the window allows', /100vh - 0px/.test(E('lv-canvas').style.width));
    say(
      '...with the widgets of the layout and without any button',
      run<LiveTestNode[]>('LiveView.nodes()').length > 5 &&
        run<LiveTestNode[]>('LiveView.nodes()').every(n => !run<(type: string) => SF.WidgetKind>('Widgets.def')(n.w.type).button)
    );
    hostC.onpointermove();
    say('a movement of the pointer shows the bar', cls.has('lv-show'));
    hostC.onpointerdown();
    say('so does a touch (a phone has no pointer to move)', cls.has('lv-show'));
    await wait(2700);
    say('...and it goes away again after a moment', !cls.has('lv-show') && cls.has('lv-clean'));
    run<LiveTestFn>('LiveView.go')('board');
    say('the other pages have their bar as before', !cls.has('lv-clean') && !cls.has('lv-show'));
    run<LiveTestFn>('LiveView.go')('timing');
    hostC.onpointermove();
    run<LiveTestFn>('LiveView.unmount')();
    say(
      'leaving the Live Race pages takes the clean look and the pointer handling away',
      !cls.has('lv-clean') && !cls.has('lv-show') && hostC.onpointermove === null && hostC.onpointerdown === null
    );
    await run<LiveTestFn>('LiveView.mount')(host, {}); // (the page that follows uses its own host)
  }
  for (const p of ['board', 'slips', 'pairs', 'dial', 'results', 'rules']) {
    run<LiveTestFn>('LiveView.go')(p);
    say(
      `the ${p} page draws with a plain header, and nothing in it is missing (undefined, NaN)`,
      body().innerHTML.length > 40 &&
        !/undefined|NaN/.test(body().innerHTML) &&
        host.innerHTML.includes('class="lv-head"') &&
        !host.innerHTML.includes('lv-badge')
    );
  }
  say('the Racing rules page shows the rules', body().innerHTML.includes('No bumping'));
  run<LiveTestFn>('LiveView.go')('director');
  say(
    'the Race Director page: the pair, the commands, and a tinted header with the Control badge and a way back',
    names.every(n => body().innerHTML.includes(n)) &&
      /accept/i.test(body().innerHTML) &&
      host.innerHTML.includes('class="lv-head special"') &&
      host.innerHTML.includes('id="lv-back"')
  );
  say(
    'the bar names the race and its phase, for the eye and for a screen reader; no lap words',
    E('lv-stline').innerHTML.includes('Club Final Night') &&
      E('lv-status').textContent.startsWith('Club Final Night · ') &&
      !/\blaps?\b|heat finished/i.test(E('lv-status').textContent + body().innerHTML)
  );
  // on another device (browser): the Race Director asks for the password first
  let authed = false;
  api.web = true;
  api.directorAuthed = () => authed;
  api.directorInfo = async () => ({ passwordSet: true });
  api.directorLogin = async (pw: string) => {
    if (pw !== 'pw') {
      const e: NodeJS.ErrnoException = new Error('wrong');
      e.code = 'wrong';
      throw e;
    }
    authed = true;
  };
  run<LiveTestFn>('LiveView.go')('director');
  await wait(30);
  say(
    'in a browser the Race Director page asks for the password, and shows none of its commands before that',
    body().innerHTML.includes('id="lv-login"') && body().innerHTML.includes('type="password"') && !/accept/i.test(body().innerHTML)
  );
  document.getElementById('lv-pass').value = 'nope';
  await E('lv-login').onsubmit({ preventDefault() {} });
  await wait(20);
  say('a wrong password is explained', E('lv-loginmsg').textContent === 'Wrong password.' && !authed);
  document.getElementById('lv-pass').value = 'pw';
  await E('lv-login').onsubmit({ preventDefault() {} });
  await wait(20);
  say('the right password opens the Race Director', authed && /accept/i.test(body().innerHTML));
  authed = false;
  api.directorInfo = async () => ({ passwordSet: false });
  run<LiveTestFn>('LiveView.go')('director');
  await wait(30);
  say(
    'with no password set the page says it is for the main computer only',
    body().innerHTML.includes('main computer') && !body().innerHTML.includes('type="password"')
  );
  delete api.web;
  {
    // the pages still open when the race data cannot be fetched (they used to stay blank and fail)
    const realGet = api.liveGet;
    api.liveGet = async () => {
      throw new Error('host not reachable');
    };
    let err = null;
    try {
      await run<LiveTestFn>('LiveView.mount')(document.createElement('div'), {});
    } catch (x) {
      err = x;
    }
    say('the Live Race pages open even when the race data cannot be fetched', !err && body().innerHTML.includes('lv-desk'));
    api.liveGet = realGet;
  }
  {
    // the second screen: the race screen, the result screen while the race window has one up, and the race screen again
    await run<LiveTestFn>('LiveView.mount')(host, { second: true });
    say('the second screen opens on Race timing while a race is on', body().innerHTML.includes('id="lv-canvas"'));
    pushDrag(sample.frame, { show: { view: 'result', runId: '' } });
    say(
      '...shows the result screen while the race window has one up', body().innerHTML.includes('drr-tvfit') && /<em>wins<\/em>/.test(body().innerHTML));
    pushDrag(sample.frame, { show: { view: '' } });
    say('...and the race screen again after it', body().innerHTML.includes('id="lv-canvas"'));
    run<LiveTestFn>('LiveView.unmount')();
  }
  sent.stat = null;
  sent.dyn = null;
  await run<LiveTestFn>('LiveView.mount')(host, {});
  run<LiveTestFn>('LiveView.go')('timing');
  say('with no race running the pages say so', body().innerHTML.includes('No race is running'));
  run<LiveTestFn>('LiveView.unmount')();

  console.log(fails ? fails + ' LIVE PAGE TESTS FAILED' : 'ALL LIVE PAGE TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
