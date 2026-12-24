'use strict';
import type { WorkingStore } from './sqlite-working.ts';
// Finalization identities outlive deleted results so stale recovery cannot re-create them.
function upgrade(s: WorkingStore) {
  addTable(s);
  keepDeleted(s);
}
// Reconciling when a database is opened has no command context yet. Track internal revision updates, without manufacturing a user command.
function reconcileAtOpen(s: WorkingStore) {
  const changed = s.changed;
  s.changed = new Map<string, { entity: string; id: string }>();
  try {
    reconcile(s);
  } finally {
    s.changed = changed;
  }
}
// The races that JSON storage saved and then deleted (db.ts deletedSaveKeys) stay deleted after the conversion. Their id matches no session.
function keepDeleted(s: WorkingStore) {
  s.transaction(() => {
    const keys = s.get('@meta', 'deletedSaveKeys')?.value;
    if (!Array.isArray(keys)) return;
    let added = 0;
    for (const key of keys)
      if (typeof key === 'string' && key)
        added += Number(s.statement("INSERT OR IGNORE INTO session_finalizations VALUES(?,'')").run(key).changes);
    if (added) reconcileAtOpen(s);
  });
}
function addTable(s: WorkingStore) {
  s.transaction(() => {
    const version = s.statement("SELECT value FROM info WHERE key='workingFormat'").get().value;
    if (['5', '6'].includes(version)) {
      s.statement('SELECT saveKey,sessionId FROM session_finalizations LIMIT 0').all();
      return;
    }
    if (version !== '4') throw Error('Unsupported finalization format.');
    s.db!.exec('CREATE TABLE session_finalizations(saveKey TEXT PRIMARY KEY,sessionId TEXT NOT NULL)');
    for (const row of s.statement("SELECT id,json FROM fields WHERE entity='sessions' AND path='[\"saveKey\"]'").all()) {
      const key = JSON.parse(row.json);
      if (typeof key === 'string' && key) s.statement('INSERT INTO session_finalizations VALUES(?,?)').run(key, row.id);
    }
    s.statement("UPDATE info SET value='5' WHERE key='workingFormat'").run();
    reconcileAtOpen(s);
  });
}
function saved(s: WorkingStore, key?: unknown) {
  return typeof key === 'string' ? s.statement('SELECT sessionId FROM session_finalizations WHERE saveKey=?').get(key) : null;
}
function complete(s: WorkingStore, key: unknown, id: string) {
  if (typeof key !== 'string' || !key || key.length > 200) throw Error('Invalid finalization identity.');
  s.statement('INSERT INTO session_finalizations VALUES(?,?)').run(key, id);
  reconcile(s);
  s.checkpoint('finalization-reconciled');
}
function reconcile(s: WorkingStore) {
  const resume = s.field('@meta', 'raceResume', ['race', 'storageRunId']);
  if (saved(s, resume.value)) s.replace('@meta', 'raceResume', null);
}
// the sessions that an import made from the rescued results file of this race
function rescued(s: WorkingStore, key: string) {
  return s
    .statement("SELECT id FROM fields WHERE entity='sessions' AND path='[\"rescueKey\"]' AND json=?")
    .all(JSON.stringify(key))
    .map((r: { id: string }) => ({ id: r.id, rows: s.lapsFor(r.id) }));
}
module.exports = { upgrade, saved, complete, rescued };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
