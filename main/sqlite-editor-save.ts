'use strict';
// Resolve revisions only on the first execution, inside the receipt transaction.
// A retry is checked against its original request before reaching this function.
const Records = require('./sqlite-records');
function apply(
  s: SF.SqliteWorkSession & { lapEligibility(input: unknown): void },
  { scope, operation, args }: any // any: untrusted IPC payload (the editor's save, checked here)
) {
  require('./sqlite-editor-generation').check(s, scope);
  if (!Array.isArray(args)) throw Error('Invalid editor save arguments.');
  const [entity, id, value] = args,
    expectedRevision = ['update', 'remove'].includes(operation) ? s.revision(entity, id) : undefined;
  const command = (name: string, input: object) => Records.commands[name](s, input);
  switch (operation) {
    case 'add':
      return command('addRecord', { entity, item: id });
    case 'update':
      if (entity === 'sessions') {
        if (value && Object.hasOwn(value, 'standings') && Object.keys(value).every(k => ['standings', 'correction', 'champ'].includes(k))) {
          // (2.4.0: a result corrected after it was saved; its championship tag stays as it is)
          command('correctResult', { sessionId: id, standings: value.standings, correction: value.correction || [], expectedRevision });
          return { recordId: id };
        }
        if (!value || Object.keys(value).length !== 1 || !Object.hasOwn(value, 'champ'))
          throw Error('Only championship awards and corrections may be edited on a saved session.');
        command('setChampionshipAwards', { edits: [{ sessionId: id, champ: value.champ, expectedRevision }] });
        return { recordId: id };
      }
      if (entity === 'laps') {
        s.lapEligibility({ lapId: id, flags: value, expectedRevision });
        return { recordId: id };
      }
      return command('updateRecord', { entity, recordId: id, patch: value, expectedRevision });
    case 'remove':
      if (!s.get(entity, id)) return { removed: true };
      command('removeRecord', { entity, recordId: id, expectedRevision });
      return { removed: true };
    case 'addCustomField':
      return command('addCustomDefinition', { entity, field: id, expectedRevision: s.revision('@meta', 'customFields') });
    case 'setCustomFieldGroup':
      return command('setCustomGroup', { entity, fieldId: id, group: value, expectedRevision: s.revision('@meta', 'customFields') });
    case 'removeCustomField':
      command('removeCustomDefinition', { entity, fieldId: id, expectedRevision: s.revision('@meta', 'customFields') });
      return { removed: true };
    default:
      throw Error('Unsupported editor save.');
  }
}
module.exports = { apply };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
