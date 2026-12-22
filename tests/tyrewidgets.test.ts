// 1.40.0: the Tyre Wear widget (tyrewidgets.js), its place in the register, the Leaderboard column, the cells of the Driver stats grid, and what the Tyre Change folder shows (tyreui.js).
const E = require('../renderer/engine.js'), T = require('../renderer/tyrewear.js');
require('../renderer/weather.js');
const Tyw = require('../renderer/tyrewidgets.js'), Wd = require('../renderer/widgets.js'),
  Tm = require('../renderer/timing.js'), Dg = require('../renderer/drivergrid.js');
let fails = 0;
const ok = (name: string, cond: boolean | null) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

const entries = (n: number) => Array.from({ length: n }, (_, i) => ({ lane: i, driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i, carName: 'car' + i, tyre: ['S', 'M', 'H', 'W'][i] }));
const race = (rec: Partial<SF.TyreWearSystem> | null, o: { type?: string; ctx?: unknown } = {}) => { const r = E.createRace({ type: o.type || 'race', laps: 60, duration: 30, endRule: 'all', entries: entries(2), tyrewear: rec === null ? undefined : T.clean(rec, o.ctx) }); r.start(0); return r; };
const S = (eng: SF.Race, at = 20000) => ({ eng, now: at, phase: 'running', setup: { sessionType: 'race', laps: 60 }, heat: null, rowDesigns: [], carByLane: (l: number) => eng.cars.find((c: SF.Car) => c.lane === l) || null, rowOf: (c: SF.Car) => eng.standings().find((x) => x.car === c), standings: () => eng.standings(), laneColorsOf: () => ({}), flashOf: () => null, personalBest: () => Infinity });
const row = (life: number, o: Record<string, unknown> = {}) => ({ lane: 0, code: 'S', tyre: 'Soft', color: '#e8002d', life, shown: T.shownLife(life), level: T.levelOf({ warn: 25, crit: 10 }, life), effect: 2, effectText: '+2%', leftText: '14 laps', lapsLeft: 14, fitting: null, fitLeft: null, stops: 0, ...o });
const html = (r: unknown, opt: unknown) => Tyw.rowHtml(r, opt).html;

// ---- the options ----
{ const o: SF.WidgetOptionSpec[] = Tyw.OPTIONS, keys = o.map((x: SF.WidgetOptionSpec) => x.key);
  ok('the widget has every option that was approved: the picture size, look, bar direction and thickness, percentage, laps left, grip effect, tyre name, BOX NOW, and the three colours', ['pictureScale', 'look', 'dir', 'thick', 'showPct', 'showLeft', 'showGrip', 'showName', 'showBox', 'okColor', 'warnColor', 'critColor'].every(k => keys.includes(k)) && keys.includes('imageSet') && Tyw.DEFAULTS.pictureScale === 55 && Tyw.pictureScale({}) === 55 && Tyw.pictureScale({ pictureScale: 2 }) === 20 && Tyw.pictureScale({ pictureScale: 99 }) === 80 && o.find((x: SF.WidgetOptionSpec) => x.key === 'pictureScale')!.show!({ look: 'wear' }) && !o.find((x: SF.WidgetOptionSpec) => x.key === 'pictureScale')!.show!({ look: 'bar' }));
  ok('...four looks: the tyre that wears away, the tyre with a ring, a bar, a number only', Tyw.LOOKS.map((x: string[]) => x[0]).join() === 'wear,ring,bar,number');
  ok('...the bar options show only for the bar look', o.find((x: SF.WidgetOptionSpec) => x.key === 'dir')!.show!({ look: 'bar' }) && !o.find((x: SF.WidgetOptionSpec) => x.key === 'dir')!.show!({ look: 'wear' }) && o.find((x: SF.WidgetOptionSpec) => x.key === 'thick')!.show!({ look: 'bar' }) && !o.find((x: SF.WidgetOptionSpec) => x.key === 'thick')!.show!({}));
  ok('...the defaults: wears away, percentage, laps left and grip on, the name off, BOX NOW on', Tyw.DEFAULTS.look === 'wear' && Tyw.DEFAULTS.showPct === true && Tyw.DEFAULTS.showLeft === true && Tyw.DEFAULTS.showGrip === true && Tyw.DEFAULTS.showName === false && Tyw.DEFAULTS.showBox === true);
  ok('...the picture set choice is the one of the Tyres widget (kind tyres)', o.find((x: SF.WidgetOptionSpec) => x.key === 'imageSet')!.kind === 'tyres'); }

