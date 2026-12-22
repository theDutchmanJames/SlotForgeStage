'use strict';
// 2.4.0: the Track, Driver and Team editors as sheets (renderer/database/sheets.js, schema.js rails, database.js, SlotForgeRestyle.md "Track Sheet", "Driver
// Sheet", "Team Sheet"): the words of the header and the rail, the lane strip instead of a list of lengths, a box per sector name, the record from the saved
// results, the More menu, the question when a driver is deleted (Retire or Merge first, the name typed), and lane boxes in a race setup.
const test = require('node:test'),
  assert = require('node:assert/strict');
(global as typeof globalThis & { Speed: unknown }).Speed = require('../renderer/speed.js');
const S = require('../renderer/database/sheets.js');
const schema = require('../schema.js');
const { code, has } = require('./source.cjs');

const strip = {
  name: 'Clubhouse Strip',
  lanes: 2,
  scale: '1:24',
  timedFt: '660',
  beamRoles: ['prestage', 'stage', 's60', 's330', 'trapIn', 'finish']
};

test('the header and the rail of a strip, a racer and a team (SlotForge Stage: the strip is the entity tracks)', () => {
  const d = S.describe('tracks', strip, {});
  assert.deepEqual(
    d.pills.map((p: { text: string }) => p.text),
    ['1:24', '1/8 mile', '2 lanes', '6 beams']
  );
  assert.equal(d.say[0].t, '1/8 mile at 1:24: 8.38 m timed, Left and Right, 6 beams a lane.');
  assert.deepEqual(d.ready, { ok: true, text: 'Ready to race' });
  assert.deepEqual(S.describe('tracks', { lanes: 1 }, {}).ready, { ok: false, text: 'Give it a name' });
  const r = S.rail('tracks', { ...strip, posFinish: 8400, stagingMm: 300 }, {});
  assert.equal(r.basics.rail, '1:24 · 1/8 mile · 2 lanes');
  assert.equal(r.beams.rail, '6 beams · 1 placed by hand');
  assert.equal(r.room.rail, 'staging 300 mm');
  assert(S.trackSvg({ lanes: 1 }).includes('#2f9fc5') && !S.trackSvg({ lanes: 1 }).includes('#76a747'), 'one lane: only the Left lane is drawn');
  const dr = S.describe(
    'drivers',
    { name: 'Anna', callsign: 'ann', flag: 'NL', retired: 'retired' },
    { country: (c: string) => (c === 'NL' ? 'Netherlands' : '') }
  );
  assert.deepEqual(
    dr.pills.map((p: { text: string }) => p.text),
    ['ANN', 'Netherlands']
  );
  assert.deepEqual(dr.ready, { ok: false, text: 'Retired' });
  assert.equal(dr.say.map((p: { t: string }) => p.t).join(''), 'Anna shows as ANN on the timing tower.');
  assert.equal(S.rail('drivers', { name: 'Anna', driverType: 'virtual' }, {}).virtualrival, undefined, 'no Rival Setup section (SlotForge Stage)');
  const tm = S.describe('teams', { name: 'QA Racing' }, { members: () => ['a', 'b'] });
  assert.equal(tm.pills[0].text, '2 drivers');
  assert.deepEqual(S.describe('teams', { name: 'QA Racing' }, { members: () => [] }).ready, { ok: false, text: 'No drivers yet' });
});

test('the record from the saved results: races, wins, best lap and its track, laps, track records', () => {
  const sessions = [
    {
      trackId: 't1',
      trackName: 'Club Oval',
      sessionType: 'race',
      date: '2026-10-01',
      standings: [
        { driverId: 'a', pos: 1, best: 5000, laps: 10, driverName: 'Anna' },
        { driverId: 'b', pos: 2, best: 5100, laps: 10, driverName: 'Bjorn' }
      ]
    },
    {
      trackId: 't2',
      trackName: 'Test Oval',
      sessionType: 'practice',
      date: '2026-09-01',
      standings: [{ driverId: 'a', pos: 1, best: 1206, laps: 4, driverName: 'Anna' }]
    },
    {
      trackId: 't1',
      trackName: 'Club Oval',
      sessionType: 'race',
      date: '2026-11-01',
      standings: [{ driverId: 'b', pos: 1, best: 5200, laps: 9 }]
    }
  ];
  assert.deepEqual(S.recordOf('drivers', 'a', sessions), {
    races: 2,
    wins: 1,
    best: 1206,
    bestTrack: 'Test Oval',
    laps: 14,
    first: '2026-09-01',
    records: 2,
    holder: ''
  });
  const t = S.recordOf('tracks', 't1', sessions);
  assert.equal(t.races, 2);
  assert.equal(t.best, 5000);
  assert.equal(t.holder, 'Anna');
  assert(S.recordHtml('drivers', 'Anna', S.recordOf('drivers', 'a', sessions)).includes('2 track records'));
  assert(S.recordHtml('drivers', 'Zed', S.recordOf('drivers', 'z', sessions)).includes('Zed has no saved race yet.'));
});

test('Delete a driver: what goes, Retire and Merge first, Delete only with the name typed', () => {
  const h = S.deleteDriverHtml('Anna', { races: 17, laps: 230, records: 2 });
  assert(
    h.includes('<h3>Delete Anna?</h3>') && h.includes('<small>Races</small><b>17</b>') && h.includes('<small>Track records</small><b>2</b>')
  );
  assert(h.indexOf('data-del-pick="retire"') < h.indexOf('data-del-pick="merge"'));
  assert(h.includes('data-del-pick="delete" disabled'));
  assert(S.nameMatches(' anna ', 'Anna') && !S.nameMatches('Ann', 'Anna') && !S.nameMatches('', ''));
  assert(!S.deleteDriverHtml('New', { races: 0, laps: 0, records: 0 }).includes(' disabled>'), 'a driver without results needs no name');
  const mgr = code('renderer/database/manager.js');
  assert(has(mgr, "if (pick === 'retire') return garageRetire([it], true);"));
  assert(has(mgr, 'manager.act = gxAct;'));
});

test('the sheets: rails in the schema, the controls over the fields, More, lane boxes in a race setup', () => {
  assert.deepEqual(
    schema.tracks.rail.map((x: { id: string }) => x.id),
    ['basics', 'beams', 'room', 'extras']
  );
  assert.deepEqual(schema.tracks.used, { entity: 'racesetups', key: 'track' });
  assert.deepEqual(
    schema.drivers.rail.map((x: { id: string }) => x.id),
    ['basics', 'personal', 'avatar']
  );
  assert.deepEqual(
    schema.teams.rail.map((x: { id: string }) => x.id),
    ['basics', 'picture']
  );
  assert(
    S.moreHtml('drivers', { id: 'a' }).includes('data-sheet-act="merge"') &&
      S.moreHtml('drivers', { id: 'a', retired: 'retired' }).includes('Back to racing')
  );
  assert.equal(S.moreHtml('tracks', null), '', 'a new track has no More');
  assert.equal(S.joinList(['15.4', '', '16', '', '']), '15.4, , 16');
  const db = code('renderer/database.js');
  assert(has(db, 'sheetUpdate = DbSheet.wire(dlg, e, {'));
  assert(!db.includes('swapMomentsDist'), 'no driver swaps (SlotForge Stage)');
  assert(has(code('renderer/systemsheet.js'), '.rsform:not(.sy):not(.ts-sheet)'));
  assert(has(code('renderer/index.html'), '<script src="database/sheets.js"></script>'));
});
