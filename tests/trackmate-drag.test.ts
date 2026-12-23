// TrackMate's wired drag units (renderer/trackmatedrag.ts, docs/trackmate-drag/PROTOCOL.md) with a pretend unit that answers as they do: the commands,
// the parser (also in pieces and damaged), the staging, exact reaction times, splits and ETs with a handicap, a red light, a lane without a time, an abort.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const g: any = globalThis; // any: the page globals the modules read
g.DragStrip = require('../renderer/drag/strip.js');
const T = require('../renderer/trackmatedrag.js');
const Session = require('../renderer/drag/session.js');

const strip = g.DragStrip.create({ id: 's', name: 'Strip', scale: 24, timedFt: 1320 });
const bytes = (s: string) => Uint8Array.from(Array.from(s, c => c.charCodeAt(0)));
type Times = { rt: number; mid1?: number; mid2?: number; aux?: number; speed?: number; finish?: number }; // ten-thousandths of a second from the green
const ORDER = ['rt', 'mid1', 'mid2', 'aux', 'speed', 'finish'] as const;

function rig(
  model: '3000' | '500',
  cars: { L: Times | null; R: Times | null },
  o: { profile?: object; dials?: object; conf?: object } = {}
) {
  let ms = 1000;
  const heard: string[] = [],
    faults: string[] = [],
    buttons: string[] = [],
    jobs: { at: number; every?: number; f: () => void }[] = [];
  const add = (f: () => void, d: number, every?: number) => {
    const j = { at: ms + d, every, f };
    jobs.push(j);
    return () => void (jobs.includes(j) && jobs.splice(jobs.indexOf(j), 1));
  };
  const link = T.createLink({ every: (f: () => void, d: number) => add(f, d, d), now: () => ms });
  const beam = { L: { p: false, s: false }, R: { p: false, s: false } };
  let started = -1,
    wait: string[] | null = null,
    off = [0, 0],
    given = false;
  const val = (l: 'L' | 'R', k: (typeof ORDER)[number]) => (cars[l] && cars[l]![k] !== undefined ? cars[l]![k]! : 9999999);
  // the pretend unit
  function unit(b: Uint8Array) {
    let c = String.fromCharCode(...b);
    assert.ok(c.endsWith('\n'));
    c = c.slice(0, -1);
    if (model === '500') {
      assert.ok(c.startsWith('@0201123'), c);
      c = c.slice(8);
    }
    if (!['T', 'M', 's'].includes(c)) heard.push(c);
    if (wait) {
      wait.push(c);
      if (wait.length === 2) {
        off = wait.map(Number);
        wait = null;
      }
      return;
    }
    if (c === 'A') wait = [];
    else if (/^A\d/.test(c)) off = c.slice(1).split(',').map(Number);
    else if (c === 'V') link.feed(bytes(model === '500' ? '@0102123vDP500 v3\r\n' : 'DP3000v6.1\r\n'));
    else if (c === 'N' || c === 'P') {
      started = ms;
      given = false;
    } else if (c === 'Q') started = -1;
    else if (c === 'T' && model === '3000') {
      const a = (beam.L.p ? 4 : 0) + (beam.R.p ? 8 : 0) + (beam.L.s ? 16 : 0) + (beam.R.s ? 32 : 0);
      link.feed(bytes(`${a}\r\n0\r`));
      link.feed(bytes('\n!'));
    } else if (c === 'M')
      link.feed(bytes(`@0102123M${beam.L.p ? 'p' : '-'}${beam.L.s ? 's' : '-'}${beam.R.p ? 'p' : '-'}${beam.R.s ? 's' : '-'}\r\n`));
    else if (c === 's' && started >= 0)
      (['L', 'R'] as const).forEach((l, i) =>
        ORDER.forEach((k, n) => {
          const v = val(l, k);
          if (v < 9999999 && ms >= started + green(i) + v / 10) link.feed(bytes(`@0102123S${3 + 2 * n + i}=${v}\r\n`));
        })
      );
  }
  const green = (i: number) => 1500 + off[i] / 10;
  link.open(model, unit);
  const ses = Session.create({
    kind: 'match',
    steps: ['match'],
    strip,
    entrants: [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' }
    ],
    profile: { tree: 'full', amberMs: 500, startBy: 'director', ...o.profile }
  });
  const bind = T.bind(
    link,
    {
      lanes: () => (ses.plan ? ['L', 'R'].filter(l => ses.plan.lanes[l]) : []),
      now: () => ms * 1000,
      emit: (e: any) => {
        // any: a source event
        if (e.type === 'sensor') take(ses.sensor(e.ev));
        else if (e.type === 'green') take(ses.treeGreen(e.lane, e.us));
        else if (e.type === 'fault') faults.push(e.text);
        else if (e.type === 'button') buttons.push(e.button);
      },
      carFor: () => null,
      strip: () => ses.strip,
      profile: () => ses.profileFor('match')
    },
    () => T.conf({ model, ...o.conf }),
    { later: (f: () => void, d: number) => add(f, d) }
  );
  const take = (c: any[]) => c.forEach(x => bind.send(x)); // any: run commands
  function advance(n: number) {
    for (let i = 0; i < n; i++) {
      ms++;
      for (const j of jobs.filter(x => x.at <= ms)) {
        if (j.every) j.at += j.every;
        else jobs.splice(jobs.indexOf(j), 1);
        j.f();
      }
      // a DragPro 3000 sends everything at once, when both cars are through or its limit is over
      if (model === '3000' && started >= 0 && !given) {
        const last = Math.max(
          ...(['L', 'R'] as const).map((l, k) => green(k) + (val(l, 'finish') === 9999999 ? 5000 : val(l, 'finish') / 10))
        );
        if (ms >= started + last) {
          given = true;
          link.feed(bytes(['0', '0', ...ORDER.flatMap(k => [val('L', k), val('R', k)])].join('\r\n') + '\r\n!'));
        }
      }
      const nx = ses.next();
      if (nx !== null && nx <= ms * 1000) take(ses.tick(ms * 1000));
    }
  }
  function stage() {
    take(ses.call(ms * 1000, o.dials ? { ...ses.upcoming(1)[0], dials: o.dials } : null));
    if (ses.run.state === 'called') take(ses.startStaging(ms * 1000));
    advance(1000);
    for (const l of ['L', 'R'] as const) beam[l].p = true;
    advance(1000);
    if (!(o.conf && (o.conf as any).stageMode === 'before')) for (const l of ['L', 'R'] as const) beam[l].s = true; // any: the test's own settings
    advance(1000);
  }
  const go = () => take(ses.go(ms * 1000));
  return { ses, link, bind, take, advance, stage, go, heard, faults, buttons, t: () => ms * 1000 };
}

