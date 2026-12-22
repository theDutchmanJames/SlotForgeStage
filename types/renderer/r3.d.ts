// The types of set r3 (docs/typescript-plan.md, phase 8, typed by hand): Home (landing.ts), the Record Book, the results and the sheets of the
// Database, the statistics, Virtual Rivals, Endurance, Time Tokens, the leaderboard rows, the widgets' views and compositions, the parallel port and
// timing plugins, the dialogs and the smaller renderer files of the set. Fields the global records lack (Slotcar, MultiClassSystem) are added by
// interface merging.
declare namespace SF {
  /** a record Home offers in a list of choices (landing.ts optionsOf): a car or a team */
  type HomeOptionRecord = RecordBase;

  /** a lane (or a participant) of the race on Home: who drives, in what (landing.ts renderHome rows, kept in the setting assignments) */
  interface HomeLaneRow {
    raceClass?: string;
    driverId?: string;
    carId?: string;
    rivalProfileId?: string;
    teamId?: string;
    /** not here today (a rotation) */
    absent?: boolean;
    /** (the rows are changed by the name of a field) */
    [field: string]: unknown;
  }

  /** a list Home reads (app.ts readReferenceSet): the records of one kind and the revision of the catalogue they come from */
  interface HomeReferenceGroup {
    items: any[]; // any: records of eleven kinds in one list of lists; each is typed where landing.ts uses it
    revision?: string | null;
    scope?: string;
  }
  /** the lists of the last drawing of Home, used again for a moment (landing.ts renderHome) */
  interface HomeListsCache {
    sys: Record<string, unknown>;
    epoch: number;
    at: number;
    key: string;
    groups: HomeReferenceGroup[];
    extra: any; // any: the lists of three kinds (Multi-Class Systems, race classes, Rival Setups), typed where landing.ts uses them
  }

  /** a session of a championship in the order they are driven (landing.ts renderHome champNow): round ri, session si */
  interface ChampionshipPick {
    ri: number;
    si: number;
    r: ChampRound;
    s: ChampSession;
  }

  /** a card in the grid of Home (homegrid.ts, livegrid.ts; GridBoard: types/renderer/r7.d.ts): opt.card says which card */
  type HomeGridBoard = GridBoard<{ card?: string; [option: string]: unknown }>;
  /** a cell of the grid as Customize draws it (livegrid.ts cells): a board at its corner, or an empty cell */
  type HomeGridCell =
    | { board: HomeGridBoard; index: number; empty?: undefined; c: number; r: number }
    | { board?: undefined; index?: undefined; empty: boolean; c: number; r: number };

  /** the grid of the cards of Home (homegrid.ts gridOf, saved in the setting homeGrid) */
  type HomeGrid = { cols: number; rows: number; boards: HomeGridBoard[] };
  /** a card of Home that shows car pictures, drawn again once the pictures are read (landing.ts renderHome) */
  interface HomePictureCard {
    /** 'mileage' or 'service' (landing.ts pushes only these) */
    key: string;
    data: HomeCardData;
    board: HomeGridBoard;
  }

  /** a saved Multi-Class System with its classes and its default class per driver (multiclass.ts clean, cleanAssignments) */
  interface MultiClassSystem {
    classes?: MultiClassProfileClass[];
    driverClasses?: MultiClassDriverClass[];
  }
  /** the default class of a driver in a Multi-Class System */
  interface MultiClassDriverClass {
    driverId: string;
    classId: string;
  }

