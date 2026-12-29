// The app's settings (db.ts getSettings: name.settings.json beside the database; main.ts lifecycle.settings(); the page's state.settings).
// docs/typescript-plan.md, phase 8: written from the code that reads and writes them and what the full test suite saw at run time. A setting
// is there only once it was changed (the app falls back to its own default), so every field is optional.
declare namespace SF {
  interface Settings {
    theme?: string;
    appName?: string;
    welcome?: string;
    clubLogo?: string;
    uiScale?: number;
    depth?: number;
    titleSize?: number;
    pictureQuality?: string;
    distanceUnit?: string;
    speedUnit?: string;
    /** (SlotForge Stage) the names of the lanes: '12' for 1 and 2, else L and R */
    laneLabels?: string;
    /** (SlotForge Stage) the decimals of an ET on the pages: 3 or 4 (the default) */
    etDecimals?: number;
    /** (SlotForge Stage) the cards of Home in their order: { k: the card, w: 1 to 3 columns } (draghome.ts cardsOf checks it) */
    homeCards?: unknown;
    /** (SlotForge Stage) the conditions typed in on Home, with the moment (draghome.ts) */
    dragConditions?: unknown;
    /** (SlotForge Stage) the board chosen in Timing Hardware and its pins, for when it is not connected (timingdesk.ts) */
    stageBoard?: { type?: string; layout?: unknown };
    /** (SlotForge Stage) the lamp board: its type, which lamps it has and their pins (lampboardui.ts); lampDevice: its USB numbers, null when forgotten */
    lampBoard?: { type?: string; fit?: string; layout?: unknown };
    lampDevice?: { vid?: number; pid?: number; at?: string } | null;
    /** (SlotForge Stage) what the call button of a lane does before the tree: 'hold' the start (default), only 'show' who called, or 'off' */
    laneCall?: string;
    rules?: string;
    // the Home page
    homeHeader?: string;
    homeHeaderHeight?: number | string;
    homeHeaderPos?: { x: number; y: number };
    homeLogoPos?: { x: number; y: number };
    homeLogoShare?: number | string;
    homeLogoSide?: string;
    // the last race
    lastSetupId?: string;
    // the timing hardware
    timingHw?: string;
    tmAuto?: boolean;
    tmDeb?: number;
    tmLanes?: number;
    tmLaneMap?: number[];
    tmNC?: boolean;
    tmRelayNC?: boolean;
    /** (SlotForge Stage) the TrackMate drag unit: its model, the staging, which beams its middle sensors are (trackmatedrag.ts conf checks it) */
    tmDrag?: unknown;
    /** the USB devices the user said are not timing hardware (app.ts, hwdetect.ts idOf) */
    hwIgnored?: string[];
    hwDiagnostics?: boolean;
    /** the timing plugin chosen and its settings (timingpluginui.ts); main checks it (plugintiming.ts validate) and the page reads it through timingplugin.ts config */
    pluginTiming?: unknown;
    // the network and the phones
    netOn?: boolean;
    netPort?: number;
    netPassword?: string;
    // views and screens
    dbView?: string;
    /** the look of the race results screen (Customization › Race Results Screen): 'follow' (the race layout's theme), 'classic' or a widget theme; read through RaceOver.lookOf */
    resultsLook?: string;
    /** the columns shown per table and view, nested by path (database/views.ts); read only through viewset.ts get and put, which check every step */
    viewSettings?: unknown;
    /** the first-start guide: its progress, or how it ended (setupwizard.ts) */
    setupGuide?: SetupGuideSetting | 'done' | 'skipped';
    /** the race systems a club hides from the race setup (editor.ts) */
    setupHidden?: string[];
    perfLine?: boolean;
    pdfMode?: string;
    widgetLayers?: boolean;
    // (garage: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    // saving
    autoBackup?: AutoBackupSetting;
    backgroundSave?: boolean;
    [setting: string]: any; // any: dynamic key (read by a computed name: the remembered devices in hwdetect.ts rememberedFor and app.ts reconnectTiming, hwLastUsed and hwNoteUsed; the lane maps in hwdeskview.ts deskSensors and deskOrder. unknown would need a cast at each, and at every setting read by name that is not listed above)
  }
  /** the first-start guide on its way (setupwizard.ts keep): read field by field by setupwizard.ts progressOf */
  interface SetupGuideSetting {
    step?: number;
    v?: number;
    trackId?: string;
    driverIds?: string[];
    carIds?: string[];
    /** the race setup of the test pass */
    setupId?: string;
    audio?: { preset: string; voice: string; setId: string; own: string; none: boolean };
  }
  /** the automatic backups (transferui.ts; read by auto-backup.ts config, which falls back on each field) */
  interface AutoBackupSetting {
    on?: boolean;
    every?: string;
    keep?: number;
    folder?: string;
  }
}
