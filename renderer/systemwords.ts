// The words of the system forms with a rail (1.73.0): the Penalty system. The form says what the system does in plain words: the pills of the header,
// a sentence "In plain words" that reads the whole system back, and a rail with a short note and a dot for every section; this file works out those words from the values of the form and nothing
// else (no screen, no storage), so they can be tested on their own. It is the same idea as setupwords.js for a race setup, and the numbers come from the rules of the race itself: the time of a
// penalty from engine.js (penaltyConfig, penaltyMs), so the words say what the race will do, also for a setting that is empty or wrong.
//   v: the values of the form, by setting (every value may be text), and the lists as the form holds them while they are edited: types (the special penalties)
//   ctx: { lists: { types: the rows a new system starts with } } (only to see what has been changed from the standard)
//   describe -> { pills: [{ text, tone: 'hi' | '' }], say: [{ t, b }], ready: { ok, text }, notes: { section: { tone, parts } }, strip }
//   rail     -> { section: { rail (the short note), row (the line of a section that is closed), state: 'ok' | 'todo' | 'plain' } }
//   (a dot is green = filled in or changed from the standard, amber = something that is needed is missing, an open ring = nothing changed from the standard; see railform.js)
const SystemWordsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const eng = () => (typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine);

  const text = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''); // (anything that is not text or a number is nothing)
  const round = (n: any) => Math.round(n * 100) / 100; // any: a number, or its text (sign passes either): the arithmetic makes it a number
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const secs = (n: number) => plural(round(n), 'second', 'seconds');
  const pts = (n: number) => plural(n, 'point', 'points');
  const T = (t: string) => ({ t: String(t) }),
    B = (t: string) => ({ t: String(t), b: true });
  const num = <D>(v: unknown, d: D) => {
    const s = text(v).trim().replace(',', '.');
    return s !== '' && Number.isFinite(Number(s)) ? Number(s) : d;
  };
  const entry = (rail: string, row: string, state: string) => ({ rail, row: cap(row), state });
  const READY = {
    ok: { ok: true, text: 'Ready to use' },
    name: { ok: false, text: 'Give it a name' }
  };

  // what the form holds in its tables, as the form saves it (a row without a name does not count)
  const typesOf = (list: unknown) =>
    (Array.isArray(list) ? list : [])
      .filter(t => t && text(t.name).trim())
      .map(t =>
        t.effect === undefined
          ? {
              name: text(t.name).trim(),
              kind: t.kind === 'drivethrough' ? 'drivethrough' : 'stopgo',
              seconds: num(t.seconds, 0),
              cost: num(t.cost, 0),
              extra: num(t.extra, 0),
              unserved: num(t.unserved, 0)
            }
          : {
              name: text(t.name).trim(),
              points: Math.max(0, Math.floor(num(t.points, 0))),
              effect: ['time', 'laps', 'pit'].includes(t.effect) ? t.effect : 'none',
              amount: Math.max(0, num(t.amount, 0))
            }
      );
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // a table that is not empty and not the one a new system starts with counts as changed
  const changedList = (rows: unknown[], start: unknown) => rows.length > 0 && !same(rows, start);

  // ---------------------------------------------------------------- Penalty system
  const KIND_NAME = { drivethrough: 'Drivethrough', stopgo: 'Stop-and-Go' };
  function penaltyOf(v: SF.SystemFormValues) {
    const types = typesOf(v.types);
    const P: SF.PenaltySettings = eng().penaltyConfig({
      timeRule: v.timeRule,
      everyPoints: v.everyPoints,
      everySeconds: v.everySeconds,
      steps: v.steps,
      rules: v.rules,
      ruleMode: v.ruleMode,
      dqOn: v.dqOn,
      dqPoints: v.dqPoints,
      dqUnserved: v.dqUnserved,
      types
    });
    return { P, types, ms: (n: number) => eng().penaltyMs(P, n) };
  }
  // the points of the example "so 12 points are 10 seconds": two full blocks and a part of the next one
  const exampleOf = (P: SF.PenaltySettings) => P.every * 2 + (P.every > 1 ? Math.floor(P.every / 2) : 0);

  function describePenalty(v: SF.SystemFormValues) {
    const { P, ms } = penaltyOf(v),
      steps = P.mode === 'steps';
    if (Array.isArray(P.rules)) {
      const rows = P.rules,
        kinds = rows.reduce((a: number, r) => a + (r.time > 0 ? 1 : 0) + (r.laps > 0 ? 1 : 0) + (r.pit > 0 ? 1 : 0), 0);
      const pills = [{ text: rows.length ? `${plural(rows.length, 'point level', 'point levels')}` : 'No consequences yet', tone: 'hi' }];
      if (P.types.length) pills.push({ text: plural(P.types.length, 'special penalty', 'special penalties'), tone: '' });
      if (P.dq > 0) pills.push({ text: `Disqualified at ${pts(P.dq)}`, tone: '' });
      const say = rows.length
        ? [
            T('Every penalty adds '),
            B('one point'),
            T('. The highest point level reached is the total consequence: '),
            B(`${plural(rows.length, 'level', 'levels')}`),
            T(kinds ? ' can add time, deduct scoring laps or require a pit stop.' : ' are entered, but none changes the result yet.')
          ]
        : [T('Every penalty adds '), B('one point'), T(', but no point consequence has been entered yet.')];
      if (P.types.length)
        say.push(T(' The Race Director also has '), B(plural(P.types.length, 'named special penalty', 'named special penalties')), T('.'));
      if (P.dq > 0) say.push(T(' A driver is '), B(`disqualified at ${pts(P.dq)}`), T('.'));
      if (P.dqUnserved) say.push(T(' An unserved mandatory penalty stop at the finish is '), B('a disqualification'), T('.'));
      const note = rows.length
        ? {
            tone: 'info',
            parts: [
              B(`At ${pts(rows[0].from)}, the total is set by that row.`),
              T(' A later row replaces the earlier total, which makes escalating penalties predictable.')
            ]
          }
        : null;
      return { pills, say, ready: text(v.name).trim() ? READY.ok : READY.name, notes: note ? { basics: note } : {}, strip: null };
    }
    const pills = [
      {
        text: steps
          ? P.steps.length
            ? `Time in ${plural(P.steps.length, 'step', 'steps')}`
            : 'No steps yet'
          : P.every === 1
            ? `Every point adds ${round(P.seconds)} s`
            : `Every ${P.every} points add ${round(P.seconds)} s`,
        tone: 'hi'
      }
    ];
    if (P.types.length) pills.push({ text: plural(P.types.length, 'special penalty', 'special penalties'), tone: '' });
    if (P.dq > 0) pills.push({ text: `Disqualified at ${pts(P.dq)}`, tone: '' });
    const say = [];
    if (steps) {
      if (!P.steps.length) say.push(T('No steps are entered yet, so penalty points add '), B('no time'), T('.'));
      else if (P.steps.length <= 4) {
        const bits = P.steps.map(([p, s]) => [T('from '), B(pts(p)), T(' it is '), B(secs(s))]);
        say.push(T('Penalty points turn into time in steps: '));
        bits.forEach((b, i: number) => {
          say.push(...b);
          if (i < bits.length - 2) say.push(T(', '));
          else if (i === bits.length - 2) say.push(T(' and '));
        });
        say.push(T('. The highest step a driver has reached counts.'));
      } else {
        const a = P.steps[0],
          z = P.steps[P.steps.length - 1];
        say.push(
          T('Penalty points turn into time in '),
          B(`${P.steps.length} steps`),
          T(': from '),
          B(pts(a[0])),
          T(' it is '),
          B(secs(a[1])),
          T(', and from '),
          B(pts(z[0])),
          T(' it is '),
          B(secs(z[1])),
          T('. The highest step a driver has reached counts.')
        );
      }
    } else {
      say.push(
        T('Every '),
        B(P.every === 1 ? 'penalty point' : `${P.every} penalty points`),
        T(P.every === 1 ? ' adds ' : ' add '),
        B(secs(P.seconds)),
        T(' to the race time')
      );
      if (P.seconds > 0) {
        const ex = exampleOf(P);
        say.push(T(`, so ${pts(ex)} ${ex === 1 ? 'is' : 'are'} ${secs(ms(ex) / 1000)}`));
      }
      say.push(T('.'));
    }
    if (P.types.length) {
      const kinds = ['drivethrough', 'stopgo'].filter(k => P.types.some(t => t.kind === k));
      say.push(T(' The Race Director can also give a '));
      kinds.forEach((k, i) => {
        if (i) say.push(T(' or a '));
        say.push(B((KIND_NAME as Record<string, string>)[k]));
      });
      say.push(T(` (${plural(P.types.length, 'special penalty', 'special penalties')}).`));
    }
    if (P.dq > 0) say.push(T(' A driver is '), B(`disqualified at ${pts(P.dq)}`), T('.'));
    else say.push(T(' A driver is '), B('never disqualified'), T(' by points.'));
    // the note under the time rule
    let note = null;
    if (steps && P.steps.length) {
      const ex = (P.steps[1] || P.steps[0])[0] + 2;
      note = {
        tone: 'info',
        parts: [
          B(`${pts(ex)} ${ex === 1 ? 'is' : 'are'} ${secs(ms(ex) / 1000)}.`),
          T(` The highest step reached counts. Below ${pts(P.steps[0][0])} there is no time at all.`)
        ]
      };
    } else if (!steps && P.seconds > 0) {
      const ex = exampleOf(P),
        left = P.every - 1;
      note = {
        tone: 'info',
        parts: [
          B(`${pts(ex)} ${ex === 1 ? 'is' : 'are'} ${secs(ms(ex) / 1000)}.`),
          T(
            P.every === 1
              ? ' Every point adds the same time.'
              : ` Only full blocks of ${P.every} points count, so ${pts(left)} ${left === 1 ? 'is' : 'are'} no time at all and ${pts(P.every)} ${P.every === 1 ? 'is' : 'are'} ${secs(P.seconds)}.`
          )
        ]
      };
    }
    return { pills, say, ready: text(v.name).trim() ? READY.ok : READY.name, notes: note ? { basics: note } : {}, strip: null };
  }

  function railPenalty(v: SF.SystemFormValues, ctx: SF.SystemWordsContext) {
    const { P, types } = penaltyOf(v),
      start = typesOf((ctx.lists || {}).types),
      steps = P.mode === 'steps',
      named = text(v.name).trim() !== '',
      out: Record<string, ReturnType<typeof entry>> = {};
    if (Array.isArray(P.rules)) {
      const r = P.rules,
        first = r[0],
        last = r[r.length - 1];
      out.basics = r.length
        ? entry(
            plural(r.length, 'point level', 'point levels'),
            `from ${first.from} point${first.from === 1 ? '' : 's'}${last !== first ? ` to ${last.from}` : ''}`,
            named ? 'ok' : 'todo'
          )
        : entry('No consequence yet', 'penalty points are recorded only', 'plain');
      const list =
        types
          .slice(0, 3)
          .map(t => t.name)
          .join(', ') + (types.length > 3 ? ` and ${types.length - 3} more` : '');
      out.special = types.length
        ? entry(plural(types.length, 'special penalty', 'special penalties'), list, changedList(types, start) ? 'ok' : 'plain')
        : entry('None', 'no named special penalties', 'plain');
      const bits = [P.dq > 0 ? `Out at ${P.dq} points` : 'No point DQ', ...(P.dqUnserved ? ['unserved stop DQ'] : [])];
      out.limits = entry(
        bits.join(' · '),
        `${P.dq > 0 ? `disqualified at ${pts(P.dq)}` : 'no point disqualification'}.`,
        P.dq > 0 || P.dqUnserved ? 'ok' : 'plain'
      );
      return out;
    }
    // Basics: how the points turn into time
    {
      const rail = P.every === 1 ? `Every point adds ${round(P.seconds)} s` : `Every ${P.every} points add ${round(P.seconds)} s`;
      const row = P.every === 1 ? `every point adds ${secs(P.seconds)}` : `every ${P.every} points add ${secs(P.seconds)}`;
      const short =
        P.steps
          .slice(0, 3)
          .map(([p, s]) => `${p} = ${round(s)} s`)
          .join(', ') + (P.steps.length > 3 ? ` and ${P.steps.length - 3} more` : '');
      out.basics = steps
        ? entry(
            P.steps.length ? plural(P.steps.length, 'step', 'steps') : 'No steps yet',
            P.steps.length ? `in steps: ${short}` : 'no steps entered yet',
            named && P.steps.length ? 'ok' : 'todo'
          )
        : entry(rail, row, named ? 'ok' : 'todo');
    }
    // Special penalties: how many of each kind
    {
      const count = (k: string) => types.filter(t => t.kind === k).length,
        bits = ['drivethrough', 'stopgo']
          .filter(count)
          .map(k =>
            count(k) === 1 ? (KIND_NAME as Record<string, string>)[k] : `${count(k)} ${(KIND_NAME as Record<string, string>)[k]}`
          );
      const list =
        types
          .slice(0, 3)
          .map(t => t.name)
          .join(', ') + (types.length > 3 ? ` and ${types.length - 3} more` : '');
      out.special = types.length
        ? entry(
            bits.join(' · '),
            `${plural(types.length, 'special penalty', 'special penalties')}: ${list}`,
            changedList(types, start) ? 'ok' : 'plain'
          )
        : entry('None', 'no special penalties', 'plain');
    }
    // Disqualification
    out.limits = entry(
      P.dq > 0 ? `Out at ${P.dq} points` : 'Never out',
      `${P.dq > 0 ? `disqualified at ${pts(P.dq)}` : 'nobody is disqualified by points'}.`,
      P.dq > 0 ? 'ok' : 'plain'
    );
    return out;
  }

  const ENTITIES = {
    penaltysystems: [describePenalty, railPenalty]
  };
  const has = (entity: string) => Object.prototype.hasOwnProperty.call(ENTITIES, entity);
  const describe = (entity: string, v: SF.SystemFormValues, ctx: SF.SystemWordsContext) =>
    has(entity)
      ? (ENTITIES as Record<string, SF.SystemWordsOf[]>)[entity][0](v || {}, ctx || {})
      : { pills: [], say: [], ready: READY.name, notes: {}, strip: null };
  const rail = (entity: string, v: SF.SystemFormValues, ctx: SF.SystemWordsContext) =>
    has(entity) ? (ENTITIES as Record<string, SF.SystemWordsOf[]>)[entity][1](v || {}, ctx || {}) : {};

  const api = { has, describe, rail, typesOf };
  root.SystemWords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SystemWords: typeof SystemWordsLib;