  /** the names of what was deleted, read with the record book's pages (api.historyPage refs; database/recordbookview.ts) */
  type RecordBookRefs = {
    drivers: Driver[];
    slotcars: Slotcar[];
    tracks: Track[];
    sessions: Session[];
  };
  /** what a race opened from a driver's page goes back to: a function with the words of its button (database/recordbookview.ts rbDriverPage) */
  type RecordBookBack = (() => void) & { label?: string };
  /** a lap of the track records or the personal bests (api.historyPage): it always has its track, driver and day */
  interface RecordBookLap extends Lap {
    trackId: string;
    driverId: string;
    date: string;
  }
  /** the record of a track as the record book shows it: the lap that holds it, the races on the track, its history (database/recordbookview.ts) */
  interface RecordBookTrackRecord {
    track: Track;
    lap: RecordBookLap;
    races: number;
    history: RecordBookRecordStep[];
  }
  /** a time the record of a track was set (recordbook.ts history): oldest first, the record of now last */
  interface RecordBookRecordStep {
    time: number;
    driverId: string;
    name: string;
    car: string;
    date: string;
    race: string;
    sessionId: string;
  }
  /** what a driver's page of the record book is drawn from (database/recordbookview.ts renderRecordBook openDriver) */
  interface RecordBookDriverOptions {
    cars: Slotcar[];
    carRevision: unknown;
    sessions: Session[];
    personal: RecordBookLap[];
    records: RecordBookLap[];
    tracks: Track[];
    drivers: Driver[];
    helmet: (id: string | undefined) => string;
    nameOfDriver: (id: string | undefined) => string;
    refs: RecordBookRefs;
    back: () => void;
    /** the label of the back button (Record book when left out) */
    backLabel?: string;
    reload: (id: string) => void;
    openRace: (sid: string, back?: RecordBookBack) => void;
  }

  /** a part of Database › Statistics (database/statisticsview.ts) */
  type StatisticsKind = 'drivers' | 'cars' | 'tracks';

  /** what goes in the PDF of a session (database/results.ts pdfChoice): the pages, colour or mono, the columns of the results table */
  interface PdfChoice {
    results: boolean;
    heats: boolean;
    laps: boolean;
    drivers: boolean;
    mode: string;
    columns: string[];
  }
  /** the results a page of the history gives the results list (database/results.ts renderHistoryPool, database/recordbookview.ts rbOpenRace) */
  interface ResultsPoolSupplied {
    sessions: Session[];
    laps: Lap[];
    refs: any; // any: wire data (api.historyPage, api.historySession: the names of what was deleted, by kind)
    page: any; // any: wire data (api.historyPage)
    detail?: any; // any: wire data (api.historySession)
    reload: () => void;
    only?: boolean;
  }


  /** a Rival Setup as a race uses it (virtualrival.ts clean): the recorded laps it replays and how */
  type VirtualRivalProfile = {
    name: string;
    trackId: string;
    trackName: string;
    laneLength: number;
    sourceId: string;
    sourceDriverId: string;
    sourceHeat: string;
    sourceName: string;
    carName: string;
    recording: { time: number; lap: number; pit: boolean; invalid: boolean }[];
    from: number;
    to: number;
    includePits: boolean;
    speed: number;
    /** after the last lap: 'finish', 'repeat' or 'reference' */
    end: string;
    reference: number;
    /** 'competitor' or 'comparison' */
    mode: string;
    canFinish: boolean;
  };
  /** a virtual rival of a race (virtualrival.ts entries): its driver and its Rival Setup; grid: it has a lane of the grid (bindGrid) */
  interface VirtualRivalEntry {
    driverId: string;
    driverName: string;
    nickname: string;
    callsign: string;
    avatar: string;
    flag: string;
    profileId: string;
    profile: VirtualRivalProfile;
    grid?: boolean;
    lane?: number;
    participant?: number | string;
  }


  /** the fields of a track, driver or team sheet as the form has them now (database/sheets.ts: database.ts formValues) */
  type SheetValues = Partial<Track & Driver & Team>;
  /** what a sheet gets from the form (database.ts sheetCtx, and for wire: the item, its values, its sessions and the More menu) */
  interface SheetContext {
    /** lengths in feet */
    ft?: boolean;
    country?(code: string | undefined): string;
    className?(id: string | undefined): string;
    rivalName?(id: string | undefined): string;
    members?(): unknown[];
    item?: { id: string; name?: string } | null;
    values?(): SheetValues;
    sessions?(): Promise<unknown>;
    act?(act: string): void;
  }
  /** what wire gets: the sheet's context with the form's values now (database.ts openForm) */
  interface SheetWireContext extends SheetContext {
    values(): SheetValues;
  }
  /** the boxes over a list of numbers in a race setup (database/sheets.ts listBoxes): how many, their labels and colours, or + and − to add one */
  type SheetListBoxes = {
    label(i: number): string;
    color?(i: number): string;
    unit?: string;
  } & ({ grow: true; count?: undefined } | { grow?: false; count(): number });


