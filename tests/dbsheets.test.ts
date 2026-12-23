'use strict';
// 2.4.0: the Track, Driver and Team editors as sheets (renderer/database/sheets.js, schema.js rails, database.js, SlotForgeRestyle.md "Track Sheet", "Driver
// Sheet", "Team Sheet"): the words of the header and the rail, the lane strip instead of a list of lengths, the record from the saved
// passes, the More menu, and the question when a racer is deleted (Retire or Merge first, the name typed).
const test = require('node:test'),
  assert = require('node:assert/strict');
(global as typeof globalThis & { Speed: unknown }).Speed = require('../renderer/speed.js');
const S = require('../renderer/database/sheets.js');
const schema = require('../main/schema.js');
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
  assert(
    S.trackSvg({ lanes: 1 }).includes('#2f9fc5') && !S.trackSvg({ lanes: 1 }).includes('#76a747'),
    'one lane: only the Left lane is drawn'
  );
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
  assert.equal(dr.say.map((p: { t: string }) => p.t).join(''), 'Anna shows as ANN where a screen shows callsigns.');
  assert.equal(
    S.rail('drivers', { name: 'Anna', driverType: 'virtual' }, {}).virtualrival,
    undefined,
    'no Rival Setup section (SlotForge Stage)'
  );
  const tm = S.describe('teams', { name: 'QA Racing' }, { members: () => ['a', 'b'] });
  assert.equal(tm.pills[0].text, '2 racers');
  assert.deepEqual(S.describe('teams', { name: 'QA Racing' }, { members: () => [] }).ready, { ok: false, text: 'No racers yet' });
});

test('the record from the saved passes: events, passes, wins, low ET, the first day; the racer of a strip record', () => {
  const pass = (driverId: string, driverName: string, trackId: string, eventId: string, etUs: number, date: string, winner = false) => ({
    id: `${driverId}${eventId}${etUs}`,
    kind: 'pass',
    runId: `${eventId}${etUs}`,
    pairId: `${eventId}-1`,
    laneId: driverId === 'a' ? 'L' : 'R',
    driverId,
    driverName,
    trackId,
    eventId,
    etUs,
    rtUs: 50000,
    date,
    winner,
    result: winner ? 'win' : 'loss'
  });
  const passes = [
    pass('a', 'Anna', 't1', 'e1', 1087000, '2026-10-01', true),
    pass('b', 'Bjorn', 't1', 'e1', 1120000, '2026-10-01'),
    pass('a', 'Anna', 't1', 'e2', 1095000, '2026-11-01'),
    pass('b', 'Bjorn', 't1', 'e2', 1101000, '2026-11-01', true)
  ];
  const a = S.recordOf('drivers', 'a', passes);
  assert.deepEqual([a.events, a.passes, a.wins, a.best, a.first], [2, 2, 1, 1087000, '2026-10-01']);
  assert.equal(a.records, 1, 'the low ET of the strip is hers');
  assert.equal(S.recordOf('drivers', 'b', passes).records, 0);
  const t = S.recordOf('tracks', 't1', passes);
  assert.deepEqual([t.events, t.passes, t.best, t.holder], [2, 4, 1087000, 'Anna']);
  const team = S.recordOf('teams', 'q', passes, [{ id: 'q', drivers: ['a', 'b'] }]);
  assert.deepEqual([team.passes, team.wins], [4, 2]);
  assert.equal(S.recordOf('teams', 'q', passes, [{ id: 'q', drivers: [] }]).passes, 0);
  const G = global as typeof globalThis & { DragUI: unknown };
  G.DragUI = { et: (us: number) => (us / 1e6).toFixed(4) };
  assert(S.recordHtml('drivers', 'Anna', a).includes('<small>Low ET</small><b class="ts-purple">1.0870</b>'));
  assert(S.underRail('tracks', t).includes('low ET 1.0870') && S.underRail('tracks', t).includes('Anna'));
  assert(S.recordHtml('drivers', 'Zed', S.recordOf('drivers', 'z', passes)).includes('Zed has no saved pass yet.'));
  for (const f of ['renderer/database.js', 'renderer/database/manager.js'])
    assert(has(code(f), 'await api.dragPasses({ limit: 20000 })'), 'the sheet and the delete question count the passes');
});

test('Delete a driver: what goes, Retire and Merge first, Delete only with the name typed', () => {
  const h = S.deleteDriverHtml('Anna', { events: 17, passes: 230, records: 2 });
  assert(
    h.includes('<h3>Delete Anna?</h3>') &&
      h.includes('<small>Events</small><b>17</b>') &&
      h.includes('<small>Passes</small><b>230</b>') &&
      h.includes('<small>Records</small><b>2</b>') &&
      h.includes('The ladders and results of past events keep the name.')
  );
  assert(h.indexOf('data-del-pick="retire"') < h.indexOf('data-del-pick="merge"'));
  assert(h.includes('data-del-pick="delete" disabled'));
  assert(S.nameMatches(' anna ', 'Anna') && !S.nameMatches('Ann', 'Anna') && !S.nameMatches('', ''));
  assert(!S.deleteDriverHtml('New', { events: 0, passes: 0, records: 0 }).includes(' disabled>'), 'a driver without results needs no name');
  const mgr = code('renderer/database/manager.js');
  assert(has(mgr, "if (pick === 'retire') return garageRetire([it], true);"));
  assert(has(mgr, 'manager.act = gxAct;'));
});

test('the sheets: rails in the schema, the controls over the fields, More', () => {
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
  const db = code('renderer/database.js');
  assert(has(db, 'sheetUpdate = DbSheet.wire(dlg, e, {'));
  assert(!db.includes('swapMomentsDist'), 'no driver swaps (SlotForge Stage)');
  assert(has(code('renderer/systemsheet.js'), '.rsform:not(.sy):not(.ts-sheet)'));
  assert(has(code('renderer/index.html'), '<script src="database/sheets.js"></script>'));
});
