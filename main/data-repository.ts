'use strict';
import type { Database } from './db.ts';

// Application boundary during the storage conversion. Legacy full-list reads
// remain explicit; writes still use the established JSON domain operations.
// This is not a second database, transaction engine or network patch endpoint.
class DataRepository {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare db: Database;
  constructor(db: Database) {
    this.db = db;
  }
  list(entity: string, options?: SF.ListOptions | null) {
    const rows = this.db.list(entity);
    return options?.light === true ? require('./compatibility-read').withoutMedia(rows) : rows;
  }
  choices(entity: string) {
    return this.db.list(entity).map((r: SF.RecordBase) => ({ id: r.id, name: r.name || 'Untitled' }));
  }
  transferChoices(entity: string) {
    const keys = entity === 'sessions' ? ['setupName', 'date'] : require('./schema')[entity]?.title;
    if (!keys) throw Error('Unknown item type.');
    return this.db.list(entity).map((r: SF.RecordBase) => ({
      id: r.id,
      ...Object.fromEntries(keys.filter((k: string) => r[k] !== undefined).map((k: string) => [k, r[k]]))
    }));
  }
  editorRead(kind: string, entity: string, value: unknown) {
    return require('./editor-read').read(require('./editor-read').jsonSource(this.db), kind, entity, value);
  }
  referencePage(entity: string, options: unknown) {
    return require('./reference-read').jsonPage(this.db, entity, options);
  }
  dragPasses(query: unknown) {
    return require('./drag-passes').jsonPasses(this.db, query);
  }
  catalogue(entity: string, options: unknown) {
    return require('./catalogue-read').jsonPage(this.db, entity, options);
  }
  cataloguePicture(entity: string, id: string, revision: string) {
    return require('./catalogue-read').jsonPicture(this.db, entity, id, revision);
  }
  get(entity: string, id: string) {
    return this.db.getRecord(entity, id);
  }
  linkedLaps(entity: string, id: string) {
    return this.db.linkedLaps(entity, id);
  }
  customFields(entity: string) {
    return this.db.listCustomFields(entity);
  }
  // (audit 2.2.5) a background write that fails takes the change back (db.guard / takeUndo)
  async undone(change: () => unknown) {
    const result = change(),
      undo = this.db.takeUndo?.();
    try {
      await this.db.saved();
    } catch (x) {
      if (undo) undo();
      throw x;
    }
    return result;
  }
  async add(entity: string, item: Record<string, unknown>) {
    return this.undone(() => this.db.add(entity, item));
  }
  async update(entity: string, id: string, patch: any) {
    // any: untrusted IPC payload (a patch from the page)
    return this.undone(() => this.db.update(entity, id, patch));
  }
  async remove(entity: string, id: string) {
    if (entity === 'sessions') return this.removeSession(id);
    await this.undone(() => this.db.remove(entity, id));
  } // (a session takes its laps and the cars' lap counters with it, as on SQLite)
  async mergeDrivers(fromId: string, intoId: string) {
    return this.undone(() => this.db.mergeDrivers(fromId, intoId));
  }
  async saveSession(session: SF.NewSession, laps: SF.NewLap[]) {
    return this.db.saveSessionAsync(session, laps);
  }
  async correctPass(sessionId: string, input: unknown) {
    return this.undone(() => this.db.correctPass(sessionId, input));
  }
  async removeSession(id: string) {
    await this.undone(() => this.db.removeSession(id));
  }
  async addCustomField(entity: string, field: SF.DbCustomFieldInput) {
    return this.undone(() => this.db.addCustomField(entity, field));
  }
  async removeCustomField(entity: string, id: string) {
    await this.undone(() => this.db.removeCustomField(entity, id));
  }
  async setCustomFieldGroup(entity: string, id: string, group: string) {
    return this.undone(() => this.db.setCustomFieldGroup(entity, id, group));
  }
}

module.exports = DataRepository;
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
