'use strict';
const field = (f: SF.SharedFieldDefinition) => ({
  ...f,
  type: f.type === 'choice' ? 'list' : f.type === 'notes' ? 'text' : f.type === 'yesno' ? 'list' : f.type,
  options: f.type === 'yesno' ? ['Yes', 'No'] : f.options,
  shared: true
});
const localField = (client: SF.SharedLibraryReadClient, f: SF.SharedFieldDefinition) =>
  f.legacy?.sourceId === client.installationId ? f.legacy.fieldId : f.id;
async function definitions(client: SF.SharedLibraryReadClient) {
  return (await client.handle.customSchema()).definitions.map((f: SF.SharedFieldDefinition) => ({
    ...field(f),
    id: localField(client, f),
    canonicalId: f.id
  }));
}
async function hydrate(client: SF.SharedLibraryReadClient, car: { id: string }) {
  const [custom, service] = await Promise.all([client.handle.customRead({ carId: car.id }), client.handle.serviceRead({ carId: car.id })]);
  const ids = new Map<string, string | undefined>(custom.definitions.map((f: SF.SharedFieldDefinition) => [f.id, localField(client, f)]));
  return {
    custom: Object.fromEntries(Object.entries(custom.values).map(([k, v]) => [ids.get(k) || k, v])),
    serviceDate: service.service.lastServicedAt || '',
    servicesDone: service.service.servicesDone,
    lapsDriven: service.service.lapsDriven,
    lapsSinceService: service.service.lapsSinceService
  };
}
async function write(
  client: SF.SharedLibraryReadClient & { stateSave(method: string, input: unknown): Promise<any> }, // any: the journal's answer (the saved row, with the library's receipt)
  definition: unknown,
  old: { id: string; revision?: number } | null | undefined,
  operationId: unknown
) {
  const s = await client.status(),
    r = await client.stateSave('customDefinitionWrite', {
      databaseId: s.databaseId,
      recoveryId: s.recoveryId,
      ...(operationId ? { operationId } : {}),
      ...(old ? { fieldId: old.id } : {}),
      expectedRevision: old?.revision || 0,
      definition
    });
  if (r.state !== 'committed') throw Error(r.error || 'The field save is retained. Check Save history before repeating it.');
  return field(r.receipt.field);
}
async function classes(
  base: any, // any: the local repository (data-repository.ts or the SQLite one)
  client: SF.SharedLibraryReadClient
) {
  const rows = await base.list('raceclasses');
  let offset = 0,
    token;
  do {
    const p = await client.handle.timingRead({ kind: 'classes', offset, limit: 100, ...(token ? { token } : {}) });
    token = p.token;
    for (const { label } of p.rows)
      if (!rows.some((r: SF.RaceClass) => r.name === label))
        rows.push({
          id: 'shared-class-' + require('node:crypto').createHash('sha256').update(label).digest('hex'),
          name: label,
          color: '#8b86d9',
          icon: 'flag',
          shared: true
        });
    offset = p.nextOffset;
  } while (offset !== null);
  return rows;
}
module.exports = { definitions, hydrate, write, classes };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
