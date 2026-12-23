// UI review fixes: unsaved editor drafts on window close, and a hardened PDF export window.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const R = path.join(__dirname, '..'), read = (f: string) => fs.readFileSync(path.join(R, f), 'utf8');
/** The close handler that closeGuard (main.js) puts on the window. */
type UiTestCloseHandler = (event: { preventDefault(): void }) => void;
let groups = 0; const group = (_name: string, fn: () => unknown) => { fn(); groups++; };




group('PDF reports escape single quotes and need no script', () => {
  const Report = require('../renderer/report.js');
  const html = Report.qrHtml({ title: "O'Brien <x> \"q\"", url: "http://h/?a='b'", svg: '' });
  assert.ok(!html.includes("O'Brien") && html.includes('O&#39;Brien'), 'a single quote is escaped');
  assert.ok(!/<script/i.test(html), 'the report has no script (the PDF window runs none)');
});

group('PDF export window: no JavaScript, guarded, may load only its own file', () => {
  const main = read('main/main.js'), block = main.slice(main.indexOf("ipcMain.handle('pdf:export'"), main.indexOf('const bulkAccess'));
  assert.match(block, /javascript: false/); assert.match(block, /sandbox: true/); assert.match(block, /nodeIntegration: false/);
  assert.match(block, /guardWindow\(printWin\)/); assert.match(block, /onBeforeRequest\(pdfRequest\)/);
  assert.match(block, /pdfFiles\.delete/);
  const src = main.slice(main.indexOf('const pdfFiles'), main.indexOf('// Before the main window closes'));
  const { pdfFiles, pdfRequest } = new Function('path', 'require', src + ';return {pdfFiles,pdfRequest};')(path, require);
  const tmp = path.join(require('node:os').tmpdir(), 'slotforge-stage-1.html'); pdfFiles.add(path.resolve(tmp).toLowerCase());
  const allowed = (url: string) => { let c; pdfRequest({ url }, (r: { cancel: boolean }) => { c = r.cancel; }); return !c; };
  assert.ok(allowed(require('node:url').pathToFileURL(tmp).href), 'its own file loads');
  assert.ok(allowed('data:image/png;base64,AAAA'), 'inline data loads');
  assert.ok(!allowed(require('node:url').pathToFileURL(path.join(R, 'main', 'main.js')).href), 'another file does not');
  assert.ok(!allowed('https://example.com/x.png') && !allowed('http://127.0.0.1:8080/'), 'the network does not');
});

group('Window close asks about unsaved editor drafts (static wiring and the guard itself)', () => {
  const main = read('main/main.js'), pre = read('main/preload.js'), app = read('renderer/app.js'), ed = read('renderer/editor.js');
  assert.match(main, /closeGuard\(win\);/); assert.ok(!require('./source.cjs').has(main, "win.on('close',event=>{if(!shutdown.ready){event.preventDefault();app.quit();}});"), 'the old close handler is replaced');
  assert.match(main, /'Quit without saving', 'Cancel'/); assert.match(main, /setTimeout\(\(\) => done\(\[\]\), 2000\)/);
  assert.match(pre, /onUnsavedQuery:/); assert.match(pre, /ipcRenderer\.send\('app:unsaved-reply', token, list\)/);
  assert.match(app, /api\.onUnsavedQuery\(/);
  for (const n of ['state.editing', 'audEd', 'imgEd', 'wbEd']) assert.ok(ed.slice(ed.indexOf('function unsavedDrafts'), ed.indexOf('function editorLeave')).includes(n), 'unsavedDrafts checks ' + n);
  // the renderer side: which drafts are dirty
  const ctx = vm.createContext({ state: { editing: { dirty: true } }, audEd: { dirty: true }, imgEd: null, wbEd: { dirty: false } });
  vm.runInContext(ed.slice(ed.indexOf('function unsavedDrafts'), ed.indexOf('function editorLeave')), ctx);
  assert.equal(vm.runInContext('JSON.stringify(unsavedDrafts())', ctx), JSON.stringify(['Layout editor', 'Audio set']));
  vm.runInContext('state.editing=null;audEd=null', ctx); assert.equal(vm.runInContext('unsavedDrafts().length', ctx), 0);
});

(async () => {
  // the main-process guard with stand-ins: clean quits at once, dirty asks, Cancel keeps the app, a page that does not answer lets it quit after 2 s, a quit on its way is not asked about
  const main = read('main/main.js'), src = main.slice(main.indexOf('let unsavedSeq'), main.indexOf('async function createWindow'));
  const make = ({ answer, response = 0, quitWaiting = false }: { answer: string[] | null; response?: number; quitWaiting?: boolean }) => {
    const ipc = new Map(), log = { quits: 0, dialogs: 0 }, handlers: Record<string, UiTestCloseHandler> = {};
    const ipcMain = { on: (c: string, f: unknown) => ipc.set(c, f), removeListener: (c: string) => ipc.delete(c) };
    const wc = { isCrashed: () => false, isLoading: () => false, send: (_c: string, token: unknown) => { if (answer) setTimeout(() => ipc.get('app:unsaved-reply')?.({ sender: wc }, token, answer), 5); } };
    const win = { isDestroyed: () => false, webContents: wc, on: (n: string, f: UiTestCloseHandler) => { handlers[n] = f; } };
    const dialog = { showMessageBox: async () => { log.dialogs++; return { response }; } };
    const app = { quit: () => { log.quits++; } };
    const { closeGuard } = new Function('ipcMain', 'dialog', 'app', 'shutdown', 'quitWaiting', 'startupClosing', src + ';return {closeGuard};')(ipcMain, dialog, app, { ready: false }, quitWaiting, false);
    closeGuard(win); let prevented = false; handlers.close({ preventDefault: () => { prevented = true; } });
    return { log, prevented };
  };
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  let t = make({ answer: [] }); await wait(30); assert.ok(t.prevented && t.log.quits === 1 && t.log.dialogs === 0, 'nothing unsaved: quits without asking');
  t = make({ answer: ['Layout editor'], response: 0 }); await wait(30); assert.ok(t.log.dialogs === 1 && t.log.quits === 1, 'unsaved + Quit without saving: quits');
  t = make({ answer: ['Layout editor'], response: 1 }); await wait(30); assert.ok(t.log.dialogs === 1 && t.log.quits === 0, 'unsaved + Cancel: stays open');
  t = make({ answer: ['Widget'], quitWaiting: true }); await wait(30); assert.ok(t.log.dialogs === 0 && t.log.quits === 1, 'a quit already on its way is not asked about');
  const start = Date.now(); t = make({ answer: null }); await wait(2100); assert.ok(t.log.quits === 1 && t.log.dialogs === 0 && Date.now() - start >= 2000, 'a page that does not answer does not block quitting');
  groups++;
  console.log(`PASS ${groups} UI review fix groups: unsaved drafts on close, PDF export hardening`);
})().catch(e => { console.error(e); process.exit(1); });
