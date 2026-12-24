// The Race Director on a phone and a racer's own dial-in (UI-SPEC WP3, second-screens.html): what the server lets through and what the race window
// still refuses. A phone may never do more than its role: without the password only its own dial-in, and that only until the pair is called.
const { test, after, before } = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { createServer, cleanCommand, cleanDial } = require('../main/server');
const Screen = require('../renderer/dragscreen.js'),
  Sample = require('../renderer/dragsample.js');

const R = path.join(__dirname, '..');
const word = crypto.randomBytes(8).toString('hex');
const cmds: any[] = []; // any: the commands as they reach the race window
let live: any = {}; // any: the live race the server reads
const srv = createServer({
  root: path.join(R, 'renderer'),
  appRoot: R,
  schema: {},
  getSettings: () => ({ netPassword: word }),
  list: () => [],
  customFields: () => [],
  getLive: () => live,
  onCommand: (c: unknown) => cmds.push(c),
  failDelay: 5
});
let base = '';
before(async () => {
  base = 'http://127.0.0.1:' + (await srv.listen(0, '127.0.0.1'));
});
after(() => srv.close());
const post = async (u: string, d: unknown) => {
  const r = await fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
  return { code: r.status, json: await r.json().catch(() => null) };
};
const drag = (o: object) => ({ type: 'drag', cid: 'abcd1234', raceId: 'r1', ...o });
const race = (
  o: object = {},
  rows: object[] = [
    { id: 'e1', locked: false },
    { id: 'e2', locked: true }
  ]
) => ({
  dyn: { raceId: 'r1', drag: { dials: { open: true, rows, ...o } } }
});

test('without the login nothing runs the race', async () => {
  cmds.length = 0;
  for (const op of ['call', 'arm', 'abort', 'accept', 'rerun', 'next', 'foul', 'dial', 'bye', 'undo'])
    for (const token of [undefined, 'made-up'])
      assert.equal(
        (await post('/api/command', { token, cmd: drag({ op, run: '1', lane: 'L', foul: 'dq', entryId: 'e1', us: 1100000 }) })).code,
        401,
        op
      );
  assert.equal(cmds.length, 0);
});

test('a repair pause goes through, and a race that was closed takes no command', async () => {
  cmds.length = 0;
  const token = ((await post('/api/auth', { password: word })) as { json: { token: string } }).json.token;
  assert.equal((await post('/api/command', { token, cmd: drag({ op: 'repair', run: '1', lane: 'L' }) })).code, 200);
  assert.deepEqual([cmds[0].op, cmds[0].lane], ['repair', 'L']);
  assert.equal(cleanCommand(drag({ op: 'repair', run: '1' })), null);
  const was = live;
  live = { stat: null, dyn: null, closed: true } as unknown as typeof live;
  const r = await post('/api/command', { token, cmd: drag({ op: 'call' }) });
  live = was;
  assert.equal(r.code, 409);
  assert.match((r.json as { error: string }).error, /closed/);
  assert.equal(cmds.length, 1);
});

test('with the login the Race Director commands go through, with only their own fields', async () => {
  cmds.length = 0;
  const token = ((await post('/api/auth', { password: word })) as { json: { token: string } }).json.token;
  assert.equal((await post('/api/command', { token, cmd: drag({ op: 'call', extra: '<b>' }) })).code, 200);
  assert.equal((await post('/api/command', { token, cmd: drag({ op: 'foul', run: '1', lane: 'R', foul: 'redLight' }) })).code, 200);
  assert.equal(cmds.length, 2);
  assert.ok(!('extra' in cmds[0]));
  assert.deepEqual([cmds[1].op, cmds[1].lane, cmds[1].foul], ['foul', 'R', 'redLight']);
  for (const c of [
    drag({ op: 'delete' }),
    drag({ op: 'foul', run: '1', lane: 'X', foul: 'redLight' }),
    drag({ op: 'foul', run: '1', lane: 'L', foul: 'treason' }),
    drag({ op: 'dial', entryId: 'e1', us: -5 }),
    drag({ op: 'dial', entryId: { a: 1 }, us: 1100000 })
  ]) {
    assert.equal(cleanCommand(c), null, JSON.stringify(c));
    assert.equal((await post('/api/command', { token, cmd: c })).code, 400);
  }
  // (a racer's dial-in has its own door: it is not a Race Director command)
  assert.equal(
    (await post('/api/command', { token, cmd: { type: 'dial', entryId: 'e1', us: 1100000, raceId: 'r1', cid: 'abcd1234' } })).code,
    400
  );
  assert.equal(cmds.length, 2);
});

