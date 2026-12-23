let fails = 0,
  reachedEnd = false;
process.on('exit', code => {
  if (code === 0 && !reachedEnd) {
    console.log('FAIL the test stopped before its end (something waited for ever)');
    process.exitCode = 1;
  }
});
process.on('unhandledRejection', (e: unknown) => {
  console.log('UNHANDLED:', (e as { stack: string }).stack.split('\n').slice(0, 6).join('\n'));
  process.exit(1);
});
/** a device in the list the main process sends with api.onHwChoose (a COM port or a USB device) */
interface EchoDevice {
  displayName?: string;
  portName?: string;
  portId: string;
  vendorId?: number;
  productId?: number;
}
/** the page's handler of api.onHwChoose: it shows the devices and answers when one is picked */
type EchoChooser = (kind: string, list: EchoDevice[]) => Promise<unknown>;
/** the counts of an editor's undo history (history.stats() of renderer/undo.ts) */
interface EchoUndoStats {
  undo: number;
  redo: number;
  chars: number;
  pictures: number;
}
/** an editor's undo history (renderer/undo.ts), as far as the tests read it */
interface EchoHistory {
  stats(): EchoUndoStats;
  canUndo(): boolean;
}
/** a field of a schema (state.schema.<entity>.fields, from schema.js) as these tests read it */
interface DSchemaField extends SF.SchemaPickFieldDef {
  min?: number;
  unit?: string;
  labelFt?: string;
  hintFt?: string;
}
/** the page's isShown (database/fields.ts): whether a field of a form shows, by the values of the form */
type DIsShown = (f: DSchemaField, get: (key: string) => unknown) => boolean;
const vm: typeof import('vm') = require('vm'),
  fs: typeof import('fs') = require('fs');
const R = require('path').join(__dirname, '..') + '/';
const schema = require(R + 'main/schema.js');
/** a handler the page adds to the fake window or document */
type FakeListener = (ev?: unknown) => void;
/** the fake document the page scripts run against (below); the tests swap some of its members */
interface FakeDocument {
  addEventListener: (t: string, f: FakeListener) => void;
  removeEventListener: (t: string, f: FakeListener) => void;
  querySelector: (sel: string) => unknown;
  querySelectorAll: (sel: string) => unknown[];
  getElementById: (id: string) => SF.ScreenTestElement;
  documentElement: {
    dataset: Record<string, string>;
    style: { props: Record<string, string>; setProperty(k: string, v: string): void };
  };
  body: { contains?: (n: unknown) => boolean; appendChild?: (n: unknown) => void };
  createElement: (tag: string) => unknown;
  activeElement?: unknown;
  execCommand?: (...a: unknown[]) => unknown;
}
const els: Record<string, SF.ScreenTestElement> = {};
const mk = (): SF.ScreenTestElement =>
  new Proxy(
    {
      innerHTML: '',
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
  ) as SF.ScreenTestElement;
const document: FakeDocument = {
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => mk(),
  querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk()),
  documentElement: {
    dataset: {},
    style: {
      props: {},
      setProperty(k: string, v: string) {
        this.props[k] = v;
      }
    }
  },
  body: { contains: () => true, appendChild() {} },
  createElement: () => mk()
};
/** a call of the fake app interface that changed something (api.setSettings, api.add, api.update below) */
type FakeCall = [kind: 'settings' | 'add' | 'update', ...args: any[]]; // any: test fake (a settings patch, a record or an id, by the kind of call; the tests read it as that kind)
/** a step of the export, import or backup pages (the fake api below) */
type FakeTransfer = [step: string, ...args: unknown[]];
/** the fake app interface: a stand-in for every api call the page makes; the tests swap them */
interface FakeApi {
  [call: string]: (...args: any[]) => any; // any: test fake (a stand-in takes what its app call takes); any: test fake (and returns what it returns)
}
const store: Record<string, SF.RecordBase[]> = {
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }],
  drivers: [],
  slotcars: [],
  racesetups: [{ id: 'r1', name: 'Friday', sessionType: 'race', track: 't1', laps: 10, layout: '', layout2: '' }],
  layouts: [],
  rowdesigns: [],
  imagesets: [],
  audiosets: [],
  customwidgets: [],
  sessions: [],
  laps: []
};
const calls: FakeCall[] = [];
const exported: [html: string, name: string][] = [];
let exportResult: { saved: boolean; path?: string } = { saved: true, path: 'C:/Reports/x.pdf' };
let bkResult: {
  ok: boolean;
  file?: string;
  date?: string;
  appVersion?: string;
  counts?: Record<string, number>;
  laps?: number;
  error?: string;
} = {
  ok: true,
  file: 'b.json',
  date: '2026-10-11T10:00:00Z',
  appVersion: '0.44.0',
  counts: { tracks: 2, layouts: 1 },
  laps: 30
};
const xfer: FakeTransfer[] = [];
let importResult: { ok: boolean; file?: string; summary?: Record<string, { count: number; names: string[] }>; error?: string } = {
  ok: true,
  file: 'my.json',
  summary: { layouts: { count: 1, names: ['Main'] }, tracks: { count: 2, names: ['A', 'B'] } }
};
const opened = [];
const zooms: number[] = [];
const customDefs: Record<string, Partial<SF.CustomFieldDef>[]> = {};
let depsResult = {};
const voiceCalls = [];
let voiceHost: Error | { windows: boolean; os: string; parts: { title: string; lines: string[] }[] } = {
  windows: true,
  os: 'win32 10.0.26220',
  parts: [
    { title: 'Windows registry, Speech_OneCore voices', lines: ['MSTTS_V110_enUS_DavidM'] },
    { title: 'Windows Runtime voices (name | language | id)', lines: ['Microsoft David | en-US | HKEY_LOCAL_MACHINE\\X'] }
  ]
};
// Match settings:set: a saved patch returns all settings, preserving unrelated view choices.
const api: FakeApi = {
  voiceReport: async () => {
    voiceCalls.push(1);
    if (voiceHost instanceof Error) throw voiceHost;
    return JSON.parse(JSON.stringify(voiceHost));
  },
  setZoom: (f: number) => {
    zooms.push(f);
  },
  exportDeps: async () => depsResult,
  exportData: async (p: unknown, d: unknown) => {
    xfer.push(['export', p, d]);
    return { saved: true, path: 'C:/x.json', counts: { tracks: 1 } };
  },
  importOpen: async () => importResult,
  importApply: async () => {
    xfer.push(['apply']);
    return { layouts: 1, tracks: 2 };
  },
  importCancel: async () => {
    xfer.push(['cancel']);
  },
  backupSave: async () => {
    xfer.push(['bksave']);
    return { saved: true, path: 'C:/b.json' };
  },
  backupOpen: async () => bkResult,
  backupRestore: async () => {
    xfer.push(['bkrestore']);
    return { safety: 'C:/s.json' };
  },
  backupCancel: async () => {
    xfer.push(['bkcancel']);
  },
  liveOpen: async () => {
    opened.push(1);
  },
  exportPdf: async (html: string, name: string) => {
    exported.push([html, name]);
    return exportResult;
  },
  schema: async () => schema,
  getSettings: async () => ({ theme: 'dark' }),
  setSettings: async (p: SF.Settings) => {
    calls.push(['settings', p]);
    return { ...vm.runInContext('state.settings', ctx), ...p };
  },
  dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])),
  getRecord: async (e: string, id: string) => JSON.parse(JSON.stringify((store[e] || []).find(r => r.id === id) || null)),
  customFields: async (e: string) => customDefs[e] || [],
  linkedLaps: async () => 0,
  add: async (e: string, item: Record<string, unknown>) => {
    const row = { ...item, id: 'L' + (store[e].length + 1) };
    store[e].push(row);
    calls.push(['add', e, item]);
    return row;
  },
  update: async (e: string, id: string, p: Record<string, unknown>) => {
    calls.push(['update', e, id, p]);
    const r = store[e].find(x => x.id === id);
    Object.assign(r!, p);
    return r;
  },
  remove: async (e: string, id: string) => {
    store[e] = store[e].filter(x => x.id !== id);
  }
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
  navigator: {},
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
const listeners: Record<string, FakeListener[]> = {};
ctx.window = ctx;
ctx.addEventListener = (t: string, f: FakeListener) => {
  (listeners[t] = listeners[t] || []).push(f);
};
ctx.removeEventListener = (t: string, f: FakeListener) => {
  listeners[t] = (listeners[t] || []).filter(x => x !== f);
};
const errors = [];
// every script of the app, as index.html loads them, but for the ones that work on real page elements only (this page is a stand-in that keeps html as text;
// they are optional for the pages they belong to, and have tests of their own)
const NEEDS_A_PAGE = [
  'webapi.js',
  'editorcanvas.js',
  'garage.js',
  'carmakers.js',
  'database/garageactions.js',
  'generalpage.js',
  'settingsoverview.js',
  'settingspage.js',
  'settingssheet.js',
  'systemsheet.js'
];
for (const f of require('./renderer-scripts.cjs').order.filter((f: string) => !NEEDS_A_PAGE.includes(f))) {
  const keepInterval = ctx.setInterval;
  if (['mainbar.js', 'helpdesk.js'].includes(f)) ctx.setInterval = () => 0; // (2.4.0: the main menu's own timer redraws the bar every half second; the test draws the status lights when it reads them)
  try {
    vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
  } catch (e: unknown) {
    errors.push(f + ': ' + (e as Error).message);
  } finally {
    ctx.setInterval = keepInterval;
  }
}
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx),
  E = (id: string) => document.getElementById(id);
const realResize = ctx.resizeImage; // (some tests below replace it; this one is the page's own)
const say: (m: string, c: unknown, detail?: unknown) => void = (m, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
(async () => {
  /** a widget of the layout being edited: placed, so it has its place in the grid (widgets below) */
  type EdPlacedWidget = SF.Widget & { x: number; y: number };
  /** the editor's main box as the panel-fitting tests fake it (mainEl below): its panels, the form round it, and where it starts */
  interface EdMainEl {
    children: unknown[];
    parentElement: unknown;
    top?: number;
    getBoundingClientRect: () => { top?: number };
  }
  /** the room under a box, as the faked getComputedStyle gives it (fake below) */
  interface EdBoxStyle {
    paddingBottom: string;
    marginBottom: string;
    borderBottomWidth: string;
  }
  /** what a test pointer event changes from the plain one (ptr below): where it is, the keys held, and what was pressed */
  interface EdPtrOver {
    clientX?: number;
    clientY?: number;
    shiftKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
    target?: { dataset: Record<string, string>; closest: () => { dataset: Record<string, string> } | null };
  }
  await new Promise(r => setTimeout(r, 50));
  say('all scripts load without errors', errors.length === 0);
  if (errors.length) console.log(errors);
  // Race Setup tab
  run("state.tab='setup'");
  await run('render()');
  say(
    'Race Setup tab: race setups list with add button',
    E('setupmgr').innerHTML.includes('id="add"') && !E('view').innerHTML.includes('Layouts')
  );
  run("openForm('racesetups', null)");
  const form = E('dlg').innerHTML;
  say(
    'race setup form: layout choices per screen',
    form.includes('id="f-layout"') &&
      form.includes('id="f-layout2"') &&
      form.includes('Default layout') &&
      form.includes('Same as main screen')
  );
  // Retired setup overrides must not reappear when an older setup is edited.
  {
    run("openForm('racesetups', {id:'pads1', name:'Pads', sessionType:'race', padPoints:'3, 1, 10, 1', padLaps:''})");
    const h = E('dlg').innerHTML;
    say(
      'old setup pad overrides are absent from the current form',
      ['padPoints', 'padDamage', 'padSeconds', 'padLaps', 'padChamp'].every(k => !h.includes('id="f-' + k + '"')) &&
        !h.includes('data-fg="pads"')
    );
  }
  // Layouts sub-tab
  run("state.tab='custom'; state.customSub='layouts'");
  await run('render()');
  const lst = E('setupbox').innerHTML;
  say(
    'layouts list: the six ready-made drag layouts, each with a copy button and Try it',
    ['practice', 'match', 'bracket', 'eliminations', 'drivertree', 'audience'].every(
      i => lst.includes(`data-copydrag="${i}">Copy to edit`) && lst.includes(`data-copydrag="${i}" data-play="1"`)
    ) && lst.includes('id="newl"')
  );
  say(
    'layouts list: no built-in token layout any more (the Time Token Sessions are gone)',
    !lst.includes('Default token layout') && !lst.includes('id="copytok"')
  );
  // copy a ready-made one -> editor
  await E('setupbox').onclick({ target: { closest: () => ({ id: '', dataset: { copydrag: 'match' } }) } });
  await new Promise(r => setTimeout(r, 20));
  const ed = E('view').innerHTML;
  say(
    'editor opens: toolbar, palette, canvas, side panel',
    ed.includes('id="e-name"') && ed.includes('id="canvas"') && ed.includes('data-add="drtree"') && ed.includes('id="side"')
  );
  say(
    'palette groups are folders in one fixed order, Drag on top and open; nothing that counts laps',
    ['Drag', 'Racer', 'Slotcar', 'Team', 'Plugins', 'Custom'].every(
      (g: string, i, a) =>
        ed.includes('data-pal="' + g + '"') && (i === 0 || ed.indexOf('data-pal="' + a[i - 1] + '"') < ed.indexOf('data-pal="' + g + '"'))
    ) &&
      !/data-pal="(Tyres|Weather|Team and Swaps|All-in-One|Position and Progress|Lap Times and Records|Sectors|Delta Timers)"/.test(ed) &&
      ed.includes('data-pal="Drag" open') &&
      !ed.includes('data-pal="Racer" open')
  );
  say(
    'the canvas draws the widgets of the ready-made layout',
    (E('canvas').innerHTML.match(/class="lw[ "]/g) || []).length === run('DragLayouts.make("match").widgets.length')
  );
  // (the rest edits a layout with many widgets)
  run(
    `Object.assign(state.editing.draft, { ratioW: 16, ratioH: 9, name: 'My layout', widgets: Array.from({ length: 80 }, (_, i) => Object.assign(Widgets.newWidget(['dret', 'drrt', 'drdial', 'name'][i % 4], i % 2, 20 + (i % 10) * 90, 20 + Math.floor(i / 10) * 60), i === 3 ? { w: 120, h: 60 } : { w: 80, h: 50 })) })`
  );
  await run('render()');
  const canvas = E('canvas').innerHTML;
  say(
    'canvas shows the widgets of a big layout (' + (canvas.match(/class="lw[ "]/g) || []).length + ')',
    (canvas.match(/class="lw[ "]/g) || []).length === 80
  );
  say('snapping is on by default', run('state.editing.snap') === true);
  // add, adjust, save
  say('nothing changed yet -> not dirty (copy of default counts as new)', run('editorDirty()') === true);
  run("editorAdd('drround')");
  say(
    'added widget is selected and drawn',
    run('state.editing.draft.widgets.length') === 81 && E('side').innerHTML.includes('Round Counter')
  );
  E('side').oninput({ target: { id: 's-size', value: '45', type: 'number', dataset: {} } });
  say(
    'text size setting applies',
    run('state.editing.draft.widgets[80].textSize') === 45 && E('canvas').innerHTML.includes('font-size:4.5cqw')
  );
  E('side').oninput({ target: { dataset: { color: 'bgColor' }, value: '#112233', type: 'color' } });
  say(
    'background colour setting applies',
    run('state.editing.draft.widgets[80].bgColor') === '#112233' && E('canvas').innerHTML.includes('background:#112233')
  );
  E('side').onchange({ target: { dataset: { theme: 'bgColor' }, checked: true } });
  say('"theme default" clears the colour', run('state.editing.draft.widgets[80].bgColor') === '');
  // widget settings: grouped like folders, border shade and transparency
  {
    const side: string = E('side').innerHTML,
      at = (g: string) => side.indexOf('data-side="' + g + '"');
    say(
      'Duplicate and Remove stay below the groups',
      side.indexOf('id="s-dup"') > at('frame') && side.indexOf('id="s-del"') > side.indexOf('id="s-dup"')
    );
    say(
      '1.29.1: the groups start closed (a long list of settings is not what you see first): none of them has the open attribute',
      !/<details class="sidegroup[^"]*" data-side="[a-z]+" open>/.test(side) &&
        (side.match(/<details class="sidegroup[^"]*" data-side="[a-z]+">/g) || []).length >= 4
    );
  }
  // folders remember how you left them (1.29.1: the ones you opened)
  run("state.sideOpen.add('title')");
  E('side').innerHTML = run('sideHtml()');
  say(
    'a folder that was opened stays open for the next widget, the others stay closed',
    /<details class="sidegroup[^"]*" data-side="title" open>/.test(E('side').innerHTML) &&
      /<details class="sidegroup[^"]*" data-side="frame">/.test(E('side').innerHTML) &&
      /<details class="sidegroup[^"]*" data-side="opts">/.test(E('side').innerHTML)
  );
  run("state.sideOpen.delete('title')");
  E('side').innerHTML = run('sideHtml()');
  {
    // 1.29.1: the settings folders remember how you left them, and the widget list and the settings panel are as tall as the window leaves room for (the page itself never gets a scrollbar from them)
    const panel = (cls: string) => ({ classList: { contains: (c: string) => c === cls }, style: {} as Record<string, string> }),
      pal = panel('ed-pal'),
      side = panel('ed-side'),
      stage = panel('ed-stage');
    const page = {},
      form = { parentElement: page },
      mainEl: EdMainEl = { children: [pal, stage, side], parentElement: form, getBoundingClientRect: () => ({ top: mainEl.top }) };
    const saved = { q: document.querySelector, iH: ctx.innerHeight, iW: ctx.innerWidth, gcs: ctx.getComputedStyle, body: document.body };
    const fake = (gcs?: (e: unknown) => EdBoxStyle) => {
      document.querySelector = (sel: string) => (sel === '.ed-main' ? mainEl : saved.q(sel));
      document.body = page;
      ctx.innerHeight = 1080;
      ctx.innerWidth = 1920;
      mainEl.top = 249;
      ctx.getComputedStyle =
        gcs ||
        ((e: unknown) =>
          e === form
            ? { paddingBottom: '20px', marginBottom: '0px', borderBottomWidth: '0px' }
            : e === mainEl
              ? { paddingBottom: '0px', marginBottom: '3px', borderBottomWidth: '0px' }
              : { paddingBottom: '99px', marginBottom: '0px', borderBottomWidth: '0px' });
      pal.style = {};
      side.style = {};
      stage.style = {};
    };
    const unfake = () => {
      document.querySelector = saved.q;
      document.body = saved.body;
      ctx.innerHeight = saved.iH;
      ctx.innerWidth = saved.iW;
      ctx.getComputedStyle = saved.gcs;
      if (saved.gcs === undefined) delete ctx.getComputedStyle;
      if (saved.iH === undefined) delete ctx.innerHeight;
      if (saved.iW === undefined) delete ctx.innerWidth;
    };
    // the folders: opening one remembers it, closing it forgets it
    let onToggle = null as FakeListener | null;
    const sd = E('side'),
      was = sd.addEventListener;
    sd.addEventListener = (t: string, f: FakeListener) => {
      if (t === 'toggle') onToggle = f;
    };
    fake();
    side.style.maxHeight = 'old';
    await run('render()');
    sd.addEventListener = was;
    say('the editor listens to the folders of the settings panel', typeof onToggle === 'function');
    say(
      'drawing the settings panel fits the panels to the window (the widget list and the settings panel get the room from where they start to the bottom of the window)',
      pal.style.maxHeight === '808px' && side.style.maxHeight === '808px'
    );
    if (onToggle) {
      const g = (open: boolean) => ({ target: { open, dataset: { side: 'frame' } } }),
        set = () => JSON.stringify([...run<Set<string>>('state.sideOpen')]);
      pal.style = {};
      side.style = {};
      onToggle(g(true));
      const a = set(),
        fitted = side.style.maxHeight;
      onToggle(g(false));
      const b: string = set();
      onToggle({ target: { open: true, dataset: {} } });
      const c = set();
      onToggle({ target: { open: false, dataset: {} } });
      const d2 = set();
      say(
        '...opening a folder remembers it, closing it forgets it, and something else that toggles (a folder of the widget list) is left alone',
        a === '["frame"]' && b === '[]' && c === '[]' && d2 === '[]'
      );
      say('...and the panels are fitted again when a folder opens (the list gets longer or shorter)', fitted === '808px');
      run('state.sideOpen.clear()');
      E('side').innerHTML = run('sideHtml()');
    }
    // the window listeners: once, whatever the number of times the editor is drawn
    run('panelFitWired=false');
    listeners.resize = [];
    listeners.scroll = [];
    await run('render()');
    await run('render()');
    say(
      'the panels follow the window: one listener for resizing and one for scrolling, however often the editor is drawn',
      listeners.resize.length === 1 &&
        listeners.scroll.length === 1 &&
        typeof listeners.resize[0] === 'function' &&
        listeners.resize[0] === listeners.scroll[0]
    );
    unfake();
    // the room for a panel
    say(
      'the room for a panel: the window minus where it starts minus the room kept under it, and never less than 160',
      run('panelRoom(1080, 249, 20)') === 811 &&
        run('panelRoom(1080, -50, 20)') === 1052 &&
        run('panelRoom(1080, 249, 0)') === 823 &&
        run('panelRoom(300, 249, 20)') === 160 &&
        run('panelRoom(1080, 4, 4)') === 1064 &&
        run('panelRoom(1080, 9, 9)') === 1062
    );
    say('...rounded down to whole pixels', run('panelRoom(1080, 249.4, 20)') === 810 && run('panelRoom(1080.9, 249, 20)') === 811);
    // fitPanels
    fake();
    run('fitPanels()');
    say(
      'both panels get the room from their place to the bottom of the window (the padding under the editor is kept free), and the canvas is left alone',
      pal.style.maxHeight === '808px' && side.style.maxHeight === '808px' && stage.style.maxHeight === undefined
    );
    mainEl.top = -120;
    run('fitPanels()');
    say(
      '...scrolled down, where the panels stick to the top of the window, they get the whole window',
      side.style.maxHeight === 1080 - 8 - 23 + 'px'
    );
    fake();
    ctx.innerWidth = 901;
    run('fitPanels()');
    say('...in a window wider than 900 pixels the panels are fitted', side.style.maxHeight === '808px');
    fake();
    ctx.innerWidth = 900;
    side.style.maxHeight = 'keep';
    run('fitPanels()');
    say(
      '...in one column (900 pixels and narrower) the panels are part of the page and keep the height of the style sheet',
      side.style.maxHeight === '' && pal.style.maxHeight === ''
    );
    fake();
    ctx.innerWidth = 400;
    run('fitPanels()');
    say('...also in a phone window', side.style.maxHeight === '' && pal.style.maxHeight === '');
    fake();
    ctx.innerHeight = undefined;
    side.style.maxHeight = 'keep';
    run('fitPanels()');
    say('...a window without a height changes nothing', side.style.maxHeight === 'keep');
    fake();
    document.querySelector = () => null;
    side.style.maxHeight = 'keep';
    run('fitPanels()');
    say('...and nothing happens when no editor is on the page', side.style.maxHeight === 'keep');
    fake();
    document.querySelector = (_sel: string) => ({});
    side.style.maxHeight = 'keep';
    let boom = null;
    try {
      run('fitPanels()');
    } catch (e) {
      boom = e;
    }
    say('...or when what is found has no panels in it', boom === null && side.style.maxHeight === 'keep');
    // what is kept free under the editor: padding, margin and border of the editor and the boxes around it, up to the page
    fake((_e: unknown) => ({ paddingBottom: '0px', marginBottom: '0px', borderBottomWidth: '0px' }));
    run('fitPanels()');
    say(
      '...with nothing kept free under the editor the panels keep 8 pixels (the space the sticky panels have at the top)',
      side.style.maxHeight === '823px'
    );
    fake((e: unknown) => ({ paddingBottom: '0px', marginBottom: '0px', borderBottomWidth: e === form ? '4px' : '0px' }));
    run('fitPanels()');
    say('...less than 8 pixels under the editor changes nothing (the 8 pixels are kept anyway)', side.style.maxHeight === '823px');
    fake((e: unknown) => ({ paddingBottom: '0px', marginBottom: '0px', borderBottomWidth: e === form ? '14px' : '0px' }));
    run('fitPanels()');
    say('...a border of 14 pixels counts', side.style.maxHeight === '817px');
    fake((e: unknown) => ({ paddingBottom: '0px', marginBottom: e === mainEl ? '14px' : '0px', borderBottomWidth: '0px' }));
    run('fitPanels()');
    say('...a margin of 14 pixels counts', side.style.maxHeight === '817px');
    fake((e: unknown) => ({ paddingBottom: e === form ? '14px' : '0px', marginBottom: '0px', borderBottomWidth: '0px' }));
    run('fitPanels()');
    say('...a padding of 14 pixels counts', side.style.maxHeight === '817px');
    fake((e: unknown) => ({
      paddingBottom: e === form ? '10px' : e === mainEl ? '3px' : '0px',
      marginBottom: e === form ? '2px' : '0px',
      borderBottomWidth: e === form ? '1px' : '0px'
    }));
    run('fitPanels()');
    say('...they add up: the editor and the box around it (3 + 10 + 2 + 1 = 16 pixels)', side.style.maxHeight === '815px');
    fake();
    document.body = {};
    run('fitPanels()');
    say('...the page itself (the last box, which has no parent) is not counted', side.style.maxHeight === '808px');
    fake();
    ctx.getComputedStyle = undefined;
    run('fitPanels()');
    say('...without a way to measure the boxes the panels keep 8 pixels under them', side.style.maxHeight === '823px');
    unfake();
    const css = fs.readFileSync(R + 'renderer/styles.css', 'utf8');
    say(
      '...the style sheet keeps a height for the panels too (for the moment before the page has measured), and they scroll inside themselves',
      /\.ed-pal,\.ed-side\{position:sticky;top:8px;max-height:calc\(100vh - 16px\);overflow-y:auto\}/.test(css)
    );
  }
  const w57 = () => run<SF.Widget>('state.editing.draft.widgets[80]');
  say(
    'a new widget has no border or transparency setting and looks as before',
    w57().borderMode === undefined && w57().transparency === undefined && !E('canvas').innerHTML.includes('color-mix')
  );
  E('side').onchange({ target: { id: 's-bmode', value: 'shade', dataset: {} } });
  say(
    'border "Shade of the background" is made from the background and a quarter white',
    w57().borderMode === 'shade' && E('canvas').innerHTML.includes('border-color:color-mix(in srgb, white 25%, var(--panel))')
  );
  E('side').oninput({ target: { id: 's-bshade', value: '0', type: 'range', dataset: {} } });
  say(
    'slider at 0% = white border',
    w57().borderShade === 0 &&
      E('canvas').innerHTML.includes('border-color:color-mix(in srgb, white 100%, var(--panel))') &&
      E('s-bshade-v').textContent === '0%'
  );
  E('side').oninput({ target: { id: 's-bshade', value: '100', type: 'range', dataset: {} } });
  say(
    'slider at 100% = black border',
    E('canvas').innerHTML.includes('border-color:color-mix(in srgb, black 100%, var(--panel))') && E('s-bshade-v').textContent === '100%'
  );
  E('side').oninput({ target: { dataset: { color: 'bgColor' }, value: '#336699', type: 'color' } });
  E('side').oninput({ target: { id: 's-bshade', value: '50', type: 'range', dataset: {} } });
  say(
    'slider at 50% = the background colour',
    E('canvas').innerHTML.includes('background:#336699;border-color:#336699;background-clip:padding-box')
  );
  E('side').onchange({ target: { id: 's-bmode', value: 'off', dataset: {} } });
  say(
    'border "No border"',
    w57().borderMode === 'off' && E('canvas').innerHTML.includes('background:#336699;border-color:transparent;background-clip:padding-box')
  );
  E('side').oninput({ target: { id: 's-trans', value: '40', type: 'range', dataset: {} } });
  say(
    'transparency fades the background (and the border with it)',
    w57().transparency === 40 &&
      E('canvas').innerHTML.includes('background:color-mix(in srgb, #336699 60%, transparent);border-color:transparent') &&
      E('s-trans-v').textContent === '40%'
  );
  say(
    '...but not the title or the value',
    !/class="lw-(title|val)"[^>]*color-mix/.test(E('canvas').innerHTML) &&
      !/<span class="lw-(title|val)"[^>]*opacity/.test(E('canvas').innerHTML)
  );
  run('state.editing.sel=[state.editing.draft.widgets[0], state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  say(
    'with two widgets selected that differ, the border choice says (different) and the slider does not change them until it is moved',
    run('state.editing.draft.widgets[0].borderMode') === undefined
  );
  E('side').oninput({ target: { id: 's-trans', value: '10', type: 'range', dataset: {} } });
  say(
    'moving a slider with several widgets selected changes all of them',
    run('state.editing.draft.widgets[0].transparency') === 10 && w57().transparency === 10
  );
  run('state.editing.draft.widgets[0].transparency=0; state.editing.sel=[state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  E('side').onchange({ target: { id: 's-bmode', value: 'bogus', dataset: {} } });
  say('an unknown border choice is ignored', w57().borderMode === 'off');
  E('side').onchange({ target: { id: 's-bmode', value: '', dataset: {} } });
  E('side').oninput({ target: { id: 's-trans', value: '0', type: 'range', dataset: {} } });
  say(
    'back to Theme default and 0% transparency: the widget looks as before',
    !E('canvas').innerHTML.includes('color-mix') && E('canvas').innerHTML.includes('background:#336699')
  );
  E('side').onchange({ target: { dataset: { theme: 'bgColor' }, checked: true } });
  // 1.46.0: a border colour of your own, and the thickness of the border
  say(
    '...a new widget has no colour or thickness of its own and --wf says it is solid',
    w57().borderColor === undefined && w57().borderWidth === undefined && /--wf:1[;"]/.test(E('canvas').innerHTML)
  );
  E('side').onchange({ target: { id: 's-bmode', value: 'custom', dataset: {} } });
  say('choosing it switches the colour field on and the shade slider off', w57().borderMode === 'custom');
  say('...the border is the start grey until a colour is picked', E('canvas').innerHTML.includes('border-color:#8f98a3'));
  E('side').oninput({ target: { id: 's-bcolor', value: '#ffcc00', type: 'color', dataset: {} } });
  say(
    'the colour you pick is the border of the widget, on the page at once, and the field shows it',
    w57().borderColor === '#ffcc00' && E('canvas').innerHTML.includes('border-color:#ffcc00;background-clip:padding-box')
  );
  E('side').oninput({ target: { id: 's-bcolor', value: 'red;background:url(x)', type: 'color', dataset: {} } });
  say('...something that is not a colour is not taken', w57().borderColor === '#ffcc00' && !E('canvas').innerHTML.includes('url(x)'));
  E('side').oninput({ target: { id: 's-bcolor', value: '#FA0', type: 'color', dataset: {} } });
  say(
    '...a colour is kept in its clean form (#rrggbb, small letters), also when it is typed short or in capitals',
    w57().borderColor === '#ffaa00'
  );
  E('side').oninput({ target: { id: 's-bcolor', value: '#FFCC00', type: 'color', dataset: {} } });
  say('...#FFCC00 is kept as #ffcc00', w57().borderColor === '#ffcc00');
  E('side').oninput({ target: { id: 's-bwidth', value: '6', type: 'number', dataset: {} } });
  say(
    'the thickness is saved, and drawn as a share of the page width (6 of 1000 units = 0.6cqw)',
    w57().borderWidth === 6 && E('canvas').innerHTML.includes('border-width:0.6cqw')
  );
  E('side').oninput({ target: { id: 's-bwidth', value: '2.3', type: 'number', dataset: {} } });
  say('...in half steps, so 2.3 becomes 2.5', w57().borderWidth === 2.5 && E('canvas').innerHTML.includes('border-width:0.25cqw'));
  E('side').oninput({ target: { id: 's-bwidth', value: '99', type: 'number', dataset: {} } });
  say('...40 is the most', w57().borderWidth === 40 && E('canvas').innerHTML.includes('border-width:4cqw'));
  run('state.editing.sel=[state.editing.draft.widgets[0], state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  E('side').oninput({ target: { id: 's-bwidth', value: '3', type: 'number', dataset: {} } });
  say('...and typing one changes them both', run('state.editing.draft.widgets[0].borderWidth') === 3 && w57().borderWidth === 3);
  run("state.editing.draft.widgets[0].borderWidth=''; state.editing.sel=[state.editing.draft.widgets[80]]");
  E('side').innerHTML = run('sideHtml()');
  E('side').oninput({ target: { id: 's-bwidth', value: '', type: 'number', dataset: {} } });
  say(
    'emptying the thickness goes back to the standard thin line',
    w57().borderWidth === '' && !E('canvas').innerHTML.includes('border-width')
  );
  E('side').oninput({ target: { id: 's-trans', value: '40', type: 'range', dataset: {} } });
  say(
    'a see-through widget has a custom border that fades too, and --wf (the solidity, for the depth) follows the transparency',
    E('canvas').innerHTML.includes('border-color:color-mix(in srgb, #ffcc00 60%, transparent)') &&
      /--wf:0\.6[;"]/.test(E('canvas').innerHTML)
  );
  E('side').oninput({ target: { id: 's-trans', value: '0', type: 'range', dataset: {} } });
  E('side').onchange({ target: { id: 's-bmode', value: '', dataset: {} } });
  run('delete state.editing.draft.widgets[80].borderColor');
  run('delete state.editing.draft.widgets[80].borderWidth');
  say(
    'back to the Theme default: the widget looks as before',
    !E('canvas').innerHTML.includes('border-width') && !E('canvas').innerHTML.includes('color-mix')
  );
  // rounded corners: one setting for the layout (top bar), an override per widget
  say(
    'the top bar has a Rounded corners field, empty = the classic corners',
    /id="e-lradius"[^>]*placeholder="classic" value=""/.test(run('view.innerHTML'))
  );
  say('...and nothing has a corner of its own yet', !E('canvas').innerHTML.includes('border-radius'));
  E('e-lradius').oninput({ target: { value: '20' } });
  say(
    'a layout setting of 20 rounds every widget (20% of its shorter side)',
    run('state.editing.draft.radius') === 20 && (E('canvas').innerHTML.match(/border-radius/g) || []).length >= 57
  );
  say(
    '...each by its own size: a 120 wide, 60 high widget gets 20% of 60 (1.2cqw of the page width)',
    E('canvas').innerHTML.includes('border-radius:1.2cqw') && new Set(E('canvas').innerHTML.match(/border-radius:[^;"]*/g)).size > 1
  );
  E('e-lradius').oninput({ target: { value: '0' } });
  say('0 is square', run('state.editing.draft.radius') === 0 && E('canvas').innerHTML.includes('border-radius:0cqw'));
  E('e-lradius').oninput({ target: { value: '900' } });
  say('a layout setting is kept to 0 to 50', run('state.editing.draft.radius') === 50);
  E('e-lradius').oninput({ target: { value: '' } });
  say(
    'empty goes back to the classic corners',
    run('state.editing.draft.radius') === '' && !E('canvas').innerHTML.includes('border-radius')
  );
  E('e-lradius').oninput({ target: { value: '20' } });
  run('state.editing.sel=[state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  E('side').oninput({ target: { id: 's-radius', value: '50', type: 'number', dataset: {} } });
  say(
    "a widget's own setting wins over the layout's: 50 is fully round",
    w57().radius === 50 &&
      new RegExp('data-i="80" style="[^"]*border-radius:' + (50 * Math.min(w57().w, w57().h)) / 1000 + 'cqw').test(E('canvas').innerHTML)
  );
  E('side').oninput({ target: { id: 's-radius', value: '0', type: 'number', dataset: {} } });
  say(
    'a widget can be square in a round layout (0 is a setting, not empty)',
    w57().radius === 0 && new RegExp('data-i="80" style="[^"]*border-radius:0cqw').test(E('canvas').innerHTML)
  );
  E('side').oninput({ target: { id: 's-radius', value: '', type: 'number', dataset: {} } });
  say(
    'emptying it goes back to following the layout',
    w57().radius === '' &&
      new RegExp('data-i="80" style="[^"]*border-radius:' + (20 * Math.min(w57().w, w57().h)) / 1000 + 'cqw').test(E('canvas').innerHTML)
  );
  // page background: a picture behind the widgets, with filters
  const gid = (id: string) => document.getElementById(id),
    PICT = 'data:image/png;base64,iVBORw0KGgo=';
  say(
    'the top bar has a Background button, not pressed while there is no picture',
    /id="e-background" aria-pressed="false"/.test(run('view.innerHTML'))
  );
  E('e-background').onclick();
  say(
    'it opens a Page background dialog: picture, fit, blur, brightness, colour; the filters wait for a picture',
    E('dlg').innerHTML.includes('Page background') &&
      ['bg-file', 'bg-fit', 'bg-blur', 'bg-bright', 'bg-sat', 'bg-reset'].every(i => E('dlg').innerHTML.includes('id="' + i + '"')) &&
      /id="bg-blur"[^>]*disabled/.test(E('dlg').innerHTML) &&
      E('dlg').innerHTML.includes('No picture') &&
      !E('dlg').innerHTML.includes('id="bg-clear"')
  );
  run("resizeImage = async () => '" + PICT + "'");
  await gid('bg-file').onchange({ target: { files: [{ name: 'track.jpg' }] } });
  say(
    'choosing a picture sets it for the layout (shrunk to 1920 like the others) and the layer appears behind the widgets',
    run('state.editing.draft.bgImage') === PICT &&
      run('state.editing.bgNode.className') === 'bgpic' &&
      run<string>('state.editing.bgNode.style.cssText').includes("url('" + PICT + "')")
  );
  say(
    '...the dialog now offers Remove and the filters',
    E('dlg').innerHTML.includes('id="bg-clear"') &&
      !/id="bg-blur"[^>]*disabled/.test(E('dlg').innerHTML) &&
      E('dlg').innerHTML.includes('class="bgpic"')
  );
  gid('bg-blur').oninput({ target: { value: '60' } });
  say(
    'blur 60 blurs the picture layer (and says so)',
    run('state.editing.draft.bgBlur') === 60 &&
      run<string>('state.editing.bgNode.style.cssText').includes('blur(2.4cqw)') &&
      gid('bg-blur-v').textContent === '60%'
  );
  gid('bg-bright').oninput({ target: { value: '70' } });
  gid('bg-sat').oninput({ target: { value: '0' } });
  say(
    'brightness and colour',
    run('state.editing.draft.bgBrightness') === 70 &&
      run('state.editing.draft.bgSaturation') === 0 &&
      run<string>('state.editing.bgNode.style.cssText').includes('blur(2.4cqw) brightness(70%) saturate(0%)') &&
      gid('bg-sat-v').textContent === '0%'
  );
  gid('bg-fit').onchange({ target: { value: 'contain' } });
  say(
    'fit',
    run('state.editing.draft.bgFit') === 'contain' && run<string>('state.editing.bgNode.style.cssText').includes('background-size:contain')
  );
  const keepNode = run('state.editing.bgNode');
  E('side').oninput({ target: { id: 's-size', value: '45', type: 'number', dataset: {} } }); // anything that redraws the canvas
  say(
    'the picture layer is kept, not rebuilt, when the canvas is redrawn (big pictures stay fast)',
    run('state.editing.bgNode') === keepNode
  );
  gid('bg-reset').onclick();
  say(
    'Reset filters puts blur, brightness and colour back and leaves the picture',
    run('state.editing.draft.bgBlur') === 0 &&
      run('state.editing.draft.bgBrightness') === 100 &&
      run('state.editing.draft.bgSaturation') === 100 &&
      run('state.editing.draft.bgImage') === PICT &&
      E('dlg').innerHTML.includes('<output id="bg-blur-v">0%</output>') &&
      run('state.editing.draft.bgFit') === 'contain'
  );
  gid('bg-blur').oninput({ target: { value: '40' } });
  gid('bg-fit').onchange({ target: { value: 'cover' } });
  say('the layout is marked as changed', run('state.editing.dirty') === true);
  gid('bg-clear').onclick();
  say(
    'Remove takes the picture away: no layer, filters wait again',
    run('state.editing.draft.bgImage') === '' &&
      run('state.editing.bgNode') === null &&
      /id="bg-blur"[^>]*disabled/.test(E('dlg').innerHTML)
  );
  run("state.editing.draft.bgImage='http://evil.example/x.png'");
  E('side').oninput({ target: { id: 's-size', value: '45', type: 'number', dataset: {} } });
  say('a picture that points elsewhere (for instance from a doctored import file) is not used', run('state.editing.bgNode') === null);
  await gid('bg-file').onchange({ target: { files: [{ name: 'track.jpg' }] } });
  gid('bg-blur').oninput({ target: { value: '40' } });
  gid('bgform').onsubmit({ preventDefault() {} });
  say(
    'Done closes the dialog and keeps the settings',
    run('state.editing.draft.bgImage') === PICT && run('state.editing.draft.bgBlur') === 40
  );
  // transparency for all widgets, set in the same dialog
  E('e-background').onclick();
  say(
    'the dialog has a Widget transparency slider that works without a picture too',
    E('dlg').innerHTML.includes('id="bg-wtrans"') &&
      !/id="bg-wtrans"[^>]*disabled/.test(E('dlg').innerHTML) &&
      E('dlg').innerHTML.includes('Widget transparency')
  );
  const wt = (i: number) => run<SF.Widget>(`state.editing.draft.widgets[${i}]`);
  gid('bg-wtrans').oninput({ target: { value: '35' } });
  say(
    'the layout setting is kept and shown',
    run('state.editing.draft.widgetTransparency') === 35 && gid('bg-wtrans-v').textContent === '35%'
  );
  say(
    '...every widget that has no setting of its own gets it (background and border)',
    (E('canvas').innerHTML.match(/background:color-mix\(in srgb, var\(--panel\) 65%, transparent\)/g) || []).length >= 50
  );
  say(
    '...but a widget that has its own transparency keeps it (widget 80 has its own 0, solid)',
    wt(80).transparency === 0 && !new RegExp('data-i="80" style="[^"]*color-mix').test(E('canvas').innerHTML)
  );
  gid('bgform').onsubmit({ preventDefault() {} });
  run('state.editing.sel=[state.editing.draft.widgets[3]]');
  E('side').innerHTML = run('sideHtml()');
  E('side').onchange({ target: { id: 's-transfollow', checked: false, dataset: {} } });
  say(
    "unticking it keeps the look and makes 35 the widget's own setting, which the slider can now change",
    wt(3).transparency === 35 &&
      !/id="s-trans" type="range"[^>]*disabled/.test(E('side').innerHTML) &&
      !/id="s-transfollow" checked/.test(E('side').innerHTML)
  );
  E('side').oninput({ target: { id: 's-trans', value: '80', type: 'range', dataset: {} } });
  say(
    "the widget's own value wins over the layout's",
    wt(3).transparency === 80 &&
      E('canvas').innerHTML.includes('data-i="3"') &&
      new RegExp('data-i="3" style="[^"]*background:color-mix\\(in srgb, [^)]*\\) 20%, transparent\\)').test(E('canvas').innerHTML)
  );
  E('side').onchange({ target: { id: 's-transfollow', checked: true, dataset: {} } });
  say('ticking "Same as the layout" again hands it back', wt(3).transparency === '');
  E('side').oninput({ target: { id: 's-trans', value: '0', type: 'range', dataset: {} } });
  say(
    'a widget can be solid in a see-through layout (its own 0)',
    wt(3).transparency === 0 && !new RegExp('data-i="3" style="[^"]*color-mix').test(E('canvas').innerHTML)
  );
  E('side').onchange({ target: { id: 's-transfollow', checked: true, dataset: {} } });
  say(
    'a newly added widget follows the layout',
    (() => {
      run("editorAdd('drround')");
      const w = run<SF.Widget>('state.editing.sel[0]');
      const r = w.transparency === undefined;
      run('state.editing.draft.widgets.pop(); state.editing.sel=[]');
      return r;
    })()
  );
  run('state.editing.sel=[state.editing.draft.widgets[80]]'); // back to the clock for the lines below
  E('side').oninput({ target: { id: 's-radius', value: '50', type: 'number', dataset: {} } });
  run('state.editing.sel=[]');
  run("editorAdd('dret')");
  say('lane widgets show lane selector', E('side').innerHTML.includes('id="s-lane"'));
  run("editorAdd('drrt')");

  run("editorAdd('drladder')");
  {
    const h = () => E('side').innerHTML,
      sel = () => run<SF.Widget>('state.editing.sel[0]'),
      pick = (id: string, v: string) => E('side').onchange({ target: { id, value: v, dataset: {} } }),
      n0 = run<number>('state.editing.draft.widgets.length');
    run("editorAdd('drrt')");
    say(
      'alignment: every widget has Title alignment (left) and Text alignment (center) as its standard',
      /id="s-talign">[\s\S]*?<option value="left" selected>/.test(h()) &&
        /id="s-valign">[\s\S]*?<option value="center" selected>/.test(h()) &&
        !/class="lw[^"]*\bta-/.test(
          E('canvas')
            .innerHTML.split('data-i="' + run('state.editing.draft.widgets.indexOf(state.editing.sel[0])') + '"')[0]
            .split('class="lw')
            .pop() || ''
        )
    );
    pick('s-talign', 'right');
    pick('s-valign', 'left');
    say(
      '...choosing is stored in the widget and the widget is drawn with it (title right, text left)',
      sel().titleAlign === 'right' && sel().valueAlign === 'left' && new RegExp('class="lw sel[^"]*ta-r va-l"').test(E('canvas').innerHTML)
    );
    pick('s-talign', 'center');
    pick('s-valign', 'right');
    say(
      '...center for the title and right for the text',
      sel().titleAlign === 'center' &&
        sel().valueAlign === 'right' &&
        new RegExp('class="lw sel[^"]*ta-c va-r"').test(E('canvas').innerHTML)
    );
    pick('s-talign', 'sideways');
    pick('s-valign', '');
    say('...a wrong choice changes nothing', sel().titleAlign === 'center' && sel().valueAlign === 'right');
    pick('s-talign', 'left');
    pick('s-valign', 'center');
    say('...left and center are the standard again: no extra classes', !/class="lw sel[^"]*\b(ta|va)-/.test(E('canvas').innerHTML));
    run("editorAdd('avatar')");
    say(
      'avatar widget: a choice of avatars (standard, none or a set), a Mirror tick box and the position and zoom',
      h().includes('data-opt="imageSet"') &&
        h().includes('Standard avatars (built in)') &&
        h().includes('No avatars (the first letter of the name)') &&
        h().includes('data-opt="avatarMirror"') &&
        h().includes('data-frame="frame"') &&
        !h().includes('No sets yet')
    );
    run(
      "state.editing.imageSets = [{ id: 'av1', name: 'Racers', kind: 'avatars', images: {} }, { id: 'fl1', name: 'Flags', kind: 'flag', images: {} }]"
    );
    E('side').innerHTML = run('sideHtml()');
    say('...only the sets of the kind Avatars are offered', h().includes('>Racers</option>') && !h().includes('>Flags</option>'));
    E('side').oninput({ target: { id: 'o-avatarMirror', type: 'checkbox', checked: true, dataset: { opt: 'avatarMirror' } } });
    await E('side').onchange({ target: { dataset: { opt: 'imageSet' }, value: 'av1', type: 'select-one' } });
    say(
      '...the Mirror and the chosen set are stored in the widget',
      sel().opt.avatarMirror === true && sel().opt.imageSet === 'av1' && /<option value="av1" selected>/.test(h())
    );
    // 1.5.0: the weather widgets
    say(
      'the widgets of the removed systems are gone (tyres, weather forecast, track conditions, push and save)',
      ['tyre', 'wxforecast', 'wxconditions', 'pace'].every(t => !run(`Widgets.def('${t}')`))
    );
    run('state.editing.draft.widgets.length = ' + n0 + '; state.editing.sel = [state.editing.draft.widgets[' + (n0 - 1) + ']]');
    E('side').innerHTML = run('sideHtml()'); // (the widgets of these checks are not part of the layout that is saved below)
  }
  E('side').oninput({ target: { dataset: { opt: 'seeds' }, type: 'checkbox', checked: true, value: 'on' } });
  say('a checkbox option is stored as true', run('state.editing.sel[0].opt.seeds') === true);
  E('side').oninput({ target: { dataset: { opt: 'choice' }, type: 'select-one', value: 'never' } });
  say('a select option is stored', run('state.editing.sel[0].opt.choice') === 'never');
  run('state.editing.draft.widgets.splice(-1); state.editing.sel = []'); // leave the layout as it was for the tests below
  await run('editorSave()');
  const saved = calls.find(c => c[0] === 'add' && c[1] === 'layouts');
  say(
    'layout saved to the database with 83 widgets',
    saved && saved[2].name === 'My layout' && saved[2].widgets.length === 83 && saved[2].ratioW === 16
  );
  say('saved widgets keep their settings', saved![2].widgets[80].textSize === 45);
  say("the layout's corner radius and a widget's own radius are saved", saved![2].radius === 20 && saved![2].widgets[80].radius === 50);
  say("the layout's widget transparency is saved", saved![2].widgetTransparency === 35);
  run('state.editing.draft.widgetTransparency=0'); // back to solid for the tests below
  say(
    'the page background picture and its filters are saved with the layout',
    saved![2].bgImage === PICT &&
      saved![2].bgBlur === 40 &&
      saved![2].bgFit === 'cover' &&
      saved![2].bgBrightness === 100 &&
      saved![2].bgSaturation === 100
  );
  run('state.editing.draft.bgImage=""'); // back to no picture for the tests below
  run('state.editing.draft.radius=""; state.editing.draft.widgets[80].radius=""'); // back to the classic corners for the tests below
  say('not dirty after saving', run('editorDirty()') === false);
  // change proportions
  E('e-ratio').onchange({ target: { value: '4:3' } });
  say(
    'proportions preset changes the canvas',
    run('state.editing.draft.ratioW') === 4 && run('state.editing.draft.ratioH') === 3 && E('canvas').style.aspectRatio === '4 / 3'
  );
  say(
    'widgets still fit after changing proportions',
    run('state.editing.draft.widgets.every(g=>g.y+g.h<=Widgets.heightOf(state.editing.draft))')
  );
  // remove a widget
  run('state.editing.sel=[state.editing.draft.widgets[0]]');
  E('side').onclick({ target: { closest: () => ({ id: 's-del' }) } });
  say('remove widget', run('state.editing.draft.widgets.length') === 82);
  // leave editor, list shows the saved layout, then edit it
  run('editorLeave()');
  await run('render()');
  say(
    'saved layout appears in the list',
    E('setupbox').innerHTML.includes('My layout') && E('setupbox').innerHTML.includes('data-edit="L1"')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: 'L1' } }) } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'editing a saved layout loads its widgets',
    run('state.editing.id') === 'L1' && run('state.editing.draft.widgets.length') === 83 && run('editorDirty()') === false
  );
  // race setup can now choose it
  run("editorLeave(); state.tab='setup'");
  await run('render()');
  run("state.refs.layouts=state.refs.layouts||[]; openForm('racesetups', null)");
  say('race setup form lists the saved layout', E('dlg').innerHTML.includes('My layout'));
  // ================= batch A: the layout editor =================
  const ptr = (over: EdPtrOver = {}) => ({
    clientX: 0,
    clientY: 0,
    shiftKey: false,
    preventDefault() {},
    target: { dataset: {}, closest: () => null },
    ...over
  });
  const onW = (i: number, over: EdPtrOver = {}) =>
    ptr({ target: { dataset: {}, closest: () => ({ dataset: { i: String(i) } }) }, ...over });
  const drag = (downEv: ReturnType<typeof ptr>, dx: number, dy: number) => {
    E('canvas').onpointerdown({ ...downEv });
    const mv = (listeners.pointermove || []).slice(-1)[0],
      up = (listeners.pointerup || []).slice(-1)[0];
    mv({ clientX: downEv.clientX + dx, clientY: downEv.clientY + dy });
    up();
  };
  const widgets = () => run<EdPlacedWidget[]>('state.editing.draft.widgets'),
    sel = () => run('state.editing.sel.length');
  const openEditor = async () => {
    run("state.editing=null; state.tab='custom'; state.customSub='layouts'");
    await run('render()');
    await E('setupbox').onclick({ target: { closest: () => ({ id: 'newl', dataset: {} }) } });
    await new Promise(r => setTimeout(r, 20));
  };
  await openEditor();
  say('new layout starts empty with a finer 5-unit grid', widgets().length === 0 && run('Widgets.GRID') === 5);
  ['drrt', 'dret', 'name'].forEach(t => run(`editorAdd('${t}')`));
  say('widgets are added with lanes counted', run('state.editing.draft.widgets.map(w=>w.lane).join()') === '0,0,0');
  // ---- titles ----
  const c0 = E('canvas').innerHTML;
  say(
    'every widget shows its title (its name) in the editor',
    c0.includes('</span>Reaction time<') && c0.includes('</span>Elapsed time<') && c0.includes('>Name<')
  );
  run('state.editing.sel=[state.editing.draft.widgets[1]]');
  run('state.editing.sel=[...state.editing.sel]');
  E('side').innerHTML = run('sideHtml()');
  E('side').oninput({ target: { id: 's-title', value: 'Fastest', dataset: {} } });
  say('a title can be renamed', widgets()[1].title === 'Fastest' && E('canvas').innerHTML.includes('>Fastest<'));
  E('side').onchange({ target: { id: 's-showtitle', checked: false, dataset: {} } });
  say('a title can be hidden', widgets()[1].showTitle === false && !E('canvas').innerHTML.includes('>Fastest<'));
  E('side').onchange({ target: { id: 's-showtitle', checked: true, dataset: {} } });
  E('side').oninput({ target: { id: 's-tsize', value: '20', dataset: {} } });
  E('side').innerHTML = run('sideHtml()');
  say('title size is stored on the widget', widgets()[1].titleSize === 20);
  say('side panel offers the two lanes', E('side').innerHTML.includes('id="s-lane"') && !E('side').innerHTML.includes('Lane 3'));
  // ---- finer handles ----
  const css2 = fs.readFileSync(R + 'renderer/styles.css', 'utf8');
  say('corner handles are smaller', /\.lw \.h\{[^}]*width:8px/.test(css2) && !/\.lw \.h\{[^}]*width:12px/.test(css2));
  // ---- multi-select ----
  run('state.editing.sel=[]');
  await run('render()'); // back to a clean selection
  await openEditor();
  ['drrt', 'dret', 'name', 'drdial'].forEach(t => run(`editorAdd('${t}')`));
  const ws = widgets();
  ws[0].x = 100;
  ws[0].y = 100;
  ws[1].x = 300;
  ws[1].y = 100;
  ws[2].x = 500;
  ws[2].y = 100;
  ws[3].x = 100;
  ws[3].y = 300;
  E('canvas').onpointerdown(onW(0));
  (listeners.pointerup || []).slice(-1)[0]?.();
  say('clicking a widget selects just it', sel() === 1);
  E('canvas').onpointerdown(onW(1, { shiftKey: true }));
  say('Shift-click adds a widget to the selection', sel() === 2);
  E('canvas').onpointerdown(onW(1, { shiftKey: true }));
  say('Shift-click again removes it', sel() === 1);
  E('canvas').onpointerdown(onW(1, { shiftKey: true }));
  say('the panel says how many are selected', E('side').innerHTML.includes('2 widgets selected'));
  E('side').oninput({ target: { id: 's-size', value: '44', dataset: {} } });
  say('settings apply to every selected widget', ws[0].textSize === 44 && ws[1].textSize === 44 && ws[2].textSize !== 44);
  E('side').oninput({ target: { dataset: { color: 'bgColor' }, value: '#123456', type: 'color' } });
  say('so do colours', ws[0].bgColor === '#123456' && ws[1].bgColor === '#123456' && ws[2].bgColor === '');
  E('side').onchange({ target: { id: 's-lane', value: '3', dataset: {} } });
  say('and the lane', ws[0].lane === 3 && ws[1].lane === 3 && ws[2].lane === 0);
  const a0 = { x: ws[0].x, y: ws[0].y },
    b0 = { x: ws[1].x, y: ws[1].y };
  drag(onW(0, { clientX: 100, clientY: 100 }), 60, 35);
  say(
    'dragging moves the whole group together by the same amount',
    ws[0].x === a0.x + 60 && ws[1].x === b0.x + 60 && ws[0].y === a0.y + 35 && ws[1].y === b0.y + 35 && sel() === 2
  );
  say('the third widget stayed where it was', ws[2].x === 500 && ws[2].y === 100);
  // marquee
  E('canvas').onpointerdown(ptr({ clientX: 20, clientY: 20 }));
  {
    const mv = (listeners.pointermove || []).slice(-1)[0],
      up = (listeners.pointerup || []).slice(-1)[0];
    mv({ clientX: 620, clientY: 250 });
    up();
  }
  say('a selection rectangle selects every widget inside it', sel() === 3 && run<SF.Widget[]>('state.editing.sel').every(w => w !== ws[3]));
  E('canvas').onpointerdown(ptr({ clientX: 900, clientY: 500 }));
  (listeners.pointerup || []).slice(-1)[0]();
  say('clicking an empty spot clears the selection', sel() === 0);
  run("editorKeyHandler({key:'a',ctrlKey:true,target:{matches:()=>false},preventDefault(){}})");
  say('Ctrl+A selects everything', sel() === 4);
  run("editorKeyHandler({key:'Delete',target:{matches:()=>false}})");
  say('Delete removes everything selected', widgets().length === 0 && sel() === 0);
  // ---- 1.34.1: a widget can be made very small ----
  await openEditor();
  run("editorAdd('dret')");
  {
    const g0 = widgets()[0];
    g0.x = 100;
    g0.y = 100;
    g0.w = 150;
    g0.h = 60;
  }
  {
    const se = (extra: EdPtrOver = {}) =>
        onW(0, { target: { dataset: { h: 'se' }, closest: () => ({ dataset: { i: '0' } }) }, clientX: 250, clientY: 160, ...extra }),
      nw = () => onW(0, { target: { dataset: { h: 'nw' }, closest: () => ({ dataset: { i: '0' } }) }, clientX: 100, clientY: 100 });
    E('canvas').onpointerdown(onW(0));
    (listeners.pointerup || []).slice(-1)[0]?.();
    say(
      'a widget can be as small as 5 units, in the editor and on the grid (it was 40): pulled in from the bottom right corner',
      run('Widgets.MIN') === 5 &&
        (drag(se(), -900, -900), widgets()[0].w === 5 && widgets()[0].h === 5 && widgets()[0].x === 100 && widgets()[0].y === 100)
    );
    widgets()[0].w = 150;
    widgets()[0].h = 60;
    drag(nw(), 900, 900);
    say(
      '...and from the top left corner, with the bottom right corner where it was',
      widgets()[0].w === 5 && widgets()[0].h === 5 && widgets()[0].x === 245 && widgets()[0].y === 155
    );
    widgets()[0].x = 100;
    widgets()[0].y = 100;
    widgets()[0].w = 150;
    widgets()[0].h = 60;
    E('e-snap').onchange({ target: { checked: false } });
    drag(se(), -143, -53);
    say('without snapping the size is exactly what is dragged: 7 by 7 (no grid step, no 40)', widgets()[0].w === 7 && widgets()[0].h === 7);
    say(
      'a small widget that is selected has its handles outside its corners (the class tiny), so the widget itself can be grabbed',
      /class="lw sel tiny[ "]/.test(E('canvas').innerHTML) && (E('canvas').innerHTML.match(/class="h /g) || []).length === 4
    );
    drag(onW(0, { clientX: 105, clientY: 105 }), 50, 40);
    say(
      '...and a drag on the small widget moves it (it is not a resize)',
      widgets()[0].x === 150 && widgets()[0].y === 140 && widgets()[0].w === 7 && widgets()[0].h === 7
    );
    widgets()[0].w = 59;
    widgets()[0].h = 200;
    drag(onW(0, { clientX: 160, clientY: 150 }), 0, 0);
    say(
      'a widget narrower than 60 units counts as small, and one lower than 60 too',
      /class="lw sel tiny[ "]/.test(E('canvas').innerHTML) &&
        ((widgets()[0].w = 200),
        (widgets()[0].h = 59),
        drag(onW(0, { clientX: 160, clientY: 150 }), 0, 0),
        /class="lw sel tiny[ "]/.test(E('canvas').innerHTML))
    );
    widgets()[0].w = 60;
    widgets()[0].h = 60;
    drag(onW(0, { clientX: 160, clientY: 150 }), 0, 0);
    say(
      '...60 by 60 is not small, and keeps its handles on the corners',
      !E('canvas').innerHTML.includes('tiny') && E('canvas').innerHTML.includes('class="lw sel"')
    );
    widgets()[0].w = 7;
    widgets()[0].h = 7;
    E('canvas').onpointerdown(ptr({ clientX: 900, clientY: 500 }));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'a small widget that is not selected has no handles, so nothing special',
      !E('canvas').innerHTML.includes('tiny') && !E('canvas').innerHTML.includes('class="h ')
    );
    E('e-snap').onchange({ target: { checked: true } });
    say(
      'the handles of a small widget are drawn outside the corners (the style sheet)',
      /\.lw\.tiny \.h\.nw\{left:-11px;top:-11px\}\.lw\.tiny \.h\.ne\{right:-11px;top:-11px\}\.lw\.tiny \.h\.sw\{left:-11px;bottom:-11px\}\.lw\.tiny \.h\.se\{right:-11px;bottom:-11px\}/.test(
        css2
      )
    );
  }
  // ---- duplicate for the next lane ----
  await openEditor();
  run("editorAdd('dret')");
  let w0 = widgets()[0];
  w0.x = 100;
  w0.y = 100;
  w0.w = 150;
  w0.h = 60;
  w0.lane = 0;
  run('state.editing.sel=[state.editing.draft.widgets[0]]');
  E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
  say(
    'Duplicate makes a copy for the next lane, directly below',
    widgets().length === 2 &&
      widgets()[1].lane === 1 &&
      widgets()[1].x === 100 &&
      widgets()[1].y === 170 &&
      sel() === 1 &&
      run('state.editing.sel[0]') === widgets()[1]
  );
  drag(onW(1, { clientX: 300, clientY: 300 }), 200, -70); // move the first copy up beside the original, 200 to the right
  say('the copy was moved into the same row', widgets()[1].x === 300 && widgets()[1].y === 100);
  E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
  say(
    'Duplicate repeats the step you moved the last copy by (a row); there is no third lane, so it stays in the last one',
    widgets().length === 3 && widgets()[2].lane === 1 && widgets()[2].x === 500 && widgets()[2].y === 100
  );
  drag(onW(2, { clientX: 600, clientY: 130 }), 0, 100); // nudge the newest copy down, which changes the step for the next one
  E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
  say(
    '...and a new step is learned when you move a copy again',
    widgets()[3].lane === 1 && widgets()[3].x === 700 && widgets()[3].y === widgets()[2].y + 100
  );
  // ---- guidelines ----
  E('e-guides').onclick();
  say(
    'Guidelines button asks for the number of parts and a direction',
    E('dlg').innerHTML.includes('Number of equal parts (2 to 12)') &&
      E('dlg').innerHTML.includes('Vertical lines') &&
      E('dlg').innerHTML.includes('Horizontal lines') &&
      E('dlg').innerHTML.includes('Both')
  );
  document.getElementById('g-n').value = '13';
  await E('gform').onsubmit({ preventDefault() {} });
  say(
    'more than 12 parts is refused',
    E('gerr').textContent === 'Please enter a number from 2 to 12.' && run('state.editing.draft.guides.v.length') === 0
  );
  document.getElementById('g-n').value = '3';
  document.getElementById('g-dir-v').checked = true;
  document.getElementById('g-dir-h').checked = false;
  document.getElementById('g-dir-b').checked = false;
  await E('gform').onsubmit({ preventDefault() {} });
  say(
    '3 lanes, vertical: lines at a third and two thirds',
    run<number[]>('state.editing.draft.guides.v').join() === '333.33,666.67' && run('state.editing.draft.guides.h.length') === 0
  );
  say('guidelines are drawn in the editor', (E('canvas').innerHTML.match(/class="gl gl-v"/g) || []).length === 2);
  E('e-guides').onclick();
  say(
    'clicking Guidelines again turns them off',
    run('state.editing.draft.guides.v.length') === 0 && !E('canvas').innerHTML.includes('class="gl')
  );
  E('e-guides').onclick();
  document.getElementById('g-n').value = '8';
  document.getElementById('g-dir-v').checked = false;
  document.getElementById('g-dir-b').checked = true;
  await E('gform').onsubmit({ preventDefault() {} });
  say(
    '8 lanes, both directions: 7 vertical and 7 horizontal lines',
    run('state.editing.draft.guides.v.length') === 7 && run('state.editing.draft.guides.h.length') === 7
  );
  // a widget dragged near a line sticks to it
  run('state.editing.draft.widgets[0].x=300; state.editing.draft.widgets[0].y=400');
  run('state.editing.sel=[state.editing.draft.widgets[0]]');
  drag(onW(0, { clientX: 310, clientY: 410 }), 48, 0); // (the magnet reaches 3 units since 1.46.1: the right edge is at 498)
  say('dragging a widget near a guideline snaps its edge to it', widgets()[0].x + widgets()[0].w === 500);
  // ---- lane colours ----
  E('e-lanecolors').onclick();
  say(
    'Lane colours lists the two lanes with text and background colours',
    (E('dlg').innerHTML.match(/(Left|Right) lane text colour/g) || []).length === 2 && E('dlg').innerHTML.includes('Theme')
  );
  document.getElementById('lc-t-0').value = '#ff0000';
  document.getElementById('lc-tt-0').checked = false;
  document.getElementById('lc-b-0').value = '#001122';
  document.getElementById('lc-bt-0').checked = false;
  document.getElementById('lc-tt-1').checked = true;
  document.getElementById('lc-bt-1').checked = true;
  await E('lform').onsubmit({ preventDefault() {} });
  say(
    'lane colours are kept on the layout',
    run<unknown[]>('state.editing.draft.laneColors').length === 2 &&
      run('state.editing.draft.laneColors[0].text') === '#ff0000' &&
      run('state.editing.draft.laneColors[1].bg') === ''
  );
  say(
    'widgets of lane 1 show the lane colours in the editor',
    E('canvas').innerHTML.includes('color:#ff0000') && E('canvas').innerHTML.includes('background:#001122')
  );
  run('state.editing.draft.widgets[0].textColor="#00ff00"');
  await run('state.editing.sel=[]');
  run("editorKeyHandler({key:'Escape',target:{matches:()=>false}})");
  const saveCalls: [string, SF.WidgetLayout][] = [];
  const oldAdd = api.add;
  api.add = async (e: string, it: SF.WidgetLayout) => {
    saveCalls.push([e, it]);
    return { id: 'LX' };
  };
  run('state.editing.draft.name="Lanes"');
  await run('editorSave()');
  say(
    'saving keeps guidelines and lane colours',
    saveCalls.length === 1 && saveCalls[0][1].guides!.v.length === 7 && saveCalls[0][1].laneColors![0].bg === '#001122'
  );
  api.add = oldAdd;
  {
    const got = [];
    api.add = async (e: string, _it: SF.WidgetLayout) => {
      got.push(e);
      await new Promise(r => setTimeout(r, 30));
      return { id: 'LY' };
    }; // a second click (or Ctrl+S) while the first save is being written is the same save
    run('state.editing.id=null');
    run('state.editing.draft.name="Twice"');
    const both = await Promise.all([run('editorSave()'), run('editorSave()')]);
    say(
      'saving a new layout twice at once adds it once, and both calls come back saved',
      got.length === 1 && both.every(x => x === true) && run('state.editing.id') === 'LY'
    );
    api.add = oldAdd;
  }
  say(
    "a widget's own colour wins over its lane colour",
    run('Widgets.colorsOf(state.editing.draft.widgets[0], state.editing.draft).color') === '#00ff00' &&
      run('Widgets.colorsOf(state.editing.draft.widgets[0], state.editing.draft).bg') === '#001122'
  );

  // ---- 1.46.1: holding Ctrl snaps to the grid only, the pink lines when an edge lines up, Tidy to grid ----
  await openEditor();
  run("editorAdd('dret')");
  run("editorAdd('dret')");
  {
    const dragWith = (downEv: ReturnType<typeof ptr>, dx: number, dy: number, extra: EdPtrOver = {}) => {
      E('canvas').onpointerdown({ ...downEv });
      const mv = (listeners.pointermove || []).slice(-1)[0],
        up = (listeners.pointerup || []).slice(-1)[0];
      mv({ clientX: downEv.clientX + dx, clientY: downEv.clientY + dy, ...extra });
      const during = E('canvas').innerHTML;
      up();
      return during;
    };
    const put = (g: SF.Widget, x: number, y: number, w: number, h: number) => Object.assign(g, { x, y, w, h });
    const commit = () => run('state.editing.history.touch(), state.editing.history.commit()'); // (the values set by the test are a step of their own)
    const reset = () => {
      put(widgets()[0], 180, 100, 100, 50);
      put(widgets()[1], 302, 300, 100, 50);
      run('state.editing.sel=[state.editing.draft.widgets[0]]');
    };
    const seH = () => onW(0, { target: { dataset: { h: 'se' }, closest: () => ({ dataset: { i: '0' } }) }, clientX: 280, clientY: 150 });
    say('1.46.1: the magnet reaches 3 units (it was 8)', run('Widgets.MAG') === 3);
    reset();
    let during = dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0);
    say('dragging near a neighbour: the edge is pulled to it (the magnets work as before)', widgets()[0].x + 100 === 302);
    say(
      '...and a pink line is drawn where the edges line up (302 of 1000 across)',
      during.includes('class="snapl snapl-v" style="left:30.2%"')
    );
    say('...the line is gone when the mouse is let go', !E('canvas').innerHTML.includes('class="snapl'));
    reset();
    during = dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0, { ctrlKey: true });
    say(
      'holding Ctrl: the same drag goes to the grid only (200), not to the neighbour at 302',
      widgets()[0].x === 200 && widgets()[0].y === 100
    );
    say('...no pink line, as nothing lines up', !during.includes('class="snapl'));
    reset();
    dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0, { metaKey: true });
    say('holding Cmd (a Mac) does the same', widgets()[0].x === 200);
    reset();
    dragWith(seH(), 22, 0);
    say('resizing: the edge is pulled to the neighbour (302)', widgets()[0].x + widgets()[0].w === 302);
    reset();
    dragWith(seH(), 22, 0, { ctrlKey: true });
    say('...and with Ctrl held it goes to the grid (300)', widgets()[0].x + widgets()[0].w === 300);
    put(widgets()[0], 180, 240, 100, 50);
    put(widgets()[1], 600, 300, 100, 50);
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    during = dragWith(onW(0, { clientX: 230, clientY: 260 }), 0, 8);
    say(
      'dragging down: the bottom edge is pulled to the top of the neighbour (300), and the pink line goes across at 300 of the page height',
      widgets()[0].y + 50 === 300 &&
        during.includes(`class="snapl snapl-h" style="top:${(300 / run<number>('Widgets.heightOf(state.editing.draft)')) * 100}%"`)
    );
    E('e-snap').onchange({ target: { checked: false } });
    reset();
    dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0);
    say('with snapping off nothing is pulled (199), Ctrl or not', widgets()[0].x === 199);
    reset();
    dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0, { ctrlKey: true });
    say('...also with Ctrl held', widgets()[0].x === 199);
    E('e-snap').onchange({ target: { checked: true } });
    say(
      'the pink lines have their own style (solid, they never catch the mouse)',
      /\.snapl\{position:absolute;pointer-events:none/.test(css2) &&
        /\.snapl-v\{[^}]*1px solid #ff3df0/.test(css2) &&
        /\.snapl-h\{[^}]*1px solid #ff3df0/.test(css2)
    );
    // the side panel
    run('state.editing.sel=[]');
    E('canvas').onpointerdown(ptr({ clientX: 900, clientY: 500 }));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'nothing selected: the side panel offers Tidy all widgets to the grid, and tells about Ctrl',
      E('side').innerHTML.includes('id="s-tidyall"') &&
        E('side').innerHTML.includes('Tidy all widgets to the grid') &&
        E('side').innerHTML.includes('Hold Ctrl')
    );
    reset();
    E('canvas').onpointerdown(onW(0, { clientX: 230, clientY: 120 }));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'a widget selected: Tidy to grid is in the Arrange folder, with the tip about Ctrl',
      E('side').innerHTML.includes('data-side="arrange"') &&
        E('side').innerHTML.includes('id="s-tidy"') &&
        E('side').innerHTML.includes('Hold Ctrl') &&
        !E('side').innerHTML.includes('id="s-tidyall"')
    );
    // Tidy to grid
    put(widgets()[0], 103, 97, 101, 52);
    put(widgets()[1], 302, 300, 100, 50);
    commit();
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    E('side').onclick({ target: { closest: () => ({ id: 's-tidy' }) } });
    say(
      'Tidy to grid: the edges of the selected widget go to the grid',
      widgets()[0].x === 105 && widgets()[0].y === 95 && widgets()[0].w === 100 && widgets()[0].h === 55
    );
    say('...a widget that is not selected stays where it was', widgets()[1].x === 302);
    say('...and it says what happened', E('e-msg').textContent === 'Tidied 1 widget to the grid.');
    E('side').onclick({ target: { closest: () => ({ id: 's-tidy' }) } });
    say('...tidying again says it is already on the grid', E('e-msg').textContent === 'Everything was already on the grid.');
    run('editorUndo()');
    say(
      'Undo puts the widget back (one step)',
      widgets()[0].x === 103 && widgets()[0].y === 97 && widgets()[0].w === 101 && widgets()[0].h === 52 && widgets()[1].x === 302
    );
    run('state.editing.sel=[]');
    E('side').onclick({ target: { closest: () => ({ id: 's-tidyall' }) } });
    say(
      'Tidy all: with nothing selected every widget is tidied',
      widgets()[0].x === 105 &&
        widgets()[1].x === 300 &&
        widgets()[1].w === 100 &&
        E('e-msg').textContent === 'Tidied 2 widgets to the grid.'
    );
    run('editorUndo()');
    say('...and Undo brings both back in one step', widgets()[0].x === 103 && widgets()[1].x === 302);
  }

  // ---- 1.47.0: align, spread out, same size, mirror, and resizing several widgets at once ----
  await openEditor();
  ['dret', 'dret', 'dret', 'dret'].forEach(t => run(`editorAdd('${t}')`));
  {
    const put = (g: SF.Widget, x: number, y: number, w: number, h: number) => Object.assign(g, { x, y, w, h }),
      click = (k: string) => E('side').onclick({ target: { closest: () => ({ dataset: { arr: k } }) } });
    const commit = () => run('state.editing.history.touch(), state.editing.history.commit()'),
      msg = () => E('e-msg').textContent,
      side = () => E('side').innerHTML;
    const pick = (...i: number[]) => {
      run('state.editing.sel=[]');
      i.forEach(n => E('canvas').onpointerdown(onW(n, { clientX: 150, clientY: 120, shiftKey: true })));
    }; // (Shift-click each one: the canvas and the side panel are drawn again, as when a person selects)
    const reset = () => {
      put(widgets()[0], 100, 100, 100, 50);
      put(widgets()[1], 150, 160, 100, 50);
      put(widgets()[2], 500, 220, 100, 50);
      put(widgets()[3], 702, 400, 50, 50);
      widgets().forEach(g => {
        g.titleAlign = '';
        g.valueAlign = '';
        g.opt = {};
      });
      commit();
    };
    const frameAt = (h: string, x: number, y: number) =>
      ptr({ target: { dataset: { gh: h }, closest: () => null }, clientX: x, clientY: y });
    const dragFrame = (h: string, x: number, y: number, dx: number, dy: number, extra: EdPtrOver = {}) => {
      E('canvas').onpointerdown(frameAt(h, x, y));
      const mv = (listeners.pointermove || []).slice(-1)[0],
        up = (listeners.pointerup || []).slice(-1)[0];
      mv({ clientX: x + dx, clientY: y + dy, ...extra });
      const during = E('canvas').innerHTML;
      up();
      return during;
    };
    // what the side panel offers
    reset();
    pick(0, 1, 2);
    say(
      '1.47.0: several widgets selected: Align (with the selection), Spread out, Same size, and the three mirrors are offered',
      [
        'align-left',
        'align-center',
        'align-right',
        'align-top',
        'align-middle',
        'align-bottom',
        'dist-x',
        'dist-y',
        'mirror-sel',
        'mirror-page',
        'flip-sel'
      ].every(k => side().includes(`data-arr="${k}"`)) &&
        side().includes('data-size="w"') &&
        side().includes('data-size="h"') &&
        side().includes('Align with the selection')
    );
    pick(0, 1);
    say(
      '...two widgets: nothing to spread out (it needs three)',
      !side().includes('dist-x') && side().includes('mirror-sel') && side().includes('data-size="w"')
    );
    pick(0);
    say(
      '...one widget: Align with the page and Mirror across the page only',
      side().includes('Align with the page') &&
        side().includes('data-arr="align-left"') &&
        side().includes('data-arr="mirror-page"') &&
        !side().includes('dist-x') &&
        !side().includes('data-size') &&
        !side().includes('mirror-sel') &&
        !side().includes('flip-sel')
    );
    // align
    pick(0, 1, 2);
    click('align-left');
    say(
      'Align left: every widget of the selection goes to the left edge of the selection',
      widgets()
        .slice(0, 3)
        .every(g => g.x === 100) &&
        widgets()[2].y === 220 &&
        msg() === 'Aligned 3 widgets to the left.'
    );
    say('...the widget that was not selected stayed', widgets()[3].x === 702);
    click('align-left');
    say('...doing it again says they are there already', msg() === 'They were already there.');
    run('editorUndo()');
    say('...Undo puts all three back in one step', widgets()[0].x === 100 && widgets()[1].x === 150 && widgets()[2].x === 500);
    pick(0, 1, 2);
    click('align-bottom');
    say(
      'Align bottom: the bottoms line up with the lowest (270)',
      widgets()
        .slice(0, 3)
        .every(g => g.y + g.h === 270) && msg() === 'Aligned 3 widgets to the bottom.'
    );
    reset();
    pick(1);
    click('align-center');
    say(
      'one widget aligns with the page: centered (450 + 50)',
      widgets()[1].x === 450 && widgets()[1].y === 160 && msg() === 'Aligned 1 widget in the center.'
    );
    reset();
    pick(1);
    click('align-right');
    say('...and to the right of the page', widgets()[1].x + widgets()[1].w === 1000);
    // spread out
    reset();
    pick(0, 1, 2);
    click('dist-x');
    say(
      'Spread out across: the outer two stay, the one between goes in the middle (gaps of 100)',
      widgets()[0].x === 100 && widgets()[2].x === 500 && widgets()[1].x === 300 && msg() === 'Spread 3 widgets out evenly across.'
    );
    reset();
    pick(0, 1, 2);
    click('dist-y');
    say(
      'Spread out down: the heights are shared out (100, 160 and 220: the middle goes to 160 already)',
      widgets()[1].y === 160 && widgets()[0].y === 100 && widgets()[2].y === 220
    );
    put(widgets()[0], 100, 100, 300, 50);
    put(widgets()[1], 200, 160, 300, 50);
    put(widgets()[2], 400, 220, 100, 50);
    commit();
    pick(0, 1, 2);
    click('dist-x');
    say(
      'widgets that are wider together than the room: nothing moves, and it says why',
      widgets()[1].x === 200 && /wider together/.test(msg())
    );
    // same size
    put(widgets()[1], 150, 160, 80, 50);
    commit();
    pick(0, 1, 2);
    say(
      '...the width shows "different" and the height shows the one height they share (50)',
      /data-size="w"[^>]*placeholder="different"/.test(side()) && /data-size="h"[^>]*value="50"/.test(side())
    );
    E('side').oninput({ target: { dataset: { size: 'w' }, value: '120' } });
    say(
      'typing a width gives every selected widget that width (the one that was not selected stays)',
      widgets()
        .slice(0, 3)
        .every(g => g.w === 120) && widgets()[3].w === 50
    );
    E('side').oninput({ target: { dataset: { size: 'h' }, value: '30' } });
    say(
      '...and a height',
      widgets()
        .slice(0, 3)
        .every(g => g.h === 30)
    );
    E('side').oninput({ target: { dataset: { size: 'w' }, value: '5000' } });
    say(
      '...a widget stops at the edge of the page, whatever is typed',
      widgets()
        .slice(0, 3)
        .every(g => g.x + g.w <= 1000) && widgets()[2].x + widgets()[2].w === 1000
    );
    E('side').oninput({ target: { dataset: { size: 'w' }, value: '' } });
    say('...an empty field changes nothing', widgets()[2].x + widgets()[2].w === 1000);
    E('side').oninput({ target: { dataset: { size: 'h' }, value: '1' } });
    say(
      '...nothing gets smaller than the smallest size',
      widgets()
        .slice(0, 3)
        .every(g => g.h === 5)
    );
    reset();
    pick(0, 1);
    E('e-msg').textContent = '';
    click('dist-x');
    say('two widgets: Spread out does nothing (it needs three), not even a message', msg() === '' && widgets()[1].x === 150);
    reset();
    pick(2);
    E('e-msg').textContent = '';
    click('mirror-sel');
    click('flip-sel');
    say(
      'one widget: Mirror in the selection and Flip do nothing (the selection is the widget itself), and its text alignment stays',
      msg() === '' && widgets()[2].x === 500 && widgets()[2].titleAlign === '' && widgets()[2].y === 220
    );
    // mirror
    reset();
    put(widgets()[0], 100, 100, 100, 50);
    put(widgets()[1], 300, 160, 60, 50);
    widgets()[0].titleAlign = '';
    widgets()[1].valueAlign = 'left';
    commit();
    pick(0, 1);
    click('mirror-sel');
    say(
      'Mirror in the selection: left to right inside the box that holds them (100 to 360)',
      widgets()[0].x === 260 &&
        widgets()[1].x === 100 &&
        widgets()[0].y === 100 &&
        widgets()[1].y === 160 &&
        msg() === 'Mirrored 2 widgets in the selection.'
    );
    say(
      '...the text alignment is swapped too: a title on the left goes right, a text on the left goes right',
      widgets()[0].titleAlign === 'right' && widgets()[1].valueAlign === 'right' && widgets()[1].titleAlign === 'right'
    );
    click('mirror-sel');
    say(
      '...mirroring again puts the places and the alignment back',
      widgets()[0].x === 100 && widgets()[1].x === 300 && widgets()[1].valueAlign === 'left' && widgets()[0].titleAlign === 'left'
    );
    run('editorUndo()');
    run('editorUndo()');
    say(
      '...and each mirror is one step for Undo (twice undone: as at the start)',
      widgets()[0].x === 100 && widgets()[1].x === 300 && widgets()[0].titleAlign === '' && widgets()[1].valueAlign === 'left'
    );
    reset();
    pick(2);
    click('mirror-page');
    say(
      'Mirror across the page: one widget goes to the other side of the middle (500 + 100 = 600 from the left becomes 400)',
      widgets()[2].x === 400 && widgets()[2].y === 220 && msg() === 'Mirrored 1 widget across the page.'
    );
    reset();
    pick(0, 1, 2);
    click('mirror-page');
    say('...several widgets: each goes to the other side', widgets()[0].x === 800 && widgets()[1].x === 750 && widgets()[2].x === 400);
    reset();
    pick(0, 1, 2);
    click('flip-sel');
    say(
      'Flip top to bottom: inside the box that holds them (100 to 270), the text is left as it is',
      widgets()[0].y === 220 &&
        widgets()[2].y === 100 &&
        widgets()[1].y === 160 &&
        widgets()[0].titleAlign === '' &&
        widgets()[0].x === 100 &&
        msg() === 'Flipped 3 widgets top to bottom.'
    );
    reset();
    run("state.editing.draft.widgets.push(Widgets.newWidget('carpicture', 0, 100, 400))");
    pick(4);
    widgets()[4].opt = {};
    click('mirror-page');
    say('a slotcar picture flips its picture when it is mirrored across the page', widgets()[4].opt.carMirror === true);
    run('state.editing.draft.widgets.pop()');
    // the frame round several widgets
    reset();
    pick(0, 1, 2);
    say(
      'several selected: a frame with four handles is drawn round them (100 to 600 across, 100 to 270 down)',
      (E('canvas').innerHTML.match(/data-gh="/g) || []).length === 4 &&
        E('canvas').innerHTML.includes('class="gbox" style="left:10%;top:17.76')
    );
    pick(1);
    say(
      '...one selected: no frame (the widget has its own handles)',
      !E('canvas').innerHTML.includes('gbox') && (E('canvas').innerHTML.match(/data-h="/g) || []).length === 4
    );
    // resizing them all by the frame
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 50, 0);
    say(
      'dragging the bottom right corner of the frame: the box is 550 wide instead of 500, and every widget scales with it (a left edge at 150 goes to 155, the box edge goes exactly to 650)',
      widgets()[2].x + widgets()[2].w === 650 &&
        widgets()[0].x === 100 &&
        widgets()[0].w === 110 &&
        widgets()[1].x === 155 &&
        widgets()[0].y === 100 &&
        widgets()[0].h === 50
    );
    say('...the widget that was not selected stayed', widgets()[3].x === 702 && widgets()[3].w === 50);
    say('...and no pink line is left when the mouse is let go', !E('canvas').innerHTML.includes('class="snapl'));
    run('editorUndo()');
    say(
      '...all of it is one step for Undo',
      widgets()[0].w === 100 && widgets()[1].x === 150 && widgets()[2].x === 500 && widgets()[2].w === 100
    );
    reset();
    pick(0, 1, 2);
    dragFrame('nw', 100, 100, 50, 50);
    say(
      'the top left corner works the other way: the bottom right stays (600, 270)',
      widgets()[2].x + widgets()[2].w === 600 &&
        Math.max(
          ...widgets()
            .slice(0, 3)
            .map(g => g.y + g.h)
        ) === 270 &&
        widgets()[0].x === 150 &&
        widgets()[0].y === 150
    );
    reset();
    pick(0, 1, 2);
    let during = dragFrame('se', 600, 270, 99, 0);
    say(
      'the right edge of the frame is pulled to a neighbour (702) like a single widget (the grid would say 700), and the pink line shows',
      widgets()[2].x + widgets()[2].w === 702 && during.includes(`class="snapl snapl-v" style="left:${(702 / 1000) * 100}%"`)
    );
    say('...and the pink line is gone when the mouse is let go', !E('canvas').innerHTML.includes('class="snapl'));
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 99, 0, { ctrlKey: true });
    say('...(and no line is left behind)', !E('canvas').innerHTML.includes('class="snapl'));
    say('...holding Ctrl: the grid only (700)', widgets()[2].x + widgets()[2].w === 700);
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 99, 0, { metaKey: true });
    say('...Cmd does the same', widgets()[2].x + widgets()[2].w === 700);
    E('e-snap').onchange({ target: { checked: false } });
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 99, 0);
    say(
      'with snapping off nothing is pulled (699), and the widgets scale to whole units, not to the grid (a left edge at 500 goes to 579, not 580)',
      widgets()[2].x + widgets()[2].w === 699 &&
        widgets()[2].x === 579 &&
        widgets()
          .slice(0, 3)
          .every(g => Number.isInteger(g.x) && Number.isInteger(g.w))
    );
    E('e-snap').onchange({ target: { checked: true } });
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, -2000, -2000);
    say(
      'squeezing the selection as far as it goes: no widget gets smaller than the smallest size',
      widgets()
        .slice(0, 3)
        .every(g => g.w >= 5 && g.h >= 5)
    );
    reset();
    pick(0, 1, 2);
    E('canvas').onpointerdown(frameAt('se', 600, 270));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'pressing a corner of the frame and letting go without moving changes nothing',
      widgets()[0].x === 100 && widgets()[0].w === 100 && widgets()[1].x === 150 && widgets()[2].w === 100
    );
    reset();
    pick(1);
    dragFrame('se', 250, 210, 80, 40);
    say(
      'a corner handle of the frame does nothing when only one widget is selected',
      widgets()[1].x === 150 && widgets()[1].w === 100 && widgets()[1].h === 50
    );
    say(
      'the frame has its own style (dashed, handles that take the mouse, above the widgets)',
      /\.gbox\{position:absolute;border:1px dashed #4c9aff;pointer-events:none;z-index:11\}/.test(css2) &&
        /\.gbox \.h\{[^}]*pointer-events:auto/.test(css2)
    );
  }

  // ---- batch 1 findings ----
  /** a fake change event on a number field: the page reads its value and writes the value it kept back into it */
  type BValueEvent = { target: { value: string | number } };
  /** a field of a kind of record as schema.js describes it (schema.<kind>.fields), as far as the tests read it: whether a picture is optional */
  interface BSchemaField extends SF.SchemaFieldDef {
    optional?: boolean;
  }
  /** a call or an ambient sound of the audio set open in the Audio Settings editor (audEd.draft.calls.<id>), as the tests read it */
  interface BAudioCall {
    lines: unknown[];
    on?: boolean;
    cooldown?: number;
    coolFor?: string;
    vol?: number;
    delay?: number;
    who?: string;
    near?: number;
    cut?: boolean;
    fadeIn?: number;
    fadeOut?: number;
  }
  run("document.querySelector('h1')");
  run<SF.ScreenTestElement>('tabsEl').onclick({ target: { closest: () => ({ dataset: { id: 'live' } }) } });
  say('the Live Race tab opens the second screen instead of a page', opened.length === 1 && run('state.tab') !== 'live');
  run("state.setupSub='setups'");
  store.drivers.push(...Array.from({ length: 7 }, (_, i) => ({ id: 'q' + i, name: 'Driver' + i })));
  run("state.tab='home'");
  await run('render()');
  const full = E('view').innerHTML;
  const outsideSelects = full.replace(/<select[\s\S]*?<\/select>/g, '');
  say(
    'Home no longer lists drivers, slotcars, tracks or race setups under Available (1.10.1)',
    !full.includes('Available') &&
      !full.includes('data-more') &&
      !full.includes('class="grid"') &&
      !full.includes('Show all') &&
      !/Driver\d/.test(outsideSelects),
    outsideSelects.slice(0, 200)
  );
  say(
    '...a lane has a button to choose its racer and its car, and Home has Start a session',
    /data-h-racer="0"[^]*data-h-car="0"/.test(full) && full.includes('Start a session')
  );
  store.drivers.length = 0;
  run("state.sub='tracks'; state.tab='settings'");
  await run('render()');
  // ---- App Settings > App Theme ----
  const withMerge = async (fn: () => Promise<void>) => {
    const keep = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    };
    try {
      await fn();
    } finally {
      api.setSettings = keep;
    }
  }; // the real setSettings answers with all the settings, not just the change
  await withMerge(async () => {
    const sheet: Record<string, Record<string, string>> = {};
    for (const m of fs.readFileSync(R + 'renderer/styles.css', 'utf8').matchAll(/^\[data-theme="(\w+)"\]\{([^}]*)\}/gm))
      sheet[m[1]] = Object.fromEntries(
        m[2]
          .split(';')
          .filter(Boolean)
          .map(x => x.split(':'))
          .map(([k, v]): [string, string] => [k.slice(2), v])
      );
    const keepQuery = document.querySelector;
    document.querySelector = (sel: string) => ({ sel });
    ctx.getComputedStyle = (el: { sel: string }) => ({
      getPropertyValue: (n: string) =>
        (sheet[(/data-pick="(\w+)"/.exec(el.sel) || [])[1]] || ({} as Record<string, string>))[n.slice(2)] || ''
    }); // the page would answer from styles.css
    const props = () => document.documentElement.style.props,
      th = () => E('settingsbox').innerHTML,
      pick = (k: string) => E('settingsbox').onclick({ target: { closest: () => ({ dataset: { pick: k } }) } });
    run("state.settings={theme:'dark'}; state.tab='settings'; state.settingsSub='theme'");
    await run('render()');
    say(
      'App Settings has an App Theme tab (2.4.0, Settings Hub: under Look and feel, between Display and units and Home and club), and Display has no theme choice',
      E('settingstabs').innerHTML.indexOf('Display and units') < E('settingstabs').innerHTML.indexOf('App Theme') &&
        E('settingstabs').innerHTML.indexOf('App Theme') < E('settingstabs').innerHTML.indexOf('Home and club')
    );
    say(
      'App Theme: a tile for every theme with the current one marked',
      ['dark', 'light', 'midnight', 'forest', 'sunset', 'violet', 'carbon', 'ocean', 'custom'].every(k =>
        th().includes('data-pick="' + k + '"')
      ) &&
        th().includes('data-pick="dark" aria-pressed="true"') &&
        th().includes('✓ Dark') &&
        th().includes('data-pick="midnight" aria-pressed="false"')
    );
    say(
      '...and a colour picker for each colour of the Custom theme',
      ['bg', 'panel', 'ink', 'muted', 'line', 'accent'].every(k => th().includes('data-color="' + k + '"'))
    );
    let n = calls.length;
    await pick('midnight');
    say(
      'choosing a ready-made theme saves and applies it, and puts no colours of its own on the page',
      calls.slice(n).some(c => c[0] === 'settings' && c[1].theme === 'midnight') &&
        document.documentElement.dataset.theme === 'midnight' &&
        ['--bg', '--panel', '--ink', '--muted', '--line', '--accent', '--on-accent'].every(k => props()[k] === '')
    );
    n = calls.length;
    await pick('custom');
    const seeded = (calls.slice(n).find(c => c[0] === 'settings') || [])[1] || {};
    say(
      'choosing Custom for the first time starts from the colours of the theme you were on',
      seeded.theme === 'custom' &&
        seeded.customColors &&
        seeded.customColors.bg === '#0e1624' &&
        seeded.customColors.panel === '#16233a' &&
        seeded.customColors.accent === '#4c9aff'
    );
    say(
      '...and puts those colours on the page, with a readable text colour for the accent',
      document.documentElement.dataset.theme === 'custom' &&
        props()['--bg'] === '#0e1624' &&
        props()['--accent'] === '#4c9aff' &&
        props()['--on-accent'] === '#000000'
    );
    n = calls.length;
    E('settingsbox').oninput({ target: { dataset: { color: 'accent' }, value: '#00ff88' } });
    say(
      'moving a colour shows it at once, without saving yet',
      props()['--accent'] === '#00ff88' &&
        calls.length === n &&
        run('state.settings.customColors.accent') === '#00ff88' &&
        document.documentElement.dataset.theme === 'custom'
    );
    await E('settingsbox').onchange({ target: { dataset: { color: 'accent' } } });
    say(
      'letting go saves all the colours as the Custom theme',
      calls
        .slice(n)
        .some(
          c =>
            c[0] === 'settings' && c[1].theme === 'custom' && c[1].customColors.accent === '#00ff88' && c[1].customColors.bg === '#0e1624'
        )
    );
    E('settingsbox').oninput({ target: { dataset: { color: 'bg' }, value: 'javascript:alert(1)' } });
    say(
      'a colour that is not a plain hex colour is ignored',
      run('state.settings.customColors.bg') === '#0e1624' && props()['--bg'] === '#0e1624'
    );
    E('settingsbox').oninput({ target: { dataset: { color: 'ink' }, value: '#0e1624' } });
    say('text in the colour of the background gets a warning', E('th-warn').textContent.includes('hard to read'));
    await pick('dark');
    say(
      'going back to a ready-made theme takes the custom colours off the page, but keeps them',
      props()['--bg'] === '' &&
        props()['--on-accent'] === '' &&
        document.documentElement.dataset.theme === 'dark' &&
        run('state.settings.customColors.accent') === '#00ff88'
    );
    n = calls.length;
    await pick('custom');
    say(
      'choosing Custom again brings its own colours back (it is not started over)',
      !calls.slice(n).some(c => c[1] && c[1].customColors) && props()['--accent'] === '#00ff88'
    );
    E('th-from').value = 'forest';
    ctx.confirm = () => false;
    n = calls.length;
    await E('settingsbox').onclick({ target: { id: 'th-copy', closest: () => null } });
    say(
      'copying the colours of a theme asks first when you already have your own, and changes nothing on No',
      calls.length === n && props()['--accent'] === '#00ff88'
    );
    ctx.confirm = () => true;
    await E('settingsbox').onclick({ target: { id: 'th-copy', closest: () => null } });
    say(
      '...and on Yes your colours become those of that theme',
      props()['--bg'] === '#121a16' && props()['--accent'] === '#3ecf8e' && run('state.settings.customColors.panel') === '#1b2721'
    );
    run("state.settings={theme:'custom',customColors:{bg:'red;background:url(//x)',panel:'#fff',ink:'expression(1)',accent:'#12'}}");
    run('applyTheme()');
    say(
      'colours from a file that are not plain hex colours never reach the page (the Dark colour is used instead)',
      props()['--bg'] === '#171b21' &&
        props()['--panel'] === '#ffffff' &&
        props()['--ink'] === '#e8e6e1' &&
        props()['--accent'] === '#e5484d'
    );
    run("state.settings={theme:'neon'}");
    run('applyTheme()');
    say(
      'a theme this version does not know falls back to Dark',
      document.documentElement.dataset.theme === 'dark' && props()['--bg'] === ''
    );
    document.querySelector = keepQuery;
    delete ctx.getComputedStyle;
    run("state.settings={theme:'dark'}; state.settingsSub='general'");
  });
  say(
    'tabs, left to right',
    run('TABS.map(t=>t[1]).join()') === 'Home,Database,Race Setup,Customization,App Settings,Racing Rules,Live Race'
  );
  {
    const t = E('tabs').innerHTML,
      live = t.slice(t.indexOf('data-id="live"') - 80);
    const litHtml = run<string>(
      `(() => { const keepR = state.race, keepL = live; state.race = {}; live = { alive: true, phase: 'running' }; const el = { innerHTML: '' }; try { renderTabs(el, tabsNow(), 'home', () => {}, TAB_ICONS); } finally { state.race = keepR; live = keepL; } return el.innerHTML; })()`
    );
    const litLive = litHtml.slice(litHtml.indexOf('data-id="live"') - 80);
    say(
      'no race is running: the Live Race tab is switched off, a Live on Air sign with the light out (grey light, hidden from screen readers) and a hint that it still opens the Live Race',
      (t.match(/class="tab onair/g) || []).length === 1 &&
        /class="tab onair off"[^>]*data-id="live"/.test(t) &&
        live.includes('<span class="led" aria-hidden="true"></span>Live Race</button>') &&
        live.includes('title="No race is running. Opens the Live Race on a second screen anyway."') &&
        !t.includes('led red') &&
        !t.includes('racetab')
    );
    say(
      'a race is running: the Live Race tab is lit as before, a red light in front of the name, and the Race tab is there too',
      (litHtml.match(/class="tab onair/g) || []).length === 1 &&
        /class="tab onair"[^>]*data-id="live"/.test(litHtml) &&
        litLive.includes('<span class="led red" aria-hidden="true"></span>Live Race</button>') &&
        litLive.includes('title="Opens the Live Race on a second screen"') &&
        !litHtml.includes('onair off') &&
        (litHtml.match(/class="led red"/g) || []).length === 1 &&
        litHtml.includes('racetab')
    );
    say(
      '...the other tabs are plain (no light), there is only one sign, and it never claims to be the open page',
      !t.slice(0, t.indexOf('class="tab onair')).includes('led') &&
        /data-id="live"/.test(t) &&
        !/aria-selected="true"[^>]*data-id="live"/.test(t) &&
        !/aria-selected="true"[^>]*data-id="live"/.test(litHtml)
    );
    say(
      '...and the switched-off sign still works: clicking it picks the Live Race tab (it is a button like the lit one)',
      (() => {
        let picked = '';
        const el: { innerHTML: string; onclick?: (ev: unknown) => void } = { innerHTML: '' };
        run<(el: object, tabs: unknown, current: string, pick: (id: string) => void) => void>('renderTabs')(
          el,
          run('tabsNow()'),
          'home',
          (id: string) => {
            picked = id;
          }
        );
        el.onclick!({ target: { closest: () => ({ dataset: { id: 'live' } }) } });
        return picked === 'live';
      })()
    );
    say(
      'the two looks are part of the stylesheet: lit = red letters and light inside a red outline, no background of its own, no animation; off = grey letters, no glow, a grey light, and the outline lights up only a little on hover',
      (css => {
        const sign = (css.match(/\.tab\.onair\{[^}]*\}/) || [''])[0],
          led = (css.match(/\.led\.red\{[^}]*\}/) || [''])[0],
          off = (css.match(/\.tab\.onair\.off\{[^}]*\}/) || [''])[0],
          offLed = (css.match(/\.tab\.onair\.off \.led\{[^}]*\}/) || [''])[0],
          offHover = (css.match(/\.tab\.onair\.off:hover\{[^}]*\}/) || [''])[0];
        return (
          /background:transparent/.test(sign) &&
          !/background:#/.test(sign) &&
          /color:var\(--onair\)/.test(sign) &&
          /border:1\.5px solid var\(--onair\)/.test(sign) &&
          /background:#ff3b3b/.test(led) &&
          !/animation|@keyframes/.test(sign + led + off + offLed) &&
          !/@keyframes/.test(css.slice(css.indexOf('.tab.onair'), css.indexOf('.led.red') + 200)) &&
          /--onair:color-mix\(in srgb,var\(--muted\)/.test(off) &&
          /text-shadow:none/.test(off) &&
          /box-shadow:none/.test(off) &&
          /background:#555a63/.test(offLed) &&
          !/ff3b3b/.test(off + offLed) &&
          /color:var\(--ink\)/.test(offHover)
        );
      })(require('fs').readFileSync(__dirname + '/../renderer/styles.css', 'utf8'))
    );
  }
  // the line pictures at the left of the main tabs (icons.js)
  {
    const t = E('tabs').innerHTML,
      btn = (id: string) => (t.split('</button>').find(b => b.includes(`data-id="${id}"`)) || '') + '</button>',
      label = {
        home: 'Home',
        database: 'Database',
        setup: 'Race Setup',
        custom: 'Customization',
        settings: 'App Settings',
        rules: 'Racing Rules'
      };
    say(
      'every main tab except Live Race has a line picture before its name: first in the button, 18 pixels, hidden from screen readers',
      Object.keys(label).every(
        id =>
          btn(id).startsWith('<button class="tab hasico"') &&
          btn(id).includes(`><svg class="tabico" viewBox="0 0 24 24" width="18" height="18" `) &&
          btn(id).includes('aria-hidden="true"') &&
          btn(id).endsWith(`</svg>${label[id as keyof typeof label]}</button>`)
      ) && (t.match(/class="tabico"/g) || []).length === 6
    );
    say(
      '...the name of each tab is still plain text next to it (for screen readers and for the keys)',
      Object.keys(label).every(
        id =>
          btn(id)
            .replace(/<svg.*?<\/svg>/, '')
            .replace(/<[^>]*>/g, '') === label[id as keyof typeof label]
      )
    );
    say(
      '...the Live Race tab gets no picture: it keeps its Live on Air light (switched off when no race is running)',
      !btn('live').includes('<svg') && btn('live').includes('class="tab onair off"') && btn('live').includes('class="led"')
    );
    say(
      'each picture is one of the set: Home a house, Database and Racing Rules the pictures of those tiles on the Live Race page, and the others their own',
      run('JSON.stringify(TAB_ICONS)') ===
        '{"home":"home","database":"database","setup":"setup","custom":"custom","settings":"settings","rules":"rules"}' &&
        Object.keys(label).every(id => btn(id).includes(run(`Icons.PATHS[TAB_ICONS.${id}]`))) &&
        ['database', 'rules'].every(id => btn(id).includes(run(`Icons.PATHS.${id}`)))
    );
    say(
      '...all of them different, so no two tabs look alike',
      new Set(Object.keys(label).map(id => (btn(id).match(/<svg.*<\/svg>/) || [''])[0])).size === 6
    );
    say(
      'the tabs inside a page (Timing Hardware) have no pictures; the side lists of App Settings, Customization and Database have them (2.4.0), as the Race Setup sub-tabs (1.45.0)',
      !E('hwtabs').innerHTML.includes('<svg') &&
        E('settingstabs').innerHTML.includes('class="tab hasico"') &&
        E('settingstabs').innerHTML.includes('<svg')
    );
    say(
      'a tab that is given no picture (or one that does not exist) stays a plain tab',
      run(
        `(() => { const el = { innerHTML: '' }; renderTabs(el, [['a', 'A'], ['b', 'B'], ['c', 'C']], 'a', () => {}, { b: 'nope', c: 'constructor' }); return el.innerHTML; })()`
      ) ===
        '<button class="tab" role="tab" aria-selected="true" data-id="a">A</button><button class="tab" role="tab" aria-selected="false" data-id="b">B</button><button class="tab" role="tab" aria-selected="false" data-id="c">C</button>'
    );
    say(
      'the picture does not change what a click does (it is part of the button)',
      (() => {
        run('globalThis.__p=[]');
        run(
          `(() => { const el = { innerHTML: '', onclick: null }; renderTabs(el, [['a', 'A']], 'b', id => globalThis.__p.push(id), { a: 'home' }); el.onclick({ target: { closest: () => ({ dataset: { id: 'a' } }) } }); })()`
        );
        return run<string[]>('globalThis.__p').join() === 'a';
      })()
    );
    say(
      'the pictures are part of the stylesheet: in the accent colour of the theme (the colour of the Start Race button), so they change with the theme, and placed left of the text with a small gap',
      (css => {
        const rule = (css.match(/\.tab \.tabico\{[^}]*\}/) || [''])[0],
          row = (css.match(/\.tab\.hasico\{[^}]*\}/) || [''])[0],
          btn = (css.match(/(?:^|[}\n])\.btn\.primary\{[^}]*\}/) || [''])[0]; // (the rule itself, not the one on the Race Setup pages: .setuppage .btn.primary)
        return (
          /color:var\(--accent-text,var\(--accent\)\)/.test(rule) &&
          !/#[0-9a-f]{3}|rgb|hsl/i.test(rule) &&
          /display:inline-flex/.test(row) &&
          /align-items:center/.test(row) &&
          /gap:\d+px/.test(row) &&
          !/flex-direction|order:/.test(row) &&
          /background:var\(--accent-fill,var\(--accent\)\)/.test(btn)
        );
      })(require('fs').readFileSync(__dirname + '/../renderer/styles.css', 'utf8'))
    );
  }
  run("state.tab='settings'");
  await run('render()');
  say('App Settings: app name field', E('view').innerHTML.includes('App Settings') && E('settingsbox').innerHTML.includes('id="appname"'));
  await E('appname').onchange({ target: { value: ' Dutch Timing ' } });
  say(
    'the app name is saved trimmed',
    calls.some(c => c[0] === 'settings' && c[1].appName === 'Dutch Timing')
  );
  say(
    'App Settings: the labels are "App Name" and "Welcome Message", the message field shows the standard message as its placeholder',
    E('settingsbox').innerHTML.includes('>App Name (shown at the top of the window)<') &&
      E('settingsbox').innerHTML.includes('>Welcome Message (shown at the top of the Home tab)<') &&
      E('settingsbox').innerHTML.includes('id="welcome"') &&
      E('settingsbox').innerHTML.includes('placeholder="Welcome to SlotForge Stage!"')
  );
  await E('welcome').onchange({ target: { value: "  Race night at <Dutch's> track  " } });
  say(
    'the welcome message is saved trimmed',
    calls.some(c => c[0] === 'settings' && c[1].welcome === "Race night at <Dutch's> track")
  );
  run("state.tab='home'");
  await run('render()');
  say(
    'Home shows the welcome message (as plain text: nothing in it is run as markup) instead of the standard one',
    E('view').innerHTML.includes('<h1>Race night at &lt;Dutch&#39;s&gt; track</h1>') &&
      !E('view').innerHTML.includes('Welcome to the SlotForge')
  );
  run("state.tab='settings'");
  await run('render()');
  await E('welcome').onchange({ target: { value: '   ' } });
  say(
    'an empty welcome message brings back the standard one',
    calls.slice(-1)[0][1].welcome === '' && run('welcomeOf()') === 'Welcome to SlotForge Stage!'
  );
  run("state.settings.homeHeader='data:image/png;base64,HDR'; state.tab='settings'");
  await run('render()');
  say(
    'App Settings: header picture can be chosen and removed',
    E('settingsbox').innerHTML.includes('id="hdrfile"') && E('settingsbox').innerHTML.includes('id="hdrclear"')
  );
  run("state.tab='home'");
  await run('render()');
  say(
    'Home shows the header picture, with no picture controls',
    E('view').innerHTML.includes('class="homebanner"') && !E('view').innerHTML.includes('hdrfile')
  );
  say(
    'Home greets with the new title',
    E('view').innerHTML.includes('<h1>Welcome to SlotForge Stage!</h1>') && !E('view').innerHTML.includes('<h2>Home</h2>')
  );
  say('the header follows the shape of the picture while the height is automatic', !E('view').innerHTML.includes('aspect-ratio'));
  run('state.settings.homeHeaderHeight=25');
  await run('render()');
  say(
    'a chosen height makes the header that percentage of the window width, whatever the picture',
    E('view').innerHTML.includes('style="aspect-ratio:100 / 25;max-height:none"')
  );
  let badHeight = [];
  for (const bad of [3, 80, 'x', null, -5, 0, '']) {
    run('state.settings.homeHeaderHeight=' + JSON.stringify(bad));
    await run('render()');
    if (E('view').innerHTML.includes('aspect-ratio')) badHeight.push(bad);
  }
  say('a height outside 5 to 60, or rubbish, means automatic', badHeight.length === 0);
  await withMerge(async () => {
    run(
      "state.settings.homeHeader='data:image/png;base64,HDR'; state.settings.homeHeaderHeight=''; state.tab='settings'; state.settingsSub='general'"
    );
    await run('render()');
    const g = () => E('settingsbox').innerHTML;
    say(
      'with a header picture, General offers a height slider that starts on Automatic',
      g().includes('id="hdrh"') && g().includes('id="hdrauto" type="checkbox" checked') && g().includes('>automatic</output>')
    );
    E('hdrauto').checked = false;
    E('hdrh').value = '18';
    const n = calls.length;
    await E('hdrauto').onchange();
    await new Promise(r => setTimeout(r, 20));
    say(
      'turning Automatic off applies the height of the slider',
      calls.slice(n).some(c => c[0] === 'settings' && c[1].homeHeaderHeight === 18) &&
        g().includes('18% of the width') &&
        g().includes('aspect-ratio:100 / 18')
    );
    E('hdrh').value = '32';
    E('hdrh').oninput();
    say(
      'moving the slider shows the new height at once, without saving',
      E('hdrhv').textContent === '32% of the width' &&
        E('hdrprev').style.cssText === 'aspect-ratio:100 / 32;max-height:none' &&
        calls.length === n + 1
    );
    await E('hdrh').onchange();
    say('letting go saves it', run('state.settings.homeHeaderHeight') === 32);
    E('hdrauto').checked = true;
    await E('hdrauto').onchange();
    await new Promise(r => setTimeout(r, 20));
    say('Automatic saves an empty height again', run('state.settings.homeHeaderHeight') === '' && g().includes('>automatic</output>'));
    run("state.settings.homeHeader=''");
    await run('render()');
    say('without a header picture there is no height control', !g().includes('id="hdrh"'));
    run("state.settings={theme:'dark'}; state.settingsSub='general'");
  });
  await withMerge(async () => {
    // the position of the header picture: sliders, Center, dragging
    const wait = () => new Promise(r => setTimeout(r, 20)),
      g = () => E('settingsbox').innerHTML,
      saved = () => run<string>('JSON.stringify(state.settings.homeHeaderPos)');
    const stage = (auto: boolean, h = 25) => {
      E('hdrauto').checked = auto;
      E('hdrh').value = String(h);
    }; // the stub keeps the controls of the earlier tests: set them as the markup would
    const shape = (cw: number, ch: number, nw: number, nh: number) =>
      Object.assign(E('hdrprev'), { clientWidth: cw, clientHeight: ch, naturalWidth: nw, naturalHeight: nh });
    run(
      "state.settings.homeHeader='data:image/png;base64,HDR'; state.settings.homeHeaderHeight=25; delete state.settings.homeHeaderPos; state.tab='settings'; state.settingsSub='general'"
    );
    shape(480, 120, 1000, 1000);
    stage(false);
    await run('render()');
    await wait(); // a square picture in a wide box: it sticks out at the top and bottom
    say(
      'General offers a Left / right and an Up / down slider and a Center button, in the middle to start',
      g().includes('id="hdrx"') &&
        g().includes('id="hdry"') &&
        g().includes('id="hdrcenter"') &&
        E('hdrx').value === 50 &&
        E('hdryv').textContent === '50%' &&
        !g().includes('object-position')
    );
    say('only the direction in which the picture is cropped can be moved', E('hdrx').disabled === true && E('hdry').disabled === false);
    const n = calls.length;
    E('hdry').value = '80';
    E('hdry').oninput();
    say(
      'moving a slider shows the position at once, without saving',
      E('hdrprev').style.cssText === 'aspect-ratio:100 / 25;max-height:none;object-position:50% 80%' &&
        E('hdryv').textContent === '80%' &&
        calls.length === n
    );
    await E('hdry').onchange();
    say(
      'letting go saves it',
      saved() === '{"x":50,"y":80}' && calls.slice(n).some(c => c[0] === 'settings' && c[1].homeHeaderPos && c[1].homeHeaderPos.y === 80)
    );
    run("state.tab='home'");
    await run('render()');
    say('Home shows the picture at that position', E('view').innerHTML.includes('object-position:50% 80%'));
    run("state.tab='settings'");
    stage(false);
    await run('render()');
    await wait();
    say(
      'General shows the saved position again',
      E('hdry').value === 80 && E('hdryv').textContent === '80%' && g().includes('object-position:50% 80%')
    );
    await E('hdrcenter').onclick();
    await wait();
    say(
      'Center puts the picture back in the middle and saves that',
      saved() === '{"x":50,"y":50}' && E('hdry').value === 50 && !E('hdrprev').style.cssText.includes('object-position')
    );

    const prev = () => E('hdrprev'); // dragging: 480 x 120 box, 1000 x 1000 picture: it can move 360 px up and down
    prev().onpointerdown({ button: 2, clientX: 200, clientY: 100, pointerId: 1 });
    prev().onpointermove({ clientX: 200, clientY: 40 });
    say('a right click does not start a drag', saved() === '{"x":50,"y":50}' && !prev().style.cssText.includes('object-position'));
    const m = calls.length;
    prev().onpointerdown({ button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    prev().onpointermove({ clientX: 260, clientY: 70 });
    say(
      'dragging the picture up moves what shows towards the bottom, and not sideways where it fits',
      prev().style.cssText.endsWith('object-position:50% 58.3%') &&
        E('hdry').value === 58.3 &&
        E('hdryv').textContent === '58%' &&
        calls.length === m
    );
    prev().onpointerup();
    await wait();
    say('letting go saves the dragged position', saved() === '{"x":50,"y":58.3}');
    prev().onpointermove({ clientX: 200, clientY: 0 });
    say('after the drag the picture stays where it is', saved() === '{"x":50,"y":58.3}' && prev().style.cssText.endsWith('50% 58.3%'));
    prev().onpointerup();
    await wait();
    const k = calls.length;
    prev().onpointerup();
    say('letting go twice saves once', calls.length === k);
    await E('hdrcenter').onclick();
    await wait();

    shape(480, 120, 3000, 500);
    stage(false);
    await run('render()');
    await wait(); // a very wide picture: it sticks out at the sides
    say('a wide picture can be moved left and right instead', E('hdrx').disabled === false && E('hdry').disabled === true);
    prev().onpointerdown({ button: 0, clientX: 300, clientY: 50, pointerId: 2 });
    prev().onpointermove({ clientX: 200, clientY: 90 });
    prev().onpointerup();
    await wait();
    say('dragging left shows more of the right side', JSON.parse(saved()).y === 50 && JSON.parse(saved()).x > 50);
    E('hdrx').value = '10';
    E('hdrx').oninput();
    await E('hdrx').onchange();
    say('the Left / right slider saves the sideways position', saved() === '{"x":10,"y":50}');

    shape(480, 120, 1600, 400);
    stage(false);
    await run('render()');
    await wait(); // the same shape as the box: it all shows
    say(
      'a picture that fits the box has nothing to move: both sliders are greyed out and it cannot be dragged',
      E('hdrx').disabled === true && E('hdry').disabled === true
    );
    const f = calls.length;
    prev().onpointerdown({ button: 0, clientX: 300, clientY: 50, pointerId: 3 });
    prev().onpointermove({ clientX: 100, clientY: 5 });
    prev().onpointerup();
    say('...and a try changes nothing', calls.length === f);

    shape(480, 110, 1000, 1000);
    run("state.settings.homeHeaderHeight=''; state.settings.homeHeaderPos={x:30,y:20}");
    stage(true);
    await run('render()');
    await wait();
    say(
      'with an automatic height the preview keeps its own height and the position',
      g().includes('style="max-height:110px;object-position:30% 20%"')
    );
    run("state.tab='home'");
    await run('render()');
    say('...and Home shows it at that position, at its natural height', E('view').innerHTML.includes('style="object-position:30% 20%"'));

    ctx.resizeImage = async () => 'data:image/png;base64,NEWPICTURE';
    run("state.tab='settings'");
    stage(true);
    await run('render()');
    await wait();
    await E('hdrfile').onchange({ target: { files: [{}] } });
    await wait();
    say(
      'a new picture starts in the middle again',
      run('state.settings.homeHeader') === 'data:image/png;base64,NEWPICTURE' && saved() === '{"x":50,"y":50}'
    );
    delete ctx.resizeImage;

    for (const bad of [{ x: '50%;background:url(x)', y: 'javascript:1' }, 'abc', 5, null, { x: -40, y: 900 }]) {
      run('state.settings.homeHeaderPos=' + JSON.stringify(bad));
      run("state.tab='home'");
      await run('render()');
      const h = E('view').innerHTML;
      say(
        'a damaged saved position cannot add anything to the page: ' + JSON.stringify(bad),
        !h.includes('url(') &&
          !h.includes('javascript') &&
          !h.includes('background') &&
          (h.includes('object-position:0% 100%') || !h.includes('object-position'))
      );
    }
    run("state.settings={theme:'dark'}; state.settingsSub='general'; state.tab='home'");
  });
  await withMerge(async () => {
    // the club logo: App Settings, the Home tab and the Logo widget
    const wait = () => new Promise(r => setTimeout(r, 20)),
      g = () => E('settingsbox').innerHTML,
      v = () => E('view').innerHTML,
      saved = () => run('JSON.stringify(state.settings.homeLogoPos)');
    const PIC = 'data:image/png;base64,HDR',
      LOGO = 'data:image/png;base64,CLUBLOGO';
    const shape = (id: string, cw: number, ch: number, nw: number, nh: number) =>
      Object.assign(E(id), { clientWidth: cw, clientHeight: ch, naturalWidth: nw, naturalHeight: nh });
    const open = async () => {
      run("state.tab='settings'; state.settingsSub='general'");
      await run('render()');
      await wait();
    };
    const home = async () => {
      run("state.tab='home'");
      await run('render()');
    };
    run(`state.settings={theme:'dark',homeHeader:'${PIC}',homeHeaderHeight:25}; delete state.settings.clubLogo`);
    await open();
    say(
      'General has a Club logo setting to choose a picture, and nothing else of the logo until there is one',
      g().includes('id="logofile"') && !g().includes('id="logoside"') && !g().includes('id="logoclear"') && !g().includes('id="logow"')
    );
    {
      const q = () => g().split('id="picq"')[1] || '';
      say(
        'General has a Pictures folder: Original is the standard quality, High and Standard are the other two',
        g().includes('data-folder="general:pictures"') &&
          g().includes('Quality of the pictures you upload') &&
          /<option value="original" selected>/.test(q()) &&
          (
            q()
              .split('</select>')[0]
              .match(/<option /g) || []
          ).length === 3 &&
          g().includes('Raspberry Pi')
      );
      const nq = calls.length;
      await E('picq').onchange({ target: { value: 'high' } });
      await wait();
      say(
        '...choosing a quality is saved and the page shows it',
        run('state.settings.pictureQuality') === 'high' &&
          calls.slice(nq).some(c => c[1].pictureQuality === 'high') &&
          /<option value="high" selected>/.test(q())
      );
      await E('picq').onchange({ target: { value: 'banana' } });
      await wait();
      say(
        '...a value that does not exist becomes Original',
        run('state.settings.pictureQuality') === 'original' && /<option value="original" selected>/.test(q())
      );
      {
        const was = { document: ctx.document, URL: ctx.URL, Image: ctx.Image }; // the real upload function, with a picture of 5000 x 2500 pixels and a canvas that tells its size
        ctx.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
        ctx.Image = function () {
          const i = this;
          Object.defineProperty(i, 'src', {
            set() {
              i.naturalWidth = 5000;
              i.naturalHeight = 2500;
              setTimeout(() => i.onload(), 0);
            }
          });
        };
        ctx.document = Object.assign(Object.create(was.document), {
          createElement: () => {
            const c: { width?: number; height?: number; getContext: () => object; toDataURL: (m: string, k?: number) => string } = {
              getContext: () => ({ fillRect() {}, drawImage() {} }),
              toDataURL: (m: string, k?: number) => `${m} ${c.width}x${c.height} ${k}`.trim()
            };
            return c;
          }
        }); // (the page's own document stays behind it: a timer of the page that fires meanwhile still finds getElementById)
        const up = async (quality: string | undefined, max: number) => {
          if (quality) run(`state.settings.pictureQuality='${quality}'`);
          else run('delete state.settings.pictureQuality');
          return realResize({ type: 'image/png', size: 100 }, max);
        };
        const r = [
          await up(undefined, 512),
          await up('original', 512),
          await up('high', 512),
          await up('standard', 512),
          await up('standard', 1024)
        ];
        Object.assign(ctx, was);
        say(
          'uploading a picture uses the chosen quality: Original keeps up to 4000 px, High 2000 px, Standard the size of the place it is for',
          r.join(' | ') ===
            'image/png 4000x2000 0.92 | image/png 4000x2000 0.92 | image/png 2000x1000 0.92 | image/png 512x256 0.85 | image/png 1024x512 0.85'
        );
      }
      run('delete state.settings.pictureQuality');
      await open();
    }
    // choosing the picture
    let sizeArgs = null;
    ctx.resizeImage = async (_f: unknown, max: number, png: boolean) => {
      sizeArgs = [max, png];
      return LOGO;
    };
    await E('logofile').onchange({ target: { files: [{}] } });
    await wait();
    say('a chosen logo is shrunk to 600 px and keeps its transparency', JSON.stringify(sizeArgs) === '[600,true]');
    say(
      '...it is saved and starts in the middle',
      run('state.settings.clubLogo') === LOGO && saved() === '{"x":50,"y":50}' && calls.slice(-1)[0][1].clubLogo === LOGO
    );
    say(
      '...and is not shown on the Home tab until a side is chosen',
      g().includes('id="logoside"') &&
        g().includes('id="logoclear"') &&
        g().includes('id="logothumb"') &&
        !g().includes('id="logow"') &&
        !g().includes('id="hdrbox"') &&
        g().includes('selected>Not shown')
    );
    await home();
    say(
      'Home is the same as before: only the picture',
      v().includes('class="homebanner"') &&
        !v().includes('withlogo') &&
        !v().includes('hcell') &&
        !v().includes(LOGO) &&
        v().includes('style="aspect-ratio:100 / 25;max-height:none"')
    );
    // choosing a side
    await open();
    const n0 = calls.length;
    await E('logoside').onchange({ target: { value: 'left' } });
    await wait();
    say(
      'choosing a side saves it',
      run('state.settings.homeLogoSide') === 'left' && calls.slice(n0).some(c => c[1].homeLogoSide === 'left')
    );
    say(
      '...Not shown, Left and Right are the choices, with the chosen one selected',
      [
        '<option value="">Not shown</option>',
        '<option value="left" selected>Left of the header picture</option>',
        '<option value="right">Right of the header picture</option>'
      ].every(o => g().includes(o))
    );
    say(
      '...and shows the logo controls and a preview of the whole header',
      ['logow', 'logox', 'logoy', 'logocenter', 'hdrbox', 'logoprev', 'hdrprev'].every(i => g().includes('id="' + i + '"')) &&
        g().includes('selected>Left of the header picture') &&
        !g().includes('id="logothumb"')
    );
    say(
      '...the width starts at 25% and the logo in the middle',
      g().includes('id="logow" type="range" min="10" max="50" step="1" value="25"') &&
        g().includes('25% of the header') &&
        g().includes('id="logox" type="range" min="0" max="100" step="1" value="50"') &&
        E('logoyv').textContent === '50%'
    );
    say(
      '...and the preview has the same two columns and height as Home will have',
      g().includes('grid-template-columns:minmax(0,25fr) minmax(0,75fr);aspect-ratio:100 / 25') &&
        g().indexOf('id="logoprev"') < g().indexOf('id="hdrprev"')
    );
    await home();
    say(
      'Home shows the logo left of the picture, in two columns of one height',
      v().includes('class="homehead withlogo"') &&
        v().includes('grid-template-columns:minmax(0,25fr) minmax(0,75fr);aspect-ratio:100 / 25') &&
        v().indexOf(LOGO) < v().indexOf(PIC) &&
        v().includes('class="hcell hlogo"') &&
        v().includes('grid-column:1;') &&
        v().includes('grid-column:2;')
    );
    say(
      '...the picture itself carries no height of its own then (the header decides)',
      !v().includes('<img class="homebanner" src="' + PIC + '" alt="" style') && !v().includes('max-height:none"')
    );
    say('...there is no hidden copy of the picture when the height is set', !v().includes('hsizer'));
    run("state.settings.homeLogoSide='right'");
    await home();
    say(
      'on the right the picture comes first',
      v().includes('grid-template-columns:minmax(0,75fr) minmax(0,25fr)') &&
        v().indexOf(PIC) < v().indexOf(LOGO) &&
        /hcell hlogo" style="grid-column:2;/.test(v())
    );
    run('state.settings.homeLogoShare=40');
    await home();
    say('the width of the logo sets the columns', v().includes('grid-template-columns:minmax(0,60fr) minmax(0,40fr)'));
    run("state.settings.homeHeaderHeight=''");
    await home();
    say(
      'with an automatic height the picture decides the height: no aspect ratio, and a hidden copy of the picture spans the header to give it',
      !v().includes('aspect-ratio') &&
        v().includes('class="hsizer"') &&
        v().includes('aria-hidden="true"') &&
        (v().match(new RegExp(PIC, 'g')) || []).length === 2
    );
    run(
      "state.settings.homeHeaderHeight=25; state.settings.homeLogoShare=25; state.settings.homeLogoSide='left'; state.settings.homeLogoPos={x:20,y:70}"
    );
    await home();
    say(
      'the position of the logo is applied to the logo, not to the picture',
      /hlogo" style="grid-column:1;"><img src="[^"]*" alt="" style="object-position:20% 70%"/.test(v()) &&
        !/homebanner"[^>]*object-position/.test(v())
    );
    run('state.settings.homeHeaderPos={x:10,y:90}');
    await home();
    say(
      '...and the position of the picture to the picture',
      /homebanner" src="[^"]*" alt="" style="object-position:10% 90%"/.test(v()) &&
        /hlogo[^>]*><img src="[^"]*" alt="" style="object-position:20% 70%"/.test(v())
    );
    run('state.settings.homeHeaderPos={x:50,y:50}; state.settings.homeLogoPos={x:50,y:50}; state.settings.homeLogoShare=25');
    // the controls in App Settings
    await open();
    shape('logoprev', 120, 90, 500, 500);
    shape('hdrprev', 360, 90, 1600, 300);
    await run('render()');
    await wait();
    say('a square logo in a wide space can only be moved left and right', E('logox').disabled === false && E('logoy').disabled === true);
    const n1 = calls.length;
    E('logow').value = '40';
    E('logow').oninput();
    say(
      'moving the width slider shows it at once, without saving',
      E('logowv').textContent === '40% of the header' &&
        E('hdrbox').style.cssText.includes('minmax(0,40fr) minmax(0,60fr)') &&
        calls.length === n1
    );
    await E('logow').onchange();
    say('letting go saves it', run('state.settings.homeLogoShare') === 40 && calls.slice(n1).some(c => c[1].homeLogoShare === 40));
    E('logox').value = '10';
    E('logox').oninput();
    say(
      'moving the Left / right slider shows the position at once, without saving',
      E('logoprev').style.cssText === 'object-position:10% 50%' && E('logoxv').textContent === '10%' && saved() === '{"x":50,"y":50}'
    );
    await E('logox').onchange();
    say('letting go saves the position of the logo', saved() === '{"x":10,"y":50}');
    say(
      '...and the position of the header picture is not touched',
      run('JSON.stringify(state.settings.homeHeaderPos)') === '{"x":50,"y":50}'
    );
    await open();
    shape('logoprev', 120, 90, 500, 500);
    shape('hdrprev', 360, 90, 1600, 300);
    await run('render()');
    await wait();
    say(
      'General shows the saved position and width again',
      E('logox').value === 10 &&
        E('logoxv').textContent === '10%' &&
        g().includes('40% of the header') &&
        g().includes('object-position:10% 50%')
    );
    await E('logocenter').onclick();
    await wait();
    say(
      'Center the logo puts it back in the middle and saves that',
      saved() === '{"x":50,"y":50}' && E('logox').value === 50 && !E('logoprev').style.cssText.includes('object-position')
    );
    shape('logoprev', 120, 90, 800, 200);
    await run('render()');
    await wait();
    say('a wide logo in a tall space can only be moved up and down', E('logox').disabled === true && E('logoy').disabled === false);
    shape('logoprev', 120, 90, 600, 450);
    await run('render()');
    await wait();
    say(
      'a logo of the shape of its space fills it: both sliders are greyed out',
      E('logox').disabled === true && E('logoy').disabled === true
    );
    // no picture: the logo alone
    run("state.settings.homeHeader=''; state.settings.homeHeaderHeight=''");
    await open();
    say(
      'with a logo and no header picture the Height slider is still offered, starting at 18%, without Automatic and without the picture position',
      g().includes('id="hdrh"') &&
        !g().includes('id="hdrh" type="range" min="5" max="60" step="1" value="18" disabled') &&
        g().includes('18% of the width') &&
        !g().includes('id="hdrauto"') &&
        !g().includes('id="hdrx"') &&
        g().includes('id="logow"')
    );
    say(
      '...and the preview shows the logo in a header of that height',
      g().includes('id="hdrbox"') && g().includes('aspect-ratio:100 / 18') && !g().includes('id="hdrprev"') && g().includes('id="logoprev"')
    );
    await home();
    say(
      'Home shows the logo alone, in a header of 18% of the width',
      v().includes('withlogo') &&
        v().includes('aspect-ratio:100 / 18') &&
        !v().includes('homebanner') &&
        !v().includes('hsizer') &&
        v().includes('CLUBLOGO')
    );
    run('state.settings.homeHeaderHeight=30');
    await open();
    await home();
    say('...or the height that was set', v().includes('aspect-ratio:100 / 30'));
    // removing
    run(`state.settings.homeHeader='${PIC}'`);
    await open();
    const n2 = calls.length;
    await E('logoclear').onclick();
    await wait();
    say(
      'Remove logo takes the logo away and keeps the other choices',
      run('state.settings.clubLogo') === '' &&
        calls.slice(n2).some(c => c[1].clubLogo === '') &&
        run('state.settings.homeLogoSide') === 'left' &&
        !g().includes('id="logoside"') &&
        !g().includes('id="logow"')
    );
    await home();
    say('...Home shows the header as before', v().includes('class="homebanner"') && !v().includes('withlogo'));
    run(`state.settings.clubLogo='${LOGO}'`);
    await open();
    await E('logoside').onchange({ target: { value: '' } });
    await wait();
    say(
      'Not shown puts the header back as it was, and keeps the logo',
      run('state.settings.homeLogoSide') === '' &&
        run('state.settings.clubLogo') === LOGO &&
        !g().includes('id="logow"') &&
        g().includes('id="logothumb"')
    );
    await home();
    say('...on the Home tab', !v().includes('withlogo') && !v().includes('CLUBLOGO'));
    // damaged saved values cannot add anything to the page
    for (const bad of [
      { side: 'left;x:y', share: '5%;background:url(x)', pos: { x: '50%;background:url(x)', y: 'javascript:1' } },
      { side: 'left', share: 'url(x)', pos: 'abc' },
      { side: 'left', share: 9999, pos: { x: -40, y: 900 } },
      { side: 'right', share: null, pos: null }
    ]) {
      run(
        `state.settings.homeLogoSide=${JSON.stringify(bad.side)}; state.settings.homeLogoShare=${JSON.stringify(bad.share)}; state.settings.homeLogoPos=${JSON.stringify(bad.pos)}`
      );
      await home();
      const h = v().replace(LOGO, '').replace(PIC, '');
      say(
        'a damaged saved logo setting cannot add anything to the page: ' + JSON.stringify(bad),
        !h.includes('url(') && !h.includes('javascript') && !h.includes('background') && !h.includes('x:y')
      );
    }
    // the Logo widget
    ctx.resizeImage = async () => 'data:image/png;base64,OWNLOGO';
    run(`state.settings={theme:'dark',clubLogo:'${LOGO}'}; state.editing=null; state.tab='custom'; state.customSub='layouts'`);
    await openEditor();
    run("editorAdd('logo')");
    say(
      'a Logo widget without a picture of its own shows the club logo in the layout editor, and says so',
      E('canvas').innerHTML.includes('CLUBLOGO') &&
        E('side').innerHTML.includes('your club logo, from App Settings') &&
        E('side').innerHTML.includes('CLUBLOGO') &&
        !E('side').innerHTML.includes('Use the club logo')
    );
    await E('side').onchange({ target: { dataset: { optimg: 'image' }, files: [{}] } });
    await wait();
    say(
      'choosing a picture in the widget replaces it, for that widget only',
      E('canvas').innerHTML.includes('OWNLOGO') &&
        !E('canvas').innerHTML.includes('CLUBLOGO') &&
        run('state.editing.draft.widgets[0].opt.image') === 'data:image/png;base64,OWNLOGO'
    );
    E('side').innerHTML = run('sideHtml()');
    say(
      '...and the widget offers to go back to the club logo',
      E('side').innerHTML.includes('Use the club logo') &&
        E('side').innerHTML.includes('OWNLOGO') &&
        !E('side').innerHTML.includes('from App Settings')
    );
    E('side').onclick({ target: { closest: () => ({ dataset: { clearopt: 'image' } }) } });
    say(
      'Use the club logo goes back to it',
      E('canvas').innerHTML.includes('CLUBLOGO') &&
        !E('canvas').innerHTML.includes('OWNLOGO') &&
        run('state.editing.draft.widgets[0].opt.image') === undefined
    );
    run("state.settings.clubLogo=''");
    E('side').oninput({ target: { dataset: { opt: 'fit' }, value: 'contain', type: 'select-one' } });
    E('side').innerHTML = run('sideHtml()');
    say(
      'without a club logo the widget says where to set one, and shows nothing',
      E('side').innerHTML.includes('set your club logo in App Settings') && !E('canvas').innerHTML.includes('CLUBLOGO')
    );
    run("state.editing.draft.widgets[0].opt.image='data:own'");
    E('side').innerHTML = run('sideHtml()');
    say(
      '...and a picture of its own can only be removed then',
      E('side').innerHTML.includes('>Remove</button>') && !E('side').innerHTML.includes('Use the club logo')
    );
    delete ctx.resizeImage;
    run("state.settings={theme:'dark'}; state.editing=null; state.tab='home'; state.settingsSub='general'");
  });
  run("state.settings.homeHeader=''");
  await run('render()');
  say('Home without a picture shows no banner', !E('view').innerHTML.includes('homebanner'));
  run("state.tab='custom'; state.customSub='audio'");
  await run('render()');
  say(
    'Customization has Layout Editor, Widget Builder, Race Results Screen, Audio sets and Picture sets',
    ['Layout Editor', 'Widget Builder', 'Race Results Screen', 'Audio sets', 'Picture sets'].every(t =>
      E('customtabs').innerHTML.includes(t)
    )
  );
  run('state.editing=null');
  await run('render()');
  say(
    'Audio Settings: empty list with a New button',
    E('setupbox').innerHTML.includes('id="newaud"') && E('setupbox').innerHTML.includes('No audio set yet')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'newaud', dataset: {} }) } });
  say(
    'a new audio set shows voice settings and every call with default sentences',
    ['au-name', 'au-voice', 'au-rate', 'au-by', 'au-save'].every(i => E('setupbox').innerHTML.includes('id="' + i + '"')) &&
      ['Red light', 'Breakout (quicker than the dial-in)', 'The winner and the margin of victory', 'A new No. 1 qualifier'].every(t =>
        E('setupbox').innerHTML.includes(t)
      ) &&
      E('setupbox').innerHTML.includes('is prestaged')
  );
  say(
    'the audio page lists every variable with what it says, an example and where it is used',
    ['{driver}', '{other}', '{rt}', '{et}', '{dial}', '{margin}', 'Minimum time between calls'].every(t =>
      E('setupbox').innerHTML.includes(t)
    ) && E('setupbox').innerHTML.includes('audhelp')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'dragredlight' } }) } });
  say('a sentence can be added to a call', (E('setupbox').innerHTML.match(/data-text="dragredlight:/g) || []).length === 3);
  E('setupbox').oninput({ target: { dataset: { text: 'dragredlight:2' }, value: 'Oh no, {driver}!' } });
  say(
    'the Voice choice has a tooltip that tells how to install more voices in Windows 11 and Windows 10',
    (E('setupbox').innerHTML.match(/title="To add more voices[^"]*Manage voices &gt; Add voices[^"]*Text-to-speech option[^"]*"/g) || [])
      .length === 3 &&
      E('setupbox').innerHTML.includes('id="au-voicehelp"') &&
      /<button type="button" class="linkbtn" id="au-voicehelp" aria-expanded="false"/.test(E('setupbox').innerHTML)
  );
  {
    const html = () => E('setupbox').innerHTML,
      note = () => E('au-voicenote');
    say(
      '1.16.2: "How do I get more voices?" is a real button (it can be reached with the keyboard), and the answer is not shown until it is clicked',
      /<button type="button" class="linkbtn" id="au-voicehelp"[^>]*>ⓘ How do I get more voices\?<\/button>/.test(html()) &&
        html().includes('id="au-voicenote" role="note" hidden>')
    );
    E('au-voicehelp').onclick();
    say(
      '...a click shows the answer on the page: the Windows 11 way, the restart, and the Windows 10 way',
      note().hidden === false &&
        /Settings &gt; Time &amp; language &gt; Speech &gt; Manage voices &gt; Add voices/.test(html()) &&
        html().includes('should show up in the app after a restart') &&
        html().includes('Windows 10: Settings')
    );
    say('...the page remembers that it is shown', (await run('audVoiceNote')) === true);
    await run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      '...the answer stays open when the editor is drawn again (a step, Undo or a folder), with aria-expanded for a screen reader, and a second click hides it',
      html().includes('id="au-voicenote" role="note">') &&
        html().includes('aria-expanded="true"') &&
        (E('au-voicehelp').onclick(), note().hidden === true && (await run('audVoiceNote')) === false)
    );
    await run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      '...hidden again after the next drawing',
      html().includes('id="au-voicenote" role="note" hidden>') && html().includes('aria-expanded="false"')
    );
  }
  {
    const box = () => E('setupbox');
    say(
      '1.16.1: the audio editor has a Voice report button, and the report is not shown until it is asked for',
      box().innerHTML.includes('id="au-vreport"') && box().innerHTML.includes('id="au-vbox" hidden') && voiceCalls.length === 0
    );
    say(
      '...the voice tooltip says that the Natural voices of Narrator (Andrew) are not offered to other apps, as far as we know, and points to the report',
      /Natural and Natural HD voices[^"]*Andrew[^"]*not offered to other apps[^"]*Voice report/.test(box().innerHTML)
    );
    await E('au-vreport').onclick();
    const t = E('au-vtext').value as string;
    say(
      'the report says what the app is offered (a count, none here) and what Windows lists: the two registry lists and the Windows Runtime voices, with the voice names',
      t.startsWith('SlotForge Stage: voice report') &&
        t.includes('Voices the app is offered (0):') &&
        t.includes('Windows registry, Speech_OneCore voices:\n  MSTTS_V110_enUS_DavidM') &&
        t.includes('Windows Runtime voices (name | language | id):\n  Microsoft David | en-US') &&
        voiceCalls.length === 1 &&
        E('au-vbox').hidden === false
    );
    voiceHost = new Error('no');
    await E('au-vreport').onclick();
    say(
      '...when Windows cannot be asked, the report still says what the app is offered, and says so',
      (E('au-vtext').value as string).includes('Voices the app is offered (0):') &&
        (E('au-vtext').value as string).includes('The voice lists of Windows could not be asked.')
    );
    voiceHost = { windows: false, os: 'linux 6.1', parts: [] };
    await E('au-vreport').onclick();
    say(
      '...on a computer that is not Windows it says there are no Windows lists',
      (E('au-vtext').value as string).includes('not running Windows') && (E('au-vtext').value as string).includes('on linux 6.1')
    );
    ctx.navigator = {
      ...(ctx.navigator || {}),
      clipboard: {
        writeText: async (x: string) => {
          ctx.__copied = x;
        }
      }
    };
    ctx.__copied = '';
    await E('au-vcopy').onclick();
    say('the Copy button puts the report on the clipboard', ctx.__copied === E('au-vtext').value && E('au-vmsg').textContent === 'Copied.');
    ctx.navigator = {
      ...(ctx.navigator || {}),
      clipboard: {
        writeText: async () => {
          throw new Error('denied');
        }
      }
    };
    await E('au-vcopy').onclick();
    say('...and when the clipboard says no, the page says what to do', E('au-vmsg').textContent.includes('Ctrl+C'));
    voiceHost = {
      windows: true,
      os: 'win32 10.0.26220',
      parts: [
        { title: 'Windows registry, Speech_OneCore voices', lines: ['MSTTS_V110_enUS_DavidM'] },
        { title: 'Windows Runtime voices (name | language | id)', lines: ['Microsoft David | en-US | HKEY_LOCAL_MACHINE\\X'] }
      ]
    };
  }
  {
    const html = () => E('setupbox').innerHTML,
      openCount = () => (html().match(/<details class="audgroup"[^>]* open/g) || []).length,
      all = () => (html().match(/<details class="audgroup"/g) || []).length;
    say(
      'the calls are in folders, one per group, all closed to start, each saying how many of its calls are on',
      all() === run('new Set(Announcer.CALLS.map(c=>c.group)).size') &&
        openCount() === 0 &&
        ['Before the run', 'The run', 'The event'].every(g => {
          const n = run<{ group: string }[]>('Announcer.CALLS').filter(c => c.group === g).length;
          return new RegExp(`<strong>${g}</strong> <span class="muted">\\d+ of ${n} calls on</span>`).test(html());
        })
    );
    say(
      'every call sits inside its folder (the folder holds the fieldsets)',
      (html().match(/class="audcall"/g) || []).length === run('Announcer.CALLS.length') &&
        run('Announcer.CALLS.length') === 16 &&
        html().indexOf('<details class="audgroup"') < html().indexOf('class="audcall"')
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '1' } }) } });
    say('Open all folders opens every folder', openCount() === run('new Set(Announcer.CALLS.map(c=>c.group)).size'));
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'dragredlight' } }) } });
    say(
      '...and they stay open when the page redraws (a sentence was added)',
      openCount() === run('new Set(Announcer.CALLS.map(c=>c.group)).size')
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'dragredlight:3' } }) } });
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '0' } }) } });
    say('Close all folders closes them again', openCount() === 0 && all() === run('new Set(Announcer.CALLS.map(c=>c.group)).size'));
  }
  {
    // the look of the Audio Settings folders: the same as the groups of the Add and Race Setup forms
    const css = fs.readFileSync(R + 'renderer/styles.css', 'utf8'),
      html = E('setupbox').innerHTML,
      rule = (re: RegExp) => re.test(css);
    say(
      'the folders look like the groups of the forms: the same rules, shared (an accent bar, a tinted header, an accent chevron)',
      rule(/\.fgroup,\.audgroup,\.dbfolder,\.audhelp\{[^}]*border-left:4px solid var\(--accent\)/) &&
        rule(
          /\.fgroup>summary,\.audgroup>summary,\.dbfolder>summary,\.audhelp>summary\{[^}]*color-mix\(in srgb,var\(--accent\) 16%,var\(--panel\)\)/
        ) &&
        rule(/\.audgroup>summary::before[^{]*\{[^}]*border-right:2px solid var\(--accent\)/)
    );
    say(
      "...the chevron turns when a folder is open, the browser's own triangle is gone, and the keyboard focus shows",
      rule(/\.audgroup\[open\]>summary::before[^{]*\{[^}]*rotate\(45deg\)/) &&
        rule(/\.audgroup>summary::-webkit-details-marker[^{]*\{display:none\}/) &&
        rule(/\.audgroup>summary:focus-visible[^{]*\{[^}]*outline:2px solid var\(--accent\)/)
    );
    say(
      '...a folder that is closed has a header with round corners all round, as in the forms',
      rule(/\.audgroup:not\(\[open\]\)>summary[^{]*\{border-radius:7px\}/)
    );
    say(
      'the help folder has the same shape in a neutral colour, so that it is not taken for a place to change something',
      rule(/\.audhelp\{border-left-color:var\(--muted\)\}/) &&
        rule(/\.audhelp>summary\{background:color-mix\(in srgb,var\(--muted\) 16%/) &&
        html.includes('<details class="audhelp"') &&
        /<details class="audhelp"[^>]*><summary>/.test(html)
    );
    say(
      'the calls in a folder are told apart by a line, not by a box',
      rule(/\.audgroup>\.audcall\{[^}]*border:0;border-top:1px solid var\(--line\)/) &&
        rule(/\.audgroup>\.audcall:first-of-type\{border-top:0\}/)
    );
    say(
      'the name of a call (with its tick box) is a header over its sentences; one that is off is greyed',
      rule(/\.audcall>legend\{float:left;width:100%/) &&
        rule(/\.audcall>legend\+\*\{clear:both\}/) &&
        rule(/\.audcall>legend label:has\(input:not\(:checked\)\)\{color:var\(--muted\)/) &&
        rule(/\.audcall input\[type=checkbox\]\{accent-color:var\(--accent\)/)
    );
    say(
      'the buttons to choose a sound file look like the other buttons, and Add a sentence has the accent colour',
      rule(/\.audcall input\[type=file\]::file-selector-button\{[^}]*border:1px solid var\(--line\);border-radius:6px/) &&
        rule(/\.audcall \[data-addline\]\{border-style:dashed;color:var\(--accent-text,var\(--accent\)\)\}/)
    );
    say(
      'a sentence has its sound file choice in a column of its own, so that Test and Delete line up; on a narrow window the row wraps',
      rule(/\.audfile\{[^}]*flex:0 0 17em/) &&
        rule(/\.audcall \.audline\{[^}]*flex-wrap:wrap\}/) &&
        rule(/\.audcall \.audline \.wide\{flex:1 1 16em;min-width:0/) &&
        (html.match(/data-text="/g) || []).length > 16 &&
        (html.match(/class="audfile"/g) || []).length === (html.match(/data-text="/g) || []).length
    );
    say(
      'Open all folders and Close all folders sit in the same bar as in the forms, under the heading Calls',
      html.includes(
        '<div class="fgtools audtools"><strong>Calls</strong><button class="btn" type="button" data-openall="1">Open all folders</button><button class="btn" type="button" data-openall="0">Close all folders</button></div>'
      ) && rule(/\.fgtools\{display:flex/)
    );
    say('the names of the variables in the help table do not break in two', rule(/\.audhelp td:first-child\{white-space:nowrap\}/));
    ctx.__keepFile = run('audEd.draft.calls.prerace.lines[0].file');
    run("audEd.draft.calls.prerace.lines[0].file='data:audio/mp3;base64,AAAA'");
    run("renderAudioSetEditor(document.getElementById('setupbox'))");
    const withFile = E('setupbox').innerHTML,
      line = withFile.slice(withFile.indexOf('data-text="prerace:0"')),
      cell = line.slice(line.indexOf('<span class="audfile">'), line.indexOf('</span>', line.indexOf('data-nofile')) + 7);
    say(
      'a sentence with a sound file keeps the Remove file button in the same column',
      cell.includes('sound file') && cell.includes('data-nofile="prerace:0"') && !cell.includes('type="file"')
    );
    run(`audEd.draft.calls.prerace.lines[0].file=${JSON.stringify(ctx.__keepFile || '')}`);
    run("renderAudioSetEditor(document.getElementById('setupbox'))");
  }
  // ---------- 0.89.0: the Only if box of a sentence, and the wait of a call ----------
  store.drivers = [
    { id: 'd1', name: 'Alex' },
    { id: 'd2', name: 'Sam' }
  ];
  {
    run("audDrivers = [{ id: 'd1', name: 'Alex' }, { id: 'd2', name: 'Sam' }]");
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    const h = () => E('setupbox').innerHTML,
      at = (k: string) => h().indexOf(k),
      callEnd = (id: string) => h().indexOf('</fieldset>', at(`data-on="${id}"`)),
      within = (id: string, k: string) => {
        const i = h().indexOf(k, at(`data-on="${id}"`));
        return i > 0 && i < callEnd(id);
      };
    const cond = (id: string, n: number, k: string, v: string) =>
      E('setupbox').onchange({ target: { dataset: { cond: k, line: `${id}:${n}` }, value: v } });
    say(
      'a call about a racer has an Only if box under every sentence, with the racer',
      ['dragredlight', 'dragrun', 'dragbreakout'].every(id => within(id, 'data-cond="driver" data-line="' + id + ':0"'))
    );
    say('...a call that is not about a racer has none', !within('prerace', 'class="audcond"'));
    say(
      '...each sentence has its own box',
      (
        h()
          .slice(at('data-on="dragredlight"'), callEnd('dragredlight'))
          .match(/class="audcond"/g) || []
      ).length === run('audEd.draft.calls.dragredlight.lines.length') && run<number>('audEd.draft.calls.dragredlight.lines.length') >= 2
    );
    say(
      'the driver choice lists "anyone" and the drivers of the database',
      within('dragredlight', '<option value="">anyone</option><option value="d1">Alex</option><option value="d2">Sam</option>')
    );
    say(
      'the box is closed to begin with, and says nothing about conditions that are not set',
      !within('dragredlight', 'class="audcond" data-cond-key="dragredlight:0" open') &&
        within('dragredlight', '<summary>Conditions&hellip;</summary>')
    );
    cond('dragredlight', 1, 'driver', 'd2');
    say(
      'choosing a racer is kept in the sentence (and a step to undo)',
      JSON.stringify(run('audEd.draft.calls.dragredlight.lines[1].only')) === '{"driver":"d2"}' && run('audEd.dirty') === true
    );
    say(
      '...the summary of the box says what is set, and the racer shows again',
      within('dragredlight', '<summary>Conditions&hellip; <span class="muted">(Sam)</span></summary>') &&
        within('dragredlight', '<option value="d2" selected>Sam</option>')
    );
    say('...the other sentence is untouched', run('audEd.draft.calls.dragredlight.lines[0].only') === undefined);
    cond('dragbreakout', 0, 'driver', 'd1');
    cond('dragbreakout', 0, 'driver', '');
    say(
      'when every condition is taken away the sentence has none at all (nothing empty is stored)',
      run('audEd.draft.calls.dragbreakout.lines[0].only') === undefined &&
        !('only' in run<object>('audEd.draft.calls.dragbreakout.lines[0]'))
    );
    cond('dragredlight', 0, 'driver', 'd1'); // keep one for the saving tests below
    run('audCond.add("dragredlight:1")');
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      'a box that was opened stays open when the page is drawn again',
      within('dragredlight', 'class="audcond" data-cond-key="dragredlight:1" open') &&
        !within('dragredlight', 'class="audcond" data-cond-key="dragredlight:0" open')
    );
    run('audDrivers = [{ id: "d1", name: "Alex" }]');
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      'a racer that is not in the database any more is shown as gone, and the sentence keeps its condition',
      within('dragredlight', '<option value="d2" selected>(a racer that is gone)</option>') &&
        within('dragredlight', '(a racer that is gone)</span>')
    );
    run("audDrivers = [{ id: 'd1', name: 'Alex' }, { id: 'd2', name: 'Sam' }]");
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    // the wait
    const cool = (id: string, v: string) => {
      E('setupbox').onchange({ target: { dataset: { cool: id }, value: v } });
      return run(`audEd.draft.calls.${id}.cooldown`);
    };
    say(
      'every call that can come more than once has a "not again within" box (empty to begin with), and the calls about a racer choose whom it counts for',
      ['dragredlight', 'dragrun', 'dragbreakout'].every(id => within(id, `data-cool="${id}" min="1" max="3600" step="1" value=""`)) &&
        ['dragredlight', 'dragbreakout'].every(id =>
          within(
            id,
            `<select data-coolfor="${id}"><option value="all">for the whole call</option><option value="driver">for each racer</option></select>`
          )
        ) &&
        !within('prerace', 'data-cool=') &&
        !within('dragfinal', 'data-cool=')
    );
    say(
      'the wait is whole seconds from 1 to 3600; empty, 0, negative or nonsense takes it away',
      cool('dragrun', '30') === 30 &&
        cool('dragrun', '99999') === 3600 &&
        cool('dragrun', '2.6') === 3 &&
        cool('dragrun', '0.2') === 1 &&
        cool('dragrun', '') === undefined &&
        cool('dragrun', '20') === 20 &&
        cool('dragrun', '0') === undefined &&
        cool('dragrun', '-4') === undefined &&
        cool('dragrun', 'x') === undefined
    );
    cool('dragrun', '45');
    E('setupbox').onchange({ target: { dataset: { coolfor: 'dragrun' }, value: 'driver' } });
    say(
      'counting for each driver is kept, and shows again',
      run('audEd.draft.calls.dragrun.coolFor') === 'driver' &&
        within('dragrun', 'data-cool="dragrun" min="1" max="3600" step="1" value="45"') &&
        within('dragrun', '<option value="driver" selected>for each racer</option>')
    );
    E('setupbox').onchange({ target: { dataset: { coolfor: 'dragrun' }, value: 'all' } });
    say('...and "for the whole call" takes it away again', run('audEd.draft.calls.dragrun.coolFor') === undefined);
    E('setupbox').onchange({ target: { dataset: { coolfor: 'dragrun' }, value: 'driver' } });
    // Test ignores the conditions and the wait
    run('Sound.state.backend={voices:()=>[],speak(t,o,d){d()},file(u,o,d){d()},stop(){}}');
    run('Sound.state.log.length = 0');
    run("audEd.draft.calls.dragredlight.lines[1].text = 'Only for Sam'");
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { test: 'dragredlight:1' } }) } });
    say(
      'the Test button of a sentence with conditions speaks it all the same (the conditions are about a real race)',
      run('Sound.state.log[Sound.state.log.length-1]') === 'Only for Sam' && E('au-msg').textContent === ''
    );
    run('Sound.state.backend = null');
    // deleting a sentence closes the boxes of that call (the numbers of the sentences after it change)
    const nPen = run<number>('audEd.draft.calls.dragbreakout.lines.length');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'dragbreakout' } }) } });
    run('audCond.add("dragbreakout:1")');
    run('audCond.add("dragredlight:1")');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'dragbreakout:1' } }) } });
    say(
      'deleting a sentence closes the Only if boxes of its call, and of no other call',
      run('audCond.has("dragbreakout:1")') === false &&
        run('audCond.has("dragredlight:1")') === true &&
        run('audEd.draft.calls.dragbreakout.lines.length') === nPen
    );
  }
  // ---------- 1.48.0: the folder of the Ambient Race Sounds ----------
  {
    const h = () => E('setupbox').innerHTML,
      fold = () => {
        const i = h().indexOf('<details class="audgroup ambgroup"');
        return i < 0 ? '' : h().slice(i);
      },
      tip = run<string>('AMBIENT_HELP'); // (the folder is the last thing in the editor; a sentence's Only if box is a details of its own, so the folder is cut out by its start, not by the first closing tag)
    const opt = (k: string, id: string, v: string, extra?: { checked: boolean }) =>
        E('setupbox').onchange({ target: { dataset: { ambopt: `${k}:${id}` }, value: v, ...(extra || {}) } }),
      call = (id: string) => run<BAudioCall>(`audEd.draft.calls.${id}`);
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      '1.48.0: the audio editor has one folder for the Ambient Race Sounds, after the folders of the spoken calls, closed, with the look of the other folders ',
      (h().match(/<details class="audgroup ambgroup"/g) || []).length === 1 &&
        (h().match(/<details class="audgroup"/g) || []).length === run('new Set(Announcer.CALLS.map(c=>c.group)).size') &&
        !/<details class="audgroup ambgroup"[^>]* open/.test(h()) &&
        h().lastIndexOf('<details class="audgroup"') < h().indexOf('<details class="audgroup ambgroup"') &&
        fold().includes('<strong>Ambient Race Sounds</strong>')
    );
    say(
      '...the folder has a tooltip (on the folder and on its header) that says the sounds play on a separate channel, at the same time as the spoken calls, which never cut them off',
      /separate channel/.test(tip) &&
        /same time as the spoken calls/.test(tip) &&
        /never cuts them off/.test(tip) &&
        (fold().match(new RegExp('title="' + tip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"', 'g')) || []).length === 2
    );
    say(
      '...and says on the page that no sounds are included and that a sound without a file stays silent',
      fold().includes('No sounds are included') && fold().includes('A sound without a file stays silent')
    );
    say(
      '...twelve sounds in six sections, each with its own box to switch it on or off; they are not counted as calls',
      (fold().match(/class="audcall ambcall"/g) || []).length === 12 &&
        run('Announcer.AMBIENT.length') === 12 &&
        [...fold().matchAll(/<details class="ambsection" data-section="([^"]*)"/g)].map(m => m[1]).join('|') ===
          'On the strip|The start|Race moments|The crowd|Trouble|Background sounds' &&
        run('Announcer.AMBIENT.every(d => document.getElementById("setupbox").innerHTML.includes(\'data-on="\' + d.id + \'" checked\'))') &&
        (h().match(/class="audcall"/g) || []).length === 16
    );
    say('...the header counts the sounds that have a file (none in a new set)', fold().includes('0 of 12 sounds have a file'));
    say(
      '...the settings of the whole folder: the volume (80 percent), lowering while a call is spoken (on, to 35 percent), the most sounds at once (6)',
      h().includes('id="au-ambvol" min="0" max="100" step="5" value="80"') &&
        h().includes('id="au-ambduck" checked') &&
        h().includes('id="au-ambdlvl" min="0" max="100" step="5" value="35"') &&
        h().includes('id="au-ambmax" min="1" max="16" step="1" value="6"')
    );
    const vol = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-ambvol').onchange(x);
      return [run('audEd.draft.ambVolume'), x.target.value];
    };
    say(
      'the volume is a percent in the box and a number from 0 to 1 in the set; more than 100 is 100, and an empty or wrong entry changes nothing',
      vol('50')[0] === 0.5 &&
        vol('50')[1] === 50 &&
        vol('150')[0] === 1 &&
        vol('-5')[0] === 0 &&
        vol('60')[0] === 0.6 &&
        vol('')[0] === 0.6 &&
        vol('')[1] === 60 &&
        vol('abc')[0] === 0.6 &&
        vol('abc')[1] === 60 &&
        vol('50')[0] === 0.5
    );
    const lvl = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-ambdlvl').onchange(x);
      return run('audEd.draft.ambDuckLevel');
    };
    say(
      'the level they are lowered to is whole percents from 0 to 100',
      lvl('20') === 20 &&
        lvl('500') === 100 &&
        lvl('-3') === 0 &&
        lvl('') === 0 &&
        lvl('abc') === 0 &&
        lvl('12.6') === 13 &&
        lvl('20') === 20
    );
    const mx = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-ambmax').onchange(x);
      return run('audEd.draft.ambMax');
    };
    say(
      'the most sounds at once is a whole number from 1 to 16, and an empty or wrong entry is 6',
      mx('3') === 3 && mx('0') === 1 && mx('99') === 16 && mx('3.6') === 4 && mx('') === 6 && mx('x') === 6 && mx('3') === 3
    );
    E('au-ambduck').onchange({ target: { checked: false } });
    say(
      'without the lowering the box for the level is greyed out (the setting is kept); with it, it is on again',
      run('audEd.draft.ambDuck') === false && /id="au-ambdlvl"[^>]* disabled/.test(h()) && run('audEd.draft.ambDuckLevel') === 20
    );
    E('au-ambduck').onchange({ target: { checked: true } });
    E('au-ambduck').onchange({ target: { checked: false } }); // (off: it is what the set is saved with)
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambpass' } }) } });
    say(
      'a sound file can be added to a sound: a row with the file choice and a Test button that is switched off until there is a file',
      call('ambpass').lines.length === 1 &&
        h().includes('data-file="ambpass:0"') &&
        /data-ambtest="ambpass:0" disabled/.test(h()) &&
        !h().includes('data-cond="driver" data-line="ambpass:0"') &&
        h().includes('data-delline="ambpass:0"')
    );
    say(
      '...and the sound says that nothing plays until a file is added, and the options of a sound that are for every sound are there (the volume and the wait)',
      h().includes('Nothing plays until a file is added') &&
        h().includes('data-ambopt="vol:ambpass"') &&
        h().includes('data-ambopt="delay:ambpass"')
    );
    run("audEd.draft.calls.ambpass.lines[0].file='data:audio/mp3;base64,AAAA'");
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      'a sound with a file shows Remove file and a Test button that works; the header counts it',
      h().includes('data-nofile="ambpass:0">Remove file') &&
        !/data-ambtest="ambpass:0" disabled/.test(h()) &&
        fold().includes('1 of 12 sounds have a file')
    );
    run('globalThis.__amb = []; Sound.state.ambBackend = { play(u, v, e) { __amb.push([u, v]); return { stop() {}, volume() {} }; } }');
    opt('vol', 'ambpass', '60');
    const spoke = run('Sound.state.log.length');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { ambtest: 'ambpass:0' } }) } });
    say(
      'Test plays the file on the ambient channel, with the volume of the folder and of the sound (the folder is at 50 percent in this test, the sound at 60: 0.3), and the voice is not used',
      run('__amb.length') === 1 &&
        run('__amb[0][0]') === 'data:audio/mp3;base64,AAAA' &&
        Math.abs(run<number>('__amb[0][1]') - 0.3) < 1e-9 &&
        run('Sound.state.log.length') === spoke
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambpass' } }) } });
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { ambtest: 'ambpass:1' } }) } });
    say(
      '...a row without a file says so and plays nothing',
      E('au-msg').textContent === 'Add a sound file first.' && run('__amb.length') === 1
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'ambpass:1' } }) } });
    run('Sound.state.ambBackend = null; Sound.stop()');
    say('a row can be deleted again', call('ambpass').lines.length === 1);
    // the options of a sound
    say(
      'the options are where they belong: the wait between plays only for the sounds that can repeat, and no choice of which cars',
      !h().includes('data-ambopt="who:') &&
        !h().includes('data-ambopt="cut:') &&
        ['ambpass', 'ambfastest', 'ambpenalty'].every(id => h().includes(`data-cool="${id}"`)) &&
        !h().includes('data-cool="ambred"') &&
        fold().includes('the sound is held back')
    );
    say(
      'the volume of a sound is a percent from 0 to 100 (100 and empty are the usual, and are not kept); the wait is seconds up to 30 (0 and empty: none)',
      call('ambpass').vol === 60 &&
        (opt('vol', 'ambpass', '100'), call('ambpass').vol === undefined) &&
        (opt('vol', 'ambpass', '0'), call('ambpass').vol === 0) &&
        (opt('vol', 'ambpass', '250'), call('ambpass').vol === undefined) &&
        (opt('vol', 'ambpass', ''), call('ambpass').vol === undefined) &&
        (opt('vol', 'ambpass', '60'), call('ambpass').vol === 60) &&
        (opt('delay', 'ambpass', '2.5'), call('ambpass').delay === 2.5) &&
        (opt('delay', 'ambpass', '99'), call('ambpass').delay === 30) &&
        (opt('delay', 'ambpass', '0'), call('ambpass').delay === undefined) &&
        (opt('delay', 'ambpass', 'x'), call('ambpass').delay === undefined) &&
        (opt('delay', 'ambpass', '2.5'), call('ambpass').delay === 2.5)
    );
    E('setupbox').onchange({ target: { dataset: { cool: 'ambpass' }, value: '12' } });
    E('setupbox').onchange({ target: { dataset: { coolfor: 'ambpass' }, value: 'driver' } });
    say(
      '"not again within" and "counted for each driver" work for a sound as for a call',
      call('ambpass').cooldown === 12 && call('ambpass').coolFor === 'driver'
    );
    // the sections are folders (1.50.0)
    const secs = () => (fold().match(/<details class="ambsection"/g) || []).length,
      openSecs = () => (fold().match(/<details class="ambsection"[^>]* open/g) || []).length;
    say(
      '1.50.0: the six sections of the ambient folder are folders of their own, all closed to start, each with its name and how many of its sounds have a file',
      secs() === 6 &&
        openSecs() === 0 &&
        fold().includes('<summary><strong>Trouble</strong> <span class="muted">0 of 3 sounds have a file</span></summary>') &&
        fold().includes('<summary><strong>Background sounds</strong> <span class="muted">0 of 2 sounds have a file</span></summary>') &&
        fold().includes('<summary><strong>On the strip</strong> <span class="muted">1 of 1 sound has a file</span></summary>')
    );
    say(
      '...a section that is open stays open when the editor is drawn again (a file added, Undo), and Open all folders opens every section',
      (run("audSecOpen.add('Trouble')"),
      run('renderAudioSetEditor(document.getElementById("setupbox"))'),
      openSecs() === 1 && h().includes('<details class="ambsection" data-section="Trouble" open>')) &&
        (await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '1' } }) } }),
        openSecs() === 6 && run('audSecOpen.size') === 6) &&
        (await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '0' } }) } }),
        openSecs() === 0 && run('audSecOpen.size') === 0)
    );
    say(
      '...the sounds are inside their folders (a sound has the header of its section above it)',
      fold().indexOf('data-section="Trouble"') < fold().indexOf('data-on="ambpenalty"') &&
        fold().indexOf('data-on="ambpenalty"') < fold().indexOf('data-section="Background sounds"') &&
        fold().indexOf('data-on="ambcrowd"') > fold().indexOf('data-section="Background sounds"')
    );
    // loops (1.50.0)
    say(
      'the sounds that keep playing (the paddock, the crowd) have fade in and fade out; the others do not; and they say that they play again and again',
      ['ambparaddock', 'ambcrowd'].every(id => h().includes(`data-ambopt="fadein:${id}"`) && h().includes(`data-ambopt="fadeout:${id}"`)) &&
        !h().includes('data-ambopt="fadein:ambpass"') &&
        !h().includes('data-ambopt="fadein:ambwinner"') &&
        h().includes('data-ambopt="fadein:ambcrowd" min="0" max="30" step="0.5" value="" placeholder="2"') &&
        h().includes('data-ambopt="fadeout:ambcrowd" min="0" max="30" step="0.5" value="" placeholder="3"')
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambcrowd' } }) } });
    say(
      '...the line of a sound that keeps playing says so, and it has no Only if for cars (it is not about one car)',
      h().includes('It plays again and again until the moment that ends it comes.') &&
        !h().includes('data-cond="driver" data-line="ambcrowd:0"') &&
        !h().includes('data-ambopt="who:ambcrowd"') &&
        !h().includes('data-cool="ambcrowd"')
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'ambcrowd:0' } }) } });
    const fd = (k: string, v: string) => {
      opt(k, 'ambcrowd', v);
      return [call('ambcrowd').fadeIn, call('ambcrowd').fadeOut];
    };
    say(
      'the fades are seconds from 0 to 30; 0 is no fade; empty (or no number) is the usual, 2 seconds in and 3 out, and is not kept',
      fd('fadein', '1.5')[0] === 1.5 &&
        fd('fadein', '99')[0] === 30 &&
        fd('fadein', '0')[0] === 0 &&
        fd('fadein', '')[0] === undefined &&
        fd('fadein', 'x')[0] === undefined &&
        fd('fadeout', '4')[1] === 4 &&
        fd('fadeout', '-2')[1] === 0 &&
        fd('fadeout', '4')[1] === 4 &&
        fd('fadein', '1.5')[1] === 4 &&
        h().includes('data-ambopt="fadeout:ambcrowd" min="0" max="30" step="0.5" value="4"')
    );
    // release 2 (1.49.0)
    say(
      '1.49.0: the sounds that can come quickly after each other (a dragbreakout) have "not again within" too; the others of the new sounds (the winner) have not',
      h().includes('data-cool="ambpenalty"') && !h().includes('data-cool="ambwinner"')
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambwinner' } }) } });
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'ambwinner:0' } }) } });
    say(
      '...and the new sounds are in their sections: the trouble sounds after the crowd',
      [...fold().matchAll(/<details class="ambsection" data-section="([^"]*)"/g)]
        .map(m => m[1])
        .slice(-3, -1)
        .join('|') === 'The crowd|Trouble' && fold().indexOf('data-on="ambpenalty"') > fold().indexOf('A new No. 1 qualifier')
    );
    E('setupbox').onchange({ target: { dataset: { on: 'ambred' }, checked: false } });
    say(
      'a sound can be switched off (its box is hidden, the file stays)',
      call('ambred').on === false && /data-on="ambred"><\/label>|data-on="ambred">/.test(h()) && !/data-on="ambred" checked/.test(h())
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '1' } }) } });
    say(
      'Open all folders opens the ambient folder too',
      /<details class="audgroup ambgroup"[^>]* open/.test(h()) && run('audOpen.has("Ambient Race Sounds")') === true
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '0' } }) } });
    say(
      '...and Close all folders closes it',
      !/<details class="audgroup ambgroup"[^>]* open/.test(h()) && run('audOpen.has("Ambient Race Sounds")') === false
    );
    run("audSecOpen.add('Trouble')"); // (left open: opening a set closes the sections again, which is tested after Edit)
  }
  E('setupbox').onchange({ target: { dataset: { on: 'dragno1' }, checked: false } });
  E('au-name').oninput({ target: { value: 'Commentator' } });
  E('au-by').onchange({ target: { value: 'nickname' } });
  const nA = calls.length;
  await E('au-save').onclick();
  const addA = calls.slice(nA).find(c => c[0] === 'add' && c[1] === 'audiosets');
  say(
    'saving stores the set: name, racer style, sentences and calls turned off',
    addA &&
      addA[2].name === 'Commentator' &&
      addA[2].driverBy === 'nickname' &&
      addA[2].calls.dragredlight.lines[2].text === 'Oh no, {driver}!' &&
      addA[2].calls.dragno1.on === false &&
      addA[2].calls.prerace.on === true &&
      addA[2].calls.prerace.lines.length === 1
  );
  say(
    '1.48.0: saving stores the ambient folder: the settings of the folder, the file of a sound and its options (volume, wait, not again within), and a sound that is switched off',
    addA &&
      addA[2].ambVolume === 0.5 &&
      addA[2].ambDuck === false &&
      addA[2].ambDuckLevel === 20 &&
      addA[2].ambMax === 3 &&
      addA[2].calls.ambpass.lines[0].file === 'data:audio/mp3;base64,AAAA' &&
      addA[2].calls.ambpass.vol === 60 &&
      addA[2].calls.ambpass.delay === 2.5 &&
      addA[2].calls.ambpass.cooldown === 12 &&
      addA[2].calls.ambpass.coolFor === 'driver' &&
      addA[2].calls.ambred.on === false &&
      addA[2].calls.ambcrowd.fadeIn === 1.5 &&
      addA[2].calls.ambcrowd.fadeOut === 4
  );
  say(
    '...and the conditions of the sentences and the wait of the calls',
    addA &&
      JSON.stringify(addA[2].calls.dragredlight.lines[1].only) === '{"driver":"d2"}' &&
      addA[2].calls.dragredlight.lines[0].only.driver === 'd1' &&
      addA[2].calls.dragrun.cooldown === 45 &&
      addA[2].calls.dragrun.coolFor === 'driver' &&
      !('only' in addA[2].calls.dragbreakout.lines[0]) &&
      addA[2].calls.dragfinal.cooldown === undefined
  );
  await E('au-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  say('the saved set is in the list', E('setupbox').innerHTML.includes('Commentator'));
  say(
    '1.48.0: the list counts the calls that are on out of the calls only (the ambient sounds in the set are not calls; 2.4.0: on the card of the set)',
    (() => {
      const m = /Commentator<\/div>[\s\S]*?Calls on<\/span> (\d+) of (\d+)</.exec(E('setupbox').innerHTML),
        on = run<{ id: string }[]>('Announcer.CALLS').filter(c => addA![2].calls[c.id] && addA![2].calls[c.id].on !== false).length;
      return !!m && Number(m[2]) === 16 && Number(m[1]) === on && on <= 16 && Object.keys(addA![2].calls).length > 16;
    })()
  );
  store.drivers = [
    { id: 'd1', name: 'Alex' },
    { id: 'd2', name: 'Sam' }
  ];
  run('audDrivers = []');
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: 'L1' } }) } });
  say(
    '1.50.0: opening a set closes all the sections of the ambient folder again (the ambient folder itself is closed too)',
    run('audSecOpen.size') === 0 &&
      !/<details class="ambsection"[^>]* open/.test(E('setupbox').innerHTML) &&
      !/<details class="audgroup ambgroup"[^>]* open/.test(E('setupbox').innerHTML)
  );
  say(
    '...the conditions and the wait show again when it is edited (with the drivers of the database, which are fetched when the editor opens)',
    run<SF.Driver[]>('audDrivers')
      .map(x => x.name)
      .join() === 'Alex,Sam' &&
      E('setupbox').innerHTML.includes(
        '<option value="">anyone</option><option value="d1">Alex</option><option value="d2" selected>Sam</option>'
      ) &&
      JSON.stringify(run('audEd.draft.calls.dragredlight.lines[1].only')) === '{"driver":"d2"}' &&
      run('audEd.draft.calls.dragrun.cooldown') === 45 &&
      E('setupbox').innerHTML.includes('data-cool="dragrun" min="1" max="3600" step="1" value="45"')
  );
  say(
    '1.48.0: editing a saved set shows its ambient settings and sounds again (volume 50, lowering off, 3 at once, the file, the volume of the sound), and the header counts the file',
    E('setupbox').innerHTML.includes('id="au-ambvol" min="0" max="100" step="5" value="50"') &&
      !E('setupbox').innerHTML.includes('id="au-ambduck" checked') &&
      E('setupbox').innerHTML.includes('id="au-ambdlvl" min="0" max="100" step="5" value="20" style="width:5.5em" disabled') &&
      E('setupbox').innerHTML.includes('id="au-ambmax" min="1" max="16" step="1" value="3"') &&
      E('setupbox').innerHTML.includes('data-nofile="ambpass:0">Remove file') &&
      E('setupbox').innerHTML.includes('data-ambopt="vol:ambpass" min="0" max="100" step="5" value="60"') &&
      E('setupbox').innerHTML.includes('1 of 12 sounds have a file')
  );
  await E('au-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  const nD = calls.length;
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { dup: 'L1' } }) } });
  const dupA = calls.slice(nD).find(c => c[0] === 'add' && c[1] === 'audiosets');
  say('duplicating an audio set gives it a name of its own', dupA && dupA[2].name === 'Commentator (copy)');
  store.drivers = [];
  say(
    '1.48.0: duplicating keeps the ambient folder: the settings, the file and the options of the sounds',
    dupA &&
      dupA[2].ambVolume === 0.5 &&
      dupA[2].ambDuck === false &&
      dupA[2].ambDuckLevel === 20 &&
      dupA[2].ambMax === 3 &&
      dupA[2].calls.ambpass.lines[0].file === 'data:audio/mp3;base64,AAAA' &&
      dupA[2].calls.ambpass.vol === 60 &&
      dupA[2].calls.ambred.on === false &&
      dupA[2].calls.ambcrowd.fadeIn === 1.5 &&
      dupA[2].calls.ambcrowd.fadeOut === 4
  );
  say(
    '...duplicating keeps them too',
    dupA &&
      JSON.stringify(dupA[2].calls.dragredlight.lines[1].only) === '{"driver":"d2"}' &&
      dupA[2].calls.dragrun.cooldown === 45 &&
      dupA[2].calls.dragrun.coolFor === 'driver'
  );
  // the Test button of a sentence: it speaks the sentence, and says so when the sentence is empty
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: 'L1' } }) } });
  run('Sound.state.backend={voices:()=>[],speak(t,o,d){d()},file(u,o,d){d()},stop(){}}');
  E('setupbox').oninput({ target: { dataset: { text: 'dragno1:0' }, value: 'Stop the cars' } });
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { test: 'dragno1:0' } }) } });
  say(
    'the Test button speaks the sentence and clears the message',
    run('Sound.state.log[Sound.state.log.length-1]') === 'Stop the cars' && E('au-msg').textContent === ''
  );
  E('setupbox').oninput({ target: { dataset: { text: 'dragno1:0' }, value: '  ' } });
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { test: 'dragno1:0' } }) } });
  say('the Test button says so when the sentence is empty', E('au-msg').textContent === 'This sentence is empty.');
  run('Sound.state.backend=null');
  await E('au-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  run("state.tab='custom'; state.customSub='widgets'");
  await run('render()');
  say(
    'Customization has a Widget Builder tab, and its list starts empty with a New button',
    E('customtabs').innerHTML.includes('Widget Builder') &&
      E('setupbox').innerHTML.includes('id="newwb"') &&
      /data-ww-filter="all"[^>]*>All<small>0<\/small>/.test(E('setupbox').innerHTML)
  );
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'newwb', dataset: {} }) } });
  say(
    'a new widget has name, kind, text, variable buttons, size and a preview',
    ['wb-name', 'wb-type', 'wb-text', 'wb-w', 'wb-h', 'wb-size', 'wb-save', 'wb-prev'].every(i =>
      E('setupbox').innerHTML.includes('id="' + i + '"')
    ) && E('setupbox').innerHTML.includes('data-var="et"')
  );
  say(
    '1.34.1: the width and the height of a custom widget can be as small as a widget can be (5)',
    /id="wb-w" type="number" min="5"/.test(E('setupbox').innerHTML) && /id="wb-h" type="number" min="5"/.test(E('setupbox').innerHTML)
  );
  await E('wb-save').onclick();
  say('saving without a name is refused', !calls.slice(-1).some(c => c[0] === 'add' && c[1] === 'customwidgets'));
  E('wb-name').oninput({ target: { value: 'Best lap line' } });
  E('wb-text').oninput({ target: { value: '{name}: {best}' } });
  E('wb-size').onchange({ target: { value: '44' } });
  const nW = calls.length;
  await E('wb-save').onclick();
  const addW = calls.slice(nW).find(c => c[0] === 'add' && c[1] === 'customwidgets');
  say(
    'saving stores the widget',
    addW && addW[2].name === 'Best lap line' && addW[2].type === 'textlane' && addW[2].text === '{name}: {best}' && addW[2].textSize === 44
  );
  say(
    'the kind list offers text and image widgets',
    ['textlane', 'textrace', 'imagelane', 'imagerace'].every(k => E('setupbox').innerHTML.includes('value="' + k + '"'))
  );
  E('wb-type').onchange({ target: { value: 'imagelane' } });
  say(
    'an image widget has a fixed picture, a fit and a rule list with an Add button',
    ['wb-fit', 'wb-addrule'].every(i => E('setupbox').innerHTML.includes('id="' + i + '"')) &&
      E('setupbox').innerHTML.includes('data-pic="fixed"') &&
      E('setupbox').innerHTML.includes('No rules yet')
  );
  E('wb-addrule').onclick();
  E('wb-addrule').onclick();
  say(
    'rules can be added (variable, comparison, value, picture)',
    (E('setupbox').innerHTML.match(/data-rule="/g) || []).length === 2 && E('setupbox').innerHTML.includes('data-rv="1"')
  );
  E('setupbox').onchange({ target: { dataset: { rv: '0' }, value: 'position' } });
  E('setupbox').onchange({ target: { dataset: { rval: '0' }, value: '1' } });
  E('setupbox').onclick({ target: { closest: () => ({ dataset: { rdel: '1' } }) } });
  say('a rule can be removed', (E('setupbox').innerHTML.match(/data-rule="/g) || []).length === 1);
  const nWI = calls.length;
  E('wb-name').oninput({ target: { value: 'Trophy' } });
  await E('wb-save').onclick();
  const addWI = calls.slice(nWI).find(c => c[0] === 'update' && c[1] === 'customwidgets');
  if (addWI) addWI[2] = addWI[3];
  say(
    'saving an image widget stores its rules',
    addWI &&
      addWI[2].type === 'imagelane' &&
      addWI[2].rules.length === 1 &&
      addWI[2].rules[0].var === 'position' &&
      addWI[2].rules[0].value === '1'
  );
  await E('wb-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  say(
    'the saved widget is in the list, with what it is',
    E('setupbox').innerHTML.includes('Trophy') && E('setupbox').innerHTML.includes('Per racer · picture')
  );
  store.tracks = [{ id: 't1', name: 'Living room', lanes: 2 }];
  run("state.tab='settings'; state.settingsSub='transfer'; trState.exKind='Strips'");
  await run('render()');
  say(
    'App Settings has an Import and Export tab with the kinds as chips (2.4.0, Backup Vault), an export button and an import button',
    [
      'Backups and storage',
      'Race setups',
      'Layouts and widgets',
      'Events',
      'data-tr-kind="Strips"',
      'id="tr-export"',
      'id="tr-open"'
    ].every(t => (E('settingstabs').innerHTML + E('settingsbox').innerHTML).includes(t)) &&
      E('settingsbox').innerHTML.includes('Living room') &&
      E('settingsbox').innerHTML.includes('disabled')
  );
  E('settingsbox').onchange({ target: { id: '', checked: true, dataset: { item: 'tracks:t1' } } });
  await new Promise(r => setTimeout(r, 30));
  say(
    'ticking an item enables the export button and counts it',
    !/id="tr-export" disabled/.test(E('settingsbox').innerHTML) &&
      /Export 1 item(?: and what they use)?…/.test(E('settingsbox').innerHTML) &&
      E('settingsbox').innerHTML.includes('Living room.json')
  );
  run("trState.exKind='Strips'");
  await run("renderTransferSettings(document.getElementById('settingsbox'))");
  await new Promise(r => setTimeout(r, 30));
  say(
    'the kind that is chosen stays when the page is drawn again, and it says how many are ticked',
    /class="tr-k on" data-tr-kind="Strips"[^>]*>Strips <b>1<\/b><i>1 ticked<\/i>/.test(E('settingsbox').innerHTML)
  );
  depsResult = { layouts: [{ id: 'l9', required: false }], tracks: [{ id: 't1', required: true }] };
  store.layouts = [{ id: 'l9', name: 'Used layout', widgets: [] }];
  E('settingsbox').onchange({ target: { checked: true, dataset: { item: 'racesetups:r1' } } });
  await new Promise(r => setTimeout(r, 30));
  say(
    'what the ticked items use is listed with a tick box each, and what a session needs cannot be unticked',
    E('settingsbox').innerHTML.includes('Also take what these items use') &&
      E('settingsbox').innerHTML.includes('Used layout') &&
      E('settingsbox').innerHTML.includes('data-dep="layouts:l9"') &&
      /data-dep="tracks:t1"[^>]*disabled/.test(E('settingsbox').innerHTML)
  );
  E('settingsbox').onchange({ target: { checked: false, dataset: { dep: 'layouts:l9' } } });
  await new Promise(r => setTimeout(r, 30));
  await E('tr-export').onclick();
  say(
    'exporting sends the ticked items and only the things they use that are still ticked',
    xfer.some(
      x =>
        x[0] === 'export' &&
        (x[1] as Record<string, string[]>).tracks[0] === 't1' &&
        (x[1] as Record<string, string[]>).racesetups[0] === 'r1' &&
        !((x[2] as Record<string, string[]>).layouts || []).length &&
        (x[2] as Record<string, string[]>).tracks[0] === 't1'
    )
  );
  await E('tr-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a chosen file is described before anything is added',
    E('settingsbox').innerHTML.includes('my.json') &&
      E('settingsbox').innerHTML.includes('2 strips') &&
      E('settingsbox').innerHTML.includes('1 layout') &&
      E('settingsbox').innerHTML.includes('id="tr-apply"')
  );
  await E('tr-apply').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'adding applies the import and says what was added',
    xfer.some(x => x[0] === 'apply') && E('settingsbox').innerHTML.includes('Added 1 layout, 2 strips')
  );
  importResult = { ok: false, error: 'This is not an export file from this app.' };
  await E('tr-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a wrong file shows the reason',
    E('settingsbox').innerHTML.includes('This is not an export file') || E('tr-msg').textContent.includes('not an export file')
  );
  say(
    'the page starts with the Backups section (2.4.0: automatic backups, backups by hand and restoring in one)',
    E('settingsbox').innerHTML.includes('data-folder="transfer:backups"') &&
      E('settingsbox').innerHTML.indexOf('data-folder="transfer:backups"') <
        E('settingsbox').innerHTML.indexOf('data-folder="transfer:export"') &&
      E('settingsbox').innerHTML.includes('id="bk-save"')
  );
  say(
    'Backups and storage is four folders (2.4.0: backups, export, import, and Database storage from General), open at first, with the same Open all and Close all as Results and Records',
    ['backups', 'export', 'import', 'storage'].every(f => E('settingsbox').innerHTML.includes('data-folder="transfer:' + f + '"')) &&
      (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 4 &&
      E('settingsbox').innerHTML.includes('data-folderall="1"')
  );
  E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '0' } }) } });
  await new Promise(r => setTimeout(r, 40));
  say(
    '...Close all closes the four, and the buttons are still there (the page is drawn again)',
    !/<details class="dbfolder"[^>]* open/.test(E('settingsbox').innerHTML) &&
      E('settingsbox').innerHTML.includes('id="bk-save"') &&
      E('settingsbox').innerHTML.includes('id="tr-open"')
  );
  E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '1' } }) } });
  await new Promise(r => setTimeout(r, 40));
  say(
    '...and Open all opens them again, the Export folder says how many items are ticked',
    (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 4 &&
      /transfer:export"[^>]*><summary><strong>Export<\/strong> <span class="muted">(\d+ ticked|choose what to save in a file)<\/span>/.test(
        E('settingsbox').innerHTML
      )
  );
  await E('bk-save').onclick();
  await new Promise(r => setTimeout(r, 20));
  say(
    'saving a backup asks for a file and says where it went',
    xfer.some(x => x[0] === 'bksave') && E('bk-msg').textContent.includes('C:/b.json')
  );
  await E('bk-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a chosen backup is described and a warning says everything is replaced',
    E('settingsbox').innerHTML.includes('b.json') &&
      E('settingsbox').innerHTML.includes('2 strips') &&
      E('settingsbox').innerHTML.includes('30 passes') &&
      E('settingsbox').innerHTML.includes('Restoring replaces everything') &&
      E('settingsbox').innerHTML.includes('id="bk-apply"')
  );
  await E('bk-cancel').onclick();
  await new Promise(r => setTimeout(r, 20));
  say(
    'cancel leaves everything alone',
    xfer.some(x => x[0] === 'bkcancel') && !xfer.some(x => x[0] === 'bkrestore') && !E('settingsbox').innerHTML.includes('id="bk-apply"')
  );
  await E('bk-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  await E('bk-apply').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'restoring runs after the question is answered with yes',
    xfer.some(x => x[0] === 'bkrestore')
  );
  bkResult = { ok: false, error: 'This is not a backup file from this app.' };
  await E('bk-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a wrong backup file shows the reason',
    E('bk-msg').textContent.includes('not a backup file') || E('settingsbox').innerHTML.includes('not a backup file')
  );
  run("state.customSub='layouts'");
  run("state.settings.rules='';state.tab='rules'");
  await run('render()');
  say(
    'Racing Rules tab shows a text editor with a formatting bar',
    E('view').innerHTML.includes('id="rules"') &&
      E('view').innerHTML.includes('contenteditable="true"') &&
      [
        'bold',
        'italic',
        'underline',
        'strikeThrough',
        'insertUnorderedList',
        'insertOrderedList',
        'indent',
        'outdent',
        'justifyCenter',
        'insertHorizontalRule',
        'undo',
        'redo',
        'removeFormat'
      ].every(c => E('view').innerHTML.includes('data-cmd="' + c + '"')) &&
      E('view').innerHTML.includes('id="rte-size"') &&
      E('view').innerHTML.includes('id="rte-color"') &&
      E('view').innerHTML.includes('id="rte-mark"') &&
      ['div', 'h2', 'h3', 'blockquote'].every(v => E('view').innerHTML.includes('<option value="' + v + '">'))
  );
  const before = calls.filter(c => c[0] === 'settings').length;
  E('rules').innerHTML = '1. No pushing.<br>2. <b>Respect</b> the marshals.<script>x()</script>';
  E('rules').oninput();
  await new Promise(r => setTimeout(r, 800));
  const sv = calls
    .filter(c => c[0] === 'settings')
    .slice(before)
    .pop();
  say(
    'rules are saved as you type, formatting kept and anything unsafe removed',
    sv && sv[1].rules === '1. No pushing.<br>2. <b>Respect</b> the marshals.'
  );
  E('rules').innerHTML = 'Changed';
  E('rules').oninput();
  E('rules').onblur();
  await new Promise(r => setTimeout(r, 20));
  say('leaving the box saves straight away', calls.filter(c => c[0] === 'settings').pop()![1].rules === 'Changed');
  say(
    'the Racing Rules button is the same stand-out button (accent fill, a page picture in front of the words)',
    /<button class="btn primary pdfbtn" type="button" id="rules-pdf"><svg[^>]*>.*<\/svg><span>Export to PDF<\/span><\/button>/.test(
      E('view').innerHTML
    )
  );
  say(
    'Racing Rules keeps PDF export and shows the approved credits in the shared footer',
    E('view').innerHTML.includes('id="rules-pdf"') &&
      !E('view').innerHTML.includes('class="rules-credit"') &&
      !E('app-footer').hidden &&
      !E('app-credits').hidden &&
      E('app-credits').innerHTML ===
        'This App has been made by theDutchmanJames, Codex &amp; Claude.<br>Special thanks to Bjorn and Joanne and the members of:<br>@SlotForum.com: Kevan, Roguejackal, Jivko, Dangermouse, beardy56, DeanJ, pfuetze,<br>Slotranger, Angelsoft, Gripping Pneus, Steve-E-D, martincheman and many more!'
  );
  {
    const before = exported.length;
    E('rules').innerHTML = '';
    await E('rules-pdf').onclick();
    say('an empty rules text is not exported', exported.length === before && E('rulesmsg').textContent.includes('Write some rules'));
    E('rules').innerHTML = '<h2>Safety</h2>No pushing';
    await E('rules-pdf').onclick();
    const last = exported[exported.length - 1];
    say(
      'the rules are sent to be saved as a PDF',
      exported.length === before + 1 &&
        last[1] === 'Racing Rules.pdf' &&
        last[0].includes('<h2>Safety</h2>No pushing') &&
        last[0].includes('Racing Rules') &&
        E('rulesmsg').textContent.includes('Saved to')
    );
    exported.length = 0;
  } // the session report test below counts its own exports
  const execs: unknown[][] = [];
  document.execCommand = (...a: unknown[]) => {
    execs.push(a);
    return true;
  };
  E('rte-bar').onclick({ target: { closest: () => ({ dataset: { cmd: 'bold' } }) } });
  say(
    'the Bold button formats the selection',
    execs.some(a => a[0] === 'bold')
  );
  E('rte-size').onchange({ target: { value: '5' } });
  E('rte-color').onchange({ target: { value: '#ff0000' } });
  say(
    'size and colour apply to the selection',
    execs.some(a => a[0] === 'fontSize' && a[2] === '5') && execs.some(a => a[0] === 'foreColor' && a[2] === '#ff0000')
  );
  E('rte-bar').onclick({ target: { closest: () => ({ dataset: { cmd: 'removeFormat' } }) } });
  say(
    'formatting can be cleared',
    execs.some(a => a[0] === 'removeFormat')
  );
  delete document.execCommand;
  run("state.settings={theme:'dark',rules:'Saved rules'}");
  await run('render()');
  say('saved rules come back when the tab is opened again', E('view').innerHTML.includes('Saved rules'));
  run("state.settings={theme:'dark',rules:'Plain old <b>text</b> and \\n a line'}");
  await run('render()');
  say(
    'formatted and older plain rules both show in the editor',
    E('view').innerHTML.includes('<b>text</b>') && E('view').innerHTML.includes('a line')
  );
  const css = fs.readFileSync(R + 'renderer/styles.css', 'utf8');
  say('the page is no longer fixed to 1000px wide', !/main\{[^}]*max-width:1000px/.test(css) && /main\{[^}]*width:100%/.test(css));
  // ---- batch 2: grid view ----
  say(
    'tracks have an optional picture field',
    schema.tracks.fields.some((f: BSchemaField) => f.key === 'picture' && f.type === 'image' && f.optional)
  );
  store.drivers.push(
    { id: 'd1', name: 'Alex', nickname: 'Speedy', callsign: 'ALX', flag: 'NL', avatar: 'data:image/jpeg;base64,AAA' },
    { id: 'd2', name: 'Sam' }
  );
  store.slotcars.push({
    id: 'c1',
    brand: 'NSR',
    manufacturer: 'Ford',
    model: 'GT40',
    scale: '1:32',
    motor: 'King',
    lapsDriven: 12,
    picture: 'data:image/jpeg;base64,BBB'
  });
  run("state.settings={theme:'dark',dbView:'list'}; state.tab='database'; state.sub='drivers'");
  await run('render()');
  say(
    'the list view, with a List / Grid switch',
    E('subview').innerHTML.includes('<table') &&
      E('subview').innerHTML.includes('id="vgrid"') &&
      E('subview').innerHTML.includes('id="vlist"')
  );
  await E('subview').onclick({ target: { closest: () => ({ id: 'vgrid', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  const gridCall = calls.filter(c => c[0] === 'settings').pop();
  say('switching to grid is remembered', gridCall && gridCall[1].dbView === 'grid');
  const g = E('subview').innerHTML;
  say(
    'grid shows a card per driver with the avatar as thumbnail',
    (g.match(/class="gcard( |")/g) || []).length === 2 && g.includes('src="data:image/jpeg;base64,AAA"')
  );
  say('a driver without an avatar gets a coloured initial tile', g.includes('class="ph"') && g.includes('>S</span>'));
  say('cards show key details (nickname, callsign, flag)', g.includes('Speedy') && g.includes('ALX') && g.includes('fi-nl'));
  run("state.sub='slotcars'");
  await run('render()');
  const gc = E('subview').innerHTML;
  say(
    'car cards use the car picture and show the passes',
    gc.includes('src="data:image/jpeg;base64,BBB"') && gc.includes('Passes') && gc.includes('NSR Ford GT40')
  );
  run("state.sub='tracks'");
  await run('render()');
  say(
    'track cards fall back to the initial tile until a picture is added',
    E('subview').innerHTML.includes('class="ph"') && E('subview').innerHTML.includes('Living room')
  );
  run("state.sub='drivers'");
  await run('render()');
  await E('subview').onclick({ target: { closest: () => ({ dataset: { edit: 'd1' } }) } });
  await new Promise(r => setTimeout(r, 20));
  say('Edit on a card opens the form', E('dlg').innerHTML.includes('Edit racer') && E('dlg').innerHTML.includes('Alex'));
  run("state.sub='tracks'");
  await run('render()');
  run("openForm('slotcars', null)");
  say('the car form offers a picture upload', E('dlg').innerHTML.includes('id="f-picture"') && E('dlg').innerHTML.includes('type="file"'));
  await E('subview').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'switching back to list works',
    calls.filter(c => c[0] === 'settings').pop()![1].dbView === 'list' && E('subview').innerHTML.includes('<table')
  );
  // ---- 1.2.0: the view card (click a row or a card of Slotcars, Tracks or Drivers) ----
  {
    const wait = () => new Promise(r => setTimeout(r, 20)),
      dh = () => E('dlg').innerHTML,
      sh = () => E('subview').innerHTML;
    const click = (m: Record<string, unknown>) => ({ target: { closest: (sel: string) => m[sel] || null } }); // (what a click on one thing gives: the element for each selector it is inside of)
    const row = (id: string) => click({ '[data-view]': { dataset: { view: id } } });
    let closes = 0;
    E('dlg').close = () => {
      closes++;
    };
    Object.assign(store.tracks[0], { scale: '1:32', length: 12, notes: 'Line one\nLine two', laneModifier: 'none', outsideLane: 'first' }); // (a track saved without the lane length modifier counts as a loop, so this one says None)
    store.slotcars.push(
      {
        id: 'c2',
        brand: 'Slot.it',
        manufacturer: 'Porsche',
        model: '956',
        scale: '1:32',
        motor: 'Flat <6>',
        tyres: 'Urethane',
        weight: '78 g',
        lapsDriven: 3,
        picture: 'data:image/jpeg;base64,MAIN',
        pictureFrame: { zoom: 2, x: 0, y: 0 },
        extraPictures: ['data:image/jpeg;base64,G1', 'data:image/jpeg;base64,G2'],
        custom: { x1: 'Shelf 3' }
      },
      { id: 'c3', brand: 'Ninco', model: 'Lola' }
    );
    customDefs.slotcars = [
      { id: 'x1', label: 'Owned by', type: 'text' },
      { id: 'x2', label: 'Bought', type: 'text' }
    ];
    run("state.sub='tracks'");
    await run('render()');
    say(
      'the rows of the Tracks list can be clicked (and reached with the keyboard)',
      /<tr class="clickable" data-view="t1" tabindex="0"/.test(sh())
    );
    E('dlg').innerHTML = '';
    run("state.sub='drivers'");
    await run('render()');
    await E('subview').onclick(click({ button: { dataset: { edit: 'd1' } } }));
    await wait();
    say('the Edit button of a row still opens the form, not the card', dh().includes('Edit racer') && !dh().includes('vcard'));
    run("state.sub='tracks'");
    await run('render()');
    E('dlg').innerHTML = '';
    let focused = null as { preventScroll?: boolean } | null;
    E('vcclose').focus = (o?: { preventScroll?: boolean }) => {
      focused = o || {};
    };
    await E('subview').onclick(row('t1'));
    await wait();
    say(
      '...the Close button has the focus without scrolling (the card opens at its top)',
      focused !== null && focused.preventScroll === true
    );
    delete E('vcclose').focus;
    say(
      'a click on a row shows the card: a title, no form, nothing to type in',
      dh().includes('class="vcard vc-') &&
        dh().includes('<h3 class="vctitle">Living room</h3>') &&
        !dh().includes('<form') &&
        !dh().includes('<input')
    );
    say(
      '...with every field that is filled in, with its label',
      dh().includes('<dt>Lanes</dt><dd>2</dd>') && dh().includes('<dt>Scale</dt><dd>1:32</dd>')
    );
    say(
      '...a name is the title already, so it is not repeated; fields without a value are left out',
      !dh().includes('<dt>Name</dt>') && !dh().includes('<dt>Surface</dt>') && !dh().includes('<dt>Shutdown (mm)')
    );
    say('...a field that the form would hide (it depends on another choice) is left out', !dh().includes('Timed distance (scale feet)'));
    say(
      '...a long note shows in full with its lines, on a row of its own',
      dh().includes('<div class="wide"><dt>Notes</dt><dd>Line one<br>Line two</dd></div>')
    );
    say(
      '...a track without a picture has the coloured initial, and no gallery',
      dh().includes('class="ph"') && dh().includes('>L</span>') && dh().includes('vcpic gimg nopic') && !dh().includes('vcgal')
    );
    say(
      '...there are Close and Edit buttons, and the large picture is not shown',
      dh().includes('id="vcclose"') && dh().includes('id="vcedit"') && dh().includes('id="vcbig" hidden')
    );
    E('dlg').onclick(click({ button: { id: 'vcclose', dataset: {} } }));
    say('Close closes the card', closes === 1);
    // a racer's card opens the form (a strip has a window of its own)
    run("state.sub='drivers'");
    await run('render()');
    await E('subview').onclick(row('d1'));
    await wait();
    let shown = 0;
    E('dlg').showModal = () => {
      shown++;
    };
    E('dlg').open = true; // (a real dialog is open while the card is shown)
    E('dlg').onclick(click({ button: { id: 'vcedit', dataset: {} } }));
    await wait();
    say(
      'Edit opens the form of this racer',
      dh().includes('Edit racer') && dh().includes('<form') && !dh().includes('vcard') && E('dlg').onclick !== undefined
    );
    say('...in the dialog that is open already (showModal on an open dialog is an error)', shown === 0);
    E('dlg').open = false;
    await E('subview').onclick(click({ button: { id: 'add', dataset: {} } }));
    await wait();
    say('...while a form that is opened from the list does open the dialog', shown === 1 && dh().includes('<form'));
    delete E('dlg').open;
    delete E('dlg').showModal;
    E('dlg').innerHTML = '';
    run("state.sub='tracks'");
    await run('render()');
    let kept = 0;
    E('subview').onkeydown({
      key: 'Enter',
      preventDefault() {
        kept++;
      },
      target: { dataset: { view: 't1' } }
    });
    await wait();
    say('Enter on a focused row opens the card', dh().includes('class="vcard vc-') && dh().includes('Living room') && kept === 1);
    E('dlg').innerHTML = '';
    E('subview').onkeydown({
      key: ' ',
      preventDefault() {
        kept++;
      },
      target: { dataset: { view: 't1' } }
    });
    await wait();
    say(
      '...Space does the same, and the page does not scroll (the key is kept from the page)',
      dh().includes('class="vcard vc-') && kept === 2
    );
    E('dlg').innerHTML = '';
    E('subview').onkeydown({
      key: 'a',
      preventDefault() {
        kept++;
      },
      target: { dataset: { view: 't1' } }
    });
    E('subview').onkeydown({
      key: 'Enter',
      preventDefault() {
        kept++;
      },
      target: { dataset: {} }
    });
    await wait();
    say('...another key, or Enter on something else, does nothing (and is left to the page)', dh() === '' && kept === 2);

    // Slotcars: the main picture, the details and a gallery
    run("state.sub='slotcars'");
    await run('render()');
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('c2'));
    await wait();
    say(
      'a Slotcar card has the main picture on top, as a button that shows it large (with its framing)',
      dh().indexOf('class="vcpic gimg"') > -1 &&
        dh().indexOf('class="vcpic gimg"') < dh().indexOf('class="vctitle"') &&
        /data-big="0"[^>]*><img src="data:image\/jpeg;base64,MAIN"[^>]*transform:/.test(dh())
    );
    say(
      '...brand, manufacturer and model stay in the list (the title joins them), with the technical details, the passes and the extra fields',
      dh().includes('<h3 class="vctitle">Slot.it Porsche 956</h3>') &&
        dh().includes('<dt>Brand</dt><dd>Slot.it</dd>') &&
        dh().includes('<dt>Manufacturer</dt><dd>Porsche</dd>') &&
        dh().includes('<dt>Model</dt><dd>956</dd>') &&
        dh().includes('<dt>Tyres</dt><dd>Urethane</dd>') &&
        dh().includes('<dt>Weight</dt><dd>78 g</dd>') &&
        dh().includes('<dt>Passes</dt><dd>3</dd>') &&
        dh().includes('<dt>Owned by</dt><dd>Shelf 3</dd>')
    );
    say(
      '...text is safe (a "<" in a field is shown as text), and an empty field or extra field is left out',
      dh().includes('Flat &lt;6&gt;') && !dh().includes('Flat <6>') && !dh().includes('<dt>Gearing') && !dh().includes('<dt>Bought')
    );
    say(
      '...a car that has no service interval or service yet shows its passes, and no empty Service Interval or Last Serviced',
      !dh().includes('<dt>Service Interval') && !dh().includes('<dt>Last Serviced') && dh().includes('<dt>Services Done</dt><dd>0</dd>')
    );
    {
      const c2 = store.slotcars.find(c => c.id === 'c2')!,
        keep = { ...c2 };
      const show = async () => {
        await run('render()');
        E('dlg').innerHTML = '';
        await E('subview').onclick(row('c2'));
        await wait();
      };
      Object.assign(c2, { serviceInterval: 300, lapsSinceService: 2, serviceDate: '2026-03-01T12:00:00.000Z' });
      await show();
      say(
        '...a car with a service interval and a service shows them: Service Interval 300, 2 passes since the last service, Last Serviced as a day, one service done',
        dh().includes('<dt>Service Interval</dt><dd>300</dd>') &&
          dh().includes('<dt>Passes since the last service</dt><dd>2</dd>') &&
          /<dt>Last Serviced<\/dt><dd>[^<]*2026<\/dd>/.test(dh()) &&
          !dh().includes('2026-03-01T12') &&
          dh().includes('<dt>Services Done</dt><dd>1</dd>')
      );
      say(
        '...in the order of the form: the interval, the passes, the passes since the service, the day, the services done',
        ['<dt>Service Interval', '<dt>Passes</dt>', '<dt>Passes since the last service', '<dt>Last Serviced', '<dt>Services Done'].every(
          (k, i, a) => dh().indexOf(k) > 0 && (!i || dh().indexOf(k) > dh().indexOf(a[i - 1]))
        )
      );
      say(
        '2.4.0 Record Card: the picture beside the name, the kind of record over it, a meter of the passes since the service (2 of 300), and the parts in order: the drag figures, Service, Details',
        dh().includes('<div class="vchead"><button type="button" class="vcpic') &&
          dh().includes('<span class="vckind">Car</span><h3 class="vctitle">') &&
          dh().includes(
            '<div class="vcmeter" role="img" aria-label="2 of 300 passes since the last service"><i style="--p:1%"></i><span>2 / 300 passes</span></div>'
          ) &&
          ['id="vc_drag"', 'vcsec vcsec-service', 'vcsec vcsec-details'].every(
            (k, i, a) => dh().indexOf(k) > 0 && (!i || dh().indexOf(k) > dh().indexOf(a[i - 1]))
          )
      );
      c2.lapsSinceService = 305;
      await show();
      say(
        '2.4.0: a car whose service is due says so under its name, and the meter is full and in the warning colour',
        dh().includes('</h3><span class="svc-due">Service due</span>') &&
          dh().includes('<div class="vcmeter due"') &&
          dh().includes('--p:100%')
      );
      Object.keys(c2).forEach(k => delete c2[k]);
      Object.assign(c2, keep);
      await show();
    }
    say(
      '...the other pictures are small ones at the bottom, below the details, after a heading that counts them',
      /2 more pictures<\/h4><div class="vcgal">/.test(dh()) &&
        dh().indexOf('vcgal') > dh().indexOf('vcfields') &&
        (dh().match(/class="vcthumb"/g) || []).length === 2 &&
        dh().includes('data-big="1"') &&
        dh().includes('data-big="2"') &&
        !dh().includes('data-big="3"')
    );
    say('...the card does not hold the main picture in the gallery twice', (dh().match(/base64,MAIN/g) || []).length === 1);
    const big = () => E('vcbig').hidden,
      bigSrc = () => E('vcbigimg').src,
      ev0 = () => click({ button: { dataset: {} } });
    E('dlg').onclick(click({ button: { dataset: { big: '1' } } }));
    say('a click on a small picture shows it large', big() === false && bigSrc() === 'data:image/jpeg;base64,G1');
    E('dlg').onclick(ev0());
    say('...a click on the large picture closes it again (and not the card)', big() === true && closes === 1);
    E('dlg').onclick(click({ button: { dataset: { big: '9' } } }));
    say('...a button for a picture that is not there shows nothing large', big() === true && closes === 1);
    E('dlg').onclick(click({ button: { dataset: { big: '2' } } }));
    say('...every small picture shows its own', bigSrc() === 'data:image/jpeg;base64,G2');
    let prevented = 0;
    E('dlg').oncancel({
      preventDefault() {
        prevented++;
      }
    });
    say('Escape while a picture is large closes the picture and keeps the card', prevented === 1 && big() === true);
    E('dlg').oncancel({
      preventDefault() {
        prevented++;
      }
    });
    say('...Escape with nothing large is left alone, so it closes the card', prevented === 1);
    E('dlg').onclick(click({ button: { dataset: { big: '0' } } }));
    say('the main picture can be shown large too', big() === false && bigSrc() === 'data:image/jpeg;base64,MAIN');
    E('dlg').onclick(ev0());
    E('dlg').onclose();
    say('when the card is closed, the Escape handler is gone (the forms must not keep it)', E('dlg').oncancel === null);

    // Await the refreshed manager after closing the previous detail.
    await run('render()');
    // a Slotcar with no pictures, and the grid
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('c3'));
    await wait();
    say(
      'a Slotcar without pictures has the coloured initial of its name, no gallery and no large picture to open',
      dh().includes('<h3 class="vctitle">Ninco Lola</h3>') &&
        dh().includes('class="ph"') &&
        dh().includes('>N</span>') &&
        !dh().includes('vcgal') &&
        !dh().includes('data-big')
    );
    await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vgrid', dataset: {} } : null) } });
    await wait();
    say(
      'in the grid every card can be clicked',
      (sh().match(/<article class="gcard clickable" data-view="c\d" tabindex="0"/g) || []).length === 3
    );
    // 1.33.0: a car whose laps since the last service reached the interval has a "Service due" mark in the grid and the list
    {
      const c2 = store.slotcars.find(c => c.id === 'c2')!,
        keep = { ...c2 },
        marks = (h: string) => (h.match(/class="svc-due"/g) || []).length,
        cardOf = (h: string, id: string) => h.split('<article').find(x => x.includes('data-view="' + id + '"')) || '',
        rowOf = (h: string, id: string) => h.split('<tr').find(x => x.includes('data-view="' + id + '"')) || '';
      say('cars without a service interval have no "Service due" mark (grid)', marks(sh()) === 0);
      Object.assign(c2, { serviceInterval: 100, lapsSinceService: 99 });
      await run('render()');
      say('...99 of 100 laps is not due yet', marks(sh()) === 0);
      Object.assign(c2, { serviceInterval: 100, lapsSinceService: 100 });
      await run('render()');
      if (!(marks(sh()) === 1 && /<h3>[^<]*<\/h3><span class="svc-due"[^>]*>Service due<\/span>/.test(cardOf(sh(), 'c2'))))
        console.log(
          'Service-card failure diagnostic',
          JSON.stringify({ marks: marks(sh()), card: cardOf(sh(), 'c2'), other: cardOf(sh(), 'c3') })
        );
      say(
        '...100 of 100 laps: the card of that car has the mark, under its picture next to its name, and the other cars do not',
        marks(sh()) === 1 &&
          /<h3>[^<]*<\/h3><span class="svc-due"[^>]*>Service due<\/span>/.test(cardOf(sh(), 'c2')) &&
          !cardOf(sh(), 'c3').includes('svc-due')
      );
      say(
        '...the mark says what it is for when it is pointed at',
        cardOf(sh(), 'c2').includes('title="The passes since the last service have reached the service interval"')
      );
      await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vlist', dataset: {} } : null) } });
      await wait();
      say(
        'in the list the mark is in the first cell of the row of that car, next to its name',
        marks(sh()) === 1 &&
          /<td>[^]*?<span class="svc-due"[^>]*>Service due<\/span><\/td>/.test(rowOf(sh(), 'c2')) &&
          rowOf(sh(), 'c2').indexOf('svc-due') < rowOf(sh(), 'c2').indexOf('</td>') &&
          !rowOf(sh(), 'c3').includes('svc-due')
      );
      Object.assign(c2, { serviceInterval: 100, lapsSinceService: 250 });
      await run('render()');
      say('...a car far over its interval still has one mark', marks(sh()) === 1);
      say(
        'only slot cars get the mark (a driver with the same fields does not)',
        run("rowMark('drivers', {serviceInterval:1, lapsSinceService:5})") === '' &&
          run<string>("rowMark('slotcars', {serviceInterval:1, lapsSinceService:5})").includes('Service due') &&
          run("rowMark('slotcars', {})") === ''
      );
      Object.keys(c2).forEach(k => delete c2[k]);
      Object.assign(c2, keep);
      await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vgrid', dataset: {} } : null) } });
      await wait();
    }
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('c2'));
    await wait();
    say('...and opens the same card', dh().includes('Slot.it Porsche 956') && dh().includes('vcgal'));
    E('dlg').innerHTML = '';
    await E('subview')
      .onclick(click({ button: { dataset: { del: 'zzz' } } }))
      .catch(() => {});
    say('...a click on a button of a card opens no card', !dh().includes('vcard'));
    await E('subview').onclick(row('nobody'));
    await wait();
    say('...a click on a card that is not in the list opens nothing', !dh().includes('vcard'));
    await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vlist', dataset: {} } : null) } });
    await wait();

    // Drivers: the avatar on top, no gallery
    run("state.sub='drivers'");
    await run('render()');
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('d1'));
    await wait();
    say(
      'a Driver card has the avatar on top, the details (callsign, flag...), and no gallery',
      dh().includes('<h3 class="vctitle">Alex</h3>') &&
        dh().includes('base64,AAA') &&
        dh().includes('<dt>Callsign</dt><dd>ALX</dd>') &&
        dh().includes('fi-nl') &&
        dh().includes('<dt>Nickname</dt><dd>Speedy</dd>') &&
        !dh().includes('vcgal')
    );
    say('...and the avatar can be shown large', dh().includes('data-big="0"'));

    // the other pages with a list do not get a card
    run("state.tab='setup'; state.setupSub='racesetups'");
    await run('render()');
    say(
      'Race setups are not clickable (they have no card)',
      E('setupmgr').innerHTML.includes('Friday') &&
        !E('setupmgr').innerHTML.includes('data-view') &&
        !E('setupmgr').innerHTML.includes('clickable')
    );
    run("state.tab='database'");
    delete customDefs.slotcars;
    run('state.custom.slotcars = []');
    E('dlg').innerHTML = '';
  }
  run("state.tab='setup'");
  await run('render()');
  Object.assign(store.tracks[0], { picture: 'data:image/jpeg;base64,AAAA', pictureFrame: { zoom: 2, x: 1, y: 0 } });
  say(
    'race setups offer Table / Comparison rows while preserving the saved view identifiers',
    E('setupmgr').innerHTML.includes('id="vgrid"') &&
      E('setupmgr').innerHTML.includes('id="vlist"') &&
      E('setupmgr').innerHTML.includes('>Comparison rows</button>') &&
      E('setupmgr').innerHTML.includes('>Table</button>')
  );
  say(
    '1.69.0: the Race Setups page starts as cards (nothing is chosen yet), and there are no folders, no Open all and no Close all',
    E('setupmgr').innerHTML.includes('class="rscards"') &&
      !E('setupmgr').innerHTML.includes('<table') &&
      !E('setupmgr').innerHTML.includes('dbfolder') &&
      !E('setupmgr').innerHTML.includes('data-folderall')
  );
  {
    // (SlotForge Stage, WP1) the race setups of drag racing: the kinds as filters and cards, the words of a card, the form's kind picker and its words
    const keep = store.racesetups;
    store.racesetups = [
      { id: 'r1', name: 'Friday', sessionType: 'ladder', track: 't1', qualifySessions: 3, fieldSize: '8', layout: '', layout2: '' },
      { id: 'r2', name: 'Tuesday', sessionType: 'testTune', track: 't1' }
    ];
    await run('render()');
    await E('setupmgr').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } });
    await new Promise(r => setTimeout(r, 20));
    const sl = E('setupmgr').innerHTML;
    say(
      'race setup list is short: name, strip, session type',
      sl.includes('<th>Name</th>') &&
        sl.includes('<th>Strip</th>') &&
        sl.includes('<th>Session type</th>') &&
        sl.includes('Eliminations ladder') &&
        !sl.includes('Laps / time')
    );
    await E('setupmgr').onclick({ target: { closest: () => ({ id: 'vgrid', dataset: {} }) } });
    await new Promise(r => setTimeout(r, 20));
    const sg = E('setupmgr').innerHTML;
    say(
      'race setup cards show the kind, the pills (event size, strip) and what Runs and Wins say, in words',
      sg.includes('<div class="rseye">Eliminations ladder</div>') &&
        sg.includes('<span class="rspill">Q×3 · Ladder 8</span>') &&
        sg.includes('Living room') &&
        sg.includes('<span class="k">Runs</span><span>3 qualifying sessions, then a heads-up ladder of a field of 8.</span>') &&
        sg.includes('<span class="k">Wins</span><span>The last racer standing: the winner of every pair goes on.</span>') &&
        sg.includes('<strong>Rule profile</strong><span>Standard rules</span>')
    );
    say(
      '...Start from a kind has a button for every drag kind, and the filters group them',
      ['testTune', 'qualifying', 'ladder', 'bracket', 'index', 'koth', 'match', 'proxy', 'program'].every(k =>
        sg.includes('data-rskind="' + k + '"')
      ) &&
        ['all', 'practice', 'events', 'h2h'].every(k => sg.includes('data-rsf="' + k + '"')) &&
        !/data-rskind="(race|heats|solo|shootout)"/.test(sg)
    );
    await E('setupmgr').onclick({ target: { closest: () => ({ dataset: { rsf: 'practice' } }) } });
    await new Promise(r => setTimeout(r, 20));
    say(
      '...a filter shows only its kinds (Practice: Test & Tune and qualifying)',
      E('setupmgr').innerHTML.includes('Tuesday') && !E('setupmgr').innerHTML.includes('Friday')
    );
    await E('setupmgr').onclick({ target: { closest: () => ({ dataset: { rsf: 'all' } }) } });
    await new Promise(r => setTimeout(r, 20));
    await E('setupmgr').onclick({ target: { closest: () => ({ dataset: { rskind: 'match' } }) } });
    await new Promise(r => setTimeout(r, 20));
    const m = E('dlg').innerHTML;
    say(
      'Start from a kind opens a new race setup with that kind chosen: nine kind cards, the strip, best of, the rule profile; no lap settings',
      m.includes('New race setup') &&
        /<option value="match" selected>/.test(m) &&
        ['testTune', 'qualifying', 'ladder', 'bracket', 'index', 'koth', 'match', 'proxy', 'program'].every(k =>
          m.includes('data-kind="' + k + '"')
        ) &&
        m.includes('id="f-track"') &&
        m.includes('id="f-bestOf"') &&
        m.includes('id="f-ruleProfile"') &&
        m.includes('data-check="programSteps"') &&
        !m.includes('id="f-laps"') &&
        !m.includes('id="f-heats"') &&
        !m.includes('id="f-penaltySystem"')
    );
    run("openForm('racesetups', null)");
    say('...a new race setup without a kind starts as Test & Tune', /<option value="testTune" selected>/.test(E('dlg').innerHTML));
    store.racesetups = keep;
    await run('render()');
    await E('setupmgr').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } });
    await new Promise(r => setTimeout(r, 20));
    say('...and back to the list', E('setupmgr').innerHTML.includes('<table'));
  }
  // ---- the Track form: the same groups ----
  /** a kind of record as state.schema holds it (schema.ts), as the form tests below read it: its name, its fields, its groups and (for a sheet) its rail */
  interface FormSchemaEntry extends SF.SchemaKindDef {
    label: string;
    fields: SF.SchemaFieldDef[];
    groups: SF.SchemaGroupDef[];
  }
  /** the page's esc (the HTML escape), read from the sandbox */
  type FormEsc = (s: string) => string;
  /** a group of a form as the tests design it: [group id, title, note, open (1 or 0), its fields] */
  type FormDesignGroup = [id: string, title: string, note: string, open: number, fields: string[]];
  /** a stand-in for a group of the open form (the page sets its ontoggle) */
  interface FormFakeGroup {
    dataset: { fg: string };
    open: boolean;
    hidden?: boolean;
    ontoggle?: () => void;
  }
  /** a choice of a <select> as the extra-field tests read it from the HTML: its value, whether it is selected, its text */
  interface FormOption {
    v: string;
    sel: boolean;
    t: string;
  }
  {
    const sch = run<FormSchemaEntry>('state.schema.tracks');
    say(
      'the fields are grouped as designed: Basics (scale, distance, lanes), Beams (the roles and a place per beam), Staging and shutdown, Picture and notes',
      sch.fields.map(f => f.group + ':' + f.key).join() ===
        'basics:name,basics:scale,basics:timedFt,basics:customFt,basics:lanes,beams:beamRoles,beams:posPrestage,beams:posStart,beams:posGuard,beams:posS60,beams:posS330,beams:posS660,beams:posS1000,beams:posTrapIn,beams:posFinish,room:stagingMm,room:shutdownMm,room:carLengthMm,extras:surface,extras:prep,extras:picture,extras:notes'
    );
    say(
      'the parts of a strip have their titles in order (The strip, Beams, Staging and shutdown, Picture and notes); the name is with the basics',
      sch.fields.length === 22 &&
        sch.fields.every(f => sch.groups.some(g => g.id === f.group)) &&
        sch.rail!.map(r => r.title).join('|') === 'The strip|Beams|Staging and shutdown|Picture and notes' &&
        sch.groups.map(g => g.title).join('|') === 'Basics|Beams|Staging and shutdown|Picture and notes'
    );
    store.tracks.forEach(t => delete t.length); // (a strip has no track length)
    run("openForm('racesetups', null)");
    say('the Race Setup form opens with its first sections open', run('Array.from(formOpen.racesetups).join()') === 'race,event,rules');
  }
  // ---- the Driver, Slot car, Fuel system and Penalty system forms: the same groups ----
  {
    const parts = (h: string) => h.split(/<details class="fgroup(?: rssec)?"/).slice(1),
      openState = (h: string) =>
        parts(h)
          .map(x => (/^ data-fg="\w+"( open)?>/.exec(x)![1] ? 1 : 0))
          .join('');
    const openF = (e: string, item: unknown) => run(`openForm('${e}', ${item ? JSON.stringify(item) : 'null'})`);
    // the groups of a form as designed: [group id, title, note, open, [fields]]
    const DESIGN: Record<string, FormDesignGroup[]> = {
      drivers: [
        [
          'basics',
          'Basics',
          'Name, nickname and the three-letter callsign',
          1,
          ['name', 'nickname', 'callsign', 'color', 'retired', 'raceClass']
        ],
        ['personal', 'Personal details', 'Date of birth and country flag', 1, ['dateOfBirth', 'flag']],
        ['avatar', 'Avatar', 'The picture on racer cards and timing screens', 1, ['avatar']]
      ], // (2.4.0, Driver Sheet: a sheet shows every section)
      slotcars: [
        [
          'basics',
          'Basics',
          'Brand, manufacturer, model and scale',
          1,
          ['raceClass', 'brand', 'manufacturer', 'model', 'number', 'colour', 'availability', 'scale']
        ],
        [
          'technical',
          'Technical details',
          'Motor, tyres, gearing and weight',
          1,
          ['motor', 'tyres', 'tyreCompound', 'damageFactor', 'failureFactor', 'gearing', 'weight']
        ],
        ['drag', 'Dial-in and tyres', 'Default dial-in, class index and tyre sets', 1, ['dialIn', 'classIndex', 'tyreSystem', 'tyreSets']],
        ['pictures', 'Pictures', 'The main picture, and more pictures of the chassis and parts', 0, ['picture', 'extraPictures']],
        [
          'stats',
          'Statistics',
          'The service interval, the services done, and the passes counted for it',
          0,
          ['serviceInterval', 'lapsDriven', 'lapsSinceService', 'serviceDate', 'servicesDone']
        ]
      ]
    };
    for (const e of Object.keys(DESIGN)) {
      const D = DESIGN[e],
        sch = run<FormSchemaEntry>('state.schema.' + e),
        name = sch.label + ' form',
        rail = Array.isArray(sch.rail); // (1.73.0: the Penalty and Damage systems have a rail: the sections of the window of a race setup, with no Open all and Close all)
      run('delete formOpen.' + e);
      openF(e, null);
      const f = E('dlg').innerHTML,
        ps = parts(f),
        all = ([] as string[]).concat(...D.map(g => g[4]));
      if (rail && sch.rail!.some(r => r.groups.length > 1)) {
        // (2.4.0: a section with more than one group, as Wear and Pit stops and sets of a tyre wear system)
        const secs = sch.rail!.map(r => r.id),
          grp = ([] as string[]).concat(...sch.rail!.map(r => r.groups));
        say(
          `the ${name} has its groups in its sections, every group once: ${sch.rail!.map(r => r.id + ' (' + r.groups.join(', ') + ')').join(', ')}`,
          ps.map(x => /data-fg="(\w+)"/.exec(x)![1]).join() === secs.join() &&
            grp.length === D.length &&
            D.every(g => grp.includes(g[0])) &&
            sch
              .rail!.filter(r => r.groups.length > 1)
              .every(r => r.groups.every(g => ps[secs.indexOf(r.id)].includes('<section class="rssub" data-fg="' + g + '">')))
        );
        say(
          `the ${name}: every field is in the group designed for it, once`,
          sch.fields.map(x => x.group + ':' + x.key).join() ===
            ([] as string[]).concat(...D.map(g => g[4].map(k => g[0] + ':' + k))).join() && sch.fields.length === all.length
        );
        say(
          `the ${name}: the groups have the titles and notes as designed, and the sections theirs`,
          sch.groups.map(g => g.title + '|' + g.note).join('\n') === D.map(g => g[1] + '|' + g[2]).join('\n') &&
            sch.rail!.every(
              r => f.includes('<strong>' + run<FormEsc>('esc')(r.title) + '</strong>') && f.includes(run<FormEsc>('esc')(r.ask))
            )
        );
        say(
          `the ${name}: the sections open to begin with are ${sch
            .rail!.filter(r => r.open)
            .map(r => r.id)
            .join(', ')}`,
          openState(f) === sch.rail!.map(r => (r.open ? 1 : 0)).join('')
        );
        run('delete formOpen.' + e);
        E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
        continue;
      }
      say(
        `the ${name} has its fields in groups, in this order: ${(rail ? sch.rail!.map(r => r.id) : D.map(g => g[0])).join(', ')}`,
        ps.map(x => /data-fg="(\w+)"/.exec(x)![1]).join() === (rail ? sch.rail!.map(r => r.id) : D.map(g => g[0])).join() &&
          sch.groups.length === D.length &&
          (!rail || D.every(g => sch.rail!.some(r => r.id === g[0])))
      );
      say(
        `the ${name}: every field is in the group designed for it, once, and nowhere else`,
        sch.fields.map(x => x.group + ':' + x.key).join() ===
          ([] as string[]).concat(...D.map(g => g[4].map(k => g[0] + ':' + k))).join() &&
          sch.fields.length === all.length &&
          all.every(k => {
            if (rail && k === 'name')
              return (
                (f.match(/id="f-name"/g) || []).length === 1 &&
                f.indexOf('id="f-name"') < f.indexOf('class="rsbody"') &&
                !ps.some(x => x.includes('id="f-name"'))
              );
            /* (the name is in the header of a form with a rail) */ const own = ps.filter(
              x => x.includes('data-key="' + k + '"') || x.includes('id="f-' + k + '"')
            );
            return (
              own.length === 1 &&
              /data-fg="(\w+)"/.exec(own[0])![1] === D.find(g => g[4].includes(k))![0] &&
              (f.match(new RegExp('id="f-' + k + '"', 'g')) || []).length <= 1
            );
          })
      );
      say(
        `the ${name}: the headers have the titles and notes as designed`,
        sch.groups.map(g => g.title + '|' + g.note).join('\n') === D.map(g => g[1] + '|' + g[2]).join('\n') &&
          (rail
            ? sch.rail!.every(
                r => f.includes('<strong>' + run<FormEsc>('esc')(r.title) + '</strong>') && f.includes(run<FormEsc>('esc')(r.ask))
              )
            : D.every(g => f.includes('<strong>' + g[1] + '</strong>') && f.includes(g[2])))
      );
      say(
        `the ${name}: what is open to begin with is ${D.map(g => (g[3] ? 'open' : 'closed')).join(', ')}`,
        openState(f) === (rail ? sch.rail!.map(r => D.find(g => g[0] === r.id)![3]) : D.map(g => g[3])).join('')
      );
      say(
        rail
          ? `the ${name}: has the frame of a race setup (the header, the rail, the sentence), and Save and Cancel are outside the sections`
          : `the ${name}: Open all / Close all come first, and Save and Cancel are outside the groups`,
        rail
          ? f.includes('class="rsform') &&
              f.includes('class="rsrail"') &&
              f.includes('id="rssay"') &&
              !f.includes('data-fgall') &&
              f.indexOf('type="submit"') > f.lastIndexOf('</details>') &&
              f.includes('id="cancel"')
          : f.indexOf('data-fgall') < f.indexOf('<details class="fgroup"') &&
              f.includes('class="formgrid grouped"') &&
              f.indexOf('type="submit"') > f.lastIndexOf('</details>') &&
              f.includes('id="cancel"')
      );
      // the memory of the open groups is its own for each kind of form
      const mine: FormFakeGroup[] = D.map(g => ({ dataset: { fg: g[0] }, open: !!g[3], hidden: false }));
      E('dlg').querySelectorAll = (sel: string) => (sel === '.fgroup' ? mine : []);
      run('delete formOpen.' + e);
      openF(e, null);
      mine[mine.length - 1].open = true;
      mine[mine.length - 1].ontoggle!();
      openF(e, null);
      say(
        `the ${name}: the group you opened stays open the next time`,
        openState(E('dlg').innerHTML) === D.map((g, i) => (g[3] || i === D.length - 1 ? 1 : 0)).join('')
      );
      run('delete formOpen.' + e);
      E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
    }
    run('delete formOpen.drivers; delete formOpen.slotcars');
    {
      const mine: FormFakeGroup[] = [
        { dataset: { fg: 'basics' }, open: true },
        { dataset: { fg: 'personal' }, open: true },
        { dataset: { fg: 'avatar' }, open: false }
      ];
      E('dlg').querySelectorAll = (sel: string) => (sel === '.fgroup' ? mine : []);
      openF('drivers', null);
      mine[2].open = true;
      mine[2].ontoggle!();
      E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
      openF('slotcars', null);
      say(
        'what is open in one kind of form is not copied to another (opening the Avatar group does not change the slot car form)',
        openState(E('dlg').innerHTML) === '11100' &&
          run('Array.from(formOpen.drivers).join()') === 'basics,personal,avatar' &&
          run('Array.from(formOpen.slotcars).join()') === 'basics,technical,drag'
      );
    }
    // the driver form: the avatar (a picture with its frame) sits in its group
    run('delete formOpen.drivers');
    openF('drivers', { id: 'd1', name: 'Ann', nickname: 'A', callsign: 'ANN', flag: 'nl', avatar: 'data:image/png;base64,AAAA' });
    {
      const ps = parts(E('dlg').innerHTML),
        av = ps.find(x => /data-fg="avatar"/.test(x))!;
      say(
        'the driver form: the avatar and its framing are in the Avatar group, the callsign and the flag in theirs',
        av.includes('id="f-avatar"') &&
          av.includes('data-frame="avatar"') &&
          !av.includes('id="f-name"') &&
          ps[0].includes('id="f-callsign"') &&
          ps[1].includes('id="f-flag"') &&
          ps[1].includes('id="f-dateOfBirth"')
      );
    }
    // the slot car form: pictures and the gallery in Pictures, the laps driven (counted by the app, and typed when you want) in Statistics
    run('delete formOpen.slotcars');
    openF('slotcars', null);
    {
      const ps = parts(E('dlg').innerHTML),
        pic = ps.find(x => /data-fg="pictures"/.test(x))!,
        st = ps.find(x => /data-fg="stats"/.test(x))!;
      say(
        'the slot car form: the main picture and the gallery are in Pictures',
        pic.includes('id="f-picture"') && pic.includes('id="gal-box"') && !st.includes('id="f-picture"')
      );
      say(
        '...and the laps driven are in Statistics, and can be typed (1.51.0)',
        /id="f-lapsDriven"/.test(st) && !/id="f-lapsDriven"[^>]*disabled/.test(st)
      );
    }
    say(
      'the system kinds of the removed systems are not in the schema',
      ['fuelrules', 'damagesystems', 'weathersystems', 'tyrewearsystems', 'penaltysystems', 'safetycarsystems', 'pushsavesystems'].every(
        k => run('state.schema.' + k) === undefined
      )
    );
    say(
      'the driver and slot car tables list every field in the order of the form (as before the groups)',
      run('state.schema.drivers.fields.map(f=>f.key).join()') ===
        'name,nickname,callsign,color,retired,raceClass,dateOfBirth,flag,avatar' &&
        run('state.schema.slotcars.fields.map(f=>f.key).join()') ===
          'raceClass,brand,manufacturer,model,number,colour,availability,scale,motor,tyres,tyreCompound,damageFactor,failureFactor,gearing,weight,dialIn,classIndex,tyreSystem,tyreSets,picture,extraPictures,serviceInterval,lapsDriven,lapsSinceService,serviceDate,servicesDone'
    );
    // saving reads the fields in closed groups too (the saved items are taken out of the store again afterwards)
    const keepStore: Record<string, SF.RecordBase[]> = {};
    ['drivers', 'slotcars'].forEach(e => {
      keepStore[e] = store[e];
      store[e] = (store[e] || []).slice();
    });
    E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
    run('delete formOpen.drivers');
    openF('drivers', null);
    {
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-name', 'Closed Ann');
      setv('f-nickname', 'Ann');
      setv('f-callsign', 'ann');
      setv('f-dateOfBirth', '1990-05-01');
      setv('f-flag', 'nl');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'drivers');
      say(
        'the driver form: saved with the settings of every group (the callsign still in capitals)',
        saved &&
          saved[2].name === 'Closed Ann' &&
          saved[2].nickname === 'Ann' &&
          saved[2].callsign === 'ANN' &&
          saved[2].dateOfBirth === '1990-05-01' &&
          saved[2].flag === 'nl'
      );
    }
    run('delete formOpen.slotcars');
    openF('slotcars', null);
    {
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-brand', 'NSR');
      setv('f-manufacturer', 'Ford');
      setv('f-model', 'GT40');
      setv('f-scale', '1:32');
      setv('f-motor', 'King 21k');
      setv('f-tyres', 'Urethane');
      setv('f-gearing', '9/27');
      setv('f-weight', '80 g');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'slotcars');
      say(
        'the slot car form: saved with the settings of every group (and the laps driven start at 0)',
        saved &&
          saved[2].brand === 'NSR' &&
          saved[2].model === 'GT40' &&
          saved[2].motor === 'King 21k' &&
          saved[2].weight === '80 g' &&
          saved[2].lapsDriven === 0
      );
    }
    ['drivers', 'slotcars', 'fuelrules', 'penaltysystems'].forEach(e => {
      run('delete formOpen.' + e);
      if (keepStore[e] === undefined) delete store[e];
      else store[e] = keepStore[e];
    });
  }
  // ---------- extra fields: the group of the form they are shown in (0.75.0) ----------
  {
    const parts = (h: string) => h.split(/<details class="fgroup(?: rssec)?"/).slice(1),
      partOf = (h: string, g: string) => parts(h).find(x => x.startsWith(' data-fg="' + g + '"'))!;
    const extras: Record<string, Partial<SF.CustomFieldDef>[]> = {
      slotcars: [
        { id: 'x1', label: 'Chassis notes', type: 'text', options: [], group: 'technical' },
        { id: 'x2', label: 'Owner', type: 'text', options: [], group: '' },
        { id: 'x3', label: 'Old one', type: 'text', options: [] },
        { id: 'x4', label: 'Lost one', type: 'text', options: [], group: 'gone' }
      ],
      drivers: [],
      zzy: [{ id: 'z1', label: 'Foo', type: 'text', options: [] }]
    };
    const prev = { cf: api.customFields, add: api.addCustomField, set: api.setCustomFieldGroup, rm: api.removeCustomField };
    const log: any[] = []; // any: test log (an add or a group call: the field, or the id and the group, by its kind; the tests read it as that kind)
    let failNext = false;
    api.customFields = async (e: string) => JSON.parse(JSON.stringify(extras[e] || []));
    api.addCustomField = async (e: string, f: Partial<SF.CustomFieldDef>) => {
      log.push(['add', e, f]);
      const row = { id: 'n' + log.length, ...f };
      (extras[e] = extras[e] || []).push(row);
      return row;
    };
    api.setCustomFieldGroup = async (e: string, id: string, g: string) => {
      if (failNext) throw new Error('disk full');
      log.push(['group', e, id, g]);
      const f = extras[e].find(x => x.id === id)!;
      f.group = g;
      return f;
    };
    api.removeCustomField = async (e: string, id: string) => {
      extras[e] = extras[e].filter(x => x.id !== id);
    };
    const options = (h: string, sel: string): FormOption[] | null => {
      const m = new RegExp(sel + '[^>]*>(.*?)</select>', 's').exec(h);
      return m
        ? [...m[1].matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map(o => ({ v: o[1], sel: !!o[2], t: o[3] }))
        : null;
    };
    const wait = () => new Promise(r => setTimeout(r, 20));
    const clickAdd = async () => E('dlg').onclick({ target: { closest: () => ({ id: 'xadd', dataset: {} }) } });
    const form = async (e: string) => {
      run('delete formOpen.' + e);
      await run("openExtra('" + e + "')");
      run("openForm('" + e + "', null)");
      return E('dlg').innerHTML;
    };

    // the dialog: a choice for the new field, and one for every field there is
    await run("openExtra('slotcars')");
    let dlgHtml = E('dlg').innerHTML;
    const nw = options(dlgHtml, '<select id="xg"');
    say(
      'the Extra fields dialog asks for the group of a new field: the groups of the form in the order of the form, then More',
      nw &&
        nw.map(o => o.t).join() === 'Basics,Technical details,Dial-in and tyres,Pictures,Statistics,More' &&
        nw.map(o => o.v).join() === 'basics,technical,drag,pictures,stats,' &&
        dlgHtml.includes('for="xg">Group in the form')
    );
    say(
      '...and More is the one that is chosen to begin with, and only More',
      nw!
        .filter(o => o.sel)
        .map(o => o.t)
        .join() === 'More'
    );
    const own = (id: string) => options(dlgHtml, '<select data-grp="' + id + '"');
    say(
      'every extra field in the list shows its group (the one it has)',
      own('x1')!
        .filter(o => o.sel)
        .map(o => o.v)
        .join() === 'technical' &&
        own('x2')!
          .filter(o => o.sel)
          .map(o => o.v)
          .join() === '' &&
        own('x1')!
          .map(o => o.t)
          .join() === 'Basics,Technical details,Dial-in and tyres,Pictures,Statistics,More'
    );
    say(
      '...a field without a group, and a field whose group is not on the form (any more), show More',
      own('x3')!
        .filter(o => o.sel)
        .map(o => o.t)
        .join() === 'More' &&
        own('x4')!
          .filter(o => o.sel)
          .map(o => o.t)
          .join() === 'More'
    );
    say(
      '...the choices have a name for a screen reader, and the list still has the Delete buttons',
      dlgHtml.includes('aria-label="Group of Chassis notes"') && (dlgHtml.match(/data-rm="/g) || []).length === 4
    );

    // where the fields appear in the form
    let f = await form('slotcars'),
      tech = partOf(f, 'technical'),
      more = partOf(f, '_more');
    say(
      'an extra field is shown in the group it was given: in Technical details, after the fields of that group',
      tech.includes('data-key="x1"') && tech.indexOf('data-key="weight"') < tech.indexOf('data-key="x1"') && !more.includes('data-key="x1"')
    );
    say(
      '...the others are in More: with no group, with no group any more, and a field that is in More',
      ['x2', 'x3', 'x4'].every(k => more.includes('data-key="' + k + '"') && !tech.includes('data-key="' + k + '"')) &&
        parts(f).length === 6 &&
        parts(f)[5].startsWith(' data-fg="_more"')
    );
    say(
      '...and no other group has an extra field',
      ['basics', 'pictures', 'stats'].every(g => !/data-key="x\d"/.test(partOf(f, g)))
    );
    say(
      'Technical details stays open and More stays closed (the extra field did not change that)',
      /^ data-fg="technical" open>/.test(tech) && !/^ data-fg="_more" open>/.test(more)
    );

    // adding
    E('xl').value = 'Gearbox';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = 'technical';
    await run("openExtra('slotcars')");
    E('xl').value = 'Gearbox';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = 'technical';
    await clickAdd();
    await wait();
    say(
      'adding a field gives the chosen group to the database',
      log.length === 1 &&
        log[0][0] === 'add' &&
        log[0][1] === 'slotcars' &&
        log[0][2].label === 'Gearbox' &&
        log[0][2].group === 'technical' &&
        log[0][2].type === 'text'
    );
    say(
      '...and the list shows it with that group',
      options(E('dlg').innerHTML, '<select data-grp="n1"')!
        .filter(o => o.sel)
        .map(o => o.v)
        .join() === 'technical'
    );
    f = await form('slotcars');
    say('...and the form has it in that group', partOf(f, 'technical').includes('data-key="n1"'));
    await run("openExtra('slotcars')");
    E('xl').value = 'Misc';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = '';
    await clickAdd();
    await wait();
    say('a field left on More is added to More (an empty group)', log[1][2].label === 'Misc' && log[1][2].group === '');
    f = await form('slotcars');
    say(
      '...and the form has it in More',
      partOf(f, '_more').includes('data-key="n2"') && !partOf(f, 'technical').includes('data-key="n2"')
    );
    await run("openExtra('slotcars')");
    E('xl').value = 'Choice';
    E('xt').value = 'list';
    E('xo').value = 'a, b';
    E('xg').value = 'pictures';
    await clickAdd();
    await wait();
    say(
      'a pick-list keeps its options with the group',
      log[2][2].type === 'list' && log[2][2].options.join() === 'a,b' && log[2][2].group === 'pictures'
    );
    await run("openExtra('slotcars')");
    E('xl').value = '';
    E('xg').value = 'technical';
    const nlog = log.length;
    await clickAdd();
    await wait();
    say(
      'a field without a name is still refused, and nothing is added',
      E('err').textContent === 'Please enter a name for the field.' && log.length === nlog
    );
    await run("openExtra('drivers')");
    const dopts = options(E('dlg').innerHTML, '<select id="xg"');
    say(
      'another kind of item shows its own groups (Basics, Personal details, Avatar, More for drivers)',
      dopts!.map(o => o.t).join() === 'Basics,Personal details,Avatar,More'
    );
    await run("openExtra('tracks')");
    say(
      '...and tracks theirs',
      options(E('dlg').innerHTML, '<select id="xg"')!
        .map(o => o.t)
        .join() === 'Basics,Beams,Staging and shutdown,Picture and notes,More'
    );

    // changing the group of a field that is there
    await run("openExtra('slotcars')");
    const sel = { id: '', dataset: { grp: 'x2' }, value: 'pictures' };
    const nl = log.length;
    await E('dlg').onchange({ target: sel });
    say(
      'choosing another group for a field saves it right away',
      log.length === nl + 1 && log[nl][0] === 'group' && log[nl][1] === 'slotcars' && log[nl][2] === 'x2' && log[nl][3] === 'pictures'
    );
    f = await form('slotcars');
    say(
      '...and the form has the field in its new group (and not in More any more)',
      partOf(f, 'pictures').includes('data-key="x2"') &&
        !partOf(f, '_more').includes('data-key="x2"') &&
        partOf(f, 'pictures').indexOf('data-key="extraPictures"') < partOf(f, 'pictures').indexOf('data-key="x2"')
    );
    await run("openExtra('slotcars')");
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'x2' }, value: '' } });
    f = await form('slotcars');
    say(
      '...and back to More',
      log[log.length - 1][3] === '' && partOf(f, '_more').includes('data-key="x2"') && !partOf(f, 'pictures').includes('data-key="x2"')
    );
    await run("openExtra('slotcars')");
    const m0 = log.length;
    E('xow').hidden = true;
    await E('dlg').onchange({ target: { id: 'xt', dataset: {}, value: 'list' } });
    say('choosing the type Pick-list shows the options box, and does not touch the groups', log.length === m0 && E('xow').hidden === false);
    await E('dlg').onchange({ target: { id: 'xt', dataset: {}, value: 'text' } });
    say('...and another type hides it again', E('xow').hidden === true && log.length === m0);
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'nope' }, value: 'basics' } });
    say('a choice for a field that is not in the list is ignored', log.length === m0);
    // a group that could not be saved is not kept
    await run("openExtra('slotcars')");
    failNext = true;
    const bad = { id: '', dataset: { grp: 'x1' }, value: 'basics' };
    await E('dlg').onchange({ target: bad });
    failNext = false;
    say(
      'if the group cannot be saved, the choice goes back and says why',
      bad.value === 'technical' &&
        E('err').textContent.includes('disk full') &&
        run("state.custom.slotcars.find(x=>x.id==='x1').group") === 'technical'
    );
    f = await form('slotcars');
    say('...and the form still has the field where it was', partOf(f, 'technical').includes('data-key="x1"'));
    // ... and it goes back to the group the field had when you last changed it in this dialog (not the one it had when the dialog opened)
    await run("openExtra('slotcars')");
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'x2' }, value: 'pictures' } });
    failNext = true;
    const bad2 = { id: '', dataset: { grp: 'x2' }, value: 'stats' };
    await E('dlg').onchange({ target: bad2 });
    failNext = false;
    say(
      '...and after a change that worked, a change that fails goes back to that one',
      bad2.value === 'pictures' && log[log.length - 1][3] === 'pictures'
    );
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'x2' }, value: '' } });
    // values of the extra fields are saved from every group
    {
      const keep = store.slotcars;
      store.slotcars = [];
      run('delete formOpen.slotcars');
      await run("openExtra('slotcars')");
      run("openForm('slotcars', null)");
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-brand', 'NSR');
      setv('f-model', 'GT40');
      setv('f-x1', 'Sheet steel');
      setv('f-x2', 'Dutch');
      setv('f-n1', '5-speed');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'slotcars');
      say(
        'the values of extra fields are saved whatever group they are in',
        saved && saved[2].custom.x1 === 'Sheet steel' && saved[2].custom.x2 === 'Dutch' && saved[2].custom.n1 === '5-speed'
      );
      store.slotcars = keep;
    }
    // a kind of item without groups: no choice
    run("state.schema.zzy={label:'Zed',plural:'Zeds',title:['name'],fields:[{key:'name',label:'Name',type:'text'}]}");
    await run("openExtra('zzy')");
    dlgHtml = E('dlg').innerHTML;
    say(
      'a kind of item whose form has no groups has no group choice',
      !dlgHtml.includes('id="xg"') && !dlgHtml.includes('data-grp=') && dlgHtml.includes('Foo') && dlgHtml.includes('data-rm="z1"')
    );
    E('xl').value = 'Bar';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = 'technical';
    const zl = log.length;
    await clickAdd();
    await wait();
    say('...and a field added there has no group', log.length === zl + 1 && log[zl][2].group === '');
    run('delete state.schema.zzy');
    run('delete formOpen.slotcars');
    Object.assign(api, { customFields: prev.cf, addCustomField: prev.add, setCustomFieldGroup: prev.set, removeCustomField: prev.rm });
    if (prev.add === undefined) delete api.addCustomField;
    if (prev.set === undefined) delete api.setCustomFieldGroup;
    if (prev.rm === undefined) delete api.removeCustomField;
    run('state.custom.slotcars=[]; state.custom.drivers=[]; state.custom.tracks=[]');
  }
  run("state.settings={theme:'dark'}");
  // picture framing in a form
  run(
    `openForm('slotcars', ${JSON.stringify({ id: 'c1', brand: 'NSR', model: 'GT40', picture: 'data:image/jpeg;base64,AAAA', pictureFrame: { zoom: 2, x: 1, y: 0 } })})`
  );
  say(
    'the form frames the picture with the saved position',
    E('dlg').innerHTML.includes('data-frame="picture"') &&
      E('dlg').innerHTML.includes('translate(50%, 0%) scale(2)') &&
      E('dlg').innerHTML.includes('class="framezoom"')
  );
  document.getElementById('f-brand').value = 'NSR';
  const callsBefore = calls.length;
  await E('frm').onsubmit({ preventDefault() {} });
  const savedCar = calls.slice(callsBefore).find(c => c[0] === 'update' && c[1] === 'slotcars');
  say(
    'the framing is saved with the item',
    savedCar && savedCar[3].pictureFrame && savedCar[3].pictureFrame.zoom === 2 && savedCar[3].pictureFrame.x === 1
  );
  // the frame editor itself: zoom slider, dragging, reset
  let stored = { zoom: 1, x: 0, y: 0 };
  const fimg: { style: Record<string, string> } = { style: {} },
    fzoom: { value: string | number; oninput?: () => void } = { value: '1' },
    freset: { onclick?: () => void } = {},
    fpic: {
      getBoundingClientRect: () => { width: number; height: number };
      onpointerdown?: (ev: { clientX: number; clientY: number; preventDefault(): void }) => void;
    } = { getBoundingClientRect: () => ({ width: 200, height: 150 }) };
  const fbox = {
    dataset: { frame: 'picture' },
    querySelector: (q: string) =>
      q === '.framebox' ? fpic : q === '.framebox img' ? fimg : q === '.framezoom' ? fzoom : q === '.framereset' ? freset : null
  };
  ctx.__root = { querySelectorAll: () => [fbox] };
  ctx.__get = () => stored;
  ctx.__set = (_k: unknown, f: typeof stored) => {
    stored = f;
  };
  run('attachFrames(__root, __get, __set)');
  fzoom.value = '2';
  fzoom.oninput!();
  say('zoom slider zooms and the preview follows', stored.zoom === 2 && fimg.style.transform.includes('scale(2)'));
  fpic.onpointerdown!({ clientX: 100, clientY: 50, preventDefault() {} });
  (listeners.pointermove || []).forEach(f => f({ clientX: 120, clientY: 50 }));
  say('dragging the preview moves the picture', Math.abs(stored.x - 0.2) < 1e-9 && stored.y === 0);
  (listeners.pointerup || []).forEach(f => f());
  say('releasing stops the drag', (listeners.pointermove || []).length === 0);
  freset.onclick!();
  say('reset centres and unzooms', stored.zoom === 1 && stored.x === 0 && (fzoom.value as string | number) === 1);
  // Avatar widget settings
  await openEditor();
  run("editorAdd('avatar')");
  say(
    'Avatar widget settings offer picture position and zoom',
    E('side').innerHTML.includes('data-frame="frame"') && E('side').innerHTML.includes('class="framezoom"')
  );
  run('state.editing.draft.widgets.pop(); state.editing.sel=[]');
  run("state.settings.dbView='grid'; state.tab='database'; state.sub='tracks'");
  await run('render()');
  say('the saved choice applies to every list that has pictures', E('subview').innerHTML.includes('class="cards"'));

  // ---- 1.0.0: View settings of Tracks, Drivers and Slotcars ----
  {
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run('state.settings'), ...p };
    };
    const keep = { tracks: store.tracks, drivers: store.drivers, slotcars: store.slotcars };
    Object.assign(store, {
      tracks: [{ id: 't1', name: 'Living room', lanes: 2, scale: '1:32', surface: 'Wood', length: 12, notes: 'Fast' }],
      drivers: [{ id: 'd1', name: 'Alex', nickname: 'Al', callsign: 'ALX', flag: 'NL', dateOfBirth: '1980-01-01' }],
      slotcars: [
        {
          id: 'c1',
          brand: 'NSR',
          manufacturer: 'NSR',
          model: 'GT40',
          scale: '1:32',
          motor: 'King',
          tyres: 'Urethane',
          gearing: '9/27',
          lapsDriven: 3
        }
      ]
    });
    run("state.settings.viewSettings=undefined; viewBars.clear(); state.settings.dbView='list'; state.tab='database'; state.sub='tracks'");
    await run('render()');
    const sv = E('subview'),
      th = (h: string) => (h.match(/<tr>.*?<\/tr>/s) || [''])[0].match(/<th>(.*?)<\/th>/g)?.map(x => x.replace(/<\/?th>/g, '')) || [];
    let h = sv.innerHTML;
    say(
      'Tracks: View settings sits after Extra fields and before the List / Grid choice',
      /id="extra">Extra fields…<\/button><button class="btn ghost vsbtn" type="button" data-viewbar="mgr:tracks"[^>]*>View settings<\/button><span class="seg"/.test(
        h
      )
    );
    say(
      '...the list shows every field to start, as it always did',
      th(h).join() === run<string>('state.schema.tracks.fields.map(f => f.label).join()') + ',' && th(h).includes('Beams on each lane')
    );
    const click = (el: SF.ScreenTestElement, attrs: Record<string, string>) =>
      el.onclick({ target: { closest: (sel: string) => (sel === 'button' ? { dataset: attrs } : null) } });
    await click(sv, { viewbar: 'mgr:tracks' });
    h = sv.innerHTML;
    say(
      'the button opens a bar with a check box for every column of the list, all checked',
      h.includes('class="viewbar"') &&
        h.includes('<legend>Columns in the strip list</legend>') &&
        h.includes('data-vs="tracks/list" data-key="surface" checked') &&
        h.includes('data-vs="tracks/list" data-key="notes" checked') &&
        h.includes('turn columns'.replace('turn', 'Turn'))
    );
    const tick = (vs: string, key: string, on: boolean) => sv.onchange({ target: { dataset: { vs, key }, checked: on } });
    await tick('tracks/list', 'timedFt', false);
    await tick('tracks/list', 'picture', false);
    await tick('tracks/list', 'beamRoles', false);
    say(
      'columns can be turned off: they leave the list and stay in the form',
      !th(sv.innerHTML).includes('Timed distance') &&
        !th(sv.innerHTML).includes('Picture') &&
        th(sv.innerHTML).includes('Notes') &&
        th(sv.innerHTML).length === th(h).length - 3
    );
    say(
      '...and the choice is kept for the List view of Tracks',
      JSON.stringify(run('state.settings.viewSettings')) === '{"tracks":{"list":{"timedFt":false,"picture":false,"beamRoles":false}}}'
    );
    // the grid has its own rows
    await click(sv, {}); // (a click on nothing that is a button we know)
    run("state.settings.dbView='grid'");
    await run('render()');
    h = sv.innerHTML;
    say(
      'the Grid view has View settings of its own: the rows of the cards are scale, distance, lanes and surface to start',
      h.includes('class="cards"') &&
        h.includes('<legend>Rows on the strip cards</legend>') &&
        h.includes('data-vs="tracks/grid" data-key="lanes" checked') &&
        h.includes('data-vs="tracks/grid" data-key="surface" checked') &&
        h.includes('data-vs="tracks/grid" data-key="notes">') &&
        !h.includes('data-key="name"') &&
        !h.includes('data-key="picture"') &&
        h.includes('Lanes') &&
        h.includes('Wood') &&
        !h.includes('<span class="muted">Notes')
    );
    await tick('tracks/grid', 'notes', true);
    await tick('tracks/grid', 'scale', false);
    h = sv.innerHTML;
    say(
      '...rows can be turned on and off',
      h.includes('<span class="muted">Notes</span> Fast') &&
        !h.includes('<span class="muted">Scale</span>') &&
        h.includes('Wood') &&
        JSON.stringify(run('state.settings.viewSettings.tracks.grid')) === '{"notes":true,"scale":false}'
    );
    say(
      '...and the List choices are not touched',
      JSON.stringify(run('state.settings.viewSettings.tracks.list')) === '{"timedFt":false,"picture":false,"beamRoles":false}'
    );
    await tick('tracks/grid', 'lanes', false);
    await tick('tracks/grid', 'surface', false);
    await tick('tracks/grid', 'timedFt', false);
    await tick('tracks/grid', 'notes', false);
    say(
      'the last row of a card cannot be turned off',
      /data-vs="tracks\/grid" data-key="\w+" checked disabled/.test(sv.innerHTML) &&
        (sv.innerHTML.match(/data-vs="tracks\/grid" data-key="\w+" checked/g) || []).length === 1
    );
    await click(sv, { vsreset: 'mgr:tracks' });
    h = sv.innerHTML;
    say(
      'Back to the standard view resets the view that is on screen only (the Grid), not the List',
      JSON.stringify(run('state.settings.viewSettings.tracks.grid')) === '{}' &&
        JSON.stringify(run('state.settings.viewSettings.tracks.list')) !== '{}' &&
        h.includes('data-vs="tracks/grid" data-key="surface" checked')
    );
    // drivers and slotcars
    run("state.sub='drivers'");
    await run('render()');
    await click(sv, { viewbar: 'mgr:drivers' });
    h = sv.innerHTML;
    say(
      'Drivers has it too: the card has nickname, callsign and flag to start (Date of birth can be turned on)',
      h.includes('<legend>Rows on the racer cards</legend>') &&
        h.includes('data-vs="drivers/grid" data-key="callsign" checked') &&
        h.includes('data-vs="drivers/grid" data-key="dateOfBirth">') &&
        h.includes('ALX') &&
        !h.includes('1980')
    );
    await tick('drivers/grid', 'dateOfBirth', true);
    say('...and the date of birth then shows on the card', sv.innerHTML.includes('Date of birth</span> 1980-01-01'));
    run("state.sub='slotcars'");
    await run('render()');
    await click(sv, { viewbar: 'mgr:slotcars' });
    h = sv.innerHTML;
    say(
      'Slotcars has it too: scale, motor, tyres and passes to start; gearing and weight can be turned on; the pictures and the name are not rows',
      h.includes('<legend>Rows on the car cards</legend>') &&
        h.includes('data-vs="slotcars/grid" data-key="lapsDriven" checked') &&
        h.includes('data-vs="slotcars/grid" data-key="gearing">') &&
        !h.includes('data-vs="slotcars/grid" data-key="brand"') &&
        !h.includes('data-key="extraPictures"') &&
        !h.includes('data-key="picture"')
    );
    run("state.settings.dbView='list'");
    await run('render()');
    h = sv.innerHTML;
    say(
      '...the list of Slotcars has every field to start, with the pictures',
      h.includes('<legend>Columns in the car list</legend>') &&
        h.includes('data-vs="slotcars/list" data-key="extraPictures" checked') &&
        h.includes('data-vs="slotcars/list" data-key="brand" checked')
    );
    run("state.sub='results'");
    await run('render()');
    say('the Record Book has no View settings of the list that was before it', !E('subview').innerHTML.includes('data-viewbar="mgr:'));
    run("state.sub='drivers'");
    await run('render()');
    say('...and a list page that comes after it has its own again', typeof sv.onclick === 'function');
    // the other lists have none
    run("state.sub='tracks'");
    run("state.tab='setup'");
    await run('render()');
    say(
      'the Race Setup list has no View settings (only Tracks, Drivers and Slotcars were asked for)',
      !E('setupmgr').innerHTML.includes('View settings')
    );
    run("state.tab='database'; state.sub='tracks'; state.settings.viewSettings=undefined; viewBars.clear()");
    Object.assign(store, keep);
    api.setSettings = keepSet;
  }
  {
    // (SlotForge Stage) the race setup form: each drag kind shows its own settings
    const F = run<DSchemaField[]>('state.schema.racesetups.fields'),
      isShown = run<DIsShown>('isShown');
    const shown = (type: string) => F.filter(f => isShown(f, (k: string) => ({ sessionType: type })[k])).map(f => f.key);
    say(
      'every kind asks for the strip, the rule profile and the screens; the event settings only where they belong',
      ['testTune', 'ladder', 'match', 'proxy', 'program'].every(k =>
        ['track', 'ruleProfile', 'layout', 'audioSet'].every(x => shown(k).includes(x))
      ) &&
        shown('ladder').includes('qualifySessions') &&
        shown('ladder').includes('fieldSize') &&
        !shown('ladder').includes('bestOf') &&
        shown('match').includes('bestOf') &&
        !shown('match').includes('qualifySessions') &&
        shown('bracket').includes('dialsBy') &&
        shown('proxy').includes('proxyRuns') &&
        shown('program').includes('programSteps') &&
        !shown('testTune').includes('qualifySessions')
    );
  }
  {
    // starting a race from the Home tab needs drivers and cars (the Time Token Session, which did not, is gone)
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments')
    };
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 2 }];
    run("state.settings.assignments = {}; state.tab = 'home'");
    store.racesetups = [{ id: 'k2', name: 'Friday', sessionType: 'match', track: 't1' }];
    run("state.settings.lastSetupId = 'k2'");
    await run('render()');
    say(
      'a match race needs a racer and a car in both lanes: Home says it is not ready, and what each lane misses',
      (E('view').innerHTML.match(/<h3>Choose a racer<\/h3>/g) || []).length === 2 &&
        /Not ready · <em>\d+ to fix<\/em>/.test(E('view').innerHTML)
    );
    Object.assign(store, { racesetups: keep.racesetups, tracks: keep.tracks });
    run(`state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}`);
  }
  // ---- batch E: fuel in the race setup and the Fuel widget settings ----
  run("state.sub='tracks'; state.tab='setup'; state.setupSub='setups'");
  await run('render()');
  run("state.refs.fuelrules=[{id:'fr1',name:'Std'}]; openForm('racesetups', null)");
  say(
    'the setup form has no fuel settings or Fuel rules choice (and no pit hold: SlotForge Stage)',
    !E('dlg').innerHTML.includes('id="f-pitHold"') &&
      !E('dlg').innerHTML.includes('id="f-fuelRules"') &&
      !E('dlg').innerHTML.includes('id="f-fuelTank"')
  );
  run("state.setupSub='setups'");
  run("document.getElementById('dlg').close && 0");
  await run('render()');
  say('Race Setup has no Fuel Systems sub-tab any more', !E('setuptabs').innerHTML.includes('Fuel Systems'));
  await openEditor();
  say('the Fuel widget is gone', !run("Widgets.def('fuel')"));
  // ---- batch F: text styling, layout note, car widgets in the editor ----
  await openEditor();
  run("editorAdd('name')");
  const sp = E('side').innerHTML;
  say(
    'side panel: the font of the value can be italic (off to begin with), and there is no title space setting left',
    sp.includes('id="s-vital"') && !sp.includes('id="s-tspace"') && !/id="s-vital" checked/.test(sp)
  );
  E('side').onchange({ target: { id: 's-tbold', checked: true, dataset: {} } });
  E('side').onchange({ target: { id: 's-vbold', checked: false, dataset: {} } });
  E('side').onchange({ target: { id: 's-vital', checked: true, dataset: {} } });
  say(
    'the settings are stored on the widget',
    run('(w => w.titleBold === true && w.valueBold === false && w.valueItalic === true)(state.editing.sel[0])')
  );
  const cv = E('canvas').innerHTML;
  say(
    'the editor shows them: title in bold, value italic and normal weight',
    !cv.includes('tspace') && cv.includes('font-weight:700') && cv.includes('font-style:italic') && cv.includes('font-weight:400')
  );
  run("editorAdd('carpicture')");
  say(
    'slotcar picture widget has picture position settings with a car of the database as the preview',
    E('side').innerHTML.includes('data-frame="frame"') && E('side').innerHTML.includes('class="framebox"')
  );
  {
    const hh = () => E('side').innerHTML,
      sl = () => run<SF.Widget>('state.editing.sel[0]');
    say(
      '1.30.1: ...and a Mirror tick box (off to begin with), before the position and zoom',
      /id="o-carMirror" type="checkbox" data-opt="carMirror"(?! checked)/.test(hh()) &&
        hh().includes('Mirror the picture (flip it left to right)') &&
        hh().indexOf('data-opt="carMirror"') < hh().indexOf('data-frame="frame"')
    );
    E('side').oninput({ target: { id: 'o-carMirror', type: 'checkbox', checked: true, dataset: { opt: 'carMirror' } } });
    E('side').innerHTML = run('sideHtml()');
    say(
      '...ticking it stores it in the widget (and shows it ticked)',
      sl().opt.carMirror === true && /id="o-carMirror" type="checkbox" data-opt="carMirror" checked/.test(hh())
    );
    E('side').oninput({ target: { id: 'o-carMirror', type: 'checkbox', checked: false, dataset: { opt: 'carMirror' } } });
    E('side').innerHTML = run('sideHtml()');
    say('...and unticking it again', !sl().opt.carMirror && !/data-opt="carMirror" checked/.test(hh()));
  }
  // 1.8.0: the team widgets choose the team they show
  run("state.editing.teams = [{ id: 'T1', name: 'Red Bulls', picture: 'data:image/png;base64,AA' }, { id: 'T2', name: 'Blue <Moons>' }]");
  run("editorAdd('teamname')");
  E('side').innerHTML = run('sideHtml()');
  {
    const sd = E('side').innerHTML;
    say(
      'Team Name widget: a choice of the team to show (the team of the lane, or one of the teams of the database; a name is written safely)',
      run('state.editing.sel[0].type') === 'teamname' &&
        sd.includes('data-opt="team"') &&
        sd.includes('<option value="">The team of the lane</option>') &&
        sd.includes('<option value="T1">Red Bulls</option>') &&
        sd.includes('Blue &lt;Moons&gt;') &&
        sd.includes('Choose a team from the database to always show that team')
    );
    E('side').oninput({ target: { dataset: { opt: 'team' }, type: 'select-one', value: 'T2' } });
    say(
      '...the choice is stored on the widget, and shows as selected',
      run('state.editing.sel[0].opt.team') === 'T2' &&
        ((E('side').innerHTML = run('sideHtml()')), E('side').innerHTML.includes('<option value="T2" selected>'))
    );
    run("editorAdd('teampicture')");
    E('side').innerHTML = run('sideHtml()');
    say(
      'Team Picture widget: the same choice, and the picture position and zoom with a team preview',
      E('side').innerHTML.includes('data-opt="team"') &&
        E('side').innerHTML.includes('data-frame="frame"') &&
        E('side').innerHTML.includes('class="framezoom"') &&
        E('side').innerHTML.includes('data:image/png;base64,AA')
    );
    run("state.editing.teams = [{ id: 'T2', name: 'Blue' }]");
    E('side').innerHTML = run('sideHtml()');
    say(
      '...without a team that has a picture the preview says so (a team, not a driver)',
      E('side').innerHTML.includes('Add a team with a picture to see a preview')
    );
    say(
      'the palette lists the Team widgets in the folder Team (the team name and picture; the swap widgets went with the Endurance Race)',
      run('Widgets.REGISTRY.filter(d => d.group === "Team").map(d => d.type).join()') === 'teamname,teampicture' &&
        !run('Widgets.REGISTRY.some(d => d.group === "Team and Swaps")')
    );
    run('state.editing.draft.widgets.splice(-2); state.editing.sel = []');
  }
  run("editorAdd('carname')");
  say('slotcar name widget can be added', run('state.editing.sel[0].type') === 'carname');
  run(
    "state.editing.customWidgets=[{id:'cw1',name:'Best lap line',type:'textlane',text:'{name}: {best}',w:320,h:70,textSize:44,valueBold:false,valueItalic:true}]"
  );
  run('renderEditor()');
  await new Promise(r => setTimeout(r, 20));
  say(
    'saved widgets are listed in the Custom folder of the Layout Editor',
    run<string>('view.innerHTML').includes('data-pal="Custom"') && run<string>('view.innerHTML').includes('data-addcw="cw1"')
  );
  run("editorAddCustom('cw1')");
  say(
    'adding a saved widget puts a copy with its text, size and look in the layout',
    run(
      "(g=>g.type==='textlane'&&g.opt.text==='{name}: {best}'&&g.w===320&&g.textSize===44&&g.valueItalic===true&&g.valueBold===false&&g.title==='Best lap line'&&g.showTitle===false)(state.editing.sel[0])"
    )
  );
  say(
    'the Layout Editor list no longer offers the old custom text widgets',
    run<string>('view.innerHTML').includes('data-add="drboard"') &&
      !run<string>('view.innerHTML').includes('data-add="textlane"') &&
      !run<string>('view.innerHTML').includes('data-add="textrace"')
  );
  run("editorAdd('textlane')");
  say(
    'a custom text widget (as made by the Widget Builder) has a text setting with its default, and starts without a title',
    run('state.editing.sel[0].type') === 'textlane' &&
      E('side').innerHTML.includes('data-opt="text"') &&
      E('side').innerHTML.includes(run<string>('Widgets.TEXT_LANE_DEFAULT')) &&
      run('state.editing.sel[0].showTitle') === false
  );
  say('the palette has a Slotcar group', E('canvas') && true && run("Widgets.REGISTRY.some(x => x.group === 'Slotcar')"));
  E('e-note').oninput({ target: { value: 'For the 4 lane track' } });
  say('layout note is kept in the draft', run('state.editing.draft.note') === 'For the 4 lane track');
  const addCallsN = calls.length;
  await run('editorSave()');
  const savedLayout = calls.slice(addCallsN).find(c => c[0] === 'add' && c[1] === 'layouts');
  say('...and saved with the layout', savedLayout && savedLayout[2].note === 'For the 4 lane track');
  run("state.editing=null; state.tab='custom'; state.customSub='layouts'");
  await run('render()');
  say(
    'layout list (2.4.0: cards) shows the note on the card of the layout (the ready-made ones have one too, and are marked Built in)',
    E('setupbox').innerHTML.includes('class="card lcard"') &&
      E('setupbox').innerHTML.includes('For the 4 lane track') &&
      E('setupbox').innerHTML.includes(run<string>('DragLayouts.LIST[1].note')) &&
      E('setupbox').innerHTML.includes('<span class="ltag">Built in</span>')
  );
  // ---- batch G: track length calculator and car picture gallery ----
  // (SlotForge Stage: a strip has no track length, so the length calculator and the track form in feet are gone)
  const click = (dataset: Record<string, string>) => E('dlg').onclick({ target: { closest: () => ({ dataset }) } });
  const carItem = {
    id: 'cx',
    brand: 'NSR',
    manufacturer: 'Ford',
    model: 'GT40',
    picture: 'data:main',
    pictureFrame: { zoom: 2, x: 1, y: 0 },
    extraPictures: ['data:a', 'data:b', 'data:c']
  };
  store.slotcars.push(JSON.parse(JSON.stringify(carItem)));
  run(`openForm('slotcars', ${JSON.stringify(carItem)})`);
  say(
    'car form: main picture plus a gallery of more pictures',
    E('dlg').innerHTML.includes('Main picture') &&
      E('dlg').innerHTML.includes('id="f-extraPictures"') &&
      E('dlg').innerHTML.includes('multiple')
  );
  say(
    '...the gallery lists the extra pictures with Make main / Remove',
    ['data:a', 'data:b', 'data:c'].every(x => E('gal-box').innerHTML.includes(x)) &&
      E('gal-box').innerHTML.includes('data-galmain="0"') &&
      E('gal-box').innerHTML.includes('data-galdel="2"')
  );
  click({ galview: '1' });
  say('clicking a thumbnail shows it larger', E('gal-box').innerHTML.includes('class="galbig" src="data:b"'));
  click({ galdel: '2' });
  click({ galmain: '0' });
  document.getElementById('f-brand').value = 'NSR';
  const n0 = calls.length;
  await E('frm').onsubmit({ preventDefault() {} });
  const upC = calls.slice(n0).find(c => c[0] === 'update' && c[1] === 'slotcars' && c[2] === 'cx');
  say(
    'making a picture the main one swaps it with the old main picture',
    upC &&
      upC[3].picture === 'data:a' &&
      JSON.stringify(upC[3].extraPictures) === '["data:main","data:b"]' &&
      upC[3].pictureFrame.zoom === 1
  );
  run("resizeImage = async () => 'data:new'");
  run(`openForm('slotcars', ${JSON.stringify({ id: 'cy', brand: 'X', picture: '', extraPictures: [] })})`);
  await E('dlg').onchange({
    target: { dataset: { gallery: '1' }, files: Array.from({ length: 15 }, () => ({})), value: 'x', id: 'f-extraPictures', type: 'file' }
  });
  say('at most 12 extra pictures are kept', (E('gal-box').innerHTML.match(/data-galdel=/g) || []).length === 12);
  click({ galmain: '0' });
  say(
    'with no main picture yet, a gallery picture simply becomes the main one',
    (E('gal-box').innerHTML.match(/data-galdel=/g) || []).length === 11
  );
  run("document.getElementById('dlg').close()");

  Object.assign(store, {
    slotcars: [{ id: 'cx', brand: 'NSR', manufacturer: 'Ford', model: 'GT40', picture: 'data:main', extraPictures: ['data:a', 'data:b'] }]
  });
  run("state.settings.dbView='grid'; state.tab='database'; state.sub='slotcars'");
  await run('render()');
  say('grid card says how many more pictures a car has', E('subview').innerHTML.includes('+2 more pictures'));
  run("state.settings.dbView='list'");
  await run('render()');
  say('list shows the number of extra pictures', E('subview').innerHTML.includes('2 more'));
  Object.assign(store, { tracks: [{ id: 't9', name: 'Big', lanes: 2 }] }); // (the tests below run with this strip in the database)
  // ---- App Settings > Timing Hardware ----
  run("state.tab='settings'; state.settingsSub='hardware'; state.hwSub='trackmate'");
  await run('render()');
  run("renderHardwareSettings(document.getElementById('hwbox'))"); // (the page draws it in a box of its own, which this page without a screen does not find)
  say(
    'Timing Hardware sub-tab: find buttons, speed, connect, send, copy/save/clear and the log',
    [
      'hw-serial',
      'hw-hid',
      'hw-baud',
      'hw-init',
      'hw-lanes',
      'hw-hide',
      'hw-conn',
      'hw-send',
      'hw-copy',
      'hw-save',
      'hw-clear',
      'hw-log'
    ].every(i => E('hwbox').innerHTML.includes('id="' + i + '"')) && E('hwbox').innerHTML.includes('No device chosen')
  );
  say(
    'Timing Hardware is a page of App Settings; an old SlotForge Mega, Nano or Uno page opens the Stage board, and an unknown one the Overview',
    E('settingstabs').innerHTML.includes('Timing Hardware')
  );
  for (const [from, to] of [
    ['mega', 'stage'],
    ['nano', 'stage'],
    ['zzz', 'overview'],
    ['trackmate', 'trackmate']
  ]) {
    run(`state.hwSub = '${from}'`);
    await run('render()');
    say(`...${from} opens ${to}`, run('state.hwSub') === to);
  }
  run("renderHardwareSettings(document.getElementById('hwbox'))");
  say(
    'remember/auto-connect is on by default and setup values are shown',
    E('hwbox').innerHTML.includes('id="hw-auto" checked') && E('hwbox').innerHTML.includes('id="hw-lanes" min="1" max="8" value="2"')
  );
  const nH = calls.length;
  await E('hw-nc').onchange({ target: { value: '0' } });
  await E('hw-deb').onchange({ target: { value: '3' } });
  await E('hw-auto').onchange({ target: { checked: false } });
  say(
    'the power relay type can be chosen (2.4.0: a two-choice switch on Track power)',
    E('hwbox').innerHTML.includes('data-tmx-relay="1"')
  );
  say(
    'each sensor has a lane choice',
    E('hwbox').innerHTML.includes('data-sensor="0"') && E('hwbox').innerHTML.includes('data-sensor="1"')
  );
  {
    const h = E('hwbox').innerHTML,
      has = (i: number) => h.includes('data-sensor="' + i + '"') && h.includes('id="hw-led-' + i + '"');
    say(
      'all eight sensors (A to H) are listed, each with a check light',
      [0, 1, 2, 3, 4, 5, 6, 7].every(has) && h.includes('Sensor 8 · H') && h.includes('Sensor 1 · A')
    );
    say(
      'with Lanes at 2 only the first two are in use: the other six are dimmed and cannot be changed',
      (h.match(/class="tm-sensor"/g) || []).length === 2 &&
        (h.match(/class="tm-sensor off"/g) || []).length === 6 &&
        (h.match(/data-sensor="\d" aria-label="Lane of sensor \d" disabled/g) || []).length === 6 &&
        h.includes('Switched off: Lanes above is 2')
    );
    say(
      '...the two in use can swap between the two lanes, not more',
      /data-sensor="0"[^>]*><option value="0" selected>Lane 1<\/option><option value="1">Lane 2<\/option><\/select>/.test(h)
    );
    say(
      'eight sensor lights and the Track Call light start off',
      (h.match(/class="led"/g) || []).length === 9 && h.includes('id="hw-led-call"') && !h.includes('class="led on"')
    );
  }
  // the check lights: green while a sensor sends letters
  {
    const rec: Record<number, boolean[]> = {},
      label: Record<number, string> = {};
    for (let i = 0; i < 8; i++) {
      const el = E('hw-led-' + i);
      rec[i] = [];
      el.classList = { toggle: (_c: string, v: boolean) => rec[i].push(v), add() {}, remove() {} };
      el.setAttribute = (k: string, v: string) => {
        if (k === 'aria-label') label[i] = v;
      };
    }
    // A fake clock and timer queue stand in for real time, so the one-second hold never depends on how busy the computer is.
    run(`globalThis.__real = { performance, setTimeout, clearTimeout }; globalThis.__T = { now: 100000, q: [], id: 0 };
      performance = { now: () => __T.now };
      setTimeout = (f, ms) => { const id = ++__T.id; __T.q.push({ id, at: __T.now + (ms || 0), f }); return id; };
      clearTimeout = id => { __T.q = __T.q.filter(e => e.id !== id); };
      globalThis.__adv = ms => { const end = __T.now + ms; for (;;) { const due = __T.q.filter(e => e.at <= end).sort((a, b) => a.at - b.at)[0]; if (!due) break; __T.q = __T.q.filter(e => e !== due); __T.now = Math.max(__T.now, due.at); due.f(); } __T.now = end; };
      hw.lit = Array(8).fill(null); hw.ledTimers = [];`);
    try {
      run('tmReceive(Uint8Array.of(66))'); // B = sensor 2
      say(
        'a letter from a sensor turns its own light green (B is sensor 2) and no other',
        rec[1].at(-1) === true && [0, 2, 3, 4, 5, 6, 7].every(i => !rec[i].includes(true)) && label[1] === 'Sensor 2: triggered'
      );
      run('tmReceive(Uint8Array.of(65, 72, 67, 68, 69, 70, 71))');
      say('A to H light sensors 1 to 8', [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === true) && label[7] === 'Sensor 8: triggered');
      run('__adv(950)');
      say(
        'the lights are still on just before the second is over',
        [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === true)
      );
      run('__adv(150)');
      say(
        'a light goes out about a second after its last letter',
        [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === false) && label[0] === 'Sensor 1: not triggered'
      );
      run('tmReceive(Uint8Array.of(67)); __adv(700); tmReceive(Uint8Array.of(67)); __adv(700)');
      say('a car that stays over a sensor keeps its light on (every new letter starts the second again)', rec[2].at(-1) === true);
      run('__adv(450)');
      say('...and it goes out after the car has gone', rec[2].at(-1) === false);
      const seen = [0, 1, 2, 3, 4, 5, 6, 7].map(i => rec[i].length);
      run('tmReceive(Uint8Array.of(87, 49, 50, 13)); __adv(2000)');
      say(
        'the Trackcall button and time messages do not light lane sensors',
        [0, 1, 2, 3, 4, 5, 6, 7].every(i => !rec[i].slice(seen[i]).includes(true)) &&
          [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === false)
      );
    } finally {
      run(
        'performance = __real.performance; setTimeout = __real.setTimeout; clearTimeout = __real.clearTimeout; hw.lit = Array(8).fill(null); hw.ledTimers = []'
      );
    }
  }
  {
    // Lanes at 8: all sensors in use
    run("state.settings.tmLanes=8; renderHardwareSettings(document.getElementById('hwbox'))");
    const h = E('hwbox').innerHTML;
    say(
      'with Lanes at 8 no sensor is dimmed and each can take any of the eight lanes',
      (h.match(/class="tm-sensor"/g) || []).length === 8 &&
        !h.includes('tm-sensor off') &&
        !/data-sensor="\d" aria-label="Lane of sensor \d" disabled/.test(h) &&
        /data-sensor="7"[^>]*>(<option value="\d"( selected)?>Lane \d<\/option>){8}<\/select>/.test(h)
    );
    run('state.settings.tmLanes=2');
  }
  {
    // changing Lanes while connected tells the Trackmate at once
    run(
      "globalThis.__sent=[]; hw.open=true; hw.kind='serial'; hw.writer={write:async b=>{ globalThis.__sent.push(Array.from(b).map(c=>String.fromCharCode(c)).join('').replace(/\\s+$/,'')); }}"
    );
    await withMerge(async () => {
      await E('hw-lanes').onchange({ target: { value: '8' } });
    });
    say(
      'changing Lanes while connected sends the new setup (A8) to the Trackmate',
      run<string[]>('globalThis.__sent').includes('A8') && run('state.settings.tmLanes') === 8
    );
    say('...and shows all eight sensors in use', !E('hwbox').innerHTML.includes('tm-sensor off'));
    run('globalThis.__sent=[]; hw.open=false; state.settings.tmLanes=2');
    await withMerge(async () => {
      await E('hw-lanes').onchange({ target: { value: '4' } });
    });
    say(
      'when no Trackmate is connected, changing Lanes only saves it',
      run<string[]>('globalThis.__sent').length === 0 && run('state.settings.tmLanes') === 4
    );
    run("state.settings.tmLanes=2; hw.kind=''; hw.writer=null; renderHardwareSettings(document.getElementById('hwbox'))");
  }
  const nM = calls.length;
  await E('hwbox').onchange({ target: { dataset: { sensor: '0' }, value: '1' } });
  say(
    'choosing lane 2 for sensor 1 swaps the two sensors and saves it',
    calls.slice(nM).some(c => c[0] === 'settings' && c[1].tmLaneMap && c[1].tmLaneMap.slice(0, 2).join() === '1,0')
  );
  say(
    'sensor type, debounce and auto-connect are saved as settings',
    calls.slice(nH).some(c => c[0] === 'settings' && c[1].tmNC === false) &&
      calls.slice(nH).some(c => c[0] === 'settings' && c[1].tmDeb === 3) &&
      calls.slice(nH).some(c => c[0] === 'settings' && c[1].tmAuto === false)
  );
  say('...and Connect waits until a device is chosen', E('hwbox').innerHTML.includes('id="hw-conn" disabled'));
  // ---- 1.38.1: a window that cannot start shows why (the Live Race window used to stay white) ----
  {
    const appSrc = require('fs').readFileSync(require('path').join(__dirname, '../renderer/app.js'), 'utf8');
    say(
      '1.38.1: the start of the window is guarded: a failure goes to bootFailed before releasing startup feedback',
      /\}\)\(\)\.catch\(bootFailed\)\.finally\(\(\)=>\{if\(api\.startupReady&&location\.hash!=='#live'\)api\.startupReady\(\);\}\);$/.test(
        require('./source.cjs').flat(appSrc)
      ) && /function bootFailed\(e\)/.test(appSrc)
    );
    appConsole.expected = true;
    const seen0 = appConsole.seen; // (the failure is reported to the console, which is the point)
    run("bootFailed(new Error('The schema could not be read'))");
    say(
      '...which shows the message and a Try again button in place of an empty page',
      E('view').innerHTML.includes('This window could not be opened') &&
        E('view').innerHTML.includes('The schema could not be read') &&
        E('view').innerHTML.includes('id="bootagain"') &&
        run('view.hidden') === false
    );
    run('bootFailed(undefined)');
    say(
      '...and does not fall over on an error without a message',
      E('view').innerHTML.includes('This window could not be opened') && appConsole.seen === seen0 + 2
    );
    appConsole.expected = false;
    run("state.tab = 'settings'");
    await run('render()');
  }
  // ---- App Settings > Network access ----
  run("state.tab='settings'; state.settingsSub='general'");
  await run('render()');
  say(
    'App Settings has Display and units, App Theme and Network (2.4.0, Settings Hub: General is opened as Display and units); the page keeps the name and header but not the theme or the network settings',
    run('state.settingsSub') === 'display' &&
      E('settingstabs').innerHTML.includes('Display and units') &&
      E('settingstabs').innerHTML.includes('App Theme') &&
      E('settingstabs').innerHTML.includes('Network') &&
      E('settingsbox').innerHTML.includes('id="appname"') &&
      !E('settingsbox').innerHTML.includes('id="theme"') &&
      !E('settingsbox').innerHTML.includes('id="net-on"')
  );
  // ---- App Settings > Help ----
  {
    const tabs = E('settingstabs').innerHTML;
    say(
      'App Settings has a Help sub-tab, last after Import and Export',
      tabs.includes('data-id="help"') &&
        tabs.indexOf('Import and Export') < tabs.indexOf('>Help<') &&
        tabs.indexOf('data-id="help"') > tabs.indexOf('data-id="transfer"')
    );
    run("state.settingsSub='help'");
    await run('render()');
    const box = E('settingsbox').innerHTML;
    say(
      'Help opens the searchable first-race guide',
      box.includes('Your first race, step by step') && box.includes('class="help-steps"') && box.includes('data-help-search')
    );
    say(
      'all existing topics are available in the side rail',
      run<{ id: string }[]>('Help.folders()').every(f => box.includes('data-help-topic="' + f.id + '"'))
    );
    say('Help does not contain settings controls from the other pages', !box.includes('id="appname"') && !box.includes('id="net-on"'));
    run("state.settingsSub='general'");
    await run('render()');
    say(
      'General is made of folders (open at first), and has the name, header and logo settings in them (2.4.0: Database storage moved to Backups and storage)',
      ['display', 'names', 'header', 'logo', 'pictures', 'performance', 'updates'].every(f =>
        E('settingsbox').innerHTML.includes('data-folder="general:' + f + '"')
      ) &&
        !E('settingsbox').innerHTML.includes('data-folder="general:data"') &&
        E('settingsbox').innerHTML.includes('id="appname"') &&
        (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 7
    );
    E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '0' } }) } });
    await new Promise(r => setTimeout(r, 40));
    say(
      'Close all closes every folder of General, and they stay closed when the page is drawn again',
      !/<details class="dbfolder"[^>]* open/.test(E('settingsbox').innerHTML) &&
        (E('settingsbox').innerHTML.match(/<details class="dbfolder"/g) || []).length === 7 &&
        E('settingsbox').innerHTML.includes('id="appname"')
    );
    E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '1' } }) } });
    await new Promise(r => setTimeout(r, 40));
    say('Open all opens them again', (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 7);
    {
      const wait = () => new Promise(r => setTimeout(r, 40)),
        ui = () => E('settingsbox').innerHTML.split('id="uiscale"')[1] || '';
      say(
        'General has a Display folder first, with the Interface size: six sizes, the standard one chosen',
        E('settingsbox').innerHTML.indexOf('data-folder="general:display"') <
          E('settingsbox').innerHTML.indexOf('data-folder="general:names"') &&
          E('settingsbox').innerHTML.includes('id="uiscale"') &&
          (
            ui()
              .split('</select>')[0]
              .match(/<option /g) || []
          ).length === 6 &&
          /<option value="100" selected>100% \(standard\)/.test(ui())
      );
      say(
        '...the folder says the size beside its title',
        /<summary><strong>Display<\/strong> <span class="muted">interface size 100%/.test(E('settingsbox').innerHTML)
      );
      say('...the app asked for the standard size (no zoom) when it started', zooms.length >= 1 && zooms[0] === 1);
      const nz = zooms.length,
        nc = calls.length;
      await E('uiscale').onchange({ target: { value: '150' } });
      await wait();
      say(
        '...choosing 150% saves it, zooms the window by 1.5 and shows it chosen',
        run('state.settings.uiScale') === 150 &&
          calls.slice(nc).some(c => c[1].uiScale === 150) &&
          zooms.slice(nz).pop() === 1.5 &&
          /<option value="150" selected>/.test(ui()) &&
          /interface size 150%/.test(E('settingsbox').innerHTML)
      );
      await E('uiscale').onchange({ target: { value: '200' } });
      await wait();
      say('...the largest size is a zoom of 2', run('state.settings.uiScale') === 200 && zooms[zooms.length - 1] === 2);
      await E('uiscale').onchange({ target: { value: '137' } });
      await wait();
      say(
        '...a size that does not exist becomes the standard, and the window is back to normal',
        run('state.settings.uiScale') === 100 && zooms[zooms.length - 1] === 1 && /<option value="100" selected>/.test(ui())
      );
      {
        const dp = () => E('settingsbox').innerHTML.split('id="depthlevel"')[1] || '';
        say(
          '1.46.0: the Display folder has the Depth too: four levels, the standard Soft lift chosen, and the page got it when the app started (--depth 0.35)',
          E('settingsbox').innerHTML.includes('id="depthlevel"') &&
            (
              dp()
                .split('</select>')[0]
                .match(/<option /g) || []
            ).length === 4 &&
            /<option value="35" selected>Soft lift \(standard\)/.test(dp()) &&
            document.documentElement.style.props['--depth'] === '0.35'
        );
        const nd = calls.length;
        await E('depthlevel').onchange({ target: { value: '75' } });
        await wait();
        say(
          '...choosing Thick card saves it and puts 0.75 on the page',
          run('state.settings.depth') === 75 &&
            calls.slice(nd).some(c => c[1].depth === 75) &&
            document.documentElement.style.props['--depth'] === '0.75' &&
            /<option value="75" selected>/.test(dp())
        );
        await E('depthlevel').onchange({ target: { value: '0' } });
        await wait();
        say(
          '...Flat is a real choice (0), not the standard',
          run('state.settings.depth') === 0 &&
            document.documentElement.style.props['--depth'] === '0' &&
            /<option value="0" selected>Flat/.test(dp())
        );
        await E('depthlevel').onchange({ target: { value: '44' } });
        await wait();
        say(
          '...a level that does not exist becomes the standard',
          run('state.settings.depth') === 35 &&
            document.documentElement.style.props['--depth'] === '0.35' &&
            /<option value="35" selected>/.test(dp())
        );
      }
      say(
        '1.22.0: the Display folder also has the speed unit, mph to start, and says it beside its title',
        E('settingsbox').innerHTML.includes('id="speedunit"') &&
          /<option value="mph" selected>/.test(E('settingsbox').innerHTML.split('id="speedunit"')[1]) &&
          /<option value="mph" selected>Miles per hour \(mph\)<\/option>/.test(E('settingsbox').innerHTML) &&
          /speeds in mph/.test(E('settingsbox').innerHTML)
      );
      {
        const nc2 = calls.length;
        await E('speedunit').onchange({ target: { value: 'kmh' } });
        await wait();
        say(
          '...choosing km/h saves it, shows it chosen and in the folder note',
          run('state.settings.speedUnit') === 'kmh' &&
            calls.slice(nc2).some(c => c[1].speedUnit === 'kmh') &&
            /<option value="kmh" selected>/.test(E('settingsbox').innerHTML.split('id="speedunit"')[1]) &&
            /speeds in km\/h/.test(E('settingsbox').innerHTML)
        );
        await E('speedunit').onchange({ target: { value: 'furlongs' } });
        await wait();
        say(
          '...a unit that does not exist becomes mph',
          run('state.settings.speedUnit') === 'mph' && /speeds in mph/.test(E('settingsbox').innerHTML)
        );
      }
      say(
        '1.27.0: the Display folder also has the distance unit, metres and kilometres to start, with both choices, and says it beside its title; the speed unit no longer says anything about distances',
        E('settingsbox').innerHTML.includes('id="distunit"') &&
          /<option value="m" selected>Metres and kilometres \(m, km\)<\/option>/.test(
            E('settingsbox').innerHTML.split('id="distunit"')[1]
          ) &&
          /<option value="ft">Feet and miles \(ft, mi\)<\/option>/.test(E('settingsbox').innerHTML) &&
          /distances in metres and kilometres/.test(E('settingsbox').innerHTML) &&
          !E('settingsbox').innerHTML.includes('Distances stay in metres')
      );
      {
        const nc3 = calls.length;
        await E('distunit').onchange({ target: { value: 'ft' } });
        await wait();
        say(
          '...choosing feet and miles saves it, shows it chosen and in the folder note, and leaves the speed unit alone',
          run('state.settings.distanceUnit') === 'ft' &&
            calls.slice(nc3).some(c => c[1].distanceUnit === 'ft') &&
            !calls.slice(nc3).some(c => c[1].speedUnit !== undefined) &&
            /<option value="ft" selected>/.test(E('settingsbox').innerHTML.split('id="distunit"')[1]) &&
            /distances in feet and miles/.test(E('settingsbox').innerHTML)
        );
        await E('distunit').onchange({ target: { value: 'furlongs' } });
        await wait();
        say(
          '...a unit that does not exist becomes metres',
          run('state.settings.distanceUnit') === 'm' && /distances in metres and kilometres/.test(E('settingsbox').innerHTML)
        );
        run('delete state.settings.distanceUnit');
      }
    }
    say(
      'the folders have a note beside the title, the body has room around it, and the database file is not here (2.4.0: on Backups and storage)',
      /<summary><strong>Header picture<\/strong> <span class="muted">no picture<\/span>/.test(E('settingsbox').innerHTML) &&
        /<div class="fbody">/.test(E('settingsbox').innerHTML) &&
        !E('settingsbox').innerHTML.includes('Saved in:')
    );
    run("state.settingsSub='help'");
    await run('render()');
    say('going to General and back leaves the Help folders as they were (closed)', !/<details[^>]* open/.test(E('settingsbox').innerHTML));
  }
  run("state.settingsSub='network'");
  await run('render()');
  say(
    'Share the race (2.4.0: the old Network page opens it): switch (off by default) and port; the password is on the Race Director page',
    run('state.settingsSub') === 'sharing' &&
      E('settingsbox').innerHTML.includes('id="net-on"') &&
      !E('settingsbox').innerHTML.includes('id="net-on" type="checkbox" checked') &&
      E('settingsbox').innerHTML.includes('id="net-port"') &&
      !E('settingsbox').innerHTML.includes('id="net-pass"')
  );
  api.netStatus = async () => ({
    on: true,
    port: 8787,
    error: '',
    passwordSet: false,
    urls: [{ url: 'http://192.168.1.2:8787/', svg: '<svg id="theqr"></svg>' }]
  });
  let pdfHtml = '';
  api.exportPdf = async (h: string) => {
    pdfHtml = h;
    return { saved: true, path: 'C:\\qr.pdf' };
  };
  const nS = calls.length;
  await E('net-on').onchange({ target: { checked: true } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'switching it on saves the setting and shows the address with its QR code',
    calls.slice(nS).some(c => c[0] === 'settings' && c[1].netOn === true) &&
      E('net-info').innerHTML.includes('http://192.168.1.2:8787/') &&
      E('net-info').innerHTML.includes('theqr') &&
      E('net-info').innerHTML.includes('no password') === false &&
      E('net-info').innerHTML.includes('Race Director page is closed')
  );
  say('each address has a Save QR code as PDF button', E('net-info').innerHTML.includes('data-qrpdf="0"'));
  await E('net-info').onclick({ target: { closest: () => ({ dataset: { qrpdf: '0' } }) } });
  say(
    'the PDF page holds the QR code and the address',
    pdfHtml.includes('theqr') && pdfHtml.includes('http://192.168.1.2:8787/') && pdfHtml.includes('Scan this code')
  );
  await E('net-port').onchange({ target: { value: '9000' } });
  run("state.settingsSub='director'");
  await run('render()');
  say(
    '...the Race Director page has Phones and tablets with the password and Pair a phone (2.4.0, Settings Hub)',
    E('settingsbox').innerHTML.includes('data-settings-group="phones"') &&
      E('settingsbox').innerHTML.includes('id="net-pass"') &&
      E('settingsbox').innerHTML.includes('id="net-pairbtn"')
  );
  await E('net-pass').onchange({ target: { value: 'abc' } });
  run("state.settingsSub='sharing'");
  await run('render()');
  await new Promise(r => setTimeout(r, 20));
  say(
    'password and port are saved',
    calls.some(c => c[0] === 'settings' && c[1].netPassword === 'abc') && calls.some(c => c[0] === 'settings' && c[1].netPort === 9000)
  );
  const badPort: { value: string | number } = { value: '99999' };
  await E('net-port').onchange({ target: badPort });
  await new Promise(r => setTimeout(r, 20));
  say(
    'a port that does not exist falls back to 8787',
    calls.some(c => c[0] === 'settings' && c[1].netPort === 8787) && badPort.value === 8787
  );
  api.netStatus = async () => ({
    on: false,
    port: 0,
    error: 'Port 8787 is already in use. Choose another port.',
    passwordSet: true,
    urls: []
  });
  await E('net-on').onchange({ target: { checked: true } });
  await new Promise(r => setTimeout(r, 20));
  say('a problem such as a busy port is shown', E('net-info').innerHTML.includes('already in use'));
  delete api.netStatus;
  // ---- Customization > Image Settings ----
  run("state.editing=null; state.tab='custom'; state.customSub='images'");
  await run('render()');
  say(
    'Image Settings: empty list with a New button',
    E('setupbox').innerHTML.includes('id="newset"') && E('setupbox').innerHTML.includes('No picture set yet')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'newset', dataset: {} }) } });
  const FK = ['1', '2'];
  say(
    'a new set opens an editor: a name and an avatar per lane (the picture sets of flags, start lights and fuel went with their widgets)',
    E('setupbox').innerHTML.includes('id="is-name"') &&
      !E('setupbox').innerHTML.includes('id="is-kind"') &&
      (E('setupbox').innerHTML.match(/data-slot=/g) || []).length === FK.length &&
      ['Left lane', 'Right lane'].every(t => E('setupbox').innerHTML.includes('<b>' + t + '</b>'))
  );
  run("resizeImage = async () => 'data:pic'");
  await E('setupbox').onchange({ target: { dataset: { slot: FK[0] }, files: [{}] } });
  await E('setupbox').onchange({ target: { dataset: { slot: FK[1] }, files: [{}] } });
  say('a picture can be added to a slot and removed again', (E('setupbox').innerHTML.match(/data-clear=/g) || []).length === 2);
  E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: FK[1] } }) } });
  say('...removed', (E('setupbox').innerHTML.match(/data-clear=/g) || []).length === 1);
  E('is-name').oninput({ target: { value: 'My avatars' } });
  const nI = calls.length;
  await E('is-save').onclick();
  const addI = calls.slice(nI).find(c => c[0] === 'add' && c[1] === 'imagesets');
  say(
    'saving stores the set',
    addI && addI[2].name === 'My avatars' && addI[2].kind === 'avatars' && addI[2].images[FK[0]] === 'data:pic' && !addI[2].images[FK[1]]
  );
  await E('is-back').onclick();
  run("state.customSub='images'");
  await run('render()');
  say(
    'the list shows the set with its picture count',
    E('setupbox').innerHTML.includes('My avatars') && E('setupbox').innerHTML.includes('1 of ' + FK.length)
  );
  const setId = store.imagesets[0].id;
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { dup: setId } }) } });
  say('a set can be duplicated', store.imagesets.length === 2 && store.imagesets[1].name === 'My avatars (copy)');
  // choosing a set in a widget
  run("state.editing=null; state.customSub='layouts'");
  await openEditor();
  run("editorAdd('avatar')");
  E('side').innerHTML = run('sideHtml()');
  say(
    'the Avatar widget offers the picture sets',
    E('side').innerHTML.includes('data-opt="imageSet"') && E('side').innerHTML.includes('My avatars')
  );
  run('state.editing.draft.widgets.pop(); state.editing.sel=[]');
  // choosing a timing device: the main process lists what it found, the person picks one, and the choice goes back
  {
    let ask = null;
    const picked: string[] = [];
    api.onHwChoose = (f: EchoChooser) => {
      ask = f;
    };
    api.hwChosen = (id: string) => picked.push(id);
    run("state.settings.tmLaneMap=undefined; renderHardwareSettings({innerHTML:'',querySelector:()=>mk()})");
    say('the hardware screen waits for the device list from the main process', typeof ask === 'function');
    const done = ask!('serial', [
      { displayName: 'Trackmate A', portId: 'COM3' },
      { displayName: 'Other', portId: 'COM4' }
    ]);
    await new Promise(r => setTimeout(r, 5));
    say(
      'the list of found devices is shown',
      E('hw-pick').innerHTML.includes('Trackmate A') && E('hw-pick').innerHTML.includes('data-pick="1"')
    );
    E('hw-pick').onclick({ target: { closest: () => ({ dataset: { pick: '1' } }) } });
    await done;
    say('the chosen device goes back to the main process', picked.join() === 'COM4');
    delete api.onHwChoose;
    delete api.hwChosen;
  }
  // ================= undo and redo in the editors =================
  {
    const hs = () => run<EchoUndoStats>('state.editing.history.stats()'),
      wait = () => new Promise(r => setTimeout(r, 20));
    const key = (k: string, o: Record<string, unknown> = {}) => {
      let pd = 0;
      ctx.__k = {
        key: k,
        target: { matches: () => false },
        preventDefault() {
          pd++;
        },
        ...o
      };
      run('editorKeyHandler(__k)');
      return pd;
    };
    const undoKey = (o: Record<string, unknown> = {}) => key('z', { ctrlKey: true, ...o }),
      redoKey = (o: Record<string, unknown> = {}) => key('y', { ctrlKey: true, ...o });
    const box = (tag: string, type?: string) => ({ matches: (s: string) => s.split(',').includes(tag), type });
    await openEditor();
    say(
      'the toolbar has Undo and Redo with their keys in the tooltip, both off while there is nothing to undo',
      E('view').innerHTML.includes('id="e-undo"') &&
        E('view').innerHTML.includes('id="e-redo"') &&
        E('view').innerHTML.includes('(Ctrl+Z)') &&
        E('view').innerHTML.includes('(Ctrl+Y)') &&
        E('e-undo').disabled === true &&
        E('e-redo').disabled === true
    );
    ['drrt', 'dret', 'name'].forEach(t => run(`editorAdd('${t}')`));
    say(
      'every widget added is a step of its own, and Undo lights up',
      hs().undo === 3 && E('e-undo').disabled === false && E('e-redo').disabled === true
    );
    // the key that can be pressed by mistake
    run('state.editing.sel=[state.editing.draft.widgets[1]]');
    const gone = run('state.editing.draft.widgets[1].type');
    run("editorKeyHandler({key:'Delete',target:{matches:()=>false}})");
    say(
      'Delete removes the selected widget (no question asked)',
      widgets().length === 2 && widgets().every(w => w.type !== gone) && hs().undo === 4
    );
    const histObj = run('state.editing.history'),
      pd = undoKey();
    say(
      'Ctrl+Z brings it back, in its place, and selects it',
      pd === 1 &&
        widgets().length === 3 &&
        widgets()[1].type === gone &&
        sel() === 1 &&
        run('state.editing.sel[0]') === widgets()[1] &&
        E('e-msg').textContent === 'Undone.' &&
        E('canvas').innerHTML.includes('</span>Elapsed time<')
    );
    say(
      'the editor is drawn again but keeps its steps, and Redo is on now',
      run('state.editing.history') === histObj && E('e-redo').disabled === false && E('e-undo').disabled === false
    );
    redoKey();
    say('Ctrl+Y does it again (delete)', widgets().length === 2 && E('e-msg').textContent === 'Redone.');
    undoKey();
    key('Z', { ctrlKey: true, shiftKey: true });
    say('Ctrl+Shift+Z is Redo too', widgets().length === 2);
    key('z', { metaKey: true });
    say('Cmd+Z works as Ctrl+Z (Mac)', widgets().length === 3);
    E('e-undo').onclick();
    say(
      'the Undo button undoes the step before',
      widgets().length === 2 &&
        widgets()
          .map(w => w.type)
          .join() === 'drrt,dret'
    );
    E('e-redo').onclick();
    say('the Redo button redoes it', widgets().length === 3);
    for (let i = 0; i < 10; i++) undoKey();
    say(
      'undoing all the way gives the empty layout, and then says so',
      widgets().length === 0 && E('e-undo').disabled === true && E('e-msg').textContent === 'Nothing to undo.' && hs().undo === 0
    );
    for (let i = 0; i < 10; i++) redoKey();
    say(
      'redoing all the way ends where you were, and then says so',
      widgets().length === 2 && E('e-redo').disabled === true && E('e-msg').textContent === 'Nothing to redo.'
    );
    run("editorAdd('drdial')");
    say('a new change ends the redo list', E('e-redo').disabled === true && widgets().length === 3);

    // one drag is one step, however many moves it has
    await openEditor();
    run("editorAdd('dret')");
    run('state.editing.sel=[]');
    const p0 = { x: widgets()[0].x!, y: widgets()[0].y! },
      n0 = hs().undo;
    E('canvas').onpointerdown(onW(0, { clientX: 100, clientY: 100 }));
    const mv = (listeners.pointermove || []).slice(-1)[0],
      up = (listeners.pointerup || []).slice(-1)[0];
    for (let i = 1; i <= 6; i++) mv({ clientX: 100 + i * 30, clientY: 100 + i * 10 });
    say('while the mouse is held a drag is not a step yet', widgets()[0].x! > p0.x && hs().undo === n0 && E('e-undo').disabled === false);
    up();
    say('letting go ends it: six moves are one step', hs().undo === n0 + 1);
    undoKey();
    say('one Ctrl+Z puts the widget back where it was', widgets()[0].x === p0.x && widgets()[0].y === p0.y);
    say(
      '...and selects the widget that moved back, so you see what was undone',
      sel() === 1 && run('state.editing.sel[0]') === widgets()[0]
    );
    redoKey();
    say('...and one Ctrl+Y moves it again', widgets()[0].x! > p0.x);

    // typing and sliders: changed all the time, undone in one go
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    const before = widgets()[0].textSize;
    ['40', '45', '50'].forEach(v => E('side').oninput({ target: { id: 's-size', value: v, dataset: {}, type: 'number' } }));
    say(
      'a slider (or typed numbers) changes at once, and is one step for undo',
      widgets()[0].textSize === 50 && (undoKey(), widgets()[0].textSize === before)
    );
    // single actions in the side panel are steps of their own
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    const nb = hs().undo;
    E('side').onchange({ target: { id: 's-tbold', checked: true, dataset: {} } });
    E('side').onchange({ target: { id: 's-vital', checked: true, dataset: {} } });
    say(
      'two tick boxes pressed quickly are two steps',
      hs().undo === nb + 2 && widgets()[0].titleBold === true && widgets()[0].valueItalic === true
    );
    undoKey();
    say('Ctrl+Z undoes only the last of them', widgets()[0].titleBold === true && widgets()[0].valueItalic !== true);
    {
      const n = hs().undo;
      E('side').oninput({ target: { dataset: { opt: 'demo' }, type: 'checkbox', checked: true } });
      E('side').oninput({ target: { dataset: { opt: 'demo' }, type: 'checkbox', checked: false } });
      say(
        "a tick box of a widget's own settings is a step each time, not merged with the next",
        hs().undo === n + 2 && (undoKey(), widgets()[0].opt.demo === true)
      );
    }

    // Ctrl+Z while typing in a text box is the browser's own; a slider or tick box that still has focus leaves it to the editor
    E('e-name').oninput({ target: { value: 'Hello' } });
    say(
      'typing in a text box: Ctrl+Z is left to the browser (it undoes the typing)',
      [['input', 'text'], ['input', 'number'], ['textarea']].every(([t, ty]) => undoKey({ target: box(t, ty) }) === 0) &&
        run('state.editing.draft.name') === 'Hello'
    );
    say(
      "...but with a slider, tick box, colour or list in focus it is the editor's",
      ['range', 'checkbox', 'color'].map(ty => [ty]).length === 3 &&
        undoKey({ target: box('input', 'range') }) === 1 &&
        run('state.editing.draft.name') !== 'Hello'
    );
    run("editorAdd('drdial')");
    {
      const n = widgets().length;
      say('with a tick box in focus Ctrl+Z works', undoKey({ target: box('input', 'checkbox') }) === 1 && widgets().length === n - 1);
      run("editorAdd('drdial')");
      say('...and with a list in focus', undoKey({ target: box('select') }) === 1 && widgets().length === n - 1);
    }
    // a dialog on top
    run("editorAdd('drdial')");
    {
      const n = widgets().length;
      E('dlg').open = true;
      const pd2 = undoKey();
      E('dlg').open = false;
      say('while a dialog is open Ctrl+Z leaves the editor under it alone', pd2 === 0 && widgets().length === n);
      undoKey();
      say('...and works again when it is closed', widgets().length === n - 1);
    }

    // the other single actions: duplicate, a saved widget, guidelines
    await openEditor();
    run("editorAdd('dret')");
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    const nd = hs().undo;
    E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
    say(
      'Duplicate is one step, and undo removes the copy',
      hs().undo === nd + 1 && widgets().length === 2 && (undoKey(), widgets().length === 1)
    );
    run(
      "state.editing.customWidgets=[{id:'cw1',name:'Best lap line',type:'textlane',text:'{name}: {best}',w:320,h:70,textSize:44,valueBold:false,valueItalic:true}]"
    );
    run('renderEditor()');
    await wait();
    const nc = hs().undo;
    run("editorAddCustom('cw1')");
    say(
      'a saved widget is one step: undo takes the whole widget away, not only its look',
      hs().undo === nc + 1 && widgets().length === 2 && (undoKey(), widgets().length === 1)
    );
    E('e-guides').onclick();
    document.getElementById('g-n').value = '3';
    document.getElementById('g-dir-v').checked = true;
    document.getElementById('g-dir-h').checked = false;
    document.getElementById('g-dir-b').checked = false;
    await E('gform').onsubmit({ preventDefault() {} });
    say(
      'placing guidelines is a step',
      run('state.editing.draft.guides.v.length') === 2 &&
        (undoKey(), run('state.editing.draft.guides.v.length') === 0 && !E('canvas').innerHTML.includes('class="gl'))
    );
    redoKey();
    E('e-guides').onclick();
    say(
      'turning them off is a step too',
      run('state.editing.draft.guides.v.length') === 0 && (undoKey(), run('state.editing.draft.guides.v.length') === 2)
    );

    // pictures are kept once, however many steps
    await openEditor();
    run("state.editing.draft.bgImage='data:image/png;base64,'+'A'.repeat(200000)");
    for (let i = 0; i < 6; i++) run("editorAdd('dret')");
    say(
      'a big background picture in many steps does not fill the memory: it is kept once',
      hs().undo === 6 && hs().chars < 40000 && hs().pictures === 1
    );
    undoKey();
    undoKey();
    undoKey();
    say('...and it is still there, whole, after undoing', run('state.editing.draft.bgImage.length') === 200022 && widgets().length === 3);

    // unsaved changes: undoing back to what is saved is clean again
    await openEditor();
    run("editorAdd('dret')");
    E('e-name').oninput({ target: { value: 'Undo test' } });
    await run('editorSave()');
    const savedId = run('state.editing.id');
    say('after saving, nothing is unsaved', run('editorDirty()') === false);
    run("editorAdd('name')");
    say('a change is unsaved', run('editorDirty()') === true);
    undoKey();
    say(
      'undoing back to what is saved: nothing is unsaved any more (leaving asks nothing)',
      run('editorDirty()') === false && widgets().length === 1
    );
    redoKey();
    say('redo: unsaved again', run('editorDirty()') === true);
    undoKey();
    undoKey();
    say('undoing past what is saved: unsaved', run('editorDirty()') === true && run('state.editing.draft.name') !== 'Undo test');
    const oldHist = run<EchoHistory>('state.editing.history');
    run('editorLeave()');
    await run('render()');
    say('leaving the editor forgets its steps', run('state.editing') === null && oldHist.stats().undo === 0 && !oldHist.canUndo());
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: savedId } }) } });
    await wait();
    say(
      'a layout opened from the list starts with no steps and nothing unsaved',
      run('state.editing.id') === savedId && hs().undo === 0 && run('editorDirty()') === false && E('e-undo').disabled === true
    );
    run("editorAdd('drdial')");
    say('a change is unsaved', run('editorDirty()') === true);
    undoKey();
    say('...and undoing it makes it clean again', run('editorDirty()') === false);

    run("editorLeave(); state.editing=null; state.customSub='layouts'");
  }

  // ================= undo and redo in Audio Settings, Image Settings and the Widget Builder =================
  {
    const key = (k: string, o: Record<string, unknown> = {}) => {
      let pd = 0;
      ctx.__k = {
        key: k,
        target: { matches: () => false },
        preventDefault() {
          pd++;
        },
        ...o
      };
      run('draftKeyHandler(__k)');
      return pd;
    };
    const undoKey = (o: Record<string, unknown> = {}) => key('z', { ctrlKey: true, ...o }),
      redoKey = (o: Record<string, unknown> = {}) => key('y', { ctrlKey: true, ...o });
    const boxOf = (tag: string, type: string) => ({ matches: (s: string) => s.split(',').includes(tag), type });
    const hs = (ed: string) => run<EchoUndoStats>(ed + '.history.stats()'),
      html = () => E('setupbox').innerHTML,
      wait = () => new Promise(r => setTimeout(r, 20));
    const open = async (sub: string, newId?: string) => {
      run("state.editing=null; state.tab='custom'; state.customSub='" + sub + "'");
      await run('render()');
      await E('setupbox').onclick({ target: { closest: () => ({ id: newId, dataset: {} }) } });
    };

    // ---------- Audio Settings ----------
    run('audEd=null');
    await open('audio', 'newaud');
    say(
      'the audio set editor has Undo and Redo, with their keys in the tooltip, both off to begin with',
      html().includes('id="au-undo"') &&
        html().includes('id="au-redo"') &&
        html().includes('Undo the last change (Ctrl+Z)') &&
        html().includes('Redo (Ctrl+Y)') &&
        E('au-undo').disabled === true &&
        E('au-redo').disabled === true
    );
    const rate0 = run('audEd.draft.rate'),
      by0 = run('audEd.draft.driverBy');
    E('au-rate').onchange({ target: { value: '1.5' } });
    say(
      'a change of the speed is a step, and Undo lights up',
      run('audEd.draft.rate') === 1.5 && hs('audEd').undo === 1 && E('au-undo').disabled === false && E('au-redo').disabled === true
    );
    E('au-undo').onclick();
    say(
      'the Undo button puts the speed back, and says so',
      run('audEd.draft.rate') === rate0 &&
        E('au-msg').textContent === 'Undone.' &&
        E('au-undo').disabled === true &&
        E('au-redo').disabled === false &&
        html().includes('id="au-rate"')
    );
    E('au-redo').onclick();
    say('Redo brings it again', run('audEd.draft.rate') === 1.5 && E('au-msg').textContent === 'Redone.' && E('au-redo').disabled === true);
    E('au-undo').onclick();
    E('au-undo').onclick();
    say(
      'nothing more to undo: it says so and changes nothing',
      E('au-msg').textContent === 'Nothing to undo.' && run('audEd.draft.rate') === rate0
    );
    E('au-by').onchange({ target: { value: 'callsign' } });
    E('au-voice').onchange({ target: { value: 'Hazel' } });
    E('au-vol').onchange({ target: { value: '0.4' } });
    say(
      'every change is a step of its own, also when they come quickly after each other (the way drivers are said, the voice, the volume)',
      hs('audEd').undo === 3 &&
        run('audEd.draft.driverBy') === 'callsign' &&
        run('audEd.draft.voice') === 'Hazel' &&
        run('audEd.draft.volume') === 0.4
    );
    undoKey();
    undoKey();
    undoKey();
    say(
      '...and Ctrl+Z undoes them one by one',
      run('audEd.draft.volume') !== 0.4 && run('audEd.draft.voice') !== 'Hazel' && run('audEd.draft.driverBy') === by0
    );
    redoKey();
    say('Ctrl+Y redoes one', run('audEd.draft.driverBy') === 'callsign' && run('audEd.draft.voice') !== 'Hazel');
    undoKey();
    key('Z', { ctrlKey: true, shiftKey: true });
    say('Ctrl+Shift+Z is Redo too', run('audEd.draft.driverBy') === 'callsign');
    undoKey();
    // a call turned off, a sentence added and deleted
    await E('setupbox').onchange({ target: { dataset: { on: 'dragredlight' }, checked: false } });
    say(
      'turning a call off is a step, and the editor shows it',
      run('audEd.draft.calls.dragredlight.on') === false && /data-on="dragredlight"(?! checked)/.test(html())
    );
    undoKey();
    say(
      '...undoing turns it on again, in the editor too (the folder is drawn again from the remembered state)',
      run('audEd.draft.calls.dragredlight.on') !== false && /data-on="dragredlight" checked/.test(html())
    );
    const n0 = run<number>('audEd.draft.calls.dragredlight.lines.length');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'dragredlight' } }) } });
    say('a sentence added is a step', run('audEd.draft.calls.dragredlight.lines.length') === n0 + 1);
    undoKey();
    say(
      '...undone',
      run('audEd.draft.calls.dragredlight.lines.length') === n0 && (html().match(/data-text="dragredlight:/g) || []).length === n0
    );
    const line0 = run('audEd.draft.calls.dragredlight.lines[0].text');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'dragredlight:0' } }) } });
    say('a sentence deleted is a step', run('audEd.draft.calls.dragredlight.lines.length') === n0 - 1);
    undoKey();
    say(
      '...and Undo brings the sentence back with its words, in its place',
      run('audEd.draft.calls.dragredlight.lines.length') === n0 && run('audEd.draft.calls.dragredlight.lines[0].text') === line0
    );
    // typing: a typed sentence is one step (after a quiet moment), and a text box has its own Ctrl+Z
    E('setupbox').oninput({ target: { dataset: { text: 'dragredlight:0' }, value: 'Hel' } });
    E('setupbox').oninput({ target: { dataset: { text: 'dragredlight:0' }, value: 'Hello' } });
    E('au-name').oninput({ target: { value: 'Weekend commentator' } });
    const u0 = hs('audEd').undo;
    undoKey();
    say(
      'what is typed before the quiet moment is one step: Undo takes back the sentence and the name together',
      run('audEd.draft.calls.dragredlight.lines[0].text') === line0 &&
        run('audEd.draft.name') !== 'Weekend commentator' &&
        hs('audEd').undo === u0
    );
    redoKey();
    say(
      '...and Redo brings them back',
      run('audEd.draft.calls.dragredlight.lines[0].text') === 'Hello' && run('audEd.draft.name') === 'Weekend commentator'
    );
    {
      const before = run('audEd.draft.name');
      const pd = key('z', { ctrlKey: true, target: boxOf('input', 'text') });
      say(
        "in a text box Ctrl+Z is left to the box (the browser's own undo): the editor does nothing",
        pd === 0 && run('audEd.draft.name') === before && run('audEd.draft.calls.dragredlight.lines[0].text') === 'Hello'
      );
      const pd2 = key('z', { ctrlKey: true, target: boxOf('input', 'checkbox') });
      say('...but a tick box or a slider is not a text box: the editor takes it', pd2 === 1 && run('audEd.draft.name') !== before);
      redoKey();
    }
    say('other keys do nothing: Z without Ctrl, Ctrl+Q', key('z') === 0 && key('q', { ctrlKey: true }) === 0);
    // saved or not
    say(
      'a new audio set that was never saved is unsaved, also when everything is undone',
      (() => {
        for (let i = 0; i < 30; i++) undoKey();
        return (
          run('audEd.draft.rate') === rate0 && run('audEd.draft.driverBy') === by0 && hs('audEd').undo === 0 && run('audEd.dirty') === true
        );
      })()
    );
    E('au-rate').onchange({ target: { value: '1.2' } });
    E('au-pitch').onchange({ target: { value: '0.8' } });
    const nA = calls.length;
    await E('au-save').onclick();
    const addA = calls.slice(nA).find(c => c[0] === 'add' && c[1] === 'audiosets');
    say(
      'saving stores what the editor shows now',
      addA && addA[2].rate === 1.2 && addA[2].pitch === 0.8 && run('audEd.dirty') === false && run('audEd.history.isClean()') === true
    );
    E('au-vol').onchange({ target: { value: '0.3' } });
    say('a change after saving is unsaved', run('audEd.dirty') === true);
    undoKey();
    say('...and undoing it is clean again (nothing to save any more)', run('audEd.dirty') === false);
    undoKey();
    say('undoing past what was saved is unsaved again', run('audEd.dirty') === true && run('audEd.draft.pitch') !== 0.8);
    redoKey();
    say('...and clean again after Redo to the saved state', run('audEd.dirty') === false && run('audEd.draft.pitch') === 0.8);
    // when the editor is not on the screen (another page is shown), the keys do nothing
    {
      const ge = document.getElementById;
      document.getElementById = ((id: string) => (id === 'au-undo' ? null : ge(id))) as typeof ge;
      const r0 = run('audEd.draft.pitch'),
        pd = undoKey();
      document.getElementById = ge;
      say('the keys do nothing while the editor is not on the screen', pd === 0 && run('audEd.draft.pitch') === r0);
    }
    {
      ctx.__dlgWas = run('dlg.open');
      run('dlg.open=true');
      const pd = undoKey();
      run('dlg.open=__dlgWas');
      say('...nor while a window (a dialog) is open', pd === 0);
    }
    // leaving
    const hist1 = run<EchoHistory>('audEd.history');
    await E('au-back').onclick();
    say(
      'leaving the editor forgets its steps and takes its key off',
      run('audEd') === null && hist1.stats().undo === 0 && !hist1.canUndo() && run('draftKeyHandler') === null
    );
    await run('render()');
    {
      const id = store.audiosets[store.audiosets.length - 1].id;
      await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: id } }) } });
      say(
        'a set opened from the list starts with no steps and nothing unsaved',
        hs('audEd').undo === 0 && run('audEd.dirty') === false && E('au-undo').disabled === true && E('au-redo').disabled === true
      );
      E('au-pitch').onchange({ target: { value: '1.9' } });
      say(
        '...a change there is unsaved, and undoing it is clean',
        run('audEd.dirty') === true && (undoKey(), run('audEd.dirty') === false)
      );
      await E('au-back').onclick();
    }

    // ---------- Image Settings ----------
    run('imgEd=null; resizeImage = async () => "data:pic"');
    await open('images', 'newset');
    say(
      'the picture set editor has Undo and Redo too, both off to begin with',
      html().includes('id="is-undo"') &&
        html().includes('id="is-redo"') &&
        E('is-undo').disabled === true &&
        E('is-redo').disabled === true &&
        html().includes('(Ctrl+Z)')
    );
    const FK2 = ['1', '2'];
    await E('setupbox').onchange({ target: { dataset: { slot: FK2[0] }, files: [{}] } });
    await E('setupbox').onchange({ target: { dataset: { slot: FK2[1] }, files: [{}] } });
    say('every picture added is a step', (html().match(/data-clear=/g) || []).length === 2 && hs('imgEd').undo === 2);
    undoKey();
    say('Ctrl+Z takes the last picture away', (html().match(/data-clear=/g) || []).length === 1 && !run(`imgEd.draft.images['${FK2[1]}']`));
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: FK2[0] } }) } });
    say('removing a picture is a step', (html().match(/data-clear=/g) || []).length === 0);
    undoKey();
    say(
      '...and Undo puts the picture back',
      (html().match(/data-clear=/g) || []).length === 1 && run(`imgEd.draft.images['${FK2[0]}']`) === 'data:pic'
    );
    E('is-name').oninput({ target: { value: 'Tank' } });
    E('is-name').oninput({ target: { value: 'Tank pictures' } });
    undoKey();
    say('a typed name is one step', run('imgEd.draft.name') === 'New picture set');
    redoKey();
    // a big picture is kept once, however many steps hold it
    run('resizeImage = async () => "data:image/png;base64," + "A".repeat(5000)');
    for (const slot of FK2) await E('setupbox').onchange({ target: { dataset: { slot }, files: [{}] } });
    say(
      'a big picture is kept once, however many steps hold it',
      hs('imgEd').pictures === 1 && (html().match(/data-clear=/g) || []).length === 2
    );
    undoKey();
    undoKey();
    say(
      '...and the steps bring it back',
      (html().match(/data-clear=/g) || []).length === 1 && run(`imgEd.draft.images['${FK2[0]}']`) === 'data:pic'
    );
    redoKey();
    redoKey();
    say(
      '...forward too',
      (html().match(/data-clear=/g) || []).length === 2 && run<number>(`imgEd.draft.images['${FK2[1]}'].length`) > 5000
    );
    run('resizeImage = async () => "data:pic"');
    say(
      'a new picture set that was never saved is unsaved, also at the start state',
      (() => {
        for (let i = 0; i < 30; i++) undoKey();
        return run('imgEd.dirty') === true && hs('imgEd').undo === 0;
      })()
    );
    E('is-name').oninput({ target: { value: 'Saved tank' } });
    const nIm = calls.length;
    await E('is-save').onclick();
    say(
      'saving a set: nothing is unsaved',
      calls.slice(nIm).some(c => c[0] === 'add' && c[1] === 'imagesets') && run('imgEd.dirty') === false
    );
    await E('setupbox').onchange({ target: { dataset: { slot: FK2[1] }, files: [{}] } });
    say('a change after saving is unsaved', run('imgEd.dirty') === true);
    undoKey();
    say('...and undoing it is clean', run('imgEd.dirty') === false);
    undoKey();
    say('undoing past what was saved is unsaved again', run('imgEd.dirty') === true);
    redoKey();
    say('...and clean after Redo', run('imgEd.dirty') === false);
    {
      const ge = document.getElementById;
      document.getElementById = ((id: string) => (id === 'is-undo' ? null : ge(id))) as typeof ge;
      const before = run('imgEd.draft.name'),
        pd = undoKey();
      document.getElementById = ge;
      say('the keys do nothing while the picture set editor is not on the screen', pd === 0 && run('imgEd.draft.name') === before);
    }
    const hist2 = run<EchoHistory>('imgEd.history');
    await E('is-back').onclick();
    say(
      'leaving the picture set editor forgets its steps',
      run('imgEd') === null && hist2.stats().undo === 0 && run('draftKeyHandler') === null
    );
    await open('images', 'newset');
    say(
      'Image Settings: a set of avatars has two tiles, one for each lane, each showing the standard avatar of the lane until you add your own',
      (html().match(/data-slot=/g) || []).length === 2 &&
        (html().match(/class="ps-std"/g) || []).length === 2 &&
        html().includes('The Avatar widget shows the picture of the racer') &&
        html().includes('keep their transparency') &&
        html().includes('Display and units > Pictures')
    );
    await E('setupbox').onchange({ target: { dataset: { slot: '2' }, files: [{}] } });
    say(
      '...a picture added for the right lane is kept under "2", and only that lane stops showing the standard avatar',
      run('imgEd.draft.images["2"]') === 'data:pic' &&
        (html().match(/class="ps-std"/g) || []).length === 1 &&
        (html().match(/data-clear=/g) || []).length === 1
    );
    E('is-name').oninput({ target: { value: 'Club drivers' } });
    const nAv = calls.length;
    await E('is-save').onclick();
    say(
      '...and it is saved as a set of the kind avatars with that picture',
      calls
        .slice(nAv)
        .some(
          c =>
            c[0] === 'add' &&
            c[1] === 'imagesets' &&
            c[2].kind === 'avatars' &&
            c[2].name === 'Club drivers' &&
            c[2].images['2'] === 'data:pic'
        )
    );
    await E('is-back').onclick();
    // switching to another tab of Customization closes the editor and forgets its steps
    await open('images', 'newset');
    E('is-name').oninput({ target: { value: 'Another' } });
    const hist3 = run<EchoHistory>('imgEd.history');
    ctx.__t = { dataset: { id: 'audio' } };
    await E('customtabs').onclick({ target: { closest: () => ctx.__t } });
    say(
      'another tab of Customization closes the picture set editor and its steps (as it always closed it)',
      run('imgEd') === null && hist3.stats().undo === 0 && run('draftKeyHandler') === null
    );

    // (0.75.0) ... but with changes that are not saved it asks first (with the same question as the Back button of that editor)
    {
      const asked: string[] = [];
      let answer = false;
      ctx.confirm = (m: string) => {
        asked.push(m);
        return answer;
      };
      const tab = async (id: string) => {
        ctx.__t = { dataset: { id } };
        await E('customtabs').onclick({ target: { closest: () => ctx.__t } });
      };
      store.imagesets.push({ id: 'iq1', name: 'Saved one', kind: 'avatars', images: {} });
      store.customwidgets = store.customwidgets || [];
      store.customwidgets.push({ id: 'wq1', name: 'Saved line', type: 'textlane', text: '{name}', w: 300, h: 60, textSize: 40 });
      const openEdit = async (sub: string, id: string) => {
        run("state.editing=null; state.tab='custom'; state.customSub='" + sub + "'");
        await run('render()');
        await E('setupbox').onclick({ target: { closest: () => ({ id: '', dataset: { edit: id } }) } });
      };
      // picture sets
      await openEdit('images', 'iq1');
      const was = run('imgEd') !== null && run('imgEd.dirty') === false;
      await tab('audio');
      say(
        'a saved picture set that you did not change is closed by another tab without asking',
        was && asked.length === 0 && run('imgEd') === null && run('state.customSub') === 'audio'
      );
      await openEdit('images', 'iq1');
      await E('setupbox').onchange({ target: { dataset: { slot: '1' }, files: [{}] } });
      const h1 = run<EchoHistory>('imgEd.history');
      E('setupbox').innerHTML += '<!--still here-->';
      await tab('audio');
      say(
        'with changes that are not saved, another tab asks first (once), saying what would be lost',
        asked.length === 1 && asked[0] === 'Discard your unsaved changes to this picture set?'
      );
      say(
        '...and when you say no, the editor stays: same screen, same tab, same steps, the keys still work',
        run('imgEd') !== null &&
          run('state.customSub') === 'images' &&
          E('setupbox').innerHTML.includes('<!--still here-->') &&
          h1.stats().undo === 1 &&
          run('draftKeyHandler') !== null &&
          run('imgEd.dirty') === true
      );
      undoKey();
      say(
        '...Undo still takes the change back, and then the set has no changes (no question)',
        !run(`imgEd.draft.images['1']`) && run('imgEd.dirty') === false
      );
      redoKey();
      await tab('audio');
      say(
        '...asking again asks again (a second time, still no)',
        asked.length === 2 && run('imgEd') !== null && run('state.customSub') === 'images'
      );
      answer = true;
      await tab('audio');
      say(
        'when you say yes, the editor and its steps are gone and the other tab opens',
        asked.length === 3 &&
          run('imgEd') === null &&
          h1.stats().undo === 0 &&
          run('draftKeyHandler') === null &&
          run('state.customSub') === 'audio'
      );
      // a new set counts as unsaved (as it does for the Back button)
      answer = false;
      asked.length = 0;
      await open('images', 'newset');
      await tab('audio');
      say(
        'a new picture set that was never saved is asked about too, as with Back',
        asked.length === 1 && run('imgEd') !== null && run('state.customSub') === 'images'
      );
      // after saving there is nothing to lose
      asked.length = 0;
      E('is-name').oninput({ target: { value: 'Saved set' } });
      run('imgEd.history.commit()');
      await E('is-save').onclick();
      const savedClean = run('imgEd.dirty') === false;
      await tab('layouts');
      say(
        'a picture set that was just saved is closed without asking',
        savedClean && asked.length === 0 && run('imgEd') === null && run('state.customSub') === 'layouts'
      );
      // the same tab as the one you are on: its editor would be closed too
      asked.length = 0;
      await openEdit('images', 'iq1');
      await E('setupbox').onchange({ target: { dataset: { slot: '2' }, files: [{}] } });
      await tab('images');
      say('clicking the Image Settings tab while its own editor has changes asks too', asked.length === 1 && run('imgEd') !== null);
      answer = true;
      await tab('images');
      await new Promise(r => setTimeout(r, 20));
      say(
        '...and says yes: the editor closes and the list of sets shows',
        asked.length === 2 &&
          run('imgEd') === null &&
          run('state.customSub') === 'images' &&
          E('setupbox').innerHTML.includes('id="newset"')
      );
      // the widget builder
      answer = false;
      asked.length = 0;
      await openEdit('widgets', 'wq1');
      const wclean = run('wbEd') !== null && run('wbEd.dirty') === false;
      await tab('audio');
      say(
        'a saved widget that you did not change is closed by another tab without asking',
        wclean && asked.length === 0 && run('wbEd') === null && run('state.customSub') === 'audio'
      );
      await openEdit('widgets', 'wq1');
      E('wb-size').onchange({ target: { value: '44' } });
      const h2 = run<EchoHistory>('wbEd.history');
      E('setupbox').innerHTML += '<!--wb still here-->';
      await tab('rows');
      say(
        'with changes that are not saved the widget builder asks first, in the same words as its Back button',
        asked.length === 1 && asked[0] === 'Discard your unsaved changes to this widget?'
      );
      say(
        '...and when you say no, the widget builder stays with its steps',
        run('wbEd') !== null &&
          run('state.customSub') === 'widgets' &&
          E('setupbox').innerHTML.includes('<!--wb still here-->') &&
          h2.stats().undo === 1 &&
          run('draftKeyHandler') !== null
      );
      undoKey();
      say('...Undo still works', run('wbEd.draft.textSize') === 40);
      redoKey();
      answer = true;
      await tab('rows');
      say(
        '...yes closes it and opens the other tab',
        asked.length === 2 &&
          run('wbEd') === null &&
          h2.stats().undo === 0 &&
          run('state.customSub') === 'rows' &&
          run('draftKeyHandler') === null
      );
      // the Back button of the widget builder asks the same question
      answer = false;
      asked.length = 0;
      await openEdit('widgets', 'wq1');
      E('wb-size').onchange({ target: { value: '45' } });
      await E('wb-back').onclick();
      say(
        'the Back button of the widget builder asks the same question',
        asked.length === 1 && asked[0] === 'Discard your unsaved changes to this widget?' && run('wbEd') !== null
      );
      answer = true;
      await E('wb-back').onclick();
      say('...and yes leaves', run('wbEd') === null);
      // the audio editor is kept when you change tab (you come back to it), so there is nothing to ask
      answer = false;
      asked.length = 0;
      run('audEd=null');
      await open('audio', 'newaud');
      E('au-rate').onchange({ target: { value: '1.3' } });
      await tab('layouts');
      say(
        'the audio set editor, which stays open when you change tab, is not asked about',
        asked.length === 0 && run('audEd') !== null && run('audEd.dirty') === true && run('state.customSub') === 'layouts'
      );
      run('audEd=null');
      store.imagesets = store.imagesets.filter(x => x.id !== 'iq1');
      store.customwidgets = store.customwidgets.filter(x => x.id !== 'wq1');
      ctx.confirm = () => true;
      run('imgEd=null; wbEd=null');
    }

    // ---------- Widget Builder ----------
    run('wbEd=null');
    await open('widgets', 'newwb');
    say(
      'the widget builder has Undo and Redo too, both off to begin with',
      html().includes('id="wb-undo"') && html().includes('id="wb-redo"') && E('wb-undo').disabled === true && E('wb-redo').disabled === true
    );
    const size0 = run('wbEd.draft.textSize'),
      text0 = run('wbEd.draft.text');
    E('wb-size').onchange({ target: { value: '44' } });
    say('the text size is a step', run('wbEd.draft.textSize') === 44 && hs('wbEd').undo === 1);
    E('wb-undo').onclick();
    say(
      'Undo puts it back and the page shows it',
      run('wbEd.draft.textSize') === size0 &&
        html().includes('id="wb-size" type="number" min="5" max="200" step="1" value="' + size0 + '"') &&
        E('wb-msg').textContent === 'Undone.'
    );
    E('wb-redo').onclick();
    say('Redo brings it again', run('wbEd.draft.textSize') === 44);
    E('wb-bold').onchange({ target: { checked: false } });
    E('wb-italic').onchange({ target: { checked: true } });
    say(
      'bold and italic are steps of their own',
      hs('wbEd').undo === 3 && run('wbEd.draft.valueBold') === false && run('wbEd.draft.valueItalic') === true
    );
    undoKey();
    undoKey();
    say('...and Ctrl+Z undoes them', run('wbEd.draft.valueBold') !== false && !run('wbEd.draft.valueItalic'));
    E('wb-text').oninput({ target: { value: '{na' } });
    E('wb-text').oninput({ target: { value: '{name} {best}' } });
    E('wb-name').oninput({ target: { value: 'My line' } });
    undoKey();
    say(
      'what is typed in the text and the name before the quiet moment is one step',
      run('wbEd.draft.text') === text0 && run('wbEd.draft.name') === ''
    );
    redoKey();
    say('...and redone', run('wbEd.draft.text') === '{name} {best}' && run('wbEd.draft.name') === 'My line');
    E('wb-type').onchange({ target: { value: 'imagelane' } });
    say('the kind is a step: an image widget with its rule list', html().includes('id="wb-addrule"') && !html().includes('id="wb-text"'));
    E('wb-addrule').onclick();
    E('wb-addrule').onclick();
    E('setupbox').onchange({ target: { dataset: { rv: '0' }, value: 'position' } });
    E('setupbox').onchange({ target: { dataset: { rval: '0' }, value: '1' } });
    say(
      'rules added and changed are steps',
      (html().match(/data-rule="/g) || []).length === 2 &&
        run('wbEd.draft.rules[0].var') === 'position' &&
        run('wbEd.draft.rules[0].value') === '1'
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { rdel: '0' } }) } });
    say('a rule removed is a step', (html().match(/data-rule="/g) || []).length === 1);
    undoKey();
    say(
      '...and Undo brings it back, with its variable and value',
      (html().match(/data-rule="/g) || []).length === 2 &&
        run('wbEd.draft.rules[0].var') === 'position' &&
        run('wbEd.draft.rules[0].value') === '1'
    );
    undoKey();
    undoKey();
    undoKey();
    undoKey();
    say(
      'Undo goes on: the value and variable of the rule, and the two rules added: back to an empty rule list',
      run('wbEd.draft.type') === 'imagelane' && run('wbEd.draft.rules.length') === 0 && html().includes('No rules yet')
    );
    undoKey();
    say(
      '...back to the text widget, with its text',
      run('wbEd.draft.type') === 'textlane' && html().includes('id="wb-text"') && run('wbEd.draft.text') === '{name} {best}'
    );
    for (let i = 0; i < 6; i++) undoKey();
    say(
      'a new widget that was never saved is unsaved, also at the start state',
      run('wbEd.dirty') === true && run('wbEd.draft.text') === text0 && hs('wbEd').undo === 0
    );
    E('wb-name').oninput({ target: { value: 'Line one' } });
    const nWb = calls.length;
    await E('wb-save').onclick();
    say(
      'saving a widget: nothing is unsaved',
      calls.slice(nWb).some(c => c[0] === 'add' && c[1] === 'customwidgets') && run('wbEd.dirty') === false
    );
    E('wb-w').onchange({ target: { value: '500' } });
    say('a change after saving is unsaved', run('wbEd.dirty') === true);
    undoKey();
    say('...and undoing it is clean', run('wbEd.dirty') === false);
    undoKey();
    say('undoing past what was saved is unsaved again', run('wbEd.dirty') === true);
    redoKey();
    say('...and clean after Redo', run('wbEd.dirty') === false);
    {
      const ge = document.getElementById;
      document.getElementById = ((id: string) => (id === 'wb-undo' ? null : ge(id))) as typeof ge;
      const before = run('wbEd.draft.name'),
        pd = undoKey();
      document.getElementById = ge;
      say('the keys do nothing while the widget builder is not on the screen', pd === 0 && run('wbEd.draft.name') === before);
    }
    const hist4 = run<EchoHistory>('wbEd.history');
    await E('wb-back').onclick();
    await wait();
    say(
      'leaving the widget builder forgets its steps',
      run('wbEd') === null && hist4.stats().undo === 0 && run('draftKeyHandler') === null
    );
    // ---------- more: single actions are steps of their own, typing is noted, the key is registered once ----------
    const live = new Set(),
      ae = document.addEventListener,
      re = document.removeEventListener;
    document.addEventListener = (t: string, f: FakeListener) => {
      if (t === 'keydown') live.add(f);
    };
    document.removeEventListener = (t: string, f: FakeListener) => {
      if (t === 'keydown') live.delete(f);
    };
    const BIG = 'data:audio/mp3;base64,' + 'A'.repeat(3000);
    ctx.FileReader = function () {
      this.readAsDataURL = () => {
        this.result = BIG;
        setTimeout(() => this.onload(), 0);
      };
    };
    run('audEd=null');
    await open('audio', 'newaud');
    E('au-undo').onclick();
    E('au-rate').onchange({ target: { value: '1.3' } });
    E('au-redo').onclick();
    E('au-undo').onclick();
    say('only one key handler is alive, however often the editor is drawn again', live.size === 1);
    // the audio set editor
    E('au-vol').onchange({ target: { value: '0.4' } });
    E('au-by').onchange({ target: { value: 'nickname' } });
    undoKey();
    say(
      'the volume and the way racers are said are two steps: Undo takes back the last one only',
      run('audEd.draft.driverBy') !== 'nickname' && Number(run('audEd.draft.volume')) === 0.4
    );
    undoKey();
    undoKey();
    say('...then the volume', Number(run('audEd.draft.volume')) !== 0.4);
    for (let i = 0; i < 9; i++) undoKey();
    E('au-rate').onchange({ target: { value: '1.4' } });
    E('au-name').oninput({ target: { value: 'Typed name' } });
    undoKey();
    say(
      'what is typed is noted as a change (Undo takes the name back, and only it)',
      run('audEd.draft.name') !== 'Typed name' && run('audEd.draft.rate') === 1.4
    );
    E('au-rate').onchange({ target: { value: '1.6' } });
    E('setupbox').oninput({ target: { dataset: { text: 'dragredlight:0' }, value: 'Typed sentence' } });
    undoKey();
    say(
      '...also a sentence (Undo takes the sentence back, and only it)',
      run('audEd.draft.calls.dragredlight.lines[0].text') !== 'Typed sentence' && run('audEd.draft.rate') === 1.6
    );
    // a sound file: chosen (a step), removed (a step), the picture kept once
    await E('setupbox').onchange({ target: { dataset: { file: 'dragredlight:0' }, files: [{ size: 100 }] } });
    await wait();
    say(
      'a sound file chosen for a sentence is a step',
      run('audEd.draft.calls.dragredlight.lines[0].file') === BIG &&
        hs('audEd').pictures === 1 &&
        !html().includes('data-file="dragredlight:0"')
    );
    {
      const before = run('audEd.draft.calls.dragredlight.lines[0].file');
      await E('setupbox').onchange({ target: { dataset: { file: 'dragredlight:0' }, files: [{ size: 10000001 }] } });
      await wait();
      say(
        'a sound file over 10 MB is refused, with the limit in the message, and nothing changes',
        E('au-msg').textContent === 'That file is too big (10.0 MB). The limit is 10 MB.' &&
          run('audEd.draft.calls.dragredlight.lines[0].file') === before &&
          run('Sound.MAX_FILE') === 10000000
      );
      await E('setupbox').onchange({ target: { dataset: { file: 'dragredlight:0' }, files: [{ size: 9500000 }] } });
      await wait();
      say(
        '...a file of 9.5 MB is fine (it was refused above 1.5 MB before 1.1.0), and the help text names the limit',
        E('au-msg').textContent !== 'That file is too big (9.5 MB). The limit is 10 MB.' &&
          run('audEd.draft.calls.dragredlight.lines[0].file') === BIG &&
          E('setupbox').innerHTML.includes('up to 10 MB per file')
      );
    }
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { nofile: 'dragredlight:0' } }) } });
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'dragredlight' } }) } });
    undoKey();
    say(
      'removing the file and adding a sentence are two steps: Undo takes the sentence away and the file stays removed',
      run('audEd.draft.calls.dragredlight.lines[0].file') === '' && run('audEd.draft.calls.dragredlight.lines.length') === n0
    );
    undoKey();
    say(
      '...and then Undo brings the sound file back',
      run('audEd.draft.calls.dragredlight.lines[0].file') === BIG && hs('audEd').pictures === 1
    );
    undoKey();
    say(
      '...and then takes it away again (the sound file is kept once, however many steps hold it)',
      run('audEd.draft.calls.dragredlight.lines[0].file') === '' && hs('audEd').pictures === 1
    );
    // a name with spaces is saved without them, and the steps know it; a change made while the set is written is not saved yet
    E('au-name').oninput({ target: { value: '  Padded  ' } });
    run('audEd.history.commit()');
    {
      const pu = api.update,
        pa = api.add;
      let during = false;
      api.add = async (...a: unknown[]) => {
        if (!during) {
          during = true;
          E('au-vol').onchange({ target: { value: '0.2' } });
        }
        return pa(...a);
      };
      const nP = calls.length;
      await E('au-save').onclick();
      api.add = pa;
      api.update = pu;
      const saved = calls.slice(nP).find(c => c[0] === 'add' && c[1] === 'audiosets');
      say('saving takes the spaces off the name', saved && saved[2].name === 'Padded' && run('audEd.draft.name') === 'Padded');
      say(
        'a change made while the set is being written is not saved yet: the set is unsaved',
        saved && saved[2].volume !== 0.2 && run('audEd.dirty') === true
      );
    }
    undoKey();
    say('Undo after saving keeps the name without spaces', run('audEd.draft.name') === 'Padded');
    redoKey();
    say('...and so does Redo', run('audEd.draft.name') === 'Padded');
    await E('au-back').onclick();
    say('leaving the editor takes its key away', live.size === 0);

    // the picture set editor
    run('imgEd=null; resizeImage = async () => "data:pic"');
    await open('images', 'newset');
    E('is-name').oninput({ target: { value: 'Lanes' } });
    run('imgEd.history.commit()');
    await E('setupbox').onchange({ target: { dataset: { slot: '1' }, files: [{}] } });
    undoKey();
    say(
      'the name and a picture are two steps: Undo takes the picture away, and the set keeps its name',
      run('imgEd.draft.name') === 'Lanes' && !run('imgEd.draft.images["1"]')
    );
    undoKey();
    say('...and then Undo takes the name back', run('imgEd.draft.name') === 'New picture set');
    for (let i = 0; i < 5; i++) undoKey();
    await E('setupbox').onchange({ target: { dataset: { slot: '1' }, files: [{}] } });
    await E('setupbox').onchange({ target: { dataset: { slot: '2' }, files: [{}] } });
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: '1' } }) } });
    run('resizeImage = async () => "data:other"');
    await E('setupbox').onchange({ target: { dataset: { slot: '2' }, files: [{}] } });
    undoKey();
    const img = (k: string) => run(`imgEd.draft.images['${k}']`);
    say(
      'removing a picture and choosing another one are two steps: Undo takes the other one back, and the first stays removed',
      img('2') === 'data:pic' && !img('1')
    );
    undoKey();
    say('...and then Undo brings the removed one back', img('1') === 'data:pic');
    await E('setupbox').onchange({ target: { dataset: { slot: '1' }, files: [{}] } });
    E('is-name').oninput({ target: { value: 'Typed set name' } });
    undoKey();
    say(
      'a typed name is noted as a change (Undo takes it back, and only it)',
      run('imgEd.draft.name') !== 'Typed set name' && img('1') === 'data:other'
    );
    E('is-name').oninput({ target: { value: '  Padded set  ' } });
    run('imgEd.history.commit()');
    {
      const pa = api.add;
      let during = false;
      api.add = async (...a: unknown[]) => {
        if (!during) {
          during = true;
          await E('setupbox').onchange({ target: { dataset: { slot: '2' }, files: [{}] } });
        }
        return pa(...a);
      };
      const nP = calls.length;
      await E('is-save').onclick();
      api.add = pa;
      const saved = calls.slice(nP).find(c => c[0] === 'add' && c[1] === 'imagesets');
      say('saving takes the spaces off the name', saved && saved[2].name === 'Padded set' && run('imgEd.draft.name') === 'Padded set');
      say(
        'a change made while the set is being written is not saved yet: the set is unsaved',
        saved && saved[2].images['2'] === 'data:pic' && run('imgEd.dirty') === true
      );
    }
    undoKey();
    say('Undo after saving keeps the name without spaces', run('imgEd.draft.name') === 'Padded set');
    redoKey();
    say('...and so does Redo', run('imgEd.draft.name') === 'Padded set');
    {
      // Back (saying yes to discard) while the set is still being written: the save ends quietly
      const pu = api.update,
        pc = ctx.confirm;
      ctx.confirm = () => true;
      api.update = async (...a: unknown[]) => {
        await E('is-back').onclick();
        return pu(...a);
      };
      let err: unknown = null;
      try {
        await E('is-save').onclick();
      } catch (e) {
        err = e;
      }
      api.update = pu;
      ctx.confirm = pc;
      say('Back while a picture set is being saved closes the editor, and the save does not fail', err === null && run('imgEd') === null);
    }

    // the widget builder
    run('wbEd=null');
    await open('widgets', 'newwb');
    say(
      'the greyed-out Undo and Redo of the widget builder look switched off, as in the other editors (2.4.0: the Pit Board of the editor, where every disabled button of the app is dimmed)',
      html().includes('class="pitboard wb-pitboard"') &&
        /:where\(#view,dialog\) \.btn:not\(\.big\):disabled\{opacity:\.45/.test(fs.readFileSync(R + 'renderer/styles.css', 'utf8'))
    );
    E('wb-size').onchange({ target: { value: '50' } });
    E('wb-name').oninput({ target: { value: 'Typed widget name' } });
    undoKey();
    say(
      'a typed name is noted as a change (Undo takes it back, and only it)',
      run('wbEd.draft.name') !== 'Typed widget name' && run('wbEd.draft.textSize') === 50
    );
    E('wb-type').onchange({ target: { value: 'imagelane' } });
    say(
      'a kind that adds fields to the draft: the image widget has a rule list and a fit',
      run('wbEd.draft.rules') !== undefined && run('wbEd.draft.fit') === 'contain'
    );
    undoKey();
    say(
      '...and undoing it takes them away again (the draft is exactly what it was)',
      run('wbEd.draft.type') === 'textlane' && !run('"rules" in wbEd.draft') && !run('"fit" in wbEd.draft')
    );
    redoKey();
    E('wb-addrule').onclick();
    E('setupbox').oninput({ target: { dataset: { rval: '0' }, value: '7' } });
    undoKey();
    say(
      '...and a typed rule value is noted as a change (Undo takes it back, and only it)',
      run('wbEd.draft.rules.length') === 1 && run('wbEd.draft.rules[0].value') === ''
    );
    run('resizeImage = async () => "data:pic"');
    await E('setupbox').onchange({ target: { dataset: { pic: 'fixed' }, files: [{}] } });
    await E('setupbox').onchange({ target: { dataset: { pic: '0' }, files: [{}] } });
    undoKey();
    say(
      "a fixed picture and the picture of a rule are two steps: Undo takes the rule's picture away only",
      run('wbEd.draft.image') === 'data:pic' && !run('wbEd.draft.rules[0].image')
    );
    await E('setupbox').onchange({ target: { dataset: { pic: '0' }, files: [{}] } });
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clr: '0' } }) } });
    E('wb-addrule').onclick();
    undoKey();
    say(
      'removing the picture of a rule and adding a rule are two steps: Undo takes the added rule away, the picture stays removed',
      run('wbEd.draft.rules.length') === 1 && !run('wbEd.draft.rules[0].image')
    );
    undoKey();
    say('...and then Undo brings the picture back', run('wbEd.draft.rules[0].image') === 'data:pic');
    E('wb-name').oninput({ target: { value: 'Slow save' } });
    run('wbEd.history.commit()');
    {
      const pa = api.add;
      let during = false;
      api.add = async (...a: unknown[]) => {
        if (!during) {
          during = true;
          E('wb-size').onchange({ target: { value: '61' } });
        }
        return pa(...a);
      };
      const nP = calls.length;
      await E('wb-save').onclick();
      api.add = pa;
      const saved = calls.slice(nP).find(c => c[0] === 'add' && c[1] === 'customwidgets');
      say(
        'a change made while the widget is being written is not saved yet: the widget is unsaved',
        saved && saved[2].name === 'Slow save' && saved[2].textSize !== 61 && run('wbEd.dirty') === true
      );
      undoKey();
      say('...and undoing it is clean again, as what was written', run('wbEd.dirty') === false);
    }
    await E('wb-back').onclick();
    await wait();
    say('leaving the widget builder takes its key away', live.size === 0);
    document.addEventListener = ae;
    document.removeEventListener = re;
    delete ctx.FileReader;
    delete ctx.resizeImage;
    run("state.customSub='layouts'");
  }

  reachedEnd = true;
  console.log(fails ? fails + ' SCREEN TESTS FAILED' : 'ALL SCREEN TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
