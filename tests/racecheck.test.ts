'use strict';
// 2.4.0: the status lights of the main menu (renderer/racecheck.js, mainbar.js, SlotForgeRestyle.md "Status Lights"): Timing · Next pair · Sharing,
// red to fix, amber to know, green ready; the drop-down with the check before the start. And the Setup Sheet of the race setup form: the six kinds,
// the new sections, Track Call and the start lights together.
const test = require('node:test'),
  assert = require('node:assert/strict');
const RC = require('../renderer/racecheck.js'),
  SW = require('../renderer/setupwords.js');
const { code, has } = require('./source.cjs');

const TM = { name: 'SlotForge Stage board', ready: true };
const chips = (o?: Record<string, unknown>) => RC.chips({ timing: TM, netOn: true, drivers: 34, cars: 62, tracks: 9, ...o });
const next = (o?: Record<string, unknown>) => ({
  hasSetup: true,
  setupName: 'Club brackets',
  items: [
    { level: 'ok', title: 'Both lanes are ready' },
    { level: 'ok', title: 'Audio set' }
  ],
  ...o
});
const titles = (c: { sections: { items: { title: string }[] }[] }, n: number) => c.sections[n].items.map(x => x.title);

test('the next pair: what must be fixed first (red), then what is good to know, then what is ready', () => {
  const c = RC.build({
    ...next({
      items: [
        { level: 'ok', title: 'Strip' },
        { level: 'warn', title: 'No audio set' },
        { level: 'bad', title: 'The left lane has no car', fix: { go: 'home', label: 'Choose a car' } }
      ]
    }),
    chips: chips()
  });
  assert.deepEqual(titles(c, 0), ['The left lane has no car', 'No audio set', 'Strip']);
  assert.equal(c.sections[0].title, 'Next pair · Club brackets');
  assert.equal(c.sections[0].note, 'Not ready: 1 to fix');
  assert.deepEqual([c.ready, c.lights.race], [false, 'bad']);
  const ok = RC.build({ ...next(), chips: chips() });
  assert.deepEqual([ok.sections[0].note, ok.lights.race, ok.ready], ['Ready to start', 'ok', true]);
  const amber = RC.build({ ...next({ items: [{ level: 'warn', title: 'No audio set' }] }), chips: chips() });
  assert.deepEqual([amber.lights.race, amber.ready, amber.sections[0].note], ['warn', true, 'Ready to start · 1 to know']);
  // a race that is on, no setup at all, and a check that is old
  assert.equal(RC.build({ raceOn: true, chips: chips() }).sections[0].title, 'This race');
  assert.deepEqual(titles(RC.build({ chips: chips() }), 0), ['No race setup chosen']);
  assert.equal(titles(RC.build({ ...next({ stale: true }), chips: chips() }), 0)[0], 'Open Home to check the next pair again');
});

test('timing and network: no hardware is red, connected is green; a failed backup is amber; the database counts along the bottom', () => {
  const none = RC.build({ ...next(), chips: chips({ timing: null }) });
  assert.equal(none.lights.timing, 'bad');
  assert.deepEqual(none.sections[1].items[0].fix, { go: 'hardware', label: 'Choose hardware' });
  assert.equal(none.sections[1].note, 'Not timing');
  const on = RC.build({ ...next(), chips: chips() });
  assert.deepEqual(
    [on.lights.timing, on.sections[1].items[0].title, on.sections[1].note],
    ['ok', 'SlotForge Stage board', 'Ready to time']
  );
  assert.deepEqual(on.sections[1].items[0].fix, { go: 'sensors', label: 'Test the beams' });
  const lost = RC.build({ ...next(), chips: chips({ timing: { ...TM, ready: false } }) });
  assert.deepEqual([lost.lights.timing, lost.sections[1].items[0].title], ['bad', 'SlotForge Stage board is not connected']);
  const old = RC.build({ ...next(), chips: chips({ timing: { ...TM, retired: 'SlotForge Mega' } }) });
  assert.deepEqual([old.lights.timing, old.sections[1].items[0].title], ['bad', 'SlotForge Mega cannot time a pass']);
  const failed = RC.build({ ...next(), chips: chips({ backupFailed: true }) });
  assert.deepEqual([failed.lights.sharing, failed.sections[2].note], ['warn', '']);
  assert.deepEqual(failed.sections[2].items[1].fix, { go: 'backup', label: 'Backups' });
  assert.equal(on.lights.sharing, 'ok');
  assert.equal(
    RC.build({ ...next(), chips: chips({ netOn: false }) }).lights.sharing,
    'off',
    'sharing that is off is a choice: grey, not red'
  );
  assert.equal(failed.foot, '34 racers · 62 cars · 9 strips');
});