test('a racer sends the own dial-in only when the event takes them, until the pair is called', async () => {
  cmds.length = 0;
  const d = { entryId: 'e1', us: 1105000, raceId: 'r1', cid: 'abcd1234' };
  live = {};
  assert.equal((await post('/api/dial', d)).code, 403, 'no race');
  live = race({ open: false });
  assert.equal((await post('/api/dial', d)).code, 403, 'the event does not take them');
  live = race();
  assert.equal((await post('/api/dial', { ...d, raceId: 'r2' })).code, 403, 'another race');
  assert.equal((await post('/api/dial', { ...d, entryId: 'e9' })).code, 404, 'not in this event');
  assert.equal((await post('/api/dial', { ...d, entryId: 'e2' })).code, 409, 'the pair is called');
  assert.equal((await post('/api/dial', { ...d, us: 'fast' })).code, 400);
  assert.equal(cmds.length, 0);
  assert.equal((await post('/api/dial', { ...d, op: 'arm', type: 'drag' })).code, 200);
  assert.deepEqual(cmds, [{ type: 'dial', ...d }], 'whatever else is sent is left out');
  // at most 12 a minute from one phone (7 were used above)
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await post('/api/dial', d)).code);
  assert.ok(codes.includes(429) && codes.at(-1) === 429);
  assert.equal(cleanDial({ ...d, us: 1.5 }), null);
  assert.equal(cleanDial({ ...d, cid: '../x' }), null);
});

test('the race window checks a command again: the race, the run, the state, the lane', () => {
  const at = (moment: string, o: object = {}) => ({
    raceId: 'r1',
    frame: Sample.frame(moment),
    judged: moment === 'finish',
    manual: false,
    canUndo: false,
    entry: (id: string) => id === 'pieter-jansen',
    ...o
  });
  const can = (c: object, s: any) => Screen.refuse({ raceId: 'r1', ...c }, s); // any: the state above
  const staged = at('staged'),
    run = staged.frame.runId,
    done = at('finish');
  assert.equal(can({ op: 'arm', run }, staged), '');
  assert.notEqual(can({ op: 'arm', run: 'before' }, staged), '', 'a tap meant for the run before');
  assert.notEqual(can({ op: 'arm', run, raceId: 'r0' }, staged), '', 'another race');
  assert.notEqual(can({ op: 'arm', run: at('called').frame.runId }, at('called')), '', 'not staged');
  assert.notEqual(can({ op: 'call' }, staged), '', 'a pair is on the strip');
  assert.notEqual(can({ op: 'accept', run }, staged), '', 'no result yet');
  assert.equal(can({ op: 'accept', run: done.frame.runId }, done), '');
  assert.notEqual(can({ op: 'abort', run: done.frame.runId }, done), '', 'the run is over');
  assert.equal(can({ op: 'foul', run, lane: 'L', foul: 'dq' }, staged), '');
  assert.notEqual(can({ op: 'foul', run, lane: 'L', foul: 'whatever' }, staged), '');
  assert.notEqual(can({ op: 'undo' }, staged), '');
  const onStrip = staged.frame.lane.L.entryId;
  assert.notEqual(
    can({ op: 'dial', entryId: onStrip, us: 1100000 }, { ...staged, entry: () => true }),
    '',
    'locked while the pair is on the strip'
  );
  assert.equal(can({ op: 'dial', entryId: 'pieter-jansen', us: 1100000 }, staged), '');
  assert.notEqual(can({ op: 'dial', entryId: 'pieter-jansen', us: 1 }, staged), '');
  assert.notEqual(can({ op: 'swap' }, { ...staged, canSwap: true }), '', 'no lanes are swapped with a pair on the strip');
  const between = { ...at('called'), canSwap: true };
  between.frame = { ...between.frame, state: 'between', call: null };
  assert.equal(can({ op: 'swap' }, between), '');
  assert.notEqual(can({ op: 'swap' }, { ...between, canSwap: false }), '');
  assert.equal(can({ op: 'call' }, between), '');
  assert.notEqual(can({ op: 'rainskip' }, between), '', 'it does not rain');
  const wet = {
    ...between,
    frame: { ...between.frame, call: { kind: 'rain', title: 'Rain delay', text: 'Until 20:45', color: '#4c9aff' } }
  };
  assert.match(can({ op: 'call' }, wet), /Rain delay/);
  assert.equal(can({ op: 'rainskip' }, wet), '');
  for (const kind of ['stop', 'lanecall']) {
    const held = { ...staged, frame: { ...staged.frame, call: { kind, title: 'Stop button', text: '', color: '' } } };
    assert.match(can({ op: 'arm', run: held.frame.runId }, held), /Continue/);
    assert.equal(can({ op: 'resume' }, held), '');
  }
  assert.notEqual(can({ op: 'resume' }, staged), '');
  assert.notEqual(can({ op: 'format' }, staged), '');
  assert.notEqual(Screen.refuse(null, staged), '');
});

test("a racer's dial-in is checked again in the race window", () => {
  const f = Sample.frame('called', '', 'bracket'),
    frame = {
      ...f,
      dials: {
        open: true,
        rows: [
          { id: 'a', locked: false },
          { id: 'b', locked: true }
        ]
      }
    };
  const d = (o: object, s: object = {}) =>
    Screen.refuseDial({ raceId: 'r1', entryId: 'a', us: 1100000, ...o }, { raceId: 'r1', frame, ...s });
  assert.equal(d({}), '');
  assert.match(d({ entryId: 'b' }), /locked/);
  assert.notEqual(d({ entryId: 'c' }), '');
  assert.notEqual(d({ raceId: 'r2' }), '');
  assert.notEqual(d({ us: 0 }), '');
  assert.notEqual(d({ us: null }), '');
  assert.notEqual(d({}, { frame: { ...frame, dials: { ...frame.dials, open: false } } }), '');
});
export type {};
