'use strict';
// SlotForge Stage: the drag passes in storage, the same for both backends (db.ts and sqlite-working.ts). A pass is one lane of one run, kept in the
// entity `laps` (its id stays, as `tracks` stays for the strips) with kind 'pass' (renderer/drag/session.ts passRows). Old lap rows are read
// tolerantly: they are never passes.
// - saving: check() checks a session and its rows before anything is written; stored() is the session as it is kept (its event goes to the
//   entity dragevents, so the session keeps only the eventId; passCount is added for the history list); eventRecord() is the event as it is
//   upserted (the session's id added to its sessionIds), withoutSession() the event when a session of it is removed.
// - reading: query()/matches()/newestFirst() for api.dragPasses. The records (the 2 % backup rule), the personal bests and the runs of a session are worked
//   out from those rows by the pages (renderer/drag/stats.ts).
// Pure: no store; every function takes plain rows.
const RESULTS = ['win', 'loss', 'single', 'bye', 'rerun', 'none'];
const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const text = (v: unknown, max = 200) => typeof v === 'string' && v.length <= max;
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v); // any: a stored row, read by name
const isPass = (row: unknown): row is SF.DragPassRow => object(row) && row.kind === 'pass';

// A beam that flickers gives hundreds of events a second. A pass with too many of them is kept with fewer, never refused: everything from shortly before
// the tree and the last staging edges; a beam that kept switching during the run itself loses the middle of its events, the other beams none.
const MAX_BEAMS = 5000,
  STAGING_BEAMS = 1000,
  BEFORE_TREE_US = 2000000;
type BeamEvent = { role?: unknown; us?: unknown };
// at most `room` events, shared by the beams: the quiet beams first, whole; of a busy one its first and last events (first = false: only its last)
function thin(list: BeamEvent[], room: number, first: boolean) {
  const byRole = new Map<unknown, BeamEvent[]>();
  for (const e of list) {
    const g = byRole.get(e.role);
    if (g) g.push(e);
    else byRole.set(e.role, [e]);
  }
  const keep = new Set<BeamEvent>(),
    groups = [...byRole.values()].sort((a, b) => a.length - b.length);
  let left = room;
  groups.forEach((g, i) => {
    const share = Math.floor(left / (groups.length - i)),
      head = first ? Math.floor(share / 2) : 0,
      kept = g.length <= share ? g : [...g.slice(0, head), ...g.slice(g.length - (share - head))];
    kept.forEach(e => keep.add(e));
    left -= kept.length;
  });
  return list.filter(e => keep.has(e));
}
function trimmed<T>(row: T): T {
  if (!isPass(row)) return row;
  const { beams, treeStartUs } = row as SF.DragPassRow & { beams?: unknown; treeStartUs?: unknown };
  if (!Array.isArray(beams) || beams.length <= MAX_BEAMS || !beams.every(object)) return row;
  const from = ok(treeStartUs) ? treeStartUs - BEFORE_TREE_US : -Infinity,
    late = beams.filter(e => !(ok(e.us) && e.us < from)),
    early = beams.filter(e => ok(e.us) && e.us < from);
  const staging = thin(early, STAGING_BEAMS, false);
  return { ...row, beams: [...staging, ...thin(late, MAX_BEAMS - staging.length, true)] };
}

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
  if (row.beams !== undefined && (!Array.isArray(row.beams) || row.beams.length > MAX_BEAMS || row.beams.some((b: unknown) => !object(b))))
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
// A race whose results went to a file and were imported from it (its rescueKey) is saved from the race screen after all. found: the sessions made by those
// imports, with their rows. The same passes: the id of that session, so nothing is stored twice. Other passes (the race went on after the file was
// written): an error, because taking the imported session for the race would lose them.
function imported(found: { id: string; rows: unknown[] }[], rows: unknown[]) {
  if (!found.length) return null;
  const keys = (list: unknown[]) =>
    JSON.stringify(
      list
        .map(r => {
          const p = object(r) ? r : {};
          return JSON.stringify(
            [p.runId, p.lane, p.time, p.rtUs, p.etUs, p.result, !!p.rerun, !!p.invalid, p.fouls || []].map(v => v ?? null)
          );
        })
        .sort()
    );
  const want = keys(rows),
    same = found.find(f => keys(f.rows) === want);
  if (same) return same.id;
  throw Error(
    `This race is already in the Database, imported from a file, but with other passes (${found.map(f => f.rows.length).join(' and ')} there, ${rows.length} here). Delete that session in the Database, then save again.`
  );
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
  const ids = [
    ...(old && Array.isArray(old.sessionIds) ? old.sessionIds : []),
    ...(Array.isArray(ev.sessionIds) ? ev.sessionIds : []),
    sessionId
  ];
  // (what was filled in on the event page before the race stays: check-in, tech check, weight, the parcel of a proxy car)
  const was = new Map<unknown, Record<string, unknown>>(
    (old && Array.isArray(old.entries) ? old.entries : []).map((e: any) => [e && e.id, e])
  ); // any: a stored entry
  if (Array.isArray(ev.entries))
    ev.entries = ev.entries.map((e: any) =>
      e && was.has(e.id) ? { ...e, ...was.get(e.id), dialUs: e.dialUs ?? null, seed: e.seed ?? null } : e
    ); // any: an entry of the event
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

// a run corrected after it was saved (renderer/drag/correct.ts works out what follows): the fouls and the result of its passes, the event and the standings.
// The times are never part of it. Checked here once more, for both backends; throws with the reason. -> the rows as they are to be stored
const FIXABLE = ['fouls', 'invalid', 'reason', 'winner', 'result', 'movUs', 'holeshot', 'director'],
  EVENT_PARTS = ['qualifying', 'ladder', 'koth', 'match', 'results'];
function corrected(input: any, from: { session: unknown; event: unknown; rows: unknown[] }) {
  // any: untrusted IPC payload, checked field by field
  const bad = (why: string): never => {
    throw Error(`${why} Nothing was changed.`);
  };
  const { session, event, rows } = from;
  if (!object(input) || !object(session) || session.kind !== 'drag') return bad('Only a saved drag session can be corrected.');
  if (!object(event) || event.id !== session.eventId) return bad('The event of this session is gone.');
  if (!text(input.runId) || !input.runId || !text(input.text, 400) || !input.text) return bad('Invalid correction.');
  if (!Array.isArray(input.passes) || !input.passes.length || input.passes.length > 2) return bad('Invalid correction.');
  const seen = new Set<unknown>();
  const passes = input.passes.map((c: any, i: number) => {
    // any: as above
    const row = object(c) ? rows.find(r => object(r) && r.id === c.id) : null;
    if (!isPass(row) || row.runId !== input.runId || row.rerun || seen.has(row.id)) return bad('That run is not in the saved session.');
    if (!object(c.patch) || Object.keys(c.patch).some(k => !FIXABLE.includes(k))) return bad('Only fouls and results can be corrected.');
    seen.add(row.id);
    const next = trimmed({ ...row, ...JSON.parse(JSON.stringify(c.patch)) });
    checkPass(next, i);
    return next as SF.Lap;
  });
  const ids = (v: unknown) => (Array.isArray(v) && v.every(object) ? JSON.stringify(v.map(r => String(r.entryId)).sort()) : null);
  if (!ids(input.standings) || ids(input.standings) !== ids(session.standings))
    return bad('A correction keeps the same entries of the race.');
  if (!object(input.event) || Object.keys(input.event).some(k => !EVENT_PARTS.includes(k))) return bad('Invalid correction.');
  if (!ids(input.event.results) || ids(input.event.results) !== ids(event.results))
    return bad('A correction keeps the same entries of the race.');
  for (const k of ['qualifying', 'ladder', 'koth', 'match'])
    if (k in input.event && (!object(input.event[k]) || !object(event[k]))) return bad('Invalid correction.');
  const line = { at: new Date().toISOString(), runId: input.runId, text: input.text };
  return {
    passes,
    event: {
      ...event,
      ...JSON.parse(JSON.stringify(input.event)),
      corrections: [...(Array.isArray(event.corrections) ? event.corrections : []), line].slice(-200)
    } as SF.RecordBase,
    session: { ...session, standings: JSON.parse(JSON.stringify(input.standings)) } as SF.Session
  };
}

// ---- reading ----
const KEYS = ['carId', 'driverId', 'stripId', 'classId', 'eventId', 'sessionId'];
// api.dragPasses(query): { carId?, driverId?, stripId?, classId?, eventId?, sessionId?, limit? (default 200, at most 20000), all? (true: every pass,
// the limit does not count: the records and the all-time figures need the oldest pass too) }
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
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 20000) throw Error('Invalid pass query.');
  out.limit = value.all === true ? Infinity : limit;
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

