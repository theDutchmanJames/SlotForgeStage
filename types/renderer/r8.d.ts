// Types of set r8 (docs/typescript-plan.md, phase 8), written from the code that makes each value: the championship screens, the widget timing
// figures, the General page, the chart widgets and the live grids, the Performance figures, the announcer and the smaller screens beside them, and
// the audio studio and Layout Try. Each part below starts with a note naming the files it serves.

// Types of set r8 (part c): the grid rules of livegrid.ts, the chart widgets (chartwidgets.ts), the General page of the race screen (generalpage.ts)
// and the widget timing figures (timing.ts). docs/typescript-plan.md, phase 8: written from the code that makes each value.
declare namespace SF {
  /** what a widget reads of the race (dragframe.ts shared makes it, for the race window, a viewer and the previews) */
  interface TimingFrame {
    /** the frame of the drag race, and the clock to read it at (µs) */
    drag?: DragFrame;
    nowUs?: number;
    /** the time to read the race at (ms on the race's clock) */
    now: number;
    /** since the start of the tree (ms) */
    elapsedMs?: number;
    /** between, running, finished */
    phase: string;
    raceId?: unknown;
    trackName?: string;
    layout?: Partial<WidgetLayout> | null;
    imageSets?: ImageSet[];
    teams?: { id: string; name?: string; picture?: string }[];
    clubLogo?: string;
    /** the views the running plugins gave (a viewer; the race window asks for them itself) */
    pluginViews?: unknown;
    /** the editor's sample race */
    preview?: boolean;
    carByLane(lane: number | null | undefined): TimingCar | null;
    laneColorsOf?(lane: number): { bg?: string; color?: string };
    /** what a paint keeps (timing.ts beginFrame) */
    [frame: symbol]: WeakMap<object, unknown> | undefined;
  }
  /** what dragframe.ts shared is given beside the frame: the static part of the race screen */
  interface DragSharedInput extends Partial<Omit<TimingFrame, 'drag'>> {
    /** the pictures per entry: the racer, the car, the logo of its make, the team */
    pics?: Record<string, { avatar?: string; car?: string; make?: string; team?: string }>;
  }
  /** the racer and the car of a lane as the identity widgets read them */
  interface TimingCar {
    lane: number;
    driverId?: string;
    driverName?: string;
    nickname?: string;
    callsign?: string;
    avatar?: string;
    flag?: string;
    carName?: string;
    carPicture?: string;
    carMake?: string;
    makeLogo?: string;
    teamName?: string;
    teamPicture?: string;
  }
  /** the options of a row of the Settings Sheet as generalpage.ts R makes it: the hint under its name, and a class */
  interface GeneralRowOptions {
    hint?: Element[];
    cls?: string;
  }
  /** how generalpage.ts makes a row of the Settings Sheet (R of build or storageOn): its name, the words under it, its controls (a control, a list, or null) */
  type GeneralRowMaker = (title: string, desc: string, controls: unknown, o?: GeneralRowOptions) => HTMLElement;
  /** how generalpage.ts makes a group of rows of the Settings Sheet in a box (group of build or storageOn): its heading and note, its rows (null: left out) */
  type GeneralGroupMaker = (into: HTMLElement, title: string, note: string, rows: (HTMLElement | null)[]) => HTMLElement;
  /** a page of App Settings in the Double Rail (generalpage.ts SettingsRail PAGES): its lead, and where its tabs, sections and body are */
  interface SettingsRailPage {
    lead: string;
    /** every section of the page, one under the other */
    all?: boolean;
    /** the selector of the page's own tabs, and the name of their list */
    tabs?: string;
    tabsLabel?: string;
    /** the selector of the part that becomes the sheet */
    body?: string;
    /** the sections as tabs, after this element */
    secTabs?: string;
    /** a section of the page that is not shown now */
    hide?: (id: string) => boolean;
  }
  /** a widget as timing.ts draws it: a layout's widget, or a part of one (a leaderboard of a grid, a cell, a composition's component) */
  type TimingWidget = Partial<Widget> & { type: string };
  /** what timing.ts content gives for a widget: its HTML, and maybe its colours, the design rule that holds, the parts of a composition */
  interface TimingContent {
    html: string;
    bg?: string;
    color?: string;
    designRule?: unknown;
    components?: WidgetComponentDescriptor[];
  }
}

