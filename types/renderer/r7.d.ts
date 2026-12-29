// The types of set r7 of docs/typescript-plan.md, phase 8 (the Database forms, the live view, the rotation, the widget studio, the Home
// statistics, the delta, the track builder, the lane cards, the hardware pages, the Audio Booth and the smaller screens beside them): the shapes
// those files make and pass around that the shared types and the other sets' files (r1, r2, r4) do not already name.
declare namespace SF {
  /** a field of the open form of the Database tab (database.ts openForm): a field of the schema, or one of the user's own (custom), by its id */
  interface DbFormField extends DbField {
    id: string;
    custom?: boolean;
    group?: string;
    ui?: string;
    /** the field shown beside it (a partner) */
    with?: string;
    /** the question a form control (ui) asks instead of the label, the icon before the label, and the unit in a number's box */
    ask?: string;
    icon?: string;
    suffix?: string;
  }
  /** a group of fields of a form, with the fields it holds (database.ts openForm, from the schema's groups) */
  interface DbFormGroup {
    id: string;
    title: string;
    /** the line under its title ('' for none) */
    note: string;
    bare?: boolean;
    open?: boolean;
    fields: DbFormField[];
  }
  /** a section of a form with a rail, with its groups (database.ts openForm, from the schema's rail) */
  interface DbFormSection {
    id: string;
    title: string;
    ask?: string;
    icon?: string;
    optional?: boolean;
    live?: boolean;
    cols?: number;
    groups: DbFormGroup[];
  }
  /** what the words of a Database form are told beside its values (database.ts openForm sayDraw): the chosen track, the rotation's name, the distance in words */
  interface DbFormContext {
    track?: Track | null;
    profile?: string;
    classes?: string[];
    rotation?: string;
    dist?: (n: number) => string;
  }
  /** an input as a handler of a form reads it (database.ts onInput, widgetstudio.ts): its data- attributes are read by name, where the handler
   * checked first that the one it is about is there */
  type DataInput = HTMLInputElement & { dataset: Record<string, string> };
}
// The App Settings pages with a rail (settingspage.ts)
declare namespace SF {
  /** a page of App Settings that settingspage.ts decorates: its words and its sections ([id, title, note, icon]) */
  interface SettingsPageConfig {
    title: string;
    icon: string;
    pills: string[];
    description: string;
    help: string;
    first?: string;
    sections: string[][];
  }
  /** a section of such a page, moved into the rail's frame (settingspage.ts enhance) */
  interface SettingsPageNode {
    id: string;
    title: string;
    note: string;
    icon: string;
    section: HTMLDetailsElement;
  }
}
// Help (helpview.ts)
declare namespace SF {
  /** what help.ts and helpdesk.ts give helpview.ts create: the articles, the welcome, the colours of the systems, and what the app knows */
  interface HelpSource {
    /** (help.ts SECTIONS flattened: the articles) */
    folders(): HelpFolder[];
    WELCOME: string;
    tones?: Record<string, string>;
    recent?(): string[];
    read?(id: string): unknown;
    settings?(q: string): SettingsHit[];
  }
  /** what the Help home ticks off for a first race (helpdesk.ts: counted from the database) */
  interface HelpProgress {
    tracks: number;
    drivers: number;
    cars: number;
    setups: number;
    races: number;
  }
  /** what Help shows now (helpview.ts create: state; the drawer of helpdesk.ts sets drawer, page and locked) */
  interface HelpState {
    topic: string;
    drawer: boolean;
    page: string;
    progress: HelpProgress | null;
    settings: SettingsHit[];
    query: string;
    mobile: boolean;
    opened: Set<string>;
    articleOpened: Set<string>;
    /** over a form: the drawer does not leave the page */
    locked?: boolean;
  }
  /** what the page that shows Help does with its buttons (helpview.ts render) */
  interface HelpRenderOptions {
    onClose?(): void;
    onFull?(topic: string): void;
    onSetting?(hit: SettingsHit): void;
    onNavigate?(route: Record<string, string>): void;
    progress?: HelpProgress | null | Promise<HelpProgress | null | undefined>;
  }
  /** the page a Help article belongs to, as the app state names it (helpview.ts pageKey) */
  interface HelpPageState {
    tab?: string;
    sub?: string;
    setupSub?: string;
    customSub?: string;
    settingsSub?: string;
  }
}
// The Commentary Booth of the audio set editor (audiobooth.ts, audioboothview.ts)
declare namespace SF {
  /** how a driver's name is said in an audio set: written as it sounds, or a recording (AudioSet names) */
  interface AudioName {
    say?: string;
    file?: string;
    fileName?: string;
    name?: string;
  }
  /** a step of the sample race (audiobooth.ts sampleRace): when, the call and its words; what was said (text) or that it is off, filled in as it plays */
  interface AudioSampleStep {
    at: number;
    id: string;
    title: string;
    vars: Record<string, string>;
    off?: boolean;
    text?: string;
  }
  /** a driver as the booth names it (audDrivers) */
  interface AudioBoothDriver {
    id: string;
    name?: string;
    callsign?: string;
  }
  /** the audio set editor that is drawn now (audioboothview.ts audioBoothWire): its box, the draft, and the editor's undo steps and redraw */
  interface AudioBoothEditor {
    box: HTMLElement;
    d: AudioStudioDraft;
    mark(): void;
    step(): void;
    redraw(): void;
  }
}
// Saved widgets and the layouts that use them (widgetlinks.ts, widgetworkshop.ts)
declare namespace SF {
  /** a saved widget of the Widget Builder (customwidgets; widgetbuilder.ts wbNew, wbToWidget): a simple text or picture, or a canvas (composition) */
  interface SavedWidget {
    id?: string;
    name?: string;
    type?: string;
    text?: string;
    image?: string;
    fit?: string;
    rules?: unknown[];
    w?: number | string;
    h?: number | string;
    textSize?: number | string;
    valueBold?: boolean;
    valueItalic?: boolean;
    /** a canvas widget's blocks (widgetcompose.ts) */
    composition?: { root?: { children?: { kind?: string; rules?: unknown[]; text?: string; size?: unknown }[] } } | null;
    [field: string]: unknown;
  }
  /** turns a saved widget into a widget for a layout, on a lane (widgetbuilder.ts wbToWidget) */
  type SavedWidgetToWidget = (r: SavedWidget, lane: number) => Widget;
  /** a saved layout or leaderboard row design with its widgets (api.list('layouts') and ('rowdesigns'), as widgetworkshop.ts reads them) */
  type LayoutRecord = WidgetLayout & { id: string; name?: string };
  /** the Widget Builder's box, with the watch that puts the Simple / Canvas switch back (widgetworkshop.ts wwWatch) */
  type WwBox = HTMLElement & { __wwWatch?: MutationObserver };
  /** a layout or a leaderboard row that holds a copy of a saved widget (widgetlinks.ts usage) */
  interface WidgetLinkUse {
    id: string;
    name: string;
    kind: string;
    count: number;
  }
}
// The timing hardware connection (hardware.ts)
declare namespace SF {
  /** what a port or a USB HID device says about itself (Web Serial getInfo, WebHID; hardware.ts describe) */
  interface HwPortInfo extends UsbInfo {
    portName?: string;
    productName?: string;
    vendorId?: number;
    productId?: number;
  }
}
// Timing hardware found by itself (hwdetect.ts)
declare namespace SF {
  /** the USB numbers of a serial port (Web Serial getInfo); virtual: the app's own virtual box */
  interface UsbInfo {
    usbVendorId?: number;
    usbProductId?: number;
    virtual?: boolean;
  }
  /** a Web Serial port as hwdetect.ts reads it (the DOM types do not have Web Serial yet) */
  interface SerialPortLike {
    getInfo?(): UsbInfo;
  }
  /** a Web Serial connect or disconnect event: its port */
  interface SerialEventLike {
    target?: SerialPortLike | null;
    port?: SerialPortLike | null;
  }
  /** what hwdetect.ts decide is told: the settings, the timing hardware in use, whether it is connected, whether a race runs or lost this device */
  interface HwDetectContext {
    settings?: Settings;
    chosen?: string;
    open?: boolean;
    racing?: boolean;
    faulted?: boolean;
    /** the port of the remembered timing hardware, when a lamp board has the same USB numbers (lampboard.ts timingPort) */
    find?: (hw: string) => Promise<unknown>;
  }
  /** a device Home offers a card for (hwdetect.ts consider and mountHome): what to do with it, the hardware it is (likely), a failed connect */
  interface HwDetectOffer extends HwOffer {
    info: UsbInfo;
    action: string;
    hw?: string | null;
    error?: string;
  }
  /** what the app gives hwdetect.ts start (app.ts startHwDetect) */
  interface HwDetectStart {
    context(): HwDetectContext;
    connect?(hw: string, port: unknown, info: UsbInfo): Promise<unknown>;
    changed?(offers: HwDetectOffer[]): void;
  }
  /** what the cards on Home are told (app.ts mountHwDetect: context) */
  interface HwDetectHomeContext {
    chosen?: string;
    chosenOn?: boolean;
    names?: Record<string, string>;
    lastUsed?(hw: string | null | undefined): string;
  }
  /** what the app gives hwdetect.ts mountHome: what the buttons of a card do (app.ts mountHwDetect) */
  interface HwDetectHome {
    context?(): HwDetectHomeContext;
    use(hw: string, offer: HwDetectOffer): Promise<{ ok?: boolean; error?: string } | undefined>;
    ignore(offer: HwDetectOffer): Promise<unknown>;
    unignore?(offer: HwDetectOffer): Promise<unknown>;
    open?(hw: string): void;
    forgotten?(): void;
    /** (true: set it aside) */
    confirmIgnore?(offer: HwDetectOffer): unknown;
  }
}
// The Widget Builder's composer (widgetstudio.ts)
declare namespace SF {
  /** what the composer keeps between drawings (widgetstudio.ts edit: the editor's composerUI): the selection, the preview and its samples */
  interface WidgetComposerUi extends FreeUi {
    scenario: string;
    lane: number;
    previewWidth?: number;
    search?: string;
    play?: boolean;
    /** when Play was pressed (the samples run from then) */
    started: number;
    theme?: string;
    /** (2026-12) the look the preview is shown in: a widget theme and its effects, for the preview only (the Layout Editor sets them for a placed widget) */
    look?: { theme?: string; trail?: boolean; wash?: boolean; outline?: boolean; glow?: boolean; slant?: string };
    overrides?: Record<string, string>;
  }
}
// The race shared with other windows (liveshare.ts, liveview.ts)
declare namespace SF {
  /** a command a Live Race page sends to the race window (liveview.ts send): its type and what that command needs */
  interface LiveCommand {
    type: string;
    want?: string;
    [field: string]: unknown;
  }
}
