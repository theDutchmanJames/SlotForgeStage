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
    rules?: string;
    // the Home page
    homeHeader?: string;
    homeHeaderHeight?: number | string;
    homeHeaderPos?: { x: number; y: number };
    homeLogoPos?: { x: number; y: number };
    homeLogoShare?: number | string;
    homeLogoSide?: string;
    /** the Home grid as Customize saved it (null: back to the default); read only through homegrid.ts gridOf, which checks it */
    homeGrid?: unknown;
    // (driverGrid: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    /** the Live Race Leaderboard grid as Customize saved it; read only through livegrid.ts gridOf, which checks it */
    liveGrid?: unknown;
    // the last race and its plans
    lastSetupId?: string;
    champId?: string | null;
    champTag?: ChampHomeTag | null;
    /** per race setup: which driver drives in which lane */
    // (assignments: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    /** per race setup: the heats edited by hand (landing.ts), kept while the plan they were made from (key) is the same */
    heatEdits?: Record<string, HeatEditSetting>;
    /** per race setup: the seed its heats are drawn with (heats.ts newSeed) */
    heatSeeds?: Record<string, number>;
    /** per track: the qualifying session whose winner the Race Director cleared (landing.ts) */
    qualCleared?: Record<string, string>;
    /** Solo: the lane per race setup */
    soloLane?: Record<string, number>;
    /** per race setup: the car of each lane of a shared-seat race (swapseats.ts laneIds; "" for none) */
    laneCars?: Record<string, string[]>;
    padLayout?: string;
    padChamp?: number[];
    padLaps?: number[];
    padPoints?: number[];
    padSeconds?: number[];
    // the timing hardware
    timingHw?: string;
    tmAuto?: boolean;
    tmDeb?: number;
    tmLanes?: number;
    tmLaneMap?: number[];
    tmNC?: boolean;
    tmRelayNC?: boolean;
    mgBoard?: 'mega' | 'nano' | 'uno'; // the board of the SlotForge (guide) sketch: SlotForge Mega, Nano or Uno (Hardware.megaName)
    /** (2026-12) the SlotForge Mega (megaui.ts): connect by itself, the virtual Mega, the remembered board, and the guide choice on its page */
    mgAuto?: boolean;
    mgVirtual?: boolean;
    mgDevice?: { vid: number; pid?: number };
    mgLanes?: number;
    mgParts?: { sectors?: boolean; laneCalls?: boolean; central?: boolean; yellow?: boolean; startLight?: boolean; flags?: boolean };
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
    directorView?: string;
    /** the Live Race results view (editor.ts); read only through resultsview.ts clean, which checks it */
    resultsView?: unknown;
    /** the look of the race results screen (Customization › Race Results Screen): 'follow' (the race layout's theme), 'classic' or a widget theme; read through RaceOver.lookOf */
    resultsLook?: string;
    /** the columns shown per table and view, nested by path (database/views.ts); read only through viewset.ts get and put, which check every step */
    viewSettings?: unknown;
    /** the first-start guide: its progress, or how it ended (setupwizard.ts) */
    setupGuide?: SetupGuideSetting | 'done' | 'skipped';
    /** the race systems a club hides from the race setup (editor.ts) */
    setupHidden?: string[];
    /** the size of the Race Control monitor (racecontrol.ts sizeOf) */
    raceMonitor?: string;
    perfLine?: boolean;
    pdfMode?: string;
    /** the pages a results PDF has (database/results.ts) */
    pdfPages?: Record<string, boolean>;
    widgetLayers?: boolean;
    // (garage: typed with the renderer, types/renderer/state.d.ts: its shape is made of the page's types)
    // saving
    autoBackup?: AutoBackupSetting;
    backgroundSave?: boolean;
    [setting: string]: any; // any: dynamic key (read by a computed name: the remembered devices in hwdetect.ts rememberedFor and app.ts reconnectTiming, hwLastUsed and hwNoteUsed; the lane maps in hwdeskview.ts deskSensors and deskOrder. unknown would need a cast at each, and at every setting read by name that is not listed above)
  }
  /** a race setup's heats edited by hand (landing.ts: settings.heatEdits) and the plan key they were made for */
  interface HeatEditSetting {
    key: string;
    schedule: HeatSlot[][];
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
  /** the championship session chosen on Home (settings.champTag: renderer/landing.ts sets it, championship.ts active reads it) */
  interface ChampHomeTag {
    champId: string;
    roundId: string;
    sessionId: string;
    setupId: string;
    /** a session that was picked by hand, to drive it again */
    again?: boolean;
  }
}
