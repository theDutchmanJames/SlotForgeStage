// Qualy Shootout (2.7.1): qualifying in rounds. Every round is a timed qualifying with a length of its own (Race Setup > Rounds: "5, 5, 3" is three rounds,
// the last one of three minutes), with a break between the rounds as between heats. Each driver's fastest lap of all rounds counts; the result is saved as a
// qualifying, so pole, the starting lane on Home, the championships, the heat seeding and the records treat it as any qualifying.
// The race screen races it as heats (effective() gives a heat setup with ofType 'shootout'): a round is one heat for every group of drivers (more drivers
// than lanes: a round has several groups), and the lanes can turn over every round so that every driver drives every lane. Pure: no page, no store.
const ShootoutLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const MAX_ROUNDS = 10;
  // the minutes of every round, from the setting ("5, 5, 3"); a round without a length takes the one before it (5 for the first)
  function rounds(setup: { shootRounds?: unknown } | null | undefined) {
    const raw = String(setup && setup.shootRounds !== undefined && setup.shootRounds !== null ? setup.shootRounds : '5, 5, 3')
      .split(/[\s;,]+/)
      .filter(Boolean)
      .slice(0, MAX_ROUNDS);
    const out: number[] = [];
    for (const t of raw.length ? raw : ['5']) {
      const n = Number(String(t).replace(',', '.'));
      out.push(Number.isFinite(n) && n > 0 ? Math.min(600, n) : out.length ? out[out.length - 1] : 5);
    }
    return out;
  }
  const rotates = (setup: { shootLanes?: unknown } | null | undefined) => !setup || setup.shootLanes !== 'keep';
  // how many heats a round has: one for every group of at most `lanes` drivers
  const groupsOf = (count: number, lanes: number) => Math.max(1, Math.ceil(Math.max(1, count) / Math.max(1, lanes)));
  // the heats of the shootout: round after round, every round a heat for every group. Driver p is in group p % groups (groups as even as they can be);
  // in round r the j-th driver of a group drives lane j, or lane (j + r) % lanes when the lanes rotate. -> [[{ p, lane }]]
  function plan(count: number, lanes: number, minutes: number[], rotate: boolean) {
    const n = Math.max(1, Math.floor(count) || 1),
      l = Math.max(1, Math.floor(lanes) || 1),
      g = groupsOf(n, l);
    const groups = Array.from({ length: g }, (_, k) => Array.from({ length: n }, (_, p) => p).filter(p => p % g === k));
    const out: { p: number; lane: number }[][] = [];
    minutes.forEach((_, r) =>
      groups.forEach(members => out.push(members.map((p, j) => ({ p, lane: rotate ? (j + r) % l : j })).sort((a, b) => a.lane - b.lane)))
    );
    return out;
  }
  // every driver drives every lane equally often: only when the lanes rotate and the rounds are a multiple of the lanes
  const fair = (lanes: number, roundCount: number, rotate: boolean) => !rotate || lanes <= 1 || roundCount % lanes === 0;
  // the round (0-based) of a heat, and whether it is the last round
  const roundOf = (heatIdx: number, groups: number) => Math.floor(Math.max(0, heatIdx) / Math.max(1, groups));
  // the setup as the race screen races it: heats limited by time, no finals, Swap Seats or a rotation plan; the shootout itself in setup.shootout
  function effective(setup: any) {
    // any: a race setup, given back as the race screen works with it
    if (!setup || setup.sessionType !== 'shootout') return setup;
    const minutes = rounds(setup),
      br = Math.max(0, Math.floor(Number(setup.shootBreak)) || 0);
    return {
      ...setup,
      sessionType: 'heats',
      ofType: 'shootout',
      heatBy: 'time',
      duration: minutes[0],
      breakSeconds: br,
      breakAuto: setup.shootBreakAuto === 'yes' ? 'yes' : 'no',
      finals: 'none',
      heatCars: 'own',
      rotation: '',
      participants: 'drivers',
      resultBy: 'laps',
      resultByTime: 'laps',
      countBy: 'total',
      dropWorst: 'no',
      tieBreak: 'bestlap',
      shootout: { minutes, rotate: rotates(setup) }
    };
  }
  // a tie on the best lap: the second-best round decides, then the third ...
  const roundBests = (rows: { best?: number | null; dq?: boolean }[]) =>
    rows
      .filter(r => !r.dq && Number.isFinite(r.best))
      .map(r => r.best as number)
      .sort((a, b) => a - b);
  // the plan in words for the setup form and Home: "James drives lane 1 twice" when it is not fair
  function words(lanes: number, minutes: number[], rotate: boolean) {
    const n = minutes.length,
      total = minutes.reduce((t, m) => t + m, 0);
    const len = `${n} ${n === 1 ? 'round' : 'rounds'} · ${Math.round(total * 10) / 10} min`;
    if (!rotate) return { short: `${len} · every driver keeps a lane`, fair: true, note: '' };
    if (fair(lanes, n, rotate)) return { short: `${len} · lanes rotate`, fair: true, note: '' };
    const ok = Array.from({ length: 3 }, (_, k) => lanes * (k + 1)).filter(x => x <= MAX_ROUNDS);
    return {
      short: `${len} · lanes rotate`,
      fair: false,
      note: `${n} ${n === 1 ? 'round' : 'rounds'} on ${lanes} lanes: not every driver drives every lane equally often. For that, choose ${ok.length > 1 ? ok.slice(0, -1).join(', ') + ' or ' + ok[ok.length - 1] : ok[0] || lanes} rounds.`
    };
  }
  const api = { MAX_ROUNDS, rounds, rotates, groupsOf, plan, fair, roundOf, effective, roundBests, words };
  root.Shootout = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Shootout: typeof ShootoutLib;
