'use strict';
// Review of 0.10.0, the main process: the rescue file, the network lists, quitting, permissions, diagnostics, content packs, a race that was left.
const tidy = require('./tidy.cjs');
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  http = require('node:http'),
  vm = require('node:vm');
const { code } = require('./source.cjs');
const root = path.join(__dirname, '..');
const main: string = code('main/main.js');
const temp = () => tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-review-mainproc-')));
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
// a part of main.ts, from one text up to another, run with stand-ins
const part = (from: string, to: string) => {
  const a = main.indexOf(from),
    b = main.indexOf(to, a);
  assert(a >= 0 && b > a, `main.ts has "${from}" and then "${to}"`);
  return main.slice(a, b);
};
const run = (src: string, names: Record<string, unknown>, give: string) =>
  new Function(...Object.keys(names), src + `;return ${give};`)(...Object.values(names));

test('42: a rescued race takes its race setup and series along, and keeps them after the import', async () => {
  const Database = require('../main/db'),
    transfer = require('../main/transfer'),
    { JsonBulkStorage } = require('../main/bulk-storage'),
    dir = temp(),
    db = new Database(path.join(dir, 'data.json'));
  const series = db.add('dragseries', { name: 'Winter' }),
    setup = db.add('racesetups', { name: 'Bracket night', series: series.id });
  const handlers: Record<string, (...args: unknown[]) => Promise<{ saved: boolean; path: string }>> = {};
  run(
    part("ipcMain.handle('results:rescue'", "ipcMain.handle('resume:clear'"),
    {
      ipcMain: { handle: (n: string, f: () => Promise<{ saved: boolean; path: string }>) => (handlers[n] = f) },
      raceOwner: () => {},
      transfer,
      bulkStorage: new JsonBulkStorage(db),
      app: { getVersion: () => '0.10.0', getPath: () => dir },
      Database,
      fs,
      path,
      localDate: () => '2026-12-24',
      require: (n: string) => (n === 'electron' ? { shell: { showItemInFolder() {} } } : require('../main/' + n.slice(2)))
    },
    'null'
  );
  const session = {
    kind: 'drag',
    saveKey: 'run-1',
    setupId: setup.id,
    setupName: 'Bracket night',
    eventId: 'E1',
    standings: [],
    date: '2026-12-24T10:00:00.000Z',
    event: { id: 'E1', name: 'Bracket night', setupId: setup.id, entries: [] }
  };
  const saved = await handlers['results:rescue']({}, session, [], 'Bracket night');
  assert.equal(saved.saved, true, JSON.stringify(saved));
  const bundle = JSON.parse(fs.readFileSync(saved.path, 'utf8'));
  assert.equal(bundle.items.racesetups?.[0]?.id, setup.id, 'the race setup is in the file');
  assert.equal(bundle.items.dragseries?.[0]?.id, series.id, 'and its series');
  // imported on the same computer, with the choices the page proposes (what is already here is replaced by itself)
  const list = transfer.matches(bundle, { racesetups: db.data.racesetups, dragseries: db.data.dragseries }),
    plan = transfer.plan(bundle, list, { ['racesetups:' + setup.id]: 'replace', ['dragseries:' + series.id]: 'replace' });
  transfer.apply(db, plan.bundle);
  assert.equal(db.data.dragevents.at(-1).setupId, setup.id, 'the event still names its race setup');
});

type Reply = { code: number | undefined; text: string };
const get = (port: number, url: string, method = 'GET', data?: unknown) =>
  new Promise<Reply>((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: url, method, agent: false, headers: data ? { 'Content-Type': 'application/json' } : {} },
      (res: import('node:http').IncomingMessage) => {
        let text = '';
        res.on('data', (c: Buffer) => (text += c));
        res.on('end', () => resolve({ code: res.statusCode, text }));
      }
    );
    req.on('error', reject);
    req.end(data ? JSON.stringify(data) : undefined);
  });
const serve = (t: import('node:test').TestContext, o: Record<string, unknown>) => {
  const server = require('../main/server').createServer({
    root,
    appRoot: root,
    schema: {},
    getSettings: () => ({}),
    list: () => [],
    customFields: () => [],
    getLive: () => ({ stat: null, dyn: null }),
    onCommand() {},
    ...o
  });
  t.after(() => server.close());
  return server;
};

