// The drag frame (renderer/dragframe.ts): one plain JSON picture of the drag race, made from the session's snapshot. The race screen, the second
// screens, the phones and the widgets draw from it and nothing else. Every time is an integer number of microseconds; "at" is the race window's clock.
declare namespace SF {
  type DragStateKey =
    'idle' | 'called' | 'prestage' | 'staged' | 'tree' | 'running' | 'result' | 'review' | 'red' | 'aborted' | 'between' | 'done';
  /** the setting speedUnit: the unit a speed is shown and typed in (stored speeds stay mm per second) */
  type DragSpeedUnit = 'mph' | 'kmh';
  interface DragFigures {
    rt: number | null;
    et: number | null;
    splits: Partial<Record<Drag.Role, number>>;
    /** the real speed in mm per second (the shown mph and km/h come from it) */
    mmps: number | null;
  }
  interface DragHistRow extends DragFigures {
    label: string;
    foul: string;
    now: boolean;
    best: boolean;
  }
  interface DragFrameLane extends DragFigures {
    lane: Drag.Lane;
    label: string;
    entryId: string;
    name: string;
    nickname: string;
    callsign: string;
    flag: string;
    car: string;
    carMake: string;
    cls: string;
    team: string;
    owner: string;
    seed: number | null;
    /** the staging words: 'Prestaged', 'Staged' ... */
    status: string;
    bulbs: Drag.Bulbs;
    prestaged: boolean;
    staged: boolean;
    deep: boolean;
    red: boolean;
    finished: boolean;
    out: string;
    leaveAt: number | null;
    finishAt: number | null;
    /** the absolute moment of each beam */
    beams: Partial<Record<Drag.Role, number>>;
    package: number | null;
    dialUs: number | null;
    dialDelta: number | null;
    fouls: string[];
    win: boolean;
    stats: {
      bestEt: number | null;
      avgRt: number | null;
      /** how many reactions the average is made of */
      rts: number;
      avgEt: number | null;
      lastEt: number | null;
      lastRt: number | null;
      bestMmps: number | null;
      wins: number;
      passes: number;
    };
    hist: DragHistRow[];
    tyre: { name: string; compound: string; passes: number; life: number; left: number | null } | null;
  }
  interface DragFramePair {
    id: string;
    label: string;
    L: string;
    R: string;
    bye: boolean;
  }
  interface DragFeedRow {
    id: string;
    tag: string;
    win: string;
    lose: string;
    winEt: number | null;
    loseEt: number | null;
    reason: string;
    movUs: number | null;
    rerun: boolean;
    /** two racers and neither won */
    noWinner: boolean;
    round: string;
  }
  interface DragQualRow {
    pos: number;
    id: string;
    name: string;
    car: string;
    et: number | null;
    rt: number | null;
    mmps: number | null;
    passes: number;
    inField: boolean;
    bump: boolean;
  }
  interface DragSeatVm {
    id: string;
    name: string;
    seed: number | null;
    lane: '' | Drag.Lane;
    et: number | null;
    win: boolean;
    out: boolean;
    choice: boolean;
    tbd: string;
  }
  interface DragLadderPair {
    id: string;
    a: DragSeatVm;
    b: DragSeatVm;
    done: boolean;
    now: boolean;
    bye: boolean;
    movUs: number | null;
    reason: string;
  }
  interface DragMarkVm {
    label: string;
    name: string;
    car: string;
    us?: number | null;
    mmps?: number | null;
    where: string;
    record?: boolean;
  }
  interface DragCallVm {
    kind: string;
    title: string;
    text: string;
    color: string;
  }
  interface DragFrame {
    v: 1;
    at: number;
    state: DragStateKey;
    /** the run id of what is on the strip ('' when nothing is) */
    runId: string;
    labels: Record<Drag.Lane, string>;
    laneIds: Drag.Lane[];
    decimals: number;
    rtDecimals: number;
    /** the speed unit of the race computer, for every screen and phone (left out: the setting of the device that draws) */
    speedUnit?: DragSpeedUnit;
    event: { name: string; kind: string; club: string; done: boolean; entrants: number; runs: number };
    round: {
      step: string;
      stepName: string;
      title: string;
      sub: string;
      no: number;
      of: number;
      pair: number;
      pairs: number;
      label: string;
    };
    strip: { name: string; scale: number; timedFt: number; carLengthMm: number; stagingMm: number; shutdownMm: number; beams: Drag.Beam[] };
    rules: { name: string; tree: 'full' | 'pro'; handicap: string; startBy: string; redShowsStaging: boolean; ambersStayLit: boolean };
    tree: {
      startAt: number | null;
      treeAt: number | null;
      schedule: Drag.Schedule | null;
      /** how much later than the schedule the board's own tree runs, µs per lane (0 or absent: on the schedule) */
      shift: Partial<Record<Drag.Lane, number>>;
      shotClockLeftUs: number | null;
      paused: boolean;
    };
    lane: Partial<Record<Drag.Lane, DragFrameLane>>;
    verdict: {
      winner: Drag.Lane | null;
      reason: string;
      movUs: number | null;
      carLengths: number | null;
      rerun: boolean;
      notes: string[];
    } | null;
    call: DragCallVm | null;
    /** the lanes whose racer can still have the repair pause of this pair (left out: the rules have none) */
    repair?: Drag.Lane[];
    next: DragFramePair[];
    feed: DragFeedRow[];
    qual: {
      session: number;
      sessions: number;
      field: number;
      showBump: boolean;
      bump: DragQualRow | null;
      need: { lane: Drag.Lane; name: string; us: number } | null;
      rows: DragQualRow[];
    } | null;
    ladder: {
      size: number;
      rounds: { name: string; no: number; pairs: DragLadderPair[] }[];
      current: number;
      champion: string;
      cls: string;
    } | null;
    marks: {
      lowRound: DragMarkVm | null;
      lowEt: DragMarkVm | null;
      topSpeed: DragMarkVm | null;
      bestRt: DragMarkVm | null;
      record: DragMarkVm | null;
    };
    conditions: { trackC: number | null; airC: number | null; humidity: number | null; prep: string; at: string };
    /** the dial-ins a racer may still send from a phone (only when the event lets racers do it) */
    dials: { open: boolean; rows: { id: string; name: string; car: string; us: number | null; locked: boolean }[] };
    log: { at: number; text: string }[];
  }
  interface DragFrameContext {
    labels: Record<Drag.Lane, string>;
    now: number;
    source?: string;
    speedUnit?: DragSpeedUnit;
    review?: boolean;
    aborted?: boolean;
    done?: boolean;
    /** a rain delay is on: until when ('20:45') */
    rain?: string;
    /** the stop button was pressed, or a lane calls: the banner of every screen says so */
    hold?: DragCallVm | null;
    condAt?: string;
    /** the track record of this strip before the event, µs */
    recordUs?: number | null;
    recordName?: string;
    drivers?: Record<string, unknown>[];
    cars?: Record<string, unknown>[];
    classes?: Record<string, unknown>[];
    teams?: Record<string, unknown>[];
    club?: string;
  }
}
