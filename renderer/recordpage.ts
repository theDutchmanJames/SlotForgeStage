// Database › Record Book (SlotForge Stage, Drag/docs/previews/database.html): the records of every strip and class with their backup, and the archive of
// every pair that ran, by month and event. A row opens its time slip; an event opens as a whole (eventpages.ts). The record next to the slip shows its
// history. The figures come from the saved passes (drag/stats.ts); the backup percentage is the one of the event's rule profile.
const RecordPageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    F: typeof DragStatsLib = node ? require!('./drag/stats.js') : root.DragStats,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData;
  const { esc, tile, et, icon } = G;
  type Data = Awaited<ReturnType<typeof G.read>>;
  type Run = ReturnType<typeof F.runs>[number];
  type Book = ReturnType<typeof F.recordBook>[number];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const START = { q: '', strip: '', cls: '', kind: 'all', run: '', record: '', event: '', more: 0 };
  let v = { ...START };
  const reset = () => {
    v = { ...START };
  };
  const PAGE = 60;

  // the records per strip and class, each with the backup percentage of the rule profile its newest event ran under
  function books(d: Data): (Book & { pct: number })[] {
    const by = new Map<string, SF.DragPassRow[]>();
    for (const p of d.passes) {
      const k = `${p.trackId || ''}|${p.classId || ''}`;
      by.set(k, [...(by.get(k) || []), p]);
    }
    return [...by.values()].flatMap(list => {
      const newest = list.reduce((m, p) => (String(p.date || '') > String(m.date || '') ? p : m)),
        ev = d.events.find(e => e.id === newest.eventId),
        rec = ev && (ev.profile || G.byId(d.profiles, ev.profileId)), // (the rules of that day, also when the profile was changed or deleted since)
        pct = D.profileOf(rec as unknown as Record<string, unknown> | null).backupPct;
      return F.recordBook(list, pct).map(b => ({ ...b, pct }));
    });
  }
  const eventName = (d: Data, id: unknown) => {
    const e = d.events.find(x => x.id === id);
    return e ? String(e.name || 'Event') : 'Passes';
  };
  const where = (p: SF.DragPassRow) =>
    G.whereOf({ phase: String(p.phase || ''), round: p.round ?? null, session: p.session ?? null, pairId: String(p.pairId || '') });

  function recordCard(d: Data, b: Book & { pct: number }) {
    const now = b.et.now,
      wait = b.et.pending,
      sp = b.speed.now,
      key = b.key,
      steps = b.et.steps.filter(s => s.backup),
      was = steps.length > 1 ? steps[steps.length - 2].value : null,
      who = (p: SF.DragPassRow) => `${tile(F.laneOf(p))} ${esc(G.racerName(d, p.driverId))} · ${esc(G.carNameOf(d, p.carId))}`;
    const show = now || wait;
    if (!show) return '';
    const dev = now && now.backup ? ((now.backup.etUs! - now.value) / now.value) * 100 : null;
    return `<section class="drp-card drp-rec${now ? '' : ' waits'}${v.record === key ? ' on' : ''}"><div class="drp-eye">${esc(G.stripName(d, b.trackId))} · ${esc(G.className(d, b.classId))}</div><div class="drp-recfig"><b class="num ${now ? 'gold' : ''}">${et(show.value)}</b><span>${esc(G.distName(D.stripOf(G.byId(d.strips, b.trackId) as unknown as Record<string, unknown> | null).timedFt))}</span>${sp ? `<b class="num sp">${G.speed(sp.value)}</b><span>${G.speedUnit()}</span>` : ''}</div><p>${who(show.pass)}</p><p class="drp-line">${esc(G.day(show.pass.date))}${was ? ` · was <b>${et(was)}</b>` : ''}${b.et.beaten ? ` · beaten ${b.et.beaten}×` : ''}</p>${
      now
        ? `<p class="drp-line"><span class="green">✓ Backed up</span> · <b>${et(now.backup!.etUs)}</b> (${dev !== null ? `+${dev.toFixed(2)} %` : ''})</p>`
        : ''
    }${wait ? `<p class="drp-line amber">${now ? `<b>${et(wait.value)}</b> had no backup` : 'Waiting for a backup'}: a second pass of ${et(wait.needs)} or quicker in the same event${ok(wait.nearest) ? ` (nearest ${et(wait.nearest)})` : ''}.</p>` : ''}<footer><button type="button" class="btn small" data-rec="${esc(key)}" aria-pressed="${v.record === key}">History</button></footer></section>`;
  }
  function historyHtml(d: Data, b: Book & { pct: number }) {
    const list = (kind: 'et' | 'speed') => {
      const steps = b[kind].steps.slice().reverse(),
        held = b[kind].steps.filter(s => s.backup);
      const text = (x: number) => (kind === 'et' ? et(x) : G.speed(x));
      return `<ol class="drp-hist">${steps
        .map(s => {
          const next = held[held.indexOf(s) + 1],
            end = next ? Date.parse(String(next.pass.date)) : Date.now(),
            days = Math.max(0, Math.round((end - Date.parse(String(s.pass.date))) / 86400000));
          return `<li class="${s.backup ? (next ? '' : 'now') : 'no'}"><b class="num">${text(s.value)}</b><span>${esc(G.racerName(d, s.pass.driverId))}<small>${esc(G.day(s.pass.date))} · ${esc(where(s.pass))}</small></span><em>${s.backup ? (ok(s.by) ? `−${text(s.by).replace('−', '')}`.replace(/^−(?=.*)/, kind === 'et' ? '−' : '+') : 'first') : 'no backup'}<small>${s.backup ? (next ? `stood ${G.many(days, 'day')}` : 'the record') : ''}</small></em></li>`;
        })
        .join('')}</ol>`;
    };
    return `${G.card('ET record history', b.et.steps.length ? list('et') : '<p class="drp-line">No clean pass yet.</p>', { sub: `${esc(G.stripName(d, b.trackId))} · ${esc(G.className(d, b.classId))}`, foot: `A record needs a second pass of the same car within ${b.pct} % in the same event.` })}${G.card('Speed record history', b.speed.steps.length ? list('speed') : '<p class="drp-line">No speed was measured.</p>', { sub: G.speedUnit() })}`;
  }

  // ---- the archive ----
  const KIND_OF = (phase: string) => (['ladder', 'index', 'koth', 'match'].includes(phase) ? 'elim' : phase);
  const KINDS: [string, string][] = [
    ['all', 'All'],
    ['elim', 'Eliminations'],
    ['qualifying', 'Qualifying'],
    ['bracket', 'Bracket'],
    ['testTune', 'Test & Tune'],
    ['proxy', 'Proxy']
  ];
  function match(d: Data, r: Run) {
    if (v.strip && r.trackId !== v.strip) return false;
    if (v.cls && ![r.L, r.R].some(p => p && p.classId === v.cls)) return false;
    if (!v.q) return true;
    const t = [r.L, r.R]
      .flatMap(p =>
        p ? [G.racerName(d, p.driverId), G.carNameOf(d, p.carId), (G.byId(d.cars, p.carId) as { number?: string } | null)?.number] : []
      )
      .concat(eventName(d, r.eventId));
    return t.join(' ').toLowerCase().includes(v.q.toLowerCase());
  }
  function rowHtml(d: Data, r: Run) {
    const key = r.sessionId + r.runId,
      rounds = Number(d.events.find(e => e.id === r.eventId)?.ladder?.rounds) || 0;
    const side = (l: Drag.Lane) => {
      const p = r[l];
      if (!p) return `<span class="drp-side ${l}"><span class="drp-sub">${l === 'R' ? 'Single pass' : 'Empty lane'}</span></span>`;
      const won = !r.rerun && r.winner === l && r.L && r.R;
      return `<span class="drp-side ${l}${won ? ' won' : ''}">${tile(l)}<b>${esc(G.short(G.racerName(d, p.driverId)))}</b>${won ? '<i class="drp-win"></i>' : ''}<span class="num">${et(p.etUs)}</span></span>`;
    };
    return `<button type="button" class="drp-pairrow${v.run === key ? ' on' : ''}${r.rerun ? ' rerun' : ''}" data-run="${esc(key)}"><span class="w">${esc(G.whereOf(r, rounds))}<small>${esc(G.time(r.date))}</small></span>${side('L')}${side('R')}<span class="b">${r.rerun ? G.badge('Rerun · not counted', 'amber') : r.reason ? G.reasonBadge(r.reason) : ''}${!r.rerun && ok(r.movUs) && r.L && r.R ? `<small class="num">MOV ${et(r.movUs)}</small>` : ''}</span></button>`;
  }
  function archiveHtml(d: Data, runs: Run[]) {
    if (!runs.length)
      return G.none(
        'Nothing matches',
        'Try another strip, class or word.',
        '<button type="button" class="btn" data-clear>Show everything</button>'
      );
    const limit = PAGE * (1 + v.more),
      shown = runs.slice(0, limit);
    let month = '',
      ev = '~',
      out = '';
    for (const r of shown) {
      const m = G.day(r.date, { month: 'long', year: 'numeric' });
      if (m !== month) {
        out += `<h3 class="drp-month">${esc(m)}</h3>`;
        month = m;
        ev = '~';
      }
      const id = r.eventId || r.sessionId;
      if (id !== ev) {
        ev = id;
        const e = d.events.find(x => x.id === r.eventId),
          w = e && [e.ladder, e.koth, e.match].some(Boolean) && e.status === 'done' && Array.isArray(e.results) ? e.results[0] : null;
        out += `<div class="drp-evrow"><time><b>${esc(G.day(r.date, { day: 'numeric' }))}</b><small>${esc(G.day(r.date, { month: 'short' }))}</small></time><div><b>${esc(e ? eventName(d, r.eventId) : 'Passes without an event')}</b><small>${esc(G.stripName(d, r.trackId))}${e ? ` · ${esc(G.PHASE[String(e.kind)] || '')}` : ''}${w ? ` · won by <span class="gold">${esc(w.driverName || '')}</span>` : ''}</small></div>${e ? `<button type="button" class="btn small" data-event="${esc(e.id)}">Open the event</button>` : ''}</div>`;
      }
      out += rowHtml(d, r);
    }
    return (
      out + (runs.length > limit ? `<button type="button" class="btn" data-more>Show more (${runs.length - limit} left)</button>` : '')
    );
  }

  // ---- what leaves the app: every pass as a row (a spreadsheet opens it) ----
  function csv(d: Data, runs: Run[]) {
    const cell = (x: unknown) => {
      const t = String(x ?? '');
      const safe = /^[=+\-@\t\r]/.test(t) && !/^-?\d+(\.\d+)?$/.test(t) ? "'" + t : t;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const s = (us: unknown, n = 4) => (ok(us) ? (us / 1e6).toFixed(n) : '');
    const head = [
      'Date',
      'Event',
      'Strip',
      'Run',
      'Lane',
      'Racer',
      'Car',
      'Class',
      'Dial-in (s)',
      'R/T (s)',
      '60 ft (s)',
      '330 ft (s)',
      '1/8 mile (s)',
      '1000 ft (s)',
      'ET (s)',
      `Speed (${G.speedUnit()})`,
      'Result',
      'Reason',
      'Fouls',
      'Margin (s)',
      'Counted'
    ];
    const rows = runs.flatMap(r =>
      (['L', 'R'] as const).flatMap(l => {
        const p = r[l];
        if (!p) return [];
        const q = p.splits || {};
        return [
          [
            p.date,
            eventName(d, r.eventId),
            G.stripName(d, r.trackId),
            G.whereOf(r),
            G.laneText(l),
            G.racerName(d, p.driverId),
            G.carNameOf(d, p.carId),
            G.className(d, p.classId),
            s(p.dialUs),
            s(p.rtUs, 3),
            s(q.s60),
            s(q.s330),
            s(q.s660),
            s(q.s1000),
            s(p.etUs),
            ok(p.speedMmps) ? G.speed(p.speedMmps) : '',
            p.result,
            p.reason || '',
            (p.fouls || []).join(' '),
            s(r.movUs),
            r.rerun ? 'no' : 'yes'
          ]
        ];
      })
    );
    return '﻿' + [head, ...rows].map(x => x.map(cell).join(',')).join('\r\n');
  }

  async function render(box: HTMLElement): Promise<void> {
    G.css();
    if (state.focusSession) {
      const id = state.focusSession;
      state.focusSession = null;
      const d = await G.read();
      const s = d.sessions.find(x => x.id === id) as (SF.Session & { eventId?: string }) | undefined;
      const eid = (s && s.eventId) || d.passes.find(p => p.sessionId === id)?.eventId || '';
      if (eid && d.events.some(e => e.id === eid)) {
        v.event = eid;
        EventPages.reset();
      }
    }
    if (v.event)
      return EventPages.open(box, v.event, {
        back: {
          label: 'Record Book',
          go: () => {
            v.event = '';
            EventPages.reset();
            render(box);
          }
        }
      });
    const d = await G.read();
    if (box.isConnected === false) return;
    if (!d.passes.length) {
      box.innerHTML = `<div class="drp">${G.none('No passes yet', 'Every pass goes in the Record Book by itself with its time slip. Start a session on Home; the virtual strip makes passes without hardware.', '<button type="button" class="btn primary" data-home>Go to Home</button>')}</div>`;
      box.onclick = (e: MouseEvent) => {
        if ((e.target as Element).closest('[data-home]')) {
          state.tab = 'home';
          render2();
        }
      };
      return;
    }
    const all = F.runs(d.passes).reverse(),
      base = all.filter(r => match(d, r)),
      runs = base.filter(r => v.kind === 'all' || KIND_OF(r.phase) === v.kind),
      bs = books(d).filter(b => (!v.strip || b.trackId === v.strip) && (!v.cls || b.classId === v.cls)),
      open = runs.find(r => r.sessionId + r.runId === v.run) || runs[0] || null,
      book =
        bs.find(b => b.key === v.record) ||
        (open && bs.find(b => b.key === `${open.trackId}|${(open.L || open.R)!.classId || ''}`)) ||
        bs[0];
    const used = (list: { id: string; name?: unknown }[], has: (id: string) => boolean): [string, string][] =>
      list.filter(x => has(x.id)).map(x => [x.id, String(x.name || '')]);
    const strips = used(d.strips, id => d.passes.some(p => p.trackId === id)),
      classes = used(d.classes, id => d.passes.some(p => p.classId === id));
    box.innerHTML = `<div class="drp"><p class="drp-line"><b>${G.many(d.passes.length, 'pass', 'passes')}</b> · <b>${G.many(d.events.filter(e => e.status !== 'planned').length, 'event', 'events')}</b> · <b>${G.many(bs.filter(b => b.et.now).length, 'ET record', 'ET records')}</b> held</p><div class="drp-cards">${bs
      .slice(0, 6)
      .map(b => recordCard(d, b))
      .join(
        ''
      )}</div><div class="drp-bar"><input type="search" data-q value="${esc(v.q)}" placeholder="Find a racer, a car, a number or an event" aria-label="Find in the Record Book">${G.select('strip', [['', 'Every strip'], ...strips], v.strip, 'Strip')}${G.select('cls', [['', 'Every class'], ...classes], v.cls, 'Class')}<span class="sp"></span>${KINDS.map(
      ([k, t]) => {
        const n = k === 'all' ? base.length : base.filter(r => KIND_OF(r.phase) === k).length;
        return n || k === 'all'
          ? `<button type="button" class="drp-chip${v.kind === k ? ' on' : ''}" aria-pressed="${v.kind === k}" data-kind="${k}">${t} <small>${n}</small></button>`
          : '';
      }
    ).join(
      ''
    )}<button type="button" class="btn" data-csv>${icon('down')} Passes as CSV</button></div><div class="drp-cols wide"><div class="drp-archive">${archiveHtml(d, runs)}</div><aside class="drp drp-sticky">${open ? `${G.card('Time slip', G.slip(open, d), { sub: esc(eventName(d, open.eventId)), right: `<button type="button" class="btn small" data-print>Print</button>`, foot: recordFlag(open) })}` : ''}${book ? historyHtml(d, book) : ''}</aside></div></div>`;
    const again = () => render(box);
    box.onchange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.sel === 'strip') v.strip = t.value;
      else if (t.dataset.sel === 'cls') v.cls = t.value;
      else if (t.dataset.q !== undefined) v.q = t.value.trim();
      else return;
      v.more = 0;
      again();
    };
    box.onclick = async (e: MouseEvent) => {
      const b = (e.target as Element).closest('button') as HTMLElement | null;
      if (!b) return;
      const k = b.dataset;
      if (k.run) v.run = k.run;
      else if (k.rec !== undefined) v.record = v.record === k.rec ? '' : k.rec;
      else if (k.kind) {
        v.kind = k.kind;
        v.more = 0;
      } else if (k.more !== undefined) v.more++;
      else if (k.clear !== undefined) reset();
      else if (k.event) {
        v.event = k.event;
        EventPages.reset();
      } else if (k.print !== undefined && open)
        return void (await G.printSlip(
          G.slip(open, d, { head: `${esc(eventName(d, open.eventId))} · ${esc(G.whereOf(open))}` }),
          'Time slip'
        ));
      else if (k.flag && open) {
        for (const p of [open.L, open.R])
          if (p && p.id === k.flag)
            await api.update('laps', p.id, { noTrackRecord: !(p as { noTrackRecord?: boolean }).noTrackRecord } as Partial<SF.Lap>);
      } else if (k.csv !== undefined) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv(d, runs)], { type: 'text/csv' }));
        a.download = 'SlotForge Stage passes.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        return;
      } else return;
      again();
    };
  }
  // a pass with a wrong time (a hand through a beam) can be taken out of the records; it stays in the archive
  function recordFlag(r: Run) {
    return (['L', 'R'] as const)
      .map(l => r[l])
      .filter((p): p is SF.DragPassRow => !!p && F.clean(p))
      .map(p => {
        const off = !!(p as { noTrackRecord?: boolean }).noTrackRecord;
        return `<button type="button" class="btn small" data-flag="${esc(p.id)}" title="A pass with a wrong time holds no record; it stays in the archive">${off ? 'Let' : 'Take'} ${G.laneName(F.laneOf(p)).toLowerCase()} lane ${off ? 'hold a record again' : 'out of the records'}</button>`;
      })
      .join(' ');
  }
  const render2 = () => root.render();

  const lib = { render, reset, books, csv, openEvent: (id: string) => ((v.event = id), EventPages.reset()) };
  root.RecordPage = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RecordPage: typeof RecordPageLib;
