// The types of test set x3 (phase 8 of docs/typescript-plan.md): what several of its tests read from the app's modules, which they require
// untyped. Only the parts the tests read are here; the renderer's own types (types/renderer) are not visible to the tools project.

declare namespace SF {
  /** A call of the announcer's own list (renderer/announcer.ts CALLS), as the tests read it: every call of that list has its label, words and values. */
  interface AnnouncerTestCall extends AnnouncerCall {
    label: string;
    lines: string[];
    vars: string[];
  }
  /** What the race window shares with other windows through the live share stand-in of the screen tests (sent): the static part S and the
   * merged state D, as far as a test reads them, the number of messages, the last one, all of them (M: as a test reads them), and the gaps the merge found. */
  interface ScreenTestSent<S = unknown, D = unknown, M = unknown> {
    stat: S;
    dyn: D;
    n: number;
    last: unknown;
    log: M[];
    gaps: number;
  }
}
