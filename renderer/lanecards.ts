// The lane cards (1.72.0): the Race Director of the Race tab and of the Race Director page (phone, tablet, second computer) as one card for each lane, so that two to four lanes fit on a screen without scrolling.
// A card holds the pads of the lane (penalty points, race time, laps, championship points) as [−] number [+] and the named penalties.
// Above the cards: Undo and the last thing that was done. Next to them (2 lanes) or in a drawer (3 lanes or more): the log. On a narrow screen (a phone) only the lane that is picked is shown, with a strip of lanes above it.
// Nothing here has rules of its own: what a button may do comes from the penalty rules of the cars, and what it does goes through the same commands (o.send).
// The old folders (Adjust, Penalties) are still there: App Settings > Race Director > "Race Director view" switches between the two (the setting directorView: 'cards' or 'folders').
//
// o: { eng (the engine, or a function that gives the current one), lanes: [lane numbers (0...)], phase() (running, paused, ...), now() (the clock of the screen, as performance.now()), settings() (the pad values: the race setup's own, else the app's),
//      penalty() (is there a penalty system), penaltyTypes() ([{ name, cost }]: the named penalties), champ() (are there championship points),
//      send: { pad(group, lane, amount), assign(lane, typeIndex), retire(lane), unretire(lane) },
//      refresh() (draw the page again; default: update), raceKey() (changes with the race or the heat: the picked lane and Undo start again), memory ({ hist, pick, pop, log, key }: kept by a page that builds the cards again),
//      bind (default true: take the clicks) }
// Built once; update() only changes what changed, so a button never moves under a finger (and what you type in "other" stays).
const LaneCards = (() => {
  const ORDER = ['points', 'time', 'laps', 'champ']; // (the order on a card: the same as the drawing)
  const TITLE = { points: 'Penalty points', time: 'Race time', laps: 'Laps', champ: 'Championship points' };
  const LABEL = { points: 'PENALTY POINTS', time: 'RACE TIME', laps: 'LAPS', champ: 'CHAMPIONSHIP' };
  // (2026-12 design review) the corrections the Race Director rarely needs fold away behind Adjust; a lane that was corrected keeps them in sight
  const QUIET = ['time', 'laps', 'champ'];
  const DRAWER_FROM = 3; // (from this many lanes the log is a drawer; with fewer it stands next to the cards)

  // the setting: the cards are the standard, 'folders' brings the old folders back
  const on = (settings: SF.Settings | null | undefined) => !(settings && settings.directorView === 'folders');
  const racingOf = (phase: string) => phase === 'running' || phase === 'paused';
  const fmt = (n: number) => AdjustPad.fmt(n);
  const secText = (s: number) => `+${Number.isInteger(s) ? s : s.toFixed(1)} s`;
  // the number on the card: points are plain numbers; time, laps and championship points say whether they were added (+) or taken off (−)
  function valueText(g: string, n: number) {
    if (g === 'points') return String(n);
    const zero = Math.abs(n) < 0.0005;
    return g === 'time'
      ? zero
        ? '0 s'
        : `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))} s`
      : zero
        ? '0'
        : `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
  }
  // which of the two buttons of a pad do not work now (the same rules as the Adjust folder)
  function padOff(g: string, c: SF.Car | null | undefined, racing: boolean) {
    if (!racing || !c) return { plus: true, minus: true };
    if (g === 'points') return { plus: !!c.dq, minus: !!c.dq || c.points <= 0 };
    return { plus: false, minus: false };
  }

  // ---- what the cards show: worked out from the engine, nothing drawn here (so it can be tested without a page) ----
  // { racing, groups: [the pads that are shown], steps: { group: the amount of the + and − buttons }, usable, rows: [...], log: html }
  function view(o: SF.LaneCardsOptions) {
    const eng = typeof o.eng === 'function' ? o.eng() : o.eng,
      phase = o.phase(),
      lanes = o.lanes,
      S = (o.settings ? o.settings() : null) || {};
    const racing = racingOf(phase),
      pen = !!(o.penalty && o.penalty()),
      canAdj = eng.type === 'race' || eng.type === 'timed',
      champ = !!(o.champ && o.champ());
    const types = pen && o.penaltyTypes ? o.penaltyTypes() || [] : [];
    const groups = ORDER.filter(g => (g === 'points' ? pen : g === 'champ' ? canAdj && champ : canAdj));
    const steps: Record<string, number> = {};
    groups.forEach(g => {
      steps[g] = AdjustPad.valuesOf(S, g)[0];
    }); // (the + and − buttons add the first value of the list, the others are in the pop-up)
    const rows = lanes.map((lane: number) => {
      const c = eng.cars.find((x: SF.Car) => x.lane === lane);
      if (!c) return { lane, show: false };
      const pads: Record<string, SF.LaneCardPad> = {};
      groups.forEach(g => {
        const n = AdjustPanel.valueOf(eng, lane, g),
          off = padOff(g, c, racing);
        pads[g] = { n, text: g === 'points' && c.dq ? 'DQ' : valueText(g, n), plusOff: off.plus, minusOff: off.minus };
      });
      const sec = pen && eng.penMs ? eng.penMs(c) / 1000 : 0,
        pend = pen ? (c.pending || []).map(p => p.name) : [];
      const chips = [];
      if (c.dq) chips.push({ t: 'Disqualified', k: 'red' });
      if (sec || pend.length)
        chips.push({
          t: [sec ? secText(sec) : '', pend.length ? `${pend.join(', ')} to serve` : ''].filter(Boolean).join(' · '),
          k: 'amber'
        });
      const kind = chips.some(x => x.k === 'red') ? 'red' : chips.some(x => x.k === 'amber') ? 'amber' : 'ok';
      if (!chips.length) chips.push({ t: 'All clear', k: 'ok' });
      return {
        lane,
        show: true,
        who: c.driverName || `Lane ${lane + 1}`,
        car: c.carName || '',
        kind,
        chips,
        pads,
        points: c.points,
        dq: !!c.dq,
        pen:
          pen && types.length
            ? {
                off: !racing || !!c.dq,
                items: types.map((ty: SF.PenaltyType, ti: number) => ({
                  ti,
                  name: ty.name,
                  cost: ty.cost,
                  legacy: ty.effect === undefined,
                  points: ty.points || 0,
                  effect: ty.effect || 'pit',
                  amount: ty.amount || ty.seconds || 0,
                  off: !racing || !!c.dq || (ty.effect === undefined && c.points < (ty.cost as number))
                })),
                pending: pend
              }
            : null
      };
    });
    return {
      racing,
      groups,
      steps,
      usable: groups.length > 0,
      rows,
      log: PenaltyPanel.logHtml(eng)
    };
  }

  // ---- the page ----
  const h = (tag: string, cls?: string | null, attrs?: Record<string, unknown> | null, kids?: (Node | null | undefined)[]) => {
    const el: any = document.createElement(tag); // any: an element of any kind, its properties set by name below
    if (cls) el.className = cls;
    if (attrs)
      Object.keys(attrs).forEach(k => {
        const v = attrs[k];
        if (v === false || v === null || v === undefined) return;
        if (k === 'text') el.textContent = v;
        else if (k === 'hidden' || k === 'disabled') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    (kids || []).forEach(x => {
      if (x) el.appendChild(x);
    });
    return el;
  };
  const set = (el: { textContent: string | null } | null | undefined, text: string) => {
    if (el && el.textContent !== text) el.textContent = text;
  };
  const flag = (el: Element, name: string, v: string | boolean) => {
    const s = String(v);
    if (el.getAttribute(name) !== s) el.setAttribute(name, s);
  };
  const btn = (cls: string, text: string, attrs: Record<string, unknown>) => h('button', cls, { type: 'button', text, ...(attrs || {}) });
  // the pop-up of a pad: the amounts of the list as + and − buttons, and a field for any other amount (Give / Take back)
  function amountsPop(g: string, vals: number[]) {
    const gr = AdjustPad.byId(g),
      row = (sign: number) =>
        h(
          'div',
          'lc-poprow',
          null,
          vals.map((v: number) =>
            btn(`lc-pb ${sign > 0 ? 'lc-pp' : 'lc-pm'}`, `${sign > 0 ? '+' : '−'}${fmt(v)}`, {
              'data-pad-do': g,
              'data-sign': sign,
              'data-v': v,
              title: `${sign > 0 ? 'Add' : 'Deduct'} ${AdjustPad.unitText(g, v)}`
            })
          )
        );
    const other = h('input', 'lc-other', {
      type: 'number',
      min: 0,
      step: gr!.whole ? 1 : 'any',
      placeholder: 'other',
      'data-pad-other': g,
      'aria-label': `Other amount of ${gr!.title.toLowerCase()}`
    });
    const title = h('strong', null, { text: (TITLE as Record<string, string>)[g] }),
      now = h('span', 'lc-popnow muted');
    const pop = h('div', 'lc-pop lc-amounts', { role: 'dialog', 'data-lc-pop': 'amt:' + g, hidden: true }, [
      h('div', 'lc-pophead', null, [title, now]),
      row(1),
      row(-1),
      h('div', 'lc-poprow lc-popother', null, [
        other,
        btn('lc-pb lc-pp lc-give', 'Give', { 'data-pad-do': g, 'data-sign': 1, 'data-other': 1, title: 'Add the amount typed here' }),
        btn('lc-pb lc-pm lc-take', 'Take back', {
          'data-pad-do': g,
          'data-sign': -1,
          'data-other': 1,
          title: 'Deduct the amount typed here'
        })
      ])
    ]);
    return { pop, title, now, other };
  }

  function build(box: HTMLElement, o: SF.LaneCardsOptions) {
    const getE = () => (typeof o.eng === 'function' ? o.eng() : o.eng),
      S = () => (o.settings ? o.settings() : (typeof state !== 'undefined' && state.settings) || {});
    const mem: SF.LaneCardsMemory = o.memory || {};
    if (!mem.hist) mem.hist = AdjustPad.history();
    if (mem.pick === undefined) mem.pick = null;
    if (mem.pop === undefined) mem.pop = null;
    if (!mem.log) mem.log = false;
    if (!mem.adj) mem.adj = {}; // (the lanes whose Adjust is open)
    const hist = mem.hist,
      lanes = o.lanes,
      when = () => performance.now(),
      send = o.send || {},
      drawer = lanes.length >= DRAWER_FROM;
    const refresh = () => (o.refresh ? o.refresh() : update());
    const opts = () => o;
    let sig = '',
      cards: any[] = [], // any: the cards, each its lane and its elements by name (cd below)
      strip: { lane: number; sb: HTMLElement; dot: HTMLElement; sw: HTMLElement }[] = [],
      ui: any = null, // any: the elements of the bar and the log by name, made in draw
      logKey: string | null = null,
      lastView: ReturnType<typeof view> | null = null;
    const cardOf = (lane: number | null) => cards.find(x => x.lane === lane);

    function draw() {
      const s = S(),
        vals: Record<string, number[]> = {};
      ORDER.forEach(g => {
        vals[g] = AdjustPad.valuesOf(s, g);
      });
      sig = AdjustPad.signature(s);
      cards = [];
      strip = [];
      ui = {
        last: h('span', 'lc-last muted', { 'aria-live': 'polite' }),
        undo: btn('btn lc-undo', 'Undo', { 'data-lc-undo': 1, title: 'Take the last pad press back' }),
        logBtn: btn('btn lc-logbtn', 'Log ▸', { 'data-lc-logbtn': 1, 'aria-expanded': 'false', title: 'The log of what happened' }),
        stripBox: h('div', 'lc-strip', { role: 'group', 'aria-label': 'Choose a lane' }),
        cardsBox: h('div', 'lc-cards'),
        log: h('ol', 'lv-log lc-loglist'),
        logCount: h('span', 'lc-logn muted'),
        logBox: null,
        root: null
      };
      lanes.forEach((lane: number) => {
        const sb = h('button', 'lc-stripb', { type: 'button', 'data-lc-pick': lane, 'aria-pressed': 'false', hidden: true }),
          dot = h('i', 'lc-dot'),
          sn = h('b', null, { text: String(lane + 1) }),
          sw = h('span', 'lc-stripw');
        sb.appendChild(dot);
        sb.appendChild(sn);
        sb.appendChild(sw);
        ui.stripBox.appendChild(sb);
        strip.push({ lane, sb, dot, sw });
        const cd: any = { lane, pad: {}, pops: {} }; // any: a card, its elements set by name below
        cd.who = h('span', 'lc-who');
        cd.car = h('span', 'lc-car muted');
        cd.chips = h('div', 'lc-chips', { 'aria-live': 'polite' });
        cd.pads = h('div', 'lc-pads');
        ORDER.forEach(g => {
          const p: any = { cell: h('div', 'lc-pad', { 'data-pad': g, style: AdjustPad.styleOf(g), hidden: true }) }, // any: a pad, its elements set by name below
            step = vals[g][0],
            ap = amountsPop(g, vals[g]);
          p.minus = btn('lc-pm', '−', { 'data-pad-do': g, 'data-sign': -1, 'data-v': step });
          p.plus = btn('lc-pp', '+', { 'data-pad-do': g, 'data-sign': 1, 'data-v': step });
          p.val = btn('lc-val', '0', { 'data-lc-open': 'amt:' + g, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
          Object.assign(p, { title: ap.title, now: ap.now, other: ap.other, step });
          p.cell.appendChild(h('div', 'lc-padl', { text: (LABEL as Record<string, string>)[g] }));
          p.cell.appendChild(h('div', 'lc-padrow', null, [p.minus, p.val, p.plus]));
          p.cell.appendChild(ap.pop);
          cd.pad[g] = p;
          cd.pops['amt:' + g] = { el: ap.pop, opener: p.val };
          cd.pads.appendChild(p.cell);
        });
        // the named penalties: a button that opens a pop-up
        cd.acts = h('div', 'lc-acts');
        cd.penB = btn('lc-act lc-act-pen', 'Penalty ▾', {
          'data-lc-open': 'pen',
          'aria-haspopup': 'dialog',
          'aria-expanded': 'false',
          hidden: true
        });
        // (2.5.2) Retire car (DNF), and Undo, where the page can send them (the Race Director page on a phone; the race screen has them on the card)
        cd.retB = btn('lc-act lc-act-ret', 'Retire', { 'data-lc-retire': 1, hidden: true, title: 'Take this car out of the race (DNF)' });
        cd.unretB = btn('lc-act lc-act-ret', 'Undo DNF', { 'data-lc-unretire': 1, hidden: true, title: 'Put this car back in the race' });
        cd.adjB = btn('lc-act lc-act-adj', 'Adjust ▾', {
          'data-lc-adjust': 1,
          'aria-expanded': 'false',
          hidden: true,
          title: 'Correct the race time or the laps of this car'
        });
        [cd.adjB, cd.penB, cd.retB, cd.unretB].forEach(b => cd.acts.appendChild(b));
        cd.penTitle = h('strong');
        cd.penNow = h('span', 'lc-popnow muted');
        cd.penPend = h('p', 'lc-popnote muted');
        cd.penItems = [];
        const penList = h('div', 'lc-poplist');
        cd.penPop = h('div', 'lc-pop lc-acts-pop', { role: 'dialog', 'data-lc-pop': 'pen', hidden: true }, [
          h('div', 'lc-pophead', null, [cd.penTitle, cd.penNow]),
          h('p', 'lc-popnote muted', { text: 'A named penalty can add points, change the result, or require a pit stop.' }),
          penList,
          cd.penPend
        ]);
        cd.penList = penList;
        cd.acts.appendChild(cd.penPop); // (the pop-up hangs under the row of buttons)
        cd.pops.pen = { el: cd.penPop, opener: cd.penB };
        cd.el = h('section', 'lc-card', { 'data-lc-lane': lane, 'data-kind': 'ok', 'data-sel': 'false', hidden: true }, [
          h('header', 'lc-head', null, [h('span', 'lc-num', { text: String(lane + 1) }), cd.who, cd.car]),
          cd.chips,
          cd.pads,
          cd.acts
        ]);
        ui.cardsBox.appendChild(cd.el);
        cards.push(cd);
      });
      ui.logBox = h('aside', 'lc-log', { 'aria-label': 'Log' }, [
        h('div', 'lc-loghead', null, [h('span', 'lc-padl', { text: 'LOG' }), ui.logCount]),
        ui.log
      ]);
      ui.root = h(
        'div',
        'lc',
        { 'data-lc-root': 1, 'data-n': lanes.length, 'data-log': drawer ? 'drawer' : 'docked', style: `--n:${lanes.length}` },
        [
          h('div', 'lc-bar', null, [h('strong', 'lc-title', { text: 'Race Director' }), ui.last, ui.undo, h('span', 'lc-sp'), ui.logBtn]),
          ui.stripBox,
          h('div', 'lc-main', null, [ui.cardsBox, ui.logBox])
        ]
      );
      box.innerHTML = '';
      box.appendChild(ui.root);
      logKey = null;
    }

    // the texts that name the driver (labels for a screen reader, the titles of the pop-ups)
    function names(cd: any, who: string) {
      // any: a card (as in draw)
      ORDER.forEach(g => {
        const p = cd.pad[g],
          u = AdjustPad.unitText(g, p.step);
        p.plus.setAttribute('aria-label', `Add ${u} to ${who}`);
        p.minus.setAttribute('aria-label', `Deduct ${u} from ${who}`);
        p.val.setAttribute('aria-label', `Other amounts of ${(TITLE as Record<string, string>)[g].toLowerCase()} for ${who}`);
        set(p.title, `${(TITLE as Record<string, string>)[g]} · ${who}`);
      });
      set(cd.penTitle, `Penalties · ${who}`);
      cd.penB.setAttribute('aria-label', `Named penalties for ${who}`);
      cd.named = who;
    }
    // the list in the pop-up is made when the race gives it (the penalties of the system): once
    function lists(v: any) {
      // any: the view of the cards (lanecards.ts view: a lane's row has its parts only when it is shown)
      cards.forEach(cd => {
        const pen = v.rows.find((r: { lane: number; pen?: unknown }) => r.lane === cd.lane && r.pen);
        if (pen && cd.penItems.length !== pen.pen.items.length) {
          cd.penList.innerHTML = '';
          cd.penItems = pen.pen.items.map(
            (x: { legacy: boolean; cost: number; points: number; effect: string; amount: number; name: string; ti: number }) => {
              const detail = x.legacy
                ? `−${x.cost}`
                : [
                    x.points ? `+${x.points} pt` : '',
                    x.effect === 'time'
                      ? `+${x.amount} s`
                      : x.effect === 'laps'
                        ? `−${x.amount} lap${x.amount === 1 ? '' : 's'}`
                        : x.effect === 'pit'
                          ? `pit ${x.amount} s`
                          : ''
                  ]
                    .filter(Boolean)
                    .join(' · ');
              const b = btn('lc-pb lc-penb', `${x.name}${detail ? ` (${detail})` : ''}`, {
                'data-lc-pen': x.ti,
                title: x.legacy ? `Costs ${x.cost} penalty points; has to be served in the pits` : 'Give this named penalty immediately'
              });
              cd.penList.appendChild(b);
              return b;
            }
          );
        }
      });
    }

    function update() {
      if (AdjustPad.signature(S()) !== sig) draw();
      const eng = getE(),
        v: any = view(opts()); // any: the view (as in lists above)
      lastView = v;
      const rk = o.raceKey ? o.raceKey() : '';
      if (mem.key !== rk) {
        mem.key = rk;
        mem.pick = null;
        mem.pop = null;
        mem.adj = {}; // (a new race or heat: Adjust starts closed)
        hist.clear();
      }
      const shown = v.rows.filter((r: { show: boolean }) => r.show);
      if (mem.pick === null || !shown.some((r: { lane: number }) => r.lane === mem.pick)) mem.pick = shown.length ? shown[0].lane : null;
      if (!v.racing) mem.pop = null; // (the controls are off: nothing stays open)
      lists(v);
      hist.settle((l: number, g: string) => AdjustPanel.valueOf(eng, l, g), when());
      set(ui.last, !v.racing ? 'The controls work while the race is running or paused.' : hist.line());
      ui.undo.disabled = !v.racing || !hist.canUndo();
      cards.forEach(cd => {
        const r = v.rows.find((x: { lane: number }) => x.lane === cd.lane),
          sp = strip.find(x => x.lane === cd.lane)!;
        cd.el.hidden = !r.show;
        sp.sb.hidden = !r.show;
        if (!r.show) return;
        if (cd.named !== r.who) names(cd, r.who);
        set(cd.who, r.who);
        set(cd.car, r.car);
        set(sp.sw, r.who);
        flag(cd.el, 'data-kind', r.kind);
        flag(cd.el, 'data-sel', r.lane === mem.pick);
        flag(sp.sb, 'aria-pressed', r.lane === mem.pick);
        flag(sp.dot, 'data-kind', r.kind);
        const ck = JSON.stringify(r.chips);
        if (cd.chipKey !== ck) {
          cd.chipKey = ck;
          cd.chips.innerHTML = '';
          r.chips.forEach((x: { k: string; t: string }) => cd.chips.appendChild(h('span', `lc-chip lc-chip-${x.k}`, { text: x.t })));
        }
        ORDER.forEach(g => {
          const p = cd.pad[g],
            q = r.pads[g];
          p.cell.hidden = !q || (QUIET.includes(g) && !mem.adj![cd.lane] && Math.abs(q.n) < 0.0005);
          if (!q) return;
          set(p.val, q.text);
          p.minus.disabled = q.minusOff;
          p.plus.disabled = q.plusOff;
          p.val.disabled = !v.racing;
          set(p.now, `${q.text} now`);
        });
        // the buttons that open a pop-up
        cd.penB.hidden = !r.pen;
        if (r.pen) {
          cd.penB.disabled = r.pen.off;
          set(cd.penNow, `${r.points} points`);
          r.pen.items.forEach((x: { off: boolean }, i: number) => {
            if (cd.penItems[i]) cd.penItems[i].disabled = x.off;
          });
          set(cd.penPend, r.pen.pending.length ? `Not served yet: ${r.pen.pending.join(', ')}` : '');
        }
        {
          const car = (getE()?.cars || []).find((c: SF.Car) => c.lane === cd.lane),
            racing = ['running', 'paused'].includes(o.phase ? o.phase() : '') && getE()?.type === 'race'; // (Retire only in a race)
          cd.retB.hidden = !(send.retire && racing && car && !car.done && !car.dq);
          cd.unretB.hidden = !(send.unretire && racing && car && car.retiredBy === 'director');
        }
        const quiet = QUIET.some(g => r.pads[g]),
          adjOpen = !!mem.adj![cd.lane];
        cd.adjB.hidden = !quiet;
        if (quiet) {
          set(cd.adjB, adjOpen ? 'Adjust ▴' : 'Adjust ▾');
          cd.adjB.setAttribute('aria-expanded', String(adjOpen));
        }
        cd.acts.hidden = cd.adjB.hidden && cd.penB.hidden && cd.retB.hidden && cd.unretB.hidden;
      });
      // the log
      if (v.log !== logKey) {
        logKey = v.log;
        ui.log.innerHTML = v.log;
        set(ui.logCount, `${(v.log.match(/<li>/g) || []).length} entries`);
      }
      applyPop();
      const open = !!mem.log;
      ui.root.setAttribute('data-logopen', String(open));
      flag(ui.logBtn, 'aria-expanded', open);
      set(ui.logBtn, `Log (${(v.log.match(/<li>/g) || []).length}) ${open ? '▾' : '▸'}`);
    }
    // which pop-up is open (one at a time, on one lane)
    function applyPop() {
      cards.forEach(cd => {
        let any = false;
        Object.keys(cd.pops).forEach(k => {
          const p = cd.pops[k],
            open = !!mem.pop && mem.pop.lane === cd.lane && mem.pop.key === k;
          p.el.hidden = !open;
          flag(p.opener, 'aria-expanded', open);
          any = any || open;
        });
        flag(cd.el, 'data-pop', any);
      });
    }
    const closePop = () => {
      if (mem.pop) {
        mem.pop = null;
        applyPop();
      }
    };
    const laneOf = (el: HTMLElement) => {
      const c = el.closest ? el.closest('[data-lc-lane]') : null;
      return c ? Number(c.dataset.lcLane) : null;
    };
    const unfocus = (b: HTMLElement | null | undefined) => {
      if (b && b.blur) b.blur();
    }; // (so Space and the number keys of the race go on working)

    function press(b: HTMLButtonElement) {
      const lane = laneOf(b),
        pop = b.closest('[data-lc-pop]');
      if (b.disabled || lane === null) return;
      const eng = getE(),
        car = eng.cars.find((c: SF.Car) => c.lane === lane),
        r = AdjustPad.read(b, pop || undefined);
      if (!r || !car) return;
      hist.push({
        lane,
        group: r.group,
        amount: r.amount,
        text: AdjustPad.describe(r.group, r.amount, car.driverName!),
        before: AdjustPanel.valueOf(eng, lane, r.group),
        at: when()
      });
      if (send.pad) send.pad(r.group, lane, r.amount);
      unfocus(b);
      refresh();
    }
    // a click somewhere in the cards (t: the element that was clicked)
    function click(t: HTMLElement | null) {
      if (!t || !t.closest) return;
      let b;
      if ((b = t.closest('[data-lc-pick]'))) {
        mem.pick = Number(b.dataset.lcPick);
        mem.pop = null;
        return refresh();
      }
      if ((b = t.closest('[data-lc-undo]'))) {
        if (!b.disabled && hist.canUndo()) {
          const u = hist.undo();
          if (u && send.pad) send.pad(u.group, u.lane, u.amount);
        }
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-adjust]'))) {
        const lane = laneOf(b);
        if (lane !== null) mem.adj![lane] = !mem.adj![lane];
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-logbtn]'))) {
        mem.log = !mem.log;
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-open]'))) {
        if (b.disabled) return;
        const lane = laneOf(b),
          k = b.dataset.lcOpen,
          same = mem.pop && mem.pop.lane === lane && mem.pop.key === k;
        mem.pop = same ? null : { lane, key: k };
        unfocus(b);
        return applyPop();
      }
      if ((b = t.closest('[data-pad-do]'))) return press(b);
      if ((b = t.closest('[data-lc-pen]'))) {
        if (!b.disabled && send.assign) send.assign(laneOf(b), Number(b.dataset.lcPen));
        closePop();
        unfocus(b);
        return refresh();
      }
      if ((b = t.closest('[data-lc-retire]'))) {
        const lane = laneOf(b),
          car = (getE()?.cars || []).find((c: SF.Car) => c.lane === lane);
        if (b.disabled || !send.retire || !car) return;
        unfocus(b);
        const laps = Array.isArray(car.laps) ? car.laps.length : 0;
        Promise.resolve(
          typeof Dialog === 'undefined' ||
            Dialog.confirm(
              `${car.driverName || 'The car on lane ' + (lane! + 1)} is out of the race with the laps so far, listed as DNF (about ${laps} lap${laps === 1 ? '' : 's'}). The race no longer waits for this car.`,
              { title: `Retire lane ${lane! + 1}?`, ok: 'Retire car', cancel: 'Keep it racing', danger: true }
            )
        ).then(yes => {
          if (yes) send.retire!(lane);
          refresh();
        });
        return;
      }
      if ((b = t.closest('[data-lc-unretire]'))) {
        if (!b.disabled && send.unretire) send.unretire(laneOf(b));
        unfocus(b);
        return refresh();
      }
      if (!t.closest('[data-lc-pop]')) closePop(); // (a click anywhere else on the cards closes the pop-up)
    }
    // Escape closes the pop-up; Enter in the field "other" gives that amount
    function key(ev: KeyboardEvent) {
      if (!ev || !ev.target) return;
      if (ev.key === 'Escape' && mem.pop) {
        const opener = (cardOf(mem.pop.lane).pops[mem.pop.key] || {}).opener;
        closePop();
        if (opener && opener.focus) opener.focus();
        if (ev.stopPropagation) ev.stopPropagation();
        return;
      }
      if (ev.key === 'Enter' && (ev.target as HTMLElement).dataset && (ev.target as HTMLElement).dataset.padOther) {
        const pop = (ev.target as HTMLElement).closest('[data-lc-pop]'),
          give = pop && pop.querySelector ? pop.querySelector('[data-pad-do][data-other][data-sign="1"]') : null;
        if (give) {
          if (ev.preventDefault) ev.preventDefault();
          press(give);
        }
      }
    }
    // a click outside the cards closes the pop-up too (the listener goes by itself when the cards are not on the page any more)
    // (and Escape does too, wherever the focus is: a button that was pressed has let go of it, so the keys of the race keep working)
    let outside: ((ev: MouseEvent) => void) | null = null,
      escape: ((ev: KeyboardEvent) => void) | null = null;
    if (typeof document !== 'undefined' && document.addEventListener) {
      outside = (ev: MouseEvent) => {
        if (box.isConnected === false) return off();
        if (mem.pop && ev.target && box.contains && !box.contains(ev.target as Node)) closePop();
      };
      escape = (ev: KeyboardEvent) => {
        if (box.isConnected === false) return off();
        if (ev && ev.key === 'Escape' && mem.pop) closePop();
      };
      document.addEventListener('click', outside, true);
      document.addEventListener('keydown', escape);
    }
    function off() {
      if (typeof document !== 'undefined' && document.removeEventListener) {
        if (outside) document.removeEventListener('click', outside, true);
        if (escape) document.removeEventListener('keydown', escape);
      }
      outside = null;
      escape = null;
    }

    draw();
    if (o.bind !== false) {
      box.onclick = (ev: MouseEvent) => click(ev.target as HTMLElement);
    }
    box.onkeydown = key;
    return { update, click, key, draw, view: () => lastView, usable: () => view(opts()).usable, memory: mem, off };
  }

  return { on, view, build, valueText, padOff, ORDER, DRAWER_FROM };
})();
