// 1.8.0: Teams in the Database: a name, a picture and the drivers of the team in order. A driver can be in several teams. Deleting a driver takes the driver out of its teams,
// and teams can be exported and imported with their drivers.
const tidy = require('./tidy.cjs');
const fs = require('fs'), os = require('os'), path = require('path');
const Database = require('../main/db.js'), T = require('../main/transfer.js'), schema = require('../main/schema.js');
let fails = 0; const ok = (n: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fails++; };
const tmp = () => new Database(path.join(tidy(fs.mkdtempSync(path.join(os.tmpdir(), 'slt-'))), 'db.json'));

// ---- the schema ----
{ const s = schema.teams, f = (k: string) => s.fields.find((x: { key: string }) => x.key === k);
  ok('Teams is a database item with a name as its title and a picture', s && s.label === 'Team' && s.plural === 'Teams' && s.title.join() === 'name' && s.image === 'picture' && f('picture').type === 'image');
  ok('...with a list that links to the Racers, and says a racer can be in more teams', f('drivers').type === 'members' && f('drivers').ref === 'drivers' && /more than one team/.test(f('drivers').hint));
  ok('...and the form has two folders: Basics (open) and Picture', s.groups.map((g: { id: string }) => g.id).join() === 'basics,picture' && s.groups[0].open === true && !s.groups[1].open && f('name').group === 'basics' && f('drivers').group === 'basics' && f('picture').group === 'picture');
  ok('...the card shows the drivers', s.card.join() === 'drivers');
  ok('a new database has a Teams list, and the phone page may read it', tmp().list('teams').length === 0 && /'teams'/.test(fs.readFileSync(path.join(__dirname, '..', 'main', 'server.js'), 'utf8')));
}

// ---- the database ----
{ const db = tmp(), a = db.add('drivers', { name: 'Alex' }), s = db.add('drivers', { name: 'Sam' }), k = db.add('drivers', { name: 'Kim' });
  const red = db.add('teams', { name: 'Red', drivers: [a.id, s.id], picture: 'data:x' }), blue = db.add('teams', { name: 'Blue', drivers: [s.id, k.id, a.id] });
  ok('a team keeps its drivers in the order they were given, and a driver can be in several teams', db.list('teams')[0].drivers.join() === [a.id, s.id].join() && db.list('teams')[1].drivers.join() === [s.id, k.id, a.id].join());
  db.remove('drivers', s.id);
  ok('deleting a driver takes the driver out of every team (the order of the others stays)', db.list('teams').find((t: SF.Team) => t.id === red.id).drivers.join() === a.id && db.list('teams').find((t: SF.Team) => t.id === blue.id).drivers.join() === [k.id, a.id].join());
  db.remove('teams', red.id);
  ok('deleting a team does not touch its drivers', db.list('teams').length === 1 && db.list('drivers').length === 2);
  db.add('teams', { name: 'Old team, no list' }); db.remove('drivers', a.id);
  ok('a team without a list of drivers does not break the deleting of a driver', db.list('teams').find((t: SF.Team) => t.name === 'Old team, no list') && db.list('teams').find((t: SF.Team) => t.id === blue.id).drivers.join() === k.id);
}

// ---- export and import ----
{ const a = tmp(), d1 = a.add('drivers', { name: 'Alex' }), d2 = a.add('drivers', { name: 'Sam' }), d3 = a.add('drivers', { name: 'Kim' });
  const team = a.add('teams', { name: 'Red', drivers: [d2.id, d1.id], picture: 'data:y' }); a.add('teams', { name: 'Blue', drivers: [d3.id] });
  const withDeps = T.collect(a.data, { teams: [team.id] }, true), without = T.collect(a.data, { teams: [team.id] }, false);
  ok('a team brings its drivers (only its own)', withDeps.items.teams.length === 1 && withDeps.items.drivers.map((d: SF.Driver) => d.name).sort().join() === 'Alex,Sam' && Object.keys(without.items).join() === 'teams');
  ok('what a team uses is listed as a dependency, not required', (dp => dp.drivers.length === 2 && dp.drivers.every((x: { required: boolean }) => x.required === false) && !dp.teams)(T.dependencies(a.data, { teams: [team.id] })));
  ok('teams are checked, described and ordered after the drivers', T.check(withDeps).ok && T.check(withDeps).summary.teams.names[0] === 'Red' && Object.keys(withDeps.items).join() === 'drivers,teams');
  const b = tmp(); const counts = T.apply(b, JSON.parse(JSON.stringify(withDeps)));
  const names = (ids: string[]) => ids.map((id: string) => b.list('drivers').find((d: SF.Driver) => d.id === id).name).join();
  ok('imported, the team has copies of its drivers, in the same order', counts.teams === 1 && counts.drivers === 2 && b.list('teams')[0].name === 'Red' && names(b.list('teams')[0].drivers) === 'Sam,Alex' && b.list('teams')[0].picture === 'data:y');
  const c = tmp(); c.add('teams', { name: 'Red', drivers: [] }); T.apply(c, JSON.parse(JSON.stringify(withDeps)));
  ok('a team with a name that is there already gets "(imported)"', c.list('teams').map((t: SF.Team) => t.name).sort().join() === 'Red,Red (imported)');
  const partial = JSON.parse(JSON.stringify(withDeps)); delete partial.items.drivers; const e = tmp(); T.apply(e, partial);
  ok('a driver that did not come along is left out of the team, nothing empty stays in the list', e.list('teams')[0].drivers.length === 0 && Array.isArray(e.list('teams')[0].drivers));
  const half = JSON.parse(JSON.stringify(withDeps)); half.items.drivers = half.items.drivers.filter((d: SF.Driver) => d.name === 'Alex'); const f = tmp(); T.apply(f, half);
  ok('...with one driver of two missing the other stays', f.list('teams')[0].drivers.length === 1 && f.list('drivers')[0].name === 'Alex' && f.list('teams')[0].drivers[0] === f.list('drivers')[0].id);
  // a session with a team
  const sid = a.saveSession({ setupName: 'Friday', trackId: '', date: '2026-10-01', standings: [{ driverId: d1.id, teamId: team.id, teamName: 'Red', carId: '' }] }, []);
  const sb = T.collect(a.data, { sessions: [sid] }, false);
  ok('a session brings the team of its standings, with the drivers of the team', sb.items.teams && sb.items.teams.length === 1 && sb.items.teams[0].name === 'Red' && sb.items.drivers.length === 2);
  const g = tmp(); T.apply(g, JSON.parse(JSON.stringify(sb)));
  ok('...and the copy of the session points at the copy of the team', g.list('sessions')[0].standings[0].teamId === g.list('teams')[0].id && g.list('sessions')[0].standings[0].teamName === 'Red');
}

console.log(fails ? fails + ' TEAMS TESTS FAILED' : 'ALL TEAMS TESTS PASSED');
process.exit(fails ? 1 : 0);
