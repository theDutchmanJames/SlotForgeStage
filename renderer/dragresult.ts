// The Chequered Flag of SlotForge Stage (docs/previews/results.html): the result screens after a pair (Result, Photo finish, Run graph), between
// pairs and rounds (the next pair, who is on deck, the ladder), the qualifying standings, and after the event (the result with the records, the
// Results Wall). Drawn from the drag frame and the book of slips only, so the race window, the second screen and a phone show the same screen.
// Pure text in, HTML out. All sizes are in a 1920th of the width (dragresult.css).
const DragResultLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof DragSlipUiLib = node ? require!('./dragslipui.js') : root.DragSlipUi;
  const U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const OTHER: Record<Drag.Lane, Drag.Lane> = { L: 'R', R: 'L' };
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const { esc, fmt, fmtRt, speed, icon } = S;

  // ---- the parts every screen has ----
  const chip = (cls: string, k: string, v: string, unit = '') =>
    `<div class="drr-chip ${cls}"><small>${esc(k)}</small><b>${esc(v)}${unit ? `<em>${unit}</em>` : ''}</b></div>`;
  // the headline: as large as its words allow next to the chips
  function hero(o: { cls?: string; lane?: Drag.Lane | null; k: string; big: string; em?: string; sub?: string; chips?: string[] }) {
    const n = (o.big + ' ' + (o.em || '')).trim().length,
      room = 1840 - (o.chips || []).length * 245;
    const f = Math.round(Math.min(116, Math.max(52, room / (n * 0.47))));
    return `<header class="drr-hero ${o.cls || ''} ${o.lane ? 'drr-' + o.lane : ''}"><i class="drr-chq"></i><div class="drr-words"><div class="drr-k">${esc(o.k)}</div><h2 class="drr-big" style="--bf:${f}">${esc(o.big)}${o.em ? ` <em>${esc(o.em)}</em>` : ''}</h2>${o.sub ? `<p class="drr-sub">${esc(o.sub)}</p>` : ''}</div><div class="drr-chips">${(o.chips || []).slice(0, 3).join('')}</div></header>`;
  }
  const TABS: Record<string, string> = {
    result: 'Result',
    photo: 'Photo finish',
    graph: 'Run graph',
    next: 'Next pair',
    standings: 'Standings',
    ladder: 'Ladder',
    over: 'Event',
    wall: 'Results Wall'
  };
  const slipOf = (o: SF.DragResultInput) => o.book.slips.find(s => s.runId === o.runId) || o.book.slips[0] || null;
  const timed = (x: SF.DragSlipLane | undefined) => !!x && ok(x.et) && ok(x.rt);
  // the screens there are now
  function views(o: SF.DragResultInput): string[] {
    const s = slipOf(o),
      out: string[] = [];
    if (o.over) out.push('over', 'wall');
    if (s) {
      out.push('result');
      if (ok(s.movUs) && !s.rerun && timed(s.lanes.L) && timed(s.lanes.R)) out.push('photo');
      if (timed(s.lanes.L) && timed(s.lanes.R)) out.push('graph');
    }
    if (!o.over && nextPair(o)) out.push('next');
    if (o.frame.qual) out.push('standings');
    if (o.frame.ladder) out.push('ladder');
    return out;
  }
  function bar(o: SF.DragResultInput, view: string) {
    if (o.tv) {
      const n = nextPair(o);
      return `<footer class="drr-tvfoot">${
        n
          ? `<span class="drr-k">Next</span><b>${esc([n.L, n.R].filter(Boolean).join(' vs '))}${n.bye ? ' · bye run' : ''}</b>`
          : `<span class="drr-k">${o.over ? 'Event over' : 'No pair left'}</span>`
      }<span class="drr-r">${esc([o.book.name, o.book.strip.name].filter(Boolean).join(' · '))}</span></footer>`;
    }
    const b = (act: string, ic: string, text: string, cls = '') =>
      `<button type="button" class="btn ${cls}" ${act}>${ic ? icon(ic) : ''}${esc(text)}</button>`;
    const s = slipOf(o),
      isNext = view === 'next',
      out: string[] = [];
    if (o.over) {
      out.push(b('data-dr="newsession"', 'next', 'New session', 'primary drr-start'));
      out.push(b('data-dr="dbresults"', '', 'Open in Database'), b('data-drr="report"', 'file', 'Event report'));
    } else if (isNext || !nextPair(o)) out.push(b('data-dr="call"', 'next', 'Call pair', 'primary drr-start'));
    else out.push(b('data-drr-view="next"', 'next', 'Next pair', 'primary drr-start'));
    if (!o.over && o.canUndo) out.push(b('data-dr="undo"', 'rerun', 'Take back'));
    if (s) out.push(b('data-drr="slip"', 'printer', 'Time slip'));
    if (o.saved) out.push(`<span class="drr-saved">✓ ${esc(o.saved)}</span>`);
    const tabs = views(o)
      .map(v => `<button type="button" aria-pressed="${v === view}" data-drr-view="${v}">${TABS[v]}</button>`)
      .join('');
    return `<footer class="drr-bar">${out.join('')}<div class="drr-tabs">${tabs}</div></footer>`;
  }
  const screen = (o: SF.DragResultInput, view: string, head: string, body: string) =>
    `<div class="drr-screen ${o.tv ? 'drr-tv' : ''}">${head}<div class="drr-views">${body}</div>${bar(o, view)}</div>`;

  // ---- the pair ----
  function pairHead(o: SF.DragResultInput, s: SF.DragSlip) {
    const b = o.book,
      st = S.story(b, s),
      n = S.shortNames(s),
      w = s.winner;
    const chips: string[] = [];
    if (w && ok(s.movUs) && st.k === 'Margin of victory')
      chips.push(chip('', 'Margin' + (ok(s.lengths) ? ` · ${s.lengths.toFixed(1)} lengths` : ''), fmt(b, s.movUs), 's'));
    else if (st.k === 'Package' && st.unit) chips.push(chip('', 'Package · R/T + ET', st.big, 's'));
    const xs = LANES.map(l => s.lanes[l]).filter((x): x is SF.DragSlipLane => !!x);
    const rec = xs.find(x => x.record),
      low = xs.find(x => x.low),
      pb = xs.find(x => x.pb && !x.record);
    if (rec) chips.push(chip('drr-rec', 'Record ET · ' + n[rec.lane], fmt(b, rec.et)));
    else if (low) chips.push(chip('drr-fl', 'Low ET · ' + s.roundName, fmt(b, low.et)));
    if (pb) chips.push(chip('drr-pb', 'Best yet · ' + n[pb.lane], fmt(b, pb.et)));
    const k = [b.name, s.stepName, s.title].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ');
    if (s.rerun) return hero({ cls: 'drr-neutral', k, big: 'Rerun', em: 'the pair runs again', sub: st.plain, chips });
    if (!w) {
      const only = xs.length === 1 ? xs[0].name : 'No winner';
      return hero({ cls: 'drr-neutral', lane: xs.length === 1 ? xs[0].lane : null, k, big: only, sub: st.plain, chips });
    }
    const f = s.lanes[OTHER[w]] && s.lanes[OTHER[w]]!.fouls[0];
    return hero({
      lane: w,
      k,
      big: s.lanes[w]!.name,
      em: s.bye ? 'goes through' : 'wins',
      sub: f ? `${st.big}: ${st.note || st.plain}` : st.plain,
      chips
    });
  }
  function laneCard(o: SF.DragResultInput, s: SF.DragSlip, l: Drag.Lane) {
    const b = o.book,
      x = s.lanes[l];
    if (!x)
      return `<article class="drr-slip drr-${l} drr-lost"><div class="drr-solo">${s.bye ? 'Bye' : 'Solo'}<small>${s.bye ? 'No opponent in this pair' : 'One car on the strip'}</small></div></article>`;
    const badges = [
      s.reason === 'holeshot' && x.win ? `<span class="drr-badge">${icon('bolt')}HOLESHOT</span>` : '',
      ...x.fouls.map(f => `<span class="drr-badge ${f === 'breakout' ? 'drr-bo' : 'drr-red'}">${esc((S.WHY[f] || f).toUpperCase())}</span>`)
    ].join('');
    const rows: string[] = [];
    const row = (k: string, v: string, cls = '') => rows.push(`<dt>${esc(k)}</dt><dd class="${cls}">${v}</dd>`);
    if (s.handicap !== 'none') row(s.handicap === 'index' ? 'Index' : 'Dial-in', fmt(b, x.dialUs));
    row('R/T', fmtRt(b, x.rt), x.fouls.includes('redLight') ? 'drr-neg' : '');
    for (const q of S.roles(b)) row(q.label, fmt(b, x.splits[q.role]));
    const over = ok(x.dialUs) && ok(x.et) ? x.et - x.dialUs : null;
    row(
      'ET · ' + S.nameOfFt(b.strip.timedFt),
      (x.record ? '<span class="drr-tag">RECORD</span>' : x.low ? '<span class="drr-tag">LOW ET</span>' : '') +
        (over !== null ? `<small>${over < 0 ? '' : '+'}${fmt(b, over)}</small>` : '') +
        (ok(x.et) ? fmt(b, x.et) : x.fouls.includes('deslot') ? 'DNF' : '–'),
      'drr-et ' + (x.low || x.record ? 'drr-lo' : over !== null && over < 0 ? 'drr-neg' : '')
    );
    const sp = speed(b, x.mmps);
    row(S.unitHead(b), sp === '–' ? sp : `<small>scale ${S.scaleSpeed(b, x.mmps)}</small>${sp}`);
    const sub = [x.num ? '#' + x.num : '', x.car, x.cls].filter(Boolean).join(' · ');
    return `<article class="drr-slip drr-${l} ${x.win ? 'drr-won' : s.winner ? 'drr-lost' : ''}"><div class="drr-sh"><span class="drr-lt">${esc(x.label)}</span><div><b>${esc(x.name)}</b><small>${esc(sub)}</small>${badges}</div>${s.single && !s.bye ? '' : `<span class="drr-win ${x.win ? 'drr-on' : ''}"><i></i>WIN</span>`}</div><dl class="drr-fig">${rows.join('')}</dl></article>`;
  }
  const resultView = (o: SF.DragResultInput, s: SF.DragSlip) =>
    screen(o, 'result', pairHead(o, s), `<div class="drr-pair">${laneCard(o, s, 'L')}${laneCard(o, s, 'R')}</div>`);

  // ---- photo finish: the last five car lengths before the line, both cars at the moment the winner breaks the beam ----
  const CL = 153.2, // one car length in the drawing (a 1920th of the width)
    LENGTHS = 5;
  function photoView(o: SF.DragResultInput, s: SF.DragSlip) {
    const b = o.book,
      n = S.shortNames(s),
      w = s.winner!,
      l = OTHER[w],
      W = s.lanes[w]!,
      Lo = s.lanes[l]!;
    const len = ok(s.lengths) ? s.lengths : 0,
      cm = (len * b.strip.carLengthMm) / 10,
      feet = (cm * 10 * b.strip.scale) / 304.8,
      far = len > LENGTHS - 1;
    const cmText = cm < 10 ? cm.toFixed(1) : String(Math.round(cm));
    // (after a foul the car that is first over the line is not the winner: the picture is about the margin of the winner, so it is not offered then)
    const line = (x: SF.DragSlipLane, p: number, word: string) =>
      `<div class="drr-pfr drr-${x.lane}"><div class="drr-who"><span class="drr-pos ${x === W ? 'drr-p1' : ''}">${word}</span><b>${esc(x.name)}<small>${x.lane === 'L' ? 'Left' : 'Right'} · package ${fmt(b, x.package)}</small></b><em>${x === W ? fmt(b, 0) : '+' + fmt(b, s.movUs)}<small>${x === W ? 'on the line' : `${cmText} cm · ${Math.round(feet)} scale ft`}</small></em></div><div class="drr-pfl" style="--cl:${CL}"><i class="drr-pfline"></i>${p > 0 ? `<i class="drr-pfgap" style="--p:${p}"></i>` : ''}<span class="drr-pfcar" style="--carw:${CL};--p:${p}">${esc(x.label)}</span></div></div>`;
    const back = Math.min(len, LENGTHS - 1) * CL;
    const rows = LANES.map(x => (x === w ? line(W, 0, 'WIN') : line(Lo, Math.round(back * 10) / 10, '2'))).join('');
    const rt = ok(W.rt) && ok(Lo.rt) ? Lo.rt - W.rt : null;
    const tiles = [
      `<div class="drr-${w}" style="--fc:var(--c)"><small>Margin of victory</small><b>${fmt(b, s.movUs)}<em>s</em></b></div>`,
      `<div class="drr-${w}" style="--fc:var(--c)"><small>Car lengths</small><b>${len.toFixed(1)}<em>× ${Math.round(b.strip.carLengthMm)} mm</em></b></div>`,
      rt !== null
        ? `<div class="drr-${rt >= 0 ? w : l}" style="--fc:var(--c)"><small>${s.reason === 'holeshot' ? 'Holeshot' : 'Better reaction'}</small><b>${U.fmtRt(Math.abs(rt), b.rtDecimals)}<em>s · ${esc(rt >= 0 ? n[w] : n[l])}</em></b></div>`
        : ''
    ];
    return screen(
      o,
      'photo',
      hero({
        lane: w,
        k: [s.stepName, s.title, 'Photo finish'].filter(Boolean).join(' · '),
        big: 'By ' + fmt(b, s.movUs),
        em: 's',
        sub: `${len.toFixed(1)} car lengths: where ${n[l]} was when ${n[w]} broke the finish beam`,
        chips: [chip('', 'Margin', fmt(b, s.movUs), 's'), chip('', 'Distance', cmText, 'cm')]
      }),
      `<h3 class="drr-h3">Photo finish <small>${esc(W.name)} beat ${esc(Lo.name)} by ${fmt(b, s.movUs)} s · car ${Math.round(b.strip.carLengthMm)} mm · 1/${b.strip.scale}</small></h3><div class="drr-pfs"><div class="drr-pfsc" style="--cl:${CL}"><span style="width:auto;flex:1;border:0;text-align:left">${far ? `${esc(n[l])} was further back than this strip shows` : 'car lengths before the finish'}</span>${[4, 3, 2, 1, 0].map(x => `<span>${x}</span>`).join('')}</div><div style="display:grid;gap:calc(10*var(--u))">${rows}</div><div class="drr-mov">${tiles.join('')}</div></div>`
    );
  }

  // ---- run graph: the distance over the time, from the first green ----
  function moments(b: SF.DragBook, x: SF.DragSlipLane) {
    const t0 = x.startUs + x.rt!;
    const pos = (r: string) => (b.strip.beams.find(q => q.role === r) || { posMm: null }).posMm;
    const out = [{ role: 'stage', label: 'Start', t: t0, d: 0 }];
    for (const q of S.roles(b)) {
      const v = x.splits[q.role],
        d = pos(q.role);
      if (ok(v) && ok(d)) out.push({ role: q.role, label: q.label, t: t0 + v, d });
    }
    const fin = pos('finish');
    if (ok(fin)) out.push({ role: 'finish', label: 'Finish', t: t0 + x.et!, d: fin });
    return out;
  }
  function graphView(o: SF.DragResultInput, s: SF.DragSlip) {
    const b = o.book,
      n = S.shortNames(s),
      A = s.lanes.L!,
      B = s.lanes.R!;
    const m = { L: moments(b, A), R: moments(b, B) };
    const w: Drag.Lane = s.winner || (A.et! + A.rt! + A.startUs <= B.et! + B.rt! + B.startUs ? 'L' : 'R'),
      l = OTHER[w];
    const fin = Math.max(...m.L.concat(m.R).map(p => p.d)),
      tMin = Math.min(0, m.L[0].t, m.R[0].t),
      tMax = Math.max(...m.L.concat(m.R).map(p => p.t));
    const span = (tMax - tMin) * 1.2;
    const X = (t: number) => Math.round(120 + ((t - tMin) / span) * 1030),
      Y = (d: number) => Math.round(376 - (d / fin) * 330);
    const step = [50, 100, 200, 250, 500, 1000, 2000, 5000].map(x => x * 1000).find(x => span / x <= 8) || 1e7;
    let grid = '';
    for (let t = Math.ceil(tMin / step) * step; t <= tMin + span; t += step)
      grid += `<line class="drr-gl" x1="${X(t)}" y1="30" x2="${X(t)}" y2="376"/><text x="${X(t)}" y="410" text-anchor="middle">${(t / 1e6).toFixed(step < 100000 ? 2 : 1)} s</text>`;
    const beams = m[w]
      .filter(p => p.role !== 'stage')
      .map(
        p =>
          `<line class="drr-bm" x1="120" y1="${Y(p.d)}" x2="1150" y2="${Y(p.d)}"/><text class="drr-bmn" x="14" y="${Y(p.d) + 10}">${esc(p.label)}</text>`
      )
      .join('');
    // (a car gathers speed: a gentle curve through the beams, Catmull-Rom; the last stretch runs on past the line)
    const path = (p: { t: number; d: number }[]) => {
      const a = p[0],
        z = p[p.length - 1],
        y = p[p.length - 2];
      const q = [{ t: a.t - 40000, d: -fin * 0.003 }, ...p, { t: z.t + (z.t - y.t) * 0.5, d: z.d + (z.d - y.d) * 0.6 }].map(v => [
        X(v.t),
        Y(v.d)
      ]);
      let r = `M${q[1][0]},${q[1][1]}`;
      for (let i = 1; i < q.length - 2; i++) {
        const [p0, p1, p2, p3] = [q[i - 1], q[i], q[i + 1], q[i + 2]];
        r += ` C${Math.round(p1[0] + (p2[0] - p0[0]) / 6)},${Math.round(p1[1] + (p2[1] - p0[1]) / 6)} ${Math.round(p2[0] - (p3[0] - p1[0]) / 6)},${Math.round(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]},${p2[1]}`;
      }
      return r;
    };
    const line = (x: Drag.Lane) =>
      `<path class="drr-ln ${x === w ? 'drr-w' : ''} drr-${x}" d="${path(m[x])}" style="stroke:var(--c)"/>${m[x]
        .slice(1)
        .map(
          p => `<circle class="drr-${x}" cx="${X(p.t)}" cy="${Y(p.d)}" r="9" style="fill:var(--c);stroke:var(--panel)" stroke-width="3"/>`
        )
        .join('')}`;
    const first: Drag.Lane = m.L[m.L.length - 1].t <= m.R[m.R.length - 1].t ? 'L' : 'R';
    const tag = (x: Drag.Lane) => {
      const e = m[x][m[x].length - 1];
      return `<text class="drr-nm drr-${x}" x="${X(Math.max(m.L[m.L.length - 1].t, m.R[m.R.length - 1].t)) + 24}" y="${Y(e.d) + (x === first ? 6 : 50)}" style="fill:var(--c)">${esc(n[x])}</text>`;
    };
    // how far the winner is ahead at each beam (the moment the other car breaks it, less his own)
    const gaps = m[w]
      .map(p => {
        const q = m[l].find(y => y.role === p.role);
        return q ? { role: p.role, label: p.role === 'stage' ? 'Start' : p.label, g: q.t - p.t } : null;
      })
      .filter((x): x is { role: string; label: string; g: number } => !!x);
    const max = Math.max(1, ...gaps.map(x => Math.abs(x.g)));
    const gt = (x: { role: string; g: number }) => (x.role === 'stage' ? fmtRt(b, x.g) : fmt(b, x.g));
    const bars = gaps
      .map(
        x =>
          `<div class="drr-${x.g >= 0 ? w : l}"><span>${esc(x.label)}</span><i style="width:${Math.max(1, Math.round((Math.abs(x.g) / max) * 100))}%;background:var(--c)"></i><b>${gt(x)}</b></div>`
      )
      .join('');
    const li = (at: string, x: Drag.Lane, text: string) =>
      `<li class="drr-${x}"><span class="drr-at">${esc(at)}</span><i></i><span>${text}</span></li>`;
    const B2 = (t: string) => `<b>${t}</b>`;
    const story: string[] = [];
    gaps.forEach((x, i) => {
      const lead = x.g >= 0 ? w : l,
        other = OTHER[lead],
        g = Math.abs(x.g);
      if (x.role === 'stage') {
        const hc = A.startUs || B.startUs;
        story.push(
          li(
            'Start',
            lead,
            g === 0
              ? 'Both leave together'
              : `${esc(n[lead])} leaves first: ${hc ? `the light of ${esc(n[A.startUs ? 'R' : 'L'])} went green ${fmt(b, hc)} s sooner, ` : ''}R/T ${B2(fmtRt(b, s.lanes[lead]!.rt))} against ${B2(fmtRt(b, s.lanes[other]!.rt))}`
          )
        );
        return;
      }
      const was = gaps[i - 1].g,
        d = x.g - was; // (above zero: the winner gained on this part)
      const gain = d >= 0 ? w : l;
      const flip = was >= 0 !== x.g >= 0;
      if (x.role === 'finish') {
        const text =
          s.winner && !s.lanes[l]!.fouls.length
            ? `${esc(n[w])} wins by ${B2(fmt(b, s.movUs))}${s.reason === 'holeshot' ? ': a holeshot' : ''}`
            : `${esc(n[lead])} is first over the line by ${B2(fmt(b, g))}${s.lanes[lead]!.fouls.length ? ', but does not win: ' + esc((S.WHY[s.lanes[lead]!.fouls[0]] || '').toLowerCase()) : ''}`;
        story.push(li('Finish', s.winner || lead, text));
      } else if (flip) story.push(li(x.label, lead, `${esc(n[lead])} takes the lead: ${B2(fmt(b, g))} ahead`));
      else if (gain === lead) story.push(li(x.label, lead, `${esc(n[lead])} pulls out to ${B2(fmt(b, g))}`));
      else story.push(li(x.label, gain, `${esc(n[gain])} closes to ${B2(fmt(b, g))} behind`));
    });
    const mid = gaps.slice(1, 3);
    const held = s.winner && gaps[0] && gaps[0].g > 0 && gaps.every(x => x.g > 0);
    return screen(
      o,
      'graph',
      hero({
        lane: w,
        k: [s.stepName, s.title, 'The run'].filter(Boolean).join(' · '),
        big: held ? 'Out first,' : s.winner && gaps[0] && gaps[0].g < 0 ? 'Second out,' : 'The run,',
        em: held ? 'held on' : s.winner && gaps[0] && gaps[0].g < 0 ? 'came past' : 'beam by beam',
        sub: `${esc(n.L)} against ${esc(n.R)}, from the green light to the finish beam`,
        chips: mid
          .map(x => chip('', 'Gap at ' + x.label, fmt(b, Math.abs(x.g))))
          .concat(chip('', 'At the finish', fmt(b, Math.abs(gaps[gaps.length - 1].g))))
      }),
      `<div class="drr-story"><div style="display:grid;grid-template-rows:minmax(0,1.55fr) minmax(0,1fr);gap:calc(14*var(--u));min-height:0"><div class="drr-card"><svg class="drr-svg" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Distance over time">${grid}${beams}${line(l)}${line(w)}${tag('L')}${tag('R')}</svg></div><div class="drr-card drr-gaps"><h3 class="drr-h3">${esc(n[w])} ahead by <small>at every beam, in seconds</small></h3>${bars}</div></div><div class="drr-card"><ul class="drr-mom">${story.join('')}</ul></div></div>`
    );
  }

  // ---- between pairs ----
  function nextPair(o: SF.DragResultInput): SF.DragFramePair | null {
    const f = o.frame;
    if (f.event.done) return null;
    // (between two runs the lanes of the frame are the pair that is called next)
    const L = f.lane.L,
      R = f.lane.R;
    if (['between', 'idle', 'called'].includes(f.state) && ((L && L.entryId) || (R && R.entryId)))
      return {
        id: '',
        label: f.round.label,
        L: (L && L.name) || '',
        R: (R && R.name) || '',
        bye: !(L && L.entryId) || !(R && R.entryId)
      };
    return f.next[0] || null;
  }
  function ladderHtml(o: SF.DragResultInput, cols = 3) {
    const L = o.frame.ladder!;
    const at = Math.min(L.current, Math.max(1, L.rounds.length - cols + 1));
    const show = L.rounds.filter(r => r.no >= at).slice(0, cols);
    const many = Math.max(...show.map(r => r.pairs.length));
    const seat = (s: SF.DragSeatVm) =>
      s.id
        ? `<div class="${s.win ? 'drr-adv' : s.out ? 'drr-out' : ''}"><q>${s.seed ?? ''}</q><span>${esc(s.name)}</span><em>${ok(s.et) ? fmt(o.book, s.et) : ''}${s.win ? ' ✓' : ''}</em></div>`
        : `<div class="drr-tbd"><q></q><span>${esc(s.tbd === 'Bye' ? 'Bye' : 'Winner')}</span><em></em></div>`;
    const h = many > 8 ? 26 : many > 4 ? 37 : 46;
    // (between two pairs the ladder marks the pair that is called next)
    const nx = nextPair(o),
      isNext = (p: SF.DragLadderPair) =>
        !!nx && !p.done && !!p.a.id && !!p.b.id && [nx.L, nx.R].sort().join('|') === [p.a.name, p.b.name].sort().join('|');
    return `<div class="drr-lad" style="flex:1;--rh:${h};grid-template-columns:repeat(${show.length},minmax(0,1fr))">${show
      .map(
        r =>
          `<div class="drr-lad-c"><small>${esc(r.name)}</small>${r.pairs.map(p => `<div class="drr-lad-p ${p.now || isNext(p) ? 'drr-now' : ''}">${seat(p.a)}${seat(p.b)}</div>`).join('')}</div>`
      )
      .join('')}</div>`;
  }
  function qRow(o: SF.DragResultInput, r: SF.DragQualRow, isNew: boolean) {
    const b = o.book;
    return `<div class="drr-rw ${r.pos === 1 && ok(r.et) ? 'drr-top' : ''} ${r.bump ? 'drr-bump' : ''} ${isNew ? 'drr-new' : ''} ${r.inField ? '' : 'drr-out'}"><span class="drr-pos ${r.pos < 4 && ok(r.et) ? 'drr-p' + r.pos : ''}">${r.pos}</span><b>${esc(r.name)}</b><span class="drr-t">${fmt(b, r.et)}</span><span class="drr-m">${speed(b, r.mmps)}</span><span class="drr-s">${r.bump ? 'BUMP' : r.inField ? r.passes : 'DNQ'}</span></div>`;
  }
  const qHead = (b: SF.DragBook) =>
    `<div class="drr-hd"><span></span><span>Racer</span><span>Best ET</span><span>${S.unitHead(b)}</span><span style="text-align:center">Runs</span></div>`;
  function nextView(o: SF.DragResultInput) {
    const f = o.frame,
      b = o.book,
      p = nextPair(o),
      last = b.slips.find(s => !s.rerun) || null;
    if (!p) return screen(o, 'next', hero({ cls: 'drr-neutral', k: b.name, big: 'No pair left' }), '');
    const same = !!last && last.step === f.round.step && last.round === f.round.no;
    const pairWord = f.round.pair && f.round.pairs > 1 ? 'Pair ' + f.round.pair : f.round.title;
    const over = last && !same;
    const chips: string[] = [];
    if (same && f.round.pairs > 1) chips.push(chip('', 'Pairs left in this round', String(f.round.pairs - f.round.pair + 1)));
    const lows = last ? b.slips.filter(s => s.step === last.step && s.round === last.round) : [];
    for (const s of lows)
      for (const l of LANES)
        if (s.lanes[l] && s.lanes[l]!.low) chips.push(chip('drr-fl', `Low ET · ${last!.roundName}`, fmt(b, s.lanes[l]!.et)));
    const tile = (l: Drag.Lane) => {
      const x = f.lane[l];
      if (!x || !x.entryId)
        return `<div class="drr-ltile drr-${l}"><span class="drr-ln">${esc(f.labels[l])}<small>${l === 'L' ? 'LEFT' : 'RIGHT'} LANE</small></span><b>Bye</b><span>No opponent in this pair</span></div>`;
      const facts = [
        x.seed ? `Qualified No. ${x.seed}` : '',
        ok(x.dialUs)
          ? `${f.rules.handicap === 'index' ? 'index' : 'dial-in'} ${fmt(b, x.dialUs)}`
          : ok(x.stats.bestEt)
            ? `best ${fmt(b, x.stats.bestEt)}`
            : '',
        x.car
      ].filter(Boolean);
      return `<div class="drr-ltile drr-${l}"><span class="drr-ln">${esc(x.label)}<small>${l === 'L' ? 'LEFT' : 'RIGHT'} LANE</small></span><b>${esc(x.name)}</b><span>${esc(facts.join(' · '))}</span></div>`;
    };
    const deck = f.next.find(x => x.L + x.R !== p.L + p.R);
    const deckHtml = deck
      ? `<div class="drr-deck"><small>On deck</small>${[
          [deck.L, 'L'],
          [deck.R, 'R']
        ]
          .filter(x => x[0])
          .map(x => `<b><i class="drr-d drr-${x[1]}"></i>${esc(x[0])}</b>`)
          .join(
            '<small style="letter-spacing:0;text-transform:none;font-size:calc(26*var(--u))">vs</small>'
          )}<small style="margin-left:auto">${esc(deck.bye ? 'bye run' : deck.label.split(' · ').slice(-1)[0].replace(/^pair/, 'Pair'))}</small></div>`
      : '';
    let side: string;
    if (f.ladder) side = `<h3 class="drr-h3">Ladder <small>${f.event.entrants} cars</small></h3>${ladderHtml(o)}`;
    else if (f.qual)
      side = `<h3 class="drr-h3">Qualifying <small>after ${b.slips.filter(s => s.step === 'qualifying' && !s.rerun).length} runs</small></h3><div class="drr-st" style="flex:1">${qHead(o.book)}${f.qual.rows
        .slice(0, 9)
        .map(r => qRow(o, r, false))
        .join('')}</div>`;
    else
      side = `<h3 class="drr-h3">Runs so far</h3><div class="drr-feed">${b.slips
        .slice(0, 9)
        .map(s => {
          const st = S.story(b, s),
            w = s.winner || (s.lanes.L ? 'L' : 'R');
          return `<div><span>${esc(s.roundName.replace('Practice round', 'Round'))}</span><b>${esc(s.lanes[w] ? s.lanes[w]!.name : '')}</b><span>${esc(st.big)}${st.unit ? ' ' + st.unit : ''}</span></div>`;
        })
        .join('')}</div>`;
    return screen(
      o,
      'next',
      hero({
        cls: 'drr-neutral',
        k: [b.name, f.round.stepName, over ? `${last!.roundName} is over` : f.round.title].filter(Boolean).join(' · '),
        big: over && f.round.no ? f.round.title.replace(/ of \d+$/, '') : pairWord,
        em: over ? 'comes next' : 'next up',
        sub: p.bye ? `${p.L || p.R} has a bye run` : `${p.L} against ${p.R}`,
        chips
      }),
      `<div class="drr-brk"><div class="drr-next"><h3 class="drr-h3">Next pair <small>${esc(f.round.sub || f.round.label)}</small></h3><div class="drr-lu">${tile('L')}<span class="drr-vs">vs</span>${tile('R')}</div>${deckHtml}</div><div class="drr-next">${side}</div></div>`
    );
  }
  function ladderView(o: SF.DragResultInput) {
    const L = o.frame.ladder!;
    return screen(
      o,
      'ladder',
      hero({
        cls: L.champion ? 'drr-goldb' : 'drr-neutral',
        k: `${o.book.name} · Ladder`,
        big: L.champion || L.rounds[Math.min(L.current, L.rounds.length) - 1].name,
        em: L.champion ? 'wins the ladder' : 'is on',
        sub: `${o.frame.event.entrants} cars · ${L.rounds.length} ${L.rounds.length === 1 ? 'round' : 'rounds'}`
      }),
      ladderHtml(L.champion ? { ...o, frame: { ...o.frame, ladder: { ...L, current: Math.max(1, L.rounds.length - 3) } } } : o, 4)
    );
  }

  // ---- qualifying ----
  function standingsView(o: SF.DragResultInput) {
    const f = o.frame,
      b = o.book,
      q = f.qual!,
      rows = q.rows;
    const runs = b.slips.filter(s => s.step === 'qualifying' && !s.rerun),
      last = runs[0];
    const best = rows.find(r => ok(r.et));
    const news = new Set<string>();
    if (last)
      for (const l of LANES) {
        const x = last.lanes[l];
        if (x && ok(x.et) && !x.fouls.length && rows.some(r => r.id === x.id && r.et === x.et)) news.add(x.id);
      }
    const up = last && LANES.map(l => last.lanes[l]).find(x => x && news.has(x.id));
    const session = last ? last.round : q.session;
    const shown = rows.slice(0, 32),
      half = Math.max(8, Math.ceil(shown.length / 2));
    const list = (part: SF.DragQualRow[]) =>
      part
        .map(
          r =>
            qRow(o, r, news.has(r.id)) + (q.showBump && r.pos === q.field ? '<div class="drr-bumpline"><span>BUMP LINE</span></div>' : '')
        )
        .join('');
    const pad = (n: number) => '<div></div>'.repeat(Math.max(0, n));
    const second = shown.slice(half);
    return screen(
      o,
      'standings',
      hero({
        cls: 'drr-neutral',
        lane: 'L',
        k: `${b.name} · Qualifying · ${session} of ${q.sessions}`,
        big: best ? best.name : 'No time yet',
        em: best ? 'No. 1' : '',
        sub: up
          ? `${up.name} ${rows.find(r => r.id === up.id)!.pos === 1 ? 'takes' : 'is'} No. ${rows.find(r => r.id === up.id)!.pos} with ${fmt(b, up.et)}`
          : '',
        chips: [
          ...(best ? [chip('drr-fl', 'No. 1 qualifier', fmt(b, best.et))] : []),
          ...(q.showBump && q.bump && ok(q.bump.et) ? [chip('drr-bump', 'Bump spot', fmt(b, q.bump.et))] : []),
          chip('', 'Session', `${Math.min(session, q.sessions)} / ${q.sessions}`)
        ]
      }),
      `<div class="drr-q" ${second.length ? '' : 'style="grid-template-columns:1fr"'}><div class="drr-st">${qHead(o.book)}${list(shown.slice(0, half))}${pad(second.length ? 0 : 8 - shown.length)}</div>${second.length ? `<div class="drr-st">${qHead(o.book)}${list(second)}${pad(half - second.length)}</div>` : ''}</div>`
    );
  }

  // ---- the event ----
  // the places of the event: from the ladder (winner, runner-up, both semi-finalists), else from the standings the race window has
  function rowsOf(
    frame: SF.DragFrame,
    book: SF.DragBook,
    standings: {
      entryId: string;
      driverName: string;
      carName: string;
      pos: number;
      bestEtUs: number | null;
      bestRtUs: number | null;
      bestSpeedMmps: number | null;
      wins: number;
      passes: number;
    }[]
  ): SF.DragResultRow[] {
    const lastOf = (id: string, step?: string) => {
      for (const s of book.slips) {
        if (s.rerun || (step && s.step !== step)) continue;
        const l = LANES.find(x => s.lanes[x] && s.lanes[x]!.id === id);
        if (l) return { s, x: s.lanes[l]! };
      }
      return null;
    };
    const L = frame.ladder;
    if (L && L.champion) {
      const fin = L.rounds[L.rounds.length - 1].pairs[0],
        semi = L.rounds.length > 1 ? L.rounds[L.rounds.length - 2].pairs : [];
      const row = (s: SF.DragSeatVm, pos: number, word: string, note: string, etWord: string): SF.DragResultRow | null => {
        if (!s.id) return null;
        const p = lastOf(s.id);
        return {
          pos,
          word,
          id: s.id,
          name: s.name,
          car: p ? p.x.car : '',
          seed: s.seed,
          lane: p ? p.x.lane : null,
          note,
          rt: p ? p.x.rt : null,
          et: p ? p.x.et : null,
          mmps: p ? p.x.mmps : null,
          record: !!p && p.x.record,
          etWord
        };
      };
      const w = fin.a.win ? fin.a : fin.b,
        r = fin.a.win ? fin.b : fin.a;
      const no = (s: SF.DragSeatVm) => (s.seed ? `No. ${s.seed} qualifier` : '');
      const out = [row(w, 1, 'WIN', no(w), 'Final ET'), row(r, 2, 'R-UP', no(r), 'Final ET')];
      for (const p of semi) {
        const lo = p.a.win ? p.b : p.b.win ? p.a : null,
          wi = p.a.win ? p.a : p.b;
        if (lo && lo.id)
          out.push(row(lo, 3, 'SEMI', `lost to ${wi.name.split(' ')[0]}${ok(p.movUs) ? ' by ' + fmt(book, p.movUs) : ''}`, 'Semi ET'));
      }
      return out.filter((x): x is SF.DragResultRow => !!x);
    }
    const king = frame.event.kind === 'koth' || book.slips.some(s => s.step === 'koth'),
      match = book.slips.some(s => s.step === 'match');
    return standings.slice(0, 8).map(r => {
      const p = lastOf(r.entryId);
      return {
        pos: r.pos,
        word: match && r.pos === 1 ? 'WIN' : king && r.pos === 1 ? 'KING' : String(r.pos),
        id: r.entryId,
        name: r.driverName,
        car: r.carName,
        seed: null,
        lane: p ? p.x.lane : null,
        note: `${r.passes} ${r.passes === 1 ? 'pass' : 'passes'}${(match || king) && r.wins ? ` · ${r.wins} ${r.wins === 1 ? 'win' : 'wins'}` : ''}`,
        rt: r.bestRtUs,
        et: r.bestEtUs,
        mmps: r.bestSpeedMmps,
        record: ok(book.recordUs) && ok(r.bestEtUs) && r.bestEtUs < book.recordUs && r.pos === 1,
        etWord: 'Best ET'
      };
    });
  }
  // the figures of the event with who drove them and, for a record, the pass that backs it up
  interface Fact {
    k: string;
    v: string;
    unit: string;
    note: string;
    cls: string;
  }
  function facts(o: Pick<SF.DragResultInput, 'book'>): Fact[] {
    const b = o.book,
      out: Fact[] = [];
    const all = b.slips
      .flatMap(s => LANES.map(l => ({ s, x: s.lanes[l] })))
      .filter((q): q is { s: SF.DragSlip; x: SF.DragSlipLane } => !!q.x && !q.s.rerun);
    const good = all.filter(q => S.counts(q.x));
    if (!good.length) return out;
    // (a strip record needs a pass without a foul; the low ET of the event is the quickest pass that counts)
    const min = (l: typeof all) => l.reduce((a, q) => (q.x.et! < a.x.et! ? q : a));
    const noFoul = good.filter(q => !q.x.fouls.length),
      best = noFoul.length ? min(noFoul) : null;
    const isRec = !!best && ok(b.recordUs) && best.x.et! < b.recordUs;
    const low = isRec ? best! : min(good);
    const others = noFoul.filter(q => q !== low && q.x.id === low.x.id);
    const near = others.length ? others.reduce((a, q) => (q.x.et! < a.x.et! ? q : a)) : null;
    if (isRec) {
      const limit = Math.floor(low.x.et! * (1 + b.backupPct / 100));
      const backed = near && near.x.et! <= limit;
      out.push({
        k: 'Strip record · ET',
        v: fmt(b, low.x.et),
        unit: 'was ' + fmt(b, b.recordUs),
        note: backed
          ? `${low.x.name}, ${low.s.title} · backed up by ${fmt(b, near!.x.et)} (${near!.s.roundName}), within ${b.backupPct} %`
          : `${low.x.name}, ${low.s.title} · needs a backup within ${fmt(b, limit)}`,
        cls: backed ? 'rec' : 'amber'
      });
    } else out.push({ k: 'Low ET of the event', v: fmt(b, low.x.et), unit: 's', note: `${low.x.name} · ${low.s.title}`, cls: 'low' });
    const fast = good.filter(q => ok(q.x.mmps));
    if (fast.length) {
      const t = fast.reduce((a, q) => (q.x.mmps! > a.x.mmps! ? q : a));
      out.push({
        k: 'Top speed',
        v: speed(b, t.x.mmps),
        unit: `${S.unit(b)} · scale ${S.scaleSpeed(b, t.x.mmps)}`,
        note: `${t.x.name} · ${t.s.title}`,
        cls: ''
      });
    }
    const light = all.filter(q => ok(q.x.rt) && q.x.rt >= 0 && !q.x.fouls.includes('redLight'));
    if (light.length) {
      const t = light.reduce((a, q) => (q.x.rt! < a.x.rt! ? q : a));
      out.push({ k: 'Best reaction', v: fmtRt(b, t.x.rt), unit: 's', note: `${t.x.name} · ${t.s.title}`, cls: 'low' });
    }
    return out;
  }
  const FC: Record<string, string> = {
    rec: '--fc:var(--ro-gold);--fx:var(--ro-rec)',
    amber: '--fc:var(--ro-amber);--fx:var(--ro-amber)',
    low: '--fc:var(--ro-purple);--fx:var(--ro-pt)'
  };
  // how the event ended, in one line
  function ending(o: SF.DragResultInput) {
    const r = o.rows,
      b = o.book;
    const last = b.slips.find(s => !s.rerun);
    const won = r[0] && ['WIN', 'KING'].includes(r[0].word);
    let sub = '';
    if (won && r[1] && last && last.winner && ok(last.movUs) && last.lanes[last.winner]!.id === r[0].id)
      sub = `Beat ${last.lanes[OTHER[last.winner]]!.name} in the ${last.roundName === 'Final' ? 'final' : 'last run'} by ${fmt(b, last.movUs)} s`;
    else if (won && r[1]) sub = `Ahead of ${r[1].name}`;
    return { won, sub, last };
  }
  const nth = (k: number) => k + (k % 100 > 10 && k % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][k % 10] || 'th');
  const inSeries = (x: SF.DragResultRow) =>
    x.pts && x.pts.series && x.pts.place ? `${nth(x.pts.place)} in ${x.pts.series} (${x.pts.total})` : '';
  function overView(o: SF.DragResultInput) {
    const b = o.book,
      r = o.rows,
      e = ending(o),
      fs = facts(o);
    const d = S.when((e.last && e.last.date) || '').date;
    const chips = fs
      .slice(0, 2)
      .map(f =>
        chip(
          f.cls === 'rec' ? 'drr-rec' : f.cls === 'amber' ? 'drr-bump' : f.cls === 'low' ? 'drr-fl' : '',
          f.k.replace(' of the event', ''),
          f.v
        )
      );
    if (e.won && e.last && ok(e.last.movUs))
      chips.push(chip('', e.last.roundName === 'Final' ? 'Final margin' : 'Last margin', fmt(b, e.last.movUs)));
    const pts = r.some(x => x.pts);
    const row = (x: SF.DragResultRow) =>
      `<div class="drr-row ${x.lane ? 'drr-' + x.lane : ''}${pts ? ' drr-haspts' : ''}"><span class="drr-pos ${x.pos < 4 ? 'drr-p' + x.pos : ''}">${esc(x.word)}</span><i class="drr-str"></i><b>${esc(x.name)}<small>${esc([x.car, x.note, inSeries(x)].filter(Boolean).join(' · '))}</small></b><span class="drr-t ${x.record ? 'drr-rec' : ''}"><small>${esc(x.etWord)}</small>${fmt(b, x.et)}</span><span class="drr-t"><small>${S.unitHead(b)}</small>${speed(b, x.mmps)}</span>${pts ? `<span class="drr-t drr-pts"><small>Points</small>${x.pts ? '+' + x.pts.points : '–'}</span>` : ''}</div>`;
    return screen(
      o,
      'over',
      hero({
        cls: 'drr-goldb',
        k: [b.name, e.last && e.won ? e.last.roundName : 'Event over', d].filter(Boolean).join(' · '),
        big: r[0] ? r[0].name : 'Event over',
        em: r[0] ? (e.won ? 'wins' : 'is quickest') : '',
        sub: e.sub || `${o.frame.event.entrants} racers · ${(n => `${n} run${n === 1 ? '' : 's'}`)(b.slips.filter(s => !s.rerun).length)}`,
        chips
      }),
      `<div class="drr-over"><div class="drr-tower">${r.slice(0, 6).map(row).join('') || '<div class="drr-empty">No pass counted.</div>'}</div><div class="drr-recs">${fs
        .map(
          f =>
            `<div style="${FC[f.cls] || ''}"><small>${esc(f.k)}</small><b>${esc(f.v)}<em>${esc(f.unit)}</em></b><span>${esc(f.note)}</span></div>`
        )
        .join('')}</div></div>`
    );
  }
  function wallView(o: SF.DragResultInput) {
    const b = o.book,
      r = o.rows.slice(0, 4);
    const ladder = r.some(x => x.word === 'SEMI');
    const spots = ladder ? r : r.slice(0, 3);
    const last = b.slips.find(s => !s.rerun);
    const place = (x: SF.DragResultRow, i: number) =>
      x.word === 'WIN'
        ? 'Winner'
        : x.word === 'KING'
          ? 'King of the Hill'
          : x.word === 'R-UP'
            ? 'Runner-up'
            : x.word === 'SEMI'
              ? 'Semi-finalist'
              : i === 0
                ? 'Quickest'
                : 'Place ' + x.pos;
    const init = (n: string) =>
      n
        .split(' ')
        .map(w => w[0] || '')
        .filter(c => c && c === c.toUpperCase())
        .join('')
        .slice(0, 2);
    const cell = (k: string, v: string) => `<div><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`;
    const spot = (x: SF.DragResultRow, i: number) => {
      const cls = i === 0 ? 'gold' : i === 1 ? 'silver' : 'bronze';
      const more =
        i === 0
          ? cell('R/T', fmtRt(b, x.rt)) +
            cell(S.unitHead(b), speed(b, x.mmps)) +
            (last && ok(last.movUs) && x.word === 'WIN' ? cell('Margin', fmt(b, last.movUs)) : '')
          : cell('R/T', fmtRt(b, x.rt));
      return `<article class="drr-spot drr-${cls} ${x.lane ? 'drr-' + x.lane : ''}"><header class="drr-spot-h"><span class="drr-spot-av" style="--lane:var(--c,#667)">${esc(init(x.name))}<span>${x.pos}</span></span><div><p>${esc(place(x, i))}</p><h3>${esc(x.name)}</h3><span>${esc([x.car, i < 2 && x.seed ? `No. ${x.seed} qualifier` : ''].filter(Boolean).join(' · '))}${x.pts ? `<em class="drr-spot-pts">${esc([`+${x.pts.points} points`, inSeries(x)].filter(Boolean).join(' · '))}</em>` : ''}</span></div></header><div class="drr-spot-s"><div class="drr-feat ${x.record ? 'drr-rec' : ''}"><span>${esc(x.etWord)}${x.record ? ' · strip record' : ''}</span><strong>${fmt(b, x.et)}</strong></div>${more}</div></article>`;
    };
    const f = o.frame.event;
    return `<div class="drr-screen drr-wallscr ${o.tv ? 'drr-tv' : ''}"><div class="drr-wall"><header class="drr-head"><div><p class="drr-eyebrow">Event over</p><h2>Race results</h2><p class="drr-muted">${esc([b.name, b.strip.name, S.when((last && last.date) || '').date].filter(Boolean).join(' · '))}</p></div><div class="drr-muted">${f.entrants} racers · ${b.slips.filter(s => !s.rerun).length} runs</div></header><section class="drr-pod ${spots.length === 3 ? 'drr-two' : ''}">${spots.map(spot).join('')}</section><p class="drr-fine">${ladder ? 'The cards show the run that ended the event for each racer (the final for the winner and the runner-up).' : 'The cards show the best figures of each racer.'}</p></div>${bar(o, 'wall')}</div>`;
  }

  // the look of these screens (Customization › Race Results Screen): 'follow' (the standard) takes the theme of the layout the race uses,
  // 'classic' and a layout theme without a look of its own give the classic one ('')
  const LOOKS = ['grandprix', 'heritage'];
  const lookOf = (setting: unknown, layoutTheme: unknown): string => {
    const s = typeof setting === 'string' && setting ? setting : 'follow';
    const look = s === 'follow' ? layoutTheme : s;
    return typeof look === 'string' && LOOKS.includes(look) ? look : '';
  };
  // the screen: the view that is asked for, or the first one there is
  function html(o: SF.DragResultInput): string {
    const list = views(o),
      v = list.includes(o.view) ? o.view : list[0],
      s = slipOf(o);
    const look = LOOKS.includes(o.look || '') ? ' drr-rot-' + o.look : '';
    let body = '';
    if (v === 'over') body = overView(o);
    else if (v === 'wall') body = wallView(o);
    else if (v === 'photo') body = photoView(o, s!);
    else if (v === 'graph') body = graphView(o, s!);
    else if (v === 'next') body = nextView(o);
    else if (v === 'standings') body = standingsView(o);
    else if (v === 'ladder') body = ladderView(o);
    else if (v === 'result') body = resultView(o, s!);
    else body = screen(o, '', hero({ cls: 'drr-neutral', k: o.book.name, big: 'No run yet' }), '');
    return `<div class="drr-frame"><div class="drr-host${look}" data-view="${v || ''}">${body}</div></div>`;
  }

  const api = { html, lookOf, views, rowsOf, facts, TABS, moments, nextPair };
  root.DragResult = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragResult: typeof DragResultLib;
