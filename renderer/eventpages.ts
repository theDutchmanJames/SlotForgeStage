// The event pages (SlotForge Stage, Race Setup › Events and Database › Record Book): a club event with its program and entries, the qualifying sheet, the
// eliminations board, the time slips and the results (Drag/docs/previews/event.html). It draws a stored event (entity dragevents, status 'planned' before it
// is raced, then 'open' or 'done') with its passes, or the one that is on the strip now (live.ses, race.ts). Nothing here changes a time: an event that is
// planned gets its entries here and is handed to the race window with them. Of a saved run only the fouls and the winner can be corrected.
const EventPagesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    F: typeof DragStatsLib = node ? require!('./drag/stats.js') : root.DragStats,
    C: typeof DragCorrectLib = node ? require!('./drag/correct.js') : root.DragCorrect,
    E: typeof DragEventsLib = node ? require!('./drag/event.js') : root.DragEvents,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData;
  const { esc, tile, et, rt, icon } = G;
  type Data = Awaited<ReturnType<typeof G.read>>;
  type Lane = Drag.Lane;
  type Pass = SF.DragPassRow;
  type Event = Record<string, any>; // any: a stored event, read by name with checks
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const LADDERS = ['ladder', 'bracket', 'index'];
  let tab = '',
    openPair = '',
    asList = false,
    filter = 'all';

  // ---- reading ----
  // the event that is on the strip now, as its record would be saved this moment
  const liveNow = () => {
    const l = typeof live !== 'undefined' ? live : null;
    return l && l.alive && l.ses && !l.saved ? l : null;
  };
  function liveEvent(): (Event & { passes: Pass[] }) | null {
    const l = liveNow();
    if (!l) return null;
    const s = l.ses,
      r = l.raceRef || {};
    return {
      ...s.eventRecord({ setupId: r.setup && r.setup.id, stripId: r.track && r.track.id, date: s.state.passes[0]?.date }),
      status: 'running',
      conditions: s.state.conditions,
      passes: s.state.passes
    };
  }
  function eventOf(d: Data, id: string): (Event & { passes: Pass[] }) | null {
    const now = liveEvent(),
      stored = d.events.find(e => e.id === id) || null;
    if (now && now.id === id) return { ...(stored || {}), ...now, entries: mergeEntries(now.entries, stored) };
    if (!stored) return null;
    const passes = d.passes.filter(p => p.eventId === id);
    return { ...stored, status: stored.status || 'done', passes };
  }
  const mergeEntries = (now: any[], stored: Event | null) => {
    // any: the entries of an event, as stored
    const was = new Map((stored && Array.isArray(stored.entries) ? stored.entries : []).map((e: any) => [e.id, e])); // any: as above
    return now.map(e => (was.has(e.id) ? { ...e, ...(was.get(e.id) as object), dialUs: e.dialUs } : e));
  };
  const listOf = (v: unknown): any[] => (Array.isArray(v) ? v : []); // any: a list of a stored event
  const entryOf = (ev: Event, id: unknown) => listOf(ev.entries).find(e => e.id === id) || null;
  const nameOf = (d: Data, ev: Event, id: unknown) => {
    const e = entryOf(ev, id);
    return e ? String(e.name || G.racerName(d, e.driverId)) : 'Open place';
  };
  const carOf = (d: Data, e: any) => (e ? String(G.byId(d.cars, e.carId) ? G.carNameOf(d, e.carId) : e.car || '') : ''); // any: an entry of the event
  const kindName = (ev: Event) => G.PHASE[String(ev.kind)] || 'Event';
  const stepsOf = (ev: Event): { kind: string; name: string; status: string }[] => listOf(ev.program);
  const has = (ev: Event, k: string) => stepsOf(ev).some(s => s.kind === k);
  const profileOf = (d: Data, ev: Event) =>
    D.profileOf((ev.profile || G.byId(d.profiles, ev.profileId)) as unknown as Record<string, unknown> | null); // (raced: the rules of that day)
  const stripOf = (d: Data, ev: Event) => D.stripOf(G.byId(d.strips, ev.stripId) as unknown as Record<string, unknown> | null);
  const runsOf = (ev: Event) => F.runs(ev.passes as Pass[]);
  const roundsOf = (ev: Event) => (ev.ladder ? Number(ev.ladder.rounds) || 0 : 0);

  // what stood out: the low ET, the top speed, the best light, holeshots and fouls (clean passes only for ET and speed)
  function facts(ev: Event) {
    const f = F.figures(ev.passes as Pass[]);
    const light = (ev.passes as Pass[])
      .filter(F.counts)
      .reduce<Pass | null>((m, p) => (ok(p.rtUs) && p.rtUs >= 0 && (!m || p.rtUs < m.rtUs!) ? p : m), null);
    return { ...f, light };
  }
  // the records this event set: [{ kind, step, passId, entryId }]
  function recordsOf(d: Data, ev: Event) {
    const mine = new Set((ev.passes as Pass[]).map(p => p.id)),
      pct = profileOf(d, ev).backupPct;
    return F.recordBook(d.passes, pct).flatMap(b =>
      (['et', 'speed'] as const).flatMap(kind =>
        b[kind].steps
          .filter(s => s.backup && mine.has(s.pass.id))
          .map(step => ({ kind, step, entryId: String(step.pass.entryId || ''), classId: b.classId }))
      )
    );
  }

  // ---- the head: what, where, the conditions, and the program as a band ----
  function headHtml(d: Data, ev: Event, back: string) {
    const strip = G.byId(d.strips, ev.stripId),
      c = ev.conditions || conditionsOf(ev),
      n = listOf(ev.entries).length,
      planned = ev.status === 'planned',
      setup = G.byId(d.setups, ev.setupId);
    const cond = [
      ok(c.trackC) ? G.chip(`Track <b>${c.trackC} °C</b>`) : '',
      ok(c.airC) ? G.chip(`Air <b>${c.airC} °C</b>`) : '',
      ok(c.humidity) ? G.chip(`Humidity <b>${c.humidity} %</b>`) : '',
      c.prep ? G.chip(`Prep <b>${esc(c.prep)}</b>`) : ''
    ].join('');
    const word =
      { planned: 'Not raced yet', running: 'On the strip now', open: 'Stopped before the end', done: 'Finished' }[String(ev.status)] || '';
    return `<section class="drp-card drp-evhead"><div class="drp-evtop"><div><div class="drp-eye">${esc(kindName(ev))} · ${esc(G.day(ev.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}${strip ? ` · ${esc(strip.name)}` : ''}</div><h2>${esc(ev.name || kindName(ev))}</h2></div><div class="drp-right">${back}${
      planned
        ? `<button type="button" class="btn" data-ev-edit>Name and date</button><button type="button" class="btn primary" data-ev-start>${icon('flag')} Start the event</button>`
        : ev.status === 'running'
          ? `<button type="button" class="btn primary" data-ev-race>To the race screen</button>`
          : `<button type="button" class="btn" data-ev-print>Print the results</button>`
    }</div></div><div class="drp-chips">${G.badge(word, ev.status === 'done' ? 'green' : ev.status === 'planned' ? '' : 'amber')}${G.chip(`<b>${n}</b> ${n === 1 ? 'entry' : 'entries'}`)}${G.chip(`Rule profile <b>${esc(profileOf(d, ev).name)}</b>`)}${setup ? G.chip(`Race setup <b>${esc(setup.name)}</b>`) : ''}${cond}${planned ? `<button type="button" class="btn small" data-ev-cond>${cond ? 'Edit conditions' : 'Type in the conditions'}</button>` : ''}</div>${bandHtml(d, ev)}</section>`;
  }
  const conditionsOf = (ev: Event) => {
    const p = (ev.passes as (Pass & { conditions?: object })[]).filter(x => x.conditions).pop();
    return (p && p.conditions) || ({} as Record<string, any>); // any: conditions as typed in
  };
  function bandHtml(d: Data, ev: Event) {
    const steps = stepsOf(ev);
    if (!steps.length) return '';
    const runs = runsOf(ev).filter(r => !r.rerun);
    const says = (s: { kind: string; status: string }) => {
      const mine = runs.filter(r => r.phase === s.kind);
      if (s.kind === 'qualifying') {
        const q = ev.qualifying,
          top = q && listOf(q.rows)[0];
        const setup = G.byId(d.setups, ev.setupId) as unknown as Record<string, unknown> | null,
          n = Number(q && q.sessions) || new Set(mine.map(r => r.session)).size || (setup ? D.setupOpts(setup).qualifySessions : 0);
        return `${n ? G.many(n, 'session') : 'Sessions'}${mine.length ? ` · ${G.many(mine.length, 'pair')} run` : ''}${top && top.best ? ` · No. 1 ${esc(String((entryOf(ev, top.entryId) || {}).name || ''))} <b>${et(top.best.et)}</b>` : ''}`;
      }
      if (LADDERS.includes(s.kind) && ev.ladder) {
        const real = listOf(ev.ladder.pairs).filter(p => p.reason !== 'empty');
        return `Ladder of ${ev.ladder.size} · <b>${real.filter(p => p.done).length}</b> of ${real.length} pairs run`;
      }
      return mine.length ? `${G.many(mine.length, 'run')}` : s.status === 'done' ? 'Done' : 'To come';
    };
    return `<ol class="drp-band">${steps.map(s => `<li class="${s.status === 'running' && ev.status !== 'running' ? 'done' : esc(s.status)}"><b>${esc(G.PHASE[s.kind] || s.name)}</b><span>${says(s)}</span><em>${s.status === 'done' ? 'Done' : s.status === 'running' && ev.status === 'running' ? 'Now' : s.status === 'running' ? 'Stopped' : 'To come'}</em></li>`).join('')}</ol>`;
  }
  function nextHtml(d: Data, ev: Event) {
    const l = liveNow();
    if (!l || ev.status !== 'running') return '';
    const next = l.ses.plan || l.ses.upcoming(1)[0];
    if (!next) return '';
    const side = (lane: Lane) => {
      const e = entryOf(ev, next.lanes[lane]);
      return `<div class="drp-seat ${lane}">${tile(lane, true)}<div><b>${e ? esc(e.name) : 'Empty lane'}</b><small>${e ? esc(carOf(d, e)) : ''}</small></div></div>`;
    };
    return `<section class="drp-card drp-next"><div><div class="drp-eye">${l.ses.busy() ? 'On the strip' : 'Next up'}</div><b>${esc(next.label)}</b></div>${side('L')}<span class="vs">VS</span>${side('R')}<button type="button" class="btn" data-ev-race>To the race screen</button></section>`;
  }

  // ---- entries ----
  function entriesHtml(d: Data, ev: Event) {
    const list = listOf(ev.entries),
      planned = ev.status === 'planned',
      proxy = list.filter(e => e.ownerId),
      minOf = (e: any) => G.numOf((G.byId(d.classes, e.classId) as Record<string, unknown> | null)?.minWeight), // any: an entry of the event
      light = (e: any) => ok(minOf(e)) && ok(G.numOf(e.weightG)) && G.numOf(e.weightG)! < minOf(e)!; // any: as above
    const shown = list.filter(e => filter === 'all' || (filter === 'in' ? e.checkedIn : filter === 'proxy' ? e.ownerId : light(e)));
    const chip = (k: string, t: string, n: number) =>
      `<button type="button" class="drp-chip${filter === k ? ' on' : ''}" aria-pressed="${filter === k}" data-ev-filter="${k}">${t} <small>${n}</small></button>`;
    if (!list.length)
      return G.none(
        'No entries yet',
        'Add the racers and their cars. A car that was mailed in is a proxy entry: its owner is named, someone else runs it.',
        planned
          ? `<div class="row"><button type="button" class="btn primary" data-ev-add>${icon('plus')} Add entries</button><button type="button" class="btn" data-ev-proxy>Add a proxy entry</button></div>`
          : ''
      );
    return `<div class="drp-bar">${planned ? `<button type="button" class="btn" data-ev-add>${icon('plus')} Add entries</button><button type="button" class="btn" data-ev-proxy>Add a proxy entry</button>` : ''}<span class="sp"></span>${chip('all', 'All', list.length)}${chip('in', 'Checked in', list.filter(e => e.checkedIn).length)}${proxy.length ? chip('proxy', 'Proxy', proxy.length) : ''}${list.some(light) ? chip('light', 'Under the minimum weight', list.filter(light).length) : ''}</div><div class="drp-tablebox"><table><thead><tr><th>Entry</th><th>Entrant</th><th>Car</th><th>Class</th><th>Runs it</th><th class="n">Dial-in</th><th>Check-in</th><th class="n">Weight</th>${planned ? '<th></th>' : ''}</tr></thead><tbody>${shown
      .map(e => {
        const owner = e.ownerId && G.byId(d.racers, e.ownerId),
          car = G.byId(d.cars, e.carId) as (SF.Slotcar & { number?: unknown }) | null,
          w = G.numOf(e.weightG) ?? G.gramsOf(car && (car as Record<string, unknown>).weight);
        return `<tr><td class="num">${esc((car && car.number) || list.indexOf(e) + 1)}</td><td><b>${esc(owner ? owner.name : e.name)}</b>${owner ? `<small>Proxy entry${e.parcel ? ` · parcel in ${esc(G.day(e.parcel, { day: 'numeric', month: 'short' }))}` : ''}</small>` : ''}</td><td>${esc(carOf(d, e) || 'No car')}</td><td>${esc(G.className(d, e.classId))}</td><td>${esc(e.name)}</td><td class="n">${et(e.dialUs)}</td><td>${
          planned
            ? `<button type="button" class="drp-chip${e.checkedIn ? ' good' : ''}" aria-pressed="${!!e.checkedIn}" data-ev-check="${esc(e.id)}">${e.checkedIn ? '✓ Checked in' : 'Check in'}</button>`
            : e.checkedIn === false
              ? '<span class="amber">No</span>'
              : '<span class="green">✓ In</span>'
        }</td><td class="n${light(e) ? ' amber' : ''}">${ok(w) ? `${w} g` : '–'}</td>${planned ? `<td class="n"><button type="button" class="btn small" data-ev-entry="${esc(e.id)}">Edit</button></td>` : ''}</tr>`;
      })
      .join(
        ''
      )}</tbody></table></div><p class="drp-line">The order of the entries is the order of the first qualifying session; without qualifying it is the order of the ladder.${planned ? ' A car that is not checked in does not race.' : ''}</p>`;
  }

  // ---- the qualifying sheet ----
  function qualifyingHtml(d: Data, ev: Event) {
    const q = ev.qualifying;
    if (!q || !listOf(q.rows).length)
      return G.none('No qualifying yet', 'Every session shows here with the lane of each pass and the best ET of each car.');
    const sessions = Math.max(Number(q.sessions) || 0, ...listOf(q.passes).map(p => Number(p.session) || 0)),
      passes = (ev.passes as Pass[]).filter(p => p.phase === 'qualifying' && F.counts(p)),
      low = Math.min(...passes.filter(F.clean).map(p => p.etUs!)),
      rows = listOf(q.rows),
      top = rows[0] && rows[0].best;
    const cell = (id: string, s: number) => {
      const mine = passes.filter(p => p.entryId === id && p.session === s);
      if (!mine.length) return '<td class="n dim">–</td>';
      const p = mine[mine.length - 1],
        f = (p.fouls || [])[0];
      return `<td class="n${p.etUs === low ? ' purple' : ''}">${tile(F.laneOf(p))}${ok(p.etUs) ? et(p.etUs) : '–'}${f ? ` <small class="red">${esc(G.REASON[f] || f)}</small>` : ''}</td>`;
    };
    const seed = new Map(listOf(ev.ladder && ev.ladder.seeds).map((id: string, i: number) => [id, i + 1])),
      against = (id: string) => {
        const p = listOf(ev.ladder && ev.ladder.pairs).find(x => x.round === 1 && [x.a, x.b].some(s => s && s.entryId === id));
        if (!p) return '–';
        const o = [p.a, p.b].find(s => s && s.entryId !== id);
        return o ? `v ${o.seed}` : 'bye';
      };
    return `<div class="drp-bar"><b>${Math.min(sessions, Math.max(0, ...listOf(q.passes).map(p => Number(p.session) || 0)))} of ${sessions} sessions</b><span class="drp-line">the best pass counts</span><span class="sp"></span><button type="button" class="btn" data-ev-printq>${icon('pdf')} Print the order</button></div><div class="drp-tablebox"><table class="drp-qual"><thead><tr><th>Pos</th><th>Racer</th>${Array.from({ length: sessions }, (_x, i) => `<th class="n">Session ${i + 1}</th>`).join('')}<th class="n">Best ET</th><th class="n">${G.speedUnit()}</th><th class="n">Gap</th><th>Ladder</th></tr></thead><tbody>${rows
      .map(r => {
        const e = entryOf(ev, r.entryId),
          b = r.best;
        return `<tr class="${r.pos === 1 && b ? 'gold1' : ''}${r.bump ? ' bump' : ''}${r.inField === false ? ' out' : ''}"><td class="num${r.pos === 1 && b ? ' gold' : ''}">${r.pos}</td><td><b>${esc(e ? e.name : '–')}</b><small>${esc(carOf(d, e))}${r.pos === 1 && b ? ' · <span class="gold">No. 1 qualifier</span>' : ''}${r.bump ? ' · <span class="amber">bump spot</span>' : ''}</small></td>${Array.from({ length: sessions }, (_x, i) => cell(r.entryId, i + 1)).join('')}<td class="n"><b${b && b.et === low ? ' class="purple"' : ''}>${b ? et(b.et) : 'No time'}</b></td><td class="n">${b ? G.speed(b.speedMmps) : '–'}</td><td class="n">${b && top && r.pos > 1 ? G.gap(b.et, top.et) : '–'}</td><td class="num">${seed.has(r.entryId) ? `${seed.get(r.entryId)} <span class="drp-sub">${against(r.entryId)}</span>` : r.inField === false ? 'Not in the field' : '–'}</td></tr>`;
      })
      .join(
        ''
      )}</tbody></table></div><p class="drp-line"><span class="purple">Purple</span>: the low ET of qualifying. A deslot gives no time. A tie goes to the ${profileOf(
      d,
      ev
    )
      .qualifyTie.map(x => (x === 'et' ? 'ET' : x === 'rt' ? 'reaction time' : 'speed'))
      .join(', then the ')} (rule profile).</p>`;
  }

  // ---- the eliminations board ----
  function pairInfo(ev: Event, p: any, runs: ReturnType<typeof runsOf>) {
    // any: a ladder pair, as stored
    const mine = runs.filter(r => r.pairId === p.id && LADDERS.includes(r.phase)),
      run = mine.filter(r => !r.rerun).pop() || null;
    const at = (id: string): { lane: Lane | null; pass: Pass | null } => {
      for (const l of ['L', 'R'] as Lane[]) if (run && run[l] && run[l]!.entryId === id) return { lane: l, pass: run[l] };
      const lanes = p.lanes || (p.done ? null : E.lanesFor(ev.ladder, p.id));
      return { lane: lanes ? (lanes.L === id ? 'L' : lanes.R === id ? 'R' : null) : null, pass: null };
    };
    return { run, reruns: mine.filter(r => r.rerun).length, at };
  }
  function ladderHtml(d: Data, ev: Event) {
    const L = ev.ladder;
    if (!L) return otherHtml(d, ev);
    const runs = runsOf(ev),
      pairs = listOf(L.pairs),
      rounds = Number(L.rounds) || 1,
      l = liveNow(),
      on = l && ev.status === 'running' && l.ses.plan ? l.ses.plan.id : '';
    const byes = pairs.filter(p => p.bye).length;
    const seat = (p: any, s: any, low: number) => {
      // any: a ladder pair and a seat of it, as stored
      if (!s)
        return p.done && p.reason === 'empty'
          ? '<div class="drp-ls empty">–</div>'
          : `<div class="drp-ls empty">${p.round === 1 || (p.bye && p.done) ? 'Bye' : 'Winner to come'}</div>`;
      const info = pairInfo(ev, p, runs),
        a = info.at(s.entryId),
        won = p.done && p.winner === s.entryId,
        lc = !p.done && E.lanesFor(L, p.id).chooser === s.entryId;
      return `<div class="drp-ls${won ? ' won' : p.done ? ' lost' : ''}">${a.lane ? tile(a.lane) : '<i class="drp-tile none"></i>'}<small>${s.seed}</small><b>${esc(G.short(nameOf(d, ev, s.entryId)))}</b>${lc && p.a && p.b ? '<em title="Has lane choice">LC</em>' : ''}<span class="${a.pass && a.pass.etUs === low ? 'purple' : ''}">${a.pass ? et(a.pass.etUs) : ''}</span>${won ? '<i class="drp-win"></i>' : ''}</div>`;
    };
    const card = (p: any) => {
      // any: a ladder pair, as stored
      const info = pairInfo(ev, p, runs),
        low = lowOf(p.round),
        under = !p.done
          ? on === p.id
            ? '<span class="red">On the strip</span>'
            : ''
          : p.bye
            ? p.reason === 'bye' && info.run
              ? 'Bye run'
              : 'Bye'
            : `${info.run && ok(info.run.movUs) ? `MOV ${et(info.run.movUs)}` : ''} ${G.reasonBadge(String(p.reason || ''))}`;
      return `<button type="button" class="drp-lp${p.done ? '' : ' todo'}${on === p.id ? ' now' : ''}${openPair === p.id ? ' open' : ''}" data-ev-pair="${esc(p.id)}"${info.run ? '' : ' disabled'}>${seat(p, p.a, low)}${seat(p, p.b, low)}<footer>${under}${info.reruns ? G.badge(`${G.many(info.reruns, 'rerun')}`, 'amber') : ''}</footer></button>`;
    };
    const lowOf = (round: number) =>
      Math.min(
        ...runs
          .filter(r => r.round === round && LADDERS.includes(r.phase) && !r.rerun)
          .flatMap(r => [r.L, r.R].filter((p): p is Pass => !!p && F.clean(p)).map(p => p.etUs!))
      );
    const top = `<div class="drp-bar">${G.seg(
      'evlist',
      [
        ['', 'Ladder'],
        ['1', 'Pairs as a list']
      ],
      asList ? '1' : '',
      'How the pairs are shown'
    )}<span class="drp-line">Lane choice: <b>${esc(choiceText(L.laneChoice))}</b></span><span class="sp"></span><button type="button" class="btn" data-ev-printl>${icon('pdf')} Print</button></div>`;
    const cols = Array.from({ length: rounds }, (_x, i) => i + 1)
      .map(
        r =>
          `<div class="drp-lcol"><h4>${esc(E.roundName(r, rounds))}</h4><div>${pairs
            .filter(p => p.round === r)
            .map(card)
            .join('')}</div></div>`
      )
      .join('');
    const champ = E.champion(L);
    const opened = openPair && runs.filter(r => r.pairId === openPair && LADDERS.includes(r.phase));
    return `${top}${champ ? `<div class="drp-note good"><span><b>${esc(nameOf(d, ev, champ))}</b> wins the ladder.</span></div>` : ''}${byes ? `<p class="drp-line">${G.many(byes, 'place')} without an opponent: a bye. ${L.byeRun === 'free' ? 'A bye goes to the next round without a pass.' : 'A bye makes a single pass and only has to finish it.'}</p>` : ''}${
      asList
        ? pairsList(
            d,
            ev,
            runs.filter(r => LADDERS.includes(r.phase))
          )
        : `<div class="drp-ladder s${L.size}">${cols}</div>`
    }${opened && opened.length ? `<div class="drp-slips">${opened.map(r => `<div>${G.slip(r, d)}<div class="row" style="margin-top:8px">${fixButton(ev, r)}</div>${fixedNote(ev, r.runId)}</div>`).join('')}</div>` : ''}<div class="drp-legend"><span><i class="drp-win"></i> win light</span><span>LC: had lane choice</span><span><b class="purple">1.0812</b> low ET of the round</span><span>MOV: the margin of victory at the finish</span></div>`;
  }
  const choiceText = (k: unknown) =>
    k === 'alternate' ? 'the lanes alternate' : k === 'betterLastEt' ? 'the better ET of the last round' : 'the better qualifier';
  // King of the Hill, a match race and a proxy event have no board: their runs and their standings
  function otherHtml(d: Data, ev: Event) {
    const runs = runsOf(ev).filter(r => ['koth', 'match', 'proxy'].includes(r.phase));
    if (!runs.length)
      return G.none('No pairs yet', 'The ladder is made when qualifying is over, or from the entry order when there is no qualifying.');
    const m = ev.match;
    return `${m && m.wins ? `<div class="drp-note good"><span>${esc(nameOf(d, ev, m.a))} <b>${Number(m.wins[m.a]) || 0}</b> : <b>${Number(m.wins[m.b]) || 0}</b> ${esc(nameOf(d, ev, m.b))} · best of ${m.bestOf}</span></div>` : ''}${pairsList(d, ev, runs)}`;
  }

  // ---- runs as rows: both lanes, the result, a click opens the slip ----
  function pairsList(d: Data, ev: Event, runs: ReturnType<typeof runsOf>) {
    if (!runs.length) return G.none('No passes yet', 'Every pass shows here with its time slip.');
    const strip = stripOf(d, ev),
      rounds = roundsOf(ev),
      dials = runs.some(r => [r.L, r.R].some(p => p && ok(p.dialUs)));
    const line = (r: (typeof runs)[number], l: Lane) => {
      const p = r[l];
      if (!p) return '';
      const red = G.isRed(p);
      return `<tr class="click${r.rerun ? ' out' : ''}${openPair === r.sessionId + r.runId ? ' on' : ''}" data-ev-run="${esc(r.sessionId + r.runId)}">${l === 'L' || !r.L ? `<td rowspan="${r.L && r.R ? 2 : 1}"><b>${esc(G.whereOf(r, rounds))}</b><small>${esc(G.time(r.date))}${r.rerun ? ' · <span class="amber">rerun, not counted</span>' : ''}</small></td>` : ''}<td>${tile(l)}<b>${esc(nameOf(d, ev, p.entryId))}</b></td>${dials ? `<td class="n">${et(p.dialUs)}</td>` : ''}<td class="n${red ? ' red' : ''}">${rt(p.rtUs).replace('-', '−')}</td><td class="n">${p.splits && ok(p.splits.s60) ? et(p.splits.s60) : '–'}</td><td class="n"><b>${et(p.etUs)}</b></td><td class="n">${G.speed(p.speedMmps)}</td><td>${!r.rerun && r.winner === l ? `<i class="drp-win"></i> ${r.L && r.R ? 'Win' : 'Finished'}${ok(r.movUs) && r.L && r.R ? ` <span class="num">${et(r.movUs)}</span>` : ''}` : ''} ${(p.fouls || []).map(f => G.reasonBadge(f)).join(' ')}${r.winner === l && r.reason === 'holeshot' ? G.reasonBadge('holeshot') : ''}</td></tr>`;
    };
    const open = runs.find(r => r.sessionId + r.runId === openPair);
    return `<div class="drp-cols wide"><div class="drp-tablebox"><table><thead><tr><th>Run</th><th>Lane and racer</th>${dials ? '<th class="n">Dial-in</th>' : ''}<th class="n">R/T</th><th class="n">60 ft</th><th class="n">ET · ${esc(G.distName(strip.timedFt))}</th><th class="n">${G.speedUnit()}</th><th>Result</th></tr></thead><tbody>${runs.map(r => line(r, 'L') + line(r, 'R')).join('')}</tbody></table></div><div>${
      open
        ? `${G.slip(open, d, { head: `${esc(ev.name || '')} · ${esc(G.whereOf(open, rounds))}` })}<div class="row" style="margin-top:8px"><button type="button" class="btn" data-ev-slip="${esc(openPair)}">${icon('pdf')} Print the slip</button>${fixButton(ev, open)}</div>${fixedNote(ev, open.runId)}`
        : `<div class="drp-none"><p>Click a run for its time slip.</p></div>`
    }</div></div>`;
  }

  // ---- the results: the standings, what stood out, records and points ----
  function resultsHtml(d: Data, ev: Event) {
    const rows = listOf(ev.results),
      f = facts(ev),
      who = (p: Pass | null) => (p ? esc(nameOf(d, ev, p.entryId)) : '');
    if (!f.all) return G.none('No results yet', 'The standings, the ladder and every time slip show here once the event has been raced.');
    const heads = [ev.ladder, ev.koth, ev.match].some(Boolean),
      strip = stripOf(d, ev),
      recs = recordsOf(d, ev),
      profile = profileOf(d, ev),
      pts =
        ev.ladder || ev.qualifying
          ? F.eventScores(
              ev,
              profile.points,
              recs.map(r => r.entryId)
            )
          : {},
      points = Object.values(pts).some(p => p.total > 0);
    const winner = rows[0];
    return `${G.figs([
      heads && winner && ev.status === 'done'
        ? G.fig('Winner', esc(G.short(String(winner.driverName || ''))), esc(winner.carName || ''), 'gold')
        : G.fig('Passes', String(f.passes), f.all > f.passes ? `and ${f.all - f.passes} run again` : 'all counted'),
      G.fig('Low ET', et(f.bestEtUs), who(f.best), 'purple'),
      G.fig(
        'Top speed',
        `${G.speed(f.bestSpeedMmps)}`,
        `${G.speedUnit()} · scale ${G.scaleSpeed(f.bestSpeedMmps, strip.scale)}${f.fastest ? ' · ' + who(f.fastest) : ''}`,
        'purple'
      ),
      G.fig('Best light', rt(f.bestRtUs), who(f.light), 'purple'),
      G.fig('Holeshot wins', String(f.holeshotWins), `of ${G.many(f.wins, 'win')}`),
      G.fig('Red lights', String(f.redLights), `of ${G.many(f.lights, 'light')}`)
    ])}${recs.map(r => `<div class="drp-note" style="border-left-color:var(--drp-gold)"><span><b class="gold">New ${r.kind === 'et' ? 'ET' : 'speed'} record</b> in ${esc(G.className(d, r.classId))}: <b class="num">${r.kind === 'et' ? et(r.step.value) : `${G.speed(r.step.value)} ${G.speedUnit()}`}</b> by ${esc(nameOf(d, ev, r.entryId))}, backed up with <span class="num">${r.kind === 'et' ? et(r.step.backup!.etUs) : G.speed(r.step.backup!.speedMmps)}</span></span></div>`).join('')}<div class="drp-tablebox"><table><thead><tr><th>Pos</th><th>Racer</th><th>Car</th><th>Class</th><th class="n">Best ET</th><th class="n">Best R/T</th><th class="n">${G.speedUnit()}</th><th class="n">Passes</th><th class="n">Wins</th>${ev.ladder ? '<th>Out in</th>' : ''}${points ? '<th class="n">Points</th>' : ''}</tr></thead><tbody>${rows
      .map(r => {
        const mine = (ev.passes as Pass[]).filter(p => p.entryId === r.entryId),
          m = F.figures(mine);
        return `<tr class="${r.pos === 1 && heads ? 'gold1' : ''}"><td class="num${r.pos === 1 && heads ? ' gold' : ''}">${r.pos}</td><td><b>${esc(r.driverName || G.racerName(d, r.driverId))}</b></td><td>${esc(carOf(d, entryOf(ev, r.entryId)) || r.carName || '')}</td><td>${esc(G.className(d, r.classId))}</td><td class="n"><b${m.bestEtUs !== null && m.bestEtUs === f.bestEtUs ? ' class="purple"' : ''}>${et(m.bestEtUs)}</b></td><td class="n">${rt(m.bestRtUs)}</td><td class="n">${G.speed(m.bestSpeedMmps)}</td><td class="n">${m.passes}${m.all > m.passes ? ` <span class="drp-sub">+${m.all - m.passes} rerun</span>` : ''}</td><td class="n">${m.wins}</td>${ev.ladder ? `<td>${ok(r.out) && r.out ? esc(E.roundName(r.out, roundsOf(ev))) : r.pos === 1 && ev.status === 'done' ? '<span class="gold">Winner</span>' : '–'}</td>` : ''}${points ? `<td class="n">${pts[r.driverId] ? pts[r.driverId].total : '–'}</td>` : ''}</tr>`;
      })
      .join(
        ''
      )}</tbody></table></div><p class="drp-line">A best ET or speed is of a pass without a foul. A pass that was run again is kept, but counts for nothing.${points ? ' Points come from the rule profile.' : ''}</p>`;
  }

  // ---- the dial-ins of a bracket, round by round, with the advice: the average of the last clean passes of the car, moved for the track temperature ----
  function dialsHtml(d: Data, ev: Event) {
    const L = ev.ladder,
      rounds = roundsOf(ev),
      now = Math.min(
        rounds,
        Math.max(
          1,
          ...listOf(L.pairs)
            .filter(p => p.done && p.reason !== 'empty')
            .map(p => p.round + (listOf(L.pairs).every(q => q.round !== p.round || q.done) ? 1 : 0))
        )
      ),
      c = conditionsOf(ev) as Record<string, unknown>,
      trackC = ok(c.trackC) ? c.trackC : null,
      strip = d.passes.filter(p => p.trackId === ev.stripId),
      effect = F.temperature(strip),
      over = ev.status !== 'running';
    const rows = listOf(L.seeds)
      .map(id => {
        const e = entryOf(ev, id),
          out = L.entrants[id] ? L.entrants[id].out : null,
          own = (ev.passes as Pass[]).filter(p => p.entryId === id),
          a = F.dialAdvice(own.length ? own : strip.filter(p => p.carId === (e || {}).carId), { trackC, usPerC: effect.usPerC });
        return { id, out, a, racing: !out && !over };
      })
      .map(
        x =>
          `<tr${x.out ? ' class="dim"' : ''}><td><b>${esc(nameOf(d, ev, x.id))}</b></td>${Array.from({ length: rounds }, (_, i) => {
            const dial = E.dialFor(L, x.id, i + 1),
              ran = !x.out || i + 1 <= x.out;
            return `<td class="n">${ran && (over || i + 1 <= now) && ok(dial) ? et(dial) : ran && i + 1 === now && !over ? '<span class="amber">to type in</span>' : '–'}</td>`;
          }).join(
            ''
          )}<td class="n">${x.a ? et(x.a.us) : '–'}</td><td class="n">${x.a ? G.many(x.a.passes, 'pass', 'passes') : ''}</td></tr>`
      )
      .join('');
    return `<div class="drp-tablebox"><table><thead><tr><th>Racer</th>${Array.from({ length: rounds }, (_, i) => `<th class="n">${esc(E.roundName(i + 1, rounds))}</th>`).join('')}<th class="n">Advice</th><th class="n">From</th></tr></thead><tbody>${rows}</tbody></table></div><p class="drp-line">Advice: the average of the last three clean passes${ok(effect.usPerC) && trackC !== null ? `, moved for the track temperature (<span class="num">${G.diff(Math.round(effect.usPerC))}</span> s per °C on this strip, now ${trackC} °C)` : '. Type the track temperature in and it follows that too, once there are enough passes to see its effect'}. It is never applied by itself.${over ? '' : ' A racer changes the dial-in on the race screen until the pair is called.'}</p>`;
  }

  // ---- the page ----
  function tabsOf(ev: Event) {
    const out: [string, string, string][] = [];
    if (ev.status !== 'planned') out.push(['results', 'Results', '']);
    out.push(['program', 'Program & entries', String(listOf(ev.entries).length)]);
    if (ev.status === 'planned') return out;
    if (has(ev, 'testTune')) out.push(['testTune', 'Test & Tune', String(runsOf(ev).filter(r => r.phase === 'testTune').length || '')]);
    if (has(ev, 'qualifying')) out.push(['qualifying', 'Qualifying', '']);
    const h = ['ladder', 'bracket', 'index'].find(k => has(ev, k));
    if (h) out.push(['ladder', 'Eliminations', '']);
    else if (['koth', 'match', 'proxy'].some(k => has(ev, k))) out.push(['ladder', kindName(ev), '']);
    if (ev.ladder && has(ev, 'bracket')) out.push(['dials', 'Dial-ins', '']);
    out.push(['slips', 'Time slips', String(runsOf(ev).length || '')]);
    return out;
  }
  // box: where it is drawn; o.back: { label, go } for the way back; o.tab: the first page
  async function open(box: HTMLElement, id: string, o: { back?: { label: string; go: () => void }; tab?: string } = {}): Promise<void> {
    G.css();
    const d = await G.read();
    if (box.isConnected === false) return;
    const ev = eventOf(d, id);
    if (!ev) {
      box.innerHTML = G.none(
        'This event is gone',
        'It was deleted.',
        o.back ? `<button type="button" class="btn" data-ev-back>${esc(o.back.label)}</button>` : ''
      );
      box.onclick = e => {
        if ((e.target as Element).closest('[data-ev-back]')) o.back!.go();
      };
      return;
    }
    const tabs = tabsOf(ev);
    if (o.tab) tab = o.tab;
    if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
    const again = () => open(box, id, { back: o.back });
    const page =
      tab === 'results'
        ? resultsHtml(d, ev)
        : tab === 'program'
          ? nextHtml(d, ev) + entriesHtml(d, ev)
          : tab === 'qualifying'
            ? qualifyingHtml(d, ev)
            : tab === 'ladder'
              ? ladderHtml(d, ev)
              : tab === 'dials'
                ? dialsHtml(d, ev)
                : pairsList(d, ev, tab === 'slips' ? runsOf(ev) : runsOf(ev).filter(r => r.phase === tab));
    box.innerHTML = `<div class="drp drp-event">${headHtml(d, ev, o.back ? `<button type="button" class="btn" data-ev-back>← ${esc(o.back.label)}</button>` : '')}<nav class="drp-tabs" role="tablist" aria-label="Pages of the event">${tabs.map(([k, t, n]) => `<button type="button" role="tab" aria-selected="${k === tab}" data-ev-tab="${k}">${esc(t)}${n ? ` <small>${n}</small>` : ''}</button>`).join('')}</nav><div class="drp" data-ev-page>${page}</div>${ev.status === 'running' ? '' : `<div class="row"><button type="button" class="btn danger small" data-ev-delete>${ev.status === 'planned' ? 'Delete this event' : 'Delete this event and its passes'}</button></div>`}</div>`;
    box.onclick = async (e: MouseEvent) => {
      const b = (e.target as Element).closest('button,tr[data-ev-run]') as HTMLElement | null;
      if (!b || !box.contains(b)) return;
      const k = b.dataset;
      if (k.evBack !== undefined) return o.back!.go();
      if (k.evTab) {
        tab = k.evTab;
        openPair = '';
        return again();
      }
      if (k.evFilter) {
        filter = k.evFilter;
        return again();
      }
      if (k.seg === 'evlist') {
        asList = k.val === '1';
        openPair = '';
        return again();
      }
      if (k.evPair || k.evRun) {
        const x = k.evPair || k.evRun!;
        openPair = openPair === x ? '' : x;
        return again();
      }
      if (k.evRace !== undefined) {
        state.tab = 'race';
        return render();
      }
      if (k.evSlip) {
        const r = runsOf(ev).find(x => x.sessionId + x.runId === k.evSlip);
        if (r) await G.printSlip(G.slip(r, d, { head: esc(String(ev.name || '')) + ' · ' + esc(G.whereOf(r, roundsOf(ev))) }), 'Time slip');
        return;
      }
      if (k.evFix) {
        const r = runsOf(ev).find(x => x.sessionId + x.runId === k.evFix);
        if (r) await correctRun(d, ev, r, again);
        return;
      }
      if (k.evPrint !== undefined) return print(d, ev, 'results');
      if (k.evPrintq !== undefined) return print(d, ev, 'qualifying');
      if (k.evPrintl !== undefined) return print(d, ev, 'ladder');
      if (k.evDelete !== undefined) return remove(ev, o.back ? o.back.go : again);
      if (ev.status !== 'planned') return;
      if (k.evStart !== undefined) return start(d, ev);
      if (k.evEdit !== undefined) return editEvent(ev, again);
      if (k.evCond !== undefined) return editConditions(ev, again);
      if (k.evAdd !== undefined) return addEntries(d, ev, again);
      if (k.evProxy !== undefined) return editEntry(d, ev, null, again, true);
      if (k.evEntry) return editEntry(d, ev, k.evEntry, again);
      if (k.evCheck) {
        await patch(ev, { entries: listOf(ev.entries).map(x => (x.id === k.evCheck ? { ...x, checkedIn: !x.checkedIn } : x)) });
        return again();
      }
    };
  }
  // ---- a result corrected after the event was saved (drag/correct.ts works out what follows, the storage checks it and writes it as one) ----
  type Run = ReturnType<typeof runsOf>[number];
  const fixButton = (ev: Event, r: Run) =>
    ['open', 'done'].includes(String(ev.status)) && !r.rerun
      ? `<button type="button" class="btn" data-ev-fix="${esc(r.sessionId + r.runId)}">Correct the result…</button>`
      : '';
  const fixedNote = (ev: Event, runId: string) =>
    listOf(ev.corrections)
      .filter(c => c.runId === runId)
      .map(
        c =>
          `<p class="drp-line">Corrected ${esc(G.day(c.at, { day: 'numeric', month: 'short' }))} ${esc(G.time(c.at))}: ${esc(c.text)}</p>`
      )
      .join('');
  async function correctRun(d: Data, ev: Event, r: Run, done: () => void) {
    if (liveNow())
      return void (await Dialog.alert('Finish the race that is open first, then correct this result.', { title: 'A race is open' }));
    const lanes = (['L', 'R'] as Lane[]).filter(l => r[l]),
      who = (l: Lane) => nameOf(d, ev, r[l]!.entryId),
      side = (l: Lane) => (l === 'L' ? 'left' : 'right'),
      won = lanes.find(l => r[l]!.winner) || '',
      firstFoul = (l: Lane) => String(listOf(r[l]!.fouls)[0] || '');
    const foulName = (f: string) => (f ? G.REASON[f] || f : 'no foul');
    let out: Exclude<ReturnType<typeof C.plan>, { error: string }> | null = null;
    // (the whole event as it is stored now, oldest pass first; the list of the page can be cut off at its limit)
    const stored = await api.dragPasses!({ sessionId: r.sessionId, limit: 20000 }).then((x: Pass[]) => x.slice().reverse());
    const session = (await api.getRecord!('sessions', r.sessionId)) as unknown as { standings?: Record<string, unknown>[] } | null;
    const wishOf = (v: Record<string, any>) => ({
      // any: the values of the window
      fouls: Object.fromEntries(lanes.filter(l => v['foul' + l] !== firstFoul(l)).map(l => [l, v['foul' + l] || null])),
      ...(lanes.length === 2 && v.winner !== won ? { winner: (v.winner || null) as Lane | null } : {})
    });
    const says = (v: Record<string, any>) =>
      // any: as above
      [
        ...lanes.filter(l => v['foul' + l] !== firstFoul(l)).map(l => `${who(l)}: ${foulName(firstFoul(l))} → ${foulName(v['foul' + l])}`),
        ...(lanes.length === 2 && v.winner !== won
          ? [`Winner: ${won ? who(won as Lane) : 'nobody'} → ${v.winner ? who(v.winner) : 'nobody'}`]
          : [])
      ].join('; ');
    G.editor({
      eye: G.whereOf(r, roundsOf(ev)),
      title: 'Correct the result',
      icon: 'flag',
      lead: () =>
        'The times stay as they were measured. The order of the event, the points and the records follow by themselves. The event keeps a note of what was changed.',
      ok: 'Save the correction',
      value: { ...Object.fromEntries(lanes.map(l => ['foul' + l, firstFoul(l)])), winner: won },
      fields: [
        ...lanes.map(l => ({
          key: 'foul' + l,
          label: who(l),
          hint: `Foul in the ${side(l)} lane`,
          type: 'select' as const,
          options: [['', 'No foul'], ...[...new Set([...C.FOULS, firstFoul(l)])].filter(Boolean).map(f => [f, G.REASON[f] || f])] as [
            string,
            string
          ][]
        })),
        ...(lanes.length === 2
          ? [
              {
                key: 'winner',
                label: 'Winner',
                hint: 'A changed foul does not move the win: choose who won.',
                type: 'select' as const,
                options: [...lanes.map(l => [l, `${who(l)} (${side(l)})`]), ['', 'Nobody']] as [string, string][]
              }
            ]
          : [])
      ],
      check: v => {
        if (!says(v)) return 'Nothing was changed.';
        const x = C.plan(ev, stored, listOf(session && session.standings), r.runId, wishOf(v));
        if ('error' in x) return x.error;
        out = x;
        return '';
      },
      save: async v => {
        await api.correctPass(r.sessionId, { runId: r.runId, text: says(v).slice(0, 400), ...out! });
        done();
      }
    });
  }
  const patch = (ev: Event, p: Record<string, unknown>) => api.update('dragevents', ev.id, p as Partial<SF.DragEventRecord>);

  function print(d: Data, ev: Event, what: string) {
    const plain = (h: string) => h.replace(/<button[\s\S]*?<\/button>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '');
    let body = '';
    if (what === 'ladder' && ev.ladder)
      body = Array.from({ length: roundsOf(ev) }, (_x, i) => i + 1)
        .map(
          r =>
            `<h2>${esc(E.roundName(r, roundsOf(ev)))}</h2><table><tbody>${listOf(ev.ladder.pairs)
              .filter(p => p.round === r && p.reason !== 'empty')
              .map(
                p =>
                  `<tr>${[p.a, p.b].map(s => `<td>${s ? `${s.seed}. ${p.winner === s.entryId ? `<b>${esc(nameOf(d, ev, s.entryId))}</b>` : esc(nameOf(d, ev, s.entryId))}` : p.bye || r === 1 ? 'bye' : '…'}</td>`).join('<td>v</td>')}</tr>`
              )
              .join('')}</tbody></table>`
        )
        .join('');
    else if (what === 'qualifying') body = plain(qualifyingHtml(d, ev));
    else
      body =
        plain(resultsHtml(d, ev)) +
        `<h2>Time slips</h2><div class="drp-slips">${runsOf(ev)
          .map(r => G.slip(r, d))
          .join('')}</div>`;
    return G.printSlip(
      `<div class="full"><h1>${esc(ev.name || kindName(ev))}</h1><p style="width:auto">${esc(G.day(ev.date))} · ${esc(G.stripName(d, ev.stripId))} · ${esc(profileOf(d, ev).name)}</p>${body}</div>`,
      `${ev.name || 'Event'} ${what}`
    );
  }
  async function remove(ev: Event, go: () => void) {
    const n = (ev.passes as Pass[]).length;
    if (
      !(await Dialog.confirm(
        `Delete "${ev.name || 'this event'}"?${n ? `\n\nIts ${G.many(n, 'pass', 'passes')} leave the Record Book, the statistics and the records too. This cannot be undone.` : ''}`,
        { ok: 'Delete event', danger: true }
      ))
    )
      return;
    const ids = new Set<string>([...listOf(ev.sessionIds), ...(ev.passes as Pass[]).map(p => String(p.sessionId || ''))].filter(Boolean));
    for (const id of ids) await api.removeSession(id);
    await api.remove('dragevents', ev.id);
    go();
  }

  // ---- a planned event ----
  const setupSteps = (setup: SF.RaceSetup | null) => {
    const o = D.setupOpts(setup as unknown as Record<string, unknown> | null);
    return { kind: o.kind, program: o.programSteps.map(k => ({ kind: k, name: G.PHASE[k] || k, status: 'next' })) };
  };
  const today = () => {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  };
  // makes a planned event from a race setup, with the entries of the last event of that setup when it had any
  async function create(d: Data, setup: SF.RaceSetup, name: string, date: string) {
    const last = d.events
      .filter(e => e.setupId === setup.id && listOf(e.entries).length)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    const entries = last
      ? listOf(last.entries)
          .filter(e => G.byId(d.racers, e.driverId) && G.byId(d.cars, e.carId))
          .map(e => ({
            id: e.id,
            driverId: e.driverId,
            carId: e.carId,
            classId: e.classId || '',
            ownerId: e.ownerId || '',
            name: G.racerName(d, e.driverId),
            car: G.carNameOf(d, e.carId),
            dialUs: e.dialUs ?? null,
            checkedIn: false
          }))
      : [];
    return api.add('dragevents', {
      name,
      date,
      setupId: setup.id,
      stripId: setup.track || '',
      profileId: (setup as { ruleProfile?: string }).ruleProfile || '',
      ...setupSteps(setup),
      entries,
      status: 'planned',
      sessionIds: []
    } as Partial<SF.DragEventRecord>);
  }
  function newEvent(d: Data, setupId: string, done: (id: string) => void) {
    const setups = d.setups.filter(s => s.track);
    if (!setups.length) return Dialog.alert('Make a race setup with a strip first: Race Setup › Race Setups.');
    const first = setups.find(s => s.id === setupId) || setups[0];
    return G.editor({
      eye: 'Event',
      title: 'New event',
      icon: 'flag',
      ok: 'Make the event',
      value: { setupId: first.id, name: '', date: today() },
      lead: () =>
        'An event is one evening: a race setup, a day and its entries. You check the cars in here and start it when everyone is ready.',
      fields: [
        {
          key: 'setupId',
          label: 'Race setup',
          hint: 'The kind of racing, the strip and the rules.',
          type: 'select',
          options: setups.map(s => [s.id, String(s.name || 'Race setup')])
        },
        { key: 'name', label: 'Name', hint: 'As it goes on the time slips.', type: 'text', placeholder: 'Club Night #12' },
        { key: 'date', label: 'Day', type: 'date' }
      ],
      check: v => (!/^\d{4}-\d\d-\d\d$/.test(String(v.date)) ? 'Choose the day of the event.' : ''),
      save: async v => {
        const setup = d.setups.find(s => s.id === v.setupId)!;
        const rec = await create(d, setup, String(v.name).trim() || String(setup.name || 'Event'), v.date);
        done(rec.id);
      }
    });
  }
  const editEvent = (ev: Event, done: () => void) =>
    G.editor({
      eye: 'Event',
      title: String(ev.name || 'Event'),
      icon: 'flag',
      value: { name: ev.name || '', date: String(ev.date || today()).slice(0, 10), notes: ev.notes || '' },
      fields: [
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'date', label: 'Day', type: 'date' },
        { key: 'notes', label: 'Notes', type: 'area' }
      ],
      check: v => (String(v.name).trim() ? '' : 'Give the event a name.'),
      save: async v => {
        await patch(ev, { name: String(v.name).trim(), date: v.date, notes: v.notes });
        done();
      }
    });
  const editConditions = (ev: Event, done: () => void) => {
    const c = ev.conditions || {};
    return G.editor({
      eye: 'Typed in by hand',
      title: 'Conditions',
      icon: 'weather',
      value: { trackC: c.trackC ?? '', airC: c.airC ?? '', humidity: c.humidity ?? '', prep: c.prep || '' },
      lead: () => 'Saved with every pass for the logbook and used for the dial-in advice. They never change a time.',
      fields: [
        { key: 'trackC', label: 'Track temperature', type: 'num', unit: '°C', min: -20, max: 80, placeholder: '22' },
        { key: 'airC', label: 'Air temperature', type: 'num', unit: '°C', min: -20, max: 60, placeholder: '21' },
        { key: 'humidity', label: 'Humidity', type: 'num', unit: '%', min: 0, max: 100, placeholder: '50' },
        { key: 'prep', label: 'Track prep', hint: 'What was done and when.', type: 'text', placeholder: 'compound 19:40' }
      ],
      save: async v => {
        await patch(ev, {
          conditions: {
            trackC: G.numOf(v.trackC),
            airC: G.numOf(v.airC),
            humidity: G.numOf(v.humidity),
            prep: String(v.prep || '').slice(0, 120)
          }
        });
        done();
      }
    });
  };
  const newId = () => 'e' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  const classesOf = (d: Data, ev: Event): string[] => {
    const s = G.byId(d.setups, ev.setupId) as { classes?: unknown } | null;
    return s && Array.isArray(s.classes) ? s.classes.filter(Boolean) : [];
  };
  // the cars that can still enter: of the classes of the setup, not entered yet
  function addEntries(d: Data, ev: Event, done: () => void) {
    const allowed = classesOf(d, ev),
      inIt = new Set(listOf(ev.entries).map(e => e.carId));
    const cars = d.cars.filter(c => !inIt.has(c.id) && (!allowed.length || allowed.includes(String(c.raceClass || ''))));
    const racers = d.racers.filter(r => !(r as { retired?: unknown }).retired);
    const lastOf = (c: SF.Slotcar) => d.passes.find(p => p.carId === c.id && p.driverId)?.driverId || (c as { owner?: string }).owner || '';
    if (!cars.length)
      return Dialog.alert(d.cars.length ? 'Every car of this class is entered already.' : 'Add a car first: Database › Cars.');
    if (!racers.length) return Dialog.alert('Add a racer first: Database › Racers.');
    const taken = new Set(listOf(ev.entries).map(e => e.driverId));
    const free = racers.filter(r => !taken.has(r.id)).map(r => r.id);
    return G.editor({
      eye: String(ev.name || 'Event'),
      title: 'Add entries',
      icon: 'car',
      wide: true,
      ok: 'Add the ticked cars',
      value: {
        ...Object.fromEntries(
          cars.map(c => ['d:' + c.id, racers.some(r => r.id === lastOf(c)) ? lastOf(c) : free.shift() || racers[0].id])
        ),
        ...Object.fromEntries(cars.map(c => ['on:' + c.id, false]))
      },
      fields: [
        {
          key: 'list',
          label: '',
          type: 'html',
          html: v =>
            `<div class="drp-pick">${cars
              .map(
                c =>
                  `<div class="drp-pickrow${v['on:' + c.id] ? ' on' : ''}"><button type="button" class="drp-switch" role="switch" aria-checked="${!!v['on:' + c.id]}" data-switch="on:${esc(c.id)}" aria-label="Enter ${esc(G.carName(c))}"><i></i></button><div><b>${esc(G.carName(c))}</b><small>${esc(G.className(d, c.raceClass))}${c.number ? ` · No. ${esc(c.number)}` : ''}</small></div>${G.select(
                    'd:' + c.id,
                    racers.map(r => [r.id, String(r.name)]),
                    v['d:' + c.id],
                    'Racer of ' + G.carName(c)
                  )}</div>`
              )
              .join('')}</div>`
        }
      ],
      check: v => (cars.some(c => v['on:' + c.id]) ? '' : 'Tick the cars that enter.'),
      save: async v => {
        const add = cars
          .filter(c => v['on:' + c.id])
          .map(c => ({
            id: newId(),
            driverId: v['d:' + c.id],
            carId: c.id,
            classId: String(c.raceClass || ''),
            ownerId: '',
            name: G.racerName(d, v['d:' + c.id]),
            car: G.carName(c),
            dialUs: D.dialOf(c as unknown as Record<string, unknown>),
            checkedIn: true
          }));
        await patch(ev, { entries: [...listOf(ev.entries), ...add] });
        done();
      }
    });
  }
  function editEntry(d: Data, ev: Event, id: string | null, done: () => void, proxy = false) {
    const was = id ? entryOf(ev, id) : null,
      racers: [string, string][] = d.racers.map(r => [r.id, String(r.name)]);
    if (!d.cars.length || !racers.length) return Dialog.alert('Add a racer and a car first: Database › Racers and Cars.');
    const e = was || { id: newId(), driverId: racers[0][0], carId: '', ownerId: proxy ? racers[0][0] : '', checkedIn: true };
    return G.editor({
      eye: String(ev.name || 'Event'),
      title: was ? `Entry: ${was.name}` : 'Proxy entry',
      icon: 'car',
      value: { ...e, isProxy: !!e.ownerId, dial: ok(e.dialUs) ? G.et(e.dialUs) : '' },
      lead: proxy
        ? () => 'A proxy car was mailed in by its owner; someone at the club runs it. Both names go on the time slip.'
        : undefined,
      fields: [
        {
          key: 'carId',
          label: 'Car',
          type: 'select',
          options: [['', 'Choose a car…'], ...d.cars.map((c): [string, string] => [c.id, G.carName(c)])]
        },
        { key: 'driverId', label: 'Runs it', hint: 'The racer at the controller.', type: 'select', options: racers },
        { key: 'isProxy', label: 'Proxy entry', hint: 'The car belongs to someone who is not here.', type: 'switch' },
        { key: 'ownerId', label: 'Owner', type: 'select', options: [['', 'Choose the owner…'], ...racers], when: v => v.isProxy },
        { key: 'parcel', label: 'Parcel came in', type: 'date', when: v => v.isProxy },
        {
          key: 'dial',
          label: 'Dial-in',
          hint: 'For a bracket race; empty: none yet.',
          type: 'num',
          unit: 's',
          min: 0.1,
          max: 60,
          step: 0.001,
          placeholder: '1.100'
        },
        {
          key: 'weightG',
          label: 'Weight',
          hint: 'At the tech check; shown in amber under the minimum of the class.',
          type: 'num',
          unit: 'g',
          min: 1,
          max: 5000,
          placeholder: '150'
        },
        { key: 'checkedIn', label: 'Checked in', type: 'switch' },
        ...(was ? [{ key: 'gone', label: 'Take this entry out', type: 'switch' as const }] : [])
      ],
      check: v =>
        v.gone
          ? ''
          : !v.carId
            ? 'Choose the car.'
            : v.isProxy && !v.ownerId
              ? 'Choose the owner of the car.'
              : listOf(ev.entries).some(x => x.id !== e.id && x.carId === v.carId && x.driverId === v.driverId)
                ? 'This racer has entered this car already.'
                : '',
      save: async v => {
        const car = d.cars.find(c => c.id === v.carId);
        const next = {
          id: e.id,
          driverId: v.driverId,
          carId: v.carId,
          classId: String((car && car.raceClass) || ''),
          ownerId: v.isProxy ? v.ownerId : '',
          parcel: v.isProxy ? v.parcel || '' : '',
          name: G.racerName(d, v.driverId),
          car: G.carName(car),
          dialUs: G.numOf(v.dial) === null ? null : Math.round(G.numOf(v.dial)! * 1e6),
          weightG: G.numOf(v.weightG),
          checkedIn: !!v.checkedIn
        };
        const list = listOf(ev.entries);
        await patch(ev, {
          entries: v.gone ? list.filter(x => x.id !== e.id) : was ? list.map(x => (x.id === e.id ? next : x)) : [...list, next]
        });
        done();
      }
    });
  }
  // what is missing before a planned event can be raced ('' : nothing)
  function missing(d: Data, ev: Event) {
    const setup = G.byId(d.setups, ev.setupId) as Record<string, unknown> | null,
      strip = setup && G.byId(d.strips, setup.track),
      inIt = listOf(ev.entries).filter(e => e.checkedIn),
      kind = D.kindOf(setup);
    if (!setup) return 'The race setup of this event was deleted. Make a new event from another one.';
    if (!strip) return 'The race setup has no strip. Choose one in Race Setup › Race Setups.';
    if (!inIt.length) return 'Check in at least one car.';
    const need = ['testTune', 'qualifying', 'proxy'].includes(kind) ? 1 : 2;
    if (inIt.length < need) return `${G.PHASE[kind]} needs at least two cars that are checked in.`;
    if (inIt.length > need && kind === 'match') return 'A match race is for two cars: check in two.';
    if (inIt.some(e => !G.byId(d.racers, e.driverId) || !G.byId(d.cars, e.carId)))
      return 'An entry has a racer or a car that was deleted. Edit it or take it out.';
    if (D.tooMany(D.setupOpts(setup), inIt.length))
      return 'A ladder holds 32 cars at most. Add qualifying or a field size to the race setup, or check cars out.';
    return '';
  }
  // a race that was interrupted goes on: Home's card, and the question below
  async function bringBack(kept: Record<string, any>) {
    // any: the snapshot that race.ts saved
    if (liveNow() || !(await timingReady())) return;
    state.race = { setup: kept.race.setup, track: kept.race.track, rows: kept.race.rows, resume: kept } as unknown as typeof state.race;
    state.tab = 'race';
    return root.render();
  }
  // Every start of a new race asks this last (Home, a planned event, the setup guide): there is room for one interrupted race, and the new one would
  // write over it. true: the new race can start; false: it does not (the other one was brought back, or the question was cancelled)
  async function askKept(): Promise<boolean> {
    let kept: Awaited<ReturnType<NonNullable<typeof api.getResume>>> = null;
    try {
      if (api.getResume) kept = await api.getResume();
    } catch {
      // (it may well be there: starting would write over it, so that is for the user to say)
      return !!(await Dialog.confirm(
        'The app could not check if an interrupted race is waiting. If there is one, a new race writes over it and its passes are lost.',
        {
          title: 'Start a new race?',
          ok: 'Start anyway',
          cancel: 'Do not start',
          danger: true
        }
      ));
    }
    if (!kept || !kept.race) return true;
    const what = `${kept.name || 'A race'}${kept.trackName ? ' on ' + kept.trackName : ''}`;
    const answer = await Dialog.choose(`${what} was interrupted. Its finished passes are only kept until another race starts.`, {
      title: 'A race was interrupted',
      choices: [
        { value: 'back', label: 'Bring it back', note: 'Go on where it stopped. The new race can start afterwards.' },
        { value: 'drop', label: 'Delete it and start the new race', note: 'Its passes are lost.' }
      ]
    });
    if (answer === 'back') {
      await bringBack(kept);
      return false;
    }
    if (answer !== 'drop') return false;
    if (
      !(await Dialog.confirm('Delete the race that was interrupted? Its passes are lost.', {
        ok: 'Delete it and start',
        cancel: 'Keep it',
        danger: true
      }))
    )
      return false;
    try {
      await api.clearResume!();
    } catch (x) {
      await Dialog.alert('The race that was interrupted could not be deleted: ' + ((x as Error).message || x));
      return false;
    }
    return !liveNow();
  }
  // hands a planned event to the race window with its own entries, dial-ins and conditions: the session is made here and opened as one that goes on
  async function start(d: Data, ev: Event) {
    if (raceKept()) return Dialog.alert('A race is still open. Finish or leave it first.');
    const why = missing(d, ev);
    if (why) return Dialog.alert(why);
    if (!(await askKept())) return;
    const setup = G.byId(d.setups, ev.setupId) as unknown as Record<string, unknown>,
      track = G.byId(d.strips, setup.track) as unknown as Record<string, unknown>,
      opts = {
        ...D.setupOpts(setup),
        ladder: D.ladderOf(G.byId(d.ladders, setup.ladderTemplate) as unknown as Record<string, unknown> | null)
      },
      profile = D.profileOf(G.byId(d.profiles, setup.ruleProfile) as unknown as Record<string, unknown> | null);
    const inIt = listOf(ev.entries).filter(e => e.checkedIn);
    const entrants = inIt.map(e => {
      const c = G.byId(d.cars, e.carId) as unknown as Record<string, unknown>,
        own = e.ownerId ? G.byId(d.racers, e.ownerId) : null;
      return {
        id: e.id,
        name: G.racerName(d, e.driverId),
        car: G.carNameOf(d, e.carId),
        driverId: e.driverId,
        carId: e.carId,
        classId: e.classId || c.raceClass || '',
        dialUs: ok(e.dialUs) ? e.dialUs : D.dialOf(c),
        indexUs: D.classIndexOf(c, d.classes as unknown as Record<string, unknown>[]),
        ownerId: e.ownerId || '',
        ownerName: own ? own.name : '',
        tyreSetId: (D.mountedSet(c) || { id: '' }).id
      };
    });
    const ses = DragSession.create({
      kind: opts.kind,
      steps: opts.programSteps,
      opts,
      profile,
      strip: D.stripOf(track),
      entrants,
      lanes: D.laneIds(track),
      name: String(ev.name || setup.name || 'Event'),
      eventId: ev.id
    });
    if (ev.conditions) ses.setConditions(ev.conditions);
    state.race = {
      setup,
      track,
      rows: inIt.map(e => ({ entryId: e.id, driverId: e.driverId, carId: e.carId, raceClass: e.classId || '', ownerId: e.ownerId || '' })),
      resume: { race: { drag: { state: ses.state, fresh: true } } }
    } as unknown as typeof state.race;
    state.tab = 'race';
    return render();
  }

  // ---- Race Setup › Events: every event, the one on the strip first, then the planned ones, then what was raced ----
  async function list(box: HTMLElement): Promise<void> {
    G.css();
    const d = await G.read();
    if (box.isConnected === false) return;
    if (state.eventOpen) {
      const id = String(state.eventOpen);
      return open(box, id, {
        back: {
          label: 'All events',
          go: () => {
            state.eventOpen = null;
            tab = '';
            openPair = '';
            list(box);
          }
        }
      });
    }
    const now = liveEvent(),
      all = [...(now ? [now as Event] : []), ...d.events.filter(e => !now || e.id !== now.id)].sort((a, b) =>
        String(b.date || '').localeCompare(String(a.date || ''))
      );
    const group = (title: string, items: Event[], text: string) =>
      items.length || text
        ? `<div class="drp-eye">${title}</div>${
            items.length
              ? `<div class="drp-cards">${items
                  .map(e => {
                    const mine = e.passes || d.passes.filter(p => p.eventId === e.id),
                      f = F.figures(mine),
                      w = e.status === 'done' && [e.ladder, e.koth, e.match].some(Boolean) ? listOf(e.results)[0] : null;
                    return `<button type="button" class="drp-card drp-evcard" data-ev-open="${esc(e.id)}"><div class="drp-eye">${esc(kindName(e))} · ${esc(G.day(e.date, { day: 'numeric', month: 'short' }))}</div><h3>${esc(e.name || kindName(e))}</h3><p>${e.status === 'planned' ? `${G.many(listOf(e.entries).length, 'entry', 'entries')} · ${listOf(e.entries).filter(x => x.checkedIn).length} checked in` : w ? `<b class="gold">${esc(w.driverName || '')}</b> won` : `${G.many(f.passes, 'pass', 'passes')}`}</p><footer>${esc(G.stripName(d, e.stripId))}${f.bestEtUs ? ` · low ET <b class="num purple">${et(f.bestEtUs)}</b>` : ''}</footer></button>`;
                  })
                  .join('')}</div>`
              : `<p class="drp-line">${text}</p>`
          }`
        : '';
    const planned = all.filter(e => e.status === 'planned').reverse(),
      running = all.filter(e => e.status === 'running'),
      done = all.filter(e => e.status !== 'planned' && e.status !== 'running');
    box.innerHTML = `<div class="drp"><div class="drp-bar"><button type="button" class="btn primary" data-ev-new>${icon('plus')} New event</button><span class="drp-line">An evening with its entries. A quick session can start from Home without one; it shows here afterwards.</span></div>${group('On the strip', running, '')}${group('Planned', planned, 'Nothing is planned.')}${group('Raced', done, 'Events show here after they are raced.')}</div>`;
    box.onclick = (e: MouseEvent) => {
      const b = (e.target as Element).closest('button') as HTMLElement | null;
      if (!b) return;
      if (b.dataset.evOpen) {
        state.eventOpen = b.dataset.evOpen;
        tab = '';
        return void list(box);
      }
      if (b.dataset.evNew !== undefined)
        newEvent(d, '', id => {
          state.eventOpen = id;
          tab = 'program';
          list(box);
        });
    };
  }
  const reset = () => {
    tab = '';
    openPair = '';
  };

  const lib = {
    open,
    list,
    newEvent,
    eventOf,
    liveEvent,
    liveNow,
    facts,
    recordsOf,
    missing,
    start,
    askKept,
    bringBack,
    ladderHtml,
    qualifyingHtml,
    resultsHtml,
    pairsList,
    reset
  };
  root.EventPages = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventPages: typeof EventPagesLib;