const CARS = {
  L: { rt: 512, mid1: 2512, mid2: 7512, aux: 9500, speed: 10800, finish: 11512 },
  R: { rt: 430, mid1: 2600, mid2: 7700, aux: 9800, speed: 11000, finish: 11930 }
};
for (const model of ['3000', '500'] as const) {
  test(`DragPro ${model}: staging, reaction times, splits, speed and ET come out exact`, () => {
    const r = rig(model, CARS);
    r.stage();
    assert.equal(r.ses.run.state, 'staged');
    assert.match(r.link.version, /DP/);
    r.go();
    r.advance(9000);
    const d = r.ses.run.result().lanes;
    assert.deepEqual([d.L.rt, d.R.rt], [51200, 43000]);
    assert.deepEqual([d.L.splits.s60, d.L.splits.s660, d.L.splits.s1000], [200000, 700000, 898800]);
    assert.deepEqual([d.L.splits.trapIn, d.R.splits.trapIn], [1028800, 1057000]);
    r.ses.finishCommands();
    const v = r.ses.judge();
    assert.deepEqual([v.perLane.L.et, v.perLane.R.et], [1100000, 1150000]);
    assert.equal(v.winner, 'L');
    assert.ok(v.perLane.L.speed.realMph > 0);
    assert.deepEqual(r.faults, []);
  });
  test(`DragPro ${model}: a handicap and a red light`, () => {
    const r = rig(
      model,
      { L: { rt: 300, finish: 12300 }, R: { rt: -25, finish: 10000 } },
      { profile: { handicap: 'dial' }, dials: { L: 1200000, R: 1000000 } }
    );
    r.stage();
    r.go();
    r.advance(9000);
    const at = r.heard.findIndex(c => c.startsWith('A')),
      last = r.heard.lastIndexOf('N');
    assert.deepEqual(r.heard.slice(at, last), model === '500' ? ['A0,2000', 'A0,2000'] : ['A', '0', '2000']);
    const d = r.ses.run.result().lanes;
    assert.deepEqual([d.L.rt, d.R.rt], [30000, -2500]);
    assert.deepEqual([d.L.red, d.R.red], [false, true]);
    assert.equal(d.R.green - d.L.green, 200000);
    assert.equal(r.ses.judge().winner, 'L');
  });
  test(`DragPro ${model}: a lane that never finishes has no ET, and the other lane keeps its time`, () => {
    const r = rig(model, { L: { rt: 300, finish: 12300 }, R: { rt: 310 } });
    r.stage();
    r.go();
    r.advance(40000);
    const d = r.ses.run.result().lanes;
    assert.equal(d.L.et, 1200000);
    assert.equal(d.R.et, null);
    assert.equal(r.ses.judge().winner, 'L');
  });
  test(`DragPro ${model}: the setup follows the rules and goes out once; an abort cancels the run; the win light goes off again`, () => {
    const r = rig(model, CARS, { profile: { tree: 'pro', proDelayMs: 400, amberMs: 450, maxRunMs: 8000 }, conf: { invertTree: true } });
    r.stage();
    for (const c of ['B4000', 'K4500', 'C70000', 'U0', 'R', 'X', 'I']) assert.equal(r.heard.filter(x => x === c).length, 1, c);
    r.go();
    r.advance(600);
    assert.ok(r.heard.includes('P'));
    r.take(r.ses.abort(r.t(), 'test'));
    r.advance(400);
    assert.deepEqual(r.heard.slice(-2), ['Q', 'O']);
    r.stage();
    assert.equal(r.heard.filter(x => x === 'I').length, 1);
    r.heard.length = 0;
    r.bind.send({ cmd: 'win', lane: 'R', at: 0 });
    r.advance(300);
    assert.deepEqual(r.heard, ['2']);
    r.advance(10300);
    assert.deepEqual(r.heard, ['2', 'O']);
  });
}