// ---- the tyre that wears away ----
{ const a = Tyw.wearSvg('S', 100), b = Tyw.wearSvg('S', 50), c = Tyw.wearSvg('S', 0), d = Tyw.wearSvg('S', 12);
  ok('life indicator shows full, half and empty life without changing the compound', a.includes('stroke-dasharray="100.00 100"') && b.includes('stroke-dasharray="50.00 100"') && c.includes('stroke-dasharray="0.00 100"'));
  ok('flat rubber and compound bands remain at every life level', [a,b,c,d].every(s=>s.includes('fill="#121619"')&&s.includes('class="tyre-bands"')&&s.includes('fill="#e8002d"')&&s.includes('data-tyre-letter="S"')));
  ok('Wet and Intermediate keep their own colour and lettering', Tyw.wearSvg('W',60).includes('#0067ff')&&Tyw.wearSvg('INT',60).includes('data-tyre-letter="I"'));
  ok('...it says what it is for a screen reader', b.includes('aria-label="Soft tyres, 50% life"')); }

// ---- the ring ----
{ const r = Tyw.ringSvg(62, '#3ecf8e'), z = Tyw.ringSvg(0, '#e5484d');
  ok('the ring is a circle of r=46 with pathLength 100, a dash of the life, turned to start at the top', r.includes('r="46"') && r.includes('pathLength="100"') && r.includes('stroke-dasharray="62.00 100"') && r.includes('rotate(-90 50 50)'));
  ok('...at 0% only the empty track is drawn', !z.includes('stroke-dasharray')); }

// ---- the content of a lane ----
{ const wear = html(row(62), {}), ring = html(row(62), { look: 'ring' }), bar = html(row(62), { look: 'bar' }), vbar = html(row(62), { look: 'bar', dir: 'vertical', thick: 40 }), num = html(row(62), { look: 'number' });
  ok('the tyre that wears away shows the picture, the percentage, what is left and the grip effect', wear.includes('twpic') && wear.includes('>62%<') && wear.includes('14 laps left') && wear.includes('grip +2%') && !wear.includes('Soft<'));
  ok('...the ring look has the ring and the tyre in it (the drawn tyre without a picture set)', ring.includes('twringw') && ring.includes('stroke-dasharray="62.00 100"') && ring.includes('twin'));
  ok('...a picture set tyre goes inside the ring', Tyw.rowHtml(row(62), { look: 'ring', tyreImages: { S: 'data:image/png;base64,AAA' } }).html.includes('src="data:image/png;base64,AAA"'));
  ok('...the bar is the bar of the Fuel widget (fbar, ffill, ftxt) with the percentage and what is left in it, and the tyre chip in front', bar.includes('class="fbar"') && bar.includes('width:62%') && bar.includes('62% · 14 laps') && bar.includes('twchip2'));
  ok('...the vertical bar stands up (fv, height), has the thickness, and no chip', vbar.includes('fbar fv') && vbar.includes('height:62%') && vbar.includes('--th:40') && !vbar.includes('twchip2'));
  ok('...a bar that stands up is narrow, so it keeps a short value inside and selected laps below', /class="ftxt">62%</.test(vbar) && vbar.includes('14 laps') && /class="ftxt">BOX</.test(html(row(0, { level: 'out', leftText: '0 laps' }), { look: 'bar', dir: 'vertical' })) && /class="ftxt">14 laps</.test(html(row(62), { look: 'bar', dir: 'vertical', showPct: false })));
  ok('...number only: "62% · 14 laps"', num.includes('62% · 14 laps') && !num.includes('twpic'));
  ok('...number only with just the laps ticked is "14 laps"; with all facts off it does not restore the percentage', html(row(62), { look: 'number', showPct: false }).includes('>14 laps<') && !html(row(62), { look: 'number', showPct: false, showLeft: false, showGrip: false }).includes('62%')); }

