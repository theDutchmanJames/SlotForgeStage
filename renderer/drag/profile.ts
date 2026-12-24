// Drag rule profile (SlotForge Stage): every rule of a run and an event, with its default, in one plain object (Drag.Profile, types/renderer/drag.d.ts).
// Wherever racers or clubs disagree the engine does not pick a side: it reads the profile (research.md §7). clean(raw) makes any saved or half-filled
// object into a complete profile (unknown values get their default, numbers are clamped); READY holds the ready-made profiles; describe() says a
// profile in plain words. Pure: no page, no store.
// Choices where ENGINE-SPEC.md is silent (docs/ENGINE-DECISIONS.md):
// - laneChoice 'betterLastEt' is the default and means "the better qualifier in round 1, after that the lower ET of the pair's previous round".
// - startBy 'countdown': when every lane is staged the tree starts after a fixed countdownMs (no random delay); used for home racing.
// - lockoutMs may be one number (every beam) or a number per beam; clean() gives a number per beam.
// - redToleranceMs (research.md §7 "red-light tolerance", default 0): a reaction time down to minus this is not a red light.
// - forStep(): the rules of one step of a race. The handicap follows the step; a race setup without a profile of its own (the Standard rules, id
//   'default') counts breakouts in a bracket and an index step, a profile somebody picked is respected, also with breakout off.
// - maxRunMs 0 = from the strip (DragStrip.maxRunUs). qualifyBy / qualifyTie are the qualifying rules of the event.
const DragProfileLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const ROLES: Drag.Role[] = ['prestage', 'stage', 'start', 'guard', 's60', 's330', 's660', 's1000', 'trapIn', 'finish'];
  const FOULS: Drag.Foul[] = ['deslot', 'redLight', 'breakout'];
  const lockouts = (ms: number) => Object.fromEntries(ROLES.map(r => [r, ms])) as Record<Drag.Role, number>;

  const DEFAULTS: Drag.Profile = {
    id: 'default',
    name: 'Standard',
    tree: 'full',
    amberMs: 500,
    proDelayMs: 400,
    ambersStayLit: false,
    redShowsStaging: false,
    handicap: 'none',
    startBy: 'director',
    countdownMs: 3000,
    autoArm: 'threeBulbs',
    autoTimeoutMs: 10000,
    stageHoldMs: 600,
    randomDelayMs: [600, 1100],
    prestageLimitMs: 0,
    stageLimitMs: 0,
    shotClockMs: 90000,
    repairPauseMs: 120000,
    overshoot: 'recoverable',
    courtesy: 'off',
    deepStage: 'allowed',
    guardBeam: false,
    etStart: 'stageRelease',
    speedFrom: 'trap',
    decimals: 4,
    rtDecimals: 3,
    lockoutMs: lockouts(300),
    etWindow: [0, 0],
    maxRunMs: 0,
    redToleranceMs: 0,
    order: ['deslot', 'redLight', 'breakout'],
    bothRedLight: 'firstLoses',
    deslotAfterFinish: 'ignore',
    unclear: 'rerun',
    noShow: 'opponentWins',
    winBy: 'firstToFinish',
    breakout: false,
    bothBreakout: 'closestToDial',
    tie: ['rt', 'rerun'],
    laneChoice: 'betterLastEt',
    byeRun: 'mustStage',
    passBye: 'losesLaneChoice',
    powerOn: 'always',
    cutOnFoul: true,
    cutAfterFinishMs: 0,
    launch: 'driver',
    qualifyBy: 'et',
    qualifyTie: ['et', 'speed', 'rt'],
    backupPct: 2,
    points: { rounds: [20, 40, 60, 80, 100], qualifying: [5, 4, 3, 2, 1], record: 10, attendance: 5 }
  };

  // ---- clean(raw): a complete profile ----
  const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
  const num = (v: unknown, d: number, min: number, max: number) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : d;
  };
  const bool = (v: unknown, d: boolean) =>
    v === true || v === 'true' || v === 'yes' ? true : v === false || v === 'false' || v === 'no' ? false : d;
  const range = (v: unknown, d: [number, number], max: number): [number, number] => {
    if (!Array.isArray(v) || v.length < 2) return [d[0], d[1]];
    const a = num(v[0], d[0], 0, max),
      b = num(v[1], d[1], 0, max);
    return a <= b || b === 0 ? [a, b] : [b, a];
  };
  // an ordered list of the allowed values, each once; empty or unknown: the default (missing fouls are added at the end, in the default order)
  const order = <T extends string>(v: unknown, list: readonly T[], d: T[], complete: boolean): T[] => {
    const got = Array.isArray(v) ? [...new Set(v.filter((x): x is T => list.includes(x as T)))] : [];
    if (!got.length) return [...d];
    return complete ? [...got, ...d.filter(x => !got.includes(x))] : got;
  };
  const numList = (v: unknown, d: number[]) => (Array.isArray(v) ? v.map(x => num(x, 0, 0, 100000)).slice(0, 64) : [...d]);

  function clean(raw?: Partial<Record<keyof Drag.Profile, unknown>> | null): Drag.Profile {
    const r: Partial<Record<keyof Drag.Profile, unknown>> = raw && typeof raw === 'object' ? raw : {},
      D = DEFAULTS;
    const lock: Record<Drag.Role, number> = lockouts(D.lockoutMs.finish);
    if (typeof r.lockoutMs === 'number' || typeof r.lockoutMs === 'string') ROLES.forEach(k => (lock[k] = num(r.lockoutMs, 300, 0, 5000)));
    else if (r.lockoutMs && typeof r.lockoutMs === 'object') {
      const o = r.lockoutMs as Record<string, unknown>;
      ROLES.forEach(k => (lock[k] = num(o[k], D.lockoutMs[k], 0, 5000)));
    }
    const pts = (r.points && typeof r.points === 'object' ? r.points : {}) as Partial<Record<keyof Drag.Points, unknown>>;
    return {
      id: typeof r.id === 'string' && r.id ? r.id : D.id,
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : D.name,
      tree: pick(r.tree, ['full', 'pro'], D.tree),
      amberMs: num(r.amberMs, D.amberMs, 100, 2000),
      proDelayMs: num(r.proDelayMs, D.proDelayMs, 100, 2000),
      ambersStayLit: bool(r.ambersStayLit, D.ambersStayLit),
      redShowsStaging: bool(r.redShowsStaging, D.redShowsStaging),
      handicap: pick(r.handicap, ['none', 'dial', 'index'], D.handicap),
      startBy: pick(r.startBy, ['director', 'auto', 'countdown'], D.startBy),
      countdownMs: num(r.countdownMs, D.countdownMs, 0, 60000),
      autoArm: pick(r.autoArm, ['threeBulbs', 'bothStaged'], D.autoArm),
      autoTimeoutMs: num(r.autoTimeoutMs, D.autoTimeoutMs, 1000, 120000),
      stageHoldMs: num(r.stageHoldMs, D.stageHoldMs, 0, 10000),
      randomDelayMs: range(r.randomDelayMs, D.randomDelayMs, 10000),
      prestageLimitMs: num(r.prestageLimitMs, D.prestageLimitMs, 0, 600000),
      stageLimitMs: num(r.stageLimitMs, D.stageLimitMs, 0, 600000),
      shotClockMs: num(r.shotClockMs, D.shotClockMs, 0, 3600000),
      repairPauseMs: num(r.repairPauseMs, D.repairPauseMs, 0, 3600000),
      overshoot: pick(r.overshoot, ['dq', 'recoverable'], D.overshoot),
      courtesy: pick(r.courtesy, ['off', 'warn', 'warnThenDq'], D.courtesy),
      deepStage: pick(r.deepStage, ['allowed', 'notAllowed'], D.deepStage),
      guardBeam: bool(r.guardBeam, D.guardBeam),
      etStart: pick(r.etStart, ['startTrigger', 'prestageRelease', 'stageRelease'], D.etStart),
      speedFrom: pick(r.speedFrom, ['trap', 'lastSegment', 'carLength'], D.speedFrom),
      decimals: Math.round(num(r.decimals, D.decimals, 3, 4)),
      rtDecimals: Math.round(num(r.rtDecimals, D.rtDecimals, 3, 4)),
      lockoutMs: lock,
      etWindow: range(r.etWindow, D.etWindow, 600000),
      maxRunMs: num(r.maxRunMs, D.maxRunMs, 0, 600000),
      redToleranceMs: num(r.redToleranceMs, D.redToleranceMs, 0, 100),
      order: order(r.order, FOULS, D.order, true),
      bothRedLight: pick(r.bothRedLight, ['firstLoses', 'rerun'], D.bothRedLight),
      deslotAfterFinish: pick(r.deslotAfterFinish, ['ignore', 'counts'], D.deslotAfterFinish),
      unclear: 'rerun',
      noShow: 'opponentWins',
      winBy: pick(r.winBy, ['firstToFinish', 'etOnly', 'closestToDial'], D.winBy),
      breakout: bool(r.breakout, D.breakout),
      bothBreakout: 'closestToDial',
      tie: order(r.tie, ['rt', 'et', 'rerun'] as const, D.tie, false),
      laneChoice: pick(r.laneChoice, ['betterQualifier', 'betterLastEt', 'alternate'], D.laneChoice),
      byeRun: pick(r.byeRun, ['mustStage', 'free'], D.byeRun),
      passBye: pick(r.passBye, ['losesLaneChoice', 'keepsLaneChoice'], D.passBye),
      powerOn: pick(r.powerOn, ['always', 'atStage', 'atGreen'], D.powerOn),
      cutOnFoul: bool(r.cutOnFoul, D.cutOnFoul),
      cutAfterFinishMs: num(r.cutAfterFinishMs, D.cutAfterFinishMs, 0, 60000),
      launch: pick(r.launch, ['driver', 'relay'], D.launch),
      qualifyBy: pick(r.qualifyBy, ['et', 'package', 'rt', 'index'], D.qualifyBy),
      qualifyTie: order(r.qualifyTie, ['et', 'speed', 'rt'] as const, D.qualifyTie, false),
      backupPct: num(r.backupPct, D.backupPct, 0, 20),
      points: {
        rounds: numList(pts.rounds, D.points.rounds),
        qualifying: numList(pts.qualifying, D.points.qualifying),
        record: num(pts.record, D.points.record, 0, 100000),
        attendance: num(pts.attendance, D.points.attendance, 0, 100000)
      }
    };
  }

  // ---- ready-made profiles: an id, a name and what differs from the defaults ----
  const READY_RAW: Partial<Drag.Profile>[] = [
    { id: 'home', name: 'Home practice', startBy: 'countdown', shotClockMs: 0, winBy: 'firstToFinish', byeRun: 'free' },
    { id: 'pro', name: 'Heads-up Pro tree', tree: 'pro', startBy: 'auto' },
    { id: 'bracket', name: 'Sportsman bracket', tree: 'full', handicap: 'dial', breakout: true, startBy: 'auto' },
    { id: 'index', name: 'Club index', tree: 'pro', handicap: 'index', breakout: true, startBy: 'auto', qualifyBy: 'index' },
    {
      id: 'proxy',
      name: 'Proxy test (relay launch)',
      tree: 'pro',
      launch: 'relay',
      powerOn: 'atGreen',
      startBy: 'countdown',
      winBy: 'etOnly',
      shotClockMs: 0,
      cutAfterFinishMs: 1000
    },
    {
      id: 'racehaven',
      name: 'Race Haven 1/24',
      tree: 'pro',
      startBy: 'director',
      shotClockMs: 90000,
      repairPauseMs: 120000,
      overshoot: 'recoverable',
      deslotAfterFinish: 'ignore'
    },
    { id: 'match', name: 'Match race win/lose', tree: 'pro', startBy: 'auto', decimals: 3 }
  ];
  const READY: Drag.Profile[] = READY_RAW.map(p => clean(p));
  const ready = (id: string) => READY.find(p => p.id === id) || null;

  // the rules as they are in a step of a race (null: no step)
  function forStep(profile: Drag.Profile, step: string | null): Drag.Profile {
    const p: Drag.Profile = JSON.parse(JSON.stringify(profile));
    if (step === 'bracket' || step === 'index') {
      p.handicap = step === 'bracket' ? 'dial' : 'index';
      if (p.id === DEFAULTS.id) p.breakout = true;
    } else if (step === 'qualifying' || step === 'proxy' || step === 'testTune') {
      p.handicap = 'none';
      p.breakout = false; // (nobody races against a dial-in here: a quick pass is a good pass)
    }
    return p;
  }

  // ---- in plain words ----
  const s = (ms: number) => (ms / 1000).toFixed(ms % 100 ? 2 : 1).replace(/\.0$/, '') + ' s';
  function describe(input?: Partial<Drag.Profile> | null): string[] {
    const p = clean(input),
      out: string[] = [];
    out.push(
      p.tree === 'pro'
        ? `Pro tree: all three ambers light together, green ${s(p.proDelayMs)} later.`
        : `Full tree: the ambers light one after another, ${s(p.amberMs)} apart, then green.`
    );
    if (p.handicap === 'dial') out.push('Bracket start: the car with the slower dial-in gets its green earlier by the difference.');
    if (p.handicap === 'index') out.push('Index start: each class gets its green according to its index.');
    if (p.launch === 'relay') out.push('Relay launch: the tree switches lane power on at green; no racer reaction.');
    out.push(
      p.startBy === 'auto'
        ? `Auto-start: arms when ${p.autoArm === 'threeBulbs' ? 'one car is staged and the other prestaged' : 'both cars are staged'}; the tree starts ${s(Math.max(p.stageHoldMs, p.randomDelayMs[0]))}–${s(Math.max(p.stageHoldMs, p.randomDelayMs[1]))} after both are staged, or after ${s(p.autoTimeoutMs)} anyway.`
        : p.startBy === 'countdown'
          ? `Countdown: when both cars are staged the tree starts after ${s(p.countdownMs)}.`
          : 'The race director opens staging and starts the tree.'
    );
    if (p.shotClockMs)
      out.push(
        `Shot clock: ${s(p.shotClockMs)} to stage${p.repairPauseMs ? `, with one repair pause of up to ${s(p.repairPauseMs)}` : ''}.`
      );
    if (p.prestageLimitMs) out.push(`A car that does not prestage within ${s(p.prestageLimitMs)} is disqualified.`);
    if (p.stageLimitMs) out.push(`A car that does not stage within ${s(p.stageLimitMs)} of prestaging is disqualified.`);
    out.push(
      p.overshoot === 'dq'
        ? 'Rolling through the stage beam while staging is a disqualification.'
        : 'Rolling through the stage beam while staging shows red until the car backs up; still through when the tree starts is a red light.'
    );
    if (p.courtesy !== 'off')
      out.push(
        `Courtesy staging: both cars prestage before either stages (${p.courtesy === 'warn' ? 'a warning' : 'a warning, then a disqualification'}).`
      );
    if (p.deepStage === 'notAllowed') out.push('Deep staging is not allowed.');
    out.push(
      `ET starts when the car ${p.etStart === 'startTrigger' ? 'triggers the start beam' : p.etStart === 'prestageRelease' ? 'leaves the prestage beam' : 'leaves the stage beam'}; RT is from green to that moment.`
    );
    out.push(
      p.speedFrom === 'trap'
        ? 'Speed is measured over the speed trap before the finish.'
        : p.speedFrom === 'lastSegment'
          ? 'Speed is measured over the last timed segment.'
          : 'Speed is the car length divided by the time the car blocks the finish beam.'
    );
    out.push(`Times are shown to ${p.decimals} decimals, reaction times to ${p.rtDecimals}.`);
    const foulWords: Record<Drag.Foul, string> = { deslot: 'deslot', redLight: 'red light', breakout: 'breakout' };
    out.push(
      `First or worse: ${p.order
        .filter(f => f !== 'breakout' || p.breakout)
        .map(f => foulWords[f])
        .join(', then ')} (worst first).`
    );
    out.push(p.bothRedLight === 'firstLoses' ? 'Both red: the first to red-light loses.' : 'Both red: the pair runs again.');
    out.push(
      p.deslotAfterFinish === 'ignore' ? 'A deslot after the finish does not count.' : 'A deslot after the finish counts as a deslot.'
    );
    out.push(
      p.winBy === 'firstToFinish'
        ? 'The first car to the finish wins (reaction time counts: a holeshot win is possible).'
        : p.winBy === 'etOnly'
          ? 'The lower ET wins; reaction time does not count.'
          : 'The ET closest to the dial-in wins.'
    );
    if (p.breakout)
      out.push('Running quicker than the dial-in is a breakout and loses; if both break out, the one closest to the dial-in wins.');
    const lc = {
      betterQualifier: 'the better qualifier',
      betterLastEt: 'the better qualifier in round 1, then the lower ET of the last round',
      alternate: 'the lanes alternate every round'
    };
    out.push(`Lane choice: ${lc[p.laneChoice]}.`);
    out.push(p.byeRun === 'mustStage' ? 'A bye run must stage and take the tree to advance.' : 'A bye advances without running.');
    if (p.powerOn !== 'always') out.push(`Lane power comes on ${p.powerOn === 'atStage' ? 'when staging opens' : 'at green'}.`);
    if (p.cutOnFoul) out.push("A foul cuts that lane's power.");
    out.push(`A record counts when it is backed up within ${p.backupPct} % at the same event.`);
    return out;
  }

  const api = { ROLES, FOULS, DEFAULTS, clean, READY, ready, forStep, describe };
  root.DragProfile = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragProfile: typeof DragProfileLib;
