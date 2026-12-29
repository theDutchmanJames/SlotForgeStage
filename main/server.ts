// Network access: a small web server so tablets and phones on the same wifi can follow the race in a browser.
// They get the same Live Race pages as the second screen (read only). Only the Race Director page needs the password.
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.json': 'application/json',
  '.ico': 'image/x-icon'
};
// what other devices may read from the database: no settings (they hold the password), nothing is ever written
const READABLE = ['drivers', 'teams', 'slotcars', 'tracks', 'racesetups', 'layouts', 'sessions', 'laps', 'raceclasses'];
// The commands of the Race Director page of a drag race (renderer/dragscreen.ts refuse() checks after this that they still fit the race): the
// operation, and only the fields that belong to it, each of the right kind. A dial-in is a whole number of microseconds, 0.05 to 60 s, or null (none).
const DRAG_FOULS = ['redLight', 'breakout', 'deslot', 'noShow', 'dq', ''];
const LANE_ID = (v: unknown) => v === 'L' || v === 'R',
  RUN_ID = (v: unknown) => v === undefined || (typeof v === 'string' && /^[\w:.-]{0,80}$/.test(v)),
  ENTRY_ID = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 200,
  DIAL_US = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 50000 && v <= 60000000;
const DRAG_OPS: Record<string, Record<string, (v: unknown) => boolean>> = {
  call: {},
  next: {},
  swap: {},
  rainskip: {},
  resume: {},
  undo: {},
  arm: { run: RUN_ID },
  abort: { run: RUN_ID },
  accept: { run: RUN_ID },
  rerun: { run: RUN_ID },
  foul: { run: RUN_ID, lane: LANE_ID, foul: v => typeof v === 'string' && DRAG_FOULS.includes(v) },
  bye: { run: RUN_ID, lane: LANE_ID },
  repair: { run: RUN_ID, lane: LANE_ID },
  dial: { entryId: ENTRY_ID, us: v => v === null || DIAL_US(v) }
};
// what a racer's phone may send without a login: its own dial-in, nothing else. The race window takes it only while the event lets racers send
// theirs and the pair is not called (dragscreen.ts refuseDial); the same is checked here on the live race, so a phone gets a clear answer at once.
function cleanDial(c: any) {
  // any: wire data
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  if (!ENTRY_ID(c.entryId) || !DIAL_US(c.us)) return null;
  if (typeof c.raceId !== 'string' || !/^[0-9a-z]{1,40}$/.test(c.raceId)) return null;
  if (typeof c.cid !== 'string' || !/^[0-9a-z]{4,24}$/.test(c.cid)) return null;
  return { type: 'dial', entryId: c.entryId, us: c.us, raceId: c.raceId, cid: c.cid };
}
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const KEY = (k: unknown) =>
  typeof k === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(k) && !['__proto__', 'constructor', 'prototype'].includes(k);
// (follow-up audit) more that a phone never needs: hardware and plugin set-up
const PRIVATE_KEYS = [
  'hwDiagnostics',
  'pluginTiming',
  'assignments',
  'hwIgnored',
  'tmDevice',
  'tmDragDevice',
  'stageDevice',
  'lampDevice',
  'abDevice',
  'mgDevice'
];
const PRIVATE_SETTING = /^(net[A-Z]\w*|autoBackup\w*)$|(password|token|secret|folder|path)$/i;
// a clean copy of a command that may go to the race, or null
function cleanCommand(c: any) {
  // any: wire data (a Race Director command, checked here)
  if (!c || typeof c !== 'object' || Array.isArray(c) || c.type !== 'drag') return null;
  if (!KEY(c.op) || !own(DRAG_OPS, c.op)) return null;
  const out: Record<string, unknown> = { type: c.type, op: c.op };
  // (audit 2026-11) the race the phone saw: the race window does nothing with a command meant for an earlier heat
  if (typeof c.raceId === 'string' && /^[0-9a-z]{1,40}$/.test(c.raceId)) out.raceId = c.raceId;
  if (typeof c.cid === 'string' && /^[0-9a-z]{4,24}$/.test(c.cid)) out.cid = c.cid; // (2.5.2: the phone's id of the command, for its answer)
  for (const f of Object.keys(DRAG_OPS[c.op])) {
    const v = own(c, f) ? c[f] : undefined;
    if (!DRAG_OPS[c.op][f](v)) return null;
    if (v !== undefined) out[f] = v;
  }
  return out;
}