// The types of part d of set r8 of docs/typescript-plan.md, phase 8 (the Performance figures, the announcer, the packs,
// the rule plugins, the widget settings, the database views, the seat swap, the DS simulator and protocol, the Trackmate monitor, BoP and the
// smaller screens beside them): what those files make and pass around that the shared types do not already name.
declare namespace SF {
  // ---- perf.ts: the Performance line and report ----
  /** a part of a screen update or a script, by name, in ms (perf.ts outParts, loafFrom) */
  interface PerfPart {
    name: string;
    ms: number;
  }
  /** the widgets of one type in one update, added up (perf.ts worstWidgets, outWidgets) */
  interface PerfWidgetSum {
    type: string;
    count: number;
    ms: number;
    draw: number;
    write: number;
    fit: number;
  }
  /** an update of SLOW_UPDATE ms or more kept for the window (perf.ts createMonitor: [time, ms, parts, widgets]) */
  type PerfSlowUpdate = [number, number, [string, number][] | null, PerfWidgetSum[] | null];
  /** a long animation frame made safe (perf.ts loafFrom) */
  interface PerfLoaf {
    dur: number;
    script: number;
    render: number;
    forced: number;
    top: PerfPart | null;
  }
  /** a script of a long animation frame, as the browser tells it (perf.ts loafFrom; not in the DOM types) */
  interface PerfLoafScript {
    duration?: number;
    forcedStyleAndLayoutDuration?: number;
    sourceFunctionName?: string;
    invoker?: string;
    sourceURL?: string;
  }
  /** a long-animation-frame entry: a PerformanceEntry with what Chromium adds (perf.ts loafFrom; not in the DOM types) */
  interface PerfLoafEntry {
    duration: number;
    startTime: number;
    renderStart?: number;
    scripts?: PerfLoafScript[];
  }
  /** the one-second pile the parts and the widgets of the updates are added to (perf.ts createMonitor pile) */
  interface PerfBucket {
    start: number;
    parts: Record<string, number>;
    widgets: Record<string, number[]>;
  }
  /** the worst figures of the race that started last, as the monitor keeps them (perf.ts createMonitor newRace) */
  interface PerfRaceWorst {
    wall: number;
    t0: number;
    frame: number;
    update: number;
    updateAt: number | null;
    updateParts: [string, number][] | null;
    updateWidgets: PerfWidgetSum[] | null;
    long: number;
    load: number;
    loaf: number;
    minFps: number | null;
  }
  /** the worst figures of the race as the snapshot tells them (perf.ts snapshot) */
  interface PerfRaceOut {
    wall: number;
    seconds: number;
    frame: number;
    update: number;
    updateAt: number | null;
    updateParts: PerfPart[];
    updateWidgets: PerfWidgetSum[];
    long: number;
    load: number;
    loaf: number;
    minFps: number | null;
  }
  /** the slowest update of a history row, when it kept its parts and widgets (perf.ts slowOf) */
  interface PerfSlowRow {
    ms: number;
    parts: PerfPart[];
    widgets: PerfWidgetSum[];
  }
  /** a row of the history, one every 30 seconds of a race (perf.ts sample) */
  interface PerfHistoryRow {
    at: number;
    fps: number | null;
    update: number | null;
    updateMax: number | null;
    load: number | null;
    memMB: number | null;
    winCpu: number | null;
    heapMB: number | null;
    dom: number | null;
    slow: PerfSlowRow | null;
  }
  /** something that happened, with its clock time (perf.ts mark, cleanMain) */
  interface PerfMark {
    at: number;
    text: string;
  }
  /** the slow frames of the last ten seconds, on average (perf.ts snapshot) */
  interface PerfLoafSum {
    count: number;
    avg: number;
    max: number;
    script: number;
    render: number;
    forced: number;
    top: PerfPart[];
  }
  /** the widgets of a type, on average per update (perf.ts snapshot) */
  interface PerfWidgetAvg {
    type: string;
    avg: number;
    draw: number;
    write: number;
    fit: number;
    count: number;
  }
  /** what the window measured over the last ten seconds; race, history and marks are added last (perf.ts snapshot) */
  interface PerfSnapshot {
    seconds: number;
    fps: number | null;
    slowest: number | null;
    updates: number | null;
    updateAvg: number | null;
    updateMax: number | null;
    updateLoad: number | null;
    longCount: number;
    longMax: number;
    skipped: number | null;
    parts: { name: string; avg: number }[];
    widgets: PerfWidgetAvg[];
    loaf: PerfLoafSum | null;
    race?: PerfRaceOut | null;
    history?: PerfHistoryRow[];
    marks?: PerfMark[];
  }
  /** what the monitor keeps (perf.ts createMonitor) */
  interface PerfMonitorState {
    frames: [number, number][];
    updates: [number, number][];
    longs: [number, number][];
    skip: [number, number][];
    loafs: [number, PerfLoaf][];
    buckets: PerfBucket[];
    cur: PerfBucket | null;
    last: number | null;
    started: number | null;
    race: PerfRaceWorst | null;
    hist: PerfHistoryRow[];
    histAt: number | null;
    marks: PerfMark[];
    upd: [string, number][];
    updw: [string, number, number, number][];
    slowups: PerfSlowUpdate[];
  }
  /** a window of the app as the core tells it, made safe (perf.ts cleanMain) */
  interface PerfWindow {
    title: string;
    live: boolean;
    visible: boolean;
    minimized: boolean;
    focused: boolean;
    pid: number | null;
    cpu: number | null;
    memMB: number | null;
    shares: boolean;
  }
  /** what only the window knows, for the report (perfui.ts panel: the look, picmemo.ts linkStats, race.ts PerfUI.race) */
  interface PerfReportExtra {
    version?: string;
    when?: string;
    screen?: { w: number; h: number; dpr: number } | null;
    look?: { depth: string; layers: boolean } | null;
    links?: {
      on?: boolean;
      count?: number;
      bytes?: number;
      ready?: { made?: number; left?: number; waiting?: number; ms?: number };
    } | null;
    race?: { name?: string; widgets?: number; lanes?: number } | null;
  }
  /** the clocks of a monitor, for the tests (perf.ts createMonitor) */
  interface PerfMonitorOptions {
    now?: () => number;
    wall?: () => number;
  }
}

