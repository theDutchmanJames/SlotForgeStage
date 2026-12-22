const vm = require('vm'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
let fails = 0, reachedEnd = false;
process.on('exit', code => { if (code === 0 && !reachedEnd) { console.log('FAIL the test stopped before its end (something waited for ever)'); process.exitCode = 1; } });
process.on('unhandledRejection', (e: unknown) => { console.log('UNHANDLED:', (e as Error).stack || (e as Error).message); process.exit(1); });
/** The stand-in page (document): every element it gives is a stand-in. */
interface DistTestDocument {
  addEventListener(t: string, f: unknown): void;
  removeEventListener(t: string, f: unknown): void;
  querySelector(sel?: string): SF.ScreenTestElement;
  querySelectorAll(sel?: string): SF.ScreenTestElement[];
  getElementById(id: string): SF.ScreenTestElement;
  documentElement: { dataset: Record<string, string>; style: { setProperty(): void } };
  body: { contains(): boolean };
  createElement(tag?: string): SF.ScreenTestElement;
}
/** A race setup as this test builds it (dsetup, ssetup, tsetup, hsetup, oset): its id is read, the rest is passed on to the app. */
interface DistTestSetup { id: string; [field: string]: unknown }
/** What a heat that is done leaves behind for the next one, in the live static message (sent.stat.prior). */
interface DistTestPrior { p: number; laps: number; valid: number[]; best: number; pts: number; dist?: number }
/** The static part of the live link (api.liveStatic), as a plain JSON copy: who is who, and what earlier heats left behind. */
interface DistTestLiveStatic { roster: { driverName: string }[]; prior: DistTestPrior[] }
/** The live state (the messages of api.livePush put together): the order over all heats, [participant, measure] each. */
interface DistTestLiveDynamic { heat: { ovBy: string; order: (number | null)[][] } }
/** A saved standing of this test's races: the fields of a race by distance, of teams and of heats are read without a check (the race of each check has them). */
interface DistTestStanding extends SF.Standing { measure?: string; score: number; timeAll: number; finalName?: string; finalDist: number; heatScore: number }
/** A result as api.saveSession is given it, with its standings (always there in a race this test saves). */
interface DistTestSavedSession extends SF.SessionFields { standings: DistTestStanding[]; scoring: { lapsFirst: boolean; byDistance: boolean } }
/** The snapshot of a running heat race the app keeps for a restart (api.saveResume): the heat's memo of the drivers who raced (read without a check: the race of that check is a heat race). */
interface DistTestKeptSnap { heat: { memoBy: [unknown, { laps: unknown[]; n: number }][] } }
// (the stand-in does not read html: when the whole editor is drawn again, the parts inside it are given the html that the real page would have, as the real page does)
const parts = ['ro-pool', 'ro-hold', 'ro-grid', 'ro-remarks', 'ro-names', 'ro-groups', 'ro-how', 'ro-genopts', 'ro-msg'];
const syncParts = (html: string) => parts.forEach(id => {
  const open = html.indexOf(`id="${id}"`); if (open < 0) return;
  const start = html.indexOf('>', open) + 1, tag = /<(\w+)/.exec(html.slice(html.lastIndexOf('<', open)))![1], re = new RegExp(`<(/?)${tag}\\b`, 'g'); re.lastIndex = start;
  let depth = 1, m, end = html.length; while ((m = re.exec(html))) { depth += m[1] ? -1 : 1; if (depth === 0) { end = m.index; break; } }
  const el = els[id] || (els[id] = mk()); el.innerHTML = html.slice(start, end); if (id === 'ro-msg') el.textContent = '';
});
const mk = (id?: string): SF.ScreenTestElement => new Proxy({ innerHTML: '', style: { setProperty() {} }, dataset: {}, hidden: false, value: '', checked: false, disabled: false, classList: { add() {}, remove() {}, toggle() {} } },
  { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()), set: (t, k, v) => { (t as Record<string | symbol, unknown>)[k] = v; if (id === 'setupmgr' && k === 'innerHTML') syncParts(String(v)); return true; } });
