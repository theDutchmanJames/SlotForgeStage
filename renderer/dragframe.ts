// The drag frame (SlotForge Stage, UI-SPEC WP3): one plain JSON picture of the drag race made from the session's snapshot. The race screen, the
// second screens and the phones draw from it; nothing on a screen reads the session itself.
// make(ses, ctx)     the frame of this moment
// at(frame, nowUs)   the same frame moved on to a later moment: the bulbs from the tree's own schedule, the running ET, the cars on the strip, so a
//                    screen between two messages shows what the race window shows
// laneVars / raceVars   the words of the custom text widgets, formatted by the rule profile's decimals
// values             the same readings as numbers (seconds, mph), for composed widgets, colour rules and charts
// shared             the object the widgets are drawn from: the frame plus just enough of a race for the name, picture and logo widgets
const DragFrameLib = (function (root: any) {
  // any: the page's window or Node's globalThis; the drag modules are read from it by name
  const node = typeof module !== 'undefined';
  const U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits;
  const T: typeof DragTreeLib = node ? require!('./drag/tree.js') : root.DragTree;
  const E: typeof DragEventsLib = node ? require!('./drag/event.js') : root.DragEvents;
  const DD: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const OTHER: Record<Drag.Lane, Drag.Lane> = { L: 'R', R: 'L' };
  const WHY: Record<string, string> = {
    faster: '',
    holeshot: 'Holeshot',
    redLight: 'Red light',
    breakout: 'Breakout',
    deslot: 'Deslot',
    noShow: 'No-show',
    noStart: 'No start',
    dq: 'Disqualified',
    director: "Director's decision",
    bye: 'Bye run',
    rerun: 'Rerun'
  };
  const why = (r: string | null | undefined) => (r ? (WHY[r] ?? r) : '');
  const COLOR: Record<string, string> = {
    redLight: '#e5484d',
    breakout: '#f2b705',
    rerun: '#4c9aff',
    deslot: '#ff7a1a',
    dq: '#e5484d',
    noShow: '#8a93a0',
    rain: '#4c9aff',
    aborted: '#e5484d'
  };
  const side = (l: Drag.Lane) => (l === 'L' ? 'left' : 'right');
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const mean = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);

  // ---- the speed unit: the frame and the book carry the one of the race computer; without it the setting of this device counts, else mph ----
  const unitOf = (x?: { speedUnit?: unknown } | null): SF.DragSpeedUnit => {
    const u = x && x.speedUnit ? x.speedUnit : typeof state !== 'undefined' && state.settings && state.settings.speedUnit;
    return u === 'kmh' ? 'kmh' : 'mph';
  };
  const unitName = (u: SF.DragSpeedUnit) => (u === 'kmh' ? 'km/h' : 'mph');
  const unitHead = (u: SF.DragSpeedUnit) => (u === 'kmh' ? 'km/h' : 'MPH'); // (above a column or beside a figure)
  const realSpeed = (mmps: number | null | undefined, u: SF.DragSpeedUnit) =>
    ok(mmps) && mmps > 0 ? (u === 'kmh' ? U.realKmh(mmps) : U.realMph(mmps)) : null;
  const speedText = (mmps: number | null | undefined, u: SF.DragSpeedUnit) => U.fmtSpeed(realSpeed(mmps, u));
  const scaleText = (mmps: number | null | undefined, scale: number, u: SF.DragSpeedUnit) => {
    const v = realSpeed(mmps, u);
    return v === null ? '\u2013' : String(Math.round(v * U.scaleOf(scale)));
  };

  type Session = ReturnType<typeof DragSessionLib.create>;
  type Pass = Session['state']['passes'][number];
  // the place of a pass in the event: Q1, R2, KH3, a practice pass counts per racer
  const tagOf = (p: { phase?: string; session?: number | null; round?: number | null; step?: string }, n: number) => {
    const s = p.phase || p.step || '';
    if (s === 'qualifying' && p.session) return 'Q' + p.session;
    if (['ladder', 'bracket', 'index', 'eliminations'].includes(s) && p.round) return 'R' + p.round;
    if (p.round) return 'R' + p.round;
    return '#' + n;
  };
  const bestOf = (list: Pass[]) => list.filter(p => !p.invalid && ok(p.etUs)).sort((a, b) => a.etUs! - b.etUs!)[0] || null;

  function make(ses: Session, ctx: SF.DragFrameContext): SF.DragFrame {
    const now = ctx.now,
      snap = ses.snapshot(now),
      st = ses.state,
      strip = ses.strip;
    const v = snap.verdict,
      rs = snap.run,
      // (after an abort the pair runs again as it is planned now: a dial-in may have been changed since)
      again = rs && rs.state === 'aborted' && snap.current && snap.plan && snap.current.id === snap.plan.id ? snap.current : null,
      plan = again || snap.plan || snap.current || snap.upcoming[0] || null,
      prof = ses.profileFor(plan ? plan.step : null),
      // (the result of the run as the beams have it so far: the splits and the moments of each beam)
      data = ses.run ? ses.run.result() : null;
    const drivers = ctx.drivers || [],
      cars = ctx.cars || [],
      classes = ctx.classes || [],
      teams = ctx.teams || [];
    const byId = (list: Record<string, unknown>[], id: unknown): any => list.find(x => x && x.id === id) || {}; // any: a database record, read with a fallback for every field
    const laneIds: Drag.Lane[] = st.lanes && st.lanes.length ? st.lanes : ['L', 'R'];
    const name = (id: string | null | undefined) => (id ? ses.nameOf(id) : '');

    // ---- the state of the strip ----
    const anyRed = !!rs && laneIds.some(l => rs.lanes[l] && rs.lanes[l]!.red);
    let key: SF.DragStateKey = 'idle';
    if (ctx.done && !rs) key = 'done';
    else if (ctx.aborted || (rs && rs.state === 'aborted')) key = 'aborted';
    else if (rs) {
      if (ctx.review || rs.state === 'review') key = 'review';
      else if (v) key = anyRed ? 'red' : 'result';
      else if (anyRed) key = 'red';
      else if (rs.state === 'tree') key = 'tree';
      else if (rs.state === 'running' || rs.state === 'finished') key = 'running';
      else if (rs.state === 'staged' || rs.state === 'armed') key = 'staged';
      else key = laneIds.some(l => rs.lanes[l] && rs.lanes[l]!.prestaged) ? 'prestage' : 'called';
    } else if (st.runs.length && plan) key = 'between';

    // ---- the lanes ----
    const lane: SF.DragFrame['lane'] = {};
    for (const l of laneIds) {
      const e = plan ? ses.entry(plan.lanes[l]) : null;
      const s = rs && rs.lanes[l],
        d = data && data.lanes[l],
        pl = v && v.perLane[l];
      const drv = e ? byId(drivers, e.driverId) : {},
        car = e ? byId(cars, e.carId) : {},
        cls = e ? byId(classes, e.classId) : {};
      const mine = e ? st.passes.filter(p => p.entryId === e.id) : [];
      const good = mine.filter(p => !p.invalid && p.result !== 'rerun');
      const best = bestOf(good),
        rts = good.map(p => p.rtUs).filter((x): x is number => ok(x) && x >= 0),
        ets = good.map(p => p.etUs).filter(ok);
      const rowOf = (p: Pass, i: number): SF.DragHistRow => ({
        label: tagOf(p, i + 1),
        rt: p.rtUs,
        et: p.etUs,
        splits: p.splits || {},
        mmps: p.speedMmps,
        foul: p.fouls.length ? why(p.fouls[0]) : '',
        now: false,
        best: !!best && p === best
      });
      // (a pass is in the logbook only once the run is accepted: until then the run on the strip is the last row)
      const hist = mine.map(rowOf);
      const inBook = !!data && mine.some(p => p.runId === data.id);
      if (inBook && hist.length) hist[hist.length - 1].now = true;
      else if (s && (s.launched || pl)) {
        const et = pl ? pl.et : d ? d.et : null,
          mmps = pl && pl.speed ? pl.speed.mmps : d && d.speed ? d.speed.mmps : null;
        const isBest = ok(et) && !(pl && pl.fouls.length) && (!best || et < best.etUs!);
        if (isBest) hist.forEach(h => (h.best = false));
        hist.push({
          label: plan ? tagOf(plan, mine.length + 1) : '',
          rt: pl ? pl.rt : s.rt,
          et,
          splits: (d && d.splits) || {},
          mmps,
          foul: pl && pl.fouls.length ? why(pl.fouls[0]) : s.red ? 'Red light' : '',
          now: true,
          best: isBest
        });
      }
      const set = e ? DD.tyreSetsOf(car).find(x => x.id === e.tyreSetId) || null : null;
      let tyre: NonNullable<SF.DragFrame['lane']['L']>['tyre'] = null;
      if (set) {
        const passes = set.passes + mine.length;
        // (the passes that are left at the wear so far: only when some life is gone, else nothing can be told)
        const used = 100 - set.life,
          per = set.passes > 0 && used > 0 ? used / set.passes : 0,
          life = Math.max(0, Math.round(set.life - per * mine.length));
        const nm = String(
          car.tyreSets && Array.isArray(car.tyreSets) ? 'Set ' + (DD.tyreSetsOf(car).findIndex(x => x.id === set.id) + 1) : 'Set'
        );
        tyre = { name: nm, compound: set.compound, passes, life, left: per > 0 ? Math.max(0, Math.round(life / per)) : null };
      }
      const dialUs = plan && plan.dials ? (plan.dials[l] ?? null) : null;
      lane[l] = {
        lane: l,
        label: ctx.labels[l],
        entryId: e ? e.id : '',
        name: e ? e.name || '' : '',
        nickname: str(drv.nickname) || (e ? e.name || '' : ''),
        callsign:
          str(drv.callsign) ||
          (e
            ? String(e.name || '')
                .slice(0, 3)
                .toUpperCase()
            : ''),
        flag: str(drv.flag),
        car: e ? e.car || '' : '',
        carMake: str(car.manufacturer) || str(car.make),
        cls: str(cls.name),
        team: str(byId(teams, drv.team).name),
        owner: e ? e.ownerName || '' : '',
        seed: null,
        status: !e
          ? ''
          : !s
            ? 'Waiting for the call'
            : s.red
              ? 'Red light'
              : s.finished
                ? 'Run complete'
                : s.deslot
                  ? 'Deslot'
                  : s.dq
                    ? 'Disqualified'
                    : s.noShow
                      ? 'No-show'
                      : s.launched
                        ? 'Away'
                        : s.staged
                          ? s.deep
                            ? 'Staged deep'
                            : 'Staged'
                          : s.prestaged
                            ? 'Prestaged'
                            : 'Waiting for the car',
        bulbs: s ? s.bulbs : { prestage: false, stage: false, amber: [false, false, false], green: false, red: false },
        prestaged: !!(s && s.prestaged),
        staged: !!(s && s.staged),
        deep: !!(s && s.deep),
        red: !!(s && s.red),
        finished: !!(s && s.finished),
        out: s ? (s.deslot ? 'deslot' : s.dq ? 'dq' : s.noShow ? 'noShow' : '') : '',
        leaveAt: d ? d.leave : null,
        finishAt: d ? d.finishAt : null,
        beams: (d && d.beams) || {},
        rt: pl ? pl.rt : s ? s.rt : null,
        et: pl ? pl.et : d ? d.et : null,
        splits: (pl && pl.splits) || (d && d.splits) || {},
        mmps: pl && pl.speed ? pl.speed.mmps : d && d.speed ? d.speed.mmps : null,
        package: pl ? pl.package : null,
        dialUs,
        dialDelta: pl ? pl.dialDelta : null,
        fouls: pl ? [...pl.fouls] : s && s.red ? ['redLight'] : [],
        win: !!v && v.winner === l,
        stats: {
          bestEt: best ? best.etUs : null,
          avgRt: mean(rts),
          rts: rts.length,
          avgEt: mean(ets),
          lastEt: good.length ? good[good.length - 1].etUs : null,
          lastRt: good.length ? good[good.length - 1].rtUs : null,
          bestMmps: good.reduce((m: number | null, p) => (ok(p.speedMmps) && (m === null || p.speedMmps > m) ? p.speedMmps : m), null),
          wins: mine.filter(p => p.winner && p.result !== 'rerun').length,
          passes: mine.length
        },
        hist: hist.slice(-24), // (as many as the Pass Chart can show)
        tyre
      };
    }

    // ---- the runs so far ----
    const count: Record<string, number> = {};
    const feed: SF.DragFeedRow[] = [];
    for (const x of st.runs.slice(0, 30)) {
      const w: Drag.Lane | null = x.winner ? (x.lanes.L === x.winner ? 'L' : 'R') : null,
        a: Drag.Lane = w || (x.lanes.L ? 'L' : 'R'),
        b = OTHER[a];
      const m = /^([a-z])(\d+)(?:[-s](\d+))?$/.exec(x.pairId) || [];
      const letter = m[1] === 'q' ? 'Q' : m[1] === 'r' ? 'R' : m[1] === 'k' ? 'K' : m[1] === 'm' ? 'M' : m[1] === 'p' ? 'P' : 'T';
      const tag = letter + (m[2] || '') + (m[3] !== undefined ? ' · P' + (m[1] === 'r' ? Number(m[3]) + 1 : m[3]) : '');
      count[x.pairId] = (count[x.pairId] || 0) + 1;
      feed.push({
        id: x.runId,
        tag,
        win: name(x.lanes[a]),
        lose: name(x.lanes[b]),
        winEt: x.per[a] ? x.per[a]!.et : null,
        loseEt: x.per[b] ? x.per[b]!.et : null,
        reason: x.reason,
        movUs: x.movUs,
        rerun: x.rerun,
        noWinner: !x.winner && !x.rerun,
        round: m[1] && m[2] ? m[1] + m[2] : ''
      });
    }

    // ---- qualifying ----
    let qual: SF.DragFrame['qual'] = null;
    if (st.steps.includes('qualifying')) {
      const q = ses.qualifying();
      const rows = q.rows.map((r): SF.DragQualRow => {
        const e = ses.entry(r.entryId);
        return {
          pos: r.pos,
          id: r.entryId,
          name: name(r.entryId),
          car: e ? e.car || '' : '',
          et: r.best ? (r.best.et ?? null) : null,
          rt: r.best ? (r.best.rt ?? null) : null,
          mmps: r.best ? (r.best.speedMmps ?? null) : null,
          passes: r.passes,
          inField: r.inField,
          bump: r.bump
        };
      });
      const bump = rows.find(r => r.bump) || null;
      let need: NonNullable<SF.DragFrame['qual']>['need'] = null;
      const step = plan && plan.step;
      if (
        bump &&
        ok(bump.et) &&
        step === 'qualifying' &&
        prof.qualifyBy === 'et' &&
        ['called', 'prestage', 'staged', 'tree', 'running'].includes(key)
      )
        for (const l of laneIds) {
          const id = plan && plan.lanes[l],
            r = id && rows.find(x => x.id === id);
          if (r && !r.inField && !need) need = { lane: l, name: r.name, us: bump.et - 10 ** (6 - prof.decimals) };
        }
      qual = { session: st.qual.session, sessions: st.opts.qualifySessions, field: q.field, showBump: q.showBump, bump, need, rows };
      for (const l of laneIds) {
        const x = lane[l],
          r = x && x.entryId ? rows.find(y => y.id === x.entryId) : null;
        if (x && r && r.et !== null) x.seed = r.pos;
      }
    }

    // ---- the ladder ----
    let ladder: SF.DragFrame['ladder'] = null;
    if (st.ladder) {
      const Lr = st.ladder;
      const nx = E.nextPairs(Lr);
      const cur = nx.length ? nx[0].round : Lr.rounds;
      const champ = E.champion(Lr);
      const rounds: NonNullable<SF.DragFrame['ladder']>['rounds'] = [];
      const runOf = (id: string) => st.runs.find(x => x.pairId === id && !x.rerun) || null;
      for (let r = 1; r <= Lr.rounds; r++) {
        const pairs = Lr.pairs
          .filter((p: any) => p.round === r) // any: a ladder pair (plain JSON of DragEvents)
          .map((p: any): SF.DragLadderPair => {
            const run = p.done ? runOf(p.id) : null,
              now2 = !!plan && !!rs && plan.id === p.id && !p.done;
            const better = p.a && p.b ? (p.a.seed <= p.b.seed ? 'a' : 'b') : '';
            const chooser = plan && plan.id === p.id && plan.chooser ? plan.chooser : null;
            const seat = (s: { seed: number; entryId: string } | null, k: 'a' | 'b'): SF.DragSeatVm => {
              const id = s ? s.entryId : '';
              const lanes: Partial<Record<Drag.Lane, string | null>> | null = run
                ? run.lanes
                : plan && plan.id === p.id
                  ? plan.lanes
                  : (p.lanes as any) || null; // any: a ladder pair keeps its lanes as plain JSON
              const ln: '' | Drag.Lane = lanes && id ? (lanes.L === id ? 'L' : lanes.R === id ? 'R' : '') : '';
              const per = run && ln ? run.per[ln] : null;
              return {
                id,
                name: name(id),
                seed: s ? s.seed : null,
                lane: ln,
                et: per ? per.et : now2 && ln && lane[ln] ? lane[ln]!.et : null,
                win: !!p.done && !!id && p.winner === id,
                out: !!p.done && !!id && !!p.winner && p.winner !== id,
                choice: !!id && (chooser ? chooser === id : prof.laneChoice === 'betterQualifier' && better === k),
                tbd: id ? '' : r === 1 ? 'Bye' : p.done ? 'Bye' : 'Winner'
              };
            };
            return {
              id: p.id,
              a: seat(p.a, 'a'),
              b: seat(p.b, 'b'),
              done: !!p.done,
              now: now2,
              bye: r === 1 ? !p.a || !p.b : !!p.done && (!p.a || !p.b),
              movUs: run ? run.movUs : null,
              reason: run ? run.reason : p.reason || ''
            };
          });
        rounds.push({ name: E.roundName(r, Lr.rounds), no: r, pairs });
      }
      ladder = { size: 2 ** Lr.rounds, rounds, current: cur, champion: champ ? name(champ) : '', cls: '' };
      const seeds: Record<string, number> = {};
      if (rounds[0])
        rounds[0].pairs.forEach((p: SF.DragLadderPair) => [p.a, p.b].forEach(s => s.id && s.seed !== null && (seeds[s.id] = s.seed)));
      if (plan && ['ladder', 'bracket', 'index'].includes(plan.step))
        for (const l of laneIds) {
          const x = lane[l];
          if (x && x.entryId && seeds[x.entryId]) x.seed = seeds[x.entryId];
        }
    }

    // ---- the round ----
    const parts = plan ? plan.label.split(' · ') : [];
    let round: SF.DragFrame['round'] = {
      step: plan ? plan.step : '',
      stepName: snap.stepName || '',
      title: snap.stepName || (st.done ? 'Event over' : ''),
      sub: parts.slice(1).join(' · '),
      no: 0,
      of: 0,
      pair: 0,
      pairs: 0,
      label: parts.slice(1).join(' · ')
    };
    if (plan && plan.step === 'qualifying') {
      const pairs = Math.ceil(st.entrants.length / 2),
        n = Number((/-(\d+)$/.exec(plan.id) || [])[1]) || 1;
      round = {
        ...round,
        no: plan.session || 1,
        of: st.opts.qualifySessions,
        pair: n,
        pairs,
        title: `Qualifying ${plan.session || 1} of ${st.opts.qualifySessions}`,
        sub: `Pair ${n} of ${pairs}`
      };
    } else if (plan && ladder && /^r\d+s\d+$/.test(plan.id)) {
      const m = /^r(\d+)s(\d+)$/.exec(plan.id)!;
      const no = Number(m[1]),
        rd = ladder.rounds[no - 1];
      const nm = rd ? rd.name : 'Round ' + no,
        pairs = rd ? rd.pairs.length : 1,
        pn = Number(m[2]) + 1;
      round = {
        ...round,
        no,
        of: ladder.rounds.length,
        pair: pn,
        pairs,
        title: nm === 'Final' ? 'Final' : `Round ${no} of ${ladder.rounds.length}`,
        sub: [nm !== 'Final' && nm !== 'Round ' + no ? nm : '', pairs > 1 ? `pair ${pn} of ${pairs}` : '']
          .filter(Boolean)
          .join(' · ')
          .replace(/^p/, 'P')
      };
    } else if (plan && plan.round && st.opts.bestOf && plan.step === 'match')
      round = { ...round, no: plan.round, of: st.opts.bestOf, title: `Pass ${plan.round} of ${st.opts.bestOf}`, sub: 'Match race' };
    if (plan && plan.bye && round.sub) round.sub += ' · bye run';

    // ---- low ET, top speed, best light ----
    const okPass = st.passes.filter(p => !p.invalid && p.result !== 'rerun' && !p.fouls.some(f => f === 'deslot' || f === 'dq'));
    const mark = (p: Pass | null | undefined, label: string): SF.DragMarkVm | null =>
      p
        ? {
            label,
            name: name(p.entryId),
            car: (ses.entry(p.entryId) || { car: '' }).car || '',
            where: tagOf(p, 0).replace('#0', ''),
            us: p.etUs,
            mmps: p.speedMmps
          }
        : null;
    const low = bestOf(okPass);
    const inRound = plan
      ? okPass.filter(
          p =>
            p.phase === (okPass.find(x => x.pairId === plan.id) || { phase: plan.step }).phase &&
            p.round === plan.round &&
            p.session === plan.session
        )
      : [];
    const lowR = bestOf(inRound);
    const top = okPass.filter(p => ok(p.speedMmps)).sort((a, b) => b.speedMmps! - a.speedMmps!)[0];
    const quick = okPass.filter(p => ok(p.rtUs) && p.rtUs >= 0).sort((a, b) => a.rtUs! - b.rtUs!)[0];
    const recUs = ctx.recordUs ?? null;
    const lowMark = mark(low, 'Low ET of the event');
    if (lowMark && ok(recUs) && ok(lowMark.us) && lowMark.us < recUs) lowMark.record = true;

    // ---- the call for the banner ----
    let call: SF.DragCallVm | null = null;
    const fm = (us: number | null | undefined) => U.fmt(us ?? null, prof.decimals).replace('-', '\u2212'),
      fr = (us: number | null | undefined) => U.fmtRt(us ?? null, prof.rtDecimals).replace('-', '\u2212');
    if (ctx.hold) call = ctx.hold;
    else if (ctx.rain && ['idle', 'between', 'aborted'].includes(key))
      call = { kind: 'rain', title: 'Rain delay', text: `Until ${ctx.rain} · the next pair waits`, color: COLOR.rain };
    else if (key === 'aborted')
      call = { kind: 'aborted', title: 'Run aborted', text: 'The tree is off · the pair stages again', color: COLOR.aborted };
    else if (rs) {
      const winner = v && v.winner ? `${name(plan && plan.lanes[v.winner])} wins` : '';
      if (v && v.rerun)
        call = {
          kind: 'rerun',
          title: 'Rerun',
          text: [...(v.notes || []).map(n => n.replace(/\.$/, '')), 'Same lanes'].slice(0, 2).join(' · '),
          color: COLOR.rerun
        };
      else
        for (const l of laneIds) {
          const x = lane[l]!;
          const f = x.fouls[0] || (x.out ? x.out : '');
          if (!f || !x.entryId || (call && v && v.winner === l)) continue;
          const nm = x.name;
          const t =
            f === 'redLight'
              ? `${nm} ${fr(x.rt)}`
              : f === 'breakout'
                ? `${nm} ${fm(x.et)} on a ${fm(x.dialUs)} dial-in`
                : f === 'deslot'
                  ? `${nm} left the slot`
                  : f === 'noShow' || f === 'noStart'
                    ? `${nm} did not run`
                    : `${nm} is disqualified`;
          call = {
            kind: f,
            title: `${why(f)} – ${side(l)} lane`,
            text: [t, winner].filter(Boolean).join(' · '),
            color: COLOR[f] || COLOR.dq
          };
        }
    }

    const dialsOpen = st.opts.dialsBy === 'racer' && (st.steps.includes('bracket') || prof.handicap === 'dial') && !st.done;
    // the board's own green against the schedule: its tree starts a little after the app's (the way of the command)
    const shift: Partial<Record<Drag.Lane, number>> = {};
    if (rs && rs.schedule && rs.treeStart !== null)
      for (const l of laneIds) {
        const d = data && data.lanes[l];
        if (d && d.greenFrom === 'board' && ok(d.green)) shift[l] = d.green - rs.treeStart - rs.schedule[l].green;
      }
    const onStrip = new Set(rs && plan && !['judged', 'aborted'].includes(rs.state) ? laneIds.map(l => plan.lanes[l]).filter(Boolean) : []);
    return {
      v: 1,
      at: now,
      state: key,
      runId: data ? data.id : '',
      labels: ctx.labels,
      laneIds,
      decimals: prof.decimals,
      rtDecimals: prof.rtDecimals,
      ...(ctx.speedUnit ? { speedUnit: ctx.speedUnit } : {}),
      event: {
        name: st.name || 'Drag race',
        kind: st.kind,
        club: ctx.club || '',
        done: !!st.done,
        entrants: st.entrants.length,
        runs: st.runs.length
      },
      round,
      strip: {
        name: strip.name,
        scale: strip.scale,
        timedFt: strip.timedFt,
        carLengthMm: strip.carLengthMm,
        stagingMm: strip.stagingMm,
        shutdownMm: strip.shutdownMm,
        beams: (strip.beams.L.length ? strip.beams.L : strip.beams.R).map(b => ({ ...b }))
      },
      rules: {
        name: prof.name,
        tree: prof.tree,
        handicap: prof.handicap,
        startBy: prof.startBy,
        redShowsStaging: prof.redShowsStaging,
        ambersStayLit: prof.ambersStayLit
      },
      tree: {
        startAt: rs ? rs.treeStart : null,
        treeAt: rs ? rs.treeAt : null,
        schedule: rs ? rs.schedule : null,
        shift,
        shotClockLeftUs: rs ? rs.shotClockLeftUs : null,
        paused: !!(rs && rs.paused)
      },
      lane,
      verdict: v
        ? {
            winner: v.winner,
            reason: v.reason,
            movUs: v.mov ? v.mov.us : null,
            carLengths: v.mov ? v.mov.carLengths : null,
            rerun: v.rerun,
            notes: v.notes
          }
        : null,
      call,
      next: snap.upcoming
        .filter(p => !(rs && plan && p.id === plan.id))
        .slice(0, 4)
        .map(p => ({
          id: p.id,
          label: p.label.split(' · ').slice(1).join(' · ') || p.label,
          L: name(p.lanes.L),
          R: name(p.lanes.R),
          bye: p.bye
        })),
      feed: feed.slice(0, 12),
      qual,
      ladder,
      marks: {
        lowRound: mark(lowR, plan && plan.step === 'qualifying' ? 'Low ET of the session' : 'Low ET of the round'),
        lowEt: lowMark,
        topSpeed: mark(top, 'Top speed'),
        bestRt: quick ? { ...mark(quick, 'Best reaction')!, us: quick.rtUs } : null,
        record: ok(recUs) ? { label: 'Strip record', name: ctx.recordName || '', car: '', where: '', us: recUs } : null
      },
      conditions: { ...st.conditions, at: ctx.condAt || '' },
      dials: {
        open: dialsOpen,
        rows: dialsOpen
          ? st.entrants.map(e => ({ id: e.id, name: e.name || '', car: e.car || '', us: e.dialUs ?? null, locked: onStrip.has(e.id) }))
          : []
      },
      log: snap.log.slice(0, 12).map(x => ({ at: x.at, text: x.text }))
    };
  }

  // the time since the start of a lane's tree as the lamps at the strip run it (null: no tree)
  const treeRel = (f: SF.DragFrame, l: Drag.Lane, nowUs: number) =>
    f.tree.startAt === null ? null : nowUs - f.tree.startAt - (f.tree.shift[l] || 0);
  // the frame at a later moment: what moves by itself between two messages
  function at(f: SF.DragFrame, nowUs: number): SF.DragFrame {
    if (!f || !f.tree.schedule || f.tree.startAt === null || !['tree', 'running', 'staged', 'red'].includes(f.state) || f.verdict) return f;
    const lane: SF.DragFrame['lane'] = {};
    for (const l of f.laneIds) {
      const x = f.lane[l];
      if (x)
        lane[l] = {
          ...x,
          bulbs: T.bulbs(
            f.tree.schedule,
            l,
            treeRel(f, l, nowUs),
            {
              prestaged: x.prestaged && (!ok(x.leaveAt) || x.red),
              staged: x.staged && (!ok(x.leaveAt) || x.red),
              deep: x.deep,
              red: x.red
            },
            f.rules
          )
        };
    }
    return { ...f, lane };
  }
  // the ET of a lane at this moment: the measured one, else counting from the start beam (null before it left)
  function etNow(f: SF.DragFrame, l: Drag.Lane, nowUs: number): number | null {
    const x = f.lane[l];
    if (!x) return null;
    if (ok(x.et)) return x.et;
    if (!ok(x.leaveAt) || x.out || f.verdict || f.state === 'aborted') return null;
    return Math.max(0, nowUs - x.leaveAt);
  }
  // where the car is, in mm from the start beam: at its last beam, moved on with the speed between the last two beams but never past the next one
  // (no guessing past what the beams say); null before staging
  function posOf(f: SF.DragFrame, l: Drag.Lane, nowUs: number): number | null {
    const x = f.lane[l];
    if (!x || !x.entryId) return null;
    if (!ok(x.leaveAt))
      return x.staged
        ? 0
        : x.prestaged
          ? -f.strip.carLengthMm * 0.12
          : f.state === 'idle' || f.state === 'between'
            ? null
            : -f.strip.carLengthMm * 0.5;
    const beams = f.strip.beams.filter(b => b.posMm > 0 && b.role !== 'guard' && b.role !== 'start').sort((a, b) => a.posMm - b.posMm);
    let pos = 0,
      t = x.leaveAt,
      v = 0;
    let next: Drag.Beam | null = beams[0] || null;
    for (let i = 0; i < beams.length; i++) {
      const bt = x.beams[beams[i].role];
      if (!ok(bt)) {
        next = beams[i];
        break;
      }
      if (bt > t) v = ((beams[i].posMm - pos) * 1e6) / (bt - t);
      pos = beams[i].posMm;
      t = bt;
      next = beams[i + 1] || null;
    }
    const end = beams.length ? beams[beams.length - 1].posMm : 0;
    if (x.finished || !next) return end;
    if (x.out || f.verdict) return pos;
    if (!v) {
      // (from a standstill to the first beam: a car that pulls away steadily, taking about as long as its last pass did)
      const prev = x.hist.filter(h => !h.now && ok(h.splits[next!.role])).slice(-1)[0];
      const want = prev ? prev.splits[next.role]! : 450000;
      const k = Math.min(0.98, Math.max(0, (nowUs - x.leaveAt) / want));
      return next.posMm * k * k;
    }
    return Math.min(pos + (v * (nowUs - t)) / 1e6, pos + (next.posMm - pos) * 0.98);
  }
  // who was ahead on the strip at a point (a beam, or the start), and by how much time: the moments the cars crossed it
  function leadAt(f: SF.DragFrame, role: 'start' | Drag.Role): { lane: Drag.Lane; us: number } | null {
    const a = f.lane.L,
      b = f.lane.R;
    if (!a || !b) return null;
    if (role === 'start') {
      if (!ok(a.rt) || !ok(b.rt) || a.rt === b.rt) return null;
      return { lane: a.rt < b.rt ? 'L' : 'R', us: Math.abs(a.rt - b.rt) };
    }
    const x = role === 'finish' ? a.finishAt : a.beams[role],
      y = role === 'finish' ? b.finishAt : b.beams[role];
    if (!ok(x) || !ok(y) || x === y) return null;
    return { lane: x < y ? 'L' : 'R', us: Math.abs(x - y) };
  }
  // the splits a strip shows: 60 ft and 330 ft always when it has them, 1/8 mile and 1000 ft only on a longer strip, then the ET
  function splitRoles(f: SF.DragFrame): { role: Drag.Role; label: string }[] {
    const has = new Set(f.strip.beams.map(b => b.role));
    const out: { role: Drag.Role; label: string }[] = [];
    if (has.has('s60')) out.push({ role: 's60', label: '60\u2032' });
    if (has.has('s330')) out.push({ role: 's330', label: '330\u2032' });
    if (has.has('s660') && f.strip.timedFt > 660) out.push({ role: 's660', label: '1/8' });
    if (has.has('s1000') && f.strip.timedFt > 1000) out.push({ role: 's1000', label: '1000\u2032' });
    return out;
  }
  const distName = (ft: number) => (ft === 1320 ? '1/4' : ft === 660 ? '1/8' : `${Math.round(ft)}\u2032`);

  // ---- the words of the text widgets ----
  const LANE_VARS: [string, string][] = [
    ['name', 'Racer name'],
    ['nickname', 'Nickname'],
    ['callsign', 'Callsign'],
    ['team', 'Team name'],
    ['car', 'Slotcar'],
    ['class', 'Class'],
    ['lane', 'Lane (L / R or 1 / 2)'],
    ['seed', 'Qualifying place or seed'],
    ['status', 'Staging status'],
    ['dial', 'Dial-in'],
    ['rt', 'Reaction time'],
    ['s60', '60 ft time'],
    ['s330', '330 ft time'],
    ['s660', '1/8 mile time (1/4-mile strip)'],
    ['s1000', '1000 ft time (1/4-mile strip)'],
    ['et', 'ET, counting while the car runs'],
    ['mph', 'Speed (mph)'],
    ['kmh', 'Speed (km/h)'],
    ['scalemph', 'Scale speed (mph)'],
    ['package', 'Package (RT + ET)'],
    ['dialdelta', 'ET against the dial-in'],
    ['result', 'Winner, Runner-up or the foul'],
    ['bestet', 'Best ET of the event'],
    ['lastet', 'Last ET'],
    ['avget', 'Average ET'],
    ['avgrt', 'Average reaction time'],
    ['wins', 'Wins'],
    ['passes', 'Passes'],
    ['tyres', 'Tyre life (simulated)']
  ];
  const RACE_VARS: [string, string][] = [
    ['event', 'Event name'],
    ['step', 'Part of the event'],
    ['round', 'Round or session'],
    ['pair', 'Pair'],
    ['state', 'State of the strip'],
    ['shotclock', 'Time left to stage'],
    ['winner', 'Winner of the run'],
    ['reason', 'Why (holeshot, red light ...)'],
    ['mov', 'Margin of victory'],
    ['movlen', 'Margin in car lengths'],
    ['next', 'Next pair'],
    ['ondeck', 'Pair after that'],
    ['strip', 'Strip name'],
    ['rules', 'Rule profile'],
    ['tree', 'Tree (Full or Pro)'],
    ['lowet', 'Low ET of the event'],
    ['lowetby', 'Low ET racer'],
    ['topspeed', 'Top speed (mph)'],
    ['topspeedby', 'Top speed racer'],
    ['bestrt', 'Best reaction time'],
    ['bestrtby', 'Best reaction racer'],
    ['bump', 'Bump spot ET'],
    ['trackc', 'Track temperature'],
    ['airc', 'Air temperature'],
    ['humidity', 'Humidity'],
    ['prep', 'Track preparation']
  ];
  const STATE: Record<string, string> = {
    idle: 'Ready',
    called: 'Pair called',
    prestage: 'Prestage',
    staged: 'Staged',
    tree: 'Tree',
    running: 'Running',
    result: 'Result',
    review: 'Review',
    red: 'Red light',
    aborted: 'Aborted',
    between: 'Between pairs',
    done: 'Event over'
  };
  const minus = (s: string) => s.replace(/^-/, '\u2212');
  const pairText = (p: SF.DragFramePair | undefined) => (p ? (p.bye || !p.L || !p.R ? `${p.L || p.R} (bye)` : `${p.L} vs ${p.R}`) : '');
  const resultOf = (f: SF.DragFrame, x: SF.DragFrameLane) =>
    x.fouls.length ? why(x.fouls[0]) : !f.verdict ? '' : x.win ? 'Winner' : f.verdict.winner ? 'Runner-up' : '';
  function laneVars(f: SF.DragFrame, l: Drag.Lane, nowUs: number): Record<string, string> {
    const x = f.lane[l];
    if (!x) return Object.fromEntries(LANE_VARS.map(([k]) => [k, '']));
    const D = f.decimals,
      t = (v: number | null | undefined) => minus(U.fmt(v ?? null, D)),
      r = (v: number | null | undefined) => minus(U.fmtRt(v ?? null, f.rtDecimals));
    const sp = U.speeds(x.mmps, f.strip.scale);
    return {
      name: x.name,
      nickname: x.nickname,
      callsign: x.callsign,
      team: x.team,
      car: x.car,
      class: x.cls,
      lane: x.label,
      seed: x.seed === null ? '\u2013' : String(x.seed),
      status: x.status,
      dial: t(x.dialUs),
      rt: r(x.rt),
      s60: t(x.splits.s60),
      s330: t(x.splits.s330),
      s660: t(x.splits.s660),
      s1000: t(x.splits.s1000),
      et: t(etNow(f, l, nowUs)),
      mph: U.fmtSpeed(sp ? sp.realMph : null),
      kmh: U.fmtSpeed(sp ? sp.realKmh : null),
      scalemph: sp ? String(Math.round(sp.scaleMph)) : '\u2013',
      package: t(x.package),
      dialdelta: minus(U.fmtGap(x.dialDelta, D)),
      result: resultOf(f, x),
      bestet: t(x.stats.bestEt),
      lastet: t(x.stats.lastEt),
      avget: t(x.stats.avgEt),
      avgrt: r(x.stats.avgRt),
      wins: String(x.stats.wins),
      passes: String(x.stats.passes),
      tyres: x.tyre ? x.tyre.life + ' %' : '\u2013'
    };
  }
  const clock = (us: number | null) => {
    if (!ok(us)) return '\u2013';
    const s = Math.max(0, Math.ceil(us / 1e6));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  function shotLeft(f: SF.DragFrame, nowUs: number) {
    const left = f.tree.shotClockLeftUs;
    return ok(left) ? Math.max(0, f.tree.paused ? left : left - (nowUs - f.at)) : null;
  }
  function raceVars(f: SF.DragFrame, nowUs: number): Record<string, string> {
    const t = (v: number | null | undefined) => minus(U.fmt(v ?? null, f.decimals)),
      v = f.verdict,
      m = f.marks,
      c = f.conditions;
    const mph = (x: SF.DragMarkVm | null) => {
      const s = x ? U.speeds(x.mmps, f.strip.scale) : null;
      return U.fmtSpeed(s ? s.realMph : null);
    };
    return {
      event: f.event.name,
      step: f.round.stepName,
      round: f.round.title,
      pair: f.round.pair ? `Pair ${f.round.pair}${f.round.pairs ? ' of ' + f.round.pairs : ''}` : f.round.sub,
      state: STATE[f.state] || '',
      shotclock: clock(shotLeft(f, nowUs)),
      winner: v && v.winner && f.lane[v.winner] ? f.lane[v.winner]!.name : '',
      reason: v ? why(v.reason) : '',
      mov: v ? t(v.movUs) : '\u2013',
      movlen: v && ok(v.carLengths) ? v.carLengths.toFixed(1) : '\u2013',
      next: pairText(f.next[0]),
      ondeck: pairText(f.next[1]),
      strip: f.strip.name,
      rules: f.rules.name,
      tree: f.rules.tree === 'pro' ? 'Pro tree' : 'Full tree',
      lowet: t(m.lowEt && m.lowEt.us),
      lowetby: m.lowEt ? m.lowEt.name : '',
      topspeed: mph(m.topSpeed),
      topspeedby: m.topSpeed ? m.topSpeed.name : '',
      bestrt: minus(U.fmtRt((m.bestRt && m.bestRt.us) ?? null, f.rtDecimals)),
      bestrtby: m.bestRt ? m.bestRt.name : '',
      bump: t(f.qual && f.qual.bump ? f.qual.bump.et : null),
      trackc: ok(c.trackC) ? c.trackC + ' \u00b0C' : '\u2013',
      airc: ok(c.airC) ? c.airC + ' \u00b0C' : '\u2013',
      humidity: ok(c.humidity) ? c.humidity + ' %' : '\u2013',
      prep: c.prep || '\u2013'
    };
  }
  // the same readings as numbers: seconds, mph, counts; null when there is none (so a rule or a block can tell)
  function values(f: SF.DragFrame, l: Drag.Lane | null, nowUs: number): Record<string, string | number | boolean | null> {
    const sec = (v: number | null | undefined) => (ok(v) ? v / 1e6 : null);
    const text = (o: Record<string, string>) =>
      Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === '' || v === '\u2013' ? null : v]));
    const top = f.marks.topSpeed ? U.speeds(f.marks.topSpeed.mmps, f.strip.scale) : null;
    const out: Record<string, string | number | boolean | null> = {
      ...text(raceVars(f, nowUs)),
      strip: f.strip.name,
      mov: sec(f.verdict && f.verdict.movUs),
      movlen: f.verdict && ok(f.verdict.carLengths) ? f.verdict.carLengths : null,
      shotclock: sec(shotLeft(f, nowUs)),
      lowet: sec(f.marks.lowEt && f.marks.lowEt.us),
      topspeed: top ? top.realMph : null,
      bestrt: sec(f.marks.bestRt && f.marks.bestRt.us),
      bump: sec(f.qual && f.qual.bump ? f.qual.bump.et : null),
      trackc: f.conditions.trackC,
      airc: f.conditions.airC,
      humidity: f.conditions.humidity
    };
    const x = l && f.lane[l];
    if (!l || !x) return out;
    const sp = U.speeds(x.mmps, f.strip.scale);
    return {
      ...out,
      ...text(laneVars(f, l, nowUs)),
      name: x.name,
      car: x.car,
      seed: x.seed,
      dial: sec(x.dialUs),
      rt: sec(x.rt),
      s60: sec(x.splits.s60),
      s330: sec(x.splits.s330),
      s660: sec(x.splits.s660),
      s1000: sec(x.splits.s1000),
      et: sec(etNow(f, l, nowUs)),
      mph: sp ? sp.realMph : null,
      kmh: sp ? sp.realKmh : null,
      scalemph: sp ? sp.scaleMph : null,
      package: sec(x.package),
      dialdelta: sec(x.dialDelta),
      bestet: sec(x.stats.bestEt),
      lastet: sec(x.stats.lastEt),
      avget: sec(x.stats.avgEt),
      avgrt: sec(x.stats.avgRt),
      wins: x.stats.wins,
      passes: x.stats.passes,
      tyres: x.tyre ? x.tyre.life : null,
      winner: f.verdict && f.verdict.winner ? x.win : null,
      redlight: x.red,
      staged: x.staged
    };
  }

  // ---- what the widgets are drawn from ----
  // o: the static part of the race screen (layout, picture sets, teams, the pictures of the racers); with the frame, all the widgets ask for
  function shared(f0: SF.DragFrame, o: SF.DragSharedInput): SF.TimingFrame {
    const nowUs = o.nowUs ?? f0.at,
      f = at(f0, nowUs),
      layout = o.layout || { widgets: [] },
      start = f.tree.startAt;
    const cars: SF.TimingCar[] = f.laneIds
      .filter(l => f.lane[l] && f.lane[l]!.entryId)
      .map(l => {
        const x = f.lane[l]!,
          pic = (o.pics || {})[x.entryId] || {}; // (the pictures go out once, with the static part)
        return {
          lane: l === 'L' ? 0 : 1,
          driverId: x.entryId,
          driverName: x.name,
          nickname: x.nickname,
          callsign: x.callsign,
          avatar: pic.avatar || '',
          flag: x.flag,
          carName: x.car,
          carPicture: pic.car || '',
          carMake: x.carMake,
          makeLogo: pic.make || '',
          teamName: x.team,
          teamPicture: pic.team || ''
        };
      });
    return {
      ...o,
      drag: f,
      nowUs,
      now: nowUs / 1000,
      elapsedMs: start === null ? 0 : Math.max(0, (nowUs - start) / 1000),
      layout,
      phase: f.state === 'done' ? 'finished' : ['idle', 'between', 'called'].includes(f.state) ? 'between' : 'running',
      trackName: f.strip.name,
      carByLane: n => cars.find(c => c.lane === n) || null,
      laneColorsOf: n => {
        const lc = (layout.laneColors || [])[n] || {};
        return { color: lc.text || '', bg: lc.bg || '' };
      }
    };
  }

  const api = {
    make,
    unitOf,
    unitName,
    unitHead,
    realSpeed,
    speedText,
    scaleText,
    at,
    treeRel,
    etNow,
    posOf,
    leadAt,
    splitRoles,
    distName,
    laneVars,
    raceVars,
    values,
    shared,
    shotLeft,
    clock,
    pairText,
    resultOf,
    why,
    minus,
    LANE_VARS,
    RACE_VARS,
    STATE
  };
  root.DragFrame = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragFrame: typeof DragFrameLib;
