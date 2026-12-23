// The small shapes of the race page and the forms (the files of set r1, docs/typescript-plan.md,
// phase 8), each written from the code that makes it, and the fields the global types lacked for these files (interface merging).
declare namespace SF {
  /** what widgetfonts.ts reads of a widget (or a row): its own font choices, and its bold and italic switches */
  interface WidgetFontOwner {
    fonts?: Record<string, unknown>;
    titleBold?: boolean;
    titleItalic?: boolean;
    valueBold?: boolean;
    valueItalic?: boolean;
  }
  /** what widgetfonts.ts reads of a layout: the font choices of its widgets */
  interface WidgetFontLayout {
    widgetFonts?: Record<string, unknown>;
  }

  /** what setupwords.ts describe and rail are told besides the setup: its track, its rotation setup, how to say a distance, and for the rail the standard values and which settings are shown */
  interface SetupWordsContext {
    track?: { name?: string; lanes?: string | number; timedFt?: unknown } | null;
    /** (SlotForge Stage) the name of the setup's rule profile ('' = the standard rules) and the names of its classes */
    profile?: string;
    classes?: string[];
    rotation?: string;
    dist?: (n: number) => string;
    defaults?: Record<string, string | number | null | undefined>;
    shown?: (key: string) => boolean;
  }

  /** a setting as formui.ts draws it (a field of the settings forms, with its ui) */
  interface FormUISetting {
    id: string;
    ui: string;
    options: string[][];
    full?: boolean;
    optional?: boolean;
    optionalMark?: boolean;
    /** a switch: the stored value of On */
    on?: string;
    third?: boolean;
  }
  /** the answer of a race setup's picker (setupwords.ts parts) */
  interface SetupParts {
    kind: string;
  }
  /** what formui.ts field is told besides the setting: its words, and for the picker what it needs */
  interface FormUIContext {
    label?: string;
    hint?: string;
    icon?: (name: string) => string;
    picker?: { kinds: string[][]; icons?: Record<string, string> };
    parts?: SetupParts;
  }

  /** a rule of an image widget (widgetbuilder.ts, widgets.ts): if the variable compares so with the value (and the 'and' conditions hold), it shows its picture */
  interface WidgetImageRule {
    var: string;
    op?: string;
    value: string;
    image: string;
    and?: { var: string; op?: string; value: string }[];
  }

  /** a section of a form with a rail (railform.ts section and item): a card that folds, and its row in the rail */
  interface RailSection {
    id: string;
    title: string;
    /** what it answers, shown while it is open */
    ask?: string;
    icon?: string;
    open?: boolean;
    optional?: boolean;
    /** its settings, as HTML */
    body?: string;
    domId?: string;
    railTitle?: string;
    /** it has a place for a note under its settings */
    live?: boolean;
  }
  /** the words and the parts of a form with a rail (railform.ts shell) */
  interface RailFormOptions {
    sections: RailSection[];
    icon?: (name: string) => string;
    eyebrow?: string;
    tile?: string;
    name?: string;
    used?: unknown[] | null;
    usedHtml?: string;
    usedNone?: string;
    usedIcon?: string;
    say?: string;
    cls?: string;
    error?: string;
    navLabel?: string;
    caption?: string;
    save?: string;
    page?: boolean;
    tag?: string;
    formId?: string;
    tools?: string;
    foot?: string;
    more?: string;
  }

  /** the timer of the Performance line that canvas.ts paint reports to (PerfUI.widgetTimer): the time of every widget's drawing, styling and fitting */
  interface PaintTimer {
    now(): number;
    add(type: string, draw: number, style: number, fit: number): void;
    note?(type: string, r: unknown): void;
  }

  /** a message read from the Trackmate's byte stream (hardware.ts trackmateParser): a clock tick, a lane letter, the Trackcall button, or other bytes */
  type TrackmateMessage =
    | { type: 'tick'; ms: number; raw?: number[] }
    | { type: 'lane'; lane: number; raw?: number[] }
    | { type: 'call'; raw?: number[] }
    | { type: 'other'; raw?: number[] };
}
