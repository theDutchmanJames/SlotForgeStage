// Drag session (SlotForge Stage): a race setup run on the strip, pair after pair. It holds the event (the entrants, the steps of the setup:
// test & tune, qualifying, eliminations ladder, bracket, index, King of the Hill, match race, proxy, in the order of the setup) and the run that is on
// now. The pairs come from DragEvents; each pair is run by a DragRun and judged by DragJudge; the director may change a foul or the winner in the
// pair review, accept the run (the passes are kept and the event moves on), run the pair again, or undo the last accepted run. Pure: no page, no
// clock, no devices: the race window passes the time in (µs on the app clock) and sends the run's commands to the timing source.
//
// Everything the session knows is one plain JSON object (state), so a checkpoint can bring it back after a crash (create({ state })). A run that
// was on when the app stopped is not brought back: its pair is called again (the passes of accepted runs are all in the state).
//
// Choices (docs/ENGINE-DECISIONS.md):
// - Steps: the setup's programSteps (DragData.setupOpts). A heads-up step (ladder, bracket, index, KOTH, match) seeds from the qualifying order
//   when the setup qualified first (only the field: the cars that made it), else from the entry order (cut to the field size).
// - Test & tune and qualifying pair the entrants two by two (DragEvents.sessionPairs: the lanes swap every session). Test & tune goes on round after
//   round until the director ends the step. Proxy: proxyRuns rounds of the same pairs, ranked by ET like a qualifying.
// - Bracket: the dial-in of an entrant for a round is the one typed for that round (setDial) or, missing, the car's default dial-in. Index: the
//   class index of the entrant, in every step that runs with an index handicap (a ladder, King of the Hill or match race with such a profile too).
//   The profile's handicap follows the step (DragProfile.forStep: bracket 'dial', index 'index', qualifying and proxy 'none').
// - King of the Hill: another challenger may be chosen; at the call he moves to the front of the line, the ones he passed come right after him.
// - A ladder pair with one seat (a bye with byeRun 'mustStage') runs as a single. A rerun keeps the pair open; its passes are kept with result
//   'rerun' when the run had times. Undo takes back the last accepted run (or rerun) with everything it changed.
// - On a one-lane strip every pair runs as two singles; heads-up steps need two lanes and are skipped on one.
const DragSessionLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const R: typeof DragRunLib = node ? require!('./run.js') : root.DragRun;
  const E: typeof DragEventsLib = node ? require!('./event.js') : root.DragEvents;
  const P: typeof DragProfileLib = node ? require!('./profile.js') : root.DragProfile;
  const S: typeof DragStripLib = node ? require!('./strip.js') : root.DragStrip;
  const J: typeof DragJudgeLib = node ? require!('./judge.js') : root.DragJudge;
  const SL: typeof DragSlipLib = node ? require!('./slip.js') : root.DragSlip;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const other = (l: Drag.Lane): Drag.Lane => (l === 'L' ? 'R' : 'L');
  const HEADS_UP = ['ladder', 'bracket', 'index', 'koth', 'match'];
  const LADDERS = ['ladder', 'bracket', 'index'];
  const STEP_NAMES: Record<string, string> = {
    testTune: 'Test & Tune',
    qualifying: 'Qualifying',
    ladder: 'Eliminations',
    bracket: 'Bracket',
    index: 'Index',
    koth: 'King of the Hill',
    match: 'Match race',
    proxy: 'Proxy'
  };

  // ---- the shapes ----
  interface SEntry extends Drag.Entry {
    id: string;
    name: string;
    car: string;
    driverId: string;
    carId: string;
    classId: string;
    dialUs: number | null;
    indexUs: number | null;
    ownerId: string;
    ownerName: string;
    tyreSetId: string;
  }
  interface Conditions {
    trackC: number | null;
    airC: number | null;
    humidity: number | null;
    prep: string;
  }
  interface PairPlan {
    /** the id of the pair in its step: 'q2-1' (qualifying session 2, pair 1), 'r2s0' (ladder), 'k3', 'm2', 't4-2', 'p1-3' */
    id: string;
    step: string;
    round: number | null;
    session: number | null;
    lanes: Partial<Record<Drag.Lane, string | null>>;
    dials: Partial<Record<Drag.Lane, number | null>>;
    label: string;
    chooser: string | null;
    bye: boolean;
  }
  interface PassRow {
    kind: 'pass';
    runId: string;
    pairId: string;
    eventId: string;
    phase: string;
    round: number | null;
    session: number | null;
    entryId: string;
    driverId: string;
    carId: string;
    ownerId: string;
    classId: string;
    trackId: string;
    lane: number;
    laneId: Drag.Lane;
    dialUs: number | null;
    rtUs: number | null;
    etUs: number | null;
    speedMmps: number | null;
    splits: Partial<Record<Drag.Role, number>>;
    time: number;
    invalid: boolean;
    result: 'win' | 'loss' | 'single' | 'bye' | 'rerun' | 'none';
    reason: Drag.Reason;
    winner: boolean;
    fouls: Drag.LaneFoul[];
    movUs: number | null;
    holeshot: boolean;
    package: number | null;
    dialDelta: number | null;
    conditions: Conditions | null;
    tyreSetId: string;
    beams: Drag.SensorEvent[];
    treeStartUs: number | null;
    greenUs: number | null;
    greenFrom: string | null;
    source: Record<string, unknown> | null;
    rerun: boolean;
    director: boolean;
    date: string;
  }
  interface RunSummary {
    runId: string;
    pairId: string;
    step: string;
    label: string;
    lanes: Partial<Record<Drag.Lane, string | null>>;
    winner: string | null;
    reason: Drag.Reason;
    rerun: boolean;
    movUs: number | null;
    per: Partial<Record<Drag.Lane, { rt: number | null; et: number | null; mph: number | null; fouls: Drag.LaneFoul[] }>>;
    at: number;
  }
  interface QPass {
    entryId: string;
    session: number;
    et: number | null;
    speedMmps: number | null;
    rt: number | null;
    fouls: string[];
    runId: string;
  }
  interface State {
    v: 1;
    kind: string;
    eventId: string;
    name: string;
    steps: string[];
    stepIdx: number;
    lanes: Drag.Lane[];
    entrants: SEntry[];
    opts: {
      qualifySessions: number;
      fieldSize: number;
      bestOf: number;
      dialsBy: string;
      proxyRuns: number;
      /** the ladder template of the race setup (DragData.ladderOf); null: the classic ladder */
      ladder?: { size: number; order: number[] | null; draw: boolean; reseed: boolean; keepSize: boolean } | null;
    };
    qual: { passes: QPass[]; session: number; done: string[] };
    ladder: any; // any: a DragEvents ladder (plain JSON)
    koth: any; // any: a DragEvents King of the Hill (plain JSON)
    match: any; // any: a DragEvents match race (plain JSON)
    tt: { round: number; done: string[] };
    proxy: { passes: QPass[]; round: number; done: string[] };
    conditions: Conditions;
    current: PairPlan | null;
    /** the pairs whose lanes the director swapped: 'step:pair id' */
    swaps?: string[];
    pairNo: number;
    runNo: number;
    passes: PassRow[];
    runs: RunSummary[];
    log: { at: number; text: string }[];
    done: boolean;
    resumed: number;
  }
  const qualPass = (p: PassRow): QPass => ({
    entryId: p.entryId,
    session: p.session ?? 0,
    et: p.etUs,
    speedMmps: p.speedMmps,
    rt: p.rtUs,
    fouls: p.fouls.slice(),
    runId: p.runId
  });

  // an entrant from a Home row and the records it names (the race window fills name, car, dialUs ...)
  function entryOf(x: Record<string, unknown>, i: number): SEntry {
    const s = (v: unknown) => (v === undefined || v === null ? '' : String(v));
    const n = (v: unknown) => (ok(v) && v > 0 ? Math.round(v) : null);
    return {
      id: s(x.id) || 'e' + (i + 1),
      name: s(x.name) || 'Racer ' + (i + 1),
      car: s(x.car),
      driverId: s(x.driverId),
      carId: s(x.carId),
      classId: s(x.classId),
      dialUs: n(x.dialUs),
      indexUs: n(x.indexUs),
      ownerId: s(x.ownerId),
      ownerName: s(x.ownerName),
      tyreSetId: s(x.tyreSetId),
      seed: i + 1
    };
  }

  type Change = { winner?: Drag.Lane | null; rerun?: boolean; fouls?: Partial<Record<Drag.Lane, Drag.LaneFoul | null>> };
  type Note = { kind: string; [k: string]: unknown };

  function create(o: {
    kind?: string;
    steps?: string[];
    opts?: Partial<State['opts']>;
    profile?: Partial<Drag.Profile> | null;
    strip?: Partial<Drag.Strip> | null;
    entrants?: Record<string, unknown>[];
    eventId?: string;
    name?: string;
    lanes?: Drag.Lane[];
    rnd?: () => number;
    newId?: () => string;
    source?: Record<string, unknown> | null;
    state?: State | null;
  }) {
    const baseProfile = P.clean(o.profile),
      strip = S.clean(o.strip),
      rnd = o.rnd || Math.random;
    let idN = 0;
    const newId =
      o.newId ||
      (() =>
        root.crypto && root.crypto.randomUUID
          ? root.crypto.randomUUID()
          : 'id-' + Date.now().toString(36) + '-' + (++idN).toString(36) + Math.floor(rnd() * 1e6).toString(36));
    let source = o.source || null;
    let run: ReturnType<typeof R.create> | null = null;
    let runPlan: PairPlan | null = null;
    let verdict: Drag.Verdict | null = null; // the verdict as the director sees it (after changes)
    let judged: Drag.Verdict | null = null; // the verdict of the judge
    let change: Change | null = null;
    const undoStack: State[] = [];
    let st: State;
    const num = (v: unknown, d: number, min: number) => Math.max(min, Math.floor(Number(v) || d));
    if (o.state) {
      st = clone(o.state);
      // (a file that was cut off or changed by hand: refused here, the race window then starts a new race and says so)
      if (![st.steps, st.lanes, st.entrants, st.passes, st.runs, st.log].every(Array.isArray) || !st.qual || !st.tt || !st.proxy)
        throw Error('The saved race can not be read.');
      st.resumed = (st.resumed || 0) + 1;
    } else {
      const lanes = o.lanes && o.lanes.length ? o.lanes.filter(l => LANES.includes(l)) : LANES.slice();
      const op = o.opts || {};
      const asked = (o.steps && o.steps.length ? o.steps : ['testTune']).filter(s => STEP_NAMES[s]);
      // (0 qualifying sessions: no qualifying, unless it is all there is)
      const raced = op.qualifySessions === 0 ? asked.filter(s => s !== 'qualifying') : asked;
      const steps = raced.length ? raced : asked;
      st = {
        v: 1,
        kind: o.kind || steps[0] || 'testTune',
        eventId: o.eventId || newId(),
        name: o.name || '',
        steps: steps.length ? steps : ['testTune'],
        stepIdx: 0,
        lanes: lanes.length ? lanes : ['L'],
        entrants: (o.entrants || []).map(entryOf),
        opts: {
          qualifySessions: num(op.qualifySessions, 2, 1),
          fieldSize: Math.max(0, Math.floor(Number(op.fieldSize) || 0)),
          bestOf: num(op.bestOf, 3, 1) | 1,
          dialsBy: op.dialsBy === 'racer' ? 'racer' : 'car',
          proxyRuns: num(op.proxyRuns, 2, 1),
          ladder: op.ladder || null
        },
        qual: { passes: [], session: 1, done: [] },
        ladder: null,
        koth: null,
        match: null,
        tt: { round: 1, done: [] },
        proxy: { passes: [], round: 1, done: [] },
        conditions: { trackC: null, airC: null, humidity: null, prep: '' },
        current: null,
        pairNo: 0,
        runNo: 0,
        passes: [],
        runs: [],
        log: [],
        done: false,
        resumed: 0
      };
      // (the ids of the entrants are unique: a second row with the same id gets a number)
      const seen = new Set<string>();
      st.entrants.forEach((e, i) => {
        if (seen.has(e.id)) e.id = e.id + '#' + (i + 1);
        seen.add(e.id);
      });
      startStep();
    }

    function entry(id: string | null | undefined) {
      return id ? st.entrants.find(e => e.id === id) || null : null;
    }
    function nameOf(id: string | null | undefined) {
      return (entry(id) || { name: '' }).name;
    }
    function step() {
      return st.done ? null : st.steps[st.stepIdx] || null;
    }
    function log(t: number, text: string) {
      st.log.unshift({ at: t, text });
      if (st.log.length > 200) st.log.length = 200;
    }
    function profileFor(stepId: string | null): Drag.Profile {
      return P.forStep(baseProfile, stepId);
    }
    function twoLanes() {
      return st.lanes.length === 2;
    }

    // ---- the steps ----
    // the qualifying order of the entrants (all of them), from the qualifying passes
    function qualifying() {
      return E.qualify(
        st.entrants.map(e => (baseProfile.qualifyBy === 'index' ? { ...e, dialUs: e.indexUs } : e)),
        st.qual.passes,
        baseProfile,
        { field: st.opts.fieldSize || Math.min(32, st.entrants.length) }
      );
    }
    function proxyOrder() {
      return E.qualify(
        st.entrants,
        st.proxy.passes,
        { qualifyBy: 'et', qualifyTie: baseProfile.qualifyTie },
        { field: Math.min(32, st.entrants.length) }
      );
    }
    // the seeds of a heads-up step: the field of the qualifying when there was one, else the entry order
    function seeds(): string[] {
      if (st.steps.slice(0, st.stepIdx).includes('qualifying'))
        return qualifying()
          .rows.filter(r => r.inField)
          .map(r => r.entryId);
      const ids = st.entrants.map(e => e.id);
      return st.opts.fieldSize ? ids.slice(0, st.opts.fieldSize) : ids;
    }
    function startStep() {
      const s = st.steps[st.stepIdx];
      st.current = null;
      if (!s) {
        st.done = true;
        return;
      }
      if (HEADS_UP.includes(s) && !twoLanes()) {
        // (one lane: a heads-up step cannot run; it is skipped)
        st.stepIdx++;
        startStep();
        return;
      }
      if (LADDERS.includes(s)) {
        const t = st.opts.ladder;
        st.ladder = E.createLadder(seeds(), profileFor(s), t ? { ...t, size: t.keepSize ? t.size : undefined } : {});
        if (s !== 'ladder')
          for (const id of st.ladder.seeds) {
            const e = entry(id);
            const d = s === 'index' ? e && e.indexUs : e && e.dialUs;
            if (ok(d)) st.ladder = E.setDial(st.ladder, id, 1, d);
          }
      } else if (s === 'koth') st.koth = E.createKoth(seeds());
      else if (s === 'match') {
        const ids = seeds();
        st.match = ids.length >= 2 ? E.createMatch(ids[0], ids[1], st.opts.bestOf) : null;
      } else if (s === 'qualifying') st.qual.session = 1;
    }
    function nextStep(t: number) {
      const s = step();
      if (!s) return;
      log(t, `${STEP_NAMES[s]} is over.`);
      st.stepIdx++;
      startStep();
      const n = step();
      log(t, n ? `${STEP_NAMES[n]} begins.` : 'The event is over.');
    }

    // the pairs of a round of passes (qualifying session, test & tune round, proxy round); one lane: singles
    function roundPairs(session: number) {
      const pairs = E.sessionPairs(st.entrants, session);
      if (twoLanes()) return pairs;
      const out: { L: Drag.Entry | null; R: Drag.Entry | null }[] = [];
      for (const p of pairs) for (const e of [p.L, p.R]) if (e) out.push({ L: e, R: null });
      return out;
    }
    function plan(
      id: string,
      s: string,
      lanes: Partial<Record<Drag.Lane, string | null>>,
      label: string,
      x: Partial<PairPlan> = {}
    ): PairPlan {
      const L = lanes.L || null,
        Rr = twoLanes() ? lanes.R || null : null;
      const p: PairPlan = {
        id,
        step: s,
        round: null,
        session: null,
        lanes: { L, R: Rr },
        dials: {},
        label,
        chooser: null,
        bye: !L || !Rr,
        ...x
      };
      if (!Object.keys(p.dials).length && profileFor(s).handicap === 'index')
        for (const l of LANES) {
          const e = entry(p.lanes[l]);
          if (e) p.dials[l] = e.indexUs || null; // (null, not left out: the run would take the dial-in of the car)
        }
      if ((st.swaps || []).includes(s + ':' + id)) {
        p.lanes = { L: p.lanes.R, R: p.lanes.L };
        p.dials = { L: p.dials.R, R: p.dials.L };
      }
      return p;
    }
    // King of the Hill: challenger i against the king of now
    const kothPlan = (i: number) =>
      plan('k' + i, 'koth', { L: st.koth.king, R: st.koth.order[i] }, `King of the Hill · challenger ${i} of ${st.koth.order.length - 1}`);
    const kothAt = (p: PairPlan) => (p.step === 'koth' && step() === 'koth' && st.koth ? Number(p.id.slice(1)) : 0);
    // a pair of the step as it is now, ready to be called (null: it is not to be run any more)
    function pairNow(p: PairPlan): PairPlan | null {
      const i = kothAt(p);
      if (i) return i >= st.koth.next && i < st.koth.order.length ? kothPlan(i) : null;
      return upcoming(32).find(x => x.id === p.id) || null;
    }
    // the pairs still to run in the step now, in order (the first is called next)
    function upcoming(n = 4): PairPlan[] {
      const s = step();
      if (!s) return [];
      const out: PairPlan[] = [];
      if (s === 'qualifying' || s === 'testTune' || s === 'proxy') {
        const box = s === 'qualifying' ? st.qual : s === 'proxy' ? st.proxy : st.tt;
        const sess = s === 'qualifying' ? st.qual.session : s === 'proxy' ? st.proxy.round : st.tt.round;
        const prefix = s === 'qualifying' ? 'q' : s === 'proxy' ? 'p' : 't';
        const word = s === 'qualifying' ? 'Session' : 'Round';
        const last = s === 'qualifying' ? st.opts.qualifySessions : s === 'proxy' ? st.opts.proxyRuns : Infinity;
        for (let sn = sess; out.length < n && sn <= last && sn < sess + 3; sn++)
          roundPairs(sn).forEach((p, k) => {
            const id = `${prefix}${sn}-${k + 1}`;
            if (box.done.includes(id) || out.length >= n) return;
            out.push(
              plan(id, s, { L: p.L ? p.L.id : null, R: p.R ? p.R.id : null }, `${STEP_NAMES[s]} · ${word} ${sn} · pair ${k + 1}`, {
                session: s === 'qualifying' ? sn : null,
                round: s === 'qualifying' ? null : sn,
                bye: false
              })
            );
          });
        return out;
      }
      if (LADDERS.includes(s)) {
        const L = st.ladder;
        if (!L) return [];
        for (const p of E.nextPairs(L)) {
          if (out.length >= n) break;
          const lanes = E.lanesFor(L, p.id);
          const dials: Partial<Record<Drag.Lane, number | null>> = {};
          if (s !== 'ladder')
            for (const l of LANES) {
              const id = lanes[l];
              if (!id) continue;
              const typed = E.dialFor(L, id, p.round);
              const e = entry(id);
              dials[l] = ok(typed) ? typed : s === 'index' ? (e && e.indexUs) || null : (e && e.dialUs) || null;
            }
          out.push(
            plan(p.id, s, { L: lanes.L, R: lanes.R }, `${STEP_NAMES[s]} · ${E.roundName(p.round, L.rounds)} · pair ${p.slot + 1}`, {
              round: p.round,
              dials,
              chooser: lanes.chooser
            })
          );
        }
        return out;
      }
      if (s === 'koth') {
        const k = st.koth,
          nx = k && E.kothNext(k);
        if (!nx) return [];
        out.push(kothPlan(k.next));
        for (let i = k.next + 1; out.length < n && i < k.order.length; i++)
          out.push(plan('k' + i, s, { L: null, R: k.order[i] }, `King of the Hill · challenger ${i}`, { bye: false }));
        return out;
      }
      if (s === 'match') {
        const m = st.match;
        if (!m || E.matchWinner(m)) return [];
        out.push(
          plan('m' + (m.runs.length + 1), s, E.matchLanes(m), `Match race · run ${m.runs.length + 1} · first to ${Math.ceil(m.bestOf / 2)}`)
        );
      }
      return out;
    }
    // is the step over (nothing left to call)? Test & tune only ends when the director ends it.
    function stepOver(): boolean {
      const s = step();
      if (!s) return true;
      if (s === 'testTune') return false;
      if (s === 'qualifying' || s === 'proxy') return !upcoming(1).length;
      if (s === 'koth') return !st.koth || !E.kothNext(st.koth);
      if (s === 'match') return !st.match || !!E.matchWinner(st.match);
      return !st.ladder || E.done(st.ladder);
    }

    // the chosen challenger moves to the front of the line (the history of the hill and the pair ids go by the place in it)
    function bringForward(i: number) {
      const { order, next } = st.koth;
      order.splice(next, 0, order.splice(i, 1)[0]);
      const moved = (k: string) => {
        const n = k.startsWith('koth:k') ? Number(k.slice(6)) : 0;
        return n === i ? 'koth:k' + next : n >= next && n < i ? 'koth:k' + (n + 1) : k;
      };
      if (st.swaps) st.swaps = st.swaps.map(moved);
    }

    // ---- the run ----
    const busy = () => !!run && !['judged', 'aborted'].includes(run.state);
    function call(t: number, which?: PairPlan | null): Drag.Command[] {
      if (busy()) return [];
      let p = which || st.current || upcoming(1)[0];
      if (!p) return [];
      const i = kothAt(p);
      if (i && i > st.koth.next && i < st.koth.order.length) {
        bringForward(i);
        p = kothPlan(st.koth.next);
      }
      st.current = clone(p);
      runPlan = clone(p);
      st.pairNo++;
      verdict = judged = null;
      change = null;
      const pair: Drag.Pair = {};
      for (const l of st.lanes) {
        const e = entry(p.lanes[l]);
        if (e) pair[l] = { ...e };
      }
      run = R.create({ id: newId(), profile: profileFor(p.step), strip, rnd, cuts: cutsOf(source) });
      log(t, `${p.label}: ${laneWords(p)} called.`);
      return run.call(pair, t, p.dials);
    }
    // what the timing does when a foul cuts a lane: only the board (and its virtual one) switches power, unless it says that it has no relays
    // for it (power: false); unknown: as the board
    function cutsOf(s: Record<string, unknown> | null): 'power' | 'none' | 'typed' {
      if (!s) return 'power';
      if (s.id === 'manual' || s.id === 'Manual entry') return 'typed'; // (the race window gives the name)
      return (s.id === 'stage' || s.id === 'virtual') && s.power !== false ? 'power' : 'none';
    }
    function laneWords(p: PairPlan) {
      return (
        st.lanes
          .map(l => (p.lanes[l] ? nameOf(p.lanes[l]) : ''))
          .filter(Boolean)
          .join(' vs ') || 'nobody'
      );
    }
    const fwd = (f: (r: ReturnType<typeof R.create>) => Drag.Command[]) => (run ? f(run) : []);
    const done = () => !!run && ['finished', 'judged', 'aborted'].includes(run.state);
    // the judge's verdict (once the run is finished; under review the director resolves first) and its commands (the win light)
    function finishCommands(): Drag.Command[] {
      if (!run || judged || !['finished', 'aborted', 'judged'].includes(run.state)) return [];
      const j = run.judge({ dials: runPlan ? runPlan.dials : {} });
      judged = j.verdict;
      verdict = judged ? apply(judged, change) : null;
      if (!change || !verdict || !j.commands.length) return j.commands;
      // (the win light follows a change the director made before the run was judged)
      const rest = j.commands.filter(c => c.cmd !== 'win');
      const end = rest.find(c => c.cmd === 'state');
      return verdict.winner && end ? [{ cmd: 'win', lane: verdict.winner, at: end.at }, ...rest] : rest;
    }
    function judge(): Drag.Verdict | null {
      if (!run) return null;
      if (!judged) finishCommands();
      return verdict;
    }
    // the director's changes on the judge's verdict: a foul per lane (null: none) and/or the winner (or a rerun)
    function apply(v: Drag.Verdict, c: Change | null): Drag.Verdict {
      if (!c) return v;
      let n: Drag.Verdict = clone(v);
      const lanes = LANES.filter(l => n.perLane[l]);
      if (c.rerun) {
        n.winner = n.loser = null;
        n.reason = 'rerun';
        n.rerun = true;
        n.mov = null;
        n.notes = [...n.notes, 'Rerun (race director).'];
        return n;
      }
      const changed = lanes.filter(l => c.fouls && l in c.fouls);
      if (changed.length && run) {
        // the judge decides again, from the fouls as they are now (first or worse, both the same foul, a bye), else from the times
        for (const l of changed) n.perLane[l]!.fouls = c.fouls![l] ? [c.fouls![l]!] : [];
        n = J.decide({ ...run.result(), aborted: false }, n.perLane, run.profile, { strip });
        n.notes = [...n.notes, 'Foul changed by the race director.'];
      }
      if (c.winner !== undefined && (c.winner !== n.winner || n.rerun)) {
        n.winner = c.winner;
        n.loser = c.winner && lanes.length === 2 ? other(c.winner) : null;
        n.rerun = false;
        n.mov = null; // (not won on the track, so not by a distance)
        const lf = n.loser ? n.perLane[n.loser]!.fouls[0] : undefined;
        n.reason = !c.winner ? 'noShow' : lanes.length === 1 ? 'bye' : !lf ? 'director' : lf === 'noStart' ? 'noShow' : lf;
        n.notes = [...n.notes, 'Winner set by the race director.'];
      }
      return n;
    }
    // the director changes a foul or the winner, or asks for a rerun (null: every change is taken back)
    function setChange(c: Change | null) {
      if (!c) change = null;
      else {
        const n: Change = { ...(change || {}) };
        if (c.fouls) n.fouls = { ...(n.fouls || {}), ...c.fouls };
        if ('winner' in c) n.winner = c.winner;
        else if (c.fouls) delete n.winner;
        if ('rerun' in c) n.rerun = !!c.rerun;
        if (!n.rerun) delete n.rerun;
        change = n;
      }
      if (judged) verdict = apply(judged, change);
      return verdict;
    }

    // the beam events of a pass as they are kept. A beam that flickers gives thousands: then per beam and edge only the last ones before the tree
    // and the first ones after it, plus the edges the times came from.
    const BEAMS_ALL = 1500,
      BEAMS_EACH = 60;
    function keptBeams(list: Drag.SensorEvent[], treeStart: number | null, used: (number | null)[]): Drag.SensorEvent[] {
      if (list.length <= BEAMS_ALL) return list;
      const groups = new Map<string, Drag.SensorEvent[]>();
      for (const e of [...list].sort((a, b) => a.us - b.us)) {
        const k = `${e.role}:${e.edge}:${treeStart !== null && e.us >= treeStart}`;
        const g = groups.get(k);
        if (g) g.push(e);
        else groups.set(k, [e]);
      }
      const keep = new Set<Drag.SensorEvent>();
      for (const [k, g] of groups) (k.endsWith('true') ? g.slice(0, BEAMS_EACH) : g.slice(-BEAMS_EACH)).forEach(e => keep.add(e));
      return list.filter(e => keep.has(e) || used.includes(e.us));
    }
    // the passes of the run that is judged, one per lane
    function passRows(v: Drag.Verdict, rerun: boolean, date: string): PassRow[] {
      if (!run || !runPlan) return [];
      const data = run.result();
      const out: PassRow[] = [];
      const single = LANES.filter(l => data.lanes[l]).length === 1;
      // (a source that does not measure the reaction time or the ET: those figures are not kept)
      const noRt = !!source && source.rt === false,
        noEt = !!source && source.et === false;
      for (const l of LANES) {
        const d = data.lanes[l],
          pl0 = v.perLane[l];
        const pl =
          pl0 && (noRt || noEt)
            ? {
                ...pl0,
                rt: noRt ? null : pl0.rt,
                et: noEt ? null : pl0.et,
                speed: noEt ? null : pl0.speed,
                splits: noEt ? {} : pl0.splits,
                package: null
              }
            : pl0;
        if (!d || !pl) continue;
        const e = entry(runPlan.lanes[l]);
        if (!e) continue;
        const result: PassRow['result'] = rerun
          ? 'rerun'
          : single
            ? v.reason === 'bye' && runPlan.bye && LADDERS.includes(runPlan.step)
              ? 'bye'
              : 'single'
            : v.winner === l
              ? 'win'
              : v.winner
                ? 'loss'
                : 'none';
        out.push({
          kind: 'pass',
          runId: data.id,
          pairId: runPlan.id,
          eventId: st.eventId,
          phase: runPlan.step,
          round: runPlan.round,
          session: runPlan.session,
          entryId: e.id,
          driverId: e.driverId,
          carId: e.carId,
          ownerId: e.ownerId,
          classId: e.classId,
          trackId: strip.id,
          lane: l === 'L' ? 1 : 2,
          laneId: l,
          dialUs: pl.dialUs,
          rtUs: pl.rt,
          etUs: pl.et,
          speedMmps: pl.speed ? Math.round(pl.speed.mmps) : null,
          splits: { ...pl.splits },
          time: ok(pl.et) ? pl.et / 1000 : 0,
          invalid: (!ok(pl.et) && !noEt) || pl.fouls.length > 0,
          result,
          reason: v.reason,
          winner: v.winner === l,
          fouls: pl.fouls.slice(),
          movUs: v.winner === l && v.mov ? v.mov.us : null,
          holeshot: v.winner === l && v.reason === 'holeshot',
          package: pl.package,
          dialDelta: pl.dialDelta,
          conditions: { ...st.conditions },
          tyreSetId: e.tyreSetId,
          beams: keptBeams(
            data.events.filter(x => x.lane === l),
            data.treeStart,
            [d.leave, d.finishAt, ...Object.values(d.beams)]
          ),
          treeStartUs: data.treeStart,
          greenUs: d.green,
          greenFrom: d.greenFrom,
          source: source ? { ...source } : null,
          rerun,
          director: !!change,
          date
        });
      }
      return out;
    }
    function summary(v: Drag.Verdict, rerun: boolean, t: number): RunSummary {
      const p = runPlan!;
      const per: RunSummary['per'] = {};
      for (const l of LANES) {
        const pl = v.perLane[l];
        if (pl) per[l] = { rt: pl.rt, et: pl.et, mph: pl.speed ? pl.speed.realMph : null, fouls: pl.fouls.slice() };
      }
      return {
        runId: run!.result().id,
        pairId: p.id,
        step: p.step,
        label: p.label,
        lanes: { ...p.lanes },
        winner: v.winner ? p.lanes[v.winner] || null : null,
        reason: v.reason,
        rerun,
        movUs: v.mov ? v.mov.us : null,
        per,
        at: t
      };
    }
    function forget() {
      run = null;
      runPlan = null;
      verdict = judged = null;
      change = null;
    }
    const pushUndo = () => {
      undoStack.push(clone(st));
      if (undoStack.length > 20) undoStack.shift();
    };

    // accept the run: keep its passes, give the result to the event, move on. Returns what happened (for the commentary and the screens).
    function accept(t: number, date = new Date().toISOString()): { ok: boolean; notes: Note[]; passes: PassRow[] } {
      const notes: Note[] = [];
      if (!run || !runPlan) return { ok: false, notes, passes: [] };
      if (run.state === 'review') run.resolve(t);
      const v = judge();
      if (!v) return { ok: false, notes, passes: [] };
      if (v.rerun || v.reason === 'rerun') return rerun(t, date);
      pushUndo();
      const p = runPlan;
      const rows = passRows(v, false, date);
      st.passes.push(...rows);
      st.runs.unshift(summary(v, false, t));
      if (st.runs.length > 500) st.runs.length = 500;
      st.runNo++;
      const s = p.step;
      const winId = v.winner ? p.lanes[v.winner] || null : null;
      notes.push({
        kind: 'result',
        winner: winId,
        reason: v.reason,
        movUs: v.mov ? v.mov.us : null,
        step: s,
        single: !p.lanes.L || !p.lanes.R
      });
      if (s === 'qualifying') {
        const before = qualifying();
        st.qual.passes.push(...rows.map(qualPass));
        st.qual.done.push(p.id);
        const after = qualifying();
        const no1 = after.rows[0],
          was = before.rows[0];
        if (no1 && no1.best && (!was || !was.best || was.entryId !== no1.entryId))
          notes.push({ kind: 'newNo1', entryId: no1.entryId, et: no1.best.et });
        if (after.showBump && after.bumpSpot) {
          const bb = before.bumpSpot ? before.rows[before.bumpSpot - 1] : null,
            ab = after.rows[after.bumpSpot - 1];
          if (ab && ab.best && (!bb || bb.entryId !== ab.entryId || !bb.best || bb.best.et !== ab.best.et))
            notes.push({ kind: 'bump', entryId: ab.entryId, et: ab.best.et, out: bb && bb.entryId !== ab.entryId ? bb.entryId : null });
        }
        const sess = st.qual.session;
        if (roundPairs(sess).every((_x, k) => st.qual.done.includes(`q${sess}-${k + 1}`))) {
          log(t, `Qualifying session ${sess} is over.`);
          st.qual.session++;
        }
      } else if (s === 'testTune') {
        st.tt.done.push(p.id);
        const r = st.tt.round;
        if (roundPairs(r).every((_x, k) => st.tt.done.includes(`t${r}-${k + 1}`))) st.tt.round++;
      } else if (s === 'proxy') {
        st.proxy.passes.push(...rows.map(qualPass));
        st.proxy.done.push(p.id);
        const r = st.proxy.round;
        if (roundPairs(r).every((_x, k) => st.proxy.done.includes(`p${r}-${k + 1}`))) st.proxy.round++;
      } else if (LADDERS.includes(s)) {
        const L = st.ladder,
          pair = L.pairs.find((x: { id: string }) => x.id === p.id);
        st.ladder = E.record(L, p.id, v, p.lanes);
        if (pair && winId)
          notes.push({
            kind: pair.round === L.rounds ? 'final' : 'roundWinner',
            entryId: winId,
            round: pair.round,
            roundName: E.roundName(pair.round, L.rounds)
          });
        const champ = E.champion(st.ladder);
        if (champ) notes.push({ kind: 'champion', entryId: champ });
      } else if (s === 'koth') {
        const was = st.koth.king;
        st.koth = E.kothRecord(st.koth, winId, false);
        notes.push({ kind: st.koth.king !== was ? 'newKing' : 'kingStays', entryId: st.koth.king });
      } else if (s === 'match') {
        st.match = E.matchRecord(st.match, v, p.lanes);
        const mw = E.matchWinner(st.match);
        if (mw) notes.push({ kind: 'final', entryId: mw, round: null });
      }
      log(t, `${p.label}: ${resultWords(v, p)}`);
      st.current = null;
      forget();
      if (stepOver()) {
        nextStep(t);
        notes.push({ kind: 'step', step: step(), done: st.done });
      }
      const nx = upcoming(1);
      if (nx[0]) notes.push({ kind: 'onDeck', pair: nx[0] });
      return { ok: true, notes, passes: rows };
    }
    function resultWords(v: Drag.Verdict, p: PairPlan) {
      const w = v.winner ? nameOf(p.lanes[v.winner]) : '';
      const why: Record<string, string> = {
        faster: 'faster',
        holeshot: 'holeshot',
        redLight: "the other's red light",
        breakout: "the other's breakout",
        deslot: "the other's deslot",
        noShow: 'a no-show',
        bye: 'a bye run',
        dq: 'a disqualification',
        director: "the race director's decision"
      };
      if (!w) return v.reason === 'rerun' ? 'rerun.' : 'no winner.';
      return `${w} wins (${why[v.reason] || v.reason}${v.mov && v.reason !== 'bye' ? ', by ' + (v.mov.us / 1e6).toFixed(4) : ''}).`;
    }
    // run the pair again: the passes of this run are kept as reruns (when it had times); the pair stays the current one
    function rerun(t: number, date = new Date().toISOString()): { ok: boolean; notes: Note[]; passes: PassRow[] } {
      const notes: Note[] = [];
      if (!run || !runPlan) return { ok: false, notes, passes: [] };
      pushUndo();
      let rows: PassRow[] = [];
      if (!['idle', 'judged', 'aborted', 'finished', 'review'].includes(run.state)) run.abort(t, 'rerun');
      if (run.state === 'review') run.resolve(t);
      const v = run.state === 'idle' ? null : judge();
      const hasTimes = !!v && LANES.some(l => v.perLane[l] && (ok(v.perLane[l]!.et) || ok(v.perLane[l]!.rt)));
      if (v && hasTimes) {
        rows = passRows(v, true, date);
        st.passes.push(...rows);
        st.runs.unshift(summary(v, true, t));
      }
      log(t, `${runPlan.label}: rerun.`);
      notes.push({ kind: 'rerun' });
      st.current = clone(runPlan);
      forget();
      refreshCurrent(); // (a dial-in typed since the call counts)
      return { ok: true, notes, passes: rows };
    }
    // stop the run (the tree or the pass): nothing is kept; the pair stays the current one (clearRun to call it again)
    function abort(t: number, why = 'race director'): Drag.Command[] {
      if (!run || run.state === 'judged' || run.state === 'aborted') return [];
      const c = run.abort(t, why);
      log(t, `${runPlan ? runPlan.label : 'Run'}: aborted (${why}).`);
      return c;
    }
    function clearRun() {
      if (busy()) return false;
      if (runPlan) st.current = clone(runPlan);
      forget();
      refreshCurrent();
      return true;
    }
    function undo(t: number) {
      if (busy()) return false;
      if (waits()) {
        // (a result that is not accepted yet goes first; the run before it stays)
        const label = runPlan ? runPlan.label : 'Run';
        clearRun();
        log(t, `${label}: the result was dropped before it was accepted.`);
        return true;
      }
      if (!undoStack.length) return false;
      const was = st;
      st = undoStack.pop()!;
      forget();
      keepDials(was);
      log(t, 'Undo: the last accepted run was taken back. The dial-ins stay as they are now.');
      return true;
    }
    const waits = () => !!run && run.state === 'judged' && !!judge();
    // an undo takes back a run, not the dial-ins that were typed since
    function keepDials(was: typeof st) {
      for (const e of was.entrants) {
        const mine = entry(e.id);
        if (mine) mine.dialUs = e.dialUs;
      }
      if (st.ladder && was.ladder) st.ladder.dials = clone(was.ladder.dials);
      refreshCurrent();
    }
    // the director ends the step now (test & tune, or a step cut short)
    function endStep(t: number) {
      if (busy()) return false;
      pushUndo();
      forget();
      nextStep(t);
      return true;
    }
    // a bracket/index dial-in for the round that is next (null: none); also the entrant's default from now on
    function setDial(entryId: string, us: number | null) {
      const s = step();
      const v = ok(us) && us > 0 ? Math.round(us) : null;
      if (st.ladder && (s === 'bracket' || s === 'index')) {
        const nx = E.nextPairs(st.ladder);
        const round = nx.length ? Math.min(...nx.map((x: { round: number }) => x.round)) : 1;
        st.ladder = E.setDial(st.ladder, entryId, round, v);
        // (after an undo a later round may still hold an older one)
        for (const r of Object.keys(st.ladder.dials)) if (Number(r) > round) delete st.ladder.dials[r][entryId];
      }
      const e = entry(entryId);
      if (e) e.dialUs = v;
      refreshCurrent();
    }
    // the pair to call next (a pair of upcoming(); null: the first one)
    function choose(p: PairPlan | null) {
      if (busy()) return false;
      forget();
      st.current = p ? (kothAt(p) && pairNow(p)) || clone(p) : null;
      return true;
    }
    // the two racers of the next pair change lanes, for this pair only (a rerun keeps it); before the call, never with a pair on the strip
    function swapLanes(t: number) {
      if (busy() || waits() || !twoLanes()) return false;
      const p = (run && runPlan) || st.current || upcoming(1)[0];
      if (!p) return false;
      const k = p.step + ':' + p.id,
        was = st.swaps || [];
      st.swaps = was.includes(k) ? was.filter(x => x !== k) : [...was, k];
      forget();
      st.current = pairNow(p);
      if (st.current) log(t, `${p.label}: lanes swapped, ${laneWords(st.current)}.`);
      return true;
    }
    function refreshCurrent() {
      if (st.current && !busy()) st.current = pairNow(st.current) || st.current;
    }
    function setPreference(entryId: string, lane: Drag.Lane) {
      if (st.ladder) st.ladder = E.setPreference(st.ladder, entryId, lane);
      refreshCurrent();
    }
    // false: a figure that is not a number was left as it was (a decimal comma is fine)
    function setConditions(c: { [K in keyof Conditions]?: Conditions[K] | string }) {
      let good = true;
      const n = (v: unknown, old: number | null) => {
        const s = typeof v === 'string' ? v.trim().replace(',', '.') : v;
        if (s === '' || s === null || s === undefined) return null;
        if (Number.isFinite(Number(s))) return Number(s);
        good = false;
        return old;
      };
      st.conditions = {
        trackC: 'trackC' in c ? n(c.trackC, st.conditions.trackC) : st.conditions.trackC,
        airC: 'airC' in c ? n(c.airC, st.conditions.airC) : st.conditions.airC,
        humidity: 'humidity' in c ? n(c.humidity, st.conditions.humidity) : st.conditions.humidity,
        prep: 'prep' in c ? String(c.prep || '').slice(0, 120) : st.conditions.prep
      };
      return good;
    }

    // ---- what the screens and the save read ----
    function standings() {
      const mine = (id: string) => st.passes.filter(p => p.entryId === id && !p.rerun);
      const row = (id: string, pos: number, extra: Record<string, unknown> = {}) => {
        const e = entry(id)!;
        let b: PassRow | null = null,
          rt: number | null = null;
        for (const p of mine(id)) {
          if (!p.invalid && ok(p.etUs) && (!b || p.etUs! < b.etUs!)) b = p;
          if (ok(p.rtUs) && p.rtUs >= 0 && (rt === null || p.rtUs < rt)) rt = p.rtUs;
        }
        return {
          pos,
          entryId: id,
          driverId: e.driverId,
          carId: e.carId,
          classId: e.classId,
          ownerId: e.ownerId,
          driverName: e.name,
          carName: e.car,
          best: b ? b.etUs! / 1000 : null,
          bestEtUs: b ? b.etUs : null,
          bestSpeedMmps: b ? b.speedMmps : null,
          bestRtUs: rt,
          passes: mine(id).length,
          wins: mine(id).filter(p => p.result === 'win' || p.result === 'bye').length,
          ...extra
        };
      };
      const reached = st.steps.filter((_s, i) => i <= st.stepIdx || st.done);
      const headsUp = [...reached].reverse().find(s => HEADS_UP.includes(s));
      if (headsUp && LADDERS.includes(headsUp) && st.ladder)
        return E.standings(st.ladder).map(x => row(x.entryId, x.place, { out: x.out, ladderWins: x.wins }));
      if (headsUp === 'koth' && st.koth) {
        const k = st.koth;
        return [k.king, ...k.order.filter((id: string) => id !== k.king)]
          .filter(Boolean)
          .map((id: string, i: number) => row(id, i + 1, { defenses: k.defenses[id] || 0 }));
      }
      if (headsUp === 'match' && st.match) {
        const m = st.match,
          w = E.matchWinner(m);
        return (w ? [w, w === m.a ? m.b : m.a] : [m.a, m.b]).map((id: string, i: number) =>
          row(id, w ? i + 1 : 1, { matchWins: m.wins[id] || 0 })
        );
      }
      if (st.steps.includes('proxy')) return proxyOrder().rows.map(r => row(r.entryId, r.pos));
      if (st.steps.includes('qualifying')) return qualifying().rows.map(r => row(r.entryId, r.pos, { inField: r.inField, bump: r.bump }));
      const list = st.entrants.map(e => ({ id: e.id, r: row(e.id, 0) }));
      list.sort((a, b) => (a.r.bestEtUs ?? Infinity) - (b.r.bestEtUs ?? Infinity));
      return list.map((x, i) => ({ ...x.r, pos: i + 1 }));
    }
    // the event record as it is saved (entity dragevents)
    function eventRecord(o: { setupId?: string; stripId?: string; profileId?: string; date?: string; sessionId?: string } = {}) {
      return {
        id: st.eventId,
        name: st.name,
        date: o.date || new Date().toISOString(),
        setupId: o.setupId || '',
        kind: st.kind,
        stripId: o.stripId || strip.id,
        profileId: o.profileId || baseProfile.id,
        profile: clone(baseProfile), // (the rules it was raced with: its points stay when the profile is changed later)
        program: st.steps.map((s, i) => ({
          kind: s,
          name: STEP_NAMES[s],
          status: st.done || i < st.stepIdx ? 'done' : i === st.stepIdx ? 'running' : 'next'
        })),
        entries: st.entrants.map(e => ({
          id: e.id,
          driverId: e.driverId,
          carId: e.carId,
          classId: e.classId,
          ownerId: e.ownerId,
          name: e.name,
          car: e.car,
          dialUs: e.dialUs,
          indexUs: e.indexUs,
          seed: e.seed,
          checkedIn: true,
          tech: 'ok'
        })),
        qualifying: st.steps.includes('qualifying')
          ? { passes: clone(st.qual.passes), rows: qualifying().rows, sessions: st.opts.qualifySessions }
          : null,
        ladder: st.ladder ? clone(st.ladder) : null,
        koth: st.koth ? clone(st.koth) : null,
        match: st.match ? clone(st.match) : null,
        results: standings(),
        status: st.done ? 'done' : 'open',
        sessionIds: o.sessionId ? [o.sessionId] : []
      };
    }
    // the review of the run that is judged: the verdict (with the director's changes), the judge's own, the slip
    function review() {
      const v = judge();
      if (!v || !run || !runPlan) return null;
      const slip = SL.fromVerdict(v, run.result(), { strip, profile: run.profile, title: runPlan.label });
      return { verdict: v, judged, slip, plan: clone(runPlan), changed: !!change, change: clone(change), words: J.words(v) };
    }
    function snapshot(t: number) {
      const s = step();
      return {
        step: s,
        stepName: s ? STEP_NAMES[s] : '',
        done: st.done,
        current: st.current ? clone(st.current) : null,
        run: run ? run.snapshot(t) : null,
        // (after an abort the pair as it will be called again, with a dial-in typed since)
        plan: runPlan ? clone(run && run.state === 'aborted' && st.current ? st.current : runPlan) : null,
        verdict: run && (run.state === 'finished' || run.state === 'judged' || run.state === 'aborted') ? judge() : null,
        upcoming: upcoming(4),
        runs: st.runs.slice(0, 30),
        log: st.log.slice(0, 50)
      };
    }

    if (o.state) refreshCurrent(); // (a pair that was called by an older version: its class indexes were not kept with it)
    return {
      get state() {
        return st;
      },
      get run() {
        return run;
      },
      get plan() {
        return runPlan;
      },
      get strip() {
        return strip;
      },
      get profile() {
        return baseProfile;
      },
      profileFor,
      entry,
      nameOf,
      step,
      upcoming,
      stepOver,
      busy,
      call,
      startStaging: (t: number) => fwd(r => r.startStaging(t)),
      sensor: (ev: Drag.SensorEvent) => fwd(r => r.sensor(ev)).concat(finishCommands()),
      treeGreen: (lane: Drag.Lane, us: number) => fwd(r => r.treeGreen(lane, us)),
      go: (t: number, o?: { force?: boolean }) => fwd(r => r.go(t, o)).concat(finishCommands()),
      tick: (t: number) => fwd(r => r.tick(t)).concat(finishCommands()),
      next: () => (run ? run.next() : null),
      deslot: (lane: Drag.Lane, t: number) => fwd(r => r.deslot(lane, t)).concat(finishCommands()),
      dq: (lane: Drag.Lane, why: string, t: number) => fwd(r => r.dq(lane, why, t)).concat(finishCommands()),
      resolve: (t: number) => fwd(r => r.resolve(t)).concat(finishCommands()),
      pause: (t: number, hold = false) => fwd(r => r.pause(t, hold)),
      resume: (t: number) => fwd(r => r.resume(t)),
      finishCommands,
      done,
      judge,
      /** the power that still has to go off after the finish; read it before accept, rerun, undo or clearRun */
      openCuts: () => fwd(r => r.openCuts()),
      review,
      setChange,
      accept,
      rerun,
      abort,
      clearRun,
      undo,
      canUndo: () => undoStack.length > 0 || waits(),
      endStep,
      choose,
      swapLanes,
      setDial,
      setPreference,
      setConditions,
      setSource: (s: Record<string, unknown> | null) => {
        source = s;
      },
      qualifying,
      standings,
      eventRecord,
      snapshot,
      log
    };
  }

  const api = { create, entryOf, STEP_NAMES, HEADS_UP, LADDERS };
  root.DragSession = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragSession: typeof DragSessionLib;
