// The types of the main process and its storage (set m1, typed by hand: main.ts, server.ts, the sqlite-*, paddock-*, shared-library-* and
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
  /** a Timing car as the collection migration lists it (paddock-collection-store.ts: the store's inventory) */
  interface CollectionInventoryCar {
    id: string;
    name?: string;
    brand?: string;
    manufacturer?: string;
    model?: string;
    reference?: string;
    /** the Paddock car it is linked to already */
    paddock: { databaseId: string; carId: string } | null;
  }
  /** a car or a race of a collection migration (paddock-collection-store.ts change, start), and how far it is */
  interface CollectionMigrationItem {
    id: string;
    kind: string;
    localId: string;
    name: unknown;
    state: string;
    /** the existing Paddock car chosen for it */
    target?: { carId: string; revision?: number };
    carId?: string;
    error?: string;
    /** the transfer or the historical review that carries it (paddock-collection.ts syncCollectionMigration) */
    ref?: string;
  }
  /** the plan of moving a local collection into Paddock (paddock-collection-store.ts change, start), kept by the store */
  interface CollectionMigrationPlan {
    id: string;
    migrationId: string;
    databaseId: string;
    recoveryId: string | null;
    sourceId: unknown;
    state: string;
    error?: string;
    items: Record<string, CollectionMigrationItem>;
    createdAt: string;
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
  /** what an upload of history to Paddock says about itself (paddock-history-upload.ts prepare makes it; verify and status check it) */
  interface HistoryUploadManifest {
    version: number;
    databaseId: string;
    recoveryId: string;
    uploadId: string;
    editor: unknown;
    kind: string;
    byteLength: number;
    sha256: string;
  }
  /** the encryption a remembered Dealership password is kept with (paddock-keep.ts PaddockKeep; main.ts gives Electron's safeStorage) */
  interface SecretCrypt {
    available(): boolean;
    encrypt(text: string): Uint8Array;
    decrypt(secret: Uint8Array): string;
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
  /** a Timing car linked to an existing Paddock car by a local transfer (paddock-local-transfers.ts create: request.targets) */
  interface LocalTransferTarget {
    timingCarId: string;
    paddockCarId: string;
    expectedRevision: number;
  }
  /** what a local transfer sends to the local Paddock library: one car as an export file (paddock-local-transfers.ts create) */
  interface LocalTransferRequest {
    version: number;
    databaseId: string;
    sourceId: unknown;
    transferId: string;
    export: {
      format: string;
      fileVersion: number;
      exported: string;
      items: { slotcars: Record<string, unknown>[]; raceclasses?: { id: unknown; name: unknown }[] };
    };
    targets?: LocalTransferTarget[];
  }
  /** the journal of one local transfer of a car to Paddock, as it is kept (paddock-local-transfers.ts create, read back by the store's get) */
  interface LocalTransferJournal {
    request: LocalTransferRequest;
    /** the request without the car's details (what a list reads) */
    identity: unknown;
    recoveryId: string | null;
    requestHash: string;
    localRevision: string;
    versioned: boolean;
    /** the receipt of Paddock once received (paddock-local-transfers.ts receipt checks it) */
    receipt: any; // any: wire data, checked by receipt() when it was received
    cancelRequested: boolean;
    /** what the Paddock page lists (api.paddockTransfers) */
    summary: {
      id: string;
      databaseId: string;
      localId: string;
      name: unknown;
      targetId: string;
      action: string;
      state: string;
      error: string;
      updatedAt: string;
    };
  }
  /** a custom field's definition once saved: it has an id (sqlite-records.ts addCustomDefinition, db.ts addCustomField) */
  interface CustomFieldDef {
    id?: string;
  }
}
