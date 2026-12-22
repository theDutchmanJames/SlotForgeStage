// SlotForge Stage timing sources (renderer/dragsources.ts, devices.ts) with a drag session: the virtual SlotForge Stage board (stagesim.ts, the
// protocol of stagelink.ts) runs the tree and times the beams; board µs map to the app clock; the reaction time and the ET come out exact; a red
// light, the win light; manual entry and the finish judge through the app's own tree; the registry and the choice of source.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const g: any = globalThis; // any: the page globals the modules read
g.StageLink = require('../renderer/stagelink.js');
g.StageSim = require('../renderer/stagesim.js');
g.DragStrip = require('../renderer/drag/strip.js');
g.Hardware = require('../renderer/hardware.js');
const Devices = require('../renderer/devices.js');
g.Devices = Devices;
const Sources = require('../renderer/dragsources.js');
const Session = require('../renderer/drag/session.js');
const S = g.DragStrip;

const strip = S.create({ id: 'clubhouse', name: 'Clubhouse Strip', scale: 24, timedFt: 660 });
const entrants = [
  { id: 'a', name: 'Jeroen Bakker' },
  { id: 'b', name: 'Sanne de Vries' }
];

// a session on the virtual board with a fake clock (ms); advance() moves time 1 ms at a time
function rig(profile: Record<string, unknown> = {}) {
  let ms = 1000;
  const now = () => ms;
  const sim = g.StageSim.createSim({ now, board: 'mega', layout: g.StageLink.layout('mega') });
  const link = g.StageLink.createLink({ now, board: 'mega' });
  sim.onData((b: Uint8Array) => link.feed(b));
  link.setSender((b: Uint8Array) => sim.write(b));
  link.setConnected(true);
  sim.start();
  const ses = Session.create({ kind: 'testTune', steps: ['testTune'], strip, entrants, profile });
  const later: { at: number; f: () => void }[] = [];
  const sent: any[] = []; // any: the commands the run gave
  const bind = Sources.boardBinding(
    link,
    {
      lanes: () => (ses.plan ? ['L', 'R'].filter(l => ses.plan.lanes[l]) : []),
      now: () => ms * 1000,
      emit: (e: any) => {
        // any: a source event
        if (e.type === 'sensor') take(ses.sensor(e.ev));
        else if (e.type === 'green') take(ses.treeGreen(e.lane, e.us));
      },
      carFor: () => ({ etMs: 1100, rtMs: 50 }),
      strip: () => ses.strip,
      profile: () => ses.profileFor('testTune')
    },
    { sim, name: 'Virtual strip', later: (d: number, f: () => void) => later.push({ at: ms + d, f }) }
  );
  function take(c: any[]) {
    // any: run commands
    for (const x of c) {
      sent.push(x);
      bind.send(x);
    }
  }
  function advance(n: number) {
    for (let i = 0; i < n; i++) {
      ms += 1;
      sim.tick();
      for (const x of later.filter(y => y.at <= ms)) {
        later.splice(later.indexOf(x), 1);
        x.f();
      }
      const nx = ses.next();
      if (nx !== null && nx <= ms * 1000) take(ses.tick(ms * 1000));
    }
  }
  return { ses, sim, link, bind, take, advance, sent, t: () => ms * 1000 };
}

test('the virtual board runs the tree: exact reaction times and ETs, the win light', () => {
  const R = rig({ tree: 'pro' });
  R.advance(300); // (a few ticks: the board clock is known)
  R.bind.force({ lane: 'L', rtMs: 40, etMs: 1087.4 });
  R.bind.force({ lane: 'R', rtMs: 71, etMs: 1081.2 });
  R.take(R.ses.call(R.t()));
  R.take(R.ses.startStaging(R.t()));
  R.advance(1600); // (the cars stage)
  assert.equal(R.ses.run.state, 'staged');
  R.take(R.ses.go(R.t()));
  R.advance(2500);
  const v = R.ses.judge();
  assert.ok(v, 'the run is judged');
  assert.equal(v.perLane.L.rt, 40000);
  assert.equal(v.perLane.R.rt, 71000);
  assert.equal(v.perLane.L.et, 1087400);
  assert.equal(v.perLane.R.et, 1081200);
  assert.equal(v.winner, 'L');
  assert.equal(v.reason, 'holeshot');
  // the trap speed fits the run: above the average speed over the strip, below 3 times it (it was 58 mph on a 17 mph run)
  const avg = S.timedMm(strip) / 1.0874;
  assert.ok(v.perLane.L.speed.mmps > avg && v.perLane.L.speed.mmps < 3 * avg, String(v.perLane.L.speed.mmps));
  assert.ok(v.perLane.L.splits.s60 < v.perLane.L.splits.s330 && v.perLane.L.splits.s330 < v.perLane.L.et);
  assert.equal(R.ses.run.result().lanes.L.greenFrom, 'board');
  assert.ok(R.sent.some((c: { cmd: string; lane: string }) => c.cmd === 'win' && c.lane === 'L'));
  R.advance(20);
  assert.equal(R.sim.win.L, true, 'the board lit the win light');
  const a = R.ses.accept(R.t());
  assert.equal(a.passes.length, 2);
  assert.ok(a.passes[0].beams.length >= 6);
});

