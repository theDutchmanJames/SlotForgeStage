// 1.8.0: Teams on screen: the Teams page of the Database (list, cards, the form with the drivers in order, the view card), a team in a lane on the Home tab, the Team Name and Team Picture widgets,
// and the heat races whose participants are teams, against a stand-in for the app window.
const vm = require('vm'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'main/schema.js');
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
const mk = (id?: string): SF.ScreenTestElement => new Proxy({ innerHTML: '', style: { setProperty() {} }, dataset: {}, hidden: false, value: '', checked: false, disabled: false, classList: { add() {}, remove() {}, toggle() {} } },
  { get: (t, k) => (k in t ? (t as unknown as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()), set: (t, k, v) => { (t as unknown as Record<string | symbol, unknown>)[k] = v; if (id === 'setupmgr' && k === 'innerHTML') syncParts(String(v)); return true; } });
const els: Record<string, SF.ScreenTestElement> = {};
const keyListeners = new Set(); const document = { addEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.add(f); }, removeEventListener(t: string, f: unknown) { if (t === 'keydown') keyListeners.delete(f); }, querySelector: () => mk(), querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk(id)), documentElement: { dataset: {}, style: { setProperty() {} } }, body: { contains: () => true }, createElement: () => mk() };
const store: Record<string, Record<string, unknown>[]> = {
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }, { id: 't4', name: 'Big track', lanes: 4 }],
  drivers: [{ id: 'd1', name: 'Alex', nickname: 'Speedy', callsign: 'Alpha', flag: 'NL', avatar: 'av1' }, { id: 'd2', name: 'Sam' }, { id: 'd3', name: 'Kim' }, { id: 'd4', name: 'Lee' }],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })), racesetups: [], rotationsetups: [], teams: [], weathersystems: [], fuelrules: [{ id: 'f1', name: 'Standard', tank: 100, perLap: 2, rate: 10, empty: 'retire' }], layouts: [], rowdesigns: [], sessions: [], laps: []
};
const saved: any[] = [], writes: any[] = []; // any: sandbox value (the session and laps the app saved, read without the checks their types need); any: sandbox value (the records the app wrote, of every kind, read back by position)
const sent: SF.ScreenTestSent<any, any> = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] }, cmds = []; // any: wire data (the static part as the app shares it, parsed JSON); any: wire data (the merged state, parsed JSON). What the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const api = { liveStatic: (s: unknown) => { sent.stat = JSON.parse(JSON.stringify(structuredClone(s))); sent.dyn = null; sent.last = null; }, livePush: (d: unknown) => { const m: unknown = JSON.parse(JSON.stringify(structuredClone(d))); sent.last = m; sent.log.push(m); sent.n++; const r = merge(sent.dyn, m); if (r.ok) { if (!r.stale) sent.dyn = r.state; } else { sent.dyn = null; sent.gaps++; } },
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })), onLive: (f: (m: unknown) => void) => { cbs.dyn.push(f); return () => {}; }, onLiveStatic: (f: (m: unknown) => void) => { cbs.stat.push(f); return () => {}; }, liveOpen: async () => ({ second: true }), liveCommand: (c: unknown) => { cmds.push(c); cbs.cmd.forEach((f) => f(JSON.parse(JSON.stringify(c)))); }, onCommand: (f: (m: unknown) => void) => { cbs.cmd.push(f); return () => { cbs.cmd = cbs.cmd.filter((x) => x !== f); }; },
  schema: async () => schema, getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }), setSettings: async (p: object) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }), dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])), customFields: async () => [], linkedLaps: async () => 0,
  saveSession: async (s: unknown, l: unknown) => { saved.push([s, l]); },
  add: async (e: string, item: Record<string, unknown>) => { const row = { ...item, id: 'N' + (store[e].length + 1) }; store[e].push(row); writes.push(['add', e, JSON.parse(JSON.stringify(item))]); return row; },
  update: async (e: string, id: string, p: object) => { writes.push(['update', e, id, JSON.parse(JSON.stringify(p))]); const r = store[e].find((x) => x.id === id); Object.assign(r!, p); return r; },
  remove: async (e: string, id: string) => { writes.push(['remove', e, id]); store[e] = store[e].filter((x) => x.id !== id); } };
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = { ...console, expected: false, seen: 0, error: (...a: unknown[]) => { if (appConsole.expected) { appConsole.seen++; return; } console.log('FAIL the app reported an error: ' + a.map(x => (x && (x as Error).stack) || x).join(' ').slice(0, 300)); fails++; } };
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) { const f = (api as Record<string, unknown>)[k]; if (typeof f === 'function') (api as Record<string, unknown>)[k] = (...x: unknown[]) => { x.forEach(v => { if (typeof v !== 'function') structuredClone(v); }); return f(...x); }; }
const ctx = vm.createContext({ document, api, console: appConsole, Intl, URL, Image: function () {}, confirm: () => true, alert() {}, setTimeout, clearTimeout, setInterval, clearInterval, performance });
ctx.__ready = true; ctx.window = ctx; ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand(['speed.js','carstats.js','viewset.js','picture.js','uiscale.js','depth.js','theme.js','banner.js', 'icons.js','avatars.js', 'picmemo.js', 'widgets.js', 'frame.js', 'widgetview.js', 'backdrop.js','audiocalls.js','announcer.js','sound.js', 'timing.js', 'richtext.js', 'racereport.js', 'report.js', 'canvas.js', 'liveshare.js','widgetpreview.js','padui.js', 'liveview.js', 'setupwords.js', 'formui.js', 'railform.js', 'database.js', 'landing.js', 'race.js', 'undo.js', 'editordata.js', 'editor.js', 'audiostudio.js','audioedit.js','widgetbuilder.js','transferui.js','themeui.js','hardware.js','trackmate.js','hardwareui.js', 'app.js'])) vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx), E = (id: string) => document.getElementById(id);
const say = (m: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));


