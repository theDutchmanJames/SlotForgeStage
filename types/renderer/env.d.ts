// What a renderer file can find besides the page (docs/typescript-plan.md, phase 1). Many renderer files also run in Node for the tests and end with
// `if (typeof module !== 'undefined') module.exports = api`, and some require() a sibling there: in the page both are missing, so they may be undefined.
declare var module: { exports: unknown } | undefined;
declare var require: ((id: string) => any) | undefined; // any: a sibling module required by its path (each caller names its type: typeof XLib)
// Node's Buffer, which a file reaches for only when the page has no TextEncoder or atob (the tests in Node): what those files call of it
declare var Buffer: { from(text: string, encoding: 'utf8' | 'base64'): Uint8Array & { toString(encoding: 'binary'): string } };
