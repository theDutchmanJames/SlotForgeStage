// Drag time slip (SlotForge Stage): the time slip of a judged run as plain rows (label, Left value, Right value), and as receipt text for a slip
// printer. Which rows there are depends on the strip: RT, 60 ft, 330 ft, then on a 1/4-mile strip "1/8" with its speed and 1000 ft, then ET and
// speed, dial-in, and the margin; on a 1/8-mile strip the finish row is "ET · 1/8" (PLAN.md §10 design choice 7). Pure: no page.
// Choices where ENGINE-SPEC.md is silent (docs/STAGE-TODO.md "Engine decisions"): the 1/8 speed on a 1/4-mile strip is the speed over the 330 ft →
// 1/8 segment (there is no trap there); speed is shown as real mph with the scale mph as a second line; a value that is missing is "–".
const DragSlipLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof DragUnitsLib = node ? require!('./units.js') : root.DragUnits;
  const S: typeof DragStripLib = node ? require!('./strip.js') : root.DragStrip;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  type RowId = 'rt' | 's60' | 's330' | 's660' | 's660mph' | 's1000' | 'et' | 'mph' | 'dial' | 'package' | 'mov';
  // the rows a slip has on this strip
  function rows(strip: Drag.Strip, o: { dial?: boolean; package?: boolean } = {}): { id: RowId; label: string }[] {
    const has = (r: Drag.Role) => S.has(strip, 'L', r) || S.has(strip, 'R', r);
    const fin = S.posOf(strip, 'L', 'finish') ?? S.posOf(strip, 'R', 'finish') ?? Infinity;
    const before = (r: Drag.Role) => has(r) && (S.posOf(strip, 'L', r) ?? S.posOf(strip, 'R', r) ?? Infinity) < fin;
    const out: { id: RowId; label: string }[] = [{ id: 'rt', label: 'R/T' }];
    if (before('s60')) out.push({ id: 's60', label: '60 ft' });
    if (before('s330')) out.push({ id: 's330', label: '330 ft' });
    if (before('s660')) {
      out.push({ id: 's660', label: '1/8 ET' });
      out.push({ id: 's660mph', label: '1/8 MPH' });
    }
    if (before('s1000')) out.push({ id: 's1000', label: '1000 ft' });
    out.push({ id: 'et', label: S.label('finish', strip) });
    out.push({ id: 'mph', label: 'MPH' });
    if (o.dial) out.push({ id: 'dial', label: 'Dial-in' });
    if (o.package) out.push({ id: 'package', label: 'Package' });
    out.push({ id: 'mov', label: 'Margin' });
    return out;
  }

  interface SlipLane {
    name: string;
    car: string;
    win: boolean;
    values: Record<RowId, string>;
    /** the scale speed as a second line of the MPH row */
    scaleMph: string;
    badge: string | null;
  }
  interface Slip {
    title: string;
    meta: string[];
    rows: { id: RowId; label: string }[];
    lanes: Partial<Record<Drag.Lane, SlipLane>>;
    reason: Drag.Reason;
    badge: string | null;
    mov: string;
  }
  const BADGES: Partial<Record<Drag.Reason, string>> = {
    holeshot: 'Holeshot',
    redLight: 'Red light',
    breakout: 'Breakout',
    deslot: 'Deslot',
    noShow: 'No-show',
    bye: 'Bye run',
    dq: 'Disqualified',
    rerun: 'Rerun'
  };
  const FOUL_BADGE: Partial<Record<Drag.LaneFoul, string>> = {
    redLight: 'Red light',
    breakout: 'Breakout',
    deslot: 'Deslot',
    dq: 'DQ',
    noShow: 'No-show',
    noStart: 'Did not start'
  };

  // a slip from a verdict (data: the run's result for the names; strip and profile for the rows and decimals)
  function fromVerdict(
    v: Drag.Verdict,
    data: Drag.RunData,
    o: { strip: Drag.Strip; profile: Pick<Drag.Profile, 'decimals' | 'rtDecimals' | 'handicap'>; title?: string; meta?: string[] }
  ): Slip {
    const d = o.profile.decimals,
      rd = o.profile.rtDecimals;
    const list = rows(o.strip, { dial: o.profile.handicap !== 'none', package: o.profile.handicap !== 'none' });
    const lanes: Partial<Record<Drag.Lane, SlipLane>> = {};
    const mov = v.mov ? U.fmt(v.mov.us, d) : '–';
    for (const l of LANES) {
      const pl = v.perLane[l],
        ld = data.lanes[l];
      if (!pl || !ld) continue;
      const seg = (a: Drag.Role, b: Drag.Role) => {
        const mm = S.between(o.strip, l, a, b),
          ta = ld.beams[a],
          tb = ld.beams[b];
        return mm !== null && ok(ta) && ok(tb) ? U.speeds(U.mmps(mm, tb - ta), o.strip.scale) : null;
      };
      const s660 = seg('s330', 's660');
      const values: Record<RowId, string> = {
        rt: U.fmtRt(pl.rt, rd),
        s60: U.fmt(pl.splits.s60, d),
        s330: U.fmt(pl.splits.s330, d),
        s660: U.fmt(pl.splits.s660, d),
        s660mph: s660 ? U.fmtSpeed(s660.realMph) : '–',
        s1000: U.fmt(pl.splits.s1000, d),
        et: U.fmt(pl.et, d),
        mph: pl.speed ? U.fmtSpeed(pl.speed.realMph) : '–',
        dial: U.fmt(pl.dialUs, d),
        package: U.fmt(pl.package, d),
        mov: v.winner === l ? mov : ''
      };
      lanes[l] = {
        name: ld.entry.name || ld.entry.id,
        car: typeof ld.entry.car === 'string' ? ld.entry.car : '',
        win: v.winner === l,
        values,
        scaleMph: pl.speed ? 'scale ' + Math.round(pl.speed.scaleMph) + ' mph' : '',
        badge: pl.fouls.length ? FOUL_BADGE[pl.fouls[0]] || null : v.winner === l && v.reason === 'holeshot' ? 'Holeshot' : null
      };
    }
    return { title: o.title || '', meta: o.meta || [], rows: list, lanes, reason: v.reason, badge: BADGES[v.reason] || null, mov };
  }

  // the slip as receipt text: fixed-width lines (width characters, at least 24)
  function text(slip: Slip, width = 32, labels: Record<Drag.Lane, string> = { L: 'LEFT', R: 'RIGHT' }): string {
    const w = Math.max(24, Math.floor(width)),
      col = Math.floor((w - 10) / 2);
    const line = (a: string, b: string, c: string) =>
      a.slice(0, 10).padEnd(10) + b.slice(0, col).padStart(col) + c.slice(0, w - 10 - col).padStart(w - 10 - col);
    const center = (s: string) => {
      const t = s.slice(0, w);
      return ' '.repeat(Math.floor((w - t.length) / 2)) + t;
    };
    const out: string[] = [];
    out.push(center('SLOTFORGE STAGE'));
    if (slip.title) out.push(center(slip.title));
    slip.meta.forEach(m => out.push(center(m)));
    out.push('-'.repeat(w));
    const L = slip.lanes.L,
      R = slip.lanes.R;
    out.push(line('', labels.L, labels.R));
    out.push(line('', L ? L.name : '', R ? R.name : ''));
    for (const r of slip.rows) {
      if (r.id === 'mov') continue;
      out.push(line(r.label, L ? L.values[r.id] : '', R ? R.values[r.id] : ''));
    }
    out.push('-'.repeat(w));
    const win = L && L.win ? labels.L : R && R.win ? labels.R : null;
    out.push(
      center(
        win
          ? `${win} WINS${slip.mov !== '–' && (slip.reason === 'faster' || slip.reason === 'holeshot') ? ' BY ' + slip.mov : ''}`
          : slip.badge
            ? slip.badge.toUpperCase()
            : 'NO WINNER'
      )
    );
    if (slip.badge && win) out.push(center(slip.badge.toUpperCase()));
    return out.join('\n');
  }

  const api = { rows, fromVerdict, text, BADGES };
  root.DragSlip = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragSlip: typeof DragSlipLib;
