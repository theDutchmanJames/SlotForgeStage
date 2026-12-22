// The race rules, kept free of any screen code so they can be tested on their own. This file holds the race itself (createRace);
// the basics are in renderer/engine/basics.js and heat-based events in renderer/engine/heats.js. RaceEngine offers all of them.
// Times are in milliseconds; the caller passes the current time `t` into every call.
// (TypeScript, phase 2) the race, its cars, the setup and the systems are typed in a later step, when the files that use the engine are converted:
// until then they are untyped (the race object R is any)
const RaceEngineLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const MC = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
  const Rules = typeof module !== 'undefined' ? require!('./ruleplugin.js') : root.RulePlugin;
  const Basics = typeof module !== 'undefined' ? require!('./engine/basics.js') : root.RaceEngineBasics;
  const Heats = typeof module !== 'undefined' ? require!('./engine/heats.js') : root.RaceEngineHeats;
  const {
    fmtTime,
    num,
    yellowConfig: _yellowConfig,
    penaltyConfig: _penaltyConfig,
    penaltyEffects,
    penaltyMs,
    goodLaps,
    averageLaps: _averageLaps,
    stampOf: _stampOf,
    memoStep: _memoStep,
    MIN_LAP
  } = Basics;

  // penalty points
  function enginePoints({ P, R, checkEnd, log, penOf, serveCheck }: any) {
    // any: createRace's state and closures, passed in by name
    R.penMs = penOf;
    R.penaltyEffects = (c: SF.Car) => penaltyEffects(P, c && c.points);
    // Adds (or with a negative n takes back) penalty points. Reaching the disqualify limit puts the car out of the race.
    R.addPoints = (i: number, n: number, t: number, why?: string) => {
      const c = R.cars[i];
      if (!P.on || !c || R.status === 'ready' || !Number.isFinite(n) || n === 0) return false;
      const before = c.points;
      c.points = Math.max(0, c.points + n);
      if (c.points === before) return false;
      const effect = penaltyEffects(P, c.points),
        beforeEffect = penaltyEffects(P, before);
      log('penalty', i, t, {
        delta: c.points - before,
        points: c.points,
        ms: penaltyMs(P, c.points),
        laps: effect.laps,
        ...(why ? { why } : {})
      });
      // A ladder's pit row is mandatory once when its threshold is crossed. Higher rows
      // replace the former duration; they do not queue both durations.
      if (effect.pit > 0 && effect.from > beforeEffect.from && !(c.penaltyPitTiers || []).some((tier: number) => tier >= effect.from)) {
        if (R.status === 'running') serveCheck(i, t);
        const previousTier = (p: SF.PendingPenalty) =>
          p.ladderTier ||
          (p.mandatory &&
          /^Penalty points · (\d+) points$/.test(p.name) &&
          R.events.some((e: SF.RaceEvent) => e.type === 'assigned' && e.automatic && e.car === i && e.t === p.at && e.name === p.name)
            ? Number(/^Penalty points · (\d+) points$/.exec(p.name)![1])
            : 0);
        const replaceAt = c.pending.findIndex((p: SF.PendingPenalty) => previousTier(p) > 0 && previousTier(p) < effect.from);
        // (2.2.5: a higher tier takes the place of a lower one; it can be served from the moment the first of them was given, so it is only beyond reach when all of them came after the flag)
        const replaced = c.pending.filter((p: SF.PendingPenalty) => previousTier(p) > 0 && previousTier(p) < effect.from),
          since = Math.min(t, ...replaced.map((p: SF.PendingPenalty) => p.since ?? p.at));
        c.pending = c.pending.filter((p: SF.PendingPenalty) => !(previousTier(p) > 0 && previousTier(p) < effect.from));
        c.penaltyPitTiers = c.penaltyPitTiers || [];
        c.penaltyPitTiers.push(effect.from);
        c.pending.splice(replaceAt < 0 ? c.pending.length : replaceAt, 0, {
          name: `Penalty points · ${effect.from} points`,
          kind: 'stopgo',
          seconds: effect.pit,
          extra: 0,
          unserved: 0,
          mandatory: true,
          ladderTier: effect.from,
          at: t,
          ...(since < t ? { since } : {}),
          ...(c.done && replaced.every((p: SF.PendingPenalty) => p.afterFinish) ? { afterFinish: true } : {})
        }); // (afterFinish: given after the car took the flag, so it cannot be served; it does not disqualify, and the review still shows it)
        log('assigned', i, t, { name: `Penalty points · ${effect.from} points`, automatic: true });
      }
      if (P.dq && c.points >= P.dq && !c.dq) {
        c.dq = true;
        c.dqWasDone = c.done;
        c.dqWasRetired = c.retired;
        c.done = true;
        c.retired = true;
        log('disqualified', i, t);
        checkEnd(t);
      } else if (c.dq && (!P.dq || c.points < P.dq) && R.status !== 'finished') {
        // a mistaken point can still be taken back
        c.dq = false;
        c.done = !!c.dqWasDone;
        c.retired = !!c.dqWasRetired;
        log('reinstated', i, t);
      }
      return true;
    };
    R.goodLaps = goodLaps;
  }

  function createRace(cfg: SF.Race['cfg']) {
    const rulePlugin = cfg.rulePlugin ? Rules.snapshot(cfg.rulePlugin) : null;
    if (rulePlugin) cfg = { ...cfg, rulePlugin };
    const skipFirst = !!cfg.skipFirst,
      type = cfg.type,
      minLap = cfg.minLap ?? MIN_LAP,
      maxLap = Number(cfg.maxLap) > 0 ? Number(cfg.maxLap) : 0;
    const P = {
      on: false,
      mode: 'every',
      every: 5,
      seconds: 5,
      steps: [],
      rules: null,
      dq: 0,
      dqUnserved: false,
      types: [],
      ...(cfg.penalty || {})
    };
    const penOf = (c: SF.Car) => penaltyMs(P, c.points) + (c.extraMs || 0); // time penalty: from the points, plus any time the Race Director added
    // What the Race Director corrects in the review (R.adjust): race time (ms), laps and championship points, added to or taken off what the race gave. They are signed amounts, kept apart from the penalties.
    const addOf = (c: SF.Car) => penOf(c) + (c.adjMs || 0) + (rulePlugin ? Rules.timeOf(c) : 0); // Plugin adjustments never rewrite raw laps or director adjustments.
    // (2.4.0 review) the laps that count towards the finish: driven, plus a lap the Race Director gave or took (a missed or doubled crossing), less the
    // the laps a penalty deducts are not in it (the car still drives the distance)
    const finLaps = (c: SF.Car) => c.laps.length + (c.adjLaps || 0);
    const lapsOf = (c: SF.Car) => Math.max(0, c.laps.length + (c.adjLaps || 0) - penaltyEffects(P, c.points).laps - (c.specialLaps || 0)); // scoring laps: driven, review adjustment and penalty deductions; never below zero
    // Sectors (1.66.0, cfg.sectors = { count, names }, from the track): in the review after a race or a heat a car that did not finish gets the sector of the track it was last seen in (car.sector, 1 = the sector that starts at the timing line).
    // Among cars that did not finish and have the same laps (the same distance in a race by distance) the later sector ranks higher; two cars in the same sector are put in order by the Race Director (car.secOrder, valid
    // while the laps and the sector are still the ones it was set for: car.secAt); a car without a sector ranks behind those with one, and with no sector at all the order is how it was: who crossed the line first. Only races (laps, distance, time).
    const SEC =
      (type === 'race' || type === 'timed') && cfg.sectors && Math.floor(Number(cfg.sectors.count)) >= 2
        ? {
            count: Math.min(12, Math.floor(Number(cfg.sectors.count))),
            names: (Array.isArray(cfg.sectors.names) ? cfg.sectors.names : []).map((x: string | number | null) =>
              String(x === null || x === undefined ? '' : x).trim()
            )
          }
        : null;
    // how long a car stands on the sensor before it is in the pits (ms; serves a Drivethrough penalty, starts a Stop-and-Go)
    const PIT_HOLD = Number(cfg.pitHold) >= 0 && cfg.pitHold !== null && cfg.pitHold !== undefined ? Number(cfg.pitHold) : 2000;
    const Y = { target: 0, points: 0, ...(cfg.yellow || {}) }; // the yellow flag target lap time (ms; 0 = none) and the penalty points for a full lap under yellow that is faster
    // Distance Racing (cfg.distance, see distance.js): a race by laps whose lanes drive the laps that make up a distance, so a lane may have to drive more laps than another. Only in a race.
    // DS.lanes[lane] = { length (metres), laps }. The longest time the race may take (DS.max, minutes; 0 = no limit) ends it like the time of a timed race: every car finishes on its next crossing.
    const DS = cfg.distance && type === 'race' && Array.isArray(cfg.distance.lanes) && cfg.distance.lanes.length ? cfg.distance : null;
    // 1.64.0: a timed race (a race, a heat or an Endurance Race limited by a time) whose cars are compared by the distance they drove (cfg.compare = { by: 'distance', lanes: [{ lane, length }] }, see distance.js):
    // the laps times the length of the lane decide the order, and with the same distance the lowest time. It needs the length of every lane: without, the cars are compared by laps. The race itself ends as before (when the time is up).
    const TDS =
      type === 'timed' &&
      cfg.compare &&
      cfg.compare.by === 'distance' &&
      Array.isArray(cfg.compare.lanes) &&
      cfg.compare.lanes.length &&
      cfg.compare.lanes.every((l: { length?: unknown } | null) => Number(l && l.length) > 0)
        ? cfg.compare
        : null;
    const LS = DS || TDS; // the lanes with a length: a Distance Race, or a timed race compared by distance
    const dsLane = (c: SF.Car) => (LS ? LS.lanes[Math.max(0, Math.min(LS.lanes.length - 1, c.lane | 0))] : null);
    const lenOf = (c: SF.Car) => {
      const d = dsLane(c);
      return d ? Number(d.length) || 0 : 0;
    };
    const lapLimit =
      type === 'race'
        ? DS
          ? Math.max(0, ...DS.lanes.map((l: { laps?: unknown }) => Number(l.laps) || 0)) || Number(cfg.laps) || 0
          : Number(cfg.laps) || 0
        : 0;
    const limitOf = (c: SF.Car) => {
      const d = dsLane(c);
      return d && Number(d.laps) > 0 ? Number(d.laps) : lapLimit;
    }; // the laps this car has to drive (0: no limit)
    const timeLimit =
      type === 'timed' || type === 'qualifying'
        ? (Number(cfg.duration) || 0) * 60000
        : DS && Number(DS.max) > 0
          ? Number(DS.max) * 60000
          : 0;
    let startingRules = JSON.parse(
      JSON.stringify({ ...cfg, entries: undefined, rnd: undefined }, (_, v) => (typeof v === 'function' ? undefined : v))
    );
    // what a car holds at the start of a race
    const carState = () => ({
      laps: [],
      bad: [],
      points: 0,
      undoPoints: 0,
      dq: false,
      pending: [],
      served: [],
      extraMs: 0,
      specialLaps: 0,
      penaltyPitTiers: [],
      adjMs: 0,
      adjLaps: 0,
      adjPoints: 0,
      invalid: [],
      removed: [],
      yellowFast: [],
      pitLaps: [],
      servedNow: false,
      last: 0,
      total: 0,
      best: null,
      done: false,
      place: 0,
      retired: false,
      sector: null,
      secOrder: null,
      secAt: '',
      blockAt: null,
      pit: null,
      pits: [],
      lastPit: null,
      outlap: false,
      started: !skipFirst
    });
    const R = {
      // (the race: its state and its methods, added below; typed when the files that use it are)
      cfg,
      rulesSnapshot: () => ({ version: 1, config: JSON.parse(JSON.stringify(startingRules)) }),
      penalty: P,
      type,
      status: 'ready',
      t0: 0,
      pausedAt: 0,
      endAt: 0,
      timeUp: false,
      finished: 0,
      endedBy: '',
      yellow: Y,
      yellowAt: null, // yellowAt: when the yellow flag that is up now went up (a lap that started before that is not a lap under yellow)
      cars: cfg.entries.map((e: SF.RaceEntry) => ({ ...e, ...carState() })),
      events: [], // what happened, in order: { type, car, t } (retired, pitstart, pitend, call, callend...)
      calls: [] // calls from a lane to the Race Director: { id, car, t, open, how }; how a call ended: 'penalty' or 'dismiss'
    } as Partial<SF.Race> as SF.Race; // (the race gets its methods below: the object is a whole Race once createRace returns it)
    let callId = 0,
      callYellow = false; // (2.4.0: the yellow flag that is out was raised by a call)
    const log = (type: string, i: number, t: number, data?: Record<string, unknown> | null): SF.RaceEvent => {
      const event = {
        type,
        car: i,
        t,
        raceMs: Math.max(0, R.elapsed ? R.elapsed(t) : 0),
        lane: R.cars[i]?.lane ?? -1,
        driverName: R.cars[i]?.driverName || '',
        ...data
      };
      R.events.push(event);
      return event;
    };
    R.logEvent = log; // Attached systems use the same frozen driver identity and race clock.

    const end = (t: number, why: string) => {
      // (audit 2026-11) a race stopped after its time was up or after a car finished is judged as a finished one: the DQ for an
      // unserved penalty counts (Stop is the way out when one car never crosses again); a race stopped before that is not judged
      const judged = why !== 'Stopped' || !!R.timeUp || R.finished > 0;
      R.cars.forEach((c: SF.Car, i: number) => {
        if (c.blockAt !== null) {
          pitCheck(i, t);
          serveCheck(i, t);
          closePit(i, t);
        }
      });
      if (P.dqUnserved && judged)
        R.cars.forEach((c: SF.Car, i: number) => {
          if (!c.dq && c.pending.some(p => p.mandatory && !p.afterFinish)) {
            c.dq = true;
            c.dqWasDone = c.done;
            c.dqWasRetired = c.retired;
            c.done = true;
            c.retired = true;
            log('disqualified', i, t, { why: 'unserved' });
          }
        });
      R.status = 'finished';
      R.endAt = t;
      R.endedBy = why;
      R.flag = '';
      R.yellowAt = null;
      R.calls.forEach((c: SF.RaceCall) => {
        c.open = false;
      });
    };
    const checkEnd = (t: number) => {
      if (R.status !== 'running') return;
      if (type === 'race' && cfg.endRule === 'leader' && R.finished > 0) {
        const lead = R.standings()[0]?.car;
        // (audit 2.2.5: the car that leads on scoring laps; a car that took the flag first but lost laps to penalties is not it. 2.4.0 review: and only
        // when no car still racing could pass it with its next crossing, as a car level on scoring laps with a penalised leader could; a race by distance
        // ranks by who drove the distance first, so there it ends at once)
        if (
          lead &&
          lead.done &&
          !(!TDS && !DS && R.cars.some((c: SF.Car) => c !== lead && !c.done && !c.retired && !c.dq && lapsOf(c) >= lapsOf(lead)))
        )
          return end(t, 'The lead car finished');
      }
      const limited = lapLimit || timeLimit;
      if (limited && R.cars.every((c: SF.Car) => c.done) && (type === 'race' || R.timeUp)) end(t, 'Every car finished');
    };

    R.elapsed = (t: number) =>
      R.status === 'running' ? t - R.t0 : R.status === 'paused' ? R.pausedAt - R.t0 : R.status === 'finished' ? R.endAt - R.t0 : 0;
    R.start = (t: number) => {
      R.status = 'running';
      R.t0 = t;
      R.starts = (R.starts || 0) + 1; // (2.4.0 review: how often this race was started; a resume moves t0 but is not a start)
      R.cars.forEach((c: SF.Car) => {
        c.last = t;
      });
    };
    const redInterrupt = (t: number) =>
      R.cars.forEach((c: SF.Car, i: number) => {
        if (!c.done && c.started) {
          c.redInterrupted = true;
          c.resumed = true;
          const ms = Math.min(3600, num(cfg.redFlagSeconds, 0)) * 1000;
          if (ms) c.extraMs += ms;
          log('redlap', i, t, { lap: c.laps.length + 1, ms });
        }
      });
    R.pause = (t: number) => {
      if (R.status === 'running') {
        if (R.flag === 'red') redInterrupt(t);
        R.status = 'paused';
        R.pausedAt = t;
      }
    };
    R.resume = (t: number) => {
      if (R.status !== 'paused') return;
      const d = t - R.pausedAt; // the paused time does not count
      R.t0 += d;
      if (R.yellowAt !== null) R.yellowAt += d;
      R.cars.forEach((c: SF.Car) => {
        if (c.started && !c.done) c.pausedLap = true; // (the lap in progress spans this pause: the lap list says so; its time leaves the pause out)
        c.last += d;
        if (c.blockAt !== null) c.blockAt += d;
        if (c.pit) c.pit.start += d;
        // (2.4.0) a penalty waiting now was given before this crossing can come: after a restore its time is on the clock of the old app session
        (c.pending || []).forEach((p: SF.PendingPenalty) => {
          if (p) p.beforeResume = true;
        });
      });
      R.status = 'running';
      if (R.flag === 'red') {
        R.flag = '';
        log('raceflag', -1, t, { flag: '', by: 'resume' });
      } // resuming also clears a red flag
    };
    // Yellow: only a caution, timing carries on. Red: pauses the race until it is cleared or the race is resumed.
    // Pressing the same flag again clears it.
    R.flag = '';
    R.setFlag = (kind: string, t: number) => {
      if (R.status === 'finished' || R.status === 'ready') return;
      const was = R.flag;
      if (kind === 'red') {
        if (R.flag === 'red') {
          R.flag = '';
          R.resume(t);
        } else {
          R.flag = 'red';
          R.yellowAt = null;
          if (R.status === 'paused') redInterrupt(t);
          else R.pause(t);
        } // (audit 2.2.5: a red flag over a pause still makes the interrupted laps invalid and adds its result time)
      } else if (kind === 'yellow' && R.flag !== 'red') {
        if (R.flag === 'yellow') {
          R.flag = '';
          R.yellowAt = null;
        } else {
          R.flag = 'yellow';
          R.yellowAt = R.status === 'paused' ? R.pausedAt : t; // (2.4.0: raised in a pause it starts when the race does; the resume moves it with the clock)
        }
      }
      if (R.flag !== was) callYellow = false; // (the Race Director set the flag himself: a call no longer takes it in)
      if (R.flag !== was) log('raceflag', -1, t, { flag: R.flag, by: 'director' });
    };
    // A call from the lane of car i (a marshal call button): the yellow flag goes up, unless a flag is already up (a yellow is never switched off by a call), and the call waits for the
    // Race Director. A lane that calls again while its call is still waiting does not make a second call. Returns the call, or null when the race is not running.
    R.call = (i, t) => {
      if (!R.cars[i] || !['running', 'paused'].includes(R.status)) return null;
      if (R.flag === '') {
        R.flag = 'yellow';
        R.yellowAt = R.status === 'paused' ? R.pausedAt : t;
        callYellow = true; // (the yellow of a call: settling the last call can take it in again, see resolveCall)
        log('raceflag', -1, t, { flag: 'yellow', by: 'call' });
      }
      let c = R.calls.find(x => x.open && x.car === i);
      if (!c) {
        c = { id: ++callId, car: i, t, open: true, how: '' };
        R.calls.push(c);
        log('call', i, t, { id: c.id });
      }
      return c;
    };
    // The Race Director decides: how = 'penalty' (one penalty point for that car; only with a penalty system) or 'dismiss'. A call that cannot be settled stays waiting.
    // (2.4.0, Race Control) more decisions: 'lapplus' / 'lapminus' (a lap given or taken, as the Laps pad does), 'red' (the red flag goes out), 'resume'
    // (nothing else); o.note: what happened, in words (kept with the call and in the log); o.resume: when no other call waits and the yellow came from
    // a call, the yellow goes in again (racing resumes). Without o.resume a decision leaves the flag as it is (the Race Director page, as before).
    R.resolveCall = (id, how, t, o: SF.ResolveCallOptions = {}) => {
      const c = R.calls.find(x => x.id === id && x.open);
      if (!c || !['penalty', 'dismiss', 'resume', 'lapplus', 'lapminus', 'red'].includes(how)) return false;
      if (how === 'penalty' && !R.addPoints(c.car, 1, t)) return false;
      if ((how === 'lapplus' || how === 'lapminus') && !R.adjust(c.car, { laps: how === 'lapplus' ? 1 : -1 }, t)) return false;
      c.open = false;
      c.how = how;
      const note = typeof o.note === 'string' ? o.note.trim().slice(0, 120) : '';
      if (note) c.note = note;
      log('callend', c.car, t, { id, how, ...(note ? { note } : {}) });
      if (how === 'red') {
        if (R.flag !== 'red') R.setFlag('red', t);
      } else if (o.resume && R.flag === 'yellow' && callYellow && !R.calls.some(x => x.open)) {
        R.flag = '';
        R.yellowAt = null;
        callYellow = false;
        log('raceflag', -1, t, { flag: '', by: 'call' });
      }
      return true;
    };
    // running time of the current lap for car i
    R.lapElapsed = (i: number, t: number) =>
      R.status === 'running' ? t - R.cars[i].last : R.status === 'paused' ? R.pausedAt - R.cars[i].last : 0;
    R.stop = (t: number) => {
      if (R.status === 'running' || R.status === 'paused') {
        end(R.status === 'paused' ? R.pausedAt : t, 'Stopped');
      }
    }; // (a race stopped while it is paused ends where its clock stands: the pause is not racing time)
    // (2.7.1) Finish practice: a free practice (it has no limit) ends as finished, not stopped; as Stop, a pause is not practice time
    R.finish = (t: number) => {
      if (R.status === 'running' || R.status === 'paused') {
        end(R.status === 'paused' ? R.pausedAt : t, 'Practice finished');
      }
    };
    R.tick = (t: number) => {
      if (R.status === 'running')
        R.cars.forEach((_: SF.Car, i: number) => {
          pitCheck(i, t);
          serveCheck(i, t);
        });
      if (R.status === 'running' && timeLimit && !R.timeUp && t - R.t0 >= timeLimit) R.timeUp = true;
      checkEnd(t);
    };
    // After the time is up, each car finishes on its next crossing, and that lap still counts.
    R.cross = (i: number, t: number, o?: SF.CrossOptions) => {
      if (R.status !== 'running') return false;
      const c = R.cars[i];
      if (!c || c.done) return false;
      if (!c.started || (o && o.startOnly === true)) {
        c.started = true;
        c.last = t;
        return false;
      } // the car starts just behind the line: its first crossing only starts the timing
      const dt = t - c.last,
        lapStart = c.last;
      if (dt < minLap) return false;
      const ruleInput = rulePlugin
        ? Rules.context(c, dt, {
            lap: c.laps.length + 1,
            totalMs: t - R.t0,
            wet: 0,
            yellow: +(R.flag === 'yellow'),
            pit: +!!c.outlap,
            valid: +(!c.outlap && !c.resumed && !c.redInterrupted && !(maxLap > 0 && dt > maxLap))
          })
        : null;
      R.tick(t);
      const pitLap = c.outlap;
      c.outlap = false; // (the lap in which the car stood in the pits)
      const wasResumed = !!c.resumed,
        slow = (maxLap > 0 && dt > maxLap) || wasResumed;
      c.resumed = false; // too slow to be a real lap time: it counts as a lap, but is left out of best laps and averages
      if (pitLap) c.pitLaps.push(c.laps.length);
      const wasRedInterrupted = !!c.redInterrupted;
      if (c.redInterrupted) {
        c.invalid.push(c.laps.length);
        (c.redLaps || (c.redLaps = [])).push(c.laps.length);
        c.redInterrupted = false;
      } else if (wasResumed || c.pausedLap) (c.resumedLaps || (c.resumedLaps = [])).push(c.laps.length); // (the first lap after a pause: the lap list says so)
      c.pausedLap = false;
      c.laps.push(dt);
      c.bad.push(slow);
      c.last = t;
      c.total = t - R.t0;
      if (rulePlugin) {
        const timeMs = ruleInput.valid
          ? Math.round(Math.max(0, Math.min(3600000, Rules.evaluate(rulePlugin.plan.lapTimeMs, ruleInput))))
          : 0;
        (c.pluginLaps || (c.pluginLaps = [])).push({ timeMs });
        if (timeMs) log('pluginrule', i, t, { plugin: rulePlugin.id, lap: c.laps.length, timeMs });
      }
      if (!slow && !wasRedInterrupted && (c.best === null || dt < c.best)) c.best = dt;
      // the yellow flag target: a lap that began after the yellow flag went up, and ended with it still up, must not be faster than the target (a lap that was part green does not count)
      if (Y.target > 0 && R.flag === 'yellow' && R.yellowAt !== null && lapStart >= R.yellowAt && dt < Y.target) {
        const e = log('yellowfast', i, t, { lap: c.laps.length, ms: dt, target: Y.target, points: 0 }); // (logged before the penalty, so it is called out first)
        c.yellowFast.push(c.laps.length - 1);
        if (Y.points > 0 && R.addPoints(i, Y.points, t)) e.points = Y.points;
      }
      if (!c.dq && ((limitOf(c) && finLaps(c) >= limitOf(c)) || (timeLimit && t - R.t0 >= timeLimit))) {
        c.done = true;
        /* (audit 2.2.5: the time of the crossing decides, not whether the timer has already noticed time-up) */ c.place = ++R.finished;
        c.pending.forEach((p: SF.PendingPenalty) => {
          if (!p.beforeResume && (p.since ?? p.at) >= t) p.afterFinish = true; // (one that was there before a resume was given before this crossing, whatever clock it was timed on)
        });
      } // (a penalty stop given on the finishing lap can no longer be served)
      checkEnd(t);
      return true;
    };

    // ---- pit stops ----
    // A car stopping on the sensor breaks the beam: that counts as a normal crossing. Once the sensor has been
    // blocked for the pit hold time, the pit stop starts (it serves a penalty). The stop lasts until the car leaves.
    function pitCheck(i: number, t: number) {
      const c = R.cars[i];
      if (c.blockAt === null || c.pit || t - c.blockAt < PIT_HOLD) return;
      c.pit = { start: c.blockAt + PIT_HOLD };
      log('pitstart', i, c.pit.start);
    }
    function closePit(i: number, t: number) {
      const c = R.cars[i];
      if (c.blockAt === null) return;
      if (c.pit) {
        // (2.4.0) a car lifted off the sensor during a pause: its stop ended when the race stopped, the pause is not pit time
        const end = R.status === 'paused' && Number.isFinite(R.pausedAt) ? Math.max(c.blockAt, Math.min(t, R.pausedAt)) : t;
        c.lastPit = { at: c.blockAt, duration: end - c.blockAt };
        c.pits.push(c.lastPit);
        c.outlap = true;
        log('pitend', i, t, { duration: c.lastPit.duration });
      }
      c.blockAt = null;
      c.pit = null;
    }

    enginePoints({ P, R, checkEnd, log, penOf, serveCheck });
    // the car stops over the sensor. crossed: the crossing was counted when the car arrived (a Trackmate sensor: it is only known later that the car stays), t is that moment, and only the stop is started
    R.block = (i: number, t: number, crossed?: boolean) => {
      if (R.status !== 'running') return false;
      const c = R.cars[i];
      if (!c || c.done || c.blockAt !== null) return false;
      if (!crossed) R.cross(i, t);
      if (c.done) return true;
      c.blockAt = t;
      c.pit = null;
      c.servedNow = false;
      return true;
    };
    // the car leaves; a block shorter than the pit hold time is no pit stop
    R.unblock = (i, t) => {
      const c = R.cars[i];
      if (!c || c.blockAt === null) return false;
      if (R.status === 'running') {
        pitCheck(i, t);
        serveCheck(i, t);
      }
      if (c.pending.length && !c.servedNow && R.status === 'running') {
        // left before the penalty was served
        const p = c.pending[0];
        log('leftearly', i, t, { name: p.name, extra: p.extra });
        if (p.extra) R.addPoints(i, p.extra, t, 'existing-penalty');
      }
      closePit(i, t);
      return true;
    };

    // ---- special penalties (Drivethrough, Stop-and-Go) ----
    // A penalty is served by stopping on the sensor: a Drivethrough once the pit stop starts (the pit hold time), a Stop-and-Go once the car has stood still for its seconds.
    function serveCheck(i: number, t: number) {
      const c = R.cars[i];
      if (c.blockAt === null || !c.pending.length) return;
      const p = c.pending[0],
        need = p.kind === 'drivethrough' ? PIT_HOLD : p.seconds * 1000;
      if (t - c.blockAt < need) return;
      c.pending.shift();
      c.served.push({ ...p, servedAt: t });
      c.servedNow = true;
      log('served', i, t, { name: p.name });
    }
    // A named special penalty can either retain the legacy point-cost pit behaviour or
    // give points plus an immediate time, scoring-lap or mandatory-pit consequence.
    R.assign = (i: number, typeIndex: number, t: number) => {
      const c = R.cars[i],
        ty = P.types[typeIndex];
      const legacy = ty && (ty.legacy === true || ty.effect === undefined);
      if (!P.on || !c || !ty || c.dq || (R.status !== 'running' && R.status !== 'paused') || (legacy && c.points < ty.cost)) return false;
      if (legacy) {
        if (ty.cost) R.addPoints(i, -ty.cost, t);
        c.pending.push({ name: ty.name, kind: ty.kind, seconds: ty.seconds, extra: ty.extra, unserved: ty.unserved, at: t });
      } else {
        if (ty.points) R.addPoints(i, ty.points, t, 'special');
        if (ty.effect === 'time' && ty.amount) c.extraMs = (c.extraMs || 0) + ty.amount * 1000;
        if (ty.effect === 'laps' && ty.amount) c.specialLaps = (c.specialLaps || 0) + Math.round(ty.amount);
        if (ty.effect === 'pit' && ty.amount)
          c.pending.push({
            name: ty.name,
            kind: 'stopgo',
            seconds: ty.amount,
            extra: 0,
            unserved: 0,
            mandatory: true,
            at: t,
            ...(c.done ? { afterFinish: true } : {})
          });
      }
      log('assigned', i, t, { name: ty.name, points: legacy ? 0 : ty.points, effect: ty.effect, amount: ty.amount });
      return true;
    };

    // (2.5.2) Retire car: the Race Director takes a car that is out (broken, crashed, its driver gone) out of the race. It keeps its laps, is listed as
    // DNF and the race no longer waits for it. Undo, while the race runs, puts it back: its next crossing starts the timing again.
    R.retire = (i: number, t: number) => {
      const c = R.cars[i];
      if (!c || !['running', 'paused'].includes(R.status) || c.done || c.dq || c.retired) return false;
      c.done = true;
      c.retired = true;
      c.retiredBy = 'director';
      c.retiredAt = t;
      log('retired', i, t, { why: 'director', laps: lapsOf(c) });
      checkEnd(t);
      return true;
    };
    R.unretire = (i: number, t: number) => {
      const c = R.cars[i];
      if (!c || !['running', 'paused'].includes(R.status) || c.retiredBy !== 'director' || c.dq) return false;
      c.done = false;
      c.retired = false;
      c.retiredBy = '';
      c.retiredAt = null;
      c.started = false;
      log('reinstated', i, t, { by: 'retire' });
      return true;
    };
    // (2.5.2) the check of the results: a DNF given by the Race Director taken back (the car is classified by its laps), or given again
    R.setDnf = (i: number, on: boolean) => {
      const c = R.cars[i];
      if (!c || R.status !== 'finished' || c.dq) return false;
      if (on) {
        // (review: only the DNF the Race Director gave and took back can be given again here; a DNF of a car that raced on is not made in the check)
        if (c.retired || !c.dnfUndone) return false;
        c.retired = true;
        c.retiredBy = 'director';
        c.retiredAt = c.dnfUndone;
        c.dnfUndone = null;
        c.done = true;
        return true;
      }
      if (c.retiredBy !== 'director') return false;
      c.dnfUndone = c.retiredAt || true;
      c.retired = false;
      c.retiredBy = '';
      c.retiredAt = null;
      return true;
    };

    // ---- the end-of-race review: the Race Director corrects the result before it is saved ----
    const rebest = (c: SF.Car) => {
      const g = goodLaps(c);
      c.best = g.length ? Math.min(...g) : null;
    };
    R.nullify = (i: number) => {
      const c = R.cars[i];
      if (!c || !c.points) return false;
      const was = c.points;
      c.points = 0;
      c.undoPoints = was;
      log('penalty', i, R.endAt, { delta: -was, points: 0, ms: 0 });
      return true;
    };
    R.restorePoints = (i: number) => {
      const c = R.cars[i];
      if (!c || !c.undoPoints) return false;
      c.points = c.undoPoints;
      c.undoPoints = 0;
      log('penalty', i, R.endAt, { delta: c.points, points: c.points, ms: penaltyMs(P, c.points) });
      return true;
    };
    R.forgive = (i: number, k: number) => {
      const c = R.cars[i];
      if (!c || !c.pending[k]) return false;
      const [p] = c.pending.splice(k, 1);
      log('forgiven', i, R.endAt, { name: p.name });
      return true;
    };
    // The adjustment of one car: how much race time (ms), how many laps and how many championship points are added (a positive number) or taken off (a negative one). It stacks with what was adjusted before.
    // The time cannot go below zero and the laps cannot go below none (a lap that was never driven has no lap time, so only the count changes). Returns true when something changed.
    R.adjust = (i: number, a: SF.RaceAdjustment, t) => {
      const c = R.cars[i];
      if (!c || !a) return false;
      const num = (v: unknown) => {
        const x = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
        return typeof x === 'number' && Number.isFinite(x) ? x : 0;
      }; // (a number, or a text with one in it: it comes from a field; nothing else is an amount)
      const ms = Math.round(num(a.ms)),
        laps = Math.round(num(a.laps)),
        pts = num(a.points);
      const was = [c.adjMs || 0, c.adjLaps || 0, c.adjPoints || 0];
      c.adjMs = Math.max(was[0] + ms, -(c.total + penOf(c)));
      c.adjLaps = Math.max(was[1] + laps, -c.laps.length);
      c.adjPoints = Math.round((was[2] + pts) * 100) / 100;
      const now = [c.adjMs, c.adjLaps, c.adjPoints];
      if (now.every((v, k) => v === was[k])) return false;
      log('adjusted', i, Number.isFinite(t) ? t : R.endAt, { ms: now[0] - was[0], laps: now[1] - was[1], points: now[2] - was[2] }); // (2.4.0: during the race at the moment it was given; in the review at the end)
      // (2.4.0 review) a lap given during the race that completes the distance finishes the car now (it would otherwise drive one lap too many)
      if (R.status === 'running' && Number.isFinite(t) && !c.done && !c.dq && !c.retired && limitOf(c) && finLaps(c) >= limitOf(c)) {
        c.done = true;
        c.place = ++R.finished;
        c.pending.forEach((p: SF.PendingPenalty) => {
          if (!p.beforeResume && (p.since ?? p.at) >= t) p.afterFinish = true;
        });
        checkEnd(t);
      }
      return true;
    };
    R.adjustReset = (i: number) => {
      const c = R.cars[i];
      if (!c || !(c.adjMs || c.adjLaps || c.adjPoints)) return false;
      c.adjMs = 0;
      c.adjLaps = 0;
      c.adjPoints = 0;
      log('adjusted', i, R.endAt, { reset: true });
      return true;
    };
    R.lapsOf = lapsOf;
    R.adjOf = (c: SF.Car) => ({ ms: c.adjMs || 0, laps: c.adjLaps || 0, points: c.adjPoints || 0 });
    // The race time of a car: the time of its last crossing, plus time penalties and the adjustment of the review (what the standings call the effective time).
    R.timeOf = (c: SF.Car) => c.total + addOf(c);
    R.pluginTimeOf = (c: SF.Car) => (rulePlugin ? Rules.timeOf(c) : 0);
    R.pluginPointsOf = (c: SF.Car, pos: number) => (Rules ? Rules.points(rulePlugin, c, pos) : 0);
    // The time a car has been racing (the Total Time widget, 1.63.0). Before the car has finished it is the race clock, so it counts up; once the car is done it is the time of its last crossing
    // (a car that is out keeps the time of its last lap), and a car that is still racing when the race is stopped has the time the race lasted. t: the moment to read it at.
    // penalties: plus the time penalties and the corrections of the review (the time the results count); without them it is the time on the clock.
    R.spentOf = (c: SF.Car, t: number, penalties: boolean) => (c.done ? c.total : R.elapsed(t)) + (penalties ? addOf(c) : 0);
    R.compare = TDS;
    R.distOf = (c: SF.Car) => (TDS ? prog(c) : null); // (1.64.0: the settings of a timed race that is compared by distance, or null; the metres a car has driven in it, laps times the length of its lane)
    R.lapLimit = lapLimit;
    R.limitOf = limitOf;
    R.distance = DS; // (limitOf: the laps this car has to drive; distance: the settings of a Distance Race, or null)
    // Did the car finish a race by laps? It drove all the laps, and was not retired or disqualified.
    R.finishedLaps = (c: SF.Car) => limitOf(c) > 0 && c.done && !c.retired && !c.dq && finLaps(c) >= limitOf(c);
    // The time the car would have needed for all the laps: what it has, plus the laps it still had to drive at its own average lap (the laps that count for averages).
    // Null when it has no lap to average, or when it was retired or disqualified (such a car has no finish time to guess).
    R.estimateOf = (c: SF.Car) => {
      if (!(limitOf(c) > 0) || c.retired || c.dq) return null;
      if (R.finishedLaps(c)) return R.timeOf(c);
      const g = goodLaps(c);
      if (!g.length) return null;
      return R.timeOf(c) + Math.max(0, limitOf(c) - finLaps(c)) * (g.reduce((a: number, b: number) => a + b, 0) / g.length);
    };
    R.addTime = (i: number, ms: number) => {
      const c = R.cars[i];
      if (!c || !(ms > 0)) return false;
      c.extraMs = (c.extraMs || 0) + ms;
      log('timeadded', i, R.endAt, { ms });
      return true;
    };
    R.setDq = (i: number, on: boolean) => {
      const c = R.cars[i];
      if (!c || c.dq === !!on) return false;
      if (on) {
        c.dq = true;
        c.dqWasDone = c.done;
        c.dqWasRetired = c.retired;
        c.done = true;
        c.retired = true;
        log('disqualified', i, R.endAt);
      } else {
        c.dq = false;
        c.done = !!c.dqWasDone;
        c.retired = !!c.dqWasRetired;
        log('reinstated', i, R.endAt);
      }
      return true;
    };
    R.setInvalid = (i: number, n: number, on: boolean) => {
      const c = R.cars[i];
      if (!c || !(n >= 0 && n < c.laps.length)) return false;
      if (!on && (c.redLaps || []).includes(n)) return false;
      const has = c.invalid.includes(n);
      if (!!on === has) return false;
      c.invalid = on ? [...c.invalid, n].sort((a, b) => a - b) : c.invalid.filter((x: number) => x !== n);
      rebest(c);
      return true;
    };
    // recalc: the lap also leaves the race (one lap fewer, less time); otherwise it only leaves the records
    R.removeLap = (i: number, n: number, recalc: boolean) => {
      const c = R.cars[i];
      if (!c || !(n >= 0 && n < c.laps.length)) return false;
      if (!recalc) {
        if (!c.removed.includes(n)) c.removed = [...c.removed, n].sort((a, b) => a - b);
        return true;
      }
      const gone = c.laps[n];
      c.laps.splice(n, 1);
      if (c.sectors && n < c.sectors.length) c.sectors.splice(n, 1); // (2026-12: its sector times go with it, sectors.ts)
      c.bad.splice(n, 1);
      if (c.pluginLaps) c.pluginLaps.splice(n, 1);
      const shift = (list: number[]) => list.filter((x: number) => x !== n).map((x: number) => (x > n ? x - 1 : x));
      c.invalid = shift(c.invalid);
      c.removed = shift(c.removed);
      c.yellowFast = shift(c.yellowFast || []);
      c.pitLaps = shift(c.pitLaps || []);
      if (c.redLaps) c.redLaps = shift(c.redLaps);
      if (c.resumedLaps) c.resumedLaps = shift(c.resumedLaps);
      c.total = Math.max(0, c.total - gone);
      rebest(c);
      return true; // (every crossing after it comes that much sooner; the time before the first crossing, when the first lap is skipped, stays in the total)
    };

    // (2.4.0) a lap taken out of the records only goes back in (the review after the race: Back in the records)
    R.restoreLap = (i: number, n: number) => {
      const c = R.cars[i];
      if (!c || !c.removed.includes(n)) return false;
      c.removed = c.removed.filter((x: number) => x !== n);
      return true;
    };
    // the time of the pit stop in progress (or the last one): { live, ms } or null
    R.pitTime = (i: number, t: number) => {
      const c = R.cars[i];
      if (c.blockAt !== null && c.pit)
        return { live: true, ms: (R.status === 'paused' ? R.pausedAt : R.status === 'finished' ? R.endAt : t) - c.blockAt };
      return c.lastPit ? { live: false, ms: c.lastPit.duration } : null;
    };

    // (2.4.0 review, speed) the sum of the first n laps without copying the list (the same result as slice(0, n) and reduce; standings 5.5x faster in long races)
    const cum = (car: SF.Car, n: number) => {
      const L = car.laps,
        i = n === undefined ? L.length : Math.trunc(Number(n)) || 0,
        end = i < 0 ? Math.max(0, L.length + i) : Math.min(i, L.length);
      let s = 0;
      for (let k = 0; k < end; k++) s += L[k];
      return s;
    };
    // The race clock at the first crossing of the line, when the first lap is skipped (0 otherwise): a car that crossed 3 seconds later is 3 seconds behind with equal laps. The order is by the clock at the last crossing, so the gaps are too.
    const startOf = (c: SF.Car) => (Number.isFinite(c.total) && c.laps.length ? Math.max(0, c.total - cum(c, c.laps.length)) : 0);
    // The moment (on the race clock) at which a car set its best lap: the end of the first lap that is as fast as the best one and counts. Two cars with the same best lap:
    // the one that set it first ranks higher, as with the track records (the first to set a time keeps it).
    const bestAt = (c: SF.Car) => {
      const n = c.laps.findIndex((t: number, k: number) => t === c.best && !(c.bad || [])[k] && !(c.invalid || []).includes(k));
      return n < 0 ? Infinity : c.total - c.laps.slice(n + 1).reduce((a: number, b: number) => a + b, 0);
    };
    // ---- A race that was interrupted (a crash, a power cut): keep it, and carry on later (1.9.0) ----
    // snapshot(t): everything that changes during a race, as plain data (t: the race page's clock now). restore(snap): puts it back into an engine made with the same settings. The race comes back
    // paused, with its clock standing where it was at t; resume() then shifts every time by the time that went by, as after any pause. A lap that was being driven is not counted for records: its time
    // includes the time that was lost.
    const STATE = ['status', 't0', 'pausedAt', 'endAt', 'timeUp', 'finished', 'endedBy', 'yellowAt', 'flag', 'resumes'];
    R.resumes = 0; // how many times this race was continued after an interruption
    // (a car is kept as what differs from its entry: the names, the pictures and the roster of the entry are made again from the entry, so a snapshot stays small)
    // 1.60.4: a field is the entry's own when it is the very same value (a picture is the same text as the entry's: it is not turned into text, twice, to see that). Only values that are not the same are compared as text, as before.
    const sameField = (a: unknown, b: unknown) =>
      a === b || (typeof a === 'string' && typeof b === 'string' ? false : JSON.stringify(a) === JSON.stringify(b));
    R.snapshot = (t: number) => {
      const cars = R.cars.map((c: SF.Car, i: number) => {
        const e = cfg.entries[i] || {},
          d = {};
        Object.keys(c).forEach(k => {
          if (!(k in e) || !sameField(c[k], e[k])) (d as Record<string, unknown>)[k] = c[k];
        });
        return d;
      });
      const snap: Record<string, unknown> = {
        v: 1,
        at: t,
        callId,
        cars,
        events: R.events,
        calls: R.calls,
        rulesSnapshot: R.rulesSnapshot()
      };
      STATE.forEach(k => {
        snap[k] = R[k];
      });
      return JSON.parse(JSON.stringify(snap));
    };
    R.restore = (snap: any) => {
      // any: parsed snapshot, checked below
      if (
        !snap ||
        snap.v !== 1 ||
        !Array.isArray(snap.cars) ||
        snap.cars.length !== R.cars.length ||
        !['running', 'paused', 'finished'].includes(snap.status)
      )
        return false;
      const x = JSON.parse(JSON.stringify(snap));
      if (JSON.stringify(x.rulesSnapshot?.config?.rulePlugin || null) !== JSON.stringify(rulePlugin)) return false;
      if (
        rulePlugin &&
        x.cars.some(
          (c: SF.Car) =>
            !Array.isArray(c.laps) ||
            !Array.isArray(c.pluginLaps || []) ||
            (c.pluginLaps || []).length !== c.laps.length ||
            (c.pluginLaps || []).some(
              (v: any) =>
                // any: parsed snapshot, checked below
                !v || !Number.isInteger(v.timeMs) || v.timeMs < 0 || v.timeMs > 3600000
            )
        )
      )
        return false;
      if (x.rulesSnapshot?.version === 1 && x.rulesSnapshot.config && typeof x.rulesSnapshot.config === 'object')
        startingRules = x.rulesSnapshot.config;
      STATE.forEach(k => {
        if (x[k] !== undefined) R[k] = x[k];
      });
      R.cars.length = 0;
      R.cars.push(...x.cars.map((d: SF.Car, i: number) => ({ ...(cfg.entries[i] || {}), ...d })));
      R.events.length = 0;
      R.events.push(...(x.events || []));
      R.calls.length = 0;
      R.calls.push(...(x.calls || []));
      callId = Number(x.callId) || 0;
      R.resumes = (Number(x.resumes) || 0) + 1;
      if (R.status === 'running') {
        R.status = 'paused';
        R.pausedAt = Number.isFinite(x.at) ? x.at : R.pausedAt;
      } // (it was racing: it waits, with the clock where it was)
      if (R.status !== 'finished')
        R.cars.forEach((c: SF.Car) => {
          c.resumed = true;
        });
      return true;
    };
    // Distance Racing: the lanes differ in length, so the laps of two cars do not say who is ahead. A car that has driven its distance ranks first (the first to finish first); the others rank by the
    // distance they have driven (the laps times the length of their lane). A gap is the time between the two cars at the same distance, worked out between the crossings of the line.
    const reached = (c: SF.Car) => limitOf(c) > 0 && lapsOf(c) >= limitOf(c) && !c.dq;
    const prog = (c: SF.Car) => Math.round(lapsOf(c) * lenOf(c) * 1e6) / 1e6; // (rounded to a millionth of a metre: 5 laps of 8.2 m and 4 laps of 10.25 m are the same distance)
    const timeAt = (x: SF.Car, d: number) => {
      // the time (ms) at which car x had driven distance d, from the laps it has; null when it has not driven that far
      const L = lenOf(x);
      if (!(L > 0) || !(d >= 0)) return null;
      const full = Math.floor(d / L + 1e-9);
      if (full > x.laps.length) return null;
      if (full === x.laps.length || d / L - full < 1e-9) return cum(x, full);
      return cum(x, full) + (d / L - full) * x.laps[full];
    };
    const distGap = (c: SF.Car, ref: SF.Car) => {
      // how long after ref car c was at the same distance (null: ref has not driven that far)
      const n = c.laps.length,
        mine = cum(c, n) + startOf(c) + addOf(c);
      const theirs =
        reached(c) && reached(ref) ? cum(ref, ref.laps.length) : timeAt(ref, Math.min(n * lenOf(c), ref.laps.length * lenOf(ref)));
      return theirs === null ? null : Math.max(0, mine - (theirs + startOf(ref) + addOf(ref)));
    };
    R.distanceGapTo = (car: SF.Car, reference: SF.Car) => (LS && car.laps.length ? distGap(car, reference) : null);
    // ---- Sectors (1.66.0) ----
    // The places a group of cars (all that did not finish, are still in the race and have the same laps, or the same distance) take stay the same; the cars in them are put in order of the sector they were last seen in
    // (the later sector first), then the order the Race Director gave, then how they were (who crossed the line first). A total order, so the sort of the standings stays right.
    R.sectors = SEC;
    const secLive = (c: SF.Car) => !c.done && !c.retired && !c.dq; // a car that did not finish and is still in the race
    const secGroupKey = (c: SF.Car) => (LS ? prog(c) : lapsOf(c)) + ':' + (c.sector || 0);
    const secValid = (c: SF.Car) => Number.isFinite(c.secOrder) && c.secAt === secGroupKey(c);
    const secRefine = (order: number[]) => {
      const same = (a: SF.Car, b: SF.Car) => (LS ? prog(a) === prog(b) : lapsOf(a) === lapsOf(b));
      let i = 0;
      while (i < order.length) {
        let j = i;
        while (j + 1 < order.length && same(R.cars[order[j + 1]], R.cars[order[i]])) j++;
        const slots = [],
          list: number[] = [];
        for (let k = i; k <= j; k++)
          if (secLive(R.cars[order[k]])) {
            slots.push(k);
            list.push(order[k]);
          }
        if (list.length > 1) {
          const at = new Map(list.map((x, n) => [x, n]));
          list.sort((x, y) => {
            const a = R.cars[x],
              b = R.cars[y];
            return (
              (b.sector || 0) - (a.sector || 0) ||
              (secValid(a) ? a.secOrder! : 1e9) - (secValid(b) ? b.secOrder! : 1e9) ||
              at.get(x)! - at.get(y)!
            );
          });
          slots.forEach((k, n) => {
            order[k] = list[n];
          });
        }
        i = j + 1;
      }
    };
    R.sectorName = (n: number) => (SEC && n >= 1 && n <= SEC.count ? SEC.names[n - 1] || '' : '');
    // the sector a car was last seen in (a whole number from 1, or null for none): only in the review of a race, and only for a car that did not finish
    R.setSector = (i: number, n?: string | number | null) => {
      const c = R.cars[i];
      if (!SEC || !c || R.status !== 'finished' || !secLive(c)) return false;
      const v = n === null || n === undefined || n === '' || Number(n) === 0 ? null : Math.floor(Number(n));
      if (v !== null && !(v >= 1 && v <= SEC.count)) return false;
      if ((c.sector || null) === v) return false;
      c.sector = v;
      c.secOrder = null;
      c.secAt = '';
      return true;
    };
    // the cars that are in the same sector with the same laps as this car, in the order of the standings (the Race Director can put one ahead of the other); [] for a car with no sector
    R.sectorGroup = (i: number) => {
      const c = R.cars[i];
      if (!SEC || !c || !c.sector || !secLive(c)) return [];
      return R.standings()
        .map(x => x.index)
        .filter((k: number) => {
          const o = R.cars[k];
          return secLive(o) && secGroupKey(o) === secGroupKey(c);
        });
    };
    // dir -1: one place up in its group, 1: one place down
    R.moveSector = (i: number, dir: number) => {
      const g = R.sectorGroup(i),
        p = g.indexOf(i),
        q = p + dir;
      if (R.status !== 'finished' || (dir !== -1 && dir !== 1) || p < 0 || q < 0 || q >= g.length) return false;
      [g[p], g[q]] = [g[q], g[p]];
      g.forEach((k: number, n: number) => {
        const o = R.cars[k];
        o.secOrder = n + 1;
        o.secAt = secGroupKey(o);
      });
      return true;
    };
    R.standings = () => {
      const byBest = (a: SF.Car, b: SF.Car) =>
        (a.best ?? 1e12) - (b.best ?? 1e12) || (a.best !== null && b.best !== null ? bestAt(a) - bestAt(b) : 0);
      const eff = (c: SF.Car) => c.total + addOf(c); // total time including time penalties and the adjustment
      const byLaps = (a: SF.Car, b: SF.Car) => lapsOf(b) - lapsOf(a) || eff(a) - eff(b);
      const order = R.cars
        .map((_: SF.Car, i: number) => i)
        .sort((x: number, y: number) => {
          const a = R.cars[x],
            b = R.cars[y];
          if (a.retired !== b.retired) return a.retired ? 1 : -1; // retired cars rank behind the rest
          if (!!a.dq !== !!b.dq) return a.dq ? 1 : -1; // (2.4.0: a disqualified car ranks behind a car that only retired, so it takes no heat points from it)
          if (LS) {
            const ra = reached(a),
              rb = reached(b);
            if (ra !== rb) return ra ? -1 : 1;
            if (ra) return eff(a) - eff(b) || a.place - b.place || x - y;
            return prog(b) - prog(a) || eff(a) - eff(b) || x - y;
          }
          if (type === 'race' && (a.adjLaps || b.adjLaps) && lapsOf(a) !== lapsOf(b)) return lapsOf(b) - lapsOf(a); // (laps added or taken off in the review count before who finished first)
          if (type === 'race' && a.done !== b.done) return lapsOf(b) - lapsOf(a) || (a.done ? -1 : 1); // (audit 2.2.5: a car that took the flag first but lost laps to penalties ranks behind a car with more scoring laps, whatever the end rule)
          if (type === 'race' && a.done && b.done) return lapsOf(b) - lapsOf(a) || eff(a) - eff(b) || a.place - b.place; // (a car that lost a lap in the review, or that retired early, ranks behind the cars that drove more laps: the time only decides between equal laps)
          return (type === 'practice' || type === 'qualifying' ? byBest(a, b) : byLaps(a, b)) || x - y;
        });
      if (SEC && R.cars.some((c: SF.Car) => c.sector)) secRefine(order); // (1.66.0: the cars that did not finish, with the same laps, by the sector they were last seen in; nothing changes until a sector is given)
      const lead = R.cars[order[0]];
      return order.map((i: number, p: number) => {
        const c = R.cars[i];
        let gap = '';
        if (c.dq) gap = 'DQ';
        else if (c.retired) gap = 'Out';
        else if (p > 0) {
          if (type === 'practice' || type === 'qualifying') gap = c.best === null ? '' : '+' + fmtTime(c.best - lead.best!);
          // always a time: how long after the leader this car reached the lap it has completed (a lapped car is compared at its own lap count)
          else if (LS) {
            const g = c.laps.length ? distGap(c, lead) : null;
            if (g !== null) gap = '+' + fmtTime(g);
          } else if (c.laps.length)
            gap =
              '+' +
              fmtTime(
                Math.max(0, cum(c, c.laps.length) + startOf(c) + addOf(c) - cum(lead, sameLap(c, lead)) - startOf(lead) - addOf(lead))
              );
        }
        return { pos: p + 1, index: i, car: c, gap };
      });
    };
    // Numbers for the spoken calls (see announcer.js): for every car, by its index, the gap to the leader and to the car in front in milliseconds
    // (null when there is none, or the car is out), and how many full laps the car is behind the leader. Practice and qualifying compare best laps.
    // the raw lap of car L at which it had as many scoring laps as car c has now (audit 2.2.5: penalty or review laps shift the two counts; without them this is c's own lap count)
    const sameLap = (c: SF.Car, L: SF.Car) => Math.max(0, Math.min(L.laps.length, lapsOf(c) + L.laps.length - lapsOf(L)));
    R.gapInfo = () => {
      const st = R.standings(),
        byBest = type === 'practice' || type === 'qualifying',
        out = new Array(R.cars.length).fill(null);
      // (2.4.0) the running sums of every car's laps, made once for this call: the gaps of a lapped field no longer add up all laps again for every lap down
      const sums = new Map(),
        sumsOf = (c: SF.Car) => {
          let p = sums.get(c);
          if (!p) {
            p = new Array(c.laps.length + 1);
            p[0] = 0;
            for (let k = 0; k < c.laps.length; k++) p[k + 1] = p[k] + c.laps[k];
            sums.set(c, p);
          }
          return p;
        },
        sumTo = (c: SF.Car, k: number) => {
          const n = c.laps.length,
            m = k < 0 ? Math.max(0, n + k) : Math.min(n, k); // (as laps.slice(0, k))
          return sumsOf(c)[m];
        },
        start = (c: SF.Car) => (Number.isFinite(c.total) && c.laps.length ? Math.max(0, c.total - sumTo(c, c.laps.length)) : 0);
      const val = (c: SF.Car, k: number) => sumTo(c, k) + start(c) + addOf(c);
      st.forEach((row, p: number) => {
        const c = row.car;
        if (c.dq || c.retired) return;
        let lead = null,
          ahead = null,
          down = 0;
        if (p > 0) {
          const L = st[0].car,
            A = st[p - 1].car;
          if (byBest) {
            if (c.best !== null && L.best !== null) lead = Math.max(0, c.best - L.best);
            if (c.best !== null && A.best !== null) ahead = Math.max(0, c.best - A.best);
          } else if (LS) {
            if (c.laps.length) {
              lead = distGap(c, L);
              ahead = distGap(c, A);
              down = lenOf(L) > 0 ? Math.max(0, Math.floor((prog(L) - prog(c)) / lenOf(L) + 1e-9)) : 0;
            }
          } else if (c.laps.length) {
            const n = c.laps.length,
              mine = val(c, n),
              k = sameLap(c, L);
            lead = Math.max(0, mine - val(L, k));
            ahead = Math.max(0, mine - val(A, sameLap(c, A)));
            while (L.laps.length >= k + down + 1 && val(L, k + down + 1) <= mine) down++;
          }
        }
        out[row.index] = { pos: p + 1, lead, ahead, down };
      });
      return out;
    };
    if (MC) MC.attach(R, cfg);
    return R;
  }

  const api = { ...Basics, ...Heats, createRace };
  delete api.num; // (internal)
  root.RaceEngine = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceEngine: typeof RaceEngineLib;
