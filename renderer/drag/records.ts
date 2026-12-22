// Drag records (SlotForge Stage): personal bests and records per car, class and strip (ET, speed, RT, 60 ft), and the backup rule: a record ET or
// speed only counts when the same car backs it up within backupPct % (default 2 %) at the same event (research.md §4). Runs in, plain objects out.
// Pure: no page, no store.
// Choices where ENGINE-SPEC.md is silent (docs/STAGE-TODO.md "Engine decisions"):
// - A run counts for bests and records when it has an ET and no foul at all (a red light, deslot, breakout or dq run sets nothing; a bye run does).
// - The best RT is the lowest non-negative one (0.000 is perfect). The 60 ft best is the lowest 60 ft time.
// - Backup: for an ET record another clean run of the same car at the same event with ET ≤ record × (1 + pct/100); for a speed record one with
//   speed ≥ record × (1 − pct/100). Without an eventId runs are never at "the same event", so no record is backed up.
// - Records are kept per strip and class ("" = no class); a record that is not backed up is returned as pending (the screens can show "needs backup").
const DragRecordsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  interface RunRow {
    id: string;
    carId?: string;
    driverId?: string;
    classId?: string;
    stripId?: string;
    eventId?: string;
    et: number | null;
    /** real mm per second */
    speedMmps?: number | null;
    rt?: number | null;
    s60?: number | null;
    fouls?: string[];
    at?: number;
  }
  type Kind = 'et' | 'speed' | 'rt' | 's60';
  const clean = (r: RunRow) => ok(r.et) && r.et > 0 && !(r.fouls && r.fouls.length);
  const valueOf = (r: RunRow, k: Kind): number | null => {
    const v = k === 'et' ? r.et : k === 'speed' ? r.speedMmps : k === 'rt' ? r.rt : r.s60;
    if (!ok(v)) return null;
    if (k === 'rt') return v >= 0 ? v : null;
    return v > 0 ? v : null;
  };
  const better = (k: Kind, a: number, b: number) => (k === 'speed' ? a > b : a < b);

  // the best of each kind among runs (only clean runs): { et: { value, runId }, speed, rt, s60 }
  function bests(runs: RunRow[]) {
    const out: Record<Kind, { value: number; runId: string } | null> = { et: null, speed: null, rt: null, s60: null };
    for (const r of runs) {
      if (!clean(r)) continue;
      for (const k of ['et', 'speed', 'rt', 's60'] as Kind[]) {
        const v = valueOf(r, k);
        if (v !== null && (!out[k] || better(k, v, out[k]!.value))) out[k] = { value: v, runId: r.id };
      }
    }
    return out;
  }
  // personal bests per car (and strip): { [carId|stripId]: bests }
  function personalBests(runs: RunRow[], by: (r: RunRow) => string = r => `${r.carId || ''}|${r.stripId || ''}`) {
    const groups: Record<string, RunRow[]> = {};
    for (const r of runs) (groups[by(r)] = groups[by(r)] || []).push(r);
    return Object.fromEntries(Object.entries(groups).map(([k, list]) => [k, bests(list)]));
  }

  // is a value backed up by another clean run of the same car at the same event, within pct %?
  function backedUp(run: RunRow, kind: 'et' | 'speed', runs: RunRow[], pct: number): RunRow | null {
    const v = valueOf(run, kind);
    if (v === null || !run.eventId) return null;
    const lim = kind === 'et' ? v * (1 + pct / 100) : v * (1 - pct / 100);
    return (
      runs.find(o => {
        if (o.id === run.id || !clean(o) || o.eventId !== run.eventId || (o.carId || '') !== (run.carId || '')) return false;
        const w = valueOf(o, kind);
        return w !== null && (kind === 'et' ? w <= lim : w >= lim);
      }) || null
    );
  }

  interface RecordEntry {
    value: number;
    runId: string;
    carId: string;
    driverId: string;
    backupRunId: string | null;
  }
  // the records per strip and class: { [stripId|classId]: { et, speed, pendingEt, pendingSpeed } }. A record is the best backed-up value; a better
  // value without a backup is pending.
  function records(runs: RunRow[], pct = 2) {
    const groups: Record<string, RunRow[]> = {};
    for (const r of runs)
      if (clean(r)) (groups[`${r.stripId || ''}|${r.classId || ''}`] = groups[`${r.stripId || ''}|${r.classId || ''}`] || []).push(r);
    const out: Record<
      string,
      { et: RecordEntry | null; speed: RecordEntry | null; pendingEt: RecordEntry | null; pendingSpeed: RecordEntry | null }
    > = {};
    for (const [key, list] of Object.entries(groups)) {
      const one = (kind: 'et' | 'speed') => {
        let rec: RecordEntry | null = null,
          pending: RecordEntry | null = null;
        for (const r of list) {
          const v = valueOf(r, kind);
          if (v === null) continue;
          const b = backedUp(r, kind, list, pct);
          const e: RecordEntry = { value: v, runId: r.id, carId: r.carId || '', driverId: r.driverId || '', backupRunId: b ? b.id : null };
          if (b) {
            if (!rec || better(kind, v, rec.value)) rec = e;
          } else if (!pending || better(kind, v, pending.value)) pending = e;
        }
        if (pending && rec && !better(kind, pending.value, rec.value)) pending = null;
        return { rec, pending };
      };
      const et = one('et'),
        sp = one('speed');
      out[key] = { et: et.rec, speed: sp.rec, pendingEt: et.pending, pendingSpeed: sp.pending };
    }
    return out;
  }

  // what a new run means: a personal best (per kind) and a record ('new': beats the record and is backed up now; 'pending': beats it, needs a backup)
  function check(run: RunRow, history: RunRow[], pct = 2) {
    const all = history.filter(r => r.id !== run.id);
    const mine = all.filter(r => (r.carId || '') === (run.carId || '') && (r.stripId || '') === (run.stripId || ''));
    const pb = bests(mine);
    const out: { pb: Record<Kind, boolean>; record: Record<'et' | 'speed', 'new' | 'pending' | null> } = {
      pb: { et: false, speed: false, rt: false, s60: false },
      record: { et: null, speed: null }
    };
    if (!clean(run)) return out;
    for (const k of ['et', 'speed', 'rt', 's60'] as Kind[]) {
      const v = valueOf(run, k);
      out.pb[k] = v !== null && (!pb[k] || better(k, v, pb[k]!.value));
    }
    const key = `${run.stripId || ''}|${run.classId || ''}`;
    const cur = records(all, pct)[key];
    for (const k of ['et', 'speed'] as const) {
      const v = valueOf(run, k),
        rec = cur ? cur[k] : null;
      if (v === null || (rec && !better(k, v, rec.value))) continue;
      out.record[k] = backedUp(run, k, all.concat(run), pct) ? 'new' : 'pending';
    }
    return out;
  }

  // a judged lane as a run row (verdict.perLane[lane] + who and where)
  function fromVerdict(
    v: Drag.LaneVerdict,
    o: { id: string; carId?: string; driverId?: string; classId?: string; stripId?: string; eventId?: string; at?: number }
  ): RunRow {
    return {
      ...o,
      et: v.et,
      speedMmps: v.speed ? v.speed.mmps : null,
      rt: v.rt,
      s60: ok(v.splits.s60) ? v.splits.s60 : null,
      fouls: [...v.fouls]
    };
  }

  const api = { bests, personalBests, backedUp, records, check, fromVerdict };
  root.DragRecords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragRecords: typeof DragRecordsLib;
