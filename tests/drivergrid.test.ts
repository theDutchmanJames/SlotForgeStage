// 1.36.0: the grid of the Driver stats page. The pure rules (drivergrid.js): the cells there are, the grid that is used until one is saved, a grid that always holds together,
// what to draw for a race (a cell the race has nothing for is blank, a row of blank cells is left out), the lane a device remembers; and the part of webapi.js that lets a
// phone keep a layout of its own and go back to the computer's.
const vm = require('vm'), fs = require('fs'), path = require('path');
const D = require('../renderer/drivergrid.js'), LG = require('../renderer/livegrid.js'), Wd = require('../renderer/widgets.js');
/** A cell of the grid as drivergrid.js keeps it: where it sits, how big it is, which cell it shows and whether it has a label. */
interface DriverGridTestBoard { c: number; r: number; w: number; h: number; opt: { cell: string; label: boolean } }
/** A cell drivergrid.js layout draws for a race: its number, key, place and size, its label, and blank (quiet) or not. */
interface DriverGridTestDrawn { index: number; key: string; c: number; r: number; w: number; h: number; label: boolean; quiet: boolean }
/** A spot of the grid (drivergrid.js cells): a cell that is there, or an empty one. */
interface DriverGridTestSpot { board: DriverGridTestBoard | null; c: number; r: number }
/** A kind of cell there is (drivergrid.js CELLS): its key, name, group, the widget that makes it, and what it needs. */
interface DriverGridTestCellDef { key: string; label: string; group: string; type?: string; own?: string; needs?: string }
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const board = (c: number, r: number, w: number, h: number, cell: string, label?: boolean) => ({ c, r, w, h, opt: { cell, label: label !== false } });
const spots = (g: { boards: DriverGridTestBoard[] }) => g.boards.map((b) => `${b.c}.${b.r}:${b.w}x${b.h}=${b.opt.cell}`).join(' ');
const drawn = (L: { cells: DriverGridTestDrawn[] }) => L.cells.map((x) => `${x.key}@${x.c}.${x.r}:${x.w}x${x.h}${x.quiet ? 'q' : ''}`).join(' ');

// ---- the cells ----
ok('there are 19 cells (SlotForge Stage: without the cells of the removed race systems), each with a key of its own, a name and a group that exists', D.CELLS.length === 19 && new Set(D.CELLS.map((c: DriverGridTestCellDef) => c.key)).size === 19 && D.CELLS.every((c: DriverGridTestCellDef) => c.label && D.GROUPS.includes(c.group)));
ok('the groups are Race, Car, Track and Other, and none is empty', same(D.GROUPS, ['Race', 'Car', 'Track', 'Other']) && D.GROUPS.every((g: string) => D.CELLS.some((c: DriverGridTestCellDef) => c.group === g)));
ok('every cell is made by a widget that exists, or on the page itself (the last lap), and a cell that needs something says what in words', D.CELLS.every((c: DriverGridTestCellDef) => (c.own === 'last' ? c.key === 'last' : !!Wd.def(c.type)) && (!c.needs || (typeof D.NEEDS[c.needs] === 'string' && D.NEEDS[c.needs].length > 10))));
ok('...and every need that is explained is a need of some cell', Object.keys(D.NEEDS).every(k => D.CELLS.some((c: DriverGridTestCellDef) => c.needs === k)));
ok('the numbers of before are all there: position, lap, lap time, best, average and median lap, gap, record lap, speed, pitstop, penalty and points, and the list of laps',
  ['position', 'lap', 'laptime', 'bestlap', 'avglap', 'medlap', 'gap', 'recordlap', 'speed', 'pitstop', 'penalty', 'champpoints', 'laplist'].every(k => D.cellOf(k)));
ok('...and the new ones: laps to go, the flag and the start lights; the cells of the removed systems are gone', ['lapstogo', 'flag', 'lights'].every(k => D.cellOf(k)) && ['fuel', 'swapsignal', 'swaptimer', 'currentdriver', 'nextdriver', 'tyre', 'damage'].every(k => D.cellOf(k) === null));
ok('...the distance cells of Distance Racing too (they show when the lane has a length)', D.cellOf('distance').needs === 'driven' && D.cellOf('distleft').needs === 'togo');
ok('the lap list is a list of the Last lap widget with its own settings; the last lap is made on the page', D.cellOf('laplist').list === true && D.cellOf('laplist').type === 'lastlap' && D.cellOf('laplist').opt.lapsPerColumn === 8 && D.cellOf('last').own === 'last');
ok('laps to go is just the number (the label above says the rest)', D.cellOf('lapstogo').opt.show === 'number');
ok('a cell that is not there is null, and a name like toString is not a cell', D.cellOf('nope') === null && D.cellOf('toString') === null && D.cellOf('') === null && D.cellOf(undefined) === null);

