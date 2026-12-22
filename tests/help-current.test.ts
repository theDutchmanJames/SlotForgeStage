// Current Help is product guidance, not a historical changelog. Keep it short
// and tied to the names and workflows users see in the application today.
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const root = path.join(__dirname, '..');
const Help = require(path.join(root, 'renderer/help.js'));
/** A folder of the Help (Help.folders). */
interface HelpCurTestFolder {
  id: string;
  title: string;
  note: string;
  body: string;
}
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const source = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const folders = Help.folders(),
  folder = (id: string) => folders.find((x: HelpCurTestFolder) => x.id === id);
const words = (id: string) => plain(folder(id).body);

assert.equal(Help.SECTIONS.length, 4, 'Help keeps its four top-level sections');
assert.equal(new Set(folders.map((x: HelpCurTestFolder) => x.id)).size, folders.length, 'every Help folder has a unique id');
assert(
  folders.every((x: HelpCurTestFolder) => x.title.length > 3 && x.note.length > 5 && /<li>/.test(x.body)),
  'every folder has a useful title, note and task-focused content'
);
assert(
  folders.every((x: HelpCurTestFolder) => plain(x.body).length < 1400),
  'every Help folder stays under the at-a-glance wording cap'
);

assert(
  words('recordbook').includes('not counted') && words('recordbook').includes('backs it up'),
  'the Record Book explains reruns and the backup rule'
);
assert(
  words('setups').includes('Event holds the qualifying sessions') &&
    words('setups').includes('Rules and classes') &&
    words('setups').includes('Screen and sound') &&
    words('setups').includes('rule profile'),
  'Race Setup Help follows the current page structure, with the rules in a rule profile'
);
assert(
  ['Call pair', 'Arm tree', 'Accept', 'Next pair'].every(w => words('start').includes(w)),
  'starting Help uses the current controls'
);
assert(
  ['penaltytiers', 'championships', 'rotation', 'heatraces', 'distance', 'sectors', 'slotforgemega', 'fuel', 'parallel'].every(
    id => !folder(id)
  ),
  'no Help for what a drag race does not have (SlotForge Stage)'
);

const all = plain(Help.WELCOME + folders.map((f: HelpCurTestFolder) => f.body).join(''));
for (const tab of ['Calculations', 'Race Results', 'Timing Hardware', 'Layout Editor']) assert(all.includes(tab), `Help names ${tab}`);
for (const [name, file] of [
  ['Calculations', 'renderer/app.js'],
  ['Race Results', 'renderer/editor.js']
])
  assert(source(file).includes(name), `${name} Help points to a current application screen`);

const html = Help.html();
assert(
  folders.every((f: HelpCurTestFolder) => html.includes('data-help-topic="' + f.id + '"')),
  'every existing topic is reachable in the navigation'
);
assert(html.includes('data-help-search') && html.includes('Your first race'), 'Help opens its searchable first-race guide');
console.log('Current Help: passed.');