test('43: many requests for one list cost one reading; a change of the records is seen at once; the answer is what it was', async (t: import('node:test').TestContext) => {
  let reads = 0,
    rows: Record<string, string>[] = [{ id: 'a', name: 'Ann', dateOfBirth: '1990-01-01', picture: 'data:image/png;base64,AAAA' }];
  const server = serve(t, {
      list: async () => {
        reads++;
        await wait(20);
        return rows;
      }
    }),
    port = await server.listen(0, '127.0.0.1');
  const all = await Promise.all(Array.from({ length: 40 }, () => get(port, '/api/list/drivers')));
  assert.equal(reads, 1);
  for (const r of all) assert.deepEqual(JSON.parse(r.text), [{ id: 'a', name: 'Ann', picture: 'data:image/png;base64,AAAA' }]);
  await get(port, '/api/list/drivers');
  assert.equal(reads, 1, 'kept for a moment');
  rows = [];
  server.changed();
  assert.deepEqual(JSON.parse((await get(port, '/api/list/drivers')).text), []);
  assert.equal(reads, 2);
});

test('43: a reading that was on its way when the records changed is not kept, and one that failed is not either', async (t: import('node:test').TestContext) => {
  let rows: { id: string }[] | null = [{ id: 'old' }];
  const server = serve(t, {
      list: async () => {
        const now = rows;
        await wait(40);
        if (!now) throw Error('busy');
        return now;
      }
    }),
    port = await server.listen(0, '127.0.0.1');
  const first = get(port, '/api/list/drivers');
  await wait(20);
  rows = null;
  server.changed();
  assert.equal((await get(port, '/api/list/drivers')).code, 400);
  await first;
  rows = [{ id: 'new' }];
  assert.deepEqual(JSON.parse((await get(port, '/api/list/drivers')).text), [{ id: 'new' }]);
});

test('43: one device that keeps asking is held back; this computer is not', async (t: import('node:test').TestContext) => {
  const strict = serve(t, { limitLoopback: true }),
    a = await strict.listen(0, '127.0.0.1');
  const codes: (number | undefined)[] = [];
  for (let i = 0; i < 130; i++) codes.push((await get(a, '/api/list/tracks')).code);
  assert(
    codes.slice(0, 120).every(c => c === 200),
    'far more than a page needs'
  );
  assert.equal(codes.at(-1), 429);
  const own = serve(t, {}),
    b = await own.listen(0, '127.0.0.1');
  for (let i = 0; i < 130; i++) assert.equal((await get(b, '/api/list/tracks')).code, 200);
});

test('43: a request of the window that changes records lets go of the lists; one that only reads does not', async () => {
  let changed = 0;
  const handlers: Record<string, () => Promise<unknown>> = {},
    ipcMain = { handle: (() => {}) as (n: string, f: () => unknown) => void };
  run(
    part('const CHANGES =', 'let pendingRestore'),
    {
      ipcMain,
      registerIpc: (n: string, f: () => Promise<unknown>) => (handlers[n] = f),
      appWork: { closing: false, run: async (f: () => unknown) => f() },
      ipcTrace: null,
      net: { server: { changed: () => changed++ } }
    },
    'null'
  );
  const writes = [
    'db:add',
    'db:update',
    'db:remove',
    'db:editor-save',
    'db:merge-drivers',
    'session:save',
    'session:correct',
    'session:remove'
  ];
  for (const n of [...writes, 'transfer:apply', 'backup:restore', 'custom:remove']) {
    const before = changed;
    ipcMain.handle(n, () => 1);
    assert.equal(await handlers[n](), 1);
    assert.equal(changed, before + 1, n);
  }
  const before = changed;
  for (const n of ['db:list', 'db:get', 'custom:list', 'live:get']) {
    ipcMain.handle(n, () => 1);
    await handlers[n]();
  }
  assert.equal(changed, before);
});

