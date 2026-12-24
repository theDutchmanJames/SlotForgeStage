// The time slips, the result screens and what the phones get of them (renderer/dragslipui.ts, dragresult.ts, draglive.ts).
declare namespace SF {
  interface DragSlipLane extends DragFigures {
    lane: Drag.Lane;
    label: string;
    id: string;
    name: string;
    car: string;
    num: string;
    cls: string;
    seed: number | null;
    dialUs: number | null;
    package: number | null;
    fouls: string[];
    win: boolean;
    /** the low ET of the round or session */
    low: boolean;
    /** the racer's best ET of the event with this pass (not on a first pass) */
    pb: boolean;
    record: boolean;
    /** how much later the light of this lane went green than the other one, µs (handicap start) */
    startUs: number;
  }
  interface DragSlip {
    runId: string;
    pairId: string;
    step: string;
    round: number;
    /** 'Round 2 · Pair 2' */
    title: string;
    /** 'Round 2' */
    roundName: string;
    /** 'Eliminations' */
    stepName: string;
    /** ISO date and time ('' when not known) */
    date: string;
    lanes: Partial<Record<Drag.Lane, DragSlipLane>>;
    winner: Drag.Lane | null;
    reason: string;
    movUs: number | null;
    lengths: number | null;
    rerun: boolean;
    /** judged, but not accepted by the race director yet */
    pending?: boolean;
    single: boolean;
    bye: boolean;
    director: boolean;
    handicap: string;
    conditions: { trackC: number | null; airC: number | null; humidity: number | null; prep: string } | null;
  }
  /** what is the same for every slip of an event */
  interface DragBook {
    name: string;
    kind: string;
    club: string;
    profile: string;
    tree: string;
    decimals: number;
    rtDecimals: number;
    /** as in the frame (left out: the setting) */
    speedUnit?: DragSpeedUnit;
    labels: Record<Drag.Lane, string>;
    strip: { name: string; scale: number; timedFt: number; carLengthMm: number; beams: Drag.Beam[] };
    /** the strip's ET record before the event, µs, and how close a second pass must be to back a new one up */
    recordUs: number | null;
    backupPct: number;
    slips: DragSlip[];
  }
  interface DragBookEntry {
    name: string;
    car: string;
    num: string;
    cls: string;
    seed: number | null;
  }
  interface DragBookInput {
    name: string;
    kind: string;
    club?: string;
    profile: { name: string; tree: string; decimals: number; rtDecimals: number; backupPct?: number };
    labels: Record<Drag.Lane, string>;
    strip: Drag.Strip;
    entry: (id: string) => DragBookEntry;
    handicapOf: (step: string) => string;
    /** how many ladder rounds the event has (0: no ladder) */
    rounds: number;
    bestOf?: number;
    recordUs?: number | null;
    speedUnit?: DragSpeedUnit;
    /** the passes, oldest first (session.ts PassRow, or the saved laps) */
    passes: Record<string, unknown>[];
  }
  interface DragResultRow {
    pos: number;
    word: string;
    id: string;
    name: string;
    car: string;
    seed: number | null;
    lane: Drag.Lane | null;
    note: string;
    rt: number | null;
    et: number | null;
    mmps: number | null;
    record: boolean;
    etWord: string;
    /** once the event is saved: its points (dragsystems.ts afterEvent) */
    pts?: DragResultPoints;
  }
  /** the points a racer got in the event, and the place in the series after it */
  interface DragResultPoints {
    points: number;
    series?: string;
    place?: number;
    total?: number;
  }
  /** all that a result screen is drawn from: the race window sends it to the second screen and the phones as it is */
  interface DragResultInput {
    frame: DragFrame;
    book: DragBook;
    rows: DragResultRow[];
    /** 'result', 'photo', 'graph', 'next', 'standings', 'ladder', 'over', 'wall' */
    view: string;
    /** the run the pair screens show ('' = the last one) */
    runId: string;
    look?: string;
    /** the second screen: a line with what is next instead of the buttons */
    tv?: boolean;
    saved?: string;
    /** the event is over (the bar offers the ways on) */
    over?: boolean;
    canUndo?: boolean;
  }
  /** what the race window gives to LiveShare.sender (the moving part of the live race) */
  interface DragLiveInput {
    raceId: string;
    phase: string;
    frame: DragFrame;
    book: DragBook;
    bookVer: number;
    rows: DragResultRow[];
    show: { view: string; runId: string; auto: boolean };
    over: boolean;
    canUndo: boolean;
    /** what the race window says under its state */
    notice: string;
    acks: [string, boolean, string][];
    /** what the running plugins show in their widgets (plugindisplayclient.ts raceViews) */
    pluginViews?: unknown;
  }
}
