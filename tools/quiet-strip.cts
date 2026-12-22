'use strict';
// Node calls module.stripTypeScriptTypes experimental and says so on stderr the first time it runs. The build, the tests and ESLint use it on purpose
// (docs/typescript-plan.md), so that one warning is not shown; every other warning is.
const emit: any = process.emitWarning; // any: called with the arguments emitWarning was given (its overloads take no spread)
if (!emit.__sfQuietStrip) {
  const quiet = function (warning: any, ...rest: unknown[]) {
    // any: forwarded unchanged (a string or an Error, read as either)
    const text = String((warning && warning.message) || warning);
    if (/stripTypeScriptTypes is an experimental feature/.test(text)) return;
    return emit.call(process, warning, ...rest);
  };
  quiet.__sfQuietStrip = true;
  process.emitWarning = quiet;
}
module.exports = require('node:module').stripTypeScriptTypes;
