// The time slip of SlotForge Stage (docs/previews/time-slip.html): the book of slips made from the passes of an event, the slip as a card on the
// screen, as a receipt for an 80 or 58 mm slip printer, as a picture to share (1080 × 1350) and as A4 pages with every slip and the event report.
// Pure text in, HTML out; only share() touches the page. Every time is an integer number of microseconds and is written with the decimals of the
// rule profile. The margin is worked out by the judge (never here), so a slip can not disagree with the race screen.
const DragSlipUiLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits;
  const F: typeof DragFrameLib = node ? require!('./dragframe.js') : root.DragFrame;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const OTHER: Record<Drag.Lane, Drag.Lane> = { L: 'R', R: 'L' };
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const minus = (s: string) => s.replace('-', '\u2212');
  const STEP: Record<string, string> = {
    testTune: 'Test & Tune',
    qualifying: 'Qualifying',
    ladder: 'Eliminations',
    bracket: 'Bracket',
    index: 'Index',
    koth: 'King of the Hill',
    match: 'Match race',
    proxy: 'Proxy'
  };
  const side = (l: Drag.Lane) => (l === 'L' ? 'left' : 'right');

  // ---- pictures of the buttons and the badges ----
  const ICON: Record<string, string> = {
    thermo: '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>',
    drop: '<path d="M12 2.7 6.3 8.4a8 8 0 1 0 11.4 0z"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
    printer:
      '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    share:
      '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    next: '<path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/>',
    rerun: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    full: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'
  };
  const svg = (n: string, sw = 2) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ''}</svg>`;
  const icon = (n: string) => `<i data-di="${n}">${svg(n)}</i>`;

  // ---- the book: the slips of an event from its passes ----
  function roundWords(step: string, pairId: string, round: number, rounds: number, bestOf: number) {
    const m = /^([a-z])(\d+)(?:[-s](\d+))?$/.exec(pairId) || [];
    const n = Number(m[2]) || round || 1,
      p = m[3] === undefined ? 0 : Number(m[3]) + (m[1] === 'r' ? 1 : 0);
    if (step === 'qualifying') return { name: 'Qualifying ' + n, pair: p, n };
    if (step === 'testTune') return { name: 'Practice round ' + n, pair: p, n };
    if (step === 'proxy') return { name: 'Proxy round ' + n, pair: p, n };
    if (step === 'koth') return { name: 'Challenge ' + n, pair: 0, n };
    if (step === 'match') return { name: bestOf ? `Pass ${n} of ${bestOf}` : 'Pass ' + n, pair: 0, n };
    const nm = n === rounds ? 'Final' : n === rounds - 1 ? 'Semi-final' : n === rounds - 2 ? 'Quarter-final' : 'Round ' + n;
    return { name: nm, pair: nm === 'Final' ? 0 : p, n };
  }
  const title = (name: string, pair: number) => name + (pair ? ' · Pair ' + pair : '');
  // (the car length of a scale when the strip has none is the strip's own default, strip.ts)
  const lengthsOf = (movUs: number | null, mmps: number | null | undefined, mm: number) =>
    ok(movUs) && ok(mmps) && mmps > 0 && mm > 0 ? U.carLengths(movUs, mmps, mm) : null;

  function book(o: SF.DragBookInput): SF.DragBook {
    const runs = new Map<string, any[]>(); // any: a pass, live or as saved in the database (read field by field)
    for (const p of o.passes as any[]) {
      if (!p || !p.runId || !LANES.includes(p.laneId)) continue;
      if (!runs.has(p.runId)) runs.set(p.runId, []);
      runs.get(p.runId)!.push(p);
    }
    const slips: SF.DragSlip[] = [];
    const best: Record<string, number> = {}; // the best ET of a racer so far
    let rec = ok(o.recordUs) ? o.recordUs : null;
    for (const [runId, list] of runs) {
      const a = list[0],
        words = roundWords(a.phase, String(a.pairId || ''), Number(a.round || a.session) || 0, o.rounds, o.bestOf || 0);
      const lanes: SF.DragSlip['lanes'] = {};
      const rerun = !!a.rerun;
      const quick = Math.min(...list.map(p => (!p.invalid && !rerun && ok(p.etUs) ? p.etUs : Infinity)));
      const greens = list.map(p => p.greenUs).filter(ok),
        firstGreen = greens.length ? Math.min(...greens) : 0;
      for (const p of list) {
        const e = o.entry(p.entryId),
          l: Drag.Lane = p.laneId,
          good = !p.invalid && !rerun && ok(p.etUs);
        const was = best[p.entryId];
        lanes[l] = {
          lane: l,
          label: o.labels[l],
          id: p.entryId,
          name: e.name,
          car: e.car,
          num: e.num,
          cls: e.cls,
          seed: e.seed,
          rt: ok(p.rtUs) ? p.rtUs : null,
          et: ok(p.etUs) ? p.etUs : null,
          splits: p.splits || {},
          mmps: ok(p.speedMmps) ? p.speedMmps : null,
          dialUs: ok(p.dialUs) && o.handicapOf(a.phase) !== 'none' ? p.dialUs : null, // (heads-up: nobody runs against a dial-in)
          package: ok(p.package) ? p.package : null,
          fouls: Array.isArray(p.fouls) ? p.fouls : [],
          win: !!p.winner && !rerun,
          low: false,
          pb: good && ok(was) && p.etUs < was,
          record: good && rec !== null && p.etUs < rec && p.etUs === quick,
          startUs: ok(p.greenUs) ? p.greenUs - firstGreen : 0
        };
        if (good && (!ok(was) || p.etUs < was)) best[p.entryId] = p.etUs;
      }
      if (rec !== null && quick < rec) rec = quick;
      const winner = LANES.find(l => lanes[l] && lanes[l]!.win) || null;
      const movUs = list.map(p => p.movUs).find(ok) ?? null;
      const loser = winner && lanes[OTHER[winner]];
      slips.push({
        runId,
        pairId: String(a.pairId || ''),
        step: String(a.phase || ''),
        round: words.n,
        title: title(words.name, words.pair),
        roundName: words.name,
        stepName: STEP[a.phase] || '',
        date: String(a.date || ''),
        lanes,
        winner,
        reason: rerun ? 'rerun' : String(a.reason || ''),
        movUs,
        lengths: lengthsOf(movUs, loser && loser.mmps, o.strip.carLengthMm),
        rerun,
        single: list.length === 1,
        bye: a.result === 'bye',
        director: list.some(p => p.director),
        handicap: o.handicapOf(a.phase),
        conditions: a.conditions || null
      });
    }
    markLows(slips);
    slips.reverse();
    return {
      name: o.name,
      kind: o.kind,
      club: o.club || '',
      profile: o.profile.name,
      tree: o.profile.tree,
      decimals: o.profile.decimals,
      rtDecimals: o.profile.rtDecimals,
      ...(o.speedUnit ? { speedUnit: o.speedUnit } : {}),
      labels: o.labels,
      strip: {
        name: o.strip.name,
        scale: o.strip.scale,
        timedFt: o.strip.timedFt,
        carLengthMm: o.strip.carLengthMm,
        beams: (o.strip.beams.L.length ? o.strip.beams.L : o.strip.beams.R).map(b => ({ ...b }))
      },
      recordUs: ok(o.recordUs) ? o.recordUs : null,
      backupPct: o.profile.backupPct ?? 2,
      slips
    };
  }
  // (the ETs that count for a low ET and a racer's best: as in the qualifying order, a red light or a breakout loses the run but the time stands. A strip
  // record needs a pass without a foul: records.ts)
  const counts = (x: SF.DragSlipLane) => ok(x.et) && !x.fouls.some(f => f === 'deslot' || f === 'dq' || f === 'noShow' || f === 'noStart');
  // the low ET of each round or session, once more than one pass counts for it
  function markLows(slips: SF.DragSlip[]) {
    const groups = new Map<string, SF.DragSlipLane[]>();
    for (const s of slips)
      for (const l of LANES) {
        const x = s.lanes[l];
        if (!x) continue;
        x.low = false;
        if (s.rerun || !counts(x)) continue;
        const k = s.step + s.round;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push(x);
      }
    for (const g of groups.values()) if (g.length > 1) g.reduce((a, b) => (b.et! < a.et! ? b : a)).low = true;
  }
  // the slip of the run on the strip, before it is accepted (after that it is in the book)
  function fromFrame(f: SF.DragFrame): SF.DragSlip | null {
    if (!f || !f.verdict || !f.runId) return null;
    const lanes: SF.DragSlip['lanes'] = {};
    for (const l of f.laneIds) {
      const x = f.lane[l];
      if (!x || !x.entryId) continue;
      lanes[l] = {
        lane: l,
        label: x.label,
        id: x.entryId,
        name: x.name,
        car: x.car,
        num: '',
        cls: x.cls,
        seed: x.seed,
        rt: x.rt,
        et: x.et,
        splits: x.splits,
        mmps: x.mmps,
        dialUs: f.rules.handicap !== 'none' ? x.dialUs : null,
        package: x.package,
        fouls: x.fouls,
        win: x.win,
        low: false,
        pb: false,
        record: false,
        startUs: 0
      };
      const low = f.marks.lowRound;
      const me = lanes[l]!;
      if (low && ok(low.us) && counts(me) && me.et! < low.us) me.low = true;
    }
    // (the light of a lane went green its reaction time before the car left)
    const green = LANES.map(l => {
      const x = f.lane[l];
      return x && ok(x.leaveAt) && ok(x.rt) ? x.leaveAt - x.rt : null;
    });
    const g0 = Math.min(...green.filter(ok));
    LANES.forEach((l, i) => {
      if (lanes[l] && ok(green[i])) lanes[l]!.startUs = green[i]! - g0;
    });
    const both = LANES.filter(l => lanes[l] && lanes[l]!.low);
    if (both.length === 2) lanes[lanes.L!.et! <= lanes.R!.et! ? 'R' : 'L']!.low = false;
    const v = f.verdict;
    return {
      runId: f.runId,
      pairId: '',
      step: f.round.step,
      round: f.round.no,
      title: f.round.label.replace(/ · pair/, ' · Pair') || f.round.title,
      roundName: f.round.label.split(' · ')[0] || f.round.title,
      stepName: STEP[f.round.step] || f.round.stepName,
      date: '',
      lanes,
      winner: v.winner,
      reason: v.rerun ? 'rerun' : v.reason,
      movUs: v.movUs,
      lengths: v.carLengths,
      rerun: v.rerun,
      single: Object.keys(lanes).length === 1,
      bye: v.reason === 'bye',
      director: false,
      handicap: f.rules.handicap,
      conditions: f.conditions
    };
  }

  // ---- the words of a slip ----
  const fmt = (b: Pick<SF.DragBook, 'decimals'>, us: number | null | undefined) => minus(U.fmt(us ?? null, b.decimals));
  const fmtRt = (b: Pick<SF.DragBook, 'rtDecimals'>, us: number | null | undefined) => minus(U.fmtRt(us ?? null, b.rtDecimals));
  // (a speed in the unit of the book: the race computer's own)
  const speed = (b: SF.DragBook, mmps: number | null) => F.speedText(mmps, F.unitOf(b));
  const scaleSpeed = (b: SF.DragBook, mmps: number | null) => F.scaleText(mmps, b.strip.scale, F.unitOf(b));
  const unit = (b: SF.DragBook) => F.unitName(F.unitOf(b));
  const unitHead = (b: SF.DragBook) => F.unitHead(F.unitOf(b));
  // the first name when both racers have another one, else the whole name
  function shortNames(s: SF.DragSlip): Record<Drag.Lane, string> {
    const full = { L: s.lanes.L ? s.lanes.L.name : '', R: s.lanes.R ? s.lanes.R.name : '' };
    const a = full.L.split(' ')[0],
      b = full.R.split(' ')[0];
    return a && b && a.toLowerCase() === b.toLowerCase() ? full : { L: a, R: b };
  }
  const WHY: Record<string, string> = {
    redLight: 'Red light',
    breakout: 'Breakout',
    deslot: 'Deslot',
    dq: 'Disqualified',
    noShow: 'No-show',
    noStart: 'Did not start'
  };
  const practice = (s: SF.DragSlip) => ['testTune', 'qualifying', 'proxy'].includes(s.step);
  const nameOfFt = (ft: number) => (ft === 1320 ? '1/4' : ft === 660 ? '1/8' : Math.round(ft) + '\u2032');
  const roles = (b: SF.DragBook) => F.splitRoles({ strip: b.strip } as unknown as SF.DragFrame);
  // what decided the pair, for the foot of the slip and the head of the result screen
  function story(b: SF.DragBook, s: SF.DragSlip): { k: string; big: string; unit: string; note: string; say: string; plain: string } {
    const n = shortNames(s),
      w = s.winner,
      l = w ? OTHER[w] : null,
      W = w && s.lanes[w],
      Lo = l && s.lanes[l],
      wn = w ? n[w] : '',
      ln = l ? n[l] : '';
    const out = { k: 'Result', big: '', unit: '', note: '', say: '', plain: '' };
    const set = (a: string, rest: string) => {
      out.say = `<b>${esc(a)}</b> ${esc(rest)}`.trim();
      out.plain = (a + ' ' + rest).trim();
    };
    if (s.rerun) {
      out.big = 'Rerun';
      out.note = 'not counted';
      set('The pair runs again.', 'These figures do not count.');
      return out;
    }
    if (s.single) {
      const x = s.lanes.L || s.lanes.R!;
      const f = x && x.fouls[0];
      if (s.bye) {
        out.big = 'Bye';
        out.note = 'single pass';
        set(`${n[x.lane]} goes through.`, f ? `${WHY[f] || f}: a bye run needs no time.` : 'No opponent in this pair.');
      } else {
        out.k = 'Package';
        out.big = fmt(b, x.package);
        out.unit = ok(x.package) ? 's' : '';
        out.note = 'R/T + ET';
        set(f ? (WHY[f] || f) + '.' : 'A single run.', f ? 'This pass does not count.' : `${n[x.lane]} ran alone.`);
      }
      return out;
    }
    if (!w || !W || !Lo) {
      out.big = 'No winner';
      set(
        'No winner.',
        LANES.map(x => s.lanes[x] && s.lanes[x]!.fouls[0] && `${n[x]}: ${WHY[s.lanes[x]!.fouls[0]] || s.lanes[x]!.fouls[0]}.`)
          .filter(Boolean)
          .join(' ')
      );
      return out;
    }
    const foul = Lo.fouls[0];
    if (foul) {
      out.k = 'Won by';
      out.big = WHY[foul] || foul;
      if (foul === 'redLight') {
        out.note = ok(Lo.rt) ? `${ln} left ${minus(U.fmtRt(Math.abs(Lo.rt), b.rtDecimals))} s early` : '';
        set(`${ln} red-lit,`, `so ${wn} wins whatever the clock says. ${ln}'s run is timed but does not count.`);
      } else if (foul === 'breakout') {
        const d = ok(Lo.dialUs) && ok(Lo.et) ? Lo.dialUs - Lo.et : null;
        out.note = d !== null ? `${ln} ${U.fmt(d, b.decimals)} under the ${s.handicap === 'index' ? 'index' : 'dial-in'}` : '';
        set(`${ln} broke out.`, `Running quicker than the ${s.handicap === 'index' ? 'index' : 'dial-in'} loses; ${wn} wins.`);
      } else if (foul === 'deslot') {
        const last = roles(b)
          .filter(r => ok(Lo.splits[r.role]))
          .slice(-1)[0];
        out.note = last ? `${ln} after the ${last.label} beam` : `${ln} before the first beam`;
        set(`${ln} deslotted.`, `${wn} only needed a legal pass.`);
      } else {
        out.note = ln;
        set(`${wn} wins.`, `${ln}: ${(WHY[foul] || foul).toLowerCase()}.`);
      }
      return out;
    }
    out.k = 'Margin of victory';
    out.big = fmt(b, s.movUs);
    out.unit = ok(s.movUs) ? 's' : '';
    out.note = ok(s.lengths) ? lengthsText(b, s.lengths) : '';
    const etGap = ok(W.et) && ok(Lo.et) ? W.et - Lo.et : null,
      rtGap = ok(W.rt) && ok(Lo.rt) ? Lo.rt - W.rt : null;
    if (s.reason === 'holeshot') {
      set(
        `${wn} wins on a holeshot.`,
        `${ln} ran the quicker ET${ok(rtGap) ? `, ${wn} left ${U.fmtRt(rtGap, b.rtDecimals)} s sooner` : ''}.`
      );
    } else if (s.handicap !== 'none') {
      const over = (x: SF.DragSlipLane) =>
        ok(x.et) && ok(x.dialUs) ? `${fmt(b, Math.abs(x.et - x.dialUs))} ${x.et < x.dialUs ? 'under' : 'over'}` : '';
      set(`${wn} wins.`, over(W) && over(Lo) ? `${over(W)} the dial-in, ${ln} ${over(Lo)}.` : `First to the line.`);
    } else
      set(
        `${wn} wins.`,
        etGap !== null && etGap < 0
          ? `${U.fmt(-etGap, b.decimals)} s quicker on ET${ok(rtGap) && rtGap > 0 ? ' and the better reaction' : ok(rtGap) && rtGap < 0 ? `, after ${ln} left first` : ''}.`
          : 'First to the line.'
      );
    return out;
  }
  function lengthsText(b: SF.DragBook, n: number) {
    const cm = (n * b.strip.carLengthMm) / 10;
    return `${n.toFixed(1)} car lengths · ${cm < 10 ? cm.toFixed(1) : Math.round(cm)} cm`;
  }
  const badge = (cls: string, text: string, ic = '') => `<span class="dsl-bdg dsl-${cls}">${ic ? icon(ic) : ''}${esc(text)}</span>`;
  function tags(s: SF.DragSlip, x: SF.DragSlipLane) {
    const out: string[] = [];
    if (s.reason === 'holeshot' && x.win) out.push(badge('hole', 'Holeshot', 'bolt'));
    if (s.bye) out.push(badge('bye', 'Bye run'));
    for (const f of x.fouls)
      out.push(badge(f === 'redLight' ? 'red' : f === 'breakout' ? 'bo' : 'dnf', f === 'deslot' ? 'Deslot · DNF' : WHY[f] || f));
    if (x.record) out.push(badge('rec', 'Record ET'));
    else if (x.pb) out.push(badge('rec', 'Best of the event'));
    return out.join('');
  }
  const when = (iso: string) => {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return { date: '', time: '' };
    const p = (n: number) => String(n).padStart(2, '0');
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return {
      date: `${d.getDate()} ${M[d.getMonth()]} ${d.getFullYear()}`,
      time: `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    };
  };

  // ---- (a) the card on the screen ----
  function rowsHtml(b: SF.DragBook, s: SF.DragSlip, x: SF.DragSlipLane) {
    const r: [string, string, string][] = [];
    const na = (t: string) => `<span class="dsl-na">${t}</span>`;
    if (s.handicap !== 'none') r.push([s.handicap === 'index' ? 'Index' : 'Dial-in', ok(x.dialUs) ? fmt(b, x.dialUs) : na('none'), '']);
    else r.push(['Dial-in', na('heads-up'), '']);
    const red = x.fouls.includes('redLight');
    r.push(['R/T', (red ? '<span class="dsl-why dsl-r">RED</span>' : '') + fmtRt(b, x.rt), red ? 'dsl-neg' : '']);
    for (const q of roles(b)) r.push([q.label === '1/8' ? '1/8 ET' : q.label, fmt(b, x.splits[q.role]), '']);
    let et = fmt(b, x.et),
      cls = 'dsl-big';
    if (x.fouls.includes('deslot') && !ok(x.et)) et = na('DNF');
    else if (!ok(x.et)) et = na('–');
    else if (ok(x.dialUs)) {
      const d = x.et - x.dialUs;
      if (d < 0) {
        et = `<span class="dsl-why dsl-a">${fmt(b, d)}</span>${et}`;
        cls += ' dsl-bo';
      } else et += `<small>+${fmt(b, d)} over</small>`;
    }
    if (x.low || x.record) {
      et = `<span class="dsl-why dsl-p">${x.record ? 'RECORD' : 'LOW ET'}</span>` + et;
      cls += ' dsl-bst';
    }
    const at = nameOfFt(b.strip.timedFt);
    r.push(['ET · ' + at, et, cls]);
    const sp = speed(b, x.mmps);
    r.push([unitHead(b), sp === '–' ? sp : `${sp}<small>scale ${scaleSpeed(b, x.mmps)} ${unit(b)}</small>`, '']);
    r.push(['Package', fmt(b, x.package), '']);
    return r.map(([a, v, c]) => `<dt class="${c.includes('dsl-big') ? 'dsl-big' : ''}">${esc(a)}</dt><dd class="${c}">${v}</dd>`).join('');
  }
  function laneHtml(b: SF.DragBook, s: SF.DragSlip, l: Drag.Lane) {
    const x = s.lanes[l];
    if (!x)
      return `<div class="dsl-lane dsl-bye dsl-${l}"><b>${s.bye ? 'Bye' : 'Solo'}</b>${s.bye ? 'No opponent in this pair.' : 'One car on the strip.'}</div>`;
    const sub = [x.num ? '#' + x.num : '', x.car, x.cls].filter(Boolean).join(' · ');
    return `<div class="dsl-lane dsl-${l} ${x.win ? 'dsl-win' : ''} ${s.winner && !x.win ? 'dsl-lost' : ''}"><div class="dsl-who"><span class="dsl-lnt">${esc(x.label)}</span><div><b title="${esc(x.name)}">${esc(x.name)}</b><small>${esc(sub)}</small></div>${s.single && !s.bye ? '' : `<span class="dsl-wl ${x.win ? 'dsl-on' : ''}"><i></i>WIN</span>`}</div><div class="dsl-tags">${tags(s, x)}</div><dl class="dsl-rows">${rowsHtml(b, s, x)}</dl></div>`;
  }
  function condHtml(s: SF.DragSlip) {
    const c = s.conditions;
    if (!c) return '';
    const p: string[] = [];
    if (ok(c.trackC)) p.push(`<span>${icon('thermo')}Track <b class="dsl-mono">${c.trackC} °C</b></span>`);
    if (ok(c.airC)) p.push(`<span>Air <b class="dsl-mono">${c.airC} °C</b></span>`);
    if (ok(c.humidity)) p.push(`<span>${icon('drop')}Humidity <b class="dsl-mono">${c.humidity} %</b></span>`);
    if (c.prep) p.push(`<span>${icon('layers')}Prep <b>${esc(c.prep)}</b></span>`);
    return p.length ? `<div class="dsl-cond">${p.join('')}</div>` : '';
  }
  // o.acts: with the Print and Share buttons (data-dsl); o.word: what stands above the title ('Time slip')
  function card(b: SF.DragBook, s: SF.DragSlip, o: { acts?: boolean; word?: string } = {}) {
    const st = story(b, s),
      t = when(s.date);
    const one = b.strip.beams.length && !s.lanes.L && !s.lanes.R;
    if (one) return '';
    const meta = [b.name, s.stepName, b.tree === 'pro' ? 'Pro tree' : 'Full tree', s.director ? 'changed by the race director' : '']
      .filter(Boolean)
      .join(' · ');
    return `<article class="dsl-ts" data-run="${esc(s.runId)}"><header class="dsl-hd"><div><div class="dsl-eyebrow">${esc(o.word || 'Time slip')}</div><h3>${esc(s.title)}</h3><div class="dsl-meta">${esc(meta)}</div></div>${t.time ? `<div class="dsl-tm">${esc(t.date)}<b>${esc(t.time)}</b></div>` : ''}</header><div class="dsl-lanes">${LANES.map(l => laneHtml(b, s, l)).join('')}</div><footer class="dsl-ft"><div class="dsl-mov"><small>${esc(st.k)}</small><b class="${/\d/.test(st.big) ? '' : 'dsl-w'}">${esc(st.big)}${st.unit ? `<em>${st.unit}</em>` : ''}</b><span>${esc(st.note)}</span></div><div class="dsl-say">${st.say}</div>${o.acts ? `<div class="dsl-acts"><button type="button" class="btn" data-dsl="print">${icon('printer')}Print</button><button type="button" class="btn" data-dsl="share">${icon('share')}Share</button></div>` : ''}</footer>${condHtml(s)}</article>`;
  }

  // ---- (b) the receipt: black on white, one width of letter ----
  const W80 = 38,
    W58 = 30;
  function receipt(b: SF.DragBook, s: SF.DragSlip, mm: 80 | 58 = 80, logo = '') {
    const w = mm === 58 ? W58 : W80,
      c1 = mm === 58 ? 8 : 10,
      c2 = mm === 58 ? 11 : 13,
      c3 = w - c1 - c2;
    const plain = (t: string) =>
      t
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[\u2032\u2019]/g, "'")
        .replace(/\u2212/g, '-')
        .replace(/[·–—]/g, '-')
        .toUpperCase();
    const cut = (t: string, n: number) => (t.length > n ? t.slice(0, n) : t);
    const centre = (t: string, wrap = (x: string) => x) => {
      const x = cut(t, w);
      return ' '.repeat(Math.floor((w - x.length) / 2)) + wrap(esc(x));
    };
    const inv = (x: string) => `<span class="dpr-inv">${x}</span>`;
    const row = (a: string, l: string, r: string) =>
      esc(cut(a, c1).padEnd(c1)) + esc(cut(l, c2 - 1).padStart(c2)) + esc(cut(r, c3 - 1).padStart(c3));
    const line = '-'.repeat(w);
    const last = (n: string) => {
      const p = n.split(' ');
      return plain(p.length > 1 ? p.slice(1).join(' ') : n);
    };
    const v = (l: Drag.Lane, f: (x: SF.DragSlipLane) => string) => (s.lanes[l] ? plain(f(s.lanes[l]!)) : '');
    const two = (a: string, f: (x: SF.DragSlipLane) => string) => row(a, v('L', f), v('R', f));
    const t = new Date(s.date);
    const p2 = (n: number) => String(n).padStart(2, '0');
    const stamp =
      s.date && !isNaN(t.getTime())
        ? `${p2(t.getDate())}-${p2(t.getMonth() + 1)}-${t.getFullYear()}   ${p2(t.getHours())}:${p2(t.getMinutes())}:${p2(t.getSeconds())}`
        : '';
    const st = story(b, s);
    const out: string[] = [centre(plain(b.name)), centre(plain([s.stepName, s.title].filter(Boolean).join(' - ')))];
    if (stamp) out.push(centre(stamp));
    out.push(line, row('', b.labels.L === '1' ? 'LANE 1' : 'LEFT', b.labels.R === '2' ? 'LANE 2' : 'RIGHT'));
    if (s.winner) {
      const win = '« WIN »';
      out.push(s.winner === 'L' ? ' '.repeat(c1 + c2 - win.length) + inv(win) : ' '.repeat(w - win.length) + inv(win));
    }
    out.push(two('NAME', x => last(x.name)));
    if (s.lanes.L?.num || s.lanes.R?.num) out.push(two('CAR #', x => x.num || '-'));
    if (s.handicap !== 'none') out.push(`<b>${two(s.handicap === 'index' ? 'INDEX' : 'DIAL', x => fmt(b, x.dialUs))}</b>`);
    out.push(two('R/T', x => fmtRt(b, x.rt)));
    for (const q of roles(b)) out.push(two(q.label, x => fmt(b, x.splits[q.role])));
    out.push(`<b class="dpr-bigl">${two('ET', x => (ok(x.et) ? fmt(b, x.et) : x.fouls.includes('deslot') ? 'DNF' : '-'))}</b>`);
    if (s.handicap !== 'none')
      out.push(two('', x => (ok(x.et) && ok(x.dialUs) ? (x.et - x.dialUs < 0 ? '' : '+') + fmt(b, x.et - x.dialUs) : '')));
    out.push(
      two(unit(b).toUpperCase(), x => speed(b, x.mmps)),
      two('PACKAGE', x => fmt(b, x.package)),
      line
    );
    const wl = s.winner ? (s.winner === 'L' ? 'LEFT' : 'RIGHT') : '';
    if (wl) out.push(centre(`WINNER: ${wl}${st.k === 'Margin of victory' && ok(s.movUs) ? `  BY ${plain(fmt(b, s.movUs))} SEC` : ''}`));
    else out.push(centre(plain(st.big && !st.unit ? st.big : 'SINGLE RUN')));
    if (s.reason === 'holeshot') out.push(centre(' HOLESHOT ', inv));
    for (const l of LANES)
      for (const f of (s.lanes[l] && s.lanes[l]!.fouls) || []) out.push(centre(` ${side(l).toUpperCase()} ${plain(WHY[f] || f)} `, inv));
    if (s.bye) out.push(centre(' BYE RUN ', inv));
    const lowL = LANES.find(l => s.lanes[l] && s.lanes[l]!.low);
    if (lowL) out.push(centre(`LOW ET OF ROUND: ${side(lowL).toUpperCase()}`));
    const c = s.conditions;
    if (c && (ok(c.trackC) || ok(c.airC) || ok(c.humidity) || c.prep)) {
      out.push(line);
      const l1 = [ok(c.trackC) ? `TRACK ${c.trackC}C` : '', ok(c.airC) ? `AIR ${c.airC}C` : '', ok(c.humidity) ? `HUM ${c.humidity}%` : '']
        .filter(Boolean)
        .join('  ');
      if (l1) out.push(esc(cut(l1, w)));
      if (c.prep) out.push(esc(cut('PREP  ' + plain(c.prep), w)));
    }
    out.push(line, centre('SLOTFORGE STAGE'), centre('EVERY THOUSANDTH COUNTS'));
    const head = `<div class="dpr-logo">${/^data:image\//.test(logo) ? `<img src="${esc(logo)}" alt="">` : ''}<b>${esc(b.club || b.strip.name)}</b></div>`;
    return `<div class="dpr-rcpt ${mm === 58 ? 'dpr-w58' : ''}">${head}<pre>${out.join('\n')}</pre></div>`;
  }

  // ---- (c) the picture to share: 1080 × 1350 ----
  function picture(b: SF.DragBook, s: SF.DragSlip) {
    const st = story(b, s),
      w = s.winner || (s.lanes.L ? 'L' : 'R'),
      l = OTHER[w],
      W = s.lanes[w]!,
      Lo = s.lanes[l],
      n = shortNames(s);
    const foul = Lo && Lo.fouls[0];
    const row = (x: SF.DragSlipLane, p: string) =>
      `<div class="dpr-r ${x.win ? 'dpr-p1' : ''} dpr-${x.lane}"><b class="dpr-p">${p}</b><i></i><span class="dpr-nm">${esc(x.name)}<small>${esc([x.lane === 'L' ? 'Left' : 'Right', x.car].filter(Boolean).join(' · '))}</small></span><span class="dpr-v ${x.fouls.includes('redLight') ? 'dpr-neg' : ''}">${fmtRt(b, x.rt)}</span><span class="dpr-v ${x.low || x.record ? 'dpr-lo' : ''}">${ok(x.et) ? fmt(b, x.et) : x.fouls.includes('deslot') ? 'DNF' : '–'}</span><span class="dpr-v">${speed(b, x.mmps)}</span></div>`;
    const strips: string[] = [];
    const strip = (cls: string, ic: string, name: string, v: string) =>
      strips.push(
        `<div class="dpr-fl ${cls}"><span class="dpr-ic">${svg(ic, 2.4)}</span><span class="dpr-nm">${esc(name)}</span><span class="dpr-v">${esc(v)}</span></div>`
      );
    if (s.reason === 'holeshot' && Lo) strip('', 'bolt', 'Holeshot · better reaction wins', `${fmtRt(b, W.rt)} vs ${fmtRt(b, Lo.rt)}`);
    if (foul && Lo)
      strip(
        'dpr-rd',
        'x',
        `${n[l]} · ${WHY[foul] || foul}`,
        foul === 'redLight' ? fmtRt(b, Lo.rt) : foul === 'breakout' && ok(Lo.dialUs) && ok(Lo.et) ? fmt(b, Lo.et - Lo.dialUs) : ''
      );
    const low = LANES.map(x => s.lanes[x]).find(x => x && (x.low || x.record));
    if (low) strip('dpr-pu', 'clock', `${low.record ? 'Strip record' : 'Low ET of the round'} · ${n[low.lane]}`, fmt(b, low.et));
    if (s.handicap !== 'none' && strips.length < 2 && ok(W.dialUs) && ok(W.et))
      strip('', 'clock', `${n[w]} · dial-in ${fmt(b, W.dialUs)}`, (W.et - W.dialUs < 0 ? '' : '+') + fmt(b, W.et - W.dialUs));
    const c = s.conditions;
    const cond = c
      ? [
          ok(c.trackC) ? `Track ${c.trackC} °C` : '',
          ok(c.airC) ? `Air ${c.airC} °C` : '',
          ok(c.humidity) ? `Humidity ${c.humidity} %` : '',
          c.prep ? 'Prep ' + c.prep : ''
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
    const words = st.big.split(' ');
    const big = /\d/.test(st.big) ? [st.big, st.unit] : [words[0], words.slice(1).join(' ')];
    const kick = [
      s.title.split(' · ').slice(1).join(' · '),
      s.winner ? 'Winner' : '',
      s.reason === 'holeshot' ? 'Holeshot' : '',
      st.k === 'Margin of victory' ? 'margin' : st.k === 'Package' ? 'package' : ''
    ]
      .filter(Boolean)
      .join(' · ');
    return `<div class="dpr-gp"><div class="dpr-top"><b>${esc(b.name)}</b><span>${esc(s.roundName)}</span></div><div class="dpr-hero dpr-${w}"><i class="dpr-bar"></i><div class="dpr-k">${esc(kick)}</div><div class="dpr-pp ${big[0].length > 7 ? 'dpr-long' : ''}">${esc(big[0])}<small>${esc(big[1])}</small></div><div class="dpr-w">${esc(W.name)}</div><div class="dpr-s">${esc([W.car, W.lane === 'L' ? 'Left lane' : 'Right lane'].filter(Boolean).join(' · '))}</div>${s.winner ? '<div class="dpr-lamp"><i></i><b>WIN</b></div>' : ''}</div><div class="dpr-tbl"><div class="dpr-r dpr-hd"><span></span><span></span><span class="dpr-nm">Lane</span><span class="dpr-v">R/T</span><span class="dpr-v">ET</span><span class="dpr-v">${unitHead(b)}</span></div>${row(W, W.win ? 'WIN' : esc(W.label))}${Lo ? row(Lo, esc(Lo.win ? 'WIN' : s.winner ? '2' : Lo.label)) : ''}</div><div class="dpr-fls">${strips.slice(0, 2).join('')}</div><div class="dpr-cond">${esc(cond)}</div><div class="dpr-foot"><div><b>${esc(b.club || b.strip.name)}</b>${esc(when(s.date).date)}</div><div class="dpr-sf">${svg('bolt')}SlotForge Stage</div></div></div>`;
  }

  // ---- (d) the A4 pages ----
  function a4Slip(b: SF.DragBook, s: SF.DragSlip) {
    const st = story(b, s),
      R = roles(b).slice(0, 2);
    const row = (x: SF.DragSlipLane) =>
      `<tr class="${x.win ? 'dpr-w' : ''} dpr-${x.lane}"><td>${esc(x.name)}</td><td class="${x.fouls.includes('redLight') ? 'dpr-neg' : ''}">${fmtRt(b, x.rt)}</td>${R.map(q => `<td>${fmt(b, x.splits[q.role])}</td>`).join('')}${s.handicap !== 'none' ? `<td>${fmt(b, x.dialUs)}</td>` : ''}<td class="${x.record ? 'dpr-rec' : x.low ? 'dpr-lo' : x.fouls.includes('breakout') ? 'dpr-neg' : ''}">${ok(x.et) ? fmt(b, x.et) : x.fouls.includes('deslot') ? 'DNF' : '–'}</td><td>${speed(b, x.mmps)}</td></tr>`;
    const foot = [
      s.winner
        ? `${esc(shortNames(s)[s.winner])} · <b>${esc(st.big)}${st.unit ? ' ' + st.unit : ''}</b>${s.reason === 'holeshot' ? ' · holeshot' : ''}`
        : esc(st.big + (st.unit ? ' ' + st.unit : '')),
      s.lanes[OTHER[s.winner || 'L']]?.fouls.length && s.winner ? '' : '',
      s.director ? 'race director' : ''
    ]
      .filter(Boolean)
      .join(' · ');
    return `<div class="dpr-a4s"><header><b>${esc(s.title)}</b><span class="dpr-mono">${esc(when(s.date).time)}</span></header><table><thead><tr><th>Racer</th><th>R/T</th>${R.map(q => `<th>${q.label}</th>`).join('')}${s.handicap !== 'none' ? '<th>Dial</th>' : ''}<th>ET</th><th>${unitHead(b)}</th></tr></thead><tbody>${LANES.map(l => (s.lanes[l] ? row(s.lanes[l]!) : '')).join('')}</tbody></table><footer>${foot}</footer></div>`;
  }
  interface Report {
    /** the podium: from the ladder or the standings */
    rows?: SF.DragResultRow[];
    qual?: SF.DragQualRow[];
    facts?: { k: string; v: string; note: string; rec?: boolean }[];
    ladder?: SF.DragFrame['ladder'];
  }
  function a4(b: SF.DragBook, slips: SF.DragSlip[], o: { head: string; report?: Report }) {
    const list = [...slips].reverse(); // (oldest first, as the event was run)
    const d = when((list[0] && list[0].date) || ''),
      dd = d.date.split(' ');
    const mark = `<span class="dpr-wm"><b>${svg('bolt')}SLOTFORGE STAGE</b><small>EVERY THOUSANDTH COUNTS</small></span>`;
    let body = '';
    const rep = o.report;
    if (rep && rep.facts && rep.facts.length)
      body += `<div class="dpr-a4-sum">${rep.facts
        .slice(0, 4)
        .map(f => `<div class="${f.rec ? 'dpr-rec' : ''}"><small>${esc(f.k)}</small><b>${esc(f.v)}</b><span>${esc(f.note)}</span></div>`)
        .join('')}</div>`;
    const table = (head: string[], rows: string[][]) =>
      `<table class="dpr-a4-t"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    if (rep && rep.rows && rep.rows.length)
      body += `<h2 class="dpr-a4-rh">Result</h2>${table(
        ['Place', 'Racer', 'Car', 'R/T', 'ET', unitHead(b)],
        rep.rows.map(r => [
          esc(r.word || String(r.pos)),
          `<b>${esc(r.name)}</b>`,
          esc(r.car),
          fmtRt(b, r.rt),
          fmt(b, r.et),
          speed(b, r.mmps)
        ])
      )}`;
    if (rep && rep.qual && rep.qual.length)
      body += `<h2 class="dpr-a4-rh">Qualifying</h2>${table(
        ['No.', 'Racer', 'Car', 'Best ET', unitHead(b), 'Passes'],
        rep.qual.map(r => [
          String(r.pos),
          `<b>${esc(r.name)}</b>${r.inField ? '' : ' · did not qualify'}`,
          esc(r.car),
          fmt(b, r.et),
          speed(b, r.mmps),
          String(r.passes)
        ])
      )}`;
    const groups: { name: string; list: SF.DragSlip[] }[] = [];
    for (const s of list) {
      const k = [s.stepName, s.roundName].filter((x, i, a) => x && a.indexOf(x) === i && !(i === 1 && x.startsWith(a[0]))).join(' · ');
      if (!groups.length || groups[groups.length - 1].name !== k) groups.push({ name: k, list: [] });
      groups[groups.length - 1].list.push(s);
    }
    for (const g of groups)
      body += `<h2 class="dpr-a4-rh">${esc(g.name)}<small>${g.list.length} ${g.list.length === 1 ? 'run' : 'runs'}</small></h2><div class="dpr-a4-grid">${g.list.map(s => a4Slip(b, s)).join('')}</div>`;
    return `<div class="dpr-a4"><header class="dpr-a4-hd"><div><div class="dpr-k">${esc(o.head)}</div><h1>${esc(b.name)}</h1><div class="dpr-m">${esc(
      [b.club, b.strip.name, nameOfFt(b.strip.timedFt) + ' mile', b.profile]
        .filter((x, i, a) => x && a.indexOf(x) === i)
        .join(' · ')
        .replace(/(\d\u2032) mile/, '$1')
    )}</div></div>${mark}${dd.length === 3 ? `<div class="dpr-a4-date"><b>${dd[0]}</b><small>${dd[1].toUpperCase()} ${dd[2]}</small></div>` : ''}</header><div class="dpr-a4-chk"></div>${body}<footer class="dpr-a4-ft"><span>R/T is outside the ET. Times in seconds, speeds in real ${unit(b)}.</span><span>SlotForge Stage</span></footer></div>`;
  }

  // ---- whole documents for the export windows ----
  const doc = (css: string, body: string) =>
    `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
  const FONTS = '/*SF-CARD-FONTS*/';
  const pictureDoc = (b: SF.DragBook, s: SF.DragSlip) => doc(FONTS + 'body{margin:0;background:#1a1d23}' + PRINT, picture(b, s));
  const receiptDoc = (b: SF.DragBook, s: SF.DragSlip, mm: 80 | 58, logo = '') =>
    doc(
      `@page{size:${mm}mm ${mm === 58 ? 160 : 180}mm;margin:0}body{margin:0;background:#fff}` +
        PRINT +
        `.dpr-rcpt{width:${mm}mm;box-sizing:border-box;margin:0;padding:3mm;background:#fff;filter:none;font-size:${mm === 58 ? '7.6pt' : '8.6pt'}}.dpr-rcpt::before,.dpr-rcpt::after{display:none}`,
      receipt(b, s, mm, logo)
    );
  const pdfDoc = (b: SF.DragBook, slips: SF.DragSlip[], o: { head: string; report?: Report }) =>
    doc(
      '@page{size:A4;margin:12mm}body{margin:0;background:#fff}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
        PRINT +
        '.dpr-a4{max-width:none;padding:0;box-shadow:none}',
      a4(b, slips, o)
    );
  const fileName = (b: SF.DragBook, s: SF.DragSlip | null, ext: string) =>
    [b.name, s ? s.title : '', s && s.winner && s.lanes[s.winner] ? s.lanes[s.winner]!.name : '']
      .filter(Boolean)
      .join(' - ')
      .replace(/[\\/:*?"<>|·]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() +
    '.' +
    ext;

  // ---- the share panel: the picture, the slip for the printer, the PDF ----
  let styled = false;
  function printStyle() {
    if (styled || typeof document === 'undefined') return;
    styled = true;
    const st = document.createElement('style');
    st.textContent = PRINT;
    document.head.appendChild(st);
  }
  function share(b: SF.DragBook, s: SF.DragSlip, o: { kind?: 'png' | 'print' | 'pdf'; logo?: string } = {}) {
    if (typeof document === 'undefined') return null;
    printStyle();
    let kind = o.kind || 'png',
      mm: 80 | 58 = 80,
      msg = '';
    const d = document.createElement('dialog');
    d.className = 'dsl-dlg';
    d.setAttribute('aria-label', 'Share the time slip');
    const round = b.slips.filter(x => x.step === s.step && x.round === s.round);
    const K: [typeof kind, string, string, string][] = [
      ['png', 'Picture', '1080 × 1350 PNG', 'image'],
      ['print', 'Print slip', '80 or 58 mm', 'printer'],
      ['pdf', 'PDF', 'A4, every slip', 'file']
    ];
    let all = true;
    const draw = () => {
      const view =
        kind === 'png'
          ? `<div class="dpr-png">${picture(b, s)}</div>`
          : kind === 'print'
            ? receipt(b, s, mm, o.logo || '')
            : `<div class="dsl-a4p">${a4(b, all ? b.slips : round, { head: all ? 'Time slips of the event' : 'Time slips · ' + s.roundName })}</div>`;
      d.innerHTML = `<header><div><h4>Share the time slip</h4><p>${esc([s.title, b.name].join(' · '))}</p></div><button type="button" class="btn" data-dsl="close" aria-label="Close">Close</button></header><div class="dsl-kinds">${K.map(k => `<button type="button" class="${k[0] === kind ? 'dsl-on' : ''}" aria-pressed="${k[0] === kind}" data-dsl-kind="${k[0]}">${icon(k[3])}${k[1]}<small>${k[2]}</small></button>`).join('')}</div>${kind === 'print' ? `<div class="dsl-opt">Paper <button type="button" class="btn" aria-pressed="${mm === 80}" data-dsl-mm="80">80 mm</button><button type="button" class="btn" aria-pressed="${mm === 58}" data-dsl-mm="58">58 mm</button><span>Opens as a PDF of that width: print it at 100 %.</span></div>` : kind === 'pdf' ? `<div class="dsl-opt">Slips <button type="button" class="btn" aria-pressed="${all}" data-dsl-all="1">The whole event</button><button type="button" class="btn" aria-pressed="${!all}" data-dsl-all="0">${esc(s.roundName)}</button></div>` : ''}<div class="dsl-view">${view}</div><footer><span role="status">${esc(msg)}</span><button type="button" class="btn primary" data-dsl="save">${kind === 'png' ? 'Save the picture' : kind === 'print' ? 'Save the slip' : 'Save the PDF'}</button></footer>`;
    };
    d.addEventListener('click', async (ev: MouseEvent) => {
      const t = (ev.target as HTMLElement).closest('[data-dsl],[data-dsl-kind],[data-dsl-mm],[data-dsl-all]') as HTMLElement | null;
      if (!t) return;
      if (t.dataset.dslKind) kind = t.dataset.dslKind as typeof kind;
      else if (t.dataset.dslMm) mm = t.dataset.dslMm === '58' ? 58 : 80;
      else if (t.dataset.dslAll) all = t.dataset.dslAll === '1';
      else if (t.dataset.dsl === 'close') return d.close();
      else if (t.dataset.dsl === 'save') {
        msg = 'Making the file…';
        draw();
        try {
          const r =
            kind === 'png'
              ? await api_().exportPng(pictureDoc(b, s), fileName(b, s, 'png'))
              : kind === 'print'
                ? await api_().exportPdf(receiptDoc(b, s, mm, o.logo || ''), fileName(b, s, 'pdf'))
                : await api_().exportPdf(
                    pdfDoc(b, all ? b.slips : round, { head: all ? 'Time slips of the event' : 'Time slips · ' + s.roundName }),
                    fileName(b, null, 'pdf')
                  );
          msg = r && r.saved ? 'Saved.' : 'Not saved.';
        } catch (x) {
          msg = 'Could not save it: ' + (x as Error).message;
        }
      } else return;
      draw();
    });
    d.addEventListener('close', () => d.remove());
    document.body.appendChild(d);
    draw();
    d.showModal();
    return d;
  }
  const api_ = () => root.api;

  const PRINT = `.dpr-L{--c:#2f9fc5}.dpr-R{--c:#76a747}
.dpr-wm{display:inline-flex;flex-direction:column;line-height:1}.dpr-wm b{display:flex;align-items:center;gap:4px;font:italic 900 20px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;letter-spacing:.03em}.dpr-wm b svg{width:16px;height:18px;color:#e5484d}.dpr-wm small{margin-top:3px;font:700 7.5px "Segoe UI",sans-serif;letter-spacing:.24em}
.dpr-rcpt{--paper:#fbfaf5;position:relative;flex:none;width:318px;margin:8px 0;padding:18px 15px 22px;background:var(--paper);color:#111;font:500 11.5px/1.42 'SF Roboto Mono',Consolas,monospace;filter:drop-shadow(0 6px 10px rgba(0,0,0,.25))}
.dpr-rcpt.dpr-w58{width:240px;font-size:10.5px}
.dpr-rcpt::before,.dpr-rcpt::after{content:'';position:absolute;left:0;right:0;height:7px;background-repeat:repeat-x;background-size:12px 7px}
.dpr-rcpt::before{top:-7px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='7'%3E%3Cpath d='M0 7 6 0 12 7Z' fill='%23fbfaf5'/%3E%3C/svg%3E")}
.dpr-rcpt::after{bottom:-7px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='7'%3E%3Cpath d='M0 0 6 7 12 0Z' fill='%23fbfaf5'/%3E%3C/svg%3E")}
.dpr-rcpt pre{margin:0;font:inherit;white-space:pre}
.dpr-rcpt .dpr-logo{display:grid;justify-items:center;gap:2px;margin:0 0 8px}
.dpr-rcpt .dpr-logo svg{width:62px;height:62px}
.dpr-rcpt .dpr-logo b{font:italic 900 17px/1 'SF Barlow Condensed',sans-serif;letter-spacing:.06em}
.dpr-rcpt .dpr-logo small{font-size:9px;letter-spacing:.3em}
.dpr-rcpt .dpr-inv{background:#111;color:var(--paper);padding:0 2px}
.dpr-rcpt .dpr-bigl{display:inline-block;margin:4px 0 3px;font-weight:800;transform:scaleY(1.7);transform-origin:50% 50%}
.dpr-png{--s:.4;position:relative;flex:none;width:calc(1080px*var(--s));height:calc(1350px*var(--s));border-radius:6px;overflow:hidden;box-shadow:0 0 0 1px rgba(128,128,128,.4)}
.dpr-gp{position:absolute;left:0;top:0;width:1080px;height:1350px;transform:scale(var(--s));transform-origin:0 0;font-family:'SF Titillium','SF Inter','Segoe UI',sans-serif;color:#fff;background:#1a1d23 linear-gradient(170deg,#2c3038 0%,#1a1d23 45%,#2e3239 78%,#1e2126 100%);overflow:hidden}
.dpr-gp *{box-sizing:border-box}
.dpr-gp .dpr-top{position:absolute;left:56px;top:56px;right:56px;height:86px;display:flex;align-items:center;background:#fff;color:#15151e;border-radius:4px;box-shadow:inset 18px 0 0 #e10600;padding:0 34px 0 46px}
.dpr-gp .dpr-top b{font-weight:900;font-size:38px;letter-spacing:.02em;text-transform:uppercase;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpr-gp .dpr-top span{font-weight:700;font-size:22px;letter-spacing:.16em;color:#606066;text-transform:uppercase;white-space:nowrap}
.dpr-gp .dpr-hero{position:absolute;left:56px;right:56px;top:166px;height:380px;border-radius:4px;overflow:hidden;background:rgba(21,21,30,.86)}
.dpr-gp .dpr-hero .dpr-bar{position:absolute;left:0;top:0;bottom:0;width:14px;background:var(--c)}
.dpr-gp .dpr-hero .dpr-k{position:absolute;left:52px;top:40px;font-weight:700;font-size:24px;letter-spacing:.18em;color:#9b9ba8;text-transform:uppercase}
.dpr-gp .dpr-hero .dpr-pp{position:absolute;left:46px;top:70px;font-weight:900;font-size:150px;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.dpr-gp .dpr-hero .dpr-pp small{font-size:44px;font-weight:700;color:#9b9ba8;margin-left:10px;letter-spacing:0}
.dpr-gp .dpr-hero .dpr-w{position:absolute;left:52px;bottom:88px;right:380px;font-weight:900;font-size:64px;line-height:1;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpr-gp .dpr-hero .dpr-s{position:absolute;left:54px;bottom:44px;right:380px;font-weight:600;font-size:26px;color:#cfcfd8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpr-gp .dpr-hero .dpr-lamp{position:absolute;right:0;top:0;bottom:0;width:340px;display:grid;place-items:center;align-content:center;gap:14px;background:linear-gradient(180deg,color-mix(in srgb,var(--c) 42%,#15151e),#15151e)}
.dpr-gp .dpr-hero .dpr-lamp i{width:150px;height:150px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,#dcecff 45%,#8fb8f0 82%);box-shadow:0 0 0 8px #6f9ad6,0 0 80px rgba(170,205,255,.6)}
.dpr-gp .dpr-hero .dpr-lamp b{font-weight:900;font-size:40px;letter-spacing:.2em}
.dpr-gp .dpr-tbl{position:absolute;left:56px;right:56px;top:570px;display:flex;flex-direction:column;gap:8px}
.dpr-gp .dpr-r{display:grid;grid-template-columns:96px 10px minmax(0,1fr) 150px 190px 170px;align-items:center;height:96px;background:rgba(21,21,30,.86);border-radius:4px;overflow:hidden;font-size:34px}
.dpr-gp .dpr-r.dpr-hd{height:40px;background:none;font-size:20px;font-weight:700;letter-spacing:.16em;color:#9b9ba8;text-transform:uppercase}
.dpr-gp .dpr-r .dpr-p{height:100%;display:grid;place-items:center;font-weight:900;font-size:30px;letter-spacing:.06em;background:rgba(255,255,255,.08)}
.dpr-gp .dpr-r.dpr-p1 .dpr-p{background:#fff;color:#15151e}
.dpr-gp .dpr-r i{height:58%;width:8px;border-radius:1px;background:var(--c)}
.dpr-gp .dpr-r .dpr-nm{padding-left:24px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpr-gp .dpr-r .dpr-nm small{display:block;font-size:20px;font-weight:600;letter-spacing:.04em;color:#9b9ba8;text-transform:none}
.dpr-gp .dpr-r .dpr-v{padding-right:26px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.dpr-gp .dpr-r.dpr-hd .dpr-v{font-weight:700}
.dpr-gp .dpr-r .dpr-v.dpr-lo{color:#d2b0ff}
.dpr-gp .dpr-r .dpr-v.dpr-neg{color:#ff6a63}
.dpr-gp .dpr-fl{position:absolute;left:56px;right:56px;height:82px;display:grid;grid-template-columns:82px 1fr auto;align-items:center;background:rgba(21,21,30,.86);border-radius:4px;overflow:hidden;font-size:30px}
.dpr-gp .dpr-fl .dpr-ic{height:100%;display:grid;place-items:center;background:#fff;color:#15151e}
.dpr-gp .dpr-fl .dpr-ic svg{width:42px;height:42px}
.dpr-gp .dpr-fl.dpr-pu .dpr-ic{background:#a44bf5;color:#fff}
.dpr-gp .dpr-fl.dpr-rd .dpr-ic{background:#e10600;color:#fff}
.dpr-gp .dpr-fl .dpr-nm{padding-left:24px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dpr-gp .dpr-fl .dpr-v{padding:0 28px;font-weight:700;font-variant-numeric:tabular-nums}
.dpr-gp .dpr-fl.dpr-pu .dpr-v{color:#d2b0ff}
.dpr-gp .dpr-cond{position:absolute;left:56px;right:56px;bottom:128px;font-size:22px;font-weight:600;color:#9b9ba8;letter-spacing:.04em}
.dpr-gp .dpr-foot{position:absolute;left:56px;right:56px;bottom:44px;display:flex;justify-content:space-between;align-items:flex-end;font-size:22px;font-weight:700;letter-spacing:.14em;color:#9b9ba8;text-transform:uppercase}
.dpr-gp .dpr-foot b{display:block;color:#fff;font-size:28px;letter-spacing:.04em}
.dpr-gp .dpr-foot .dpr-sf{display:flex;align-items:center;gap:10px}
.dpr-gp .dpr-foot .dpr-sf svg{width:22px;height:26px;color:#e5484d}
.dpr-a4{--a:#e5484d;--best:#7c3aed;--gold:#d4a400;--silver:#9aa4b2;--bronze:#c9824f;--l1:#2f9fc5;--l2:#76a747;--ink:#15181d;--muted:#5d6470;--line:#d6d9de;box-sizing:border-box;width:100%;max-width:794px;padding:38px 40px 30px;background:#fff;color:#15181d;font:11.4px/1.35 "Segoe UI",Arial,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden}
.dpr-a4 .dpr-mono{font-family:'SF Roboto Mono',Consolas,monospace}
.dpr-a4 header{background:none;border:0;box-shadow:none;color:inherit;min-height:0}.dpr-a4-hd{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:16px;align-items:end;padding-top:9px;border-top:4px solid var(--a)}
.dpr-a4-hd .dpr-k{font:700 9.5px "Segoe UI";letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.dpr-a4-hd h1{margin:2px 0 3px;font:italic 700 32px/1 'SF Barlow Condensed','Bahnschrift',sans-serif;text-transform:uppercase}
.dpr-a4-hd .dpr-m{color:var(--muted);font-size:11px}
.dpr-a4-hd .dpr-wm small{color:var(--muted)}
.dpr-a4-date{display:grid;place-items:center;width:58px;height:58px;border:1.5px solid #15181d;border-radius:6px;line-height:1}
.dpr-a4-date b{font:italic 700 28px 'SF Barlow Condensed',sans-serif}
.dpr-a4-date small{font:700 9px "Segoe UI";letter-spacing:.16em}
.dpr-a4-chk{height:7px;margin:10px 0 14px;background:repeating-conic-gradient(#15181d 0 25%,#fff 0 50%) 0 0/7px 7px}
.dpr-a4-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:0 0 14px}
.dpr-a4-sum div{padding:7px 10px;border:1px solid var(--line);border-left:3px solid var(--a);border-radius:4px}
.dpr-a4-sum small{display:block;font:700 8.5px "Segoe UI";letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.dpr-a4-sum b{font:italic 700 17px/1.15 'SF Barlow Condensed',sans-serif;text-transform:uppercase}
.dpr-a4-sum b .dpr-mono{font:600 14px 'SF Roboto Mono',monospace;font-style:normal}
.dpr-a4-sum .dpr-rec{border-left-color:var(--gold)}
.dpr-a4-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;flex:1;align-content:start}
.dpr-a4-rh{grid-column:1/-1;margin:4px 0 -2px;font:italic 700 15px 'SF Barlow Condensed',sans-serif;text-transform:uppercase;display:flex;align-items:baseline;gap:8px;border-bottom:1px solid #15181d;padding-bottom:2px}
.dpr-a4-rh small{font:400 10px "Segoe UI";text-transform:none;color:var(--muted)}
.dpr-a4s{border:1px solid var(--line);border-radius:5px;overflow:hidden;break-inside:avoid}
.dpr-a4s>header{display:flex;justify-content:space-between;align-items:baseline;padding:4px 8px;background:#f2f3f5;font-size:10px}
.dpr-a4s>header b{font:italic 700 13px 'SF Barlow Condensed',sans-serif;text-transform:uppercase}
.dpr-a4s table{width:100%;border-collapse:collapse}
.dpr-a4s th{font:600 8px "Segoe UI";letter-spacing:.12em;text-transform:uppercase;color:var(--muted);text-align:right;padding:3px 6px 2px;border-bottom:1px solid var(--line)}
.dpr-a4s th:first-child{text-align:left}
.dpr-a4s td{padding:3px 6px;text-align:right;font:500 10.5px 'SF Roboto Mono',monospace;border-bottom:1px solid #eef0f2;white-space:nowrap}
.dpr-a4s td:first-child{text-align:left;font:600 11px "Segoe UI";box-shadow:inset 3px 0 0 var(--c);padding-left:9px;max-width:0;width:34%;overflow:hidden;text-overflow:ellipsis}
.dpr-a4s tr.dpr-w td:first-child::before{content:'WIN';margin-right:5px;padding:0 4px;border-radius:3px;background:#15181d;color:#fff;font:700 8px "Segoe UI";letter-spacing:.1em;vertical-align:1px}
.dpr-a4s td.dpr-neg{color:#c0262d;font-weight:700}
.dpr-a4s td.dpr-lo{color:var(--best);font-weight:700}
.dpr-a4s td.dpr-rec{color:#8a6400;font-weight:700}
.dpr-a4s>footer{padding:3px 8px;font-size:9.5px;color:var(--muted)}
.dpr-a4s>footer b{color:#15181d}
.dpr-a4-ft{display:flex;justify-content:space-between;margin-top:10px;padding-top:6px;border-top:1px solid var(--line);font-size:9.5px;color:var(--muted)}
.dpr-gp .dpr-hero .dpr-pp.dpr-long{font-size:104px;top:92px}
.dpr-gp .dpr-fls{position:absolute;left:56px;right:56px;bottom:196px;display:flex;flex-direction:column;gap:12px}
.dpr-gp .dpr-fls .dpr-fl{position:static}
.dpr-rcpt .dpr-logo img{max-width:60%;max-height:64px;filter:grayscale(1) contrast(1.6)}
.dpr-a4-sum span{display:block;font-size:10px;color:var(--muted)}
.dpr-a4-rh{margin:14px 0 8px;break-after:avoid}
.dpr-a4-t{width:100%;border-collapse:collapse;margin:0 0 6px}
.dpr-a4-t th{font:600 8.5px "Segoe UI";letter-spacing:.12em;text-transform:uppercase;color:var(--muted);text-align:left;padding:3px 6px;border-bottom:1px solid var(--line)}
.dpr-a4-t td{padding:3px 6px;font-size:11px;border-bottom:1px solid #eef0f2}
.dpr-a4-t tr{break-inside:avoid}
.dpr-a4-t :is(th,td):nth-child(n+4){text-align:right}
.dpr-a4-t td:nth-child(n+4){font-family:'SF Roboto Mono',Consolas,monospace}
`;

  const lib = {
    book,
    fromFrame,
    story,
    shortNames,
    lengthsText,
    practice,
    roles,
    nameOfFt,
    fmt,
    fmtRt,
    speed,
    scaleSpeed,
    unit,
    unitHead,
    when,
    card,
    receipt,
    picture,
    a4,
    pictureDoc,
    receiptDoc,
    pdfDoc,
    counts,
    fileName,
    share,
    printStyle,
    icon,
    svg,
    esc,
    WHY,
    STEP
  };
  root.DragSlipUi = lib;
  if (node) module!.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragSlipUi: typeof DragSlipUiLib;
