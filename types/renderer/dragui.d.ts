// The drag race window's shapes (renderer/devices.ts, dragsources.ts, race.ts, dragcontrol.ts): the timing sources and what a race binds to.
declare namespace SF {
  /** what a timing source can do: who runs the tree, whether it sees the beams, measures RT / ET, needs keys or typed results */
  interface DragSourceCaps {
    tree: 'board' | 'app';
    beams: boolean;
    rt: boolean;
    et: boolean;
    keys: 'none' | 'finish' | 'launch';
    manual: boolean;
    /** the source makes the staging itself (no staging beams): the cars count as staged once staging opens */
    autoStage: boolean;
  }
  /** what a timing source sends to the race */
  type DragSourceEvent =
    | { type: 'sensor'; ev: Drag.SensorEvent }
    | { type: 'green'; lane: Drag.Lane; us: number }
    | { type: 'status' }
    /** a button at the strip: stop (the director's call), the call button of a lane, call or arm (start), the next pair, swap the lanes */
    | { type: 'button'; button: DragButton }
    /** the board cut the power (its stop button), or takes orders again */
    | { type: 'stopped'; on: boolean }
    | { type: 'fault'; text: string };
  type DragButton = 'stop' | 'callL' | 'callR' | 'next' | 'swap' | 'start';
  /** a simulated car of the virtual strip: its figures */
  interface DragSimFigures {
    etMs: number;
    rtMs: number;
    redChance?: number;
  }
  /** what the race gives a source when it binds it */
  interface DragBindContext {
    lanes(): Drag.Lane[];
    now(): number;
    emit(e: DragSourceEvent): void;
    carFor(lane: Drag.Lane): DragSimFigures | null;
    strip(): Drag.Strip;
    profile(): Drag.Profile;
  }
  /** a source bound to a race */
  interface DragBinding {
    send(cmd: Drag.Command): void;
    off(): void;
    status(): { text: string; tone: string };
    press?(lane: Drag.Lane, t: number): boolean;
    manual?(values: Partial<Record<Drag.Lane, { rt?: number | null; et?: number | null; mph?: number | null }>>, t: number): boolean;
    force?(o: { lane: Drag.Lane; rtMs?: number; etMs?: number; noShow?: boolean }): void;
    info?(): Record<string, unknown>;
    /** the stop button of the board has cut the power: it stays off until resume() (false: the button is still pressed) */
    stopped?(): boolean;
    resume?(): boolean;
  }
  interface DragSourceDef {
    id: string;
    name: string;
    sub: string;
    note: string;
    caps: DragSourceCaps;
    connected(): boolean;
    /** false: only the device that is remembered; true: it, or the person is asked; 'choose': always asked. port: exactly this one */
    connect?(force?: boolean | 'choose', port?: unknown): Promise<boolean>;
    close?(): Promise<void>;
    bind(ctx: DragBindContext): DragBinding;
  }
}
// the view models of the drag race window (race.ts makes them, dragcontrol.ts draws them)
declare namespace SF {
  interface DragCellsVm {
    rt: string;
    s60: string;
    s330: string;
    et: string;
    /** the speed as it is shown, in `unit` (left out: mph) */
    mph: string;
    unit?: DragSpeedUnit;
    best?: string;
  }
  interface DragLaneVm {
    lane: Drag.Lane;
    label: string;
    entryId: string;
    name: string;
    sub: string;
    bulbs: Drag.Bulbs;
    tag: '' | 'win' | 'red';
    badges: { text: string; cls: string }[];
    stagingText: string;
    dial: string;
    dialNote: string;
    dialEdit: boolean;
    run: DragCellsVm;
    best: string;
    bestNote: string;
    tyres: string;
    can: {
      press: boolean;
      deslot: boolean;
      foul: boolean;
      bye: boolean;
      /** undefined: the rules have no repair pause */ repair?: boolean;
    };
  }
  interface DragBarVm {
    race: string;
    state: { key: string; kicker: string; title: string; sub: string };
    clock: string;
    clockNote: string;
    lanes: DragLaneVm[];
    controls: { act: string; label: string; key: string; cls: string; disabled: boolean }[];
    pills: string;
    msg?: string;
  }
  interface DragPairVm {
    L: string;
    R: string;
    note?: string;
  }
  interface DragColumnVm {
    labels: Record<Drag.Lane, string>;
    pair: [string, string][];
    ladder: { head?: string; text: string; et?: string; cls?: string; lane?: Drag.Lane }[] | null;
    next: DragPairVm[];
    canSwap?: boolean;
    conditions: { trackC: number | null; airC: number | null; humidity: number | null; prep: string };
    log: { at: string; text: string }[];
    canUndo: boolean;
  }
  interface DragOverVm {
    title: string;
    facts: { k: string; v: string; note?: string }[];
  }
  interface DragRunsVm {
    tab: string;
    tabs: { id: string; name: string }[];
    head: string[];
    rows: { text: string; cls?: string; lane?: Drag.Lane }[][];
  }
  interface DragReviewLaneVm {
    lane: Drag.Lane;
    label: string;
    name: string;
    car: string;
    badge: string;
    badgeCls: string;
    cells: DragCellsVm;
    foul: string;
    changed: boolean;
    pkg: string;
  }
  interface DragReviewVm {
    kicker: string;
    title: string;
    text: string;
    lanes: DragReviewLaneVm[];
    winners: { id: string; text: string; on: boolean }[];
    reason: string;
    changes: { k: string; who: string; text: string; mv: string }[];
    foot: string;
  }
  interface DragStateInput {
    /** a rain delay is on: until when ('20:45') */
    rain?: string;
    /** the start waits: the stop button, or the call button of a lane */
    hold?: { kind: string; title: string; sub: string } | null;
    done?: boolean;
    aborted?: boolean;
    runState?: string | null;
    prestaged?: string[];
    red?: string | null;
    reason?: string | null;
    loser?: string | null;
    tree?: string;
    lanes: number;
    names?: Partial<Record<Drag.Lane, string>>;
    title?: string;
    sub?: string;
    nextTitle?: string;
  }
}
