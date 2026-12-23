// Network access, hardened: password guessing is slow, only this computer's own names are answered, POSTs must be JSON from the same page,
// commands are checked field by field (and every command loses fields it does not know), live updates refuse instead of evicting, tokens expire.
const http = require('http'), net = require('net'), path = require('path'), os = require('os');
const { createServer, localHost, cleanCommand } = require('../main/server.js');
let fails = 0;
/** what the server answered to a POST (call below): the status, the JSON of the answer (an empty object when it was not JSON), and Retry-After */
interface HttpReply {
  code: number | undefined;
  json: { error?: string; token?: string };
  retry: string | string[] | undefined;
}
const ok = (name: string, cond: unknown) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const R = path.join(__dirname, '..'), wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const make = (extra?: object) => { const cmds: unknown[] = []; const srv = createServer({ root: path.join(R, 'renderer'), appRoot: R, schema: {}, getSettings: () => ({ netPassword: '1234' }), list: () => [], customFields: () => [], getLive: () => ({}), onCommand: (c: unknown) => cmds.push(c), failDelay: 0, ...extra }); return { srv, cmds }; };
const call = (port: number, url: string, data: unknown, headers: Record<string, string> = { 'Content-Type': 'application/json' }): Promise<HttpReply> => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: url, method: 'POST', headers, agent: false }, (res: import('node:http').IncomingMessage) => { const parts: Buffer[] = []; res.on('data', (c: Buffer) => parts.push(c)); res.on('end', () => { let j = null; try { j = JSON.parse(Buffer.concat(parts).toString()); } catch { /* not json */ } resolve({ code: res.statusCode, json: j || {}, retry: res.headers['retry-after'] }); }); });
  req.on('error', reject); req.end(typeof data === 'string' ? data : JSON.stringify(data));
});

