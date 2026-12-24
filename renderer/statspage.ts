// Database › Statistics (SlotForge Stage, Drag/docs/previews/database.html): racers, cars and strips in drag figures: the lights, the ETs, the lanes, who
// beats whom, and every pass. Worked out from the saved passes (drag/stats.ts) with one strip and one period at a time: an ET of one strip says nothing
// next to an ET of another.
const StatsPageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    F: typeof DragStatsLib = node ? require!('./drag/stats.js') : root.DragStats,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData;
  const { esc, tile, et, rt } = G;
  type Data = Awaited<ReturnType<typeof G.read>>;
  type Pass = SF.DragPassRow;
  type Kind = 'racers' | 'cars' | 'strips';
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const START = { kind: 'racers' as Kind, id: '', strip: '', days: '365', tab: 'overview', run: '' };
  let v = { ...START };
  const reset = () => {
    v = { ...START };
  };
  const keyOf = (k: Kind) => (k === 'racers' ? 'driverId' : k === 'cars' ? 'carId' : 'trackId') as 'driverId' | 'carId' | 'trackId';
  const red = (us: number | null | undefined) => rt(us).replace('-', '−');

  // ---- parts ----
  function lightsCard(list: Pass[]) {
    const f = F.figures(list);
    if (!f.lights) return G.card('Reaction times', '<p class="drp-line">No reaction times: the timing in use measured none.</p>');
    return G.card('Reaction times', G.barsSvg(F.lights(list), f.avgRtUs), {
      sub: `${G.many(f.lights, 'light')}`,
      foot: `Average <b class="num">${rt(f.avgRtUs)}</b> · best <b class="num purple">${rt(f.bestRtUs)}</b> · 0.000 is a perfect light. The bars at the ends hold everything beyond them.`
    });
  }
  function foulsCard(list: Pass[]) {
    const f = F.figures(list);
    const bar = (label: string, n: number, of: number, tone: string, text: string) =>
      `<div class="drp-share"><span>${label}</span><b class="num">${n} <small>of ${of}</small></b><span class="drp-meter ${tone}"><i style="width:${of ? (100 * n) / of : 0}%"></i></span><small>${text}</small></div>`;
    return G.card(
      'Red lights and holeshots',
      [
        bar('Red lights', f.redLights, f.lights, 'redbar', `${G.pct(f.redPct, 1)} of the lights`),
        bar('Holeshot wins', f.holeshotWins, f.wins, 'purplebar', 'won with the slower ET'),
        bar('Holeshot losses', f.holeshotLosses, f.losses, 'near', 'lost with the quicker ET'),
        bar('Breakouts', f.breakouts, f.passes, 'near', 'quicker than the dial-in'),
        bar('Deslots', f.deslots, f.passes, 'near', 'the car left its slot')
      ].join('')
    );
  }
  function etCard(list: Pass[], title = 'ET, event by event') {
    const ev = F.perEvent(list);
    if (!ev.length) return G.card(title, '<p class="drp-line">No clean pass in this period.</p>');
    const x = ev.map((_e, i) => i);
    const sd = F.figures(list).sdEtUs;
    return G.card(
      title,
      G.plotSvg({
        label: title,
        ranges: ev.map((e, i) => ({
          x: i,
          min: e.min,
          max: e.max,
          y: e.avg,
          title: `${G.day(e.date)}: ${et(e.min)} to ${et(e.max)}, average ${et(e.avg)} over ${e.passes}`
        })),
        xs: x
          .filter(i => ev.length < 7 || i % Math.ceil(ev.length / 6) === 0)
          .map(i => ({ x: i, text: G.day(ev[i].date, { day: 'numeric', month: 'short' }) }))
      }),
      {
        sub: 'slowest to quickest, the dot is the average',
        foot: `${ok(sd) ? `The ETs spread ±<b class="num">${et(sd)}</b> around the average.` : 'One clean pass so far.'} Clean passes only.`
      }
    );
  }
  function tempCard(list: Pass[]) {
    const t = F.temperature(list);
    if (t.points.length < 2)
      return G.card(
        'ET against track temperature',
        '<p class="drp-line">Type the track temperature in before a session and it shows here. There is no sensor: conditions are always typed in.</p>'
      );
    const a = t.points.map(p => p.c),
      lo = Math.min(...a),
      hi = Math.max(...a),
      mc = F.mean(a)!,
      me = F.mean(t.points.map(p => p.etUs))!;
    return G.card(
      'ET against track temperature',
      G.plotSvg({
        label: 'ET against track temperature',
        points: t.points.map(p => ({ x: p.c, y: p.etUs, title: `${p.c} °C: ${et(p.etUs)}` })),
        line: t.usPerC !== null ? [lo, me + (lo - mc) * t.usPerC, hi, me + (hi - mc) * t.usPerC] : null,
        xs: lo === hi ? [{ x: lo, text: `${lo} °C` }] : [lo, (lo + hi) / 2, hi].map(c => ({ x: c, text: `${Math.round(c * 10) / 10} °C` }))
      }),
      {
        foot:
          t.usPerC !== null
            ? `About <b class="num">${G.diff(t.usPerC)}</b> s per degree warmer. Used for the dial-in advice only.`
            : 'At least 8 passes over 2 °C or more are needed for a trend.'
      }
    );
  }
  function lanesCard(list: Pass[]) {
    const l = F.lanes(list);
    const col = (k: Drag.Lane) =>
      `<div class="drp-lanecol ${k}">${tile(k, true)}<div><b class="num">${et(l[k].avgEtUs)}</b><small>average of ${G.many(l[k].passes, 'clean pass', 'clean passes')}</small></div><div><b class="num">${G.pct(l[k].winPct)}</b><small>${G.many(l[k].wins, 'win')}</small></div></div>`;
    return G.card('Lane advantage', `<div class="drp-lanes">${col('L')}${col('R')}</div>`, {
      foot: l.quicker
        ? `Cars that ran both lanes were <b class="num">${et(l.gapUs)}</b> s quicker in the ${G.laneName(l.quicker).toLowerCase()} lane on average (${G.many(l.cars, 'car')}).`
        : 'Compared once the same cars have run in both lanes.'
    });
  }
  function carsTable(d: Data, list: Pass[], by: 'carId' | 'driverId') {
    const m = new Map<string, Pass[]>();
    for (const p of list) if (p[by]) m.set(p[by]!, [...(m.get(p[by]!) || []), p]);
    const rows = [...m].map(([id, a]) => ({ id, f: F.figures(a) })).sort((a, b) => (a.f.bestEtUs ?? Infinity) - (b.f.bestEtUs ?? Infinity));
    if (!rows.length) return G.none('Nothing in this period', 'Choose another strip or a longer period.');
    const low = Math.min(...rows.map(r => r.f.bestEtUs ?? Infinity));
    return `<div class="drp-tablebox"><table><thead><tr><th>${by === 'carId' ? 'Car' : 'Racer'}</th><th class="n">Passes</th><th class="n">Best ET</th><th class="n">Average ET</th><th class="n">Spread</th><th class="n">Best 60 ft</th><th class="n">Top ${G.speedUnit()}</th><th class="n">Avg R/T</th><th class="n">Red</th><th class="n">Wins</th></tr></thead><tbody>${rows
      .map(
        ({ id, f }) =>
          `<tr class="click" data-goto="${by === 'carId' ? 'cars' : 'racers'}|${esc(id)}"><td><b>${esc(by === 'carId' ? G.carNameOf(d, id) : G.racerName(d, id))}</b></td><td class="n">${f.passes}</td><td class="n"><b class="${f.bestEtUs === low ? 'purple' : ''}">${et(f.bestEtUs)}</b></td><td class="n">${et(f.avgEtUs)}</td><td class="n">${ok(f.sdEtUs) ? '±' + et(f.sdEtUs) : '–'}</td><td class="n">${et(f.best60Us)}</td><td class="n">${G.speed(f.bestSpeedMmps)}</td><td class="n">${rt(f.avgRtUs)}</td><td class="n">${G.pct(f.redPct)}</td><td class="n">${f.wins}/${f.pairs}</td></tr>`
      )
      .join('')}</tbody></table></div>`;
  }
  // who was met, and how often it was won: pairs only
  function versus(list: Pass[], all: Pass[], id: string) {
    const mine = new Set(list.map(p => p.id));
    const m = new Map<string, { met: number; won: number; last: string; hole: number }>();
    for (const r of F.runs(all)) {
      if (r.rerun || !r.L || !r.R || !r.winner) continue;
      const me = r.L.driverId === id && mine.has(r.L.id) ? 'L' : r.R.driverId === id && mine.has(r.R.id) ? 'R' : null;
      if (!me) continue;
      const other = r[me === 'L' ? 'R' : 'L']!.driverId || '';
      const row = m.get(other) || { met: 0, won: 0, last: '', hole: 0 };
      row.met++;
      if (r.winner === me) {
        row.won++;
        if (r.reason === 'holeshot') row.hole++;
      }
      if (r.date > row.last) row.last = r.date;
      m.set(other, row);
    }
    return [...m].map(([key, x]) => ({ key, ...x })).sort((a, b) => b.met - a.met);
  }
  function h2h(d: Data, list: Pass[], all: Pass[], id: string) {
    const rows = versus(list, all, id);
    if (!rows.length)
      return G.none(
        'No pairs yet',
        'Every pair with a winner counts here: eliminations, bracket, match races and Test & Tune side by side.'
      );
    return `<div class="drp-tablebox"><table><thead><tr><th>Opponent</th><th class="n">Met</th><th class="n">Won</th><th>Share</th><th class="n">By holeshot</th><th>Last time</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(G.racerName(d, r.key))}</b></td><td class="n">${r.met}</td><td class="n">${r.won}</td><td style="width:200px">${G.meter((100 * r.won) / r.met)}</td><td class="n">${r.hole}</td><td>${esc(G.day(r.last))}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function passesTable(d: Data, list: Pass[], all: Pass[]) {
    const ids = new Set(list.map(p => p.sessionId + '|' + p.runId)),
      runs = F.runs(all.filter(p => ids.has(p.sessionId + '|' + p.runId)))
        .reverse()
        .slice(0, 200);
    const open = runs.find(r => r.sessionId + r.runId === v.run) || runs[0];
    if (!runs.length) return G.none('No passes in this period', 'Choose another strip or a longer period.');
    const rows = runs.flatMap(r =>
      (['L', 'R'] as const)
        .map(l => r[l])
        .filter((p): p is Pass => !!p && list.some(x => x.id === p.id))
        .map(p => ({ r, p }))
    );
    return `<div class="drp-cols wide"><div class="drp-tablebox"><table><thead><tr><th>Day</th><th>Run</th><th>${v.kind === 'racers' ? 'Car' : 'Racer'}</th><th class="n">R/T</th><th class="n">60 ft</th><th class="n">ET</th><th class="n">${G.speedUnit()}</th><th>Result</th></tr></thead><tbody>${rows
      .map(
        ({ r, p }) =>
          `<tr class="click${r === open ? ' on' : ''}${r.rerun ? ' out' : ''}" data-run="${esc(r.sessionId + r.runId)}"><td>${esc(G.day(p.date, { day: 'numeric', month: 'short' }))}</td><td>${tile(F.laneOf(p))}${esc(G.whereOf(r))}</td><td>${esc(v.kind === 'racers' ? G.carNameOf(d, p.carId) : G.racerName(d, p.driverId))}</td><td class="n${G.isRed(p) ? ' red' : ''}">${red(p.rtUs)}</td><td class="n">${et(p.splits && p.splits.s60)}</td><td class="n"><b>${et(p.etUs)}</b></td><td class="n">${G.speed(p.speedMmps)}</td><td>${r.rerun ? '<span class="amber">Rerun, not counted</span>' : F.won(p) ? '<i class="drp-win"></i> Win' : F.lost(p) ? 'Lost' : (p.fouls || [])[0] ? G.reasonBadge(p.fouls![0]) : 'Single'}</td></tr>`
      )
      .join('')}</tbody></table></div>${open ? G.slip(open, d) : ''}</div>`;
  }

  // ---- the page ----
  const within = (d: Data) => {
    const from = Number(v.days) ? new Date(Date.now() - Number(v.days) * 86400000).toISOString() : '';
    return d.passes.filter(p => (!v.strip || p.trackId === v.strip) && String(p.date || '') >= from);
  };
  async function render(box: HTMLElement): Promise<void> {
    G.css();
    const d = await G.read();
    if (box.isConnected === false) return;
    if (!d.passes.length) {
      box.innerHTML = `<div class="drp">${G.none('No figures yet', 'Lights, ETs, lanes and who beats whom show here once passes are saved.')}</div>`;
      box.onclick = null;
      return;
    }
    const count = (id: string) => d.passes.filter(p => p.trackId === id).length;
    const strips = d.strips.filter(s => count(s.id)).sort((a, b) => count(b.id) - count(a.id));
    if (v.kind === 'strips' && v.id) v.strip = v.id;
    const key = keyOf(v.kind);
    if (!strips.some(s => s.id === v.strip)) {
      // (no strip chosen: the busiest one, or the one this racer or car ran most on)
      const own = (id: string) => (v.id ? d.passes.filter(p => p.trackId === id && p[key] === v.id).length : 0);
      v.strip = strips.length ? strips.reduce((m, s) => (own(s.id) > own(m.id) ? s : m)).id : '';
    }
    const all = within(d),
      list = v.id ? all.filter(p => p[key] === v.id) : all,
      f = F.figures(list),
      strip = D.stripOf(G.byId(d.strips, v.strip) as unknown as Record<string, unknown> | null);
    const names: Record<Kind, string> = { racers: 'Racers', cars: 'Cars', strips: 'Strips' };
    const nameOf = (k: Kind, id: string) => (k === 'racers' ? G.racerName(d, id) : k === 'cars' ? G.carNameOf(d, id) : G.stripName(d, id));
    const pick: [string, string][] =
      v.kind === 'strips'
        ? []
        : [...new Set([v.id, ...all.map(p => p[key])].filter((x): x is string => !!x))]
            .map((id): [string, string] => [id, nameOf(v.kind, id)])
            .sort((a, b) => a[1].localeCompare(b[1]));
    const holder = f.best ? (v.kind === 'racers' && v.id ? G.carNameOf(d, f.best.carId) : G.racerName(d, f.best.driverId)) : '';
    const tabs: [string, string][] =
      v.kind === 'strips'
        ? [
            ['overview', 'Overview'],
            ['cars', 'Cars'],
            ['racers', 'Racers'],
            ['passes', 'Every pass']
          ]
        : v.kind === 'cars'
          ? [['overview', 'Overview'], ...(v.id ? [] : [['cars', 'Cars'] as [string, string]]), ['passes', 'Every pass']]
          : [
              ['overview', 'Overview'],
              [v.id ? 'cars' : 'racers', v.id ? 'Cars' : 'Racers'],
              ...(v.id ? [['versus', 'Head to head'] as [string, string]] : []),
              ['passes', 'Every pass']
            ];
    if (!tabs.some(t => t[0] === v.tab)) v.tab = 'overview';
    const page =
      v.tab === 'cars'
        ? carsTable(d, list, 'carId')
        : v.tab === 'racers'
          ? carsTable(d, list, 'driverId')
          : v.tab === 'versus'
            ? h2h(d, list, all, v.id)
            : v.tab === 'passes'
              ? passesTable(d, list, all)
              : `<div class="drp-cols">${v.kind === 'cars' ? etCard(list, v.id ? undefined : 'ET of all cars, event by event') + tempCard(list) + lightsCard(list) + lanesCard(list) : lightsCard(list) + foulsCard(list) + etCard(list) + (v.kind === 'strips' ? lanesCard(list) + tempCard(list) : lanesCard(list))}</div>`;
    const who =
      v.id && v.kind !== 'strips'
        ? v.kind === 'racers'
          ? (G.byId(d.racers, v.id) as (SF.Driver & Record<string, unknown>) | null)
          : null
        : null;
    const banner =
      v.id && v.kind !== 'strips'
        ? `<section class="drp-card drp-banner"${who ? ` style="--c:${esc(Garage.driverColor(who))}"` : ''}>${who ? `<img src="avatars/Lane${Garage.helmetOf(who)}.png" alt="">` : ''}<div><div class="drp-eye">${v.kind === 'racers' ? 'Racer' : 'Car'}${who && who.callsign ? ` · ${esc(who.callsign)}` : ''}</div><h2>${esc(nameOf(v.kind, v.id))}</h2></div><span class="drp-right"><button type="button" class="btn" data-goto="${v.kind}|">All ${names[v.kind].toLowerCase()}</button></span></section>`
        : '';
    box.innerHTML = `<div class="drp"><div class="drp-bar">${G.seg(
      'kind',
      (Object.keys(names) as Kind[]).map((k): [string, string] => [k, names[k]]),
      v.kind,
      'What to look at'
    )}${pick.length ? G.select('id', [['', `All ${names[v.kind].toLowerCase()}`], ...pick], v.id, names[v.kind]) : ''}<span class="sp"></span>${G.select(
      'strip',
      strips.map((s): [string, string] => [s.id, String(s.name)]),
      v.strip,
      'Strip'
    )}${G.select(
      'days',
      [
        ['30', 'Last 30 days'],
        ['90', 'Last 3 months'],
        ['365', 'Last year'],
        ['0', 'All time']
      ],
      v.days,
      'Period'
    )}</div>${banner}${G.figs([
      G.fig(
        'Passes',
        f.passes.toLocaleString('en-US'),
        f.all > f.passes ? `and ${f.all - f.passes} run again` : `${G.many(new Set(list.map(p => p.eventId || p.sessionId)).size, 'event')}`
      ),
      G.fig('Average R/T', rt(f.avgRtUs), ok(f.sdRtUs) ? `±${rt(f.sdRtUs)}, green lights` : 'green lights'),
      G.fig('Red lights', G.pct(f.redPct, 1), `${f.redLights} of ${f.lights}`),
      G.fig('Holeshot wins', f.wins ? G.pct((100 * f.holeshotWins) / f.wins) : '–', `${f.holeshotWins} of ${G.many(f.wins, 'win')}`),
      G.fig('Low ET', et(f.bestEtUs), esc(holder || G.distName(strip.timedFt)), 'purple'),
      G.fig('Top speed', G.speed(f.bestSpeedMmps), `${G.speedUnit()} · scale ${G.scaleSpeed(f.bestSpeedMmps, strip.scale)}`, 'purple')
    ])}<nav class="drp-tabs" role="tablist" aria-label="Statistics">${tabs.map(([k, t]) => `<button type="button" role="tab" aria-selected="${k === v.tab}" data-tab2="${k}">${t}</button>`).join('')}</nav>${page}</div>`;
    const again = () => render(box);
    box.onchange = (e: Event) => {
      const t = e.target as HTMLSelectElement;
      if (t.dataset.sel === 'id') v.id = t.value;
      else if (t.dataset.sel === 'strip') {
        v.strip = t.value;
        if (v.kind === 'strips') v.id = t.value;
      } else if (t.dataset.sel === 'days') v.days = t.value;
      else return;
      again();
    };
    box.onclick = (e: MouseEvent) => {
      const b = (e.target as Element).closest('button,tr[data-goto],tr[data-run]') as HTMLElement | null;
      if (!b) return;
      const k = b.dataset;
      if (k.seg === 'kind') Object.assign(v, { kind: k.val, id: '', tab: 'overview' });
      else if (k.goto) {
        const [kind, id] = k.goto.split('|');
        Object.assign(v, { kind, id, tab: 'overview' });
      } else if (k.tab2) v.tab = k.tab2;
      else if (k.run) v.run = k.run;
      else return;
      again();
    };
  }
  // from another page: the statistics of one racer, car or strip
  function open(kind: Kind, id: string) {
    v = { ...START, kind, id, days: '0' };
    if (kind === 'strips') v.strip = id;
    state.tab = 'database';
    state.sub = 'statistics';
    return root.render();
  }
  const lib = { render, reset, open, versus };
  root.StatsPage = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StatsPage: typeof StatsPageLib;
