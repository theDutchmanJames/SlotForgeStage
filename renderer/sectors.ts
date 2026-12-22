// Sector times (2026-12): the SlotForge Nano, Uno and Mega have up to two sector sensors per lane (the end of sector 1 and of sector 2), so a
// lap has three sectors. A sensor hit only marks a moment; the times follow when the car crosses the finish line:
//   sector 1 = from the start of the lap to the end of sector 1, sector 2 = between the two sector sensors, sector 3 = to the finish line.
// Kept on the car: c.sectors[n] = [s1, s2, s3] (ms or null) for lap n (as c.laps), c.sectorRun = the lap being driven
// ({ start: the car's c.last when its first hit came, at: [end of S1, end of S2] }). A lap without a hit has null. The run belongs to the lap
// that started at c.last: when c.last moves on (a new lap, a pause that moves it), hits of another lap are dropped, never counted twice.
// Colours, as on a Grand Prix timing screen: 'best' (the fastest of all in that sector), 'pb' (the car's own best), 'slow' (slower).
// Only laps that count for records count for the bests: not too slow (bad), not invalid, not taken out of the records.
const SectorTimesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type SCar = SF.Car;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

  // a sector sensor: sector 1 or 2 ended for car c at 'at' (the PC clock, as its crossings). true when it was taken.
  function hit(car: SF.Car | null | undefined, sector: number, at: number) {
    const c = car as SCar | null | undefined;
    if (!c || c.done || !c.started || (sector !== 1 && sector !== 2) || !Number.isFinite(at) || at <= c.last) return false;
    let run = c.sectorRun;
    if (!run || run.start !== c.last) run = c.sectorRun = { start: c.last, at: [null, null] };
    // (a sensor that fires twice keeps its first moment; sector 2 before sector 1 has no sector 1 of its own)
    if (run.at[sector - 1] != null) return false;
    if (sector === 1 && run.at[1] != null) return false;
    run.at[sector - 1] = at;
    return true;
  }
  // after a crossing: if it added a lap (c.laps grew from 'before'), that lap gets its sectors. lapStart: c.last before the crossing.
  function lap(car: SF.Car | null | undefined, before: number, lapStart: number) {
    const c = car as SCar | null | undefined;
    if (!c) return;
    // (a crossing that did not count (out of fuel, worn tyres, a pit hold): the hits so far are dropped, so the next pass starts clean)
    if (c.laps.length <= before) {
      if (c.sectorRun) c.sectorRun = null;
      return;
    }
    const run = c.sectorRun,
      n = c.laps.length - 1,
      mine = !!run && run.start === lapStart && (run.at[0] != null || run.at[1] != null);
    c.sectorRun = null;
    if (!mine && !c.sectors) return;
    const list = c.sectors || (c.sectors = []);
    while (list.length < n) list.push(null);
    if (!mine) {
      list[n] = null;
      return;
    }
    const [a, b] = run!.at,
      end = c.last,
      s1 = a != null ? a - lapStart : null,
      s2 = a != null && b != null ? b - a : null,
      s3 = b != null ? end - b : null,
      times = [s1, s2, s3].map(x => (ok(x) ? Math.round(x) : null));
    list[n] = times.some(x => x != null) ? times : null;
  }
  // a lap left the race (the review: Remove lap with the race recalculated): its sectors go with it
  function removeLap(car: SF.Car | null | undefined, n: number) {
    const c = car as SCar | null | undefined;
    if (c?.sectors && n >= 0 && n < c.sectors.length) c.sectors.splice(n, 1);
  }
  const counts = (c: SCar, n: number) => !c.bad?.[n] && !(c.invalid || []).includes(n) && !(c.removed || []).includes(n);
  // the best of each sector: of one car, or of all (virtual cars and disqualified cars left out)
  function bestsOf(car: SF.Car | null | undefined): (number | null)[] {
    const c = car as SCar | null | undefined,
      out: (number | null)[] = [null, null, null];
    (c?.sectors || []).forEach((s, n) => {
      if (!s || !counts(c!, n)) return;
      s.forEach((t, k) => {
        if (ok(t) && (out[k] == null || t < out[k]!)) out[k] = t;
      });
    });
    return out;
  }
  function overall(cars: SF.Car[]): (number | null)[] {
    const out: (number | null)[] = [null, null, null];
    for (const c of cars || []) {
      if (c.virtual || c.dq) continue;
      bestsOf(c).forEach((t, k) => {
        if (t != null && (out[k] == null || t < out[k]!)) out[k] = t;
      });
    }
    return out;
  }
  const kindOf = (t: number | null | undefined, own: number | null, all: number | null) =>
    !ok(t) ? 'none' : all != null && t <= all ? 'best' : own != null && t <= own ? 'pb' : 'slow';
  // does any car have a sector time (or a hit in the lap it drives)? (a widget without sensors says so)
  const any = (cars: SF.Car[]) =>
    (cars || []).some(c => (c as SCar).sectors?.some(s => s?.some(ok)) || (c as SCar).sectorRun?.at.some(x => x != null));
  // What the sector widgets show for car c at time t:
  //   now: the three sectors of the lap being driven (the ones done, coloured; the one being driven as 'run', with its time so far and how
  //   far it is against the car's best of that sector); last: the sectors of the last lap; best: the car's best sectors; ideal: their sum.
  function view(car: SF.Car | null | undefined, cars: SF.Car[], t: number) {
    const c = car as SCar | null | undefined,
      all = overall(cars),
      own = bestsOf(c);
    const cell = (v: number | null | undefined, k: number) => ({ ms: ok(v) ? v : null, kind: kindOf(v, own[k], all[k]) });
    const lastLap = c && c.laps.length ? c.sectors?.[c.laps.length - 1] || null : null;
    const now = [0, 1, 2].map(() => ({ ms: null as number | null, kind: 'none', progress: null as number | null }));
    if (c && c.started && !c.done) {
      const run = c.sectorRun && c.sectorRun.start === c.last ? c.sectorRun : null,
        a = run?.at[0] ?? null,
        b = run?.at[1] ?? null;
      if (a != null) Object.assign(now[0], cell(a - c.last, 0));
      if (a != null && b != null) Object.assign(now[1], cell(b - a, 1));
      const k = b != null ? 2 : a != null ? 1 : 0,
        from = b != null ? b : a != null ? a : c.last,
        so = Math.max(0, t - from);
      if (Number.isFinite(t) && t >= c.last && c.blockAt == null)
        Object.assign(now[k], { ms: so, kind: 'run', progress: own[k] != null ? Math.min(1, so / own[k]!) : null });
    }
    const best = own.map((v, k) => cell(v, k)),
      ideal = own.every(ok) ? own.reduce((n, x) => n + x!, 0) : null;
    return {
      now,
      last: lastLap ? lastLap.map((v, k) => cell(v, k)) : null,
      best,
      ideal,
      bestLap: ok(c?.best) ? c!.best : null,
      any: any(cars)
    };
  }
  const api = { hit, lap, removeLap, bestsOf, overall, kindOf, view, any };
  root.SectorTimes = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SectorTimes: typeof SectorTimesLib;
