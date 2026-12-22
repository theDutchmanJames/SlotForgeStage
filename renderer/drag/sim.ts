// Drag simulator (SlotForge Stage): a virtual strip. Cars have an RT / 60 ft / ET / speed profile with a spread and a chance of a red light, a deslot
// or not showing up; the simulator turns a pass into the sensor events a board would send (creeping into prestage and stage, the launch, every
// split, the trap and the finish, block and clear) and drives a DragRun end to end, or a whole event (qualifying and the ladder). For tests and
// the demo mode; with a seeded random generator (rng) every run is the same every time. Pure: no page, no clock.
// Model (docs/STAGE-TODO.md "Engine decisions"): the time to reach x mm past the stage beam is et × (x / D)^p, D the finish; p follows from the
// car's 60 ft time (about 0.43 for the sample car). The speed trap time comes from the car's speed when it has one. The stage beam releases at
// green + RT; the prestage beam releases 6 ms earlier and a start beam blocks 5 ms earlier (the guide flag passes them first).
const DragSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof DragUnitsLib = node ? require!('./units.js') : root.DragUnits;
  const S: typeof DragStripLib = node ? require!('./strip.js') : root.DragStrip;
  const R: typeof DragRunLib = node ? require!('./run.js') : root.DragRun;
  const E: typeof DragEventsLib = node ? require!('./event.js') : root.DragEvents;
  const P: typeof DragProfileLib = node ? require!('./profile.js') : root.DragProfile;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  // a seeded random generator (mulberry32): the same seed gives the same numbers
  function rng(seed: number) {
    let a = seed >>> 0 || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // a normal draw (mean 0, sd 1), from two uniform draws
  const gauss = (rnd: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());

  interface SimCar {
    entry: Drag.Entry;
    /** mean RT, µs, and its spread (sd) */
    rtUs: number;
    rtSpreadUs: number;
    etUs: number;
    etSpreadUs: number;
    /** 60 ft time (shapes the curve); null: the standard curve */
    s60Us: number | null;
    /** trap speed, real mph (null: from the curve) */
    speedMph: number | null;
    redChance: number;
    deslotChance: number;
    noShowChance: number;
    /** the car goes in deep (past the prestage beam) when it stages */
    deep: boolean;
  }
  // a car from a short description (missing figures: a mid-field 1/24 Pro Stock car)
  function car(o: Partial<SimCar> & { id?: string; name?: string }): SimCar {
    const entry = o.entry || { id: o.id || o.name || 'car', name: o.name || o.id || 'Car' };
    return {
      entry,
      rtUs: ok(o.rtUs) ? o.rtUs : 60000,
      rtSpreadUs: ok(o.rtSpreadUs) ? o.rtSpreadUs : 15000,
      etUs: ok(o.etUs) ? o.etUs : 1100000,
      etSpreadUs: ok(o.etSpreadUs) ? o.etSpreadUs : 8000,
      s60Us: ok(o.s60Us) ? o.s60Us : null,
      speedMph: ok(o.speedMph) ? o.speedMph : null,
      redChance: ok(o.redChance) ? o.redChance : 0,
      deslotChance: ok(o.deslotChance) ? o.deslotChance : 0,
      noShowChance: ok(o.noShowChance) ? o.noShowChance : 0,
      deep: !!o.deep
    };
  }

  interface SimPass {
    noShow: boolean;
    rt: number;
    et: number;
    /** per timed beam: block and clear, µs after the stage release */
    blocks: Partial<Record<Drag.Role, number>>;
    clears: Partial<Record<Drag.Role, number>>;
    /** µs after the stage release at which the car leaves the slot (null: it does not) */
    deslotAt: number | null;
  }
  // one pass of a car on a lane of a strip (fixed: figures to use instead of drawing them)
  function pass(
    c: SimCar,
    strip: Drag.Strip,
    lane: Drag.Lane,
    rnd: () => number,
    fixed: Partial<Pick<SimPass, 'rt' | 'et' | 'deslotAt' | 'noShow'>> = {}
  ): SimPass {
    const noShow = fixed.noShow ?? rnd() < c.noShowChance;
    let rt = fixed.rt ?? Math.round(c.rtUs + c.rtSpreadUs * gauss(rnd));
    if (fixed.rt === undefined) {
      if (rnd() < c.redChance) rt = -Math.round(1000 + 30000 * rnd());
      else rt = Math.max(0, rt);
    }
    const et = fixed.et ?? Math.max(100000, Math.round(c.etUs + c.etSpreadUs * gauss(rnd)));
    const fin = S.posOf(strip, lane, 'finish') || S.timedMm(strip);
    const x60 = S.posOf(strip, lane, 's60') ?? U.scaleFtToMm(60, strip.scale);
    const p = c.s60Us && c.s60Us < c.etUs ? Math.log(c.s60Us / c.etUs) / Math.log(x60 / fin) : 0.43;
    const tAt = (x: number) => Math.round(et * Math.pow(Math.max(0, x) / fin, p));
    const vAt = (x: number) => (fin / (p * et)) * Math.pow(Math.max(1, x) / fin, 1 - p); // mm per µs
    const blocks: Partial<Record<Drag.Role, number>> = {},
      clears: Partial<Record<Drag.Role, number>> = {};
    const vFin = c.speedMph ? U.mphToMmps(c.speedMph) / U.US : vAt(fin);
    for (const b of S.beamsOf(strip, lane)) {
      if (!S.isTimed(b.role)) continue;
      let t = b.role === 'finish' ? et : tAt(b.posMm);
      if (b.role === 'trapIn' && c.speedMph) t = Math.round(et - (fin - b.posMm) / vFin);
      blocks[b.role] = t;
      clears[b.role] = t + Math.round(strip.carLengthMm / (b.role === 'finish' || b.role === 'trapIn' ? vFin : vAt(b.posMm)));
    }
    // keep the beams in order (a trap from the speed must stay after the split before it)
    const order = S.beamsOf(strip, lane).filter(b => ok(blocks[b.role]));
    for (let i = 1; i < order.length; i++) {
      const a = blocks[order[i - 1].role]!,
        r = order[i].role;
      if (blocks[r]! <= a) blocks[r] = a + 1;
    }
    const deslotAt = fixed.deslotAt !== undefined ? fixed.deslotAt : rnd() < c.deslotChance ? Math.round(et * (0.15 + 0.7 * rnd())) : null;
    return { noShow, rt, et, blocks, clears, deslotAt };
  }

  // the sensor events of a launch and pass: the stage release at `release`, everything else from there
  function passEvents(sp: SimPass, strip: Drag.Strip, lane: Drag.Lane, release: number, o: { deep?: boolean } = {}): Drag.SensorEvent[] {
    const out: Drag.SensorEvent[] = [];
    const st = S.stageRole(strip, lane),
      pre = S.prestageRole(strip, lane);
    if (pre && !o.deep) out.push({ lane, role: pre, edge: 'clear', us: release - 6000 });
    if (S.has(strip, lane, 'start') && st !== 'start') out.push({ lane, role: 'start', edge: 'block', us: release - 5000 });
    if (st) out.push({ lane, role: st, edge: 'clear', us: release });
    if (S.has(strip, lane, 'guard')) out.push({ lane, role: 'guard', edge: 'block', us: release + 3000 });
    for (const role of Object.keys(sp.blocks) as Drag.Role[]) {
      const b = sp.blocks[role]!;
      if (sp.deslotAt !== null && b >= sp.deslotAt) continue;
      out.push({ lane, role, edge: 'block', us: release + b });
      if (ok(sp.clears[role]) && (sp.deslotAt === null || sp.clears[role]! < sp.deslotAt))
        out.push({ lane, role, edge: 'clear', us: release + sp.clears[role]! });
    }
    return out.sort((a, b) => a.us - b.us);
  }
  // the staging events of a car: prestage at `at`, stage `gap` later (deep: then off the prestage beam)
  function stagingEvents(strip: Drag.Strip, lane: Drag.Lane, at: number, gap: number, deep = false): Drag.SensorEvent[] {
    const out: Drag.SensorEvent[] = [];
    const st = S.stageRole(strip, lane),
      pre = S.prestageRole(strip, lane);
    if (pre) out.push({ lane, role: pre, edge: 'block', us: at });
    if (st) out.push({ lane, role: st, edge: 'block', us: at + gap });
    if (pre && deep) out.push({ lane, role: pre, edge: 'clear', us: at + gap + 200000 });
    return out;
  }

  // drives one run end to end: call, staging, the tree (director / auto / countdown), the passes, deslots by the director, the verdict.
  // cars: { L, R } (one missing: a single run). The run's own timers are honoured through next()/tick().
  function drive(
    run: ReturnType<typeof R.create>,
    cars: Partial<Record<Drag.Lane, SimCar | null>>,
    rnd: () => number,
    o: {
      t0?: number;
      dials?: Partial<Record<Drag.Lane, number | null>>;
      /** the board reports the real green times (treeGreen) */
      board?: boolean;
      fixed?: Partial<Record<Drag.Lane, Partial<Pick<SimPass, 'rt' | 'et' | 'deslotAt' | 'noShow'>>>>;
      directorMs?: number;
    } = {}
  ) {
    const strip = run.strip,
      t0 = o.t0 || 0,
      dirUs = Math.round((o.directorMs ?? 800) * 1000);
    const queue: { at: number; kind: 'sensor' | 'green' | 'deslot' | 'go' | 'open'; ev?: Drag.SensorEvent; lane?: Drag.Lane }[] = [];
    const push = (q: (typeof queue)[number]) => {
      queue.push(q);
      queue.sort((a, b) => a.at - b.at || (a.kind === 'sensor' ? 0 : 1) - (b.kind === 'sensor' ? 0 : 1));
    };
    const commands: Drag.Command[] = [];
    const passes: Partial<Record<Drag.Lane, SimPass>> = {};
    const pair: Drag.Pair = {};
    for (const l of LANES) if (cars[l]) pair[l] = cars[l]!.entry;
    for (const l of LANES) if (cars[l]) passes[l] = pass(cars[l]!, strip, l, rnd, (o.fixed && o.fixed[l]) || {});
    const take = (c: Drag.Command[]) => {
      for (const cmd of c) {
        commands.push(cmd);
        if (cmd.cmd === 'tree')
          for (const l of LANES) {
            const sp = passes[l],
              g = cmd.greens[l];
            if (!sp || sp.noShow || !ok(g)) continue;
            if (o.board) push({ at: g, kind: 'green', lane: l });
            const release = g + sp.rt;
            for (const ev of passEvents(sp, strip, l, Math.max(release, cmd.start + 1000), { deep: !!cars[l]!.deep }))
              push({ at: ev.us, kind: 'sensor', ev });
            if (sp.deslotAt !== null) push({ at: release + sp.deslotAt + 300000, kind: 'deslot', lane: l });
          }
      }
    };
    take(run.call(pair, t0, o.dials));
    const open = run.profile.startBy === 'director' ? t0 + 500000 : t0;
    if (run.profile.startBy === 'director') push({ at: open, kind: 'open' });
    for (const l of LANES) {
      const sp = passes[l];
      if (!sp || sp.noShow) continue;
      const at = open + 300000 + Math.round(2000000 * rnd()),
        gap = 200000 + Math.round(800000 * rnd());
      for (const ev of stagingEvents(strip, l, at, gap, cars[l]!.deep)) push({ at: ev.us, kind: 'sensor', ev });
    }
    let goPlanned = false,
      now = t0;
    for (let guard = 0; guard < 10000; guard++) {
      const st = run.state;
      if (st === 'finished' || st === 'review' || st === 'judged' || st === 'aborted') break;
      // the director starts the tree a moment after both cars are staged
      // (or, with nothing left to wait for, starts it anyway: a car that never shows up)
      const stuck = !queue.length && run.next() === null && (st === 'prestage' || st === 'staged');
      if (!goPlanned && ((run.profile.startBy === 'director' && st === 'staged') || stuck)) {
        goPlanned = true;
        push({ at: now + dirUs, kind: 'go' });
      }
      const nx = run.next(),
        q = queue[0];
      if (!q && nx === null) break;
      if (q && (nx === null || q.at <= nx)) {
        queue.shift();
        now = q.at;
        if (q.kind === 'sensor') take(run.sensor(q.ev!));
        else if (q.kind === 'green') take(run.treeGreen(q.lane!, q.at));
        else if (q.kind === 'deslot') take(run.deslot(q.lane!, q.at));
        else if (q.kind === 'open') take(run.startStaging(q.at));
        else if (q.kind === 'go') take(run.go(q.at, { force: true }));
        take(run.tick(q.at));
      } else {
        const c = run.tick(nx!);
        take(c);
        if (nx! <= now && !c.length && run.next() === nx) break; // (a timer that does not move on: never spin)
        now = Math.max(now, nx!);
      }
    }
    // the trailing events (finish clears for carLength speed) before the verdict
    for (const q of queue) if (q.kind === 'sensor') take(run.sensor(q.ev!));
    if (run.state === 'review') take(run.resolve(run.next() ?? 0));
    const j = run.judge({ dials: o.dials });
    take(j.commands);
    return { verdict: j.verdict, result: run.result(), commands, passes };
  }
  // a new run with this profile and strip, driven end to end
  function runPair(
    cars: Partial<Record<Drag.Lane, SimCar | null>>,
    o: {
      profile?: Partial<Drag.Profile>;
      strip?: Partial<Drag.Strip>;
      rnd: () => number;
      dials?: Partial<Record<Drag.Lane, number | null>>;
      board?: boolean;
      fixed?: Partial<Record<Drag.Lane, Partial<Pick<SimPass, 'rt' | 'et' | 'deslotAt' | 'noShow'>>>>;
      id?: string;
    }
  ) {
    const run = R.create({ id: o.id, profile: o.profile, strip: o.strip, rnd: o.rnd });
    return { run, ...drive(run, cars, o.rnd, o) };
  }

  // a whole event: qualifying sessions, then the eliminations ladder from the field. cars: one SimCar per entrant (entry order).
  function event(o: {
    cars: SimCar[];
    profile?: Partial<Drag.Profile>;
    strip?: Partial<Drag.Strip>;
    rnd: () => number;
    sessions?: number;
    field?: number;
    dialMarginUs?: number;
  }) {
    const profile = P.clean(o.profile),
      strip = S.clean(o.strip || S.SAMPLE);
    const byId: Record<string, SimCar> = Object.fromEntries(o.cars.map(c => [c.entry.id, c]));
    const entries = o.cars.map(c => c.entry);
    const passes: { entryId: string; session: number; et: number | null; speedMmps: number | null; rt: number | null; fouls: string[] }[] =
      [];
    let runs = 0,
      reruns = 0;
    const sessions = Math.max(1, o.sessions ?? 3);
    for (let s = 1; s <= sessions; s++)
      for (const pr of E.sessionPairs(entries, s)) {
        const cars: Partial<Record<Drag.Lane, SimCar | null>> = { L: pr.L ? byId[pr.L.id] : null, R: pr.R ? byId[pr.R.id] : null };
        const qProfile = { ...profile, handicap: 'none' as const, breakout: false, byeRun: 'mustStage' as const };
        const r = runPair(cars, { profile: qProfile, strip, rnd: o.rnd, id: `q${s}-${runs}` });
        runs++;
        for (const l of LANES) {
          const e = pr[l],
            v = r.verdict && r.verdict.perLane[l];
          if (!e || !v) continue;
          passes.push({
            entryId: e.id,
            session: s,
            et: v.et,
            speedMmps: v.speed ? v.speed.mmps : null,
            rt: v.rt,
            fouls: v.fouls.filter(f => f !== 'redLight')
          });
        }
      }
    const qualifying = E.qualify(entries, passes, profile, { field: o.field });
    const seeds = qualifying.rows.filter(r => r.inField).map(r => r.entryId);
    let ladder = E.createLadder(seeds, profile);
    // bracket: everyone dials their best qualifying ET (minus a margin)
    if (profile.handicap === 'dial')
      for (const row of qualifying.rows)
        if (row.inField && row.best && ok(row.best.et)) ladder = E.setDial(ladder, row.entryId, 1, row.best.et - (o.dialMarginUs ?? 5000));
    const elim: { pairId: string; verdict: Drag.Verdict | null; lanes: { L: string | null; R: string | null } }[] = [];
    for (let guard = 0; guard < 500 && !E.done(ladder); guard++) {
      const open = E.nextPairs(ladder);
      if (!open.length) break;
      const p = open[0];
      const lanes = E.lanesFor(ladder, p.id),
        dials = profile.handicap === 'none' ? undefined : E.dialsFor(ladder, p.id);
      const cars: Partial<Record<Drag.Lane, SimCar | null>> = { L: lanes.L ? byId[lanes.L] : null, R: lanes.R ? byId[lanes.R] : null };
      const entryWithDial = (l: Drag.Lane) =>
        cars[l] ? { ...cars[l]!, entry: { ...cars[l]!.entry, dialUs: dials ? dials[l] : cars[l]!.entry.dialUs } } : null;
      const r = runPair({ L: entryWithDial('L'), R: entryWithDial('R') }, { profile, strip, rnd: o.rnd, dials, id: `e-${p.id}-${p.runs}` });
      runs++;
      if (r.verdict && r.verdict.rerun) reruns++;
      elim.push({ pairId: p.id, verdict: r.verdict, lanes: { L: lanes.L, R: lanes.R } });
      ladder = E.record(ladder, p.id, r.verdict || { winner: null, reason: 'rerun', rerun: true }, { L: lanes.L, R: lanes.R });
    }
    return { qualifying, passes, ladder, champion: E.champion(ladder), standings: E.standings(ladder), elim, runs, reruns };
  }

  const api = { rng, gauss, car, pass, passEvents, stagingEvents, drive, runPair, event };
  root.DragSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragSim: typeof DragSimLib;