  /** a row design of a leaderboard (rows.ts): a layout of the per-driver widgets, with its rows' gap, header and colours (a state's colours by name: outBg, pitText ...) */
  type RowsDesign = WidgetLayout & {
    gap?: Num;
    header?: boolean;
    rowBg?: string;
    rowText?: string;
    altBg?: string;
    /** the rows take the colour of their state */
    states?: boolean;
  };
  /** a row design with its widgets, as the leaderboard draws it (rows.ts html; the editor's preview passes a record with only its widgets) */
  type RowsDesignWithWidgets = Partial<RowsDesign> & { widgets: Widget[] };
  /** the options of a leaderboard widget that rows.ts reads: the size, the gaps, the places shown, the class view, and the components it collects */
  interface RowsOptions {
    scale?: Num | null;
    gaps?: number;
    fill?: string;
    from?: Num;
    to?: Num;
    countOver?: string;
    classView?: string;
    classId?: string;
    laneColorStyle?: string;
    laneTransparency?: unknown;
    components?: unknown[];
    layout?: unknown;
    chartDesigns?: unknown[];
    /** (2026-12) the leaderboard's widget theme, for the rows */
    theme?: string;
    [option: string]: unknown;
  }

  /** a widget drawn on a page (widgetview.ts mount), or a cell of a leaderboard row fitted on its own (fitCell): its widget, its element and value */
  interface WidgetViewNode {
    w: Partial<Widget> & { type: string; rowTextSize?: number };
    el: HTMLElement;
    val: HTMLElement;
    /** its layout, or what a preview gives in its place */
    layout: object;
    tit?: HTMLElement | null;
    base?: unknown;
    last?: unknown;
  }
  /** a chart embedded in a composition (widgetview.ts updateComponents): it draws itself for the size of its cell */
  interface WidgetComponentDescriptor {
    id: string;
    render(size: { width: number; height: number }): { html: string; chartTrack?: unknown };
    state?: unknown;
  }
  /** the cell of an embedded chart, kept with its element (widgetview.ts componentCells) */
  interface WidgetComponentCell {
    el: HTMLElement;
    val: HTMLElement;
    descriptor?: WidgetComponentDescriptor;
    html?: string;
    chartTrackFrame?: unknown;
  }


  /** a block of a Widget Builder composition (widgetcompose.ts clean): a value, text, icon, picture, bar, ring, gauge, standard widget, or a group of blocks */
  interface ComposeBlock {
    id: string;
    /** (2026-12) a standard widget part: the theme touches switched on for it, '<theme>:<touch>' */
    themeExtras?: Record<string, boolean>;
    kind: string;
    /** its place on a free canvas (percent) */
    frame: { x: number; y: number; w: number; h: number };
    locked: boolean;
    label: string;
    key: string;
    text: string;
    role: string;
    align: string;
    size: number;
    grow: number;
    height: number;
    gap: number;
    columns: number;
    wrap: boolean;
    min: number;
    max: number;
    decimals: number | null;
    unit: boolean;
    icon: string;
    image: string;
    fit: string;
    component: string;
    options: WidgetOptions;
    rules: ComposeRule[];
    children: ComposeBlock[];
  }
  /** a rule of a block (widgetcompose.ts clean): when its conditions match, it hides the block, changes its text, its icon or its tone */
  interface ComposeRule {
    match: string;
    conditions: ComposeCondition[];
    action: string;
    text: string;
    icon: string;
    tone: string;
  }
  /** a condition of a rule: a reading compared with a value (widgetcompose.ts test) */
  interface ComposeCondition {
    key: string;
    op: string;
    value: string;
  }
  /** how a composition is drawn (widgetcompose.ts render, sample): its scope, the editor's selection, and the standard widgets inside it */
  interface ComposeRenderOptions {
    scope?: string;
    edit?: boolean;
    /** the sample of a standard widget: its html, or html with a render function (a chart) */
    /** (2026-12) the theme touches of a standard widget part: classes and attributes */
    part?: (n: ComposeBlock) => { cls: string; attr: string } | null;
    component?: (n: ComposeBlock) => any; // any: a widget's sample as Widgets.sampleOf gives it (its html, or an object with html and render)
    components?: unknown[];
    selected?: string;
    selection?: string[];
    values?: unknown;
    scenario?: string;
  }

