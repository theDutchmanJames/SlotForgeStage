'use strict';
// A test's own folder goes when the test ends, also when it failed. What Windows still holds at that moment stays: that is no test failure.
//   const dir = tidy(fs.mkdtempSync(...));
const fs = require('node:fs');
const dirs: string[] = []; // (one exit listener for all of them: a test may make dozens)
process.on('exit', () => {
  for (const dir of dirs)
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    } catch {}
});
module.exports = function tidy(dir: string): string {
  dirs.push(dir);
  return dir;
};
export type {}; // (TypeScript: a module of its own)