// ---- the size, and the other grids ----
ok('the grid is up to 4 columns by 8 rows; the Leaderboard and Home grids are still 6 by 4', D.MAXC === 4 && D.MAXR === 8 && LG.MAXC === 6 && LG.MAXR === 4 && typeof LG.make === 'function');
ok('the size is a whole number from 1 to 4 columns and from 1 to 8 rows', same([D.clean({ cols: 9, rows: 99 }), D.clean({ cols: 0, rows: -3 }), D.clean({ cols: '3.7', rows: '2' })].map(g => [g.cols, g.rows]), [[4, 8], [1, 1], [3, 2]]));
ok('make gives the same rules for another size, and does not change the grid of the Leaderboard', (() => { const A = LG.make(2, 2), g = A.clean({ cols: 5, rows: 5, boards: [{ c: 3, r: 1, opt: {} }, { c: 2, r: 2, opt: {} }] }); return g.cols === 2 && g.rows === 2 && g.boards.length === 1 && LG.clean({ cols: 5, rows: 5 }).cols === 5; })());

// ---- the grid until one is saved ----
const def = D.DEFAULT();
ok('the default is 4 columns by 8 rows with 9 cells, every one of them kept by the rules (none dropped or cut), all with a label', def.cols === 4 && def.rows === 8 && def.boards.length === 9 && same(D.clean(def), def) && def.boards.every((b: DriverGridTestBoard) => b.opt.label === true));
ok('...the position big (2 by 2) beside the last lap and the best lap, the gap and laps to go, the pitstop and the penalty, the flag across, and the lap list across the bottom',
  spots(def) === '1.1:2x2=position 3.1:2x1=last 3.2:2x1=bestlap 1.3:2x1=gap 3.3:2x1=lapstogo 1.4:2x1=pitstop 3.4:2x1=penalty 1.5:4x1=flag 1.6:4x3=laplist');
ok('no saved grid: the default; a saved grid wins; a copy each time (changing one does not change the next)', same(D.gridOf({}), def) && same(D.gridOf(null), def) && same(D.gridOf({ driverGrid: { cols: 2, rows: 1, boards: [board(1, 1, 1, 1, 'penalty')] } }), { cols: 2, rows: 1, boards: [board(1, 1, 1, 1, 'penalty')] })
  && (() => { const a = D.gridOf({}); a.boards[0].opt.cell = 'penalty'; return D.gridOf({}).boards[0].opt.cell === 'position'; })());
ok('a saved grid with no cells is kept as it is (you may take every cell away), but something that is not a grid is not used', same(D.gridOf({ driverGrid: { cols: 3, rows: 2, boards: [] } }), { cols: 3, rows: 2, boards: [] })
  && same(D.gridOf({ driverGrid: 5 }), def) && same(D.gridOf({ driverGrid: {} }), def) && same(D.gridOf({ driverGrid: { cols: 2, rows: 2 } }), def) && same(D.gridOf({ driverGrid: null }), def) && same(D.gridOf({ driverGrid: 'x' }), def));

// ---- a grid that holds together ----
ok('a cell that does not exist is dropped, with the rules of every grid kept: a cell outside the grid is dropped, one that sticks out is cut back, the later of two on the same place is dropped',
  spots(D.clean({ cols: 3, rows: 2, boards: [board(1, 1, 1, 1, 'nope'), board(2, 1, 1, 1, 'penalty'), board(4, 1, 1, 1, 'gap'), board(2, 2, 5, 5, 'lap'), board(3, 2, 1, 1, 'speed')] })) === '2.1:1x1=penalty 2.2:2x1=lap');
ok('the settings of a cell are its cell and its label; a label is on unless it is false; anything else is left out', same(D.clean({ cols: 2, rows: 1, boards: [{ c: 1, r: 1, opt: { cell: 'penalty', label: 0, junk: 1 } }, { c: 2, r: 1, opt: { cell: 'gap', label: false } }, { c: 3, r: 1, opt: { cell: 'lap' } }] }).boards.map((b: DriverGridTestBoard) => b.opt),
  [{ cell: 'penalty', label: true }, { cell: 'gap', label: false }]));
