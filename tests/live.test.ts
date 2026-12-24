// The Live Race pages (liveview.ts) and the link that feeds them (liveshare.ts), with a race shared by a stand-in for the window that runs it, against a stand-in for the app window.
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
  stat(): any; // any: wire data (the static part it was fed)
}
/** liveshare.ts LiveShare as the test calls it on its own. */
interface LiveTestShare {
  sender(): { pack(cx: object, now: number): unknown; reset(): void };
  applyDynamic(state: unknown, m: unknown): LiveTestApplied;
  viewer(): LiveTestViewer;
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
const vm = require('vm'),
  fs = require('fs'),
  path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'main/schema.js');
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
const saved: [SF.NewSession, SF.NewLap[]][] = [];
const sent: LiveTestSent = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0, fresh: false, full: new Set() },
  leftRace: (() => void)[] = [],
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
  onLiveClosed: (f: () => void) => {
    leftRace.push(f);
    return () => {};
  },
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
  saveSession: async (s: SF.NewSession, l: SF.NewLap[]) => {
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
  'speed.js',
  'carstats.js',
  'viewset.js',
  'picture.js',
  'uiscale.js',
  'depth.js',
  'theme.js',
  'banner.js',
  'icons.js',
  'avatars.js',
  'picmemo.js',
  'widgets.js',
  'frame.js',
  'widgetview.js',
  'backdrop.js',
  'audiocalls.js',
  'announcer.js',
  'sound.js',
  'timing.js',
  'richtext.js',
  'canvas.js',
  'liveshare.js',
  'widgetpreview.js',
  'padui.js',
  'liveview.js',
  'setupwords.js',
  'formui.js',
  'railform.js',
  'database.js',
  'landing.js',
  'race.js',
  'undo.js',
  'editordata.js',
  'editor.js',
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

(async () => {
  await wait(50);
  // ---------- the sender and the receiver of the changing part (liveshare.ts) ----------
  {
    const LS = run<LiveTestShare>('LiveShare'),
      wire = (m: unknown) => JSON.parse(JSON.stringify(m)),
      make = (at: number, o: object = {}) => ({
        raceId: 'a',
        phase: 'running',
        frame: { at: at * 1000, tree: { green: false, shotClockLeftUs: at }, lane: {} },
        bookVer: 1,
        book: { slips: ['s1'] },
        rows: [],
        show: { view: '' },
        ...o
      });
    const S = LS.sender(),
      m1 = wire(S.pack(make(0), 0));
    say(
      'the first message of a sender has the book of slips with it, and a receiver with nothing builds the state from it',
      m1.book.slips.length === 1 && LS.applyDynamic(null, m1).ok
    );
    say('when only the clocks moved, nothing is sent', S.pack(make(300), 300) === null);
    const m2 = wire(S.pack(make(1100), 1100));
    say(
      '...but a message goes out every second, without the book, so that the clocks of the other screens stay right',
      m2 && !('book' in m2) && m2.seq === 2
    );
    let st = LS.applyDynamic(LS.applyDynamic(null, m1).state, m2);
    say('...the receiver puts the book it has with it', st.ok && st.state.seq === 2 && st.state.book.slips[0] === 's1');
    const m3 = wire(S.pack(make(1150, { phase: 'between' }), 1150));
    say('a change is sent at once', m3 && m3.phase === 'between' && !('book' in m3));
    st = LS.applyDynamic(st.state, m3);
    say('a message that is older than the state is ignored (it is in there already)', LS.applyDynamic(st.state, m2).stale === true);
    const m4 = wire(S.pack(make(1200, { bookVer: 2, book: { slips: ['s1', 's2'] } }), 1200)),
      m5 = wire(S.pack(make(1250, { bookVer: 2, book: { slips: ['s1', 's2'] }, phase: 'review' }), 1250));
    say('a new slip sends the whole book', m4.book.slips.length === 2 && !('book' in m5));
    say(
      'a missed message with a new book is noticed (the next one does not fit), instead of being shown with the old slips',
      !LS.applyDynamic(st.state, m5).ok
    );
    say('...and a message of another race does not fit either', !LS.applyDynamic(st.state, { ...m5, raceId: 'b', bookVer: 1 }).ok);
    S.reset();
    say('after reset() everything is sent again (the app asked for it)', 'book' in wire(S.pack(make(1260, { bookVer: 2 }), 1260)));
    const V = LS.viewer();
    V.feedStatic({ raceId: 'a' });
    const drew = V.feedDynamic(m1, 1000),
      missed = V.feedDynamic(m5, 1300);
    say('a viewer that misses a message does not draw it, and says it needs the whole state', drew && !missed && V.needsSync());
    say('...given the whole state it carries on', V.feedDynamic(m4, 1400) && !V.needsSync() && V.feedDynamic(m5, 1450));
    V.feedStatic({ raceId: 'a' });
    say(
      'a window that opens late and is handed one of the small messages cannot use it, and knows it',
      !V.feedDynamic(m2, 1500) && V.needsSync()
    );
  }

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
  const dragSend = run<LiveTestFn>('LiveShare.sender')() as { pack(c: object, now: number): unknown };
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
  api.liveStatic({
    raceId: 'drag1',
    title: 'Club Final Night',
    layout: run('DragLayouts.make("match")'),
    look: '',
    lanes: 2,
    imageSets: []
  });
  pushDrag(sample.frame);
  ctx.__sent = sent;
  say(
    'the changing part is small enough to send often: no pictures or layout in it',
    !('layout' in sent.last!) && !JSON.stringify(sent.last).includes('data:image')
  );
  {
    const logo = (stat: string, opt: string) =>
      run<string>(
        `(() => { const V = LiveShare.viewer(); V.feedStatic({ ...__sent.stat, ${stat} }); V.feedDynamic(__sent.dyn, performance.now()); return Timing.content({ type: 'logo', opt: ${opt} }, V.shared(performance.now())).html; })()`
      );
    say(
      'a viewer draws a Logo widget without a picture with the club logo, and one with a picture of its own with that',
      logo("clubLogo: 'data:CLUB'", '{}').includes('data:CLUB') &&
        logo("clubLogo: 'data:CLUB'", "{ image: 'data:OWN' }").includes('data:OWN') &&
        !logo("clubLogo: 'data:CLUB'", "{ image: 'data:OWN' }").includes('data:CLUB')
    );
  }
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
    leftRace.forEach(f => f());
    say('a race that is left: the landing page of a phone says that no race is running', E('lv-air').innerHTML.includes('Off air'));
    run<LiveTestFn>('LiveView.go')('timing');
    say('...and Race timing is empty', body().innerHTML.includes('No race is running'));
    pushDrag(sample.frame, { phase: 'between' });
    run<LiveTestFn>('LiveView.go')('tiles');
    say('...until that computer sends a race again', E('lv-air').innerHTML.includes('Club Final Night'));
    pushDrag({ ...sample.frame, at: sample.frame.at + 1 }); // (a newer picture: the race is on again)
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
      '...shows the result screen while the race window has one up',
      body().innerHTML.includes('drr-tvfit') && /<em>wins<\/em>/.test(body().innerHTML)
    );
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
