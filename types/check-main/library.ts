// Checks of the car library's types (vendor/slotforge-library/index.d.cts) the way the main process uses them: type-only import, a typed require.
// Part of tsconfig.main.json, never built or run.
import type { OpenOptions, Handle } from '../../vendor/slotforge-library/index.cjs';
const library: typeof import('../../vendor/slotforge-library/index.cjs') = require('../../vendor/slotforge-library/index.cjs');
const options: OpenOptions = {
  application: 'SlotForge Timing',
  installationId: 'qa-1',
  sharedRoot: 'C:/tmp/shared',
  legacyProfiles: ['C:/tmp/p']
};
async function check(): Promise<void> {
  const handle: Handle = await library.open(options);
  await handle.catalogue({ limit: 1 });
  await handle.car('c1');
  await handle.close();
  const v: string = library.version;
  // @ts-expect-error open needs the application
  await library.open({ installationId: 'x' });
  void v;
}
void check;