ok('...a cell with no settings at all is dropped (there is nothing for it to show)', D.clean({ cols: 2, rows: 1, boards: [{ c: 1, r: 1 }, { c: 2, r: 1, opt: [] }, null, 7] }).boards.length === 0);
ok('cleaning gives a copy: the grid it came from is not changed', (() => { const src = { cols: 2, rows: 1, boards: [board(1, 1, 1, 1, 'penalty')] }, g = D.clean(src); g.boards[0].opt.cell = 'gap'; return src.boards[0].opt.cell === 'penalty'; })());

// ---- the changes ----
{ const g = D.clean({ cols: 3, rows: 2, boards: [board(1, 1, 2, 1, 'position'), board(3, 1, 1, 1, 'gap')] }), before = JSON.stringify(g);
  const added = D.add(g, 1, 2, 'penalty');
  ok('a cell for an empty place: one cell wide and high, with its label on', spots(added) === '1.1:2x1=position 3.1:1x1=gap 1.2:1x1=penalty' && added.boards[2].opt.label === true);
  ok('...not for a place that is taken (also one that a wider cell covers), not outside the grid, and not for a cell that does not exist', D.add(g, 2, 1, 'penalty') === g && D.add(g, 1, 1, 'penalty') === g && D.add(g, 4, 1, 'penalty') === g && D.add(g, 1, 3, 'penalty') === g && D.add(g, 1, 2, 'nope') === g && D.add(g, 1, 2, '') === g);
  ok('another number for a cell, and a cell that is not there is no change', spots(D.setCell(g, 1, 'lap')) === '1.1:2x1=position 3.1:1x1=lap' && D.setCell(g, 1, 'nope') === g && D.setCell(g, 9, 'lap') === g);
  ok('taking a cell away', spots(D.remove(g, 0)) === '3.1:1x1=gap' && D.remove(g, 5) === g);
  ok('wider and taller where there is room, and the same when there is none', spots(D.setSpan(g, 1, 1, 2)) === '1.1:2x1=position 3.1:1x2=gap' && D.setSpan(g, 0, 3, 1) === g && D.setSpan(g, 0, 2, 2).boards[0].h === 2 && D.setSpan(g, 7, 1, 1) === g);
  ok('...a cell cannot grow over another one', D.setSpan(D.add(g, 1, 2, 'penalty'), 0, 2, 2).boards[0].h === 1);
  ok('the label on or off (a label is on unless it is switched off)', D.setLabel(g, 0, undefined).boards[0].opt.label === true && D.setLabel(g, 0, false).boards[0].opt.label === false && D.setLabel(D.setLabel(g, 0, false), 0, true).boards[0].opt.label === true && D.setLabel(g, 9, false) === g);
  ok('a smaller grid cuts back or drops the cells that no longer fit, a bigger one keeps them', spots(D.resize(g, 2, 1)) === '1.1:2x1=position' && spots(D.resize(g, 4, 8)) === spots(g) && D.resize(g, 1, 1).boards.length === 1 && D.resize(g, 1, 1).boards[0].w === 1);
  ok('none of the changes touched the grid they started from', JSON.stringify(g) === before); }
ok('the size, the place and the cells in words and in order (what the page draws)', D.sizeText({ cols: 4, rows: 8 }) === '4 columns × 8 rows' && D.sizeText({ cols: 1, rows: 1 }) === '1 column × 1 row' && D.where({ c: 2, r: 3 }) === 'column 2, row 3'
  && D.cells(D.clean({ cols: 2, rows: 2, boards: [board(1, 1, 1, 2, 'position')] })).map((x: DriverGridTestSpot) => (x.board ? 'B' : 'e') + x.c + '.' + x.r).join(' ') === 'B1.1 e2.1 e2.2');

// ---- what a race has ----
ok('a cell with no need always shows; a cell with a need shows when the race has it; an unknown cell never', D.applies('position', {}) && D.applies('position', null) && !D.applies('penalty', {}) && !D.applies('penalty', null) && D.applies('penalty', { penalty: true })
  && !D.applies('penalty', { laps: true }) && !D.applies('nope', { penalty: true }) && D.applies('lapstogo', { laps: true }) && D.applies('flag', { x: 1 }));

