'use strict';
import type { WorkingStore } from './sqlite-working.ts';
const crypto = require('node:crypto');
const schema = require('./schema');
const { encode, object } = require('./sqlite-store');
const TrackDesign = require('./renderer/trackdesign');
const CarStats = require('./renderer/carstats');
const Cascades = require('./record-cascades');
const { COPY_FIELDS } = require('./paddock');

function entity(name: string, history = false) {
  if (!Object.hasOwn(schema, name) || (!history && ['laps', 'sessions'].includes(name)))
    throw Error('Use a supported record type or a dedicated history command.');
}
function revision(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid expected revision.');
}
function expectMeta(s: WorkingStore, id: string, expected: number) {
  revision(expected);
  if (s.revision('@meta', id) !== expected) throw Error('Metadata revision conflict. Reload before saving.');
}
function ensureMeta(s: WorkingStore, id: string) {
  if (!s.get('@meta', id)) s.replace('@meta', id, {});
}

// Replace just one subtree, including its media. Other BLOBs are never read or rewritten.
function setPath(s: WorkingStore, table: string, id: string, parts: string[], value: unknown, remove = false) {
  const row = s.statement('SELECT shape FROM records WHERE entity=? AND id=?').get(table, id);
  if (!row || !parts.length || parts.some((p: unknown) => typeof p !== 'string')) throw Error('Invalid record field path.');
  const shape = JSON.parse(row.shape);
  let node = shape;
  for (const key of parts.slice(0, -1)) {
    if (node[0] !== 'object') throw Error('Cannot edit through a non-object field.');
    let member = node[1].find(([k]: [string, unknown]) => k === key);
    if (!member) {
      if (remove) return;
      member = [key, ['object', []]];
      node[1].push(member);
    }
    node = member[1];
  }
  if (node[0] !== 'object') {
    if (remove) return;
    throw Error('Cannot edit through a non-object field.');
  }
  const key = parts.at(-1),
    index = node[1].findIndex(([k]: [string, unknown]) => k === key);
  if (remove && index < 0) return;
  const matches = (encoded: string) => {
    const path = JSON.parse(encoded);
    return parts.every((p: string, i: number) => path[i] === p);
  };
  const previous = s
    .statement('SELECT path FROM fields WHERE entity=? AND id=?')
    .all(table, id)
    .filter((r: { path: string }) => matches(r.path))
    .map((r: { path: string }) => r.path);
  const oldAssets = s
    .statement('SELECT path FROM assets WHERE entity=? AND id=?')
    .all(table, id)
    .filter((r: { path: string }) => matches(r.path));
  for (const path of previous) s.statement('DELETE FROM fields WHERE entity=? AND id=? AND path=?').run(table, id, path);
  for (const a of oldAssets) s.statement('DELETE FROM assets WHERE entity=? AND id=? AND path=?').run(table, id, a.path);
  let leaves = [];
  if (remove) node[1].splice(index, 1);
  else {
    let wrapper = value;
    for (const part of parts.toReversed()) wrapper = Object.fromEntries([[part, wrapper]]);
    const encoded = encode(wrapper);
    leaves = encoded.leaves;
    let branch = encoded.shape;
    for (const part of parts) branch = branch[1].find(([k]: [string, unknown]) => k === part)[1];
    if (index < 0) node[1].push([key, branch]);
    else node[1][index][1] = branch;
    for (const [path, json] of leaves) s.statement('INSERT INTO fields VALUES(?,?,?,?)').run(table, id, path, json);
    for (const [path, a] of encoded.assets)
      s.statement('INSERT INTO assets VALUES(?,?,?,?,?,?,?)').run(table, id, path, a.mime, a.bytes, a.digest, a.original);
  }
  for (const path of new Set<string>([...previous, ...leaves.map((l: string[]) => l[0])]))
    s.statement('INSERT INTO field_versions VALUES(?,?,?,1) ON CONFLICT(entity,id,path) DO UPDATE SET version=version+1').run(
      table,
      id,
      path
    );
  s.statement('UPDATE records SET shape=? WHERE entity=? AND id=?').run(JSON.stringify(shape), table, id);
  s.touch(table, id);
}
function patchRecord(s: WorkingStore, table: string, id: string, patch: Record<string, unknown>) {
  for (const [key, value] of Object.entries(patch)) if (key !== 'id') setPath(s, table, id, [key], value);
}
function trackPatch(table: string, patch: Record<string, unknown>) {
  return table === 'tracks' && Object.hasOwn(patch, 'trackDesign')
    ? { ...patch, trackDesign: TrackDesign.validateSaved(patch.trackDesign) }
    : patch;
}
function addRecord(s: WorkingStore, { entity: table, item }: any) {
  // any: command payload (checked here)
  entity(table);
  if (!object(item)) throw Error('Invalid record.');
  item = trackPatch(table, { ...item });
  if (table === 'slotcars') delete item.paddock;
  const row = { custom: {}, ...item, id: crypto.randomUUID() };
  s.insert(table, row);
  return { recordId: row.id, revision: s.revision(table, row.id) };
}
function updateRecord(s: WorkingStore, { entity: table, recordId, patch, expectedRevision }: any) {
  // any: command payload (checked here)
  entity(table);
  s.expect(table, recordId, expectedRevision);
  if (!object(patch)) throw Error('Invalid record patch.');
  patch = trackPatch(table, { ...patch });
  delete patch.id;
  if (table === 'slotcars') {
    delete patch.paddock;
    if (s.get(table, recordId)!.value.paddock) for (const key of COPY_FIELDS) delete patch[key];
  }
  patchRecord(s, table, recordId, patch);
  return { recordId, revision: s.revision(table, recordId) };
}
function resetService(s: WorkingStore, { carId, expectedRevision }: { carId: string; expectedRevision: number }) {
  s.expect('slotcars', carId, expectedRevision);
  const car = Object.fromEntries(['servicesDone', 'serviceDate'].map(k => [k, s.field('slotcars', carId, [k]).value]));
  patchRecord(s, 'slotcars', carId, {
    lapsSinceService: 0,
    servicesDone: CarStats.servicesOf(car) + 1,
    serviceDate: new Date(s.clock()).toISOString()
  });
  return { recordId: carId, revision: s.revision('slotcars', carId) };
}
function setSettings(s: WorkingStore, { patch, expectedRevision }: any) {
  // any: command payload (checked here)
  expectMeta(s, 'settings', expectedRevision);
  if (!object(patch)) throw Error('Invalid settings patch.');
  if (Object.hasOwn(patch, 'tokenSessions'))
    patch = { ...patch, tokenSessions: require('./sqlite-finalization').tokenSettings(s, patch.tokenSessions) };
  ensureMeta(s, 'settings');
  for (const [key, value] of Object.entries(patch)) setPath(s, '@meta', 'settings', [key], value);
  return { revision: s.revision('@meta', 'settings') };
}
function definitions(s: WorkingStore, table: string) {
  entity(table);
  return s.field('@meta', 'customFields', [table]).value || [];
}
function group(table: string, value: unknown) {
  return typeof value === 'string' && schema[table].groups?.some((g: { id: string }) => g.id === value) ? value : '';
}
function addCustomDefinition(s: WorkingStore, { entity: table, field, expectedRevision }: any) {
  // any: command payload (checked here)
  entity(table);
  expectMeta(s, 'customFields', expectedRevision);
  if (
    !object(field) ||
    typeof field.label !== 'string' ||
    !field.label.trim() ||
    field.label.length > 200 ||
    !['text', 'number', 'date', 'list'].includes(field.type)
  )
    throw Error('Invalid custom-field definition.');
  const options = field.type === 'list' ? field.options : [];
  if (
    !Array.isArray(options) ||
    options.length > 500 ||
    options.some(v => typeof v !== 'string' || !v || v.length > 1000) ||
    (field.type === 'list' && !options.length)
  )
    throw Error('Invalid custom-field choices.');
  const list = definitions(s, table);
  let id: string;
  do {
    id = crypto.randomUUID().slice(0, 8);
  } while (list.some((f: SF.CustomFieldDef) => f.id === id));
  const saved = { id, label: field.label, type: field.type, options, group: group(table, field.group) };
  ensureMeta(s, 'customFields');
  setPath(s, '@meta', 'customFields', [table], [...list, saved]);
  return { field: saved, revision: s.revision('@meta', 'customFields') };
}
function setCustomGroup(
  s: WorkingStore,
  {
    entity: table,
    fieldId,
    group: selected,
    expectedRevision
  }: { entity: string; fieldId: string; group: unknown; expectedRevision: number }
) {
  expectMeta(s, 'customFields', expectedRevision);
  const list = definitions(s, table),
    field = list.find((f: SF.CustomFieldDef) => f.id === fieldId);
  if (!field) throw Error('Unknown extra field');
  field.group = group(table, selected);
  setPath(s, '@meta', 'customFields', [table], list);
  return { field, revision: s.revision('@meta', 'customFields') };
}
function removeCustomDefinition(
  s: WorkingStore,
  { entity: table, fieldId, expectedRevision }: { entity: string; fieldId: string; expectedRevision: number }
) {
  expectMeta(s, 'customFields', expectedRevision);
  const list = definitions(s, table);
  if (!list.some((f: SF.CustomFieldDef) => f.id === fieldId)) throw Error('Unknown extra field');
  setPath(
    s,
    '@meta',
    'customFields',
    [table],
    list.filter((f: SF.CustomFieldDef) => f.id !== fieldId)
  );
  for (const row of s.statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal').all(table))
    setPath(s, table, row.id, ['custom', fieldId], null, true);
  return { revision: s.revision('@meta', 'customFields') };
}
function setChampionshipAwards(s: WorkingStore, { edits }: any) {
  // any: command payload (checked here)
  if (!Array.isArray(edits) || !edits.length || edits.length > 10000 || new Set<unknown>(edits.map(e => e.sessionId)).size !== edits.length)
    throw Error('Invalid championship award batch.');
  for (const edit of edits) {
    s.expect('sessions', edit.sessionId, edit.expectedRevision);
    if (!object(edit.champ)) throw Error('Invalid championship award.');
    setPath(s, 'sessions', edit.sessionId, ['champ'], edit.champ);
    const session = s.get('sessions', edit.sessionId, true)!.value;
    if (session.paddockDelivery?.transport === 'engine') {
      require('./paddockrecords').revise({ ...s.paddockState(), laps: s.lapsFor(session.id) }, session);
      s.replace('sessions', session.id, session);
    }
  }
  return { updated: edits.map(e => ({ sessionId: e.sessionId, revision: s.revision('sessions', e.sessionId) })) };
}

// (2.4.0, "Record Book") a saved result corrected: the same entries in a new order with time or laps adjusted or a car out, and the line that says why
function correctResult(s: WorkingStore, { sessionId, standings, correction, expectedRevision }: any) {
  // any: command payload (checked here)
  s.expect('sessions', sessionId, expectedRevision);
  const session = s.get('sessions', sessionId, true)!.value;
  const before = Array.isArray(session.standings) ? session.standings : [];
  const key = (r: SF.Standing | null | undefined) => JSON.stringify([r && r.driverId, r && r.carId, r && r.teamId]);
  if (
    !Array.isArray(standings) ||
    standings.length !== before.length ||
    standings.some(r => !object(r)) ||
    JSON.stringify(standings.map(key).sort()) !== JSON.stringify(before.map(key).sort())
  )
    throw Error('A correction keeps the same entries of the race.');
  if (!Array.isArray(correction) || correction.length > 100 || correction.some(c => !object(c))) throw Error('Invalid correction.');
  session.standings = standings;
  session.correction = correction;
  if (session.paddockDelivery?.transport === 'engine')
    require('./paddockrecords').revise({ ...s.paddockState(), laps: s.lapsFor(session.id) }, session);
  s.replace('sessions', session.id, session);
  return { sessionId, revision: s.revision('sessions', sessionId) };
}

function removeRecord(
  s: WorkingStore,
  { entity: table, recordId, expectedRevision }: { entity: string; recordId: string; expectedRevision: number }
) {
  entity(table, true);
  if (table === 'sessions') return s.deleteSession({ sessionId: recordId, expectedRevision });
  s.expect(table, recordId, expectedRevision);
  const deps = new Set<string>(Cascades.dependencies(table));
  const data: any = Object.fromEntries(Object.keys(schema).map(k => [k, []])), // any: the rows of each table and the Paddock state, as record-cascades reads them
    before = new Map<string, SF.RecordBase[]>();
  // Only dependency tables are read; images/audio remain separate and untouched.
  for (const dep of deps) {
    if (dep === 'laps') continue;
    data[dep] = s
      .statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal')
      .all(dep)
      .map((r: { id: string }) => s.get(dep, r.id, ['sessions', 'championships', 'multiclasssystems'].includes(dep))!.value);
    before.set(dep, structuredClone(data[dep]));
  }
  const lapKey = ({ tracks: 'trackId', drivers: 'driverId', slotcars: 'carId', laps: 'id' } as Record<string, string | undefined>)[table];
  if (lapKey) {
    const where =
      table === 'tracks'
        ? "l.trackId=? OR l.sessionId IN (SELECT id FROM fields WHERE entity='sessions' AND path='[\"trackId\"]' AND json=?)"
        : `l.${lapKey}=?`;
    const args = table === 'tracks' ? [recordId, JSON.stringify(recordId)] : [recordId];
    data.laps = s
      .statement(`SELECT l.id FROM lap_index l CROSS JOIN records r ON r.entity='laps' AND r.id=l.id WHERE ${where} ORDER BY r.ordinal`)
      .all(...args)
      .map((r: { id: string }) => s.get('laps', r.id, true)!.value);
  }
  const state = s.paddockState();
  data.paddock = state.paddock;
  const paddockBefore = JSON.stringify(data.paddock);
  Cascades.remove(data, table, recordId, (predicate: (lap: SF.Lap) => boolean) => {
    const removed = data.laps.filter(predicate);
    // Preserve original order and each lap's session-date fallback.
    s.counters(removed, new Map<string, string | undefined>(data.sessions.map((session: SF.Session) => [session.id, session.date])), -1);
    for (const lap of removed) s.erase('laps', lap.id);
    data.laps = data.laps.filter((l: SF.Lap) => !predicate(l));
  });
  if (table === 'laps') s.erase('laps', recordId);
  for (const [dep, oldRows] of before) {
    const survivors = new Map<string, SF.RecordBase>(data[dep].map((row: SF.RecordBase) => [row.id, row]));
    for (const old of oldRows) {
      const next = survivors.get(old.id);
      if (!next) {
        s.erase(dep, old.id);
        continue;
      }
      for (const key of new Set<string>([...Object.keys(old), ...Object.keys(next)])) {
        if (JSON.stringify(old[key]) === JSON.stringify(next[key])) continue;
        setPath(s, dep, old.id, [key], next[key], !Object.hasOwn(next, key));
      }
    }
  }
  s.savePaddock({ paddock: data.paddock }, paddockBefore);
  s.checkpoint('cascade-written');
  return { recordId, deleted: true };
}
// (2.4) One driver merged into another, with the rules of the JSON database (record-cascades.merge). A relabelled lap is put again at its
// own place (replace keeps lap_index and the derived tables right); the cars stay the same, so their lap counters do not change.
function mergeDrivers(s: WorkingStore, { fromId, intoId, expectedFromRevision, expectedIntoRevision }: any) {
  // any: command payload (checked here)
  if (typeof fromId !== 'string' || !fromId || typeof intoId !== 'string' || !intoId) throw Error('Choose two drivers to merge.');
  if (fromId === intoId) throw Error('A driver cannot be merged into itself.');
  if (!s.get('drivers', fromId)) throw Error('The driver to merge was not found.');
  if (!s.get('drivers', intoId)) throw Error('The driver to keep was not found.');
  s.expect('drivers', fromId, expectedFromRevision);
  s.expect('drivers', intoId, expectedIntoRevision);
  const data: any = Object.fromEntries(Object.keys(schema).map(k => [k, []])), // any: the rows of each table and the Paddock state, as record-cascades reads them
    before = new Map<string, SF.RecordBase[]>();
  for (const dep of Cascades.dependencies('drivers')) {
    if (dep === 'laps') continue;
    data[dep] = s
      .statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal')
      .all(dep)
      .map((r: { id: string }) => s.get(dep, r.id, ['sessions', 'championships', 'multiclasssystems'].includes(dep))!.value);
    before.set(dep, structuredClone(data[dep]));
  }
  data.laps = s
    .statement("SELECT l.id FROM lap_index l CROSS JOIN records r ON r.entity='laps' AND r.id=l.id WHERE l.driverId=? ORDER BY r.ordinal")
    .all(fromId)
    .map((r: { id: string }) => s.get('laps', r.id, true)!.value);
  const state = s.paddockState();
  data.paddock = state.paddock;
  const paddockBefore = JSON.stringify(data.paddock);
  let laps = 0;
  Cascades.merge(data, fromId, intoId, (predicate: (lap: SF.Lap) => boolean, patch: { driverId: string; driverName?: string }) => {
    data.laps = data.laps.map((lap: SF.Lap) => {
      if (!predicate(lap)) return lap;
      const next: SF.Lap = { ...lap, driverId: patch.driverId };
      if (Object.hasOwn(lap, 'driverName') && Object.hasOwn(patch, 'driverName')) next.driverName = patch.driverName;
      s.replace('laps', lap.id, next);
      laps++;
      return next;
    });
  });
  for (const [dep, oldRows] of before) {
    const survivors = new Map<string, SF.RecordBase>(data[dep].map((row: SF.RecordBase) => [row.id, row]));
    for (const old of oldRows) {
      const next = survivors.get(old.id);
      if (!next) {
        s.erase(dep, old.id);
        continue;
      }
      for (const key of new Set<string>([...Object.keys(old), ...Object.keys(next)])) {
        if (JSON.stringify(old[key]) === JSON.stringify(next[key])) continue;
        setPath(s, dep, old.id, [key], next[key], !Object.hasOwn(next, key));
      }
    }
  }
  s.savePaddock({ paddock: data.paddock }, paddockBefore);
  s.checkpoint('cascade-written');
  return { merged: true, fromId, intoId, laps };
}
const commands = {
  correctResult,
  addRecord,
  updateRecord,
  removeRecord,
  mergeDrivers,
  resetService,
  setSettings,
  addCustomDefinition,
  setCustomGroup,
  removeCustomDefinition,
  setChampionshipAwards
};
module.exports = { commands, setPath, patchRecord, expectMeta };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