// the passes of a query from rows already read (oldest first): newest first, at most the limit; the raw beam events only come along for one session
function answer(rows: SF.DragPassRow[], q: SF.DragPassQuery) {
  return rows
    .map((row, at) => ({ row, at, date: row.date }))
    .sort(newestFirst)
    .slice(0, q.limit)
    .map(({ row }) => {
      if (q.sessionId) return row;
      return withoutBeams(row);
    });
}
function withoutBeams(row: SF.DragPassRow) {
  const { beams: _beams, ...rest } = row as SF.DragPassRow & { beams?: unknown };
  return rest;
}
function jsonPasses(db: SF.JsonDatabaseHandle, value: unknown) {
  const q = query(value);
  return answer(
    db.data.laps.filter((l: unknown) => matches(l, q)),
    q
  );
}
// s: the SQLite working session (sqlite-working.ts); the lap index narrows by session, car, racer and strip, the rest is looked up in the row
function sqlitePasses(s: SF.SqliteWorkSession, value: unknown) {
  const q = query(value),
    where: string[] = [],
    args: string[] = [];
  for (const [k, column] of [
    ['sessionId', 'sessionId'],
    ['carId', 'carId'],
    ['driverId', 'driverId'],
    ['stripId', 'trackId']
  ] as const)
    if (q[k]) {
      where.push(`l.${column}=?`);
      args.push(q[k]);
    }
  return s.transaction(() => {
    const rows: SF.DragPassRow[] = [];
    for (const r of s
      .statement(
        `SELECT f.json FROM lap_index l CROSS JOIN records r ON r.entity='laps' AND r.id=l.id JOIN fields f ON f.entity='laps' AND f.id=l.id AND f.path='[]'${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY r.ordinal`
      )
      .iterate(...args)) {
      const row = JSON.parse(r.json);
      if (matches(row, q)) rows.push(q.sessionId ? row : withoutBeams(row));
    }
    return answer(rows, q);
  });
}

module.exports = {
  RESULTS,
  isPass,
  checkPass,
  check,
  trimmed,
  imported,
  stored,
  eventRecord,
  withoutSession,
  corrected,
  query,
  jsonPasses,
  sqlitePasses,
  matches,
  newestFirst
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own)