// ---- the switches ----
{ const w = (o: Record<string, unknown>, r = row(62)) => html(r, o);
  ok('the percentage switch', !w({ showPct: false }).includes('twpct') && w({}).includes('twpct'));
  ok('the laps left switch', !w({ showLeft: false }).includes('laps left') && w({}).includes('laps left'));
  ok('the grip effect switch (and a car that is not helped or hindered through the fuel rules shows none)', !w({ showGrip: false }).includes('grip') && !w({}, row(62, { effect: null })).includes('grip'));
  ok('the tyre name switch', w({ showName: true }).includes('twnm">Soft<') && !w({}).includes('twnm'));
  ok('the grip effect says minus with a real minus sign and has the colours', w({}, row(30, { effect: -9, effectText: T.effectText(-9) })).includes('grip −9%') && w({}, row(30, { effect: -9, effectText: '−9%' })).includes('twgr down') && w({}).includes('twgr up'));
  const out = row(0, { level: 'out', leftText: '0 laps', effect: -30, effectText: '−30%' });
  ok('at 0% it says BOX NOW instead of the laps left, and the widget turns dark red', w({}, out).includes('BOX NOW') && !w({}, out).includes('laps left') && Tyw.rowHtml(out, {}).bg === '#4a1f22');
  ok('...with the switch off it says what is left (0 laps), the widget still turns dark red', !w({ showBox: false }, out).includes('BOX NOW') && w({ showBox: false }, out).includes('0 laps left') && Tyw.rowHtml(out, { showBox: false }).bg !== undefined);
  ok('...the number only look says BOX', html(out, { look: 'number' }).includes('0% · BOX') && html(out, { look: 'bar' }).includes('0% · BOX'));
  ok('...above 0% the widget keeps its own background', Tyw.rowHtml(row(62), {}).bg === undefined && Tyw.rowHtml(row(8, { level: 'crit' }), {}).bg === undefined); }

// ---- the colours follow the warning levels ----
{ const col = (life: number, o?: Record<string, unknown>) => { const m = /class="twpct" style="color:([^"]+)"/.exec(html(row(life), o)); return m && m[1]; };
  ok('green above the warning level, amber at it and below, red at the critical level and below, red at 0%', col(80) === '#3ecf8e' && col(25) === '#ffb84d' && col(11) === '#ffb84d' && col(10) === '#e5484d' && col(3) === '#e5484d');
  ok('...the colours are the ones of the widget, and a colour that is not a colour is the standard', col(80, { okColor: '#00ff00' }) === '#00ff00' && col(80, { okColor: 'red;background:url(x)' }) === '#3ecf8e'); }

// ---- Distance Racing says metres ----
{ const r = race({ unit: 'distance' }, { ctx: { laneLen: [15, 15], disp: 'm' } }); r.cross(0, 10000);
  const h = Tyw.content({}, r.cars[0], S(r), 10000).html;
  ok('in a race that counts per distance the words say "m left" (and feet when the app says feet)', /\d+ m left/.test(h) && !h.includes('laps left'));
  const f = race({ unit: 'distance' }, { ctx: { laneLen: [15, 15], disp: 'ft' } }); f.cross(0, 10000);
  ok('...feet', /\d+ ft left/.test(Tyw.content({}, f.cars[0], S(f), 10000).html)); }

// ---- from a race ----
{ const r = race({}); r.cross(0, 10000); r.cross(0, 20000);
  const c = Tyw.content({}, r.cars[0], S(r), 20000), c1 = Tyw.content({ look: 'number' }, r.cars[1], S(r), 20000);
  ok('the widget reads the life from the race: a Soft after two laps is 91%, a Medium that has not driven is 100%', c.html.includes('>91%<') && c1.html.includes('100%'));
  ok('a race without Tyre Wear shows a dash, and so does a lane that is not in the race', Tyw.content({}, race(null).cars[0], S(race(null)), 0).html === '–' && Tyw.content({}, { lane: 9 }, S(r), 0).html === '–');
  const pit = race({ changeSeconds: 4 }); pit.cross(0, 10000); pit.block(0, 12000); pit.tick(15000);
  const fit = Tyw.content({}, pit.cars[0], S(pit), 15000).html;
  ok('while the tyres are being changed it says Fitting, with the seconds that are left', fit.includes('twfit') && /Fitting Soft · 1\.0 s/.test(fit)); }

