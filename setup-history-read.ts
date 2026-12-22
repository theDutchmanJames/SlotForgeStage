'use strict';
// Read-only setup projections (the championship pages). Original order and the existing scoring
// functions remain authoritative; no derived scores are persisted.
const C = require('./catalogue-read'),
  H = require('./history-read');
const KINDS = ['champ-progress', 'champ-sessions'];
function options(
  kind: string,
  entity: string,
  value: any = {} // any: untrusted IPC payload (the request, checked here)
) {
  if (!KINDS.includes(kind) || entity !== 'sessions' || !value || typeof value !== 'object') throw Error('Invalid setup history request.');
  const ids = (key: string) => {
    const rows = value[key] ?? [];
    if (!Array.isArray(rows) || rows.length > 4096 || rows.some(id => typeof id !== 'string' || !id || id.length > 500))
      throw Error('Invalid setup history selection.');
    return [...new Set<string>(rows)].sort();
  };
  const champIds = ids('champIds'),
    sessionIds = ids('sessionIds'),
    id = value.id ?? '';
  if (typeof id !== 'string' || id.length > 500) throw Error('Invalid setup history selection.');
  const key = JSON.stringify([kind, id, champIds, sessionIds]),
    cursor = value.cursor ?? null;
  if (cursor && (!Number.isSafeInteger(cursor.ordinal) || cursor.ordinal < 0 || cursor.key !== key || typeof cursor.revision !== 'string'))
    throw Error('Invalid setup history cursor.');
  return { kind, id, champIds, sessionIds, key, cursor, limit: 100 };
}
function result(o: ReturnType<typeof options>, revision: string, rows: { ordinal: number; value: unknown }[]) {
  if (o.cursor && o.cursor.revision !== revision) throw C.stale();
  return {
    items: rows.slice(0, o.limit).map(r => r.value),
    revision,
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
  const ids = new Set<unknown>(o.champIds);
  for (const s of data.sessions) if (o.sessionIds.includes(s.id) && typeof s.champ?.id === 'string') ids.add(s.champ.id);
  for (let i = after + 1; i < data.sessions.length && rows.length <= o.limit; i++) {
    const s = data.sessions[i];
    if (!ids.has(s.champ?.id)) continue;
    rows.push({ ordinal: i, value: kind === 'champ-progress' ? H.pick(s, ['id', 'date', 'champ']) : H.sessionValue(s) });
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
    const ids = new Set<string>(o.champIds);
    for (const id of o.sessionIds) {
      const champ = R.read(store, 'sessions', id, ['champ', 'id']);
      if (typeof champ === 'string') ids.add(champ);
    }
    const rows = store
      .statement(
        "SELECT id,ordinal FROM history_sessions WHERE json_extract(summary,'$.champ.id') IN (SELECT value FROM json_each(?)) AND ordinal>? ORDER BY ordinal LIMIT ?"
      )
      .all(JSON.stringify([...ids]), after, o.limit + 1)
      .map((r: { id: string; ordinal: number }) => ({
        ordinal: r.ordinal,
        value: kind === 'champ-sessions' ? S.sessionValue(store, r.id) : S.selected(store, 'sessions', r.id, ['id', 'date', 'champ'])
      }));
    return result(o, revision, rows);
  });
}
module.exports = { KINDS, options, json, sqlite };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