// o: { root (the renderer folder), appRoot (holds node_modules), schema, getSettings(), list(entity), customFields(entity), getLive() -> {stat, dyn}, onCommand(cmd) }
// The live pages are for this computer and the local network. A browser must reach them by an IP address, localhost or a local name
// (this computer's own name, alone or with a home-network suffix: .local, .lan, .home.arpa, .home, .internal, .localdomain or a FRITZ!Box router's .fritz.box); any other name could be a public web address pointing here, and is refused (DNS rebinding).
function localHost(host?: string | null) {
  const net = require('net');
  let h = String(host || '')
    .trim()
    .toLowerCase();
  if (!h) return true; // (an old client that sends no Host)
  const v6 = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(h);
  if (v6) return net.isIPv6(v6[1]);
  if (net.isIPv6(h)) return true; // (an IPv6 address without a port)
  h = h.replace(/:\d{1,5}$/, '').replace(/\.$/, '');
  if (net.isIPv4(h) || h === 'localhost') return true;
  const full = String(require('os').hostname() || '')
      .toLowerCase()
      .replace(/\.$/, ''),
    me = full.split('.')[0];
  return (
    !!me &&
    (h === me || h === full || ['.local', '.lan', '.home.arpa', '.home', '.internal', '.localdomain', '.fritz.box'].some(s => h === me + s))
  );
}
// A POST must say it is JSON (a page on another site cannot send that without asking first), and a browser that names the page it comes from must come from this one.
const jsonPost = (req: import('node:http').IncomingMessage) =>
  /^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] || ''));
