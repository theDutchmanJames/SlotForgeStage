'use strict';
import type { SqliteClient } from './sqlite-client.ts';
import type { Database as JsonDatabase } from './db.ts';
const Transfer = require('./transfer'),
  Backup = require('./backup'),
  Database = require('./db');
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
// Production remains JSON. This boundary also serves content-pack copies.
class JsonBulkStorage {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare db: JsonDatabase;
  constructor(db: JsonDatabase) {
    this.db = db;
  }
  assertExportTarget(file: string) {
    const normalized = (x: string) => (process.platform === 'win32' ? path.resolve(x).toLowerCase() : path.resolve(x));
    if ([this.db.file, this.db.settingsPath, this.db.resumeFile()].some(x => normalized(x) === normalized(file)))
      throw Error('Choose a separate export file, not an active database or recovery file.');
  }
  collect(picks: unknown, deps = true, info: unknown = {}) {
    return Transfer.collect(this.db.data, picks, deps, info);
  }
  createPack(picks: unknown, manifest: unknown, themes: unknown, version: unknown) {
    return require('./contentpacks').create(this.db.data, picks, manifest, themes, version);
  }
  dependencies(picks: unknown) {
    return Transfer.dependencies(this.db.data, picks);
  }
  async importItems(bundle: unknown) {
    await this.db.fileIdle();
    return Transfer.apply(this.db, bundle);
  }
  async backup(file: string, info: unknown = {}) {
    this.assertExportTarget(file);
    await this.db.writesIdle();
    Database.writeChunksSync(file, this.backupChunks(info));
    return { saved: true, path: file };
  }
  // (audit 2026-11) the backup as pieces of text: the head, the data in the pieces the database writes its own file in (the texts of items that did not change are
  // reused), and the end. One JSON.stringify of the whole collection froze the app for seconds and fails above about 512 MB (the longest string of V8).
  backupChunks(info: unknown = {}) {
    const meta = JSON.stringify({ ...Backup.make(null, info), data: undefined });
    return [meta.slice(0, -1) + ',"data":', ...this.db.fileChunks().chunks, '}'];
  }
  async safetyCopy() {
    await this.db.writesIdle();
    const file = path.join(path.dirname(this.db.file), 'slotforge-stage.before-restore-' + crypto.randomUUID() + '.json');
    // Include current settings, not a potentially older main-file copy. Never swallow failure.
    const fd = fs.openSync(file, 'wx');
    try {
      try {
        for (const c of this.backupChunks()) for (const s of Database.slicesOf(c)) Database.writeAll(fd, s); // (audit 2026-11: in pieces)
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch (x) {
      fs.rmSync(file, { force: true }); // (a half copy must not look like a good one)
      throw x;
    }
    return file;
  }
  async restore(bundle: any) {
    // any: parsed JSON, checked by Backup.check
    const c = Backup.check(bundle);
    if (!c.ok) throw Error(c.error);
    await this.db.sw.whenIdle();
    this.db.replaceAll(bundle.data);
  } // (2.2.5: no settings write on its way, so the restore writes the settings at once or fails as a whole)
}
class SqliteBulkStorage {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare client: SqliteClient;
  constructor(client: SqliteClient) {
    this.client = client;
  }
  collect(picks: unknown, deps = true, info: unknown = {}) {
    return this.client.bulkCollect(picks, deps, info);
  }
  dependencies(picks: unknown) {
    return this.client.bulkDependencies(picks);
  }
  async createPack(picks: Record<string, unknown> | null | undefined, manifest: unknown, themes: unknown, version: string) {
    const Packs = require('./contentpacks');
    if (!picks || Object.keys(picks).some(e => !Packs.ENTITIES.includes(e))) throw Error('Unsupported content type.');
    const bundle = (await this.collect(picks, true)) as { items: unknown };
    return Packs.validate({ format: Packs.FORMAT, apiVersion: 1, manifest, items: bundle.items, themes: themes || [] }, version);
  }
  importItems(bundle: unknown, { commandId }: SF.SqliteWriteOptions) {
    return this.client.command({ id: commandId, type: 'importItems', bundle });
  }
  backup(destination: unknown, info: unknown = {}) {
    return this.client.backupSnapshot(destination, info);
  }
  restore(source: unknown, destination: unknown) {
    return this.client.restoreSnapshot(source, destination);
  }
}
module.exports = { JsonBulkStorage, SqliteBulkStorage };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
