'use strict';
// SlotForge Stage: the drag passes in storage, the same for both backends (db.ts and sqlite-working.ts). A pass is one lane of one run, kept in the
// entity `laps` (its id stays, as `tracks` stays for the strips) with kind 'pass' (renderer/drag/session.ts passRows). Old lap rows are read
// tolerantly: they are never passes.
// - saving: check() checks a session and its rows before anything is written; stored() is the session as it is kept (its event goes to the
//   entity dragevents, so the session keeps only the eventId; passCount is added for the history list); eventRecord() is the event as it is
//   upserted (the session's id added to its sessionIds), withoutSession() the event when a session of it is removed.
// - reading: query()/matches()/newestFirst() for api.dragPasses, records()/personalBests() for the Record Book (renderer/drag/records.ts, the
//   2 % backup rule), runs() for a session's detail (a time slip per run).
// Pure: no store; every function takes plain rows.
const DragRecords = require('./renderer/drag/records.js'),
  Order = require('./catalogue-read');

const RESULTS = ['win', 'loss', 'single', 'bye', 'rerun', 'none'];
/** the backup margin of the records (%): the default of a rule profile (renderer/drag/profile.ts backupPct) */
const BACKUP_PCT = 2;
const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown, max = 200) => typeof v === 'string' && v.length <= max;
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v); // any: a stored row, read by name
const isPass = (row: unknown): row is SF.DragPassRow => object(row) && row.kind === 'pass';

// one pass row as the race window sends it (a stored one has its id and sessionId too)
function checkPass(row: Record<string, any>, i: number) {
  // any: untrusted IPC payload, checked field by field
  const bad = (what: string) => {
    throw Error(`Invalid pass ${i + 1} (${what}). Nothing was saved.`);
  };
  if (!text(row.runId) || !row.runId) bad('run');
  for (const k of ['pairId', 'eventId', 'entryId', 'driverId', 'carId', 'ownerId', 'classId', 'trackId', 'laneId', 'phase', 'reason'])
    if (row[k] !== undefined && row[k] !== null && !text(row[k])) bad(k);
  if (row.lane !== 1 && row.lane !== 2) bad('lane');
  for (const k of ['dialUs', 'rtUs', 'etUs', 'speedMmps', 'movUs', 'treeStartUs', 'greenUs'])
    if (row[k] !== undefined && row[k] !== null && !ok(row[k])) bad(k);
  if (ok(row.etUs) && row.etUs <= 0) bad('etUs');
  if (!ok(row.time) || row.time < 0) bad('time');
  if (typeof row.invalid !== 'boolean') bad('invalid');
  if (!RESULTS.includes(row.result)) bad('result');
  if (!Array.isArray(row.fouls) || row.fouls.length > 20 || row.fouls.some((f: unknown) => !text(f, 40))) bad('fouls');
  if (row.splits !== undefined && row.splits !== null && (!object(row.splits) || Object.values(row.splits).some(v => v !== null && !ok(v))))
    bad('splits');
  if (row.beams !== undefined && (!Array.isArray(row.beams) || row.beams.length > 5000 || row.beams.some((b: unknown) => !object(b))))
    bad('beams');
  if (!text(row.date, 40) || !Number.isFinite(Date.parse(row.date))) bad('date');
}
// a session and its rows, before anything is written (throws with the reason; both backends call it inside their write)
function check(session: unknown, rows: unknown) {
  if (!object(session) || !Array.isArray(rows) || rows.length > 100000 || rows.some(r => !object(r)))
    throw Error('Invalid session/laps or experimental 100,000 lap command bound exceeded.');
  if (session.kind !== 'drag') return;
  if (!text(session.eventId) || !session.eventId) throw Error('A drag session needs its event. Nothing was saved.');
  if (session.event !== undefined && session.event !== null && (!object(session.event) || session.event.id !== session.eventId))
    throw Error('The event of the session does not match it. Nothing was saved.');
  rows.forEach((r, i) => {
    if (isPass(r)) checkPass(r, i);
  });
}
// the session as it is kept: a drag session without its event (kept as a dragevents record) and with the number of its passes
function stored(session: SF.NewSession, rows: unknown[]): SF.NewSession {
  if (session.kind !== 'drag') return { ...session };
  const { event: _event, ...rest } = session;
  return { ...rest, passCount: rows.filter(isPass).length };
}
// the event as it is upserted when a drag session is saved (null: nothing to upsert): the saved event with the session in its sessionIds,
// merged over the one that is kept (an event raced in more than one session keeps the ids of the others)
function eventRecord(session: SF.NewSession, sessionId: string, existing?: Record<string, unknown> | null) {
  if (session.kind !== 'drag' || !object(session.event) || !text(session.eventId) || !session.eventId) return null;
  const ev = JSON.parse(JSON.stringify(session.event)),
    old = object(existing) ? existing : null;
  const ids = [...(old && Array.isArray(old.sessionIds) ? old.sessionIds : []), ...(Array.isArray(ev.sessionIds) ? ev.sessionIds : []), sessionId];
  return {
    custom: {},
    ...(old || {}),
    ...ev,
    id: session.eventId,
    sessionIds: [...new Set<unknown>(ids)].filter(id => typeof id === 'string' && id)
  };
}
// the event when one of its sessions is removed (the other sessions and the event itself stay)
function withoutSession(event: Record<string, unknown>, sessionId: string) {
  return { ...event, sessionIds: (Array.isArray(event.sessionIds) ? event.sessionIds : []).filter(id => id !== sessionId) };
}

