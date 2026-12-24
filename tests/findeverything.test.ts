'use strict';
// 2.4.0: Find (Ctrl K) reworked (renderer/findindex.js, mainbar.js, SlotForgeRestyle.md "Find Everything"): every kind of thing of the app, ranked by
// word and word start with a little room for typing errors, the things linked to the best match, a count per kind for the chips, the actions of each
// thing (Enter: the first), Recent and Do when nothing is typed.
const test = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/findindex.js');
const { code, has } = require('./source.cjs');

const D = {
  drivers: [
    { id: 'a', name: 'Anna' },
    { id: 'b', name: 'Bjorn' }
  ],
  slotcars: [{ id: 'c1', name: 'BRM Chevron' }],
  tracks: [
    { id: 't', name: 'Club Oval', lanes: 2, scale: '1:24', timedFt: '660' },
    { id: 't2', name: 'Big Wood', lanes: 1, timedFt: '1320' }
  ],
  teams: [{ id: 'tm', name: 'QA Racing', drivers: ['a', 'b'] }],
  racesetups: [{ id: 'su', name: 'Check race', sessionType: 'ladder', track: 't' }],
  series: [{ id: 'ch', name: 'Winter Cup' }],
  events: [
    {
      id: 's1',
      name: 'Friday finals',
      kind: 'ladder',
      status: 'done',
      ladder: {},
      setupId: 'su',
      stripId: 't',
      date: '2026-11-19T19:00:00Z',
      entries: [
        { driverId: 'a', carId: 'c1', name: 'Anna' },
        { driverId: 'b', carId: 'c1', name: 'Bjorn' }
      ],
      results: [{ driverName: 'Anna' }, { driverName: 'Bjorn' }]
    },
    {
      id: 's0',
      name: 'Club night',
      kind: 'match',
      status: 'planned',
      stripId: 't2',
      date: '2026-10-01T19:00:00Z',
      entries: [{ driverId: 'b', name: 'Bjorn' }]
    }
  ],
  passes: [
    { id: 'p1', eventId: 's1', trackId: 't', driverId: 'a', carId: 'c1', etUs: 5000000, rtUs: 50000, date: '2026-11-19T19:00:00Z' },
    { id: 'p2', eventId: 's1', trackId: 't', driverId: 'b', carId: 'c1', etUs: 5100000, rtUs: 50000, date: '2026-11-19T19:05:00Z' }
  ],
  layouts: [{ id: 'l1', name: 'Club night TV', widgets: [{}] }],
  systems: [{ e: 'dragprofiles', sub: 'rules', label: 'Rule profile', list: [{ id: 'p1', name: 'Club rules' }] }],
  help: [{ id: 'find', title: 'Find (Ctrl K)', note: 'Every racer' }],
  pages: [{ t: 'Strips', w: 'Database', go: { tab: 'database', sub: 'tracks' } }],
  actions: [
    { id: 'backup', t: 'Back up now', w: 'Backups' },
    { id: 'add:drivers', t: 'Add a racer', w: 'Database' }
  ]
};
const items = F.build(D, { standing: () => ({ leader: 'Anna', driven: 1, events: ['s1'] }) });
/** a thing Find everything finds (F.build), or a line of its list (F.search: g is the group it is shown in) */
interface FindHit {
  key: string;
  kind: string;
  t: string;
  g?: string;
}
const titles = (r: { list: FindHit[] }) => r.list.map((x: FindHit) => x.t);

test('every kind of thing is found, each with a line of facts', () => {
  const kinds = new Set(items.map((x: FindHit) => x.kind));
  ['driver', 'car', 'track', 'team', 'race', 'setup', 'champ', 'system', 'custom', 'help', 'page', 'do'].forEach(k =>
    assert(kinds.has(k), k)
  );
  const t = items.find((x: FindHit) => x.key === 'track:t');
  assert.equal(t.sub, '2 lanes · 1/8 mile · 1:24', 'SlotForge Stage: a strip');
  assert.equal(t.kicker, 'Strip · 1 event');
  assert.equal(items.find((x: FindHit) => x.key === 'track:t2').sub, '1 lane · 1/4 mile', 'a test strip of one lane');
  assert.equal(items.find((x: FindHit) => x.key === 'driver:a').sub, 'Team QA Racing · 1 pass · best ET 5.000');
  const race = items.find((x: FindHit) => x.key === 'race:s1');
  assert.match(race.sub, /^Thu 19 Nov · Club Oval · Anna won · 2 entries$/);
  assert.deepEqual(race.facts[0], ['Winner', 'Anna']);
  assert.equal(race.setupId, 'su', 'the race setup of an event: Race it again');
  assert.match(items.find((x: FindHit) => x.key === 'race:s0').sub, /^Thu 1 Oct · Big Wood · planned · 1 entry$/);
  assert.equal(items.find((x: FindHit) => x.key === 'champ:ch').sub, '1 round raced · Anna leads');
});

