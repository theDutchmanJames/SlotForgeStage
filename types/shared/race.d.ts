// The race as the engine keeps it (renderer/engine.ts createRace), and the small objects it passes around. docs/typescript-plan.md,
// phase 8: written from the code that makes them and checked against what the full test suite saw at run time. Global types: SF.Car, SF.RaceEvent ...
declare namespace SF {
  /** a car in the race (engine.ts carState, on top of its entry), with what is added while it runs. (A car restored from an
   * older snapshot, engine.ts R.restore, is its entry plus what the snapshot kept: the code reads the lists with a `|| []` fallback, keep it.) */
  interface Car extends RaceEntry {
    laps: number[];
    /** per lap: it was slower than the deslot time */
    bad: boolean[];
    points: number;
    undoPoints: number;
    dq: boolean;
    pending: PendingPenalty[];
    served: ServedPenalty[];
    extraMs: number;
    specialLaps: number;
    penaltyPitTiers: number[];
    adjMs: number;
    adjLaps: number;
    adjPoints: number;
    /** lap numbers (0-based) */
    invalid: number[];
    removed: number[];
    yellowFast: number[];
    pitLaps: number[];
    redLaps?: number[];
    resumedLaps?: number[];
    servedNow: boolean;
    last: number;
    total: number;
    best: number | null;
    done: boolean;
    place: number;
    retired: boolean;
    retiredAt?: number | null | true;
    retiredBy?: string;
    sector: number | null;
    secOrder: number | null;
    secAt: string;
    /** (2026-12) sector times from the sector sensors (sectors.ts): per lap [s1, s2, s3] in ms or null, as laps; and the lap being driven */
    sectors?: ((number | null)[] | null)[];
    sectorRun?: { start: number; at: (number | null)[] } | null;
    /** when the car stopped on the pit sensor (null: it is not in the pits) */
    blockAt: number | null;
    pit: PitStop | null;
    pits: LastPit[];
    lastPit: LastPit | null;
    outlap: boolean;
    started: boolean;
    resumed?: boolean;
    redInterrupted?: boolean;
    pausedLap?: boolean;
    /** a rule plugin's lap: its time */
    pluginLaps?: { timeMs: number }[];
    dqWasRetired?: boolean;
    dqWasDone?: boolean;
    dnfUndone?: number | true | null;
    /** (a car also keeps what its entry brought: engine.ts copies the entry's fields onto it) */
    [extra: string]: unknown;
  }

  /** who drives in a lane (the race setup's entries, engine cfg.entries) */
  interface RaceEntry {
    lane: number;
    driverId?: string;
    driverName?: string;
    nickname?: string;
    callsign?: string;
    avatar?: string;
    flag?: string;
    carId?: string;
    carName?: string;
    carPicture?: string;
    /** (2026-12) the car's Car make, and the logo of that make (renderer/carmakers.ts) */
    carMake?: string;
    makeLogo?: string;
    carScale?: string;
    teamId?: string;
    teamName?: string;
    teamPicture?: string;
    asTeam?: boolean;
    /** a team entry: the names of its drivers */
    teamDrivers?: string[];
    participant?: number;
    raceClass?: string;
  }

