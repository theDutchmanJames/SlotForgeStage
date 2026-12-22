'use strict';
import type { Database } from './db.ts';
// Layout editing needs choices, one framing sample and the selected track,
// never complete photo-heavy car/driver/track collections.
const C = require('./catalogue-read');
const KEYS = { layouts: ['name', 'note', 'ratioW', 'ratioH'], tracks: ['name'], teams: ['name'], imagesets: ['name', 'kind'] };
const PICTURES = { drivers: 'avatar', slotcars: 'picture', teams: 'picture' };
const TRACK_KEYS = ['name', 'lanes', 'length', 'laneLengths', 'laneModifier', 'targetLap', 'trackDesign'];
function read(
  source: any, // any: a store of the records (jsonSource below, or the SQLite one; fields read by name)
  kind: string,
  entity: string,
  value: any = {} // any: untrusted IPC payload (a cursor or a track id, checked here)
) {
  if (kind === 'media') {
    require('./media-set-read').check(entity);
    const { cursor = null } = value || {},
      revision = source.revision();
    if (
      cursor &&
      (cursor.entity !== entity ||
        cursor.kind !== 'media' ||
        typeof cursor.revision !== 'string' ||
        !Number.isSafeInteger(cursor.ordinal) ||
        cursor.ordinal < 0)
    )
      throw Error('Invalid media set cursor.');
    if (cursor && cursor.revision !== revision) throw C.stale();
    const rows = source.rows(entity, cursor?.ordinal ?? -1, 101);
    return {
      items: rows.slice(0, 100).map(({ id }: { id: string }) => source.mediaSummary(entity, id)),
      revision,
      next: rows.length > 100 ? { entity, kind: 'media', revision, ordinal: rows[99].ordinal } : null
    };
  }
  if (kind === 'page') {
    if (!Object.hasOwn(KEYS, entity)) throw Error('Unsupported editor choices.');
    const { cursor = null } = value || {},
      revision = source.revision();
    if (
      cursor &&
      (cursor.entity !== entity ||
        cursor.kind !== 'editor' ||
        typeof cursor.revision !== 'string' ||
        !Number.isSafeInteger(cursor.ordinal) ||
        cursor.ordinal < 0)
    )
      throw Error('Invalid editor cursor.');
    if (cursor && cursor.revision !== revision) throw C.stale();
    const rows = source.rows(entity, cursor?.ordinal ?? -1, 101),
      items = rows.slice(0, 100).map(({ id }: { id: string }) => {
        const item: Record<string, unknown> = { id };
        for (const key of (KEYS as Record<string, string[]>)[entity]) {
          const v = source.field(entity, id, key);
          if (v !== undefined) item[key] = v;
        }
        if (entity === 'layouts') item.widgetCount = source.count(entity, id, 'widgets');
        if (entity === 'tracks') item.hasTrackDesign = source.has(entity, id, 'trackDesign');
        return item;
      });
    return { items, revision, next: rows.length > 100 ? { entity, kind: 'editor', revision, ordinal: rows[99].ordinal } : null };
  }
  if (kind === 'sample') {
    if (!Object.hasOwn(PICTURES, entity)) throw Error('Unsupported framing sample.');
    const key = (PICTURES as Record<string, string>)[entity],
      id = source.firstPicture(entity, key);
    return id ? [{ id, [key]: source.field(entity, id, key, true) }] : [];
  }
  if (kind === 'track') {
    if (entity !== 'tracks' || typeof value !== 'string') throw Error('Invalid editor track.');
    if (!source.exists(entity, value)) return null;
    const item: Record<string, unknown> = { id: value };
    for (const key of TRACK_KEYS) {
      const v = source.field(entity, value, key, true);
      if (v !== undefined) item[key] = v;
    }
    return item;
  }
  throw Error('Unsupported editor read.');
}
function jsonSource(db: Database) {
  const row = (e: string, id: string) => db.list(e).find((r: SF.RecordBase) => r.id === id);
  return {
    revision: () => C.jsonRevision(db),
    mediaSummary: (e: string, id: string) => require('./media-set-read').summary(e, row(e, id)),
    rows: (e: string, after: number, limit: number) =>
      db
        .list(e)
        .map((r: SF.RecordBase, ordinal: number) => ({ id: r.id, ordinal }))
        .slice(after + 1, after + 1 + limit),
    exists: (e: string, id: string) => !!row(e, id),
    field: (e: string, id: string, key: string) => structuredClone(row(e, id)?.[key]),
    count: (e: string, id: string, key: string) => (Array.isArray(row(e, id)?.[key]) ? row(e, id)[key].length : 0),
    has: (e: string, id: string, key: string) => !!row(e, id)?.[key],
    firstPicture: (e: string, key: string) => db.list(e).find((r: SF.RecordBase) => r[key])?.id
  };
}
module.exports = { read, jsonSource };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