test('the best match first, with what is linked to it', () => {
  const r = F.search(items, 'club');
  assert.equal(r.best.t, 'Club Oval');
  assert.equal(r.list[0].g, 'Best match');
  assert.equal(r.list[1].g, 'Events on Club Oval');
  assert.equal(r.list[1].t, 'Friday finals');
  assert.equal(F.search(items, 'clb').best.t, 'Club Oval', 'the letters in order');
  assert.equal(F.search(items, 'anan').best.t, 'Anna', 'one letter wrong');
  const anna = F.search(items, 'anna');
  assert.deepEqual(
    anna.list.filter((x: FindHit) => x.g === 'With Anna').map((x: FindHit) => x.t),
    ['QA Racing', 'Friday finals'],
    'a racer: the team and the events'
  );
  assert.deepEqual(
    F.search(items, 'qa racing')
      .list.filter((x: FindHit) => x.g === 'Racers of QA Racing')
      .map((x: FindHit) => x.t),
    ['Anna', 'Bjorn']
  );
  assert.equal(F.search(items, 'nov').best.key, 'race:s1', 'an event by its month');
  assert.deepEqual(F.search(items, 'zzzz').list, []);
});

test('the chips: a count per kind, one kind at a time, the events of one thing', () => {
  const r = F.search(items, 'club');
  assert.equal(r.counts.track, 1);
  assert.equal(r.counts.custom, 1);
  assert.equal(r.counts.system, 1);
  assert(r.counts.all >= 6);
  assert.deepEqual(titles(F.search(items, 'club', { kind: 'custom' })), ['Club night TV']);
  const of = F.search(items, '', { of: { id: 'b', kind: 'driver', t: 'Bjorn' } });
  assert.deepEqual(titles(of), ['Friday finals', 'Club night'], 'newest first');
  assert.equal(of.list[0].g, 'With Bjorn');
  assert.deepEqual(
    titles(F.search(items, '', { kind: 'race' })),
    ['Friday finals', 'Club night'],
    'a chip with nothing typed lists all of its kind'
  );
});

test('nothing typed: Recent and Do; ">" only the things to do', () => {
  let recent = F.remember(
    [],
    items.find((x: FindHit) => x.key === 'track:t')
  );
  recent = F.remember(
    recent,
    items.find((x: FindHit) => x.key === 'driver:a')
  );
  recent = F.remember(
    recent,
    items.find((x: FindHit) => x.key === 'track:t')
  );
  recent = F.remember(recent, {
    kind: 'setting',
    key: 'setting:Club logo@Home',
    t: 'Club logo',
    w: 'App Settings',
    setting: { t: 'Club logo' }
  });
  recent.push({ key: 'driver:gone', kind: 'driver', t: 'Gone' });
  assert.equal(
    F.remember(
      recent,
      items.find((x: FindHit) => x.kind === 'do')
    ),
    recent,
    'a thing to do is not remembered'
  );
  const r = F.search(items, '', { recent });
  assert.deepEqual(
    r.list.filter((x: FindHit) => x.g === 'Recent').map((x: FindHit) => x.t),
    ['Club logo', 'Club Oval', 'Anna'],
    'the newest first, each once; a setting kept as it was; a record that is gone left out'
  );
  assert.deepEqual(
    r.list.filter((x: FindHit) => x.g === 'Do').map((x: FindHit) => x.t),
    ['Back up now', 'Add a racer']
  );
  assert.deepEqual(titles(F.search(items, '>', { recent })), ['Back up now', 'Add a racer']);
  assert.deepEqual(titles(F.search(items, '>add')), ['Add a racer']);
  assert.equal(F.remember([], null).length, 0);
  assert.equal(
    Array.from({ length: 12 }, (_, i) => i).reduce((l, i) => F.remember(l, { kind: 'page', key: 'p' + i, t: 'P' + i }), []).length,
    8
  );
});

test('the actions of each kind: Enter is the first', () => {
  const ids = (k: string) => F.actionsOf(items.find((x: FindHit) => x.key === k)).map((a: { id: string }) => a.id);
  assert.deepEqual(ids('track:t'), ['edit', 'races', 'book']);
  assert.deepEqual(ids('driver:a'), ['edit', 'races', 'book']);
  assert.deepEqual(ids('race:s1'), ['open', 'again']);
  assert.deepEqual(ids('race:s0'), ['open'], 'no setup of that name: no Race it again');
  assert.deepEqual(ids('setup:su'), ['edit', 'home']);
  assert.deepEqual(ids('champ:ch'), ['standings', 'edit', 'races']);
  assert.deepEqual(ids('help:find'), ['open']);
  assert(F.near('anan', 'anna') && F.near('club', 'clubs') && !F.near('club', 'cart'));
  assert(F.inOrder('clb', 'club') && !F.inOrder('lcb', 'club'));
});

test('the panel: chips, the preview, the keys, and every action wired', () => {
  const mb = code('renderer/mainbar.js');
  assert(has(code('renderer/index.html'), '<script src="findindex.js"></script>'));
  assert(has(mb, 'res = F.search(index, query(), { kind, of, recent: readRecent(), settings: settingsOf(query()) });'));
  assert(has(mb, "if (ev.key === 'Tab') {"));
  assert(has(mb, "if (a.id === 'races') {"));
  assert(has(mb, "if (a.id === 'again')"));
  assert(has(mb, "const r = await api.backupMake({ kind: 'hand', note: 'Made from Find' });"));
  assert(has(mb, 'Help.view().select(x.id);'));
  // (the form gets the whole record, or does not open: saving Find's own short one would empty the photos and the notes)
  assert(has(mb, 'await Promise.resolve(api.getRecord(e, x.id)).catch(() => null);') && !has(mb, '|| x.rec;'));
  assert(has(mb, '<aside class="fd-pv" aria-live="polite"></aside>'));
  assert(has(code('renderer/helpview.js'), "'find',"), 'the Help article is in the navigation');
});
