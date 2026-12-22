'use strict';
import type { SqliteRepository } from './sqlite-repository.ts';
import type { Database } from './db.ts';
const { randomUUID, createHash } = require('node:crypto'),
  Resources = require('./renderer/resources');
const copy = <T>(x: T) => structuredClone(x);
class JsonResources {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare db: Database;
  constructor(db: Database) {
    this.db = db;
  }
  ledger() {
    return this.db.data.resourceLedger || { v: 1, accounts: {}, runs: {}, history: [], checkpoint: null };
  }
  revision() {
    return createHash('sha256').update(JSON.stringify(this.ledger())).digest('hex');
  }
  async read() {
    return { ledger: copy(this.ledger()), revision: this.revision() };
  }
  async begin(id: string, context: unknown) {
    const { ledger, revision } = await this.read();
    if (ledger.checkpoint) throw Error('Resume or discard the unfinished resource race first.');
    return {
      state: Resources.prepare(
        this.db.list('resourcesystems').find((p: SF.ResourceSystem) => p.id === id),
        context,
        ledger
      ),
      revision
    };
  }
  async write(next: unknown, expectedRevision: string) {
    if (expectedRevision !== this.revision()) throw Error('Resource ledger changed. Reload the saved race before continuing.');
    const old = this.db.data.resourceLedger;
    this.db.data.resourceLedger = next;
    try {
      await this.db.commit();
    } catch (e) {
      this.db.data.resourceLedger = old;
      throw e;
    }
  }
  async checkpoint(snapshot: unknown, { expectedRevision }: { expectedRevision: string }) {
    await this.write(require('./resource-checkpoint').applyCheckpoint(this.ledger(), snapshot), expectedRevision);
  }
  async clear(runId: string, { expectedRevision }: { expectedRevision: string }) {
    const next = copy(this.ledger());
    if (next.checkpoint?.race?.resources?.runId !== runId) throw Error('Resource checkpoint belongs to another run or is already closed.');
    const run = Object.hasOwn(next.runs, runId) && next.runs[runId];
    if (next.v !== 1 || !run || typeof run !== 'object' || !Number.isSafeInteger(run.count) || run.count < 0)
      throw Error('Invalid resource run state.');
    run.closed = true;
    next.checkpoint = null;
    await this.write(next, expectedRevision);
  }
  async finalize(session: { resourceRunId?: unknown }, laps: SF.NewLap[]) {
    const old = this.db.list('sessions').find((s: SF.Session) => s.resourceRunId === session.resourceRunId);
    if (old) {
      await this.db.saved();
      return old.id;
    }
    return this.db.saveSessionAsync(session, laps);
  }
}
class SqliteResources {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare repo: any; // any: a SqliteRepository (sqlite-repository.ts), used untyped: its commands take the page's input as it comes (the worker checks it) and its replies are the worker's (unknown), read by field here
  constructor(repository: SqliteRepository) {
    this.repo = repository;
  }
  read() {
    return this.repo.resources();
  }
  begin(id: string, context: unknown) {
    return this.repo.beginResources(id, context);
  }
  checkpoint(snapshot: unknown, options: unknown) {
    return this.repo.checkpoint(snapshot, options);
  }
  clear(id: string, options: unknown) {
    return this.repo.clearResources(id, options);
  }
  async finalize(session: unknown, laps: unknown, { expectedRevision, commandId }: SF.SqliteWriteOptions) {
    return (await this.repo.saveSession(session, laps, { commandId, expectedResourceRevision: expectedRevision })).sessionId;
  }
}
module.exports = { JsonResources, SqliteResources, commandId: randomUUID };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
