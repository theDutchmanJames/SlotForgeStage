// The types of set r3 (docs/typescript-plan.md, phase 8, typed by hand): Home (landing.ts), the Record Book, the results and the sheets of the
// Database, the statistics, Virtual Rivals, Endurance, Time Tokens, the leaderboard rows, the widgets' views and compositions, the parallel port and
// timing plugins, the dialogs and the smaller renderer files of the set. Fields the global records lack (Slotcar, MultiClassSystem) are added by
// interface merging.
declare namespace SF {
  /** a lane (or a participant) of the race on Home: who drives, in what (landing.ts renderHome rows, kept in the setting assignments) */
  interface HomeLaneRow {
    raceClass?: string;
    driverId?: string;
    carId?: string;
    teamId?: string;
    /** (the rows are changed by the name of a field) */
    [field: string]: unknown;
  }

  /** a list Home reads (app.ts readReferenceSet): the records of one kind and the revision of the catalogue they come from */
  interface HomeReferenceGroup {
    items: any[]; // any: records of eleven kinds in one list of lists; each is typed where landing.ts uses it
    revision?: string | null;
    scope?: string;
  }

  /** the fields of a track, driver or team sheet as the form has them now (database/sheets.ts: database.ts formValues) */
  type SheetValues = Partial<Track & Driver & Team>;
  /** what a sheet gets from the form (database.ts sheetCtx, and for wire: the item, its values, its record and the More menu) */
  interface SheetContext {
    /** lengths in feet */
    ft?: boolean;
    country?(code: string | undefined): string;
    className?(id: string | undefined): string;
    members?(): unknown[];
    item?: { id: string; name?: string } | null;
    values?(): SheetValues;
    /** what the item did, from the saved passes (database/sheets.ts recordOf) */
    record?(): Promise<{
      events: number;
      passes: number;
      wins: number;
      pairs: number;
      best: number;
      records: number;
      first: string;
      holder: string;
    }>;
    act?(act: string): void;
  }
  /** what wire gets: the sheet's context with the form's values now (database.ts openForm) */
  interface SheetWireContext extends SheetContext {
    values(): SheetValues;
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
    raceOn?: boolean;
    stale?: boolean;
    netAddress?: string;
    chips?: RaceCheckChip[];
    /** the lines about the next pair, worked out by the drag Home (draghome.ts) */
    items?: RaceCheckItem[];
  }
  /** what the chips of the status lights are worked out from (racecheck.ts chips) */
  interface StatusChipsContext {
    timing?: { name: string; ready: boolean; retired: string } | null;
    /** the names of the timing hardware that is connected but not in use */
    unused?: string[];
    /** what is wrong with the lamp board ('' when it is ready, or when there is none) */
    lamps?: string;
    backupFailed?: boolean;
    netOn?: boolean;
    drivers?: number;
    cars?: number;
    tracks?: number;
  }
  /** a status chip (racecheck.ts chips): the timing hardware, the network, the backup, what is in the database */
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

  /** the sample race that moves (widgetpreview.ts play: "Try it"): its moment (dragsample.ts MOMENTS), how far on from it (ms), the tree and the layout it is for */
  interface PreviewPlay {
    t?: unknown;
    moment?: string;
    tree?: string;
    layout?: any; // any: a layout as the editor has it (its widgets' kinds are read)
  }
  /** what a widget preview is drawn with (widgetpreview.ts state): a scenario, the moving race, the layout, and the assets the preview gives */
  interface PreviewOptions {
    scenario?: string;
    play?: TimingFrame;
    layout?: any; // any: a layout, or the part of one the preview has
    offset?: number;
    [option: string]: unknown;
  }
}
