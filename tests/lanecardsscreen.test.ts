// 1.72.0: the lane cards in place: the Race tab and the Race Director page with a card for each lane instead of the folders Adjust and Penalties (the folders of the removed race systems are gone),
// against a stand-in for the app window (the cards are built from a small page, tests/minidom.js, so the buttons can be found and pressed; the race is a real engine in the race window).
const vm = require('vm'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
/** The lane cards of the race window (live.lcPanel, renderer/lanecards.js), the parts this test uses: a click, what they show, whether there is anything to adjust. */
interface LaneCardsPanel { click(el: unknown): unknown; view(): { racing: boolean; groups: string[] }; usable(): boolean }
let fails = 0, reachedEnd = false;
process.on('exit', code => { if (code === 0 && !reachedEnd) { console.log('FAIL the test stopped before its end (something waited for ever)'); process.exitCode = 1; } });
process.on('unhandledRejection', (e: unknown) => { console.log('UNHANDLED:', (e as Error).stack || (e as Error).message); process.exit(1); });
// (the stand-in does not read html: when the whole editor is drawn again, the parts inside it are given the html that the real page would have, as the real page does)
const parts = ['ro-pool', 'ro-hold', 'ro-grid', 'ro-remarks', 'ro-names', 'ro-groups', 'ro-how', 'ro-genopts', 'ro-msg'];
const syncParts = (html: string) => parts.forEach(id => {
  const open = html.indexOf(`id="${id}"`); if (open < 0) return;
  const start = html.indexOf('>', open) + 1, tag = /<(\w+)/.exec(html.slice(html.lastIndexOf('<', open)))![1], re = new RegExp(`<(/?)${tag}\\b`, 'g'); re.lastIndex = start;
  let depth = 1, m, end = html.length; while ((m = re.exec(html))) { depth += m[1] ? -1 : 1; if (depth === 0) { end = m.index; break; } }
  const el = els[id] || (els[id] = mk()); el.innerHTML = html.slice(start, end); if (id === 'ro-msg') el.textContent = '';
});
const mk = (id?: string) => new Proxy({ innerHTML: '', style: {}, dataset: {}, hidden: false, value: '', checked: false, disabled: false, classList: { add() {}, remove() {}, toggle() {} } },
  { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()), set: (t, k, v) => { (t as Record<string | symbol, unknown>)[k] = v; if (id === 'setupmgr' && k === 'innerHTML') syncParts(String(v)); return true; } });
const els: Record<string, SF.ScreenTestElement> = {};
const { Dom } = require('./minidom.js'), dom = new Dom({ lenient: true }); // (the elements that the app makes with createElement are the small page's; the rest of the page is the stand-in of the other screen tests)
const keyListeners = new Set(); const document = { addEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.add(f); dom.document.addEventListener(t, f); }, removeEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.delete(f); dom.document.removeEventListener(t, f); }, querySelector: () => mk(), querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk(id)), documentElement: { dataset: {}, style: { setProperty() {} } }, body: { contains: () => true }, createElement: (tag: string) => dom.make(tag) };
const store: any = { // any: test fake (the database: its records are read below without checks)
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }, { id: 't4', name: 'Big track', lanes: 4 }],
  drivers: [{ id: 'd1', name: 'Alex', nickname: 'Speedy', callsign: 'Alpha', flag: 'NL', avatar: 'av1' }, { id: 'd2', name: 'Sam' }, { id: 'd3', name: 'Kim' }, { id: 'd4', name: 'Lee' }],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })), racesetups: [], rotationsetups: [], teams: [], layouts: [], rowdesigns: [], sessions: [], laps: []
};
const saved = [], writes = [];
const sent: SF.ScreenTestSent<any, any> = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] }, cmds: Record<string, unknown>[] = []; // any: wire data (the static part as the app shares it, parsed JSON); any: wire data (the merged state, parsed JSON); what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const plain = (d: Record<string, unknown>) => { const x = { ...d }; delete x.seq; return x; }; // a whole state without a message number (what an older race window sends): always accepted
const api: any = { liveStatic: (s: unknown) => { sent.stat = JSON.parse(JSON.stringify(s)); sent.dyn = null; sent.last = null; }, livePush: (d: unknown) => { const m: unknown = JSON.parse(JSON.stringify(d)); sent.last = m; sent.log.push(m); sent.n++; const r = merge(sent.dyn, m); if (r.ok) { if (!r.stale) sent.dyn = r.state; } else { sent.dyn = null; sent.gaps++; } }, // any: test fake (the app interface: its functions are wrapped and more are added below)
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })), onLive: (f: SF.ScreenTestListener) => { cbs.dyn.push(f); return () => {}; }, onLiveStatic: (f: SF.ScreenTestListener) => { cbs.stat.push(f); return () => {}; }, liveOpen: async () => ({ second: true }), liveCommand: (c: Record<string, unknown>) => { cmds.push((({ raceId, want, cid, ...x }) => x)(c)); /* (audit 2026-11: the race id and the way of Pause are checked by the race, not here) */ cbs.cmd.forEach((f) => f(JSON.parse(JSON.stringify(c)))); }, onCommand: (f: (c: unknown) => void) => { cbs.cmd.push(f); return () => { cbs.cmd = cbs.cmd.filter((x) => x !== f); }; },
  schema: async () => schema, getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }), setSettings: async (p: Partial<SF.Settings>) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }), dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])), customFields: async () => [], linkedLaps: async () => 0,
  saveSession: async (s: SF.NewSession, l: SF.NewLap[]) => { saved.push([s, l]); },
  add: async (e: string, item: Record<string, unknown>) => { const row = { ...item, id: 'N' + (store[e].length + 1) }; store[e].push(row); writes.push(['add', e, JSON.parse(JSON.stringify(item))]); return row; },
  update: async (e: string, id: string, p: Record<string, unknown>) => { writes.push(['update', e, id, JSON.parse(JSON.stringify(p))]); const r = store[e].find((x: { id: string }) => x.id === id); Object.assign(r, p); return r; },
  remove: async (e: string, id: string) => { writes.push(['remove', e, id]); store[e] = store[e].filter((x: { id: string }) => x.id !== id); } };
