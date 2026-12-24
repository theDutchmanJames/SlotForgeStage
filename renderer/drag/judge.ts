// Drag judge (SlotForge Stage): who won a finished run, and why. A pure function of the run data (DragRun result()), the profile and the dial-ins:
// winner, reason (faster, holeshot, red light, breakout, deslot, no-show, bye, dq, rerun), the margin of victory (difference of the finish-line
// crossing times, and in car lengths) and per lane RT, ET, splits, speed, package, dial delta and fouls. "First or worse": the worst foul loses.
// Choices where ENGINE-SPEC.md is silent (docs/ENGINE-DECISIONS.md):
// - Above the profile's foul order come two fixed ones: a disqualification (overshoot with overshoot dq, staging limits, courtesy) or a no-show
//   (never prestaged) is worst — a dq against a no-show has no winner — then noStart (staged but never left the line): a car that does not leave
//   is beaten by any car that does, fouls and all.
// - Both the same foul: red light → bothRedLight (first = earliest absolute leave; same moment: the more negative RT; still equal: rerun);
//   (a car that was not staged was red when the tree started, whatever it did after that)
//   deslot → the first deslot loses (no times, the same moment or both only timed out: rerun, profile.unclear); breakout → closest to the dial-in wins; dq/noShow both →
//   no winner (reason dq / noShow, no rerun).
// - A bye (one lane in the pair): byeRun 'free' wins without a run; 'mustStage' wins once the lane staged and took the tree, fouls and all
//   (research.md §4: "single run = win if staged + start signal received"); otherwise no winner (noShow).
// - winBy 'etOnly' and 'closestToDial' use reason 'faster'. A tie (same finish moment / ET / distance to the dial) goes through profile.tie
//   ('rt': better reaction time, 'et': lower ET, 'rerun').
// - The margin in car lengths uses the trailing car's speed (how far it still had to go when the winner crossed) and strip.carLengthMm.
const DragJudgeLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const U: typeof DragUnitsLib = typeof module !== 'undefined' ? require!('./units.js') : root.DragUnits;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const other = (l: Drag.Lane): Drag.Lane => (l === 'L' ? 'R' : 'L');
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  // the fouls of one lane, worst first (profile order for the fouls it lists)
  function foulsOf(d: Drag.LaneData, profile: Drag.Profile, dial: number | null): Drag.LaneFoul[] {
    const f = new Set<Drag.LaneFoul>();
    if (d.dq) f.add('dq');
    if (d.noShow) f.add('noShow');
    else if (d.noStart) f.add('noStart');
    if (d.deslot && (!d.deslotAfterFinish || profile.deslotAfterFinish === 'counts')) f.add('deslot');
    if (d.red) f.add('redLight');
    if (profile.breakout && ok(dial) && ok(d.et) && d.et < dial) f.add('breakout');
    return rankList(profile).filter(x => f.has(x));
  }
  const rankList = (profile: Drag.Profile): Drag.LaneFoul[] => ['dq', 'noShow', 'noStart', ...profile.order];
  // (a disqualification and a no-show rank the same: both lanes out, nobody wins)
  const rank = (profile: Drag.Profile, f: Drag.LaneFoul | undefined) => (!f ? Infinity : f === 'noShow' ? 0 : rankList(profile).indexOf(f));
  const reasonOf = (f: Drag.LaneFoul): Drag.Reason => (f === 'noStart' ? 'noShow' : f);

  function perLane(d: Drag.LaneData, profile: Drag.Profile, dial: number | null): Drag.LaneVerdict {
    return {
      rt: d.rt,
      et: d.et,
      splits: { ...d.splits },
      speed: d.speed,
      finishAt: d.finishAt,
      package: ok(d.rt) && ok(d.et) ? d.rt + d.et : null,
      dialUs: dial,
      dialDelta: ok(dial) && ok(d.et) ? d.et - dial : null,
      fouls: foulsOf(d, profile, dial)
    };
  }

  // the dial of a lane: the dials given, else the entry's own
  const dialOf = (d: Drag.LaneData | undefined, lane: Drag.Lane, dials?: Partial<Record<Drag.Lane, number | null | undefined>> | null) => {
    const v = dials && dials[lane] !== undefined ? dials[lane] : d && d.entry ? d.entry.dialUs : null;
    return ok(v) && v > 0 ? v : null;
  };

  function judge(
    data: Drag.RunData,
    profile: Drag.Profile,
    opts: { dials?: Partial<Record<Drag.Lane, number | null | undefined>> | null; strip?: Pick<Drag.Strip, 'carLengthMm'> | null } = {}
  ): Drag.Verdict {
    const lanes = LANES.filter(l => data.lanes[l]);
    const per: Partial<Record<Drag.Lane, Drag.LaneVerdict>> = {};
    for (const l of lanes) per[l] = perLane(data.lanes[l]!, profile, dialOf(data.lanes[l], l, opts.dials));
    return decide(data, per, profile, opts);
  }
  // who won, from the lanes as they are judged (also after the race director changed a foul: session.ts apply)
  function decide(
    data: Drag.RunData,
    per: Partial<Record<Drag.Lane, Drag.LaneVerdict>>,
    profile: Drag.Profile,
    opts: { strip?: Pick<Drag.Strip, 'carLengthMm'> | null } = {}
  ): Drag.Verdict {
    const lanes = LANES.filter(l => per[l]);
    const notes: string[] = [];
    const out = (winner: Drag.Lane | null, reason: Drag.Reason, extra: Partial<Drag.Verdict> = {}): Drag.Verdict => ({
      winner,
      loser: winner && lanes.length === 2 ? other(winner) : null,
      reason,
      mov: !winner && (reason === 'dq' || reason === 'noShow') ? null : margin(per, winner, opts.strip), // (nobody won: no margin)
      perLane: per,
      rerun: reason === 'rerun',
      notes,
      ...extra
    });
    if (data.aborted) {
      notes.push('The run was aborted' + (data.abortWhy ? ': ' + data.abortWhy : '') + '.');
      return out(null, 'rerun');
    }
    if (!lanes.length) return out(null, 'noShow');

    // ---- a bye: one lane ----
    if (lanes.length === 1) {
      const l = lanes[0],
        d = data.lanes[l]!,
        f = per[l]!.fouls;
      // (a disqualified car does not go through on a bye, nor one the race director calls a no-show)
      if (f.includes('dq') || (f.includes('noShow') && !d.noShow)) {
        notes.push('The car on the bye is out.');
        return out(null, f.includes('dq') ? 'dq' : 'noShow');
      }
      if (profile.byeRun === 'free') return out(l, 'bye');
      if ((d.stagedAtTree || d.staged) && data.treeStart !== null) return out(l, 'bye');
      notes.push('The bye run did not stage and take the tree.');
      return out(null, d.dq ? 'dq' : 'noShow');
    }

    // ---- fouls: first or worse ----
    const L = per.L!,
      R = per.R!,
      wl = L.fouls[0],
      wr = R.fouls[0];
    if (wl || wr) {
      const rl = rank(profile, wl),
        rr = rank(profile, wr);
      if (rl !== rr) {
        const loser: Drag.Lane = rl < rr ? 'L' : 'R';
        return out(other(loser), reasonOf(loser === 'L' ? wl! : wr!));
      }
      // the same worst foul
      const f = wl!;
      const dL = data.lanes.L!,
        dR = data.lanes.R!;
      if (f === 'dq' || f === 'noShow' || f === 'noStart') {
        const g = wr!;
        notes.push(f === g ? 'Both lanes: ' + f + '.' : `Both lanes out (${f}, ${g}).`);
        return out(null, f === 'noShow' || g === 'noShow' ? (f === 'dq' || g === 'dq' ? 'dq' : 'noShow') : reasonOf(f));
      }
      if (f === 'redLight') {
        if (profile.bothRedLight === 'rerun') {
          notes.push('Both lanes red-lit: the pair runs again.');
          return out(null, 'rerun');
        }
        const redAt = (d: Drag.LaneData) =>
          d.stagedAtTree || !ok(data.treeStart) ? d.leave : Math.min(d.leave ?? data.treeStart, data.treeStart);
        const first = firstOf(redAt(dL), redAt(dR)) || (ok(dL.rt) && ok(dR.rt) ? firstOf(dL.rt, dR.rt) : null);
        if (!first) {
          notes.push('Both lanes red-lit at the same moment: the pair runs again.');
          return out(null, 'rerun');
        }
        return out(other(first), 'redLight');
      }
      if (f === 'deslot') {
        // (a timeout is the moment the app gave up on the car, not the moment it came off)
        const timedOut = dL.deslotWhy === 'timeout' && dR.deslotWhy === 'timeout';
        const first = timedOut ? null : firstOf(dL.deslotAt, dR.deslotAt);
        if (!first) {
          notes.push('Both lanes deslotted and it is unclear who was first: the pair runs again.');
          return out(null, 'rerun');
        }
        return out(other(first), 'deslot');
      }
      // both broke out: the one closest to the dial-in (the smaller breakout) wins
      const bl = Math.abs(L.dialDelta || 0),
        br = Math.abs(R.dialDelta || 0);
      if (bl === br) return tie(out, per, profile, notes, 'breakout');
      return out(bl < br ? 'L' : 'R', 'breakout');
    }

    // ---- no fouls: the winner by the profile ----
    // no ET at all (tree only): the reaction time decides, whatever the profile says
    if (!ok(L.et) && !ok(R.et) && ok(L.rt) && ok(R.rt) && L.rt !== R.rt) return out(L.rt < R.rt ? 'L' : 'R', 'faster');
    // a typed slip without a reaction time: the finish moments cannot be compared, the clock can (with a handicap: against the dial-ins)
    if (profile.winBy === 'firstToFinish' && ok(L.et) && ok(R.et) && (!ok(L.rt) || !ok(R.rt))) {
      const dial = profile.handicap !== 'none' && ok(L.dialDelta) && ok(R.dialDelta),
        a = dial ? L.dialDelta! : L.et,
        b = dial ? R.dialDelta! : R.et;
      if (a !== b) return out(a < b ? 'L' : 'R', 'faster', { mov: null });
      return tie(out, per, profile, notes, 'faster');
    }
    if (profile.winBy === 'etOnly' || profile.winBy === 'closestToDial') {
      const key = (v: Drag.LaneVerdict) => (profile.winBy === 'etOnly' ? v.et : ok(v.dialDelta) ? Math.abs(v.dialDelta) : null);
      const a = key(L),
        b = key(R);
      if (!ok(a) || !ok(b)) {
        notes.push(profile.winBy === 'etOnly' ? 'An ET is missing.' : 'An ET or a dial-in is missing.');
        return ok(a) ? out('L', 'faster') : ok(b) ? out('R', 'faster') : out(null, 'rerun');
      }
      if (a === b) return tie(out, per, profile, notes, 'faster');
      return out(a < b ? 'L' : 'R', 'faster');
    }
    const fl = L.finishAt,
      fr = R.finishAt;
    if (!ok(fl) || !ok(fr)) {
      // (no foul but no finish time: a missing beam; the car with a time wins only if the other is clearly out)
      notes.push('A finish time is missing.');
      return ok(fl) ? out('L', 'faster') : ok(fr) ? out('R', 'faster') : out(null, 'rerun');
    }
    if (fl === fr) return tie(out, per, profile, notes, 'faster');
    const w: Drag.Lane = fl < fr ? 'L' : 'R',
      lo = other(w);
    return out(w, isHoleshot(per[w]!, per[lo]!, profile) ? 'holeshot' : 'faster');
  }
  // a holeshot: the winner was slower on the clock. With a handicap the clock is read against the dial-in or index of each lane.
  function isHoleshot(w: Drag.LaneVerdict, lo: Drag.LaneVerdict, profile: Drag.Profile) {
    if (!ok(w.et) || !ok(lo.et)) return false;
    if (profile.handicap !== 'none' && ok(w.dialDelta) && ok(lo.dialDelta)) return w.dialDelta > lo.dialDelta;
    return w.et > lo.et;
  }

  // which of two moments came first (null: a missing one or the same moment)
  function firstOf(a: number | null | undefined, b: number | null | undefined): Drag.Lane | null {
    if (!ok(a) || !ok(b) || a === b) return ok(a) && !ok(b) ? 'L' : ok(b) && !ok(a) ? 'R' : null;
    return a < b ? 'L' : 'R';
  }
  // a dead heat: the profile's tie rules in order
  function tie(
    out: (w: Drag.Lane | null, r: Drag.Reason, extra?: Partial<Drag.Verdict>) => Drag.Verdict,
    per: Partial<Record<Drag.Lane, Drag.LaneVerdict>>,
    profile: Drag.Profile,
    notes: string[],
    reason: Drag.Reason
  ): Drag.Verdict {
    for (const t of profile.tie) {
      if (t === 'rerun') break;
      const a = t === 'rt' ? per.L!.rt : per.L!.et,
        b = t === 'rt' ? per.R!.rt : per.R!.et;
      if (!ok(a) || !ok(b) || a === b) continue;
      notes.push(t === 'rt' ? 'Dead heat: the better reaction time wins.' : 'Dead heat: the lower ET wins.');
      return out(a < b ? 'L' : 'R', reason);
    }
    notes.push('Dead heat: the pair runs again.');
    return out(null, 'rerun');
  }
  // the margin of victory: the difference of the finish-line crossing times (null without two finishes, and when the winner by a foul or by the ET
  // crossed the line second: it did not win by a distance)
  function margin(
    per: Partial<Record<Drag.Lane, Drag.LaneVerdict>>,
    winner: Drag.Lane | null,
    strip?: Pick<Drag.Strip, 'carLengthMm'> | null
  ) {
    const L = per.L,
      R = per.R;
    if (!L || !R || !ok(L.finishAt) || !ok(R.finishAt)) return null;
    if (winner && per[winner]!.finishAt! > per[other(winner)]!.finishAt!) return null;
    const us = Math.abs(L.finishAt - R.finishAt);
    const trailing = winner ? per[other(winner)]! : L.finishAt > R.finishAt ? L : R;
    const len = strip && strip.carLengthMm > 0 ? strip.carLengthMm : null;
    return { us, carLengths: len && trailing.speed ? U.carLengths(us, trailing.speed.mmps, len) : null };
  }

  // a verdict in a few words, for lists and announcements ("Left wins by 0.0218 · holeshot")
  function words(v: Drag.Verdict, opts: { labels?: Record<Drag.Lane, string>; decimals?: number } = {}): string {
    const name = (l: Drag.Lane) => (opts.labels ? opts.labels[l] : l === 'L' ? 'Left' : 'Right');
    const why: Record<Drag.Reason, string> = {
      faster: '',
      holeshot: 'holeshot',
      redLight: 'red light',
      breakout: 'breakout',
      deslot: 'deslot',
      noShow: 'no-show',
      bye: 'bye run',
      dq: 'disqualified',
      director: "race director's decision",
      rerun: 'rerun'
    };
    if (!v.winner) return v.reason === 'rerun' ? 'Rerun' : 'No winner · ' + why[v.reason];
    const by = v.mov && (v.reason === 'faster' || v.reason === 'holeshot') ? ' by ' + U.fmt(v.mov.us, opts.decimals ?? 4) : '';
    return `${name(v.winner)} wins${by}${why[v.reason] ? ' · ' + why[v.reason] : ''}`;
  }

  const api = { judge, decide, foulsOf, words };
  root.DragJudge = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragJudge: typeof DragJudgeLib;