(async () => {
  await wait(50); ctx.__sent = sent;
  const sub = async (s: string) => { run(`state.settings = { theme: 'dark' }; state.tab = 'database'; state.sub = '${s}'`); await run('render()'); await wait(30); };
  const form = () => E('dlg').innerHTML.replace(/&quot;/g, '"');
  const click = async (d: Record<string, string>, over: object = {}) => { await E('dlg').onclick({ target: { closest: () => ({ dataset: d, ...over }) } }); await wait(10); };

  // ---------- the Teams page ----------
  await sub('teams');
  let h = E('subview').innerHTML;
  say('the Database orders Drag strips, Beam Check, Cars, Racers, Teams, Record Book and Statistics, with a New team button', run('SUBS.map(x => x[0]).join()') === 'tracks,beamcheck,slotcars,drivers,teams,results,statistics' && run("SUBS.find(x => x[0] === 'teams')[1]") === 'Teams' && h.includes('id="add"') && h.includes('New team'));
  store.teams.push({ id: 'T1', name: 'Red Bulls', drivers: ['d2', 'd1', 'gone'], picture: 'data:image/jpeg;base64,TTT' }, { id: 'T2', name: 'Blue Moons', drivers: ['d1', 'd3', 'd4'] }, { id: 'T3', name: 'Empty' });
  await sub('teams'); h = E('subview').innerHTML;
  say('the list shows a row per team with the drivers in their order; a driver that is gone shows as deleted', (h.match(/class="row"|<tr/g) || []).length > 0 && h.includes('Red Bulls') && h.includes('Sam, Alex, <span class="muted">(deleted)</span>') && h.includes('Alex, Kim, Lee') && h.includes('Empty'));
  say('...the list has the picture as a thumbnail', h.includes('src="data:image/jpeg;base64,TTT"'));
  await E('subview').onclick({ target: { closest: () => ({ id: 'vgrid', dataset: {} }) } }); await wait(20);
  h = E('subview').innerHTML;
  say('the grid has a card per team: the picture, or a coloured initial, and the drivers', (h.match(/class="gcard( |")/g) || []).length === 3 && h.includes('src="data:image/jpeg;base64,TTT"') && h.includes('class="ph"') && h.includes('Sam, Alex') && h.includes('Alex, Kim, Lee'));
  await E('subview').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } }); await wait(20);

  // ---------- the form ----------
  run("openForm('teams', null)"); await wait(10);
  let f = form();
  // (2.4.0, Team Sheet: a sheet shows every section, one under the other, as the car's Build Sheet)
  say('a new team: the folders Basics (open) and Picture, the name, the list of drivers and the picture', f.includes('New team') && f.includes('data-fg="basics" open') && f.includes('data-fg="picture" open') && f.includes('id="f-name"') && f.includes('id="mem-box"') && f.includes('id="f-picture"') && f.includes('Team name'));
  say('...the list starts empty, and every driver can be added', f.includes('No racers in this team yet.') && ['Alex', 'Sam', 'Kim', 'Lee'].every(n => f.includes(`>${n}</option>`)) && f.includes('Choose a racer'));
  E('mem-pick').value = 'd3'; await click({ memadd: '1' });
  E('mem-pick').value = 'd1'; await click({ memadd: '1' });
  E('mem-pick').value = 'd4'; await click({ memadd: '1' });
  let box = () => E('mem-box').innerHTML.replace(/&quot;/g, '"');
  const order = () => [...box().matchAll(/class="memname">([^<]*)</g)].map(m => m[1]).join();
  say('drivers are added at the end, in the order they were added; a driver in the list is not offered again', order() === 'Kim,Alex,Lee' && !box().includes('value="d3"') && !box().includes('value="d1"') && box().includes('value="d2"'));
  E('mem-pick').value = 'd1'; await click({ memadd: '1' });
  say('adding a driver who is in the team already does nothing', order() === 'Kim,Alex,Lee');
  E('mem-pick').value = ''; await click({ memadd: '1' });
  say('...nor does adding nobody', order() === 'Kim,Alex,Lee');
  await click({ memup: '2' }); say('up moves a driver one place', order() === 'Kim,Lee,Alex');
  await click({ memup: '0' }); say('...up on the first one does nothing', order() === 'Kim,Lee,Alex');
  await click({ memdown: '0' }); say('down moves a driver one place down', order() === 'Lee,Kim,Alex');
  await click({ memdown: '2' }); say('...down on the last one does nothing', order() === 'Lee,Kim,Alex');
  await click({ memdel: '1' }); say('Remove takes a driver out of the list, the others stay in order', order() === 'Lee,Alex' && box().includes('value="d3"'));
  say('the first driver has no Up button, the last has no Down button', /data-memup="0" aria-label="Move up" disabled/.test(box()) && /data-memdown="1" aria-label="Move down" disabled/.test(box()) && !/data-memup="1"[^>]*disabled/.test(box()));
  E('f-name').value = '  Green Hornets '; E('f-picture').value = '';
  await E('frm').onsubmit({ preventDefault() {} }); await wait(30);
  const added = writes.filter(w => w[0] === 'add' && w[1] === 'teams').pop();
  say('Save adds the team: the name is trimmed, the drivers are in the order of the list, and it has a picture field', added && added[2].name === 'Green Hornets' && added[2].drivers.join() === 'd4,d1' && 'picture' in added[2]);
  run("openForm('teams', null)"); await wait(10);
  E('f-name').value = '   '; await E('frm').onsubmit({ preventDefault() {} }); await wait(30);
  say('a team needs a name', E('err').textContent === 'Please fill in Team name.' && writes.filter(w => w[0] === 'add' && w[1] === 'teams').length === 1);
  run('dlg.close()');

  // ---------- editing, the view card ----------
  await sub('teams');
  run("openForm('teams', state.refs && null)"); // (a form for an item that is not there is an add form; the edit below uses a real one)
  run('dlg.close()');
  await E('subview').onclick({ target: { closest: () => ({ dataset: { edit: 'T1' } }) } }); await wait(30);
  f = form();
  say('editing a team shows its name and its drivers in order; a driver that is gone shows as deleted (and is dropped when saved)', f.includes('Edit team') && f.includes('value="Red Bulls"') && [...f.matchAll(/class="memname">([^<]*)</g)].map(m => m[1]).join() === 'Sam,Alex,(deleted)');
  await click({ memdown: '0' }); E('f-name').value = 'Red Bulls';
  await E('frm').onsubmit({ preventDefault() {} }); await wait(30);
  const upd = writes.filter(w => w[0] === 'update' && w[1] === 'teams').pop();
  say('Save updates the team: the new order, the driver that is gone left out, the picture kept', upd && upd[2] === 'T1' && upd[3].drivers.join() === 'd1,d2' && upd[3].picture === 'data:image/jpeg;base64,TTT');
  run('dlg.close()');
  await sub('teams');
  await E('subview').onclick({ target: { closest: (s: string) => (s === '[data-view]' ? { dataset: { view: 'T2' } } : null) } }); await wait(30);
  say('a click on a team opens the view card: the name, the drivers in order, and the picture place', form().includes('Blue Moons') && form().includes('Alex, Kim, Lee') && form().includes('Racers of the team'));
  run('dlg.close()');

  // ---------- the view settings of the page ----------
  say('the Teams page has View settings (columns of the list)', run("VIEW_ENTITIES.includes('teams')"));

  reachedEnd = true; console.log(fails ? fails + ' TEAMS SCREEN TESTS FAILED' : 'ALL TEAMS SCREEN TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
