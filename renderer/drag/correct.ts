// A result corrected after the event was saved (SlotForge Stage): the race director changes the fouls or the winner of one run, and everything that
// follows from it is worked out again: the qualifying order, the ladder, the hill or the match, and the standings. The times never change.
// The event is replayed with the change. A change that would have sent somebody else to a pair that was run already is refused, with the reason: what
// happened on the strip after it can not be undone on paper.
// Pure: the page reads the event and its passes, and saves what plan() answers (api.correctPass, drag-passes.ts corrected()).
const DragCorrectLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const E: typeof DragEventsLib = node ? require!('./event.js') : root.DragEvents,
    S: typeof DragSessionLib = node ? require!('./session.js') : root.DragSession;
  type Event = Record<string, any>; // any: a stored event, read by name with checks
  type Row = Record<string, any>; // any: a stored pass or standings row
  type Lane = Drag.Lane;
  const LANES: Lane[] = ['L', 'R'];
  const FOULS = ['redLight', 'breakout', 'deslot', 'dq', 'noShow', 'noStart'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []); // any: a list of a stored event
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));
  const LATER =
    'The next round was already run with the racer who went on, so another winner does not fit any more. You can still change a foul.';

  interface Wish {
    fouls?: Partial<Record<Lane, string | null>>;
    /** who won: a lane, or null for nobody; left out: as it is */
    winner?: Lane | null;
  }
  interface Plan {
    passes: { id: string; patch: Record<string, unknown> }[];
    event: Record<string, unknown>;
    standings: Row[];
  }

  // the event as a finished session, so the standings and the qualifying order come from the same code as on the night itself
  function sessionOf(ev: Event, passes: Row[]) {
    const program = list(ev.program),
      steps = program.map(p => String(p.kind)),
      done = program.length > 0 && program.every(p => p.status === 'done');
    const entrants = list(ev.entries);
    const ses = S.create({
      kind: String(ev.kind || ''),
      steps,
      eventId: String(ev.id),
      profile: { ...(ev.profile || {}) },
      entrants: entrants.map(e => ({ ...e }))
    });
    const q = ev.qualifying,
      inField = q ? list(q.rows).filter(r => r.inField).length : 0;
    const live = passes.filter(p => !p.rerun);
    const pass = (p: Row) => ({
      entryId: p.entryId,
      session: p.session ?? 0,
      et: p.etUs,
      speedMmps: p.speedMmps,
      rt: p.rtUs,
      fouls: list(p.fouls).slice(),
      runId: p.runId
    });
    const state = copy(ses.state);
    Object.assign(state, {
      stepIdx: done ? steps.length : program.filter(p => p.status === 'done').length,
      done,
      passes: copy(passes),
      ladder: copy(ev.ladder),
      koth: copy(ev.koth),
      match: copy(ev.match)
    });
    if (inField) state.opts.fieldSize = inField;
    if (q && ok(q.sessions)) state.opts.qualifySessions = q.sessions;
    state.qual.passes = live.filter(p => p.phase === 'qualifying').map(pass);
    state.proxy.passes = live.filter(p => p.phase === 'proxy').map(pass);
    return S.create({ profile: { ...(ev.profile || {}) }, state });
  }
  // the worked-out rows keep who they were stored for (a racer who was merged or deleted since)
  const keepWho = (now: Row[], was: Row[]) =>
    now.map(r => {
      const o = was.find(x => x.entryId === r.entryId);
      if (!o) return r;
      const keep: Row = {};
      for (const k of ['driverId', 'carId', 'classId', 'ownerId', 'driverName', 'carName', 'teamId']) if (k in o) keep[k] = o[k];
      return { ...r, ...keep };
    });

  // passes: every pass of the event, oldest first; standings: those of its session. -> what to save, or why it can not be done
  function plan(ev: Event, passes: Row[], standings: Row[], runId: string, wish: Wish): { error: string } | Plan {
    const mine = passes.filter(p => p.runId === runId && !p.rerun);
    if (!mine.length) return { error: 'That run is not there, or it was run again and does not count.' };
    if (list(ev.sessionIds).length > 1) return { error: 'This event was saved in parts, so its results can not be worked out again.' };
    const at = (l: Lane) => mine.find(p => p.laneId === l) || null;
    const two = !!at('L') && !!at('R'),
      phase = String(mine[0].phase || ''),
      was = LANES.find(l => at(l) && at(l)!.winner) || null;
    const foulsOf = (l: Lane): string[] => {
      const p = at(l);
      if (!p) return [];
      if (!wish.fouls || !(l in wish.fouls)) return list(p.fouls);
      const f = wish.fouls[l];
      return f ? (list(p.fouls)[0] === f ? list(p.fouls) : [f]) : [];
    };
    for (const l of LANES)
      if (foulsOf(l).some(f => !FOULS.includes(f) && !(at(l) && list(at(l)!.fouls).includes(f))))
        return { error: 'That foul is not known.' };
    const winner = two && 'winner' in wish ? (wish.winner ?? null) : was;
    if (winner && !at(winner)) return { error: 'There is no racer in that lane.' };
    const loser: Lane | null = two && winner ? (winner === 'L' ? 'R' : 'L') : null,
      foul = loser ? foulsOf(loser)[0] : undefined,
      moved = winner !== was;
    const old = String(mine[0].reason || '');
    const reason = !two
      ? old
      : !winner
        ? 'noShow'
        : foul
          ? foul === 'noStart'
            ? 'noShow'
            : foul
          : moved || FOULS.includes(old)
            ? 'director'
            : old;
    const out: Plan = { passes: [], event: {}, standings: [] };
    for (const p of mine) {
      const l = p.laneId as Lane,
        fouls = foulsOf(l);
      const patch: Record<string, unknown> = {
        fouls,
        // (a pass without a time stays as it was: nothing is clean without one)
        invalid: fouls.length > 0 || (!ok(p.etUs) && !!p.invalid),
        reason
      };
      if (two)
        Object.assign(patch, {
          winner: winner === l,
          result: winner === l ? 'win' : winner ? 'loss' : 'none',
          movUs: moved || reason !== old ? null : (p.movUs ?? null),
          holeshot: !moved && reason === old && !!p.holeshot
        });
      if (Object.keys(patch).some(k => JSON.stringify(patch[k]) !== JSON.stringify(p[k] ?? null)))
        out.passes.push({ id: String(p.id), patch: { ...patch, director: true } });
    }
    if (!out.passes.length) return { error: 'Nothing was changed.' };

    // ---- the event with the change ----
    const next: Event = { ...ev },
      winId: string | null = winner ? String(at(winner)!.entryId) : null,
      pairId = String(mine[0].pairId || '');
    if (S.LADDERS.includes(phase) && ev.ladder) {
      const L = E.replay(ev.ladder, { [pairId]: { winner: winId, reason } });
      if (!L) return { error: LATER };
      next.ladder = out.event.ladder = L;
    } else if (phase === 'koth' && ev.koth) {
      const i = Number(pairId.slice(1)) - 1,
        h = list(ev.koth.history);
      if (!h[i]) return { error: 'That run is not in the stored results.' };
      let k = E.createKoth(ev.koth.order);
      for (let n = 0; n < h.length; n++) {
        const now = E.kothNext(k);
        if (!now || now.king !== h[n].king || now.challenger !== h[n].challenger)
          return {
            error:
              'The next challenger was already run against the king of that moment, so another winner does not fit any more. You can still change a foul.'
          };
        k = E.kothRecord(k, n === i ? winId : h[n].winner);
      }
      next.koth = out.event.koth = k;
    } else if (phase === 'match' && ev.match) {
      const i = Number(pairId.slice(1)) - 1,
        runs = list(ev.match.runs);
      if (!runs[i]) return { error: 'That run is not in the stored results.' };
      let m = E.createMatch(ev.match.a, ev.match.b, ev.match.bestOf);
      for (let n = 0; n < runs.length; n++) {
        if (E.matchWinner(m))
          return { error: 'The match would have been over before its last run, so that winner does not fit. You can still change a foul.' };
        const w = n === i ? winId : runs[n].winner,
          lane = LANES.find(l => w && runs[n].lanes[l] === w) || null;
        m = E.matchRecord(
          m,
          { winner: lane, reason: (n === i ? reason : runs[n].reason) as Drag.Verdict['reason'], rerun: false },
          runs[n].lanes
        );
      }
      if (E.matchWinner(ev.match) && !E.matchWinner(m))
        return { error: 'The match would not be decided any more, so that winner does not fit. You can still change a foul.' };
      next.match = out.event.match = m;
    }
    const byId = new Map(out.passes.map(p => [p.id, p.patch]));
    const ses = sessionOf(
      next,
      passes.map(p => (byId.has(String(p.id)) ? { ...p, ...byId.get(String(p.id)) } : p))
    );
    if (ev.qualifying) {
      const rec = ses.eventRecord();
      if (rec.qualifying) out.event.qualifying = { ...ev.qualifying, passes: rec.qualifying.passes, rows: rec.qualifying.rows };
    }
    const rows = copy(ses.standings()) as Row[];
    const same = (a: Row[], b: Row[]) =>
      JSON.stringify(a.map(r => String(r.entryId)).sort()) === JSON.stringify(b.map(r => String(r.entryId)).sort());
    if (!same(rows, standings)) return { error: 'The stored standings do not fit this event, so it can not be worked out again.' };
    out.standings = keepWho(rows, standings);
    out.event.results = keepWho(rows, list(ev.results));
    return out;
  }

  const api = { plan, FOULS };
  root.DragCorrect = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragCorrect: typeof DragCorrectLib;