// the file that keeps a race that is running (the main program writes it next to the database)
const kept = { snap: null, saves: 0, clears: 0 };
api.saveResume = async (snap: unknown) => { kept.snap = JSON.parse(JSON.stringify(snap)); kept.saves++; return true; }; api.getResume = async () => (kept.snap ? JSON.parse(JSON.stringify(kept.snap)) : null); api.clearResume = async () => { kept.snap = null; kept.clears++; return true; };
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = { ...console, expected: false, seen: 0, error: (...a: unknown[]) => { if (appConsole.expected) { appConsole.seen++; return; } console.log('FAIL the app reported an error: ' + a.map(x => (x && (x as Error).stack) || x).join(' ').slice(0, 300)); fails++; } };
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) { const f = api[k]; if (typeof f === 'function') api[k] = (...x: unknown[]) => { x.forEach(v => { if (typeof v !== 'function') structuredClone(v); }); return f(...x); }; }
const ctx = vm.createContext({ document, api, console: appConsole, Intl, URL, Image: function () {}, confirm: () => true, alert() {}, setTimeout, clearTimeout, setInterval, clearInterval, performance });
ctx.__ready = true; ctx.window = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand(['listnum.js', 'racelimit.js', 'multiclass.js', 'engine.js', 'heats.js', 'rotation.js', 'championship.js', 'champpoints.js', 'season.js', 'speed.js', 'distance.js','stats.js','homestats.js','carstats.js','viewset.js','picture.js','uiscale.js','depth.js','theme.js','banner.js', 'icons.js', 'delta.js','avatars.js', 'picmemo.js', 'boardorder.js', 'allinone.js', 'chartextras.js', 'chartwidgets.js', 'widgets.js', 'frame.js', 'laphighlights.js', 'widgetview.js', 'backdrop.js','audiocalls.js','announcer.js','sound.js', 'timing.js', 'rows.js', 'richtext.js', 'racereport.js', 'report.js', 'canvas.js', 'liveshare.js','widgetpreview.js', 'review.js', 'adjustpad.js', 'adjustui.js', 'lanecards.js', 'dirfolder.js', 'penaltyui.js', 'rotationwords.js', 'championshipwords.js', 'rotationdrag.js','padui.js','livegrid.js', 'homegrid.js', 'drivergrid.js', 'homecards.js', 'liveview.js', 'setupwords.js', 'systemwords.js', 'formui.js', 'railform.js', 'database.js', 'landing.js', 'race.js', 'undo.js', 'editordata.js', 'editor.js', 'charteditor.js', 'rotationui.js', 'championshipui.js', 'audiostudio.js','audioedit.js','widgetbuilder.js','transferui.js','themeui.js','hardware.js','trackmate.js','hardwareui.js', 'app.js'])) vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx), E = (id: string) => document.getElementById(id);
const say = (m: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (cond: () => unknown, ms = 8000) => { for (let t = 0; t < ms && !cond(); t += 25) await wait(25); };
const key = (k: string) => run<{ key(e: object): unknown }>('live').key({ key: k, target: { matches: () => false }, preventDefault() {} });
const phase = () => run<string>('live.phase');
const rows = (...ids: number[]) => ids.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));
const openRace = async (setup: Record<string, unknown>, track: unknown, r: unknown, extra: Record<string, unknown> = {}) => { setup = { restartAfterRed: 'resume', ...setup }; run(`state.speed=40; state.autoFinalize = true; state.race=${JSON.stringify({ setup, track, rows: r, ...extra })}; state.tab='race'`); await run('render()'); await wait(30); };
const eng = () => run<SF.Race>('live.engine()'), same_ = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const car = (i: number) => eng().cars[i];
const folders = () => [...E('racehost').innerHTML.matchAll(/class="dbfolder dirfolder(?: dir-(\w+))?" data-dirf="(\w+)"(?: id="([\w-]+)")?( open)?>/g)].map(m => ({ tone: m[1] || '', id: m[2], dom: m[3], open: !!m[4] }));
const cardOf = (lane: number) => dom.created.filter((e: SF.MiniDomEl) => e.attrs['data-lc-lane'] === String(lane)).pop();
const padOf = (lane: number, g: string) => cardOf(lane).querySelector(`[data-pad="${g}"]`);
const plus = (lane: number, g: string) => padOf(lane, g).querySelector('.lc-pp'), minus = (lane: number, g: string) => padOf(lane, g).querySelector('.lc-pm'), value = (lane: number, g: string) => padOf(lane, g).querySelector('.lc-val');
const popOf = (lane: number, k: string) => cardOf(lane).querySelector(`[data-lc-pop="${k}"]`);
const rootEl = () => dom.created.filter((e: SF.MiniDomEl) => e.attrs['data-lc-root']).pop();
const cards = () => run<LaneCardsPanel>('live.lcPanel');
const press = (el: unknown) => cards().click(el); // (the race window takes the clicks of its cards with box.onclick; the stand-in page has no events, so the click is given to the cards)
const fresh = () => { dom.created.length = 0; };

