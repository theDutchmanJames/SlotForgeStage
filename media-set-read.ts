'use strict';
// Overview-only data: truthy picture slots and call switches preserve the existing
// renderer's counts without transferring pictures, recordings or call sentences.
function check(entity: string) {
  if (!['imagesets', 'audiosets'].includes(entity)) throw Error('Unsupported media set collection.');
}
function summary(entity: string, row: SF.MediaSetRecordView) {
  check(entity);
  if (entity === 'imagesets')
    return {
      id: row.id,
      name: row.name,
      kind: row.kind,
      steps: row.steps,
      images: Object.fromEntries(Object.entries(row.images || {}).map(([key, value]) => [key, !!value]))
    };
  return {
    id: row.id,
    name: row.name,
    voice: row.voice,
    calls: Object.fromEntries(
      Object.entries(row.calls || {}).map(([key, value]: [string, { on?: unknown } | null]) => [
        key,
        value ? { on: value.on !== false } : null
      ])
    )
  };
}
function sqliteSummary(store: SF.SqliteWorkSession, entity: string, id: string) {
  check(entity);
  const C = require('./sqlite-catalogue'),
    read = (parts: string[]) => C.read(store, entity, id, parts);
  const row: SF.MediaSetRecordView = { id, name: read(['name']) };
  // Shape includes keys and structure, never media bytes or sentence values.
  const shape: ['object', [string, SF.SqliteRecordShape][]] = JSON.parse(
    store.statement('SELECT shape FROM records WHERE entity=? AND id=?').get(entity, id).shape
  );
  const branch = (key: string) => shape[1].find(([name]: [string, SF.SqliteRecordShape]) => name === key)?.[1];
  const entries = (key: string) => {
    const node = branch(key);
    return node?.[0] === 'object'
      ? node[1].map(([name, next]: [string, SF.SqliteRecordShape]): [string, unknown] => [
          name,
          next[0] === 'object' ? {} : read([key, name])
        ])
      : Object.entries(read([key]) || {});
  };
  if (entity === 'imagesets') {
    row.kind = read(['kind']);
    row.steps = read(['steps']);
    row.images = Object.fromEntries(entries('images').map(([key, value]: [string, unknown]) => [key, !!value]));
    // Extracted media is null in metadata. Only its path is needed for counting.
    for (const asset of store.statement('SELECT path FROM assets WHERE entity=? AND id=?').all(entity, id)) {
      const parts = JSON.parse(asset.path);
      if (parts[0] === 'images' && parts.length === 2)
        Object.defineProperty(row.images!, parts[1], { value: true, enumerable: true, configurable: true });
    }
  } else {
    row.voice = read(['voice']);
    const calls = branch('calls');
    const switchPaths =
      calls?.[0] === 'object'
        ? calls[1].flatMap(([, node]: [string, SF.SqliteRecordShape]) => {
            const flag = node[0] === 'object' ? node[1].find(([key]: [string, SF.SqliteRecordShape]) => key === 'on')?.[1] : null;
            return flag?.[0] === 'field' ? [flag[1]] : [];
          })
        : [];
    const switches = new Map<string, unknown>(
      store
        .statement('SELECT path,json FROM fields WHERE entity=? AND id=? AND path IN (SELECT value FROM json_each(?))')
        .all(entity, id, JSON.stringify(switchPaths))
        .map((field: { path: string; json: string }) => [JSON.parse(field.path)[1], JSON.parse(field.json)])
    );
    row.calls =
      branch('calls')?.[0] === 'object'
        ? Object.fromEntries(
            entries('calls').map(([key, value]: [string, unknown]) => [key, value ? { on: switches.get(key) !== false } : null])
          )
        : read(['calls']);
  }
  return summary(entity, row);
}
module.exports = { check, summary, sqliteSummary };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
