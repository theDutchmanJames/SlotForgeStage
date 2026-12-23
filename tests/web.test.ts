// The browser side of network access (renderer/webapi.js) against a real server on this computer.
const vm = require('vm'), fs = require('fs'), http = require('http'), path = require('path');
const { createServer } = require('../main/server.js');
/** A command the race gets from a Live Race page through the server: its type and the fields of that command. */
interface WebTestCommand {
  type: string;
  [field: string]: any; // any: wire data (each command's own fields, which the test reads by name: lane, minutes, tyre, ...)
}
/** A live message the browser gets (the race id and message number this test reads; s: a whole state, as the test wraps it). */
interface WebTestLive {
  raceId?: string;
  n?: number;
  s?: WebTestLive;
}
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const R = path.join(__dirname, '..');
const settings = { theme: 'forest', netPassword: 'pw', rules: 'Rules!' }, cmds: WebTestCommand[] = [], live = { stat: { raceId: 'r1' }, dyn: { raceId: 'r1', n: 0 } };
const srv = createServer({ root: path.join(R, 'renderer'), appRoot: R, schema: { tracks: {} }, getSettings: () => settings, list: (e: string) => [{ id: 1, e }], customFields: () => [], getLive: () => live, onCommand: (c: WebTestCommand) => cmds.push(c), failDelay: 5 });

(async () => {
  const port = await srv.listen(0, '127.0.0.1'), origin = `http://127.0.0.1:${port}`;
  const mem = () => { const m = new Map(); return { getItem: (k: string) => (m.has(k) ? m.get(k) : null), setItem: (k: string, v: string) => m.set(k, String(v)), removeItem: (k: string) => m.delete(k) }; };
  class EventSource { declare req: import('node:http').ClientRequest; declare h: Record<string, (e: { data: string }) => void>; // just enough of the browser's EventSource
    constructor(url: string) { this.h = {}; this.req = http.get(origin + url, (res: import('node:http').IncomingMessage) => { let buf = ''; res.on('data', (c: Buffer) => { buf += c; let i; while ((i = buf.indexOf('\n\n')) >= 0) { const blk = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (.*)/.exec(blk), d = /data: (.*)/.exec(blk); if (ev && d && this.h[ev[1]]) this.h[ev[1]]({ data: d[1] }); } }); }); }
    addEventListener(n: string, f: (e: { data: string }) => void) { this.h[n] = f; } close() { this.req.destroy(); }
  }
  const win: import('node:vm').Context = { location: { hash: '' } }, sandbox = { fetch: (u: string, o: RequestInit) => fetch(origin + u, o), EventSource, sessionStorage: mem(), localStorage: mem(), document: { fullscreenElement: null }, console };
  Object.assign(win, sandbox); win.window = win; vm.createContext(win);
  vm.runInContext(fs.readFileSync(R + '/renderer/webapi.js', 'utf8'), win, { filename: 'webapi.js' });
  const api = win.api;
  ok('a browser gets the api and opens on the Live Race pages', !!api && api.web === true && win.location.hash === '#live');
  const app = { api: { x: 1 } }; const w2: import('node:vm').Context = { api: app.api, location: { hash: '' } }; w2.window = w2; vm.createContext(w2); vm.runInContext(fs.readFileSync(R + '/renderer/webapi.js', 'utf8'), w2);
  ok('in the app itself it does nothing', w2.api === app.api && w2.location.hash === '');
  const s = await api.getSettings(); ok('settings come from the app without the password', s.theme === 'forest' && s.rules === 'Rules!' && !('netPassword' in s));
  const s2 = await api.setSettings({ liveBoard: { design: 'R1' }, theme: 'light' });
  ok('a choice made on this device stays on this device', s2.liveBoard.design === 'R1' && s2.theme === 'light' && settings.theme === 'forest' && !('liveBoard' in settings) && (await api.getSettings()).liveBoard.design === 'R1');
  ok('the database can be read', (await api.list('drivers'))[0].e === 'drivers' && (await api.schema()).tracks !== undefined);
  let failed = false; try { await api.add('drivers', {}); } catch { failed = true; } ok('...but not written', failed);
  { const refused = []; for (const f of ['addCustomField', 'removeCustomField', 'setCustomFieldGroup']) { try { await api[f]('slotcars', 'x', 'basics'); refused.push(false); } catch { refused.push(true); } } ok('...and the extra fields (adding, deleting, moving to another group) cannot be changed from a browser either', refused.every(x => x)); }
  const g = await api.liveGet(); ok('the running race is fetched', g.stat.raceId === 'r1' && g.dyn.n === 0);
  const seen: WebTestLive[] = []; const off = api.onLive((d: WebTestLive) => seen.push(d)); const offS = api.onLiveStatic((d: WebTestLive) => seen.push({ s: d }));
  await new Promise(r => setTimeout(r, 100)); srv.broadcast('static', { raceId: 'r2' }); srv.broadcast('push', { raceId: 'r2', n: 5 }); await new Promise(r => setTimeout(r, 150));
  ok('live messages arrive in the browser', seen.some(x => x.s && x.s.raceId === 'r2') && seen.some(x => x.n === 5));
  off(); offS();
  ok('the Race Director asks for a login first', api.directorAuthed() === false && (await api.directorInfo()).passwordSet === true);
  await api.liveCommand({ type: 'drag', op: 'call' }); ok('commands are refused before logging in', cmds.length === 0);
  let code = ''; try { await api.directorLogin('wrong'); } catch (e: unknown) { code = (e as Error & { code: string }).code; } ok('a wrong password is refused', code === 'wrong' && !api.directorAuthed());
  await api.directorLogin('pw'); ok('the right password logs in', api.directorAuthed() === true);
  await api.liveCommand({ type: 'drag', op: 'call' }); await api.liveCommand({ type: 'drag', op: 'foul', lane: 'L', foul: 'deslot' }); await new Promise(r => setTimeout(r, 50));
  ok('commands reach the race', cmds.length === 2 && cmds[0].op === 'call' && cmds[1].lane === 'L' && cmds[1].foul === 'deslot');
  { // the commands of lap racing, and drag commands that are not right, never reach the race
    const before = cmds.length;
    for (const c of [{ type: 'start' }, { type: 'pause' }, { type: 'stop' }, { type: 'penalty', lane: 0, n: 1 }, { type: 'pad', group: 'time', lane: 1, amount: 10 }, { type: 'review', op: 'finalize' }, { type: 'system', key: 'fuel', enabled: false }, { type: 'drag' }, { type: 'drag', op: 'explode' }, { type: 'drag', op: 'foul', lane: 2, foul: 'deslot' }]) {
      try { await api.liveCommand(c); } catch { /* refused */ }
      await new Promise(r => setTimeout(r, 15));
    }
    ok('the commands of lap racing and wrong drag commands are refused by the server and never reach the race', cmds.length === before);
  }
  settings.netPassword = 'new'; await api.liveCommand({ type: 'drag', op: 'next' });
  ok('after the password changes the login is gone', cmds.length === 2 && api.directorAuthed() === false);
  await srv.close();
  console.log(fails ? fails + ' WEB TESTS FAILED' : 'ALL WEB TESTS PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