test('44: the plugin worker outlasts the 4 s the main process allows', async () => {
  const messages: { type: string }[] = [],
    driver = { connect: () => [], arm: () => [], disconnect() {} };
  const w = require('../main/plugintimingworker').create(
    { timing: driver },
    {},
    { inputs: ['lap'], channels: 1, outputs: [], simulation: false },
    (m: { type: string }) => messages.push(m)
  );
  await w.handle('connect', { connection: 'c', generation: 'g' });
  await wait(4050);
  assert.deepEqual(messages, [], 'a stall of 4 s is not the worker’s to end');
  await wait(900);
  assert.equal(messages[0]?.type, 'timing-lost', 'a main process that is gone still ends it');
  await w.close();
});

test('57: only the main window may use the microphone and choose a speaker; no window may use a camera', () => {
  const mayUse = run(part('const ALLOWED =', 'let unsavedSeq'), {}, 'mayUse') as (m: boolean, p: string, media: unknown[]) => boolean;
  assert.equal(mayUse(true, 'media', ['audio']), true);
  assert.equal(mayUse(true, 'speaker-selection', [undefined]), true);
  for (const media of [[], ['video'], ['audio', 'video'], ['unknown'], [undefined]])
    assert.equal(mayUse(true, 'media', media), false, String(media));
  assert.equal(mayUse(false, 'media', ['audio']), false);
  assert.equal(mayUse(false, 'speaker-selection', []), false);
  for (const p of ['geolocation', 'notifications', 'display-capture', 'midi']) assert.equal(mayUse(true, p, ['audio']), false, p);
  for (const p of ['serial', 'hid', 'fullscreen']) assert.equal(mayUse(false, p, []), true, p);
  // both handlers ask it, with the window that asks and the kinds of media
  const wired = part('session.setPermissionCheckHandler', 'session.setDevicePermissionHandler').replace(/\s+/g, '');
  assert(
    wired.includes('mayUse(isMain(wc),permission,[details?.mediaType])') &&
      /mayUse\(isMain\(wc\),permission,\(?details\)?\?\.mediaTypes\|\|\[\]\)/.test(wired),
    wired
  );
});

type QuitEvent = { preventDefault(): void };
function quitting({ drafts = [] as string[], response = 0, startupClosing = false, gone = false } = {}) {
  const log = { asked: 0, dialogs: 0, quits: 0, shutdowns: 0, exits: 0 },
    ipc = new Map<string, (...a: unknown[]) => void>(),
    on: Record<string, (e: QuitEvent) => void> = {},
    shutdown = {
      ready: false,
      run: async () => {
        log.shutdowns++;
        await wait(5);
        shutdown.ready = true;
      }
    };
  const wc = {
    isCrashed: () => false,
    isLoading: () => false,
    send: (_c: string, token: unknown) => {
      log.asked++;
      setTimeout(() => ipc.get('app:unsaved-reply')?.({ sender: wc }, token, drafts), 2);
    }
  };
  const win = {
    webContents: wc,
    isDestroyed: () => gone,
    isMinimized: () => false,
    show() {},
    on: (n: string, f: (e: QuitEvent) => void) => (on['win ' + n] = f)
  };
  const fire = (name: string) => {
    let stopped = false;
    on[name]({ preventDefault: () => (stopped = true) });
    return stopped;
  };
  const app = {
    on: (n: string, f: (e: QuitEvent) => void) => (on[n] = f),
    // as Electron: before-quit first, then the windows close
    quit: () => {
      log.quits++;
      if (!fire('before-quit') && !fire('win close')) log.exits++;
    }
  };
  const src =
    part('let unsavedSeq', 'async function createWindow') +
    'let quitWaiting=false,pluginSafety=Promise.resolve();' +
    main.slice(main.indexOf("app.on('before-quit'")).replace(/export \{\};?/, '');
  const m = run(
    src,
    {
      ipcMain: { on: (c: string, f: () => void) => ipc.set(c, f), removeListener: (c: string) => ipc.delete(c) },
      dialog: { showMessageBox: async () => (log.dialogs++, await wait(5), { response }), showErrorBox() {} },
      app,
      shutdown,
      startupClosing,
      startupFeedback: null,
      gotLock: true,
      mainWin: win,
      updateTimer: null,
      updateCheck: null,
      appWork: { stop() {} },
      pluginHost: null
    },
    '{closeGuard,quitNow}'
  ) as { closeGuard(w: unknown): void; quitNow(): void };
  m.closeGuard(win);
  return { log, app, m, fire };
}
test('58: quitting from the menu or the keyboard asks about unsaved changes, once', async () => {
  let q = quitting({ drafts: ['Layout editor'], response: 1 });
  q.app.quit();
  q.app.quit(); // (pressed twice)
  await wait(300);
  assert.deepEqual([q.log.dialogs, q.log.shutdowns, q.log.exits], [1, 0, 0], 'Cancel keeps the app open and working');
  q.app.quit();
  await wait(300);
  assert.equal(q.log.dialogs, 2, 'the next quit asks again');
  q = quitting({ drafts: ['Layout editor'], response: 0 });
  q.app.quit();
  await wait(300);
  assert.deepEqual([q.log.dialogs, q.log.shutdowns, q.log.exits], [1, 1, 1], 'Quit without saving: one question, one shutdown');
  q = quitting({ drafts: ['Layout editor'], response: 0 });
  q.fire('win close');
  await wait(300);
  assert.deepEqual([q.log.dialogs, q.log.shutdowns, q.log.exits], [1, 1, 1], 'closing the window asks once as well');
  q = quitting();
  q.app.quit();
  await wait(300);
  assert.deepEqual([q.log.dialogs, q.log.exits], [0, 1], 'nothing unsaved: no question');
});
test('58: a restore, a conversion or a restart that was confirmed, a failed start and a window that is gone are never held up', async () => {
  for (const o of [{}, { startupClosing: true }, { gone: true }]) {
    const q = quitting({ drafts: ['Layout editor'], response: 1, ...o });
    if (Object.keys(o).length) q.app.quit();
    else q.m.quitNow();
    await wait(300);
    assert.deepEqual([q.log.asked, q.log.dialogs, q.log.exits], [0, 0, 1], JSON.stringify(o));
  }
  assert.equal((main.match(/app\.relaunch\(\);\s*quitNow\(\);/g) || []).length, 3, 'conversion and both restores');
  assert(!/app\.relaunch\(\);\s*app\.quit\(\);/.test(main));
  assert(
    /quit: quitNow/.test(main) && /'--disable-plugins'\] \}\);\s*quit\(\);/.test(code('main/pluginipc.js')),
    'restart without plugins'
  );
});

