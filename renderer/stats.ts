// The extra figures of Results and Records (average and median lap, consistency, speed, distance, pit stops, penalty points) and the columns the tables can show.
// Pure: it only works out numbers and text, so it can be tested without a screen. The screen (database.js) and the PDF (report.js) both use it.
//
// What the figures mean:
//  - A lap counts for the lap figures (average, median, consistency, speed) when it is a valid lap: not invalid, not too slow, not driven after the time was up,
//    and not the lap in which the car stood in the pits (that lap holds the pit stop, so it would spoil the average).
//  - Consistency is how much the valid laps vary: the standard deviation of their times. Lower is steadier.
//  - Distance is what the car drove: every lap that counts (also a pit lap) times the length of the lane it drove in.
//  - Average speed is that distance on the valid laps divided by their time. The scale speed is the same speed at full size (times the scale of the car, or else of the track).
//  - A lap saved without its lane (older sessions) is measured on the track length.
const StatsLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): the other modules are read from it and Stats is set on it
  const E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine;
  const Sp = typeof module !== 'undefined' ? require!('./speed.js') : root.Speed;

  // ---- the columns ----
  // key, label, and whether it is shown until the person turns it off (on). Sessions: the table of a finished race, practice, qualifying or heat race.
  const SESSION_COLUMNS = [
    { key: 'pos', label: 'Pos', on: true },
    { key: 'driver', label: 'Driver', on: true },
    { key: 'team', label: 'Team', on: true, note: 'only when the race had teams' },
    { key: 'car', label: 'Car', on: true },
    { key: 'laps', label: 'Laps', on: true },
    { key: 'points', label: 'Points', on: true, note: 'only in a race that is decided on points' },
    { key: 'result', label: 'Result', on: true, note: 'only in a heat race with its own scoring' },
    { key: 'final', label: 'Final', on: true, note: 'only in a heat race with finals' },
    { key: 'best', label: 'Best lap', on: true },
    { key: 'total', label: 'Total time', on: true, note: 'not in a heat race' },
    { key: 'avg', label: 'Average lap', on: true },
    { key: 'median', label: 'Median lap', on: false },
    { key: 'spread', label: 'Consistency', on: true },
    { key: 'speed', label: 'Average speed', on: true },
    { key: 'scalespeed', label: 'Average scale speed', on: false },
    { key: 'distance', label: 'Distance', on: false },
    { key: 'pits', label: 'Pit stops', on: true, note: 'only when the race had pit stops' },
    { key: 'pittime', label: 'Pit time', on: true, note: 'only when the race had pit stops' },
    { key: 'penalty', label: 'Penalty points', on: true, note: 'only with a penalty system' }
  ];
  // The track records and personal bests
  const RECORD_COLUMNS = [
    { key: 'track', label: 'Track', on: true },
    { key: 'driver', label: 'Driver', on: true },
    { key: 'time', label: 'Lap time', on: true },
    { key: 'car', label: 'Car', on: true },
    { key: 'speed', label: 'Average speed', on: true },
    { key: 'scalespeed', label: 'Average scale speed', on: false },
    { key: 'session', label: 'Session', on: true },
    { key: 'lane', label: 'Lane', on: false },
    { key: 'lapno', label: 'Lap number', on: false },
    { key: 'date', label: 'Set on', on: true }
  ];
  // the columns that are worked out from the laps and the saved figures (the rest the screen already had)
  const FIGURE_KEYS = ['avg', 'median', 'spread', 'speed', 'scalespeed', 'distance', 'pits', 'pittime', 'penalty'];

  // A session that was raced in heats: a heat-based race
  const heated = (session: { sessionType?: string; heatResults?: unknown } | null | undefined) =>
    !!session && session.sessionType === 'heats';

  // ---- the winner ----
  // Who gets the trophy: the first of a race, a timed race or a heat race (practice and qualifying have fastest laps, not winners; a car that was disqualified or out is not a winner).
  const WINNER_TYPES: (string | undefined)[] = ['race', 'timed', 'heats'];
  const isWinner = (session: { sessionType?: string } | null | undefined, row: SF.Standing | null | undefined) =>
    !!session &&
    !!row &&
    WINNER_TYPES.includes(session.sessionType) &&
    Number(row.pos) === 1 &&
    !row.dq &&
    !row.retired &&
    Number(row.laps) > 0;
  // the first of a heat (or final) in the summary of the heats: those rows have no dq or retired
  const isHeatWinner = (session: { sessionType?: string; heatResults?: unknown } | null | undefined, row: SF.Standing | null | undefined) =>
    !!session && !!row && heated(session) && Number(row.pos) === 1 && Number(row.laps) > 0;

  // ---- the time of a heat (a result by total race time) ----
  // The text for the line of a heat in the summary of the heats: ", 1:02.345" for a car that finished, ", 1:03.100 estimated, not finished" for a car that did not (when the setup estimates), ", not finished" otherwise.
  // Only for a session that was counted by time (resultBy 'time'); a result row of a heat has fin (did it finish), tm (the time) and est (the time is an estimate).
  const heatTimeText = (session: SF.Session | null | undefined, row: SF.Standing | null | undefined) => {
    if (!session || session.resultBy !== 'time' || !row || row.fin === undefined) return '';
    if (row.fin) return row.tm === null || row.tm === undefined ? '' : ', ' + E.fmtTime(row.tm);
    return row.est && row.tm !== null && row.tm !== undefined ? `, ${E.fmtTime(row.tm)} estimated, not finished` : ', not finished';
  };

  // ---- what the Race Director adjusted ----
  // In the review of a race the Race Director can add or take off race time, laps and championship points of a driver. A result row (or a car of the engine) has them as adjMs, adjLaps and adjPoints.
  // The text for it: "−1 lap, +5 s, +3 pts" (laps, then time, then points; what is zero is left out; nothing adjusted gives '').
  // why a car is out of the results, as it is shown after its name: disqualified, or retired; '' for a car that is not out
  const outText = (x: SF.Standing | null | undefined) => (!x ? '' : x.dq ? 'disqualified' : x.retired ? 'retired' : '');
  // 1.66.0: the sector a car that did not finish was last seen in (the Race Director gave it in the review): "sector 3", or "sector 3 (Hairpin)" when the sector has a name; '' for a car that has none
  const sectorText = (x: SF.Standing | null | undefined) =>
    x && Number(x.sector) >= 1 ? `sector ${x.sector}${x.sectorName ? ` (${x.sectorName})` : ''}` : '';
  const adjustedText = (x: { adjLaps?: number; adjMs?: number; adjPoints?: number } | null | undefined) => {
    if (!x) return '';
    const part = (v: number | undefined, one: string, many: string, show?: (a: number) => number) => {
      const n = Number(v) || 0;
      if (!n) return '';
      const a = Math.abs(n);
      return (n < 0 ? '\u2212' : '+') + (show ? show(a) : a) + ' ' + (a === 1 ? one : many);
    };
    return [
      part(x.adjLaps, 'lap', 'laps'),
      part(x.adjMs, 's', 's', (ms: number) => Number((ms / 1000).toFixed(3))),
      part(x.adjPoints, 'pt', 'pts')
    ]
      .filter(Boolean)
      .join(', ');
  };

  // ---- the figures ----
  const clean = (l: SF.LapFields) => !(l.invalid || l.tooSlow || l.late);
  const sum = (a: number[]) => a.reduce((x: number, y: number) => x + y, 0);
  const mean = (a: number[]) => (a.length ? sum(a) / a.length : null);
  const median = (a: number[]) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y),
      m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  // Population deviation describes the eligible laps actually driven, not an
  // estimate of a larger population. Shared by saved statistics and live results.
  const consistency = (values: unknown) => {
    const a = (Array.isArray(values) ? values : []).filter(n => Number.isFinite(n) && n > 0);
    if (a.length < 2) return null;
    const m = mean(a);
    return Math.sqrt(sum(a.map(x => (x - m!) * (x - m!))) / a.length);
  };
  // the length in metres of the lane of one lap (lane: 1 = lane 1); without a lane the track length
  function lapLength(track: Partial<SF.Track> | null | undefined, lap: SF.LapFields | null | undefined) {
    const lane = Math.round(Number(lap && lap.lane));
    if (lane >= 1) return Sp.laneLength(track || {}, lane - 1);
    const len = Number(track && track.length);
    return len > 0 ? len : Sp.laneLength(track || {}, 0);
  }
  const factorOf = (track: Partial<SF.Track> | null | undefined, carScale?: string) =>
    Sp.scaleFactor(carScale) || Sp.scaleFactor(track && track.scale) || null;

  // The figures of the laps of one driver in one session. laps: lap rows; track: the track of the session; carScale: the scale of the car ("1:32") if known.
  function figures(laps: SF.LapFields[] | null | undefined, track: Partial<SF.Track> | null | undefined, carScale?: string) {
    const list = (laps || []).filter((l: SF.LapFields) => Number.isFinite(Number(l.time)) && Number(l.time) > 0);
    const valid = list.filter((l: SF.LapFields) => clean(l) && !l.pit),
      times = valid.map((l: SF.LapFields) => Number(l.time));
    let dist = 0,
      haveDist = false,
      ms = 0,
      vdist = 0;
    for (const l of list.filter(clean)) {
      const len = lapLength(track, l);
      if (len > 0) {
        dist += len;
        haveDist = true;
      }
    }
    for (const l of valid) {
      const len = lapLength(track, l);
      if (len > 0) {
        vdist += len;
        ms += Number(l.time);
      }
    }
    const speed = ms > 0 ? (vdist / (ms / 1000)) * 3.6 : null,
      f = factorOf(track, carScale);
    return {
      count: valid.length,
      avg: mean(times),
      median: median(times),
      spread: consistency(times),
      distance: haveDist ? dist : null,
      speed,
      scalespeed: speed !== null && f ? speed * f : null
    };
  }
  // The figures of every row of the standings of a session: figures of the laps, plus the pit stops and penalty points that were saved with the session.
  // laps: the lap rows of that session; tracks / cars: the lists of tracks and slotcars (to find the length and the scale).
  // the laps that belong to a row of the standings: a driver's own laps, or all the laps of a team that raced as a team (1.8.0: the laps of every driver who drove for it)
  const ownLaps = (x: SF.Standing, laps: SF.LapFields[] | null | undefined) =>
    (laps || []).filter((l: SF.LapFields) => (x.asTeam ? !!x.teamId && l.teamId === x.teamId : l.driverId === x.driverId));
  function forSession(
    session: any, // any: a saved session, read loosely (an older result may lack any field)
    laps: SF.LapFields[] | null | undefined,
    tracks: SF.Track[] | null | undefined,
    cars: SF.Slotcar[] | null | undefined
  ) {
    const track = (tracks || []).find((t: SF.Track) => t.id === session.trackId) || {};
    // Group once in original lap order. A team row and an individual row can
    // legitimately include the same lap; they use separate lookup maps.
    const drivers = new Map(),
      teams = new Map(),
      cache = new Map();
    const add = (map: Map<unknown, SF.LapFields[]>, key: unknown, lap: SF.LapFields) => {
      let group = map.get(key);
      if (!group) {
        group = [];
        map.set(key, group);
      }
      group.push(lap);
    };
    for (const lap of laps || []) {
      if (lap.sessionId !== undefined && lap.sessionId !== session.id) continue;
      add(drivers, lap.driverId, lap);
      if (lap.teamId) add(teams, lap.teamId, lap);
    }
    const empty: SF.LapFields[] = [];
    return (session.standings || []).map((x: any) => {
      // any: a row of the standings, read loosely
      const car = (cars || []).find((c: SF.Slotcar) => c.id === x.carId);
      const mine = (x.asTeam ? teams.get(x.teamId) : drivers.get(x.driverId)) || empty;
      let scales = cache.get(mine);
      if (!scales) {
        scales = new Map();
        cache.set(mine, scales);
      }
      const scale = car && car.scale;
      if (!scales.has(scale)) scales.set(scale, figures(mine, track, scale));
      return {
        ...scales.get(scale),
        pits: x.pits,
        pitTime: x.pitTime,
        penalty: x.penaltyPoints
      };
    });
  }
  // speed of a single lap (a record), real and at scale
  function lapSpeed(lap: SF.LapFields, tracks: SF.Track[] | null | undefined, cars: SF.Slotcar[] | null | undefined) {
    const track = (tracks || []).find((t: SF.Track) => t.id === lap.trackId) || {},
      car = (cars || []).find((c: SF.Slotcar) => c.id === lap.carId);
    const len = lapLength(track, lap),
      speed = Sp.kmh(len, lap.time),
      f = factorOf(track, car && car.scale);
    return { speed, scalespeed: speed !== null && f ? speed * f : null };
  }

  // ---- text ----
  const dash = '–';
  // the speeds are worked out in km/h; unit ('kmh' or 'mph', the setting speedUnit) says how they are written (1.22.0)
  const fmtSpeed = (v: number | null | undefined, unit?: string) =>
    v === null || v === undefined ? dash : Sp.toUnit(v, unit).toFixed(1) + ' ' + Sp.unitName(unit);
  const fmtScale = (v: number | undefined | null, unit?: string) =>
    v === null || v === undefined ? dash : Math.round(Sp.toUnit(v, unit)) + ' ' + Sp.unitName(unit);
  // a distance is worked out in metres; distUnit ('m' or 'ft', the setting distanceUnit) says how it is written: metres and kilometres, or feet and miles (1.27.0)
  const fmtDist = (m: number | null | undefined, distUnit?: string) => (m === null || m === undefined ? dash : Sp.distText(m, distUnit));
  const fmtSpread = (ms: number) => (ms === null || ms === undefined ? dash : '±' + (ms / 1000).toFixed(3) + ' s');
  const fmtMs = (ms: number) => (ms === null || ms === undefined ? dash : E.fmtTime(Math.round(ms)));
  // The value of one of the worked-out columns for one row (fig = a row of forSession); undefined when there is nothing for it
  function valueOf(key: string, fig: any) {
    // any: a row of forSession's figures, read by the key of a column
    if (!fig) return undefined;
    switch (key) {
      case 'avg':
      case 'median':
      case 'spread':
      case 'speed':
      case 'scalespeed':
      case 'distance':
        return fig[key] === null ? undefined : fig[key];
      case 'pits':
        return fig.pits;
      case 'pittime':
        return fig.pits === undefined ? undefined : fig.pitTime || 0;
      case 'penalty':
        return fig.penalty;
      default:
        return undefined;
    }
  }
  function text(key: string, fig: any, unit: string | undefined, distUnit?: string) {
    // any: a row of forSession's figures, read by the key of a column
    const v = valueOf(key, fig);
    if (v === undefined || v === null) return dash;
    switch (key) {
      case 'avg':
      case 'median':
        return fmtMs(v);
      case 'spread':
        return fmtSpread(v);
      case 'speed':
        return fmtSpeed(v, unit);
      case 'scalespeed':
        return fmtScale(v, unit);
      case 'distance':
        return fmtDist(v, distUnit);
      case 'pittime':
        return v > 0 ? fmtMs(v) : dash;
      default:
        return String(v);
    }
  }
  // does any row have something to show in this column? (a column with nothing in it is left out of the table)
  const hasAny = (key: string, figs: unknown[] | null | undefined) => (figs || []).some((f: unknown) => valueOf(key, f) !== undefined);

  // The columns of the table of one session: the ones that apply to it (Points only in a race decided on points, Pit stops only when it was saved with them...)
  function sessionColumns(session: SF.Session, figs: unknown[] | null | undefined) {
    const heats = heated(session),
      st = session.standings || [];
    const applies = {
      points: session.resultBy === 'points',
      result: heats && !!session.scoring && st.some((x: SF.Standing) => x.score !== undefined),
      final: heats && !!session.finals,
      total: !heats,
      team: st.some((x: SF.Standing) => x.teamName && !x.asTeam)
    };
    return SESSION_COLUMNS.filter(c =>
      c.key in applies ? (applies as Record<string, boolean>)[c.key] : FIGURE_KEYS.includes(c.key) ? hasAny(c.key, figs) : true
    );
  }

  // the drivers who drove for a team that raced as a team: "Anna (7 laps), Ben (5 laps)" (nothing for a row that is a driver; a time at the wheel
  // or a distance that a row has is added: "Anna (7 laps, 12:30)")
  const clockOf = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000)),
      h = Math.floor(s / 3600),
      m = Math.floor((s % 3600) / 60),
      x = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
  };
  const lapsText = (n: number | undefined) => `${n} ${Number(n) === 1 ? 'lap' : 'laps'}`;
  const driversText = (x: SF.Standing | null | undefined, distUnit?: string) =>
    x && x.asTeam && Array.isArray(x.drivers) && x.drivers.length
      ? x.drivers
          .map(
            (d: { driverName?: string; laps: number; ms: number; meters: number }) =>
              `${d.driverName || '?'} (${lapsText(d.laps)}${d.ms > 0 ? ', ' + clockOf(d.ms) : ''}${d.meters > 0 ? ', ' + Sp.distText(d.meters, distUnit) : ''})`
          )
          .join(', ')
      : '';
  // The sentences under a table that explain the figures in it (keys: the columns that are shown)
  function notes(keys: string[]) {
    const k = new Set(keys),
      out = [];
    if (['avg', 'median', 'spread', 'speed', 'scalespeed'].some(x => k.has(x)))
      out.push('Lap figures count the valid laps only: laps that are invalid, too slow, late or that include a pit stop are left out.');
    if (k.has('spread'))
      out.push('Consistency is how much the lap times vary (the population standard deviation of eligible laps): the lower, the steadier.');
    if (k.has('speed') || k.has('scalespeed') || k.has('distance'))
      out.push(
        'Speeds and the distance come from the length of the lane the car drove in' +
          (k.has('scalespeed') ? '; the scale speed is that speed at full size.' : '.')
      );
    return out;
  }

  // a race that was interrupted (a crash, a power cut) and carried on says so under its result (1.9.0)
  const resumeText = (session: SF.Session | null | undefined) =>
    session && Number(session.resumed) > 0
      ? `This race was interrupted and carried on${Number(session.resumed) > 1 ? ' ' + Number(session.resumed) + ' times' : ''}. The first lap of every car after it is not counted for records.`
      : '';
  // a race limited by a time whose cars were ranked by the distance they drove says so under its result (1.64.0)
  const compareText = (session: SF.Session | null | undefined) =>
    session && session.compareBy === 'distance'
      ? 'The places go to the car that drove the furthest (the laps times the length of its lane). With the same distance, the shortest time wins.'
      : '';
  // (2.4.0, SlotForgeRestyle.md "Finalize Review") what the director's final check changed before the result was saved, a line per race:
  // ["Heat 1: run again once; only the run that was finalized counts.", "Heat 2: Anna lap 2 taken out of the records (6.840); Bjorn +1 s, 1st → 2nd."]
  const ordinal = (n: number) =>
    Number.isInteger(n) ? n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th') : 'DQ';
  const changeLine = (list: { name: string; text: string; from: number; to: number }[] | null | undefined) =>
    (list || [])
      .map(
        (c: { name: string; text: string; from: number; to: number }) =>
          `${c.name} ${c.text}${c.from !== c.to ? `, ${ordinal(c.from)} → ${ordinal(c.to)}` : ''}`
      )
      .join('; ');
  function checkedLines(session: any) {
    // any: a saved session: its final check is read as it is
    if (!session) return [];
    if (!Array.isArray(session.heatResults)) {
      const l = changeLine(session.checked && session.checked.changes);
      return l ? [l + '.'] : [];
    }
    return session.heatResults
      .filter((h: any) => h.checked && (h.checked.reruns || (h.checked.changes || []).length)) // any: a heat of the results: its final check is read as it is
      .map((h: any) => {
        // any: a heat of the results: its final check is read as it is
        const ck = h.checked,
          name = h.final ? `Final ${h.final}` : `Heat ${h.heat}`,
          bits = [
            ck.reruns ? `run again ${ck.reruns === 1 ? 'once' : ck.reruns + ' times'}; only the run that was finalized counts` : '',
            changeLine(ck.changes)
          ].filter(Boolean);
        return `${name}: ${bits.join('; ')}.`;
      });
  }
  const checkedText = (session: unknown) =>
    checkedLines(session).length ? 'Changed before saving: ' + checkedLines(session).join(' ') : '';
  const api = {
    checkedLines,
    checkedText,
    consistency,
    sectorText,
    resumeText,
    compareText,
    heated,
    clockOf,
    driversText,
    ownLaps,
    SESSION_COLUMNS,
    RECORD_COLUMNS,
    FIGURE_KEYS,
    WINNER_TYPES,
    isWinner,
    isHeatWinner,
    heatTimeText,
    adjustedText,
    outText,
    figures,
    forSession,
    lapSpeed,
    lapLength,
    valueOf,
    text,
    hasAny,
    sessionColumns,
    notes,
    fmtSpeed,
    fmtScale,
    fmtDist,
    fmtSpread,
    fmtMs
  };
  root.Stats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Stats: typeof StatsLib;
