// Types of set r5 (docs/typescript-plan.md, phase 8, typed by hand): the
// heats, Multi-Class, the find index, the report, the rotations, the weather, the charts and the other screens of the set.
// Each is written from the code that makes it.
declare namespace SF {
  /** a thing Find can find, as it is given to the index (findindex.ts build add, mainbar.ts pages and actions): its kind, title (t), line
   * (sub) and the facts its preview shows, by name */
  interface FindEntry {
    kind: string;
    id?: string;
    t?: string;
    sub?: string;
    w?: string;
    icon?: string;
    words?: unknown[];
    key?: string;
    tn?: string;
    tw?: string[];
    ow?: string[];
    [field: string]: unknown;
  }
  /** a thing of the index, ready to be searched (findindex.ts prep): its key and its words */
  interface FindItem extends FindEntry {
    key: string;
    t: string;
    tn: string;
    tw: string[];
    ow: string[];
    /** the ids of the things it is linked to */
    links?: unknown[];
    date?: string;
    /** the group it is listed under (findindex.ts search) */
    g?: string;
    /** a setting of the settings search: its own score */
    score?: number;
    setting?: unknown;
    go?: unknown;
  }
  /** what the index asks the page (mainbar.ts ctxOf): the title of a record, and how a series stands (with the ids of its events) */
  interface FindContext {
    titleOf?(e: string, x: unknown): string;
    standing?(series: unknown): { leader?: string; driven?: number; events?: string[] } | null | undefined;
  }
  /** how Find searches (findindex.ts search): a chip, the keys opened lately, the settings that match, how many, and the thing whose events are listed */
  interface FindSearchOptions {
    kind?: string;
    recent?: (string | FindItem)[];
    settings?: FindItem[];
    max?: number;
    of?: Pick<FindItem, 'id' | 'kind' | 't'> | null;
  }
  /** a setting a plugin declares (its manifest; pluginsui.ts field draws it): boolean, select, number or text */
  interface PluginSettingField {
    id: string;
    type: string;
    label: string;
    /** select: the choices */
    choices?: unknown[];
    /** number: the limits */
    min?: number;
    max?: number;
  }
  /** a plugin package opened for review before it is installed (plugins:open in main.ts): untrusted IPC payload, shown escaped */
  interface PluginPackage {
    canceled?: boolean;
    bytes: number;
    digest: string;
    fileCount: number;
    previousVersion?: string;
    manifest: { name: string; author: string; version: string; license: string; description: string };
  }
  /** a widget, a page or a tool a plugin offers (its manifest's display part): untrusted IPC payload, shown escaped */
  interface PluginDisplayView {
    id: string;
    label: string;
    /** a widget: lane or race */
    scope?: string;
    settings?: { id: string; label: string; type: string; default?: unknown; min?: number; max?: number; choices?: unknown[] }[];
  }
  /** a plugin as the display catalogue lists it (plugin:display-catalog in main.ts): its widgets, pages and tools */
  interface PluginDisplayEntry {
    id: string;
    name: string;
    state: string;
    display: { widgets: PluginDisplayView[]; pages: PluginDisplayView[]; tools: PluginDisplayView[] };
  }
  /** a page of the plugin pages that asks for displays and draws them (pluginpages.ts, given to PluginDisplayClient.setPage) */
  interface PluginDisplayPage {
    demand(): void;
    paint(): void;
  }
}
