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
    EVENT = 'The event';
  const CALLS: SF.AnnouncerCall[] = [
    {
      id: 'dragondeck',
      group: BEFORE,
      label: 'On deck: the next pair',
      vars: ['driver', 'other'],
      lines: ['On deck: {driver} and {other}.']
    },
    { id: 'dragprestaged', group: BEFORE, label: 'A car is prestaged', vars: ['driver', 'lane'], lines: ['{driver} is prestaged.'] },
    {
      id: 'dragstaged',
      group: BEFORE,
      label: 'A car is staged (the first of the pair)',
      vars: ['driver', 'lane'],
      lines: ['{driver} is staged.']
    },
    {
      id: 'dragredlight',
      group: RUN,
      label: 'Red light',
      vars: ['driver', 'rt', 'lane'],
      lines: ['Red light! {driver} by {rt}.', '{driver} went red, {rt}.']
    },
    {
      id: 'dragperfect',
      group: RUN,
      label: 'A perfect light (reaction under a thousandth)',
      vars: ['driver', 'rt'],
      lines: ['A perfect light for {driver}!']
    },
    {
      id: 'dragbreakout',
      group: RUN,
      label: 'Breakout (quicker than the dial-in)',
      vars: ['driver', 'et', 'dial'],
      lines: ['{driver} breaks out: {et} on a {dial} dial.']
    },
    {
      id: 'dragholeshot',
      group: RUN,
      label: 'A holeshot win (the slower car wins on the light)',
      vars: ['driver', 'other', 'margin'],
      lines: ['Holeshot! {driver} takes it on the light by {margin}.']
    },
    {
      id: 'dragmov',
      group: RUN,
      label: 'The winner and the margin of victory',
      vars: ['driver', 'other', 'margin'],
      lines: ['{driver} wins by {margin}.']
    },
    {
      id: 'dragfoulwin',
      group: RUN,
      label: 'A win on a foul of the other car',
      vars: ['driver', 'other', 'reason'],
      lines: ['{driver} wins: {reason} for {other}.']
    },
    { id: 'dragbye', group: RUN, label: 'A bye run', vars: ['driver'], lines: ['{driver} takes the bye run.'] },
    {
      id: 'dragrun',
      group: RUN,
      label: 'The run announce of a lane',
      vars: ['driver', 'rt', 'et', 'speed'],
      lines: ['{driver}: {rt} light, {et} at {speed}.']
    },
    {
      id: 'dragno1',
      group: EVENT,
      label: 'A new No. 1 qualifier',
      vars: ['driver', 'et'],
      lines: ['{driver} is the new number one qualifier with a {et}.']
    },
    {
      id: 'dragbump',
      group: EVENT,
      label: 'The bump spot changes',
      vars: ['driver', 'et', 'other'],
      lines: ['The bump spot is now {driver} with a {et}.']
    },
    {
      id: 'dragroundwinner',
      group: EVENT,
      label: 'A round winner in the ladder',
      vars: ['driver', 'round'],
      lines: ['{driver} goes on from the {round}.']
    },
    {
      id: 'dragfinal',
      group: EVENT,
      label: 'The winner of the final (or the match race)',
      vars: ['driver'],
      lines: ['{driver} wins the final!', 'And the winner is {driver}!']
    }
  ];
  const VARS: Record<string, string> = {
    rt: 'The reaction time, as spoken (minus for a red light)',
    et: 'The elapsed time, as spoken',
    speed: 'The trap speed in miles per hour, as spoken',
    margin: 'The margin of victory, as spoken',
    dial: 'The dial-in, as spoken',
    round: 'The round that was won, for example "semi-final"',
    reason: 'Why the run was won (red light, breakout, deslot …)'
  };
  const SAMPLE: Record<string, string> = {
    rt: 'point zero four three',
    et: '1.087',
    speed: '24.6 miles per hour',
    margin: 'two hundredths',
    dial: '1.090',
    round: 'semi-final',
    reason: 'red light'
  };
  // join the announcer's list once (a page that loads the module again changes nothing)
  function register(a: typeof AnnouncerLib | null | undefined = A) {
    if (!a || !Array.isArray(a.CALLS)) return;
    for (const c of CALLS)
      if (!a.CALLS.some((x: { id: string }) => x.id === c.id)) (a.CALLS as SF.AnnouncerCall[]).push({ ...c, defaultOn: true });
    Object.assign(a.VARS, Object.fromEntries(Object.entries(VARS).filter(([k]) => !(k in a.VARS))));
    Object.assign(a.SAMPLE, Object.fromEntries(Object.entries(SAMPLE).filter(([k]) => !(k in a.SAMPLE))));
  }
  register();

  // ---- the numbers as spoken ----
  const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  // a reaction time: 0.043 → "point zero four three", -0.006 → "minus point zero zero six", 1.2 → "1.200"
  function speakRt(us: number | null | undefined) {
    if (!ok(us)) return '';
    const s = Math.abs(us) / 1e6;
    const t = s.toFixed(3);
    const words =
      s < 1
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
  const speakSpeed = (mph: number | null | undefined) => (ok(mph) ? mph.toFixed(1) + ' miles per hour' : '');
  function speakMargin(us: number | null | undefined) {
    if (!ok(us)) return '';
    const s = Math.abs(us) / 1e6;
    if (s >= 1) return s.toFixed(2) + ' seconds';
    if (s >= 0.1) return s.toFixed(3) + ' seconds';
    const h = Math.round(s * 100);
    if (h >= 1 && Math.abs(s * 100 - h) < 0.2) return h === 1 ? 'one hundredth' : DIGITS[h] ? DIGITS[h] + ' hundredths' : h + ' hundredths';
    const th = Math.round(s * 1000);
    return th <= 1 ? 'a thousandth' : th + ' thousandths';
  }
  const REASON: Record<string, string> = {
    redLight: 'red light',
    breakout: 'breakout',
    deslot: 'deslot',
    noShow: 'no-show',
    dq: 'disqualification'
  };

  type Call = { call: string; vars: Record<string, string> };
  type LaneSnap = {
    entry?: { name?: string };
    prestaged?: boolean;
    staged?: boolean;
    red?: boolean;
    finished?: boolean;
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
        if (c.red && !was(l).red) out.push({ call: 'dragredlight', vars: { driver: name(l), rt: speakRt(c.rt), lane: laneWord(l) } });
      }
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
  // the calls of a judged run; names by lane
  function verdictCalls(v: Drag.Verdict | null, names: Partial<Record<Drag.Lane, string>>): Call[] {
    if (!v) return [];
    const out: Call[] = [];
    const nm = (l: Drag.Lane | null) => (l ? names[l] || '' : '');
    for (const l of LANES) {
      const p = v.perLane[l];
      if (!p || !names[l]) continue;
      if (ok(p.rt) && p.rt >= 0 && p.rt < 1000) out.push({ call: 'dragperfect', vars: { driver: nm(l), rt: speakRt(p.rt) } });
      if (p.fouls.includes('breakout'))
        out.push({ call: 'dragbreakout', vars: { driver: nm(l), et: speakEt(p.et), dial: speakEt(p.dialUs) } });
    }
    const w = v.winner,
      lo = w ? (w === 'L' ? 'R' : 'L') : null;
    if (w && v.reason === 'bye') out.push({ call: 'dragbye', vars: { driver: nm(w) } });
    else if (w && v.reason === 'holeshot')
      out.push({ call: 'dragholeshot', vars: { driver: nm(w), other: nm(lo), margin: speakMargin(v.mov && v.mov.us) } });
    else if (w && v.reason === 'faster' && v.perLane[lo!])
      out.push({ call: 'dragmov', vars: { driver: nm(w), other: nm(lo), margin: speakMargin(v.mov && v.mov.us) } });
    else if (w && REASON[v.reason]) out.push({ call: 'dragfoulwin', vars: { driver: nm(w), other: nm(lo), reason: REASON[v.reason] } });
    for (const l of LANES) {
      const p = v.perLane[l];
      if (!p || !names[l] || !ok(p.et)) continue;
      out.push({
        call: 'dragrun',
        vars: { driver: nm(l), rt: speakRt(p.rt), et: speakEt(p.et), speed: speakSpeed(p.speed && p.speed.realMph) }
      });
    }
    return out;
  }
  // the calls of the event after an accepted run (DragSession.accept notes); nameOf: entry id → name
  function noteCalls(notes: { kind: string; [k: string]: unknown }[], nameOf: (id: string) => string): Call[] {
    const out: Call[] = [];
    for (const n of notes) {
      const who = typeof n.entryId === 'string' ? nameOf(n.entryId) : '';
      if (n.kind === 'newNo1' && who) out.push({ call: 'dragno1', vars: { driver: who, et: speakEt(n.et as number) } });
      else if (n.kind === 'bump' && who)
        out.push({
          call: 'dragbump',
          vars: { driver: who, et: speakEt(n.et as number), other: typeof n.out === 'string' ? nameOf(n.out) : '' }
        });
      else if (n.kind === 'roundWinner' && who)
        out.push({ call: 'dragroundwinner', vars: { driver: who, round: String(n.roundName || 'round').toLowerCase() } });
      else if ((n.kind === 'final' || n.kind === 'champion') && who) {
        if (!out.some(c => c.call === 'dragfinal')) out.push({ call: 'dragfinal', vars: { driver: who } });
      } else if (n.kind === 'onDeck' && n.pair) {
        const p = n.pair as { lanes: Partial<Record<Drag.Lane, string | null>> };
        const a = p.lanes.L ? nameOf(p.lanes.L) : '',
          b = p.lanes.R ? nameOf(p.lanes.R) : '';
        if (a || b) out.push({ call: 'dragondeck', vars: { driver: a || b, other: a && b ? b : '' } });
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
