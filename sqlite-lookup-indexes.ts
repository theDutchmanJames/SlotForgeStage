'use strict';
// These lookup indexes belong to authoritative lap, delivery and media storage.
// Recreate only absent indexes; never rebuild those tables or their rows.
const definitions = {
  lap_session: 'ON lap_index(sessionId,id)',
  lap_car: 'ON lap_index(carId,valid,pit,time)',
  lap_driver: 'ON lap_index(driverId,valid,pit,time)',
  lap_track: 'ON lap_index(trackId,valid,pit,time)',
  delivery_ready: 'ON delivery_outbox(databaseId,current,status,nextAttemptAt,leaseUntil,sequence)',
  delivery_owner: 'ON delivery_outbox(owner,current)',
  asset_digest: 'ON asset_refs(digest)',
  // (2.4.0 review) lookups of one field over a collection (a Paddock link, a session's track); without json, so lap records are not copied
  field_path: 'ON fields(entity,path)'
};
function ensure(s: SF.SqliteWorkSession) {
  s.transaction(() => {
    const names = new Set<string>(
      s
        .statement("SELECT name FROM sqlite_master WHERE type='index'")
        .all()
        .map((r: { name: string }) => r.name)
    );
    for (const [name, definition] of Object.entries(definitions))
      if (!names.has(name)) s.db.exec('CREATE INDEX ' + name + ' ' + definition);
    s.checkpoint?.('lookup-indexes-repaired');
  });
}
module.exports = { ensure, definitions };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