test('85: importing a rescued race removes the race Home still offers, unless that one holds more or something else', async () => {
  const pass = (runId: string, extra = {}) => ({ runId, lane: 1, etUs: 1000000, result: 'win', ...extra });
  const go = async (kept: unknown[], key = 'run-1') => {
    let cleared = 0;
    const f = run(
      part('const clearImportedRace =', "bulkAccess.handle('transfer:apply'"),
      {
        lifecycle: {
          resume: async () => ({ v: 1, race: { storageRunId: key, drag: { storageRunId: key, state: { passes: kept } } } }),
          clearResume: async () => cleared++
        }
      },
      'clearImportedRace'
    ) as (b: unknown) => Promise<void>;
    await f({
      items: {
        sessions: [{ id: 's', rescueKey: 'run-1', standings: [] }],
        laps: [pass('a'), pass('b', { beams: [1, 2] })].map((p, i) => ({ ...p, sessionId: 's', id: 's-' + i }))
      }
    });
    return cleared;
  };
  assert.equal(await go([pass('a'), pass('b', { beams: [1] })]), 1, 'the same race');
  assert.equal(await go([pass('a')]), 1, 'fewer passes');
  assert.equal(await go([pass('a'), pass('b'), pass('c')]), 0, 'a pass run after the rescue');
  assert.equal(await go([pass('a'), pass('c')]), 0, 'as many passes, but another one');
  assert.equal(await go([pass('a'), pass('b', { result: 'loss' })]), 0, 'a decision changed after the rescue');
  assert.equal(await go([pass('a')], 'run-2'), 0, 'another race');
});

test('87: the import card gets the date the file was made, only when it is a date', () => {
  const at = /made: (typeof bundle\.exported[^\n]*?),\r?\n/.exec(main);
  assert.ok(at, 'made comes from bundle.exported');
  const made = (bundle: unknown) => run('', { bundle }, at![1]);
  assert.equal(made({ exported: '2026-11-17T10:00:00.000Z' }), '2026-11-17T10:00:00.000Z');
  for (const exported of [undefined, 'last week', 5, null, {}]) assert.equal(made({ exported }), '');
});