(async () => {
  await wait(50); ctx.__sent = sent;
  store.penaltysystems = [{ id: 'p1', name: 'Standard', everyPoints: 5, everySeconds: 5, types: [{ name: 'Drivethrough', kind: 'drivethrough', cost: 2 }] }];
  const full = (over?: Record<string, unknown>) => ({ id: 'lc1', name: 'Everything', sessionType: 'race', laps: 6, endRule: 'all', layout: '', penaltySystem: 'p1', pitHold: 0.1, ...over });
  const track = store.tracks[0];
  api.getSettings = async () => JSON.parse(JSON.stringify({ theme: 'dark', rules: 'Be kind. No bumping.', ...vm.runInContext('state.settings', ctx) })); // (the page reads the settings when it opens: here they are the ones this test has set, as in the app, which keeps them)
  const finish = async () => { run('state.race = null; live = null'); saved.length = 0; };

  // ---------- a race with everything: the cards take the place of the folders ----------
  fresh(); await openRace(full(), track, rows(1, 2));
  let f = folders(), html = E('racehost').innerHTML;
  say('the Race tab has: Track actions and Race Director (the cards); the folders Adjust and Penalties, and those of the removed systems, are gone', f.map(x => x.id).join() === 'track,director' && !/data-dirf="(adjust|penalties|bop|damage|failures|weather|tyre|tokens)"/.test(html));
  say('...the Race Director folder is plain (no colour), has its own id, and is open', f[1].tone === 'plain' && f[1].dom === 'fd-director' && f[1].open === true && html.includes('id="lcpanel"'));
  say('the cards are built (a card for each lane), and the panels of the old folders are not', !!cards() && !!cardOf(0) && !!cardOf(1) && !run('live.penPanel') && !run('live.adjPanel'));
  say('no weather buttons, damage pad, Balance of Power or tyre button on the cards', !dom.created.some((e: SF.MiniDomEl) => e.attrs['data-lc-wx'] || e.attrs['data-lc-bop'] || e.attrs['data-lc-tyre'] || e.attrs['data-pad'] === 'damage'));
  say('before the start the cards are there and nothing on them works', E('fd-director').hidden === false && [0, 1].every(l => plus(l, 'points').disabled && plus(l, 'time').disabled && plus(l, 'laps').disabled) && cards().view().racing === false);
  key(' '); await until(() => phase() === 'running', 5000); await wait(200);
  say('when the race runs the pads work, and the cards carry the names of the drivers', !plus(0, 'time').disabled && !plus(1, 'points').disabled && minus(0, 'points').disabled && cardOf(0).querySelector('.lc-who').textContent === car(0).driverName && cardOf(1).querySelector('.lc-who').textContent === car(1).driverName);

  // the buttons act on the race window's own race
  press(plus(0, 'points')); press(plus(0, 'points')); press(plus(1, 'time')); press(plus(1, 'laps')); press(plus(0, 'laps'));
  say('+ on penalty points (twice), time and laps: the race has them (2 points and a lap for lane 1, 5 s and a lap for lane 2)', car(0).points === 2 && car(1).adjMs === 5000 && car(1).adjLaps === 1 && car(0).adjLaps === 1 && car(1).points === 0);
  await wait(60);
  say('...and the cards show them: 2, +5 s, +1, +1', value(0, 'points').textContent === '2' && value(1, 'time').textContent === '+5 s' && value(1, 'laps').textContent === '+1' && value(0, 'laps').textContent === '+1');
  await until(() => sent.dyn && sent.dyn.cars && sent.dyn.cars[0].points === 2, 4000);
  say('...the race window shared the change with the other screens', sent.dyn && sent.dyn.cars && sent.dyn.cars[0].points === 2);
  press(dom.created.filter((e: SF.MiniDomEl) => e.attrs['data-lc-undo']).pop());
  say('Undo takes the last press back (the lap of lane 1)', car(0).adjLaps === 0 && value(0, 'laps').textContent === '0');
  say('the pop-up amounts follow the Pad values (5, 10 and 30 seconds by default), and 10 s from it goes to the race', (() => { press(value(0, 'time')); const p = popOf(0, 'amt:time'); const ok = p.hidden === false && !!p.querySelector('[data-v="10"][data-sign="1"]') && !!p.querySelector('[data-v="30"][data-sign="-1"]'); press(p.querySelector('[data-v="10"][data-sign="1"]')); return ok && car(0).adjMs === 10000; })());
  press(popOf(0, 'amt:time').querySelector('[data-v="10"][data-sign="-1"]'));
  say('...and 10 s taken off again', car(0).adjMs === 0);

  // named penalty
  press(cardOf(0).querySelector('[data-lc-open="pen"]')); const pbs = popOf(0, 'pen').querySelectorAll('[data-lc-pen]');
  say('Penalty ▾ lists the penalty of the system with its cost; lane 1 has 2 points, so Drivethrough (−2) works', pbs.length === 1 && pbs[0].textContent === 'Drivethrough (−2)' && pbs[0].disabled === false);
  press(pbs[0]); await wait(60);
  say('it is given: the Drivethrough waits to be served, the 2 points are paid, the card says so', car(0).pending.length === 1 && car(0).pending[0].name === 'Drivethrough' && car(0).points === 0 && cardOf(0).querySelector('.lc-chips').children.some((c: SF.MiniDomEl) => c.textContent.includes('Drivethrough to serve')));
  key(' '); await wait(60);
  say('Space still pauses the race after the buttons were pressed (the buttons do not keep the focus)', phase() === 'paused');
  press(plus(0, 'laps'));
  say('while the race is paused the pads work, as before', car(0).adjLaps === 1);
  key(' '); await wait(40);
  key('s'); await until(() => phase() === 'finished', 5000); await wait(150);
  say('after the finish the cards are switched off', plus(0, 'laps').disabled === true && cards().view().racing === false);
  await finish();

  // ---------- the setting brings the folders back ----------
  run("state.settings.directorView = 'folders'");
  fresh(); await openRace(full({ id: 'lc2' }), track, rows(1, 2));
  f = folders(); html = E('racehost').innerHTML;
  say('App Settings > Race Director view: "folders" gives the old folders back (Track actions, Adjust, Penalties)', f.map(x => x.id).join() === 'track,adjust,penalties' && !html.includes('id="lcpanel"') && !run('live.lcPanel'));
  say('...with their panels', !!run('live.adjPanel') && !!run('live.penPanel'));
  await finish();
  run("state.settings.directorView = 'cards'");
  fresh(); await openRace(full({ id: 'lc2b' }), track, rows(1, 2));
  say('..."cards" gives the cards again', folders().map(x => x.id).join() === 'track,director' && !!run('live.lcPanel'));
  await finish(); run('delete state.settings.directorView');

  // ---------- the races that need less ----------
  fresh(); await openRace(full({ id: 'lc3', sessionType: 'practice', duration: 5, penaltySystem: '' }), track, rows(1, 2));
  say('a practice without a penalty system has the Track actions and the Race Director folder (hidden: nothing to adjust)', folders().map(x => x.id).join() === 'track,director' && E('fd-director').hidden === true && cards().usable() === false);
  await finish();
  fresh(); await openRace(full({ id: 'lc3b', penaltySystem: '' }), track, rows(1, 2));
  say('a race without a penalty system still has time and laps to adjust: the cards have those two pads only, folded behind Adjust (2026-12) until a lane was corrected', E('fd-director').hidden === false && cards().view().groups.join() === 'time,laps' && padOf(0, 'points').hidden === true && padOf(0, 'time').hidden === true && !!E('racehost').querySelector('[data-lc-adjust]'));
  await finish();

  // ---------- four lanes ----------
  fresh(); await openRace(full({ id: 'lc5' }), store.tracks[1], rows(1, 2, 3, 4));
  say('a track with 4 lanes has 4 cards and the log as a drawer; 2 lanes keep the log next to the cards', [0, 1, 2, 3].every(l => !!cardOf(l)) && rootEl().attrs['data-n'] === '4' && rootEl().attrs['data-log'] === 'drawer');
  await finish();
  fresh(); await openRace(full({ id: 'lc5b' }), track, rows(1, 2));
  say('...(2 lanes)', rootEl().attrs['data-n'] === '2' && rootEl().attrs['data-log'] === 'docked');

  // ---------- the pad lists: the buttons follow what the Race Director made of the lists ----------
  await finish();
  run("state.settings.padSeconds = [15, 30]; state.settings.padPoints = [2]");
  fresh(); await openRace(full({ id: 'lc6' }), track, rows(1, 2)); key(' '); await until(() => phase() === 'running', 5000); await wait(150);
  press(plus(0, 'time')); press(plus(0, 'points'));
  say('lists of the Race Director: + adds the first value (15 s, 2 points) and the pop-up has the rest', car(0).adjMs === 15000 && car(0).points === 2 && plus(0, 'time').attrs['data-v'] === '15' && !!popOf(0, 'amt:time').querySelector('[data-v="30"]'));
  key('s'); await until(() => phase() === 'finished', 5000); await wait(100); await finish();
  run("state.settings.padSeconds = undefined; state.settings.padPoints = undefined; delete state.settings.padSeconds; delete state.settings.padPoints");
  say('retired setup overrides do not change the App Settings pad value (5 s)', await (async () => { fresh(); await openRace(full({ id: 'lc6b', padSeconds: [3, 6] }), track, rows(1, 2)); key(' '); await until(() => phase() === 'running', 5000); await wait(150); press(plus(1, 'time')); const ok = car(1).adjMs === 5000; key('s'); await until(() => phase() === 'finished', 5000); await wait(100); await finish(); return ok; })());

  // ---------- the Race Director page (a phone, a tablet, a second computer) ----------
  fresh(); await openRace(full({ id: 'lc7' }), track, rows(1, 2)); key(' '); await until(() => phase() === 'running', 5000); await wait(1300);
  fresh(); await run<(...a: unknown[]) => unknown>('LiveView.mount')(document.createElement('div'), {}); await wait(50); run<(...a: unknown[]) => unknown>('LiveView.go')('director'); await wait(120);
  const body = E('lv-body'), page = body.innerHTML;
  say('the Race Director page has one folder with the cards instead of Adjust and Penalties (and nothing of the removed systems)', page.includes('id="dir-cards"') && !/data-dirf="(adjust|penalties|bop|damage|failures|weather)"/.test(page) && ['dir-adj', 'dir-bop', 'dir-dm', 'dir-fl', 'dir-wx'].every(id => !page.includes(`id="${id}"`)) && !!cardOf(0) && !!cardOf(1));
  const clicksBefore = dom.count('click'), keysBefore = dom.count('keydown');
  const before = cmds.length, pclick = (el: unknown) => body.onclick({ target: el });
  const repaint = async () => { await wait(1300); cbs.dyn.forEach((f) => f(plain(sent.dyn))); await wait(60); }; // (the race window shares its state about once a second; the page is given the message, as in the other screen tests)
  pclick(plus(1, 'points')); await wait(80);
  say('+ on the page is a command to the race window ({type:pad, group, lane, amount}) and the race window carries it out', cmds.length === before + 1 && same_(cmds.at(-1), { type: 'pad', group: 'points', lane: 1, amount: 1 }) && car(1).points === 1);
  await repaint();
  say('...and the page follows: the card shows the point (the race sends its state back)', value(1, 'points').textContent === '1' && cardOf(1).querySelector('[data-lc-open="pen"]').disabled === false);
  pclick(plus(0, 'time')); await wait(80);
  say('time on the page: 5 s for lane 1', same_(cmds.at(-1), { type: 'pad', group: 'time', lane: 0, amount: 5 }) && car(0).adjMs === 5000);
  pclick(cardOf(1).querySelector('[data-lc-open="pen"]')); const pp = popOf(1, 'pen').querySelectorAll('[data-lc-pen]');
  say('the penalties of the system are on the page, and a car with too few points cannot buy one (lane 2 has 1 point, Drivethrough costs 2)', pp.length === 1 && pp[0].disabled === true && popOf(1, 'pen').hidden === false);
  pclick(plus(1, 'points')); await repaint();
  say('...after another point it can: the button is on (the page knows from the race, not from its own guess)', car(1).points === 2 && popOf(1, 'pen').hidden === false && pp[0].disabled === false);
  pclick(pp[0]); await wait(120);
  say('with 2 points it is given from the page ({type:assign, lane, typeIndex})', same_(cmds.at(-1), { type: 'assign', lane: 1, typeIndex: 0 }) && car(1).pending.length === 1);
  pclick(dom.created.filter((e: SF.MiniDomEl) => e.attrs['data-lc-pick'] === '1').pop()); const pickedOnPage = cardOf(1).attrs['data-sel'] === 'true' && cardOf(0).attrs['data-sel'] === 'false';
  cbs.stat.forEach((f) => f({ ...JSON.parse(JSON.stringify(sent.stat)), raceId: 'another-race' })); await wait(60); cbs.dyn.forEach((f) => f({ ...plain(sent.dyn), raceId: 'another-race' })); await wait(120); // (a new race: the page is given its description, and then its first state, both with the id of the new race)
  say('a new race on the page (its race id changes): the lane that was picked and Undo start again', pickedOnPage && cardOf(0).attrs['data-sel'] === 'true' && cardOf(1).attrs['data-sel'] === 'false' && dom.created.filter((e: SF.MiniDomEl) => e.attrs['data-lc-undo']).pop().disabled === true);
  run<() => unknown>('LiveView.unmount')();
  say('when the page is closed the cards let go of the clicks and the keys of the document', dom.count('click') === clicksBefore - 1 && dom.count('keydown') === keysBefore - 1);
  key('s'); await until(() => phase() === 'finished', 5000); await wait(100); await finish();

  // the setting "folders" on the page
  fresh(); run("state.settings.directorView = 'folders'");
  await openRace(full({ id: 'lc8' }), track, rows(1, 2)); key(' '); await until(() => phase() === 'running', 5000); await wait(1300);
  await run<(...a: unknown[]) => unknown>('LiveView.mount')(document.createElement('div'), {}); await wait(50); run<(...a: unknown[]) => unknown>('LiveView.go')('director'); await wait(120);
  say('with the setting on "folders" the Race Director page has the old folders (Adjust, Penalties) and no cards', /data-dirf="adjust"/.test(E('lv-body').innerHTML) && /data-dirf="penalties"/.test(E('lv-body').innerHTML) && !/data-dirf="(bop|damage)"/.test(E('lv-body').innerHTML) && !E('lv-body').innerHTML.includes('id="dir-cards"'));
  run<() => unknown>('LiveView.unmount')(); key('s'); await until(() => phase() === 'finished', 5000); await wait(100); await finish(); run('delete state.settings.directorView');

  reachedEnd = true;
  console.log(fails ? fails + ' LANE CARD SCREEN TESTS FAILED' : 'ALL LANE CARD SCREEN TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
