// What the race window shows and sends next to its controls (docs/previews/race-control.html §1): the race screen as a monitor (Hide, S, M, L, full
// screen) beside the time slip, the result screens after a pair, a round and the event, and the live race for the second screen and the phones. It
// also takes what a phone sends: the commands of a Race Director (server.ts checked the login) and a racer's own dial-in, which only counts while
// the event lets racers send them and the pair is not called yet. race.ts owns the race; this file never changes it except through o.act and o.dial.
const DragScreenLib = (function (root: any) {
  // any: the page's window or Node's globalThis; the modules it uses are read from it by name
  const node = typeof module !== 'undefined';
  const F: typeof DragFrameLib = node ? require!('./dragframe.js') : root.DragFrame;
  const SL: typeof DragSlipUiLib = node ? require!('./dragslipui.js') : root.DragSlipUi;
  const R: typeof DragResultLib = node ? require!('./dragresult.js') : root.DragResult;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const { esc, fmt, fmtRt } = SL;
  type Session = ReturnType<typeof DragSessionLib.create>;

  // ---- the book of a session: every accepted run, and the judged one that waits for the race director ----
  function bookOf(
    ses: Session,
    ctx: {
      cars: Record<string, unknown>[];
      classes: Record<string, unknown>[];
      labels: Record<Drag.Lane, string>;
      club: string;
      recordUs: number | null;
      speedUnit?: SF.DragSpeedUnit;
    }
  ): SF.DragBook {
    const st = ses.state;
    const byId = (list: Record<string, unknown>[], id: unknown): any => list.find(x => x && x.id === id) || {}; // any: a database record, read with a fallback
    const seeds: Record<string, number> = {};
    if (st.ladder)
      st.ladder.pairs
        .filter((p: any) => p.round === 1) // any: a ladder pair (plain JSON of DragEvents)
        .forEach((p: any) => [p.a, p.b].forEach((s: any) => s && (seeds[s.entryId] = s.seed))); // any: as above
    return SL.book({
      name: st.name || 'Drag race',
      kind: st.kind,
      club: ctx.club,
      profile: ses.profile,
      labels: ctx.labels,
      strip: ses.strip,
      rounds: st.ladder ? st.ladder.rounds : 0,
      bestOf: Number(st.opts.bestOf) || 0,
      recordUs: ctx.recordUs,
      speedUnit: ctx.speedUnit,
      handicapOf: (step: string) => ses.profileFor(step).handicap,
      entry: (id: string) => {
        const e = ses.entry(id);
        return {
          name: e ? e.name || '' : '',
          car: e ? e.car || '' : '',
          num: e ? String(byId(ctx.cars, e.carId).number ?? '') : '',
          cls: e ? String(byId(ctx.classes, e.classId).name || '') : '',
          seed: seeds[id] ?? null
        };
      },
      passes: st.passes as unknown as Record<string, unknown>[]
    });
  }

  // ---- the time slip beside the monitor ----
  function slipCard(b: SF.DragBook, s: SF.DragSlip | null) {
    const head = (sub: string) => `<header class="drs-h"><b>Time slip</b><small>${esc(sub)}</small></header>`;
    if (!s) return head('') + '<p class="drs-none">The slip of the last run comes here.</p>';
    const last = (n: string) => {
      const p = n.split(' ');
      return p.length > 1 ? p.slice(1).join(' ') : n;
    };
    const xs = LANES.map(l => s.lanes[l]);
    const timed = (x: SF.DragSlipLane | undefined): x is SF.DragSlipLane => !!x && ok(x.rt) && ok(x.et);
    const both = timed(xs[0]) && timed(xs[1]);
    const m = both ? { L: R.moments(b, xs[0]!), R: R.moments(b, xs[1]!) } : null;
    // (who is in front at a beam, the reaction included: underlined in the colour of the lane)
    const lead = (role: string): Drag.Lane | '' => {
      const a = m && m.L.find(p => p.role === role),
        c = m && m.R.find(p => p.role === role);
      return a && c && a.t !== c.t ? (a.t < c.t ? 'L' : 'R') : '';
    };
    const row = (label: string, f: (x: SF.DragSlipLane) => string, role = '', best: (x: SF.DragSlipLane) => boolean = () => false) => {
      const ld = role ? lead(role) : '';
      return `<tr><td>${esc(label)}</td>${LANES.map((l, i) => `<td class="${ld === l ? 'drs-lead' : ''} ${xs[i] && best(xs[i]!) ? 'drs-best' : ''} drs-${l}">${xs[i] ? f(xs[i]!) : ''}</td>`).join('')}</tr>`;
    };
    const lab = (t: string) => (t.endsWith('\u2032') ? t.replace('\u2032', ' ft') : t + ' ET');
    const st = SL.story(b, s);
    const rows = [
      s.handicap !== 'none' ? row(s.handicap === 'index' ? 'Index' : 'Dial-in', x => fmt(b, x.dialUs)) : '',
      row('Reaction', x => `<span class="${x.fouls.includes('redLight') ? 'drs-neg' : ''}">${fmtRt(b, x.rt)}</span>`, 'stage'),
      ...SL.roles(b).map(q => row(lab(q.label), x => fmt(b, x.splits[q.role]), q.role)),
      row(
        'ET · ' + SL.nameOfFt(b.strip.timedFt),
        x => fmt(b, x.et),
        '',
        x => x.low || x.record
      ),
      row('Speed', x => (ok(x.mmps) ? `${SL.speed(b, x.mmps)} <small>${SL.unit(b)}</small>` : '–')),
      row('Package', x => fmt(b, x.package)),
      `<tr class="drs-tot"><td>Result</td>${LANES.map((l, i) => {
        const x = xs[i];
        if (!x) return '<td></td>';
        const t = x.win
          ? `<span class="drs-win">WIN</span>${st.k === 'Margin of victory' && ok(s.movUs) ? ' +' + fmt(b, s.movUs) : ''}`
          : x.fouls.length
            ? esc((SL.WHY[x.fouls[0]] || x.fouls[0]).toLowerCase())
            : s.rerun
              ? 'rerun'
              : s.winner
                ? 'runner-up'
                : 'single';
        return `<td class="drs-${l}">${t}</td>`;
      }).join('')}</tr>`
    ].join('');
    const lowL = xs.find(x => x && (x.low || x.record));
    const chips = [
      s.pending ? 'Waits for Accept' : '',
      s.reason === 'holeshot' ? 'Holeshot' : '',
      ...xs.flatMap(x => (x ? x.fouls.map(f => `${SL.WHY[f] || f} · ${x.label}`) : [])),
      lowL ? `${lowL.record ? 'Strip record' : 'Low ET of the round'} · ${lowL.label}` : '',
      s.bye ? 'Bye run' : ''
    ].filter(Boolean);
    return `${head([s.title, b.tree === 'pro' ? 'Pro tree' : 'Full tree'].join(' · '))}<table class="drs-t"><thead><tr><th></th>${LANES.map((l, i) => `<th class="drs-${l}">${xs[i] ? `<i class="drs-lt">${esc(xs[i]!.label)}</i>${esc(last(xs[i]!.name))}` : ''}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table><footer class="drs-f">${chips.map(c => `<span class="drs-chip">${esc(c)}</span>`).join('')}<span class="drs-acts"><button type="button" class="btn" data-drr="print">${SL.icon('printer')}Print slip</button><button type="button" class="btn" data-drr="slip">${SL.icon('image')}Save as picture</button></span></footer>`;
  }

  // ---- what a phone may ask ----
  const FOULS = ['redLight', 'breakout', 'deslot', 'noShow', 'dq'];
  const SAVING = 'The results are being saved. Try again in a moment.';
  // the answer to a command of the Race Director page: '' = it can be done now, else why not
  function refuse(
    c: any, // any: a command from another device; the server checked its shape, this checks that it still fits the race
    s: {
      raceId: string;
      frame: SF.DragFrame;
      judged: boolean;
      /** the results are being saved: nothing changes now */
      saving?: boolean;
      manual: boolean;
      canUndo: boolean;
      canSwap?: boolean;
      entry: (id: string) => boolean;
    }
  ): string {
    if (!c || typeof c !== 'object') return 'Not a command.';
    if (c.raceId && c.raceId !== s.raceId) return 'That was for another race.';
    if (s.saving && !['resume', 'abort'].includes(c.op)) return SAVING;
    const f = s.frame,
      st = f.state,
      // (a run that is held for review has no result yet, but it can be accepted, run again or stopped)
      held = st === 'review' && !s.judged,
      idle = ['idle', 'between', 'aborted'].includes(st);
    // (what the phone saw: a tap that was meant for the run before does nothing to this one)
    if (['arm', 'abort', 'accept', 'rerun', 'foul', 'bye', 'repair'].includes(c.op) && (c.run || '') !== f.runId)
      return 'The race has moved on since that button was pressed.';
    const lane = c.lane as Drag.Lane | undefined;
    // (the stop button, a lane that calls or a repair pause: first Continue)
    const hold = f.call && ['stop', 'lanecall', 'repair'].includes(f.call.kind) ? f.call : null;
    if (c.op === 'resume') return hold ? '' : 'Nothing is on hold.';
    if (hold && ['call', 'arm', 'next', 'swap', 'rainskip'].includes(c.op)) return `${hold.title}. Press Continue first.`;
    if (['foul', 'bye', 'repair'].includes(c.op) && (!lane || !f.lane[lane] || !f.lane[lane]!.entryId))
      return 'There is no racer in that lane.';
    switch (c.op) {
      case 'call':
        if (idle && f.call && f.call.kind === 'rain') return `Rain delay. ${f.call.text}.`;
        return f.event.done ? 'The event is over.' : idle ? '' : 'A pair is on the strip.';
      case 'rainskip':
        return f.call && f.call.kind === 'rain' ? '' : 'There is no rain delay now.';
      case 'swap':
        return !idle ? 'The pair is called: abort first, then swap the lanes.' : s.canSwap ? '' : 'There is no pair to swap.';
      case 'arm':
        return s.manual ? 'The slip is typed in on the race computer.' : st === 'staged' ? '' : 'The cars are not staged.';
      case 'abort':
        return ['called', 'prestage', 'staged', 'tree', 'running', 'red', 'review'].includes(st) && !s.judged ? '' : 'Nothing is running.';
      case 'accept':
      case 'rerun':
        return s.judged || held ? '' : 'There is no result yet.';
      case 'next':
        return idle ? '' : 'A pair is on the strip.';
      case 'foul':
        if (idle || f.event.done) return 'Call the pair first.';
        return FOULS.includes(c.foul) || (c.foul === '' && s.judged) ? '' : 'That foul is not known.';
      case 'bye':
        return idle ? 'Call the pair first.' : s.judged || ['tree', 'running'].includes(st) ? 'A bye is given before the run.' : '';
      case 'repair':
        return f.repair && f.repair.includes(lane!) ? '' : 'There is no repair pause for that racer now.';
      case 'undo':
        return !idle ? 'Finish the run first.' : s.canUndo ? '' : 'There is nothing to undo.';
      case 'dial':
        if (!s.entry(c.entryId)) return 'That racer is not in this event.';
        if (LANES.some(l => f.lane[l] && f.lane[l]!.entryId === c.entryId) && !idle) return 'The pair is called: the dial-in is locked.';
        return c.us === null || (Number.isInteger(c.us) && c.us >= 50000 && c.us <= 60000000) ? '' : 'That dial-in is not a time.';
    }
    return 'Not a command.';
  }
  // a racer's own dial-in: only while the event takes them and the pair is not called
  function refuseDial(c: any, s: { raceId: string; frame: SF.DragFrame; saving?: boolean }): string {
    // any: a dial-in from a phone without a login; everything in it is checked here again
    if (!c || c.raceId !== s.raceId) return 'That was for another race.';
    if (s.saving) return SAVING;
    if (!s.frame.dials.open) return 'This event does not take dial-ins from phones.';
    const r = s.frame.dials.rows.find(x => x.id === c.entryId);
    if (!r) return 'That racer is not in this event.';
    if (r.locked) return 'The pair is called: the dial-in is locked.';
    return Number.isInteger(c.us) && c.us >= 50000 && c.us <= 60000000 ? '' : 'That dial-in is not a time.';
  }

  const SIZES = ['hide', 's', 'm', 'l'];

  function create(o: {
    el: HTMLElement;
    big: HTMLElement;
    ses: Session;
    raceId: string;
    L: any; // any: the race window's own state (race.ts live)
    frame: () => SF.DragFrame;
    setup: Record<string, any>; // any: the race setup record
    layouts: SF.Layout[];
    imageSets: SF.ImageSet[];
    teams: SF.Team[];
    cars: Record<string, unknown>[];
    drivers: Record<string, unknown>[];
    classes: Record<string, unknown>[];
    labels: Record<Drag.Lane, string>;
    act: (a: string, lane?: Drag.Lane, extra?: string) => void;
    dial: (entryId: string, us: number | null, from: string) => void;
    changed: () => void;
  }) {
    const { ses, L } = o;
    const settings = () => root.state?.settings || (typeof state !== 'undefined' ? state.settings : {}) || {};
    let nodes: any = null, // any: LiveCanvas's drawn widgets
      drawn = '',
      size = SIZES.includes(settings().dragMonitor) ? String(settings().dragMonitor) : 'm',
      book: SF.DragBook | null = null,
      bookKey = '',
      bookVer = 0,
      recordUs: number | null = null,
      recordName = '',
      statKey = '';
    const show = { view: '', runId: '', auto: true }; // the result screen that is up ('' = the race screen)
    const acks: [string, boolean, string][] = [];
    const sender = LiveShare.sender();
    const club = String(settings().appName || settings().clubName || '');
    const find = (id: unknown) => o.layouts.find(x => x.id === id) || null;
    const made: Record<string, SF.Layout> = {};
    const own = (id: string) => (made[id] = made[id] || (DragLayouts.make(id) as unknown as SF.Layout));
    const stepNow = () => {
      const s = ses.snapshot(0);
      const p = s.plan || s.current || s.upcoming[0];
      return p ? p.step : null;
    };
    const layoutMain = () => find(o.setup.layout) || own(DragLayouts.forStep(stepNow()));
    const layoutSecond = () => find(o.setup.layout2) || layoutMain();
    const lookOf = (lay: SF.Layout) => DragResult.lookOf(settings().resultsLook, (lay as { widgetTheme?: unknown }).widgetTheme);

    // the pictures of the racers, the cars, their makes and the teams, once
    const pics: NonNullable<SF.DragSharedInput['pics']> = {};
    for (const e of ses.state.entrants) {
      const d = (o.drivers.find(x => x.id === e.driverId) || {}) as Record<string, unknown>,
        c = (o.cars.find(x => x.id === e.carId) || {}) as Record<string, unknown>,
        t = o.teams.find(x => !!d.team && x.id === d.team);
      const p = (...v: unknown[]) => String(v.find(x => typeof x === 'string' && x) || '');
      pics[e.id] = {
        avatar: p(d.avatar, d.picture, d.photo),
        car: p(c.picture, c.photo),
        make: root.CarMakers ? root.CarMakers.logoOf(c.manufacturer) : '',
        team: p(t && t.picture)
      };
    }
    const extra = () => ({
      pics,
      imageSets: o.imageSets,
      teams: o.teams,
      clubLogo: settings().clubLogo || '',
      distUnit: settings().distUnit === 'ft' ? 'ft' : 'm'
    });

    function makeBook(frame: SF.DragFrame): SF.DragBook {
      const st = ses.state;
      // (a stopped run is no slip: nothing of it waits for Accept, unless the director gave it a winner)
      const stopped = frame.state === 'aborted' && !!frame.verdict && frame.verdict.reason === 'rerun';
      const cur = frame.verdict && !stopped ? SL.fromFrame(frame) : null;
      const key = JSON.stringify([
        st.passes.length,
        st.passes.length ? st.passes[st.passes.length - 1].runId : '',
        recordUs,
        frame.speedUnit || '',
        st.name,
        cur ? [cur.runId, cur.lanes, cur.winner, cur.reason] : 0
      ]);
      if (book && key === bookKey) return book;
      bookKey = key;
      bookVer++;
      const b = bookOf(ses, { cars: o.cars, classes: o.classes, labels: o.labels, club, recordUs, speedUnit: frame.speedUnit });
      if (cur && !b.slips.some(s => s.runId === cur.runId)) {
        cur.pending = true;
        for (const l of LANES) {
          const x = cur.lanes[l],
            car = x && ses.entry(x.id);
          if (x && car) x.num = String((o.cars.find(c => c.id === car.carId) || {}).number ?? '');
          if (x && b.recordUs !== null && ok(x.et) && !x.fouls.length && x.et < b.recordUs) x.record = true;
        }
        b.slips.unshift(cur);
      }
      return (book = b);
    }
    // the points of the event and the series, once it is saved: worked out from the database, so they are the ones Race Setup › Series shows
    let points: Record<string, SF.DragResultPoints> | null = null,
      pointsOf = '';
    async function lookPoints() {
      if (!L.savedId || pointsOf === L.savedId || !root.DragSystems || !root.DragUI) return;
      pointsOf = L.savedId;
      try {
        points = root.DragSystems.afterEvent(await root.DragUI.read(), ses.state.eventId);
        if (points && L.alive) o.changed();
      } catch (x) {
        console.error(x); // (the results are saved; the screens leave the points out)
      }
    }
    const rowsOf = (frame: SF.DragFrame, b: SF.DragBook): SF.DragResultRow[] => {
      const rows = R.rowsOf(frame, b, ses.standings() as unknown as Parameters<typeof R.rowsOf>[2]);
      return points ? rows.map(r => (points![r.id] ? { ...r, pts: points![r.id] } : r)) : rows;
    };
    const input = (frame: SF.DragFrame, tv = false): SF.DragResultInput => {
      const b = makeBook(frame);
      return {
        frame,
        book: b,
        rows: rowsOf(frame, b),
        view: show.view,
        runId: show.runId,
        look: lookOf(layoutMain()),
        tv,
        over: over(),
        canUndo: !L.saved && ses.canUndo(),
        saved: L.savedId ? 'Saved to ' + b.name : ''
      };
    };
    const over = () => !!(L.saved || ses.state.done);

    // the strip record before this event (the passes that are in the database), looked up beside the race
    async function lookRecord() {
      try {
        const laps = ((await api.list('laps' as SF.Entity)) || []) as unknown as Record<string, any>[]; // any: the passes as saved
        const mine = laps.filter(
          p =>
            p &&
            p.kind === 'pass' &&
            p.trackId === ses.strip.id &&
            p.eventId !== ses.state.eventId &&
            !p.noTrackRecord &&
            // (a pass that was run again or has a foul is no record: as in the Record Book)
            !p.rerun &&
            p.result !== 'rerun' &&
            !p.invalid
        );
        const recs = DragRecords.records(
          mine.map(p => ({
            id: p.id,
            carId: p.carId || '',
            driverId: p.driverId || '',
            classId: '',
            stripId: p.trackId,
            eventId: p.eventId || '',
            et: ok(p.etUs) ? p.etUs : null,
            speedMmps: ok(p.speedMmps) ? p.speedMmps : null,
            rt: ok(p.rtUs) ? p.rtUs : null,
            s60: null,
            fouls: Array.isArray(p.fouls) ? p.fouls : []
          })) as Parameters<typeof DragRecords.records>[0],
          ses.profile.backupPct
        );
        const r = Object.values(recs)[0];
        if (!r || !r.et || !L.alive) return;
        recordUs = r.et.value;
        recordName = String((o.drivers.find(d => d.id === r.et!.driverId) || {}).name || '');
        o.changed();
      } catch {
        /* no record then: the screens leave it out */
      }
    }

    // ---- the monitor ----
    const SEG = [
      ['hide', 'Hide'],
      ['s', 'S'],
      ['m', 'M'],
      ['l', 'L']
    ];
    const setHtml = (el: Element | null, html: string) => {
      if (!el || (el as any)._h === html) return; // any: the last HTML drawn, kept on the element
      (el as any)._h = html; // any: as above
      el.innerHTML = html;
    };
    const page = typeof document !== 'undefined' && !!o.el.addEventListener && typeof LiveCanvas !== 'undefined'; // (without a page there is only the sending)
    if (page)
      o.el.innerHTML = `<div class="drs-row"><section class="drs-mon" aria-label="Race screen"><header class="drs-h"><b>Race screen</b><small data-drs="name"></small><span class="drs-on"><i></i>On screen</span><span class="drs-back" data-drs="back"></span><span class="drs-seg" role="group" aria-label="Size of the monitor">${SEG.map(([k, t]) => `<button type="button" data-drs-size="${k}">${t}</button>`).join('')}</span><button type="button" class="btn drs-full" data-drs-full title="Full screen" aria-label="Full screen">${SL.icon('full')}</button></header><div class="drs-b" data-drs="body"></div></section><section class="drs-slip" data-drs="slip" aria-label="Time slip"></section></div>`;
    const q = (k: string, el: HTMLElement = o.el) => el.querySelector(`[data-drs="${k}"]`) as HTMLElement | null;
    function dropCanvas() {
      if (nodes && typeof LiveCanvas !== 'undefined') LiveCanvas.dispose(nodes);
      nodes = null;
      drawn = '';
    }
    let full: HTMLElement | null = null;
    function closeFull() {
      if (full) full.remove();
      full = null;
      if (page) document.body.classList?.remove('drs-full');
    }
    function setFull(on: boolean) {
      if (on === !!full) return;
      dropCanvas();
      if (on) {
        full = document.createElement('div');
        full.className = 'drs-fullview';
        full.innerHTML = `<button type="button" class="btn drs-close" data-drs-full>Close <kbd>Esc</kbd></button><div class="drs-b" data-drs="body"></div>`;
        full.addEventListener('click', click);
        document.body.appendChild(full);
        document.body.classList?.add('drs-full');
      } else closeFull();
      paint();
    }
    // which screen is up goes with the race, also when nothing is drawn here (the race window behind another tab still feeds the second screen)
    function follow(f: SF.DragFrame) {
      // (a pair on the strip: the race screen again, and the result screens start over)
      if (!['idle', 'between', 'done', 'result', 'review', 'red', 'aborted'].includes(f.state) && show.view) set('', '', true);
      if (over() && f.state === 'done' && !show.view) set('over', '', true);
      if (!over() && ['over', 'wall'].includes(show.view)) set('', '', true);
    }
    // the race screen or the result screen, in the monitor or over the whole window
    function paint() {
      if (!page) return;
      const f = o.frame();
      follow(f);
      const isOver = over() && f.state === 'done';
      const lay = layoutMain();
      o.el.hidden = isOver;
      o.big.hidden = !isOver;
      const row = o.el.firstElementChild as HTMLElement;
      row.className = 'drs-row drs-sz-' + size;
      o.el.querySelectorAll('[data-drs-size]').forEach((b: Element) => {
        b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.drsSize === size));
      });
      setHtml(q('name'), esc(show.view ? 'Result screen' : `${lay.name || 'Race screen'} · main screen`));
      setHtml(
        q('back'),
        show.view && !isOver
          ? '<button type="button" class="btn" data-drr-view="">Race screen</button>'
          : book && book.slips.length && !show.view && ['between', 'idle', 'aborted'].includes(f.state)
            ? '<button type="button" class="btn" data-drr-view="result">Last result</button>'
            : ''
      );
      const b = makeBook(f);
      setHtml(q('slip'), slipCard(b, b.slips.find(s => s.runId === show.runId) || b.slips[0] || null));
      const box = full ? q('body', full) : isOver ? o.big : size === 'hide' ? null : q('body');
      if (!box) {
        dropCanvas();
        return;
      }
      if (show.view) {
        dropCanvas();
        setHtml(box, `<div class="drs-res">${R.html(input(f))}</div>`);
        return;
      }
      const key = lay.id + (full ? 'F' : '') + JSON.stringify(lay).length;
      if (!nodes || drawn !== key || !box.querySelector('.canvas')) {
        dropCanvas();
        (box as any)._h = ''; // any: this box is drawn by LiveCanvas now
        box.innerHTML = '<div class="canvas live"></div>';
        const cv = box.firstElementChild as HTMLElement | null;
        if (!cv || !cv.style) return; // (a page without real elements: the tests)
        nodes = LiveCanvas.build(cv, lay, 2, { maxH: 0 });
        drawn = key;
      }
      LiveCanvas.paint(
        nodes,
        F.shared(f, { nowUs: f.at, layout: lay, ...extra() }),
        typeof PerfUI !== 'undefined' ? PerfUI.widgetTimer() : null
      );
    }
    function set(view: string, runId = show.runId, auto = false) {
      show.view = view;
      show.runId = runId;
      show.auto = auto;
    }

    // ---- the live race: the second screen and the phones ----
    function publish(force = false) {
      lookPoints();
      if (!api.livePush || !api.liveStatic) return;
      const f = o.frame(),
        main = layoutMain(),
        lay = layoutSecond();
      follow(f);
      const k = JSON.stringify([lay.id, lay.name, JSON.stringify(lay).length, over()]);
      if (force || k !== statKey) {
        statKey = k;
        sender.reset();
        api.liveStatic({
          drag: true,
          raceId: o.raceId,
          title: ses.state.name,
          layout: lay,
          mainName: main.name || '',
          look: lookOf(lay),
          lanes: 2,
          rules: ses.profile.name,
          ...extra()
        });
      }
      const b = makeBook(f);
      if (root.PluginDisplayClient) root.PluginDisplayClient.demandLayout(lay, F.shared(f, { nowUs: f.at, layout: lay })); // (the second screen draws a plugin's widgets from here)
      const msg = sender.pack(
        {
          raceId: o.raceId,
          phase: L.phase,
          frame: f,
          book: b,
          bookVer,
          rows: over() ? rowsOf(f, b) : [],
          show: { ...show },
          over: over(),
          canUndo: !L.saved && ses.canUndo(),
          notice: String(L.msg || ''),
          acks: acks.slice(-12),
          pluginViews: root.PluginDisplayClient ? root.PluginDisplayClient.raceViews('race') : {}
        },
        performance.now()
      );
      if (!msg) return;
      try {
        api.livePush(msg);
      } catch (x) {
        console.error(x); // (a second screen never stops the race)
      }
    }
    const answer = (cid: unknown, why: string) => {
      if (typeof cid === 'string' && cid) {
        if (acks.some(a => a[0] === cid)) return;
        acks.push([cid, !why, why]);
        if (acks.length > 40) acks.splice(0, acks.length - 40);
      }
    };
    const seen = new Set<string>();
    function command(c: any) {
      // any: a command from another window or a phone; refuse() reads every field with a check
      if (!L.alive || !c || (c.type !== 'drag' && c.type !== 'dial')) return;
      if (typeof c.cid === 'string') {
        if (seen.has(c.cid)) return; // (sent twice by a bad line: done once)
        seen.add(c.cid);
        if (seen.size > 400) seen.delete(seen.values().next().value!);
      }
      const frame = o.frame();
      const why =
        c.type === 'dial'
          ? refuseDial(c, { raceId: o.raceId, frame, saving: !!L.saving })
          : refuse(c, {
              raceId: o.raceId,
              frame,
              judged: !!ses.judge(),
              saving: !!L.saving,
              manual: !!(L.source && L.source.caps.manual),
              canUndo: !L.saved && ses.canUndo(),
              canSwap: !L.saved && ses.state.lanes.length === 2 && !!(frame.lane.L?.entryId || frame.lane.R?.entryId),
              entry: (id: string) => !!ses.entry(id)
            });
      if (!why) {
        if (c.type === 'dial') o.dial(c.entryId, c.us, 'phone');
        else if (c.op === 'dial') o.dial(c.entryId, c.us, 'Race Director page');
        else if (c.op === 'foul') {
          if (ses.judge()) {
            ses.setChange({ fouls: { [c.lane as Drag.Lane]: (c.foul || null) as Drag.LaneFoul | null } });
            L.review = true;
            o.changed();
          } else o.act('lanefoul', c.lane, c.foul);
        } else o.act(c.op, c.lane);
      }
      answer(c.cid, why);
      publish();
    }
    const offCmd = api.onCommand ? api.onCommand(command) : null;
    const offSync = api.onLiveResync ? api.onLiveResync(() => publish(true)) : null;

    // ---- the buttons ----
    function report() {
      const f = o.frame(),
        b = makeBook(f);
      const rows = rowsOf(f, b);
      const facts = R.facts({ book: b }).map(x => ({ k: x.k, v: x.v, note: x.note, rec: x.cls === 'rec' }));
      if (rows[0]) facts.unshift({ k: rows[0].word === 'WIN' ? 'Winner' : 'First', v: rows[0].name, note: rows[0].car, rec: false });
      return SL.pdfDoc(b, b.slips, {
        head: 'Event report',
        report: { rows, qual: f.qual ? f.qual.rows : [], facts: facts.slice(0, 4) }
      });
    }
    function click(ev: Event) {
      const t = (ev.target as HTMLElement).closest(
        '[data-drs-size],[data-drs-full],[data-drr-view],[data-drr],[data-dr]'
      ) as HTMLElement | null;
      if (!t) return;
      if (t.dataset.dr !== undefined) {
        // (a button of a result screen in the full view; in the race window race.ts takes it)
        if (full && full.contains(t)) o.act(t.dataset.dr);
        return;
      }
      ev.stopPropagation();
      if (t.dataset.drsSize) {
        size = t.dataset.drsSize;
        dropCanvas();
        if (api.setSettings)
          Promise.resolve(api.setSettings({ dragMonitor: size }))
            .then((s: SF.Settings) => {
              if (s && typeof state !== 'undefined') state.settings = s;
            })
            .catch(() => {});
      } else if (t.dataset.drsFull !== undefined) return setFull(!full);
      else if (t.dataset.drrView !== undefined) set(t.dataset.drrView, show.runId, false);
      else if (t.dataset.drr === 'slip' || t.dataset.drr === 'print') {
        const b = makeBook(o.frame()),
          s = b.slips.find(x => x.runId === show.runId) || b.slips[0];
        if (s) SL.share(b, s, { kind: t.dataset.drr === 'print' ? 'print' : 'png', logo: String(settings().clubLogo || '') });
        return;
      } else if (t.dataset.drr === 'report') {
        const b = makeBook(o.frame());
        Promise.resolve(api.exportPdf(report(), SL.fileName(b, null, 'pdf')))
          .then((r: { saved?: boolean }) => {
            L.msg = r && r.saved ? 'The event report is saved.' : '';
            o.changed();
          })
          .catch((x: Error) => {
            L.msg = 'Could not make the report: ' + x.message;
            o.changed();
          });
        return;
      }
      paint();
      publish();
    }
    const esc_ = (ev: KeyboardEvent) => {
      if (full && ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        setFull(false);
      }
    };
    if (page) {
      o.el.addEventListener('click', click);
      o.big.addEventListener('click', click);
      document.addEventListener('keydown', esc_, true);
    }
    publish(true);
    lookRecord();
    return {
      shown: page,
      paint,
      publish,
      command,
      report,
      book: () => makeBook(o.frame()),
      record: () => ({ us: recordUs, name: recordName }),
      show: () => ({ ...show }),
      // the pair is accepted: its result is up until the next pair is called
      accepted(runId: string) {
        set(over() ? 'over' : 'result', over() ? '' : runId, true);
      },
      set,
      full: setFull,
      leave() {
        dropCanvas();
        closeFull();
        if (page) {
          document.removeEventListener('keydown', esc_, true);
          o.el.removeEventListener('click', click);
          o.big.removeEventListener('click', click);
        }
        if (offCmd) offCmd();
        if (offSync) offSync();
      }
    };
  }

  const lib = { create, bookOf, slipCard, refuse, refuseDial, FOULS };
  root.DragScreen = lib;
  if (node) module!.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragScreen: typeof DragScreenLib;