test('88: diagnostics leave out what was typed in the settings of a plugin, whatever the setting is called', () => {
  const { report } = require('../main/diagnostics');
  const plugin = {
    manifest: {
      id: 'club.relay',
      version: '1.2.0',
      settings: [
        { id: 'pw', type: 'text' },
        { id: 'port', type: 'number' },
        { id: 'mode', type: 'select', choices: ['fast', 'slow'] },
        { id: 'on', type: 'boolean' }
      ]
    },
    settings: { pw: 'hunter2', port: 8123, mode: 'fast', on: true, old: 'tok123' },
    state: 'failed',
    message: 'Login with hunter2 failed',
    logs: ['token=tok123', 'x']
  };
  for (const plugins of [[plugin], { error: '', plugins: [plugin] }]) {
    const text: string = report({ plugins }, '');
    assert(!text.includes('hunter2') && !text.includes('tok123'), text);
    for (const kept of ['club.relay', '1.2.0', '8123', '"fast"', '"on": true', 'failed', '[2 lines left out]'])
      assert(text.includes(kept), kept);
  }
  assert(report({ plugins: 'not available' }, '').includes('not available'));
  assert(report({ plugins: { error: 'broken' } }, '').includes('broken'));
  assert.equal(plugin.settings.pw, 'hunter2', 'the plugin itself is not touched');
});

test('89: the wordmark of a printed page keeps its viewBox', () => {
  const pdfAssets = run(
    part('let pdfAssetCache', 'function pdfRequest'),
    { fs, path, __dirname: path.join(root, 'main') },
    'pdfAssets'
  ) as (h: string) => string;
  assert.match(pdfAssets('<!--SF-PDF-WORDMARK-->'), /^<svg [^>]*viewBox="0 0 [\d.]+ [\d.]+"[^>]*>/);
});

test('90: a content pack takes ordinary words with a colon, and still refuses addresses and active markup however they are written', () => {
  const P = require('../main/contentpacks'),
    Theme = require('../renderer/theme');
  const pack = (description: string) => ({
    format: P.FORMAT || 'slotforge-content-pack',
    apiVersion: 1,
    manifest: { id: 'club.test', name: 'Club', version: '1.0.0', author: 'A', description, license: 'MIT', minAppVersion: '0.1.0' },
    items: {},
    themes: [{ id: 't', name: 'T', colors: { ...Theme.DEFAULT } }]
  });
  for (const v of [
    'Rule profile: Pro tree .400',
    'Rule profile:\nPro tree',
    'Race data: 0.400/1.2, both lanes',
    'Data: lane 1 and lane 2',
    'data: the times of tonight',
    'Settings file: ask the club',
    'Tree & lanes; 5 &lt; 6'
  ])
    assert.doesNotThrow(() => P.validate(pack(v), '1.0.0'), v);
  for (const v of [
    'javascript:alert(1)',
    'JaVaScRiPt : alert(1)',
    'java\nscript:alert(1)',
    'java\tscript:alert(1)',
    'java\u200bscript:alert(1)',
    'javascript&#58;alert(1)',
    'javascript&colon;alert(1)',
    'java&#x73;cript:alert(1)',
    'java&Tab;script:alert(1)',
    'java&amp;#115;cript:alert(1)',
    'myjavascript:alert(1)',
    'vbscript:x',
    'http://example.com',
    'see HTTPS : //example.com',
    'xhttps://example.com',
    'h&#116;tp://example.com',
    'ftp://x',
    'file:///secret.png',
    'FILE:\\secret',
    'file: /secret',
    'file:secret.png',
    'file:c:/secret.png',
    'fi\nle:///secret.png',
    'file&#58;//x',
    'data:text/html,x',
    'data: text/html;base64,AAAA',
    'DATA:TEXT/HTML,x',
    'da\nta:text/html,x',
    'data&colon;text/html,x',
    'data:,x',
    'data:;base64,AAAA',
    'data:foo/bar,x',
    'blob:null/1234',
    'BLOB: abc',
    'url(x)',
    'u\\72l(x)',
    'url&lpar;x)',
    'expression(alert(1))',
    '@import x',
    '&lt;img src=x onerror=alert(1)&gt;',
    '<b>',
    'C:\\pictures\\a.png',
    '\\\\server\\share'
  ])
    assert.throws(() => P.validate(pack(v), '1.0.0'), /not supported|Only embedded/, JSON.stringify(v));
  assert.throws(() => P.validate(pack('http://x'), '1.0.0'), /"description"/, 'it says which text');
});