// ---- reading ----
const KEYS = ['carId', 'driverId', 'stripId', 'classId', 'eventId', 'sessionId'];
// api.dragPasses(query): { carId?, driverId?, stripId?, classId?, eventId?, sessionId?, limit? (default 200, at most 5000) }
function query(value: unknown) {
  if (value === undefined || value === null) value = {};
  if (!object(value)) throw Error('Invalid pass query.');
  const out: SF.DragPassQuery = { limit: 200 };
  for (const k of KEYS) {
    const v = value[k];
    if (v === undefined || v === null || v === '') continue;
    if (!text(v)) throw Error('Invalid pass query.');
    (out as unknown as Record<string, unknown>)[k] = v;
  }
  const limit = value.limit ?? 200;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) throw Error('Invalid pass query.');
  out.limit = limit;
  return out;
}
function matches(p: unknown, q: SF.DragPassQuery) {
  return (
    isPass(p) &&
    (!q.carId || p.carId === q.carId) &&
    (!q.driverId || p.driverId === q.driverId) &&
    (!q.stripId || p.trackId === q.stripId) &&
    (!q.classId || (p.classId || '') === q.classId) &&
    (!q.eventId || p.eventId === q.eventId) &&
    (!q.sessionId || p.sessionId === q.sessionId)
  );
}
// newest first: by the date of the pass, then the one saved later
const newestFirst = (a: { date?: unknown; at: number }, b: { date?: unknown; at: number }) => {
  const x = String(a.date || ''),
    y = String(b.date || '');
  return x < y ? 1 : x > y ? -1 : b.at - a.at;
};

// what a list shows of a pass (no beams, no conditions)
function compact(p: SF.DragPassRow) {
  return {
    id: p.id,
    sessionId: p.sessionId,
    runId: p.runId,
    eventId: p.eventId,
    phase: p.phase,
    round: p.round ?? null,
    carId: p.carId || '',
    driverId: p.driverId || '',
    classId: p.classId || '',
    trackId: p.trackId || '',
    lane: p.lane,
    etUs: ok(p.etUs) ? p.etUs : null,
    rtUs: ok(p.rtUs) ? p.rtUs : null,
    speedMmps: ok(p.speedMmps) ? p.speedMmps : null,
    s60: p.splits && ok(p.splits.s60) ? p.splits.s60 : null,
    result: p.result,
    fouls: Array.isArray(p.fouls) ? p.fouls.slice() : [],
    date: p.date || ''
  };
}
// a pass as renderer/drag/records.ts reads a run (a pass taken out of the records counts as fouled there)
function runRow(p: SF.DragPassRow, out: 'record' | 'personal' | null = null) {
  const fouls = Array.isArray(p.fouls) ? p.fouls.slice() : p.invalid ? ['invalid'] : [];
  if (out === 'record' && p.noTrackRecord) fouls.push('takenOut');
  if (out === 'personal' && p.noPersonalBest) fouls.push('takenOut');
  return {
    id: p.id,
    carId: p.carId || '',
    driverId: p.driverId || '',
    classId: p.classId || '',
    stripId: p.trackId || '',
    eventId: p.eventId || '',
    et: ok(p.etUs) ? p.etUs : null,
    speedMmps: ok(p.speedMmps) ? p.speedMmps : null,
    rt: ok(p.rtUs) ? p.rtUs : null,
    s60: p.splits && ok(p.splits.s60) ? p.splits.s60 : null,
    fouls
  };
}
function group<T>(list: T[], key: (x: T) => string) {
  const out = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    if (!out.has(k)) out.set(k, []);
    out.get(k)!.push(x);
  }
  return out;
}
type Entry = { value: number; runId: string; backupRunId?: string | null } | null;
const entryOf = (byId: Map<string, SF.DragPassRow>, e: Entry) => {
  if (!e) return null;
  const p = byId.get(e.runId),
    { id: _id, ...pass } = p ? compact(p) : { id: '' };
  return { value: e.value, passId: e.runId, backupPassId: e.backupRunId ?? null, ...pass };
};
const sortBy = (nameOf: (trackId: string) => string | undefined) => (a: { trackId: string; classId: string }, b: typeof a) =>
  Order.compare(Order.key(nameOf(a.trackId) || '(deleted)'), Order.key(nameOf(b.trackId) || '(deleted)')) ||
  (a.trackId < b.trackId ? -1 : a.trackId > b.trackId ? 1 : 0) ||
  (a.classId < b.classId ? -1 : a.classId > b.classId ? 1 : 0);