// ---- the sample of the layout editor ----
{ const s = (l: number) => Tyw.sample(l, {});
  ok('the layout editor shows made-up lanes from new to worn out (100%, 62%, 35%, 12%, BOX NOW)', s(0).includes('100%') && s(1).includes('62%') && s(2).includes('35%') && s(3).includes('12%') && s(4).includes('BOX NOW'));
  ok('...in every look (the picture, the ring, the bar, the number)', Tyw.sample(1, { opt: { look: 'wear' } }).includes('twpic') && Tyw.sample(1, { opt: { look: 'ring' } }).includes('twringw') && Tyw.sample(1, { opt: { look: 'bar' } }).includes('fbar') && Tyw.sample(1, { opt: { look: 'number' } }).includes('62% · 14 laps')); }

// ---- the cell of the grids ----
{ const c = Tyw.cellHtml(row(62)), w = Tyw.cellHtml(row(20, { level: 'warn' })), x = Tyw.cellHtml(row(5, { level: 'crit' }));
  ok('the Tyres cell: a tyre chip, the life and a small bar', c.includes('twchip2') && c.includes('>62%<') && c.includes('twmini') && c.includes('width:62.0%'));
  ok('...amber and red follow the warning levels', w.includes('#ffb84d') && x.includes('#e5484d') && c.includes('#3ecf8e'));
  ok('...no tyre wear: a dash; plain text for a PDF', Tyw.cellHtml(null) === '–' && Tyw.cellText(row(62)) === 'S 62%' && Tyw.cellText(null) === '–'); }

// ---- the register ----
{ const def = Wd.REGISTRY.find((x: SF.WidgetKind) => x.type === 'tyrelife');
  ok('the register has the Tyre Wear widget: per lane, in the Tyres group, with the options and a sample', !!def && def.perLane && def.group === 'Tyres' && def.options === Tyw.OPTIONS && typeof def.sample === 'function' && def.label === 'Tyre Wear');
  ok('...a picture set of tyres chosen in the widget gives its pictures', (Wd.resolveOpt({ type: 'tyrelife', opt: { imageSet: 's1' } }, [{ id: 's1', kind: 'tyres', images: { S: 'data:x' } }]).tyreImages || {}).S === 'data:x');
  ok('...the Leaderboard has a Tyre life column that is off to begin with', (Wd.REGISTRY.find((x: SF.WidgetKind) => x.type === 'leaderboard').options.find((o: SF.WidgetOptionSpec) => o.key === 'colTyres') || {}).default === false);
  const rows = [{ pos: 1, name: 'A', laps: '3', best: '9.1', gap: '', tyres: '<b>T</b>' }];
  ok('...and puts the cell in the table when it is ticked, nothing when it is not', Wd.leaderHtml(rows, { colTyres: true }).includes('<td class="lb-tyres"><b>T</b></td>') && !Wd.leaderHtml(rows, {}).includes('lb-tyres')); }

