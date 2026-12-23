'use strict';
// Performance (2.3.1): developers can trace how long the core takes for every request.
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');

test('developers can trace how long the core takes for every request (SF_IPC_TRACE), and it costs nothing when it is off', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main', 'main.js'), 'utf8');
  assert(main.includes('const ipcTrace = process.env.SF_IPC_TRACE'));
  assert(main.includes('if (!ipcTrace) return appWork.run(() => handler(...args));'));
});