  /** what a timing link tells its listeners (digitalinputs.ts createLink, a timing plugin): a hit on a lane, a car in or out of the pits, a blocked lane, a track call */
  interface LinkEvent {
    type: string;
    at: number;
    lane?: number;
    shared?: boolean;
    in?: boolean;
  }


  /** what the championship words know besides the championship (championshipwords.ts context): the setups, tracks and saved sessions, and whether it is saved */
  interface ChampWordsContext {
    setups?: RaceSetup[];
    tracks?: Track[];
    sessions?: Session[];
    id?: string;
    saved?: boolean;
  }

  /** a word of a custom text widget it does not fill (layoutcheck.ts unknownWords): the word of the other scope, and a word it may have meant */
  interface LayoutWord {
    word: string;
    /** 'race' or 'lane': it is a word of the other kind of text widget ('' when of neither) */
    other: string;
    suggest: string;
  }

  /** the page's side of plugin timing (timingpluginclient.ts pt): what main last said, the sensor link, the log and the inputs of a simulation */
  interface PluginTimingClient {
    initialized: boolean;
    backend: any; // any: wire data (api.pluginTimingList and the plugin-timing events: state, snapshot)
    listeners: Set<() => void>;
    logs: string[];
    link: any; // any: the link of digitalinputs.ts createLink, whose methods are added one by one there
    identity: PluginTimingIdentity | null;
    eventVersion: number;
    /** whether an input is on, by channel key */
    inputs: Map<string, boolean>;
  }
  /** the timing plugin the page is connected to (plugintiming.ts connect: identity, sent with the plugin-timing state and snapshot events) */
  interface PluginTimingIdentity {
    id: string;
    name: string;
    version: string;
    digest: string;
    /** the plugin's own settings, as its manifest defines them */
    settings: Record<string, unknown>;
    settingsDigest: string;
    /** the timing configuration it was connected with (timingplugin.ts validateConfig) */
    configuration: unknown;
  }
  /** a timing plugin as the settings page lists it (api.pluginTimingList entries): its driver, its timing contribution and its settings */
  interface TimingPluginEntry {
    id: string;
    name: string;
    version: string;
    state: string;
    timing: { label: string; channels: number; inputs: string[]; outputs: string[]; simulation: boolean };
    fields: PluginSettingField[];
    settings: Record<string, unknown>;
  }

  /** what the editor's canvas is made with (editorcanvas.ts create): the canvas, the layout being edited, the html of a widget and how widgets are fitted */
  interface EditorCanvasOptions {
    canvas: HTMLElement;
    layout: WidgetLayout;
    html: (w: Widget) => string;
    fit: (els: HTMLElement[]) => void;
    /** (2026-12) the layout the theme module reads (a row design: with the theme it is previewed in) */
    themeLayout?: () => WidgetLayout;
  }
  /** a widget mounted on the editor's canvas (editorcanvas.ts create): its element, its lane badge, and what it was drawn from */
  interface EditorCanvasRecord {
    el: HTMLElement;
    badge: HTMLElement | null;
    signature: string;
    width: number;
    height: number;
    single?: boolean;
  }

