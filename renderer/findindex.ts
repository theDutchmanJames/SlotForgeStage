// (2.4.0, SlotForgeRestyle.md "Find Everything") what Find (Ctrl K) searches, and how: every kind of thing of the app (racers, cars, strips, teams,
// events, race setups, series, race systems, layouts and the other Customization items, settings, Help and pages), each with a line of
// facts and a preview; the best match first (a whole word, the start of a word, a few letters in order, one letter wrong), the things linked to it
// (the events on a strip, of a racer), the count of every kind for the filter chips, and the actions of each (the first one is Enter).
// Pure: mainbar.js reads the lists and draws the panel; tests/findeverything.test.js checks this file in Node.
const FindIndexLib = (function (root: any) {
  // any: the page's window or Node's globalThis: the module is set on it by name
  'use strict';
  const St: typeof DragStatsLib = typeof module !== 'undefined' ? require!('./drag/stats.js') : root.DragStats;
  const U: typeof DragUnitsLib = typeof module !== 'undefined' ? require!('./drag/units.js') : root.DragUnits;
  const norm = (s: unknown) =>
    String(s === null || s === undefined ? '' : s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\p{L}\p{M}\p{N}.:]+/gu, ' ')
      .trim();
  const etText = (us: unknown) => (Number(us) > 0 ? U.fmt(Number(us), 3) : '');
  const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const DAY: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };
  // (2.4.0 review, speed) the date formats are made once: making one per date was most of the time of building the index (14x faster with 1000 races)
  const FMT = {
    day: new Intl.DateTimeFormat('en-GB', DAY),
    year: new Intl.DateTimeFormat('en-GB', { ...DAY, year: 'numeric' }),
    month: new Intl.DateTimeFormat('en-GB', { month: 'long' })
  };
  const dayText = (iso: string | number | Date, year?: boolean) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : (year ? FMT.year : FMT.day).format(d).replace(/,/g, '');
  };
  const monthText = (iso: string | number | Date) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : FMT.month.format(d);
  };
  const SESSION_KIND = {
    testTune: 'Test & Tune',
    qualifying: 'Qualifying',
    ladder: 'Eliminations ladder',
    bracket: 'Bracket',
    index: 'Index',
    koth: 'King of the Hill',
    match: 'Match race',
    proxy: 'Proxy',
    program: 'Club event program'
  };

  // the filter chips, in their order; the kinds that are not a chip of their own count under All only
  const KINDS = [
    ['all', 'All'],
    ['driver', 'Racers'],
    ['car', 'Cars'],
    ['track', 'Strips'],
    ['team', 'Teams'],
    ['race', 'Events'],
    ['setup', 'Race setups'],
    ['champ', 'Series'],
    ['system', 'Race systems'],
    ['custom', 'Customization'],
    ['setting', 'Settings'],
    ['help', 'Help'],
    ['page', 'Pages']
  ];
  // the groups of the list, in their order (under All)
  const GROUPS = [
    ['do', 'Do'],
    ['driver', 'Racers'],
    ['car', 'Cars'],
    ['track', 'Strips'],
    ['team', 'Teams'],
    ['race', 'Events'],
    ['setup', 'Race setups'],
    ['champ', 'Series'],
    ['system', 'Race systems'],
    ['custom', 'Customization'],
    ['page', 'Pages'],
    ['setting', 'Settings'],
    ['help', 'Help']
  ];
  const ORDER = Object.fromEntries(GROUPS.map(([k], i) => [k, i]));
  const ICON = {
    driver: 'driver',
    car: 'car',
    track: 'pin',
    team: 'users',
    race: 'flag',
    setup: 'setup',
    champ: 'championship',
    system: 'sliders',
    custom: 'custom',
    setting: 'settings',
    help: 'info',
    page: 'arrow',
    do: 'bolt'
  };

  // an item ready to be searched: its key, its icon, its words
  function prep(it: SF.FindEntry) {
    it.key = it.kind + ':' + (it.id || it.t);
    it.icon = it.icon || (ICON as Record<string, string>)[it.kind];
    it.tn = norm(it.t);
    it.tw = it.tn.split(' ').filter(Boolean);
    it.ow = norm([it.sub, it.w, ...(it.words || [])].join(' '))
      .split(' ')
      .filter(Boolean);
    return it as SF.FindItem;
  }

  // ---- the index: one item per thing, with its words, its facts and its links ----
  // D: { drivers, slotcars, tracks, teams, racesetups, series, events, passes, layouts, customwidgets, audiosets, imagesets,
  //      systems: [{ e, sub, label, list }], help: [{ id, title, note }], pages: [{ t, w, icon, go }], actions: [{ t, w, icon, id, sub }] }
  // ctx: { titleOf(e, x), standing(series) -> { leader, driven } }
  function build(D: any = {}, ctx: SF.FindContext = {}) {
    // any: the lists of records by kind (and the systems, Help, pages and actions), read loosely
    const items: SF.FindItem[] = [];
    const titleOf = (e: string, x: { name?: string }) => (ctx.titleOf ? ctx.titleOf(e, x) : x.name) || '';
    const list = (k: string) => (Array.isArray(D[k]) ? D[k].filter(x => x && x.id) : []);
    const events = list('events')
      .slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const passes: SF.DragPassRow[] = Array.isArray(D.passes) ? D.passes.filter(Boolean) : [];
    const add = (it: SF.FindEntry) => {
      if (String(it.t || '').trim() && it.t !== '(unnamed)') items.push(prep(it));
    };
    // the figures of the saved passes, per racer, car, strip and event
    const by = (k: string) => {
      const m = new Map<string, SF.DragPassRow[]>();
      for (const p of passes) {
        const id = String((p as unknown as Record<string, unknown>)[k] || '');
        if (!id) continue;
        const l = m.get(id);
        if (l) l.push(p);
        else m.set(id, [p]);
      }
      return (id: string) => St.figures(m.get(id) || []);
    };
    const per = { driver: by('driverId'), car: by('carId'), track: by('trackId'), event: by('eventId') };
    const runText = (f: ReturnType<typeof St.figures>) => [
      f.passes ? plural(f.passes, 'pass', 'passes') : 'no passes yet',
      f.bestEtUs ? 'best ET ' + etText(f.bestEtUs) : ''
    ];
    const strips = (id: unknown) => events.filter(e => e.stripId === id && e.status !== 'planned').length;
    const teamOf = new Map();
    list('teams').forEach(t => (t.drivers || []).forEach((d: string) => teamOf.set(d, t)));
    const nameOf = (k: string, id: unknown) => {
      const x = list(k).find(y => y.id === id);
      return x ? titleOf(k, x) : '';
    };

    list('drivers').forEach(d => {
      const s = per.driver(d.id),
        team = teamOf.get(d.id);
      add({
        kind: 'driver',
        id: d.id,
        e: 'drivers',
        t: titleOf('drivers', d),
        sub: [team ? 'Team ' + team.name : '', ...runText(s)].filter(Boolean).join(' · '),
        w: 'Racer',
        words: [d.nickname, d.callsign, team && team.name],
        rec: d,
        facts: [
          ['Passes', s.passes],
          ['Wins', s.wins],
          ['Best ET', etText(s.bestEtUs) || '–', 'p'],
          ['Team', team ? team.name : '–']
        ],
        kicker: ['Racer', s.last ? 'last pass ' + dayText(s.last) : ''].filter(Boolean).join(' · ')
      });
    });
    list('slotcars').forEach(c => {
      const s = per.car(c.id),
        best = s.best;
      add({
        kind: 'car',
        id: c.id,
        e: 'slotcars',
        t: titleOf('slotcars', c),
        sub: [c.brand || c.make, c.raceClass || c.class, ...runText(s)].filter(Boolean).join(' · '),
        w: 'Slotcar',
        words: [c.number, c.brand, c.make, c.model],
        rec: c,
        facts: [
          ['Passes', s.passes],
          ['Wins', s.wins],
          ['Best ET', etText(s.bestEtUs) || '–', 'p'],
          ['By', (best && nameOf('drivers', best.driverId)) || '–']
        ],
        kicker: 'Slotcar'
      });
    });
    list('tracks').forEach(t => {
      const s = per.track(t.id),
        n = strips(t.id);
      const dist =
        ({ '660': '1/8 mile', '1000': '1000 ft', '1320': '1/4 mile' } as Record<string, string>)[String(t.timedFt || '660')] || '';
      add({
        kind: 'track',
        id: t.id,
        e: 'tracks',
        t: t.name,
        sub: [plural(Number(t.lanes) === 1 ? 1 : 2, 'lane'), dist, t.scale || ''].filter(Boolean).join(' · '),
        w: 'Strip',
        rec: t,
        facts: [
          ['Lanes', Number(t.lanes) === 1 ? 1 : 2],
          ['Distance', dist || '–'],
          ['Scale', t.scale || '–'],
          ['Low ET', etText(s.bestEtUs) || '–', 'p']
        ],
        kicker: ['Strip', n ? plural(n, 'event') : 'no event yet'].join(' · ')
      });
    });
    list('teams').forEach(t => {
      const names = (t.drivers || []).map((id: string) => nameOf('drivers', id)).filter(Boolean);
      add({
        kind: 'team',
        id: t.id,
        e: 'teams',
        t: t.name,
        sub: names.length
          ? plural(names.length, 'racer') + ': ' + names.slice(0, 4).join(', ') + (names.length > 4 ? '…' : '')
          : 'no racers yet',
        w: 'Team',
        words: names,
        rec: t,
        links: t.drivers || [],
        facts: [
          ['Racers', names.length],
          ['Class', t.raceClass || '–']
        ],
        lines: names,
        kicker: 'Team'
      });
    });
    const setups = list('racesetups');
    setups.forEach(su => {
      const track = nameOf('tracks', su.track || su.trackId);
      add({
        kind: 'setup',
        id: su.id,
        e: 'racesetups',
        t: su.name,
        sub: [(SESSION_KIND as Record<string, string>)[su.sessionType] || '', track].filter(Boolean).join(' · '),
        w: 'Race setup',
        rec: su,
        facts: [
          ['Kind', (SESSION_KIND as Record<string, string>)[su.sessionType] || '–'],
          ['Strip', track || '–']
        ],
        kicker: 'Race setup'
      });
    });
    events.forEach(e => {
      const f = per.event(e.id),
        kind = (SESSION_KIND as Record<string, string>)[e.kind] || 'Event',
        strip = nameOf('tracks', e.stripId),
        entries = (Array.isArray(e.entries) ? e.entries : []).filter(Boolean),
        results = (Array.isArray(e.results) ? e.results : []).filter(Boolean),
        won = e.status === 'done' && (e.ladder || e.koth || e.match) ? results[0] : null,
        planned = e.status === 'planned';
      add({
        kind: 'race',
        id: e.id,
        e: 'dragevents',
        t: e.name || kind,
        sub: [
          dayText(e.date),
          strip,
          won && won.driverName ? won.driverName + ' won' : planned ? 'planned' : '',
          entries.length ? plural(entries.length, 'entry', 'entries') : ''
        ]
          .filter(Boolean)
          .join(' · '),
        w: 'Event',
        date: e.date,
        planned,
        words: [dayText(e.date, true), monthText(e.date), kind, ...entries.flatMap((x: any) => [x.name, x.car])], // any: an entry as the event keeps it
        links: [e.stripId, e.setupId, ...entries.flatMap((x: any) => [x.driverId, x.carId])].filter(Boolean), // any: as above
        setupId: setups.some(x => x.id === e.setupId) ? e.setupId : '',
        facts: [
          ['Winner', (won && won.driverName) || '–'],
          ['Low ET', etText(f.bestEtUs) || '–', 'p'],
          ['Entries', entries.length],
          ['Passes', f.passes]
        ],
        lines: (results.length && !planned ? results.map((r: any) => r.driverName || '?') : entries.map((x: any) => x.name || '?')).slice(
          0,
          6
        ), // any: a row of the results, or an entry
        kicker: [kind, dayText(e.date, true), strip].filter(Boolean).join(' · ')
      });
    });
    list('series').forEach(c => {
      const x = (ctx.standing && ctx.standing(c)) || {};
      add({
        kind: 'champ',
        id: c.id,
        e: 'dragseries',
        t: c.name,
        sub: [x.driven !== undefined ? plural(x.driven, 'round') + ' raced' : '', x.leader ? x.leader + ' leads' : '']
          .filter(Boolean)
          .join(' · '),
        w: 'Series',
        links: x.events || [],
        facts: [
          ['Rounds raced', x.driven !== undefined ? x.driven : '–'],
          ['Leader', x.leader || '–']
        ],
        kicker: 'Series'
      });
    });
    (Array.isArray(D.systems) ? D.systems : []).forEach(
      (g: { e: string; sub: string; label: string; list?: ({ id?: string; name?: string } | null)[] }) =>
        (g.list || []).forEach((r: { id?: string; name?: string } | null) => {
          if (r && r.id)
            add({
              kind: 'system',
              id: r.id,
              e: g.e,
              sub0: g.sub,
              t: r.name,
              sub: g.label,
              w: 'Race Setup',
              kicker: g.label,
              page: { tab: 'setup', setupSub: g.sub }
            });
        })
    );
    [
      ['layouts', 'layouts', 'Layout', 'screen'],
      ['customwidgets', 'widgets', 'Widget', 'layers'],
      ['audiosets', 'audio', 'Audio set', 'say'],
      ['imagesets', 'images', 'Picture set', 'paint']
    ].forEach(([e, sub, what, icon]) =>
      list(e).forEach(r =>
        add({
          kind: 'custom',
          id: r.id,
          e,
          t: r.name,
          sub: [what, r.note, r.widgets ? plural(r.widgets.length, 'widget') : ''].filter(Boolean).join(' · '),
          w: 'Customization',
          icon,
          kicker: what,
          page: { tab: 'custom', customSub: sub }
        })
      )
    );
    (Array.isArray(D.help) ? D.help : []).forEach((h: { id: string; title: string; note?: string; words?: unknown[] }) =>
      add({ kind: 'help', id: h.id, t: h.title, sub: h.note || '', w: 'Help', kicker: 'Help', words: h.words })
    );
    (Array.isArray(D.pages) ? D.pages : []).forEach((p: Partial<SF.FindEntry>) =>
      add({ kind: 'page', ...p, id: p.id || p.t + '@' + (p.w || '') })
    );
    (Array.isArray(D.actions) ? D.actions : []).forEach((a: Partial<SF.FindEntry>) => add({ kind: 'do', ...a }));
    return items;
  }

  // ---- matching ----
  // the letters of a in b in order, from the first one ("clb" in "club"); one letter wrong, missing, extra or two swapped ("anan" for "anna")
  const inOrder = (a: string, b: string) => {
    if (a[0] !== b[0]) return false;
    let i = 0;
    for (const ch of b) if (ch === a[i]) i++;
    return i === a.length;
  };
  function near(a: string, b: string) {
    if (Math.abs(a.length - b.length) > 1) return false;
    const m = a.length,
      n = b.length,
      d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    return d[m][n] <= 1;
  }
  // how well one typed word matches: 0 not at all
  function wordScore(w: string, it: SF.FindItem) {
    let s = 0;
    for (const x of it.tw) {
      if (x === w) s = Math.max(s, 100);
      else if (x.startsWith(w)) s = Math.max(s, 80);
      else if (w.length >= 3 && x.includes(w)) s = Math.max(s, 55);
      else if (w.length >= 3 && inOrder(w, x)) s = Math.max(s, 35);
      else if (w.length >= 4 && (near(w, x) || near(w, x.slice(0, w.length)))) s = Math.max(s, 30);
    }
    if (s >= 80) return s;
    for (const x of it.ow) {
      if (x === w) s = Math.max(s, 45);
      else if (x.startsWith(w)) s = Math.max(s, 40);
      else if (w.length >= 4 && x.includes(w)) s = Math.max(s, 25);
      else if (w.length >= 5 && near(w, x)) s = Math.max(s, 15);
    }
    return s;
  }
  // the score of an item for what was typed: -1 when a word is not found
  function score(it: SF.FindItem, q: unknown) {
    const n = norm(q),
      words = n.split(' ').filter(Boolean);
    if (!words.length) return 0;
    let total = 0;
    for (const w of words) {
      const s = wordScore(w, it);
      if (!s) return -1;
      total += s;
    }
    total = total / words.length;
    if (it.tn === n) total += 60;
    else if (it.tn.startsWith(n)) total += 30;
    else if (it.tn.includes(n)) total += 10;
    return total;
  }

  // ---- the search: { best, list (with their groups), counts } ----
  // o: { kind: a chip ('all' default), recent: [keys], settings: [items of the settings search], max }
  function search(
    items: SF.FindItem[],
    q: unknown,
    o: SF.FindSearchOptions = {}
  ): { best: SF.FindItem | null; list: any; counts: Record<string, number> } {
    // any: the items found, with their group (mainbar.ts keeps them in a variable typed by its first value)
    const raw = String(q || ''),
      only = /^\s*>/.test(raw),
      text = only ? raw.replace(/^\s*>/, '') : raw,
      kind = o.kind && o.kind !== 'all' ? o.kind : '';
    const pool = (only ? items.filter((x: SF.FindItem) => x.kind === 'do') : items).concat(only ? [] : o.settings || []);
    const counts = { all: 0 };
    // (something typed that holds no letter or number finds nothing: the list for an empty box would put an action under Enter)
    if (text.trim() && !norm(text)) return { best: null, list: [], counts };
    // "Its events": the events linked to one thing (a strip, a racer, a car, a series), the newest first
    if (o.of && o.of.id) {
      const list = items
        .filter((x: SF.FindItem) => x.kind === 'race' && eventOf(items, x, o.of!) && (!norm(text) || score(x, text) > 0))
        .sort((a: SF.FindItem, b: SF.FindItem) => String(b.date || '').localeCompare(String(a.date || '')));
      return {
        best: list[0] || null,
        list: list.slice(0, o.max || 60).map((x: SF.FindItem) => ({ ...x, g: linkedTitle(o.of) || 'Events' })),
        counts: { all: list.length, race: list.length }
      };
    }
    if (!norm(text)) {
      // nothing typed: Recent and Do; a chip lists all of its kind (the events newest first)
      if (kind) {
        const all = pool.filter((x: SF.FindItem) => x.kind === kind);
        all.sort((a: SF.FindItem, b: SF.FindItem) =>
          kind === 'race' ? String(b.date || '').localeCompare(String(a.date || '')) : a.t.localeCompare(b.t)
        );
        return {
          best: all[0] || null,
          list: all.slice(0, o.max || 60).map((x: SF.FindItem) => ({ ...x, g: GROUPS.find(g => g[0] === kind)![1] })),
          counts: countOf(pool)
        };
      }
      const byKey = new Map(items.map((x: SF.FindItem): [string, SF.FindItem] => [x.key, x]));
      // (a record that is gone is left out; a setting is kept as it was opened)
      const recent = (only ? [] : o.recent || [])
        .map((r: string | SF.FindItem) =>
          typeof r === 'string' ? byKey.get(r) : r && (byKey.get(r.key) || (r.kind === 'setting' && r.setting ? r : null))
        )
        .filter((x: SF.FindItem | null | undefined) => x && x.t) as SF.FindItem[];
      const dos = pool.filter((x: SF.FindItem) => x.kind === 'do');
      const list = [
        ...recent.slice(0, 6).map((x: SF.FindItem) => ({ ...x, g: 'Recent' })),
        ...dos.map((x: SF.FindItem) => ({ ...x, g: 'Do' }))
      ];
      return { best: list[0] || null, list, counts: countOf(pool) };
    }
    const hits: { x: SF.FindItem; s: number }[] = [];
    pool.forEach((x: SF.FindItem) => {
      const s = x.kind === 'setting' && x.score !== undefined ? x.score : score(x, text);
      if (s > 0) hits.push({ x, s });
    });
    hits.sort(
      (a, b) =>
        b.s - a.s ||
        (a.x.kind === 'race' && b.x.kind === 'race'
          ? String(b.x.date || '').localeCompare(String(a.x.date || ''))
          : ORDER[a.x.kind] - ORDER[b.x.kind])
    );
    hits.forEach(h => {
      counts.all++;
      (counts as Record<string, number>)[h.x.kind] = ((counts as Record<string, number>)[h.x.kind] || 0) + 1;
    });
    const shown = kind ? hits.filter(h => h.x.kind === kind) : hits;
    if (!shown.length) return { best: null, list: [], counts };
    const best = shown[0].x;
    const out = [{ ...best, g: 'Best match' }];
    const used = new Set([best.key]);
    // the things linked to the best match: the events on a strip, of a racer or a car, of a series; the racers of a team
    if (!kind || kind === 'race') {
      const linked = linkedOf(items, best).filter((x: SF.FindItem) => !used.has(x.key));
      if (linked.length) {
        const g = linkedTitle(best);
        linked.slice(0, kind ? 30 : 4).forEach((x: SF.FindItem) => {
          used.add(x.key);
          out.push({ ...x, g });
        });
      }
    }
    const per = {};
    shown.forEach(({ x }) => {
      if (used.has(x.key)) return;
      (per as Record<string, number>)[x.kind] = ((per as Record<string, number>)[x.kind] || 0) + 1;
      if (!kind && (per as Record<string, number>)[x.kind] > (x.kind === 'race' ? 4 : 5)) return;
      if (kind && (per as Record<string, number>)[x.kind] > (o.max || 60)) return;
      used.add(x.key);
      out.push({ ...x, g: (GROUPS.find(g => g[0] === x.kind) || ['', 'More'])[1] });
    });
    // under All the groups follow each other in the order of GROUPS, after the best match and its links
    const lt = linkedTitle(best),
      head = out.filter(x => x.g === 'Best match' || (lt && x.g === lt)),
      rest = out.filter(x => !head.includes(x));
    rest.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
    return { best, list: [...head, ...rest], counts };
  }
  const countOf = (pool: SF.FindItem[]) => {
    const c = { all: pool.length };
    pool.forEach((x: SF.FindItem) => ((c as Record<string, number>)[x.kind] = ((c as Record<string, number>)[x.kind] || 0) + 1));
    return c;
  };
  // is this an event of that thing? A series knows its events; an event knows its strip, its race setup, its racers and its cars
  const eventOf = (items: SF.FindItem[], ev: SF.FindItem, of: Pick<SF.FindItem, 'id' | 'kind'>) => {
    if (of.kind !== 'champ') return (ev.links || []).includes(of.id);
    const c = items.find((x: SF.FindItem) => x.kind === 'champ' && x.id === of.id);
    return !!c && (c.links || []).includes(ev.id);
  };
  function linkedOf(items: SF.FindItem[], best: SF.FindItem | null | undefined) {
    if (!best) return [];
    if (best.kind === 'team') return items.filter((x: SF.FindItem) => x.kind === 'driver' && (best.links || []).includes(x.id));
    if (best.kind === 'driver') {
      const teams = items.filter((x: SF.FindItem) => x.kind === 'team' && (x.links || []).includes(best.id));
      return [...teams, ...items.filter((x: SF.FindItem) => x.kind === 'race' && (x.links || []).includes(best.id))];
    }
    if (['track', 'car', 'champ', 'setup'].includes(best.kind))
      return items.filter((x: SF.FindItem) => x.kind === 'race' && eventOf(items, x, best));
    return [];
  }
  const LINKED = {
    track: 'Events on ',
    car: 'Events with ',
    champ: 'Events of ',
    setup: 'Events with ',
    driver: 'With ',
    team: 'Racers of '
  };
  const linkedTitle = (best: Pick<SF.FindItem, 'kind' | 't'> | null | undefined) =>
    best && (LINKED as Record<string, string>)[best.kind] ? (LINKED as Record<string, string>)[best.kind] + best.t : '';

  // ---- the actions of an item: [{ id, label, icon }], the first one is Enter ----
  function actionsOf(it: SF.FindItem | null | undefined) {
    if (!it) return [];
    const races = { id: 'races', label: 'Its events', icon: 'flag' };
    switch (it.kind) {
      case 'driver':
        return [
          { id: 'edit', label: 'Edit the racer', icon: 'driver' },
          { ...races, label: 'Their events' },
          { id: 'book', label: 'The Record Book', icon: 'star' }
        ];
      case 'car':
        return [{ id: 'edit', label: 'Edit the car', icon: 'car' }, races, { id: 'book', label: 'The Record Book', icon: 'star' }];
      case 'track':
        return [{ id: 'edit', label: 'Open the strip', icon: 'pin' }, races, { id: 'book', label: 'The Record Book', icon: 'star' }];
      case 'team':
        return [{ id: 'edit', label: 'Edit the team', icon: 'users' }];
      case 'race':
        return [
          { id: 'open', label: it.planned ? 'Open the event' : 'Open its results', icon: 'flag' },
          ...(it.setupId ? [{ id: 'again', label: 'Race it again: Home', icon: 'lights' }] : [])
        ];
      case 'setup':
        return [
          { id: 'edit', label: 'Edit the race setup', icon: 'setup' },
          { id: 'home', label: 'Race with it: Home', icon: 'lights' }
        ];
      case 'champ':
        return [
          { id: 'standings', label: 'The standings', icon: 'championship' },
          { id: 'edit', label: 'Edit the series', icon: 'setup' },
          races
        ];
      case 'system':
      case 'custom':
        return [{ id: 'edit', label: 'Edit it', icon: it.icon || 'sliders' }];
      case 'help':
        return [{ id: 'open', label: 'Read it in Help', icon: 'info' }];
      case 'do':
        return [{ id: 'open', label: it.t, icon: it.icon }];
      default:
        return [{ id: 'open', label: 'Open', icon: 'arrow' }];
    }
  }

  // ---- Recent: the last things opened (the newest first, each once) ----
  const RECENT_MAX = 8;
  function remember(list: unknown, it: SF.FindItem | null | undefined) {
    if (!it || !it.key || it.kind === 'do') return Array.isArray(list) ? list : [];
    const keep: Partial<SF.FindItem> = { key: it.key, kind: it.kind, t: it.t, w: it.w, icon: it.icon };
    if (it.kind === 'setting') keep.setting = it.setting;
    if (it.kind === 'page') keep.go = it.go;
    return [keep, ...(Array.isArray(list) ? list : []).filter(x => x && x.key !== it.key)].slice(0, RECENT_MAX);
  }

  const api = {
    KINDS,
    GROUPS,
    ICON,
    norm,
    prep,
    build,
    score,
    search,
    actionsOf,
    remember,
    linkedOf,
    near,
    inOrder,
    dayText
  };
  root.FindIndex = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FindIndex: typeof FindIndexLib;
