'use strict';
// (2.4.0, speed) The checks of a new backup copy, in a thread of their own: see snapshotAside in sqlite-bulk.js.
const { parentPort, workerData } = require('node:worker_threads');
const Bulk = /** @type {any} */ (require('./sqlite-bulk')); // (checkJs: the module's own types are any)
try {
  const counts = Bulk.verify(workerData.file);
  /** @type {any} */ (parentPort).postMessage({ counts, sha256: Bulk.digest(workerData.file) });
} catch (/** @type {any} */ e) {
  /** @type {any} */ (parentPort).postMessage({ error: { message: e.message, code: e.code } });
}
