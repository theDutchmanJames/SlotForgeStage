// Drag tree (SlotForge Stage): the Christmas tree schedule. Given the profile (Full or Pro tree, amber interval, Pro delay, handicap) and the dial-ins,
// schedule() gives per lane when each amber lights and goes out and when the green lights, in µs from the moment the tree starts. bulbs() gives the
// state of every bulb of a lane at a moment (for screens and the software tree). The board runs the real tree; this is what it is told and what the
// screens show. Pure: no page, no clock.
// Choices where ENGINE-SPEC.md is silent (docs/STAGE-TODO.md "Engine decisions"):
// - Full tree: amber n lights at n × amberMs, green at 3 × amberMs; Pro tree: all ambers at 0, green at proDelayMs.
// - Handicap: the lane with the quicker dial-in (or index) starts later by the difference; the slower one has offset 0. A lane without a dial: 0.
// - Ambers go out when the next one lights (Full) or at green (Pro), unless ambersStayLit: then they stay lit until the lane's green.
// - A red-lit lane never shows green; with redShowsStaging false only its red bulb burns (PLAN.md §10 design choice 3).
const DragTreeLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const LANES: Drag.Lane[] = ['L', 'R'];
  const dialOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

  // the handicap per lane (µs): the quicker dial waits for the difference. dials: { L, R } in µs (dial-in or class index)
  function offsets(profile: Pick<Drag.Profile, 'handicap'>, dials?: Partial<Record<Drag.Lane, number | null | undefined>> | null) {
    const out: Record<Drag.Lane, number> = { L: 0, R: 0 };
    if (!profile || profile.handicap === 'none' || !dials) return out;
    const l = dials.L,
      r = dials.R;
    if (!dialOk(l) || !dialOk(r)) return out;
    if (l < r) out.L = Math.round(r - l);
    else if (r < l) out.R = Math.round(l - r);
    return out;
  }

  // the schedule of the tree, in µs from the tree start
  function schedule(
    profile: Pick<Drag.Profile, 'tree' | 'amberMs' | 'proDelayMs' | 'ambersStayLit' | 'handicap'>,
    dials?: Partial<Record<Drag.Lane, number | null | undefined>> | null
  ): Drag.Schedule {
    const off = offsets(profile, dials),
      amber = Math.round(profile.amberMs * 1000),
      pro = Math.round(profile.proDelayMs * 1000);
    const lane = (o: number): Drag.TreeLane => {
      if (profile.tree === 'pro') {
        const green = o + pro;
        return { offsetUs: o, amberOn: [o, o, o], amberOff: [green, green, green], green };
      }
      const on = [o, o + amber, o + 2 * amber],
        green = o + 3 * amber;
      return { offsetUs: o, amberOn: on, amberOff: profile.ambersStayLit ? [green, green, green] : [on[1], on[2], green], green };
    };
    const L = lane(off.L),
      R = lane(off.R);
    return { tree: profile.tree === 'pro' ? 'pro' : 'full', L, R, endUs: Math.max(L.green, R.green) };
  }

  // the bulbs of one lane at `rel` µs after the tree start (null: the tree has not started). The lane state says what the staging bulbs show
  // and whether the lane is red; a lane that is out of the run (staged false, red false) shows nothing but what its state says.
  function bulbs(
    sched: Drag.Schedule | null,
    lane: Drag.Lane,
    rel: number | null,
    state: { prestaged?: boolean; staged?: boolean; red?: boolean; deep?: boolean } = {},
    profile?: Pick<Drag.Profile, 'redShowsStaging'> | null
  ): Drag.Bulbs {
    const red = !!state.red,
      showStaging = !red || !!(profile && profile.redShowsStaging);
    const out: Drag.Bulbs = {
      prestage: showStaging && !!state.prestaged && !state.deep,
      stage: showStaging && !!state.staged,
      amber: [false, false, false],
      green: false,
      red
    };
    if (!sched || rel === null || !Number.isFinite(rel)) return out;
    const t = sched[lane];
    if (!red) for (let i = 0; i < 3; i++) out.amber[i] = rel >= t.amberOn[i] && rel < t.amberOff[i];
    out.green = !red && rel >= t.green;
    return out;
  }

  // the moments (µs from tree start) at which any bulb of the schedule changes, in order (for a software tree's timers)
  const changes = (sched: Drag.Schedule) =>
    [...new Set(LANES.flatMap(l => [...sched[l].amberOn, ...sched[l].amberOff, sched[l].green]))].sort((a, b) => a - b);

  const api = { offsets, schedule, bulbs, changes };
  root.DragTree = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragTree: typeof DragTreeLib;
