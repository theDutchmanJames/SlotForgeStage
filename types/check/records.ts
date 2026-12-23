// Checks of the shared types (tsconfig.types.json): what they allow, and (marked @ts-expect-error) what they must refuse. Never built or run.
const car: SF.Slotcar = { id: 'c1', brand: 'NSR', model: 'Mosler MT900R', scale: '1:32' };
const setup: SF.RaceSetup = { id: 's1', sessionType: 'ladder', qualifySessions: '2' }; // (a number may be the text of one)
// @ts-expect-error a session type that does not exist
const wrong: SF.RaceSetup = { id: 's2', sessionType: 'sprint' };
// @ts-expect-error every record has an id
const noId: SF.Driver = { name: 'Sven' };
const track: SF.Track = { id: 't1', lanes: '2', stagingMm: 2 };
const extra: unknown = car.lapsDriven; // (a field schema.js does not list is unknown)
const row: SF.Standing = { pos: 1, driverId: 'd1', carId: 'c1', lane: 0, laps: 4, best: 1087 };
const session: SF.Session = { id: 'r1', sessionType: 'ladder', trackId: 't1', standings: [row] };
// @ts-expect-error a pass has a time
const lap: SF.Lap = { id: 'l1', driverId: 'd1' };
const byName: SF.Records['slotcars'] = car;
const entity: SF.Entity = 'racesetups';
// @ts-expect-error not a kind of record
const notEntity: SF.Entity = 'cars';
void [setup, wrong, noId, track, extra, session, lap, byName, entity, notEntity];

// window.api (types/renderer/api.d.ts)
async function apiChecks(): Promise<void> {
  const cars: SF.Slotcar[] = await api.list('slotcars');
  const one: SF.Driver | null = api.getRecord ? await api.getRecord('drivers', 'd1') : null;
  const added: SF.Track = await api.add('tracks', { name: 'Club Strip', lanes: 2 });
  await api.update('slotcars', 'c1', { model: 'Audi R8' });
  // @ts-expect-error the scale of a car is text (1:32), not a number
  await api.update('slotcars', 'c1', { scale: 132 });
  const id: string = await api.saveSession({ sessionType: 'ladder', standings: [] }, [{ time: 1087 }]);
  // @ts-expect-error standings are a list of rows
  await api.saveSession({ standings: 'none' }, []);
  const stored: SF.Lap[] = await api.list('laps');
  const lapId: string = stored[0].id; // (a saved pass has its id)
  const pic: string | null = await api.cataloguePicture('slotcars', 'c1', 'rev');
  // @ts-expect-error a phone has no getRecord: check for it first
  await api.getRecord('drivers', 'd1');
  const epoch: number | undefined = api.writeEpoch?.();
  const loose: Promise<any> = api.pluginTimingList(); // any: a method not typed by hand yet (api-generated.d.ts): its answer stays loose
  // @ts-expect-error the page checks for pluginsList (a phone has none): optional
  api.pluginsList();
  void [cars, one, added, id, pic, epoch, loose, lapId];
}
void apiChecks;