test('cars that stage before the stage beam: the prestage beam is both', () => {
  const r = rig('3000', CARS, { conf: { stageMode: 'before' } });
  r.stage();
  assert.equal(r.ses.run.state, 'staged');
  assert.ok(r.heard.includes('S'));
});

test('the connection drops during a run: it is said, and the binding stays quiet after that', () => {
  const r = rig('500', CARS);
  r.stage();
  r.go();
  r.advance(600);
  r.link.close();
  assert.match(r.faults[0], /connection/);
  r.advance(3000);
  assert.equal(r.bind.status().tone, 'warn');
});

test('damaged, foreign and cut messages; the start button; a unit that does not answer', () => {
  const p3 = T.parser('3000'),
    p5 = T.parser('500');
  assert.deepEqual(
    p3.feed(bytes('1\n2\n3\n!')).map((m: any) => m.type),
    ['damaged']
  ); // any: a message
  assert.deepEqual(
    p3.feed(bytes('x\n0\n!')).map((m: any) => m.type),
    ['damaged']
  ); // any: a message
  assert.deepEqual(p3.feed(bytes('!')), []);
  assert.equal(p3.feed(bytes('16\n64\n!'))[0].beams.L.finish, true);
  assert.deepEqual(p5.feed(bytes('noise\r\n@0201123M\r\n')), []);
  assert.deepEqual(p5.feed(bytes('@01021@0102123z\r\n')), [{ type: 'button' }]);
  assert.deepEqual(p5.feed(bytes('@0102123S3=12a\r\n'))[0].type, 'damaged');
  assert.deepEqual(p5.feed(bytes('@0102123S14=99990000\r\n')), [{ type: 'time', lane: 'R', key: 'finish', us: null }]);
  assert.deepEqual(p5.feed(bytes('@0102123TF1,0\r\n'))[0].beams, { L: { finish: true }, R: { finish: false } });
  let ms = 0;
  const l = T.createLink({ every: () => () => {}, now: () => ms });
  l.open('3000', () => {});
  assert.equal(l.silent(), false);
  ms = 3500;
  assert.equal(l.silent(), true);
  l.feed(bytes('0\n0\n!'));
  assert.equal(l.silent(), false);
});

test('the settings are checked field by field', () => {
  assert.deepEqual(T.conf(null), {
    model: '3000',
    stageMode: 'in',
    invertSensors: false,
    invertTree: false,
    mid1: 's60',
    mid2: 's660',
    aux: 's1000'
  });
  const c = T.conf({ model: '900', mid1: 's660', aux: 'finish' });
  assert.deepEqual([c.model, c.mid1, c.mid2, c.aux], ['3000', 's660', '', 's1000']);
});
