'use strict';
import type { SqliteStore as SqliteStoreClass, hash as hashOf } from './sqlite-store.ts';
import type { WorkingStore } from './sqlite-working.ts';
// Bulk operations on the active working generation; restore always creates a separate copy.
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const Transfer = require('./transfer'),
  Backup = require('./backup'),
  schema = require('./schema');
const { SqliteStore, hash }: { SqliteStore: typeof SqliteStoreClass; hash: typeof hashOf } = require('./sqlite-store');
const MAX_TRANSFER = 48 * 1024 * 1024,
  MAX_LEGACY = require('./sqlite-migration').MAX_JSON_BYTES;
const FORMAT = 'slotforge-stage-sqlite-backup';
function digest(file: string) {
  const fd = fs.openSync(file, 'r'),
    bytes = Buffer.alloc(65536),
    h = crypto.createHash('sha256');
  try {
    let n;
    while ((n = fs.readSync(fd, bytes, 0, bytes.length, null))) h.update(bytes.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}
function readJson(file: string, limit: number) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > limit) throw Error('Expected a regular file within the legacy size limit.');
  const bytes = fs.readFileSync(file);
  if (bytes.length > limit) throw Error('File grew beyond the legacy size limit.');
  return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
}
function sync(file: string) {
  const fd = fs.openSync(file, 'r+');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
function writeNew(file: string, value: string | Buffer) {
  const fd = fs.openSync(file, 'wx');
  try {
    fs.writeFileSync(fd, value);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
function verify(file: string) {
  const store = new SqliteStore(file);
  try {
    if (!['1', '2', '3', '4', '5', '6'].includes(store.statement("SELECT value FROM info WHERE key='workingFormat'").get()?.value))
      throw Error('Not a supported working snapshot.');
    if (
      store.statement('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      store.statement('PRAGMA foreign_key_check').all().length
    )
      throw Error('Snapshot integrity check failed.');
    let records = 0,
      assets = 0;
    for (const row of store.statement('SELECT entity,id FROM records').iterate()) {
      const record = store.get(row.entity, row.id)!;
      for (const asset of record.assets) {
        let value = record.value;
        for (const part of asset.path) {
          if (value === null || typeof value !== 'object' || !Object.hasOwn(value, part)) throw Error('Snapshot media path is invalid.');
          value = value[part];
        }
        if (value !== null) throw Error('Snapshot media placeholder is invalid.');
      }
      records++;
    }
    const shared = store.statement("SELECT value FROM info WHERE key='workingFormat'").get().value === '6';
    // Hash each shared body once, including any unreferenced body; references are
    // separately validated by foreign keys, paths and exact URI spelling.
    if (shared)
      for (const a of store.statement('SELECT bytes,digest FROM media_blobs').iterate())
        if (hash(a.bytes) !== a.digest) throw Error('Snapshot media checksum failed.');
    for (const a of store
      .statement(shared ? 'SELECT digest,mime,original FROM asset_refs' : 'SELECT bytes,digest,mime,original FROM assets')
      .iterate()) {
      if (!shared && hash(a.bytes) !== a.digest) throw Error('Snapshot media checksum failed.');
      if (a.original !== null) {
        const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(a.original);
        if (!m || m[1] !== a.mime || hash(Buffer.from(m[2], 'base64')) !== a.digest)
          throw Error('Snapshot original media checksum failed.');
      }
      assets++;
    }
    return { records, assets };
  } finally {
    store.close();
  }
}
// (2.4.0, speed) The copy of a backup: the write log is moved into the database file and the file copied, a few seconds for 1.2 GB.
// VACUUM INTO (still used when the log cannot be emptied) rebuilt every index: 54 s, while Timing could not read or save anything.
// A database with much free space (more than a tenth of its pages) is still copied with VACUUM INTO, so a backup stays compact.
function copyInto(store: SqliteStoreClass, staging: string) {
  const free = store.statement('PRAGMA freelist_count').get().freelist_count,
    pages = store.statement('PRAGMA page_count').get().page_count;
  const done = free * 10 <= pages ? store.statement('PRAGMA wal_checkpoint(TRUNCATE)').get() : null;
  if (done && done.busy === 0 && done.log <= 0) {
    fs.copyFileSync(store.file, staging, fs.constants.COPYFILE_EXCL);
    const copy = new (require('node:sqlite').DatabaseSync)(staging);
    try {
      copy.exec('PRAGMA journal_mode=DELETE'); // (a sealed file: no write log beside it)
    } finally {
      copy.close();
    }
  } else store.db!.prepare('VACUUM INTO ?').run(staging); // Includes committed WAL contents, not just the main file.
}
function begin(store: SqliteStoreClass, destination: string) {
  // Exclusive directory: errors or worker cancellation leave an unpublished staging copy.
  require('./storage-space').check(
    destination,
    store.statement('PRAGMA page_count').get().page_count * store.statement('PRAGMA page_size').get().page_size * 2,
    'SQLite backup'
  );
  fs.mkdirSync(destination);
  const staging = path.join(destination, 'snapshot.pending');
  copyInto(store, staging);
  return staging;
}
function snapshot(
  store: SqliteStoreClass,
  destination: string,
  info: SF.TransferInfo = {},
  checkpoint: (stage: string) => void = () => {}
) {
  const staging = begin(store, destination);
  checkpoint('snapshot-written');
  sync(staging);
  return publish(destination, staging, verify(staging), digest(staging), info, checkpoint);
}
// (2.4.0, speed) The same backup, checked in a helper thread: the full check of a 1.1 GB copy takes over two minutes, and the database
// worker answers Timing meanwhile (it only reads the copy, never the open database). Published only when every check passed, as before.
async function snapshotAside(store: SqliteStoreClass, destination: string, info: SF.TransferInfo = {}) {
  const staging = begin(store, destination);
  sync(staging);
  const { Worker } = require('node:worker_threads');
  const checked: any = await new Promise((resolve, reject) => {
    // any: wire data (the check thread's reply)
    const w = new Worker(path.join(__dirname, 'sqlite-bulk-check.js'), { workerData: { file: staging } });
    w.once('message', (m: any) => (m.error ? reject(Object.assign(Error(m.error.message), { code: m.error.code })) : resolve(m))); // any: wire data (the check thread's reply)
    w.once('error', reject);
    w.once('exit', (code: number) => code && reject(Error('The backup check stopped unexpectedly.')));
  });
  return publish(destination, staging, checked.counts, checked.sha256, info);
}
function publish(
  destination: string,
  staging: string,
  counts: { records: number; assets: number },
  sha256: string,
  info: SF.TransferInfo,
  checkpoint: (stage: string) => void = () => {}
) {
  const file = path.join(destination, 'snapshot.sqlite');
  fs.renameSync(staging, file);
  checkpoint('before-publish');
  const manifest = {
    format: FORMAT,
    version: 1,
    state: 'verified',
    date: new Date().toISOString(),
    appVersion: info.version || '',
    sha256,
    ...counts
  };
  writeNew(path.join(destination, 'manifest.pending'), JSON.stringify(manifest, null, 2));
  fs.renameSync(path.join(destination, 'manifest.pending'), path.join(destination, 'manifest.json'));
  return { destination, ...manifest };
}
function restore(source: string, destination: string, checkpoint: (stage: string) => void = () => {}) {
  const manifest = readJson(path.join(source, 'manifest.json'), 65536),
    file = path.join(source, 'snapshot.sqlite');
  if (manifest.format === 'slotforge-timing-sqlite-backup')
    throw Error(
      'This is a backup of SlotForge Timing. SlotForge Stage keeps its own data and cannot restore Timing backups: nothing was changed.'
    );
  if (
    manifest.format !== FORMAT ||
    manifest.version !== 1 ||
    manifest.state !== 'verified' ||
    !/^[a-f0-9]{64}$/.test(manifest.sha256 || '')
  )
    throw Error('Unsupported or incomplete SQLite backup.');
  if (!fs.lstatSync(file).isFile() || fs.existsSync(file + '-wal') || fs.existsSync(file + '-journal'))
    throw Error('Backup is not a sealed snapshot.');
  require('./storage-space').check(destination, fs.statSync(file).size * 3, 'SQLite restore');
  fs.mkdirSync(destination);
  const staging = path.join(destination, 'restore.pending');
  fs.copyFileSync(file, staging, fs.constants.COPYFILE_EXCL);
  sync(staging);
  if (digest(staging) !== manifest.sha256) throw Error('Backup checksum mismatch. Nothing was restored.');
  const counts = verify(staging);
  const restored = new SqliteStore(staging, { writable: true });
  try {
    require('./sqlite-editor-generation').reset(restored);
  } finally {
    restored.close();
  }
  sync(staging);
  checkpoint('before-publish');
  writeNew(path.join(destination, 'restore-info.json'), JSON.stringify({ sourceSha256: manifest.sha256, ...counts }));
  fs.renameSync(staging, path.join(destination, 'working.sqlite'));
  return { destination, ...counts };
}
function reader(store: SqliteStoreClass) {
  let size = 0;
  const cache = new Map<string, unknown>();
  const findRecord = (entity: string, id: string) => {
    const key = JSON.stringify([entity, id]);
    if (cache.has(key)) return cache.get(key);
    const row = store.get(entity, id, true)?.value;
    if (row) {
      size += Buffer.byteLength(JSON.stringify(row));
      if (size > MAX_TRANSFER)
        throw Error('Selected export exceeds the 48 MiB legacy transfer limit. Use a native backup for large collections.');
    }
    cache.set(key, row);
    return row;
  };
  return {
    findRecord,
    sessionsOf: (eventId: string) =>
      store
        .statement(
          "SELECT f.id FROM fields f JOIN records r ON r.entity=f.entity AND r.id=f.id WHERE f.entity='sessions' AND f.path='[\"eventId\"]' AND f.json=? ORDER BY r.ordinal"
        )
        .all(JSON.stringify(eventId))
        .map((r: { id: string }) => r.id),
    customFields: store.get('@meta', 'customFields', true)?.value || {},
    *lapsFor(id: string) {
      for (const row of store
        .statement(
          "SELECT r.id FROM lap_index l CROSS JOIN records r ON r.entity='laps' AND r.id=l.id WHERE l.sessionId=? ORDER BY r.ordinal"
        )
        .iterate(id))
        yield findRecord('laps', row.id);
    }
  };
}
function collect(store: SqliteStoreClass, picks: unknown, deps = true, info: SF.TransferInfo = {}) {
  return store.transaction(() => Transfer.collect(reader(store), picks, deps, info));
}
function dependencies(store: SqliteStoreClass, picks: unknown) {
  return store.transaction(() => Transfer.dependencies(reader(store), picks));
}
function importItems(store: WorkingStore, { bundle }: any) {
  // any: untrusted command (its bundle checked by transfer.ts apply)
  // Reuse remapping/legacy upgrades; only existing titles and field definitions are needed.
  const data: Record<string, any> = {
    // any: rows of any kind by kind, the custom fields and savedKey (a stand-in for db.ts's data, for transfer.ts apply)
    customFields: store.get('@meta', 'customFields', true)?.value || {},
    savedKey: (k: string) => !!require('./sqlite-finalization').saved(store, k) // (2.5.2: a rescued race that was saved here after all)
  };
  for (const entity of Transfer.ORDER) {
    data[entity] = [];
    data.customFields[entity] ||= [];
    if (bundle.items?.[entity]?.length && !['sessions', 'laps'].includes(entity))
      for (const row of store.statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal').iterate(entity))
        data[entity].push(
          Object.fromEntries((schema[entity].title || []).map((key: string) => [key, store.field(entity, row.id, [key]).value]))
        );
  }
  const lengths = Object.fromEntries(Transfer.ORDER.map((e: string) => [e, data[e].length]));
  const counts = Transfer.apply({ data, saveNow() {} }, bundle);
  const added = (entity: string) => data[entity].slice(lengths[entity]);
  for (const entity of Transfer.ORDER) for (const row of added(entity)) store.insert(entity, row);
  linkToMine(store, bundle, added);
  if (Object.keys(bundle.customFields || {}).length) store.replace('@meta', 'customFields', data.customFields);
  store.checkpoint('import-written');
  return counts;
}
// What an import changes on the records that were here already (Transfer.apply does this itself in JSON storage): a car counts the passes that came in for
// it (one that came in with the file, or was replaced by it, brings its own counts), and an event gets the sessions that came in for it.
function linkToMine(store: WorkingStore, bundle: any, added: (entity: string) => any[]) {
  // any: as importItems; the rows that were added
  const newCars = new Set<unknown>(added('slotcars').map(c => c.id)),
    replaced = new Set<unknown>(Array.isArray(bundle.replaced) ? bundle.replaced : []),
    laps = added('laps').filter(l => !newCars.has(l.carId) && !replaced.has('slotcars:' + l.carId));
  if (laps.length) store.counters(laps, new Map<unknown, unknown>(added('sessions').map(s => [s.id, s.date])), 1);
  const newEvents = new Set<unknown>(added('dragevents').map(e => e.id)),
    sessions = new Map<string, string[]>();
  for (const s of added('sessions'))
    if (typeof s.eventId === 'string' && s.eventId && !newEvents.has(s.eventId))
      sessions.set(s.eventId, [...(sessions.get(s.eventId) || []), s.id]);
  for (const [id, ids] of sessions) {
    const event = store.get('dragevents', id)?.value;
    if (!event) continue;
    const had = Array.isArray(event.sessionIds) ? event.sessionIds : [];
    require('./sqlite-records').setPath(store, 'dragevents', id, ['sessionIds'], [...new Set<unknown>([...had, ...ids])]);
  }
}
function importFile(store: WorkingStore, file: string, commandId: unknown, expectedHash: unknown) {
  const bundle = readJson(file, MAX_TRANSFER),
    actual = hash(JSON.stringify(bundle));
  if (actual !== expectedHash) throw Error('Import file changed since review. Review it again.');
  return store.command({ id: commandId, type: 'importItems', bundle });
}
function inspect(file: string) {
  const bundle = readJson(file, MAX_TRANSFER),
    result = Transfer.check(bundle);
  if (!result.ok) throw Error(result.error);
  return { ...result, sha256: hash(JSON.stringify(bundle)) };
}
function exportLegacy(store: SqliteStoreClass, file: string, info: SF.TransferInfo = {}, checkpoint: (stage: string) => void = () => {}) {
  // Write one record at a time within one snapshot. No database-sized IPC or JSON string.
  if (fs.existsSync(file)) throw Error('Choose a new export filename; existing files are not overwritten.');
  const temp = file + '.' + crypto.randomUUID() + '.pending',
    fd = fs.openSync(temp, 'wx');
  let bytes = 0;
  const write = (text: string) => {
    bytes += Buffer.byteLength(text);
    if (bytes > MAX_LEGACY) throw Error('Legacy backup exceeds the runtime JSON size limit. Use a native SQLite backup.');
    fs.writeFileSync(fd, text);
  };
  try {
    store.transaction(() => {
      const header = Backup.make({}, info);
      delete header.data;
      write(JSON.stringify(header).slice(0, -1) + ',"data":{');
      let firstRoot = true;
      for (const root of store.statement('SELECT key,kind FROM roots ORDER BY ordinal').iterate()) {
        write((firstRoot ? '' : ',') + JSON.stringify(root.key) + ':');
        firstRoot = false;
        if (root.kind === 'meta') write(JSON.stringify(store.get('@meta', root.key, true)!.value));
        else {
          write('[');
          let first = true;
          for (const row of store.statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal').iterate(root.key)) {
            write((first ? '' : ',') + JSON.stringify(store.get(root.key, row.id, true)!.value));
            first = false;
            checkpoint('record-written');
          }
          write(']');
        }
      }
      write('}}');
    });
    fs.fsyncSync(fd);
  } catch (error) {
    fs.closeSync(fd);
    try {
      fs.unlinkSync(temp);
    } catch {}
    throw error;
  }
  fs.closeSync(fd);
  // A hard link publishes exclusively; even a concurrent file creation cannot be overwritten.
  try {
    checkpoint('before-publish');
    try {
      fs.linkSync(temp, file);
    } catch (error) {
      if (!NO_LINKS.includes((error as NodeJS.ErrnoException).code || '')) throw error;
      renameNew(temp, file);
    }
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return { file, bytes };
}
// What a file system without hard links answers (FAT32 and exFAT, as on most USB sticks). A full disk or a file that exists is not in it.
const NO_LINKS = ['EISDIR', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL', 'UNKNOWN'];
// The finished file gets its name without a link. A rename would replace a file that is there, so the name is taken first with an empty file that can
// only be made when there is none (EEXIST otherwise); only that empty file is ever replaced.
function renameNew(temp: string, file: string) {
  fs.closeSync(fs.openSync(file, 'wx'));
  try {
    require('./db').renameSyncWithRetry(temp, file);
  } catch (error) {
    try {
      if (fs.statSync(file).size === 0) fs.unlinkSync(file);
    } catch {
      /* it is gone */
    }
    throw error;
  }
}
function restoreLegacy(file: string, destination: string) {
  const bundle = readJson(file, MAX_LEGACY),
    check = Backup.check(bundle);
  if (!check.ok) throw Error(check.error);
  // Apply the same legacy normalization as JSON restore, entirely in memory on copied data.
  const original = fs.readFileSync(file);
  if (hash(JSON.stringify(JSON.parse(original.toString('utf8').replace(/^\uFEFF/, '')))) !== hash(JSON.stringify(bundle)))
    throw Error('Backup changed while reading.');
  const Database = require('./db'),
    facade = { data: structuredClone(bundle.data) };
  Database.prototype.ensure.call(facade);
  require('./storage-space').check(destination, original.length * 8, 'Legacy backup restore');
  fs.mkdirSync(destination);
  writeNew(path.join(destination, 'original-backup.json'), original);
  const raw = path.join(destination, 'normalized.json');
  writeNew(raw, JSON.stringify(facade.data));
  require('./sqlite-migration').migrateCopy({ source: raw, destination: path.join(destination, 'recovery'), keepEmbeddedResume: true });
  const work = path.join(destination, 'restored');
  require('./sqlite-working').forkCopy(path.join(destination, 'recovery'), work);
  return { destination: work };
}
module.exports = {
  FORMAT,
  snapshotAside,
  MAX_TRANSFER,
  MAX_LEGACY,
  snapshot,
  restore,
  collect,
  dependencies,
  importItems,
  importFile,
  inspect,
  exportLegacy,
  restoreLegacy,
  verify,
  digest
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