  /** a penalty a car has to serve in the pits (engine.ts: assign) */
  interface PendingPenalty {
    name: string;
    kind: string;
    seconds: number;
    extra: number;
    unserved: number;
    at: number;
    mandatory?: boolean;
    afterFinish?: boolean;
    /** a penalty of the ladder: its tier, and since when it counts */
    ladderTier?: number;
    since?: number;
  }
  interface ServedPenalty extends PendingPenalty {
    servedAt: number;
  }
  /** a pit stop that is going on (engine.ts: pitCheck) */
  interface PitStop {
    start: number;
  }
  /** a pit stop that is over */
  interface LastPit {
    at: number;
    duration: number;
  }
  /** something that happened in a race (engine.ts: log): the type says what; the other fields depend on it */
  interface RaceEvent {
    type: string;
    /** the index of the car in the race (-1: none) */
    car: number;
    t: number;
    raceMs: number;
    lane: number;
    driverName: string;
    action?: string;
    amount?: number;
    asked?: string;
    at?: number;
    automatic?: boolean;
    by?: string;
    delta?: number;
    dist?: number;
    driver?: string;
    dry?: number;
    due?: number | null;
    duration?: number;
    early?: boolean;
    effect?: string;
    extra?: number;
    flag?: string;
    from?: string;
    fromName?: string;
    how?: string;
    id?: number;
    kind?: string;
    lap?: number;
    laps?: number;
    len?: number;
    level?: number | string;
    life?: number;
    m?: number;
    missed?: string[];
    mode?: string;
    ms?: number;
    n?: number;
    name?: string;
    need?: number;
    next?: string;
    nextName?: string;
    note?: string;
    of?: number;
    ok?: boolean;
    onOwn?: boolean;
    out?: boolean;
    over?: boolean;
    pct?: number;
    percent?: number;
    plugin?: string;
    points?: number;
    refuelled?: number;
    reset?: boolean;
    rule?: string;
    seconds?: number;
    sets?: number;
    state?: string;
    stintLaps?: number;
    stintM?: number;
    stintMs?: number;
    stop?: boolean;
    stops?: number;
    target?: number;
    timeMs?: number;
    to?: string;
    toName?: string;
    total?: number;
    two?: boolean;
    tyre?: string;
    urgent?: boolean;
    was?: number | string;
    wet?: boolean;
    why?: string;
    within?: number;
  }