// the records per strip and class: [{ trackId, classId, passes, et, speed (backed up within pct %), pendingEt, pendingSpeed (better, not backed
// up yet), rt, s60 (the best clean ones, no backup) }], each { value, passId, backupPassId, the pass (compact) }; by the strip's name
function records(rows: unknown[], nameOf: (trackId: string) => string | undefined = () => '', pct = BACKUP_PCT) {
  const passes = rows.filter(isPass),
    byId = new Map<string, SF.DragPassRow>(passes.map(p => [p.id, p]));
  const out = [];
  for (const [, list] of group(
    passes.map(p => runRow(p, 'record')),
    r => JSON.stringify([r.stripId, r.classId])
  )) {
    const r = DragRecords.records(list, pct)[`${list[0].stripId}|${list[0].classId}`];
    if (!r) continue; // (no clean pass: no record)
    const b = DragRecords.bests(list);
    out.push({
      trackId: list[0].stripId,
      classId: list[0].classId,
      passes: list.length,
      et: entryOf(byId, r.et),
      speed: entryOf(byId, r.speed),
      pendingEt: entryOf(byId, r.pendingEt),
      pendingSpeed: entryOf(byId, r.pendingSpeed),
      rt: entryOf(byId, b.rt),
      s60: entryOf(byId, b.s60)
    });
  }
  return out.sort(sortBy(nameOf));
}
// the personal bests per car and strip: [{ carId, trackId, classId (of the best ET), driverId (of the best ET), passes, et, speed, rt, s60 }]
function personalBests(rows: unknown[], nameOf: (trackId: string) => string | undefined = () => '') {
  const passes = rows.filter(isPass).filter(p => p.carId),
    byId = new Map<string, SF.DragPassRow>(passes.map(p => [p.id, p]));
  const out = [];
  for (const [, list] of group(
    passes.map(p => runRow(p, 'personal')),
    r => JSON.stringify([r.carId, r.stripId])
  )) {
    const b = DragRecords.bests(list);
    if (!b.et && !b.speed && !b.rt && !b.s60) continue;
    const top = (b.et && byId.get(b.et.runId)) || null;
    out.push({
      carId: list[0].carId,
      trackId: list[0].stripId,
      classId: top ? top.classId || '' : '',
      driverId: top ? top.driverId || '' : '',
      passes: list.length,
      et: entryOf(byId, b.et),
      speed: entryOf(byId, b.speed),
      rt: entryOf(byId, b.rt),
      s60: entryOf(byId, b.s60)
    });
  }
  return out.sort((a, b) => sortBy(nameOf)(a, b) || (a.carId < b.carId ? -1 : a.carId > b.carId ? 1 : 0));
}
// the passes of a session grouped by run, in the order they were run: [{ runId, pairId, phase, round, session, date, rerun, director,
// passes (whole, left lane first: a time slip per run) }]
function runs(rows: unknown[]) {
  const out: {
    runId: string;
    pairId: unknown;
    phase: unknown;
    round: unknown;
    session: unknown;
    date: unknown;
    rerun: boolean;
    director: boolean;
    passes: SF.DragPassRow[];
  }[] = [];
  const byRun = new Map<string, (typeof out)[number]>();
  for (const p of rows.filter(isPass)) {
    const key = String(p.runId || p.id);
    let r = byRun.get(key);
    if (!r) {
      r = {
        runId: key,
        pairId: p.pairId ?? null,
        phase: p.phase ?? null,
        round: p.round ?? null,
        session: p.session ?? null,
        date: p.date || '',
        rerun: !!p.rerun,
        director: false,
        passes: []
      };
      byRun.set(key, r);
      out.push(r);
    }
    r.passes.push(p);
    if (p.director) r.director = true;
  }
  for (const r of out) r.passes.sort((a, b) => (Number(a.lane) || 0) - (Number(b.lane) || 0));
  return out;
}
// the refs a record list needs (history-read.ts refs reads trackId, carId, driverId and sessionId of each item)
function refRows(list: { trackId?: string; carId?: string; driverId?: string; [k: string]: unknown }[]) {
  const out: SF.LapFields[] = [];
  for (const r of list) {
    out.push({ time: 0, trackId: r.trackId, carId: r.carId, driverId: r.driverId });
    for (const k of ['et', 'speed', 'pendingEt', 'pendingSpeed', 'rt', 's60']) {
      const e = r[k] as { carId?: string; driverId?: string; sessionId?: string } | null | undefined;
      if (e) out.push({ time: 0, trackId: r.trackId, carId: e.carId, driverId: e.driverId, sessionId: e.sessionId });
    }
  }
  return out;
}
module.exports = {
  BACKUP_PCT,
  RESULTS,
  isPass,
  checkPass,
  check,
  stored,
  eventRecord,
  withoutSession,
  query,
  matches,
  newestFirst,
  compact,
  runRow,
  records,
  personalBests,
  runs,
  refRows
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own)
