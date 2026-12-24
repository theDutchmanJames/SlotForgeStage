// Drag event formats (SlotForge Stage): qualifying (sessions, order, tie-breaks, field, bump spot), the eliminations ladder (4/8/16/32 with byes for
// the top seeds and lane choice), bracket dial-ins per round, King of the Hill, match race (best of N, lanes swap), and series points. The pairs it
// gives are run with DragRun and judged with DragJudge; their verdicts come back here. Plain data in, new plain data out (JSON-safe, nothing is
// changed in place), so an event can be saved, undone and replayed. Pure: no page, no store.
// The global is DragEvents (not DragEvent: that is the browser's drag-and-drop event).
// Choices where ENGINE-SPEC.md is silent (docs/ENGINE-DECISIONS.md):
// - Qualifying: a pass counts when it has an ET and no deslot or dq (a red light still gives a qualifying time). qualifyBy 'rt' ranks the best
//   non-negative RT; 'package' RT + ET; 'index' the ET closest above the entry's index (entry.dialUs), passes under the index rank after those.
//   Entrants without a valid pass come last, in entry order. The bump spot is the last place in the field, shown only when entrants > field.
// - Ladder: the field is cut to 32; the ladder is the smallest of 4/8/16/32 that holds it; seeds that are not there are byes (the top seeds get them).
//   A pair whose two feeders both ended without a winner has no one in it and gives the next round a bye.
// - Lane choice: the chooser takes their preferred lane (setPreference; default Left). 'betterLastEt' compares the previous round's ETs (an entrant
//   without an ET loses the comparison; passBye 'losesLaneChoice': an entrant who did not run their bye loses lane choice); equal → better seed.
//   'alternate': each entrant takes the other lane than in their last run; when that does not settle it the better seed chooses.
// - Series points: profile.points.rounds is indexed by rounds won (a bye counts as a round won): in a 16-car ladder the winner has 4 wins and gets
//   rounds[4]; a missing index takes the last value. Qualifying bonus by position, record bonus per record, attendance for every entrant.
const DragEventsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const LANES: Drag.Lane[] = ['L', 'R'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

  const FORMATS = [
    { id: 'testTune', name: 'Test & Tune', text: 'Practice passes; no ladder, every pass goes in the logbook.' },
    { id: 'qualifying', name: 'Qualifying', text: 'Sessions of passes; the best pass sets the order and the field for eliminations.' },
    {
      id: 'ladder',
      name: 'Eliminations ladder',
      text: 'Heads-up pairs from the qualifying order (1 v 16, 8 v 9 ...); winners advance, byes for short fields.'
    },
    {
      id: 'bracket',
      name: 'Bracket',
      text: 'A ladder with dial-ins: the slower dial gets the green earlier; running under the dial is a breakout.'
    },
    { id: 'index', name: 'Index', text: "A ladder with each class's index as its dial-in." },
    { id: 'koth', name: 'King of the Hill', text: 'The king stays on and takes on every challenger; the last king wins.' },
    { id: 'match', name: 'Match race', text: 'Two racers, best of N runs, swapping lanes every run.' },
    { id: 'proxy', name: 'Proxy', text: 'Mailed-in cars run by someone else (often relay launch); ranked by ET.' }
  ];

  // ---- qualifying ----
  interface Pass {
    entryId: string;
    session?: number;
    et: number | null;
    speedMmps?: number | null;
    rt?: number | null;
    fouls?: string[];
    runId?: string;
  }
  interface QualRow {
    pos: number;
    entryId: string;
    best: Pass | null;
    passes: number;
    inField: boolean;
    bump: boolean;
  }
  const validPass = (p: Pass) =>
    ok(p.et) && p.et > 0 && !(p.fouls || []).some(f => f === 'deslot' || f === 'dq' || f === 'noShow' || f === 'noStart');
  // the key a pass ranks by (lower is better; null: it does not rank)
  function keyOf(p: Pass, by: Drag.Profile['qualifyBy'], index: number | null): [number, number] | null {
    if (!validPass(p)) return null;
    if (by === 'package') return ok(p.rt) ? [0, p.rt + p.et!] : null;
    if (by === 'rt') return ok(p.rt) && p.rt >= 0 ? [0, p.rt] : null;
    if (by === 'index') {
      if (!ok(index)) return [1, p.et!];
      const d = p.et! - index;
      return d >= 0 ? [0, d] : [1, -d];
    }
    return [0, p.et!];
  }
  const cmpKey = (a: [number, number] | null, b: [number, number] | null) =>
    a === null && b === null ? 0 : a === null ? 1 : b === null ? -1 : a[0] - b[0] || a[1] - b[1];
  const tieCmp = (a: Pass, b: Pass, order: Drag.Profile['qualifyTie']) => {
    for (const k of order) {
      let d = 0;
      if (k === 'et') d = (a.et ?? Infinity) - (b.et ?? Infinity);
      else if (k === 'speed') d = (b.speedMmps ?? -Infinity) - (a.speedMmps ?? -Infinity);
      else d = (ok(a.rt) && a.rt >= 0 ? a.rt : Infinity) - (ok(b.rt) && b.rt >= 0 ? b.rt : Infinity);
      if (d && Number.isFinite(d)) return d;
    }
    return 0;
  };
  function qualify(
    entries: Drag.Entry[],
    passes: Pass[],
    profile: Pick<Drag.Profile, 'qualifyBy' | 'qualifyTie'>,
    opts: { field?: number } = {}
  ): { rows: QualRow[]; field: number; bumpSpot: number | null; showBump: boolean } {
    const by = profile.qualifyBy,
      ties = profile.qualifyTie;
    const rows = entries.map((e, i) => {
      const mine = passes.filter(p => p.entryId === e.id);
      const index = ok(e.dialUs) ? e.dialUs : null;
      let best: Pass | null = null;
      for (const p of mine) {
        const c = cmpKey(keyOf(p, by, index), best ? keyOf(best, by, index) : null);
        if (keyOf(p, by, index) && (c < 0 || (c === 0 && best && tieCmp(p, best, ties) < 0))) best = p;
      }
      return { e, i, best, key: best ? keyOf(best, by, index) : null, n: mine.length };
    });
    rows.sort((a, b) => cmpKey(a.key, b.key) || (a.best && b.best ? tieCmp(a.best, b.best, ties) : 0) || a.i - b.i);
    const field = Math.max(1, Math.min(32, Math.floor(opts.field || 32)));
    const showBump = entries.length > field;
    const inField = Math.min(field, rows.length);
    return {
      rows: rows.map((r, k) => ({
        pos: k + 1,
        entryId: r.e.id,
        best: r.best,
        passes: r.n,
        inField: k < field,
        bump: showBump && k === inField - 1
      })),
      field,
      bumpSpot: showBump ? inField : null,
      showBump
    };
  }
  // the pairs of a qualifying session: in entry order, two by two; the lanes swap every session (an odd entrant runs a single)
  function sessionPairs(entries: Drag.Entry[], session: number): { L: Drag.Entry | null; R: Drag.Entry | null }[] {
    const out: { L: Drag.Entry | null; R: Drag.Entry | null }[] = [];
    for (let i = 0; i < entries.length; i += 2) {
      const a = entries[i],
        b = entries[i + 1] || null;
      out.push(session % 2 === 1 ? { L: a, R: b } : { L: b, R: a });
    }
    return out.map(p => (p.L === null && p.R ? { L: p.R, R: null } : p));
  }

  // ---- ladder ----
  // the seed pairing order of a ladder: 1 v 16, 8 v 9, 4 v 13, 5 v 12, 2 v 15, 7 v 10, 3 v 14, 6 v 11 for 16
  function seedOrder(size: number): number[] {
    let order = [1, 2];
    while (order.length < size) {
      const n = order.length * 2;
      order = order.flatMap(s => [s, n + 1 - s]);
    }
    return order;
  }
  const ladderSize = (n: number) => [4, 8, 16, 32].find(s => s >= n) || 32;
  const roundsOf = (size: number) => Math.round(Math.log2(size));
  function roundName(round: number, rounds: number) {
    if (round === rounds) return 'Final';
    if (round === rounds - 1) return 'Semi-final';
    if (round === rounds - 2) return 'Quarter-final';
    return 'Round ' + round;
  }

  interface Seat {
    entryId: string;
    seed: number;
  }
  interface LadderPair {
    id: string;
    round: number;
    slot: number;
    a: Seat | null;
    b: Seat | null;
    done: boolean;
    winner: string | null;
    reason: string | null;
    /** the runs it took (reruns included) */
    runs: number;
    bye: boolean;
    lanes: Partial<Record<Drag.Lane, string | null>> | null;
  }
  interface LadderEntrant {
    lastEt: number | null;
    lastLane: Drag.Lane | null;
    passedBye: boolean;
    wins: number;
    out: number | null;
  }
  interface Ladder {
    size: number;
    rounds: number;
    seeds: string[];
    pairs: LadderPair[];
    entrants: Record<string, LadderEntrant>;
    prefs: Record<string, Drag.Lane>;
    dials: Record<string, Record<string, number | null>>;
    laneChoice: Drag.Profile['laneChoice'];
    byeRun: Drag.Profile['byeRun'];
    passBye: Drag.Profile['passBye'];
    /** after every round the best one left meets the last one left (a ladder template) */
    reseed?: boolean;
  }
  /** a ladder template: its own seats of round 1 (the seeds, pair by pair), drawn by lot, seeded again after every round */
  interface LadderPlan {
    size?: number;
    order?: number[] | null;
    draw?: boolean;
    reseed?: boolean;
    random?: () => number;
  }
  // the seats of a template fit a ladder when every seed is in them once
  const orderFits = (order: unknown, size: number): order is number[] =>
    Array.isArray(order) &&
    order.length === size &&
    new Set(order).size === size &&
    order.every(n => Number.isInteger(n) && n >= 1 && n <= size);
  const pairId = (round: number, slot: number) => `r${round}s${slot}`;

  function createLadder(
    seedIds: string[],
    profile: Pick<Drag.Profile, 'laneChoice' | 'byeRun' | 'passBye'>,
    opts: LadderPlan = {}
  ): Ladder {
    const seeds = [...new Set(seedIds)].slice(0, 32);
    const size = opts.size && [4, 8, 16, 32].includes(opts.size) && opts.size >= seeds.length ? opts.size : ladderSize(seeds.length);
    const rounds = roundsOf(size),
      order = orderFits(opts.order, size) ? opts.order : seedOrder(size);
    const lot = seeds.map((_, i) => i + 1); // (drawn by lot: the places are shuffled, everybody keeps the seed that was earned)
    if (opts.draw)
      for (let i = lot.length - 1; i > 0; i--) {
        const k = Math.floor((opts.random || Math.random)() * (i + 1));
        [lot[i], lot[k]] = [lot[k], lot[i]];
      }
    const seat = (s: number): Seat | null => (s <= seeds.length ? { entryId: seeds[lot[s - 1] - 1], seed: lot[s - 1] } : null);
    const pairs: LadderPair[] = [];
    for (let r = 1; r <= rounds; r++)
      for (let k = 0; k < size / 2 ** r; k++)
        pairs.push({
          id: pairId(r, k),
          round: r,
          slot: k,
          a: r === 1 ? seat(order[2 * k]) : null,
          b: r === 1 ? seat(order[2 * k + 1]) : null,
          done: false,
          winner: null,
          reason: null,
          runs: 0,
          bye: false,
          lanes: null
        });
    const L: Ladder = {
      size,
      rounds,
      seeds,
      pairs,
      entrants: Object.fromEntries(seeds.map(id => [id, { lastEt: null, lastLane: null, passedBye: false, wins: 0, out: null }])),
      prefs: {},
      dials: {},
      laneChoice: profile.laneChoice,
      byeRun: profile.byeRun,
      passBye: profile.passBye
    };
    if (opts.reseed) L.reseed = true;
    for (const p of L.pairs.filter(x => x.round === 1)) settleSeats(L, p);
    return L;
  }
  const find = (L: Ladder, id: string) => L.pairs.find(p => p.id === id) || null;
  const feeders = (L: Ladder, p: LadderPair) =>
    p.round === 1 ? [] : [find(L, pairId(p.round - 1, 2 * p.slot))!, find(L, pairId(p.round - 1, 2 * p.slot + 1))!];
  const ready = (L: Ladder, p: LadderPair) => !p.done && feeders(L, p).every(f => f.done);
  // a pair whose seats are known: a bye (one seat) or empty (none)
  function settleSeats(L: Ladder, p: LadderPair) {
    if (p.done || !ready(L, p)) return;
    const seats = [p.a, p.b].filter(Boolean) as Seat[];
    if (seats.length === 2) return;
    if (!seats.length) {
      p.done = true;
      p.reason = 'empty';
      advance(L, p);
      return;
    }
    p.bye = true;
    if (L.byeRun === 'free') {
      p.done = true;
      p.winner = seats[0].entryId;
      p.reason = 'bye';
      const e = L.entrants[p.winner];
      e.wins++;
      e.passedBye = true;
      e.lastEt = null;
      advance(L, p);
    }
  }
  // a round is over and the ladder is seeded again: best against last of those who are left
  function seatAgain(L: Ladder, round: number) {
    const of = L.pairs.filter(p => p.round === round);
    if (!of.every(p => p.done)) return;
    const left = of
      .map(p => [p.a, p.b].find(s => s && s.entryId === p.winner) || null)
      .filter((s): s is Seat => !!s)
      .sort((x, y) => x.seed - y.seed);
    const next = L.pairs.filter(p => p.round === round + 1),
      order = seedOrder(next.length * 2);
    next.forEach((n, k) => {
      n.a = left[order[2 * k] - 1] || null;
      n.b = left[order[2 * k + 1] - 1] || null;
    });
    next.forEach(n => settleSeats(L, n));
  }
  // the winner (or nobody) of a finished pair goes on to the next round
  function advance(L: Ladder, p: LadderPair) {
    for (const s of [p.a, p.b]) if (s && s.entryId !== p.winner && L.entrants[s.entryId]) L.entrants[s.entryId].out = p.round;
    if (p.round === L.rounds) return;
    if (L.reseed) return seatAgain(L, p.round);
    const n = find(L, pairId(p.round + 1, Math.floor(p.slot / 2)))!;
    const seat = p.winner ? [p.a, p.b].find(s => s && s.entryId === p.winner) || null : null;
    if (p.slot % 2 === 0) n.a = seat;
    else n.b = seat;
    settleSeats(L, n);
  }
  // the pairs that can run now, in ladder order
  const nextPairs = (L: Ladder) => L.pairs.filter(p => ready(L, p) && (p.a || p.b));

  // which lane each entrant of a pair gets, and who chose
  function lanesFor(L: Ladder, id: string): { L: string | null; R: string | null; chooser: string | null } {
    const p = find(L, id);
    if (!p) return { L: null, R: null, chooser: null };
    const seats = [p.a, p.b].filter(Boolean) as Seat[];
    if (!seats.length) return { L: null, R: null, chooser: null };
    const pref = (eid: string) => L.prefs[eid] || 'L';
    const assign = (chooser: Seat, other: Seat | null) => {
      const lane = pref(chooser.entryId);
      return lane === 'L'
        ? { L: chooser.entryId, R: other ? other.entryId : null, chooser: chooser.entryId }
        : { L: other ? other.entryId : null, R: chooser.entryId, chooser: chooser.entryId };
    };
    if (seats.length === 1) return assign(seats[0], null);
    const [x, y] = seats[0].seed < seats[1].seed ? seats : [seats[1], seats[0]]; // x: the better seed
    const ex = L.entrants[x.entryId],
      ey = L.entrants[y.entryId];
    if (L.laneChoice === 'alternate' && ex.lastLane && ey.lastLane && ex.lastLane !== ey.lastLane) {
      const xl: Drag.Lane = ex.lastLane === 'L' ? 'R' : 'L';
      return xl === 'L' ? { L: x.entryId, R: y.entryId, chooser: null } : { L: y.entryId, R: x.entryId, chooser: null };
    }
    if (L.laneChoice === 'betterLastEt' && p.round > 1) {
      if (L.passBye === 'losesLaneChoice' && ex.passedBye !== ey.passedBye) return assign(ex.passedBye ? y : x, ex.passedBye ? x : y);
      const a = ex.lastEt,
        b = ey.lastEt;
      if (ok(a) && (!ok(b) || a < b)) return assign(x, y);
      if (ok(b) && (!ok(a) || b < a)) return assign(y, x);
    }
    return assign(x, y);
  }
  // the dial-in of an entrant for a round: the last one set at or before it (null: none)
  function dialFor(L: Ladder, entryId: string, round: number): number | null {
    for (let r = round; r >= 1; r--) {
      const d = L.dials[r];
      if (d && Object.hasOwn(d, entryId)) return ok(d[entryId]) ? d[entryId] : null; // (null: taken away for this round)
    }
    return null;
  }
  const setDial = (L: Ladder, entryId: string, round: number, us: number | null): Ladder => {
    const n = clone(L);
    n.dials[round] = n.dials[round] || {};
    n.dials[round][entryId] = ok(us) && us > 0 ? Math.round(us) : null;
    return n;
  };
  const setPreference = (L: Ladder, entryId: string, lane: Drag.Lane): Ladder => {
    const n = clone(L);
    if (LANES.includes(lane)) n.prefs[entryId] = lane;
    return n;
  };
  // the dial-ins of a pair by lane (for DragRun.call and the judge)
  function dialsFor(L: Ladder, id: string): Partial<Record<Drag.Lane, number | null>> {
    const p = find(L, id);
    if (!p) return {};
    const lanes = lanesFor(L, id);
    return { L: lanes.L ? dialFor(L, lanes.L, p.round) : null, R: lanes.R ? dialFor(L, lanes.R, p.round) : null };
  }

  // a judged run of a pair: the winner goes on; a rerun keeps the pair open; no winner (both out) gives the next round a bye
  function record(
    L: Ladder,
    id: string,
    verdict: Pick<Drag.Verdict, 'winner' | 'reason' | 'rerun'> & { perLane?: Drag.Verdict['perLane'] },
    lanes: Partial<Record<Drag.Lane, string | null>>
  ): Ladder {
    const n = clone(L),
      p = find(n, id);
    if (!p || p.done || !ready(n, p)) return n;
    p.runs++;
    p.lanes = { L: lanes.L ?? null, R: lanes.R ?? null };
    for (const l of LANES) {
      const eid = lanes[l];
      if (!eid || !n.entrants[eid]) continue;
      const pl = verdict.perLane && verdict.perLane[l];
      n.entrants[eid].lastLane = l;
      n.entrants[eid].lastEt = pl && ok(pl.et) ? pl.et : null;
      n.entrants[eid].passedBye = false;
    }
    if (verdict.rerun || (verdict.winner === null && verdict.reason === 'rerun')) return n;
    const w = verdict.winner ? lanes[verdict.winner] || null : null;
    p.done = true;
    p.winner = w && [p.a, p.b].some(s => s && s.entryId === w) ? w : null;
    p.reason = verdict.reason;
    if (p.winner) n.entrants[p.winner].wins++;
    advance(n, p);
    return n;
  }
  // the same ladder run again on paper with other winners for some of its pairs. null: somebody else would have been in a pair that was already run
  function replay(L: Ladder, changes: Record<string, { winner: string | null; reason: string }>): Ladder | null {
    const n = clone(L);
    for (const e of Object.values(n.entrants)) Object.assign(e, { wins: 0, out: null, passedBye: false });
    for (const p of n.pairs) {
      Object.assign(p, { done: false, winner: null, reason: null, bye: false });
      if (p.round > 1) p.a = p.b = null;
    }
    for (const p of n.pairs.filter(x => x.round === 1)) settleSeats(n, p);
    const who = (p: LadderPair) => [p.a, p.b].map(s => (s ? s.entryId : '')).join('|');
    // (a pair that ran has lanes; one without them was settled by itself: a free bye, an empty pair)
    for (const was of L.pairs.filter(x => x.runs > 0).sort((a, b) => a.round - b.round || a.slot - b.slot)) {
      const p = find(n, was.id)!;
      if (who(p) !== who(was)) return null;
      for (const s of [p.a, p.b]) if (s) n.entrants[s.entryId].passedBye = false;
      if (!was.done) continue;
      const c = changes[was.id] || was;
      p.done = true;
      p.winner = c.winner && [p.a, p.b].some(s => s && s.entryId === c.winner) ? c.winner : null;
      p.reason = c.reason;
      if (p.winner) n.entrants[p.winner].wins++;
      advance(n, p);
    }
    return n;
  }
  // the ladder's winner (null while it runs)
  const champion = (L: Ladder) => {
    const f = find(L, pairId(L.rounds, 0));
    return f && f.done ? f.winner : null;
  };
  const done = (L: Ladder) => L.pairs.every(p => p.done);
  // the finishing order: by the round an entrant went out in (the winner first), then by seed
  function standings(L: Ladder): { entryId: string; place: number; out: number | null; wins: number }[] {
    const champ = champion(L);
    const reach = (id: string) => (id === champ ? L.rounds + 1 : (L.entrants[id].out ?? L.rounds + 0.5));
    const list = L.seeds.map((id, i) => ({ id, i, r: reach(id) })).sort((a, b) => b.r - a.r || a.i - b.i);
    let place = 0,
      lastR = NaN;
    return list.map((x, k) => {
      if (x.r !== lastR) place = k + 1;
      lastR = x.r;
      return { entryId: x.id, place, out: L.entrants[x.id].out, wins: L.entrants[x.id].wins };
    });
  }

  // ---- King of the Hill: the king stays on; every challenger in turn ----
  interface Koth {
    order: string[];
    king: string | null;
    next: number;
    defenses: Record<string, number>;
    history: { king: string; challenger: string; winner: string | null }[];
  }
  const createKoth = (ids: string[]): Koth => ({ order: [...new Set(ids)], king: ids[0] ?? null, next: 1, defenses: {}, history: [] });
  const kothNext = (k: Koth) => (k.king && k.next < k.order.length ? { king: k.king, challenger: k.order[k.next] } : null);
  function kothRecord(k: Koth, winnerId: string | null, rerun = false): Koth {
    const n = clone(k),
      cur = kothNext(n);
    // (a winner who is not in this pair: nothing changes hands)
    if (!cur || rerun || (winnerId !== null && winnerId !== cur.king && winnerId !== cur.challenger)) return n;
    const w = winnerId;
    n.history.push({ king: cur.king, challenger: cur.challenger, winner: w });
    if (w === cur.king) n.defenses[w] = (n.defenses[w] || 0) + 1;
    else if (w) n.king = w;
    else n.king = cur.challenger; // (both out: the challenger takes the hill, by default)
    n.next++;
    return n;
  }

  // ---- match race: best of N, the lanes swap every run; reruns do not count ----
  interface Match {
    a: string;
    b: string;
    bestOf: number;
    wins: Record<string, number>;
    runs: { lanes: Partial<Record<Drag.Lane, string>>; winner: string | null; reason: string }[];
  }
  const createMatch = (a: string, b: string, bestOf = 3): Match => ({
    a,
    b,
    bestOf: Math.max(1, Math.floor(bestOf) | 1),
    wins: { [a]: 0, [b]: 0 },
    runs: []
  });
  const matchLanes = (m: Match): Record<Drag.Lane, string> => (m.runs.length % 2 === 0 ? { L: m.a, R: m.b } : { L: m.b, R: m.a });
  const matchWinner = (m: Match) => {
    const need = Math.ceil(m.bestOf / 2);
    return m.wins[m.a] >= need ? m.a : m.wins[m.b] >= need ? m.b : null;
  };
  // on: who really ran in which lane (the director may have swapped the lanes of this run)
  function matchRecord(
    m: Match,
    verdict: Pick<Drag.Verdict, 'winner' | 'reason' | 'rerun'>,
    on?: Partial<Record<Drag.Lane, string | null>>
  ): Match {
    const n = clone(m);
    if (matchWinner(n) || verdict.rerun) return n;
    const lanes = on && on.L && on.R ? { L: on.L, R: on.R } : matchLanes(n),
      w = verdict.winner ? lanes[verdict.winner] : null;
    n.runs.push({ lanes, winner: w, reason: verdict.reason });
    if (w) n.wins[w]++;
    return n;
  }

  // ---- series points ----
  function eventPoints(
    points: Drag.Points,
    o: { ladder?: Ladder | null; qualifying?: { rows: QualRow[] } | null; records?: string[]; attendees?: string[] }
  ): Record<string, { total: number; rounds: number; qualifying: number; record: number; attendance: number }> {
    const out: Record<string, { total: number; rounds: number; qualifying: number; record: number; attendance: number }> = {};
    const row = (id: string) => (out[id] = out[id] || { total: 0, rounds: 0, qualifying: 0, record: 0, attendance: 0 });
    const ids = new Set<string>([
      ...(o.attendees || []),
      ...(o.ladder ? o.ladder.seeds : []),
      ...(o.qualifying ? o.qualifying.rows.map(r => r.entryId) : [])
    ]);
    ids.forEach(id => (row(id).attendance = points.attendance));
    if (o.ladder)
      for (const id of o.ladder.seeds) {
        const w = o.ladder.entrants[id].wins,
          tbl = points.rounds;
        row(id).rounds = tbl.length ? (tbl[w] ?? tbl[tbl.length - 1]) : 0;
      }
    if (o.qualifying) for (const r of o.qualifying.rows) if (r.best) row(r.entryId).qualifying = points.qualifying[r.pos - 1] || 0;
    for (const id of o.records || []) row(id).record += points.record;
    for (const id of Object.keys(out)) {
      const r = out[id];
      r.total = r.rounds + r.qualifying + r.record + r.attendance;
    }
    return out;
  }
  // the series table from the points of every event
  function seriesStandings(
    events: Record<string, { total: number }>[]
  ): { entryId: string; total: number; events: number; place: number }[] {
    const sum: Record<string, { total: number; events: number }> = {};
    for (const ev of events)
      for (const [id, p] of Object.entries(ev)) {
        sum[id] = sum[id] || { total: 0, events: 0 };
        sum[id].total += p.total;
        sum[id].events++;
      }
    const list = Object.entries(sum)
      .map(([entryId, v]) => ({ entryId, ...v }))
      .sort((a, b) => b.total - a.total || a.entryId.localeCompare(b.entryId));
    let place = 0;
    return list.map((x, k) => ({ ...x, place: k && x.total === list[k - 1].total ? place : (place = k + 1) }));
  }

  const api = {
    FORMATS,
    validPass,
    qualify,
    sessionPairs,
    seedOrder,
    orderFits,
    ladderSize,
    roundName,
    createLadder,
    nextPairs,
    lanesFor,
    dialFor,
    setDial,
    setPreference,
    dialsFor,
    record,
    champion,
    done,
    standings,
    createKoth,
    kothNext,
    kothRecord,
    createMatch,
    replay,
    matchLanes,
    matchRecord,
    matchWinner,
    eventPoints,
    seriesStandings
  };
  root.DragEvents = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragEvents: typeof DragEventsLib;
