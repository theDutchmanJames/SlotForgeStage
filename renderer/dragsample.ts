// The sample race of the previews and of Try it in the Layout Editor (SlotForge Stage, UI-SPEC WP3): a real event of eight racers in the drag
// session (qualifying, then the ladder), driven by the simulator's beams with fixed figures. Nothing is typed in by hand: what a preview shows is
// what the race screen would show. play({ moment, t }) gives the frame of a pair at a moment, t ms further on.
const DragSampleLib = (function (root: any) {
  // any: the page's window or Node's globalThis; the drag modules are read from it by name
  const node = typeof module !== 'undefined';
  const mod = (file: string, name: string) => (node ? require!('./' + file + '.js') : root[name]);
  const Ses = (): typeof DragSessionLib => mod('drag/session', 'DragSession'),
    Sim = (): typeof DragSimLib => mod('drag/sim', 'DragSim'),
    Prof = (): typeof DragProfileLib => mod('drag/profile', 'DragProfile'),
    Fr = (): typeof DragFrameLib => mod('dragframe', 'DragFrame'),
    DD = (): typeof DragDataLib => mod('dragdata', 'DragData');
  type Session = ReturnType<typeof DragSessionLib.create>;
  type Fixed = { rt: number; et: number; deslotAt?: number | null };
  // name, car, RT and ET in ms (a 1/24 Pro Stock car on a 1/8-mile strip, 8.4 m); the splits and the trap speed follow from the ET on the curve of
  // the simulator, so the figures of a slip agree with each other
  const RACERS: [string, string, number, number][] = [
    ['Pieter Jansen', "'69 Camaro", 41, 1076],
    ['Sanne de Vries', "'72 Vega", 71, 1081],
    ['Lotte Visser', "'70 Cuda", 48, 1079],
    ['Jeroen Bakker', "'69 Camaro", 43, 1087],
    ['Bram Mulder', "'68 Dart", 55, 1090],
    ['Eva de Boer', "'71 Duster", 52, 1093],
    ['Tom Hendriks', "'67 Nova", 63, 1101],
    ['Noor Peters', "'66 Chevelle", 58, 1110]
  ];
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '-');
  const entrants = () =>
    RACERS.map(([name, car], i) => ({
      id: slug(name),
      name,
      car,
      driverId: slug(name),
      carId: 'car-' + slug(name),
      classId: 'ps',
      dialUs: (RACERS[i][3] + 4) * 1000,
      tyreSetId: 'b'
    }));
  const MAKES = ['Chevrolet', 'Chevrolet', 'Plymouth', 'Chevrolet', 'Dodge', 'Plymouth', 'Chevrolet', 'Chevrolet'];
  const CARS = RACERS.map(([name], i) => ({
    id: 'car-' + slug(name),
    manufacturer: MAKES[i],
    raceClass: 'ps',
    tyreSets: [{ id: 'b', compound: 'soft', passes: 24, life: 60 - i * 3, mounted: 'yes' }]
  }));
  // (for the widgets of the racer and the team)
  const DRIVERS = RACERS.map(([name], i) => ({ id: slug(name), flag: 'nl', team: 'team-' + (i % 2) }));
  const TEAMS = [
    { id: 'team-0', name: 'Red Light Racing' },
    { id: 'team-1', name: 'Garage 402' }
  ];
  const CLASSES = [{ id: 'ps', name: 'Pro Stock' }];
  const LABELS: Record<Drag.Lane, string> = { L: 'L', R: 'R' };
  const S1 = 1000000;
  const figures = (id: string | null | undefined, round: number): Fixed => {
    const i = Math.max(
        0,
        RACERS.findIndex(r => slug(r[0]) === id)
      ),
      r = RACERS[i];
    return {
      rt: (r[2] + ((round * 7 + i * 3) % 9) - 4) * 1000 + 100 * i,
      et: (r[3] + ((round * 5 + i * 7) % 13) - 4) * 1000 + 100 * ((round * 3 + i) % 10)
    };
  };

  // drives the pair the session is at, from its call at t0, up to `until` (absolute, µs; none: to the verdict). The cars stage, the director starts
  // the tree, the beams come in; the moments are given back.
  function drive(ses: Session, t0: number, fixed: Partial<Record<Drag.Lane, Fixed>>, until = Infinity) {
    const sim = Sim(),
      rnd = sim.rng(7),
      q: { at: number; go?: boolean; open?: boolean; deslot?: Drag.Lane; ev?: Drag.SensorEvent }[] = [];
    const add = (x: (typeof q)[number]) => {
      q.push(x);
      q.sort((a, b) => a.at - b.at);
    };
    const mark: { green: number; tree: number; end: number } = { green: t0, tree: t0, end: t0 };
    const take = (cmds: Drag.Command[]) => {
      for (const c of cmds)
        if (c.cmd === 'tree') {
          mark.tree = c.start;
          for (const l of ['L', 'R'] as Drag.Lane[]) {
            const g = c.greens[l],
              f = fixed[l],
              id = ses.plan && ses.plan.lanes[l];
            if (g === undefined || !f || !id) continue;
            mark.green = Math.max(mark.green, g);
            const sp = sim.pass(sim.car({ entry: { id }, etUs: f.et, s60Us: Math.round(f.et * 0.361) }), ses.strip, l, rnd, {
              rt: f.rt,
              et: f.et,
              deslotAt: f.deslotAt ?? null,
              noShow: false
            });
            for (const ev of sim.passEvents(sp, ses.strip, l, Math.max(c.start + 1000, g + f.rt))) add({ at: ev.us, ev });
            if (sp.deslotAt !== null) add({ at: g + f.rt + sp.deslotAt + 250000, deslot: l });
          }
        }
    };
    take(ses.call(t0));
    if (ses.run && ses.run.state === 'called') take(ses.startStaging(t0));
    if (!ses.plan) return mark;
    const at: Record<Drag.Lane, [number, number]> = { L: [1.2, 0.9], R: [1.7, 1.1] };
    for (const l of ['L', 'R'] as Drag.Lane[])
      if (ses.plan.lanes[l]) for (const ev of sim.stagingEvents(ses.strip, l, t0 + at[l][0] * S1, at[l][1] * S1)) add({ at: ev.us, ev });
    add({ at: t0 + 3.8 * S1, go: true });
    for (let guard = 0; guard < 3000 && ses.run && !ses.judge(); guard++) {
      const nx = ses.next(),
        first = q[0];
      if (!first && nx === null) break;
      const t = first && (nx === null || first.at <= nx) ? first.at : nx!;
      if (t > until) break;
      if (first && first.at <= t) {
        q.shift();
        if (first.ev) take(ses.sensor(first.ev));
        else if (first.go) take(ses.go(first.at, { force: true }));
        else if (first.deslot) take(ses.deslot(first.deslot, first.at));
      } else {
        const c = ses.tick(t);
        take(c);
        if (!c.length && ses.next() === nx && !first) break;
      }
      mark.end = t;
    }
    return mark;
  }

  type Variant = 'normal' | 'pro' | 'red' | 'breakout' | 'rerun';
  const base: Record<string, { state: unknown; t: number }> = {};
  function session(kind: 'ladder' | 'bracket', state: unknown, tree: 'full' | 'pro') {
    const DEF = Prof().DEFAULTS;
    return Ses().create({
      kind,
      steps: ['qualifying', kind],
      opts: DD().setupOpts({ sessionType: kind, qualifySessions: 2, fieldSize: '8', dialsBy: 'racer' }),
      profile: Prof().clean({
        ...DEF,
        name: kind === 'bracket' ? 'Bracket' : 'Pro Stock',
        tree,
        breakout: kind === 'bracket',
        handicap: kind === 'bracket' ? 'dial' : 'none',
        startBy: 'director'
      }),
      strip: DD().stripOf({ id: 'club', name: 'Clubhouse Strip', scale: '1:24', timedFt: '660' }),
      entrants: entrants() as never,
      lanes: ['L', 'R'],
      name: 'Club Night',
      state: (state ? JSON.parse(JSON.stringify(state)) : null) as never
    });
  }
  // the event up to the pair the preview is about: qualifying and the first pair of the round are run
  function upTo(kind: 'ladder' | 'bracket') {
    if (base[kind]) return base[kind];
    const ses = session(kind, null, 'full');
    let t = S1;
    ses.setConditions({ trackC: 24, airC: 21, humidity: 48, prep: 'compound' });
    for (let i = 0; i < 9; i++) {
      const p = ses.upcoming(1)[0];
      if (!p) break;
      const m = drive(ses, t, { L: figures(p.lanes.L, i), R: figures(p.lanes.R, i) });
      t = m.end + S1;
      if (ses.judge()) ses.accept(t);
      t += 20 * S1;
    }
    return (base[kind] = { state: ses.state, t });
  }
  const ctx = (now: number, more: Partial<SF.DragFrameContext> = {}): SF.DragFrameContext => ({
    labels: LABELS,
    now,
    cars: CARS,
    drivers: DRIVERS,
    teams: TEAMS,
    classes: CLASSES,
    condAt: '19:40',
    recordUs: 1071200,
    recordName: 'Pieter Jansen',
    club: 'SlotForge Club',
    ...more
  });

  // the moments of the bar in the Layout Editor, in the order of a run
  const MOMENTS: [string, string][] = [
    ['called', 'Pair called'],
    ['prestage', 'Prestage'],
    ['staged', 'Staged'],
    ['tree', 'Tree'],
    ['green', 'Green'],
    ['finish', 'Finish'],
    ['red', 'Red light'],
    ['breakout', 'Breakout'],
    ['rerun', 'Rerun']
  ];
  const variantOf = (moment: string, tree?: string): Variant =>
    moment === 'red' || moment === 'breakout' || moment === 'rerun' ? moment : tree === 'pro' ? 'pro' : 'normal';
  const marks: Record<string, { green: number; tree: number; end: number; t0: number }> = {};
  function fixedOf(v: Variant, ses: Session): Partial<Record<Drag.Lane, Fixed>> {
    const p = ses.upcoming(1)[0],
      L = figures(p && p.lanes.L, 3),
      R = figures(p && p.lanes.R, 3);
    // the pair of the drawings: the left lane has the better light, the right lane the quicker car
    if ((v === 'normal' || v === 'pro') && ses.profile.handicap === 'none')
      return { L: { rt: 43000, et: 1087400 }, R: { rt: 71000, et: 1081200 } };
    if (v === 'red') return { L: { rt: -8000, et: L.et }, R };
    if (v === 'breakout' || v === 'normal' || v === 'pro') {
      const e = p && ses.entry(p.lanes.R);
      return {
        L: { rt: 48000, et: (((p && ses.entry(p.lanes.L)) || {}).dialUs || L.et) + 6200 },
        R: { rt: 39000, et: ((e && e.dialUs) || R.et) + (v === 'breakout' ? -3700 : 4400) }
      };
    }
    return { L, R };
  }
  // which sample race suits a layout: with dial-ins when it shows them
  const kindOf = (l: { widgets?: { type: string }[] } | null | undefined): 'ladder' | 'bracket' =>
    ((l && l.widgets) || []).some(w => w.type === 'drdial') ? 'bracket' : 'ladder';
  // the frame of the sample pair: moment (MOMENTS), t (ms since that moment), tree ('full' or 'pro')
  function play(o: { moment?: string; t?: number; tree?: string; kind?: 'ladder' | 'bracket' } = {}) {
    const moment = o.moment || 'finish',
      v = variantOf(moment, o.tree),
      kind = v === 'breakout' || o.kind === 'bracket' ? 'bracket' : 'ladder',
      b = upTo(kind),
      key = v + '|' + (o.tree || '') + '|' + kind;
    const tree = o.tree === 'pro' ? 'pro' : 'full';
    if (!marks[key]) {
      const s = session(kind, b.state, tree);
      marks[key] = { ...drive(s, b.t, fixedOf(v, s)), t0: b.t };
    }
    const m = marks[key];
    const from: Record<string, number> = {
      called: m.t0 + 200000,
      prestage: m.t0 + 1800000,
      staged: m.t0 + 3000000,
      tree: m.tree,
      green: m.green + 60000,
      finish: m.end + 1000
    };
    const now = Math.round((from[moment] ?? m.end + 1000) + (Number(o.t) || 0) * 1000);
    const ses = session(kind, b.state, tree);
    drive(ses, b.t, fixedOf(v, ses), now);
    if (now >= m.end && v === 'rerun') ses.setChange({ rerun: true });
    return { frame: Fr().make(ses, ctx(now)), now, marks: m, ses, state: Fr().STATE };
  }
  // the time a run takes from a moment to its result, ms (a running preview goes back to the call after it)
  function length(moment: string, tree?: string, kind?: 'ladder' | 'bracket') {
    const m = play({ moment, tree, kind }).marks;
    return m ? (m.end - m.t0) / 1000 : 8000;
  }
  const still: Record<string, SF.DragFrame> = {};
  // a still frame for a preview (kept: it never changes)
  const frame = (moment = 'finish', tree?: string, kind?: 'ladder' | 'bracket') => {
    const k = [moment, tree, kind].join('|');
    return (still[k] = still[k] || play({ moment, tree, kind }).frame);
  };
  const api = { kindOf, MOMENTS, play, frame, length, session, drive, upTo, figures, RACERS, CARS, CLASSES, ctx, slug };
  root.DragSample = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragSample: typeof DragSampleLib;