// ---- in the live page ----
{ const r = race({}); r.cross(0, 10000); r.cross(1, 10000);
  const out = Tm.content({ type: 'tyrelife', lane: 0, opt: {} }, S(r, 10000)), none = Tm.content({ type: 'tyrelife', lane: 0, opt: {} }, S(race(null), 10000));
  ok('the timing page draws the widget for a lane (a Soft after one lap: 96%) and a dash when the race has no Tyre Wear', (out.html || '').includes('>96%<') && none.html === '–');
  const lb = Tm.content({ type: 'leaderboard', opt: { colTyres: true } }, S(r, 10000)), lb0 = Tm.content({ type: 'leaderboard', opt: {} }, S(r, 10000));
  ok('the Leaderboard shows the Tyre life column when it is ticked: a chip, the life and a bar for every driver', (lb.html.match(/class="lb-tyres"><span class="twcell/g) || []).length === 2 && lb.html.includes('>96%<') && lb.html.includes('>97%<') && !lb0.html.includes('lb-tyres'));
  const lbNo = Tm.content({ type: 'leaderboard', opt: { colTyres: true } }, S(race(null), 10000));
  ok('...in a race without Tyre Wear the column shows dashes', lbNo.html.includes('lb-tyres') && !lbNo.html.includes('twcell')); }

// ---- the Driver stats grid ----
{ const cells = Dg.CELLS || [], a = cells.find((x: { key: string }) => x.key === 'tyrelife'), b = cells.find((x: { key: string }) => x.key === 'tyreleft');
  ok('the Driver stats grid has two new cells: Tyre life (chip, life, bar) and Tyre laps left (a number)', !!a && !!b && a.type === 'tyrelife' && a.opt.look === 'cell' && b.type === 'tyrelife' && b.opt.look === 'number' && b.opt.showPct === false);
  ok('...they show only in a race with Tyre Wear (not with just a weather system)', Dg.applies('tyrelife', { tyrewear: true }) && !Dg.applies('tyrelife', { tyres: true }) && Dg.applies('tyreleft', { tyrewear: true }) && !Dg.applies('tyreleft', {}) && Dg.NEEDS.tyrewear.includes('Tyre Wear System'));
  ok('...a saved grid with them keeps them', Dg.clean({ cols: 4, rows: 8, boards: [{ c: 1, r: 1, w: 2, h: 1, opt: { cell: 'tyrelife', label: true } }] }).boards.length === 1); }

// ---- 1.41.0: the Available Tyres widget (the sets that are left) ----
{ const raceSets = (rec: Partial<SF.TyreWearSystem>, o = {}) => { const r = E.createRace({ type: 'race', laps: 60, duration: 30, endRule: 'all', entries: entries(2).map((e, _i) => ({ ...e, ...((o as { team?: boolean }).team ? { teamId: 'tm', teamName: 'Team Red' } : {}) })), tyrewear: T.clean(rec) }); r.start(0); return r; };
  const strip = (h: string) => h.replace(/<svg[\s\S]*?<\/svg>/g, '<svg/>');
  const sRow = (o: Record<string, unknown> = {}) => ({ lane: 0, code: 'S', own: 'S', sets: { H: 2, M: 1, S: 1, SS: 1, US: 0, HS: 0, SH: 0, INT: 2, W: 0 }, setsStart: { H: 2, M: 2, S: 2, SS: 1, US: 0, HS: 0, SH: 0, INT: 2, W: 2 }, setsTotal: 7, setsMode: 'car', teamName: '', teamDrivers: [], next: { code: 'S', kind: 'same' }, queued: '', fitting: null, ...o });
  const o = Tyw.SETS_OPTIONS, keys = o.map((x: SF.WidgetOptionSpec) => x.key);
  ok('the widget has every option that was approved: the look, the ring, NEXT, dim, hide the tyres that are not allowed, the team name, and the picture set', ['imageSet', 'look', 'showRing', 'showNext', 'dim', 'hideNo', 'showTeam'].every(k => keys.includes(k)) && keys.length === 7);
  ok('...four looks: tyres with a number, tyres with dots, a list, a number only', Tyw.SET_LOOKS.map((x: string[]) => x[0]).join() === 'tyres,dots,list,number');
  ok('...the ring and NEXT are for the looks with tyres in a row (tyres, dots), not for the list or the number', ['showRing', 'showNext'].every(k => o.find((x: SF.WidgetOptionSpec) => x.key === k).show({}) && o.find((x: SF.WidgetOptionSpec) => x.key === k).show({ look: 'dots' }) && !o.find((x: SF.WidgetOptionSpec) => x.key === k).show({ look: 'list' }) && !o.find((x: SF.WidgetOptionSpec) => x.key === k).show({ look: 'number' })));
  ok('...the defaults: tyres with a number, ring, NEXT, dim and the team name on, the tyres that are not allowed shown', Tyw.SETS_DEFAULTS.look === 'tyres' && Tyw.SETS_DEFAULTS.showRing === true && Tyw.SETS_DEFAULTS.showNext === true && Tyw.SETS_DEFAULTS.dim === true && Tyw.SETS_DEFAULTS.showTeam === true && Tyw.SETS_DEFAULTS.hideNo === false);
  ok('...the picture set choice is the one of the Tyres widget (kind tyres)', o.find((x: SF.WidgetOptionSpec) => x.key === 'imageSet').kind === 'tyres');

  const a = Tyw.setsRowHtml(sRow({ next: { code: 'SS', kind: 'queued' }, queued: 'SS' }), {}).html;
  ok('tyres with a number: all nine tyres in order, with the number of sets left under each', ['H', 'M', 'S', 'SS', 'US', 'HS', 'SH', 'INT', 'W'].every(c => a.includes(`data-tyre="${c}"`)) && a.indexOf('data-tyre="H"') < a.indexOf('data-tyre="M"') && a.indexOf('data-tyre="SH"') < a.indexOf('data-tyre="INT"') && a.indexOf('data-tyre="INT"') < a.indexOf('data-tyre="W"')
    && [2, 1, 1, 1, 0, 0, 0, 2, 0].every((n, i) => strip(a).split('<b class="twav-n">')[i + 1].startsWith(String(n) + '<')));
  ok('...a ring on the tyre that is on the car (the Soft) and nowhere else', (a.match(/twav-c on/g) || []).length === 1 && /twav-c on" style="--tc:#e8002d"/.test(a));
  ok('...NEXT on the tyre that goes on at the next stop (the Supersoft the Race Director queued), once', (a.match(/<em class="twav-next">NEXT<\/em>/g) || []).length === 1 && /data-tyre="SS">\s*<em class="twav-next">NEXT/.test(a));
  ok('...a tyre with no sets left (the historic compounds and Wet) is dimmed, the others are not', /twav-t zero" data-tyre="W"/.test(a) && (a.match(/twav-t zero/g) || []).length === 4);
  ok('...the ring follows the tyre that is on the car, not the one it races on: in the rain the Intermediate has it, the Medium (its own) does not', (() => { const x = Tyw.setsRowHtml(sRow({ code: 'INT', own: 'M' }), {}).html; return (x.match(/twav-c on/g) || []).length === 1 && /twav-c on" style="--tc:#43b02a"/.test(x) && !/twav-c on" style="--tc:#ffd12e"/.test(x); })());
  const b = Tyw.setsRowHtml(sRow(), { showRing: false, showNext: false, dim: false }).html, c = Tyw.setsRowHtml(sRow({ next: { code: 'W', kind: 'weather' } }), {}).html;
  ok('...with the switches off there is no ring, no NEXT and no dimming', !b.includes('twav-c on') && !b.includes('twav-next') && !b.includes('zero') && /<b class="twav-n">0</.test(b));
  ok('...nothing queued ("same") has no NEXT; the tyre the weather asks for gets it', !a.replace(/<em class="twav-next">NEXT<\/em>/, '').includes('NEXT') && !Tyw.setsRowHtml(sRow(), {}).html.includes('NEXT') && /data-tyre="W">\s*<em class="twav-next">NEXT/.test(c));
  const d = Tyw.setsRowHtml(sRow(), { look: 'dots' }).html;
  ok('dots: a dot for every set of the system, full for the ones that are still in the box (the Medium has 2, one is left: one full, one empty)', (() => { const m = /data-tyre="M">[\s\S]*?<span class="twav-dots">([\s\S]*?)<\/span>/.exec(d); return m && m[1] === '<i class="f"></i><i class=""></i>'; })() && !d.includes('twav-n'));
  ok('...a tyre that is not allowed (0 sets in the system) has no dots at all, and the Wet that has none left has two empty ones', (() => { const x = Tyw.setsRowHtml(sRow({ setsStart: { H: 2, M: 2, S: 2, SS: 1, INT: 2, W: 0 }, sets: { H: 2, M: 1, S: 1, SS: 1, INT: 2, W: 0 } }), { look: 'dots' }).html; const m = /data-tyre="W">[\s\S]*?<span class="twav-dots">([\s\S]*?)<\/span>/.exec(x); return m && m[1] === ''; })() && /data-tyre="W">[\s\S]*?<span class="twav-dots"><i class=""><\/i><i class=""><\/i>/.test(d));
  const l = Tyw.setsRowHtml(sRow(), { look: 'list' }).html;
  ok('list: a row for every tyre with its name and number, no ring and no NEXT', ['Hard', 'Medium', 'Soft', 'Supersoft', 'Ultrasoft', 'Hypersoft', 'Superhard', 'Intermediate', 'Wet'].every(n => l.includes(`<span class="twav-nm">${n}</span>`)) && (l.match(/<b>\d<\/b>/g) || []).length === 9 && !l.includes('twav-c on') && !l.includes('NEXT') && /twav-row zero"[^>]*>[\s\S]*?Wet/.test(l));
  const n = Tyw.setsRowHtml(sRow(), { look: 'number' }).html, n1 = Tyw.setsRowHtml(sRow({ setsTotal: 1 }), { look: 'number' }).html, n0 = Tyw.setsRowHtml(sRow({ setsTotal: 0 }), { look: 'number' }).html;
  ok('number only: "7 sets left"; one set is "1 set left", none "0 sets left"', n.includes('<b>7</b><span>sets left</span>') && n1.includes('<b>1</b><span>set left</span>') && n0.includes('<b>0</b><span>sets left</span>') && !n.includes('data-tyre'));
  const h = Tyw.setsRowHtml(sRow({ setsStart: { H: 2, M: 2, S: 2, SS: 1, INT: 2, W: 0 } }), { hideNo: true }).html;
  ok('hide the tyres this race does not allow: the Wet (0 sets in the system) goes, the others stay; a Wet that has none left (it was allowed) stays', !h.includes('data-tyre="W"') && ['H', 'M', 'S', 'SS', 'INT'].every(k => h.includes(`data-tyre="${k}"`)) && Tyw.setsRowHtml(sRow(), { hideNo: true }).html.includes('data-tyre="W"'));
  const t = Tyw.setsRowHtml(sRow({ setsMode: 'team', teamName: 'Team Red', teamDrivers: ['Dutch', 'Maria'] }), {}).html;
  ok('shared sets: who shares them ("Shared by Team Red", "Dutch and Maria"), unless the switch is off; three drivers read "A, B and C"', t.includes('<small>Shared by</small><b>Team Red</b><small>Dutch and Maria</small>') && !Tyw.setsRowHtml(sRow({ setsMode: 'team', teamName: 'Team Red', teamDrivers: ['Dutch', 'Maria'] }), { showTeam: false }).html.includes('Team Red')
    && Tyw.setsRowHtml(sRow({ setsMode: 'team', teamName: 'T', teamDrivers: ['A', 'B', 'C'] }), {}).html.includes('<small>A, B and C</small>') && !a.includes('Shared by'));
  ok('...a team with no name (a lane that has no team) does not say "shared"', !Tyw.setsRowHtml(sRow({ setsMode: 'team', teamName: '' }), {}).html.includes('Shared by'));
  ok('a name or a text that comes from the data is escaped', Tyw.setsRowHtml(sRow({ setsMode: 'team', teamName: '<i>x</i>', teamDrivers: ['<b>'] }), {}).html.includes('&lt;i&gt;x&lt;/i&gt;') && !Tyw.setsRowHtml(sRow({ setsMode: 'team', teamName: '<i>x</i>', teamDrivers: ['<b>'] }), {}).html.includes('<i>x</i>'));
  ok('your own tyre pictures (a picture set) are used for the tyres', Tyw.setsRowHtml(sRow(), { tyreImages: { S: 'data:image/png;base64,AAA' } }).html.includes('data:image/png;base64,AAA'));
  ok('a race with no limit on the sets says so, a lane with no row shows a dash', Tyw.setsRowHtml(sRow({ sets: null }), {}).html.includes('No limit on the sets') && Tyw.setsRowHtml(null, {}).html === '–');
  ok('an unknown look is the tyres with numbers', Tyw.setsRowHtml(sRow(), { look: 'nonsense' }).html.includes('twav-n'));

  // what the page draws: from a real race
  const r = raceSets({ setsMode: 'car', sets: { H: 2, M: 2, S: 2, SS: 1, INT: 2, W: 2 }, changeSeconds: 0 }); r.twQueue(0, 'SS', 100);
  const out = Tm.content({ type: 'tyresets', lane: 0, opt: {} }, S(r, 10000)), none = Tm.content({ type: 'tyresets', lane: 0, opt: {} }, S(race(null), 10000));
  ok('the widget of a lane shows the box of its car from the race: the Soft car starts with 1 Soft left, 2 Hard, NEXT on the queued Supersoft', out.html.includes('data-tyre="S"') && /data-tyre="S">[\s\S]*?<b class="twav-n">1</.test(out.html) && /data-tyre="H">[\s\S]*?<b class="twav-n">2</.test(out.html) && /data-tyre="SS">\s*<em class="twav-next">NEXT/.test(out.html) && out.html.includes('twav-c on'));
  ok('...the other lane has its own box (the Medium car: 1 Medium left, 2 Soft)', (() => { const x = Tm.content({ type: 'tyresets', lane: 1, opt: {} }, S(r, 10000)).html; return /data-tyre="M">[\s\S]*?<b class="twav-n">1</.test(x) && /data-tyre="S">[\s\S]*?<b class="twav-n">2</.test(x) && !x.includes('NEXT'); })());
  ok('...in a race without Tyre Wear a dash', none.html === '–');
  const u = Tm.content({ type: 'tyresets', lane: 0, opt: {} }, S(race({}), 10000));
  ok('...in a race with no limit on the sets: the words say so', u.html.includes('No limit on the sets'));
  const tm = raceSets({ setsMode: 'team', sets: { H: 2, M: 2, S: 3, SS: 1, INT: 2, W: 2 } }, { team: true }), tx = Tm.content({ type: 'tyresets', lane: 0, opt: {} }, S(tm, 10000)).html;
  ok('...the team that shares the sets: both lanes say who shares the box, and they show the same numbers (a ring on the tyre that is on that lane\'s car)', (() => { const ty = Tm.content({ type: 'tyresets', lane: 1, opt: {} }, S(tm, 10000)).html, nums = (h: string) => (h.match(/<b class="twav-n">\d+/g) || []).join();
    return tx.includes('Shared by') && tx.includes('Team Red') && tx.includes('D0 and D1') && ty.includes('D0 and D1') && nums(tx) === nums(ty) && /twav-c on" style="--tc:#e8002d"/.test(tx) && /twav-c on" style="--tc:#ffd12e"/.test(ty); })());
  const reg = Wd.REGISTRY.find((x: SF.WidgetKind) => x.type === 'tyresets');
  ok('it is in the register as Available Tyres, in the folder Tyres, one for every lane, with its options and a sample', reg && reg.label === 'Available Tyres' && reg.group === 'Tyres' && reg.perLane === true && reg.options === Tyw.SETS_OPTIONS && typeof reg.sample === 'function' && reg.sample(0, { opt: {} }).includes('twav'));
  ok('the stock preview follows the production race set allocation', [0,1].every(lane=>reg.sample(lane,{opt:{}})===require('../renderer/widgetpreview').content({type:'tyresets',lane,opt:{}}).html));
  ok('...a picture set of tyres chosen in the widget gives its pictures', (Wd.resolveOpt({ type: 'tyresets', opt: { imageSet: 's1' } }, [{ id: 's1', kind: 'tyres', images: { S: 'data:x' } }]).tyreImages || {}).S === 'data:x'); }

console.log(fails ? `${fails} TYRE WIDGET TESTS FAILED` : 'ALL TYRE WIDGET TESTS PASSED');
process.exit(fails ? 1 : 0);
