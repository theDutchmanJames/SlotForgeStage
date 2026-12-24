// The systems of Race Setup that a drag club can make (SlotForge Stage, Drag/docs/previews/race-setup.html): classes and their index, tyre systems, evenings of
// track and weather, series and ladder templates. Each page is a list of cards; a card opens one window (DragUI.editor). A series also opens as a page with its
// standings. Tyres and weather are shown and give advice: nothing made here changes a time or a result.
const DragSystemsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    F: typeof DragStatsLib = node ? require!('./drag/stats.js') : root.DragStats,
    E: typeof DragEventsLib = node ? require!('./drag/event.js') : root.DragEvents,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData;
  const { esc, et, icon } = G;
  type Data = Awaited<ReturnType<typeof G.read>>;
  type Rec = Record<string, any>; // any: a record of one of these systems, read by name with checks
  const n = G.numOf;
  const listOf = (v: unknown): any[] => (Array.isArray(v) ? v : []); // any: a list inside a stored record

  // ---- the series ----
  const seriesOf = (d: Data, ev: Rec) =>
    String(ev.seriesId !== undefined ? ev.seriesId || '' : (G.byId(d.setups, ev.setupId) as Rec | null)?.series || '');
  // the rounds of a series: its events in order, with the points every racer got
  function roundsOf(d: Data, s: Rec, live?: Rec | null) {
    const all = [...d.events.filter(e => !live || e.id !== live.id), ...(live ? [live] : [])];
    return all
      .filter(e => ['done', 'running'].includes(String(e.status)) && seriesOf(d, e) === s.id && (e.ladder || e.qualifying))
      .filter(e => (!s.from || String(e.date).slice(0, 10) >= s.from) && (!s.to || String(e.date).slice(0, 10) <= s.to))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .map(e => {
        const ev = EventPages.eventOf(d, e.id) || e,
          profile = D.profileOf((e.profile || G.byId(d.profiles, e.profileId)) as Rec | null),
          records = EventPages.recordsOf(d, ev as never).map((r: { entryId: string }) => r.entryId),
          mine = s.classId ? { ...ev, entries: listOf(ev.entries).filter((x: Rec) => x.classId === s.classId) } : ev,
          champ = ev.ladder ? E.champion(ev.ladder) : null,
          winner = champ ? listOf(ev.entries).find((x: Rec) => x.id === champ) : null;
        return {
          id: String(e.id),
          name: String(e.name || ''),
          date: String(e.date || ''),
          provisional: e.status !== 'done',
          scores: F.eventScores(mine, profile.points, records),
          winner: winner ? String(winner.driverId || '') : ''
        };
      });
  }
  type Round = { id: string; scores: Record<string, { total: number }>; winner?: string };
  // the table: the points of every round, the worst ones dropped when only the best N count
  function table(rounds: Round[], best = 0) {
    const ids = [...new Set(rounds.flatMap(r => Object.keys(r.scores)))];
    const rows = ids.map(id => {
      const points = rounds.map(r => (r.scores[id] ? r.scores[id].total : null)),
        order = points.map((p, i) => ({ p: p ?? -1, i })).filter(x => x.p >= 0),
        keep = new Set((best > 0 ? order.sort((a, b) => b.p - a.p || a.i - b.i).slice(0, best) : order).map(x => x.i));
      return {
        id,
        points,
        dropped: points.map((p, i) => p !== null && !keep.has(i)),
        total: points.reduce<number>((s, p, i) => s + (p !== null && keep.has(i) ? p : 0), 0),
        rounds: order.length,
        wins: rounds.filter(r => r.winner === id).length
      };
    });
    rows.sort((a, b) => b.total - a.total || b.wins - a.wins || a.id.localeCompare(b.id));
    let place = 0;
    return rows.map((r, i) => {
      if (!i || r.total !== rows[i - 1].total || r.wins !== rows[i - 1].wins) place = i + 1;
      return { ...r, place };
    });
  }
  // how a series stands in a few words (Find): the rounds raced, the leader, and its events
  function summary(d: Data, s: Rec) {
    const rounds = roundsOf(d, s),
      top = table(rounds, Number(s.best) || 0)[0];
    return { driven: rounds.length, leader: top && top.total > 0 ? G.racerName(d, top.id) : '', events: rounds.map(r => r.id) };
  }
  // what a finished event did for the points: per entry the points of the evening and, with a series, where the racer stands in it now. Null: no points.
  // (a racer with two cars scores once, with the better one: shown on the entry that finished first)
  function afterEvent(d: Data, eventId: string): Record<string, SF.DragResultPoints> | null {
    const e = d.events.find(x => x.id === eventId) as Rec | undefined;
    if (!e || e.status !== 'done' || !(e.ladder || e.qualifying)) return null;
    const ev = EventPages.eventOf(d, eventId) || e,
      profile = D.profileOf((e.profile || G.byId(d.profiles, e.profileId)) as Rec | null),
      records = EventPages.recordsOf(d, ev as never).map((r: { entryId: string }) => r.entryId),
      scores = F.eventScores(ev, profile.points, records),
      s = G.byId(d.series, seriesOf(d, e)) as Rec | null,
      rounds = s ? roundsOf(d, s) : [],
      standing = s && rounds.some(r => r.id === eventId) ? table(rounds, Number(s.best) || 0) : [];
    if (!Object.values(scores).some(p => p.total > 0)) return null;
    const out: Record<string, SF.DragResultPoints> = {},
      had = new Set<string>();
    for (const r of [...listOf(ev.results).map((x: Rec) => x.entryId), ...listOf(ev.entries).map((x: Rec) => x.id)]) {
      const x = listOf(ev.entries).find((y: Rec) => y.id === r),
        who = x && String(x.driverId || '');
      if (!who || had.has(who) || !scores[who]) continue;
      had.add(who);
      const at = standing.find(t => t.id === who);
      out[r] = {
        points: scores[who].total,
        ...(s && at && at.total > 0 ? { series: String(s.name || 'Series'), place: at.place, total: at.total } : {})
      };
    }
    return out;
  }
  // the teams: the sum of the points of their racers
  const teamTable = (rows: { id: string; total: number }[], teams: Rec[]) =>
    teams
      .map(t => ({
        name: String(t.name || 'Team'),
        racers: listOf(t.drivers).filter(x => rows.some(r => r.id === x)).length,
        total: rows.filter(r => listOf(t.drivers).includes(r.id)).reduce((s, r) => s + r.total, 0)
      }))
      .filter(t => t.racers)
      .sort((a, b) => b.total - a.total);

  function seriesHtml(d: Data, s: Rec, teams: Rec[]) {
    const live = EventPages.liveEvent(),
      rounds = roundsOf(d, s, live),
      rows = table(rounds, Number(s.best) || 0),
      planned = Math.max(Number(s.rounds) || 0, rounds.length),
      last = rounds[rounds.length - 1],
      lead = rows[0] ? rows[0].total : 0;
    const band = `<section class="drp-season"><div><h3>The season</h3><span>${planned} ${planned === 1 ? 'round' : 'rounds'}${rounds.length ? ` · ${esc(G.day(rounds[0].date, { day: 'numeric', month: 'short' }))} – ${esc(G.day(s.to || last.date, { day: 'numeric', month: 'short' }))}` : ''}</span></div><ol>${Array.from({ length: Math.min(planned, 40) }, (_, i) => `<li class="${rounds[i] ? (rounds[i].provisional ? 'now' : 'done') : ''}" title="${esc(rounds[i] ? rounds[i].name : 'Not raced yet')}"><i></i>R${i + 1}</li>`).join('')}</ol><div class="r">${last ? `Round ${rounds.length}<b>${last.provisional ? 'On the strip · provisional' : esc(last.name)}</b>` : 'No round yet'}</div></section>`;
    const back = `<div class="drp-evtop"><div><div class="drp-eye">Series${s.classId ? ' · ' + esc(G.className(d, s.classId)) : ''}</div><h2 class="drp-h2">${esc(s.name)}</h2></div><div class="row"><button type="button" class="btn" data-sys-back>← All series</button><button type="button" class="btn" data-sys-edit="${esc(s.id)}">Edit</button><button type="button" class="btn" data-sys-print>Print</button></div></div>`;
    if (!rows.length)
      return `${back}${band}${G.none('No round raced yet', 'Choose this series in a race setup (Series, tyres and weather). Every event raced with that setup becomes a round.')}`;
    const podium = rows
      .slice(0, 3)
      .map(
        r =>
          `<div class="drp-pod p${r.place}"><i>${r.place}</i><div><b>${esc(G.racerName(d, r.id))}</b><small>${G.many(r.wins, 'win')} · ${G.many(r.rounds, 'round')}</small></div><span class="num">${r.total}<small>${r.total === lead ? 'leads' : '−' + (lead - r.total)}</small></span></div>`
      )
      .join('');
    const bestOf = rounds.map(r => Math.max(...Object.values(r.scores).map(x => x.total), 0));
    const body = rows
      .map(
        r =>
          `<tr><td class="num${r.place <= 3 ? ' p' + r.place : ''}">${r.place}</td><td><b>${esc(G.racerName(d, r.id))}</b></td>${r.points.map((p, i) => `<td class="n${p !== null && p === bestOf[i] && p > 0 ? ' top' : ''}${rounds[i].provisional ? ' prov' : ''}${r.dropped[i] ? ' drop' : ''}">${p ?? '–'}</td>`).join('')}<td class="n"><b>${r.total}</b><i class="drp-ptbar" style="width:${lead ? Math.round((100 * r.total) / lead) : 0}%"></i></td></tr>`
      )
      .join('');
    const t = s.teams ? teamTable(rows, teams) : [];
    return `${back}${band}<div class="drp-podium">${podium}</div><div class="drp-tablebox drp-standings"><table><thead><tr><th>Pos</th><th>Racer</th>${rounds.map((r, i) => `<th class="n" title="${esc(r.name)}">R${i + 1}</th>`).join('')}<th class="n">Points</th></tr></thead><tbody>${body}</tbody></table></div><div class="drp-legend"><span><i class="top"></i>best score of the round</span>${rounds.some(r => r.provisional) ? '<span><i class="prov"></i>on the strip now, not final</span>' : ''}${Number(s.best) > 0 ? `<span>struck through: not counted, only the best ${s.best} rounds do</span>` : ''}<span>Points per round come from the rule profile of the event.</span></div>${t.length ? G.card('Teams', `<table><thead><tr><th>Pos</th><th>Team</th><th class="n">Racers</th><th class="n">Points</th></tr></thead><tbody>${t.map((x, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(x.name)}</b></td><td class="n">${x.racers}</td><td class="n"><b>${x.total}</b></td></tr>`).join('')}</tbody></table>`) : ''}`;
  }

  // ---- the kinds ----
  interface Kind {
    entity: SF.Entity;
    one: string;
    icon: string;
    tone: string;
    /** the field of a race setup that chooses it */
    field: string;
    words: (r: Rec, d: Data) => string;
    facts: (r: Rec, d: Data) => [string, string][];
    chips?: (r: Rec, d: Data) => string[];
    none: [string, string, string[]];
    starts: [string, string, Rec][];
    fields: (d: Data, r: Rec) => Parameters<typeof G.editor>[0]['fields'];
    value: (r: Rec) => Rec;
    clean: (v: Rec) => Rec;
    check?: (v: Rec) => string;
    lead?: (v: Rec) => string;
    list: (d: Data) => Rec[];
  }
  const clockLabel = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
  // the simulated evening of a track & weather record: the track temperature falls (or rises) evenly over the hours; the grip is DragStats.grip
  const tempAt = (r: Rec, min: number) => {
    const from = n(r.fromC) ?? 24,
      to = n(r.toC) ?? from,
      total = Math.max(1, (n(r.hours) ?? 3) * 60);
    return Math.round((from + (to - from) * Math.max(0, Math.min(1, min / total))) * 10) / 10;
  };
  const gripAt = (r: Rec, min: number, preps: number[] = []) => {
    const a = F.grip({ passesPerHour: n(r.passesPerHour) ?? 40, minutes: Math.max(10, min), step: 10, trackC: tempAt(r, min), preps });
    return a[a.length - 1].grip;
  };
  function eveningSvg(r: Rec) {
    const total = Math.round((n(r.hours) ?? 3) * 60),
      W = 560,
      H = 130;
    const pts = Array.from({ length: 13 }, (_, i) => (total * i) / 12),
      line = (f: (m: number) => number, lo: number, hi: number) =>
        pts
          .map(
            (m, i) =>
              `${i ? 'L' : 'M'}${(34 + (i / 12) * (W - 70)).toFixed(1)} ${(12 + (H - 40) * (1 - (f(m) - lo) / (hi - lo || 1))).toFixed(1)}`
          )
          .join('');
    const a = n(r.fromC) ?? 24,
      b = n(r.toC) ?? a,
      lo = Math.min(a, b) - 1,
      hi = Math.max(a, b) + 1;
    return `<svg class="drp-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="The simulated evening"><path class="step" style="stroke:var(--drp-amber)" d="${line(m => tempAt(r, m), lo, hi)}"/><path class="step" style="stroke:var(--drp-green)" d="${line(m => gripAt(r, m), 40, 100)}"/><text x="34" y="${H - 6}" class="m">0:00</text><text x="${W - 36}" y="${H - 6}" class="m">${clockLabel(total)}</text></svg><div class="drp-legend"><span><i style="background:var(--drp-amber)"></i>track ${a} to ${b} °C</span><span><i style="background:var(--drp-green)"></i>grip ${Math.round(gripAt(r, 0))} to ${Math.round(gripAt(r, total))} %</span></div>`;
  }
  const seedsOf = (r: Rec) => {
    const size = Number(r.size) || 16;
    return E.orderFits(r.seeds, size) ? (r.seeds as number[]) : E.seedOrder(size);
  };
  const recordOf = (d: Data, classId: string) =>
    RecordPage.books(d)
      .filter(b => b.classId === classId && b.et.now)
      .slice(0, 2)
      .map((b): [string, string] => [`Record · ${G.stripName(d, b.trackId)}`, `<b class="gold">${et(b.et.now!.value)}</b>`]);
  const KINDS: Record<string, Kind> = {
    classes: {
      entity: 'raceclasses',
      one: 'class',
      icon: 'layers',
      tone: '#8b93a3',
      field: 'classes',
      list: d => d.classes as Rec[],
      words: r =>
        n(r.indexEt)
          ? 'Races to its index: a car that runs under it breaks out in index racing.'
          : 'Heads-up: no index. Records are kept for this class on every strip.',
      facts: (r, d) => [
        ['Start', n(r.indexEt) ? `Index <b class="num">${et(Math.round(n(r.indexEt)! * 1e6))}</b>` : 'Heads-up'],
        ...(r.dialRule
          ? ([['Dial-in', r.dialRule === 'atIndex' ? 'At the class index' : 'Not quicker than the index']] as [string, string][])
          : []),
        ...(n(r.minWeight) ? ([['Minimum weight', `${n(r.minWeight)} g`]] as [string, string][]) : []),
        ...recordOf(d, r.id)
      ],
      chips: (r, d) => [G.many(d.cars.filter(c => (c as Rec).raceClass === r.id).length, 'car')],
      none: [
        'No class yet',
        'Without a class every car races in one group, and the records are kept per strip.',
        ['Records of its own on every strip', 'An index, for index racing', 'A minimum weight for the check-in']
      ],
      starts: [
        ['Pro Stock', 'Heads-up, first to the finish', { name: 'Pro Stock', color: '#e5484d' }],
        ['Bracket', 'Every car on its own dial-in', { name: 'Bracket', color: '#2f9fc5' }],
        ['Index 1.15', 'Everybody runs to 1.1500', { name: 'Index 1.15', color: '#e0a82e', indexEt: 1.15 }]
      ],
      value: r => ({ name: '', color: '#63b9db', indexEt: '', dialRule: '', minWeight: '', icon: 'car', ...r }),
      clean: v => ({
        name: v.name.trim(),
        color: v.color,
        indexEt: n(v.indexEt),
        dialRule: v.dialRule || '',
        minWeight: n(v.minWeight),
        icon: v.icon || 'car'
      }),
      check: v => (v.dialRule && !n(v.indexEt) ? 'A dial-in rule needs a class index.' : ''),
      fields: () => [
        { key: 'name', label: 'Name', type: 'text', placeholder: 'Pro Stock' },
        { key: 'color', label: 'Colour', type: 'color' },
        {
          key: 'indexEt',
          label: 'Class index',
          hint: 'The ET every car of the class runs to in index racing. Empty: heads-up.',
          type: 'num',
          unit: 's',
          min: 0.1,
          max: 60,
          step: 0.01
        },
        {
          key: 'dialRule',
          label: 'Dial-in in a bracket race',
          hint: 'Advice for the race director: a dial-in is never refused.',
          type: 'select',
          options: [
            ['', 'Any dial-in'],
            ['atIndex', 'At the class index'],
            ['notUnder', 'Not quicker than the index']
          ]
        },
        {
          key: 'minWeight',
          label: 'Minimum weight',
          hint: 'The check-in of an event says when a car is under it.',
          type: 'num',
          unit: 'g',
          min: 0,
          max: 5000,
          step: 1
        }
      ]
    },
    tyres: {
      entity: 'tyresystems',
      one: 'tyre system',
      icon: 'gauge',
      tone: '#9b7bf0',
      field: 'tyreSystem',
      list: d => d.tyresystems as Rec[],
      words: r =>
        `Sets are counted pass by pass: ${
          listOf(r.compounds)
            .map(c => `${esc(c.name)} lasts about ${esc(c.passes)} passes`)
            .join(', ') || 'the standard compounds'
        }. Shown and spoken as advice, never changes a time.`,
      facts: r => [
        [
          'Compounds',
          esc(
            listOf(r.compounds)
              .map(c => c.name)
              .join(' · ') || 'Standard'
          )
        ],
        ['Warn at', `${Number(r.warnAt) || 80} % of its life`]
      ],
      chips: (r, d) => [G.many(d.cars.filter(c => (c as Rec).tyreSystem === r.id).length, 'car')],
      none: [
        'No tyre system yet',
        'The standard compounds are used until you make your own: soft 80, medium 120 and hard 180 passes.',
        ['How many passes each compound lasts', 'When a set is near its end', 'Display and advice only']
      ],
      starts: [
        [
          'Club slicks',
          'Soft 80, medium 120, hard 180',
          {
            name: 'Club slicks',
            compounds: [
              { name: 'Soft', passes: 80 },
              { name: 'Medium', passes: 120 },
              { name: 'Hard', passes: 180 }
            ],
            warnAt: 80
          }
        ],
        [
          'One compound',
          'A control tyre of 150 passes',
          { name: 'Control tyre', compounds: [{ name: 'Control', passes: 150 }], warnAt: 80 }
        ],
        [
          'Foam and rubber',
          'Foam 60, silicone 250',
          {
            name: 'Foam and rubber',
            compounds: [
              { name: 'Foam', passes: 60 },
              { name: 'Silicone', passes: 250 }
            ],
            warnAt: 85
          }
        ]
      ],
      value: r => ({
        name: '',
        compounds: [
          { name: 'Soft', passes: 80 },
          { name: 'Medium', passes: 120 },
          { name: 'Hard', passes: 180 }
        ],
        warnAt: 80,
        ...r
      }),
      clean: v => ({
        name: v.name.trim(),
        compounds: listOf(v.compounds)
          .filter(c => String(c.name || '').trim())
          .map(c => ({ name: String(c.name).trim(), passes: Math.round(n(c.passes)!) })),
        warnAt: n(v.warnAt) ?? 80
      }),
      check: v => {
        const rows = listOf(v.compounds).filter(c => String(c.name || '').trim());
        return !rows.length
          ? 'Add at least one compound.'
          : rows.some(c => !(n(c.passes)! >= 1))
            ? 'Type how many passes each compound lasts.'
            : '';
      },
      fields: () => [
        { key: 'name', label: 'Name', type: 'text', placeholder: 'Club slicks' },
        {
          key: 'compounds',
          label: 'Compounds',
          hint: 'A set of a car takes the life of the compound with the same name.',
          type: 'rows',
          cols: [
            { key: 'name', label: 'Compound', type: 'text', placeholder: 'Soft' },
            { key: 'passes', label: 'Lasts (passes)', type: 'num', width: '110px' }
          ]
        },
        {
          key: 'warnAt',
          label: 'Warn at',
          hint: 'From here a set is shown as near its end.',
          type: 'num',
          unit: '% of its life',
          min: 10,
          max: 100,
          step: 5
        }
      ]
    },
    weather: {
      entity: 'trackweather',
      one: 'evening',
      icon: 'weather',
      tone: '#4b8ff0',
      field: 'trackWeather',
      list: d => d.trackweather as Rec[],
      words: r =>
        `A simulated evening of ${n(r.hours) ?? 3} hours: the track goes from ${n(r.fromC) ?? 24} to ${n(r.toC) ?? 24} °C and rubbers in pass by pass. Feeds the dial-in advice; never changes a time.`,
      facts: r => [
        ['Real conditions', 'Typed in by hand'],
        ['Rain delay', n(r.rainChance) ? `${n(r.rainChance)} % an hour · ${n(r.rainMin) ?? 15} min` : 'Off']
      ],
      none: [
        'No evening yet',
        'The real conditions are typed in at the start of a session. A simulated evening adds a forecast for the dial-in advice.',
        ['The track cools (or warms) over the evening', 'It rubbers in with every pass', 'Now and then a rain delay, if you want one']
      ],
      starts: [
        [
          'Summer evening',
          'Cools from 27 to 21 °C',
          { name: 'Summer evening', fromC: 27, toC: 21, hours: 3, passesPerHour: 40, rainChance: 5, rainMin: 15 }
        ],
        [
          'Heated club room',
          'Warms from 19 to 23 °C',
          { name: 'Heated club room', fromC: 19, toC: 23, hours: 3, passesPerHour: 40, rainChance: 0, rainMin: 15 }
        ],
        [
          'Steady track',
          '22 °C all evening',
          { name: 'Steady track', fromC: 22, toC: 22, hours: 4, passesPerHour: 30, rainChance: 0, rainMin: 15 }
        ]
      ],
      value: r => ({ name: '', fromC: 24, toC: 21, hours: 3, passesPerHour: 40, rainChance: 0, rainMin: 15, ...r }),
      clean: v => ({
        name: v.name.trim(),
        fromC: n(v.fromC) ?? 24,
        toC: n(v.toC) ?? 24,
        hours: n(v.hours) ?? 3,
        passesPerHour: n(v.passesPerHour) ?? 40,
        rainChance: n(v.rainChance) ?? 0,
        rainMin: n(v.rainMin) ?? 15
      }),
      lead: v => eveningSvg(v),
      fields: () => [
        { key: 'name', label: 'Name', type: 'text', placeholder: 'Summer evening' },
        { key: 'fromC', group: 'The evening', label: 'Track at the start', type: 'num', unit: '°C', min: -10, max: 60, step: 1 },
        { key: 'toC', group: 'The evening', label: 'Track at the end', type: 'num', unit: '°C', min: -10, max: 60, step: 1 },
        { key: 'hours', group: 'The evening', label: 'How long', type: 'num', unit: 'hours', min: 0.5, max: 24, step: 0.5 },
        {
          key: 'passesPerHour',
          group: 'The evening',
          label: 'Passes an hour',
          hint: 'More passes rubber the track in sooner.',
          type: 'num',
          min: 0,
          max: 600,
          step: 5
        },
        {
          key: 'rainChance',
          group: 'Rain delay',
          label: 'Chance of rain',
          hint: 'The next pair waits until it is over; you can go on anyway. Only a pause: no time changes. 0 is off.',
          type: 'num',
          unit: '% an hour',
          min: 0,
          max: 100,
          step: 5
        },
        {
          key: 'rainMin',
          group: 'Rain delay',
          label: 'It lasts',
          type: 'num',
          unit: 'min',
          min: 1,
          max: 120,
          step: 5,
          when: v => n(v.rainChance)! > 0
        }
      ]
    },
    series: {
      entity: 'dragseries',
      one: 'series',
      icon: 'championship',
      tone: '#e75f9a',
      field: 'series',
      list: d => d.series as Rec[],
      words: r =>
        `${r.classId ? 'One class' : 'Every class'}${Number(r.best) > 0 ? `, the best ${r.best} rounds count` : ', every round counts'}. The points of a round come from the rule profile.`,
      facts: (r, d) => {
        const rounds = roundsOf(d, r),
          rows = table(rounds, Number(r.best) || 0);
        return [
          [
            'Raced',
            `${rounds.length}${Number(r.rounds) ? ` of ${r.rounds}` : ''} ${rounds.length === 1 && !Number(r.rounds) ? 'round' : 'rounds'}`
          ],
          ['Leads', rows[0] ? `<b>${esc(G.racerName(d, rows[0].id))}</b> · ${rows[0].total}` : '–']
        ];
      },
      none: [
        'No series yet',
        'A season of events with one table. Choose the series in a race setup and every event raced with it counts.',
        ['Points per round reached, from the rule profile', 'Only the best rounds, if you want', 'A team table as well']
      ],
      starts: [
        ['Club Series', 'Twelve rounds, all count', { name: `Club Series ${new Date().getFullYear()}`, rounds: 12, best: 0 }],
        ['Best 8 of 10', 'The two worst rounds are dropped', { name: 'Winter Series', rounds: 10, best: 8 }],
        ['Team series', 'With a table for the teams', { name: 'Team Series', rounds: 8, best: 0, teams: true }]
      ],
      value: r => ({ name: '', classId: '', from: '', to: '', rounds: '', best: '', teams: false, ...r }),
      clean: v => ({
        name: v.name.trim(),
        classId: v.classId || '',
        from: v.from || '',
        to: v.to || '',
        rounds: n(v.rounds) ?? 0,
        best: n(v.best) ?? 0,
        teams: !!v.teams
      }),
      check: v => (v.from && v.to && v.from > v.to ? 'The last day is before the first.' : ''),
      fields: d => [
        { key: 'name', label: 'Name', type: 'text', placeholder: 'Club Series' },
        {
          key: 'classId',
          label: 'Class',
          hint: 'Only the entries of this class score.',
          type: 'select',
          options: [['', 'Every class'], ...d.classes.map((c): [string, string] => [c.id, String(c.name)])]
        },
        { key: 'from', label: 'First day', hint: 'Optional.', type: 'date' },
        { key: 'to', label: 'Last day', hint: 'Optional.', type: 'date' },
        { key: 'rounds', label: 'Planned rounds', type: 'num', min: 0, max: 60 },
        { key: 'best', label: 'Only the best rounds count', hint: 'How many. 0 or empty: all of them.', type: 'num', min: 0, max: 60 },
        { key: 'teams', label: 'Team table', hint: 'The points of the racers of a team (Database › Teams) added up.', type: 'switch' }
      ]
    },
    ladders: {
      entity: 'laddertemplates',
      one: 'ladder template',
      icon: 'parallel',
      tone: '#e08a3c',
      field: 'ladderTemplate',
      list: d => d.ladders as Rec[],
      words: r => {
        const s = seedsOf(r);
        return r.order === 'draw'
          ? 'The pairs of round 1 are drawn by lot.'
          : r.order === 'own'
            ? `Own pairs: ${s[0]} v ${s[1]}, ${s[2]} v ${s[3]}${s.length > 4 ? ' …' : ''}`
            : `Classic: the best qualifier meets the last (${s[0]} v ${s[1]}, ${s[2]} v ${s[3]}${s.length > 4 ? ' …' : ''}).`;
      },
      facts: r => [
        ['Size', `${Number(r.size) || 16} cars`],
        ['Fewer entries', r.keepSize ? 'Byes in this ladder' : 'A smaller ladder'],
        ['After a round', r.reseed ? 'Seeded again' : 'The ladder stays as it is']
      ],
      none: [
        'No ladder template yet',
        'The built-in classic ladders (1 v 16, 8 v 9 …) are used until you make your own.',
        [
          'Your own pairs for round 1, for 4, 8, 16 or 32 cars',
          'Where the byes go with fewer entries',
          'Seeded again after every round, or a fixed ladder'
        ]
      ],
      starts: [
        [
          'Classic 16, seeded again',
          'Best left meets last left after every round',
          { name: 'Classic 16, seeded again', size: 16, order: 'classic', reseed: true, keepSize: false }
        ],
        [
          'Club 12 with 4 byes',
          'The top four qualifiers skip round 1',
          { name: 'Club 12 with 4 byes', size: 16, order: 'classic', reseed: false, keepSize: true }
        ],
        [
          'Bracket draw',
          'Pairs by lot, no qualifying needed',
          { name: 'Bracket draw', size: 16, order: 'draw', reseed: false, keepSize: false }
        ]
      ],
      value: r => ({ name: '', order: 'classic', reseed: false, keepSize: false, ...r, size: String(r.size || 16), seeds: seedsOf(r) }),
      clean: v => ({
        name: v.name.trim(),
        size: Number(v.size),
        order: v.order,
        reseed: !!v.reseed,
        keepSize: !!v.keepSize,
        seeds: v.order === 'own' ? listOf(v.seeds).map(Number) : []
      }),
      check: v => {
        if (v.order !== 'own') return '';
        const s = listOf(v.seeds).slice(0, Number(v.size)).map(Number);
        if ((E.orderFits as (o: unknown, size: number) => boolean)(s, Number(v.size))) return '';
        const twice = s.find((x, i) => s.indexOf(x) !== i);
        return twice ? `No. ${twice} is in the ladder twice.` : `Use every number from 1 to ${v.size} once.`;
      },
      fields: () => [
        { key: 'name', label: 'Name', type: 'text', placeholder: 'Classic 16' },
        {
          key: 'size',
          label: 'Cars',
          type: 'seg',
          options: [
            ['4', '4'],
            ['8', '8'],
            ['16', '16'],
            ['32', '32']
          ]
        },
        {
          key: 'order',
          label: 'Round 1',
          type: 'seg',
          options: [
            ['classic', 'Best against last'],
            ['own', 'Own pairs'],
            ['draw', 'Drawn by lot']
          ]
        },
        {
          key: 'keepSize',
          label: 'With fewer entries',
          hint: 'Off: the smallest ladder that fits. On: always this size, and the empty places are byes.',
          type: 'switch'
        },
        {
          key: 'reseed',
          label: 'Seed again after every round',
          hint: 'The best one left meets the last one left. Off: the winners stay in their part of the ladder.',
          type: 'switch'
        },
        {
          key: 'seeds',
          label: '',
          type: 'html',
          html: v => {
            const size = Number(v.size),
              s = v.order === 'own' && listOf(v.seeds).length === size ? listOf(v.seeds) : E.seedOrder(size);
            if (v.order === 'draw')
              return '<p class="drp-line">The pairs are drawn when the eliminations start. Everybody keeps the place that was earned in qualifying.</p>';
            return `<div class="drp-seeds">${Array.from({ length: size / 2 }, (_, k) => `<div><small>Pair ${k + 1}</small>${[2 * k, 2 * k + 1].map(i => (v.order === 'own' ? `<input data-seed="${i}" inputmode="numeric" value="${esc(s[i])}" aria-label="Pair ${k + 1}, qualifier">` : `<b class="num">${s[i]}</b>`)).join('<span>v</span>')}</div>`).join('')}</div><p class="drp-line">The numbers are the places in qualifying. A number higher than the entries is a bye for the other one.</p>`;
          }
        }
      ]
    }
  };

  function edit(kind: string, d: Data, r: Rec | null, done: () => void) {
    const k = KINDS[kind],
      isNew = !r || !r.id;
    const w = G.editor({
      eye: k.one,
      title: isNew ? `New ${k.one}` : String(r!.name || k.one),
      icon: k.icon,
      tone: k.tone,
      lead: k.lead,
      value: k.value(r || {}),
      fields: k.fields(d, r || {}),
      ok: 'Save',
      check: v => {
        const name = String(v.name || '').trim();
        if (!name) return 'Give it a name.';
        if (
          k.list(d).some(
            x =>
              x.id !== (r && r.id) &&
              String(x.name || '')
                .trim()
                .toLowerCase() === name.toLowerCase()
          )
        )
          return 'There is already one with this name.';
        return k.check ? k.check(v) : '';
      },
      save: async v => {
        const rec = k.clean(v);
        if (isNew) await api.add(k.entity, rec as never);
        else await api.update(k.entity, r!.id, rec as never);
        done();
      }
    });
    // (the seats of a ladder are inputs of their own: a list, not one field)
    const dlg = [...document.querySelectorAll('dialog.drp-dlg')].pop() as HTMLElement | undefined;
    if (dlg && kind === 'ladders')
      dlg.addEventListener('input', ev => {
        const t = ev.target as HTMLInputElement;
        if (t.dataset.seed === undefined) return;
        const size = Number(w.values.size);
        if (listOf(w.values.seeds).length !== size) w.values.seeds = E.seedOrder(size);
        w.values.seeds[Number(t.dataset.seed)] = n(t.value) ?? 0;
      });
    return w;
  }

  // the race setups that are for this class and no other
  const onlyClass = (d: Data, id: string) =>
    (d.setups as Rec[]).filter(s => Array.isArray(s.classes) && s.classes.length === 1 && s.classes[0] === id).map(s => String(s.name || 'Race setup'));
  const usedBy = (k: Kind, d: Data, id: string) =>
    (d.setups as Rec[])
      .filter(s => (Array.isArray(s[k.field]) ? s[k.field].includes(id) : s[k.field] === id))
      .map(s => String(s.name || 'Race setup'));
  const boardSvg = () => {
    const bar = (x: number, y: number, on: boolean) =>
      `<rect x="${x}" y="${y}" width="54" height="9" rx="2" fill="${on ? '#8a5a31' : 'var(--line)'}"/>`;
    return `<svg viewBox="0 0 190 110" width="190" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => bar(4, 6 + i * 12, i % 2 === 0)).join('')}${[0, 1, 2, 3].map(i => bar(66, 18 + i * 20, i % 2 === 0)).join('')}${[0, 1].map(i => bar(128, 36 + i * 24, i === 0)).join('')}</svg>`;
  };
  let opened = '';
  async function render(box: HTMLElement, kind: string): Promise<void> {
    G.css();
    const k = KINDS[kind],
      d = await G.read(),
      teams = kind === 'series' ? ((await api.list('teams').catch(() => [])) as Rec[]) : [];
    if (box.isConnected === false) return;
    const again = () => void render(box, kind),
      all = k
        .list(d)
        .slice()
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const open = kind === 'series' && opened ? all.find(x => x.id === opened) : null;
    if (open) box.innerHTML = `<div class="drp">${seriesHtml(d, open, teams)}</div>`;
    else {
      const cards = all
        .map(r => {
          const used = usedBy(k, d, r.id);
          return `<article class="drp-card drp-sys" style="--tone:${kind === 'classes' && r.color ? esc(r.color) : k.tone}"><header><span class="drp-dic">${icon(k.icon, 20)}</span><div><div class="drp-eye">${esc(k.one)}</div><h3>${esc(r.name || '(unnamed)')}</h3></div></header><p>${k.words(r, d)}</p><dl>${k
            .facts(r, d)
            .map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${b}</dd></div>`)
            .join(
              ''
            )}</dl><div class="row"><span class="drp-badge">${used.length ? `Used by ${esc(used[0])}${used.length > 1 ? ` and ${used.length - 1} more` : ''}` : 'Not used by a race setup yet'}</span>${(k.chips ? k.chips(r, d) : []).map(c => G.badge(c)).join('')}</div><footer class="row">${kind === 'series' ? `<button type="button" class="btn" data-sys-open="${esc(r.id)}">Standings</button>` : ''}<button type="button" class="btn" data-sys-edit="${esc(r.id)}">Edit</button><button type="button" class="btn" data-sys-copy="${esc(r.id)}">Duplicate</button><span class="sp"></span><button type="button" class="btn drp-quiet" data-sys-del="${esc(r.id)}">Delete</button></footer></article>`;
        })
        .join('');
      const starts = `<div class="drp-starts">${k.starts.map(([t, s], i) => `<button type="button" data-sys-start="${i}"><b>${esc(t)}</b><span>${esc(s)}</span><em>Use and edit</em></button>`).join('')}</div>`;
      box.innerHTML = `<div class="drp">${
        all.length
          ? `<div class="drp-bar"><button type="button" class="btn primary" data-sys-new>${icon('plus')} Add ${esc(k.one)}</button><span class="drp-line">${kind === 'classes' ? 'A car has its class in Database › Cars.' : 'A race setup chooses one.'}</span></div><div class="drp-cards">${cards}</div>`
          : `<section class="drp-empty" style="--tone:${k.tone}"><div><span class="drp-dic">${icon(k.icon, 24)}</span><h3>${esc(k.none[0])}</h3><p>${esc(k.none[1])}</p><ul>${k.none[2].map(t => `<li>${icon('check', 15)} ${esc(t)}</li>`).join('')}</ul><button type="button" class="btn primary" data-sys-new>${icon('plus')} Add ${esc(k.one)}</button></div><aside>${kind === 'ladders' ? boardSvg() : icon(k.icon, 90)}</aside></section>${starts}`
      }</div>`;
    }
    box.onclick = async (e: MouseEvent) => {
      const b = (e.target as Element).closest('button') as HTMLElement | null;
      if (!b) return;
      const q = b.dataset,
        rec = all.find(x => x.id === (q.sysEdit || q.sysCopy || q.sysDel || q.sysOpen));
      if (q.sysNew !== undefined) edit(kind, d, null, again);
      else if (q.sysStart) edit(kind, d, { ...k.starts[Number(q.sysStart)][2] }, again);
      else if (q.sysEdit && rec) edit(kind, d, rec, again);
      else if (q.sysCopy && rec) edit(kind, d, { ...JSON.parse(JSON.stringify(rec)), id: '', name: `${rec.name} copy` }, again);
      else if (q.sysBack !== undefined) {
        opened = '';
        again();
      } else if (q.sysOpen) {
        opened = q.sysOpen;
        again();
      } else if (q.sysPrint !== undefined && open) G.printSlip(box.querySelector('.drp-standings')!.outerHTML, String(open.name));
      else if (q.sysDel && rec) {
        const used = usedBy(k, d, rec.id),
          // (a setup that was only for this class has none left, and that means every class)
          open = k.entity === 'raceclasses' ? onlyClass(d, rec.id) : [];
        if (
          !(await Dialog.confirm(
            `Delete ${rec.name}?${used.length ? `\n\n${G.many(used.length, 'race setup')} (${used.slice(0, 3).join(', ')}) will go on without it.` : ''}${open.length ? ` ${open.slice(0, 3).join(', ')}${open.length > 3 ? ` and ${open.length - 3} more` : ''} ${open.length === 1 ? 'was' : 'were'} only for this class: every class can race there after this.` : ''}`,
            { ok: 'Delete', cancel: 'Keep it', danger: true }
          ))
        )
          return;
        await api.remove(k.entity, rec.id);
        again();
      }
    };
  }
  const reset = () => {
    opened = '';
  };
  const openSeries = (id: string) => {
    opened = id;
  };

  const lib = { KINDS, onlyClass, render, edit, reset, openSeries, seriesOf, roundsOf, afterEvent, summary, table, teamTable, tempAt, gripAt, usedBy };
  root.DragSystems = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragSystems: typeof DragSystemsLib;
