// App Settings › Calculations: the drag calculators (PLAN.md §10, decision 13): scale speed and ET, where the beams go for a scale and length, a dial-in
// from the last passes with the handicap between two cars, and package and margin of victory. Pure sums (tested) and a page that types them in; nothing
// here changes a race or a stored time.
const CalculationPageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits,
    S: typeof DragStripLib = node ? require!('./drag/strip.js') : root.DragStrip;
  const { esc, tile } = G;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  // the figures of one pass: the real and the scale speed in the trap and on average, and what a real car would do that looks the same (√scale)
  function speedOf(o: { scale: number; ft: number; et: number | null; trapFt: number | null; trap: number | null }) {
    const mm = U.scaleFtToMm(o.ft, o.scale),
      avg = o.et && o.et > 0 ? U.speeds(U.mmps(mm, Math.round(o.et * 1e6)), o.scale) : null,
      trap =
        o.trap && o.trap > 0 && o.trapFt && o.trapFt > 0
          ? U.speeds(U.mmps(U.scaleFtToMm(o.trapFt, o.scale), Math.round(o.trap * 1e6)), o.scale)
          : null,
      root2 = Math.sqrt(U.scaleOf(o.scale));
    return {
      mm,
      avg,
      trap,
      likeEt: o.et && o.et > 0 ? o.et * root2 : null,
      likeMph: trap ? trap.realMph * root2 : null,
      likeKmh: trap ? trap.realKmh * root2 : null
    };
  }
  // a dial-in from typed ETs (seconds): the average of the last ones, without a pass more than 3 % off the middle one
  function dialFrom(list: number[], last = 5) {
    const a = list.filter(x => ok(x) && x > 0).slice(-last);
    if (!a.length) return null;
    const mid = a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)],
      used = a.filter(x => Math.abs(x - mid) <= mid * 0.03),
      avg = used.reduce((s, x) => s + x, 0) / used.length,
      sd = used.length > 1 ? Math.sqrt(used.reduce((s, x) => s + (x - avg) ** 2, 0) / (used.length - 1)) : null;
    return { dial: Math.round(avg * 1000) / 1000, avg, sd, used: used.length, left: a.length - used.length, best: Math.min(...used) };
  }
  interface Side {
    rt: number | null;
    et: number | null;
    dial: number | null;
    mph: number | null;
  }
  // who wins a pair and by how much. µs from the first green; with dial-ins the slower car gets its green first
  function margin(L: Side, R: Side, o: { scale: number; breakout: boolean }) {
    if (!ok(L.rt) || !ok(R.rt) || !ok(L.et) || !ok(R.et)) return null;
    const both = ok(L.dial) && L.dial > 0 && ok(R.dial) && R.dial > 0,
      us = (v: number) => Math.round(v * 1e6),
      top = both ? Math.max(L.dial!, R.dial!) : 0,
      start = { L: both ? us(top) - us(L.dial!) : 0, R: both ? us(top) - us(R.dial!) : 0 },
      pack = { L: us(L.rt) + us(L.et), R: us(R.rt) + us(R.et) },
      at = { L: start.L + pack.L, R: start.R + pack.R };
    const under = { L: both && o.breakout ? us(L.dial!) - us(L.et) : 0, R: both && o.breakout ? us(R.dial!) - us(R.et) : 0 };
    let win: 'L' | 'R' | null = at.L === at.R ? null : at.L < at.R ? 'L' : 'R',
      why = 'first to the finish';
    const redL = L.rt < 0,
      redR = R.rt < 0;
    if (redL || redR) {
      win =
        redL && redR
          ? start.L + us(L.rt) === start.R + us(R.rt)
            ? null
            : start.L + us(L.rt) < start.R + us(R.rt)
              ? 'R'
              : 'L'
          : redL
            ? 'R'
            : 'L';
      why = redL && redR ? 'the other car left too early first' : 'the other car had a red light';
    } else if (under.L > 0 || under.R > 0) {
      win = under.L > 0 && under.R > 0 ? (under.L === under.R ? win : under.L < under.R ? 'L' : 'R') : under.L > 0 ? 'R' : 'L';
      why = under.L > 0 && under.R > 0 ? 'the smaller breakout' : 'the other car broke out';
    } else if (win && !both && (win === 'L' ? L.et > R.et : R.et > L.et)) why = 'a holeshot: the slower car won on the light';
    const gap = Math.abs(at.L - at.R),
      late: 'L' | 'R' = at.L > at.R ? 'L' : 'R',
      v = (late === 'L' ? L : R).mph,
      mm = ok(v) && v > 0 ? (gap / 1e6) * U.mphToMmps(v) : null;
    return { win, why, gap, pack, start, mm, lengths: mm === null ? null : mm / U.carLengthMm(o.scale) };
  }

  // ---- the page ----
  const v: Record<string, string> = {
    scale: '24',
    ft: '660',
    et: '1.0800',
    trapFt: '66',
    trap: '0.0489',
    bScale: '24',
    bFt: '660',
    ets: '1.151 1.148 1.153 1.149 1.150',
    dL: '1.15',
    dR: '1.24',
    rtL: '0.052',
    etL: '1.1520',
    mL: '38.4',
    diL: '',
    rtR: '0.071',
    etR: '1.1410',
    mR: '38.8',
    diR: '',
    breakout: 'yes'
  };
  const kmh = () => state.settings.speedUnit === 'kmh';
  const SCALES: [string, string][] = [
      ['24', '1/24'],
      ['25', '1/25'],
      ['32', '1/32'],
      ['43', '1/43'],
      ['64', 'HO']
    ],
    DIST: [string, string][] = [
      ['330', '330 ft'],
      ['660', '1/8 mile'],
      ['1000', '1000 ft'],
      ['1320', '1/4 mile']
    ];
  const f = (k: string, label: string, unit = '') =>
    `<label class="drk-f"><span>${label}</span><input inputmode="decimal" data-k="${k}" value="${esc(v[k])}">${unit ? `<em>${unit}</em>` : ''}</label>`;
  const res = (list: [string, string, string?][]) =>
    `<div class="drp-figs" style="--n:${list.length}">${list.map(([a, b, c]) => G.fig(a, b, c || '')).join('')}</div>`;
  const n = (k: string) => G.numOf(v[k]);
  function speedCard() {
    const x = speedOf({ scale: Number(v.scale), ft: Number(v.ft), et: n('et'), trapFt: n('trapFt'), trap: n('trap') }),
      pick = (s: Drag.Speed | null, scale = false) =>
        s ? (scale ? Math.round(kmh() ? s.scaleKmh : s.scaleMph).toString() : U.fmtSpeed(kmh() ? s.realKmh : s.realMph)) : '–';
    return `${res([
      ['Strip, start to finish', G.len(x.mm), G.alt(x.mm)],
      ['Trap speed', pick(x.trap), G.speedUnit()],
      ['Scale speed', pick(x.trap, true), G.speedUnit()],
      ['Average', pick(x.avg), `${G.speedUnit()} · scale ${pick(x.avg, true)}`]
    ])}<p class="drp-line">The scale speed is the real speed times the scale, the usual way in slot racing. A real car that looks the same on film would run <b>${x.likeEt ? x.likeEt.toFixed(2) : '–'} s</b> at <b>${x.likeMph ? Math.round(kmh() ? x.likeKmh! : x.likeMph) : '–'} ${G.speedUnit()}</b> (times √scale).</p>`;
  }
  function beamCard() {
    const list = S.recommended(Number(v.bScale), Number(v.bFt), [
      'prestage',
      'stage',
      's60',
      's330',
      ...(Number(v.bFt) > 660 ? ['s660'] : []),
      ...(Number(v.bFt) > 1000 ? ['s1000'] : []),
      'trapIn',
      'finish'
    ] as Drag.Role[]);
    return `<div class="drp-tablebox"><table><thead><tr><th>Beam</th><th class="n">Real strip</th><th class="n">From the start line</th><th class="n">mm</th></tr></thead><tbody>${list.map(b => `<tr><td>${G.ROLE_NAME[b.role]}</td><td class="n">${Math.round(U.mmToScaleFt(b.posMm, Number(v.bScale)))} ft</td><td class="n">${G.len(b.posMm)}</td><td class="n">${b.posMm}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function dialCard() {
    const x = dialFrom(v.ets.split(/[\s;]+/).map(t => G.numOf(t) ?? NaN)),
      a = n('dL'),
      b = n('dR'),
      diff = ok(a) && ok(b) ? Math.round(Math.abs(a - b) * 1000) / 1000 : null;
    return `${
      x
        ? res([
            ['Dial-in', x.dial.toFixed(3), `from ${G.many(x.used, 'pass', 'passes')}${x.left ? `, ${x.left} left out` : ''}`],
            ['Best', x.best.toFixed(4)],
            ['Spread', x.sd === null ? '–' : '± ' + x.sd.toFixed(4)]
          ])
        : '<p class="drp-line">Type the last ETs, with a space between them.</p>'
    }<div class="drk-in">${f('dL', `${tile('L')} Dial-in left`, 's')}${f('dR', `${tile('R')} Dial-in right`, 's')}</div><p class="drp-line">${diff === null ? '' : diff === 0 ? 'Both cars get their green together.' : `The <b style="font-family:inherit">${a! > b! ? 'left' : 'right'}</b> car is the slower one: its green comes <b>${diff.toFixed(3)} s</b> before the other.`}</p>`;
  }
  function marginCard() {
    const side = (k: string): Side => ({
      rt: n('rt' + k),
      et: n('et' + k),
      dial: n('di' + k),
      mph: ok(n('m' + k)) ? (kmh() ? n('m' + k)! / 1.609344 : n('m' + k)) : null
    });
    const x = margin(side('L'), side('R'), { scale: Number(v.scale), breakout: v.breakout === 'yes' });
    if (!x) return '<p class="drp-line">Type the reaction time and the ET of both cars.</p>';
    return `${res([
      ['Package left', U.fmt(x.pack.L), 'R/T + ET'],
      ['Package right', U.fmt(x.pack.R), 'R/T + ET'],
      ['Margin at the finish', U.fmt(x.gap), 's'],
      [
        'Distance',
        x.mm === null ? '–' : `${(x.mm / 10).toFixed(1)} cm`,
        x.lengths === null ? 'type the speeds' : `${x.lengths.toFixed(2)} car lengths`
      ]
    ])}<p class="drp-line"><b style="font-family:inherit">${x.win ? `${G.laneName(x.win)} wins` : 'A dead heat'}</b>${x.win ? ': ' + esc(x.why) : ''}.</p>`;
  }
  const PARTS: [string, () => string][] = [
    ['speed', speedCard],
    ['beams', beamCard],
    ['dial', dialCard],
    ['margin', marginCard]
  ];
  function render(box: HTMLElement | null) {
    if (!box) return;
    G.css();
    box.innerHTML = `<div class="drp drk"><div class="drk-head"><div class="drp-eye">Drag calculators</div><h2 class="drp-h2">Calculations</h2><p class="drp-line">Type and read. Nothing on this page changes a race or a stored time.</p></div><div class="drk-grid">
      <section class="drp-card"><header><h3>Scale speed and ET</h3></header><div class="row">${G.seg('scale', SCALES, v.scale, 'Scale')}${G.seg('ft', DIST, v.ft, 'Distance')}</div><div class="drk-in">${f('et', 'ET', 's')}${f('trapFt', 'Length of the trap', 'scale ft')}${f('trap', 'Time in the trap', 's')}</div><div data-o="speed"></div></section>
      <section class="drp-card"><header><h3>Beam spacing</h3></header><div class="row">${G.seg('bScale', SCALES, v.bScale, 'Scale')}${G.seg('bFt', DIST, v.bFt, 'Distance')}</div><div data-o="beams"></div></section>
      <section class="drp-card"><header><h3>Dial-in and handicap</h3></header><label class="drk-f wide"><span>The last ETs of the car, the newest last</span><input data-k="ets" value="${esc(v.ets)}"></label><div data-o="dial"></div><footer>The average of up to five passes; one that is more than 3 % off is left out. Under the dial-in is a breakout: many racers add a little.</footer></section>
      <section class="drp-card"><header><h3>Package and margin of victory</h3><span class="drp-right">${G.seg(
        'breakout',
        [
          ['yes', 'Breakout loses'],
          ['no', 'No breakout']
        ],
        v.breakout,
        'Breakout'
      )}</span></header>${(['L', 'R'] as const).map(l => `<div class="drk-in four">${tile(l)}${f('rt' + l, 'R/T', 's')}${f('et' + l, 'ET', 's')}${f('di' + l, 'Dial-in', 's')}${f('m' + l, 'Speed', G.speedUnit())}</div>`).join('')}<div data-o="margin"></div><footer>Without dial-ins it is a heads-up race. The scale of the first card gives the length of a car.</footer></section></div></div>`;
    const draw = (not = '') =>
      PARTS.forEach(([k, fn]) => {
        const o = box.querySelector(`[data-o="${k}"]`);
        if (o && k !== not) o.innerHTML = fn();
      });
    draw();
    box.oninput = (e: Event) => {
      const t = e.target as HTMLInputElement,
        k = t.dataset.k;
      if (!k) return;
      v[k] = t.value;
      if (k === 'dL' || k === 'dR') return; // (typed inside its own card: drawn on leaving the field)
      draw();
    };
    box.onchange = (e: Event) => {
      const k = (e.target as HTMLInputElement).dataset.k;
      if (k === 'dL' || k === 'dR') draw();
    };
    box.onclick = (e: MouseEvent) => {
      const b = (e.target as Element).closest('[data-seg]') as HTMLElement | null;
      if (!b) return;
      v[b.dataset.seg!] = b.dataset.val!;
      render(box);
    };
  }
  const lib = { render, speedOf, dialFrom, margin };
  root.CalculationPage = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CalculationPage: typeof CalculationPageLib;