// The Content Packs page (packsui.ts)
declare namespace SF {
  /** a theme of a content pack (packs:list; packsui.ts render) */
  interface ContentPackTheme {
    id: string;
    name: string;
    colors: Record<string, string>;
    warnings: string[];
  }
  /** a content pack as the pack library shows it: installed, or chosen to install (packs:list, packs:open; packsui.ts render) */
  interface ContentPackView {
    manifest: { id: string; name: string; author?: string; version?: string; license?: string; description?: string };
    enabled?: boolean;
    compatibility?: string;
    counts: Record<string, number>;
    themes: ContentPackTheme[];
    previousVersion?: string;
    previousAuthor?: string;
  }
  /** the content of one kind that can be put in a pack: its name, and the saved items (packs:list choices) */
  interface ContentPackChoice {
    label: string;
    items: { id: string; name: string }[];
  }
  /** the pack library as the Content Packs page shows it (packs:list; packsui.ts render) */
  interface ContentPackModel {
    raceLocked?: boolean;
    error?: string;
    packs: ContentPackView[];
    choices: Record<string, ContentPackChoice>;
    apiVersion: number | string;
    appVersion: string;
    canRecover?: boolean;
  }
}
// The rule plugins (ruleplugin.ts)
declare namespace SF {
  /** a step of a rule plugin's plan, checked by ruleplugin.ts expression: a variable ({ var }) or an operator with its arguments ({ op, args }) */
  interface RuleExpression {
    var?: string;
    op?: string;
    args?: RuleExpr[];
  }
  /** an expression of a rule plugin's plan: a number, or a step (ruleplugin.ts expression, evaluate) */
  type RuleExpr = number | RuleExpression;
  /** a rule plugin as the race keeps it: who made it, its settings, and the checked plan (ruleplugin.ts snapshot; engine.ts) */
  interface RulePluginSnapshot {
    api: number;
    id: string;
    name: string;
    version: string;
    digest: string;
    settings: Record<string, unknown>;
    plan: Record<string, RuleExpr>;
  }
  interface Car {
  }
}
// The list views of the database pages (database/views.ts)
declare namespace SF {
  /** a column (or a row) a View settings bar offers (database/views.ts viewGroup): its title, and when it is shown */
  interface ViewChoice extends ViewColumn {
    label: string;
    note?: string;
  }
}
// Swap Seats (heats/swapseats.ts)
declare namespace SF {
  interface Session {
  }
}
// The Trackmate page's Live monitor (tmmonitor.ts)
declare namespace SF {
  /** a lane of the Live monitor: its passes, the last one (ms), the last and the best time between two (tmmonitor.ts hit) */
  interface TmMonitorLane {
    passes: number;
    at: number;
    lap: number;
    best: number;
  }
  /** a line of "What came in" (tmmonitor.ts say): when, who (a lane, a sensor, the Trackcall button: lane -1 and -2), what */
  interface TmMonitorLine {
    at: number;
    who: string;
    lane: number;
    what: string;
  }
  /** what the Live monitor keeps (tmmonitor.ts create): the last letter of every sensor, the lanes by number, the Trackcall button, the lines */
  interface TmMonitorState {
    sensors: { seen: number; start: number }[];
    lanes: Record<number, TmMonitorLane>;
    call: { count: number; at: number; gap: number };
    log: TmMonitorLine[];
  }
}
// The plugin pages (pluginpages.ts)
declare namespace SF {
  interface PluginDisplayView {
    /** what the page or tool is for (plugindisplay.ts descriptor; pluginpages.ts show) */
    description?: string;
  }
  /** an input of a plugin's widget, page or tool (the display catalogue; pluginpages.ts readFields) */
  type PluginDisplaySetting = NonNullable<PluginDisplayView['settings']>[number];
}

