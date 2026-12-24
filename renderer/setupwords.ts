// A race setup in words (1.69.0; SlotForge Stage: the drag session kinds). The Race Setups page and the form of a race setup say what a setup does in plain
// words: the pills of the header (kind, event size, strip, rule profile), the sentence "In plain words" (what it is, how it runs, who wins) and the two lines
// of a card (Runs, Wins), plus the notes and dots of the form's rail. This file holds the sentences and nothing else (no screen, no storage), so they can be
// tested on their own. It reads a setup as the database keeps it, or as the form holds it (every value may be text) and changes nothing of it.
// The words follow renderer/dragdata.ts (setupOpts) and the drag engine: who wins a run is the rule profile's (its name is given in ctx.profile).
const SetupWordsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const KINDS = [
    ['testTune', 'Test & Tune'],
    ['qualifying', 'Qualifying'],
    ['ladder', 'Eliminations ladder'],
    ['bracket', 'Bracket'],
    ['index', 'Index'],
    ['koth', 'King of the Hill'],
    ['match', 'Match race'],
    ['proxy', 'Proxy'],
    ['program', 'Club event program']
  ];
  const IDS = KINDS.map(k => k[0]);
  const STEP_NAMES: Record<string, string> = {
    testTune: 'Test & Tune',
    qualifying: 'qualifying',
    ladder: 'an eliminations ladder',
    bracket: 'a bracket ladder'
  };
  const DIST: Record<string, string> = { '660': '1/8 mile', '1000': '1000 ft', '1320': '1/4 mile' };
  const num = (v?: unknown) => {
    const t = String(v === undefined || v === null ? '' : v)
      .trim()
      .replace(',', '.');
    const n = Number(t);
    return t !== '' && Number.isFinite(n) ? n : null;
  };
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const text = (v?: unknown) => (v === undefined || v === null ? '' : String(v));
  const list = (v: unknown): string[] =>
    (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x: unknown) => String(x ?? '').trim()).filter(Boolean);

  // the kind of a setup (an unknown or missing one is Test & Tune, as the form starts)
  const kindId = (s: any) => (s && IDS.includes(s.sessionType) ? (s.sessionType as string) : 'testTune'); // any: the setup or the values of its form
  const kindOf = (s: any) => KINDS.find(k => k[0] === kindId(s))![1]; // any: as above
  // the options of a setup as the race reads them (renderer/dragdata.ts setupOpts, repeated here so the words need no other module)
  function opts(s: any) {
    // any: as above
    s = s || {};
    const kind = kindId(s);
    const q = num(s.qualifySessions),
      qs = q === null ? 2 : Math.max(0, Math.min(10, Math.round(q)));
    const f = num(s.fieldSize),
      field = f !== null && [4, 8, 16, 32].includes(f) ? f : 0;
    const b = num(s.bestOf),
      bestOf = Math.max(1, Math.min(15, Math.round(b === null ? 3 : b))) | 1;
    const pr = num(s.proxyRuns),
      runs = pr === null ? 2 : Math.max(1, Math.min(20, Math.round(pr)));
    let steps = list(s.programSteps).filter(x => STEP_NAMES[x]);
    const elim = steps.find(x => x === 'ladder' || x === 'bracket');
    steps = [...new Set(steps.filter(x => x !== 'ladder' && x !== 'bracket'))].concat(elim ? [elim] : []);
    if (kind === 'program' && !steps.length) steps = ['testTune', 'qualifying', 'ladder'];
    if (!qs && steps.length > 1) steps = steps.filter(x => x !== 'qualifying');
    return { kind, qs, field, bestOf, runs, steps, dialsBy: s.dialsBy === 'car' ? 'car' : 'racer' };
  }
  const fieldText = (field: number) => (field ? `a field of ${field}` : 'everyone who entered');
  const qualText = (qs: number) => (qs ? plural(qs, 'qualifying session', 'qualifying sessions') : 'no qualifying');

  // how the session runs (the card's line "Runs") and the short limit for a pill
  function runsOf(s: any) {
    // any: as above
    const o = opts(s);
    switch (o.kind) {
      case 'testTune':
        return { runs: 'Practice passes in any pair, as often as you like.', limit: 'Open session' };
      case 'qualifying':
        return { runs: `${cap(qualText(o.qs))}; every entrant runs once a session.`, limit: cap(qualText(o.qs)) };
      case 'ladder':
        return {
          runs: `${cap(qualText(o.qs))}, then a heads-up ladder of ${fieldText(o.field)}.`,
          limit: [o.qs ? `Q×${o.qs}` : '', o.field ? `Ladder ${o.field}` : 'Ladder'].filter(Boolean).join(' · ')
        };
      case 'bracket':
        return {
          runs: `${o.qs ? cap(qualText(o.qs)) + ', then a' : 'A'} bracket ladder of ${fieldText(o.field)}; ${o.dialsBy === 'car' ? 'each car runs its default dial-in' : 'every racer sets a dial-in each round'}.`,
          limit: [o.qs ? `Q×${o.qs}` : '', 'Dial-ins'].filter(Boolean).join(' · ')
        };
      case 'index':
        return {
          runs: `${cap(qualText(o.qs))}${o.qs ? ' to the class index' : ''}, then a ladder of ${fieldText(o.field)} with the index as the dial-in.`,
          limit: [o.qs ? `Q×${o.qs}` : '', 'Index'].filter(Boolean).join(' · ')
        };
      case 'koth':
        return { runs: 'The winner stays on the strip and takes the next challenger.', limit: 'Winner stays on' };
      case 'match':
        return { runs: `Two racers, best of ${o.bestOf}, swapping lanes after every pass.`, limit: `Best of ${o.bestOf}` };
      case 'proxy':
        return {
          runs: `Every car runs ${plural(o.runs, 'pass', 'passes')}; the best ET counts.`,
          limit: plural(o.runs, 'pass', 'passes') + ' a car'
        };
      default: {
        const names = o.steps.map(x => (x === 'qualifying' ? qualText(o.qs) : STEP_NAMES[x]));
        return {
          runs: cap(names.join(', then ')) + '.',
          limit: o.steps
            .map(x => (x === 'testTune' ? 'T&T' : x === 'qualifying' ? `Q×${o.qs}` : x === 'ladder' ? 'Ladder' : 'Bracket'))
            .join(' · ')
        };
      }
    }
  }
  // who wins, in words; breakout: does running under the dial-in or the index lose? (the standard rules: yes)
  function winsOf(s: any, breakout = true) {
    // any: as above
    const o = opts(s);
    if (o.kind === 'testTune') return 'Nobody: every pass goes in the logbook with its time slip.';
    if (o.kind === 'qualifying') return 'The best pass sets the order; ties go by the rule profile.';
    if (o.kind === 'koth') return 'Whoever holds the hill at the end.';
    if (o.kind === 'match') {
      const need = Math.ceil(o.bestOf / 2);
      return `The first to ${plural(need, 'win', 'wins')}.`;
    }
    if (o.kind === 'proxy') return 'The car with the best ET.';
    if (o.kind === 'bracket' || (o.kind === 'program' && o.steps.includes('bracket')))
      return `The last racer standing; ${breakout ? 'under your dial-in is a breakout' : 'running under your dial-in is allowed'}.`;
    if (o.kind === 'index')
      return `The last racer standing; first to the finish wins a pair${breakout ? ', and under the index is a breakout' : ', also under the index'}.`;
    if (o.kind === 'program' && !o.steps.some(x => x === 'ladder' || x === 'bracket')) return 'The best qualifier.';
    return 'The last racer standing: the winner of every pair goes on.';
  }
  const stripText = (t: { name?: string; timedFt?: unknown } | null | undefined) => {
    if (!t) return '';
    const name = text(t.name).trim();
    const d = DIST[text(t.timedFt || '660')] || '';
    return [name, d].filter(Boolean).join(', ');
  };

  // ctx.breakout: what the chosen rule profile says about it (left out: the standard rules, where a breakout counts)
  function describe(s: any, ctx: (SF.SetupWordsContext & { breakout?: boolean }) | null | undefined) {
    // any: the setup or the values of its form (every value may be text), read by name
    s = s || {};
    ctx = ctx || {};
    const track = ctx.track || null,
      tn = track && text(track.name).trim(),
      profile = text(ctx.profile).trim(),
      classes = Array.isArray(ctx.classes) ? ctx.classes.filter(Boolean) : [];
    const kind = kindOf(s),
      r = runsOf(s),
      wins = winsOf(s, !profile || ctx.breakout !== false),
      place = stripText(track);
    const say: { t: string; b: boolean }[] = [],
      add = (x: string, b?: boolean) => {
        if (x) say.push({ t: x, b: !!b });
      };
    add(/^[AEIOU]/.test(kind) ? 'An ' : 'A ');
    add(kind, true);
    add(' on ');
    add(tn || 'a strip still to choose', !!tn);
    if (profile) {
      add(' with the rule profile ');
      add(profile, true);
    } else add(' with the standard rules');
    add(classes.length ? ` for ${classes.join(', ')}. ` : '. ');
    add(r.runs + ' ');
    add('Wins: ' + wins.charAt(0).toLowerCase() + wins.slice(1));
    const pill = (t: string, tone = '') => ({ text: t, tone });
    const pills = [pill(kind, 'red'), pill(r.limit), ...(tn ? [pill(place)] : []), pill(profile || 'Standard rules')];
    const cardPills = [pill(r.limit), ...(tn ? [pill(place)] : []), ...(classes.length ? [pill(classes.join(', '))] : [])];
    const ok = !!tn;
    return {
      kind,
      limit: r.limit,
      place,
      pills,
      cardPills,
      say,
      ends: r.runs,
      wins,
      ready: { ok, text: ok ? 'Ready to race' : 'Choose a strip' }
    };
  }
  const plain = (parts: { t: string }[]) => parts.map((p: { t: string }) => p.t).join('');

  // ---- the picker (1.70.0): the kinds of session as cards instead of the Session type dropdown ----
  const PICKER = {
    kinds: [
      ['testTune', 'Test & Tune', 'Practice passes; every pass in the logbook.'],
      ['qualifying', 'Qualifying', 'Sessions of passes; the best sets the order.'],
      ['ladder', 'Eliminations', 'Qualifying, then a heads-up ladder.'],
      ['bracket', 'Bracket', 'Dial-ins: the slower car gets the tree first.'],
      ['index', 'Index', 'Every car runs to its class index.'],
      ['koth', 'King of the Hill', 'The winner stays on.'],
      ['match', 'Match race', 'Two racers, best of N.'],
      ['proxy', 'Proxy', 'Mailed-in cars, often a relay launch.'],
      ['program', 'Club event', 'Test & Tune, qualifying and eliminations in one.']
    ],
    icons: {
      testTune: 'car',
      qualifying: 'timing',
      ladder: 'layers',
      bracket: 'gauge',
      index: 'gauge',
      koth: 'star',
      match: 'users',
      proxy: 'bolt',
      program: 'racesetups'
    }
  };
  // the answer of a setup: { kind }
  const parts = (s: any) => ({ kind: kindId(s) }); // any: as above
  // what to store when the kind changes
  const pick = (_s: unknown, change: { kind?: string } | null | undefined, _memory?: unknown) => ({
    sessionType: change && change.kind && IDS.includes(change.kind) ? change.kind : 'testTune'
  });

  // ---- the rail (1.71.0): a short note and a dot for every section of the form ----
  // The dot: green = filled in or changed from the standard; amber = something needed is missing; an open ring = the standard.
  //   ctx: { track, profile, classes, defaults: { setting: its standard value }, shown: setting => is it shown now? }
  //   -> { race, event, rules, screens: { rail, row, state: 'ok' | 'todo' | 'plain' } }
  function rail(s: any, ctx: SF.SetupWordsContext | null | undefined) {
    // any: the setup or the values of its form (every value may be text), read by name
    s = s || {};
    ctx = ctx || {};
    const shown = typeof ctx.shown === 'function' ? ctx.shown : () => true,
      defs = ctx.defaults || {};
    const changed = (keys: string[]) =>
      keys.filter(k => shown(k) && text(s[k]).trim() !== '' && text(s[k]).trim() !== text(defs[k]).trim());
    const make = (r: string[], row: string[], state: string) => ({ rail: r.join(' · '), row: cap(row.join(', ')), state });
    const tn = ctx.track && text(ctx.track.name).trim(),
      named = text(s.name).trim() !== '';
    const out: Record<string, { rail: string; row: string; state: string }> = {};
    out.race = make([kindOf(s)], [kindOf(s), tn ? `on ${tn}` : 'no strip chosen'], named && tn ? 'ok' : 'todo');
    const r = runsOf(s);
    out.event = make(
      [r.limit],
      [r.runs.replace(/\.$/, '')],
      changed(['qualifySessions', 'fieldSize', 'bestOf', 'proxyRuns', 'dialsBy', 'programSteps', 'askConditions']).length ? 'ok' : 'plain'
    );
    const profile = text(ctx.profile).trim(),
      classes = Array.isArray(ctx.classes) ? ctx.classes.filter(Boolean) : [];
    out.rules = make(
      [profile || 'Standard rules', classes.length ? plural(classes.length, 'class', 'classes') : ''].filter(Boolean),
      [profile ? `rule profile ${profile}` : 'the standard rules', classes.length ? classes.join(', ') : 'every class'],
      profile || classes.length ? 'ok' : 'plain'
    );
    const scr = changed(['layout', 'layout2', 'audioSet']);
    out.screens = make(
      [scr.length ? 'Own choice' : 'The standard'],
      [scr.length ? 'own layouts or sound' : 'the default layout, no audio'],
      scr.length ? 'ok' : 'plain'
    );
    return out;
  }
  const api = { KINDS, PICKER, kindOf, describe, plain, parts, pick, rail };
  root.SetupWords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SetupWords: typeof SetupWordsLib;