const els: Record<string, SF.ScreenTestElement> = {};
const keyListeners = new Set(); const document: DistTestDocument = { addEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.add(f); }, removeEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.delete(f); }, querySelector: () => mk(), querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk(id)), documentElement: { dataset: {}, style: { setProperty() {} } }, body: { contains: () => true }, createElement: () => mk() };
const store: Record<string, Record<string, unknown>[]> = {
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }, { id: 't4', name: 'Big track', lanes: 4 }],
  drivers: [{ id: 'd1', name: 'Alex', nickname: 'Speedy', callsign: 'Alpha', flag: 'NL', avatar: 'av1' }, { id: 'd2', name: 'Sam' }, { id: 'd3', name: 'Kim' }, { id: 'd4', name: 'Lee' }],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })), racesetups: [], rotationsetups: [], teams: [], weathersystems: [], fuelrules: [{ id: 'f1', name: 'Standard', tank: 100, perLap: 2, rate: 10, empty: 'retire' }], layouts: [], rowdesigns: [], sessions: [], laps: []
};
const saved: [DistTestSavedSession, SF.NewLap[]][] = [], writes = [];
const sent: SF.ScreenTestSent<DistTestLiveStatic | null, DistTestLiveDynamic | null> = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] }, cmds = []; // what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const api: SF.X5FakeApi = { liveStatic: (s: unknown) => { sent.stat = JSON.parse(JSON.stringify(s)); sent.dyn = null; sent.last = null; }, livePush: (d: unknown) => { const m: unknown = JSON.parse(JSON.stringify(d)); sent.last = m; sent.log.push(m); sent.n++; const r = merge(sent.dyn, m); if (r.ok) { if (!r.stale) sent.dyn = r.state; } else { sent.dyn = null; sent.gaps++; } }, // the app interface; the test wraps and replaces its calls
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })), onLive: (f: (m: unknown) => void) => { cbs.dyn.push(f); return () => {}; }, onLiveStatic: (f: (m: unknown) => void) => { cbs.stat.push(f); return () => {}; }, liveOpen: async () => ({ second: true }), liveCommand: (c: unknown) => { cmds.push(c); cbs.cmd.forEach(f => f(JSON.parse(JSON.stringify(c)))); }, onCommand: (f: (c: unknown) => void) => { cbs.cmd.push(f); return () => { cbs.cmd = cbs.cmd.filter(x => x !== f); }; },
  schema: async () => schema, getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }), setSettings: async (p: Partial<SF.Settings>) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }), dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])), customFields: async () => [], linkedLaps: async () => 0,
  saveSession: async (s: DistTestSavedSession, l: SF.NewLap[]) => { saved.push([s, l]); },
  add: async (e: string, item: Record<string, unknown>) => { const row = { ...item, id: 'N' + (store[e].length + 1) }; store[e].push(row); writes.push(['add', e, JSON.parse(JSON.stringify(item))]); return row; },
  update: async (e: string, id: string, p: Record<string, unknown>) => { writes.push(['update', e, id, JSON.parse(JSON.stringify(p))]); const r = store[e].find(x => x.id === id); Object.assign(r!, p); return r; },
  remove: async (e: string, id: string) => { writes.push(['remove', e, id]); store[e] = store[e].filter(x => x.id !== id); } };
