// Serialize resource recovery through an explicit asynchronous storage boundary.
const { JsonResources, commandId } = require('./resource-backends');
class ResourceStore {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare backend: any; // any: one of two backends (resource-backends.ts JsonResources or SqliteResources) whose methods take different options (the SQLite ones a commandId too), so no one type takes this file's calls
  declare pending: number;
  declare tail: Promise<unknown>;
  constructor(db: unknown, { backend }: { backend?: ResourceStore['backend'] } = {}) {
    this.backend = backend || new JsonResources(db);
    this.tail = Promise.resolve();
    this.pending = 0;
  }
  queue<T>(fn: () => T | PromiseLike<T>) {
    this.pending++;
    const p = this.tail
      .catch(() => {})
      .then(fn)
      .finally(() => {
        this.pending--;
      });
    this.tail = p;
    return p;
  }
  async idle() {
    await this.tail.catch(() => {});
  }
  begin(profileId: string, context: unknown) {
    context = structuredClone(context);
    return this.queue(async () => (await this.backend.begin(profileId, context)).state);
  }
  read() {
    return this.queue(async () => (await this.backend.read()).ledger);
  }
  save(snap: unknown) {
    snap = structuredClone(snap);
    const id = commandId();
    return this.queue(async () => {
      const { revision } = await this.backend.read();
      await this.backend.checkpoint(snap, { commandId: id, expectedRevision: revision });
      return true;
    });
  }
  saveSession(session: SF.NewSession, laps: SF.NewLap[]) {
    session = structuredClone(session);
    laps = structuredClone(laps);
    const id = commandId();
    return this.queue(async () => {
      const { revision } = await this.backend.read();
      return this.backend.finalize(session, laps, { commandId: id, expectedRevision: revision });
    });
  }
  clear() {
    const id = commandId();
    return this.queue(async () => {
      const { ledger, revision } = await this.backend.read(),
        runId = ledger.checkpoint?.race?.resources?.runId;
      if (runId) await this.backend.clear(runId, { commandId: id, expectedRevision: revision });
      return true;
    });
  }
}
module.exports = ResourceStore;
export type { ResourceStore }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the class is exported as a type for the files that require it)
