// The main process requires some files of renderer/ (statistics, car stats, home stats, ...): they also run in the page and check `typeof window`.
// In the main process there is no window (docs/typescript-plan.md, phase 2).
declare var window: undefined;
// Some of those files measure the page in functions only the page calls (delta.ts fits its badge): the main process never runs them, but it reaches
// the files through what it requires, so their page names are known here, loosely.
declare var document: any; // any: the page's document, named only (the main process has no DOM types, and never runs the code that uses it)
declare function getComputedStyle(element: unknown): any; // any: the same: a page function, named only
