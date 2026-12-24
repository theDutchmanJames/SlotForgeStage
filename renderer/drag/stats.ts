// Drag statistics (SlotForge Stage): the figures of the pages (Home, Database, the event pages) worked out from stored pass rows (drag-passes.ts):
// a racer's lights, a car's ETs, the lanes of a strip, a dial-in advice, the simulated life of a tyre set and the simulated track of the evening.
// Every time is an integer number of µs. Pure: no page, no store. Nothing here changes a time or a result: advice and simulations are only shown.
// Choices (docs/ENGINE-DECISIONS.md):
// - A pass that was run again (rerun) counts for nothing but the car's service counter.
// - An ET counts in averages and bests when the pass has no foul. An average reaction time is of the green lights; red lights are counted apart.
// - Red lights are a share of the passes that have a reaction time. A bye run is no win here; the ladder counts it as a round.
// - The dial-in advice is the average of the last clean ETs, moved for the track temperature when the strip has at least 8 passes with one over 2 °C
//   or more, and never by more than 1 % of the ET.
const DragStatsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  type Pass = SF.DragPassRow;
  type Lane = 'L' | 'R';

  const counts = (p: Pass) => !p.rerun && p.result !== 'rerun';
  const fouls = (p: Pass) => (Array.isArray(p.fouls) ? p.fouls : []);
  const clean = (p: Pass) => counts(p) && ok(p.etUs) && p.etUs > 0 && !fouls(p).length && !p.invalid;
  const laneOf = (p: Pass): Lane => (p.laneId === 'R' || (p.laneId !== 'L' && p.lane === 2) ? 'R' : 'L');
  const s60 = (p: Pass) => (p.splits && ok(p.splits.s60) ? p.splits.s60 : null);
  const trackC = (p: Pass) => {
    const c = (p as Pass & { conditions?: { trackC?: unknown } | null }).conditions;
    return c && ok(c.trackC) ? c.trackC : null;
  };
  const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const spread = (a: number[]) => {
    if (a.length < 2) return null;
    const m = mean(a)!;
    return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
  };
  const least = (a: number[]) => a.reduce<number | null>((m, x) => (m === null || x < m ? x : m), null);
  const most = (a: number[]) => a.reduce<number | null>((m, x) => (m === null || x > m ? x : m), null);
  const byDate = (a: Pass, b: Pass) => String(a.date || '').localeCompare(String(b.date || ''));
  // a won pass; a holeshot win is a win with the slower ET
  const won = (p: Pass) => counts(p) && p.result === 'win';
  const lost = (p: Pass) => counts(p) && p.result === 'loss';

  // the figures of a list of passes (one car, one racer, one strip, everything)
  function figures(list: Pass[]) {
    const real = list.filter(counts),
      good = real.filter(clean),
      ets = good.map(p => p.etUs as number),
      timed = real.filter(p => ok(p.rtUs)),
      rts = timed.map(p => p.rtUs as number),
      reds = timed.filter(p => fouls(p).includes('redLight')).length, // (as judged: a start within the tolerance is no red light)
      green = rts.filter(x => x >= 0);
    const top = good.reduce<Pass | null>((m, p) => (!m || (p.etUs as number) < (m.etUs as number) ? p : m), null),
      fast = good.reduce<Pass | null>((m, p) => (ok(p.speedMmps) && (!m || p.speedMmps > (m.speedMmps as number)) ? p : m), null),
      wins = real.filter(won),
      losses = real.filter(lost);
    const foul = (k: string) => real.filter(p => fouls(p).includes(k)).length;
    return {
      passes: real.length,
      all: list.length,
      clean: good.length,
      bestEtUs: top ? (top.etUs as number) : null,
      best: top,
      avgEtUs: mean(ets),
      sdEtUs: spread(ets),
      bestSpeedMmps: fast ? (fast.speedMmps as number) : null,
      fastest: fast,
      best60Us: least(good.map(s60).filter(ok)),
      avgRtUs: mean(green),
      sdRtUs: spread(green),
      bestRtUs: least(green),
      lights: rts.length,
      redLights: reds,
      redPct: rts.length ? (100 * reds) / rts.length : null,
      wins: wins.length,
      losses: losses.length,
      pairs: wins.length + losses.length,
      holeshotWins: wins.filter(p => p.reason === 'holeshot').length,
      holeshotLosses: losses.filter(p => p.reason === 'holeshot').length,
      deslots: foul('deslot'),
      breakouts: foul('breakout'),
      last: real.reduce<string>((m, p) => (String(p.date || '') > m ? String(p.date) : m), '')
    };
  }

  // the passes as runs (pairs), in the order they were run: both lanes together
  interface Run {
    runId: string;
    pairId: string;
    eventId: string;
    sessionId: string;
    trackId: string;
    phase: string;
    round: number | null;
    session: number | null;
    date: string;
    rerun: boolean;
    director: boolean;
    L: Pass | null;
    R: Pass | null;
    winner: Lane | null;
    reason: string;
    movUs: number | null;
  }
  function runs(list: Pass[]): Run[] {
    const by = new Map<string, Run>();
    for (const p of list) {
      const key = `${p.sessionId || p.eventId || ''}|${p.runId || p.id}`;
      let r = by.get(key);
      if (!r) {
        r = {
          runId: String(p.runId || p.id),
          pairId: String(p.pairId || ''),
          eventId: String(p.eventId || ''),
          sessionId: String(p.sessionId || ''),
          trackId: String(p.trackId || ''),
          phase: String(p.phase || ''),
          round: ok(p.round) ? p.round : null,
          session: ok(p.session) ? p.session : null,
          date: String(p.date || ''),
          rerun: false,
          director: false,
          L: null,
          R: null,
          winner: null,
          reason: '',
          movUs: null
        };
        by.set(key, r);
      }
      const l = laneOf(p);
      r[l] = p;
      if (!counts(p)) r.rerun = true;
      if (p.director) r.director = true;
      if (p.reason && !r.reason) r.reason = p.reason;
      if ((p.result === 'win' || p.winner) && counts(p)) {
        r.winner = l;
        r.reason = p.reason || r.reason;
      }
      if (ok(p.movUs)) r.movUs = Math.abs(p.movUs);
    }
    return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  // the lights as bars: from the earliest to the latest in steps of `step` (10 ms), everything beyond the ends in the first and last bar
  function lights(list: Pass[], o: { step?: number; from?: number; to?: number } = {}) {
    const step = o.step || 10000,
      from = o.from ?? -20000,
      to = o.to ?? 130000,
      n = Math.round((to - from) / step);
    const bars = Array.from({ length: n }, (_x, i) => ({
      from: from + i * step,
      to: from + (i + 1) * step,
      n: 0,
      red: from + i * step < 0
    }));
    for (const p of list.filter(counts)) {
      if (!ok(p.rtUs)) continue;
      bars[Math.max(0, Math.min(n - 1, Math.floor((p.rtUs - from) / step)))].n++;
    }
    return bars;
  }

  // the lanes of a strip: the clean passes, their average, the wins of each lane, and which lane is quicker on average.
  // The cars differ, so the average compares each clean pass with the average of its own car (at least two clean passes, one in each lane).
  function lanes(list: Pass[]) {
    const good = list.filter(p => clean(p) && p.carId),
      cars = new Map<string, Pass[]>();
    for (const p of good) cars.set(p.carId!, [...(cars.get(p.carId!) || []), p]);
    const diff: Record<Lane, number[]> = { L: [], R: [] };
    let both = 0;
    for (const mine of cars.values()) {
      const l = mine.filter(p => laneOf(p) === 'L').map(p => p.etUs as number),
        r = mine.filter(p => laneOf(p) === 'R').map(p => p.etUs as number);
      if (!l.length || !r.length) continue;
      both++;
      const mid = (mean(l)! + mean(r)!) / 2;
      diff.L.push(mean(l)! - mid);
      diff.R.push(mean(r)! - mid);
    }
    const wins = list.filter(won),
      total = wins.length;
    const one = (l: Lane) => {
      const mine = good.filter(p => laneOf(p) === l).map(p => p.etUs as number),
        w = wins.filter(p => laneOf(p) === l).length;
      return { passes: mine.length, avgEtUs: mean(mine), deltaUs: mean(diff[l]), wins: w, winPct: total ? (100 * w) / total : null };
    };
    const L = one('L'),
      R = one('R'),
      gap = ok(L.deltaUs) && ok(R.deltaUs) ? L.deltaUs - R.deltaUs : null;
    return {
      L,
      R,
      pairs: total,
      cars: both,
      gapUs: gap === null ? null : Math.abs(gap),
      quicker: (gap ? (gap > 0 ? 'R' : 'L') : null) as Lane | null
    };
  }

  // the ETs of a car event by event: the slowest, the quickest and the average of the clean passes
  function perEvent(list: Pass[]) {
    const by = new Map<string, Pass[]>();
    for (const p of list.filter(clean)) {
      const k = String(p.eventId || p.sessionId || String(p.date || '').slice(0, 10));
      by.set(k, [...(by.get(k) || []), p]);
    }
    return [...by.entries()]
      .map(([key, a]) => {
        const e = a.map(p => p.etUs as number);
        return {
          key,
          date: String(a.slice().sort(byDate)[0].date || ''),
          passes: a.length,
          min: least(e)!,
          max: most(e)!,
          avg: mean(e)!,
          sd: spread(e)
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // the ET against the track temperature that was typed in: a straight line through the clean passes, each against its own car's average
  function temperature(list: Pass[]) {
    const good = list.filter(clean),
      withT = good.filter(p => trackC(p) !== null);
    const cars = new Map<string, Pass[]>();
    for (const p of withT) cars.set(p.carId || '', [...(cars.get(p.carId || '') || []), p]);
    let sxy = 0,
      sxx = 0;
    for (const a of cars.values()) {
      const mt = mean(a.map(p => trackC(p)!))!,
        me = mean(a.map(p => p.etUs as number))!;
      for (const p of a) {
        sxy += (trackC(p)! - mt) * ((p.etUs as number) - me);
        sxx += (trackC(p)! - mt) ** 2;
      }
    }
    const t = withT.map(p => trackC(p)!),
      range = t.length ? most(t)! - least(t)! : 0,
      usable = withT.length >= 8 && range >= 2 && sxx > 0;
    return {
      points: withT.map(p => ({ c: trackC(p)!, etUs: p.etUs as number, id: p.id })),
      without: good.length - withT.length,
      usPerC: usable ? sxy / sxx : null,
      range
    };
  }

  // a dial-in advice from the car's own clean passes (newest or oldest first, any order): never applied by itself
  function dialAdvice(list: Pass[], o: { last?: number; trackC?: number | null; usPerC?: number | null } = {}) {
    const a = list
      .filter(clean)
      .sort(byDate)
      .slice(-(o.last || 3));
    if (!a.length) return null;
    const avg = mean(a.map(p => p.etUs as number))!,
      temps = a.map(trackC).filter(ok);
    let move = 0;
    if (ok(o.usPerC) && ok(o.trackC) && temps.length === a.length) {
      const max = avg * 0.01;
      move = Math.max(-max, Math.min(max, (o.trackC - mean(temps)!) * o.usPerC));
    }
    return { us: Math.round((avg + move) / 1000) * 1000, avgUs: Math.round(avg), moveUs: Math.round(move), passes: a.length };
  }

  // ---- records ----
  // The records of a strip and class (kind 'et' or 'speed') event by event: a value is a record when it beats the one before it and the same car backed
  // it up in the same event within pct %. The best of an event that beat the record without a backup is kept in the list as "no backup".
  interface RecordStep {
    value: number;
    pass: Pass;
    backup: Pass | null;
    /** how much better than the record before it (null: the first one) */
    by: number | null;
    /** the best other value of the car in that event, when there was no backup */
    nearest: number | null;
    /** the value the backup has to reach */
    needs: number;
  }
  function recordSteps(list: Pass[], kind: 'et' | 'speed', pct = 2): RecordStep[] {
    const val = (p: Pass) => (kind === 'et' ? p.etUs : p.speedMmps) as number,
      better = (a: number, b: number) => (kind === 'et' ? a < b : a > b),
      flag = (p: Pass) => !!(p as Pass & { noTrackRecord?: boolean }).noTrackRecord;
    const by = new Map<string, Pass[]>();
    for (const p of list)
      if (clean(p) && !flag(p) && ok(val(p)) && val(p) > 0) {
        const k = String(p.eventId || p.sessionId || p.id);
        by.set(k, [...(by.get(k) || []), p]);
      }
    const events = [...by.values()].map(a => a.sort(byDate)).sort((a, b) => byDate(a[a.length - 1], b[b.length - 1]));
    const out: RecordStep[] = [];
    let now: number | null = null;
    for (const ev of events) {
      const order = ev.slice().sort((a, b) => (better(val(a), val(b)) ? -1 : better(val(b), val(a)) ? 1 : byDate(a, b)));
      let missed: RecordStep | null = null;
      for (const p of order) {
        if (now !== null && !better(val(p), now)) break;
        const needs = kind === 'et' ? val(p) * (1 + pct / 100) : val(p) * (1 - pct / 100),
          others = ev.filter(o => o !== p && (o.carId || '') === (p.carId || '')).sort((a, b) => (better(val(a), val(b)) ? -1 : 1)),
          backup = others.find(o => (kind === 'et' ? val(o) <= needs : val(o) >= needs)) || null;
        const step: RecordStep = {
          value: val(p),
          pass: p,
          backup,
          by: now === null ? null : Math.abs(val(p) - now),
          nearest: others.length ? val(others[0]) : null,
          needs
        };
        if (backup) {
          if (missed) out.push(missed);
          out.push(step);
          now = val(p);
          missed = null;
          break;
        }
        if (!missed) missed = step;
      }
      if (missed) out.push(missed);
    }
    return out;
  }
  // every strip and class with a clean pass: the record now (the last step with a backup), what waits for a backup (better, in the newest event), the steps
  function recordBook(list: Pass[], pct = 2) {
    const by = new Map<string, Pass[]>();
    for (const p of list.filter(counts)) {
      const k = `${p.trackId || ''}|${p.classId || ''}`;
      by.set(k, [...(by.get(k) || []), p]);
    }
    return [...by.entries()]
      .map(([key, a]) => {
        const one = (kind: 'et' | 'speed') => {
          const steps = recordSteps(a, kind, pct),
            held = steps.filter(s => s.backup),
            now = held[held.length - 1] || null,
            end = steps[steps.length - 1] || null,
            // (a quicker pass without a backup waits too when a slower one of the same event is the record: it stands just before it)
            evOf = (s: RecordStep) => String(s.pass.eventId || s.pass.sessionId || s.pass.id),
            pending = end ? steps.filter(s => !s.backup && evOf(s) === evOf(end)).pop() || null : null;
          return { now, pending, steps, beaten: Math.max(0, held.length - 1) };
        };
        return { key, trackId: key.split('|')[0], classId: key.split('|')[1], passes: a.length, et: one('et'), speed: one('speed') };
      })
      .filter(r => r.et.steps.length || r.speed.steps.length)
      .sort((a, b) => b.passes - a.passes);
  }

  // ---- simulated, shown and used as advice only ----
  // how many passes a tyre set lasts by its compound (a tyre system can say its own numbers): [words in the compound's name, passes]
  const COMPOUNDS: [RegExp, string, number][] = [
    [/hyper|ultra|super\s*soft|^(hs|us|ss)$/i, 'Extra soft', 50],
    [/soft|^s$/i, 'Soft', 80],
    [/medium|^m$/i, 'Medium', 120],
    [/super\s*hard|^sh$/i, 'Extra hard', 240],
    [/hard|^h$/i, 'Hard', 180]
  ];
  const lifeOf = (compound: string, table?: { name: string; passes: number }[] | null) => {
    const own = (table || []).find(x => x && String(x.name).trim().toLowerCase() === String(compound).trim().toLowerCase() && x.passes > 0);
    if (own) return own.passes;
    const c = COMPOUNDS.find(x => x[0].test(String(compound).trim()));
    return c ? c[2] : 120;
  };
  // a set's simulated condition: the passes typed in plus the ones saved with it since; how much of its life is used
  function tyre(
    set: { id: string; compound: string; passes: number },
    saved: number,
    table?: { name: string; passes: number }[] | null,
    warnAt = 80
  ) {
    const passes = Math.max(0, Math.round(set.passes || 0)) + Math.max(0, Math.round(saved || 0)),
      lasts = lifeOf(set.compound, table),
      used = Math.min(100, Math.round((100 * passes) / lasts));
    return { passes, lasts, used, left: 100 - used, state: passes === 0 ? 'new' : used >= 100 ? 'worn' : used >= warnAt ? 'near' : 'good' };
  }
  // the simulated grip of the evening (0-100): it rubbers in with every pass (90 % of the way after about 60), a track prep gives a lift that fades over 45
  // minutes, and the grip is best around 24 °C. Points every `step` minutes; `now` in minutes from the start.
  function grip(o: { passesPerHour?: number; minutes?: number; step?: number; trackC?: number | null; preps?: number[] } = {}) {
    const rate = Math.max(0, o.passesPerHour ?? 40),
      step = o.step || 10,
      total = o.minutes || 180,
      t = ok(o.trackC) ? o.trackC : 24,
      heat = Math.min(18, ((t - 24) / 10) ** 2 * 10);
    const out: { min: number; grip: number }[] = [];
    for (let m = 0; m <= total; m += step) {
      const rubber = 28 * (1 - Math.exp((-2.3 * rate * (m / 60)) / 60));
      const lift = (o.preps || []).filter(p => p <= m).reduce((s, p) => Math.max(s, 12 * Math.max(0, 1 - (m - p) / 45)), 0);
      out.push({ min: m, grip: Math.round(Math.max(0, Math.min(100, 60 + rubber + lift - heat)) * 10) / 10 });
    }
    return out;
  }

  // ---- series ----
  // the points of one event per racer, from its record and the points of its rule profile (DragEvents.eventPoints works per entry)
  function eventScores(ev: Record<string, any>, points: Drag.Points, records: string[] = []) {
    // any: a stored event, read by name with checks
    const node = typeof module !== 'undefined',
      E: typeof DragEventsLib = node ? require!('./event.js') : root.DragEvents;
    const entries: { id: string; driverId?: string }[] = Array.isArray(ev.entries) ? ev.entries : [];
    const raw = E.eventPoints(points, {
      ladder: ev.ladder || null,
      qualifying: ev.qualifying && Array.isArray(ev.qualifying.rows) ? ev.qualifying : null,
      records,
      attendees: entries.map(e => e.id)
    });
    const out: Record<string, { total: number }> = {};
    for (const e of entries) {
      const p = raw[e.id];
      if (!p || !e.driverId) continue;
      if (!out[e.driverId] || p.total > out[e.driverId].total) out[e.driverId] = { ...p }; // (a racer with two cars scores with the better one)
    }
    return out;
  }

  const api = {
    counts,
    clean,
    laneOf,
    s60,
    trackC,
    won,
    lost,
    mean,
    spread,
    figures,
    runs,
    lights,
    lanes,
    perEvent,
    temperature,
    dialAdvice,
    recordSteps,
    recordBook,
    lifeOf,
    tyre,
    grip,
    eventScores
  };
  root.DragStats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragStats: typeof DragStatsLib;
