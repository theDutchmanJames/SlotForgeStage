// The types of set r6 of docs/typescript-plan.md, phase 8 (the widget register and the widget frame, the garage, the transfers, the sensor test,
// the main bar, the hardware screens and the smaller screens beside them): what those files make and pass around that the shared
// types do not already name.
declare namespace SF {
  /** a box in layout units (widgets.ts geometry: bbox, moveWidget, alignRects ...): a place and a size */
  interface LayoutRect {
    x: number;
    y: number;
    w: number;
    h: number;
  }
  /** the editor's guide lines of a layout: across (v, x positions) and down (h, y positions) (widgets.ts guidesFor) */
  interface LayoutGuides {
    v: number[];
    h: number[];
  }
  /** how a picture sits in its frame (widgets.ts frameOf): zoom 1 to 4, x and y from -1 to 1 */
  interface PictureFrame {
    zoom?: number;
    x?: number;
    y?: number;
  }
  /** a widget as frame.ts reads it, every field of it may be missing (a row cell, a Widget Builder part, a leaderboard row's stripe); a row cell has its text size */
  type FrameWidget = Partial<Widget> & { rowTextSize?: number };
  /** a widget whose size frame.ts needs (laneStripe, corner, present) */
  type SizedFrameWidget = FrameWidget & { w: number; h: number };
  /** a layout as frame.ts reads it, or none (every field of it may be missing) */
  type FrameLayout = Partial<WidgetLayout> | null | undefined;
  /** the colours a widget's content chose (timing.ts content: the event's background and its text), handed to frame.ts present */
  interface FrameColours {
    bg?: string;
    color?: string;
  }
  /** a widget's element as frame.ts fits it: the editor measures it first (_sfBox); the live canvas reads whether a fit holds while only digits change */
  type FrameElement = HTMLElement & {
    _sfBox?: { width: number; cw: number; ch: number };
    _sfDigitsFit?: number | null;
  };
  /** a filter of the Garage's Control Strip with how many it shows (garage.ts filters) */
  interface GarageFilter {
    id: string;
    label: string;
    tone: string;
    n: number;
  }
  /** what a Garage card or row is given besides its record (garage.ts cardHtml, rowHtml; database/manager.ts): the photo as HTML, a mark, extra rows or cells, whether it is chosen */
  interface GarageCardOptions {
    picture?: string;
    mark?: string;
    details?: string;
    picked?: boolean;
    cells?: string[];
    /** (2026-12) the small logo of the car make, in front of the name (renderer/carmakers.ts badgeHtml) */
    logo?: string;
  }
  /** the Garage's Control Strip (garage.ts stripHtml, database/manager.ts): the list, its words, the filters, the search, the sort and the view */
  interface GarageStripOptions {
    e: string;
    label: string;
    plural: string;
    filters: GarageFilter[];
    filter?: string;
    search?: string;
    placeholder?: string;
    sort?: string;
    mode?: string;
  }
  /** a line of a Garage menu (garage.ts menuHtml) */
  interface GarageMenuItem {
    act: string;
    label: string;
    danger?: boolean;
    disabled?: boolean;
    note?: string;
  }
  /** the automatic backups as main reports them (auto-backup.ts status; transferui.ts): the schedule, the last run, the folder */
  interface AutoBackupStatus {
    on?: boolean;
    every?: string;
    keep?: number;
    ok?: boolean;
    error?: string;
    next?: string;
    running?: boolean;
    lastAt?: string;
    failedAt?: string;
    bytes?: number;
    count?: number;
    folder?: string;
    defaultFolder?: string;
  }
  /** what a backup holds, per kind ('drivers', 'tracks', 'sessions' ...): a count */
  type BackupCounts = Record<string, unknown>;
  /** a backup of the list (backup.ts list; transferui.ts): when, of what kind, its note, its size and what it holds (once read) */
  interface BackupEntry {
    id: string;
    date: string;
    name?: string;
    note?: string;
    kind?: string;
    bytes?: number;
    counts?: BackupCounts | null;
  }
  /** what a backup holds once read (backup:summary), or why it could not be */
  interface BackupSummary {
    counts?: BackupCounts;
    appVersion?: string;
    error?: string;
  }
  /** a backup picked to restore (backup:pick): the backup, what there is now, and the races that would be lost */
  interface BackupPick {
    ok?: boolean;
    error?: string;
    entry?: BackupEntry;
    now?: BackupCounts;
    counts?: Record<string, number>;
    lost?: { races?: number; last?: { date: string; name?: string } };
  }
  /** a backup file opened to restore (backup:open) */
  interface BackupFile {
    file?: string;
    date?: string;
    appVersion?: string;
    counts?: Record<string, number>;
    laps?: number;
  }
  /** an item of a file to import (import:open): its kind and id, its name, and the item already here that it matches (by id or by name) */
  interface TransferImportItem {
    e: string;
    id: string;
    title?: string;
    match?: { id: string; title?: string } | null;
    how?: string;
  }
  /** a file opened to import (import:open): its items and what it holds per kind */
  interface TransferPending {
    file?: string;
    appVersion?: string;
    made?: string;
    items?: TransferImportItem[];
    summary?: Record<string, { count: number; names: string[] }>;
  }
  /** a thing a ticked item uses (export:deps): its id, and whether a session needs it */
  interface TransferDep {
    id: string;
    required?: boolean;
  }
  /** what App Settings > Import and Export keeps between its redraws (transferui.ts trState): picks, skip and choices by "entity:id" */
  interface TransferState {
    picks: Record<string, Set<string>>;
    skip: Set<string>;
    open: Set<string>;
    pending: TransferPending | null;
    msg: string;
    bk: BackupFile | null;
    bkMsg: string;
    exKind: string;
    exQ: string;
    exName: string;
    uses: Record<string, string>;
    choices: Record<string, string>;
    bvNote: string;
    sums: Record<string, BackupSummary>;
    qTimer?: ReturnType<typeof setTimeout>;
  }
  /** a status chip of the welcome band (homestats.ts chips): what it is about, its words, and how it stands (on, ok, warn, bad, off) */
  interface StatusChip {
    key: string;
    text: string;
    state: string;
  }
  /** a Help folder (help.ts SECTIONS): its id, title, the line under it, and its text as HTML */
  interface HelpFolder {
    id: string;
    title: string;
    note: string;
    body: string;
  }
  /** what Timing keeps of a car itself (settings.garage.cars[id]; database/garageactions.ts GarageLooks): its livery colours and its service log */
  interface CarLookRecord {
    colors?: string[];
    log?: { date: string; note: string; laps: number | null }[];
  }
  /** a small window of the Garage (database/garageactions.ts garageAsk): its words and buttons, and read, which gives the answer (false: not yet; "!text": a fault to show) */
  interface GarageAskOptions {
    title: string;
    lead?: string;
    body?: string;
    ok?: string;
    okDanger?: boolean;
    read?: (d: HTMLDialogElement) => unknown;
  }
  /** the update check as main reports it (update-check: status, check, download ...; update-ui.ts state): this copy, the newest release with its
   * file and notes, a download that runs, and the switch of the check at start */
  interface UpdateState {
    current: string;
    kind: string;
    kindLabel?: string;
    notify?: boolean;
    automatic?: boolean;
    enabled?: boolean;
    checking?: boolean;
    upToDate?: boolean;
    lastCheck?: number;
    lastError?: string;
    latest?: {
      version: string;
      publishedAt?: string;
      notes?: { title?: string; text?: string }[];
      file?: { name: string; size: number };
    } | null;
    download?: { state: string; name?: string; total?: number; received?: number; error?: string };
  }
  /** how the update window and the Updates card are started (update-ui.ts start): where the card goes, how a message is said, the app's name, what an update keeps */
  interface UpdateUIStart {
    settings?: HTMLElement;
    before?: Node | null;
    say?: (text: string, bad?: boolean) => void;
    appName?: string;
    keeps?: string;
  }
  /** what a tile of the App Settings overview says (settingsoverview.ts tiles): its line, and a dot ('ok' or 'warn') with what to look at */
  interface SettingsTile {
    line: string;
    tone?: string;
    note?: string;
  }
  /** a layout as backdrop.ts reads it, or nothing: its background picture and the filters on it, as saved (an imported layout's too: checked as they are read) */
  type BackdropOwner =
    { bgImage?: unknown; bgFit?: unknown; bgBlur?: unknown; bgBrightness?: unknown; bgSaturation?: unknown } | null | undefined;
}
