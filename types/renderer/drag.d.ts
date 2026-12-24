// The shapes of the drag engine (renderer/drag/*.ts, SlotForge Stage): lanes, beams, the rule profile, the strip, the tree schedule, one run and its
// verdict. Global types: Drag.Lane, Drag.Profile, Drag.RunData ... Every time is an integer number of microseconds (µs) unless its name ends in Ms.
declare namespace Drag {
  /** the two lanes of a strip (the label shown, L/R or 1/2, is a display setting) */
  type Lane = 'L' | 'R';
  /** the role of a beam (sensor) of a lane; a strip uses only the roles it has */
  type Role = 'prestage' | 'stage' | 'start' | 'guard' | 's60' | 's330' | 's660' | 's1000' | 'trapIn' | 'finish';
  type Edge = 'block' | 'clear';
  /** a sensor event as every device delivers it: `us` is the board's µs timestamp, already mapped to the app clock */
  interface SensorEvent {
    lane: Lane;
    role: Role;
    edge: Edge;
    us: number;
  }
  /** the fouls the profile puts in order ("first or worse") */
  type Foul = 'deslot' | 'redLight' | 'breakout';
  /** what a lane can have against it in a run: the profile's fouls, plus a disqualification and not running at all */
  type LaneFoul = Foul | 'dq' | 'noShow' | 'noStart';
  type Reason = 'faster' | 'holeshot' | 'redLight' | 'breakout' | 'deslot' | 'noShow' | 'bye' | 'dq' | 'director' | 'rerun';

  /** series points (event.ts seriesPoints) */
  interface Points {
    /** points by the round reached: [round 1 (lost in round 1), round 2, ..., winner]; the last value is the winner's */
    rounds: number[];
    /** bonus by qualifying position: [No. 1, No. 2, ...] */
    qualifying: number[];
    /** bonus for a new (backed-up) record */
    record: number;
    /** points for taking part */
    attendance: number;
  }

  /** the rule profile: every rule of a run and an event (profile.ts DEFAULTS has the defaults; clean() makes any saved object into one) */
  interface Profile {
    id: string;
    name: string;
    // tree
    tree: 'full' | 'pro';
    amberMs: number;
    proDelayMs: number;
    ambersStayLit: boolean;
    redShowsStaging: boolean;
    handicap: 'none' | 'dial' | 'index';
    // staging
    startBy: 'director' | 'auto' | 'countdown';
    countdownMs: number;
    autoArm: 'threeBulbs' | 'bothStaged';
    autoTimeoutMs: number;
    stageHoldMs: number;
    randomDelayMs: [number, number];
    prestageLimitMs: number;
    stageLimitMs: number;
    shotClockMs: number;
    repairPauseMs: number;
    overshoot: 'dq' | 'recoverable';
    courtesy: 'off' | 'warn' | 'warnThenDq';
    deepStage: 'allowed' | 'notAllowed';
    guardBeam: boolean;
    // timing
    etStart: 'startTrigger' | 'prestageRelease' | 'stageRelease';
    speedFrom: 'trap' | 'lastSegment' | 'carLength';
    decimals: number;
    rtDecimals: number;
    /** per beam: after a counted edge, further edges of that beam within this time are ignored (bounce) */
    lockoutMs: Record<Role, number>;
    etWindow: [number, number];
    maxRunMs: number;
    redToleranceMs: number;
    // fouls
    order: Foul[];
    bothRedLight: 'firstLoses' | 'rerun';
    deslotAfterFinish: 'ignore' | 'counts';
    unclear: 'rerun';
    noShow: 'opponentWins';
    // winner
    winBy: 'firstToFinish' | 'etOnly' | 'closestToDial';
    breakout: boolean;
    bothBreakout: 'closestToDial';
    tie: ('rt' | 'et' | 'rerun')[];
    // lane choice and byes
    laneChoice: 'betterQualifier' | 'betterLastEt' | 'alternate';
    byeRun: 'mustStage' | 'free';
    passBye: 'losesLaneChoice' | 'keepsLaneChoice';
    // power
    powerOn: 'always' | 'atStage' | 'atGreen';
    cutOnFoul: boolean;
    cutAfterFinishMs: number;
    launch: 'driver' | 'relay';
    // qualifying
    qualifyBy: 'et' | 'package' | 'rt' | 'index';
    qualifyTie: ('et' | 'speed' | 'rt')[];
    // records
    backupPct: number;
    points: Points;
  }

