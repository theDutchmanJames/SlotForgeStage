'use strict';
// The fixes of the app-wide audit of 26 November 2026 (docs/audit-2026-11-26.md): each test names the finding it covers.
const tidy = require('./tidy.cjs');
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { code, has } = require('./source.cjs');

test('SQLite: after the worker crashed, the next request starts a new worker and opens the same database again', async (t: import('node:test').TestContext) => {
  const Database = require('../main/db'),
    Client = require('../main/sqlite-client'),
    { migrateCopy } = require('../main/sqlite-migration'),
    { forkCopy } = require('../main/sqlite-working');
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'timing-revive-'))),
    db = new Database(path.join(dir, 'source.json'));
  db.data.tracks = [{ id: 't', name: 'Circuit', lanes: 2 }];
  db.data.drivers = [{ id: 'd', name: 'James' }];
  db.data.slotcars = [{ id: 'c', model: 'GT3' }];
  db.saveNow();
  const copy = path.join(dir, 'copy'),
    work = path.join(dir, 'working');
  migrateCopy({ source: db.file, destination: copy });
  forkCopy(copy, work);
  const client = new Client();
  t.after(async () => {
    await client.close();
    await db.writesIdle();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const ask = () => client.referencePage('tracks', {});
  await client.openWorking(work);
  const before = await ask();
  await client.worker.terminate(); // (a crash: the worker is gone)
  await new Promise(r => setTimeout(r, 50));
  assert(client.failure, 'the crash is seen');
  assert.deepEqual(await ask(), before, 'the next request works, on the same database');
  assert.equal(client.failure, null);
});

test('Resume asks for the timing hardware before the interrupted race opens', () => {
  assert(has(code('renderer/draghome.js'), "if (b.id === 'resumego' && resume && resume.race) { return EventPages.bringBack(resume);"));
  assert(has(code('renderer/eventpages.js'), 'if (liveNow() || !(await timingReady())) return; state.race = {'));
});

test('two copies of the app share the backup folder: each keeps its own newest automatic backups and leaves the other one alone', async () => {
  const AB = require('../main/auto-backup.js');
  const dir = tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twocopies-'))),
    folder = path.join(dir, 'backups');
  let t = Date.parse('2026-11-01T19:00:00Z');
  const copy = (name: string) =>
    AB.createAutoBackup({
      settings: () => ({ autoBackup: { keep: 2, folder } }),
      defaultFolder: folder,
      stateFile: path.join(dir, name + '-state.json'),
      now: () => t,
      make: async (target: string) => fs.writeFileSync(target, name)
    });
  const a = copy('installed'),
    b = copy('portable');
  for (let k = 0; k < 4; k++) {
    await a.run('scheduled');
    t += 1000;
    await b.run('scheduled');
    t += 1000;
  }
  const left = fs.readdirSync(folder).map((n: string) => fs.readFileSync(path.join(folder, n), 'utf8'));
  assert.equal(left.filter((x: string) => x === 'installed').length, 2, 'the installed app keeps its 2');
  assert.equal(left.filter((x: string) => x === 'portable').length, 2, 'the portable app keeps its 2');
});

test('importing races that are already here skips them, so the same file twice does not double every race', () => {
  const T = code('renderer/transferui.js');
  assert(has(T, "(unseen.has(m) || (m.e === 'sessions' && m.how === 'id') ? 'skip'"));
  assert(has(T, 'already here</b> and skipped'));
});

test('the second screen: the slips of 2.5.1 and 2.5.2', () => {
  const W = require('../renderer/widgets.js');
  const [copy] = W.duplicateWidgets([{ id: 'a', type: 'name', lane: 0, x: 0, y: 0, w: 10, h: 10 }], null, 1000, 1000);
  assert.equal(copy.lane, 1, 'a copy of a widget is for the other lane');
  const lv = code('renderer/liveview.js');
  assert(
    has(lv, "if (second && page === 'home' && live()) return go('timing');"),
    'the second screen leaves Home when the race data arrives later'
  );
  assert(has(lv, 'api.onSettingsChanged(() => {'), 'and follows the theme');
  assert(has(code('main/main.js'), "liveWin.webContents.send('settings:changed');"));
});

