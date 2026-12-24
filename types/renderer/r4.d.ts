// The types of the r4 set of renderer files (TypeScript, phase 8, typed by hand): the shapes those files make and read that the shared types do
// not name yet. Events and App Settings (app.ts) first, then the championship points (champpoints.ts) and the others, file by file.
declare namespace SF {
  /** a setting found by the search of App Settings (settingsindex.js search), or one Help opens (app.ts settingsGo) */
  interface SettingsHit {
    /** the page of App Settings, and where on it: the page of Timing Hardware */
    s: string;
    hw?: string;
    /** the tab of that page */
    tab?: string;
    /** the section to show while the button itself is not there */
    near?: string;
    /** 'page': the page itself, no setting on it */
    k?: string;
    /** the words of the setting, and where it is (shown in the list) */
    t: string;
    where?: string;
  }
  /** timing hardware that was plugged in, offered on Home (hwdetect.js): its port, its USB ids, and the key it is remembered by */
  interface HwOffer {
    key: string;
    port: unknown;
    info: { usbVendorId?: number; usbProductId?: number };
  }
}
// The Virtual Rival System page (virtualrivalui.ts)
// The profiles of Balance of Power and Time Tokens (profiles.ts)
// What a plugin may show (plugindisplay.ts): its descriptor and its views, as they come out of the checks
declare namespace SF {
  /** an input field of a plugin's widget, page or tool, after the checks (plugindisplay.ts fields) */
  interface PluginField {
    id: string;
    label: string;
    type: string;
    min?: number;
    max?: number;
    choices?: string[];
    default?: unknown;
  }
  /** a widget, page or tool a plugin contributes, after the checks (plugindisplay.ts descriptor) */
  interface PluginContribution {
    id: string;
    label: string;
    description: string;
    settings: PluginField[];
    scope?: string;
  }
  /** a block of a plugin's view, after the checks: a text, a metric, a bar, a line, or a row or column of blocks (plugindisplay.ts view) */
  interface PluginViewBlock {
    kind: string;
    tone?: string;
    text?: string;
    label?: string;
    min?: number;
    max?: number;
    value?: number;
    points?: number[];
    children?: PluginViewBlock[];
  }
}
// The Database tab (database/basics.ts)
declare namespace SF {
  /** a field of a kind of record as schema.ts describes it: its label, type and unit, read by the lists and forms of the Database tab */
  interface DbField {
    key: string;
    label: string;
    labelFt?: string;
    formLabel?: string;
    hint?: string;
    hintFt?: string;
    type: string;
    unit?: string;
    blank?: string;
    /** a pick-list: [value, label] */
    options?: string[][];
    /** the kind of record a reference or a list of members points to */
    ref?: string;
    /** shown only when one of these matches the form: [{ key: [values] }] (database/fields.ts isShown) */
    showIf?: Record<string, unknown[]>[];
    /** (SlotForge Stage) a checklist whose options are the records of this kind */
    optionsFrom?: string;
    [field: string]: unknown;
  }
}
// An uploaded picture (picture.ts)
declare namespace SF {
  /** what the page offers picture.ts load, so it can also be tried without a page: object URLs, a new image, a new canvas, and reading a file */
  interface PictureEnv {
    url: { create(file: File): string; revoke(url: string): void };
    newImage(): HTMLImageElement;
    newCanvas(width: number, height: number): HTMLCanvasElement;
    read(file: File): Promise<unknown>;
  }
}
// The pit sensors (pitsensors.ts)
// The words of the forms with a rail
declare namespace SF {
  /** the values of a system's form, by setting: every value may be text, and the tables are the rows the form holds while they are edited */
  interface SystemFormValues {
    [setting: string]: unknown;
  }
  /** the words of a form's header (setupwords.ts, database/sheets.ts, the car sheet of database.ts): the pills, the sentence, ready or not, and the notes of the rail */
  interface FormWords {
    pills: { text: string; tone?: string }[];
    say: { t: string; b?: boolean }[];
    ready: { ok: boolean; text: string };
    notes?: Record<string, { tone?: string; parts: { t: string; b?: boolean }[] } | undefined>;
    strip?: unknown;
  }
}