  interface Beam {
    role: Role;
    /** position along the lane, mm from the stage beam (the prestage beam is negative) */
    posMm: number;
  }
  interface Strip {
    id: string;
    name: string;
    /** the scale as its denominator: 24 is 1/24, 64 is HO */
    scale: number;
    /** the timed distance in scale feet: 1320 (1/4 mile), 1000, 660 (1/8 mile) or any other */
    timedFt: number;
    beams: Record<Lane, Beam[]>;
    carLengthMm: number;
    stagingMm: number;
    shutdownMm: number;
  }

  /** the tree of one lane, in µs from the moment the tree starts */
  interface TreeLane {
    /** the handicap: how much later this lane's tree runs */
    offsetUs: number;
    amberOn: number[];
    amberOff: number[];
    green: number;
  }
  interface Schedule {
    tree: 'full' | 'pro';
    L: TreeLane;
    R: TreeLane;
    /** when the last green lights */
    endUs: number;
  }
  interface Bulbs {
    prestage: boolean;
    stage: boolean;
    amber: [boolean, boolean, boolean];
    green: boolean;
    red: boolean;
  }

  /** a racer in a pair: the engine reads only these fields and keeps the rest */
  interface Entry {
    id: string;
    name?: string;
    car?: string;
    classId?: string;
    /** the dial-in (bracket) or the class index (index racing), µs */
    dialUs?: number | null;
    seed?: number;
    [k: string]: unknown;
  }
  type Pair = Partial<Record<Lane, Entry | null>>;

  /** speed figures (units.ts speeds) */
  interface Speed {
    mmps: number;
    mps: number;
    realMph: number;
    realKmh: number;
    scaleMph: number;
    scaleKmh: number;
  }

  /** one lane of a run as the judge and the slip read it (run.ts result()) */
  interface LaneData {
    entry: Entry;
    /** the lane prestaged / staged at some point, and was staged when the tree started */
    prestaged: boolean;
    staged: boolean;
    stagedAtTree: boolean;
    deep: boolean;
    green: number | null;
    /** where the green time came from: the board (treeGreen) or the engine's own schedule */
    greenFrom: 'board' | 'computed' | null;
    /** the moment the lane left (per etStart) and the beam that gave it */
    leave: number | null;
    leaveFrom: Role | null;
    rt: number | null;
    red: boolean;
    /** the first block of each timed beam after the leave, absolute µs */
    beams: Partial<Record<Role, number>>;
    /** the splits from the leave (s60, s330, s660, s1000, trapIn), µs */
    splits: Partial<Record<Role, number>>;
    et: number | null;
    /** the absolute moment the car crossed the finish beam */
    finishAt: number | null;
    speed: Speed | null;
    deslot: boolean;
    deslotAt: number | null;
    deslotWhy: 'director' | 'timeout' | null;
    /** a deslot the director reported after the lane had finished (deslotAfterFinish decides whether it counts) */
    deslotAfterFinish: boolean;
    dq: boolean;
    dqWhy: string | null;
    noShow: boolean;
    noStart: boolean;
    warnings: string[];
    problems: string[];
  }
  interface RunData {
    id: string;
    profileId: string;
    stripId: string;
    treeStart: number | null;
    schedule: Schedule | null;
    lanes: Partial<Record<Lane, LaneData>>;
    /** every sensor event as it came in (raw, for recalculation) */
    events: SensorEvent[];
    aborted: boolean;
    abortWhy: string | null;
  }

  interface LaneVerdict {
    rt: number | null;
    et: number | null;
    splits: Partial<Record<Role, number>>;
    speed: Speed | null;
    finishAt: number | null;
    package: number | null;
    dialUs: number | null;
    dialDelta: number | null;
    fouls: LaneFoul[];
  }
  interface Verdict {
    winner: Lane | null;
    loser: Lane | null;
    reason: Reason;
    /** the margin of victory: the difference of the finish-line crossing times */
    mov: { us: number; carLengths: number | null } | null;
    perLane: Partial<Record<Lane, LaneVerdict>>;
    rerun: boolean;
    notes: string[];
  }

  /** what the run asks of the hardware and the screens */
  type Command =
    | { cmd: 'tree'; start: number; schedule: Schedule; greens: Partial<Record<Lane, number>>; relay: boolean }
    | { cmd: 'treeAbort'; at: number }
    | { cmd: 'power'; lane: Lane; on: boolean; at: number }
    | { cmd: 'win'; lane: Lane | null; at: number } // (null: no winner any more, the light goes off)
    | { cmd: 'state'; state: string; at: number }
    | { cmd: 'foul'; lane: Lane; foul: string; at: number };
}