test('hardware: locks, watchdog, heartbeats, a lost device connects itself again', () => {
  assert(has(code('renderer/trackmate.js'), 'L.lastDataAt ='));
  assert(has(code('renderer/hardwareui.js'), "const tmLocked = () => typeof raceKept === 'function' && raceKept();"));
  assert(has(code('main/plugintiming.js'), 'this.clock() - this.lastAlive > 4000'));
  const HD = require('../renderer/hwdetect.js');
  const info = { usbVendorId: 1, usbProductId: 2 },
    settings = { tmDevice: { vid: 1, pid: 2 } };
  assert.equal(
    HD.decide(settings, info, { chosen: 'trackmate', open: false, racing: true }).action,
    'connect',
    'in a race too: it may be connected later'
  );
  assert.equal(
    HD.decide(settings, info, { chosen: 'trackmate', open: false, racing: true, faulted: true }).action,
    'connect',
    'and the device a race lost'
  );
  assert.equal(
    HD.decide(settings, info, { chosen: 'stage', open: false, racing: true }).action,
    'none',
    'never another one than the race uses'
  );
});

test('the delete question names the race setups that use an item', () => {
  assert(has(code('renderer/database/manager.js'), "f.type === 'ref' && f.ref === e"));
});

test('Live screens and phones: commands for the right race, logins that last, private settings', async () => {
  const S = require('../main/server.js'),
    cmd = (o: object) => S.cleanCommand({ type: 'drag', op: 'arm', run: 'r1', ...o });
  assert.equal(cmd({ raceId: 'abc123' }).raceId, 'abc123');
  assert.equal(cmd({ raceId: '<x>' }).raceId, undefined, 'only a plain race id is passed on');
  assert.equal(cmd({ cid: 'abc123' }).cid, 'abc123');
  assert.equal(cmd({ cid: '<b>' }).cid, undefined);
  for (const type of ['start', 'pause', 'yellow', 'penalty', 'pad', 'review'])
    assert.equal(S.cleanCommand({ type }), null, 'a command of the lap app');
  const view = code('renderer/liveview.js');
  assert(has(view, 'if (held.length < 200) held.push(d);'), 'messages during a resync are kept');
  assert(
    has(view, 'const out = { ...cmd, ...(raceId ? { raceId } : {}), cid };') &&
      has(
        code('renderer/dragphone.js'),
        "if (['arm', 'abort', 'accept', 'rerun', 'foul', 'bye', 'repair'].includes(D.dphOp)) cmd.run = f.runId;"
      ),
    'a command is about one race and one run (the race window refuses it for another: drag-remote.test.ts)'
  );
  const web = code('renderer/webapi.js');
  assert(has(web, 'retryT = setTimeout(stream, retryMs);'), 'a closed stream is made again');
  assert(has(code('main/main.js'), "relay('live:push', d, e.sender);"), 'not echoed to the race window');
  // logins: 12 h after the last use, and kept over a restart of the server
  const http = require('node:http'),
    tokens = new Map(),
    settings = { netPassword: 'pw', netPort: 9, autoBackup: { folder: 'C:/x' }, exportFolder: 'C:/y', theme: 'dark' };
  const serve = () => {
    const sv = S.createServer({
      getSettings: () => settings,
      schema: {},
      getLive: () => ({}),
      list: async () => [],
      customFields: async () => [],
      onCommand: async () => {},
      root: path.join(__dirname, '..', 'renderer'),
      appRoot: path.join(__dirname, '..'),
      failDelay: 1,
      lockMs: 1,
      tokenMs: 400,
      tokens
    });
    return sv.listen(0, '127.0.0.1').then((port: number) => ({ sv, port }));
  };
  const req = (port: number, method: string, p: string, data?: unknown): Promise<{ code: number | undefined; body: any }> =>
    // any: wire data
    new Promise((resolve, reject) => {
      const body = data ? JSON.stringify(data) : '';
      const q = http.request(
        {
          host: '127.0.0.1',
          port,
          path: p,
          method,
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            Host: '127.0.0.1:' + port,
            Origin: 'http://127.0.0.1:' + port
          }
        },
        (res: import('node:http').IncomingMessage) => {
          let t = '';
          res.on('data', (c: Buffer) => (t += c));
          res.on('end', () => resolve({ code: res.statusCode, body: JSON.parse(t || '{}') }));
        }
      );
      q.on('error', reject);
      q.end(body);
    });
  const wait = (ms: number) => new Promise(f => setTimeout(f, ms));
  let { sv, port } = await serve();
  try {
    const got = (await req(port, 'GET', '/api/settings')).body;
    assert.deepEqual(Object.keys(got), ['theme'], 'no password, network, backup or folder settings for a phone');
    const token = (await req(port, 'POST', '/api/auth', { password: 'pw' })).body.token;
    for (let i = 0; i < 3; i++) {
      await wait(250);
      assert.equal(
        (await req(port, 'POST', '/api/command', { token, cmd: { type: 'drag', op: 'arm', run: 'r1' } })).code,
        200,
        'used within the time: still logged in'
      );
    }
    await sv.close();
    ({ sv, port } = await serve());
    assert.equal(
      (await req(port, 'POST', '/api/command', { token, cmd: { type: 'drag', op: 'arm', run: 'r1' } })).code,
      200,
      'a new server (a network setting changed) keeps the login'
    );
    await wait(500);
    assert.equal(
      (await req(port, 'POST', '/api/command', { token, cmd: { type: 'drag', op: 'arm', run: 'r1' } })).code,
      401,
      'unused for longer: logged out'
    );
  } finally {
    await sv.close();
  }
});

