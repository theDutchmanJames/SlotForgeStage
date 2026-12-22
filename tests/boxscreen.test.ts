const vm = require('vm'), fs = require('fs'), path = require('path');
/** The records of the api stand-in, by kind. */
type FakeStore = Record<string, { id: string }[]>;
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
let fails = 0, reachedEnd = false;
process.on('exit', code => { if (code === 0 && !reachedEnd) { console.log('FAIL the test stopped before its end (something waited for ever)'); process.exitCode = 1; } });
process.on('unhandledRejection', (e: unknown) => { console.log('UNHANDLED:', (e as Error).stack || (e as Error).message); process.exit(1); });
// (the stand-in does not read html: when the whole editor is drawn again, the parts inside it are given the html that the real page would have, as the real page does)
const parts = ['ro-pool', 'ro-hold', 'ro-grid', 'ro-remarks', 'ro-names', 'ro-groups', 'ro-how', 'ro-genopts', 'ro-msg'];
const syncParts = (html: string) => parts.forEach(id => {
  const open = html.indexOf(`id="${id}"`); if (open < 0) return;
  const start = html.indexOf('>', open) + 1, tag = /<(\w+)/.exec(html.slice(html.lastIndexOf('<', open)))![1], re = new RegExp(`<(/?)${tag}\\b`, 'g'); re.lastIndex = start;
  let depth = 1, m, end = html.length; while ((m = re.exec(html))) { depth += m[1] ? -1 : 1; if (depth === 0) { end = m.index; break; } }
  const el = (els)[id] || ((els)[id] = mk()); el.innerHTML = html.slice(start, end); if (id === 'ro-msg') el.textContent = '';
});
const mk = (id?: string) => new Proxy({ innerHTML: '', style: {}, dataset: {}, hidden: false, value: '', checked: false, disabled: false, classList: { add() {}, remove() {}, toggle() {} } },
  { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()), set: (t, k, v) => { (t as Record<string | symbol, unknown>)[k] = v; if (id === 'setupmgr' && k === 'innerHTML') syncParts(String(v)); return true; } });
const els: Record<string, SF.ScreenTestElement> = {};
const keyListeners = new Set(); const document = { addEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.add(f); }, removeEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.delete(f); }, querySelector: () => mk(), querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => (els)[id] || ((els)[id] = mk(id)), documentElement: { dataset: {}, style: { setProperty() {} } }, body: { contains: () => true }, createElement: () => mk() };
const store = {
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }, { id: 't4', name: 'Big track', lanes: 4 }],
  drivers: [{ id: 'd1', name: 'Alex', nickname: 'Speedy', callsign: 'Alpha', flag: 'NL', avatar: 'av1' }, { id: 'd2', name: 'Sam' }, { id: 'd3', name: 'Kim' }, { id: 'd4', name: 'Lee' }],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })), racesetups: [], rotationsetups: [], teams: [], weathersystems: [], fuelrules: [{ id: 'f1', name: 'Standard', tank: 100, perLap: 2, rate: 10, empty: 'retire' }], layouts: [], rowdesigns: [], sessions: [], laps: []
};
const saved = [], writes = [];
const sent: SF.ScreenTestSent<any, any> = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] }, cmds = []; // any: wire data (the static part as the app shares it, parsed JSON); any: wire data (the merged state, parsed JSON); what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const api: any = { liveStatic: (s: unknown) => { sent.stat = JSON.parse(JSON.stringify(s)); sent.dyn = null; sent.last = null; }, livePush: (d: unknown) => { const m: unknown = JSON.parse(JSON.stringify(d)); sent.last = m; sent.log.push(m); sent.n++; const r = merge(sent.dyn, m); if (r.ok) { if (!r.stale) sent.dyn = r.state; } else { sent.dyn = null; sent.gaps++; } }, // any: test fake (the app interface the page calls: its members are wrapped and added by name below)
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })), onLive: (f: SF.ScreenTestListener) => { cbs.dyn.push(f); return () => {}; }, onLiveStatic: (f: SF.ScreenTestListener) => { cbs.stat.push(f); return () => {}; }, liveOpen: async () => ({ second: true }), liveCommand: (c: unknown) => { cmds.push(c); cbs.cmd.forEach((f) => f(JSON.parse(JSON.stringify(c)))); }, onCommand: (f: SF.ScreenTestListener) => { cbs.cmd.push(f); return () => { cbs.cmd = cbs.cmd.filter((x) => x !== f); }; },
  schema: async () => schema, getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.', timingHw: 'mega', mgBoard: 'nano' }), setSettings: async (p: Record<string, unknown>) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }), dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify((store as FakeStore)[e] || [])), customFields: async () => [], linkedLaps: async () => 0,
  saveSession: async (s: unknown, l: unknown) => { saved.push([s, l]); },
  add: async (e: string, item: Record<string, unknown>) => { const row = { ...item, id: 'N' + ((store as FakeStore)[e].length + 1) }; (store as FakeStore)[e].push(row); writes.push(['add', e, JSON.parse(JSON.stringify(item))]); return row; },
  update: async (e: string, id: unknown, p: Record<string, unknown>) => { writes.push(['update', e, id, JSON.parse(JSON.stringify(p))]); const r = (store as FakeStore)[e].find((x) => x.id === id)!; Object.assign(r, p); return r; },
  remove: async (e: string, id: unknown) => { writes.push(['remove', e, id]); (store as FakeStore)[e] = (store as FakeStore)[e].filter((x) => x.id !== id); } };
