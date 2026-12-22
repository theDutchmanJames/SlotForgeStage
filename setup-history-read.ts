'use strict';
// Read-only setup projections. Original order and the existing scoring/replay
// functions remain authoritative; no derived scores or recordings are persisted.
const C = require('./catalogue-read'),
  H = require('./history-read');
const KINDS = ['rival-sources', 'rival-laps', 'champ-progress', 'champ-sessions'];
const LAP = [
  'sessionId',
  'driverId',
  'virtualRival',
  'token',
  'heat',
  'lapNumber',
  'time',
  'pit',
  'invalid',
  'redFlag',
  'tooSlow',
  'noPersonalBest',
  'noTrackRecord',
  'lane'
];
const RIVAL = ['id', 'setupName', 'date', 'trackId', 'trackName'];
// JSON is already resident. Retain only eligible session IDs between metadata
// pages, tied to the same revision used to reject mixed snapshots.
const sourceIds = new WeakMap<SF.JsonDatabaseHandle, { revision: string; laps: SF.Lap[]; ids: Set<string | undefined> }>();
function jsonSources(db: SF.JsonDatabaseHandle, revision: string) {
  let cached = sourceIds.get(db);
  if (!cached || cached.revision !== revision || cached.laps !== db.data.laps) {
    const ids = new Set<string | undefined>();
    for (const l of db.data.laps) if (!l.virtualRival && !l.token) ids.add(l.sessionId);
    cached = { revision, laps: db.data.laps, ids };
    sourceIds.set(db, cached);
  }
  return cached.ids;
}
function options(
  kind: string,
  entity: string,
  value: any = {} // any: untrusted IPC payload (the request, checked here)
) {
  if (!KINDS.includes(kind) || entity !== (kind === 'rival-laps' ? 'laps' : 'sessions') || !value || typeof value !== 'object')
    throw Error('Invalid setup history request.');
  const ids = (key: string) => {
    const rows = value[key] ?? [];
    if (!Array.isArray(rows) || rows.length > 4096 || rows.some(id => typeof id !== 'string' || !id || id.length > 500))
      throw Error('Invalid setup history selection.');
    return [...new Set<string>(rows)].sort();
  };
  const champIds = ids('champIds'),
    sessionIds = ids('sessionIds'),
    id = value.id ?? '';
  if (typeof id !== 'string' || id.length > 500 || (kind === 'rival-laps' && !id)) throw Error('Invalid recording selection.');
  const key = JSON.stringify([kind, id, champIds, sessionIds]),
    cursor = value.cursor ?? null;
  if (cursor && (!Number.isSafeInteger(cursor.ordinal) || cursor.ordinal < 0 || cursor.key !== key || typeof cursor.revision !== 'string'))
    throw Error('Invalid setup history cursor.');
  return { kind, id, champIds, sessionIds, key, cursor, limit: kind === 'rival-laps' ? 500 : 100 };
}
function rivalSession(s: SF.Session | null | undefined) {
  if (!s) return null;
  const who = (row: SF.Standing | SF.HeatResultRow) => H.pick(row, ['driverId', 'driverName', 'carName']);
  return {
    ...H.pick(s, RIVAL),
    standings: (s.standings || []).map(who),
    heatResults: (s.heatResults || []).map((h: SF.HeatResult) => ({ heat: h.heat, rows: (h.rows || []).map(who) }))
  };
}
function result(o: ReturnType<typeof options>, revision: string, rows: { ordinal: number; value: unknown }[], extra: object = {}) {
  if (o.cursor && o.cursor.revision !== revision) throw C.stale();
  return {
    items: rows.slice(0, o.limit).map(r => r.value),
    revision,
    ...extra,
    next: rows.length > o.limit ? { key: o.key, revision, ordinal: rows[o.limit - 1].ordinal } : null
  };
}
function json(db: SF.JsonDatabaseHandle, kind: string, entity: string, value: unknown) {
  const o = options(kind, entity, value),
    revision = C.jsonRevision(db);
  if (o.cursor && o.cursor.revision !== revision) throw C.stale();
  const after = o.cursor?.ordinal ?? -1,
    rows: { ordinal: number; value: unknown }[] = [],
    data = db.data;
  if (kind === 'rival-laps') {
    const s = data.sessions.find((s: SF.Session) => s.id === o.id);
    if (s)
      for (let i = after + 1; i < data.laps.length && rows.length <= o.limit; i++) {
        const l = data.laps[i];
        if (l.sessionId === o.id) rows.push({ ordinal: i, value: H.pick(l, LAP) });
      }
    return result(
      o,
      revision,
      rows,
      o.cursor
        ? {}
        : {
            session: rivalSession(s),
            track: H.pick(
              data.tracks.find((t: SF.Track) => t.id === s?.trackId),
              H.TRACK
            )
          }
    );
  }
  const ids = new Set<unknown>(o.champIds);
  for (const s of data.sessions) if (o.sessionIds.includes(s.id) && typeof s.champ?.id === 'string') ids.add(s.champ.id);
  const sources = kind === 'rival-sources' ? jsonSources(db, revision) : null;
  for (let i = after + 1; i < data.sessions.length && rows.length <= o.limit; i++) {
    const s = data.sessions[i];
    if (sources ? !sources.has(s.id) : !ids.has(s.champ?.id)) continue;
    rows.push({
      ordinal: i,
      value:
        kind === 'rival-sources' ? H.pick(s, RIVAL) : kind === 'champ-progress' ? H.pick(s, ['id', 'date', 'champ']) : H.sessionValue(s)
    });
  }
  return result(o, revision, rows);
}
function sqlite(store: SF.SqliteWorkSession, kind: string, entity: string, value: unknown) {
  const o = options(kind, entity, value),
    S = require('./sqlite-history'),
    R = require('./sqlite-catalogue');
  return store.transaction(() => {
    const revision = R.revision(store);
    if (o.cursor && o.cursor.revision !== revision) throw C.stale();
    const after = o.cursor?.ordinal ?? -1;
    let rows,
      extra = {};
    if (kind === 'rival-laps') {
      const s = o.cursor ? { id: o.id } : S.selected(store, 'sessions', o.id, [...RIVAL, 'standings', 'heatResults']);
      // Keep the indexed session selection as the outer loop. Otherwise SQLite can
      // choose ordinal order first and scan unrelated laps to fill a final page.
      rows = s
        ? store
            .statement(
              "SELECT r.ordinal,f.json FROM lap_index l INDEXED BY lap_session CROSS JOIN records r ON r.entity='laps' AND r.id=l.id CROSS JOIN fields f ON f.entity='laps' AND f.id=l.id AND f.path='[]' WHERE l.sessionId=? AND r.ordinal>? ORDER BY r.ordinal LIMIT ?"
            )
            .all(o.id, after, o.limit + 1)
            .map((r: { ordinal: number; json: string }) => ({ ordinal: r.ordinal, value: H.pick(JSON.parse(r.json), LAP) }))
        : [];
      if (!o.cursor) extra = { session: rivalSession(s), track: S.selected(store, 'tracks', s?.trackId, H.TRACK) || {} };
    } else {
      const ids = new Set<string>(o.champIds);
      for (const id of o.sessionIds) {
        const champ = R.read(store, 'sessions', id, ['champ', 'id']);
        if (typeof champ === 'string') ids.add(champ);
      }
      if (kind === 'rival-sources') {
        // EXISTS stops at the first physical, non-token lap. The lap_session index
        // avoids reconstructing the full lap history just to offer recordings.
        rows = store
          .statement(
            `SELECT h.id,h.ordinal FROM history_sessions h WHERE h.ordinal>? AND EXISTS(SELECT 1 FROM lap_index l JOIN fields f ON f.entity='laps' AND f.id=l.id AND f.path='[]' WHERE l.sessionId=h.id AND COALESCE(json_extract(f.json,'$.virtualRival'),0) IN (0,'') AND COALESCE(json_extract(f.json,'$.token'),0) IN (0,'')) ORDER BY h.ordinal LIMIT ?`
          )
          .all(after, o.limit + 1);
      } else
        rows = store
          .statement(
            "SELECT id,ordinal FROM history_sessions WHERE json_extract(summary,'$.champ.id') IN (SELECT value FROM json_each(?)) AND ordinal>? ORDER BY ordinal LIMIT ?"
          )
          .all(JSON.stringify([...ids]), after, o.limit + 1);
      rows = rows.map((r: { id: string; ordinal: number }) => ({
        ordinal: r.ordinal,
        value:
          kind === 'champ-sessions'
            ? S.sessionValue(store, r.id)
            : S.selected(store, 'sessions', r.id, kind === 'rival-sources' ? RIVAL : ['id', 'date', 'champ'])
      }));
    }
    return result(o, revision, rows, extra);
  });
}
module.exports = { KINDS, LAP, RIVAL, options, rivalSession, json, sqlite };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
