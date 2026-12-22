'use strict';
import type { ResourceStore } from './resource-store.ts';
const { randomUUID } = require('node:crypto');
const { SqliteCompatibilityReads } = require('./compatibility-read');
const Repository = require('./sqlite-repository');
const json = (value: unknown) => JSON.parse(JSON.stringify(value));
// Renderer-facing results with the worker's typed mutation/receipt contracts.
class SqliteAppRepository extends SqliteCompatibilityReads {
  constructor(
    client: unknown,
    { resources, afterSession = async () => {} }: { resources?: ResourceStore; afterSession?: () => Promise<void> } = {}
  ) {
    super(client);
    this.commands = new Repository(client);
    this.resources = resources;
    this.afterSession = afterSession;
    this.tail = Promise.resolve();
    this.pending = 0;
    this.stopping = false;
  }
  queue<T>(fn: () => T | PromiseLike<T>) {
    if (this.stopping) return Promise.reject(Error('Storage is shutting down.'));
    if (this.pending >= 32) return Promise.reject(Error('Storage queue is full.'));
    this.pending++;
    const job = this.tail
      .catch(() => {})
      .then(fn)
      .finally(() => this.pending--);
    this.tail = job;
    return job;
  }
  idle() {
    return this.tail.catch(() => {});
  }
  stop() {
    this.stopping = true;
  }
  version(entity: string, id: string) {
    return this.client.revision(entity, id);
  }
  editorScope() {
    return this.client.editorScope();
  }
  editorSave(request: unknown) {
    const input = json(request);
    return this.queue(async () => {
      let result;
      try {
        result = await this.client.command({ ...input, type: 'editorSave' });
      } catch (error: unknown) {
        if ((error as { code?: string }).code === 'EDITOR_GENERATION_CHANGED')
          return { ok: false, error: (error as Error).message, code: (error as { code?: string }).code, retain: true };
        // Only a readable, absent receipt proves this attempt did not commit.
        // Worker loss, timeout and lost acknowledgements retain the caller's ID.
        if (!(await this.client.receipt(input.id))) return { ok: false, error: String((error as Error).message || error) };
        throw error;
      }
      const value = ['add', 'update'].includes(input.operation) ? await this.get(input.args[0], result.recordId) : result.field;
      return { ok: true, value };
    });
  }
  add(entity: string, value: unknown) {
    const item = json(value),
      commandId = randomUUID();
    return this.queue(async () => {
      const result = await this.commands.add(entity, item, { commandId });
      return this.get(entity, result.recordId);
    });
  }
  update(entity: string, id: string, value: unknown) {
    const patch = json(value),
      commandId = randomUUID();
    return this.queue(async () => {
      const expectedRevision = await this.version(entity, id);
      if (entity === 'sessions') {
        const keys = Object.keys(patch);
        if (Object.hasOwn(patch, 'standings') && keys.every(k => ['standings', 'correction', 'champ'].includes(k)))
          // (2.4.0: a result corrected after it was saved; its championship tag stays as it is)
          await this.commands.execute(commandId, 'correctResult', {
            sessionId: id,
            standings: patch.standings,
            correction: patch.correction || [],
            expectedRevision
          });
        else if (keys.length !== 1 || !Object.hasOwn(patch, 'champ'))
          throw Error('Only championship awards and corrections may be edited on a saved session.');
        else await this.commands.awards([{ sessionId: id, champ: patch.champ, expectedRevision }], { commandId });
      } else if (entity === 'laps')
        await this.commands.execute(commandId, 'setLapEligibility', { lapId: id, flags: patch, expectedRevision });
      else await this.commands.update(entity, id, patch, { commandId, expectedRevision });
      return this.get(entity, id);
    });
  }
  libraryResult(sessionId: unknown, action: unknown) {
    const commandId = randomUUID();
    return this.queue(async () => (await this.commands.execute(commandId, 'libraryResult', { sessionId, action }))?.changed === true);
  }
  remove(entity: string, id: string) {
    const commandId = randomUUID();
    return this.queue(async () => {
      const before = await this.client.snapshot(entity, id);
      if (!before.record) return;
      await this.commands.remove(entity, id, { commandId, expectedRevision: before.revision });
    });
  }
  mergeDrivers(fromId: string, intoId: string) {
    const commandId = randomUUID();
    return this.queue(async () => {
      const [from, into] = await Promise.all([this.client.snapshot('drivers', fromId), this.client.snapshot('drivers', intoId)]);
      return this.commands.mergeDrivers(fromId, intoId, {
        commandId,
        expectedFromRevision: from.revision,
        expectedIntoRevision: into.revision
      });
    });
  }
  removeSession(id: string) {
    return this.remove('sessions', id);
  }
  affectedSharedSessions(entity: string, id: string) {
    return this.client.request('affectedSharedSessions', entity, id);
  }
  attachSharedHistory(input: unknown) {
    return this.queue(() => this.client.command({ ...json(input), id: randomUUID(), type: 'attachSharedHistory' }));
  }
  importSharedPrepared(input: unknown) {
    return this.queue(() => this.client.command({ ...json(input), type: 'importSharedPrepared' }));
  }
  saveSession(value: SF.NewSession, rows: SF.NewLap[]) {
    const session = json(value),
      laps = json(rows),
      commandId = randomUUID();
    return this.queue(async () => {
      if (session.resourceRunId && !this.resources) throw Error('Resource storage is not ready.');
      const id = session.resourceRunId
        ? await this.resources.saveSession(session, laps)
        : (await this.commands.saveSession(session, laps, { commandId })).sessionId;
      await this.afterSession();
      return id;
    });
  }
  addCustomField(entity: string, value: SF.CustomFieldDef) {
    const field = json(value),
      commandId = randomUUID();
    return this.queue(
      async () =>
        (await this.commands.addCustomField(entity, field, { commandId, expectedRevision: await this.version('@meta', 'customFields') }))
          .field
    );
  }
  setCustomFieldGroup(entity: string, id: string, group: string) {
    const commandId = randomUUID();
    return this.queue(
      async () =>
        (
          await this.commands.setCustomFieldGroup(entity, id, group, {
            commandId,
            expectedRevision: await this.version('@meta', 'customFields')
          })
        ).field
    );
  }
  removeCustomField(entity: string, id: string) {
    const commandId = randomUUID();
    return this.queue(async () => {
      await this.commands.removeCustomField(entity, id, { commandId, expectedRevision: await this.version('@meta', 'customFields') });
    });
  }
  localCars() {
    return this.collect('slotcars', 'cars');
  }
}
for (const name of [
  'homeStatistics',
  'homeSessions',
  'raceSeason',
  'raceCharts',
  'raceInputs',
  'editorRead',
  'referencePage',
  'referenceDetails',
  'historyReferences',
  'historyKnown',
  'historyPage',
  'historySession',
  'carStatistics',
  'driverProgress',
  'catalogue',
  'cataloguePicture'
])
  SqliteAppRepository.prototype[name] = function (...args: unknown[]) {
    return this.client[name](...args);
  };
module.exports = SqliteAppRepository;
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