test('96: a race that was left is gone for phones: no live race, no dial-ins, and open phones are told', async (t: import('node:test').TestContext) => {
  const live: { stat: unknown; dyn: unknown; closed?: boolean } = {
    stat: { raceId: 'r1' },
    dyn: { raceId: 'r1', drag: { dials: { open: true, rows: [{ id: 'e1', locked: false }] } } }
  };
  const getLive = run(`const getLive = ${/getLive: (\(\) => \([^\n]*?\)),\s*(?:\/\/[^\n]*)?\r?\n/.exec(main)![1]}`, { live }, 'getLive');
  const commands: unknown[] = [],
    server = serve(t, { getLive, onCommand: (c: unknown) => commands.push(c) }),
    port = await server.listen(0, '127.0.0.1'),
    dial = () => get(port, '/api/dial', 'POST', { entryId: 'e1', us: 1000000, raceId: 'r1', cid: 'abcd' });
  // the page of a phone, with a stand-in for the browser's EventSource
  const heard: Record<string, (e: { data?: string }) => void> = {};
  const win: import('node:vm').Context = {
    location: { hash: '#live' },
    fetch: (u: string, o: RequestInit) => fetch(`http://127.0.0.1:${port}${u}`, o),
    EventSource: class {
      readyState = 1;
      addEventListener(n: string, f: (e: { data?: string }) => void) {
        heard[n] = f;
      }
      close() {}
    },
    setTimeout,
    clearTimeout
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(root, 'renderer', 'webapi.js'), 'utf8'), win);
  let closed = 0;
  const off = win.api.onLiveClosed(() => closed++);
  heard.open({});
  assert.equal((await dial()).code, 200);
  live.closed = true;
  assert.equal((await dial()).code, 403);
  assert.equal(commands.length, 1);
  assert.deepEqual(JSON.parse((await get(port, '/api/live')).text), { stat: null, dyn: null, closed: true });
  assert.equal(closed, 0);
  heard.closed({ data: 'null' });
  assert.equal(closed, 1, 'told while the page is open');
  heard.open({});
  await wait(100);
  assert.equal(closed, 2, 'and when it comes back after a gap in the wifi');
  off();
  heard.closed({});
  assert.equal(closed, 2);
  // the race computer says it to the phones, as an event of its own
  const sent: unknown[][] = [],
    on: Record<string, (e: unknown) => void> = {},
    wc = {};
  run(
    'ipcMain.on(' + part("'live:closed',", "'home:changed',").replace(/ipcMain\.on\(\s*$/, ''),
    {
      ipcMain: { on: (n: string, f: (e: unknown) => void) => (on[n] = f) },
      safe: (_n: string, f: unknown) => f,
      mainWin: { webContents: wc },
      live: {},
      relay() {},
      net: { server: { broadcast: (...a: unknown[]) => sent.push(a) } }
    },
    'null'
  );
  on['live:closed']({ sender: {} });
  assert.equal(sent.length, 0, 'only the main window');
  on['live:closed']({ sender: wc });
  assert.deepEqual(sent, [['closed', null]]);
});

test('116: the Mac build script looks for the names the build makes', () => {
  const sh = fs.readFileSync(path.join(root, 'build-mac.command'), 'utf8'),
    name: string = require('../package.json').build.mac.artifactName;
  for (const ext of ['dmg', 'zip']) {
    const file = name.replace('${version}', '$version').replace('${arch}', 'universal').replace('${ext}', ext);
    assert(sh.includes(`$ROOT/dist/${file}"`), file);
  }
  assert(!/-mac\.(?:dmg|zip)/.test(sh), 'the old names are gone, also from its texts');
});
export type {};
