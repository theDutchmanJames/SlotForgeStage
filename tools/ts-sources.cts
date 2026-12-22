'use strict';
// The tests run on the sources (docs/typescript-plan.md). A file that became TypeScript is x.ts, while the code and the tests still name x.js (the name it
// has in app/, where the app runs). Loaded first in every test process (tools/run-tests.cts: node --require), this makes a missing x.js in the project
// mean its x.ts: require() loads the .ts (Node strips the types itself), and reading the file gives the JavaScript it was written as (tools/untyped.cts: the type
// text taken out; the lines and the code stay as they were, the columns move), so a test that reads a renderer file and runs it, or checks a line of it,
// works as before.
// Only for files of the project, never node_modules/, app/ or dist/; a file that exists is never touched.
const fs = require('node:fs'),
  path = require('node:path'),
  Module = require('node:module'),
  url = require('node:url');

const root = path.join(__dirname, '..');
// (on Windows and macOS a path in other capitals is the same file)
const fold = (p: string) => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p);
// the projects whose sources the tests run on: this one, and Paddock (some tests load its src/, found as they find it: PADDOCK_SOURCE, or beside this
// project). Paddock becomes TypeScript too: its x.cjs may be x.cts.
const ROOTS = [
  root,
  process.env.PADDOCK_SOURCE,
  process.env.SLOTFORGE_PADDOCK_SOURCE,
  path.resolve(root, '..', '..', 'SlotForge Slotcar Database'),
  path.resolve(root, '..', 'Paddock')
]
  .filter(Boolean)
  .map(r => path.resolve(r));
const INSIDE = ROOTS.map(r => fold(r + path.sep)),
  OUTSIDE = ROOTS.flatMap(r => ['node_modules', 'app', 'dist'].map(d => fold(path.join(r, d) + path.sep)));
const twinOf = (file: unknown) => {
  if (Buffer.isBuffer(file)) file = file.toString();
  if (typeof file !== 'string' && !(file instanceof URL)) return null;
  let abs;
  try {
    abs = path.resolve(file instanceof URL || file.startsWith('file:') ? url.fileURLToPath(file) : file);
  } catch {
    return null;
  }
  const f = fold(abs);
  if (!INSIDE.some(r => f.startsWith(r)) || OUTSIDE.some(o => f.startsWith(o))) return null;
  const m = /\.(c|m)?js$/.exec(abs);
  if (!m) return null;
  const ts = abs.slice(0, -m[0].length) + '.' + (m[1] || '') + 'ts';
  return realExists(abs) || !realExists(ts) ? null : ts;
};
const realExists = fs.existsSync.bind(fs),
  realRead = fs.readFileSync.bind(fs);
const stripped = new Map<string, string>();
const textOf = (ts: string) => {
  const st = fs.statSync(ts),
    key = ts + ':' + st.mtimeMs + ':' + st.size;
  // (as the JavaScript it was written as: the types taken out, tools/untyped.cts; a test that reads the code's text sees that text)
  if (!stripped.has(key)) stripped.set(key, require('./untyped.cts')(realRead(ts, 'utf8')));
  return stripped.get(key)!;
};

fs.existsSync = function (file: unknown) {
  return realExists(file) || !!twinOf(file);
};
fs.readFileSync = function (file: unknown, options?: BufferEncoding | { encoding?: BufferEncoding | null; flag?: string } | null) {
  const ts = twinOf(file);
  if (!ts) return realRead(file, options);
  const text = textOf(ts),
    enc = typeof options === 'string' ? options : options && options.encoding;
  return enc ? text : Buffer.from(text, 'utf8');
};
// (server.js serves the page's scripts to phones and the second screen with fs.promises.readFile: on the sources, renderer/engine.js is engine.ts)
const realReadAsync = fs.promises.readFile.bind(fs.promises);
fs.promises.readFile = async function (
  file: unknown,
  options?: BufferEncoding | { encoding?: BufferEncoding | null; flag?: string } | null
) {
  const ts = twinOf(file);
  if (!ts) return realReadAsync(file, options);
  const text = textOf(ts),
    enc = typeof options === 'string' ? options : options && options.encoding;
  return enc ? text : Buffer.from(text, 'utf8');
};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request: string, parent: NodeJS.Module | null | undefined, ...rest: unknown[]) {
  try {
    return resolve.call(this, request, parent, ...rest);
  } catch (e: unknown) {
    // (a relative name, or a whole path as some tests give it: require(path.join(root, 'renderer', 'damage.js')))
    if ((e as NodeJS.ErrnoException).code !== 'MODULE_NOT_FOUND' || !(/^\.\.?[\\/]/.test(request) || path.isAbsolute(request))) throw e;
    const base = parent && parent.filename ? path.dirname(parent.filename) : process.cwd(),
      abs = path.resolve(base, request),
      // ./x.js is x.ts; ./x (no extension, as require('./renderer/carstats') has it) is x.ts when there is no x.js
      ts = /\.(c|m)?js$/.test(request) ? twinOf(abs) : !path.extname(request) ? twinOf(abs + '.js') : null;
    if (!ts) throw e;
    return ts;
  }
};
// In Electron's main process (the QA scripts run the app on its sources, tools/node-ts.cts --electron): the page loads <script src="speed.js">, which
// became speed.ts. Every file: request of the default session goes through here; a missing x.js of the project that has an x.ts gets the .ts as the
// JavaScript it was written as (tools/untyped.cts), anything else is loaded as Electron would.
// (Electron's own module is there only once the main script runs: the handler is set up the first time the script requires 'electron', before
// its own app.whenReady(), so it is in place before a window loads its page)
if (process.versions.electron && process.type === 'browser') {
  const load = Module._load;
  let done = false;
  Module._load = function (request: string, ...rest: unknown[]) {
    const value = load.call(this, request, ...rest);
    if (!done && request === 'electron' && value && value.app && value.protocol) {
      done = true;
      const { app, protocol, net } = value;
      app.whenReady().then(() =>
        protocol.handle('file', (request: Request) => {
          let file = null;
          try {
            file = url.fileURLToPath(request.url.split(/[?#]/)[0]);
          } catch {
            file = null;
          }
          const ts = file && twinOf(file);
          if (ts) return new Response(textOf(ts), { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
          return net.fetch(request, { bypassCustomProtocolHandlers: true });
        })
      );
    }
    return value;
  };
}
module.exports = { twinOf };