// ---- what to draw ----
const all = () => true;
ok('everything shows: all rows and all cells, where the grid has them', drawn(D.layout(def, all)) === 'position@1.1:2x2 last@3.1:2x1 bestlap@3.2:2x1 gap@1.3:2x1 lapstogo@3.3:2x1 pitstop@1.4:2x1 penalty@3.4:2x1 flag@1.5:4x1 laplist@1.6:4x3' && D.layout(def, all).rows === 8 && D.layout(def, all).cols === 4);
ok('...the cells say what they are: their number, their label, and where they sit in the grid they came from', (() => { const L = D.layout(def, all); return L.cells[0].key === 'position' && L.cells[0].label === true && L.cells.every((x: DriverGridTestDrawn, i: number) => x.index === i && x.quiet === false); })());
{ const facts = {}, L = D.layout(def, (k: string) => D.applies(k, facts));
  ok('a race with nothing special (no laps limit, no penalties): a cell that has nothing to show stays blank (quiet) in a row that is drawn: the place stays, the next cells do not move',
    drawn(L) === 'position@1.1:2x2 last@3.1:2x1 bestlap@3.2:2x1 gap@1.3:2x1 lapstogo@3.3:2x1q pitstop@1.4:2x1 penalty@3.4:2x1q flag@1.5:4x1 laplist@1.6:4x3' && L.rows === 8 && L.cells.filter((x: DriverGridTestDrawn) => x.quiet).map((x: DriverGridTestDrawn) => x.key).join() === 'lapstogo,penalty'); }
{ const L = D.layout(def, (k: string) => D.applies(k, { laps: true, penalty: true }));
  ok('a race with laps and penalties: every row is drawn, no cell is blank', L.rows === 8 && L.cells.length === 9 && L.cells.every((x: DriverGridTestDrawn) => !x.quiet)); }
{ const g = D.clean({ cols: 2, rows: 4, boards: [board(1, 1, 1, 3, 'distance'), board(2, 1, 1, 1, 'position'), board(2, 3, 1, 1, 'gap'), board(1, 4, 2, 1, 'penalty')] }), L = D.layout(g, (k: string) => k === 'position' || k === 'gap');
  ok('a tall cell that shows nothing, with a row inside it that nothing else needs: the row is left out and the cell is as tall as the rows of it that are drawn', drawn(L) === 'distance@1.1:1x2q position@2.1:1x1 gap@2.2:1x1' && L.rows === 2); }
{ const g = D.clean({ cols: 2, rows: 3, boards: [board(1, 1, 1, 3, 'position'), board(2, 2, 1, 1, 'penalty')] }), L = D.layout(g, (k: string) => k === 'position');
  ok('a tall cell that shows keeps all its rows, and a blank cell inside them is drawn blank', drawn(L) === 'position@1.1:1x3 penalty@2.2:1x1q' && L.rows === 3); }
ok('nothing to show anywhere: no rows and no cells (the page says so); an empty grid the same', same(D.layout(def, () => false), { cols: 4, rows: 0, cells: [] }) && same(D.layout(D.clean({ cols: 2, rows: 2, boards: [] }), all), { cols: 2, rows: 0, cells: [] }));
ok('layout does not change the grid', (() => { const g = D.DEFAULT(), s = JSON.stringify(g); D.layout(g, () => false); D.layout(g, all); return JSON.stringify(g) === s; })());

// ---- the lane of a device ----
ok('the lane that is on stays while it is in the race; then the lane the device remembers; then the first', D.laneFor([0, 1, 2], 1, 2) === 1 && D.laneFor([0, 1, 2], 5, 2) === 2 && D.laneFor([0, 1, 2], null, 2) === 2 && D.laneFor([0, 1, 2], 5, 7) === 0 && D.laneFor([3, 1], null, null) === 3 && D.laneFor([], 1, 2) === null);
ok('...lane 0 counts as a lane, and a lane that is not in the race (a smaller race now) is skipped', D.laneFor([0, 1], 0, 1) === 0 && D.laneFor([0, 1], null, 0) === 0 && D.laneFor([1, 2], null, 0) === 1);
ok('a device remembers its lane unless it was told not to: a whole number from 0, and nothing else', D.savedLane({ driverLane: 2 }) === 2 && D.savedLane({ driverLane: 0 }) === 0 && D.savedLane({ driverLane: 2, driverRemember: true }) === 2 && D.savedLane({ driverLane: 2, driverRemember: false }) === null
  && D.savedLane({}) === null && D.savedLane(null) === null && D.savedLane({ driverLane: null }) === null && D.savedLane({ driverLane: -1 }) === null && D.savedLane({ driverLane: '2' }) === null && D.savedLane({ driverLane: 1.5 }) === null);
