// What a test finds besides Node (docs/typescript-plan.md, phase 5): the page globals a renderer file sets on globalThis when the test requires it
// (root.RaceEngine = api, ...), read by name afterwards. `any`: the tests check their behaviour, the renderer project checks their types.
declare var RaceEngine: any; // any: sandbox value (the renderer's page global; its types live in the renderer project)
declare var Stats: any; // any: sandbox value (as above)
declare var Frame: any; // any: sandbox value (as above)
declare var Distance: any; // any: sandbox value (as above)
// Uint8Array.fromBase64 (newer than ES2023's types): the picture tests switch it off and on
interface Uint8ArrayConstructor {
  fromBase64?: any; // any: third-party typings (not in ES2023's lib yet; the tests only switch it off and on)
}