test('connected timing hardware that is not in use is a warning with a button to Timing Hardware; nothing wrong: no such line', () => {
  assert(!chips().some((c: { key: string }) => ['unused', 'backup'].includes(c.key)));
  const text = (unused: string[]) => chips({ unused }).find((c: { key: string }) => c.key === 'unused').text;
  assert.equal(text(['Trackmate']), 'Trackmate is connected but not in use');
  assert.equal(text(['Trackmate', 'SlotForge Stage board']), 'Trackmate and SlotForge Stage board are connected but not in use');
  const c = RC.build({ ...next(), chips: chips({ unused: ['Trackmate'] }) });
  assert.equal(c.sections[1].items[1].level, 'warn');
  assert(RC.panelHtml(c).includes('data-st-go="hardware"'));
  assert(has(code('renderer/mainbar.js'), 'unusedTimingConnected(state.settings).map(id => TIMING_NAMES[id] || id)'));
});

test('the button of the main menu and its drop-down', () => {
  const c = RC.build({
    ...next({ items: [{ level: 'warn', title: 'No audio set', sub: 'Nothing is announced', fix: { go: 'setup', label: 'Choose one' } }] }),
    chips: chips({ timing: null, backupFailed: true })
  });
  const btn = RC.lightsHtml(c, false);
  assert.match(btn, /^<button type="button" class="mb-st" id="mb-st" aria-haspopup="dialog" aria-expanded="false"/);
  assert.deepEqual(
    [...btn.matchAll(/<i class="([a-z]+)"/g)].map(m => m[1]),
    ['bad', 'warn', 'warn'],
    'Timing, Next pair, Network'
  );
  assert.match(btn, /aria-label="Status: Timing: needs you, Next pair: good to know, Network: good to know"/);
  const panel = RC.panelHtml(c);
  assert.deepEqual(
    [...panel.matchAll(/data-sec="([a-z]+)"/g)].map(m => m[1]),
    ['race', 'timing', 'sharing']
  );
  assert.match(
    panel,
    /<li class="warn"><i aria-hidden="true">i<\/i><span>No audio set<small>Nothing is announced<\/small><\/span><button type="button" class="btn" data-st-go="setup">Choose one<\/button><\/li>/
  );
  assert.match(panel, /<div class="mbs-foot"><span>34 racers · 62 cars · 9 strips<\/span>/);
  const mb = code('renderer/mainbar.js');
  assert(has(mb, 'openStatus: () => toggleStatus(true)'));
  assert(has(code('renderer/draghome.js'), 'state.raceCheckInput = '), 'Home tells the lights what it sees');
});

test('the Setup Sheet: the nine drag kinds as cards; the sections of the rail; strips as cards (SlotForge Stage)', () => {
  assert.deepEqual(
    SW.PICKER.kinds.map((k: string[]) => k[0]),
    ['testTune', 'qualifying', 'ladder', 'bracket', 'index', 'koth', 'match', 'proxy', 'program']
  );
  assert.deepEqual(SW.pick({ sessionType: 'ladder' }, { kind: 'match' }), { sessionType: 'match' });
  const S = require('../main/schema.js').racesetups;
  assert.deepEqual(
    S.rail.map((r: { id: string; groups: string[] }) => r.id + ':' + r.groups.join('+')),
    ['race:session', 'event:event', 'rules:rules', 'screens:screens', 'advice:advice']
  );
  const r = SW.rail({ sessionType: 'match', name: 'Club', bestOf: 3 }, { track: { name: 'Clubhouse Strip' } });
  assert.equal(r.event.rail, 'Best of 3');
  assert.equal(r.race.rail, 'Match race');
  const db = code('renderer/database.js');
  assert(has(db, "e === 'racesetups' ? 'This race in one line' : 'In plain words'"), 'a race setup in one line, with chips');
  assert(!db.includes('On at the start'), 'no race-system switches (SlotForge Stage)');
  assert(has(db, 'data-trackpick') && !db.includes('data-quick-key'), 'the strips as cards, no quick picks for a lap length');
});
