// The types of set r2 of docs/typescript-plan.md, phase 8 (the layout editor, the database manager, the sounds, the setup
// wizard and the smaller screens beside them): what those files make and pass around that the shared types do not already name.
declare namespace SF {
  /** a DOM event as a screen's handler gets it (an on... property or addEventListener on an element of the page): its target is an element
   * (T), the one the handler is on or one inside it */
  type DomEventOn<T extends Element = HTMLElement, E extends Event = Event> = E & { target: T };
  /** a field of a form (the target of a handler on a box that holds inputs, selects and text areas) */
  type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
}
declare namespace SF {
  /** what an editor gives Undo.create (undo.ts): how to take a snapshot (S) of what it edits and put one back, and the limits */
  interface UndoOptions<S> {
    get(): S;
    apply(s: S): void;
    /** what is open is saved already */
    clean?: boolean;
    limit?: number;
    maxChars?: number;
    /** the quiet time that ends a step (ms; below 0: only commit() does) */
    wait?: number;
    setTimer?(f: () => void, ms: number): unknown;
    clearTimer?(t: unknown): void;
    onchange?(): void;
  }
}
declare namespace SF {
  /** what Undo.create gives an editor (undo.ts): its steps of undo and redo */
  interface UndoHistory {
    touch(): void;
    /** ends the step now; gives the snapshot that is the present state */
    commit(): string;
    undo(): boolean;
    redo(): boolean;
    canUndo(): boolean;
    canRedo(): boolean;
    hold(): void;
    release(): void;
    markSaved(token?: string | null): void;
    isClean(): boolean;
    stats(): { undo: number; redo: number; chars: number; pictures: number };
    dispose(): void;
  }
  /** an editor that holds one draft (editor.ts draftUndo: audEd, imgEd, wbEd, rotEd, chEd ...): its draft is emptied and refilled by key */
  interface DraftEditor {
    draft: Record<string, unknown>;
    dirty: boolean;
    history?: UndoHistory;
    syncUndo?: () => void;
  }
  /** (merged into SF.ImageSet, types/shared/records.d.ts) a picture set as the Picture sets editor saves it (editor.ts) */
  interface ImageSet {
    kind?: string;
    images?: any; // any: a map by slot key, read and set by a computed key
  }
  /** a picture set as the Picture sets editor holds it (editor.ts imgEd.draft): the fields of the record, every one there */
  type ImageSetDraft = Required<Pick<ImageSet, 'name' | 'kind' | 'images'>>;
  /** the picture set being edited (editor.ts imgEd) */
  interface ImageSetEditor extends DraftEditor {
    id: string | null;
    draft: ImageSetDraft;
    /** the state the Start lights preview shows, and the slot the preview of the other kinds shows */
    preview?: string;
    pvSlot?: string;
  }
  /** a race system's card (editor.ts sysCardHtml; audioedit.ts, multiclassui.ts, resourceui.ts, virtualrivalui.ts): facts are [label, value]; a value read from a record may be anything, and is shown as text */
  interface SystemCardSpec {
    look: string;
    icon: string;
    eyebrow: string;
    name?: string;
    facts?: unknown[][];
    used?: unknown[];
    what?: string;
    empty?: string;
    actions: string;
  }
  /** the Pit Board on top of a full-screen editor (editor.ts pitBoard): the ids of its buttons, and its html parts (name, note, end and tools are html) */
  interface PitBoardSpec {
    cls?: string;
    back: string;
    backId: string;
    eyebrow: string;
    name: string;
    note?: string;
    msgId?: string;
    end?: string;
    undoId?: string;
    redoId?: string;
    saveType?: string;
    saveId: string;
    save: string;
    tools?: string;
  }
  /** a layout as the Layout Editor's list has it (editor.ts renderLayoutList, from EditorData.choices): without its widgets, with their count */
  interface LayoutListItem {
    id: string;
    name: string;
    note?: string;
    ratioW: number;
    ratioH: number;
    widgetCount?: number;
    widgets?: Widget[];
  }
  /** what the Layout Editor's canvas keeps on the page (editorcanvas.ts create, used by editor.ts) */
  interface EditorCanvasMount {
    invalidate(): void;
    sync(selected: Widget[], changed?: Widget[]): void;
    geometry(widgets: Widget[], selected: Widget[]): void;
  }
  /** what renderEditor (editor.ts) hands to the parts of the Layout Editor (edDrawing, edAddAndSave, ...): each part takes the ones it uses */
  interface LayoutEditorParts {
    /** finds an element of the page by its id */
    $: Document['getElementById'];
    /** the height of the page in units */
    Hh: () => number;
    /** the width of the page in units (Widgets.U) */
    U: number;
    d: LayoutEditing['draft'];
    ed: LayoutEditing;
    hasGuides: () => boolean;
    /** something changed (a step after a quiet moment); step: a step now */
    mark: () => void;
    step: () => void;
    hist: UndoHistory;
    /** the canvas kept on the page (null where the page has no EditorCanvas: it is drawn again as html) */
    mounted: EditorCanvasMount | null;
    paintVersion: number;
    /** a row design (not a layout) is open */
    row: boolean;
    redraw: () => void;
    drawCanvas: (changed?: Widget[]) => void;
    drawGeometry: (group: Widget[]) => void;
    drawSide: () => void;
    /** (2026-12) the lines of the side panel that say how things are set, without drawing its fields again */
    refreshLines: (typed?: Node | null) => void;
    toUnits: (ev: { clientX: number; clientY: number }, rect: DOMRect) => { x: number; y: number };
    gesture: (start: PointerEvent, apply: (ev: PointerEvent) => void, finish: (draw: boolean) => void) => void;
    groupResize: (e: PointerEvent, handle: string) => void;
    marquee: (e: PointerEvent) => void;
    side: any; // any: the side panel (found by its id): its handlers are set as properties, and one is called with a made-up event (a lane button)
    arrange: (kind: string) => void;
    duplicateSel: () => void;
    removeSel: () => void;
    tidySel: () => void;
  }
  // what the Layout Editor keeps on a row design or a layout besides the shared fields (editor.ts edCanvasSize)
  interface WidgetLayout {
    /** a row design: the space between the rows, a header row, rows coloured by what the driver does */
    gap?: number;
    header?: boolean;
    states?: boolean;
    /** a layout: the lane colour style of its widgets */
    laneColorStyle?: string;
  }
  // the option specs the Layout Editor's side panel reads besides the shared fields (editor.ts sideHtml)
  interface WidgetOptionSpec {
    /** the option holds pictures of the widget's own (hidden while a picture set is chosen) */
    own?: boolean;
    /** an imagelist: the key of the option that says how many pictures */
    count?: string;
  }

