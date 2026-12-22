// Qualy Shootout (2.7.1): qualifying in rounds (renderer/heats/shootout.ts), ranked by the fastest lap of all rounds (engine/heats.ts byBest).
const S = require('../renderer/heats/shootout.js');
const EH = require('../renderer/engine/heats.js');
let fails = 0;
const ok = (name: string, cond: boolean) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name);
  if (!cond) fails++;
};

// ---- the rounds and their minutes ----
ok('the rounds are the minutes of the setting, in order: 5, 5, 3 is three rounds, the last of three minutes', S.rounds({ shootRounds: '5, 5, 3' }).join() === '5,5,3');
ok('...nothing set is the standard 5, 5, 3; an empty list is one round of 5', S.rounds({}).join() === '5,5,3' && S.rounds({ shootRounds: '' }).join() === '5');
ok('...a round without a length takes the one before it, and there are at most 10', S.rounds({ shootRounds: '4, x, 0, 2' }).join() === '4,4,4,2' && S.rounds({ shootRounds: Array(14).fill('3').join(',') }).length === 10);
ok('the lanes rotate unless the setup keeps them', S.rotates({}) && S.rotates({ shootLanes: 'rotate' }) && !S.rotates({ shootLanes: 'keep' }));

// ---- the plan: rounds, groups, lanes ----
{
  const two = S.plan(2, 2, [5, 5, 3], true);
  ok('2 drivers on 2 lanes, 3 rounds, rotating: one heat a round, the lanes swap every round', two.length === 3 && JSON.stringify(two.map((h: { p: number; lane: number }[]) => h.map(e => `${e.p}:${e.lane}`).join())) === JSON.stringify(['0:0,1:1', '1:0,0:1', '0:0,1:1']));
  const kept = S.plan(2, 2, [5, 5], false);
  ok('...kept: every driver stays on the lane of round 1', kept.every((h: { p: number; lane: number }[]) => h.find(e => e.p === 0)!.lane === 0 && h.find(e => e.p === 1)!.lane === 1));
  const six = S.plan(6, 2, [5, 5], true);
  ok('6 drivers on 2 lanes: 3 groups a round, every driver once in every round', S.groupsOf(6, 2) === 3 && six.length === 6 && [0, 1].every(r => six.slice(r * 3, r * 3 + 3).flat().map((e: { p: number }) => e.p).sort().join() === '0,1,2,3,4,5'));
  ok('...and over 2 rounds every driver drives both lanes', [0, 1, 2, 3, 4, 5].every(p => new Set(six.flat().filter((e: { p: number }) => e.p === p).map((e: { lane: number }) => e.lane)).size === 2));
  const five = S.plan(5, 4, [3, 3, 3, 3], true);
  ok('5 drivers on 4 lanes: 2 groups (3 and 2), no lane twice in a heat', S.groupsOf(5, 4) === 2 && five.every((h: { lane: number }[]) => new Set(h.map(e => e.lane)).size === h.length));
  ok('the round of a heat: heats 0-2 are round 1 with 3 groups, heat 3 round 2', S.roundOf(0, 3) === 0 && S.roundOf(2, 3) === 0 && S.roundOf(3, 3) === 1);
}

// ---- fair lanes, in words ----
ok('fair: rotating rounds that are a multiple of the lanes, or lanes kept', S.fair(2, 4, true) && S.fair(2, 6, true) && !S.fair(2, 3, true) && S.fair(2, 3, false) && S.fair(1, 3, true));
{
  const w = S.words(2, [5, 5, 3], true);
  ok('...3 rounds on 2 lanes says so, and offers 2, 4 or 6', !w.fair && /2, 4 or 6 rounds/.test(w.note) && w.short === '3 rounds · 13 min · lanes rotate');
  ok('...4 rounds on 2 lanes is fair, with no note', S.words(2, [5, 5, 5, 3], true).fair && S.words(2, [5, 5, 5, 3], true).note === '');
}

// ---- the setup as the race screen races it ----
{
  const e = S.effective({ sessionType: 'shootout', shootRounds: '5, 5, 3', shootLanes: 'rotate', shootBreak: 90, shootBreakAuto: 'yes', finals: 'a', heatCars: 'lanes', rotation: 'r1' });
  ok('a Qualy Shootout is raced as heats limited by time, with ofType shootout and its rounds', e.sessionType === 'heats' && e.ofType === 'shootout' && e.heatBy === 'time' && e.duration === 5 && JSON.stringify(e.shootout) === JSON.stringify({ minutes: [5, 5, 3], rotate: true }));
  ok('...its break, and no finals, Swap Seats or rotation plan left from a heat setup', e.breakSeconds === 90 && e.breakAuto === 'yes' && e.finals === 'none' && e.heatCars === 'own' && e.rotation === '');
  ok('...any other setup is given back as it is', S.effective({ sessionType: 'race', laps: 10 }).sessionType === 'race');
}

// ---- the result: the fastest lap of all rounds ----
{
  const people = [{ driverName: 'James' }, { driverName: 'Mila' }, { driverName: 'Sven' }];
  const H = EH.createHeatRace({ participants: people, schedule: S.plan(3, 3, [5, 5, 3], true), lanes: 3, byBest: true, rounds: { groups: 1 }, resultBy: 'laps' });
  const round = (bests: (number | null)[], laps: number[]) => ({
    standings: () =>
      bests
        .map((b, p) => ({ car: { participant: p, best: b, laps: Array(laps[p]).fill(0), total: 60000 }, pos: 0 }))
        .map((x, i) => ({ ...x, pos: i + 1 }))
  });
  H.record(round([5941, 5988, 6100], [12, 10, 15]));
  H.record(round([6004, 5912, 6050], [12, 11, 15]));
  H.record(round([5957, 5930, null], [8, 8, 0]));
  const o = H.overall();
  ok('the rounds are named Round 1, Round 2 ...', H.raceName(0) === 'Round 1' && H.raceName(2) === 'Round 3');
  ok('the fastest lap of all rounds ranks: Mila 5.912 (round 2) before James 5.941, more laps do not count', o.map((x: { driverName: string }) => x.driverName).join() === 'Mila,James,Sven' && o[0].best === 5912 && o[0].score === 5912);
  const tie = EH.createHeatRace({ participants: people.slice(0, 2), schedule: S.plan(2, 2, [5, 5], true), lanes: 2, byBest: true, rounds: { groups: 1 } });
  tie.record(round([5900, 5900], [5, 5]));
  tie.record(round([6100, 6000], [5, 5]));
  ok('a tie on the fastest lap: the second-best round decides', tie.overall()[0].driverName === 'Mila');
  const g = EH.createHeatRace({ participants: people, schedule: S.plan(3, 2, [5, 5], true), lanes: 2, byBest: true, rounds: { groups: 2 } });
  ok('with groups the heats are "Round 1, group 1", "Round 1, group 2", "Round 2, group 1"', g.raceName(0) === 'Round 1, group 1' && g.raceName(1) === 'Round 1, group 2' && g.raceName(2) === 'Round 2, group 1');
}

console.log(fails ? fails + ' FAILED' : 'shootout: all PASSED');
process.exit(fails ? 1 : 0);
