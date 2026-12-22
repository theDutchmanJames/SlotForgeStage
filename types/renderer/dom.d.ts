// How the screens find their elements (docs/typescript-plan.md, phase 4): by a selector or an id, then they read .value, .dataset, .checked, .open,
// ... of an input, a dialog or a <details> they know it is. Every lookup gives `any` here (these overloads come first, a tag name too), so a screen
// needs no cast at every element. Phase 6 may narrow these, a screen at a time.
interface ParentNode {
  querySelector(selectors: string): any; // any: an element of the kind the screen knows it is (an input, a dialog, a <details>), read without a cast
  querySelectorAll(selectors: string): NodeListOf<any>; // any: elements of the kind the screen knows they are
}
interface Document {
  getElementById(elementId: string): any; // any: an element of the kind the screen knows it is
}
interface Element {
  closest(selectors: string): any; // any: an element of the kind the screen knows it is
}
// What the page hangs on window by name: the editor's buttons (editor.ts) and two modules that set their global as window.X
interface Window {
  /** (set when the layout editor is drawn) adds a widget of a kind, or a saved one of the Widget Builder; saves; undoes and redoes a step (false: nothing to undo) */
  editorAdd?: (type: string, preset?: string) => void;
  editorAddCustom?: (id: string) => void;
  editorSave?: () => Promise<unknown>;
  editorUndo?: () => boolean;
  editorRedo?: () => boolean;
  /** (set by trackbuilder/geometry.ts and plugindisplayclient.ts; read back only through the wrappers' root, by name) */
  Geometry?: unknown;
  PluginDisplayClient?: unknown;
}
// Web Serial and WebHID: Chromium has them, the DOM types do not yet
interface Navigator {
  serial?: any; // any: third-party typings (Web Serial is not in the DOM types; its ports go on to the hardware connections)
  hid?: any; // any: third-party typings (WebHID is not in the DOM types)
}