test('a red light on the virtual board: the board reports it and the engine judges it', () => {
  const R = rig({ tree: 'full' });
  R.advance(300);
  R.bind.force({ lane: 'L', rtMs: -12, etMs: 1100 });
  R.bind.force({ lane: 'R', rtMs: 60, etMs: 1120 });
  R.take(R.ses.call(R.t()));
  R.take(R.ses.startStaging(R.t()));
  R.advance(1600);
  R.take(R.ses.go(R.t()));
  R.advance(3500);
  const v = R.ses.judge();
  assert.ok(v);
  assert.equal(v.perLane.L.rt, -12000);
  assert.deepEqual(v.perLane.L.fouls, ['redLight']);
  assert.equal(v.winner, 'R');
  assert.equal(v.reason, 'redLight');
});

test('manual entry and the finish judge go through the app tree', () => {
  const ses = Session.create({ kind: 'testTune', steps: ['testTune'], strip, entrants });
  const ctx = {
    lanes: () => ['L', 'R'],
    now: () => 0,
    emit: (e: any) => e.type === 'sensor' && ses.sensor(e.ev), // any: a source event
    carFor: () => null,
    strip: () => ses.strip,
    profile: () => ses.profile
  };
  const man = Sources.appBinding(ctx, { name: 'Manual entry', leaveAtGreen: false, manual: true });
  const T = Math.round(performance.now() * 1000);
  const send = (c: any[]) => c.forEach((x: any) => man.send(x)); // any: run commands
  send(ses.call(T));
  send(ses.startStaging(T));
  assert.equal(ses.run.state, 'staged', 'the cars count as staged');
  send(ses.go(T + 1000, { force: true }));
  man.manual({ L: { rt: 43000, et: 1087400, mph: 24.61 }, R: { rt: 71000, et: 1081200, mph: 24.93 } }, T + 1000);
  ses.finishCommands();
  const v = ses.judge();
  assert.equal(v.perLane.L.rt, 43000);
  assert.equal(v.perLane.L.et, 1087400);
  assert.ok(Math.abs(v.perLane.L.speed.realMph - 24.61) < 0.05);
  assert.equal(v.reason, 'holeshot');
  ses.accept(T + 5e6);

  const judge = Sources.appBinding(ctx, { name: 'Finish judge', leaveAtGreen: false, finishKeys: true });
  const send2 = (c: any[]) => c.forEach((x: any) => judge.send(x)); // any: run commands
  const T2 = T + 10e6;
  send2(ses.call(T2));
  send2(ses.startStaging(T2));
  send2(ses.go(T2, { force: true }));
  const green = ses.run.result().lanes.L.green;
  // (leaveAtGreen is off here, so the leave edges are given as the source would at the green)
  for (const l of ['L', 'R']) ses.sensor({ lane: l, role: 'stage', edge: 'clear', us: green });
  assert.equal(judge.press('L', green + 1100000), true);
  assert.equal(judge.press('R', green + 1150000), true);
  ses.finishCommands();
  const v2 = ses.judge();
  assert.equal(v2.perLane.L.et, 1100000);
  assert.equal(v2.winner, 'L');
});

test('the registry: every drag source, the choice of source and the timing hardware list', () => {
  const ids = Devices.all().map((d: { id: string }) => d.id);
  assert.deepEqual(ids, ['stage', 'virtual', 'trackmate', 'plugin', 'treeonly', 'manual', 'judge']);
  assert.equal(Devices.chosen({}), 'virtual', 'nothing chosen: the virtual strip');
  assert.equal(Devices.chosen({ timingHw: 'mega' }), 'virtual', 'a lap board is not a drag source');
  assert.equal(Devices.chosen({ timingHw: 'manual' }), 'manual');
  assert.ok(
    g.Hardware.TIMING.some((t: string[]) => t[0] === 'judge'),
    'the sources join the timing hardware choice'
  );
  assert.equal(g.Hardware.timingChosen({ timingHw: 'stage' }), 'stage');
  for (const d of Devices.all()) {
    assert.ok(d.name && d.sub && d.note, d.id);
    assert.equal(typeof d.bind, 'function');
  }
  assert.equal(Devices.get('trackmate').caps.rt, false, 'TrackMate is ET only');
  assert.equal(Devices.get('treeonly').caps.et, false, 'tree only has no ET');
});

test('the choice of timing hardware: only what can time a pass, a retired board falls back with words, and ready asks the source', () => {
  const ids = g.Hardware.TIMING.map((t: string[]) => t[0]);
  assert.ok(!ids.includes('mega') && !ids.includes('none'), ids.join());
  assert.deepEqual(
    [...ids].sort(),
    Devices.all()
      .map((d: { id: string }) => d.id)
      .sort()
  );
  for (const id of ['virtual', 'treeonly', 'manual', 'judge']) {
    assert.equal(Devices.ready(id), true, id);
    assert.equal(g.Hardware.timingChosen({ timingHw: id }), id);
    assert.equal(Devices.notice({ timingHw: id }), '');
  }
  for (const id of ['stage', 'trackmate', 'plugin', 'nothing']) assert.equal(Devices.ready(id), false, id);
  g.Trackmate = { link: { connected: true } };
  assert.equal(Devices.ready('trackmate'), true);
  delete g.Trackmate;
  assert.equal(Devices.chosen({ timingHw: 'mega', mgBoard: 'nano' }), 'virtual');
  assert.match(Devices.notice({ timingHw: 'mega', mgBoard: 'nano' }), /SlotForge Nano \(lap sketch\).*SlotForge Stage sketch.*simulated/);
  assert.match(Devices.notice({ timingHw: 'phidget' }), /^Phidget/);
  assert.equal(Devices.notice({}), '', 'nothing chosen yet is no fault');
});
