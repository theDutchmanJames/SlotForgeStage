// Drag data (SlotForge Stage): the database records read as the drag engine wants them. A strip record (entity `tracks`, "Strip" in the app) becomes a
// Drag.Strip, a rule profile record (`dragprofiles`) a complete Drag.Profile, a race setup its kind and options, a car its default dial-in, class index
// and tyre sets. Every value may be the text a form kept; nothing is changed in place. Pure: no page, no store.
// Choices:
// - A strip record keeps its scale as the form's text ('1:24', 'HO'), the timed distance as '660' / '1000' / '1320' / 'custom' (+ customFt), the beam
//   roles it has (beamRoles, empty = the recommended set) and optional positions per role (posS60 ... in mm from the stage beam, the same for both
//   lanes); rightBeams { role: mm } says where a beam of the right lane was measured when it is not at the same place. A role without a position gets the
//   recommended one. A 1-lane strip has no Right beams.
// - A setup that chooses no rule profile ('' or one that is gone) races the standard rules (DragProfile.DEFAULTS, named 'Standard').
// - setupOpts gives every kind its phases: the program kind lists them itself (programSteps); the event kinds put qualifying first when they have
//   qualifying sessions.
const DragDataLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof DragStripLib = node ? require!('./drag/strip.js') : root.DragStrip;
  const P: typeof DragProfileLib = node ? require!('./drag/profile.js') : root.DragProfile;
  const ROLES: Drag.Role[] = ['prestage', 'stage', 'start', 'guard', 's60', 's330', 's660', 's1000', 'trapIn', 'finish'];
  const KINDS = [
    { id: 'testTune', name: 'Test & Tune', text: 'Practice passes in any pair; every pass goes in the logbook with its time slip.' },
    { id: 'qualifying', name: 'Qualifying', text: 'Sessions of passes; the best pass sets the order.' },
    {
      id: 'ladder',
      name: 'Eliminations ladder',
      text: 'Qualifying, then heads-up pairs from the qualifying order (1 v 8, 4 v 5 ...); winners go on, byes for short fields.'
    },
    {
      id: 'bracket',
      name: 'Bracket',
      text: 'A ladder with dial-ins: the slower dial-in gets the tree first; under your dial-in is a breakout.'
    },
    { id: 'index', name: 'Index', text: "Qualifying to the class index, then a ladder with each class's index as its dial-in." },
    { id: 'koth', name: 'King of the Hill', text: 'The winner stays on the strip and takes the next challenger.' },
    { id: 'match', name: 'Match race', text: 'Two racers, best of N passes, swapping lanes after every pass.' },
    { id: 'proxy', name: 'Proxy', text: 'Mailed-in cars run by someone else (often a relay launch); the best ET counts.' },
    { id: 'program', name: 'Club event program', text: 'A whole club night in one setup: Test & Tune, qualifying and eliminations.' }
  ];
  const KIND_IDS = KINDS.map(k => k.id);
  const STEP_IDS = ['testTune', 'qualifying', 'ladder', 'bracket'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  // a number from a value as a form keeps it ('1,0874' too); null when it is not one
  const num = (v: unknown): number | null => {
    if (ok(v)) return v;
    const t = String(v ?? '')
      .trim()
      .replace(',', '.');
    const n = t === '' ? NaN : Number(t);
    return Number.isFinite(n) ? n : null;
  };
  const sec = (v: unknown): number | null => {
    const n = num(v);
    return n !== null && n > 0 ? Math.round(n * 1000000) : null;
  };
  const list = (v: unknown): string[] =>
    Array.isArray(v)
      ? v.map(x => String(x ?? '').trim()).filter(Boolean)
      : String(v ?? '')
          .split(/[,;|]/)
          .map(x => x.trim())
          .filter(Boolean);

  const kindOf = (setup: Record<string, unknown> | null | undefined) => {
    const t = setup && setup.sessionType;
    return KIND_IDS.includes(t as string) ? (t as string) : 'testTune';
  };

  // ---- strips ----
  const POS_KEY = (role: Drag.Role) => 'pos' + role.charAt(0).toUpperCase() + role.slice(1);
  const lanesOf = (rec: Record<string, unknown> | null | undefined) => (num(rec && rec.lanes) === 1 ? 1 : 2);
  const laneIds = (rec: Record<string, unknown> | null | undefined): Drag.Lane[] => (lanesOf(rec) === 1 ? ['L'] : ['L', 'R']);
  const timedFtOf = (rec: Record<string, unknown>) => {
    const t = String(rec.timedFt ?? '').trim();
    if (t === 'custom') {
      const c = num(rec.customFt);
      return c !== null && c > 0 ? c : 660;
    }
    const n = num(t);
    return n !== null && n > 0 ? n : 660;
  };
  function stripOf(rec: Record<string, unknown> | null | undefined): Drag.Strip {
    const r = rec && typeof rec === 'object' ? rec : {};
    const scaleText = String(r.scale ?? '').trim() || '1:24',
      scale = S.clean({ scale: scaleText }).scale,
      timedFt = timedFtOf(r);
    const want = list(r.beamRoles).filter((x): x is Drag.Role => ROLES.includes(x as Drag.Role));
    const all = S.recommended(scale, timedFt, ROLES);
    const roles = want.length ? want : S.recommended(scale, timedFt).map(b => b.role);
    const beams: Drag.Beam[] = [];
    for (const role of roles) {
      const own = num(r[POS_KEY(role)]);
      const dflt = all.find(b => b.role === role);
      const pos = own !== null ? own : dflt ? dflt.posMm : null;
      if (pos !== null) beams.push({ role, posMm: pos });
    }
    const right = (r.rightBeams && typeof r.rightBeams === 'object' ? r.rightBeams : {}) as Record<string, unknown>;
    const opt = (k: string) => {
      const n = num(r[k]);
      return n !== null && n > 0 ? n : undefined;
    };
    const strip = S.clean({
      id: typeof r.id === 'string' && r.id ? r.id : 'strip',
      name: typeof r.name === 'string' ? r.name : '',
      scale,
      timedFt,
      beams: {
        L: beams,
        R: beams.map(b => {
          const own = right[b.role];
          return { ...b, posMm: num(own) ?? b.posMm };
        })
      },
      carLengthMm: opt('carLengthMm'),
      stagingMm: opt('stagingMm'),
      shutdownMm: opt('shutdownMm')
    });
    if (lanesOf(r) === 1) strip.beams.R = [];
    return strip;
  }

  // ---- rule profiles ----
  function profileOf(rec: Record<string, unknown> | null | undefined): Drag.Profile {
    if (!rec || typeof rec !== 'object') return P.clean({ ...P.DEFAULTS, id: 'default', name: 'Standard' });
    return P.clean(rec as Partial<Record<keyof Drag.Profile, unknown>>);
  }

  // ---- setups ----
  function setupOpts(setup: Record<string, unknown> | null | undefined) {
    const s = setup && typeof setup === 'object' ? setup : {};
    const kind = kindOf(s);
    const q = num(s.qualifySessions);
    const qualifySessions = q === null ? 2 : Math.max(0, Math.min(10, Math.round(q)));
    const fs = num(s.fieldSize);
    const fieldSize = fs !== null && [4, 8, 16, 32].includes(fs) ? fs : 0;
    const b = num(s.bestOf);
    const bestOf = Math.max(1, Math.min(15, Math.round(b === null ? 3 : b))) | 1;
    const pr = num(s.proxyRuns);
    const proxyRuns = pr === null ? 2 : Math.max(1, Math.min(20, Math.round(pr)));
    let programSteps: string[];
    const withQ = (rest: string[]) => (qualifySessions > 0 ? ['qualifying', ...rest] : rest);
    if (kind === 'program') {
      const steps = list(s.programSteps).filter(x => STEP_IDS.includes(x));
      // (one eliminations step at most, a ladder or a bracket, and it comes last)
      const elim = steps.filter(x => x === 'ladder' || x === 'bracket');
      programSteps = [...new Set(steps.filter(x => x !== 'ladder' && x !== 'bracket'))];
      if (elim.length) programSteps.push(elim[0]);
      if (!programSteps.length) programSteps = ['testTune', 'qualifying', 'ladder'];
      // (0 sessions: no qualifying, unless it is all there is)
      if (!qualifySessions && programSteps.length > 1) programSteps = programSteps.filter(x => x !== 'qualifying');
    } else if (kind === 'ladder') programSteps = withQ(['ladder']);
    else if (kind === 'bracket') programSteps = withQ(['bracket']);
    else if (kind === 'index') programSteps = withQ(['index']);
    else programSteps = [kind];
    return {
      kind,
      qualifySessions,
      fieldSize,
      bestOf,
      programSteps,
      dialsBy: s.dialsBy === 'car' ? ('car' as const) : ('racer' as const),
      proxyRuns,
      askConditions: s.askConditions !== 'no' && s.askConditions !== false
    };
  }

  // more cars than a ladder holds (32), and nothing in the setup that cuts them: no qualifying before it and no field size
  function tooMany(opts: { programSteps: string[]; fieldSize: number }, cars: number) {
    const at = opts.programSteps.findIndex(s => ['ladder', 'bracket', 'index'].includes(s));
    return cars > 32 && at >= 0 && !opts.fieldSize && !opts.programSteps.slice(0, at).includes('qualifying');
  }

  // a ladder template as the event engine takes it (null: the classic ladder)
  function ladderOf(rec: Record<string, unknown> | null | undefined) {
    if (!rec || typeof rec !== 'object') return null;
    const size = [4, 8, 16, 32].includes(Number(rec.size)) ? Number(rec.size) : 16;
    return {
      size,
      order: rec.order === 'own' && Array.isArray(rec.seeds) ? rec.seeds.map(Number) : null,
      draw: rec.order === 'draw',
      reseed: rec.reseed === true,
      keepSize: rec.keepSize === true
    };
  }

  // ---- cars ----
  const dialOf = (car: Record<string, unknown> | null | undefined) => (car ? sec(car.dialIn) : null);
  function classIndexOf(car: Record<string, unknown> | null | undefined, classes: Record<string, unknown>[] | null | undefined) {
    if (!car) return null;
    const own = sec(car.classIndex);
    if (own !== null) return own;
    const c = (classes || []).find(x => x && x.id === car.raceClass);
    return c ? sec(c.indexEt) : null;
  }
  function tyreSetsOf(car: Record<string, unknown> | null | undefined) {
    const raw: unknown[] = car && Array.isArray(car.tyreSets) ? car.tyreSets : [];
    return raw
      .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
      .map((t, i) => {
        const passes = num(t.passes),
          life = num(t.life);
        return {
          id: typeof t.id === 'string' && t.id ? t.id : 'set' + (i + 1),
          compound: String(t.compound ?? '').trim(),
          mounted: String(t.mounted ?? '').trim(),
          passes: passes !== null && passes > 0 ? Math.round(passes) : 0,
          life: life !== null ? Math.max(0, Math.min(100, life)) : 100,
          notes: String(t.notes ?? '').trim()
        };
      });
  }

  // the set that is on the car: the one mounted last (a set that came off keeps its day)
  const mountedSet = (car: Record<string, unknown> | null | undefined) =>
    tyreSetsOf(car)
      .filter(s => s.mounted)
      .sort((a, b) => b.mounted.localeCompare(a.mounted))[0] || null;
  const api = {
    KINDS,
    STEP_IDS,
    ROLES,
    POS_KEY,
    kindOf,
    stripOf,
    laneIds,
    profileOf,
    setupOpts,
    tooMany,
    ladderOf,
    dialOf,
    classIndexOf,
    tyreSetsOf,
    mountedSet
  };
  root.DragData = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragData: typeof DragDataLib;
