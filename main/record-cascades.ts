'use strict';
// Shared domain deletion rules; each backend supplies its transaction and lap/counter removal.
const schema = require('./schema');
function dependencies(entity: string) {
  const special: Record<string, string[]> = {
    tracks: ['sessions', 'dragevents'],
    drivers: ['sessions', 'teams', 'dragevents'],
    slotcars: ['sessions'],
    laps: ['sessions'],
    raceclasses: ['racesetups']
  };
  return [
    ...new Set<string>([
      entity,
      ...(special[entity] || []),
      ...Object.entries<any>(schema) // any: schema.ts's entities (its module.exports is an unnamed object literal, so no type of it can be exported without changing the code)
        .filter(([, s]) => (s.fields || []).some((f: { type?: string; ref?: string }) => f.type === 'ref' && f.ref === entity))
        .map(([name]) => name)
    ])
  ];
}
function remove(d: Partial<SF.DatabaseFile>, entity: string, id: string, removeLapsWhere: (pred: (l: SF.Lap) => boolean) => void) {
  if (entity === 'raceclasses') {
    // Remove current catalogue links, never the copies kept in past events and results.
    for (const table of ['slotcars', 'drivers', 'teams'])
      d[table].forEach((row: { raceClass?: string }) => {
        if (row.raceClass === id) row.raceClass = '';
      });
    // (a setup that was only for this class is for every class now: an empty list)
    d.racesetups.forEach((r: SF.RaceSetup) => {
      if (Array.isArray(r.classes) && r.classes.includes(id)) r.classes = r.classes.filter((x: string) => x !== id);
    });
  }
  if (entity === 'tracks') {
    const removedSessions = new Set<string | undefined>(
      d.sessions.filter((s: SF.Session) => s.trackId === id).map((s: SF.Session) => s.id)
    );
    removeLapsWhere((l: SF.Lap) => l.trackId === id || removedSessions.has(l.sessionId));
    d.sessions = d.sessions.filter((s: SF.Session) => s.trackId !== id);
    // (its events go with their passes; one that is only planned stays and asks for another strip)
    d.dragevents = d.dragevents.filter((e: SF.RecordBase) => e.stripId !== id || e.status === 'planned');
    d.dragevents = d.dragevents.map((e: SF.RecordBase) => (e.stripId === id ? { ...e, stripId: '' } : e));
    d.racesetups.forEach((r: SF.RaceSetup) => {
      if (r.track === id) r.track = '';
    });
  }
  if (entity === 'drivers') {
    d.teams.forEach((t: SF.Team) => {
      if (Array.isArray(t.drivers)) t.drivers = t.drivers.filter((x: string) => x !== id);
    });
    removeLapsWhere((l: SF.Lap) => l.driverId === id);
    d.sessions.forEach((s: SF.Session) => {
      if (Array.isArray(s.standings)) s.standings = s.standings.filter(x => x.driverId !== id);
    });
  }
  if (entity === 'slotcars') {
    removeLapsWhere((l: SF.Lap) => l.carId === id);
    d.sessions.forEach((s: SF.Session) => {
      if (Array.isArray(s.standings)) s.standings = s.standings.filter(x => x.carId !== id);
    });
  }
  if (entity === 'laps') removeLapsWhere((l: SF.Lap | SF.LapFields) => l.id === id);
  for (const [table, definition] of Object.entries<any>(schema))
    // any: schema.ts's entities (its module.exports is an unnamed object literal, so no type of it can be exported without changing the code)
    for (const field of definition.fields || [])
      if (field.type === 'ref' && field.ref === entity) for (const row of d[table] || []) if (row[field.key] === id) row[field.key] = '';
  d[entity] = d[entity].filter((r: { id: string }) => r.id !== id);
}
// (2.4) One driver merged into another: the kept driver takes over every lap, result, team place, roster place and class of the duplicate,
// then the duplicate is removed. relabelLapsWhere(pred, patch) lets the backend change the laps so its own caches stay right.
function merge(
  d: Partial<SF.DatabaseFile>,
  fromId: unknown,
  intoId: unknown,
  relabelLapsWhere: (pred: (l: SF.Lap) => boolean, patch: { driverId: string; driverName?: unknown }) => void
) {
  if (typeof fromId !== 'string' || !fromId || typeof intoId !== 'string' || !intoId) throw new Error('Choose two racers to merge.');
  if (fromId === intoId) throw new Error('A racer cannot be merged into itself.');
  const from = (d.drivers || []).find((r: SF.Driver) => r.id === fromId),
    into = (d.drivers || []).find((r: SF.Driver) => r.id === intoId);
  if (!from) throw new Error('The racer to merge was not found.');
  if (!into) throw new Error('The racer to keep was not found.');
  const name = into.name;
  // (a session row is put back field by field when a merge fails: its standings get new objects, never changed in place)
  const relabel = (row: any) => {
    // any: a standings row, as stored (given back as it is)
    if (!row || row.driverId !== fromId) return row;
    const next = { ...row, driverId: intoId };
    if (Object.hasOwn(row, 'driverName') && name !== undefined) next.driverName = name;
    return next;
  };
  // (2.4.0 review) every driver link of a result (team members, best lap by, class and heat rows), as an export follows them
  const T = require('./transfer'),
    linked = (entity: string, row: unknown) =>
      T.refsOf(entity, row).filter((r: { entity: string; get(): unknown }) => r.entity === 'drivers' && r.get() === fromId);
  relabelLapsWhere(
    (l: SF.Lap) => l.driverId === fromId,
    Object.assign({ driverId: intoId }, name !== undefined ? { driverName: name } : {})
  );
  for (const s of d.sessions || []) {
    if (Array.isArray(s.standings) && s.standings.some((row: SF.Standing) => row.driverId === fromId))
      s.standings = s.standings.map(relabel);
    if (linked('sessions', s).length) {
      // (2.4.0 review) copies, never changed in place (a failed merge puts the session's own fields back)
      const copy: Record<string, unknown> = {};
      for (const k of ['standings', 'classStandings', 'heatResults', 'multiclass']) if (s[k] !== undefined) copy[k] = structuredClone(s[k]);
      linked('sessions', copy).forEach((r: { set(v: unknown): void }) => r.set(intoId));
      Object.assign(s, copy);
    }
  }
  // the events: entries and results, with the name (copies, as above)
  d.dragevents = (d.dragevents || []).map((e: SF.RecordBase) => {
    if (!linked('dragevents', e).length) return e;
    const walk = (v: any, k = ''): any => {
      // any: a part of a stored event
      if (Array.isArray(v)) return v.map(x => walk(x, k));
      if (!v || typeof v !== 'object') return v;
      const o = Object.fromEntries(Object.entries(v).map(([key, x]) => [key, walk(x, key)]));
      if (v.driverId === fromId) {
        o.driverId = intoId;
        if (name !== undefined)
          for (const n of k === 'entries' ? ['name', 'driverName'] : ['driverName']) if (Object.hasOwn(o, n)) o[n] = name;
      }
      if (v.ownerId === fromId) {
        o.ownerId = intoId;
        if (name !== undefined && Object.hasOwn(o, 'ownerName')) o.ownerName = name;
      }
      return o;
    };
    return walk(e);
  });
  (d.teams || []).forEach((t: SF.Team) => {
    if (!Array.isArray(t.drivers) || !t.drivers.includes(fromId)) return;
    const out: string[] = [];
    for (const x of t.drivers.map((x: string) => (x === fromId ? intoId : x))) if (x !== intoId || !out.includes(x)) out.push(x);
    t.drivers = out;
  });
  for (const [table, definition] of Object.entries<any>(schema))
    // any: schema.ts's entities (its module.exports is an unnamed object literal, so no type of it can be exported without changing the code)
    for (const field of definition.fields || [])
      if (field.type === 'ref' && field.ref === 'drivers')
        for (const row of d[table] || []) if (row[field.key] === fromId) row[field.key] = intoId;
  d.drivers = d.drivers.filter((r: SF.Driver) => r.id !== fromId);
}
module.exports = { remove, merge, dependencies };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
