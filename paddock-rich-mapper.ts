'use strict';
// Converts saved evidence only. It has no transport, database or approval API.
// Public deliveries stay timing-v1 until joint history-v1 qualification.
const crypto = require('node:crypto');
const { shape } = require('./paddock-rich-read'),
  schema = require('./paddock-rich-schema');
const fail = (message: string) => {
  throw Object.assign(Error(message), { code: 'RICH_MAPPING_REQUIRED' });
};
const num = (v?: number) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown, n = 200) => (typeof v === 'string' ? [...v].slice(0, n).join('') : '');
const identity = (v?: string) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v);
const stable = (kind: string, v: string | (string | number)[] | string[]) =>
  kind + '-' + crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 48);
const nullableId = (v?: string) => (identity(v) ? v : null);
const date = (v?: string | number | null) => {
  const ms = typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? Date.parse(v) : NaN;
  const d = new Date(ms);
  return Number.isFinite(d.getTime()) && d.getUTCFullYear() >= 0 && d.getUTCFullYear() <= 9999 ? d.toISOString() : null;
};
const flag = (
  v: any // any: a saved value of any kind, checked here (Number.isInteger does not narrow it)
) => (typeof v === 'boolean' ? v : Number.isInteger(v) && v >= 0 ? v > 0 : null);
const status = (
  r: any // any: a saved standing or heat row, its fields checked here
) => (r.dq ? 'disqualified' : r.retired ? 'dnf' : num(r.laps) === null ? 'unknown' : r.laps > 0 ? 'finished' : 'dns');
function effects(
  r: any // any: a saved standing or heat row, its fields checked here
) {
  const out: { kind: string; amount: number; reason: string }[] = [],
    add = (kind: string, value: number | null | undefined, reason: string) => {
      if (value == null || value === 0) return;
      if (num(value) === null) fail('A saved adjustment is not a finite number.');
      out.push({ kind, amount: value, reason: reason + '. Already included in classification; not measured laps or distance.' });
    };
  add('time', r.adjMs, 'Race Director time adjustment');
  add('time', r.penalty == null ? null : r.penalty - (r.pluginTimeMs ?? 0), 'Race-system time penalty');
  add('time', r.pluginTimeMs, 'Plugin time adjustment');
  add('laps', r.adjLaps, 'Race Director lap adjustment');
  add('laps', r.swapLost ? -r.swapLost : null, 'Driver-change deduction');
  if (num(r.points) !== null) {
    add('points', r.adjPoints, 'Race Director points adjustment');
    add('points', r.pluginPoints, 'Plugin points adjustment');
  }
  return out;
}
// Counted is a NUMBER in Timing, not an array of heat IDs. Recover its members
// only from explicit participant indices, complete heat rows and saved drops.
function context(
  s: any, // any: a saved session with its Paddock journal (engine.ts paddockJournal), read with checks
  participants: Map<string, any>, // any: a participant of the history-v1 bundle, built here and changed in place (its laps' times are numbers when measured, null in historical evidence)
  heatIds: Map<string, string>,
  warnings: Set<string>
) {
  const teams = new Map<string, { id: string; name: string }>(),
    classes = new Map<string, { id: string; name: string }>(),
    classification: SF.RichAward[] = [];
  const byIndex = new Map<number, any>(); // any: a participant of the history-v1 bundle, built here and changed in place (its laps' times are numbers when measured, null in historical evidence)
  for (const r of s.standings || []) {
    const p = participants.get(r.carId);
    if (!p) continue;
    if (Number.isInteger(r.participant)) {
      if (byIndex.has(r.participant) && byIndex.get(r.participant) !== p) fail('Ambiguous saved heat participant.');
      byIndex.set(r.participant, p);
    }
    if (identity(r.teamId)) {
      p.teamId = r.teamId;
      teams.set(r.teamId, { id: r.teamId, name: text(r.teamName) || r.teamId });
    }
  }
  const unit = (
    r: any, // any: a saved standing or heat row, its fields checked here
    scope: string
  ) => {
    if (['practice', 'qualifying'].includes(s.sessionType)) return 'ms';
    let basis = s.resultBy;
    if (scope === 'class') {
      if (s.classResultBy) basis = s.classResultBy;
      else if (s.multiclass?.pointsMode === 'class') {
        // Class-only heats can rank overall by laps but classes by points.
        // A saved non-leader gap names its unit; a leader gap does not.
        const known = ({ time: 'ms', points: 'points', laps: 'laps', distance: 'm' } as Record<string, string>)[r.classGap?.kind];
        if (known) return known;
        if (num(r.score) !== null) warnings.add('An older class score has no unambiguous saved scoring unit.');
        return null;
      }
    }
    return basis === 'time' ? 'ms' : basis === 'points' ? 'points' : r.measure === 'distance' ? 'm' : basis === 'laps' ? 'laps' : null;
  };
  const award = (
    r: any, // any: a saved standing or heat row, its fields checked here
    p: any, // any: a participant of the history-v1 bundle, built here and changed in place (its laps' times are numbers when measured, null in historical evidence)
    scope = 'overall',
    scopeId: string | null = null,
    classId: string | null = null
  ): SF.RichAward => {
    const state = status(r),
      u = unit(r, scope),
      score = ['practice', 'qualifying'].includes(s.sessionType) ? num(r.best) : num(r.score);
    const dropped = Array.isArray(r.dropped) ? r.dropped.map((n: number) => heatIds.get(String(n))).filter(Boolean) : [];
    const driven = (s.heatResults || []).filter(
      (h: SF.HeatResult) =>
        !h.final && h.rows?.some((x: SF.HeatResultRow) => Number.isInteger(x.participant) && byIndex.get(x.participant) === p)
    );
    const eligible = driven
      .filter((h: SF.HeatResult) => !r.dropped?.includes(h.heat))
      .map((h: SF.HeatResult) => heatIds.get(String(h.heat)))
      .filter(Boolean);
    const counted = Number.isInteger(r.counted) && eligible.length === r.counted ? eligible : [];
    const gap = r.classGap,
      gu = ({ time: 'ms', laps: 'laps', points: 'points', distance: 'm' } as Record<string, string>)[gap?.kind];
    const elapsed =
      scope === 'overall' || scope === 'class' ? num(s.paddockJournal?.classifiedTimes?.[r.carId]) : num(r.spentPen ?? r.total);
    let effectRow = r;
    if (scope === 'overall' || scope === 'class') {
      const entries = (s.paddockJournal?.heats || []).flatMap((h: any) => (h.entries || []).filter((e: any) => e.carId === r.carId)); // any: saved journal data, checked here; any: the same
      if (
        entries.length &&
        entries.every((e: any) => num(e.resultEffects?.penaltyMs) !== null && num(e.resultEffects?.pluginMs) !== null) // any: saved journal data (engine.ts paddockJournal), checked here
      ) {
        const penalty = entries.reduce((n: number, e: any) => n + e.resultEffects.penaltyMs, 0), // any: saved journal data (engine.ts paddockJournal), checked here
          plugin = entries.reduce((n: number, e: any) => n + e.resultEffects.pluginMs, 0); // any: saved journal data (engine.ts paddockJournal), checked here
        effectRow = { ...r, penalty: r.penalty ?? penalty + plugin, pluginTimeMs: r.pluginTimeMs ?? plugin };
      }
    }
    const out = {
      participantId: p.id,
      scope,
      scopeId,
      classId,
      position: state === 'finished' && Number.isInteger(r.pos) && r.pos > 0 ? r.pos : null,
      status: state,
      laps: num(r.laps),
      elapsedMs: elapsed,
      points: num(r.points),
      score: score !== null && u ? score : null,
      scoreUnit: score !== null && u ? u : null,
      gap: gu && num(gap.value) !== null ? { value: gap.value, unit: gu } : null,
      countedHeatIds: counted,
      droppedHeatIds: dropped,
      incomplete: flag(r.incomplete),
      estimated: flag(r.estimated),
      effects: effects(effectRow)
    };
    classification.push(out);
    return out;
  };
  for (const r of s.standings || []) {
    const p = participants.get(r.carId);
    if (p) award(r, p);
  }
  for (const r of s.classStandings || []) {
    const p = participants.get(r.carId);
    if (!p) continue;
    if (!identity(r.raceClass)) fail('A class result is missing its saved class identity.');
    classes.set(r.raceClass, { id: r.raceClass, name: text(r.className) || r.raceClass });
    // Overall points copied into a class row are NOT class awards.
    award({ ...r, pos: r.classPos, points: r.classPoints ?? null }, p, 'class', r.raceClass, r.raceClass);
  }
  for (const h of s.heatResults || []) {
    const hid = heatIds.get(String(h.heat));
    if (!hid) {
      warnings.add('Some heat classifications have no captured heat identity.');
      continue;
    }
    for (const r of h.rows || []) {
      const p = identity(r.carId) ? participants.get(r.carId) : byIndex.get(r.participant);
      if (!p) {
        warnings.add('Some older heat rows lack a saved participant-to-car mapping.');
        continue;
      }
      award(r, p, h.final ? 'final' : 'heat', h.final ? stable('final', [h.heat, h.final]) : hid);
    }
  }
  if (s.champ) warnings.add('Championship membership is retained locally; it is not a saved championship award.');
  if (s.virtualRivals?.length) warnings.add('Virtual replay summaries remain local; they are not physical lap measurements.');
  const changes = [
    ...(s.systemChanges || []),
    ...(s.heatResults || []).flatMap(
      (
        h: any // any: a saved heat result (its systemChanges are not in SF.HeatResult)
      ) => h.systemChanges || []
    )
  ].map(c => ({
    system: text(c.system, 100),
    enabled: c.enabled,
    atMs: null
  }));
  // Engine event time is not a wall-clock offset (pauses and heats differ).
  if (changes.length) warnings.add('System changes are retained; their engine-clock timestamps are not converted to wall time.');
  return {
    savedAt: date(s.date),
    endedBy: typeof s.endedBy === 'string' ? text(s.endedBy) : null,
    resumed: Number.isInteger(s.resumed) ? s.resumed : null,
    weather: typeof s.weatherNote === 'string' ? text(s.weatherNote, 2000) : null,
    teams: [...teams.values()],
    classes: [...classes.values()],
    classification,
    systemChanges: changes,
    scoringSnapshot: null,
    notes: text(
      'Saved reviewed classification. Adjustments are explanatory and must not be applied again. Unknown values stay unknown. ' +
        [...warnings].join(' '),
      4000
    )
  };
}
function validate(
  bundle: any, // any: the history-v1 bundle (made by measured(), or historical evidence), checked by shape() and here
  { checkBytes = true } = {}
) {
  const { race: r, context: c } = bundle;
  const body = { ...bundle, race: { ...r, participants: r.participants.map(({ laps, ...p }: any) => p) } }; // any: a participant of the history-v1 bundle, built here and changed in place (its laps' times are numbers when measured, null in historical evidence)
  shape(body, schema.body);
  const unique = (xs: unknown[]) => {
    if (new Set<unknown>(xs).size !== xs.length) fail('Duplicate rich-history identity.');
  };
  unique(r.participants.map((p: { id: string }) => p.id));
  unique(r.participants.filter((p: { carId?: string | null }) => p.carId).map((p: { carId: string }) => p.carId));
  unique(r.heats.map((h: { id: string }) => h.id));
  unique(
    c.classification.map((a: { participantId: string; scope: string; scopeId: string | null; classId: string | null }) =>
      JSON.stringify([a.participantId, a.scope, a.scopeId, a.classId])
    )
  );
  unique(r.track.lanes.map((l: { lane: number }) => l.lane));
  const duration = r.startedAt === null ? null : Date.parse(r.endedAt) - Date.parse(r.startedAt),
    all = [];
  if (duration !== null && (duration < 0 || duration > 604800000)) fail('Captured session duration is invalid.');
  for (const h of r.heats)
    if (h.startedAtMs !== null && h.endedAtMs !== null && (h.startedAtMs > h.endedAtMs || (duration !== null && h.endedAtMs > duration)))
      fail('Invalid heat interval.');
  for (const a of c.classification) {
    if (
      !r.participants.some((p: { id: string }) => p.id === a.participantId) ||
      (a.classId !== null && !c.classes.some((k: { id: string }) => k.id === a.classId)) ||
      (a.scope === 'class' && a.classId !== a.scopeId) ||
      (a.scope === 'overall' && (a.scopeId !== null || a.classId !== null)) ||
      (a.scope === 'heat' && !r.heats.some((h: { id: string }) => h.id === a.scopeId)) ||
      (['final', 'championship-award'].includes(a.scope) && a.scopeId === null) ||
      (a.score === null) !== (a.scoreUnit === null) ||
      (a.position === 1 && a.status !== 'finished')
    )
      fail('Invalid saved classification reference.');
    unique(a.countedHeatIds.concat(a.droppedHeatIds));
    if (a.countedHeatIds.concat(a.droppedHeatIds).some((id: string) => !r.heats.some((h: { id: string }) => h.id === id)))
      fail('Invalid counted/dropped heat reference.');
  }
  for (const p of r.participants) {
    unique(p.stints.map((s: { id: string }) => s.id));
    unique(p.drivers.map((d: { id: string }) => d.id));
    let prior = null,
      stintEnd = null;
    if (p.teamId !== null && !c.teams.some((t: { id: string }) => t.id === p.teamId)) fail('Unknown saved team.');
    for (const st of p.stints) {
      const h = r.heats.find((h: { id: string }) => h.id === st.heatId);
      if (
        !h ||
        !p.drivers.some((d: { id: string }) => d.id === st.driverId) ||
        !r.track.lanes.some((l: { lane: number }) => l.lane === st.lane)
      )
        fail('Invalid driver stint reference.');
      if (
        st.startedAtMs !== null &&
        st.endedAtMs !== null &&
        (st.startedAtMs > st.endedAtMs ||
          (h.startedAtMs !== null && st.startedAtMs < h.startedAtMs) ||
          (h.endedAtMs !== null && st.endedAtMs > h.endedAtMs) ||
          (stintEnd !== null && st.startedAtMs < stintEnd))
      )
        fail('Overlapping or invalid driver stint.');
      stintEnd = st.endedAtMs;
    }
    unique(
      p.laps
        .filter((l: { heatId?: string | null }) => l.heatId !== null)
        .map((l: { heatId: string; number: number }) => JSON.stringify([l.heatId, l.number]))
    );
    for (const l of p.laps) {
      shape(l, schema.lap);
      all.push(l.id);
      const st = p.stints.find((s: { id: string }) => s.id === l.stintId),
        h = r.heats.find((h: { id: string }) => h.id === l.heatId);
      if (
        (l.personalRecordEligible === true || l.trackRecordEligible === true) &&
        (p.kind !== 'physical' || l.valid !== true || l.pit !== false || l.durationMs === null || l.flags.length)
      )
        fail('Ineligible lap marked as a record.');
      if (
        bundle.provenance.kind === 'measured' &&
        (!st ||
          !h ||
          st.driverId !== l.driverId ||
          st.lane !== l.lane ||
          st.heatId !== l.heatId ||
          l.endedAtMs < st.startedAtMs ||
          l.endedAtMs > st.endedAtMs ||
          l.endedAtMs - l.durationMs < h.startedAtMs ||
          l.endedAtMs > h.endedAtMs ||
          l.endedAtMs > duration! ||
          (prior !== null && l.endedAtMs - l.durationMs < prior))
      )
        fail('Captured laps or driver boundaries overlap or are incomplete.');
      if (l.endedAtMs !== null) prior = l.endedAtMs;
    }
  }
  unique(all);
  if (all.length > 50000 || (checkBytes && Buffer.byteLength(JSON.stringify(bundle)) > 8 * 1024 * 1024))
    fail('Rich history exceeds the current 50,000-lap / 8 MiB limits.');
  return bundle;
}
function measured(
  session: any, // any: a saved session with its Paddock journal (engine.ts paddockJournal), read with checks
  rows: SF.Lap[],
  databaseId: string
) {
  const s = structuredClone(session),
    j = s.paddockJournal;
  if (!identity(s.id) || !identity(databaseId) || s.sessionType === 'tokens') fail('Unsupported saved session identity or type.');
  if (!j?.heats?.length || !Array.isArray(j.lanes)) fail('Original captured timing is required.');
  const heats = j.heats.slice().sort((a: any, b: any) => a.startedAt - b.startedAt); // any: saved journal data (engine.ts paddockJournal), checked here; any: the same
  if (
    heats.some(
      (
        h: any // any: saved journal data (engine.ts paddockJournal), checked here
      ) => num(h.startedAt) === null || num(h.endedAt) === null || h.endedAt < h.startedAt
    )
  )
    fail('Original heat boundaries are missing.');
  const began = Math.min(...heats.map((h: { startedAt: number }) => h.startedAt)),
    offset = (v: number) => v - began;
  const heatIds = new Map<string, string>(heats.map((h: { id: unknown }) => [String(h.id), stable('heat', String(h.id))])),
    participants = new Map<string, any>(), // any: a participant of the history-v1 bundle, built here and changed in place (its laps' times are numbers when measured, null in historical evidence)
    warnings = new Set<string>(),
    hardwareTimed = new WeakSet(); // (the laps whose time the timing hardware measured itself)
  const saved = new Map<string, SF.Lap>(),
    matched = new Set<SF.Lap>();
  for (const r of rows) {
    if (r.sessionId && r.sessionId !== s.id) fail('Saved lap belongs to another session.');
    const key = JSON.stringify([r.carId, r.lane, r.lapNumber, String(r.heat ?? '')]);
    if (saved.has(key)) fail('Ambiguous saved lap evidence.');
    saved.set(key, r);
  }
  const track = {
    id: nullableId(s.trackId),
    name: text(s.trackName) || 'Unknown track',
    lanes: j.lanes.map((v: number, i: number) => ({ lane: i + 1, lengthM: num(v) !== null && v > 0 ? v : null }))
  };
  for (const h of heats)
    for (const e of h.entries || []) {
      if (!identity(e.carId)) fail('A measured participant needs its original Timing car identity.');
      let p = participants.get(e.carId);
      if (!p) {
        const cap = j.captures?.[e.carId];
        if (cap?.configuration && (cap.configuration.databaseId !== databaseId || cap.configuration.kind !== 'current'))
          fail('Captured configuration does not belong to this collection.');
        p = {
          id: stable('car', e.carId),
          kind: 'physical',
          carId: cap?.configuration?.carId || null,
          configuration: cap?.configuration || null,
          displayName: text(cap?.name || e.driverName) || 'Guest',
          teamId: null,
          drivers: [],
          stints: [],
          laps: []
        };
        participants.set(e.carId, p);
      }
      const hid = heatIds.get(String(h.id)),
        changes = [{ at: h.startedAt, driverId: e.driverId, driverName: e.driverName }, ...(e.changes || [])];
      for (let n = 0; n < changes.length; n++) {
        const c = changes[n],
          end = changes[n + 1]?.at ?? h.endedAt;
        if (!identity(c.driverId) || num(c.at) === null || c.at < h.startedAt || end < c.at || end > h.endedAt)
          fail('Original driver boundaries are invalid.');
        if (!p.drivers.some((d: { id: string }) => d.id === c.driverId))
          p.drivers.push({ id: c.driverId, name: text(c.driverName) || 'Guest' });
        p.stints.push({
          id: stable('stint', [e.carId, h.id, n]),
          heatId: hid,
          driverId: c.driverId,
          lane: e.lane,
          startedAtMs: offset(c.at),
          endedAtMs: offset(end)
        });
      }
      for (const l of e.laps || []) {
        if (l.removed) continue;
        if (num(l.at) === null || num(l.time) === null || l.time <= 0 || typeof l.valid !== 'boolean' || typeof l.pit !== 'boolean')
          fail('A lap lacks original measured timing or validity.');
        const end = offset(l.at),
          st = p.stints.find(
            (st: { heatId?: string; driverId: string; startedAtMs: number; endedAtMs: number }) =>
              st.heatId === hid && st.driverId === l.driverId && end >= st.startedAtMs && end <= st.endedAtMs
          );
        if (!st) fail('A lap lacks its captured driver boundary.');
        const key = JSON.stringify([e.carId, e.lane, l.number, String(h.id)]),
          r = saved.get(key) || (heats.length === 1 ? saved.get(JSON.stringify([e.carId, e.lane, l.number, ''])) : null);
        if (r) {
          if (r.virtual === true || r.virtualRival === true || num(r.time) !== l.time || (r.driverId && r.driverId !== l.driverId))
            fail('Saved lap contradicts the original measured journal.');
          matched.add(r);
        }
        const flags = ['invalid', 'tooSlow', 'late', 'redFlag'].filter(k => r?.[k] === true),
          valid = l.valid && r?.valid !== false && !flags.length,
          eligible = valid && !l.pit;
        p.laps.push({
          id: stable('lap', identity(r?.id) ? ['saved', r!.id] : [e.carId, String(h.id), l.number]),
          originLapId: nullableId(r?.id),
          stintId: st.id,
          heatId: hid,
          driverId: st.driverId,
          lane: e.lane,
          number: l.number,
          durationMs: l.time,
          endedAtMs: end,
          valid,
          pit: l.pit,
          personalRecordEligible: r ? eligible && !r.noPersonalBest : null,
          trackRecordEligible: r ? eligible && !r.noTrackRecord : null,
          countsForDistance: true,
          distanceM: track.lanes[e.lane - 1]?.lengthM ?? null,
          flags,
          reason: l.pit ? 'Pit lap' : !valid ? 'Excluded by race rules' : ''
        });
        if (l.measured === true) hardwareTimed.add(p.laps[p.laps.length - 1]);
      }
    }
  if (rows.some((r: SF.Lap) => !matched.has(r)))
    fail('Some saved laps have no captured measured crossing. Keep them as historical evidence.');
  const c = context(s, participants, heatIds, warnings),
    ps = [...participants.values()];
  if (!ps.length) fail('No measured participants.');
  // Crossing times are clock values of about 1.8e12 ms while lap times are measured and rounded on their own, so "end - lap time"
  // can land a few nanoseconds before the previous crossing. Such an end moves forward by the smallest step (never by 1 ms or more:
  // that is a real contradiction and stays refused), and the driver and heat boundaries follow it.
  const bounds = new Map<string | undefined, { start: number; end: number }>(
      heats.map((h: { id: unknown; startedAt: number; endedAt: number }) => [
        heatIds.get(String(h.id)),
        { start: offset(h.startedAt), end: offset(h.endedAt) }
      ])
    ),
    up = (x: number) => x + Math.max(Math.abs(x) * Number.EPSILON, Number.MIN_VALUE);
  // (2.3.1) A lap time measured by the timing hardware itself (DS) and the moment Timing received that crossing come from two clocks: the serial
  // line delivers a crossing a few to some tens of milliseconds late, unevenly, so a measured lap is often a little longer than the gap between two
  // arrivals. And laps driven while Timing was paused (DS "keep those laps") all arrive at the moment of resuming. The measured lap times are what
  // counts (records, averages): the end moment moves forward as far as needed to fit them, the driver and heat boundaries follow, and the race says so.
  // Only for those laps (measured: true in the journal); a lap timed by Timing's own clock keeps the strict rule. A mismatch of more than 15 minutes is no
  // clock difference: it stays refused.
  const SHIFT_MAX = 15 * 60e3;
  // (2.4.0) A journal from before 2.3.1 does not say which laps the hardware measured (it has no "marks"): a DS race of then was refused for
  // good. A lap timed by Timing's own clock never overlaps (its time is the gap between two crossings), so for those journals every lap may
  // move as a hardware-timed lap does, and the race says so. Journals since 2.4.0 have marks: 1 and keep the strict rule.
  const unmarked = j.marks !== 1;
  let shifted = false;
  for (const p of ps) {
    let prior = null;
    for (const l of p.laps) {
      const h = bounds.get(l.heatId)!,
        floor = Math.max(prior ?? -Infinity, h.start),
        gap = floor - (l.endedAtMs - l.durationMs);
      if (gap > 0 && (gap < 1 || ((hardwareTimed.has(l) || unmarked) && gap <= SHIFT_MAX))) {
        if (gap >= 1) shifted = true;
        let e = Math.max(l.endedAtMs, floor + l.durationMs);
        while (e - l.durationMs < floor) e = up(e);
        l.endedAtMs = e;
      }
      const st = p.stints.find((x: { id: string }) => x.id === l.stintId);
      if (st && l.endedAtMs > st.endedAtMs) st.endedAtMs = l.endedAtMs;
      if (l.endedAtMs > h.end) h.end = l.endedAtMs;
      prior = l.endedAtMs;
    }
    for (let i = 1; i < p.stints.length; i++)
      if (p.stints[i].heatId === p.stints[i - 1].heatId && p.stints[i].startedAtMs < p.stints[i - 1].endedAtMs)
        p.stints[i].startedAtMs = p.stints[i - 1].endedAtMs;
  }
  if (shifted) {
    const note =
      'Some crossing moments were moved forward to fit the lap times measured by the timing hardware (its clock and the serial line differ slightly).';
    warnings.add(note);
    c.notes = text(c.notes + ' ' + note, 4000); // (the notes that travel with the race: they were written before this)
  }
  // The session times are whole milliseconds: the start rounds down, so the end rounds up and the session always covers its last crossing.
  const last = Math.max(...[...bounds.values()].map(b => b.end)),
    startIso = new Date(Math.floor(began)).toISOString(),
    endIso = new Date(Math.floor(began) + Math.ceil(last + began - Math.floor(began))).toISOString();
  const missing = [];
  if (ps.some(p => !p.configuration)) missing.push('configuration');
  if (
    ps.some(p =>
      p.laps.some(
        (l: { personalRecordEligible: boolean | null; trackRecordEligible: boolean | null }) =>
          l.personalRecordEligible === null || l.trackRecordEligible === null
      )
    )
  )
    missing.push('record-eligibility');
  if (track.lanes.some((l: { lengthM: number | null }) => l.lengthM === null)) missing.push('lane-lengths');
  if (!c.classification.length) missing.push('classification');
  return {
    bundle: validate({
      format: 'history-v1',
      provenance: {
        kind: 'measured',
        evidence: 'Original Timing crossing journal, captured configurations and saved reviewed classification.',
        missing
      },
      race: {
        name: text(s.setupName) || 'Race session',
        type: ['practice', 'qualifying', 'endurance'].includes(s.sessionType) ? s.sessionType : 'race',
        startedAt: startIso,
        endedAt: endIso,
        track,
        heats: heats.map((h: { id: unknown; name?: string }) => {
          const id = heatIds.get(String(h.id)),
            b = bounds.get(id)!;
          return { id, name: text(h.name) || 'Heat', startedAtMs: b.start, endedAtMs: b.end };
        }),
        participants: ps
      },
      context: c
    }),
    warnings: [...warnings],
    sourceSessionId: s.id
  };
}
// New explicit historical submissions only. Existing frozen requests are never
// rebuilt. Historical record eligibility stays false regardless of saved flags.
function historical(
  bundle: any, // any: the history-v1 bundle (made by measured(), or historical evidence), checked by shape() and here
  e: any, // any: the historical evidence of a session (paddock-historical-evidence.ts), its laps read with checks
  groups: Map<string, unknown>
) {
  const map = new Map<string, any>(), // any: a participant of the history-v1 bundle, built here and changed in place (its laps' times are numbers when measured, null in historical evidence)
    warnings = new Set<string>();
  for (const [key, p] of groups) {
    const [virtual, carId] = JSON.parse(key);
    if (!virtual && carId) map.set(carId, p);
  }
  const heatIds = new Map<string, string>();
  for (const l of e.laps)
    if (l.heat != null && l.heat !== '') {
      const key = String(l.heat);
      if (!heatIds.has(key)) heatIds.set(key, 'heat-' + heatIds.size);
    }
  bundle.context = context(e.session, map, heatIds, warnings);
  // Acceptance belongs to the receipt, not to immutable evidence. This same
  // context is displayed after acceptance and after direct local adoption.
  bundle.context.notes = text('Historical Timing evidence. ' + bundle.context.notes, 4000);
  if (bundle.context.classification.length)
    bundle.provenance.missing = bundle.provenance.missing.filter((k: string) => k !== 'classification');
  bundle.provenance.evidence =
    'Saved Timing session and lap records. Original evidence is retained; missing timing boundaries are not reconstructed.';
  return validate(bundle, { checkBytes: false });
}
module.exports = { measured, historical, validate };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
