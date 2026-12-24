// The building blocks of the drag pages (SlotForge Stage): Home, Database, the event pages, App Settings and the setup guide draw with these, so a lane tile,
// a time slip or a strip looks the same everywhere (Drag/docs/previews). Lane colours are only on tiles and stripes: Left #2f9fc5, Right #76a747. Purple is
// a best, gold a record or No. 1. It also reads the passes, events and names the pages share (read(), kept until something is saved) and has one window to
// edit a small record (editor()). Its CSS is dragpages.css (classes drp-), loaded by itself.
const DragUILib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits,
    ST: typeof DragStripLib = node ? require!('./drag/strip.js') : root.DragStrip,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData,
    F: typeof DragStatsLib = node ? require!('./drag/stats.js') : root.DragStats;
  type Lane = Drag.Lane;
  type Pass = SF.DragPassRow;
  type Run = ReturnType<typeof F.runs>[number];
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const settings = (): SF.Settings & { laneLabels?: string } => (typeof state !== 'undefined' && state.settings) || ({} as SF.Settings);
  const icon = (n: string, size = 16) => (root.Icons && root.Icons.svg ? root.Icons.svg(n, { size, stroke: 1.8 }) : '');

  // ---- words and figures ----
  const laneName = (l: Lane) => (l === 'L' ? 'Left' : 'Right');
  const laneText = (l: Lane) => (settings().laneLabels === '12' ? (l === 'L' ? '1' : '2') : l);
  const tile = (l: Lane, big = false) => `<i class="drp-tile ${l}${big ? ' big' : ''}" aria-label="${laneName(l)} lane">${laneText(l)}</i>`;
  const decimals = () => (Number(settings().etDecimals) === 3 ? 3 : 4);
  const et = (us: number | null | undefined) => U.fmt(us, decimals());
  const rt = (us: number | null | undefined) => U.fmtRt(us, 3);
  // a difference with its sign ("+0.0033", "−0.0028")
  const diff = (us: number | null | undefined, d = decimals()) => (ok(us) ? U.fmtGap(us, d).replace('-', '−') : '–');
  // the difference between two times as they are shown, so 1.0748 against 1.0712 reads +0.0036 whatever was behind the last decimal
  const gap = (a: number, b: number, d = decimals()) => {
    const step = 10 ** (6 - d);
    return diff((Math.round(a / step) - Math.round(b / step)) * step, d);
  };
  const kmh = () => settings().speedUnit === 'kmh';
  const speedUnit = () => (kmh() ? 'km/h' : 'mph');
  const speed = (mmps: number | null | undefined) => (ok(mmps) && mmps > 0 ? U.fmtSpeed(kmh() ? U.realKmh(mmps) : U.realMph(mmps)) : '–');
  const scaleSpeed = (mmps: number | null | undefined, scale: number) =>
    ok(mmps) && mmps > 0 ? String(Math.round((kmh() ? U.realKmh(mmps) : U.realMph(mmps)) * U.scaleOf(scale))) : '–';
  const pct = (v: number | null | undefined, d = 0) => (ok(v) ? `${v.toFixed(d)} %` : '–');
  // a length on the strip: feet with two decimals (inches under a foot), or metres (mm below half a metre), as App Settings › Units says; the other one with alt()
  function feet(mm: number) {
    const a = Math.abs(mm);
    return (a < 304.8 ? `${(mm / 25.4).toFixed(1)} in` : `${(mm / 304.8).toFixed(2)} ft`).replace('-', '−');
  }
  const metres = (mm: number) =>
    Math.abs(mm) < 500 ? `${Math.round(mm)} mm`.replace('-', '−') : `${(mm / 1000).toFixed(2)} m`.replace('-', '−');
  const inFeet = () => settings().distanceUnit === 'ft';
  const len = (mm: number | null | undefined) => (ok(mm) ? (inFeet() ? feet(mm) : metres(mm)) : '–');
  const alt = (mm: number | null | undefined) => (ok(mm) ? (inFeet() ? metres(mm) : feet(mm)) : '–');
  const scaleName = (scale: number) => (scale === 64 ? 'HO · 1/64' : `1/${scale}`);
  const distName = (ft: number) => (ft === 1320 ? '1/4 mile' : ft === 660 ? '1/8 mile' : ft === 1000 ? '1000 ft' : `${ft} ft`);
  const day = (iso: unknown, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => {
    const t = Date.parse(String(iso || ''));
    return Number.isFinite(t) ? new Intl.DateTimeFormat('en-GB', o).format(new Date(t)) : '';
  };
  const time = (iso: unknown) => day(iso, { hour: '2-digit', minute: '2-digit' });
  const many = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
  const PHASE: Record<string, string> = {
    testTune: 'Test & Tune',
    qualifying: 'Qualifying',
    ladder: 'Eliminations',
    bracket: 'Bracket',
    index: 'Index',
    koth: 'King of the Hill',
    match: 'Match race',
    proxy: 'Proxy',
    program: 'Club event'
  };
  const REASON: Record<string, string> = {
    holeshot: 'Holeshot',
    redLight: 'Red light',
    breakout: 'Breakout',
    deslot: 'Deslot',
    noShow: 'No-show',
    noStart: 'Did not start',
    bye: 'Bye run',
    dq: 'Disqualified',
    director: "Director's decision",
    rerun: 'Rerun'
  };
  // where a run was: "Round 2 · pair 3", "Session 1 · pair 4"
  function whereOf(r: { phase: string; round: number | null; session: number | null; pairId: string }, rounds = 0) {
    const n = /^r\d+s(\d+)$/.exec(r.pairId),
      q = /-(\d+)$/.exec(r.pairId);
    const pair = n ? ` · pair ${Number(n[1]) + 1}` : q ? ` · pair ${q[1]}` : '';
    if (r.phase === 'qualifying') return `Qualifying · session ${r.session ?? '–'}${pair}`;
    if (r.round && rounds && r.round === rounds) return `${PHASE[r.phase] || r.phase} · final`;
    if (r.round && ['ladder', 'bracket', 'index'].includes(r.phase)) return `${PHASE[r.phase]} · round ${r.round}${pair}`;
    return `${PHASE[r.phase] || r.phase || 'Pass'}${pair}`;
  }

  // ---- what the pages read: the passes, events, strips, racers, cars and classes, kept until this window saves something ----
  interface Data {
    passes: Pass[];
    events: (SF.DragEventRecord & Record<string, any>)[]; // any: a stored event, read by name with checks
    sessions: SF.Session[];
    strips: SF.Track[];
    racers: SF.Driver[];
    cars: SF.Slotcar[];
    classes: SF.RaceClass[];
    setups: SF.RaceSetup[];
    profiles: SF.RuleProfileRecord[];
    tyresystems: SF.TyreSystem[];
    trackweather: SF.TrackWeather[];
    series: SF.DragSeries[];
    ladders: SF.LadderTemplate[];
  }
  // The lists come without their pictures (a club's photos together can be more than one answer holds); loadPictures brings in the ones that are shown.
  // A list a race is made from is never taken as empty when it could not be read: the page says so. The other lists only add something.
  let kept: { epoch: unknown; data: Promise<Data> } | null = null;
  function read(fresh = false): Promise<Data> {
    const epoch = api.writeEpoch ? api.writeEpoch() : Date.now();
    if (kept && !fresh && kept.epoch === epoch) return kept.data;
    const need = <E extends SF.Entity>(e: E) => api.list(e, { light: true });
    const list = <E extends SF.Entity>(e: E) => need(e).catch(() => [] as SF.Records[E][]);
    const data = Promise.all([
      (api as SF.Api & { dragPasses?: (q: unknown) => Promise<Pass[]> }).dragPasses?.({ all: true }) || Promise.resolve([]),
      need('dragevents'),
      list('sessions'),
      need('tracks'),
      need('drivers'),
      need('slotcars'),
      need('raceclasses'),
      need('racesetups'),
      need('dragprofiles'),
      list('tyresystems'),
      list('trackweather'),
      list('dragseries'),
      list('laddertemplates')
    ]).then(([passes, events, sessions, strips, racers, cars, classes, setups, profiles, tyresystems, trackweather, series, ladders]) => ({
      passes,
      events,
      sessions,
      strips,
      racers,
      cars,
      classes,
      setups,
      profiles,
      tyresystems,
      trackweather,
      series,
      ladders
    }));
    kept = { epoch, data };
    data.catch(() => {
      kept = null;
    });
    return data;
  }

  // ---- the pictures of racers and cars, brought in where a page marked their place (data-pic="entity|id") ----
  const seen = new Map<string, string>(); // (the last ones that were shown: a page that is drawn again shows them at once)
  let revision: { epoch: unknown; of: Promise<unknown> } | null = null;
  async function pictureOf(entity: SF.Entity, id: string): Promise<string> {
    if (typeof api.catalogue !== 'function') return '';
    const ask = async () => {
      const epoch = api.writeEpoch ? api.writeEpoch() : 0;
      if (!revision || revision.epoch !== epoch)
        revision = { epoch, of: api.catalogue!(entity, { limit: 1 }).then((p: { revision: unknown }) => p.revision) };
      const rev = await revision.of,
        load = () => api.cataloguePicture(entity, id, rev);
      return (await (typeof CatalogueThumbnails === 'undefined' ? load() : CatalogueThumbnails.get(JSON.stringify([entity, id, rev]), load))) || '';
    };
    try {
      return await ask();
    } catch {
      revision = null; // (the database changed since: once more with what it is now)
      return ask();
    }
  }
  const picAttr = (entity: 'drivers' | 'slotcars', id: string) => ` data-pic="${entity}|${esc(id)}"`;
  const picSeen = (entity: 'drivers' | 'slotcars', id: string) => seen.get(`${entity}|${id}`) || '';
  function loadPictures(box: ParentNode) {
    if (typeof box.querySelectorAll !== 'function') return;
    const wait: HTMLElement[] = [];
    let busy = 0;
    const put = async (el: HTMLElement) => {
      const key = el.dataset.pic!,
        at = key.indexOf('|'),
        src = await pictureOf(key.slice(0, at) as SF.Entity, key.slice(at + 1)).catch(() => null);
      if (src === null) return;
      seen.delete(key);
      if (src) seen.set(key, src);
      if (seen.size > 40) seen.delete(seen.keys().next().value!);
      if (!el.isConnected) return;
      if (el.tagName === 'IMG') {
        const want = src || el.dataset.picNone;
        if (want && el.getAttribute('src') !== want) (el as HTMLImageElement).src = want;
      } else if (src) {
        const img = document.createElement('img');
        img.alt = '';
        img.src = src;
        el.replaceWith(img);
      }
    };
    const pump = () => {
      while (busy < 4 && wait.length) {
        const el = wait.shift()!;
        if (!el.isConnected) continue;
        busy++;
        put(el).finally(() => {
          busy--;
          pump();
        });
      }
    };
    const marks = [...box.querySelectorAll<HTMLElement>('[data-pic]')];
    if (typeof IntersectionObserver === 'undefined') {
      wait.push(...marks);
      return pump();
    }
    const look = new IntersectionObserver(
      list => {
        for (const x of list)
          if (x.isIntersecting) {
            look.unobserve(x.target);
            wait.push(x.target as HTMLElement);
          }
        pump();
      },
      { rootMargin: '100px' }
    );
    marks.forEach(el => look.observe(el));
  }

  const byId = <T extends { id: string }>(list: T[], id: unknown) => list.find(x => x.id === id) || null;
  const racerName = (d: Data, id: unknown) => {
    const r = byId(d.racers, id);
    return r ? String(r.name || 'Racer') : id ? 'Deleted racer' : 'Guest';
  };
  const carName = (c: SF.Slotcar | null | undefined) =>
    c ? String(c.model || [c.brand, c.manufacturer].filter(Boolean).join(' ') || 'Car') : 'Deleted car';
  const carNameOf = (d: Data, id: unknown) => (id ? carName(byId(d.cars, id)) : '');
  const className = (d: Data, id: unknown) => {
    const c = byId(d.classes, id);
    return c ? String(c.name || 'Class') : id ? 'Deleted class' : 'No class';
  };
  const stripName = (d: Data, id: unknown) => {
    const s = byId(d.strips, id);
    return s ? String(s.name || 'Strip') : 'Deleted strip';
  };
  const stripScale = (d: Data, id: unknown) => {
    const s = byId(d.strips, id);
    return s ? D.stripOf(s as unknown as Record<string, unknown>).scale : 24;
  };
  const short = (name: string) => {
    const w = name.trim().split(/\s+/);
    return w.length > 1 ? `${w[0][0]}. ${w.slice(1).join(' ')}` : name;
  };

  // was this start called a red light? (the rule profile may allow a start just before the green)
  const isRed = (p: { fouls?: unknown }) => Array.isArray(p.fouls) && p.fouls.includes('redLight');

  // ---- small parts ----
  const chip = (text: string, tone = '') => `<span class="drp-chip${tone ? ' ' + tone : ''}">${text}</span>`;
  const badge = (text: string, tone = '') => `<span class="drp-badge${tone ? ' ' + tone : ''}">${esc(text)}</span>`;
  const reasonBadge = (reason: string, rerun = false) =>
    rerun
      ? badge('Rerun · not counted', 'amber')
      : REASON[reason]
        ? badge(REASON[reason], reason === 'holeshot' ? 'purple' : reason === 'bye' ? '' : 'red')
        : '';
  const fig = (label: string, value: string, sub = '', tone = '') =>
    `<div class="drp-fig"><span>${esc(label)}</span><b${tone ? ` class="${tone}"` : ''}>${value}</b><small>${sub}</small></div>`;
  const figs = (list: string[]) => `<div class="drp-figs" style="--n:${list.length}">${list.join('')}</div>`;
  const card = (title: string, body: string, o: { sub?: string; cls?: string; right?: string; foot?: string } = {}) =>
    `<section class="drp-card${o.cls ? ' ' + o.cls : ''}"><header><h3>${esc(title)}</h3>${o.sub ? `<span class="drp-sub">${o.sub}</span>` : ''}${o.right ? `<span class="drp-right">${o.right}</span>` : ''}</header>${body}${o.foot ? `<footer>${o.foot}</footer>` : ''}</section>`;
  const none = (title: string, text: string, button = '') =>
    `<div class="drp-none"><h3>${esc(title)}</h3><p>${esc(text)}</p>${button}</div>`;
  const seg = (key: string, list: [string, string][], value: unknown, label = '') =>
    `<span class="drp-seg" role="group"${label ? ` aria-label="${esc(label)}"` : ''}>${list
      .map(
        ([k, t]) => `<button type="button" data-seg="${esc(key)}" data-val="${esc(k)}" aria-pressed="${String(value) === k}">${t}</button>`
      )
      .join('')}</span>`;
  const select = (key: string, list: [string, string][], value: unknown, label = '') =>
    `<select data-sel="${esc(key)}"${label ? ` aria-label="${esc(label)}"` : ''}>${list.map(([k, t]) => `<option value="${esc(k)}"${String(value) === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const meter = (left: number, tone = '') =>
    `<span class="drp-meter ${tone}"><i style="width:${Math.max(0, Math.min(100, left))}%"></i></span>`;

  // ---- the strip as a drawing: both lanes with their beams, drawn to scale; the staging area and the shutdown at the ends ----
  const ROLE_NAME: Record<string, string> = {
    prestage: 'Prestage',
    stage: 'Stage',
    start: 'Start',
    guard: 'Guard',
    s60: '60 ft',
    s330: '330 ft',
    s660: '1/8 mile',
    s1000: '1000 ft',
    trapIn: 'Speed trap',
    finish: 'Finish'
  };
  function stripSvg(
    strip: Drag.Strip,
    o: { height?: number; labels?: boolean; lit?: Partial<Record<Lane, Drag.Role[]>>; bad?: string[] } = {}
  ) {
    const lanes: Lane[] = strip.beams.R && strip.beams.R.length ? ['L', 'R'] : ['L'];
    const finish = Math.max(...lanes.map(l => ST.posOf(strip, l, 'finish') || 0), 1),
      before = strip.stagingMm || finish * 0.05,
      after = strip.shutdownMm || finish * 0.4,
      W = 1000,
      H = o.height || (o.labels ? 150 : 74),
      top = o.labels ? 34 : 8,
      bottom = o.labels ? H - 36 : H - 8,
      x = (mm: number) => 12 + ((mm + before) / (before + finish + after)) * (W - 24),
      laneH = (bottom - top) / lanes.length;
    let last = -99,
      up = false;
    const beams = strip.beams.L.map(b => {
      const at = x(b.posMm),
        name = b.role === 'finish' ? 'Finish' : ROLE_NAME[b.role] || b.role;
      let words = '';
      if (o.labels && b.role !== 'prestage') {
        up = at - last < 74 ? !up : false;
        last = at;
        words = `<text x="${at.toFixed(1)}" y="${up ? 12 : 26}" class="drp-sl">${esc(b.role === 'stage' ? 'prestage · stage' : name.toLowerCase())}</text><text x="${at.toFixed(1)}" y="${H - (up ? 6 : 20)}" class="drp-sv">${esc(len(b.posMm))}</text>`;
      }
      return `<line x1="${at.toFixed(1)}" x2="${at.toFixed(1)}" y1="${top - 3}" y2="${bottom + 3}" class="drp-beam ${b.role}"/>${words}`;
    }).join('');
    const rails = lanes
      .map((l, i) => {
        const y = top + laneH * (i + 0.5),
          lit = (o.lit && o.lit[l]) || [];
        return `<line x1="12" x2="${W - 12}" y1="${y}" y2="${y}" class="drp-slot ${l}"/><text x="16" y="${y - 6}" class="drp-lane ${l}">${laneText(l)}</text>${lit
          .map(r => {
            const p = ST.posOf(strip, l, r);
            return p === null ? '' : `<circle cx="${x(p).toFixed(1)}" cy="${y}" r="6" class="drp-lit"/>`;
          })
          .join('')}`;
      })
      .join('');
    return `<svg class="drp-strip" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(strip.name)}: ${strip.beams.L.length} beams a lane over ${esc(len(finish))}"><rect x="12" y="${top}" width="${W - 24}" height="${bottom - top}" class="drp-road"/><rect x="12" y="${top}" width="${(x(0) - 12).toFixed(1)}" height="${bottom - top}" class="drp-staging"/><rect x="${x(finish).toFixed(1)}" y="${top}" width="${(W - 12 - x(finish)).toFixed(1)}" height="${bottom - top}" class="drp-shut"/>${rails}${beams}</svg>`;
  }

  // ---- the tree: two columns of bulbs. lit: { L: ['pre','stage','a1','a2','a3','green','red'], R } ----
  function treeSvg(lit: Partial<Record<Lane, string[]>> = {}, h = 200) {
    const bulb = (l: Lane, id: string, cx: number, cy: number, r: number, cls: string) =>
      `<circle cx="${cx}" cy="${cy}" r="${r}" class="drp-bulb ${cls}${(lit[l] || []).includes(id) ? ' on' : ''}"/>`;
    const col = (l: Lane, x: number) =>
      `<rect x="${x - 22}" y="6" width="44" height="4" class="drp-tl ${l}"/>` +
      [
        ['pre', 24],
        ['stage', 42]
      ]
        .map(([id, y]) => bulb(l, String(id), x - 8, Number(y), 5, 'w') + bulb(l, String(id), x + 8, Number(y), 5, 'w'))
        .join('') +
      ['a1', 'a2', 'a3'].map((id, i) => bulb(l, id, x, 68 + i * 30, 12, 'a')).join('') +
      bulb(l, 'green', x, 158, 12, 'g') +
      bulb(l, 'red', x, 188, 12, 'r');
    return `<svg class="drp-tree" viewBox="0 0 110 206" style="height:${h}px" role="img" aria-label="Christmas tree"><rect x="1" y="1" width="108" height="204" rx="10" class="drp-post"/>${col('L', 29)}${col('R', 81)}</svg>`;
  }

  // ---- a time slip from the stored passes of a run ----
  function slip(r: Run, d: Data, o: { head?: string; foot?: string } = {}) {
    const rec = byId(d.strips, r.trackId),
      strip = D.stripOf(rec as unknown as Record<string, unknown> | null),
      one = r.L || r.R;
    if (!one) return '';
    const lanes = (['L', 'R'] as Lane[]).filter(l => r[l]);
    const val = (p: Pass, k: string) => (p.splits && ok(p.splits[k]) ? et(p.splits[k]) : '–');
    const has = (k: string) => lanes.some(l => r[l]!.splits && ok(r[l]!.splits![k]));
    const best = (f: (p: Pass) => number | null | undefined, high = false) => {
      const v = lanes.map(l => f(r[l]!));
      if (v.length < 2 || !v.every(ok) || v[0] === v[1]) return null;
      return lanes[v[0]! < v[1]! !== high ? 0 : 1];
    };
    const row = (label: string, f: (p: Pass) => string, win: Lane | null = null, cls = '') =>
      `<tr${cls ? ` class="${cls}"` : ''}><th>${label}</th>${lanes.map(l => `<td${win === l ? ' class="purple"' : ''}>${f(r[l]!)}</td>`).join('')}</tr>`;
    const ft = strip.timedFt;
    const rows = [
      row(
        'R/T',
        p => (isRed(p) ? `<span class="red">${rt(p.rtUs).replace('-', '−')}</span>` : rt(p.rtUs).replace('-', '−')),
        best(p => (ok(p.rtUs) && p.rtUs >= 0 ? p.rtUs : null))
      ),
      has('s60')
        ? row(
            '60 ft',
            p => val(p, 's60'),
            best(p => p.splits && p.splits.s60)
          )
        : '',
      has('s330')
        ? row(
            '330 ft',
            p => val(p, 's330'),
            best(p => p.splits && p.splits.s330)
          )
        : '',
      has('s660') && ft > 660
        ? row(
            '1/8 mile',
            p => val(p, 's660'),
            best(p => p.splits && p.splits.s660)
          )
        : '',
      has('s1000') && ft > 1000
        ? row(
            '1000 ft',
            p => val(p, 's1000'),
            best(p => p.splits && p.splits.s1000)
          )
        : '',
      row(
        `ET · ${distName(ft)}`,
        p => `<b>${et(p.etUs)}</b>`,
        best(p => p.etUs)
      ),
      row(
        speedUnit(),
        p => speed(p.speedMmps),
        best(p => p.speedMmps, true)
      ),
      row(`scale ${speedUnit()}`, p => scaleSpeed(p.speedMmps, strip.scale), null, 'dim'),
      lanes.some(l => ok(r[l]!.dialUs)) ? row('Dial-in', p => et(p.dialUs)) : '',
      lanes.some(l => ok(r[l]!.dialUs))
        ? row('On dial', p =>
            ok(p.dialUs) && ok(p.etUs)
              ? p.etUs < p.dialUs
                ? `<span class="red">${diff(p.etUs - p.dialUs)}</span>`
                : diff(p.etUs - p.dialUs)
              : '–'
          )
        : '',
      row('Package', p => (ok(p.rtUs) && ok(p.etUs) ? et(p.rtUs + p.etUs) : '–'), null, 'dim')
    ].join('');
    const foul = lanes.some(l => (r[l]!.fouls || []).length)
      ? `<tr><th>Foul</th>${lanes.map(l => `<td class="red">${esc((r[l]!.fouls || []).map(f => REASON[f] || f).join(', ')) || ''}</td>`).join('')}</tr>`
      : '';
    const win = r.rerun
      ? '<tr class="win"><th>Result</th><td colspan="2" class="amber">Run again · not counted</td></tr>'
      : r.winner
        ? `<tr class="win"><th>Win</th>${lanes.map(l => `<td>${r.winner === l ? `<i class="drp-win"></i> ${ok(r.movUs) && lanes.length > 1 ? et(r.movUs) : 'win'}` : ''}</td>`).join('')}</tr>`
        : '';
    const c =
      (one as Pass & { conditions?: { trackC?: unknown; airC?: unknown; humidity?: unknown; prep?: unknown } | null }).conditions || {};
    const cond = [
      ok(c.trackC) ? `track ${c.trackC} °C` : '',
      ok(c.airC) ? `air ${c.airC} °C` : '',
      ok(c.humidity) ? `${c.humidity} %` : '',
      c.prep ? esc(c.prep) : ''
    ].filter(Boolean);
    const words = [
      r.rerun ? '' : r.reason === 'holeshot' ? 'Holeshot win: the slower ET with the better light' : REASON[r.reason] || '',
      r.director ? 'verdict by the race director' : '',
      cond.join(' · ')
    ].filter(Boolean);
    return `<div class="drp-slip${lanes.length < 2 ? ' one' : ''}"><header><span>${o.head ?? esc(whereOf(r))}</span><span>${esc(day(r.date, { day: 'numeric', month: 'short' }))} ${esc(time(r.date))}</span></header><table><thead><tr><th></th>${lanes.map(l => `<th class="${l}">${laneName(l)}</th>`).join('')}</tr></thead><tbody>${row('Racer', p => `<b class="who">${esc(short(racerName(d, p.driverId)))}</b>`)}${row('Car', p => `<span class="who">${esc(carNameOf(d, p.carId))}</span>`, null, 'dim')}${rows}${foul}${win}</tbody></table>${words.length ? `<p>${words.join(' · ')}</p>` : ''}${o.foot || ''}</div>`;
  }
  // a slip on its own page (print or PDF): plain black on white
  async function printSlip(html: string, name: string) {
    const css = `body{font:13px Consolas,monospace;margin:24px;color:#000}table{border-collapse:collapse;width:320px}th,td{padding:3px 6px;text-align:right}th:first-child{text-align:left;font-weight:400}header{display:flex;justify-content:space-between;width:320px;margin-bottom:8px}thead th{border-bottom:1px solid #000}.win td,.win th{border-top:1px solid #000;font-weight:700}p{width:320px}.drp-slips{display:flex;flex-wrap:wrap;gap:28px}.drp-slip{break-inside:avoid}h1{font:700 20px sans-serif}.drp-tile{font-style:normal;font-weight:700;margin-right:4px}.full table{width:100%}`;
    return api.exportPdf!(
      `<!doctype html><html><head><meta charset="utf-8"><title>${esc(name)}</title><style>${css}</style></head><body>${html}</body></html>`,
      `${name.replace(/[^\w\- ]+/g, '')}.pdf`
    );
  }

  // ---- charts, as plain drawings with the figures in the text beside them ----
  const axis = (v: number) => v.toFixed(3);
  function barsSvg(bars: { from: number; n: number; red: boolean }[], avgUs: number | null) {
    const W = 560,
      H = 210,
      l = 34,
      b = 30,
      top = 14,
      max = Math.max(4, ...bars.map(x => x.n)),
      w = (W - l - 8) / bars.length,
      y = (n: number) => top + (H - b - top) * (1 - n / max),
      from = bars[0].from,
      step = bars[1].from - bars[0].from,
      x = (us: number) => l + ((us - from) / step) * w;
    const grid = [0, 0.5, 1]
      .map(k => Math.round(max * k))
      .map(
        n => `<line x1="${l}" x2="${W - 8}" y1="${y(n)}" y2="${y(n)}" class="g"/><text x="${l - 6}" y="${y(n) + 4}" class="e">${n}</text>`
      )
      .join('');
    const cols = bars
      .map((q, i) =>
        q.n
          ? `<rect x="${(l + i * w + 1).toFixed(1)}" y="${y(q.n).toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${(H - b - y(q.n)).toFixed(1)}" rx="2" class="${q.red ? 'red' : 'blue'}"><title>${rt(q.from).replace('-', '−')} to ${rt(q.from + step).replace('-', '−')}: ${q.n}</title></rect>`
          : ''
      )
      .join('');
    const ticks = [0, 40000, 80000, 120000].map(u => `<text x="${x(u).toFixed(1)}" y="${H - 12}" class="m">${rt(u)}</text>`).join('');
    return `<svg class="drp-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Reaction times">${grid}${cols}<line x1="${x(0)}" x2="${x(0)}" y1="${top}" y2="${H - b}" class="z"/>${ok(avgUs) ? `<line x1="${x(avgUs).toFixed(1)}" x2="${x(avgUs).toFixed(1)}" y1="${top}" y2="${H - b}" class="avg"/>` : ''}${ticks}</svg>`;
  }
  // points of ETs over time or temperature; ranges (min-max) with a dot, a step line (dial-in) or a trend line
  function plotSvg(o: {
    points?: { x: number; y: number; tone?: string; title?: string }[];
    ranges?: { x: number; min: number; max: number; y: number; title?: string }[];
    steps?: { x: number; y: number }[];
    line?: [number, number, number, number] | null;
    xs: { x: number; text: string }[];
    label: string;
  }) {
    const W = 560,
      H = 210,
      l = 52,
      b = 30,
      top = 12;
    const ys = [...(o.points || []).map(p => p.y), ...(o.ranges || []).flatMap(r => [r.min, r.max]), ...(o.steps || []).map(p => p.y)],
      xsAll = [...(o.points || []).map(p => p.x), ...(o.ranges || []).map(r => r.x), ...(o.steps || []).map(p => p.x)];
    if (!ys.length) return '';
    let lo = Math.min(...ys),
      hi = Math.max(...ys);
    const pad = Math.max(2000, (hi - lo) * 0.12);
    lo -= pad;
    hi += pad;
    let x0 = Math.min(...xsAll),
      x1 = Math.max(...xsAll);
    if (x0 === x1) {
      x0 -= 1;
      x1 += 1;
    }
    const m = (x1 - x0) * 0.04;
    const x = (v: number) => l + ((v - x0 + m) / (x1 - x0 + 2 * m)) * (W - l - 10),
      y = (v: number) => top + (H - b - top) * (1 - (v - lo) / (hi - lo));
    const grid = [0.1, 0.5, 0.9]
      .map(k => lo + (hi - lo) * k)
      .map(
        v =>
          `<line x1="${l}" x2="${W - 10}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="g"/><text x="${l - 6}" y="${(y(v) + 4).toFixed(1)}" class="e">${axis(v / 1e6)}</text>`
      )
      .join('');
    const step = (o.steps || []).length
      ? `<path class="step" d="${o.steps!.map((p, i) => (i ? `H${x(p.x).toFixed(1)}V${y(p.y).toFixed(1)}` : `M${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`)).join('')}H${W - 10}"/>`
      : '';
    return `<svg class="drp-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label)}">${grid}${(o.ranges || [])
      .map(
        r =>
          `<line x1="${x(r.x).toFixed(1)}" x2="${x(r.x).toFixed(1)}" y1="${y(r.min).toFixed(1)}" y2="${y(r.max).toFixed(1)}" class="range"><title>${esc(r.title || '')}</title></line><circle cx="${x(r.x).toFixed(1)}" cy="${y(r.y).toFixed(1)}" r="4" class="blue"/>`
      )
      .join(
        ''
      )}${step}${o.line ? `<line x1="${x(o.line[0]).toFixed(1)}" y1="${y(o.line[1]).toFixed(1)}" x2="${x(o.line[2]).toFixed(1)}" y2="${y(o.line[3]).toFixed(1)}" class="z"/>` : ''}${(
      o.points || []
    )
      .map(
        p =>
          `<circle cx="${x(p.x).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="3.4" class="${p.tone || 'blue'}"><title>${esc(p.title || '')}</title></circle>`
      )
      .join('')}${o.xs.map(t => `<text x="${x(t.x).toFixed(1)}" y="${H - 10}" class="m">${esc(t.text)}</text>`).join('')}</svg>`;
  }

  // ---- one window to edit a small record ----
  interface Field {
    key: string;
    label: string;
    hint?: string;
    type: 'text' | 'area' | 'num' | 'seg' | 'switch' | 'select' | 'date' | 'rows' | 'html' | 'color' | 'checks' | 'image';
    options?: [string, string][];
    unit?: string;
    min?: number;
    max?: number;
    step?: number;
    placeholder?: string;
    when?: (v: Record<string, any>) => boolean; // any: the values of the editor by key
    group?: string;
    /** rows: a small table of its own fields */
    cols?: { key: string; label: string; type: 'text' | 'num'; step?: number; placeholder?: string; width?: string }[];
    html?: (v: Record<string, any>) => string; // any: as above
  }
  interface EditorOptions {
    eye: string;
    title: string;
    icon?: string;
    tone?: string;
    lead?: (v: Record<string, any>) => string; // any: as above
    fields: Field[];
    value: Record<string, any>; // any: as above
    ok?: string;
    wide?: boolean;
    /** a rail on the left with the groups of the fields: [group, icon, what it says now] */
    rail?: [string, string, (v: Record<string, any>) => string][]; // any: as above
    /** '' when it can be saved, else what is wrong */
    check?: (v: Record<string, any>) => string; // any: as above
    save?: (v: Record<string, any>) => unknown; // any: as above
    click?: (b: HTMLElement, v: Record<string, any>, redraw: () => void) => boolean | void; // any: as above
    onClose?: () => void;
  }
  const numOf = (t: unknown) => {
    const s = String(t ?? '')
        .trim()
        .replace(',', '.'),
      n = Number(s);
    return s !== '' && Number.isFinite(n) ? n : null;
  };
  // a weight as it was typed: 92, '92', '92,5 g', '92 grams'
  const gramsOf = (t: unknown) =>
    numOf(
      String(t ?? '')
        .trim()
        .replace(/\s*(g|gr|grams?)\.?$/i, '')
    );
  function control(f: Field, v: Record<string, any>) {
    // any: as above
    const x = v[f.key],
      name = `aria-label="${esc(f.label)}"`;
    if (f.type === 'seg') return seg(f.key, f.options || [], x ?? '', f.label);
    if (f.type === 'select') return select(f.key, f.options || [], x ?? '', f.label);
    if (f.type === 'switch')
      return `<button type="button" class="drp-switch" role="switch" aria-checked="${!!x}" data-switch="${esc(f.key)}" ${name}><i></i></button>`;
    if (f.type === 'num')
      return `<span class="drp-step"><button type="button" data-step="${esc(f.key)}" data-by="-1" aria-label="Less">−</button><input inputmode="decimal" data-in="${esc(f.key)}" value="${esc(x ?? '')}" placeholder="${esc(f.placeholder || '')}" ${name}><button type="button" data-step="${esc(f.key)}" data-by="1" aria-label="More">+</button></span>${f.unit ? `<span class="drp-unit">${esc(f.unit)}</span>` : ''}`;
    if (f.type === 'area')
      return `<textarea data-in="${esc(f.key)}" rows="3" maxlength="2000" placeholder="${esc(f.placeholder || '')}" ${name}>${esc(x ?? '')}</textarea>`;
    if (f.type === 'checks')
      return `<span class="drp-checks">${(f.options || []).map(([k, t]) => `<button type="button" class="drp-chip${(x || []).includes(k) ? ' on' : ''}" aria-pressed="${(x || []).includes(k)}" data-check="${esc(f.key)}" data-val="${esc(k)}">${esc(t)}</button>`).join('')}</span>`;
    if (f.type === 'image')
      return `${x ? `<img class="drp-pic" src="${esc(x)}" alt="">` : ''}<label class="btn">${x ? 'Another picture' : 'Choose a picture'}<input type="file" accept="image/*" hidden data-pic="${esc(f.key)}"></label>${x ? `<button type="button" class="btn" data-nopic="${esc(f.key)}">Remove</button>` : ''}`;
    if (f.type === 'html') return f.html ? f.html(v) : '';
    if (f.type === 'rows')
      return `<div class="drp-rows"><table><thead><tr>${f.cols!.map(c => `<th>${esc(c.label)}</th>`).join('')}<th></th></tr></thead><tbody>${(
        x || []
      )
        .map(
          (r: Record<string, unknown>, i: number) =>
            `<tr>${f.cols!.map(c => `<td><input data-row="${esc(f.key)}" data-i="${i}" data-col="${esc(c.key)}" value="${esc(r[c.key] ?? '')}" placeholder="${esc(c.placeholder || '')}" aria-label="${esc(c.label)}"${c.width ? ` style="width:${c.width}"` : ''}></td>`).join('')}<td><button type="button" class="btn" data-rowdel="${esc(f.key)}" data-i="${i}" aria-label="Remove this row">✕</button></td></tr>`
        )
        .join('')}</tbody></table><button type="button" class="btn" data-rowadd="${esc(f.key)}">Add a row</button></div>`;
    return `<input type="${f.type === 'date' ? 'date' : f.type === 'color' ? 'color' : 'text'}" data-in="${esc(f.key)}" value="${esc(x ?? '')}" maxlength="200" placeholder="${esc(f.placeholder || '')}" ${name}>`;
  }
  function editor(o: EditorOptions) {
    css();
    const d = document.createElement('dialog');
    d.className = `appdlg drp-dlg${o.wide ? ' wide' : ''}`;
    d.setAttribute('aria-label', o.title);
    const v: Record<string, any> = JSON.parse(JSON.stringify(o.value)); // any: as above
    let dirty = false,
      busy = false;
    const field = (k: string) => o.fields.find(f => f.key === k)!;
    const draw = (error = '') => {
      const at = document.activeElement as HTMLElement | null,
        key = at && d.contains(at) ? at.dataset.in || at.dataset.seg || at.dataset.step || at.dataset.switch : null,
        scroll = d.querySelector('.drp-dbody')?.scrollTop || 0;
      let group = '';
      d.innerHTML = `<header class="drp-dhead"${o.tone ? ` style="--tone:${o.tone}"` : ''}><span class="drp-dic">${icon(o.icon || 'cog', 22)}</span><div><div class="drp-eye">${esc(o.eye)}</div><h3>${esc(o.title)}</h3></div><button type="button" class="btn" data-dclose aria-label="Close">✕</button></header><div class="drp-dmid">${o.rail ? `<nav class="drp-drail" aria-label="Parts">${o.rail.map(([g, i, say]) => `<button type="button" data-togroup="${esc(g)}">${icon(i, 17)}<span><b>${esc(g)}</b><small>${esc(say(v))}</small></span></button>`).join('')}</nav>` : ''}<div class="drp-dbody">${o.lead ? `<div class="drp-lead">${o.lead(v)}</div>` : ''}${o.fields
        .map(f => {
          const head =
              f.group && f.group !== group ? `<div class="drp-group" data-group="${esc(f.group)}">${esc((group = f.group))}</div>` : '',
            off = f.when && !f.when(v);
          if (off) return head;
          if (f.type === 'html' && !f.label) return head + control(f, v);
          return `${head}<div class="drp-row${['area', 'rows', 'checks'].includes(f.type) ? ' tall' : ''}"><div><b>${esc(f.label)}</b>${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div><div class="drp-ctl">${control(f, v)}</div></div>`;
        })
        .join(
          ''
        )}</div></div><footer class="drp-dfoot"><p class="error" role="alert">${esc(error)}</p><button type="button" class="btn" data-dclose>${o.save ? 'Cancel' : 'Close'}</button>${o.save ? `<button type="button" class="btn primary" data-dsave>${esc(o.ok || 'Save')}</button>` : ''}</footer>`;
      d.querySelector('.drp-dbody')!.scrollTop = scroll;
      if (key) (d.querySelector(`[data-in="${key}"],[data-step="${key}"],[data-switch="${key}"]`) as HTMLElement | null)?.focus();
    };
    const close = async (force = false) => {
      if (
        !force &&
        dirty &&
        o.save &&
        !(await Dialog.confirm('Discard your changes?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true }))
      )
        return;
      d.close();
      d.remove();
      if (o.onClose) o.onClose();
    };
    const set = (k: string, x: unknown, redraw = true) => {
      v[k] = x;
      dirty = true;
      if (redraw) draw();
    };
    d.addEventListener('cancel', ev => {
      ev.preventDefault();
      close();
    });
    d.onclick = async (ev: MouseEvent) => {
      const b = (ev.target as Element).closest('button') as HTMLButtonElement | null;
      if (!b || !d.contains(b)) return;
      const k = b.dataset;
      if (k.dclose !== undefined) return close();
      if (k.togroup) return d.querySelector(`[data-group="${k.togroup}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      if (k.seg) return set(k.seg, k.val);
      if (k.switch) return set(k.switch, !v[k.switch]);
      if (k.check) {
        const now: string[] = v[k.check] || [];
        return set(k.check, now.includes(k.val!) ? now.filter(x => x !== k.val) : [...now, k.val]);
      }
      if (k.nopic) return set(k.nopic, '');
      if (k.step) {
        const f = field(k.step),
          s = f.step || 1,
          n = (numOf(v[k.step]) ?? numOf(f.placeholder) ?? f.min ?? 0) + Number(k.by) * s;
        return set(k.step, Number(Math.max(f.min ?? -Infinity, Math.min(f.max ?? Infinity, n)).toFixed(4)));
      }
      if (k.rowadd) return set(k.rowadd, [...(v[k.rowadd] || []), {}]);
      if (k.rowdel)
        return set(
          k.rowdel,
          v[k.rowdel].filter((_x: unknown, i: number) => i !== Number(k.i))
        );
      if (k.dsave !== undefined) {
        if (busy) return;
        for (const f of o.fields)
          if (f.type === 'num' && String(v[f.key] ?? '').trim() !== '') {
            const n = numOf(v[f.key]);
            if (n === null || n < (f.min ?? -Infinity) || n > (f.max ?? Infinity))
              return draw(`${f.label}: ${n === null ? 'type a number' : `from ${f.min ?? '…'} to ${f.max ?? '…'}`}.`);
            v[f.key] = n;
          }
        const bad = o.check ? o.check(v) : '';
        if (bad) return draw(bad);
        busy = true;
        try {
          await o.save!(v);
        } catch (x) {
          busy = false;
          return draw('It could not be saved: ' + ((x as Error).message || x));
        }
        return close(true);
      }
      if (o.click && o.click(b, v, () => draw())) dirty = true;
    };
    d.oninput = (ev: Event) => {
      const t = ev.target as HTMLInputElement;
      if (t.dataset.in) set(t.dataset.in, t.value, false);
      if (t.dataset.row) {
        const rows = v[t.dataset.row];
        rows[Number(t.dataset.i)][t.dataset.col!] = t.value;
        dirty = true;
      }
    };
    d.onchange = async (ev: Event) => {
      const t = ev.target as HTMLSelectElement;
      if (t.dataset.pic) {
        const file = (ev.target as HTMLInputElement).files?.[0];
        if (!file) return;
        try {
          return set(t.dataset.pic, await resizeImage(file, 1000));
        } catch {
          return draw('That picture could not be read.');
        }
      }
      if (t.dataset.sel) set(t.dataset.sel, t.value);
      else if (t.dataset.in && (o.lead || o.rail)) draw(); // (the words above follow what was typed)
    };
    document.body.appendChild(d);
    draw();
    d.showModal();
    (d.querySelector('.drp-dbody input,.drp-dbody textarea') as HTMLElement | null)?.focus({ preventScroll: true });
    return { close: () => close(true), draw: () => draw(), values: v };
  }

  function css() {
    if (
      typeof document === 'undefined' ||
      !document.head ||
      typeof document.querySelector !== 'function' ||
      document.querySelector('link[href="dragpages.css"]')
    )
      return;
    const l = document.createElement('link');
    if (!l) return;
    l.rel = 'stylesheet';
    l.href = 'dragpages.css';
    document.head.appendChild(l);
  }
  css();

  const lib = {
    laneName,
    laneText,
    tile,
    decimals,
    et,
    rt,
    diff,
    gap,
    speed,
    scaleSpeed,
    speedUnit,
    pct,
    feet,
    metres,
    len,
    alt,
    scaleName,
    distName,
    day,
    time,
    many,
    PHASE,
    REASON,
    ROLE_NAME,
    whereOf,
    read,
    picAttr,
    picSeen,
    loadPictures,
    isRed,
    byId,
    racerName,
    carName,
    carNameOf,
    className,
    stripName,
    stripScale,
    short,
    chip,
    badge,
    reasonBadge,
    fig,
    figs,
    card,
    none,
    seg,
    select,
    meter,
    stripSvg,
    treeSvg,
    slip,
    printSlip,
    barsSvg,
    plotSvg,
    editor,
    numOf,
    gramsOf,
    icon,
    css,
    esc
  };
  root.DragUI = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragUI: typeof DragUILib;
