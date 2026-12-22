const assert = require('node:assert/strict'),
  Help = require('../renderer/help'),
  V = require('../renderer/helpview');
const v = V.create({ folders: Help.folders, WELCOME: Help.WELCOME }),
  topics = Help.folders(),
  ids = v.groups.flatMap((g: HelpGroup) => g.ids);
/** a group of topics of the help view (helpview.js create: groups) */
interface HelpGroup {
  id: string;
  ids: string[];
}
for (const id of ['tree', 'winner', 'timeslip', 'dialin', 'tyres', 'weather', 'beamcheck', 'stageboard', 'sqlitestorage', 'statistics'])
  assert(ids.includes(id), id);
for (const id of ['paddock', 'championships', 'rotation', 'sectors', 'penaltytiers', 'slotforgemega', 'laphighlights'])
  assert(!ids.includes(id), id);
assert.equal(new Set(ids).size, ids.length);
assert.deepEqual([...ids].sort(), topics.map((t: { id: string }) => t.id).sort());
for (const t of topics) {
  assert(
    v.search(t.title).some((x: { id: string }) => x.id === t.id),
    'search reaches ' + t.id
  );
  assert(v.select(t.id));
  assert(v.html().includes(t.body), 'full article is available: ' + t.id);
}
assert.equal(v.select('not-a-topic'), false);
assert(v.select('start-guide'));
assert(v.html().includes('Your first race'));
assert.equal(v.search('Reading a time slip')[0].id, 'timeslip');
assert.deepEqual(
  v.search('hole shot').map((x: { id: string }) => x.id),
  v.search('holeshot').map((x: { id: string }) => x.id)
);
assert(v.search('holeshot').length > 0);
assert(
  v.search('dial-in rule').some((x: { id: string }) => x.id === 'setups'),
  'search includes body content'
);
assert.equal(v.search('no_such_topic_9273').length, 0);
assert.equal(v.search(' ').length, 0);
v.state.query = '<img src=x onerror=alert(1)>';
assert(!v.html().includes('<img'));
assert(v.html().includes('&lt;img'));
assert(!v.html().includes('undefined'));
const sample = JSON.stringify(Help.SECTIONS);
v.html();
assert.equal(JSON.stringify(Help.SECTIONS), sample);
v.select('ruleprofiles');
assert(v.state.opened.has('systems'));
v.select('widgetrules');
assert(v.state.opened.has('widgets'));
v.state.query = '';
v.state.topic = 'widgetrules';
assert(v.html().includes(Help.folders().find((f: { id: string }) => f.id === 'widgetrules').body), 'the article is on the page');
assert.deepEqual(V.ROUTES.ruleprofiles, { tab: 'setup', setupSub: 'profiles' });
assert.equal(V.ROUTES.fuel, undefined);
assert.equal(V.ROUTES.unknown, undefined);
// Event delegation must ignore unrelated and forged controls, and copy routes.
let dest: Record<string, string> | undefined;
const box: SF.ScreenTestBox = { innerHTML: '', querySelectorAll: () => [] };
v.render(box, {
  onNavigate: (d: Record<string, string>) => {
    dest = d;
  }
});
box.onclick({ target: { closest: () => null } });
box.onclick({ target: {} });
box.onclick({ target: { closest: () => ({ dataset: { helpRoute: 'unknown' } }) } });
assert.equal(dest, undefined);
box.onclick({ target: { closest: () => ({ dataset: { helpRoute: 'ruleprofiles' } }) } });
Promise.resolve().then(() => {
  assert.deepEqual(dest, V.ROUTES.ruleprofiles);
  dest!.setupSub = 'wrong';
  assert.equal(V.ROUTES.ruleprofiles.setupSub, 'profiles');
  console.log('Help view: all topics, grouping, full-content search, escaping, example validation, state and navigation passed.');
});