ok('remembering is on unless it is switched off', D.rememberOn({}) && D.rememberOn(null) && D.rememberOn({ driverRemember: true }) && !D.rememberOn({ driverRemember: false }));

// ---- the page loads it, and the style sheet has the cells ----
{ const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8'), css = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'styles.css'), 'utf8');
  ok('the page loads the Driver stats grid after the grid rules of the Leaderboard (which it uses) and before the Live Race pages', html.indexOf('livegrid.js') >= 0 && html.indexOf('livegrid.js') < html.indexOf('drivergrid.js') && html.indexOf('drivergrid.js') < html.indexOf('liveview.js'));
  ok('the style sheet has the grid, a blank cell, the big and the small cell, the list, and the buttons of the map', ['.lv-dgrid{', '.lv-dg{', '.lv-dg.big strong', '.lv-dg.small strong', '.lv-dg.list{', '.lv-dgc{', '.lv-dgc.sel{', '.lv-dgmap{'].every(c => css.includes(c)));
  ok('a blank cell has no box (it is a div without the stat look)', !/\.lv-dg\.quiet\{[^}]*border/.test(css)); }

// ---- a phone keeps its own layout (webapi.js) ----
{ // the browser of another device, in a stand-in: the computer's settings come over the network, what the device chooses stays in its own storage
  const mem = new Map(), computer = { theme: 'dark', driverGrid: { cols: 2, rows: 1, boards: [board(1, 1, 1, 1, 'penalty')] }, driverLane: 3 };
  const win: any = {}, ctx = vm.createContext({ window: win, localStorage: { getItem: (k: string) => (mem.has(k) ? mem.get(k) : null), setItem: (k: string, v: string) => mem.set(k, String(v)), removeItem: (k: string) => mem.delete(k) }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, // any: sandbox value (webapi.js puts its api on it, and the settings that api gives back are read below without checks)
    fetch: async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(computer)) }), location: { hash: '#live' }, JSON, Promise, Error });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'webapi.js'), 'utf8'), ctx);
  const api = win.api, mine = () => JSON.parse(mem.get('slt-viewer') || '{}');
  (async () => {
    const first = await api.getSettings();
    ok('a phone that chose nothing gets the settings of the computer: its grid and its lane', first.driverGrid.boards[0].opt.cell === 'penalty' && first.driverLane === 3 && first.theme === 'dark' && same(api.ownSettings(), {}));
    const own = { cols: 1, rows: 1, boards: [board(1, 1, 1, 1, 'gap')] }, s1 = await api.setSettings({ driverGrid: own });
    ok('a grid saved on the phone stays on the phone (the computer is not asked to keep it), wins over the computer\'s, and shows as the phone\'s own', s1.driverGrid.boards[0].opt.cell === 'gap' && mine().driverGrid.boards[0].opt.cell === 'gap' && api.ownSettings().driverGrid.boards[0].opt.cell === 'gap' && (await api.getSettings()).driverGrid.boards[0].opt.cell === 'gap');
    const s2 = await api.setSettings({ driverGrid: null });
    ok('null takes it out again: the computer\'s grid shows, and nothing of it is left on the phone', s2.driverGrid.boards[0].opt.cell === 'penalty' && !('driverGrid' in mine()) && !('driverGrid' in api.ownSettings()) && (await api.getSettings()).driverGrid.boards[0].opt.cell === 'penalty');
    const s3 = await api.setSettings({ driverLane: 1, driverRemember: true });
    ok('the lane of the phone is its own too, and null (not remembering) takes it out so the computer\'s shows', s3.driverLane === 1 && mine().driverLane === 1 && (await api.setSettings({ driverLane: null })).driverLane === 3 && !('driverLane' in mine()) && mine().driverRemember === true);
    ok('other settings of the phone are not touched by taking one out', (await api.setSettings({ liveBoard: { design: 'R' }, driverGrid: own })).liveBoard.design === 'R' && (await api.setSettings({ driverGrid: null })).liveBoard.design === 'R' && mine().liveBoard.design === 'R');
    console.log(fails ? `\n${fails} FAILED` : '\nALL DRIVER GRID TESTS PASSED');
    process.exit(fails ? 1 : 0);
  })().catch(e => { console.log('FAIL ' + (e.stack || e)); process.exit(1); });
}