// the file that keeps a race that is running (the main program writes it next to the database)
const kept = { snap: null, saves: 0, clears: 0 };
api.saveResume = async (snap: unknown) => { kept.snap = JSON.parse(JSON.stringify(snap)); kept.saves++; return true; }; api.getResume = async () => (kept.snap ? JSON.parse(JSON.stringify(kept.snap)) : null); api.clearResume = async () => { kept.snap = null; kept.clears++; return true; };
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = { ...console, expected: false, seen: 0, error: (...a: unknown[]) => { if (appConsole.expected) { appConsole.seen++; return; } console.log('FAIL the app reported an error: ' + a.map(x => (x && (x as Error).stack) || x).join(' ').slice(0, 300)); fails++; } };
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) { const f = api[k]; if (typeof f === 'function') api[k] = (...x: unknown[]) => { x.forEach(v => { if (typeof v !== 'function') structuredClone(v); }); return f(...x); }; }
const timers = new Set<ReturnType<typeof setInterval>>(); // (every timer of the app: a race that is dropped by the test, without finishing, would keep its timer)
const ctx = vm.createContext({ document, api, console: appConsole, Intl, URL, Image: function () {}, confirm: () => true, alert() {}, setTimeout, clearTimeout, setInterval: (f: () => void, ms: number) => { const t = setInterval(f, ms); timers.add(t); return t; }, clearInterval, performance });
ctx.__ready = true; ctx.window = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand(['listnum.js', 'bop.js', 'weather.js', 'tyretemperature.js', 'tyrewear.js', 'safetycar.js', 'pushsave.js', 'racelimit.js', 'endurance.js', 'failures.js', 'damage.js', 'multiclass.js', 'virtualrival.js', 'engine.js', 'heats.js', 'rotation.js', 'championship.js', 'champpoints.js', 'season.js', 'tokens.js', 'speed.js', 'distance.js','stats.js','homestats.js','carstats.js','viewset.js','picture.js','uiscale.js','depth.js','theme.js','banner.js', 'icons.js', 'delta.js','avatars.js', 'picmemo.js', 'weatherwidgets.js', 'tyrewidgets.js', 'pacewidgets.js', 'boardorder.js', 'strategywidgets.js', 'pitwidgets.js', 'allinone.js', 'chartextras.js', 'chartwidgets.js', 'widgets.js', 'frame.js', 'laphighlights.js', 'widgetview.js', 'backdrop.js','audiocalls.js','announcer.js','sound.js', 'timing.js', 'rows.js', 'richtext.js', 'racereport.js', 'report.js', 'canvas.js', 'liveshare.js','widgetpreview.js', 'review.js', 'adjustpad.js', 'adjustui.js', 'dirfolder.js', 'penaltyui.js', 'rotationwords.js', 'championshipwords.js', 'rotationdrag.js','padui.js','livegrid.js', 'homegrid.js', 'drivergrid.js', 'homecards.js', 'liveview.js', 'setupwords.js', 'systemwords.js', 'formui.js', 'railform.js', 'temperatureeditor.js', 'database.js', 'landing.js', 'race.js', 'undo.js', 'editordata.js', 'editor.js', 'charteditor.js','tokenui.js', 'bopui.js', 'enduranceui.js', 'damageui.js', 'weatherui.js', 'tyreui.js', 'pushsaveui.js', 'virtualrivalui.js', 'rotationui.js', 'championshipui.js', 'audiostudio.js','audioedit.js','widgetbuilder.js','transferui.js','themeui.js','hardware.js','trackmate.js','hardwareui.js', 'dsui.js', 'megalink.js', 'megarace.js', 'app.js'])) vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx), E = (id: string) => document.getElementById(id);
const say = (m: string, c: boolean, extra?: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (!c && extra ? '  [' + extra + ']' : '')); if (!c) fails++; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (cond: () => unknown, ms = 8000) => { for (let t = 0; t < ms && !cond(); t += 25) await wait(25); };
const key = (k: string) => run<{ key(e: object): unknown }>('live').key({ key: k, target: { matches: () => false }, preventDefault() {} });
const phase = () => run<string>('live.phase');
const rows = (...ids: number[]) => ids.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));
const openRace = async (setup: Record<string, unknown>, track: unknown, r: unknown, extra: Record<string, unknown> = {}) => { setup = { restartAfterRed: 'resume', ...setup }; run(`state.speed=40; state.autoFinalize = true; state.race=${JSON.stringify({ setup, track, rows: r, ...extra })}; state.tab='race'`); await run('render()'); await wait(30); };
const eng = () => run<SF.Race>('live.engine()');