  /** a race as the engine runs it (engine.ts createRace's R): its state, and the methods the screens, the systems and the tests call. Methods
   * take a car's index (i) and a time (t, ms on the race's clock: performance.now() in the app). A member of a system is there only when the
   * race uses that system. */
  interface Race {
    cfg: Record<string, any>; // any: the race config race.ts builds; its many system parts are read by fixed names and not typed one by one
    type: string;
    status: 'ready' | 'running' | 'paused' | 'finished';
    t0: number;
    pausedAt: number;
    endAt: number;
    timeUp: boolean;
    finished: number;
    endedBy: string;
    flag: '' | 'yellow' | 'red';
    yellowAt: number | null;
    cars: Car[];
    events: RaceEvent[];
    calls: RaceCall[];
    lapLimit: number;
    resumes: number;
    /** how often the race was started (a resume is not a start): set by the first start */
    starts?: number;
    sectors: { count: number; names: string[] } | null;
    penalty: PenaltySettings;
    yellow: YellowSettings;
    /** (null: the race has none) */
    distance: DistanceSettings | null;
    /** a timed race whose cars are compared by the distance they drove (distance.ts compare; null: by laps) */
    compare: { by: 'distance'; lanes: { lane: number; length: number }[] } | null;
    /** the laps of a car that count */
    goodLaps(c: Car): number[];
    /** a car's time penalty from its penalty points (ms) */
    penMs(c: Car): number;
    // the clock
    start(t: number): unknown;
    tick(t: number): void;
    pause(t: number): void;
    resume(t: number): void;
    stop(t: number): void;
    /** (2.7.1) Finish practice: the practice ends as finished ('Practice finished'), not stopped */
    finish(t: number): void;
    elapsed(t: number): number;
    lapElapsed(i: number, t: number): number;
    // laps and crossings
    cross(i: number, t: number, o?: unknown): boolean;
    block(i: number, t: number, crossed?: unknown): boolean;
    unblock(i: number, t: number): boolean;
    removeLap(i: number, n: number, recalc?: unknown): boolean;
    restoreLap(i: number, n: number): boolean;
    setInvalid(i: number, n: number, on: boolean): boolean;
    /** n: the sector, or null or '' to clear it */
    setSector(i: number, n?: string | number | null): boolean;
    moveSector(i: number, dir: number): boolean;
    sectorGroup(i: number): number[];
    sectorName(n: number): string;
    lapsOf(c: Car): number;
    limitOf(c: Car): number;
    finishedLaps(c: Car): boolean;
    timeOf(c: Car): number;
    distOf(c: Car): number | null;
    distanceGapTo(car: Car, reference: unknown): number | null;
    standings(): RaceStanding[];
    /** per car (by index): its place, the gaps to the leader and to the car ahead (ms, null when there is none), and the laps it is down */
    gapInfo(): ({ pos: number; lead: number | null; ahead: number | null; down: number } | null)[];
    estimateOf(c: Car): unknown;
    spentOf(c: Car, t: number, penalties?: unknown): unknown;
    // the Race Director
    addPoints(i: number, n: number, t: number, why?: string): boolean;
    addTime(i: number, ms: number): boolean;
    adjust(i: number, a: unknown, t: number): boolean;
    adjustReset(i: number): boolean;
    adjOf(c: Car): { ms: number; laps: number; points: number };
    assign(i: number, typeIndex: number, t: number): boolean;
    forgive(i: number, k: number): boolean;
    restorePoints(i: number): boolean;
    nullify(i: number): boolean;
    setDq(i: number, on: boolean): boolean;
    setDnf(i: number, on: boolean): boolean;
    retire(i: number, t: number): boolean;
    unretire(i: number, t: number): boolean;
    setFlag(kind: string, t: number): void;
    call(i: number, t: number): unknown;
    resolveCall(id: number, how: string, t: number, o?: unknown): boolean;
    logEvent(type: string, i: number, t: number, data?: Record<string, unknown>): RaceEvent;
    penaltyEffects(c: Car): unknown;
    rulesSnapshot(): { version: number; config: unknown };
    pluginTimeOf(c: Car): unknown;
    pluginPointsOf(c: Car, pos: number): unknown;
    // the pits
    pitTime(i: number, t: number): { live: boolean; ms: number } | null;
    // saving and restoring
    snapshot(t: number): unknown;
    restore(snap: unknown): boolean;
    /** (restoring a race copies its fields by name) */
    [field: string]: unknown;
  }
  /** a call from a lane to the Race Director (engine.ts R.call) */
  interface RaceCall {
    id: number;
    car: number;
    t: number;
    open: boolean;
    /** how it ended: 'penalty' or 'dismiss' ('' while open) */
    how: string;
    note?: string;
  }
  /** a place in the standings (engine.ts R.standings) */
  interface RaceStanding {
    pos: number;
    index: number;
    car: Car;
    gap: string;
  }
  /** a place in a heat: a participant (p) in a lane, as heats.ts and rotation.ts read it. It covers both a schedule's place ({ p, lane }, both
   * always there: SF.HeatSlot, as the stored schedules settings.heatEdits and state.race.schedule hold it) and a driver of a heat list
   * ({ p?, lane: number | null, name }). */
  interface HeatPlace {
    lane: number | null;
    p?: number;
    name?: string;
  }
  /** a place in a heat of a schedule: participant p (from 0) on lane (from 0) (heats.ts plan, rotation.ts scheduleFor) */
  interface HeatSlot {
    p: number;
    lane: number;
  }
  /** a heat of a rotation (rotation.ts clean): its label, whether it is locked, its places */
  interface RotationHeat {
    label: string;
    locked: boolean;
    places: HeatSlot[];
  }

  /** a call of the announcer (announcer.ts CALLS, and the ones audiocalls.ts extend adds): its words, and the values they may use */
  interface AnnouncerCall {
    id: string;
    group: string;
    label?: string;
    section?: string;
    vars?: string[];
    lines?: string[];
    tokens?: boolean;
    defaultOn?: boolean;
    added?: boolean;
  }
}
