// Drag strip (SlotForge Stage): the geometry of a strip (Drag.Strip): its scale, timed distance and the beams of each lane ({ role, posMm }, mm from
// the stage beam). recommended() places the beams for a scale and distance (60 ft, 330 ft ... as scale feet, the speed trap over the last 66 scale ft,
// prestage and start beams at 1/24 spacing scaled to the strip), room() says how much room the strip needs, validate() lists what is wrong with it.
// Pure: no page, no store.
// Choices where ENGINE-SPEC.md is silent (docs/STAGE-TODO.md "Engine decisions"):
// - posMm is measured from the stage beam; the prestage beam sits 20 mm behind it and a start beam 6 mm after it at 1/24 (research.md §2), scaled by 24/scale.
// - A split beam only counts when it is before the finish; maxRunUs() (the default run timeout) is the time a car needs at 1 m/s real, at least 3 s.
// - The beam that stages a car is 'stage' (or 'start', or 'prestage' on strips without one); the beam that prestages is 'prestage' when the strip has both.
const DragStripLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const U: typeof DragUnitsLib = typeof module !== 'undefined' ? require!('./units.js') : root.DragUnits;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const ROLES: Drag.Role[] = ['prestage', 'stage', 'start', 'guard', 's60', 's330', 's660', 's1000', 'trapIn', 'finish'];
  // the scale feet of the split beams; trapIn is 66 scale ft before the finish
  const SPLIT_FT: Partial<Record<Drag.Role, number>> = { s60: 60, s330: 330, s660: 660, s1000: 1000 };
  const TIMED = ['s60', 's330', 's660', 's1000', 'trapIn', 'finish'] as const;
  const STAGING = ['prestage', 'stage', 'start', 'guard'] as const;
  const DISTANCES = [
    { id: 'quarter', ft: 1320, label: '1/4 mile' },
    { id: 'thousand', ft: 1000, label: '1000 ft' },
    { id: 'eighth', ft: 660, label: '1/8 mile' }
  ];
  const isRole = (r: unknown): r is Drag.Role => ROLES.includes(r as Drag.Role);
  const isTimed = (r: Drag.Role) => (TIMED as readonly string[]).includes(r);

  // the beams recommended for a scale and timed distance (roles: which ones the strip has; default prestage, stage, 60 ft, 330 ft, 1/8 (1/4 strips),
  // 1000 ft (1/4 strips), trap and finish)
  function recommended(scale: number, timedFt: number, roles?: Drag.Role[] | null): Drag.Beam[] {
    const sc = U.scaleOf(scale),
      ft = timedFt > 0 ? timedFt : 660,
      k = 24 / sc;
    const want = roles && roles.length ? roles : (['prestage', 'stage', 's60', 's330', 's660', 's1000', 'trapIn', 'finish'] as Drag.Role[]);
    const mm = (f: number) => Math.round(U.scaleFtToMm(f, sc));
    const out: Drag.Beam[] = [];
    for (const role of ROLES) {
      if (!want.includes(role)) continue;
      let pos: number | null = null;
      if (role === 'prestage') pos = -Math.round(20 * k);
      else if (role === 'stage') pos = 0;
      else if (role === 'start') pos = Math.round(6 * k);
      else if (role === 'guard') pos = Math.round(12 * k);
      else if (role === 'finish') pos = mm(ft);
      else if (role === 'trapIn') pos = ft > 66 ? mm(ft - 66) : null;
      else pos = SPLIT_FT[role]! < ft ? mm(SPLIT_FT[role]!) : null; // (only the splits before the finish)
      if (pos !== null) out.push({ role, posMm: pos });
    }
    return out;
  }

  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  // a beam list: known roles only, one beam per role, in order along the lane
  const cleanBeams = (list: unknown): Drag.Beam[] => {
    const seen = new Set<Drag.Role>(),
      out: Drag.Beam[] = [];
    for (const b of Array.isArray(list) ? list : []) {
      if (!b || !isRole(b.role) || seen.has(b.role) || !Number.isFinite(Number(b.posMm))) continue;
      seen.add(b.role);
      out.push({ role: b.role, posMm: Number(b.posMm) });
    }
    return out.sort((a, b) => a.posMm - b.posMm || ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  };
  // a complete strip from a saved or half-filled object (no beams: the recommended ones; one lane's beams only: the same for the other lane)
  function clean(raw?: Partial<Record<keyof Drag.Strip, unknown>> | null): Drag.Strip {
    const r: Partial<Record<keyof Drag.Strip, unknown>> = raw && typeof raw === 'object' ? raw : {};
    const scale = U.scaleOf(r.scale),
      timedFt = Math.max(1, num(Number(r.timedFt), 660));
    const given = (r.beams && typeof r.beams === 'object' ? r.beams : {}) as Partial<Record<Drag.Lane, unknown>>;
    const L = cleanBeams(given.L),
      R = cleanBeams(given.R);
    const base = L.length ? L : R.length ? R : recommended(scale, timedFt);
    const carLengthMm = Math.max(10, num(Number(r.carLengthMm), U.carLengthMm(scale)));
    return {
      id: typeof r.id === 'string' && r.id ? r.id : 'strip',
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Strip',
      scale,
      timedFt,
      beams: { L: L.length ? L : base.map(b => ({ ...b })), R: R.length ? R : base.map(b => ({ ...b })) },
      carLengthMm,
      stagingMm: Math.max(0, num(Number(r.stagingMm), carLengthMm * 2)),
      shutdownMm: Math.max(0, num(Number(r.shutdownMm), Math.round(U.scaleFtToMm(timedFt, scale) * 0.5)))
    };
  }
  // a new strip for a scale and distance with the recommended beams
  const create = (
    o: { id?: string; name?: string; scale?: number | string; timedFt?: number; roles?: Drag.Role[]; carLengthMm?: number } = {}
  ) => {
    const scale = U.scaleOf(o.scale),
      timedFt = o.timedFt || 660,
      beams = recommended(scale, timedFt, o.roles);
    return clean({ ...o, scale, timedFt, beams: { L: beams, R: beams.map(b => ({ ...b })) } });
  };

  const beamsOf = (strip: Drag.Strip, lane: Drag.Lane) => strip.beams[lane] || [];
  const has = (strip: Drag.Strip, lane: Drag.Lane, role: Drag.Role) => beamsOf(strip, lane).some(b => b.role === role);
  const posOf = (strip: Drag.Strip, lane: Drag.Lane, role: Drag.Role) => {
    const b = beamsOf(strip, lane).find(x => x.role === role);
    return b ? b.posMm : null;
  };
  // the beam that stages a car, and the one that prestages it (null when the strip has no separate prestage beam)
  const stageRole = (strip: Drag.Strip, lane: Drag.Lane): Drag.Role | null =>
    has(strip, lane, 'stage') ? 'stage' : has(strip, lane, 'start') ? 'start' : has(strip, lane, 'prestage') ? 'prestage' : null;
  const prestageRole = (strip: Drag.Strip, lane: Drag.Lane): Drag.Role | null =>
    has(strip, lane, 'prestage') && stageRole(strip, lane) !== 'prestage' ? 'prestage' : null;
  // the staging beams a lane has (research.md §2: 3 sensors start trigger, 2 prestage release, 1 stage release)
  const stagingCount = (strip: Drag.Strip, lane: Drag.Lane) =>
    (['prestage', 'stage', 'start'] as Drag.Role[]).filter(r => has(strip, lane, r)).length;
  // the split beams (timed, before the finish), in order along the lane
  const splitRoles = (strip: Drag.Strip, lane: Drag.Lane): Drag.Role[] => {
    const fin = posOf(strip, lane, 'finish');
    return beamsOf(strip, lane)
      .filter(b => isTimed(b.role) && b.role !== 'finish' && (fin === null || b.posMm < fin))
      .map(b => b.role);
  };
  // real mm between two beams of a lane (null if either is missing)
  const between = (strip: Drag.Strip, lane: Drag.Lane, a: Drag.Role, b: Drag.Role) => {
    const pa = posOf(strip, lane, a),
      pb = posOf(strip, lane, b);
    return pa === null || pb === null ? null : Math.abs(pb - pa);
  };
  const timedMm = (strip: Drag.Strip) => Math.round(U.scaleFtToMm(strip.timedFt, strip.scale));
  // the room a strip needs: staging area + timed distance + shutdown (mm)
  const room = (strip: Drag.Strip) => {
    const t = timedMm(strip);
    return { stagingMm: strip.stagingMm, timedMm: t, shutdownMm: strip.shutdownMm, totalMm: strip.stagingMm + t + strip.shutdownMm };
  };
  // the default run timeout: the time a car needs to cover the timed distance at 1 m/s real (a crawling car), at least 3 s
  const maxRunUs = (strip: Drag.Strip) => Math.max(3000000, timedMm(strip) * 1000);
  // a name for a split row on screens and slips (on a 1/8-mile strip the finish is "ET · 1/8")
  function label(role: Drag.Role, strip?: Drag.Strip | null): string {
    const names: Record<Drag.Role, string> = {
      prestage: 'Prestage',
      stage: 'Stage beam',
      start: 'Start',
      guard: 'Guard',
      s60: '60 ft',
      s330: '330 ft',
      s660: '1/8',
      s1000: '1000 ft',
      trapIn: 'Speed trap',
      finish: 'ET'
    };
    if (role === 'finish' && strip) {
      const d = DISTANCES.find(x => x.ft === strip.timedFt);
      return d && d.id !== 'quarter' ? 'ET · ' + d.label.replace(' mile', '') : 'ET';
    }
    return names[role];
  }

  // what is wrong with a strip: [{ lane, text }] (empty: it can time runs)
  function validate(strip: Drag.Strip): { lane: Drag.Lane | null; text: string }[] {
    const out: { lane: Drag.Lane | null; text: string }[] = [];
    if (!(strip.scale > 0)) out.push({ lane: null, text: 'The scale is missing.' });
    if (!(strip.timedFt > 0)) out.push({ lane: null, text: 'The timed distance is missing.' });
    for (const lane of LANES) {
      const bs = beamsOf(strip, lane),
        side = lane === 'L' ? 'Left lane' : 'Right lane';
      if (!bs.some(b => b.role === 'finish')) out.push({ lane, text: `${side}: there is no finish beam.` });
      if (!stageRole(strip, lane)) out.push({ lane, text: `${side}: there is no stage beam (or start or prestage beam) to start a run.` });
      // the roles must lie in their natural order: prestage, stage, start/guard, splits, trap, finish
      const natural = bs.slice().sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
      for (let i = 1; i < natural.length; i++) {
        const a = natural[i - 1],
          b = natural[i];
        if (a.role === 'start' && b.role === 'guard') continue; // (either order: both just after the stage beam)
        if (b.posMm <= a.posMm)
          out.push({ lane, text: `${side}: ${label(b.role)} (${b.posMm} mm) must be after ${label(a.role)} (${a.posMm} mm).` });
      }
      const fin = posOf(strip, lane, 'finish');
      if (fin !== null && fin < 50) out.push({ lane, text: `${side}: the finish beam is too close to the stage beam.` });
      const dup = new Set<number>();
      bs.forEach(b => {
        if (dup.has(b.posMm)) out.push({ lane, text: `${side}: two beams at ${b.posMm} mm.` });
        dup.add(b.posMm);
      });
    }
    return out;
  }

  // the sample strip of the designs: Clubhouse Strip, 1/24, 1/8 mile
  const SAMPLE = create({ id: 'clubhouse', name: 'Clubhouse Strip', scale: 24, timedFt: 660 });

  const api = {
    LANES,
    ROLES,
    TIMED,
    STAGING,
    DISTANCES,
    SPLIT_FT,
    isRole,
    isTimed,
    recommended,
    clean,
    create,
    beamsOf,
    has,
    posOf,
    stageRole,
    prestageRole,
    stagingCount,
    splitRoles,
    between,
    timedMm,
    room,
    maxRunUs,
    label,
    validate,
    SAMPLE
  };
  root.DragStrip = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragStrip: typeof DragStripLib;