  /** what Home knows of the next race, for the checks before it (landing.ts state.raceCheckInput, racecheck.ts build) */
  interface RaceCheckInput {
    hasSetup?: boolean;
    setupName?: string;
    issues?: string[];
    missing?: string[];
    raceOn?: boolean;
    stale?: boolean;
    entries?: number;
    /** how the entries are worded: 'teams', 'seats', 'heats', 'solo' or '' (lanes) */
    kind?: string;
    lanes?: number;
    names?: string;
    trackName?: string;
    systems?: string[];
    layoutName?: string;
    audioName?: string;
    netAddress?: string;
    chips?: RaceCheckChip[];
    /** the lines about the next pair, worked out by the drag Home (draghome.ts) */
    items?: RaceCheckItem[];
  }
  /** a status chip (homestats.ts chips): the timing hardware, the network, the backup, what is in the database */
  interface RaceCheckChip {
    key: string;
    state: string;
    text: string;
  }
  /** a line of the drop-down of the status lights (racecheck.ts build): its level, words, and the button that puts it right */
  interface RaceCheckItem {
    level: string;
    title: string;
    sub?: string;
    fix?: { go: string; label: string };
  }
  /** a section of the drop-down: one light (racecheck.ts build) */
  interface RaceCheckSection {
    key: string;
    title: string;
    items: RaceCheckItem[];
    level: string;
    note?: string;
  }


  /** a column (or a row) of a table the View settings can show or hide (viewset.ts; stats.ts SESSION_COLUMNS ...): on is its default */
  interface ViewColumn {
    key: string;
    on?: boolean;
  }

  /** the words of a question or a message (dialogs.ts Dialog.confirm, Dialog.alert): its title, its buttons, and whether it is a dangerous one */
  interface DialogOptions {
    title?: string;
    ok?: string;
    cancel?: string;
    danger?: boolean;
  }
  /** a question with a few answers (dialogs.ts Dialog.choose) */
  interface DialogChooseOptions extends DialogOptions {
    choices?: DialogChoice[];
  }
  /** an answer of Dialog.choose: what it gives back, its words, a note under them, and the words of OK while it is picked */
  interface DialogChoice {
    value: unknown;
    label: string;
    note?: string;
    ok?: string;
  }

  /** what a race gives a timing plugin (race.ts: LinkRace.bind): the link, the race's state and what to do on a crossing */
  interface LinkRaceOptions {
    link: any; // any: the link of digitalinputs.ts, whose methods are added one by one there
    setup: RaceSetup;
    lanes?: number;
    pitMs: number;
    tokens?: boolean;
    cars(): (Car | null)[];
    crossCar(i: number, at: number, shared: boolean): unknown;
    holdCar(i: number, at: number): unknown;
    blockCar(i: number, at: number): unknown;
    unblockCar(i: number, at?: number): unknown;
    trackcall(): unknown;
    phase(): string;
    lights(): number;
    flag(): string;
    enabled?(): boolean;
    laneAllowed?(lane: number): boolean;
    powerAllowed?(): boolean;
    resetInputsOnRun?: boolean;
    acquire(previousLease: unknown): Promise<{ lease: unknown }>;
    release(lease: unknown): unknown;
    outputs(value: Record<string, boolean>, lease: unknown): unknown;
    onDisconnected?(): void;
    onError?(x: unknown): void;
  }

  /** the sample race that moves (widgetpreview.ts context, play: "Try It"): how many cars, how far into the race (ms) and the moment shown */
  interface PreviewPlay {
    lanes?: unknown;
    t?: unknown;
    /** 'lights', 'racing', 'yellow', 'red', 'pit' or 'finished' */
    moment?: string;
  }
  /** what a widget preview is drawn with (widgetpreview.ts state): a scenario, the moving race, the layout, and the assets the preview gives */
  interface PreviewOptions {
    scenario?: string;
    play?: unknown;
    layout?: unknown;
    offset?: number;
    [option: string]: unknown;
  }

}