(async () => {
  await wait(50);
  // (1.1.0) The old SlotForge box (timingHw 'arduino', ArduinoBox and ArduinoRace) is retired: SlotForge Nano, Uno and Mega are one interface, timingHw 'mega'
  // (SlotMega, SlotMegaRace). What the race screen does with the timing hardware in general is checked here through the SlotForge board (a Nano); what the
  // board itself is told (the lights, the power, the keep-alive) is megarace's own business (tests/slotmega.test.ts).
  store.tracks = [{ id: 't1', name: 'Two lanes', lanes: 2 }];
  const tx: string[] = []; ctx.__tx = tx;
  const sentNow = () => tx.splice(0).join(' ');
  let boardMs = 1000;
  const hit = (lane: number) => run(`SlotMega.link.feed(Array.from(${JSON.stringify(`X ${lane + 1} 0 ${(boardMs += 500)}\n`)}, c => c.charCodeAt(0)))`);
  const lapsOf = () => JSON.stringify(eng().cars.map((c: SF.Car) => c.laps.length));
  const setup = { id: 's1', name: 'Race', sessionType: 'race', laps: 3, endRule: 'all', startPower: 'on' };
  const unbound = () => run('live.mega') === undefined || run('live.mega') === null;

  // ---- a race without the board connected: nothing is bound ----
  await openRace(setup, store.tracks[0], rows(1, 2));
  say('with the SlotForge board chosen but not connected the race binds nothing to it', unbound());
  run('live.leave && live.leave()'); await wait(20);

  // ---- a race with the board connected ----
  run("SlotMega.link.setSender(b => __tx.push(String.fromCharCode.apply(null, Array.from(b)).trim())); SlotMega.link.setConnected(true)");
  await openRace(setup, store.tracks[0], rows(1, 2));
  say('the race binds to the connected SlotForge board, and tells it something when it opens', !unbound() && sentNow() !== '');
  say('...and the status line of the race names the board (a Nano) as connected', String(E('tmstatus').textContent || '').includes('SlotForge Nano connected'), String(E('tmstatus').textContent));
  hit(0); await wait(20);
  say('a crossing before the start does nothing', eng().cars[0].laps.length === 0);
  key(' '); await until(() => phase() === 'countdown', 3000);
  await until(() => phase() === 'running', 12000); await wait(60);
  hit(0); await wait(30); hit(1); await wait(30); hit(0); await wait(30);
  say('crossings from the board count laps (lane 1 twice, lane 2 once)', lapsOf() === '[2,1]', lapsOf());
  run('live.leave && live.leave()'); await wait(30);
  say('leaving the race screen lets go of the board', unbound());
  hit(0); await wait(20);
  say('...and a crossing after that is not heard by the race any more', lapsOf() === '[2,1]', lapsOf());

  // ---- 1.39.0: one timing hardware at a time. The board is connected, but the Trackmate (or nothing) was chosen: the race does not bind to it and does not touch it ----
  for (const other of ['trackmate', 'none']) {
    run(`state.settings.timingHw = '${other}'`); sentNow();
    await openRace(setup, store.tracks[0], rows(1, 2));
    say(`1.39.0: with ${other === 'none' ? 'no timing hardware' : 'the Trackmate'} chosen a connected SlotForge board is left alone: nothing is bound and nothing is sent to it`, unbound() && sentNow() === '');
    key(' '); await until(() => phase() === 'countdown', 3000); await until(() => phase() === 'running', 12000); await wait(40);
    hit(0); await wait(30);
    say('...and its crossings do not count laps', lapsOf() === '[0,0]');
    say('...the status line names the hardware that was chosen', other === 'none' ? String(E('tmstatus').textContent).includes('No timing hardware chosen') : String(E('tmstatus').textContent).includes('Trackmate not connected'), String(E('tmstatus').textContent));
    run('live.leave && live.leave()'); await wait(20);
  }
  run("state.settings.timingHw = 'arduino'"); sentNow();
  await openRace(setup, store.tracks[0], rows(1, 2));
  say('1.1.0: the retired SlotForge box chosen is no timing hardware: the connected SlotForge board is left alone', unbound() && sentNow() === '' && String(E('tmstatus').textContent).includes('No timing hardware chosen'), String(E('tmstatus').textContent));
  run('live.leave && live.leave()'); await wait(20);
  run("state.settings.timingHw = 'mega'"); sentNow();
  const marks: string[] = []; E('tmstatus').classList = { add() {}, remove() {}, toggle: (c: string, on: boolean) => marks.push(c + ':' + on) }; // (the page of the test only records the class)
  await openRace(setup, store.tracks[0], rows(1, 2));
  say('...and with the SlotForge board chosen it is bound again', !unbound());
  say('...its status line has no red mark while the board is connected', marks.length > 0 && marks[marks.length - 1] === 'hwwarn:false', marks.join());
  run('SlotMega.link.setConnected(false)'); await wait(10);
  say('...and when the board goes away the status line says so, in red', String(E('tmstatus').textContent).includes('SlotForge Nano not connected') && marks[marks.length - 1] === 'hwwarn:true', String(E('tmstatus').textContent) + ' ' + marks.join());
  run('live.leave && live.leave()'); await wait(20);

  // ---- 2.2.5: losing the timing hardware mid-race is a timing fault, as it is for DS, Parallel Port and plugins ----
  E('tmstatus').classList = { add() {}, remove() {}, toggle() {} };
  run('SlotMega.link.setConnected(true)');
  await openRace(setup, store.tracks[0], rows(1, 2)); sentNow();
  key(' '); await until(() => phase() === 'countdown', 3000); await until(() => phase() === 'running', 12000); await wait(40);
  run('SlotMega.link.setConnected(false)'); await wait(20);
  say('2.2.5: a SlotForge board that disconnects mid-race red-flags the race and asks for a manual restart (naming the board)', eng().flag === 'red' && /SlotForge Nano: Disconnected/.test(String(E('msg').textContent)), String(E('msg').textContent));
  run('live.actions.red()'); await wait(60);
  say('...a restart waits until the board is connected again', eng().flag === 'red' && /SlotForge Nano is not connected/.test(String(E('msg').textContent)), String(E('msg').textContent));
  run('SlotMega.link.setConnected(true)'); run('live.actions.red()'); await until(() => phase() === 'running' && eng().flag !== 'red', 12000); await wait(80);
  say('...and goes when it is', phase() === 'running' && eng().flag !== 'red');
  run('live.leave && live.leave()'); await wait(20);
  run('SlotMega.link.setConnected(true)');
  await openRace(setup, store.tracks[0], rows(1, 2)); run('SlotMega.link.setConnected(false)'); await wait(20);
  say('...a board that goes away before the start is only shown on the status line (no flag, the race has not begun)', phase() === 'ready' && eng().flag !== 'red');
  run('live.leave && live.leave()'); await wait(20);
  run("state.settings.timingHw = 'trackmate'"); run('Trackmate.link.setConnected(true)');
  await openRace(setup, store.tracks[0], rows(1, 2));
  key(' '); await until(() => phase() === 'countdown', 3000); await until(() => phase() === 'running', 12000); await wait(40);
  run('Trackmate.link.setConnected(false)'); await wait(20);
  say('2.2.5: a Trackmate that disconnects mid-race red-flags the race too', eng().flag === 'red' && /Trackmate: Disconnected/.test(String(E('msg').textContent)), String(E('msg').textContent));
  run('live.leave && live.leave()'); await wait(20);
  run("state.settings.timingHw = 'mega'");

  timers.forEach((t) => clearInterval(t));
  reachedEnd = true;
  console.log(fails ? 'FAILED' : 'ALL BOX SCREEN TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
