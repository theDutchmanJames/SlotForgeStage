// Works out WHAT to announce during a race. Pure: observe() is given the race now and returns the calls that just happened
// (new leader, fastest lap, flags...), each with the values its sentences can use ({driver}, {time}...). Nothing here plays sound.
const AnnouncerLib = (function (root: typeof globalThis) {
  const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
  // The calls of the first audio version. vars: the placeholders a line of that call can use. lines: the default sentences.
  const CALLS = [
    {
      id: 'prerace',
      group: 'Start',
      label: 'Before the start: said when Start is pressed (the start lights wait until it is finished)',
      vars: ['heat', 'heats', 'final', 'track'],
      lines: ['Drivers, get ready. The race is about to start!']
    },
    { id: 'countdown5', group: 'Start', label: 'Light 1 comes on: 5', vars: [], lines: ['5'] },
    { id: 'countdown4', group: 'Start', label: 'Light 2 comes on: 4', vars: [], lines: ['4'] },
    { id: 'countdown3', group: 'Start', label: 'Light 3 comes on: 3', vars: [], lines: ['3'] },
    { id: 'countdown2', group: 'Start', label: 'Light 4 comes on: 2', vars: [], lines: ['2'] },
    { id: 'countdown1', group: 'Start', label: 'Light 5 comes on: 1', vars: [], lines: ['1'] },
    {
      id: 'lightsout',
      group: 'Start',
      label: 'Lights out, the race starts',
      vars: ['heat', 'heats', 'final'],
      lines: ['Go go go!', 'Lights out and away we go', 'Green light, race!']
    },
    {
      id: 'newleader',
      group: 'Positions',
      label: 'A new leader',
      vars: ['driver', 'other'],
      lines: ['{driver} takes the lead', '{driver} is the new leader', 'New leader: {driver}']
    },
    {
      id: 'overtake',
      group: 'Positions',
      label: 'A driver moves up a place',
      vars: ['driver', 'other', 'position'],
      lines: ['{driver} passes {other} for position {position}', '{driver} overtakes {other}']
    },
    // Race progress: how far the race is, and the heats. Said by the race itself, not about one driver.
    {
      id: 'lapstogo',
      group: 'Race progress',
      label: 'Laps to go in a race by laps (you choose how many)',
      vars: ['driver', 'left', 'laps'],
      lines: ['{left} to go, {driver} leads', '{left} to go']
    },
    {
      id: 'timetogo',
      group: 'Race progress',
      label: 'Minutes to go in a timed race or a qualifying (you choose how many)',
      vars: ['driver', 'left'],
      lines: ['{left} to go, {driver} leads', '{left} left']
    },
    {
      id: 'distance',
      group: 'Race progress',
      label: 'Race distance reached (you choose the distances)',
      vars: ['percent', 'driver', 'left', 'laps'],
      lines: ['{percent} percent of the race done, {driver} leads', '{percent} percent distance, {left} to go']
    },
    {
      id: 'lastlap',
      group: 'Race progress',
      label: 'The leader starts the last lap',
      vars: ['driver', 'laps'],
      lines: ['Last lap! {driver} leads', 'Final lap', 'Last lap, {driver} is in front']
    },
    {
      id: 'lastlapother',
      group: 'Race progress',
      defaultOn: false,
      label: 'Another driver starts the last lap (not the leader)',
      vars: ['driver', 'laps'],
      lines: ['{driver} starts the last lap', '{driver} is on the last lap']
    },
    {
      id: 'nextheat',
      group: 'Race progress',
      label: 'The next heat is ready (a heat-based race)',
      vars: ['heat', 'heats'],
      lines: ['Next up: heat {heat} of {heats}', 'Heat {heat} is ready']
    },
    {
      id: 'nextfinal',
      group: 'Race progress',
      label: 'The next final is ready (a heat-based race with finals)',
      vars: ['final'],
      lines: ['Next up: final {final}', 'Final {final} is ready']
    },
    {
      id: 'lineup',
      group: 'Race progress',
      defaultOn: false,
      label: 'The line-up of the next heat or final is read (said after the call that the next heat is ready)',
      vars: ['heat', 'heats', 'final', 'lineup'],
      lines: ['{lineup}', 'On the grid: {lineup}']
    },
    {
      id: 'heatend',
      group: 'Race progress',
      label: 'A heat is finished (said instead of the finished call, except after the last heat)',
      vars: ['heat', 'heats'],
      lines: ['Heat {heat} of {heats} is finished', 'End of heat {heat}']
    },
    {
      id: 'finalend',
      group: 'Race progress',
      label: 'A final is finished (said instead of the finished call, except after the last final)',
      vars: ['final'],
      lines: ['Final {final} is finished', 'End of final {final}']
    },
    // Gaps and battles: worked out from the times of the laps, said when a lap is completed
    {
      id: 'closing',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A driver closes in on the car in front (you choose how close)',
      vars: ['driver', 'other', 'gap', 'position'],
      lines: ['{driver} is {gap} behind {other}', '{driver} is closing in on {other}']
    },
    {
      id: 'battle',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A battle for a place: two drivers stay close for several laps',
      vars: ['driver', 'other', 'gap', 'position'],
      lines: ['A battle for {position} place between {driver} and {other}', '{driver} is right behind {other}, who will give way?']
    },
    {
      id: 'lapped',
      group: 'Gaps and battles',
      defaultOn: false,
      label: 'A driver is lapped by the leader',
      vars: ['driver', 'other', 'lapsdown'],
      lines: ['{driver} is lapped by {other}', '{driver} goes a lap down']
    },
    {
      id: 'fastestlap',
      group: 'Laps and records',
      label: 'Fastest lap of the race',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['Fastest lap of the race for {driver}, {time}', '{driver} sets the fastest lap, {time}']
    },
    {
      id: 'trackrecord',
      group: 'Laps and records',
      label: 'New track record',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['New track record! {driver}, {time}', 'Track record for {driver}, {time}']
    },
    {
      id: 'personalbest',
      group: 'Laps and records',
      label: 'Personal best',
      vars: ['driver', 'time', 'lap', 'improved', 'record'],
      lines: ['Personal best for {driver}, {time}', '{driver} improves their best lap, {time}']
    },
    {
      id: 'firstlap',
      group: 'Laps and records',
      defaultOn: false,
      label: 'A driver completes the first lap',
      vars: ['driver', 'time', 'lap'],
      lines: ['{driver} completes the first lap, {time}', 'First lap done for {driver}, {time}']
    },
    {
      id: 'nearrecord',
      group: 'Laps and records',
      defaultOn: false,
      label: 'A lap close to the track record (you choose how close)',
      vars: ['driver', 'time', 'lap', 'record', 'off'],
      lines: ['{driver} is {off} off the track record', 'Just {off} short of the record for {driver}']
    },
    {
      id: 'penalty',
      group: 'Penalties',
      label: 'Penalty points given',
      vars: ['driver', 'points'],
      lines: ['Penalty for {driver}', '{driver} gets a penalty']
    },
    {
      id: 'specialpenalty',
      group: 'Penalties',
      label: 'A special penalty (drivethrough, stop and go...)',
      vars: ['driver', 'penalty'],
      lines: ['{driver}, {penalty}', '{penalty} for {driver}']
    },
    {
      id: 'penaltyserved',
      group: 'Penalties',
      defaultOn: false,
      label: 'A special penalty has been served',
      vars: ['driver', 'penalty'],
      lines: ['{driver} has served the {penalty}', '{penalty} served by {driver}']
    },
    {
      id: 'penaltyforgiven',
      group: 'Penalties',
      defaultOn: false,
      label: 'A special penalty is forgiven (by the Race Director, also in the review after the race)',
      vars: ['driver', 'penalty'],
      lines: ['The {penalty} for {driver} is forgiven', '{driver} is let off the {penalty}']
    },
    {
      id: 'penaltytime',
      group: 'Penalties',
      defaultOn: false,
      label: 'Time is added to a driver (by the Race Director, also in the review after the race)',
      vars: ['driver', 'added'],
      lines: ['{added} added to the time of {driver}', '{driver} gets a time penalty of {added}']
    },
    {
      id: 'disqualified',
      group: 'Penalties',
      label: 'A driver is disqualified',
      vars: ['driver'],
      lines: ['{driver} is disqualified', 'Disqualified: {driver}']
    },
    { id: 'yellowflag', group: 'Flags', label: 'Yellow flag', vars: [], lines: ['Yellow flag, take care', 'Yellow flag'] },
    {
      id: 'yellowtarget',
      group: 'Flags',
      label: 'The yellow flag target lap time (said after the yellow flag call, when the race has a target)',
      vars: ['target'],
      lines: ['Target lap time is {target}', 'Yellow flags, target lap time is {target}']
    },
    {
      id: 'yellowfast',
      group: 'Flags',
      label: 'A driver is faster than the yellow flag target (a full lap under yellow)',
      vars: ['driver', 'time', 'lap', 'target'],
      lines: ['{driver}, too fast under yellow', '{driver}, slow down, the yellow flag is up']
    },
    { id: 'redflag', group: 'Flags', label: 'Red flag', vars: [], lines: ['Red flag, the race is stopped', 'Red flag'] },
    {
      id: 'greenflag',
      group: 'Flags',
      label: 'Green flag (the yellow or red flag is over)',
      vars: [],
      lines: ['Green flag, racing again', 'Back to green']
    },
    {
      id: 'lanecall',
      group: 'Safety',
      defaultOn: false,
      label: 'A lane calls for the marshal (the Call button)',
      vars: ['driver', 'lane'],
      lines: ['{driver} calls for the marshal', 'Marshal call from lane {lane}']
    },
    {
      id: 'nolap',
      group: 'Safety',
      defaultOn: false,
      label: 'A car has not completed a lap for a while (you choose how long)',
      vars: ['driver', 'lane', 'seconds'],
      lines: ['No lap from {driver} for {seconds} seconds', 'Is {driver} stuck? Lane {lane}']
    },
    {
      id: 'trackmatelost',
      group: 'Safety',
      defaultOn: false,
      label: 'The Trackmate connection is lost (during a race)',
      vars: [],
      lines: ['Trackmate connection lost', 'Lost contact with the Trackmate']
    },
    {
      id: 'trackmateback',
      group: 'Safety',
      defaultOn: false,
      label: 'The Trackmate is connected again (during a race)',
      vars: [],
      lines: ['Trackmate is back', 'Trackmate connected again']
    },
    {
      id: 'finished',
      group: 'Finish',
      label: 'The race is finished',
      vars: ['heat', 'heats', 'final'],
      lines: ['The race is finished', 'Chequered flag']
    },
    {
      id: 'podium',
      group: 'Finish',
      label: 'Second and third place',
      vars: ['driver', 'position', 'laps'],
      lines: ['{driver} finishes {position}', 'In {position} place, {driver}']
    },
    {
      id: 'winner',
      group: 'Finish',
      label: 'The winner',
      vars: ['driver', 'name', 'nickname', 'callsign', 'laps'],
      lines: ['{driver} leads the provisional results', 'Provisional first place for {driver}']
    }
  ];
  // Ambient Race Sounds (1.48.0): sounds the user brings, played on a channel of their own at the same time as the spoken calls (sound.js). They are not calls: they say nothing, have no sentences,
  // and are silent until a sound file is added. Each one starts when one of the events below happens (on: the id of a call that is about to be said, or an event with no call of its own: lapdone),
  // and can be cut short by another (stop). vars: ['driver'] means the event is about one car, so the sound can have the conditions "only for this driver", "top N" and "gap under".
  // opts: what the sound can be set to besides its volume and its delay: who (which cars: all, the leader, cars that are close to another).
  // cool: the sound is the kind that comes often, so it can have "not again within".
  // loop: the sound plays again and again from its start moment (on) until its stop moment (stop), with a fade in and a fade out (opts: fade). A moment can be a call (see CALLS) or lapdone.
  const AMBIENT_GROUP = 'Ambient Race Sounds';
  const AMBIENT = [
    {
      id: 'ambpass',
      section: 'On the track',
      label: 'A car crosses the line (a lap is set)',
      on: ['lapdone'],
      vars: ['driver'],
      opts: ['who'],
      cool: true
    },
    {
      id: 'ambprerace',
      section: 'The start',
      label: 'Start is pressed, before the lights (engines revving, the crowd)',
      on: ['prerace'],
      vars: []
    },
    {
      id: 'ambbeep',
      section: 'The start',
      label: 'A start light comes on (a beep)',
      on: ['countdown5', 'countdown4', 'countdown3', 'countdown2', 'countdown1'],
      vars: []
    },
    { id: 'amblightsout', section: 'The start', label: 'Lights out, the race starts (engines roar)', on: ['lightsout'], vars: [] },
    { id: 'ambyellow', section: 'Flags', label: 'Yellow flag (a caution horn)', on: ['yellowflag'], vars: [] },
    { id: 'ambred', section: 'Flags', label: 'Red flag (a siren)', on: ['redflag'], vars: [] },
    { id: 'ambgreen', section: 'Flags', label: 'Green flag (a short horn)', on: ['greenflag'], vars: [] },
    { id: 'amblastlap', section: 'Race moments', label: 'The leader starts the last lap (the bell)', on: ['lastlap'], vars: ['driver'] },
    {
      id: 'ambfinish',
      section: 'Race moments',
      label: 'The race, a heat or a final is finished (the finish horn, the crowd)',
      on: ['finished', 'heatend', 'finalend'],
      vars: []
    },
    { id: 'ambwinner', section: 'Race moments', label: 'The winner (a fanfare)', on: ['winner'], vars: ['driver'] },
    { id: 'ambpodium', section: 'Race moments', label: 'The second and third place (applause)', on: ['podium'], vars: ['driver'] },
    {
      id: 'ambconfirmed',
      section: 'Race moments',
      label: 'Confirmed winner after results are saved (podium sting)',
      on: ['finalwinner'],
      vars: ['driver']
    },
    {
      id: 'ambnextheat',
      section: 'Race moments',
      label: 'The next heat or final is about to start (the heat horn)',
      on: ['nextheat', 'nextfinal'],
      vars: []
    },
    { id: 'ambleader', section: 'The crowd', label: 'A new leader (the crowd roars)', on: ['newleader'], vars: ['driver'], cool: true },
    {
      id: 'ambfastest',
      section: 'The crowd',
      label: 'Fastest lap of the race, or a new track record (applause)',
      on: ['fastestlap', 'trackrecord'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambovertake',
      section: 'The crowd',
      label: 'A driver moves up a place (the crowd says ooh)',
      on: ['overtake'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambpenalty',
      section: 'Trouble',
      label: 'A penalty is given (a short buzzer)',
      on: ['penalty', 'specialpenalty'],
      vars: ['driver'],
      cool: true
    },
    {
      id: 'ambout',
      section: 'Trouble',
      label: 'A car is disqualified (a long horn)',
      on: ['disqualified'],
      vars: ['driver']
    },
    {
      id: 'ambparaddock',
      section: 'Background sounds',
      label:
        'The paddock, before the start and between heats: from the pre-race call, or the end of a heat, until the lights go out (a murmuring crowd)',
      on: ['prerace', 'heatend', 'finalend'],
      stop: ['lightsout'],
      vars: [],
      loop: true,
      opts: ['fade']
    },
    {
      id: 'ambcrowd',
      section: 'Background sounds',
      label: 'The crowd during the race: from lights out until the race, heat or final is finished (a murmuring crowd)',
      on: ['lightsout'],
      stop: ['finished', 'heatend', 'finalend'],
      vars: [],
      loop: true,
      opts: ['fade']
    }
  ];
  // the values a placeholder can have, in the order they are shown to the user
  const VARS = {
    driver: 'The driver, as the set says (name, nickname or callsign)',
    name: "The driver's name",
    nickname: "The driver's nickname",
    callsign: "The driver's callsign",
    team: 'The name of the team of the car (empty when the car races without a team)',
    other: 'The other driver involved (the one who was passed, or the leader before)',
    time: 'The lap time, as spoken',
    position: 'The position, as a word',
    lap: 'The lap number the time was set in',
    laps: 'The number of laps of the race (the laps driven so far when there is no lap limit)',
    percent: 'The race distance reached, in percent',
    left: 'What is left of the race: laps or minutes',
    lane: 'The number of the lane',
    seconds: 'How long a car has driven no lap (the no-lap call)',
    points: "The driver's penalty points (in the penalty call: the points just given)",
    penalty: 'The name of the special penalty',
    gap: 'The gap to the car in front, as spoken (0.8 seconds)',
    lapsdown: 'How many laps a lapped driver is behind (1 lap)',
    heat: 'The number of the heat (empty when it is not a heat-based race, and in a final)',
    heats: 'The number of heats of the race (empty in a final)',
    final: 'The letter of the final, A or B (empty when it is not a final)',
    lineup: 'The drivers of the next heat or final with their lanes (Alex in lane 1, Sam in lane 2 and Kim in lane 3)',
    car: "The driver's slot car",
    best: "The driver's best lap of this race, as spoken",
    track: 'The name of the track',
    target: 'The yellow flag target lap time, as spoken (7.5 seconds)',
    gapahead: 'The gap to the car in front right now, as spoken (empty for the leader)',
    record: 'The track record, as spoken (empty when the track has none; in the track record call: the old record)',
    improved: 'How much better the lap was than the best before it (0.12 seconds)',
    off: 'How far a lap was from the track record (0.04 seconds)',
    added: 'The time that was added, as spoken (5 minutes, 30 seconds)'
  };
  const SAMPLE = {
    target: '15 seconds',
    team: 'Red Racers',
    driver: 'Alex',
    name: 'Alex',
    nickname: 'Speedy',
    callsign: 'ALX',
    other: 'Sam',
    time: '5.12',
    position: 'second',
    percent: '50',
    left: '5 laps',
    lane: '2',
    seconds: '60',
    points: '2',
    penalty: 'drivethrough',
    lap: '4',
    laps: '10',
    gap: '0.8 seconds',
    lapsdown: '1 lap',
    heat: '2',
    heats: '3',
    final: 'A',
    lineup: 'Alex in lane 1, Sam in lane 2 and Kim in lane 3',
    car: 'Porsche 956',
    best: '5.10',
    track: 'Living room',
    gapahead: '0.8 seconds',
    record: '5.01',
    improved: '0.12 seconds',
    off: '0.04 seconds',
    added: '5 minutes'
  };
  AC.extend(CALLS, VARS, SAMPLE);
  const ORD = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  const ordinal = (n: number) => ORD[n] || `${n}th`;
  // a lap time as it is spoken: 5.12 (two decimals), or 1 minute 5.12
  function speakTime(ms: number, decimals = 2) {
    if (!Number.isFinite(ms)) return '';
    if (Number(decimals) === 3) {
      const n = Math.round(ms),
        m = Math.floor(n / 60000),
        rest = ((n % 60000) / 1000).toFixed(3);
      return m ? `${m} minute${m === 1 ? '' : 's'} ${rest}` : rest;
    }
    const cs = Math.round(ms / 10);
    if (cs < 6000) return (cs / 100).toFixed(2); // (hundredths first: 59.999 is 1 minute, not "60.00")
    const m = Math.floor(cs / 6000),
      rest = (cs - m * 6000) / 100;
    return `${m} minute${m === 1 ? '' : 's'}${rest === 0 ? '' : ' ' + rest.toFixed(2)}`;
  }
  // a gap as it is spoken: 0.8 seconds, 1 second, 12 seconds
  function speakGap(ms: number) {
    if (!Number.isFinite(ms)) return '';
    const s = ms / 1000;
    if (s >= 9.95) return `${Math.round(s)} seconds`;
    const t = Math.round(s * 10) / 10;
    if (t === 0 && ms > 0) return 'less than a tenth of a second';
    return t === 1 ? '1 second' : Number.isInteger(t) ? `${t} seconds` : `${t.toFixed(1)} seconds`;
  }
  // which conditions the sentences of a call can have: the driver the call is about, his position, the lap time (calls that say a time), the gap to the car in front
  const conditionsOf = (call: { vars?: string[] } | null | undefined) => {
    const v = (call && call.vars) || [],
      driver = v.includes('driver');
    return { driver, top: driver, time: v.includes('time'), gap: driver };
  };
  const lapsText = (n: number) => `${n} lap${n === 1 ? '' : 's'}`;
  // a small difference as it is spoken: 0.12 seconds, 1 second (two decimals, because lap times are)
  function speakDiff(ms: number, decimals = 2) {
    if (Number(decimals) === 3 && Number.isFinite(ms)) return speakTime(Math.abs(ms), 3) + ' seconds';
    if (!Number.isFinite(ms)) return '';
    const cs = Math.round(Math.abs(ms) / 10);
    if (cs >= 6000) return speakTime(cs * 10);
    const t = (cs / 100).toFixed(2);
    return t === '1.00' ? '1 second' : `${t} seconds`;
  }
  // a stretch of time as it is spoken, in whole seconds: 30 seconds, 5 minutes, 1 minute 30 seconds
  function speakSpan(ms: number | undefined) {
    const t = Math.round(Number(ms) / 1000);
    if (!(t > 0)) return '';
    const m = Math.floor(t / 60),
      sec = t % 60;
    return [m ? `${m} minute${m === 1 ? '' : 's'}` : '', sec ? `${sec} second${sec === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
  }
  // a target lap time as it is spoken, without useless zeros: 15 seconds, 7.5 seconds, 1 minute 30 seconds
  function speakTarget(ms: number) {
    if (!(Number(ms) > 0)) return '';
    const s = ms / 1000;
    if (s >= 60 && Number.isInteger(s)) return speakSpan(ms);
    const t = String(Number(s.toFixed(3)));
    return `${t} second${t === '1' ? '' : 's'}`;
  }
  // the variables that every call about a driver has, and the ones every call has (the table in the audio editor says so)
  const EVERY_DRIVER = ['driver', 'name', 'nickname', 'callsign', 'team', 'car', 'best', 'lane', 'points', 'gapahead'],
    EVERY_CALL = ['track', 'record'];
  // a line with its placeholders filled in; an unknown placeholder is left out
  const fill = (text: string, vars: Record<string, unknown> | null | undefined) =>
    String(text ?? '')
      .replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''))
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.!?])/g, '$1')
      .trim();

  // o: { driverBy: 'name' | 'nickname' | 'callsign', lapLimit: laps of a race by laps (0 = none), base: { personal: Map(driverId -> ms), track: ms },
  //      distances: [percent], lapsToGo: [laps left] (2 or more), minutesToGo: [minutes left], closeGap: seconds, battleLaps: laps, nearRecord: seconds (0 = no calls),
  //      noLapSeconds: seconds (0 = no calls), trackName }
  function create(o: SF.AnnouncerOptions = {}) {
    const whole = (v: unknown, lo: number) =>
      (Array.isArray(v) ? v : [])
        .map(Number)
        .filter(n => Number.isInteger(n) && n >= lo)
        .sort((a, b) => a - b);
    const lapsToGo = whole(o.lapsToGo, 2),
      minutesToGo = whole(o.minutesToGo, 1),
      trackName = String(o.trackName || ''),
      lapSound = o.lapSound === true; // (lapSound: a sound is wanted for every lap of every car; without it no lap event is made, so the calls of a race stay as they were)
    const nearRecord = Number(o.nearRecord) > 0 ? Math.min(5, Number(o.nearRecord)) : 0,
      noLap = Number(o.noLapSeconds) > 0 ? Math.min(600, Number(o.noLapSeconds)) : 0;
    const closeGap = Number(o.closeGap) > 0 ? Math.min(30, Number(o.closeGap)) : 0,
      battleLaps = Math.max(2, Math.min(20, Math.floor(Number(o.battleLaps)) || 3));
    const dists = (Array.isArray(o.distances) ? o.distances : [50])
        .map(Number)
        .filter((n: number) => n > 0 && n < 100)
        .sort((a: number, b: number) => a - b),
      by = (['name', 'nickname', 'callsign'] as (string | undefined)[]).includes(o.driverBy) ? o.driverBy : 'name',
      lapLimit = Number(o.lapLimit) || 0;
    const limitFor = (eng: SF.Race, c: SF.Car) => (eng && eng.distance && eng.limitOf ? eng.limitOf(c) : lapLimit); // the laps this car has to drive: in a Distance Race the laps of its lane, else the laps of the race (0: none)
    const base = o.base || {},
      best = {
        all: Infinity,
        by: new Map<string, number>(),
        personal: new Map<string, number>(base.personal || []),
        track: Number.isFinite(base.track) ? base.track! : Infinity
      };
    const S: SF.AnnouncerState = {
      phase: null,
      flag: '',
      leader: null,
      laps: [],
      pos: [],
      lastLapDone: false,
      distDone: [],
      ev: -1,
      finished: false,
      ready: false,
      togoDone: [],
      minDone: [],
      lastOther: [],
      lastCar: -1,
      down: [],
      near: [],
      stuck: [],
      tm: undefined
    };
    // the race that is looked at now (for the words every driver call has: the gap to the car in front)
    const extraObserve = AC.monitor(o);
    const cur: SF.AnnouncerLook = { eng: null, info: null, st: null };
    const gapMs = (c: SF.Car) => {
      // the gap to the car in front right now, in ms (null: nobody in front, or not known)
      const e = cur.eng,
        i = e ? e.cars.indexOf(c) : -1;
      if (i < 0 || typeof e!.gapInfo !== 'function') return null;
      if (!cur.info) cur.info = e!.gapInfo() || [];
      const g = cur.info[i];
      return g && g.ahead !== null && g.ahead !== undefined ? g.ahead : null;
    };
    const gapAhead = (c: SF.Car) => {
      const m = gapMs(c);
      return m === null ? '' : speakGap(m);
    };
    const placeOf = (c: SF.Car) => {
      // the position of a car in the race right now (1 = leader), null when not known
      const e = cur.eng;
      if (!e || typeof e.standings !== 'function') return null;
      if (!cur.st) cur.st = e.standings() || [];
      const i = cur.st.findIndex((x: SF.RaceStanding) => x.car === c);
      return i < 0 ? null : i + 1;
    };
    // what a sentence's conditions are checked against: the driver, his position, the lap time and the gap to the car in front (the words of the sentence do not carry them)
    const behindMs = (c: SF.Car) => {
      // the gap of the car right behind this one, in ms (null: nobody behind, or not known)
      const p = placeOf(c);
      if (p === null || !cur.st![p]) return null;
      return gapMs(cur.st![p].car);
    };
    const factsOf = (c: SF.Car | undefined, time?: number): SF.AnnouncerFacts => ({
      driverId: c && c.driverId !== undefined && c.driverId !== null ? c.driverId : '',
      place: c ? placeOf(c) : null,
      time: Number.isFinite(time) ? time! : null,
      gap: c ? gapMs(c) : null,
      behind: c ? behindMs(c) : null
    });
    // (2.4.0, "Commentary Booth") a name as the set says it: written as it sounds, or a recording (marked ⟦id⟧, played by sound.js)
    const saidName = (id: string | undefined, name: string) => {
      const n = o.names && id !== undefined && id !== null && id !== '' ? o.names[id] : null;
      if (n && n.file) return '⟦' + id + '⟧';
      return (n && String(n.say || '').trim()) || name;
    };
    const who = (c: SF.Car) => {
      const name = saidName(c.driverId, c.driverName || ''),
        nick = c.nickname || name,
        call = c.callsign || name;
      return {
        driver: by === 'nickname' ? nick : by === 'callsign' ? call : name,
        name,
        nickname: nick,
        callsign: call,
        team: c.teamName || '',
        car: c.carName || '',
        best: Number.isFinite(c.best) ? speakTime(c.best!, o.spokenDecimals) : '',
        ...AC.driverValues(cur.eng, c, o, { ...cur.ctx, audioRows: cur.st, audioGaps: cur.info }),
        lane: Number.isInteger(c.lane) ? c.lane + 1 : '',
        points: c.points || 0,
        gapahead: gapAhead(c),
        _c: c
      };
    };

    // eng: the race engine; ctx: { phase: 'ready' | 'countdown' | 'running' | 'paused' | 'review' | 'finished'..., lights }
    function observe(
      eng: any, // any: the race (SF.Race), read through what the race type lacks or gives as unknown (displayStandings)
      ctx: SF.AnnouncerContext = {} as SF.AnnouncerContext
    ) {
      const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
      // every call can say the track, and in a heat-based race the heat (the number of the heat that is racing, or is next while the race waits between two heats)
      const hv =
        ctx.heat && ctx.heat.count > 0
          ? ctx.heat.final
            ? { heat: '', heats: '', final: ctx.heat.final }
            : { heat: ctx.heat.idx + 1, heats: ctx.heat.count, final: '' }
          : { heat: '', heats: '', final: '' }; // (a final has no heat number)
      cur.eng = eng;
      cur.ctx = ctx;
      cur.info = null;
      cur.st = null;
      const out: SF.AnnouncerOut[] = [],
        cars = eng.cars,
        ev = (call: string, vars: Record<string, unknown>) => {
          const { _c, _time, ...words } = vars || {};
          out.push({
            call,
            vars: {
              ...AC.raceValues(eng, o, ctx),
              track: trackName,
              record: Number.isFinite(best.track) ? speakTime(best.track, o.spokenDecimals) : '',
              ...hv,
              ...words
            },
            facts: factsOf(_c as SF.Car | undefined, _time as number | undefined)
          });
        };
      const phase = ctx.phase;
      if (phase !== S.phase) {
        if (phase === 'running' && S.phase === 'countdown') ev('lightsout', {});
        if (phase === 'between' && ctx.heat) {
          ev(ctx.heat.final ? 'nextfinal' : 'nextheat', {});
          const grid = Array.isArray(ctx.lineup) ? ctx.lineup : [];
          if (grid.length) {
            // the drivers of the heat that is next, each with the lane (named as the audio set says: name, nickname or callsign)
            const parts = grid.map(
              (g: SF.AnnouncerLineupEntry) =>
                `${by === 'nickname' ? g.nickname || g.name : by === 'callsign' ? g.callsign || g.name : g.name}${Number.isInteger(g.lane) && g.lane! >= 0 ? ' in lane ' + (g.lane! + 1) : ''}`
            );
            ev('lineup', { lineup: parts.length < 2 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] });
          }
        }
        S.phase = phase;
        S.lights = 0;
      }
      if (phase === 'countdown') {
        // each new light says its number: 5, 4, 3, 2, 1
        const n = Number(ctx.lights) || 0;
        if (n > S.lights! && n >= 1 && n <= 5) ev('countdown' + (6 - n), {}); // (lights was set to 0 when the phase changed, above)
        S.lights = n;
      }
      if (!S.laps.length) {
        S.laps = cars.map((c: SF.Car) => c.laps.length);
        S.pos = cars.map((_: SF.Car, i: number) => i);
      }
      // the Trackmate connection (the race screen tells us; only a drop or a return during a race is said, not the first connection before the start)
      if (typeof ctx.trackmate === 'boolean') {
        if (S.tm !== undefined && S.tm !== ctx.trackmate && (phase === 'countdown' || phase === 'running' || phase === 'paused'))
          ev(ctx.trackmate ? 'trackmateback' : 'trackmatelost', {});
        S.tm = ctx.trackmate;
      }
      // flags
      const flag = eng.flag || '';
      if (flag !== S.flag) {
        if (flag === 'yellow') {
          ev('yellowflag', {});
          if (eng.yellow && eng.yellow.target > 0) ev('yellowtarget', { target: speakTarget(eng.yellow.target) });
        } else if (flag === 'red') ev('redflag', {});
        else if (S.flag && (phase === 'running' || phase === 'paused') && !out.some(o => o.call === 'lightsout'))
          ev('greenflag', {}); /* (not at the finish, and not with the lights out of a restart: those say it already) */
        S.flag = flag;
      }
      // things the engine logged: flags, calls, penalties (only while racing; later review changes are not announced)
      if (S.ev < 0) S.ev = eng.events.length;
      const live = phase === 'running' || phase === 'paused';
      for (; S.ev < eng.events.length; S.ev++) {
        const e = eng.events[S.ev],
          c = cars[e.car];
        if (!c) continue;
        // the Race Director's decisions are also said in the review after the race (they change the result); everything else only while racing
        if (!live && !(phase === 'review' && (e.type === 'forgiven' || e.type === 'timeadded'))) continue;
        const pen = String(e.name || 'penalty').toLowerCase();
        if (e.type === 'yellowfast')
          ev('yellowfast', { ...who(c), time: speakTime(e.ms, o.spokenDecimals), _time: e.ms, lap: e.lap, target: speakTarget(e.target) });
        else if (e.type === 'call') ev('lanecall', who(c));
        else if (e.type === 'served') ev('penaltyserved', { ...who(c), penalty: pen });
        else if (e.type === 'forgiven') ev('penaltyforgiven', { ...who(c), penalty: pen });
        else if (e.type === 'timeadded') ev('penaltytime', { ...who(c), added: speakSpan(e.ms) });
        else if (e.type === 'penalty' && e.delta > 0 && !AC.on(o, 'penaltyconsequence'))
          ev('penalty', {
            ...who(c),
            points: e.delta,
            pointsadded: e.delta,
            pointstotal: e.points,
            penaltytime: AC.span(e.ms || 0),
            penaltylaps: e.laps || 0,
            reason: e.why || 'Race Director'
          });
        else if (e.type === 'assigned' && !(e.automatic && AC.on(o, 'penaltyconsequence')))
          ev('specialpenalty', { ...who(c), penalty: pen });
        else if (e.type === 'disqualified') ev('disqualified', who(c));
      }
      // no lap for a while: said once for each stretch without a lap (a car in the pits or out of the race is not asked about)
      if (phase === 'running' && noLap > 0 && ctx.now !== undefined)
        cars.forEach((c: SF.Car, i: number) => {
          if (c.done || c.retired || c.dq || c.blockAt !== null || c.pit || (typeof ctx.idle === 'function' && ctx.idle(c, i))) return;
          if (S.stuck[i] !== c.last && ctx.now! - c.last >= noLap * 1000) {
            S.stuck[i] = c.last;
            ev('nolap', { ...who(c), seconds: noLap });
          }
        });
      // laps completed since the last look
      const done: [number, number][] = [];
      cars.forEach((c: SF.Car, i: number) => {
        for (let n = S.laps[i]; n < c.laps.length; n++) done.push([i, n]);
        S.laps[i] = c.laps.length;
      });
      done.sort((a, b) => cars[a[0]].total - cars[b[0]].total);
      if (lapSound && phase === 'running') done.forEach(([i, n]) => ev('lapdone', { ...who(cars[i]), lap: n + 1 })); // (a car crossed the line: only while racing, and only when a sound wants it)
      done.forEach(([i, n]) => {
        const c = cars[i],
          time = c.laps[n];
        if ((c.bad && c.bad[n]) || (c.invalid || []).includes(n) || (c.removed || []).includes(n)) return;
        const id = c.driverId,
          prevAll = best.all,
          prevPers = id ? Math.min(best.personal.get(id) ?? Infinity, best.by.get(id) ?? Infinity) : Infinity,
          prevTrack = best.track; // (a Guest has no personal best: the Guests are not one driver)
        best.all = Math.min(best.all, time);
        if (id) best.by.set(id, Math.min(best.by.get(id) ?? Infinity, time));
        const v = { ...who(c), time: speakTime(time, o.spokenDecimals), _time: time, lap: n + 1, laps: limitFor(eng, c) || n + 1 };
        if (Number.isFinite(prevTrack) && time < prevTrack) {
          best.track = time;
          ev('trackrecord', {
            ...v,
            improved: speakDiff(prevTrack - time, o.spokenDecimals),
            record: speakTime(prevTrack, o.spokenDecimals)
          });
        } else {
          if (Number.isFinite(prevAll) && time < prevAll) ev('fastestlap', { ...v, improved: speakDiff(prevAll - time, o.spokenDecimals) });
          else if (Number.isFinite(prevPers) && time < prevPers)
            ev('personalbest', { ...v, improved: speakDiff(prevPers - time, o.spokenDecimals) });
          if (nearRecord > 0 && Number.isFinite(prevTrack) && time - prevTrack <= nearRecord * 1000)
            ev('nearrecord', { ...v, off: speakDiff(time - prevTrack, o.spokenDecimals) });
        }
        if (n === 0) ev('firstlap', v);
      });
      // the order after those laps: a new leader, or a driver who moved up
      if (done.length && !S.finished) {
        const st = eng.standings(),
          order = st.map((x: SF.RaceStanding) => cars.indexOf(x.car)),
          lead = order[0];
        if (st[0] && st[0].car.laps.length > 0) {
          if (S.leader !== null && lead !== S.leader)
            ev('newleader', { ...who(cars[lead]), other: who(cars[S.leader]).driver, laps: limitFor(eng, cars[lead]) });
          S.leader = lead;
        }
        let moves = 0;
        order.forEach((ci: number, p: number) => {
          const was = S.pos.indexOf(ci);
          if (p >= 1 && was > p && cars[ci].laps.length > 0 && moves < 2) {
            // moved up (not into the lead: that is a new leader)
            // the driver passed = the one who was directly in front before and is now behind. A car that went into the pits, retired or was disqualified is not "passed".
            const o: number = S.pos[was - 1],
              oc = cars[o];
            if (o !== undefined && order.indexOf(o) > p && oc.laps.length > 0 && oc.blockAt === null && !oc.dq && !oc.retired && !oc.done) {
              /* (a car that has not crossed the line yet cannot be passed) */ moves++;
              ev('overtake', { ...who(cars[ci]), other: who(oc).driver, position: ordinal(p + 1) });
            }
          }
        });
        S.pos = order;
        // the leader starts the last lap of a race by laps
        const leadLimit = limitFor(eng, st[0].car);
        if (leadLimit && !S.lastLapDone && st[0].car.laps.length === leadLimit - 1 && st[0].car.laps.length > 0) {
          S.lastLapDone = true;
          S.lastCar = lead;
          ev('lastlap', { ...who(st[0].car), laps: leadLimit });
        }
        // another driver starts the last lap (the car the last lap call was about is not called again)
        done.forEach(([i, n]) => {
          const lim = limitFor(eng, cars[i]);
          if (lim >= 2 && n + 1 === lim - 1 && !S.lastOther[i] && i !== S.lastCar) {
            S.lastOther[i] = true;
            ev('lastlapother', { ...who(cars[i]), laps: lim });
          }
        });
        // gaps and battles, worked out for every car that completed a lap, from the times of the laps (only while racing)
        if (live) {
          const info = typeof eng.gapInfo === 'function' ? eng.gapInfo() : [],
            leadName = who(st[0].car).driver,
            seen = new Set(),
            thr = closeGap * 1000;
          let said = 0;
          done.forEach(([i]) => {
            if (seen.has(i)) return;
            seen.add(i);
            const c = cars[i],
              g = info[i];
            if (!g) {
              S.near[i] = null;
              return;
            }
            if (g.down > (S.down[i] || 0)) {
              S.down[i] = g.down;
              ev('lapped', { ...who(c), other: leadName, lapsdown: lapsText(g.down) });
            }
            const front = g.pos > 1 ? st[g.pos - 2].car : null,
              fi = front ? cars.indexOf(front) : -1;
            if (
              !front ||
              g.ahead === null ||
              front.blockAt !== null ||
              front.dq ||
              front.retired ||
              front.done ||
              c.blockAt !== null ||
              c.done
            ) {
              S.near[i] = null;
              return;
            }
            // close to the car in front: counted per car in front, said once per approach (it starts again when the gap has grown to one and a half times the limit)
            const n = S.near[i] && S.near[i].other === fi ? S.near[i] : { other: fi, laps: 0, said: false, battle: false };
            if (g.ahead > thr * 1.5) {
              n.laps = 0;
              n.said = false;
              n.battle = false;
            } else if (g.ahead < thr) n.laps++;
            else n.laps = 0;
            S.near[i] = n;
            if (thr > 0 && g.ahead < thr && said < 2) {
              const v = { ...who(c), other: who(front).driver, gap: speakGap(g.ahead), position: ordinal(g.pos - 1) };
              if (n.laps >= battleLaps && !n.battle) {
                n.battle = true;
                n.said = true;
                said++;
                ev('battle', v);
              } else if (!n.said) {
                n.said = true;
                said++;
                ev('closing', v);
              }
            }
          });
        }
      }
      // race distance: at each distance chosen in the set (percent of the laps, or of the time of a timed race). If several are passed at once only the last is called.
      if (live && !S.finished && dists.length) {
        const lead = eng.standings()[0],
          timed = eng.type === 'timed' && Number(eng.cfg.duration) > 0 && ctx.now !== undefined;
        const leadLim = lead ? limitFor(eng, lead.car) : 0,
          total = timed ? Number(eng.cfg.duration) * 60000 : leadLim,
          done = timed ? eng.elapsed(ctx.now) : lead ? lead.car.laps.length : 0;
        if (total > 0 && lead) {
          const hit = dists.filter((d: number) => !S.distDone.includes(d) && done > 0 && done >= (total * d) / 100 - 1e-9);
          if (hit.length) {
            hit.forEach((d: number) => S.distDone.push(d));
            const left = timed ? Math.max(1, Math.round((total - done) / 60000)) : Math.max(0, total - done),
              pc = hit[hit.length - 1];
            ev('distance', {
              ...who(lead.car),
              percent: pc,
              left: timed ? `${left} minute${left === 1 ? '' : 's'}` : `${left} lap${left === 1 ? '' : 's'}`,
              laps: timed ? '' : leadLim
            });
          }
        }
      }
      // laps or minutes to go: at each number chosen in the set (if several are passed at once, the smallest is called)
      if (live && !S.finished && (lapsToGo.length || minutesToGo.length)) {
        const lead = eng.standings()[0],
          total = Number(eng.cfg.duration) * 60000;
        const togoLim = lead ? limitFor(eng, lead.car) : 0;
        if (lead && togoLim && lapsToGo.length) {
          const have = lead.car.laps.length,
            hit = lapsToGo.filter(k => k < togoLim && !S.togoDone.includes(k) && have > 0 && have >= togoLim - k);
          if (hit.length) {
            hit.forEach(k => S.togoDone.push(k));
            ev('lapstogo', { ...who(lead.car), left: lapsText(hit[0]), laps: togoLim });
          }
        }
        if (lead && minutesToGo.length && ctx.now !== undefined && (eng.type === 'timed' || eng.type === 'qualifying') && total > 0) {
          const spent = eng.elapsed(ctx.now),
            hit = minutesToGo.filter(
              m => m * 60000 < total && !S.minDone.includes(m) && spent > 0 && total - spent > 0 && total - spent <= m * 60000
            );
          if (hit.length) {
            hit.forEach(m => S.minDone.push(m));
            ev('timetogo', { ...who(lead.car), left: `${hit[0]} minute${hit[0] === 1 ? '' : 's'}` });
          }
        }
      }
      // the end of the race (a heat that is not the last one says that the heat is finished instead)
      if (eng.status === 'finished' && !S.finished && cars.some((c: SF.Car) => c.laps.length)) {
        S.finished = true;
        ev(ctx.heat && ctx.heat.idx + 1 < (ctx.heat.total || ctx.heat.count) ? (ctx.heat.final ? 'finalend' : 'heatend') : 'finished', {});
        const st = eng.displayStandings ? eng.displayStandings() : eng.standings(),
          w = st[0];
        if (w && !w.car.retired && !w.car.dq) ev('winner', { ...who(w.car), laps: w.car.laps.length }); // (a car that was disqualified or retired is no winner)
        st.slice(1, 3).forEach((x: SF.RaceStanding, k: number) => {
          if (x.car.laps.length && !x.car.retired && !(k === 0 && !w))
            ev('podium', { ...who(x.car), position: ordinal(k + 2), laps: x.car.laps.length });
        });
      }
      extraObserve(eng, ctx, ev, who);
      return out;
    }
    return {
      observe,
      request(
        eng: any, // any: the race (SF.Race), as observe reads it
        ctx: SF.AnnouncerContext,
        index?: number
      ) {
        cur.eng = eng;
        cur.ctx = ctx;
        cur.st = null;
        cur.info = null;
        const common = {
          ...AC.raceValues(eng, o, ctx),
          record: Number.isFinite(best.track) ? speakTime(best.track, o.spokenDecimals) : ''
        };
        const cars = Number.isInteger(index) ? [eng.cars[index!]].filter(Boolean) : eng.cars;
        const result: SF.AnnouncerOut[] = cars
          .filter((c: SF.Car) => !c.dq && !c.retired)
          .map((c: SF.Car) => {
            const { _c, ...v } = who(c);
            return { call: 'racesummary', vars: { ...common, ...v }, facts: factsOf(c) };
          });
        return result;
      }
    };
  }
  const api = {
    catalogue: AC,
    CALLS,
    AMBIENT,
    AMBIENT_GROUP,
    VARS,
    SAMPLE,
    EVERY_DRIVER,
    EVERY_CALL,
    conditionsOf,
    ordinal,
    speakTime,
    speakGap,
    speakDiff,
    speakSpan,
    speakTarget,
    fill,
    create
  };
  root.Announcer = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Announcer: typeof AnnouncerLib;