const sameOrigin = (req: import('node:http').IncomingMessage) => {
  const o = req.headers.origin;
  if (o === undefined) return true;
  try {
    return new URL(o).host === String(req.headers.host || '').toLowerCase();
  } catch {
    return false;
  }
};
const loopback = (a: string | undefined) => /^(127\.|::1$|::ffff:127\.)/.test(String(a || ''));
// what other devices see of a record: a driver's date of birth stays on this computer
function publicList(entity: string, rows: unknown) {
  if (entity !== 'drivers' || !Array.isArray(rows)) return rows;
  return rows.map(r => {
    if (!r || typeof r !== 'object' || !('dateOfBirth' in r)) return r;
    const { dateOfBirth, ...rest } = r;
    return rest;
  });
}
function createServer(o: SF.NetServerOptions) {
  const work = new (require('./work-gate').WorkGate)(),
    requests = new Set<import('node:http').IncomingMessage>();
  let closing;
  const clients = new Set<import('node:http').ServerResponse & { addr?: string; lagSince?: number }>(),
    tokens = o.tokens || new Map<string, SF.RaceDirectorLogin>(); // (audit 2026-11: main.js keeps the map, so changing the port or another network setting does not log the phones out) // token -> { pw: the password it was given for (a changed password logs everyone out), at: when }
  const TOKEN_MS = o.tokenMs ?? 12 * 3600e3,
    MAX_TOKENS = 32;
  // Pairing a phone by QR code (2.3.0): a one-time code, valid for a few minutes, that logs one device in as the password would. It is made on this
  // computer only (App Settings), is tied to the password of that moment, and a wrong code counts as a wrong password.
  const pairs = new Map<string, { pw: string; at: number }>(), // code -> { pw, at }
    PAIR_MS = o.pairMs ?? 10 * 60e3,
    MAX_PAIRS = 8;
  const issueToken = (pw: string) => {
    const token = crypto.randomBytes(24).toString('hex');
    tokens.set(token, { pw, at: Date.now() });
    for (const [t, e] of tokens) if (tokens.size > MAX_TOKENS || Date.now() - e.at > TOKEN_MS) tokens.delete(t); // (the oldest go first)
    return token;
  };
  const tokenOk = (t: string | null | undefined, pw: string) => {
    const e = typeof t === 'string' && tokens.get(t);
    if (!e) return false;
    if (Date.now() - e.at > TOKEN_MS) {
      tokens.delete(t);
      return false;
    }
    if (e.pw !== pw) {
      tokens.delete(t); // (follow-up audit: a login of an old password is gone for good, also when that password is set again)
      return false;
    }
    e.at = Date.now();
    tokens.delete(t); // (and the one in use moves to the back: a full list lets go of the logins nobody uses)
    tokens.set(t, e); // (audit 2026-11: the login lasts 12 h after its last use, not after logging in, so it does not run out during an evening)
    return true;
  };
  // Guessing the password: one try at a time (each wrong one waits failDelay), and after a few wrong ones from a device, or many from all devices together,
  // nothing is tried for a while that doubles with every further wrong one (up to lockMaxMs). A right password resets it; a quiet hour forgets it.
  const AUTH = { chain: Promise.resolve(), waiting: 0, all: { n: 0, until: 0, last: 0 }, by: new Map<string, SF.PasswordTries>() },
    LOCK_MS = o.lockMs ?? 2000,
    LOCK_MAX = o.lockMaxMs ?? 15 * 60e3,
    FORGET_MS = 3600e3;
  const lockOf = (r: SF.PasswordTries, after: number) => {
    r.n++;
    r.last = Date.now();
    if (r.n >= after) r.until = r.last + Math.min(LOCK_MAX, LOCK_MS * 2 ** Math.min(30, r.n - after));
  };
  const recOf = (addr: string) => {
    let r: SF.PasswordTries | null | undefined = AUTH.by.get(addr);
    if (r && Date.now() - r.last > FORGET_MS) r = null;
    if (!r) {
      r = { n: 0, until: 0, last: 0 };
      AUTH.by.delete(addr);
      if (AUTH.by.size >= 1000) AUTH.by.delete(AUTH.by.keys().next().value!);
      AUTH.by.set(addr, r);
    }
    return r;
  };
  // (2.4.0) the lock for all devices does not shut out this computer or a device that already logged in: twenty wrong guesses from
  // somewhere on the wifi must not keep the Race Director out for the whole race (each device still has its own lock)
  const trusted = new Set<string>(),
    trust = (addr: string) => {
      trusted.delete(addr);
      if (trusted.size >= 64) trusted.delete(trusted.values().next().value!);
      trusted.add(addr);
    },
    allUntil = (addr: string) => (loopback(addr) || trusted.has(addr) ? 0 : AUTH.all.until);
  const dials = new Map<string, number[]>(); // the moments a device sent a dial-in
  const MAX_PER_ADDR = o.maxPerAddress ?? 8;
  // Every list holds a whole table with its pictures. Its text is made once and kept for a moment, so many phones (or one that keeps asking) cost the
  // app one reading; changed() lets go of it when the records change.
  const LIST_MS = 1500,
    lists = new Map<string, Promise<Buffer>>();
  const listBody = (entity: string) => {
    const kept = lists.get(entity);
    if (kept) return kept;
    const made = (async () => Buffer.from(JSON.stringify(publicList(entity, await o.list(entity))) ?? 'null'))();
    const drop = () => {
      if (lists.get(entity) === made) lists.delete(entity);
    };
    lists.set(entity, made);
    made.then(() => setTimeout(drop, LIST_MS).unref(), drop);
    return made;
  };
  // (a page asks for a handful of lists at once, so this is far above what a phone needs)
  const LIST_MAX = 120,
    LIST_WINDOW = 10e3,
    asked = new Map<string, { from: number; n: number }>();
  const tooMany = (addr: string) => {
    if (loopback(addr) && !o.limitLoopback) return false;
    const now = Date.now();
    let r = asked.get(addr);
    if (!r || now - r.from >= LIST_WINDOW || now < r.from) {
      r = { from: now, n: 0 };
      asked.delete(addr);
      asked.set(addr, r);
      if (asked.size > 500) asked.delete(asked.keys().next().value!);
    }
    return ++r.n > LIST_MAX;
  };
  const send = (res: import('node:http').ServerResponse, code: number, body: unknown, type = 'application/json') => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const password = () => String((o.getSettings() || {}).netPassword || '');
  const body = (req: import('node:http').IncomingMessage) =>
    new Promise((resolve, reject) => {
      let n = 0;
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => {
        n += c.length;
        if (n > 1e6) {
          reject(new Error('too big'));
          req.destroy();
        } else parts.push(c);
      });
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(parts).toString() || '{}'));
        } catch (e) {
          reject(e);
        }
      });
      req.on('error', reject);
      req.on('aborted', () => reject(Error('Request interrupted.')));
    });
  // A browser that stops reading the live updates must not make Timing keep them all in memory: once more than MAX_BACKLOG waits for it for longer than
  // maxLagMs it is dropped (its browser reconnects by itself and fetches the whole state again). A big picture snapshot that is still on its way is not a stall.
  // A comment line every 25 s finds the connections of phones that went away, so they do not fill the places.
  const MAX_CLIENTS = 64,
    MAX_BACKLOG = 16 * 1024 * 1024,
    maxLagMs = o.maxLagMs ?? 30000;
  const deliver = (c: import('node:http').ServerResponse & { addr?: string; lagSince?: number }, msg: string) => {
    try {
      if (c.writableLength > MAX_BACKLOG) {
        c.lagSince = c.lagSince || Date.now();
        if (Date.now() - c.lagSince > maxLagMs) {
          clients.delete(c);
          c.destroy();
          return;
        }
      } else c.lagSince = 0;
      c.write(msg);
    } catch {
      clients.delete(c);
    }
  };
  const ping = setInterval(() => clients.forEach(c => deliver(c, ': ping\n\n')), o.pingMs ?? 25000);
  if (ping.unref) ping.unref();
  const same = (a: string, b: string) => {
    const x = crypto.createHash('sha256').update(a).digest(),
      y = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(x, y);
  };

  function serveFile(res: import('node:http').ServerResponse, file: string) {
    return fs.promises.readFile(file).then(
      (data: Buffer) =>
        send(res, 200, data, (MIME as Record<string, string>)[path.extname(file).toLowerCase()] || 'application/octet-stream'),
      () => send(res, 404, { error: 'not found' })
    );
  }
  function inside(base: string, rel: string) {
    const f = path.resolve(base, '.' + path.sep + rel),
      b = path.resolve(base);
    return f === b || f.startsWith(b + path.sep) ? f : null;
  }

  async function handler(
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse & { addr?: string; lagSince?: number }
  ) {
    try {
      if (work.closing && !req.complete) return send(res, 503, { error: 'SlotForge Stage is closing', code: 'APP_CLOSING' });
      if (!localHost(req.headers.host)) return send(res, 421, { error: 'Open this page by the address of the timing computer' }); // (a page from an outside web address may not read the race: DNS rebinding)
      const url = new URL(req.url!, 'http://x'),
        p = decodeURIComponent(url.pathname);
      if (req.method === 'GET' && p === '/events') {
        // live updates (server-sent events)
        if (work.closing) return send(res, 503, { error: 'SlotForge Stage is closing', code: 'APP_CLOSING' });
        // (more browsers than a club needs, or more than a few from one device: the newest waits, so nobody can push the others off; this computer itself has no per-device limit)
        const addr = req.socket.remoteAddress;
        let mine = 0;
        clients.forEach(c => {
          if (c.addr === addr) mine++;
        });
        if (clients.size >= MAX_CLIENTS || ((o.limitLoopback || !loopback(addr)) && mine >= MAX_PER_ADDR)) {
          res.setHeader('Retry-After', '10');
          return send(res, 503, { error: 'Too many live connections' });
        }
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.addr = addr;
        res.write('retry: 2000\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (req.method === 'GET' && p.startsWith('/api/')) {
        const [, , what, arg] = p.split('/');
        if (what === 'schema') return send(res, 200, o.schema);
        if (what === 'settings') {
          const s = { ...o.getSettings() };
          // (audit 2026-11) what a phone never needs: the password, the backup and network set-up of this computer, and anything that names a folder or a secret
          for (const k of Object.keys(s)) if (PRIVATE_SETTING.test(k) || PRIVATE_KEYS.includes(k)) delete s[k];
          return send(res, 200, s);
        }
        if (what === 'live') return send(res, 200, o.getLive());
        if (what === 'list' && READABLE.includes(arg)) {
          if (tooMany(String(req.socket.remoteAddress || ''))) {
            res.setHeader('Retry-After', '10');
            return send(res, 429, { error: 'Too many requests from this device. Try again in a moment.' });
          }
          return send(res, 200, await listBody(arg));
        }
        if (what === 'custom' && READABLE.includes(arg)) return send(res, 200, await o.customFields(arg));
        if (what === 'director') return send(res, 200, { passwordSet: !!password() });
        return send(res, 404, { error: 'not found' });
      }
      if (req.method === 'POST' && (p === '/api/auth' || p === '/api/command' || p === '/api/pair' || p === '/api/dial')) {
        if (!jsonPost(req)) return send(res, 415, { error: 'Send JSON' });
        if (!sameOrigin(req)) return send(res, 403, { error: 'Open this page by the address of the timing computer' });
      }
      if (req.method === 'POST' && p === '/api/pair') {
        // log in with the one-time code of a QR code (the same guards as a password)
        const b: any = await body(req), // any: parsed JSON, checked below
          pw = password(),
          addr = String(req.socket.remoteAddress || ''),
          mine = recOf(addr);
        if (!pw) return send(res, 403, { error: 'nopassword' });
        // (audit 2026-11) only this device's own lock: wrong passwords from elsewhere on the wifi must not stop a phone from pairing by QR code,
        // the way back in when somebody keeps the lock for all devices going (a code is far too long to guess)
        const wait = mine.until - Date.now();
        if (wait > 0) {
          res.setHeader('Retry-After', String(Math.ceil(wait / 1000)));
          return send(res, 429, { error: `Too many wrong tries. Try again in ${Math.ceil(wait / 1000)} s.` });
        }
        const code = typeof b.code === 'string' ? b.code : '',
          e = pairs.get(code);
        if (!e || Date.now() - e.at > PAIR_MS || e.pw !== pw) {
          if (e) pairs.delete(code);
          lockOf(mine, 5);
          lockOf(AUTH.all, 20);
          await new Promise(r => setTimeout(r, o.failDelay ?? 600));
          return send(res, 401, { error: 'pair' });
        }
        pairs.delete(code); // (once)
        trust(addr);
        return send(res, 200, { token: issueToken(pw) });
      }
      if (req.method === 'POST' && p === '/api/auth') {
        // log in to the Race Director page
        const b: any = await body(req), // any: parsed JSON, checked below
          pw = password(),
          addr = String(req.socket.remoteAddress || ''),
          mine = recOf(addr);
        if (!pw) return send(res, 403, { error: 'nopassword' });
        const locked = () => {
          const wait = Math.max(mine.until, allUntil(addr)) - Date.now();
          if (wait <= 0) return false;
          res.setHeader('Retry-After', String(Math.ceil(wait / 1000)));
          send(res, 429, { error: `Too many wrong passwords. Try again in ${Math.ceil(wait / 1000)} s.` });
          return true;
        };
        if (locked()) return;
        if (AUTH.waiting >= 8 && !loopback(addr) && !trusted.has(addr)) {
          // (audit 2026-11: a device that logged in before, or this computer, is never turned away as busy by a flood of tries from another)
          res.setHeader('Retry-After', '2');
          return send(res, 429, { error: 'Busy. Try again in a moment.' });
        }
        AUTH.waiting++;
        const turn = AUTH.chain.then(async () => {
          // (one at a time, however many arrive together)
          if (locked()) return;
          if (Date.now() - AUTH.all.last > FORGET_MS) AUTH.all.n = 0;
          if (typeof b.password !== 'string' || !same(b.password, pw)) {
            lockOf(mine, 5);
            lockOf(AUTH.all, 20);
            await new Promise(r => setTimeout(r, o.failDelay ?? 600));
            return send(res, 401, { error: 'wrong' });
          }
          mine.n = 0;
          mine.until = 0;
          AUTH.all.n = 0;
          AUTH.all.until = 0;
          trust(addr);
          return send(res, 200, { token: issueToken(pw) });
        });
        AUTH.chain = turn.catch(() => {}).finally(() => AUTH.waiting--);
        return await turn;
      }
      if (req.method === 'POST' && p === '/api/dial') {
        // a racer sends the own dial-in: no login, so only when the race that is on asks for it, for one of its racers, and a few times a minute
        const addr = String(req.socket.remoteAddress || ''),
          now = Date.now(),
          tries = (dials.get(addr) || []).filter(t => now - t < 60e3);
        if (tries.length >= 12) {
          res.setHeader('Retry-After', '60');
          return send(res, 429, { error: 'Too many dial-ins from this phone. Wait a minute.' });
        }
        tries.push(now);
        dials.delete(addr);
        dials.set(addr, tries);
        if (dials.size > 500) dials.delete(dials.keys().next().value!);
        const cmd = cleanDial(await body(req));
        if (!cmd) return send(res, 400, { error: 'That dial-in is not a time.' });
        const live: any = o.getLive() || {}, // any: the live race as the race window sent it, read with checks
          d = live.dyn,
          rows = d && d.drag && d.drag.dials && d.drag.dials.open ? d.drag.dials.rows : null;
        if (!d || d.raceId !== cmd.raceId || !Array.isArray(rows))
          return send(res, 403, { error: 'This event does not take dial-ins from phones.' });
        const row = rows.find((x: any) => x && x.id === cmd.entryId); // any: a row of the live race
        if (!row) return send(res, 404, { error: 'That racer is not in this event.' });
        if (row.locked) return send(res, 409, { error: 'The pair is called: the dial-in is locked.' });
        if (work.closing) return send(res, 503, { error: 'SlotForge Stage is closing', code: 'APP_CLOSING' });
        await o.onCommand(cmd);
        return send(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/command') {
        const b: any = await body(req), // any: parsed JSON, checked below
          pw = password();
        if (!pw || !b || !tokenOk(b.token, pw)) return send(res, 401, { error: 'login' });
        if (!b.cmd || typeof b.cmd !== 'object' || b.cmd.type !== 'drag') return send(res, 400, { error: 'unknown command' });
        const cmd = cleanCommand(b.cmd);
        if (!cmd) return send(res, 400, { error: 'bad command' });
        const now: any = o.getLive() || {}; // any: only its closed mark is read
        if (now.closed) return send(res, 409, { error: 'This race was closed on the race computer.' });
        if (work.closing) return send(res, 503, { error: 'SlotForge Stage is closing', code: 'APP_CLOSING' });
        await o.onCommand(cmd);
        return send(res, 200, { ok: true });
      }
      if (req.method === 'GET') {
        // the app's own pages
        let rel = p === '/' ? 'index.html' : p.slice(1),
          file;
        if (rel.startsWith('node_modules/flag-icons/'))
          file = inside(path.join(o.appRoot, 'node_modules', 'flag-icons'), rel.slice('node_modules/flag-icons/'.length));
        else file = inside(o.root, rel);
        if (!file) return send(res, 403, { error: 'no' });
        return serveFile(res, file);
      }
      send(res, 405, { error: 'no' });
    } catch (e: unknown) {
      // (2.4.0) a phone gets the known request errors only; anything else (a storage or file error, with paths of this computer) stays here
      const known =
        e instanceof SyntaxError
          ? 'bad JSON'
          : ['too big', 'Request interrupted.'].includes((e as Error) && (e as Error).message)
            ? (e as Error).message
            : '';
      if (!known) console.error('[server]', e);
      send(res, 400, { error: known || 'bad request' });
    }
  }

  const server = http.createServer((req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => {
    if (work.closing) {
      res.setHeader('Retry-After', '2');
      send(res, 503, { error: 'SlotForge Stage is closing', code: 'APP_CLOSING' });
      req.resume();
      return;
    }
    requests.add(req);
    // A disconnected reader does not release an in-flight storage operation.
    work
      .run(() => handler(req, res))
      .catch(() => res.destroy())
      .finally(() => requests.delete(req));
  });
  function quiesce() {
    work.stop();
    clients.forEach(c => c.end());
    clients.clear();
    for (const req of requests) if (!req.complete) req.destroy();
  }
  return {
    listen: (port: number, host = '0.0.0.0') =>
      new Promise<number>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.removeListener('error', reject);
          resolve(server.address().port);
        });
      }),
    quiesce,
    close: () =>
      (closing ||= (async () => {
        clearInterval(ping);
        quiesce();
        await work.idle();
        await new Promise<void>(resolve => {
          server.close(() => resolve());
          server.closeAllConnections?.();
        });
      })()),
    // the records changed: the lists are read again
    changed: () => lists.clear(),
    // tell every connected browser: event 'static', 'push' or 'closed'
    broadcast: (event: string, data: unknown) => {
      if (!clients.size) return;
      const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      clients.forEach(c => deliver(c, msg));
    },
    clientCount: () => clients.size,
    // a new one-time pairing code (null without a password) -> { code, expiresAt }
    pairing: () => {
      const pw = password();
      if (!pw) return null;
      for (const [c, e] of pairs) if (Date.now() - e.at > PAIR_MS) pairs.delete(c);
      while (pairs.size >= MAX_PAIRS) pairs.delete(pairs.keys().next().value!);
      const code = crypto.randomBytes(16).toString('hex'),
        at = Date.now();
      pairs.set(code, { pw, at });
      return { code, expiresAt: new Date(at + PAIR_MS).toISOString() };
    }
  };
}
module.exports = {
  createServer,
  localHost,
  publicList,
  cleanCommand,
  cleanDial
};
export type { createServer }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the names are exported as types for the files that require them)
