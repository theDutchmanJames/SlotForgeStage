// Types of set r5 (docs/typescript-plan.md, phase 8, typed by hand): the
// heats, Multi-Class, the find index, the report, the rotations, the weather, the charts and the other screens of the set.
// Each is written from the code that makes it.
declare namespace SF {
  /** a class of a Multi-Class System as the race keeps it (multiclass.ts clean; freeze gives it the name, colour and icon of its race class) */
  interface MultiClassProfileClass {
    id: string;
    name: string;
    color: string;
    icon: string;
    /** its own points table (empty: the race's) */
    points: number[];
  }
  /** a Multi-Class System as a race keeps it (multiclass.ts clean, freeze) */
  interface MultiClassProfile {
    name: string;
    classes: MultiClassProfileClass[];
    /** car, driver, team or roster */
    assignment: string;
    driverClasses: { driverId: string; classId: string }[];
    /** mixed or separate */
    heats: string;
    /** overall, class or both */
    pointsMode: string;
    display: string;
    announcements: boolean;
  }
  /** an entry of a race as Multi-Class reads it (multiclass.ts resolve, entryIssues): a row of the race setup's grid */
  interface MultiClassEntry {
    teamId?: string;
    driverId?: string;
    carId?: string;
    raceClass?: string;
    absent?: boolean;
  }
  /** a car, a driver or a team Multi-Class looks a class up in (multiclass.ts resolve) */
  interface MultiClassItem {
    id: string;
    raceClass?: string;
  }
  /** the records Multi-Class looks classes up in (multiclass.ts carsFor, resolve): a team lists its drivers' ids */
  interface MultiClassLookup<C extends MultiClassItem = MultiClassItem> {
    cars: C[];
    drivers?: MultiClassItem[];
    teams?: (MultiClassItem & { drivers?: string[] })[];
  }
  /** a row of a saved race's standings as Find reads it (findindex.ts raceFacts): best is the best lap (ms; 0 or missing reads as none) */
  interface FindRaceRow {
    pos?: number;
    best: number;
    driverId?: string;
    carId?: string;
    driverName?: string;
    carName?: string;
    teamName?: string;
    laps?: number;
    /** (a driver's or a car's best: the track it was on) */
    track?: string;
  }
  /** the saved races of a driver, a car or a track (findindex.ts build: per) */
  interface FindStat {
    races: number;
    wins: number;
    best: FindRaceRow | null;
    /** the date of the newest race */
    last: string;
  }
  /** a thing Find can find, as it is given to the index (findindex.ts build add, mainbar.ts pages and actions): its kind, title (t), line
   * (sub) and the facts its preview shows, by name */
  interface FindEntry {
    kind: string;
    id?: string;
    t?: string;
    sub?: string;
    w?: string;
    icon?: string;
    words?: unknown[];
    key?: string;
    tn?: string;
    tw?: string[];
    ow?: string[];
    [field: string]: unknown;
  }
  /** a thing of the index, ready to be searched (findindex.ts prep): its key and its words */
  interface FindItem extends FindEntry {
    key: string;
    t: string;
    tn: string;
    tw: string[];
    ow: string[];
    /** the ids of the things it is linked to */
    links?: unknown[];
    date?: string;
    /** the group it is listed under (findindex.ts search) */
    g?: string;
    /** a setting of the settings search: its own score */
    score?: number;
    setting?: unknown;
    go?: unknown;
  }
  /** what the index asks the page (mainbar.ts ctxOf): the title of a record, the unit of lengths, a track's lane lengths and a championship's state */
  interface FindContext {
    titleOf?(e: string, x: unknown): string;
    unit?: string;
    lengths?: ((t: Track) => unknown[]) | null;
    champ?(c: unknown): { leader?: string; next?: string; driven?: number } | null | undefined;
  }
  /** how Find searches (findindex.ts search): a chip, the keys opened lately, the settings that match, how many, and the thing whose races are listed */
  interface FindSearchOptions {
    kind?: string;
    recent?: (string | FindItem)[];
    settings?: FindItem[];
    max?: number;
    of?: Pick<FindItem, 'id' | 'kind' | 't'> | null;
  }
  /** (merged into SF.LapFields, types/shared/results.d.ts) a lap of a heat race carries its heat and the final it was (report.ts lapGroups) */
  interface LapFields {
    heat?: number;
    final?: string;
  }
  /** what goes in a race report (report.ts sessionHtml DEFAULT_OPTIONS; database/results.ts): every part is in when it is left out */
  interface ReportOptions {
    results?: boolean;
    heats?: boolean;
    tyres?: boolean;
    laps?: boolean;
    drivers?: boolean;
    /** colour or mono */
    mode?: string;
    /** the keys of the columns of the results (Stats.SESSION_COLUMNS) */
    columns?: string[];
    /** the laps on worn out tyres end the tyre bar in red */
    tyreWorn?: boolean;
  }
  /** what the race report, the CSV and the text of a session are made from (report.ts sessionHtml, sessionTable; database/results.ts, race.ts) */
  interface ReportSessionArgs {
    session: Session;
    laps: LapFields[];
    /** the lists of the database, for the lengths and scales of the speeds */
    tracks?: unknown[];
    cars?: unknown[];
    options?: ReportOptions;
    columns?: string[];
    /** kmh or mph; m or ft */
    unit?: string;
    distUnit?: string;
  }
  /** what a cell of the results table is made from (report.ts cellMaker) */
  interface ReportCellArgs {
    session: Session;
    /** the figures of every row (Stats.forSession) */
    figs: unknown[];
    cols: { key: string }[];
    unit?: string;
    distUnit?: string;
    /** how a heat race's result is told (HT.scoreText) */
    finArg: object;
  }
  /** the conditions of a weather state (weather.ts cleanCond, conditionsFor): temperatures, wind speed and where the wind comes from (degrees) */
  interface WeatherCond {
    track: number;
    air: number;
    wind: number;
    dir: number;
  }
  /** a car a chart draws (chartextras.ts): the engine's car, or a rival (a comparison-only rival is left out of the order; a virtual rival drives its profile) */
  interface ChartCar extends Car {
    comparisonOnly?: boolean;
    profile?: { end?: string; reference: number; speed: number } | null;
  }
  /** a lap of a chart's series (chartwidgets.ts): its time (s; null: not counted, and why) */
  interface ChartPoint {
    lap: number;
    value: number | null;
    reason?: string;
  }
  /** a driver's line of a chart (chartwidgets.ts) */
  interface ChartSeries {
    name: string;
    color: string;
    lane: number;
    dq?: boolean;
    points: ChartPoint[];
  }
  /** a step of the position chart (chartextras.ts positions): when (race seconds) a car took a place */
  interface ChartStep {
    time: number;
    rank: number;
  }
  /** the settings of a chart of the extra styles (chartextras.ts: a chart design as the chart widget gives it) */
  interface ChartExtraDesign {
    name: string;
    /** track, box, hist, position or heat */
    style: string;
    whisker?: string;
    bin?: unknown;
    heatReference?: string;
    history: string;
    trackDrawing?: string;
    pace?: string;
    pits?: boolean;
    legend?: boolean;
    direction: string;
    /** the redraws per second of Live Track ('0': none) */
    motion?: string;
    frequency?: string;
    labels?: boolean;
    excluded?: boolean;
    thickness?: unknown;
    patterns?: boolean;
  }
  /** what a chart is drawn for (chartwidgets.ts): the track, the race and the time now; preview: the editor's made-up race */
  interface ChartExtraState {
    track?: { targetLap?: unknown; lanes?: unknown; name?: string } | null;
    eng: Race & { rivals?: ChartCar[] };
    preview?: boolean;
    now: number;
  }
  /** what the earlier rounds of a championship left behind for a participant of the race (season.ts pastFrom): laps, best lap, the lap times
   * that count, the time raced with (t0) and without (t1) the corrections, and the metres when every lap's lane length is known */
  interface SeasonPast {
    p: number;
    laps: number;
    best: number | null;
    valid: (number | null)[];
    t0: number | null;
    t1: number | null;
    dist?: number | null;
  }
  /** a driver's or a team's place in a championship's standings, as the leaderboard over the rounds reads it (champpoints.ts standings; season.ts now) */
  interface SeasonStanding {
    id: string;
    pos: number;
    total: number;
  }
  /** a championship's standings, as season.ts now reads them (champpoints.ts standings) */
  interface SeasonStandings {
    drivers?: SeasonStanding[];
    teams?: SeasonStanding[];
  }
  /** an option of a Home card (homegrid.ts CARDS): check, select, text, longtext, number or imageset; the fields of its type */
  interface HomeCardOption {
    key: string;
    label: string;
    type: string;
    default?: unknown;
    choices?: string[][];
    /** number: the limits (text: the longest) */
    min?: number;
    max?: number;
    /** number: temp or speed (it follows the card's units) */
    unit?: string;
    input?: string;
    placeholder?: string;
    /** longtext: the lines of its box */
    rows?: number;
    suffix?: string;
    /** imageset: the kind of picture set it offers */
    kind?: string;
    /** options with the same row sit on one line */
    row?: string;
  }
  /** a card Home can show (homegrid.ts CARDS) */
  interface HomeCard {
    key: string;
    label: string;
    note: string;
    /** Start a race: always on Home, never in the grid */
    fixed?: boolean;
    options: HomeCardOption[];
  }
  /** a setting a plugin declares (its manifest; pluginsui.ts field draws it): boolean, select, number or text */
  interface PluginSettingField {
    id: string;
    type: string;
    label: string;
    /** select: the choices */
    choices?: unknown[];
    /** number: the limits */
    min?: number;
    max?: number;
  }
  /** a plugin package opened for review before it is installed (plugins:open in main.ts): untrusted IPC payload, shown escaped */
  interface PluginPackage {
    canceled?: boolean;
    bytes: number;
    digest: string;
    fileCount: number;
    previousVersion?: string;
    manifest: { name: string; author: string; version: string; license: string; description: string };
  }
  /** a driver's row of a heat or the final, as the failures are added up from it (failures.ts totalNote; the heat results, engine/heats.ts build) */
  interface FailHeatRow {
    failures?: number;
    failureOut?: string;
    failureRepairs?: number;
    failureMs?: number;
    [field: string]: unknown;
  }
  /** a press of an adjustment pad that Undo can take back (adjustpad.ts history): before is the number it started from, in the unit of the amount */
  interface AdjustEntry {
    lane: number;
    group: string;
    amount: number;
    text: string;
    before: number;
    at: number;
    /** the race window has shown what it really changed */
    settled: boolean;
  }
  /** a widget, a page or a tool a plugin offers (its manifest's display part): untrusted IPC payload, shown escaped */
  interface PluginDisplayView {
    id: string;
    label: string;
    /** a widget: lane or race */
    scope?: string;
    settings?: { id: string; label: string; type: string; default?: unknown; min?: number; max?: number; choices?: unknown[] }[];
  }
  /** a plugin as the display catalogue lists it (plugin:display-catalog in main.ts): its widgets, pages and tools */
  interface PluginDisplayEntry {
    id: string;
    name: string;
    state: string;
    display: { widgets: PluginDisplayView[]; pages: PluginDisplayView[]; tools: PluginDisplayView[] };
  }
  /** a page of the plugin pages that asks for displays and draws them (pluginpages.ts, given to PluginDisplayClient.setPage) */
  interface PluginDisplayPage {
    demand(): void;
    paint(): void;
  }
  /** the weather module's view and tyreView, read and wrapped by name at the end of weather.ts */
  interface WxViewsByName {
    [key: string]: (...args: any[]) => unknown; // any: forwarded unchanged (each view's own arguments)
  }
  /** a driver's row of one heat (or the final) as a heat race's overall result is worked out from it (engine/heats.ts overallOf: a heat
   * result's row with its heat; a saved race's JSON may lack figures): tm and total are null or missing for a heat without a time */
  interface HeatTallyRow extends HeatResultRow {
    heat: number;
    dist?: number;
    dq?: boolean;
    pluginPoints?: number;
  }
  /** a row of a heat race's overall result before it is placed (engine/heats.ts overallOf acc): the figures the tie-breaks compare */
  interface HeatOverallTally {
    participant: number;
    dq?: boolean;
    finalName: string | null;
    finalPos: number | null;
    scoreLaps: number;
    scorePoints: number;
    scoreM: number;
    timeScore?: number | null;
    incomplete?: number;
    counted: number;
    best: number | null;
    time: number;
    [field: string]: unknown;
  }
}