// Types of set r8 (part e): the audio set editor's studio (audiostudio.ts), Layout Try in the Layout Editor (layouttry.ts) and the Resource
// Systems' editor and race panel (resourceui.ts). docs/typescript-plan.md, phase 8: written from the code that makes each value.
declare namespace SF {
  // ---- the audio set editor (audiostudio.ts) ----
  /** (merged) a sentence of an audio set also keeps the name of its recording (audioedit.ts writes it with the file) */
  interface AudioLine {
    fileName?: string;
  }
  /** what the audio studio shows (audiostudio.ts audioView; audioedit.ts and audioboothview.ts change it): the tab, the subject, the open call,
   * the search and filter, the preset, the sentence shown per call, the folders that are open, and the sentence to hear */
  interface AudioStudioView {
    tab: string;
    category: string;
    call: string;
    search: string;
    filter: string;
    profile: string;
    variations?: Record<string, number>;
    folders?: Record<string, boolean>;
    tryText?: string;
  }
  /** a call of the audio set being edited (audioedit.ts audEd.draft, from Sound.defaultSet and Sound.normalize): every call has its sentences */
  interface AudioStudioDraftCall extends AudioCall {
    lines: AudioLine[];
  }
  /** the audio set being edited (audioedit.ts audEd.draft): the editor keeps the volume a number; the call settings are read by their key */
  interface AudioStudioDraft extends AudioSet {
    volume: number;
    calls: Record<string, AudioStudioDraftCall>;
    [setting: string]: unknown;
  }
  /** a race call or an ambient sound as the audio studio draws it (announcer.ts CALLS and AMBIENT): a race call has a group, an ambient sound
   * a section (and loop when it plays on and on) */
  interface AudioStudioCallDef {
    id: string;
    group?: string;
    section?: string;
    label: string;
    vars?: string[];
    loop?: boolean;
    added?: boolean;
  }

  // ---- Layout Try in the Layout Editor (layouttry.ts) ----
  /** the sample race of Layout Try (layouttry.ts start and compute): the time (ms), the moment, the cars, 1x or 4x, whether it runs, and what
   * WidgetPreview.play made of it (the race state the widgets read, the leader's lap, the clock). start keeps the options it was given (fresh) */
  interface LayoutTryPlay {
    t: number;
    moment: string;
    lanes: number;
    speed: number;
    running: boolean;
    /** (only passed on to the widgets' preview, editor.ts editorPreviewContext) */
    shared?: unknown;
    lap?: number;
    clock?: string;
    /** (SlotForge Stage) the tree of the sample run ('full' or 'pro'), and the time left to its result, ms */
    tree?: string;
    left?: number;
    fresh?: boolean;
  }
  /** (merged) what Layout Try keeps on the layout being edited (layouttry.ts): the sample race, its timer, and how a warning selects a widget */
  interface LayoutEditing {
    play?: LayoutTryPlay | null;
    playTimer?: ReturnType<typeof setInterval> | null;
    ltSelect?: (i: number) => void;
  }
  /** a widget's element on the Layout Editor's canvas as Layout Try paints it (layouttry.ts paintFrame): the html and the colours it drew last */
  type LayoutTryWidgetElement = HTMLElement & { _ltHtml?: string; _ltLook?: string };
  /** a race setup that uses a layout, on its main screen or its second display (layoutcheck.ts usedBy) */
  interface LayoutTrySetupUse {
    id: string;
    name: string;
    screen: string;
  }
  /** the answer of Layout Try's Delete (layouttry.ts askDelete): what the race setups use instead, the race setups, and those that use it */
  interface LayoutTryDeleteAnswer {
    instead: string;
    setups: RaceSetup[];
    used: LayoutTrySetupUse[];
  }
}
