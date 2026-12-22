'use strict';
// A fault found by running a real keyboard race: the race page went blank after the director finalized or deleted the results.
const assert=require('node:assert/strict');

// 3. Finalize and "Delete all data" return to the race page instead of leaving both pages hidden.
const race_js=require('./source.cjs').flat(require('./source.cjs').code('renderer/race.js')); // (without spaces, see source.cjs)
const close=/functioncloseReview\(\)\{([^}]*)\}/.exec(race_js);
assert(close,'closeReview exists');
for(const part of ["ui('finishreview').hidden=true","ui('raceactive').hidden=false","live.reviewShown=false"])assert(close![1].includes(part),part);
assert(/functionfinalize\(\)\{if\(live\.phase!=='review'\)return;closeReview\(\);/.test(race_js),'finalize shows the race page again');
assert(/asyncfunctiondiscardAll\(\)\{if\(live\.phase!=='review'\)return;closeReview\(\);/.test(race_js),'delete all data shows the race page again');
assert(!/live\.reviewShown=false;(?!live\.rvHtml)/.test(race_js.replace(close![0],'')),'no other place resets only the flag');
console.log('RACING REVIEW FIXES PASSED: finalize/delete show the race page');
