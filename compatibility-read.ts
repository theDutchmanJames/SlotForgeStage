'use strict';
import type { SqliteClient } from './sqlite-client.ts';
// Deliberately separate from SqliteRepository's revision-bearing command contract.
// This matches the old renderer-facing read shapes, including embedded media.
const MAX_ROWS = 100000,
  MAX_BYTES = 256 * 1024 * 1024;
class SqliteCompatibilityReads {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare client: SqliteClient;
  constructor(client: SqliteClient) {
    this.client = client;
  }
  // (audit 2.2.5) a collection that changed between two pages is read again from the start, a few times
  async collect(entity: string, mode: string) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.collectOnce(entity, mode);
      } catch (error: unknown) {
        if ((error as { code?: unknown } | null | undefined)?.code !== 'CATALOGUE_CHANGED' || attempt >= 4) throw error;
      }
    }
  }
  async collectOnce(entity: string, mode: string) {
    const items = [];
    let cursor = null,
      bytes = 0;
    do {
      const page = (await this.client.compatibilityRead('page', entity, {
        mode,
        cursor
      })) as { bytes: number; items: unknown[]; next: unknown }; // (the worker's page of the collection)
      bytes += page.bytes;
      if (bytes > MAX_BYTES || items.length + page.items.length > MAX_ROWS)
        throw Error('This collection is too large for a compatibility list. Use a paged or targeted view.');
      items.push(...page.items);
      cursor = page.next;
    } while (cursor);
    return items;
  }
  list(entity: string) {
    return this.collect(entity, 'full');
  }
  choices(entity: string) {
    return this.collect(entity, 'choices');
  }
  transferChoices(entity: string) {
    return this.collect(entity, 'transfer');
  }
  get(entity: string, id: string) {
    return this.client.compatibilityRead('get', entity, id);
  }
  customFields(entity: string) {
    return this.client.compatibilityRead('custom', entity);
  }
  linkedLaps(entity: string, id: string) {
    return this.client.compatibilityRead('linked', entity, id);
  }
}
module.exports = { SqliteCompatibilityReads, MAX_ROWS, MAX_BYTES };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
