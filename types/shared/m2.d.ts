// The types of set m2 (docs/typescript-plan.md, phase 8): the main-process and storage code of transfers,
// plugins and the SQLite working store. Global names in the namespace SF, named after the file that makes or reads them.
declare namespace SF {
  /** the items picked to export, by kind: their ids (transfer.ts collect and dependencies; App Settings > Import and Export, content packs) */
  type TransferPicks = Record<string, string[] | undefined>;

  /** a plugin's manifest after pluginpackage.ts manifest() checked it: the fields the main process reads by name (the rest is passed on as it is) */
  interface PluginStoredManifest {
    id: string;
    name: string;
    version: string;
    minAppVersion?: string;
    maxAppVersion?: string;
    commands?: unknown;
    settings?: unknown;
    timing?: unknown;
    display?: unknown;
    rules?: unknown;
    [field: string]: unknown;
  }
  /** a version of a plugin as the plugin library keeps it (pluginstore.ts install): its manifest, fingerprint, folder and settings */
  interface PluginSnapshot {
    manifest: PluginStoredManifest;
    digest: string;
    slot: string;
    settings: Record<string, unknown>;
  }
  /** an installed plugin (pluginstore.ts library.json): the version in use, the one before it, and whether it may run */
  interface PluginStoreRecord {
    current: PluginSnapshot;
    previous?: PluginSnapshot;
    enabled: boolean;
  }
  /** the plugin library (pluginstore.ts library.json) */
  interface PluginLibrary {
    format: string;
    version: number;
    plugins: PluginStoreRecord[];
  }

  /** a question sent to a running plugin, waiting for its answer (pluginruntime.ts command, hardware, prepareRule and display) */
  interface PluginRequest {
    id: number;
    resolve: (value: unknown) => void;
    reject: (reason: Error) => void;
    timer: ReturnType<typeof setTimeout>;
    /** the answer is kept as data (a command's is cut to a text) */
    json?: boolean;
  }
  /** a running plugin process as the plugin runtime supervises it (pluginruntime.ts start makes it) */
  interface PluginWorker {
    child: any; // any: the plugin's process (Electron's UtilityProcess, whose typings the shared types do not load)
    phase: string;
    message: string;
    logs: string[];
    /** when its last heartbeat came, and the second its message budget counts in */
    last: number;
    window: number;
    count: number;
    bytes: number;
    stopping: boolean;
    exited: Promise<unknown>;
    exitResolve: (value?: unknown) => void;
    readyResolve: (value?: unknown) => void;
    readyReject: (reason: Error) => void;
    send: (message: unknown) => void;
    /** set once the record is kept (pluginruntime.ts start): the start's time limit, and the heartbeat watch */
    startTimer?: ReturnType<typeof setTimeout>;
    watch?: ReturnType<typeof setInterval>;
    killTimer?: ReturnType<typeof setTimeout>;
    pending?: PluginRequest | null;
    displayPending?: PluginRequest | null;
    displayFailed?: boolean;
  }

  /** runs a program and calls back with its output: child_process.execFile, or a test's stand-in (voicereport.ts collect, opts.exec) */
  type VoiceReportExec = (
    file: string,
    args: string[],
    options: object,
    callback: (err: (Error & { killed?: boolean }) | null, out: string) => void
  ) => unknown;

  /** what an export file says of the app that made it (transfer.ts collect) */
  interface TransferInfo {
    app?: string;
    version?: string;
    date?: string;
  }
}
