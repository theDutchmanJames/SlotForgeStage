'use strict';
// The renderer's scripts as renderer/index.html loads them. Screen tests name the scripts they need ( ...);
// expand() puts in front of each one the parts that index.html loads from the folder of the same name (renderer/engine/ for
// engine.js), so a file split into parts needs no change in the tests that use it.
const fs = require('node:fs'),
  path = require('node:path');
const order = [...fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map(
  m => m[1]
);
// dialogs.js (the app's own confirm and alert) is loaded early by every page, so it comes first unless the list names it
const ALWAYS = ['dialogs.js'];
// the scripts a script needs on the page that a test need not name: they are put in where index.html loads them
const NEEDS: Record<string, string[]> = {
  // the drag race window (race.ts): its session, rules, words and timing sources
  'race.js': [
    'drag/units.js',
    'drag/profile.js',
    'drag/strip.js',
    'drag/tree.js',
    'drag/judge.js',
    'drag/run.js',
    'drag/event.js',
    'drag/records.js',
    'drag/sim.js',
    'drag/slip.js',
    'dragdata.js',
    'drag/session.js',
    'drag/correct.js',
    'announcer.js',
    'dragcalls.js',
    'dragcontrol.js',
    'stagelink.js',
    'stagesim.js',
    'devices.js',
    'dragsources.js',
    'lampboard.js',
    'trackmatedrag.js',
    'dragframe.js',
    'dragslipui.js',
    'dragresult.js',
    'picmemo.js',
    'widgets.js',
    'dragwidgets.js',
    'draglayouts.js',
    'liveshare.js',
    'dragscreen.js'
  ],
  // Home, and the pages of the Database and Race Setup tabs
  'landing.js': ['dragdata.js', 'dragui.js', 'dragcards.js', 'draghome.js'],
  'database.js': [
    'drag/units.js',
    'drag/profile.js',
    'drag/strip.js',
    'drag/judge.js',
    'drag/event.js',
    'drag/records.js',
    'drag/slip.js',
    'drag/stats.js',
    'dragdata.js',
    'dragui.js',
    'dragslipui.js',
    'eventpages.js',
    'recordpage.js',
    'statspage.js',
    'strippage.js'
  ],
  'editor.js': ['ruleprofiles.js', 'dragsystems.js', 'eventpages.js', 'dragsample.js', 'layoutcheck.js', 'layouttry.js'],
  // the Drag widgets, and the pages of a drag race
  'widgets.js': ['drag/units.js', 'drag/tree.js', 'dragframe.js', 'dragwidgets.js'],
  'liveview.js': ['drag/units.js', 'drag/tree.js', 'dragframe.js', 'dragslipui.js', 'dragresult.js', 'dragphone.js']
};
// a needed script goes in front of the first named script that index.html loads after it (at the end when there is none)
const withNeeds = (list: string[]) => {
  const out = [...list];
  for (const f of list)
    for (const n of NEEDS[f] || []) {
      if (out.includes(n)) continue;
      const at = order.indexOf(n),
        i = out.findIndex(s => order.indexOf(s) > at);
      if (i < 0) out.push(n);
      else out.splice(i, 0, n);
    }
  return out;
};
const expand = (named: string[]) => {
  const list = withNeeds(named);
  return [
    ...ALWAYS.filter(f => order.includes(f) && !list.includes(f)),
    ...list.flatMap((f: string) => {
      const dir = f.replace(/\.js$/, '') + '/';
      return [...order.filter(s => s.startsWith(dir)), f];
    })
  ];
};
module.exports = { order, expand, NEEDS };
