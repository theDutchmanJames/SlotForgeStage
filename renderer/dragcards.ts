// The drag part of an opened record (SlotForge Stage, database/viewer.ts): a car's figures, its dial-in against its ETs, its tyre sets with their simulated
// life and its service; a racer's lights and cars; a strip's drawing, room and records. Tyre life and the dial-in advice are shown and never used by a run.
const DragCardsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    F: typeof DragStatsLib = node ? require!('./drag/stats.js') : root.DragStats,
    S: typeof DragStripLib = node ? require!('./drag/strip.js') : root.DragStrip,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData;
  const { esc, et, rt } = G;
  type Data = Awaited<ReturnType<typeof G.read>>;
  type Pass = SF.DragPassRow;
  type Rec = Record<string, any>; // any: a record of the database, read by its schema's keys
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  // the passes on the strip a car or racer ran most: their ETs can be compared
  function mainStrip(list: Pass[]) {
    const n = new Map<string, number>();
    for (const p of list.filter(F.counts)) n.set(p.trackId || '', (n.get(p.trackId || '') || 0) + 1);
    const id = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    return { id, list: list.filter(p => (p.trackId || '') === id) };
  }
  function dialCard(car: Rec, list: Pass[]) {
    const runs = list
      .filter(p => F.counts(p) && ok(p.etUs) && ok(p.dialUs) && p.etUs > 0)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(-60);
    const advice = F.dialAdvice(list),
      now = D.dialOf(car);
    const foot = advice
      ? `Advice: <b class="num">${et(advice.us)}</b>, ${advice.passes > 1 ? `the average of the last ${advice.passes} clean passes` : 'the last clean pass'}${now ? ` (dial-in now <b class="num">${et(now)}</b>)` : ''}. <button type="button" class="btn small" data-card="dial" data-us="${advice.us}">Use it as the default</button>`
      : 'No clean pass yet to work an advice out from.';
    if (runs.length < 2)
      return G.card('Dial-in history', `<p class="drp-line">Bracket passes show here against the dial-in they ran on.</p>`, { foot });
    return G.card(
      'Dial-in history',
      G.plotSvg({
        label: 'Dial-in and ETs',
        points: runs.map((p, i) => ({
          x: i,
          y: p.etUs!,
          tone: p.etUs! < p.dialUs! ? 'red' : 'blue',
          title: `${G.day(p.date)}: ${et(p.etUs)} on ${et(p.dialUs)}`
        })),
        steps: runs.map((p, i) => ({ x: i, y: p.dialUs! })),
        xs: [0, Math.floor((runs.length - 1) / 2), runs.length - 1]
          .filter((x, i, a) => a.indexOf(x) === i)
          .map(i => ({ x: i, text: G.day(runs[i].date, { day: 'numeric', month: 'short' }) }))
      }) +
        '<div class="drp-legend"><span><i class="ln"></i>dial-in</span><span><i></i>ET of the pass</span><span><i class="red"></i>breakout</span></div>',
      { foot }
    );
  }
  function tyreRows(car: Rec, list: Pass[], system: Rec | null) {
    const sets = D.tyreSetsOf(car),
      mounted = D.mountedSet(car);
    return sets.map(s => ({
      ...s,
      on: !!mounted && s.id === mounted.id,
      sim: F.tyre(
        s,
        list.filter(p => (p as Pass & { tyreSetId?: string }).tyreSetId === s.id).length,
        system ? system.compounds : null,
        system ? Number(system.warnAt) || 80 : 80
      )
    }));
  }
  function tyreCard(car: Rec, list: Pass[], system: Rec | null) {
    const rows = tyreRows(car, list, system);
    if (!rows.length)
      return G.card(
        'Tyre sets',
        '<p class="drp-line">No tyre sets yet. Add them with Edit, under Dial-in and tyres: their passes count by themselves.</p>'
      );
    return G.card(
      'Tyre sets',
      `<table><thead><tr><th>Set</th><th class="n">Passes</th><th>Life left</th><th></th></tr></thead><tbody>${rows
        .map(
          (r, i) =>
            `<tr><td><b>${esc('ABCDEFGHJK'[i] || i + 1)} · ${esc(r.compound || 'No compound')}</b>${r.on ? ` ${G.badge('On the car', 'green')}` : ''}<small>${r.mounted ? `Mounted ${esc(G.day(r.mounted))}` : 'Not mounted yet'}${r.notes ? ` · ${esc(r.notes)}` : ''}</small></td><td class="n">${r.sim.passes}</td><td style="min-width:110px">${G.meter(r.sim.left, r.sim.state === 'near' ? 'near' : r.sim.state === 'worn' ? 'worn' : '')}<small class="${r.sim.state === 'near' ? 'amber' : ''}">${r.sim.state === 'worn' ? 'worn' : `${r.sim.left} %${r.sim.state === 'near' ? ' · near the end' : ''}`}</small></td><td class="n">${r.on ? '' : `<button type="button" class="btn small" data-card="mount" data-set="${esc(r.id)}">Mount</button>`}</td></tr>`
        )
        .join('')}</tbody></table>`,
      { right: G.badge('Simulated life · advice only'), foot: 'Worked out from the passes and the compound. It never changes a time.' }
    );
  }
  function carHtml(car: Rec, d: Data) {
    const list = d.passes.filter(p => p.carId === car.id),
      f = F.figures(list),
      m = mainStrip(list),
      g = F.figures(m.list),
      strip = m.id ? G.stripName(d, m.id) : '',
      scale = G.stripScale(d, m.id),
      system = (d.tyresystems.find(x => x.id === car.tyreSystem) as Rec | undefined) || null;
    return `${G.figs([
      G.fig('Passes', String(f.passes), f.last ? `last ${esc(G.day(f.last, { day: 'numeric', month: 'short' }))}` : 'none yet'),
      G.fig('Best ET', et(g.bestEtUs), esc(strip), 'purple'),
      G.fig('Best 60 ft', et(g.best60Us), esc(strip), 'purple'),
      G.fig(
        'Top speed',
        G.speed(g.bestSpeedMmps),
        g.bestSpeedMmps ? `${G.speedUnit()} · scale ${G.scaleSpeed(g.bestSpeedMmps, scale)}` : G.speedUnit(),
        'purple'
      ),
      G.fig('Wins', String(f.wins), `of ${G.many(f.pairs, 'pair')}${f.holeshotWins ? ` · ${G.many(f.holeshotWins, 'holeshot')}` : ''}`),
      G.fig('Deslots', String(f.deslots), f.passes ? `${((100 * f.deslots) / f.passes).toFixed(1)} % of passes` : '')
    ])}<div class="drp-cols">${dialCard(car, m.list)}${tyreCard(car, list, system)}</div>${G.card('Best per strip', carTracksHtml({ strips: [...new Set(list.map(p => p.trackId || ''))].map(id => ({ id, name: G.stripName(d, id), scale: G.stripScale(d, id), f: F.figures(list.filter(p => (p.trackId || '') === id)) })) }), { right: '<button type="button" class="btn small" data-card="service">Mark serviced</button>' })}`;
  }
  // a racer's months: is the light getting better, and the ET (on the strip run most)
  function progress(list: Pass[]) {
    const by = new Map<string, Pass[]>();
    for (const p of list) by.set(String(p.date || '').slice(0, 7), [...(by.get(String(p.date || '').slice(0, 7)) || []), p]);
    return [...by]
      .filter(([k]) => k)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12)
      .map(([month, a]) => ({ month, f: F.figures(a) }));
  }
  function racerHtml(r: Rec, d: Data) {
    const list = d.passes.filter(p => p.driverId === r.id),
      f = F.figures(list),
      m = mainStrip(list),
      g = F.figures(m.list),
      p = progress(m.list),
      cars = new Map<string, Pass[]>();
    for (const x of list) if (x.carId) cars.set(x.carId, [...(cars.get(x.carId) || []), x]);
    return `${G.figs([
      G.fig('Average R/T', rt(f.avgRtUs), 'green lights'),
      G.fig('Best light', rt(f.bestRtUs), '', 'purple'),
      G.fig('Red lights', G.pct(f.redPct, 1), `${f.redLights} of ${f.lights}`),
      G.fig('Best ET', et(g.bestEtUs), m.id ? esc(G.stripName(d, m.id)) : '', 'purple'),
      G.fig('Wins', String(f.wins), `of ${G.many(f.pairs, 'pair')}`),
      G.fig('Holeshot wins', String(f.holeshotWins), `${f.holeshotLosses} lost that way`)
    ])}<div class="drp-cols">${G.card('Reaction times', f.lights ? G.barsSvg(F.lights(list), f.avgRtUs) : '<p class="drp-line">No reaction times yet.</p>')}${G.card(
      'Progress',
      p.length
        ? `<table><thead><tr><th>Month</th><th class="n">Passes</th><th class="n">Avg R/T</th><th class="n">Avg ET</th><th class="n">Best ET</th></tr></thead><tbody>${p.map(x => `<tr><td>${esc(G.day(x.month + '-15', { month: 'short', year: 'numeric' }))}</td><td class="n">${x.f.passes}</td><td class="n">${rt(x.f.avgRtUs)}</td><td class="n">${et(x.f.avgEtUs)}</td><td class="n">${et(x.f.bestEtUs)}</td></tr>`).join('')}</tbody></table>`
        : '<p class="drp-line">Month by month once there are passes.</p>',
      { sub: m.id ? esc(G.stripName(d, m.id)) : '' }
    )}</div>${
      cars.size
        ? G.card(
            'Cars',
            `<table><thead><tr><th>Car</th><th class="n">Passes</th><th class="n">Best ET</th><th class="n">Wins</th></tr></thead><tbody>${[
              ...cars
            ]
              .map(([id, a]) => {
                const x = F.figures(a);
                return `<tr><td>${esc(G.carNameOf(d, id))}</td><td class="n">${x.passes}</td><td class="n">${et(x.bestEtUs)}</td><td class="n">${x.wins}</td></tr>`;
              })
              .join('')}</tbody></table>`
          )
        : ''
    }`;
  }
  function stripHtml(rec: Rec, d: Data) {
    const strip = D.stripOf(rec),
      room = S.room(strip),
      list = d.passes.filter(p => p.trackId === rec.id),
      f = F.figures(list),
      books = RecordPage.books(d).filter(b => b.trackId === rec.id);
    return `<div class="drp-drawing">${G.stripSvg(strip, { labels: true })}</div>${G.figs([
      G.fig('Timed', G.len(room.timedMm), `${esc(G.distName(strip.timedFt))} at ${esc(G.scaleName(strip.scale))}`),
      G.fig('The whole strip', G.len(room.totalMm), G.alt(room.totalMm)),
      G.fig('Beams', String(strip.beams.L.length), 'in each lane'),
      G.fig('Passes', String(f.passes), G.many(new Set(list.map(p => p.eventId || p.sessionId)).size, 'event')),
      G.fig('Low ET', et(f.bestEtUs), f.best ? esc(G.racerName(d, f.best.driverId)) : '', 'purple'),
      G.fig(
        'Top speed',
        G.speed(f.bestSpeedMmps),
        f.bestSpeedMmps ? `${G.speedUnit()} · scale ${G.scaleSpeed(f.bestSpeedMmps, strip.scale)}` : G.speedUnit(),
        'purple'
      )
    ])}${G.card(
      'Records',
      books.some(b => b.et.now)
        ? `<table><thead><tr><th>Class</th><th class="n">ET</th><th>Held by</th><th class="n">${G.speedUnit()}</th></tr></thead><tbody>${books
            .filter(b => b.et.now)
            .map(
              b =>
                `<tr><td>${esc(G.className(d, b.classId))}</td><td class="n gold"><b>${et(b.et.now!.value)}</b></td><td>${esc(G.racerName(d, b.et.now!.pass.driverId))}</td><td class="n">${b.speed.now ? G.speed(b.speed.now.value) : '–'}</td></tr>`
            )
            .join('')}</tbody></table>`
        : '<p class="drp-line">No record yet: it needs a backup pass in the same event.</p>',
      { right: '<button type="button" class="btn small" data-card="check">Beam Check</button>' }
    )}`;
  }
  const html = (kind: 'cars' | 'racers' | 'strips', rec: Rec, d: Data) =>
    kind === 'cars' ? carHtml(rec, d) : kind === 'racers' ? racerHtml(rec, d) : stripHtml(rec, d);
  // another set on the car: it gets today as its day and the others come off (the saved passes of a set count by its id)
  async function mount(car: Rec, setId: string, _d?: Data) {
    const today = new Date().toISOString().slice(0, 10);
    const sets = D.tyreSetsOf(car).map(s => (s.id === setId ? { ...s, mounted: today } : { ...s, mounted: '' }));
    await api.update('slotcars', car.id, { tyreSets: sets } as Partial<SF.Slotcar>);
  }
  const lib = { html, mainStrip, tyreRows, progress, mount };
  root.DragCards = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragCards: typeof DragCardsLib;
