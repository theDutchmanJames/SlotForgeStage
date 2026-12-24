// Drag run (SlotForge Stage): one pair (or a single) on the strip, from the call to the verdict. The staging state machine, the tree start (director,
// auto-start or countdown), the timing (RT, splits, ET, speed from the board's µs timestamps) and the fouls (red light, overshoot, deslot, staging
// limits, courtesy staging). It has no clock of its own: every call passes the time in (µs on the app clock, the same clock as the sensor events),
// and the caller calls tick(t) at next() (a timer in the page, the simulator in tests). Every call returns the commands for the hardware and the
// screens (Drag.Command: tree, treeAbort, power, win, state, foul); snapshot(t) is what the screens show. Pure: no page, no devices.
//
// States: idle → called → prestage → staged → armed → tree → running → finished → judged, plus review (the director has to look) and aborted.
// Per lane: prestaged, staged, deep, rolledOut, red, green, leave, the first block of every timed beam, finished, deslot, dq, noShow, noStart.
//
// Choices where ENGINE-SPEC.md is silent (docs/ENGINE-DECISIONS.md):
// - Staging opens with startStaging() (startBy director) or at once at call() (auto, countdown). The shot clock runs from staging open.
// - Staging bulbs follow the beams: prestaged = on the prestage beam or past it onto the stage beam; staged = on the stage beam (and not rolled out);
//   deep = staged while the prestage beam is clear again. deepStage 'notAllowed': a deep car does not count as staged until it backs up.
// - Overshoot (staging open, before the tree): the start beam (when the strip has one besides the stage beam) or any timed beam blocks, or the stage beam
//   clears while the car is deep (it went through forward). 'dq' disqualifies; 'recoverable' shows a temporary red until the car is back on the stage or
//   prestage beam, and is a red light if it is still through when the tree starts. Without a prestage or start beam a stage beam that clears is a
//   car backing out (the engine cannot tell the direction).
// - Auto-start: arms when the arm condition holds; the tree starts max(stageHoldMs, a random draw in randomDelayMs) after the last car staged (one
//   draw per arming), or autoTimeoutMs after arming if a car is still not staged. Losing the arm condition disarms. Countdown: countdownMs after the
//   last car staged. Director: go(t). A lane not staged when the tree starts is red (prestaged) or a no-show (never prestaged).
// - The leave moment per etStart: start trigger = first start block, prestage release = first prestage clear, stage release = first stage clear, all
//   from the tree start. A strip without that beam (or a car already off the prestage beam when the tree starts) falls back by sensor count as in
//   research.md §2: start beam → start trigger, two staging beams → prestage release, else stage release. A missed leave edge: the guard beam (guardBeam),
//   then any other leave edge (warning 'leaveFallback'). Edges are kept as lists and the first one at or after the tree start (a timed beam: at or
//   after the leave) counts, so events that arrive out of order give the same result and a stray block before the leave does not hide the real one.
// - lockoutMs: a beam edge within the lockout after a counted edge of the same beam and kind is a bounce. For carLength speed the finish block lasts
//   until the last finish clear within the lockout after the first one (bounces at the tail end).
// - A red light is a leave before the lane's green (minus redToleranceMs); the board's treeGreen replaces the computed green and re-checks it.
//   It may come ahead of time (the due green of every lane, as soon as the board says when its tree started: also for a lane that goes red and so
//   never lights its green), and again when the green really lit.
// - A lane is done when it finished, deslotted, is disqualified or out, or timed out (maxRunMs after its green): never left = noStart; left = deslot
//   (timeout), unless it passed the last beam before the finish (a missed finish beam: problem 'finishMissed', review). A lane whose power was cut
//   for a foul is done at once (it gets no timeout deslot on top of its foul, so first-or-worse stays fair). A source that can not cut the power
//   (opts.cuts 'none') lets the car run on: its finish still counts, up to the timeout. 'typed': the whole slip comes in at once, before the next tick.
// - review instead of finished when a lane has a problem: finished without a leave time ('noLeave'), an ET outside etWindow ('etWindow'), a missed
//   finish ('finishMissed'). resolve() accepts the run as it is (finished), the director can first deslot() or dq() a lane, or abort() for a rerun.
// - Deslot (director button) before the tree is ignored (warning): the car is put back. After the lane finished it is kept as deslotAfterFinish
//   (the judge counts it per the profile).
// - Repair pause (pause/resume): stops the shot clock, the limits and the auto-start; it ends by itself after repairPauseMs.
// - An event may carry more than a beam sees (DragRunEvent, from a source that types or makes up its beams): noRt / noEt = the lane has no reaction
//   time / no ET (they stay null; the moments still give the order), speedMmps = the speed that was given (null: none, and none is worked out).
interface DragRunEvent extends Drag.SensorEvent {
  noRt?: boolean;
  noEt?: boolean;
  speedMmps?: number | null;
}
const DragRunLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const P: typeof DragProfileLib = node ? require!('./profile.js') : root.DragProfile;
  const S: typeof DragStripLib = node ? require!('./strip.js') : root.DragStrip;
  const T: typeof DragTreeLib = node ? require!('./tree.js') : root.DragTree;
  const J: typeof DragJudgeLib = node ? require!('./judge.js') : root.DragJudge;
  const U: typeof DragUnitsLib = node ? require!('./units.js') : root.DragUnits;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const TIMED: Drag.Role[] = ['s60', 's330', 's660', 's1000', 'trapIn', 'finish'];
  const STAGING_STATES = ['called', 'prestage', 'staged', 'armed'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const ms = (v: number) => Math.round(v * 1000); // ms → µs

  interface LaneState {
    entry: Drag.Entry;
    blocked: Partial<Record<Drag.Role, boolean>>;
    prestaged: boolean;
    staged: boolean;
    deep: boolean;
    everPrestaged: boolean;
    everStaged: boolean;
    prestagedAt: number | null;
    stagedAt: number | null;
    rolledOut: boolean;
    rolledOutAt: number | null;
    stagedAtTree: boolean;
    prestageAtTree: boolean;
    red: boolean;
    redWhy: 'early' | 'notStaged' | 'rollout' | null;
    green: number | null;
    greenFrom: 'board' | 'computed' | null;
    /** every counted edge of each beam and kind from the tree start ('stage:clear', 's60:block' ...), and every finish clear */
    edges: Record<string, number[]>;
    lastCounted: Record<string, number>;
    finishClears: number[];
    finished: boolean;
    finishAt: number | null;
    deslot: boolean;
    deslotAt: number | null;
    deslotWhy: 'director' | 'timeout' | null;
    deslotAfterFinish: boolean;
    dq: boolean;
    dqWhy: string | null;
    noShow: boolean;
    noStart: boolean;
    cut: boolean;
    /** null: not known yet (the run before may have left it on) */
    powered: boolean | null;
    noRt: boolean;
    noEt: boolean;
    /** the speed the source gave (undefined: it is worked out from the beams) */
    givenSpeed: number | null | undefined;
    done: boolean;
    courtesy: number;
    warnings: string[];
    problems: string[];
    powerOffAt: number | null;
  }

  function create(
    opts: {
      id?: string;
      profile?: Partial<Drag.Profile> | null;
      strip?: Partial<Drag.Strip> | null;
      rnd?: () => number;
      /** what a foul does to the lane: its power really goes off (the default), nothing, or nothing and the figures are typed */
      cuts?: 'power' | 'none' | 'typed';
    } = {}
  ) {
    const cuts = opts.cuts || 'power';
    const profile = P.clean(opts.profile),
      strip = S.clean(opts.strip),
      rnd = opts.rnd || Math.random;
    const maxRun = profile.maxRunMs > 0 ? ms(profile.maxRunMs) : S.maxRunUs(strip);
    let state = 'idle';
    let seen = 0; // (the latest moment a call told us about: a green that is still to come is no such moment)
    let calledAt: number | null = null,
      openAt: number | null = null,
      treeStart: number | null = null,
      schedule: Drag.Schedule | null = null,
      armedAt: number | null = null,
      armDelay = 0,
      treeAt: number | null = null,
      paused = false,
      held = false, // (a pause for the call button of a lane: it does not end by itself)
      pausedAt: number | null = null,
      pausedTotal = 0,
      resumedAt = 0,
      aborted = false,
      abortWhy: string | null = null,
      verdict: Drag.Verdict | null = null,
      dials: Partial<Record<Drag.Lane, number | null>> = {};
    const events: Drag.SensorEvent[] = [];
    const lanes: Partial<Record<Drag.Lane, LaneState>> = {};
    const active = () => LANES.filter(l => lanes[l] && !lanes[l]!.dq && !lanes[l]!.noShow);
    const present = () => LANES.filter(l => lanes[l]);
    const stagingPhase = () => STAGING_STATES.includes(state);
    const running = () => state === 'tree' || state === 'running';
    const lockout = (role: Drag.Role) => ms(profile.lockoutMs[role] || 0);

    function newLane(entry: Drag.Entry): LaneState {
      return {
        entry,
        blocked: {},
        prestaged: false,
        staged: false,
        deep: false,
        everPrestaged: false,
        everStaged: false,
        prestagedAt: null,
        stagedAt: null,
        rolledOut: false,
        rolledOutAt: null,
        stagedAtTree: false,
        prestageAtTree: false,
        red: false,
        redWhy: null,
        green: null,
        greenFrom: null,
        edges: {},
        lastCounted: {},
        finishClears: [],
        finished: false,
        finishAt: null,
        deslot: false,
        deslotAt: null,
        deslotWhy: null,
        deslotAfterFinish: false,
        dq: false,
        dqWhy: null,
        noShow: false,
        noStart: false,
        cut: false,
        powered: null,
        noRt: false,
        noEt: false,
        givenSpeed: undefined,
        done: false,
        courtesy: 0,
        warnings: [],
        problems: [],
        powerOffAt: null
      };
    }
    const setState = (s: string, at: number, out: Drag.Command[]) => {
      if (state === s) return;
      state = s;
      out.push({ cmd: 'state', state: s, at });
    };
    const power = (lane: Drag.Lane, on: boolean, at: number, out: Drag.Command[]) => {
      const L = lanes[lane];
      if (!L || L.powered === on) return;
      L.powered = on;
      out.push({ cmd: 'power', lane, on, at });
    };
    const powerAtCall = profile.powerOn === 'always' && profile.launch !== 'relay';
    const powerAtStage = profile.powerOn === 'atStage' && profile.launch !== 'relay';
    const foul = (lane: Drag.Lane, what: string, at: number, out: Drag.Command[]) => {
      out.push({ cmd: 'foul', lane, foul: what, at });
      if (profile.cutOnFoul) {
        lanes[lane]!.cut = true;
        power(lane, false, at, out);
      }
    };

    // ---- the call and staging ----
    function call(pair: Drag.Pair, t: number, dialIns?: Partial<Record<Drag.Lane, number | null>> | null): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (state !== 'idle') return out;
      for (const l of LANES) {
        const e = pair && pair[l];
        if (e && typeof e === 'object' && e.id !== undefined) lanes[l] = newLane(e);
      }
      dials = {};
      for (const l of present()) {
        const d = dialIns && dialIns[l] !== undefined ? dialIns[l] : lanes[l]!.entry.dialUs;
        dials[l] = ok(d) && d > 0 ? d : null;
      }
      calledAt = t;
      setState('called', t, out);
      // off for certain, whatever the run before left on; also a lane without a car. (Power at staging that opens right now: no click off and on.)
      for (const l of LANES) if (!lanes[l]) out.push({ cmd: 'power', lane: l, on: false, at: t });
      for (const l of present()) {
        if (powerAtCall) power(l, true, t, out);
        else if (!powerAtStage || profile.startBy === 'director') power(l, false, t, out);
      }
      if (profile.startBy !== 'director') out.push(...startStaging(t));
      return out;
    }
    function startStaging(t: number): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (state !== 'called') return out;
      openAt = t;
      setState('prestage', t, out);
      if (powerAtStage) for (const l of present()) power(l, true, t, out);
      for (const l of present()) restage(l, t, null, out);
      updateStaging(t, out);
      return out;
    }

    // the staging state of a lane from its beams (edge: the event that changed it, null when only re-reading)
    function restage(lane: Drag.Lane, t: number, ev: Drag.SensorEvent | null, out: Drag.Command[]) {
      const L = lanes[lane]!;
      if (L.dq || L.noShow) return;
      const pre = S.prestageRole(strip, lane),
        st = S.stageRole(strip, lane);
      const onPre = !!(pre && L.blocked[pre]),
        onSt = !!(st && L.blocked[st]);
      const through =
        (st !== 'start' && !!L.blocked.start) ||
        TIMED.some(r => L.blocked[r]) ||
        (!!ev && ev.role === st && ev.edge === 'clear' && L.deep && !!pre && !onPre);
      if (state !== 'called' && through && !L.rolledOut) {
        if (profile.overshoot === 'dq') {
          disqualify(lane, 'overshoot', t, out);
          return;
        }
        L.rolledOut = true;
        L.rolledOutAt = ev ? ev.us : t;
        L.warnings.push('overshoot');
        out.push({ cmd: 'foul', lane, foul: 'overshoot', at: t });
      } else if (L.rolledOut && st !== null && !(st !== 'start' && L.blocked.start) && !TIMED.some(r => L.blocked[r]) && (onSt || onPre)) {
        L.rolledOut = false; // (backed up onto the stage or prestage beam)
        L.rolledOutAt = null;
      }
      const wasStaged = L.staged;
      L.prestaged = onPre || (onSt && !L.rolledOut);
      L.deep = onSt && !!pre && !onPre && !L.rolledOut;
      L.staged = onSt && !L.rolledOut && !(L.deep && profile.deepStage === 'notAllowed');
      if (state === 'called') return;
      if (wasStaged && !L.staged && L.prestagedAt !== null) L.prestagedAt = t; // (rolled out of the stage beam: the stage limit starts again)
      if (L.prestaged && !L.everPrestaged) {
        L.everPrestaged = true;
        L.prestagedAt = t;
      }
      if (L.staged && !wasStaged) {
        L.everStaged = true;
        L.stagedAt = t;
        // courtesy staging: both cars prestaged before either stages
        const o = lanes[lane === 'L' ? 'R' : 'L'];
        if (profile.courtesy !== 'off' && o && !o.dq && !o.noShow && !o.prestaged) {
          L.courtesy++;
          if (profile.courtesy === 'warnThenDq' && L.courtesy > 1) {
            disqualify(lane, 'courtesy', t, out);
            return;
          }
          L.warnings.push('courtesy');
          out.push({ cmd: 'foul', lane, foul: 'courtesyWarning', at: t });
        }
      }
      if (L.deep && profile.deepStage === 'notAllowed' && !L.warnings.includes('deep')) L.warnings.push('deep');
    }
    function disqualify(lane: Drag.Lane, why: string, t: number, out: Drag.Command[]) {
      const L = lanes[lane];
      if (!L || L.dq) return;
      L.dq = true;
      L.dqWhy = why;
      L.staged = L.prestaged = false;
      L.done = true;
      foul(lane, 'dq', t, out);
    }

    // the run state while staging, and the auto-start / countdown timers
    function updateStaging(t: number, out: Drag.Command[]) {
      if (!stagingPhase() || state === 'called') return;
      const act = active();
      if (!act.length) {
        finish(t, out);
        return;
      }
      const allStaged = act.every(l => lanes[l]!.staged);
      const lastStaged = allStaged ? Math.max(...act.map(l => lanes[l]!.stagedAt || 0)) : null;
      treeAt = null;
      if (profile.startBy === 'auto' && !paused) {
        const nStaged = act.filter(l => lanes[l]!.staged).length,
          nPre = act.filter(l => lanes[l]!.prestaged || lanes[l]!.staged).length;
        const cond = profile.autoArm === 'bothStaged' ? allStaged : act.length === 1 ? nStaged === 1 : nStaged >= 1 && nPre === 2;
        if (cond && armedAt === null) {
          armedAt = t;
          const [a, b] = profile.randomDelayMs;
          armDelay = ms(Math.max(profile.stageHoldMs, a + (Math.max(a, b) - a) * rnd()));
        } else if (!cond) armedAt = null;
        if (armedAt !== null) treeAt = allStaged ? Math.max(lastStaged!, armedAt) + armDelay : armedAt + ms(profile.autoTimeoutMs);
      } else if (profile.startBy === 'countdown' && !paused && allStaged)
        treeAt = Math.max(lastStaged!, resumedAt) + ms(profile.countdownMs); // (after a pause the countdown runs in full again)
      setState(treeAt !== null ? 'armed' : allStaged ? 'staged' : 'prestage', t, out);
    }

    // ---- the tree ----
    // the director starts the tree (force: also when no lane is staged, every lane is then red or a no-show)
    function go(t: number, o: { force?: boolean } = {}): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (!stagingPhase() || state === 'called') return out;
      if (!o.force && !active().some(l => lanes[l]!.staged)) return out;
      startTree(t, out);
      return out;
    }
    function startTree(t: number, out: Drag.Command[]) {
      treeStart = t;
      seen = Math.max(seen, t);
      treeAt = null;
      paused = held = false; // (the director may start the tree during a repair pause: that ends it)
      pausedAt = null;
      const dialsFor = profile.handicap === 'none' ? null : dials;
      schedule = T.schedule(profile, dialsFor);
      const greens: Partial<Record<Drag.Lane, number>> = {};
      for (const l of present()) {
        const L = lanes[l]!;
        if (L.dq || L.noShow) {
          L.done = true;
          continue;
        }
        L.green = t + schedule[l].green;
        L.greenFrom = 'computed';
        greens[l] = L.green;
        L.stagedAtTree = L.staged;
        const pre = S.prestageRole(strip, l);
        L.prestageAtTree = !!(pre && L.blocked[pre]);
        if (L.rolledOut) {
          L.red = true;
          L.redWhy = 'rollout';
        } else if (!L.staged) {
          if (!L.everPrestaged && !L.prestaged) {
            L.noShow = true;
            L.done = true;
            out.push({ cmd: 'foul', lane: l, foul: 'noShow', at: t });
            continue;
          }
          L.red = true;
          L.redWhy = 'notStaged';
        }
      }
      setState('tree', t, out);
      out.push({ cmd: 'tree', start: t, schedule, greens, relay: profile.launch === 'relay' });
      for (const l of present()) if (lanes[l]!.red) foul(l, 'redLight', t, out);
      settle(t, out);
    }
    // the board's green of a lane: when it is due (told at the start of the tree, so `us` may lie ahead) or when it really lit
    function treeGreen(lane: Drag.Lane, us: number): Drag.Command[] {
      const out: Drag.Command[] = [];
      const L = lanes[lane];
      if (!L || treeStart === null || !ok(us) || L.noShow || L.dq) return out;
      const late = L.greenFrom === 'computed' && ok(L.green) ? us - L.green : 0;
      L.green = us;
      L.greenFrom = 'board';
      // a lane that left early never gets its green on the board: its computed green moves by the same time, as both lanes are on one tree
      // (without this a red light is off by the time the start took to reach the board)
      if (late)
        for (const l of LANES) {
          const o = lanes[l];
          if (l !== lane && o && o.greenFrom === 'computed' && ok(o.green)) o.green += late;
        }
      settle(seen, out); // (not at `us`: a green that is only due does not make the run 'running'; tick() does at its time)
      return out;
    }

    // ---- sensor events ----
    function sensor(ev: DragRunEvent): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (!ev || !LANES.includes(ev.lane) || !S.isRole(ev.role) || (ev.edge !== 'block' && ev.edge !== 'clear') || !ok(ev.us)) return out;
      const L = lanes[ev.lane];
      if (!L || state === 'idle' || state === 'judged' || state === 'aborted') return out;
      events.push({ lane: ev.lane, role: ev.role, edge: ev.edge, us: Math.round(ev.us) });
      const us = Math.round(ev.us);
      seen = Math.max(seen, us);
      if (treeStart === null || us < treeStart) {
        // staging: the beams as they are now (a late event from before the tree start no longer changes the staging)
        if (treeStart !== null) return out;
        L.blocked[ev.role] = ev.edge === 'block';
        if (stagingPhase()) {
          restage(ev.lane, us, ev, out);
          updateStaging(us, out);
        }
        return out;
      }
      // timing: the first edge of every beam and kind from the tree start (a bounce within the lockout is not counted)
      L.blocked[ev.role] = ev.edge === 'block';
      const key = ev.role + ':' + ev.edge;
      const last = L.lastCounted[key];
      if (ev.role === 'finish' && ev.edge === 'clear') L.finishClears.push(us);
      if (last !== undefined && Math.abs(us - last) < lockout(ev.role) && us >= last) return out;
      if (ev.noRt) L.noRt = true;
      if (ev.noEt) L.noEt = true;
      if (ev.speedMmps !== undefined) L.givenSpeed = ev.speedMmps;
      L.lastCounted[key] = us;
      (L.edges[key] = L.edges[key] || []).push(us);
      settle(us, out);
      return out;
    }

    // the first counted edge of a kind at or after a moment (null: none); kept as lists, so the order the events came in does not matter
    function first(L: LaneState, key: string, from: number | null = null): number | null {
      let best: number | null = null;
      for (const v of L.edges[key] || []) if ((from === null || v >= from) && (best === null || v < best)) best = v;
      return best;
    }
    // the leave moment of a lane and the beam that gave it
    function leaveOf(lane: Drag.Lane): { us: number | null; from: Drag.Role | null; fallback: boolean } {
      const L = lanes[lane]!;
      if (L.redWhy === 'rollout' && ok(L.rolledOutAt)) return { us: L.rolledOutAt, from: S.stageRole(strip, lane), fallback: false };
      const st = S.stageRole(strip, lane),
        pre = S.prestageRole(strip, lane);
      const startOk = S.has(strip, lane, 'start') && st !== 'start',
        preOk = !!pre && L.prestageAtTree;
      const edge = (kind: string): { us: number | null; from: Drag.Role | null } => {
        if (kind === 'startTrigger') return { us: startOk ? first(L, 'start:block') : null, from: 'start' };
        if (kind === 'prestageRelease') return { us: preOk ? first(L, pre + ':clear') : null, from: pre };
        return { us: st ? first(L, st + ':clear') : null, from: st };
      };
      let want: string = profile.etStart;
      const avail = (k: string) => (k === 'startTrigger' ? startOk : k === 'prestageRelease' ? preOk : !!st);
      if (!avail(want)) want = startOk ? 'startTrigger' : preOk && S.stagingCount(strip, lane) === 2 ? 'prestageRelease' : 'stageRelease';
      const main = edge(want);
      if (ok(main.us)) return { ...main, fallback: false };
      // a fallback only once the main edge has clearly been missed: the car is past it (a timed beam) or the lane is done
      if (!L.done && !TIMED.some(r => ok(first(L, r + ':block')))) return { us: null, from: null, fallback: false };
      const guard = first(L, 'guard:block');
      if (profile.guardBeam && ok(guard)) return { us: guard, from: 'guard', fallback: true };
      for (const k of ['startTrigger', 'stageRelease', 'prestageRelease'])
        if (k !== want && avail(k)) {
          const e = edge(k);
          if (ok(e.us)) return { ...e, fallback: true };
        }
      return { us: null, from: null, fallback: false };
    }
    const isEarly = (lane: Drag.Lane) => {
      const L = lanes[lane]!,
        lv = leaveOf(lane).us;
      return ok(lv) && ok(L.green) && lv < L.green - ms(profile.redToleranceMs);
    };
    // the first block of a timed beam at or after the leave
    const firstBlock = (L: LaneState, role: Drag.Role, from: number | null) => first(L, role + ':block', from);

    // a red light from the leave and the green as they are now. A red light for leaving early is taken back when better data shows the car left
    // after its green (the board's real green time, or a leave edge that arrived late): its power comes back if the red light cut it.
    function recheckRed(lane: Drag.Lane, t: number, out: Drag.Command[]) {
      const L = lanes[lane]!;
      if (L.redWhy !== 'early' && L.redWhy !== null) return;
      const early = isEarly(lane);
      if (early && !L.red) {
        L.red = true;
        L.redWhy = 'early';
        foul(lane, 'redLight', leaveOf(lane).us!, out);
      } else if (!early && L.red) {
        L.red = false;
        L.redWhy = null;
        L.warnings.push('redCleared');
        out.push({ cmd: 'foul', lane, foul: 'redCleared', at: t });
        if (L.cut && !L.deslot && !L.dq) {
          L.cut = false;
          if (!L.finished) L.done = false;
          power(lane, true, t, out);
        }
      }
    }
    // after every change while the tree runs: red lights, finishes, the run state
    function settle(t: number, out: Drag.Command[]) {
      if (!running() && state !== 'finished' && state !== 'review') return;
      for (const l of present()) {
        const L = lanes[l]!;
        if (L.dq || L.noShow) continue;
        recheckRed(l, t, out);
        const lv = leaveOf(l).us;
        const fin = lv === null ? null : firstBlock(L, 'finish', lv); // (no leave yet: a finish block is noise, or waits for the timeout)
        if (fin !== null && !L.finished) {
          L.finished = true;
          L.finishAt = fin;
          if (profile.cutAfterFinishMs > 0) L.powerOffAt = fin + ms(profile.cutAfterFinishMs);
        }
        if (!L.done) {
          if (L.finished && !(profile.speedFrom === 'carLength' && !finishCleared(L))) L.done = true;
          else if (L.deslot || (L.cut && cuts === 'power')) L.done = true;
        }
      }
      if (state === 'tree' && present().some(l => (ok(lanes[l]!.green) && t >= lanes[l]!.green!) || leaveOf(l).us !== null))
        setState('running', t, out);
      if (running() && present().every(l => lanes[l]!.done)) finish(t, out);
    }
    const finishCleared = (L: LaneState) => L.finishClears.some(c => L.finishAt !== null && c > L.finishAt);

    function finish(t: number, out: Drag.Command[]) {
      if (state === 'finished' || state === 'review' || state === 'judged' || state === 'aborted') return;
      treeAt = null;
      const problems = collectProblems();
      setState(problems ? 'review' : 'finished', t, out);
    }
    function collectProblems() {
      let any = false;
      for (const l of present()) {
        const L = lanes[l]!;
        if (L.dq || L.noShow) continue; // (a lane that is out has nothing left to look at)
        const d = laneData(l);
        const add = (p: string) => {
          if (!L.problems.includes(p)) L.problems.push(p);
          any = true;
        };
        if (L.finished && d.leave === null && !L.dq && !L.noShow) add('noLeave');
        const [lo, hi] = profile.etWindow;
        if (ok(d.et) && ((lo > 0 && d.et < ms(lo)) || (hi > 0 && d.et > ms(hi)))) add('etWindow');
        if (L.problems.includes('finishMissed')) any = true;
      }
      return any;
    }

    // ---- the clock: timers that end staging, start the tree, time out a lane ----
    function tick(t: number): Drag.Command[] {
      const out: Drag.Command[] = [];
      seen = Math.max(seen, t);
      if (paused && !held && pausedAt !== null && profile.repairPauseMs > 0 && t >= pausedAt + ms(profile.repairPauseMs))
        out.push(...resume(pausedAt + ms(profile.repairPauseMs)));
      if (stagingPhase() && state !== 'called' && openAt !== null && !paused) {
        const open = t - openAt - pausedTotal;
        for (const l of active()) {
          const L = lanes[l]!;
          if (profile.prestageLimitMs > 0 && !L.everPrestaged && open >= ms(profile.prestageLimitMs))
            disqualify(l, 'prestageLimit', t, out);
          else if (
            profile.stageLimitMs > 0 &&
            L.everPrestaged &&
            !L.staged &&
            L.prestagedAt !== null &&
            t - L.prestagedAt >= ms(profile.stageLimitMs)
          )
            disqualify(l, 'stageLimit', t, out);
        }
        if (profile.shotClockMs > 0 && open >= ms(profile.shotClockMs))
          for (const l of active()) {
            const L = lanes[l]!;
            if (L.staged) continue;
            if (!L.everPrestaged) {
              L.noShow = true;
              L.done = true;
              foul(l, 'noShow', t, out);
            } else disqualify(l, 'shotClock', t, out);
          }
        if (stagingPhase()) updateStaging(t, out);
        if (stagingPhase() && treeAt !== null && t >= treeAt) startTree(t, out);
      }
      if (running()) {
        for (const l of present()) {
          const L = lanes[l]!;
          if (L.done || L.dq || L.noShow) continue;
          if (L.cut && cuts === 'typed') {
            L.done = true; // (its slip had no finish)
            continue;
          }
          const g = ok(L.green) ? L.green : treeStart!;
          if ((profile.powerOn === 'atGreen' || profile.launch === 'relay') && !L.cut && !L.powered && t >= g) power(l, true, g, out);
          if (L.finished && profile.speedFrom === 'carLength' && t >= L.finishAt! + 1000000) L.done = true; // (no finish clear within a second)
          if (!L.finished && t >= g + maxRun) {
            const lv = leaveOf(l).us;
            const fin = firstBlock(L, 'finish', L.green);
            if (L.cut) {
              // (it has its foul already: nothing on top of it)
            } else if (lv === null && fin !== null) {
              // it ran (the finish saw it) but no leave edge came: a missed staging beam, for the director to look at
              L.finished = true;
              L.finishAt = fin;
              L.problems.push('noLeave');
            } else if (lv === null)
              L.noStart = !L.red; // (a red-lit car that never left keeps its red light, nothing worse)
            else if (passedLastBeam(l, lv)) L.problems.push('finishMissed');
            else {
              L.deslot = true;
              L.deslotAt = t;
              L.deslotWhy = 'timeout';
              foul(l, 'deslot', t, out);
            }
            L.done = true;
          }
        }
        settle(t, out);
      }
      for (const l of present()) {
        const L = lanes[l]!;
        if (L.powerOffAt !== null && t >= L.powerOffAt) {
          power(l, false, L.powerOffAt, out);
          L.powerOffAt = null;
        }
      }
      return out;
    }
    // the lane passed the last beam before the finish (its finish beam must have missed the car)
    function passedLastBeam(lane: Drag.Lane, lv: number | null) {
      const before = S.splitRoles(strip, lane);
      if (!before.length) return false;
      return firstBlock(lanes[lane]!, before[before.length - 1], lv) !== null;
    }
    // the next moment at which tick() can change something (null: nothing is waiting)
    function next(): number | null {
      const c: number[] = [];
      if (paused && !held && pausedAt !== null && profile.repairPauseMs > 0) c.push(pausedAt + ms(profile.repairPauseMs));
      if (stagingPhase() && state !== 'called' && openAt !== null && !paused) {
        const at = (d: number) => openAt! + pausedTotal + d;
        if (treeAt !== null) c.push(treeAt);
        if (profile.shotClockMs > 0 && active().some(l => !lanes[l]!.staged)) c.push(at(ms(profile.shotClockMs)));
        for (const l of active()) {
          const L = lanes[l]!;
          if (profile.prestageLimitMs > 0 && !L.everPrestaged) c.push(at(ms(profile.prestageLimitMs)));
          if (profile.stageLimitMs > 0 && L.everPrestaged && !L.staged && L.prestagedAt !== null)
            c.push(L.prestagedAt + ms(profile.stageLimitMs));
        }
      }
      if (running())
        for (const l of present()) {
          const L = lanes[l]!;
          if (L.done || L.dq || L.noShow) continue;
          if (L.cut && cuts === 'typed') c.push(treeStart!);
          const g = ok(L.green) ? L.green : treeStart!;
          if (state === 'tree' || ((profile.powerOn === 'atGreen' || profile.launch === 'relay') && !L.powered && !L.cut)) c.push(g);
          if (L.finished && profile.speedFrom === 'carLength') c.push(L.finishAt! + 1000000);
          else if (!L.finished) c.push(g + maxRun);
        }
      for (const l of present()) if (lanes[l]!.powerOffAt !== null) c.push(lanes[l]!.powerOffAt!);
      return c.length ? Math.min(...c) : null;
    }

    // the power that still has to go off after the finish, for who lets go of the run before that moment
    function openCuts(): Drag.Command[] {
      return present()
        .filter(l => lanes[l]!.powerOffAt !== null && lanes[l]!.powered !== false)
        .map(lane => ({ cmd: 'power', lane, on: false, at: lanes[lane]!.powerOffAt! }));
    }

    // ---- the director ----
    function deslot(lane: Drag.Lane, t: number): Drag.Command[] {
      const out: Drag.Command[] = [];
      const L = lanes[lane];
      if (!L || L.dq || L.noShow || state === 'judged' || state === 'aborted') return out;
      if (treeStart === null) {
        L.warnings.push('deslotInStaging'); // (the car is put back in the slot; no foul before the tree)
        return out;
      }
      if (L.finished && (L.finishAt === null || t >= L.finishAt)) {
        L.deslotAfterFinish = true;
        L.deslot = true;
        L.deslotAt = t;
        L.deslotWhy = 'director';
        if (profile.deslotAfterFinish === 'counts') out.push({ cmd: 'foul', lane, foul: 'deslot', at: t });
        return out;
      }
      if (L.deslot && L.deslotWhy === 'director') return out;
      L.deslot = true;
      L.deslotAt = t;
      L.deslotWhy = 'director';
      L.problems = L.problems.filter(p => p !== 'finishMissed');
      L.done = true;
      foul(lane, 'deslot', t, out);
      if (running()) settle(t, out);
      else if (state === 'review' && !collectProblems()) setState('finished', t, out);
      return out;
    }
    function dq(lane: Drag.Lane, why: string, t: number): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (!lanes[lane] || state === 'judged' || state === 'aborted') return out;
      disqualify(lane, why || 'director', t, out);
      lanes[lane]!.problems = [];
      if (stagingPhase()) updateStaging(t, out);
      else if (running()) settle(t, out);
      else if (state === 'review' && !collectProblems()) setState('finished', t, out);
      return out;
    }
    // the director accepts a run under review as it is
    function resolve(t: number): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (state === 'review') setState('finished', t, out);
      return out;
    }
    function abort(t: number, why = ''): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (state === 'judged' || state === 'aborted' || state === 'idle') return out;
      if (treeStart !== null && running()) out.push({ cmd: 'treeAbort', at: t });
      // (always sent, whatever the run knows: a board switches the power on by itself at green)
      for (const l of present()) {
        lanes[l]!.powered = false;
        lanes[l]!.powerOffAt = null;
        out.push({ cmd: 'power', lane: l, on: false, at: t });
      }
      aborted = true;
      abortWhy = why || null;
      treeAt = null;
      setState('aborted', t, out);
      return out;
    }
    function pause(t: number, hold = false): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (hold && stagingPhase()) held = true;
      if (!stagingPhase() || paused) return out;
      paused = true;
      pausedAt = t;
      armedAt = null;
      treeAt = null;
      updateStaging(t, out);
      return out;
    }
    function resume(t: number): Drag.Command[] {
      const out: Drag.Command[] = [];
      if (!paused || pausedAt === null) return out;
      pausedTotal += Math.max(0, t - pausedAt);
      for (const l of present()) {
        const L = lanes[l]!;
        if (L.prestagedAt !== null) L.prestagedAt += Math.max(0, t - Math.max(pausedAt, L.prestagedAt)); // (a stage limit does not run during the pause)
      }
      paused = held = false;
      pausedAt = null;
      resumedAt = t;
      updateStaging(t, out);
      return out;
    }

    // ---- what the run gives the judge, the slip and the store ----
    function laneData(lane: Drag.Lane): Drag.LaneData {
      const L = lanes[lane]!;
      const lv = treeStart !== null ? leaveOf(lane) : { us: null, from: null, fallback: false };
      const beams: Partial<Record<Drag.Role, number>> = {},
        splits: Partial<Record<Drag.Role, number>> = {};
      if (treeStart !== null)
        for (const b of S.beamsOf(strip, lane)) {
          if (!TIMED.includes(b.role)) continue;
          const v = firstBlock(L, b.role, lv.us);
          if (v === null) continue;
          beams[b.role] = v;
          if (b.role !== 'finish' && lv.us !== null && !L.noEt) splits[b.role] = v - lv.us;
        }
      const finishAt = beams.finish ?? L.finishAt ?? null; // (from the leave as it is now: a leave edge that came late may move it)
      const et = ok(finishAt) && ok(lv.us) && !L.noEt ? finishAt - lv.us : null;
      const warnings = [...L.warnings];
      if (lv.fallback && !warnings.includes('leaveFallback')) warnings.push('leaveFallback');
      return {
        entry: L.entry,
        prestaged: L.everPrestaged,
        staged: L.everStaged,
        stagedAtTree: L.stagedAtTree,
        deep: L.deep,
        green: L.green,
        greenFrom: L.greenFrom,
        leave: lv.us,
        leaveFrom: lv.from,
        rt: ok(lv.us) && ok(L.green) && !L.noRt ? lv.us - L.green : null,
        red: L.red,
        beams,
        splits,
        et,
        finishAt,
        speed: speedOf(lane, beams, lv.us),
        deslot: L.deslot,
        deslotAt: L.deslotAt,
        deslotWhy: L.deslotWhy,
        deslotAfterFinish: L.deslotAfterFinish,
        dq: L.dq,
        dqWhy: L.dqWhy,
        noShow: L.noShow,
        noStart: L.noStart,
        warnings,
        problems: [...L.problems]
      };
    }
    // the speed per speedFrom, falling back trap → last segment
    function speedOf(lane: Drag.Lane, beams: Partial<Record<Drag.Role, number>>, leave: number | null): Drag.Speed | null {
      const L = lanes[lane]!,
        fin = beams.finish;
      if (!ok(fin)) return null;
      if (L.givenSpeed !== undefined) return ok(L.givenSpeed) ? U.speeds(L.givenSpeed, strip.scale) : null;
      const seg = (from: Drag.Role, at: number | null | undefined) => {
        const mm = S.between(strip, lane, from, 'finish');
        return mm !== null && ok(at) ? U.mmps(mm, fin - at) : null;
      };
      const trap = () => seg('trapIn', beams.trapIn);
      const last = () => {
        const before = S.splitRoles(strip, lane).filter(r => ok(beams[r]));
        if (before.length) return seg(before[before.length - 1], beams[before[before.length - 1]]);
        const lr = leaveOf(lane).from;
        return lr ? seg(lr, leave) : null; // (no split beam: the average from the leave beam, the last resort)
      };
      let v: number | null = null;
      if (profile.speedFrom === 'carLength') {
        const first = L.finishClears.filter(c => c > fin).sort((a, b) => a - b)[0];
        if (ok(first)) {
          const lock = lockout('finish'),
            end = Math.max(...L.finishClears.filter(c => c >= first && c - first <= lock));
          v = U.mmps(strip.carLengthMm, end - fin);
        }
      }
      if (v === null && profile.speedFrom !== 'lastSegment') v = trap();
      if (v === null) v = last();
      return U.speeds(v, strip.scale);
    }
    function result(): Drag.RunData {
      const out: Partial<Record<Drag.Lane, Drag.LaneData>> = {};
      for (const l of present()) out[l] = laneData(l);
      return {
        id: opts.id || 'run',
        profileId: profile.id,
        stripId: strip.id,
        treeStart,
        schedule,
        lanes: out,
        events: events.slice(),
        aborted,
        abortWhy
      };
    }
    // the verdict (once the run is finished; under review the director resolves first). Gives the win light command.
    function judge(o: { dials?: Partial<Record<Drag.Lane, number | null>> } = {}): {
      verdict: Drag.Verdict | null;
      commands: Drag.Command[];
    } {
      const out: Drag.Command[] = [];
      if (verdict) return { verdict, commands: out };
      if (state !== 'finished' && state !== 'aborted') return { verdict: null, commands: out };
      const t = Math.max(0, ...present().map(l => lanes[l]!.finishAt || 0), treeStart || 0);
      verdict = J.judge(result(), profile, { dials: o.dials || dials, strip });
      if (verdict.winner) out.push({ cmd: 'win', lane: verdict.winner, at: t });
      if (state !== 'aborted') setState('judged', t, out);
      return { verdict, commands: out };
    }

    // what the screens show at moment t
    function snapshot(t: number) {
      const rel = treeStart !== null ? t - treeStart : null;
      const per: Partial<Record<Drag.Lane, ReturnType<typeof laneSnap>>> = {};
      for (const l of present()) per[l] = laneSnap(l, t, rel);
      return {
        state,
        t,
        calledAt,
        stagingOpenAt: openAt,
        treeStart,
        treeAt,
        schedule,
        paused,
        shotClockLeftUs:
          profile.shotClockMs > 0 && openAt !== null && stagingPhase()
            ? Math.max(0, ms(profile.shotClockMs) - ((paused && pausedAt !== null ? pausedAt : t) - openAt - pausedTotal))
            : null,
        lanes: per,
        verdict
      };
    }
    function laneSnap(l: Drag.Lane, t: number, rel: number | null) {
      const L = lanes[l]!,
        d = laneData(l);
      const red = L.red || (stagingPhase() && L.rolledOut);
      // the board's tree starts a little after the app's (the way of the command): the screen follows the board's
      // (an aborted run has its tree off: no lamp stays lit, and no green comes later)
      const treeRel =
        state === 'aborted'
          ? null
          : rel !== null && schedule && L.greenFrom === 'board' && ok(L.green)
            ? t - (L.green - schedule[l].green)
            : rel;
      return {
        entry: L.entry,
        prestaged: L.prestaged,
        staged: L.staged,
        deep: L.deep,
        rolledOut: L.rolledOut,
        red,
        launched: d.leave !== null,
        finished: L.finished,
        deslot: L.deslot,
        dq: L.dq,
        dqWhy: L.dqWhy,
        noShow: L.noShow,
        rt: d.rt,
        et: d.et,
        elapsed: d.leave !== null && !L.finished && !L.done ? Math.max(0, t - d.leave) : d.et,
        // (the staging bulbs go out when the car leaves the beams; a red light with redShowsStaging keeps them lit)
        bulbs: T.bulbs(
          schedule,
          l,
          treeRel,
          { prestaged: L.prestaged && (d.leave === null || red), staged: L.staged && (d.leave === null || red), deep: L.deep, red },
          profile
        ),
        powered: !!L.powered,
        warnings: [...L.warnings],
        problems: [...L.problems]
      };
    }

    return {
      get state() {
        return state;
      },
      get profile() {
        return profile;
      },
      get strip() {
        return strip;
      },
      get verdict() {
        return verdict;
      },
      call,
      startStaging,
      sensor,
      treeGreen,
      go,
      tick,
      next,
      openCuts,
      deslot,
      dq,
      resolve,
      abort,
      pause,
      resume,
      result,
      judge,
      snapshot
    };
  }

  const api = {
    create,
    STATES: ['idle', 'called', 'prestage', 'staged', 'armed', 'tree', 'running', 'finished', 'judged', 'review', 'aborted']
  };
  root.DragRun = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragRun: typeof DragRunLib;
