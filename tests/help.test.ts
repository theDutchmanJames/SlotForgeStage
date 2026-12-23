'use strict';
// Help for drag racing (renderer/help.ts, SlotForge Stage): the articles, their words, and that what they name is in the app, so Help cannot drift away from it.
const test = require('node:test'),
  assert = require('node:assert/strict');
const Help = require('../renderer/help.js'),
  schema = require('../main/schema.js'),
  Units = require('../renderer/drag/units.js'),
  Profile = require('../renderer/drag/profile.js'),
  Link = require('../renderer/stagelink.js'),
  Desk = require('../renderer/devices.js');
const { code } = require('./source.cjs');
interface Folder {
  id: string;
  title: string;
  note: string;
  body: string;
}
const folders: Folder[] = Help.folders();
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const words = (id: string) => plain(folders.find(f => f.id === id)!.body);

test('every article is short, has list items and no left-over markup', () => {
  assert.equal(new Set(folders.map(f => f.id)).size, folders.length);
  for (const f of folders) {
    assert(f.title.length > 3 && f.note.length > 5 && /<li>/.test(f.body), f.id);
    assert(plain(f.body).length < 1400, f.id + ' is too long');
    assert.equal((f.body.match(/<li>/g) || []).length, (f.body.match(/<\/li>/g) || []).length, f.id);
    assert(!/undefined|\$\{|�/.test(f.body), f.id);
  }
});

test('no words of lap racing: this is a drag app', () => {
  const all = plain(Help.WELCOME) + folders.map(f => f.title + ' ' + f.note + ' ' + plain(f.body)).join(' ');
  for (const w of [
    /\blaps?\b/i,
    /\bpit ?stops?\b/i,
    /\bslotcars\b/i,
    /\bpaddock\b/i,
    /\bheats?\b/i,
    /\bchampionships?\b/i,
    /SlotForge (Mega|Nano|Uno)\b/
  ])
    assert(!w.test(all), String(w) + ': ' + (all.match(new RegExp('.{30}' + w.source + '.{20}', w.flags)) || [''])[0]);
  assert(!/\bguard ?rail|lane crossing|crosses? the (other )?lane/i.test(all), 'a slot car stays in its slot');
});

test('tyres and weather: said plainly that they change nothing', () => {
  assert(words('tyres').includes('It never changes a time, a win or a breakout'));
  assert(words('weather').includes('Neither changes a time or a result'));
  assert(words('weather').includes('There is no sensor'));
  assert(words('dialin').includes('The racer sets the dial-in'));
});

test('the figures in the text are the figures of the app', () => {
  assert.equal((Units.scaleFtToMm(660, 24) / 1000).toFixed(2), '8.38');
  assert.equal((Units.scaleFtToMm(660, 24) / 304.8).toFixed(2), '27.50');
  assert.equal((Units.scaleFtToMm(660, 64) / 1000).toFixed(2), '3.14');
  assert(words('database').includes('8.38 m (27.50 ft), in HO 3.14 m'));
  assert(words('calculations').includes('25 mph in 1/24 does 600 scale mph'));
  const pro = Profile.ready('racehaven'),
    full = Profile.ready('bracket');
  assert.equal(pro.proDelayMs, 400);
  assert.equal(full.amberMs, 500);
  assert(words('tree').includes('0.4 s later') && words('tree').includes('0.5 s apart'));
  assert.equal(Profile.ready('racehaven').backupPct, 2);
  assert(words('recordbook').includes('within 2 %'));
  assert.equal(Link.beamsOf('nano').length, 6);
  assert(words('stageboard').includes('six beams per lane'));
});

test('the pages and buttons Help names are in the app', () => {
  const app =
    code('renderer/app.js') +
    code('renderer/editor.js') +
    code('renderer/database/basics.js') +
    code('renderer/timingdesk.js') +
    code('renderer/draghome.js') +
    code('renderer/dragcontrol.js') +
    code('renderer/calculationsui.js');
  for (const w of [
    'Drag strips',
    'Beam Check',
    'Record Book',
    'Rule Profiles',
    'Classes & Index',
    'Tyre systems',
    'Track & weather',
    'Ladder templates',
    'Timing Hardware',
    'Find the beams',
    'Print the pin map',
    'A blocked beam reads',
    'Customize',
    'Call pair',
    'Arm tree',
    'Package and margin of victory',
    'Beam spacing'
  ])
    assert(app.includes(w) || app.includes(w.replace('&', '&amp;')), w);
  (globalThis as any).StageLink = Link; // any: the sources read their neighbours from the page
  require('../renderer/dragsources.js').SOURCES.forEach((d: { id: string }) => Desk.register(d));
  for (const id of ['stage', 'trackmate', 'virtual', 'treeonly', 'manual', 'judge']) assert(Desk.get(id), id);
  const kinds = schema.racesetups.fields.find((f: { key: string }) => f.key === 'sessionType');
  assert(JSON.stringify(kinds).includes('testTune') && words('types').includes('Test & Tune'));
});