  /** a sentence of a call of an audio set (sound.ts): its words, a recording (a data: URL), which of the two it plays, and when it may be said */
  interface AudioLine {
    text: string;
    file: string;
    mode?: string;
    /** the conditions of the sentence ({ driver }, sound.ts passes) */
    only?: unknown;
  }
  /** a call of an audio set (sound.ts): on or off, its sentences, how often it may come, and the settings of an ambient sound. Numbers may be
   * the text a form kept */
  interface AudioCall {
    on?: boolean;
    lines?: AudioLine[];
    cooldown?: number | string;
    coolFor?: string;
    vol?: number | string;
    delay?: number | string;
    fadeIn?: number | string;
    fadeOut?: number | string;
  }
  /** (merged into SF.AudioSet, types/shared/records.d.ts) an audio set as the sound plays it (sound.ts; the audiosets record). Numbers may
   * be the text a form kept */
  interface AudioSet {
    voice?: string;
    rate?: number | string;
    pitch?: number | string;
    volume?: number | string;
    ambVolume?: number | string;
    ambDuck?: boolean;
    ambDuckLevel?: number | string;
    ambMax?: number | string;
    queueAge?: number | string;
    /** the speaker it plays on (a device id) */
    sink?: string;
    /** the recorded names of the drivers, by driver id */
    names?: Record<string, { file?: string; say?: string; name?: string }>;
    calls?: Record<string, AudioCall>;
  }
  /** the words of a call (sound.ts say: vars), by the name of the word in the sentence */
  type SoundVars = Record<string, unknown>;
  /** what the race knows about a call (sound.ts: facts): the racer it is about */
  interface SoundFacts {
    driverId?: string;
  }
  /** what a call plays (sound.ts choose): a recording, words, or both */
  interface SoundWhat {
    file?: string;
    text?: string;
  }
  /** how a voice speaks (sound.ts next) */
  interface SoundVoice {
    rate: number;
    pitch: number;
    volume: number;
    voice: string;
  }
  /** what plays the calls (sound.ts browser; a test puts its own in Sound.state.backend) */
  interface SoundBackend {
    voices?(): SpeechSynthesisVoice[];
    speak(text: string | undefined, o: SoundVoice, done: () => void): void;
    file(url: string, o: SoundVoice, done: () => void): void;
    stop?(): void;
  }
  /** a call waiting to be said (sound.ts say) */
  interface SoundQueueItem {
    set: AudioSet;
    what: SoundWhat;
    after?: () => void;
    callId: string;
    important: boolean;
    /** when it is too late to say it (0: never) */
    expiry: number;
  }
  /** an ambient sound that plays (sound.ts ambientBrowser play): stop it, or set its volume */
  interface AmbientHandle {
    stop(): void;
    volume(v: number): void;
  }
  /** what plays the ambient sounds (sound.ts ambientBrowser; a test puts its own in Sound.state.ambBackend) */
  interface AmbientBackend {
    play(url: string, vol: number, ended: () => void, o: { loop?: boolean }): AmbientHandle | null;
  }
  /** an ambient sound of the set that plays (sound.ts ambStart): its fade and whether it is fading out */
  interface AmbientItem {
    id: string;
    set: AudioSet;
    call: AudioCall;
    h: AmbientHandle | null;
    loop: boolean;
    fade: number;
    out: boolean;
    fadeTimer: unknown;
  }
  /** an ambient sound waiting for its delay (sound.ts ambPlay) */
  interface AmbientPending {
    id: string;
    timer: unknown;
  }
  /** what the sound keeps while it runs (sound.ts S, Sound.state: the tests look in and replace the backends and the timers) */
  interface SoundState {
    queue: SoundQueueItem[];
    busy: boolean;
    /** the call that is being said (or was said last) */
    cur?: SoundQueueItem;
    /** counts the times everything was stopped */
    gen: number;
    backend: SoundBackend | null;
    log: string[];
    cool: Map<string, number>;
    now: () => number;
    ambBackend: AmbientBackend | null;
    amb: {
      items: AmbientItem[];
      pending: AmbientPending[];
      duck: boolean;
      log: { id: string; file: string; volume: number; loop: boolean }[];
    };
    later: (fn: () => void, ms: number) => unknown;
    unlater: (t: unknown) => void;
  }
  /** where an element of a free canvas sits (widgetfree.ts rect): percentages of its parent, read by key too */
  interface FreeFrame {
    x: number;
    y: number;
    w: number;
    h: number;
    [key: string]: number;
  }
  /** an element of a Widget Builder composition on a free canvas (widgetcompose.ts; moved by widgetfree.ts) */
  interface FreeNode {
    id: string;
    kind?: string;
    label?: string;
    locked?: boolean;
    frame: FreeFrame;
    children?: FreeNode[];
  }
  /** a free canvas or a group: an element that holds others (widgetfree.ts group) */
  interface FreeGroup extends FreeNode {
    children: FreeNode[];
  }
  /** what the Widget Builder keeps of a free canvas's selection (widgetstudio.ts composerUI, read and set by widgetfree.ts) */
  interface FreeUi {
    selected: string;
    multi?: string[];
    snap?: boolean;
    grid?: number;
    dragging?: boolean;
  }
  /** finds an element of a composition and the element that holds it (widgetcompose.ts find, handed to widgetfree.ts) */
  interface FreeFinder {
    find(doc: unknown, id: string | undefined): { node: FreeNode; parent: FreeGroup | null } | undefined;
  }
  /** a drag on a free canvas (widgetfree.ts attach): the elements, their frames when it began, the others to snap to, where it began */
  interface FreeDrag {
    nodes: FreeNode[];
    parent: FreeGroup;
    frames: FreeFrame[];
    others: FreeFrame[];
    handle: string;
    x: number;
    y: number;
    rect: DOMRect;
    pointer: number;
  }
  /** a row of a table of a system form as the form keeps it (database/tables.ts: a penalty, a level, an incident, a failure ...): its fields
   * as typed, text or numbers */
  type FormDraftRow = Record<string, unknown>;
  /** reads a field of the form that is open by its key (database/tables.ts: the value as the form keeps it) */
  type FormGet = (key: string) => string | number | null | undefined;
  /** a device the main process found, for the user to choose (hardwareui.ts tmDrawPick) */
  interface HwPickDevice {
    displayName?: string;
    name?: string;
    deviceName?: string;
    portName?: string;
    productName?: string;
    vendorId?: number;
    productId?: number;
    portId?: string;
    deviceId?: string;
  }
  /** the Trackmate connection while the app runs (hardwareui.ts hw): the device, how its port is set, the log and the check lights */
  interface TrackmateState {
    /** 'serial' or 'hid' ('' before a device is chosen) */
    kind: string;
    dev: any; // any: a Web Serial port or a WebHID device (navigator.serial and navigator.hid are not in the DOM types)
    info: { usbVendorId?: number; usbProductId?: number; [field: string]: unknown };
    lines: string[];
    open: boolean;
    baud: number;
    data: number;
    parity: string;
    stop: number;
    dtr: boolean;
    rts: boolean;
    hide: boolean;
    t0: number;
    /** when each sensor (8: the Track Call) last sent (performance.now; null: not yet) */
    lit: (number | null)[];
    ledTimers: ReturnType<typeof setTimeout>[];
    /** the passes the Live monitor shows (tmmonitor.ts create) */
    mon: unknown;
    wall: number;
    powerAt: string;
    monTimer?: any; // any: the monitor's interval timer (a Node timer in the tests, which is unref'd)
    prevTick?: number;
    prevCall?: number;
    gen?: number;
    writer?: WritableStreamDefaultWriter<Uint8Array> | null;
    reader?: ReadableStreamDefaultReader<Uint8Array>;
    /** the question of the main process: which device (res: its id, '' for none, null when it was dropped) */
    pick?: { list: HwPickDevice[]; res(id: string | null | undefined): void } | null;
  }
  /** a section of a timing interface's page (hardwareui.ts HardwarePage) */
  interface InterfaceSection {
    id: string;
    title: string;
    icon: string;
    note: string;
    ready?: boolean;
    open?: boolean;
    optional?: boolean;
    /** html */
    body: string;
  }
  /** a timing interface's page (hardwareui.ts HardwarePage.html); description and footer are html */
  interface InterfacePage {
    key: string;
    title: string;
    icon: string;
    eyebrow?: string;
    pills: string[];
    connected?: boolean;
    status: string;
    description: string;
    railTitle?: string;
    helpTitle: string;
    help: string;
    sections: InterfaceSection[];
    footer?: string;
  }
  /** a layout whose saved widget styles widgetdesign.ts reads and writes: widgetStyles is a list of { id, name, style } there (checked by
   * cleanStyles), not the record WidgetLayout names */
  type StyledLayout = Omit<WidgetLayout, 'widgetStyles'> & { widgetStyles?: unknown };
  /** the lists Home has read, for the setup guide (setupwizard.ts render) */
  interface SetupGuideLists {
    tracks?: Track[];
    drivers?: Driver[];
    cars?: Slotcar[];
  }
  /** what the voice report is made from (sound.ts reportText; voicereport.ts gives host) */
  interface VoiceReportInput {
    ua?: string;
    voices?: { name: string; lang?: string; localService?: boolean }[];
    host?: { windows?: boolean; os?: string; parts?: { title: string; lines?: string[] }[] } | null;
  }
}
