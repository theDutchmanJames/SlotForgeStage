// The types of test set x2 (the screen and engine tests typed by hand in phase 8): what several of its tests build alike, the stand-ins for the
// page they run the renderer files against.

declare namespace SF {
  /** An element the screen tests hand the page: a box a test builds by hand ({ innerHTML, ... }), or a ScreenTestElement. */
  interface ScreenTestBox {
    innerHTML: string;
    [field: string]: any; // any: test fake (any other field is what the test or the page set on it, or a function that gives another stand-in)
  }
  /** A stand-in page element of the screen tests (mk() in tests/live.test.ts and its copies in the other screen tests): a Proxy that starts with
   * these fields, keeps what is set on it and gives another stand-in for anything else. */
  interface ScreenTestElement extends ScreenTestBox {
    style: Record<string, any>; // any: test fake (a CSS property, or setProperty)
    dataset: Record<string, string>;
    hidden: boolean;
    /** '' to begin with; the page sets a number on some */
    value: string | number;
    checked: boolean;
    /** (the mk() of tests/screens.test.ts does not start with it) */
    disabled?: boolean;
    /** mk() gives it add, remove and toggle that do nothing; a test that reads the classes sets its own, with the methods it reads */
    classList: { add?(...c: string[]): unknown; remove?(...c: string[]): unknown; toggle?(c: string, on?: boolean): unknown; contains?(c: string): boolean };
  }
  /** A call the announcer gives back from observe (renderer/announcer.ts): its name, the words it fills in, and the facts of the car. */
  interface ObservedCall {
    call: string;
    /** the words of the sentence: a name, a time as spoken, a count */
    vars: Record<string, string | number>;
    /** what the sentence's conditions are checked against (passed on to the sound unchanged) */
    facts?: Record<string, unknown>;
  }
  /** A listener the page gives the live share stand-in of the screen tests (api.onLive, onLiveStatic, onCommand): it is handed a message. */
  type ScreenTestListener = (m: unknown) => void;
  /** The listeners the page gave the live share stand-in of the screen tests, by kind (api.onLiveStatic, onLive, onCommand). */
  interface ScreenTestListeners {
    stat: ScreenTestListener[];
    dyn: ScreenTestListener[];
    cmd: ScreenTestListener[];
  }
}
