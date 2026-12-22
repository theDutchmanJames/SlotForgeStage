// Audio catalogue extensions and read-only observations. Race rules remain in the engine.
const AudioCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const numeric = (v: unknown, fallback: number, lo: number, hi: number) =>
    v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Math.max(lo, Math.min(hi, Number(v)));
  const SETTINGS = {
    summaryEvery: [5, 1, 1000],
    summarySeconds: [60, 5, 3600],
    spokenDecimals: [2, 2, 3],
    queueAge: [12, 0, 120]
  };
  const cleanSettings = (s: Record<string, unknown> | null | undefined) =>
    Object.fromEntries(Object.entries(SETTINGS).map(([k, [d, lo, hi]]) => [k, numeric(s && s[k], d, lo, hi)]));
  const definitions: [string, string, string, string[], string][] = [
    [
      'penaltyconsequence',
      'Penalty Systems',
      'Penalty points and consequence',
      ['driver', 'pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'requiredstop', 'consequence'],
      '{driver}, {pointsadded} penalty points added, {pointstotal} in total. {consequence}.'
    ],
    [
      'penaltyupgrade',
      'Penalty Systems',
      'Unserved pit penalty upgraded',
      ['driver', 'requiredstop'],
      '{driver}, your unserved pit penalty is now {requiredstop}.'
    ],
    [
      'redlap',
      'Flags',
      'Red-flag lap excluded',
      ['driver', 'lap', 'reason'],
      '{driver}, lap {lap} is excluded from best laps because of the red flag.'
    ],
    ['restart', 'Flags', 'Restart countdown', [], 'Prepare for the restart countdown.'],
    ['reinstated', 'Race control', 'Driver reinstated', ['driver'], '{driver} is reinstated.'],
    ['lapinvalid', 'Race control', 'Lap invalidated', ['driver', 'lap'], '{driver}, lap {lap} is invalid.'],
    ['laprestored', 'Race control', 'Lap validity restored', ['driver', 'lap'], '{driver}, lap {lap} is valid again.'],
    ['resultsfinal', 'Results & championship', 'Results finalised', [], 'The results are now final.'],
    ['resultcorrected', 'Results & championship', 'Classification corrected', [], 'The classification has changed during review.'],
    ['classleader', 'Multi-Class Racing', 'New class leader', ['driver', 'classname'], '{driver} leads {classname}.'],
    ['classwinner', 'Multi-Class Racing', 'Confirmed class winner', ['driver', 'classname'], '{driver} wins {classname}.'],
    ['finalwinner', 'Results & championship', 'Confirmed winner', ['driver'], 'The confirmed winner is {driver}.'],
    [
      'roundpoints',
      'Results & championship',
      'Championship points awarded',
      ['driver', 'roundpoints', 'championshippoints', 'championshipposition'],
      '{driver}, {roundpoints} points this round. {championshippoints} championship points in total.'
    ],
    [
      'champleader',
      'Results & championship',
      'New championship leader',
      ['driver', 'championshippoints'],
      '{driver} leads the championship with {championshippoints} points.'
    ],
    [
      'champwinner',
      'Results & championship',
      'Championship winner',
      ['driver', 'championshippoints'],
      '{driver} wins the championship with {championshippoints} points.'
    ],
    ['heatpoints', 'Results & championship', 'Heat points awarded', ['driver', 'heatpoints'], '{driver}, {heatpoints} heat points.'],
    ['hardwarelost', 'Timing hardware', 'Timing connection lost', ['interface'], '{interface} connection lost. Timing is unavailable.'],
    ['hardwareback', 'Timing hardware', 'Timing connection restored', ['interface'], '{interface} connection restored.'],
    ['laptime', 'Laps & records', 'Selected lap times', ['driver', 'time', 'lap'], '{driver}, lap {lap}, {time}.'],
    [
      'racesummary',
      'Progress & milestones',
      'Driver race summary',
      ['driver', 'lapscompleted', 'position', 'gapleader'],
      '{driver}, {lapscompleted} laps, in {position} place.'
    ]
  ];
  const GROUPS = {
    Start: 'Start & session',
    Positions: 'Positions & battles',
    'Race progress': 'Progress & milestones',
    'Gaps and battles': 'Positions & battles',
    'Laps and records': 'Laps & records',
    Penalties: 'Penalty Systems',
    Safety: 'Timing hardware',
    Finish: 'Results & championship'
  };
  const TONES = {
    'Penalty Systems': 'penalty'
  };
  const TITLES = {
    prerace: 'Before the start',
    lightsout: 'Lights out',
    newleader: 'New leader',
    overtake: 'Position gained',
    lapstogo: 'Laps remaining',
    timetogo: 'Minutes remaining',
    distance: 'Race milestones',
    lastlap: 'Leader’s last lap',
    lastlapother: 'Driver’s last lap',
    nextheat: 'Next heat',
    nextfinal: 'Next final',
    lineup: 'Next starting grid',
    heatend: 'Heat finished',
    finalend: 'Final finished',
    closing: 'Closing in',
    battle: 'Close battle',
    lapped: 'Lapped by the leader',
    fastestlap: 'Fastest lap',
    trackrecord: 'Track record',
    personalbest: 'Personal best',
    firstlap: 'First completed lap',
    nearrecord: 'Close to the track record',
    penalty: 'Penalty points added',
    specialpenalty: 'Special penalty assigned',
    penaltyserved: 'Penalty served',
    penaltyforgiven: 'Penalty cancelled',
    penaltytime: 'Time penalty added',
    disqualified: 'Driver disqualified',
    yellowflag: 'Yellow flag',
    yellowtarget: 'Yellow-flag target',
    yellowfast: 'Too fast under yellow',
    redflag: 'Red flag',
    greenflag: 'Green flag',
    lanecall: 'Driver track call',
    nolap: 'No lap detected',
    trackmatelost: 'Trackmate disconnected',
    trackmateback: 'Trackmate reconnected',
    finished: 'Session finished',
    podium: 'Provisional podium',
    winner: 'Provisional winner'
  };
  const VALUES = {
    classname: ['Racing class', 'GT3'],
    classposition: ['Position within class', 1],
    classpoints: ['Class heat points', 25],
    classgap: ['Gap to class leader', '0.5 seconds'],
    race: ['Race setup name', 'Saturday club night'],
    session: ['Session type', 'race'],
    elapsed: ['Elapsed race time', '5 minutes'],
    remaining: ['Time remaining in a timed session', '2 minutes'],
    lapscompleted: ['Classified laps completed', 12],
    lapsremaining: ['Laps remaining to this car’s limit', 8],
    validlaps: ['Valid non-pit laps available for statistics', 10],
    lastlap: ['Last completed lap time', '7.512'],
    averagelap: ['Average of valid non-pit laps', '7.610'],
    medianlap: ['Median of valid non-pit laps', '7.600'],
    gapleader: ['Time gap to leader; leader says leader', '0.8 seconds'],
    gapbehind: ['Time gap to following car', '1.2 seconds'],
    penaltyremaining: ['Remaining pit penalty time', '5 seconds'],
    pitstopnumber: ['Current or most recent pit stop number', 2],
    pointsadded: ['Penalty points added by this event', 1],
    pointstotal: ['Current penalty point total', 3],
    penaltytime: ['Total time consequence from penalty points', '5 seconds'],
    penaltylaps: ['Total lap deduction from penalty points', 1],
    requiredstop: ['Required unserved pit penalty', '10 seconds'],
    consequence: ['Actual consequence of this decision', 'A 10-second stop is required'],
    reason: ['Reason for the race-control decision', 'red flag'],
    round: ['Championship round number', 2],
    roundpoints: ['Points earned in this championship round', 25],
    championshippoints: ['Championship points after this round', 43],
    championshipposition: ['Position in the championship', 'first'],
    heatpoints: ['Points awarded for the finalised heat', 10],
    interface: ['Selected timing interface', 'Trackmate Interface']
  };
  const GLOBAL = ['track', 'record', 'race', 'session', 'heat', 'heats', 'final', 'elapsed', 'remaining', 'round'];
  const DRIVER = [
    'classname',
    'classposition',
    'classpoints',
    'classgap',
    'driver',
    'name',
    'nickname',
    'callsign',
    'team',
    'car',
    'best',
    'lane',
    'points',
    'gapahead',
    'position',
    'lapscompleted',
    'lapsremaining',
    'validlaps',
    'lastlap',
    'averagelap',
    'medianlap',
    'gapleader',
    'gapbehind',
    'penaltyremaining',
    'pitstopnumber',
    'pointstotal'
  ];
  const variablesFor = (c: SF.AnnouncerCall | null | undefined) => [
    ...new Set([...(c?.vars || []), ...GLOBAL, ...(c?.vars?.includes('driver') ? DRIVER : [])])
  ];
  const inspect = (
    text: string | null | undefined,
    c: SF.AnnouncerCall | null | undefined,
    vars: Record<string, unknown> | null | undefined
  ) => {
    const keys = [...new Set([...String(text || '').matchAll(/\{(\w+)\}/g)].map(m => m[1]))],
      allowed = variablesFor(c);
    return {
      unknown: keys.filter(k => !allowed.includes(k)),
      missing: keys.filter(
        k => allowed.includes(k) && vars && (vars[k] == null || (vars[k] === '' && !['heat', 'final', 'team'].includes(k)))
      )
    };
  };
  const category = (c: SF.AnnouncerCall) =>
    c.id === 'lanecall' ? 'Race control' : (GROUPS as Record<string, string>)[c.group] || c.group || c.section!;
  const title = (c: SF.AnnouncerCall) =>
    (TITLES as Record<string, string>)[c.id] || (c.id.startsWith('countdown') ? 'Start light ' + (6 - Number(c.id.slice(-1))) : c.label);
  function extend(calls: SF.AnnouncerCall[], vars: Record<string, unknown>, sample: Record<string, unknown>) {
    calls.find(c => c.id === 'penalty')!.vars!.push('pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'reason');
    definitions.forEach(([id, group, label, v, text]) =>
      calls.push({ id, group, label, vars: v, lines: [text], defaultOn: false, added: true })
    );
    Object.entries(VALUES).forEach(([k, [description, value]]) => {
      vars[k] = description;
      sample[k] = value;
    });
  }
  const on = (s: SF.AudioCallOptions | null | undefined, id: string) => !!(s?.calls?.[id] && s.calls[id].on !== false);
  function raceValues(e: SF.Race, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    const at = Number.isFinite(ctx.now) ? ctx.now : (e.endAt ?? e.pausedAt ?? e.t0),
      spent = at != null && e.elapsed ? e.elapsed(at) : null;
    return {
      race: o.raceName || '',
      session: o.sessionType || e.type || '',
      track: o.trackName || '',
      round: o.round ?? '',
      elapsed: span(spent),
      remaining: span(e.cfg?.duration > 0 ? Math.max(0, e.cfg.duration * 60000 - (spent || 0)) : null)
    };
  }
  const span = (ms: any) =>
    // any: a time that may be missing: Number.isFinite checks it before the comparison
    !Number.isFinite(ms) || ms < 0 ? '' : ms === 0 ? '0 seconds' : root.Announcer.speakSpan(ms) || 'less than a second';
  function driverValues(e: any, c: SF.Car, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    // any: the race (SF.RaceScreenEngine), read by name
    const A = root.Announcer,
      E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine,
      i = e.cars.indexOf(c);
    const rows = ctx.audioRows || (e.standings ? e.standings() : []),
      pos = rows.findIndex((r: SF.RaceStanding) => r.car === c),
      g = (ctx.audioGaps || (e.gapInfo ? e.gapInfo() : []))[i] || {},
      next = rows[pos + 1]?.car,
      nextGap = next ? (ctx.audioGaps || e.gapInfo())[e.cars.indexOf(next)] : null;
    const laps = E.averageLaps(c),
      sorted = laps.slice().sort((a: number, b: number) => a - b),
      mid = Math.floor(sorted.length / 2),
      time = (ms?: unknown) => (Number.isFinite(ms) ? A.speakTime(ms, o.spokenDecimals) : '');
    // the time of the penalty stops still to be served (Stop-and-Go)
    const pen = (c.pending || []).reduce((n: number, p) => n + (p.kind === 'stopgo' ? p.seconds * 1000 : 0), 0);
    const limit = e.limitOf ? e.limitOf(c) : o.lapLimit,
      done = e.lapsOf ? e.lapsOf(c) : c.laps.length;
    const cr = e.classStandings?.().find((x: SF.RaceClassStanding) => x.car === c),
      M = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
    return {
      classname: cr?.className || '',
      classposition: cr?.classPos ?? '',
      classpoints: cr?.classPoints ?? '',
      classgap: cr ? M.gapText(cr.classGap) : '',
      position: pos >= 0 ? A.ordinal(pos + 1) : '',
      lapscompleted: done,
      lapsremaining: limit > 0 ? Math.max(0, limit - done) : '',
      validlaps: laps.length,
      lastlap: time(c.laps.at(-1)),
      averagelap: time(laps.length ? laps.reduce((a: number, b: number) => a + b, 0) / laps.length : null),
      medianlap: time(sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null),
      gapleader: pos === 0 ? 'leader' : Number.isFinite(g.lead) ? A.speakGap(g.lead) : '',
      gapbehind: Number.isFinite(nextGap?.ahead) ? A.speakGap(nextGap.ahead) : '',
      penaltyremaining: span(pen),
      pitstopnumber: (c.pits || []).length + (c.pit ? 1 : 0),
      pointstotal: c.points || 0
    };
  }
  function monitor(options: SF.AudioCallOptions = {}) {
    const cfg: Record<string, any> = { ...options, ...cleanSettings(options) }, // any: the options, with the numeric settings cleaned over them (each read by name)
      enabled = (id: string) => on(options, id) || (options.ambient || []).includes(id);
    let cursor: any = null, // any: an index into the race's events, or null before the first look (the race is any here, so a number | null loses its narrowing)
      phase: string | null = null,
      hardware: { id: string; connected: boolean; name?: string } | null = null,
      classification: string | null = null;
    if (!definitions.some(([id]) => enabled(id))) return () => {};
    const memory = new Map();
    return function (
      e: any, // any: the race (SF.RaceScreenEngine), which does not have multiclass
      ctx: { phase: string; now?: number; hardware?: { id: string; connected: boolean; name?: string } },
      ev: (id: string, v: Record<string, unknown>) => void,
      who: (c: SF.Car) => ReturnType<typeof driverValues>
    ) {
      const live = ['running', 'paused'].includes(ctx.phase),
        running = ctx.phase === 'running',
        review = ctx.phase === 'review';
      const emit = (id: string, v: Record<string, unknown>) => {
        if (enabled(id)) ev(id, v);
      };
      if (running && e.multiclass?.announcements && e.classStandings) {
        for (const x of e.classStandings().filter((x: SF.RaceClassStanding) => x.classPos === 1 && x.car.laps.length)) {
          const key = 'class:' + x.raceClass,
            old = memory.get(key),
            id = x.car.asTeam ? x.car.teamId : x.car.driverId || x.car.lane;
          if (old !== id) {
            memory.set(key, id);
            emit('classleader', { ...who(x.car), classname: x.className, classposition: 1 });
          }
        }
      }
      if (ctx.phase === 'countdown' && phase === 'paused') emit('restart', {});
      phase = ctx.phase;
      if (ctx.hardware) {
        const hw = ctx.hardware;
        if (hardware && hardware.id === hw.id && hardware.connected !== hw.connected && live) {
          emit(hw.connected ? 'hardwareback' : 'hardwarelost', { interface: hw.name });
        }
        hardware = { ...hw };
      }
      if (cursor == null) cursor = e.events.length;
      for (; cursor < e.events.length; cursor++) {
        const x = e.events[cursor],
          c = e.cars[x.car];
        if (!live && !review && !['finished', 'between'].includes(ctx.phase)) continue;
        if (!c) continue;
        const v = () => who(c);
        if (x.type === 'redlap') emit('redlap', { ...v(), lap: x.lap, reason: 'red flag' });
        if (x.type === 'reinstated') emit('reinstated', v());
        if (x.type === 'penalty' && x.delta > 0) {
          const pending = c.pending?.filter((p: SF.PendingPenalty) => p.ladderTier) || [],
            stop = pending.reduce((n: number, p: SF.PendingPenalty) => n + (p.seconds || 0), 0);
          emit('penaltyconsequence', {
            ...v(),
            pointsadded: x.delta,
            pointstotal: x.points,
            penaltytime: span(x.ms || 0),
            penaltylaps: x.laps || 0,
            requiredstop: stop ? span(stop * 1000) : '',
            consequence:
              [
                x.ms ? span(x.ms) + ' time penalty' : '',
                x.laps ? x.laps + ' lap deduction' : '',
                stop ? 'A ' + span(stop * 1000) + ' stop is required' : ''
              ]
                .filter(Boolean)
                .join('. ') || 'No additional consequence'
          });
        }
      }
      if (enabled('resultcorrected')) {
        const sign = e
          .standings()
          .map((r: SF.RaceStanding) => [
            r.car.driverId,
            r.pos,
            r.car.dq,
            e.lapsOf ? e.lapsOf(r.car) : r.car.laps.length,
            r.car.total,
            r.car.extraMs,
            r.car.points
          ]);
        const key = JSON.stringify(sign);
        if (review && classification !== null && key !== classification) emit('resultcorrected', {});
        classification = key;
      }
      e.cars.forEach((c: SF.Car) => {
        let m = memory.get(c);
        if (!m) {
          m = {
            laps: c.laps.length,
            invalid: new Set(c.invalid || []),
            automatic: 0,
            summaryAt: e.elapsed?.(ctx.now ?? e.t0) || 0
          };
          memory.set(c, m);
        }
        const v = () => who(c),
          invalid = new Set<number>(c.invalid || []);
        if (live || review) {
          invalid.forEach(n => {
            if (!m.invalid.has(n)) emit('lapinvalid', { ...v(), lap: n + 1 });
          });
          m.invalid.forEach((n: number) => {
            if (!invalid.has(n)) emit('laprestored', { ...v(), lap: n + 1 });
          });
        }
        m.invalid = invalid;
        const automatic = (c.pending || []).filter(p => p.ladderTier).reduce((n: number, p) => n + (p.seconds || 0), 0);
        if (live && m.automatic > 0 && automatic > m.automatic) emit('penaltyupgrade', { ...v(), requiredstop: span(automatic * 1000) });
        m.automatic = automatic;
        if (c.done && !c.retired && !c.dq && c.laps.length > m.laps) {
          const n = c.laps.length - 1;
          if (c.laps.length % cfg.summaryEvery === 0 && !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n))
            emit('laptime', { ...v(), time: root.Announcer.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
          m.laps = c.laps.length;
        }
        if (!running || c.done || c.retired || c.dq) return;
        const changed = c.laps.length > m.laps;
        if (changed) {
          const n = c.laps.length - 1,
            valid = !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n),
            stats = v();
          if (valid) {
            if (c.laps.length % cfg.summaryEvery === 0)
              emit('laptime', { ...stats, time: root.Announcer.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
          }
          if (options.summaryMode !== 'time' && c.laps.length % cfg.summaryEvery === 0) emit('racesummary', stats);
        }
        if (options.summaryMode === 'time' && e.elapsed && ctx.now != null) {
          const t = e.elapsed(ctx.now);
          if (t - m.summaryAt >= cfg.summarySeconds * 1000) {
            m.summaryAt = t;
            emit('racesummary', v());
          }
        }
        m.laps = c.laps.length;
      });
    };
  }
  function resultCalls(session: SF.Session & { multiclass?: SF.MultiClassProfile }, options: { spokenDecimals?: number } = {}) {
    const rows = session.standings || [],
      winner = rows.find((r: SF.Standing) => r.pos === 1 && !r.dq && !r.retired),
      out: SF.AudioCallOut[] = [{ call: 'resultsfinal', vars: {} }];
    if (session.multiclass?.announcements)
      (session.classStandings || [])
        .filter((r: any) => r.classPos === 1 && !r.dq && !r.retired && r.laps > 0) // any: a class standings row: its laps (Num or null) are compared with 0, which the types forbid
        .forEach((r: SF.ClassStanding) =>
          out.push({
            call: 'classwinner',
            vars: { driver: r.driverName || r.teamName, classname: r.className, classposition: 1, classpoints: r.classPoints ?? '' },
            facts: { driverId: r.driverId || '', place: 1 }
          })
        );
    if (winner)
      out.push({
        call: 'finalwinner',
        vars: {
          driver: winner.driverName || winner.teamName || '',
          name: winner.driverName || '',
          team: winner.teamName || '',
          car: winner.carName || '',
          position: 'first',
          lapscompleted: winner.laps,
          pointstotal: winner.penaltyPoints ?? '',
          best: Number.isFinite(winner.best) ? root.Announcer.speakTime(winner.best, options.spokenDecimals) : ''
        },
        facts: { driverId: winner.driverId || '', place: 1 }
      });
    return out;
  }
  function champCalls(view: any) {
    // any: ChampPts.awardView's result, whose shape depends on its state
    if (view.state !== 'race' || !view.awarded) return [];
    const out: SF.AudioCallOut[] = [],
      seen = new Set(),
      rows = (view.rows || []).flatMap((r: any) => (r.kind === 'team' ? [r, ...(r.members || [])] : [r])); // any: a row of the panel after a race: a team's row and its drivers' rows mixed
    rows
      .filter((r: any) => !r.guest && r.total != null && !r.noPoints && !r.short) // any: a row of the panel after a race: a team's row or a driver's
      .forEach((r: any) => {
        // any: a row of the panel after a race: a team's row or a driver's
        const key = (r.kind === 'team' ? 't:' : 'd:') + (r.driverId || r.teamId || r.name);
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
          call: 'roundpoints',
          vars: {
            driver: r.name,
            name: r.name,
            round: view.round,
            roundpoints: r.round,
            championshippoints: r.total,
            championshipposition: root.Announcer.ordinal(r.pos)
          },
          facts: { driverId: r.driverId || '', place: r.pos }
        });
      });
    const after = view.after?.drivers || [],
      before = view.before?.drivers || [],
      leaders = after.filter((r: SF.ChampDriverRow) => r.pos === 1),
      prior = before.filter((r: SF.ChampDriverRow) => r.pos === 1).map((r: SF.ChampDriverRow) => r.id);
    leaders.forEach((r: SF.ChampDriverRow) => {
      const vars = { driver: r.name, name: r.name, championshippoints: r.total, championshipposition: 'first' };
      if (!prior.includes(r.id)) out.push({ call: 'champleader', vars, facts: { driverId: r.id, place: 1 } });
      if (view.decided === view.total && view.total > 0) out.push({ call: 'champwinner', vars, facts: { driverId: r.id, place: 1 } });
    });
    return out;
  }
  const api = {
    SETTINGS,
    cleanSettings,
    definitions,
    VALUES,
    GLOBAL,
    DRIVER,
    variablesFor,
    inspect,
    category,
    title,
    TONES,
    extend,
    on,
    raceValues,
    driverValues,
    monitor,
    span,
    resultCalls,
    champCalls
  };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
