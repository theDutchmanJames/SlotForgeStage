// The types of the main process and its storage (set m1, typed by hand: main.ts, server.ts, the sqlite-* and
// backup files). Global names in the namespace SF; each is made by the main process and read there.
declare namespace SF {
  /** what main.ts keeps of the live race for a window or a phone that opens late (live:static, live:push; relayed and served by server.ts) */
  interface LiveRelay {
    /** the race's fixed part, as the race window sent it (passed on unread) */
    stat: unknown;
    /** the race's changing part, put together by LiveShare.applyDynamic; main reads only its phase */
    dyn: { phase: string } | null;
    /** the race computer left its race (2.5.0) */
    closed?: boolean;
  }
  /** a Race Director login of a phone (server.ts, kept by main.ts across restarts of the server): the password it was given for, and when it was last used */
  interface RaceDirectorLogin {
    pw: string;
    at: number;
  }
  /** what the network server of the live pages is given (server.ts createServer; main.ts applyNet, and the tests with shorter times) */
  interface NetServerOptions {
    /** the renderer folder, and the folder that holds node_modules */
    root: string;
    appRoot: string;
    schema: unknown;
    /** the settings (SF.Settings), read by name and cleaned for a phone */
    getSettings(): Record<string, unknown>;
    list(entity: string): unknown;
    customFields(entity: string): unknown;
    getLive(): unknown;
    onCommand(command: Record<string, unknown>): unknown;
    tokens?: Map<string, RaceDirectorLogin>;
    tokenMs?: number;
    pairMs?: number;
    lockMs?: number;
    lockMaxMs?: number;
    maxPerAddress?: number;
    maxLagMs?: number;
    pingMs?: number;
    failDelay?: number;
    limitLoopback?: boolean;
  }
  /** the wrong passwords of one device, or of all together (server.ts lockOf): how many, until when it is locked, and the last one */
  interface PasswordTries {
    n: number;
    until: number;
    last: number;
  }
  /** what Home asks of the race history (dashboard-read.ts options checks it; api.homeStatistics): the track, the cards and the grid */
  interface HomeStatisticsRequest {
    trackId: string;
    boards: { key: string; count: number; period: string; scope: string }[];
    grid: { driverId: string; color: string }[];
    driverIds: string[];
    /** the date of today on the race computer (ISO) */
    now: string;
  }
  /** the distance and laps of one car for the Mileage card (dashboard-read.ts summarize): the metres per track */
  interface HomeMileage {
    carId: string;
    name: string | undefined;
    picture: string;
    laps: number;
    dist: Map<string, number>;
  }
  /** what the race screen asks of the database before a race (race-read.ts options checks it; api.raceInputs): the setup and the grid */
  interface RaceInputRequest {
    trackId: string;
    setup: SF.RaceSetup;
    rows: { driverId?: string; carId?: string; teamId?: string }[];
    championship: boolean;
    /** the catalogue revision the page read (a newer one: the page reads again) */
    revision?: string;
  }
  /** what the index of the backups knows of one backup (backup-index.ts record): where it is, its kind and note, what it held, when it was made */
  interface BackupIndexItem {
    path: string;
    kind: string;
    note: string;
    /** the drivers, tracks, slot cars, race setups and races it held (null: not known) */
    counts: Record<string, number> | null;
    date: string;
    /** saved outside the backup folder (listed by its path) */
    outside?: boolean;
  }
  /** the options of a write through the SQLite repository (sqlite-repository.ts): the command's id, kept across retries, and the revision it expects */
  interface SqliteWriteOptions {
    commandId: unknown;
    expectedRevision?: unknown;
  }
  /** a custom field's definition once saved: it has an id (sqlite-records.ts addCustomDefinition, db.ts addCustomField) */
  interface CustomFieldDef {
    id?: string;
  }
}