(async () => {
  // ---- 2. the Host guard ----
  const me = os.hostname().split('.')[0];
  ok('IP addresses, localhost and this computer\'s own name (alone, .local, .lan, .home.arpa) are answered', ['127.0.0.1:8787', '192.168.1.20', '[::1]:8787', '::1', 'fe80::1', 'localhost', 'LOCALHOST:80', me, me.toUpperCase() + ':8787', me + '.local', me + '.lan.', me + '.home.arpa:8787', ''].every(localHost));
  ok('...a public name that starts with this computer\'s name, other local-looking names and public TLDs are refused', !['evil.com', me + '.attacker.com', me + '.attacker.com:8787', me + '.box', 'racepc.fritz.box', 'other.local', 'other', me + 'x.local', 'a.' + me + '.local', '1.2.3', '[evil.com]:80', me + '.local.evil.com'].some(localHost));
  ok('...this computer\'s own name behind a home router (.fritz.box, .localdomain, .home, .internal) is answered, other names there are not', [me + '.fritz.box', me.toUpperCase() + '.FRITZ.BOX:8787', me + '.localdomain', me + '.home', me + '.internal'].every(localHost) && !['evil.fritz.box', 'x.' + me + '.fritz.box', 'fritz.box', 'other.localdomain'].some(localHost));

  // ---- 4. commands: checked strictly, unknown fields stripped ----
  const dc = (c: object) => cleanCommand({ type: 'drag', ...c }), text = (c: object) => JSON.stringify(dc(c));
  ok('the commands of the Race Director pass with only their own fields', text({ op: 'foul', run: 'q1-3', lane: 'R', foul: 'redLight', evil: 1 }) === '{"type":"drag","op":"foul","run":"q1-3","lane":"R","foul":"redLight"}'
    && text({ op: 'dial', entryId: 'e1', us: 1090000, raceId: 'abc1', cid: 'zz99', lane: 'L' }) === '{"type":"drag","op":"dial","raceId":"abc1","cid":"zz99","entryId":"e1","us":1090000}'
    && ['call', 'next', 'undo', 'arm', 'abort', 'accept', 'rerun'].every(op => dc({ op })) && dc({ op: 'bye', lane: 'L' }) && dc({ op: 'dial', entryId: 'e1', us: null }) && dc({ op: 'foul', lane: 'L', foul: '' }));
  ok('...unknown ops and prototype names are refused', [{ op: 'explode' }, { op: '__proto__' }, { op: 'constructor' }, { op: 'prototype' }, { op: 'toString' }, { op: 'hasOwnProperty' }, {}, { op: 7 }].every(c => dc(c) === null));
  ok('...a lane is L or R, a foul one of the list, a run a short id', [{ op: 'foul', foul: 'deslot' }, { op: 'foul', lane: 0, foul: 'deslot' }, { op: 'foul', lane: 'L', foul: 'x' }, { op: 'foul', lane: 'L' }, { op: 'bye', lane: 'X' }, { op: 'accept', run: 7 }, { op: 'accept', run: '<b>' }, { op: 'accept', run: 'x'.repeat(81) }].every(c => dc(c) === null));
  ok('...a dial-in is whole microseconds between 0.05 and 60 seconds, of an entry', [0, -5, 1.5, 49999, 60000001, Infinity, NaN, '1090000', undefined].every(us => dc({ op: 'dial', entryId: 'e1', us }) === null) && dc({ op: 'dial', us: 1090000 }) === null && dc({ op: 'dial', entryId: '', us: 1090000 }) === null);
  const polluted = JSON.parse('{"type":"drag","op":"call","__proto__":{"x":1},"constructor":1,"lane":3}');
  ok('every command loses the fields it does not have, and the commands of lap racing are not known', JSON.stringify(cleanCommand(polluted)) === '{"type":"drag","op":"call"}' && Object.getPrototypeOf(cleanCommand(polluted)) === Object.prototype
    && cleanCommand([]) === null && ['nope', 'start', 'stop', 'penalty', 'review', 'pad', 'system'].every(type => cleanCommand({ type, op: 'call', lane: 0, n: 1 }) === null));

  // ---- 1. password guessing ----
  {
    const { srv } = make({ failDelay: 100, lockMs: 400, lockMaxMs: 400 }), port = await srv.listen(0, '127.0.0.1');
    let t = Date.now(); const five = await Promise.all([...Array(5)].map((_, i) => call(port, '/api/auth', { password: String(i) })));
    ok('wrong passwords sent together are tried one at a time', five.every((r: HttpReply) => r.code === 401) && Date.now() - t >= 480);
    let r: HttpReply = await call(port, '/api/auth', { password: '1234' });
    ok('...after five wrong ones this device must wait, even with the right password', r.code === 429 && Number(r.retry) >= 1 && /Try again/.test(r.json.error!));
    await wait(450); r = await call(port, '/api/auth', { password: '1234' });
    ok('...and the right password works once the wait is over', r.code === 200 && typeof r.json.token === 'string');
    t = Date.now(); const burst = await Promise.all([...Array(40)].map((_, i) => call(port, '/api/auth', { password: 'g' + i })));
    ok('a burst of 40 guesses gets only 5 tries: the rest wait or are turned away', burst.filter((x: HttpReply) => x.code === 401).length === 5 && burst.filter((x: HttpReply) => x.code === 429).length === 35 && !burst.some((x: HttpReply) => x.code === 200));
    await srv.close();
    // the lockout grows: 2 s, 4 s ... (capped)
    const s2 = make({ lockMs: 50, lockMaxMs: 10000 }), p2 = await s2.srv.listen(0, '127.0.0.1');
    for (let i = 0; i < 5; i++) await call(p2, '/api/auth', { password: 'x' });
    await wait(80); await call(p2, '/api/auth', { password: 'x' }); r = await call(p2, '/api/auth', { password: '1234' });
    ok('...and the wait doubles with every further wrong password', r.code === 429);
    await wait(150); r = await call(p2, '/api/auth', { password: '1234' }); ok('...a right password after it resets the count', r.code === 200);
    for (let i = 0; i < 4; i++) await call(p2, '/api/auth', { password: 'x' });
    r = await call(p2, '/api/auth', { password: '1234' }); ok('...so four new mistakes do not lock again', r.code === 200);
    await s2.srv.close();
  }

  // ---- 3. JSON only, from the same page ----
  {
    const { srv, cmds } = make(), port = await srv.listen(0, '127.0.0.1');
    let r: HttpReply | string = await call(port, '/api/auth', JSON.stringify({ password: '1234' }), { 'Content-Type': 'text/plain' });
    ok('a login sent as text/plain (a cross-site form or fetch without a preflight) is refused', r.code === 415 && !r.json.token);
    r = await call(port, '/api/auth', JSON.stringify({ password: '1234' }), {}); ok('...and so is one without a Content-Type', r.code === 415);
    const token = (await call(port, '/api/auth', { password: '1234' })).json.token;
    r = await call(port, '/api/command', JSON.stringify({ token, cmd: { type: 'drag', op: 'call' } }), { 'Content-Type': 'text/plain;charset=UTF-8' }); ok('...a command too', r.code === 415 && cmds.length === 0);
    r = await call(port, '/api/command', { token, cmd: { type: 'drag', op: 'call' } }, { 'Content-Type': 'application/json', Origin: 'http://evil.example.com' }); ok('a command from a page of another site is refused', r.code === 403 && cmds.length === 0);
    r = await call(port, '/api/auth', { password: '1234' }, { 'Content-Type': 'application/json', Origin: 'null' }); ok('...as is a login from a sandboxed page', r.code === 403);
    r = await call(port, '/api/command', { token, cmd: { type: 'drag', op: 'call' } }, { 'Content-Type': 'application/json; charset=utf-8', Origin: `http://127.0.0.1:${port}` }); ok('...but one from the page itself goes through', r.code === 200 && cmds.length === 1);
    r = await call(port, '/api/command', { token, cmd: { type: 'drag', op: 'foul', lane: 'L', foul: 'breakout', on: false, __x: 1 } });
    ok('a ruling reaches the race with only its own fields', r.code === 200 && JSON.stringify(cmds[1]) === '{"type":"drag","op":"foul","lane":"L","foul":"breakout"}');
    r = await call(port, '/api/command', { token, cmd: { type: 'drag', op: 'dial', entryId: 'e', us: 1e15 } }); ok('...and a wrong one is refused', r.code === 400 && cmds.length === 2);
    r = await call(port, '/api/command', '{"token":"' + token + '","cmd":{"type":"drag","op":"__proto__"}}'); ok('...also a prototype name', r.code === 400 && cmds.length === 2);
    // the Host guard over a real connection
    const raw = (text: string) => new Promise<string>(resolve => { const s = net.connect(port, '127.0.0.1', () => s.write(text)); const parts: Buffer[] = []; s.on('data', (d: Buffer) => parts.push(d)); s.on('end', () => resolve(Buffer.concat(parts).toString())); s.on('error', () => resolve(Buffer.concat(parts).toString())); });
    r = await raw(`GET /api/live HTTP/1.1\r\nHost: ${me}.attacker.com:${port}\r\nConnection: close\r\n\r\n`); ok('a page reached by a public name that starts with this computer\'s name is refused', r.startsWith('HTTP/1.1 421'));
    r = await raw(`GET /api/live HTTP/1.1\r\nHost: ${me}.local:${port}\r\nConnection: close\r\n\r\n`); ok('...the .local name of this computer is answered', r.startsWith('HTTP/1.1 200'));
    await srv.close();
  }

  // ---- 6. tokens expire, and only so many are kept ----
  {
    const { srv, cmds } = make({ tokenMs: 200 }), port = await srv.listen(0, '127.0.0.1');
    const token = (await call(port, '/api/auth', { password: '1234' })).json.token;
    let r: HttpReply = await call(port, '/api/command', { token, cmd: { type: 'drag', op: 'call' } }); ok('a fresh token works', r.code === 200);
    await wait(260); r = await call(port, '/api/command', { token, cmd: { type: 'drag', op: 'call' } }); ok('...and has expired after its lifetime', r.code === 401 && cmds.length === 1);
    await srv.close();
    const b = make(), p2 = await b.srv.listen(0, '127.0.0.1'), many = [];
    for (let i = 0; i < 33; i++) many.push((await call(p2, '/api/auth', { password: '1234' })).json.token);
    r = await call(p2, '/api/command', { token: many[0], cmd: { type: 'drag', op: 'call' } }); const last: HttpReply = await call(p2, '/api/command', { token: many[32], cmd: { type: 'drag', op: 'call' } });
    ok('at most 32 tokens are kept: the oldest is dropped', r.code === 401 && last.code === 200);
    await b.srv.close();
  }

  // ---- 5. live updates: a full server refuses, a device has at most 8 ----
  {
    const { srv } = make({ limitLoopback: true }), port = await srv.listen(0, '127.0.0.1');
    const socks = [], heads: string[] = [], closed = new Set();
    for (let i = 0; i < 9; i++) { const s = net.connect(port, '127.0.0.1', () => s.write('GET /events HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n')); s.on('error', () => {}); s.on('data', (d: Buffer) => { heads[i] = heads[i] || d.toString(); }); s.on('close', () => closed.add(i)); socks.push(s); await wait(10); }
    await wait(150);
    ok('one device follows with at most 8 connections; the 9th is refused and nobody is pushed off', srv.clientCount() === 8 && heads[8].startsWith('HTTP/1.1 503') && heads.slice(0, 8).every(h => h.startsWith('HTTP/1.1 200')) && closed.size === 0);
    socks.forEach(s => s.destroy()); await wait(50); await srv.close();
  }

  console.log(fails ? `${fails} SERVER HARDENING TESTS FAILED` : 'SERVER HARDENING TESTS PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERROR', e.stack); process.exit(1); });