test('Speed: paint in two phases', () => {
  const canvas = code('renderer/canvas.js');
  assert(has(canvas, 'fits.forEach(([n, fit]) => protect(n, fit));'), 'widgets are written first, then fitted');
});

test('Safety nets (2.5.2) and the follow-up audit: a held clock, rescued results, writes counted', () => {
  const LS = require('../renderer/liveshare.js');
  const V = LS.viewer();
  V.freeze(500);
  assert.equal(V.clock(9999), 500, 'held');
  V.freeze(null);
  assert.equal(V.clock(9999), 9999);
  // a rescued race is skipped on import when it was saved here after all; the links it keeps stay
  const T = require('../main/transfer.js');
  const bundle = {
    format: T.FORMAT,
    fileVersion: 1,
    items: {
      sessions: [{ id: 'rescued-1', rescueKey: 'run-1', setupName: 'Club night', standings: [{ driverId: 'd1' }] }],
      laps: [{ id: 'l1', sessionId: 'rescued-1', driverId: 'd1' }]
    },
    keep: { drivers: { d1: 'd1' } }
  };
  const mk = (sessions: (SF.Session & { standings: SF.Standing[] })[]) => ({
    data: {
      sessions,
      laps: [],
      customFields: {},
      ...Object.fromEntries(T.ORDER.filter((e: string) => e !== 'sessions' && e !== 'laps').map((e: string) => [e, []]))
    },
    saveNow() {}
  });
  const here = mk([{ id: 's9', saveKey: 'run-1', standings: [] }]);
  T.apply(here, bundle);
  assert.equal(here.data.sessions.length, 1, 'saved here after all: not added twice');
  assert.equal(here.data.laps.length, 0);
  const elsewhere = mk([]);
  T.apply(elsewhere, bundle);
  assert.equal(elsewhere.data.sessions.length, 1);
  assert.equal(elsewhere.data.sessions[0].standings[0].driverId, 'd1', 'the driver link is kept, not blanked');
  const planned = T.plan(bundle, [], {});
  assert.equal(planned.bundle.keep.drivers.d1, 'd1', 'Import keeps the links the file names');
  // every editor save is a write (JSON storage too); SQLite keeps its error when it cannot reopen
  assert(has(code('main/preload.js'), 'writeEpoch++; // (follow-up audit 2026-11: every add, update and remove is a write'));
  assert(has(code('main/sqlite-client.js'), 'this.failure = x;'));
  assert(
    has(code('main/main.js'), "if (typeof bulkStorage.assertExportTarget === 'function') bulkStorage.assertExportTarget(filePath);"),
    'checked before the old backup is moved'
  );
});