// the file that keeps a race that is running (the main program writes it next to the database)
const kept: { snap: DistTestKeptSnap | null; saves: number; clears: number } = { snap: null, saves: 0, clears: 0 };
api.saveResume = async (snap: unknown) => { kept.snap = JSON.parse(JSON.stringify(snap)); kept.saves++; return true; }; api.getResume = async () => (kept.snap ? JSON.parse(JSON.stringify(kept.snap)) : null); api.clearResume = async () => { kept.snap = null; kept.clears++; return true; };
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = { ...console, expected: false, seen: 0, error: (...a: unknown[]) => { if (appConsole.expected) { appConsole.seen++; return; } console.log('FAIL the app reported an error: ' + a.map(x => (x && (x as Error).stack) || x).join(' ').slice(0, 300)); fails++; } };
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) { const f = api[k]; if (typeof f === 'function') api[k] = (...x: unknown[]) => { x.forEach(v => { if (typeof v !== 'function') structuredClone(v); }); return f(...x); }; }
const timers = new Set<ReturnType<typeof setInterval>>(); // (every timer of the app: a race that is dropped by the test, without finishing, would keep its timer)
const ctx = vm.createContext({ document, api, console: appConsole, Intl, URL, Image: function () {}, confirm: () => true, alert() {}, setTimeout, clearTimeout, setInterval: (f: () => void, ms: number) => { const t = setInterval(f, ms); timers.add(t); return t; }, clearInterval, performance });
ctx.__ready = true; ctx.window = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand(['listnum.js', 'racelimit.js', 'multiclass.js', 'engine.js', 'heats.js', 'rotation.js', 'championship.js', 'champpoints.js', 'season.js', 'speed.js', 'distance.js','stats.js','homestats.js','carstats.js','viewset.js','picture.js','uiscale.js','depth.js','theme.js','banner.js', 'icons.js', 'delta.js','avatars.js', 'picmemo.js', 'boardorder.js', 'allinone.js', 'chartextras.js', 'chartwidgets.js', 'widgets.js', 'frame.js', 'laphighlights.js', 'widgetview.js', 'backdrop.js','audiocalls.js','announcer.js','sound.js', 'timing.js', 'rows.js', 'richtext.js', 'racereport.js', 'report.js', 'canvas.js', 'liveshare.js','widgetpreview.js', 'review.js', 'adjustpad.js', 'adjustui.js', 'dirfolder.js', 'penaltyui.js', 'rotationwords.js', 'championshipwords.js', 'rotationdrag.js','padui.js','livegrid.js', 'homegrid.js', 'drivergrid.js', 'homecards.js', 'liveview.js', 'setupwords.js', 'systemwords.js', 'formui.js', 'railform.js', 'database.js', 'landing.js', 'race.js', 'undo.js', 'editordata.js', 'editor.js', 'charteditor.js', 'rotationui.js', 'championshipui.js', 'audiostudio.js','audioedit.js','widgetbuilder.js','transferui.js','themeui.js','hardware.js','trackmate.js','hardwareui.js', 'app.js'])) vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx), E = (id: string) => document.getElementById(id);
const say = (m: string, c: unknown) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));



