// Drag commentary (SlotForge Stage): the calls of a drag session for the announcer (renderer/announcer.ts: they join Announcer.CALLS, so audio sets can switch them on and off and change their sentences like every other call) and what to say when. Pure: observe() compares
// two run snapshots (DragSession.snapshot().run) and gives the calls that just happened (prestaged, staged, red light); verdictCalls() the calls of a
// judged run (perfect light, breakout, holeshot win, margin of victory, bye run, the run announce per lane); noteCalls() the calls of the event after
// an accept (new No. 1 qualifier, bump spot change, round winner, final, on deck). Silent between staged and green: once every lane of the pair is
// staged nothing is said until the tree is over (the race window also stops what is still being said).
const DragCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const A = typeof module !== 'undefined' ? require!('./announcer.js') : root.Announcer;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const BEFORE = 'Before the run',
    RUN = 'The run',
    STRIP = 'Stops and waiting',
    EVENT = 'The event';
  // spare: said only when the ready-made sentences cannot be (a strip without a speed trap, one racer instead of two)
  const CALLS: SF.AnnouncerCall[] = [
    {
      id: 'dragphase',
      group: BEFORE,
      label: 'What comes now: a session, a round, the final',
      vars: ['phase'],
      lines: ['Time for {phase}.', 'Up now: {phase}.']
    },
    {
      id: 'dragcall',
      group: BEFORE,
      label: 'A pair is called to the strip',
      vars: ['driver', 'other'],
      lines: [
        'To the strip: {driver} on the left, {other} on the right.',
        '{driver} in the left lane, {other} in the right. Come to the strip.'
      ],
      spare: ['To the strip: {driver}.']
    },
    {
      id: 'draglanechoice',
      group: BEFORE,
      label: 'Who has lane choice',
      vars: ['driver', 'lane'],
      lines: ['{driver} has lane choice, and takes the {lane}.', 'Lane choice for {driver}: the {lane} lane.']
    },
    {
      id: 'dragdial',
      group: BEFORE,
      label: 'The dial-ins of the pair',
      vars: ['driver', 'dial', 'other', 'otherdial'],
      lines: ['{driver} dials {dial}, {other} {otherdial}.', 'The dial-ins: {driver} {dial}, {other} {otherdial}.'],
      spare: ['{driver} dials {dial}.'],
      defaultOn: false
    },
    {
      id: 'dragondeck',
      group: BEFORE,
      label: 'On deck: the next pair',
      vars: ['driver', 'other'],
      lines: ['On deck: {driver} and {other}.', '{driver} and {other}, you are next.'],
      spare: ['On deck: {driver}.']
    },
    {
      id: 'dragprestaged',
      group: BEFORE,
      label: 'A car is prestaged',
      vars: ['driver', 'lane'],
      lines: ['{driver} is prestaged.', '{driver} is in the prestage beam.'],
      defaultOn: false
    },
    {
      id: 'dragstaged',
      group: BEFORE,
      label: 'A car is staged (the first of the pair)',
      vars: ['driver', 'lane'],
      lines: ['{driver} is staged.', '{driver} is in, and waits.'],
      defaultOn: false
    },
    {
      id: 'dragswap',
      group: BEFORE,
      label: 'The lanes of the next pair are swapped',
      vars: ['driver', 'other'],
      lines: ['Lanes swapped: {driver} on the left, {other} on the right.', 'Change of lanes. {driver} goes left, {other} goes right.']
    },
    {
      id: 'dragout',
      group: BEFORE,
      label: 'A racer is out before the run',
      vars: ['driver', 'reason'],
      lines: ['{driver} is out: {reason}.', 'No run for {driver}: {reason}.']
    },
    {
      id: 'dragclock',
      group: BEFORE,
      label: 'Ten seconds left to stage',
      vars: [],
      lines: ['Ten seconds to stage!', 'Ten seconds left on the shot clock!']
    },
    {
      id: 'dragredlight',
      group: RUN,
      label: 'Red light',
      vars: ['driver', 'early', 'rt', 'lane'],
      lines: ['Red light! {driver} leaves {early} too soon.', '{driver} goes red, by {early}!'],
      spare: ['Red light for {driver}!']
    },
    {
      id: 'dragmov',
      group: RUN,
      label: 'The winner and the margin of victory',
      vars: ['driver', 'other', 'margin'],
      lines: ['{driver} wins by {margin}.', '{driver} beats {other} by {margin}.'],
      spare: ['{driver} wins.']
    },
    {
      id: 'dragholeshot',
      group: RUN,
      label: 'A holeshot win (the slower car wins on the light)',
      vars: ['driver', 'other', 'margin'],
      lines: ['Holeshot! {driver} wins it on the light, by {margin}.', '{driver} wins on a holeshot. {other} was quicker, but late.'],
      spare: ['Holeshot! {driver} wins it on the light.']
    },
    {
      id: 'dragfoulwin',
      group: RUN,
      label: 'A win on a foul of the other car',
      vars: ['driver', 'other', 'reason'],
      lines: ['{driver} wins: {reason} for {other}.', 'The win goes to {driver}. {other}: {reason}.']
    },
    {
      id: 'dragdirector',
      group: RUN,
      label: 'A win by decision of the race director',
      vars: ['driver', 'other'],
      lines: ['The race director gives the win to {driver}.', '{driver} wins, by decision of the race director.']
    },
    {
      id: 'dragbye',
      group: RUN,
      label: 'A bye run',
      vars: ['driver'],
      lines: ['{driver} takes the bye run.', '{driver} is through on a bye.']
    },
    { id: 'dragnowin', group: RUN, label: 'A run without a winner', vars: [], lines: ['No winner this time.', 'Nobody wins this one.'] },
    {
      id: 'dragchanged',
      group: RUN,
      label: 'The race director changes the result',
      vars: ['driver'],
      lines: ['The result is changed: the win goes to {driver}.', 'Correction. {driver} gets the win.'],
      spare: ['The result is changed: no winner.']
    },
    {
      id: 'dragundo',
      group: RUN,
      label: 'The last result is taken back',
      vars: [],
      lines: ['The last result is taken back.', 'Correction: the last result does not count.']
    },
    {
      id: 'dragperfect',
      group: RUN,
      label: 'A perfect light (reaction under a thousandth)',
      vars: ['driver', 'rt'],
      lines: ['A perfect light for {driver}!', 'Perfect! {driver} leaves right on the green.']
    },
    {
      id: 'dragbreakout',
      group: RUN,
      label: 'Breakout (quicker than the dial-in)',
      vars: ['driver', 'et', 'dial'],
      lines: ['{driver} breaks out: {et} on a {dial} dial.', 'Too quick! {driver} runs {et} on a {dial} dial.']
    },
    {
      id: 'dragrecord',
      group: RUN,
      label: 'A new strip record',
      vars: ['driver', 'et'],
      lines: ['A new strip record! {driver}, {et}.', '{driver} breaks the strip record: {et}!']
    },
    {
      id: 'dragbest',
      group: RUN,
      label: "A racer's best run of the event",
      vars: ['driver', 'et'],
      lines: ['{driver} improves to {et}.', 'The best run so far for {driver}: {et}.'],
      defaultOn: false
    },
    {
      id: 'dragrun',
      group: RUN,
      label: 'The figures of a lane',
      vars: ['driver', 'rt', 'et', 'speed'],
      lines: ['{driver}: {rt} light, {et} at {speed}.', '{driver} runs {et} at {speed}, with a {rt} light.'],
      spare: ['{driver}: {rt} light, {et}.', '{driver} runs {et} at {speed}.', '{driver} runs {et}.']
    },
    {
      id: 'dragstop',
      group: STRIP,
      label: 'The run is stopped',
      vars: [],
      lines: ['Run stopped. Hands off the controllers.', 'Stop! The run is stopped.']
    },
    {
      id: 'dragrerun',
      group: STRIP,
      label: 'The pair runs again',
      vars: ['driver', 'other'],
      lines: ['We run that one again: {driver} and {other}.', '{driver} and {other} run again.'],
      spare: ['{driver} runs again.', 'We run that one again.']
    },
    {
      id: 'draglanecall',
      group: STRIP,
      label: 'A racer calls with the button at the strip',
      vars: ['driver', 'lane'],
      lines: ['{driver} calls. Please wait.', 'Hold the start: {driver} calls.'],
      spare: ['The {lane} lane calls. Please wait.']
    },
    {
      id: 'dragrepair',
      group: STRIP,
      label: 'A repair pause starts',
      vars: ['driver'],
      lines: ['Repair pause for {driver}.', '{driver} takes the repair pause.']
    },
    { id: 'dragresume', group: STRIP, label: 'The race goes on', vars: [], lines: ['We go on.', 'All clear. We go on.'] },
    {
      id: 'dragrain',
      group: STRIP,
      label: 'A rain delay (weather of the race)',
      vars: ['until'],
      lines: ['Rain delay. We go on at {until}.', 'Rain on the strip. We wait until {until}.']
    },
    {
      id: 'draglost',
      group: STRIP,
      label: 'The timing connection is lost',
      vars: [],
      lines: ['Timing connection lost. Please wait.', 'We have lost the timing. Please wait.']
    },
    {
      id: 'dragback',
      group: STRIP,
      label: 'The timing connection is back',
      vars: [],
      lines: ['Timing connection restored.', 'The timing is back.']
    },
    {
      id: 'dragno1',
      group: EVENT,
      label: 'A new No. 1 qualifier',
      vars: ['driver', 'et'],
      lines: ['{driver} is the new number one, with a {et}.', 'New number one: {driver}, {et}!']
    },
    {
      id: 'dragbump',
      group: EVENT,
      label: 'The bump spot changes',
      vars: ['driver', 'et', 'other'],
      lines: ['The bump spot is now {driver}, with a {et}.', '{driver} is on the bump spot: {et}.']
    },
    {
      id: 'dragqualyend',
      group: EVENT,
      label: 'Qualifying is over',
      vars: ['driver', 'et'],
      lines: ['Qualifying is over. {driver} is number one, with a {et}.', 'That was qualifying. Number one: {driver}, {et}!']
    },
    {
      id: 'dragroundwinner',
      group: EVENT,
      label: 'A round winner in the ladder',
      vars: ['driver', 'round'],
      lines: ['{driver} is through to the next round.', '{driver} moves on from {round}.']
    },
    {
      id: 'dragking',
      group: EVENT,
      label: 'A new King of the Hill',
      vars: ['driver'],
      lines: ['{driver} is the new King of the Hill!', 'A new king: {driver}!']
    },
    {
      id: 'dragkingstays',
      group: EVENT,
      label: 'The King of the Hill stays',
      vars: ['driver'],
      lines: ['{driver} stays King of the Hill.', '{driver} holds the hill.']
    },
    {
      id: 'dragscore',
      group: EVENT,
      label: 'The score of the match race',
      vars: ['driver', 'score'],
      lines: ['{driver} leads, {score}.', '{score} for {driver}.'],
      spare: ['It is {score}.']
    },
    {
      id: 'dragfinal',
      group: EVENT,
      label: 'The winner of the final (or the match race)',
      vars: ['driver'],
      lines: ['{driver} wins the final!', 'And the winner is {driver}!']
    },
    {
      id: 'dragover',
      group: EVENT,
      label: 'The event is over',
      vars: [],
      lines: ['That was the last run. Thanks for racing!', 'The event is over. Thank you, racers!']
    }
  ];
  const VARS: Record<string, string> = {
    rt: 'The reaction time, as spoken (minus for a red light)',
    et: 'The elapsed time, as spoken',
    speed: 'The trap speed in the speed unit of App Settings, as spoken',
    margin: 'The margin of victory, as spoken',
    dial: 'The dial-in, as spoken',
    otherdial: 'The dial-in of the other racer, as spoken',
    early: 'How much too soon the car left, as spoken',
    phase: 'What comes now, for example "the semi-final"',
    score: 'The score of the match race, for example "two one"',
    until: 'The time the rain delay ends',
    round: 'The round that was won, for example "the semi-final"',
    reason: 'Why the run was won (red light, breakout, deslot …)'
  };
  const SAMPLE: Record<string, string> = {
    rt: 'point zero four three',
    et: '1.087',
    speed: '24.6 miles per hour',
    margin: 'two hundredths',
    dial: '1.090',
    otherdial: '1.120',
    early: 'six thousandths',
    phase: 'the semi-final',
    score: 'two one',
    until: '20:30',
    round: 'the semi-final',
    reason: 'red light'
  };
  // join the announcer's list once (a page that loads the module again changes nothing)
  function register(a: typeof AnnouncerLib | null | undefined = A) {
    if (!a || !Array.isArray(a.CALLS)) return;
    for (const c of CALLS)
      if (!a.CALLS.some((x: { id: string }) => x.id === c.id)) (a.CALLS as SF.AnnouncerCall[]).push({ defaultOn: true, ...c });
    Object.assign(a.VARS, Object.fromEntries(Object.entries(VARS).filter(([k]) => !(k in a.VARS))));
    Object.assign(a.SAMPLE, Object.fromEntries(Object.entries(SAMPLE).filter(([k]) => !(k in a.SAMPLE))));
  }
  register();

  // ---- the numbers as spoken ----
  const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  // a reaction time: 0.043 → "point zero four three", -0.006 → "minus point zero zero six", 1.2 → "1.200"
  function speakRt(us: number | null | undefined) {
    if (!ok(us)) return '';
    const t = (Math.abs(us) / 1e6).toFixed(3);
    const words =
      t[0] === '0' // (as it is said: 0.9997 is 1.000)
        ? 'point ' +
          t
            .slice(2)
            .split('')
            .map(d => DIGITS[Number(d)])
            .join(' ')
        : t;
    return (us < 0 ? 'minus ' : '') + words;
  }
  const speakEt = (us: number | null | undefined) => (ok(us) ? (us / 1e6).toFixed(3) : '');
  const speakSpeed = (v: number | null | undefined, unit: SF.DragSpeedUnit = 'mph') =>
    ok(v) ? v.toFixed(1) + (unit === 'kmh' ? ' kilometres per hour' : ' miles per hour') : '';
  function speakMargin(us: number | null | undefined) {
    if (!ok(us)) return '';
    const s = Math.abs(us) / 1e6;
    if (s >= 1) return s.toFixed(2) + ' seconds';
    if (s >= 0.1) return s.toFixed(3) + ' seconds';
    const h = Math.round(s * 100);
    if (h >= 1 && Math.abs(s * 100 - h) < 0.2) return h === 1 ? 'one hundredth' : DIGITS[h] ? DIGITS[h] + ' hundredths' : h + ' hundredths';
    const th = Math.round(s * 1000);
    return th <= 1 ? 'a thousandth' : (DIGITS[th] || th) + ' thousandths';
  }
  const REASON: Record<string, string> = {
    redLight: 'red light',
    breakout: 'breakout',
    deslot: 'deslot',
    noShow: 'no-show',
    dq: 'disqualification'
  };

  // why a racer is out before the tree, as said (run.ts disqualify)
  const OUT: Record<string, string> = {
    shotClock: 'not staged in time',
    prestageLimit: 'too long in the prestage beam',
    stageLimit: 'too long in the stage beam',
    overshoot: 'rolled through the beams',
    courtesy: 'staged before the other car was in',
    'no-show': 'no-show'
  };
  type Call = { call: string; vars: Record<string, string> };
  type LaneSnap = {
    entry?: { name?: string };
    prestaged?: boolean;
    staged?: boolean;
    red?: boolean;
    finished?: boolean;
    dq?: boolean;
    dqWhy?: string | null;
    noShow?: boolean;
    rt?: number | null;
  };
  type RunSnap = { state: string; treeStart?: number | null; lanes: Partial<Record<Drag.Lane, LaneSnap>> } | null;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const laneWord = (l: Drag.Lane) => (l === 'L' ? 'left' : 'right');
  // the calls between two snapshots of the same run (prev null: the run just started)
  function observe(prev: RunSnap, cur: RunSnap): Call[] {
    if (!cur) return [];
    const out: Call[] = [];
    const present = LANES.filter(l => cur.lanes[l]);
    const was = (l: Drag.Lane) => (prev && prev.lanes[l]) || {};
    const name = (l: Drag.Lane) => String((cur.lanes[l]!.entry && cur.lanes[l]!.entry!.name) || '');
    const allStaged = present.length > 0 && present.every(l => cur.lanes[l]!.staged);
    const staging = ['called', 'prestage', 'staged', 'armed'].includes(cur.state);
    if (staging && !allStaged)
      for (const l of present) {
        const c = cur.lanes[l]!,
          p = was(l);
        if (c.staged && !p.staged) out.push({ call: 'dragstaged', vars: { driver: name(l), lane: laneWord(l) } });
        else if (c.prestaged && !p.prestaged && !c.staged)
          out.push({ call: 'dragprestaged', vars: { driver: name(l), lane: laneWord(l) } });
      }
    if (cur.treeStart !== null && cur.treeStart !== undefined)
      for (const l of present) {
        const c = cur.lanes[l]!;
        if (c.red && !was(l).red)
          out.push({
            call: 'dragredlight',
            vars: { driver: name(l), rt: speakRt(c.rt), early: ok(c.rt) && c.rt < 0 ? speakMargin(c.rt) : '', lane: laneWord(l) }
          });
      }
    if (staging)
      for (const l of present) {
        const c = cur.lanes[l]!;
        if ((c.dq || c.noShow) && !was(l).dq && !was(l).noShow)
          out.push({ call: 'dragout', vars: { driver: name(l), reason: c.noShow ? 'no-show' : OUT[c.dqWhy || ''] || 'disqualified' } });
      }
    if (cur.state === 'aborted' && prev && !['aborted', 'judged'].includes(prev.state)) out.push({ call: 'dragstop', vars: {} });
    return out;
  }
  // the moments of a run for the ambient sounds of the audio set, by the event names Announcer.AMBIENT listens to: the pair is called (prerace), the
  // tree goes green (lightsout), a car crosses the finish line (lapdone), the run is stopped (redflag). verdictAmbients(): the run is judged.
  function ambients(prev: RunSnap, cur: RunSnap): string[] {
    if (!cur) return [];
    const was = prev ? prev.state : '',
      out: string[] = [];
    if (cur.state === 'aborted') return ['tree', 'running'].includes(was) ? ['redflag', 'finished'] : [];
    if (['', 'judged', 'aborted'].includes(was) && ['called', 'prestage', 'staged'].includes(cur.state)) out.push('prerace');
    if (cur.state === 'running' && was === 'tree') out.push('lightsout');
    for (const l of LANES)
      if (cur.lanes[l] && cur.lanes[l]!.finished && prev && prev.lanes[l] && !prev.lanes[l]!.finished) out.push('lapdone');
    return out;
  }
  function verdictAmbients(v: Drag.Verdict | null): string[] {
    if (!v) return [];
    const fouls = LANES.flatMap(l => (v.perLane[l] ? v.perLane[l]!.fouls : []));
    return [
      'finished',
      ...(fouls.includes('dq') ? ['disqualified'] : fouls.some(f => ['redLight', 'breakout', 'deslot'].includes(f)) ? ['penalty'] : []),
      ...(v.winner && !v.rerun ? ['winner'] : [])
    ];
  }
  const noteAmbients = (notes: { kind: string }[]): string[] => (notes.some(n => n.kind === 'newNo1') ? ['fastestlap'] : []);
  // is this the quiet part (every lane staged, the tree not over yet)?
  function quiet(cur: RunSnap) {
    if (!cur) return false;
    const present = LANES.filter(l => cur.lanes[l]);
    if (cur.state === 'tree') return true;
    return (cur.state === 'staged' || cur.state === 'armed') && present.every(l => cur.lanes[l]!.staged);
  }
  // the calls of a judged run; names by lane; unit: the speed unit of the race; o: the strip record before this run, and the best run of every
  // lane's racer in this event before it (µs, null: none yet)
  function verdictCalls(
    v: Drag.Verdict | null,
    names: Partial<Record<Drag.Lane, string>>,
    unit: SF.DragSpeedUnit = 'mph',
    o: { recordUs?: number | null; best?: Partial<Record<Drag.Lane, number | null>> } = {}
  ): Call[] {
    if (!v) return [];
    const out: Call[] = [];
    const nm = (l: Drag.Lane | null) => (l ? names[l] || '' : '');
    const news: Call[] = []; // (after who won)
    const both = LANES.every(l => v.perLane[l] && v.perLane[l]!.fouls.includes('breakout')); // (the smaller breakout wins)
    let top: Drag.Lane | null = null; // (two records in one run: the quicker one counts)
    if (ok(o.recordUs))
      for (const l of LANES) {
        const p = v.perLane[l];
        if (p && names[l] && !p.fouls.length && ok(p.et) && p.et < o.recordUs && (!top || p.et < v.perLane[top]!.et!)) top = l;
      }
    if (top) news.push({ call: 'dragrecord', vars: { driver: nm(top), et: speakEt(v.perLane[top]!.et) } });
    for (const l of LANES) {
      const p = v.perLane[l];
      if (!p || !names[l]) continue;
      const was = o.best && o.best[l];
      if (l !== top && !p.fouls.length && ok(p.et) && ok(was) && p.et < was)
        news.push({ call: 'dragbest', vars: { driver: nm(l), et: speakEt(p.et) } });
      if (ok(p.rt) && p.rt >= 0 && p.rt < 1000) news.push({ call: 'dragperfect', vars: { driver: nm(l), rt: speakRt(p.rt) } });
      if (p.fouls.includes('breakout') && !both)
        news.push({ call: 'dragbreakout', vars: { driver: nm(l), et: speakEt(p.et), dial: speakEt(p.dialUs) } });
    }
    const w = v.winner,
      lo = w ? (w === 'L' ? 'R' : 'L') : null;
    if (w && v.reason === 'bye') out.push({ call: 'dragbye', vars: { driver: nm(w) } });
    else if (w && v.reason === 'holeshot')
      out.push({ call: 'dragholeshot', vars: { driver: nm(w), other: nm(lo), margin: speakMargin(v.mov && v.mov.us) } });
    else if (w && v.reason === 'faster' && v.perLane[lo!])
      out.push({ call: 'dragmov', vars: { driver: nm(w), other: nm(lo), margin: speakMargin(v.mov && v.mov.us) } });
    else if (w && REASON[v.reason])
      out.push({
        call: 'dragfoulwin',
        vars: { driver: nm(w), other: nm(lo), reason: both && v.reason === 'breakout' ? 'the bigger breakout' : REASON[v.reason] }
      });
    else if (w) out.push({ call: 'dragdirector', vars: { driver: nm(w), other: nm(lo) } });
    else if (!v.rerun && v.reason !== 'rerun' && names.L && names.R) out.push({ call: 'dragnowin', vars: {} });
    out.push(...news);
    for (const l of LANES) {
      const p = v.perLane[l];
      if (!p || !names[l] || !ok(p.et)) continue;
      out.push({
        call: 'dragrun',
        vars: {
          driver: nm(l),
          rt: speakRt(p.rt),
          et: speakEt(p.et),
          speed: speakSpeed(p.speed && (unit === 'kmh' ? p.speed.realKmh : p.speed.realMph), unit)
        }
      });
    }
    return out;
  }
  // the calls of the event after an accepted run (DragSession.accept notes); nameOf: entry id → name
  type Match = { a: string; b: string; bestOf: number; wins: Record<string, number> };
  type Pair = {
    step: string;
    round: number | null;
    session: number | null;
    lanes: Partial<Record<Drag.Lane, string | null>>;
    dials: Partial<Record<Drag.Lane, number | null>>;
    label: string;
    chooser: string | null;
  };
  // a round in a sentence: "the semi-final", "round 1"
  const roundWord = (name: unknown) => {
    const s = String(name || '').toLowerCase();
    return !s ? 'the round' : /^round \d/.test(s) ? s : 'the ' + s;
  };
  // what a pair belongs to, in words, and a key that changes when something new begins
  function phaseOf(p: Pair): { key: string; words: string } {
    const part = String(p.label || '').split(' · ')[1] || '';
    const n = p.session || p.round || 0;
    const words: Record<string, string> = {
      testTune: 'test and tune',
      qualifying: 'qualifying session ' + n,
      proxy: 'proxy round ' + n,
      koth: 'King of the Hill',
      match: 'the match race'
    };
    // (test and tune goes on round after round: that is no news)
    return { key: p.step + ':' + (p.step === 'testTune' ? '' : n), words: words[p.step] || roundWord(part) };
  }
  // the calls when a pair is called: what begins (was: the key of the pair before), who comes to the strip, lane choice, the dial-ins, who is next
  function pairCalls(p: Pair, next: Pair | null, was: string, nameOf: (id: string) => string): Call[] {
    const nm = (x: Pair, l: Drag.Lane) => (x.lanes[l] ? nameOf(x.lanes[l]!) : '');
    const a = nm(p, 'L'),
      b = nm(p, 'R'),
      ph = phaseOf(p),
      out: Call[] = [];
    if (ph.key !== was) out.push({ call: 'dragphase', vars: { phase: ph.words } });
    if (a || b) out.push({ call: 'dragcall', vars: { driver: a || b, other: a && b ? b : '' } });
    if (next && (nm(next, 'L') || nm(next, 'R'))) out.push(deck(nm(next, 'L'), nm(next, 'R')));
    if (p.chooser && a && b)
      out.push({ call: 'draglanechoice', vars: { driver: nameOf(p.chooser), lane: laneWord(p.lanes.L === p.chooser ? 'L' : 'R') } });
    const da = speakEt(p.dials.L),
      db = speakEt(p.dials.R);
    if ((a && da) || (b && db))
      out.push({
        call: 'dragdial',
        vars:
          a && da
            ? { driver: a, dial: da, other: b && db ? b : '', otherdial: b && db ? db : '' }
            : { driver: b, dial: db, other: '', otherdial: '' }
      });
    return out;
  }
  const deck = (a: string, b: string): Call => ({ call: 'dragondeck', vars: { driver: a || b, other: a && b ? b : '' } });
  // the score of a match race that is not decided yet
  function scoreCall(m: Match, nameOf: (id: string) => string): Call | null {
    const x = m.wins[m.a] || 0,
      y = m.wins[m.b] || 0,
      hi = Math.max(x, y),
      need = Math.ceil(m.bestOf / 2);
    if (!hi || hi >= need) return null;
    const w = (n: number) => DIGITS[n] || String(n);
    return x === y
      ? { call: 'dragscore', vars: { driver: '', score: w(x) + ' all' } }
      : { call: 'dragscore', vars: { driver: nameOf(x > y ? m.a : m.b), score: w(hi) + ' ' + w(Math.min(x, y)) } };
  }
  function noteCalls(
    notes: { kind: string; [k: string]: unknown }[],
    nameOf: (id: string) => string,
    o: { match?: Match | null; pair?: Pair | null; pole?: { entryId: string; et: number } | null } = {}
  ): Call[] {
    const out: Call[] = [];
    for (const n of notes) {
      const who = typeof n.entryId === 'string' ? nameOf(n.entryId) : '';
      if (n.kind === 'newNo1' && who) out.push({ call: 'dragno1', vars: { driver: who, et: speakEt(n.et as number) } });
      else if (n.kind === 'bump' && who)
        out.push({
          call: 'dragbump',
          vars: { driver: who, et: speakEt(n.et as number), other: typeof n.out === 'string' ? nameOf(n.out) : '' }
        });
      else if (n.kind === 'roundWinner' && who) out.push({ call: 'dragroundwinner', vars: { driver: who, round: roundWord(n.roundName) } });
      else if (n.kind === 'newKing' && who) out.push({ call: 'dragking', vars: { driver: who } });
      else if (n.kind === 'kingStays' && who) out.push({ call: 'dragkingstays', vars: { driver: who } });
      else if (n.kind === 'result' && n.step === 'match' && n.winner && o.match) {
        const c = scoreCall(o.match, nameOf);
        if (c) out.push(c);
      } else if (n.kind === 'rerun') {
        const a = o.pair && o.pair.lanes.L ? nameOf(o.pair.lanes.L) : '',
          b = o.pair && o.pair.lanes.R ? nameOf(o.pair.lanes.R) : '';
        out.push({ call: 'dragrerun', vars: { driver: a || b, other: a && b ? b : '' } });
      } else if (n.kind === 'step') {
        // (the end of qualifying names the number one: not a second time as news)
        if (o.pole) {
          const i = out.findIndex(c => c.call === 'dragno1');
          if (i >= 0) out.splice(i, 1);
          out.push({ call: 'dragqualyend', vars: { driver: nameOf(o.pole.entryId), et: speakEt(o.pole.et) } });
        }
        if (n.done) out.push({ call: 'dragover', vars: {} });
      } else if ((n.kind === 'final' || n.kind === 'champion') && who) {
        if (!out.some(c => c.call === 'dragfinal')) out.push({ call: 'dragfinal', vars: { driver: who } });
      } else if (n.kind === 'onDeck' && n.pair) {
        const p = n.pair as { lanes: Partial<Record<Drag.Lane, string | null>> };
        const a = p.lanes.L ? nameOf(p.lanes.L) : '',
          b = p.lanes.R ? nameOf(p.lanes.R) : '';
        if (a || b) out.push(deck(a, b));
      }
    }
    return out;
  }

  const api = {
    CALLS,
    VARS,
    SAMPLE,
    register,
    observe,
    quiet,
    ambients,
    verdictAmbients,
    noteAmbients,
    verdictCalls,
    noteCalls,
    pairCalls,
    phaseOf,
    speakRt,
    speakEt,
    speakSpeed,
    speakMargin
  };
  root.DragCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragCalls: typeof DragCallsLib;
