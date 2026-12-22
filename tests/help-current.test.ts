// Current Help is product guidance, not a historical changelog. Keep it short
// and tied to the names and workflows users see in the application today.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const Help = require(path.join(root, 'renderer/help.js'));
/** A folder of the Help (Help.folders). */
interface HelpCurTestFolder { id: string; title: string; note: string; body: string }
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const source = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const folders = Help.folders(), folder = (id: string) => folders.find((x: HelpCurTestFolder) => x.id === id);
const words = (id: string) => plain(folder(id).body);

assert.equal(Help.SECTIONS.length, 4, 'Help keeps its four top-level sections');
assert.equal(new Set(folders.map((x: HelpCurTestFolder) => x.id)).size, folders.length, 'every Help folder has a unique id');
assert(folders.every((x: HelpCurTestFolder) => x.title.length > 3 && x.note.length > 5 && /<li>/.test(x.body)), 'every folder has a useful title, note and task-focused content');
assert(folders.every((x: HelpCurTestFolder) => plain(x.body).length < 1400), 'every Help folder stays under the at-a-glance wording cap');

assert(words('results').includes('red flag') && words('results').includes('Track Record'), 'records explain invalid and red-flag laps');
assert(words('charteditor').includes('Charts → Race Chart') && words('charteditor').includes('Layout Editor') && words('charteditor').includes('Delta Trend'), 'Chart Editor explains the separate editor and widget workflow');
assert(words('chartoptions').includes('red-flag') && words('chartoptions').includes('second display') && words('chartoptions').includes('display-only'), 'chart Help explains eligibility, shared designs and display-only behavior');
assert(words('calculations').includes('drag calculators') && words('calculations').includes('later version'), 'Calculations says the drag calculators come later (SlotForge Stage)');
// (2.4.0, Setup Sheet: The race, Start and flags, Race systems, Screen and sound; the summary is This race in one line)
assert(words('setups').includes('Start and flags') && words('setups').includes('start lights') && words('setups').includes('Screen and sound') && words('setups').includes('Race systems') && words('setups').includes('Drivethrough or Stop-and-Go'), 'Race Setup Help follows the current page structure, with the pit hold that serves a penalty');
assert(words('setupwords').includes('This race in one line') && !words('setupwords').includes('Pits and service') && words('setupwords').includes('Used by'), 'the setup rail and its summary are explained');
assert(words('start').includes('After a red flag') && words('start').includes('The first lap'), 'starting Help uses the current controls');
assert(words('screen').includes("Director's Final Check") && words('screen').includes('Victory Spotlight'), 'the finished-race flow is explained');
assert(['fuel', 'tyrewear', 'pushsave', 'servicestop', 'parallel', 'serlines', 'dscapture'].every(id => !folder(id)), 'no Help for the removed race systems and hardware (SlotForge Stage)');
assert(words('custom').includes('Victory Spotlight') && words('custom').includes('Championship points'), 'Customization explains Race Results configuration');

const all = plain(Help.WELCOME+folders.map((f: HelpCurTestFolder)=>f.body).join(''));
for (const tab of ['Calculations', 'Race Results', 'Timing Hardware', 'Layout Editor']) assert(all.includes(tab), `Help names ${tab}`);
for (const [name, file] of [['Calculations', 'renderer/app.js'], ['Race Results', 'renderer/editor.js']]) assert(source(file).includes(name), `${name} Help points to a current application screen`);

const html = Help.html();
assert(html.includes('data-system="penalty"') && !html.includes('data-system="fuel"'), 'the penalty Help folder retains its colour identity');
assert(folders.every((f: HelpCurTestFolder)=>html.includes('data-help-topic="'+f.id+'"')), 'every existing topic is reachable in the navigation');
assert(html.includes('data-help-search') && html.includes('Your first race'), 'Help opens its searchable first-race guide');
console.log('Current Help: passed.');