(async () => {
  await wait(50); ctx.__sent = sent;
  const meas = { id: 'dt', name: 'Long track', lanes: 2, length: 10.5, laneModifier: 'measured', laneLengths: '10, 10.5' }; // lanes of 10 m and 10.5 m
  store.tracks = [meas, { id: 'dn', name: 'No length', lanes: 2 }];
  const wd = (id: string, type: string, lane: number | null, i: number, opt: Record<string, unknown> = {}) => ({ ...JSON.parse(run<string>(`JSON.stringify(Widgets.newWidget('${type}', ${lane}, 10, ${10 + 70 * i}))`)), id, opt });
  const layout = { ...JSON.parse(run<string>('JSON.stringify(Widgets.defaultLayout())')), id: 'DL', name: 'Distance layout' };
  layout.widgets = [0, 1].flatMap(lane => [wd('dx' + lane, 'distance', lane, 0, { update: 'exact', decimals: '1' }), wd('ds' + lane, 'distance', lane, 1, {}), wd('dl' + lane, 'distleft', lane, 2, { update: 'exact', decimals: '1' }), wd('lt' + lane, 'lapstogo', lane, 3, {})])
    .concat([wd('rl', 'racelaps', null, 8), wd('inf', 'info', null, 9)]);
  store.layouts = [layout];
  const dsetup = (over?: Record<string, unknown>): DistTestSetup => ({ id: 'ds1', name: 'Sprint', sessionType: 'race', raceBy: 'distance', distance: 52, endRule: 'all', layout: 'DL', ...over });

  // ---------- the Home tab ----------
  {
    const home = async (setup: DistTestSetup, track: Record<string, unknown>) => {
      store.racesetups = [{ track: track.id, ...setup }]; store.tracks[0] = meas;
      run("state.settings.lastSetupId = '" + setup.id + "'; state.settings.assignments = " + JSON.stringify({ [setup.id]: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }] }) + "; state.tab = 'home'; state.race = null; live = null");
      await run('render()'); await wait(30); return E('view').innerHTML.replace(/&quot;/g, '"');
    };
    let hh = await home(dsetup(), meas);
    say('a race by distance on a track with lane lengths can be started: no problem is reported and Start race is not disabled', !hh.includes('has no length') && !hh.includes('no distance') && hh.includes('id="start"') && !/id="start"[^>]*disabled/.test(hh));
    hh = await home(dsetup(), store.tracks[1]);
    say('on a track without a length the laps cannot be worked out: Home says so, with the way out, and the race can not start', hh.includes('The track has no length, so the laps for the distance cannot be worked out. Add the track length in the Database.') && /id="start"[^>]*disabled/.test(hh));
    hh = await home(dsetup({ distanceMode: 'laps' }), store.tracks[1]);
    say('...also when the lanes drive the same number of laps (they come from the track length)', hh.includes('The track has no length, so the laps for the distance cannot be worked out.'));
    store.tracks[1] = { id: 'dn', name: 'No length', lanes: 2, laneModifier: 'measured', laneLengths: ', 10' };
    hh = await home(dsetup(), store.tracks[1]);
    say('a lane without a length is named', hh.includes('Lane 1 has no length, so the laps for the distance cannot be worked out. Add the lane lengths in the Database.'));
    store.tracks[1] = { id: 'dn', name: 'No length', lanes: 2 };
    hh = await home(dsetup({ distance: 0 }), meas);
    say('a setup with no distance says so', hh.includes('This race setup has no distance. Add it in Race Setup.') && /id="start"[^>]*disabled/.test(hh));
    hh = await home({ id: 'ds1', name: 'Laps', sessionType: 'race', laps: 5, layout: 'DL' }, store.tracks[1]);
    say('a race by laps on a track without a length is no problem (as before)', !hh.includes('has no length') && !/id="start"[^>]*disabled/.test(hh));
    hh = await home({ id: 'ds1', name: 'Heats', sessionType: 'heats', heatBy: 'distance', distance: 60, heatPlan: 'manual', heats: 2, layout: 'DL' }, meas);
    say('heats by distance: the plan on Home says how long a heat is', hh.includes('2 heats, each 60 m.'));
    run('state.settings.distanceUnit = "ft"'); await run('render()'); await wait(30); hh = E('view').innerHTML;
    say('...in feet when App Settings say so', hh.includes('2 heats, each 197 ft.')); run('delete state.settings.distanceUnit');
    run('state.race = null; live = null');
  }

  // ---------- 1.64.0: a race limited by a time, compared by distance ----------
  {
    const tsetup = (over?: Record<string, unknown>): DistTestSetup => ({ id: 'rc1', name: 'Clock', sessionType: 'race', raceBy: 'time', duration: 5, compareBy: 'distance', layout: 'DL', ...over });
    const home = async (setup: DistTestSetup, track: Record<string, unknown>) => {
      store.racesetups = [{ track: track.id, ...setup }]; store.tracks[0] = meas;
      run("state.settings.lastSetupId = '" + setup.id + "'; state.settings.assignments = " + JSON.stringify({ [setup.id]: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }] }) + "; state.tab = 'home'; state.race = null; live = null");
      await run('render()'); await wait(30); return E('view').innerHTML.replace(/&quot;/g, '"');
    };
    let hh = await home(tsetup(), meas);
    say('Home: a time race compared by distance on a track with lane lengths has no problem, can be started, and its pill says "by distance"', !hh.includes('has no length') && hh.includes('id="start"') && !/id="start"[^>]*disabled/.test(hh) && hh.includes('<span class="hs-chip">5 min · by distance</span>'));
    hh = await home(tsetup({ compareBy: 'laps' }), meas);
    say('...compared by laps it says nothing of it', hh.includes('<span class="hs-chip">5 min</span>') && !hh.includes('by distance'));
    hh = await home(tsetup(), store.tracks[1]);
    say('on a track without a length the distance cannot be worked out: Home says so, with the way out, and the race can not start', hh.includes('The cars are compared by distance, so the lane lengths are needed. The track has no length. Add the track length in the Database.') && /id="start"[^>]*disabled/.test(hh));
    store.tracks[1] = { id: 'dn', name: 'No length', lanes: 2, laneModifier: 'measured', laneLengths: ', 10' };
    hh = await home(tsetup(), store.tracks[1]);
    say('...a lane without a length is named', hh.includes('The cars are compared by distance, so the lane lengths are needed. Lane 1 has no length. Add the lane lengths in the Database.'));
    store.tracks[1] = { id: 'dn', name: 'No length', lanes: 2 };
    hh = await home(tsetup({ compareBy: 'laps' }), store.tracks[1]);
    say('a time race compared by laps on a track without a length is no problem (as before), and neither is an old setup without the setting', !hh.includes('has no length') && !/id="start"[^>]*disabled/.test(hh)
      && !(await home((({ compareBy, ...rest }) => rest)(tsetup()), store.tracks[1])).includes('has no length'));
    hh = await home({ id: 'rc1', name: 'Heats', sessionType: 'heats', heatBy: 'time', duration: 4, compareBy: 'distance', heatPlan: 'manual', heats: 2, layout: 'DL' }, meas);
    say('heats of a time compared by distance: the plan on Home says so', hh.includes('2 heats, each 4 minutes') && hh.includes('compared by the distance they drive'));
    hh = await home({ id: 'rc1', name: 'Heats', sessionType: 'heats', heatBy: 'time', duration: 4, heatPlan: 'manual', heats: 2, layout: 'DL' }, meas);
    say('...compared by laps it does not', hh.includes('2 heats, each 4 minutes') && !hh.includes('compared by the distance'));
    hh = await home({ id: 'rc1', name: 'Heats', sessionType: 'heats', heatBy: 'time', duration: 4, compareBy: 'laps', heatPlan: 'manual', heats: 2, layout: 'DL' }, meas);
    say('...also when the setting says laps', hh.includes('2 heats, each 4 minutes') && !hh.includes('compared by the distance'));
    run('state.race = null; live = null');
  }

  // ---------- 1.65.0: the scoring of heats of a time ----------
  {
    const hsetup = (over?: Record<string, unknown>): DistTestSetup => ({ id: 'hs1', name: 'Time heats', sessionType: 'heats', heatBy: 'time', duration: 0.05, compareBy: 'distance', resultByTime: 'lapstime', resultBy: 'laps', heatPlan: 'manual', heats: 1, layout: 'DL', ...over });
    const home = async (setup: DistTestSetup) => {
      store.racesetups = [{ track: 'dt', ...setup }]; store.tracks[0] = meas;
      run("state.settings.lastSetupId = '" + setup.id + "'; state.settings.assignments = " + JSON.stringify({ [setup.id]: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }] }) + "; state.tab = 'home'; state.race = null; live = null");
      await run('render()'); await wait(30); return E('view').innerHTML.replace(/&quot;/g, '"');
    };
    let hh = await home(hsetup());
    say('Home: heats of a time counted by the most laps or the furthest distance, then the lowest total time say so (by distance when the cars are compared by distance)', hh.includes('the furthest total distance wins; with the same distance the lowest total time wins'));
    hh = await home(hsetup({ compareBy: 'laps' }));
    say('...by laps when they are compared by laps', hh.includes('the most laps wins; with the same laps the lowest total time wins') && !hh.includes('furthest total distance'));
    hh = await home(hsetup({ resultByTime: 'laps' }));
    say('...total laps (the old way) and points say nothing of it', !hh.includes('lowest total time wins') && !(await home(hsetup({ resultByTime: 'points', resultBy: 'points' }))).includes('lowest total time wins'));
    hh = await home((({ resultByTime, ...rest }) => ({ ...rest, resultBy: 'points' }))(hsetup()));
    say('...a setup from before 1.65.0 (no choice, points) is counted by points as it was: no sentence about laps and time', !hh.includes('lowest total time wins') && hh.includes('<'));
    run('state.race = null; live = null');
  }

  reachedEnd = true;
  console.log(fails ? fails + ' DISTANCE SCREEN TESTS FAILED' : 'ALL DISTANCE SCREEN TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
