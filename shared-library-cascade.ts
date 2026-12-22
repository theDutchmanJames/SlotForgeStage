'use strict';
import type { WorkingStore } from './sqlite-working.ts';
function matches(s: any, entity: string, id: string) {
  // any: a stored race (its standings and the heats of its Paddock journal, read by field)
  const key = entity === 'drivers' ? 'driverId' : 'carId';
  return entity === 'tracks'
    ? s.trackId === id
    : (s.standings || []).some((x: SF.Standing) => x[key] === id) ||
        (s.paddockJournal?.heats || []).some((h: { entries?: { changes?: { driverId?: string }[]; [field: string]: unknown }[] }) =>
          (h.entries || []).some(e => e[key] === id || (entity === 'drivers' && (e.changes || []).some(c => c.driverId === id)))
        );
}
function json(data: any, entity: string, id: string) {
  // any: the data of the JSON database (read by table)
  if (!['tracks', 'drivers'].includes(entity)) throw Error('Unsupported shared cascade.');
  const key = entity === 'tracks' ? 'trackId' : 'driverId',
    ids = new Set<unknown>(data.laps.filter((l: SF.Lap) => l[key] === id).map((l: SF.Lap) => l.sessionId));
  for (const s of data.sessions) if (matches(s, entity, id)) ids.add(s.id);
  return [...ids];
}
function sql(s: WorkingStore, entity: string, id: unknown) {
  if (!['tracks', 'drivers'].includes(entity) || typeof id !== 'string') throw Error('Unsupported shared cascade.');
  const column = entity === 'tracks' ? 'trackId' : 'driverId',
    ids = new Set<unknown>(
      s
        .statement(`SELECT DISTINCT sessionId FROM lap_index WHERE ${column}=?`)
        .all(id)
        .map((r: { sessionId: string }) => r.sessionId)
    );
  for (const row of s.statement("SELECT id FROM records WHERE entity='sessions'").iterate()) {
    const value = s.get('sessions', row.id, true)!.value;
    if (matches(value, entity, id)) ids.add(row.id);
  }
  return [...ids];
}
module.exports = { json, sql };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
