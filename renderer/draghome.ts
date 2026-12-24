// Home of SlotForge Stage (Drag/docs/previews/home.html): who is on the line next, what they have to beat, and one red button. The card on top starts a
// session with a race setup: two lanes, their racers and cars, the dial-ins and what still has to be put right. While a race is open it shows the pair that
// is next in it. Under it the Home cards, chosen and sorted in Customize. Weather is typed in by hand and tyres are simulated: both only give advice.
// The second screen draws the same Home read-only (opts.into): the next pair, On deck and Record to beat. Its CSS is at the end of dragpages.css (classes drh-).
const DragHomeLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    F: typeof DragStatsLib = node ? require!('./drag/stats.js') : root.DragStats,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData,
    P: typeof DragProfileLib = node ? require!('./drag/profile.js') : root.DragProfile;
  const { esc, et, rt, tile, icon } = G;
  type Data = Awaited<ReturnType<typeof G.read>>;
  type Pass = SF.DragPassRow;
  type Lane = Drag.Lane;
  type Rec = Record<string, any>; // any: a record of the database, read by its schema's keys
  interface Row {
    driverId: string;
    carId: string;
    dialUs?: number | null;
    raceClass?: string;
  }
  interface Conditions {
    trackC: number | null;
    airC: number | null;
    humidity: number | null;
    prep: string;
    prepAt?: string;
    at?: string;
  }
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const LANES: Lane[] = ['L', 'R'];
  const MANY = ['qualifying', 'ladder', 'bracket', 'index', 'koth', 'proxy', 'program', 'testTune'];
  const ALONE = ['testTune', 'qualifying', 'proxy', 'program'];
  const dayOf = (iso: unknown) => {
    const t = new Date(String(iso || ''));
    return Number.isFinite(+t) ? `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}` : '';
  };
  const isToday = (iso: unknown, now = new Date()) => dayOf(iso) === dayOf(now.toISOString());

  // ---- what Home works with (pure, for the tests too) ----
  // what stops the session, and what is good to know, for the race setup and the entrants chosen
  function check(o: {
    setup: Rec | null;
    strip: Rec | null;
    rows: Row[];
    d: Data;
    profile: Drag.Profile;
    conditions: Conditions | null;
    now?: Date;
  }) {
    const bad: { text: string; row?: number; go?: string }[] = [],
      know: { text: string; sub?: string; go?: string }[] = [];
    if (!o.setup) return { bad: [{ text: 'Choose a race setup', go: 'setup' }], know };
    const opts = D.setupOpts(o.setup),
      kind = opts.kind;
    if (!o.strip) bad.push({ text: 'The race setup has no strip', go: 'setup' });
    else if (D.laneIds(o.strip).length < 2 && opts.programSteps.some(s => ['ladder', 'bracket', 'index', 'koth', 'match'].includes(s)))
      bad.push({ text: 'This kind of race needs a strip with two lanes', go: 'setup' });
    const full = o.rows.filter(r => r.driverId && r.carId),
      name = (r: Row) => G.racerName(o.d, r.driverId),
      lane = (i: number) => (i < 2 && o.rows.length <= 2 ? (i ? 'The right lane' : 'The left lane') : `Entrant ${i + 1}`);
    o.rows.forEach((r, i) => {
      if (!r.driverId && !r.carId) bad.push({ text: `${lane(i)} has no racer and no car`, row: i });
      else if (!r.driverId) bad.push({ text: `${lane(i)} has no racer`, row: i });
      else if (!r.carId) bad.push({ text: `${name(r)} has no car`, row: i });
    });
    const need = ALONE.includes(kind) ? 1 : 2;
    if (!o.rows.length || (full.length < need && !bad.some(b => b.row !== undefined)))
      bad.push({ text: `${G.PHASE[kind] || 'This session'} needs ${need === 1 ? 'a racer and a car' : 'at least two cars'}` });
    if (kind === 'match' && o.rows.length > 2) bad.push({ text: 'A match race is for two cars' });
    if (D.tooMany(opts, full.length))
      bad.push({ text: 'A ladder holds 32 cars at most: add qualifying or a field size to the race setup, or take cars out', go: 'setup' });
    const twice = full.find((r, i) => full.findIndex(x => x.carId === r.carId) !== i);
    if (twice) bad.push({ text: `${G.carNameOf(o.d, twice.carId)} is entered twice` });
    const both = full.find((r, i) => full.findIndex(x => x.driverId === r.driverId) !== i);
    if (both) know.push({ text: `${name(both)} runs more than one car`, sub: 'They can meet each other in the same pair' });
    const classes: string[] = Array.isArray(o.setup.classes) ? o.setup.classes : [];
    for (const r of full) {
      const c = G.byId(o.d.cars, r.carId) as Rec | null,
        cls = String((c && c.raceClass) || ''),
        rec = G.byId(o.d.classes, cls) as Rec | null,
        min = rec && G.numOf(rec.minWeight),
        weight = c && G.gramsOf(c.weight);
      if (classes.length && !classes.includes(cls))
        know.push({
          text: `${G.carNameOf(o.d, r.carId)} is not in a class of this setup`,
          sub: `It is in ${G.className(o.d, cls)}`,
          go: 'cars'
        });
      if (ok(min) && min > 0 && ok(weight) && weight < min)
        know.push({
          text: `${G.carNameOf(o.d, r.carId)} is under the minimum weight`,
          sub: `${weight} g, the class asks ${min} g`,
          go: 'cars'
        });
      if (kind === 'index' && !D.classIndexOf(c, o.d.classes as Rec[]))
        know.push({
          text: `${G.carNameOf(o.d, r.carId)} has no index`,
          sub: 'Give its class an index in Race Setup › Classes & Index',
          go: 'classes'
        });
      if ((kind === 'bracket' || opts.programSteps.includes('bracket')) && !ok(r.dialUs) && !D.dialOf(c))
        know.push({ text: `${name(r)} has no dial-in yet`, sub: 'It can be typed in until the pair is called' });
      const t = tyreOf(o.d, c, o.setup);
      if (t && ['near', 'worn'].includes(t.sim.state))
        know.push({
          text: `${name(r)}: ${t.compound || 'the tyre set'} at ${t.sim.used} % of its life`,
          sub: 'Simulated, advice only',
          go: 'cars'
        });
    }
    if (opts.askConditions && !(o.conditions && o.conditions.at && isToday(o.conditions.at, o.now)))
      know.push({
        text: 'The conditions of today are not typed in',
        sub: 'Track and air temperature go with every pass',
        go: 'conditions'
      });
    return { bad, know };
  }
  // the tyre set on a car with its simulated life
  function tyreSystemOf(d: Data, car: Rec | null, setup: Rec | null) {
    return (d.tyresystems.find(x => x.id === ((car && car.tyreSystem) || (setup && setup.tyreSystem))) as Rec | undefined) || null;
  }
  function tyreOf(d: Data, car: Rec | null, setup: Rec | null) {
    if (!car) return null;
    return (
      DragCards.tyreRows(
        car,
        d.passes.filter(p => p.carId === car.id),
        tyreSystemOf(d, car, setup)
      ).find(x => x.on) || null
    );
  }
  // the simulated rain of an evening: the same for everybody who asks, one chance every hour. null: dry
  function rainAt(w: Rec | null, now: Date): { until: Date } | null {
    const chance = G.numOf(w && w.rainChance) || 0,
      min = G.numOf(w && w.rainMin) || 15;
    if (!chance) return null;
    for (let back = 0; back <= Math.ceil(min / 60); back++) {
      const h = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - back);
      let x = Math.floor(+h / 3600000) ^ [...String((w && w.id) || '')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7);
      const next = () => {
        x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
        x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
        x ^= x >>> 15;
        return (x >>> 0) / 4294967296;
      };
      if (next() * 100 >= chance) continue;
      const from = +h + Math.floor(next() * 60) * 60000,
        until = from + min * 60000;
      if (+now >= from && +now < until) return { until: new Date(until) };
    }
    return null;
  }

  // ---- the state of a drawing ----
  interface View {
    d: Data;
    setup: Rec | null;
    strip: Rec | null;
    opts: ReturnType<typeof D.setupOpts>;
    profile: Drag.Profile;
    rows: Row[];
    conditions: Conditions | null;
    live: any; // any: the race that is open (race.ts live), null when there is none
    plans: any[]; // any: the pairs to come (DragSession PairPlan)
    pair: Record<Lane, Row | null>;
    display: boolean;
    checks: ReturnType<typeof check>;
    now: Date;
  }
  const entryId = (r: Row, i: number) => [r.driverId || 'd', r.carId || 'c', i].join(':');
  function sessionOf(d: Data, setup: Rec, strip: Rec, profile: Drag.Profile, rows: Row[]) {
    const opts = { ...D.setupOpts(setup), ladder: D.ladderOf(G.byId(d.ladders, setup.ladderTemplate) as Rec | null) };
    const entrants = rows.map((r, i) => {
      const c = G.byId(d.cars, r.carId) as Rec | null;
      return {
        id: entryId(r, i),
        name: G.racerName(d, r.driverId),
        car: G.carNameOf(d, r.carId),
        driverId: r.driverId,
        carId: r.carId,
        classId: String((c && c.raceClass) || ''),
        dialUs: ok(r.dialUs) ? r.dialUs : D.dialOf(c),
        indexUs: D.classIndexOf(c, d.classes as Rec[])
      };
    });
    return DragSession.create({
      kind: opts.kind,
      steps: opts.programSteps,
      opts,
      profile,
      strip: D.stripOf(strip),
      entrants,
      lanes: D.laneIds(strip),
      name: String(setup.name || '')
    });
  }
  async function look(display: boolean): Promise<View> {
    const d = await G.read(),
      s = state.settings as Rec,
      live = EventPages.liveNow(),
      kept = live && live.raceRef;
    const setup = ((kept && kept.setup) || d.setups.find(x => x.id === s.lastSetupId) || d.setups[0] || null) as Rec | null,
      strip = ((kept && kept.track) || (setup && G.byId(d.strips, setup.track)) || null) as Rec | null,
      opts = D.setupOpts(setup),
      profile = D.profileOf(setup ? (G.byId(d.profiles, setup.ruleProfile) as Rec | null) : null);
    const drivers = new Set(d.racers.filter(x => !(x as Rec).retired).map(x => x.id)),
      cars = new Set(d.cars.map(x => x.id));
    let rows: Row[] = (((s.assignments || {})[(setup && setup.id) || ''] || []) as Rec[]).map(r => ({
      driverId: drivers.has(r.driverId) ? r.driverId : '',
      carId: cars.has(r.carId) ? r.carId : '',
      ...(ok(r.dialUs) ? { dialUs: r.dialUs } : {})
    }));
    const lanes = D.laneIds(strip);
    if (!rows.length)
      rows =
        lanes.length > 1
          ? [
              { driverId: '', carId: '' },
              { driverId: '', carId: '' }
            ]
          : [{ driverId: '', carId: '' }];
    if (opts.kind === 'match') while (rows.length < 2) rows.push({ driverId: '', carId: '' });
    const now = new Date(),
      typed = (s.dragConditions || null) as Conditions | null,
      conditions = live
        ? ({ at: now.toISOString(), ...live.ses.state.conditions } as Conditions)
        : typed && isToday(typed.at, now)
          ? typed
          : null;
    const checks = check({ setup, strip, rows, d, profile, conditions, now });
    let plans: any[] = [], // any: as above
      pair: Record<Lane, Row | null> = { L: rows[0] || null, R: lanes.length > 1 ? rows[1] || null : null };
    try {
      if (live) {
        plans = live.ses.upcoming(5);
        const cur = live.ses.state.current;
        if (cur && !plans.some((x: Rec) => x.id === cur.id)) plans = [cur, ...plans];
        const at = (l: Lane): Row | null => {
          const e = plans[0] && live.ses.state.entrants.find((x: Rec) => x.id === plans[0].lanes[l]);
          return e ? { driverId: e.driverId, carId: e.carId, dialUs: plans[0].dials[l] ?? e.dialUs } : null;
        };
        pair = { L: at('L'), R: at('R') };
      } else if (setup && strip && !checks.bad.length) {
        const ses = sessionOf(d, setup, strip, profile, rows);
        plans = ses.upcoming(5);
        const at = (l: Lane) => rows.find((r, i) => plans[0] && entryId(r, i) === plans[0].lanes[l]) || null;
        if (plans[0]) pair = { L: at('L'), R: at('R') };
      }
    } catch {
      plans = [];
    }
    return { d, setup, strip, opts, profile, rows, conditions, live, plans, pair, display, checks, now };
  }
  const nameOfPlan = (v: View, id: string | null) => {
    if (!id) return '';
    if (v.live) {
      const e = v.live.ses.state.entrants.find((x: Rec) => x.id === id);
      return e ? e.name : '';
    }
    const i = v.rows.findIndex((r, k) => entryId(r, k) === id);
    return i >= 0 ? G.racerName(v.d, v.rows[i].driverId) : '';
  };

  // ---- the start card ----
  const treeWords = (p: Drag.Profile) =>
    `${p.tree === 'pro' ? 'Pro tree' : 'Full tree'} <b>· ${((p.tree === 'pro' ? p.proDelayMs : p.amberMs) / 1000).toFixed(3).replace(/^0/, '')}${p.startBy === 'director' ? '' : p.startBy === 'countdown' ? ' · countdown' : ' · auto-start'}</b>`;
  // does a breakout count in this step? as the session judges it
  const breakoutIn = (v: View, step: string): boolean => (v.live ? v.live.ses.profileFor(step) : P.forStep(v.profile, step)).breakout;
  const rulesWords = (v: View) => {
    const k = v.live ? String(v.live.ses.step()) : v.opts.kind === 'program' ? v.opts.programSteps.slice(-1)[0] : v.opts.kind;
    if (k === 'bracket') return `Breakout: <b>${breakoutIn(v, k) ? 'under the dial-in loses' : 'does not count'}</b>`;
    if (k === 'index') return breakoutIn(v, k) ? 'Under the class index is a <b>breakout</b>' : 'Breakout: <b>does not count</b>';
    if (['testTune', 'qualifying', 'proxy'].includes(k))
      return k === 'testTune' ? 'Test & Tune: <b>no winner is kept</b>' : 'The <b>best pass</b> counts';
    return 'Heads-up: <b>first to the finish wins</b>';
  };
  function seatHtml(v: View, lane: Lane) {
    const r = v.pair[lane],
      d = v.d,
      i = r ? v.rows.indexOf(r) : lane === 'R' ? 1 : 0,
      car = r && r.carId ? (G.byId(d.cars, r.carId) as Rec | null) : null,
      racer = r && r.driverId ? (G.byId(d.racers, r.driverId) as Rec | null) : null,
      eye = `${G.laneName(lane)} lane${v.display ? '' : ` · lane ${lane === 'L' ? 1 : 2}`}`,
      plan = v.plans[0],
      step = v.live ? String(v.live.ses.step()) : v.opts.programSteps[0];
    if (!r && !v.live && !v.display && v.rows.length < 2)
      return `<article class="drh-seat ${lane} off"><div class="drh-seathead">${tile(lane, true)}<div><div class="drh-eye">${eye}</div><h3>Nobody</h3><p>${ALONE.includes(v.opts.kind) ? 'The other lane makes a single pass.' : 'This session needs two cars.'}</p><div class="drh-act"><button type="button" class="btn" data-h-second>${icon('plus', 15)} Add a racer</button></div></div></div></article>`;
    if (!r)
      return `<article class="drh-seat ${lane} off"><div class="drh-seathead">${tile(lane, true)}<div><div class="drh-eye">${eye}</div><h3>Empty lane</h3><p>A single pass or a bye.</p></div></div></article>`;
    const mine = d.passes.filter(p => (!v.strip || p.trackId === v.strip.id) && p.carId === r.carId && p.driverId === r.driverId),
      f = F.figures(mine),
      chips: string[] = [];
    const chip = (a: string, b: string) => chips.push(`<span>${a} <b>${b}</b></span>`);
    if (v.live && plan) {
      const id = plan.lanes[lane],
        L = v.live.ses.state.ladder,
        q = L ? L.seeds.indexOf(id) + 1 : 0,
        last = L && L.entrants[id] ? L.entrants[id].lastEt : null;
      if (q) chip('Qualified', '#' + q);
      if (last) chip('Last round', et(last));
    }
    if (car && f.bestEtUs) chip('Best', et(f.bestEtUs));
    if (car && f.avgRtUs !== null && !v.display) chip('Avg R/T', rt(f.avgRtUs));
    const dial = ok(r.dialUs) ? r.dialUs : D.dialOf(car),
      bracket = step === 'bracket' || (!v.live && v.opts.programSteps.includes('bracket'));
    if (bracket) {
      chip('Dial-in', dial ? et(dial) : 'none');
      const other = v.pair[lane === 'L' ? 'R' : 'L'],
        od = other ? (ok(other.dialUs) ? other.dialUs : D.dialOf(G.byId(d.cars, other.carId) as Rec | null)) : null;
      if (dial && od && step === 'bracket') chip('Tree', dial >= od ? 'first' : `+${((od - dial) / 1e6).toFixed(3)} later`);
    } else if (step === 'index' && car) chip('Index', et(D.classIndexOf(car, d.classes as Rec[])));
    const need = !r.driverId || !r.carId,
      num = car && (car.number || car.raceNumber),
      own = racer && typeof racer.avatar === 'string' && racer.avatar,
      helmet = `avatars/Lane${typeof Garage !== 'undefined' && racer ? Garage.helmetOf(racer) : lane === 'L' ? 2 : 3}.png`,
      face = `src="${esc(own || (racer && G.picSeen('drivers', racer.id)) || helmet)}"${racer && !own ? `${G.picAttr('drivers', racer.id)} data-pic-none="${esc(helmet)}"` : ''}`,
      color = racer && /^#[0-9a-f]{6}$/i.test(String(racer.color || '')) ? String(racer.color) : 'var(--drp-' + lane.toLowerCase() + ')';
    return `<article class="drh-seat ${lane}${need ? ' need' : ''}"><div class="drh-seathead">${tile(lane, true)}<div><div class="drh-eye">${eye}${plan && plan.chooser === plan.lanes?.[lane] && plan.chooser && !plan.bye ? ' · lane choice' : ''}</div><h3>${r.driverId ? esc(G.racerName(d, r.driverId)) : 'Choose a racer'}</h3><p>${car ? `${num ? `<i class="drh-num" style="background:${esc(color)}">${esc(num)}</i>` : ''}${esc(G.carName(car as SF.Slotcar))}` : `<span class="amber">${icon('alert', 15)} No car chosen</span>`}</p>${chips.length ? `<div class="drh-chips">${chips.join('')}</div>` : ''}${v.display || v.live ? '' : `<div class="drh-act"><button type="button" class="btn${r.driverId ? '' : ' primaryish'}" data-h-racer="${i}">${icon('users', 15)} ${r.driverId ? 'Change racer' : 'Choose a racer'}</button><button type="button" class="btn${r.carId ? '' : ' primaryish'}" data-h-car="${i}">${icon('car', 15)} ${r.carId ? 'Browse cars' : 'Choose a car'}</button>${bracket && car ? `<button type="button" class="btn" data-h-dial="${i}">Change dial-in</button>` : ''}${need && v.rows.length === 2 && ALONE.includes(v.opts.kind) ? `<button type="button" class="btn" data-h-alone="${i}">Run ${lane === 'L' ? 'the other car' : 'Left'} alone</button>` : ''}</div>`}</div></div><img class="drh-helmet" ${face} alt="">${need || v.display ? '' : `<span class="drh-tick" role="img" aria-label="Ready">${icon('check', 14)}</span>`}</article>`;
  }
  function vsText(v: View) {
    const p = v.plans[0];
    if (v.display) return '';
    if (p && p.chooser) return `Lane choice: ${esc(nameOfPlan(v, p.chooser))}`;
    const k = v.live ? String(v.live.ses.step()) : v.opts.kind;
    return k === 'testTune' ? 'No winner is kept' : k === 'qualifying' || k === 'proxy' ? 'The best pass counts' : '';
  }
  function startCard(v: View) {
    const d = v.d,
      { bad, know } = v.checks;
    if (!d.setups.length && !v.live)
      return `<section class="drh-start"><div class="drh-top"><h2>Start a session</h2></div><p class="drp-line">Make a race setup first: the kind of session, the strip and the rules in one. The setup guide walks you through it.</p><div class="row">${v.display ? '' : `<button type="button" class="btn primary" data-h-guide>Open the setup guide</button><button type="button" class="btn" data-h-go="setup">Race Setup</button>`}</div></section>`;
    const plan = v.plans[0],
      kind = v.live ? String(v.live.ses.step() || v.opts.kind) : v.opts.kind,
      strip = v.strip ? D.stripOf(v.strip) : null,
      cls: string[] = v.setup && Array.isArray(v.setup.classes) ? v.setup.classes : [],
      clsText = cls.length ? cls.map(id => G.className(d, id)).join(', ') : 'Every class';
    const chip = (t: string, sub = '') => `<span class="drh-chip"><b>${t}</b>${sub ? ` ${sub}` : ''}</span>`;
    const chips = v.display
      ? `${chip(esc(G.PHASE[kind] || ''))}${plan ? chip(esc(plan.label.split(' · ').slice(1).join(' · '))) : ''}${v.strip ? chip(esc(v.strip.name)) : ''}`
      : `${
          v.live
            ? chip(esc(v.live.ses.state.name || ''), esc(G.PHASE[kind] || ''))
            : `<label class="drh-pick">${icon('racesetups', 15)}<select data-h-setup aria-label="Race setup">${d.setups.map(s => `<option value="${esc(s.id)}"${v.setup && s.id === v.setup.id ? ' selected' : ''}>${esc((s as Rec).name || 'Race setup')}</option>`).join('')}</select></label>${chip(esc(G.PHASE[kind] || ''))}`
        }${plan && v.live ? chip(esc(plan.label.split(' · ').slice(1).join(' · '))) : ''}${chip(esc(clsText))}${strip ? chip(esc(v.strip!.name), `${G.scaleName(strip.scale)} · ${G.distName(strip.timedFt)}`) : ''}`;
    const many = !v.live && !v.display && v.setup && MANY.includes(v.opts.kind);
    const entrants = many
      ? `<div class="drh-entries"><span class="drp-eye">Entrants <b>${v.rows.length}</b></span>${v.rows.map((r, i) => `<span class="drh-entry${r.driverId && r.carId ? '' : ' need'}"><button type="button" class="drh-who" data-h-racer="${i}" title="Choose the racer">${r.driverId ? esc(G.short(G.racerName(d, r.driverId))) : 'No racer'}</button>${r.carId ? esc(G.carNameOf(d, r.carId)) : 'no car'}${v.rows.length > 1 ? `<button type="button" data-h-drop="${i}" aria-label="Take ${esc(G.racerName(d, r.driverId))} out">✕</button>` : ''}</span>`).join('')}<button type="button" class="btn small" data-h-add>${icon('plus', 14)} Add entrants</button></div>`
      : '';
    const ready = v.live
      ? `<span class="drh-ready ok"><i></i>The race is open</span>`
      : `<button type="button" class="drh-ready ${bad.length ? 'bad' : 'ok'}" data-h-check><i></i>${bad.length ? `Not ready · <em>${bad.length} to fix</em>` : `Ready to start${know.length ? ` · <em>${know.length} to know</em>` : ''}`} · Check ▾</button>`;
    const go = v.display
      ? `<div class="drh-soon" role="status"><b><i></i>Starting soon</b><small>${G.many(LANES.filter(l => v.pair[l] && v.pair[l]!.driverId).length, 'racer')} on the line</small></div>`
      : v.live
        ? `<button type="button" class="btn primary drh-go" data-h-go="race">${icon('flag', 18)} To the race</button>`
        : `<button type="button" class="btn primary drh-go" id="start" data-h-start${bad.length ? ' disabled' : ''}>${icon('flag', 18)} ${['testTune', 'match'].includes(v.opts.kind) && v.rows.length <= 2 ? (v.rows.length > 1 ? 'Start pair' : 'Start pass') : 'Start session'}</button>`;
    return `<section class="drh-start" id="drh-start"><div class="drh-top"><h2>${v.display || v.live ? 'Next pair' : 'Start a session'}</h2>${chips}<span class="sp"></span>${v.display ? '' : `<span class="drh-tree">${icon('lights', 15)} ${treeWords(v.profile)}</span>`}</div><div class="drh-pair${D.laneIds(v.strip).length < 2 ? ' one' : ''}">${seatHtml(v, 'L')}${D.laneIds(v.strip).length < 2 ? '' : `<div class="drh-vs"><b>VS</b><small>${vsText(v)}</small></div>${seatHtml(v, 'R')}`}</div>${entrants}<div class="drh-foot">${v.display ? '' : ready}<span class="drp-line">${rulesWords(v)}${v.display || !v.profile.shotClockMs ? '' : ` · shot clock <b class="num">${Math.floor(v.profile.shotClockMs / 6e4)}:${String(Math.round((v.profile.shotClockMs % 6e4) / 1e3)).padStart(2, '0')}</b>`}</span><span class="sp"></span>${go}</div></section>`;
  }

  // ---- the cards ----
  interface Card {
    key: string;
    name: string;
    note: string;
    icon: string;
    w: number;
    /** drawn by the second screen too */
    crowd?: boolean;
    draw: (v: View) => { body: string; sub?: string; foot?: string; cls?: string } | null;
  }
  const here = (v: View) => v.d.passes.filter(p => !v.strip || p.trackId === v.strip.id);
  const pairList = (v: View) => LANES.map(l => ({ l, r: v.pair[l] })).filter((x): x is { l: Lane; r: Row } => !!(x.r && x.r.driverId));
  const line = (t: string) => ({ body: `<p class="drp-line">${t}</p>` });
  const classOfPair = (v: View) => {
    const cls = pairList(v).map(x => String((G.byId(v.d.cars, x.r.carId) as Rec | null)?.raceClass || ''));
    return cls[0] || (v.setup && Array.isArray(v.setup.classes) && v.setup.classes[0]) || '';
  };
  const spark = (pts: number[], nowAt: number | null) => {
    const W = 360,
      H = 46,
      lo = Math.min(...pts) - 2,
      hi = Math.max(...pts) + 2,
      x = (i: number) => (i / (pts.length - 1)) * W,
      y = (p: number) => H - 4 - ((p - lo) / (hi - lo)) * (H - 10),
      path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p).toFixed(1)}`).join('');
    return `<svg class="drh-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="${path}L${W} ${H}L0 ${H}Z"/><path class="l" d="${path}"/>${nowAt === null ? '' : `<line x1="${(nowAt * W).toFixed(1)}" x2="${(nowAt * W).toFixed(1)}" y1="0" y2="${H}"/>`}</svg>`;
  };
  const CARDS: Card[] = [
    {
      key: 'record',
      name: 'Record to beat',
      note: 'The ET record of the class on this strip, and what the pair has done',
      icon: 'star',
      w: 1,
      crowd: true,
      draw: v => {
        const cls = classOfPair(v),
          books = RecordPage.books(v.d).filter(b => !v.strip || b.trackId === v.strip.id),
          b = books.find(x => x.classId === cls && x.et.now) || books.find(x => x.et.now);
        if (!b || !b.et.now)
          return { ...line('No record yet. It takes a clean pass and a second one that backs it up at the same event.'), cls: 'gold' };
        const p = b.et.now.pass,
          back = b.et.now.backup!;
        return {
          cls: 'gold',
          sub: `${esc(G.className(v.d, b.classId))} · ${esc(G.stripName(v.d, b.trackId))}`,
          body: `<div class="drh-record"><div><span>Elapsed time</span><b class="num">${et(b.et.now.value)}</b><small><b>${esc(G.racerName(v.d, p.driverId))}</b> · ${esc(G.day(p.date))}${v.display ? '' : ` · backed up ${et(back.etUs)}`}</small></div>${b.speed.now ? `<div class="r"><span>Speed</span><b class="num">${G.speed(b.speed.now.value)}</b><small>${G.speedUnit()}${v.display ? '' : ` · scale ${G.scaleSpeed(b.speed.now.value, G.stripScale(v.d, b.trackId))}`}</small></div>` : ''}</div>${
            v.display
              ? ''
              : pairList(v)
                  .map(x => {
                    const best = F.figures(here(v).filter(q => q.driverId === x.r.driverId && q.classId === b.classId)).bestEtUs;
                    return `<div class="drh-line ${x.l}"><span><b>${esc(G.racerName(v.d, x.r.driverId))}</b> · PB</span><b class="num">${et(best)}</b><span class="num">${best ? (best <= b.et.now!.value ? 'record' : G.gap(best, b.et.now!.value)) : ''}</span></div>`;
                  })
                  .join('')
          }`,
          foot: v.display ? '' : `A new record counts when it is <b>backed up within ${b.pct} %</b> at the same event.`
        };
      }
    },
    {
      key: 'deck',
      name: 'On deck',
      note: 'The pair on the line and the ones after it',
      icon: 'lines',
      w: 1,
      crowd: true,
      draw: v => {
        const list = v.display ? v.plans.slice(1, 4) : v.plans.slice(0, 4),
          TAG = ['On the line', 'On deck', 'In the hole', 'Then'];
        if (!list.length)
          return line(v.display ? 'The next pairs show here.' : 'The next pairs show here as soon as everybody has a racer and a car.');
        return {
          sub: v.plans[0] ? esc(String(v.plans[0].label).split(' · ').slice(0, 2).join(' · ')) : '',
          body: list
            .map((p, i) => {
              const k = v.display ? i + 1 : i,
                n = (l: Lane) => esc(G.short(nameOfPlan(v, p.lanes[l]) || (p.bye ? 'Bye' : '')));
              return `<div class="drh-deck${k ? '' : ' now'}"><span><b>${TAG[k]}</b><small>${esc(String(p.label).split(' · ').slice(-2).join(' · '))}</small></span><b class="L">${n('L')}</b><i>vs</i><b class="R">${n('R')}</b></div>`;
            })
            .join('')
        };
      }
    },
    {
      key: 'dials',
      name: 'Dial-in board',
      note: 'Dial-ins, the last ET against them, and the advice',
      icon: 'clock',
      w: 1,
      draw: v => {
        const effect = F.temperature(here(v)),
          trackC = v.conditions ? v.conditions.trackC : null;
        const rows = (v.live ? v.live.ses.state.entrants : v.rows)
          .map((r: Rec) => {
            const car = G.byId(v.d.cars, r.carId) as Rec | null,
              list = here(v).filter(p => p.carId === r.carId),
              last = list.filter(F.clean).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0],
              dial = ok(r.dialUs) ? r.dialUs : D.dialOf(car),
              a = F.dialAdvice(list, { trackC, usPerC: effect.usPerC });
            return { name: G.racerName(v.d, r.driverId), dial, last: last ? last.etUs! : null, a };
          })
          .filter((x: Rec) => x.dial || x.a)
          .slice(0, 6);
        if (!rows.length)
          return line('Give a car a dial-in (Database › Cars) or let it make a pass. The advice is the average of its last clean passes.');
        return {
          sub: v.strip ? esc(v.strip.name) : '',
          body: `<table><thead><tr><th>Racer</th><th class="n">Dial-in</th><th class="n">Last ET</th><th class="n">±</th><th class="n">Advice</th></tr></thead><tbody>${rows
            .map((x: Rec) => {
              const diff = x.dial && x.last ? x.last - x.dial : null,
                gap = diff === null ? '–' : G.gap(x.last, x.dial);
              return `<tr><td>${esc(G.short(x.name))}</td><td class="n">${et(x.dial)}</td><td class="n${ok(diff) && diff < 0 ? ' red' : ''}">${et(x.last)}</td><td class="n${ok(diff) && diff < 0 ? ' red' : ''}">${gap}</td><td class="n blue">${x.a ? et(x.a.us) : '–'}</td></tr>`;
            })
            .join('')}</tbody></table>`,
          foot: `Advice: the average of the last clean passes${effect.usPerC !== null && trackC !== null ? ', moved for the track temperature' : ''}. The racer sets the dial-in.`
        };
      }
    },
    {
      key: 'lanes',
      name: 'Lane advantage',
      note: 'The average ET and the wins of both lanes',
      icon: 'balance',
      w: 1,
      draw: v => {
        const l = F.lanes(here(v)) as Rec;
        if (!l.L || !l.R || !ok(l.L.avgEtUs) || !ok(l.R.avgEtUs))
          return line('The averages of both lanes show here after some passes in each.');
        const slow = Math.max(l.L.avgEtUs, l.R.avgEtUs),
          wins = (l.L.wins || 0) + (l.R.wins || 0),
          gap = ok(l.gapUs) ? l.gapUs : null, // (car by car: a quick car that always runs left says nothing about the lane)
          quick = l.quicker === 'L' ? 'Left' : 'Right';
        const bar = (k: Lane) => {
          const x = l[k],
            pc = wins ? Math.round((100 * x.wins) / wins) : 0;
          return `<div class="drh-lanebar ${k}">${tile(k)}<div><p><i style="width:${((100 * x.avgEtUs) / slow).toFixed(1)}%"></i><b class="num">${et(x.avgEtUs)}</b><span>avg ET</span></p><p><i style="width:${pc}%"></i><b class="num">${pc} %</b><span>${G.many(x.wins, 'win')}</span></p></div></div>`;
        };
        return {
          sub: v.strip ? esc(v.strip.name) : '',
          body: `${bar('L')}${bar('R')}<div class="drh-gap">${gap === null ? '<span>No car ran in both lanes yet, so the lanes cannot be compared.</span>' : `<b class="num">${et(gap)}</b><span>${gap < 500 ? 'The lanes are as good as equal.' : `${quick} is quicker, compared car by car.`}</span>`}</div>`,
          foot: 'Passes with a red light, a deslot or a breakout are left out of the averages.'
        };
      }
    },
    {
      key: 'last',
      name: 'Last event',
      note: 'Who won, low ET, top speed and best light',
      icon: 'flag',
      w: 1,
      draw: v => {
        const e = v.d.events.filter(x => x.status === 'done').sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
        if (!e) return line('The winner and the best figures of your last event show here.');
        const mine = v.d.passes.filter(p => p.eventId === e.id),
          f = F.figures(mine),
          w = Array.isArray(e.results) ? e.results[0] : null,
          heads = [e.ladder, e.koth, e.match].some(Boolean),
          light = mine
            .filter(F.counts)
            .filter(p => ok(p.rtUs) && p.rtUs >= 0)
            .sort((a, b) => a.rtUs! - b.rtUs!)[0];
        const small = (t: string, x: string, who: unknown, tone = '') =>
          `<div><span>${t}</span><b class="num ${tone}">${x}</b><small>${esc(who || '')}</small></div>`;
        return {
          sub: `${esc(e.name || '')} · ${esc(G.day(e.date))}`,
          body: `${w && heads ? `<div class="drh-winner">${icon('championship', 24)}<div><b>${esc(w.driverName || '')}</b><small>${esc(w.carName || G.className(v.d, w.classId))} · winner</small></div><span class="num">${et(F.figures(mine.filter(p => p.entryId === w.entryId)).bestEtUs)}</span></div>` : ''}<div class="drh-three">${small('Low ET', et(f.bestEtUs), f.best && G.racerName(v.d, f.best.driverId))}${small('Top speed', G.speed(f.bestSpeedMmps), f.fastest && `${G.racerName(v.d, f.fastest.driverId)} · ${G.speedUnit()}`)}${small('Best R/T', rt(f.bestRtUs), light && G.racerName(v.d, light.driverId), 'purple')}</div><button type="button" class="btn small" data-h-event="${esc(e.id)}">Open the event</button>`,
          foot: `${G.many((e.entries || []).length, 'entrant')} · <b>${G.many(f.holeshotWins, 'holeshot win')}</b>, ${G.many(f.redLights, 'red light')}`
        };
      }
    },
    {
      key: 'bests',
      name: 'Personal bests',
      note: 'What the two racers of the pair did on this strip',
      icon: 'gauge',
      w: 1,
      draw: v => {
        const two = pairList(v);
        if (!two.length) return line('Choose the racers of the pair: their bests on this strip show here.');
        const f = two.map(x => ({ ...x, f: F.figures(here(v).filter(p => p.driverId === x.r.driverId)) }));
        const a = f[0].f.bestEtUs,
          b = f[1] ? f[1].f.bestEtUs : null,
          gap = a && b ? Math.abs(a - b) : null;
        return {
          sub: v.strip ? esc(v.strip.name) : '',
          body: `<div class="drh-pbs">${f.map(x => `<div class="${x.l}"><h4>${esc(G.racerName(v.d, x.r.driverId))}</h4><b class="num${gap && x.f.bestEtUs === Math.min(a!, b!) ? ' purple' : ''}">${et(x.f.bestEtUs)}</b><dl><div><dt>Best R/T</dt><dd>${rt(x.f.bestRtUs)}</dd></div><div><dt>60 ft</dt><dd>${et(x.f.best60Us)}</dd></div><div><dt>Speed</dt><dd>${G.speed(x.f.bestSpeedMmps)} ${G.speedUnit()}</dd></div><div><dt>Avg R/T</dt><dd>${rt(x.f.avgRtUs)}</dd></div></dl></div>`).join('')}</div>`,
          foot:
            gap !== null && gap > 0
              ? `${esc(G.racerName(v.d, f[a! < b! ? 0 : 1].r.driverId))} is <b class="num">${et(gap)} s</b> quicker on ET.`
              : ''
        };
      }
    },
    {
      key: 'weather',
      name: 'Weather',
      note: 'The conditions you typed in, and the simulated track of tonight',
      icon: 'weather',
      w: 1,
      draw: v => {
        const c = v.conditions,
          w = v.setup ? (G.byId(v.d.trackweather, v.setup.trackWeather) as Rec | null) : null,
          today = here(v)
            .filter(p => isToday(p.date, v.now))
            .map(p => +new Date(String(p.date)))
            .sort((a, b) => a - b),
          start = today[0] || (c && c.at ? +new Date(c.at) : +v.now),
          total = Math.max(180, Math.round(((G.numOf(w && w.hours) ?? 3) * 60) / 10) * 10),
          min = Math.max(0, Math.min(total, (+v.now - start) / 60000)),
          perHour = today.length > 5 && min > 20 ? Math.round((today.length / min) * 60) : (G.numOf(w && w.passesPerHour) ?? 40),
          prep = c && c.prepAt ? (+new Date(c.prepAt) - start) / 60000 : null,
          curve = F.grip({
            passesPerHour: perHour,
            minutes: total,
            step: 10,
            trackC: c && ok(c.trackC) ? c.trackC : w ? DragSystems.tempAt(w, min) : null,
            preps: prep !== null ? [Math.max(0, prep)] : []
          }).map(x => x.grip),
          rain = rainAt(w, v.now),
          at = (ms: number) => G.time(new Date(ms).toISOString()),
          ago = (x: string, u: string) => `<div><span>${x}</span><b class="num">${u}</b></div>`;
        const typed = c && (ok(c.trackC) || ok(c.airC) || ok(c.humidity));
        return {
          cls: 'sky',
          sub: typed && c!.at ? `Typed in ${G.time(c!.at)}` : 'Typed in by hand',
          body: `${rain ? `<div class="drp-note warn"><span><b>Rain delay until ${G.time(rain.until.toISOString())}.</b> Simulated: the next pair waits, no time changes.</span></div>` : ''}<div class="drh-temp"><b>${typed && ok(c!.trackC) ? c!.trackC : '–'}<small>°C</small></b><span>Track temperature${typed ? '' : ' · not typed in today'}</span></div><div class="drh-three">${ago('Air', c && ok(c.airC) ? `${c.airC} °C` : '–')}${ago('Humidity', c && ok(c.humidity) ? `${c.humidity} %` : '–')}${ago('Track prep', c && c.prep ? esc(c.prep) : '–')}</div><div class="drh-sim"><span>Simulated track tonight · grip as it rubbers in ${G.badge('Advice only', 'blue')}</span>${spark(curve, min / total)}<small><span>${at(start)}</span><span>now ${Math.round(curve[Math.min(curve.length - 1, Math.round(min / 10))])} %</span><span>${at(start + total * 60000)}</span></small></div><div class="row"><button type="button" class="btn small" data-h-cond>${typed ? 'Change' : 'Type them in'}</button><button type="button" class="btn small" data-h-prep>Track prep now</button></div>`,
          foot: 'Saved with every pass for the logbook. Never changes a time.'
        };
      }
    },
    {
      key: 'tyres',
      name: 'Tyres available',
      note: 'The tyre sets of the two cars with their simulated life',
      icon: 'gauge',
      w: 2,
      draw: v => {
        const two = pairList(v).filter(x => x.r.carId);
        if (!two.length) return line('Choose the cars of the pair: their tyre sets show here.');
        let tip = '';
        const cols = two.map(x => {
          const car = G.byId(v.d.cars, x.r.carId) as Rec,
            rows = DragCards.tyreRows(
              car,
              v.d.passes.filter(p => p.carId === car.id),
              tyreSystemOf(v.d, car, v.setup)
            );
          const on = rows.find(r => r.on);
          if (on && ['near', 'worn'].includes(on.sim.state))
            tip = `The ${esc(on.compound || 'mounted')} set of ${esc(G.racerName(v.d, x.r.driverId))} is at <b>${on.sim.used} % of its life</b>. `;
          return `<div><p>${tile(x.l)} <b>${esc(G.carName(car as SF.Slotcar))}</b> <span>${esc(G.short(G.racerName(v.d, x.r.driverId)))}</span></p><div class="drh-sets">${
            rows.length
              ? rows
                  .slice(0, 4)
                  .map(
                    (r, i) =>
                      `<div class="${r.on ? 'on' : ''}"><b>Set ${'ABCD'[i]} · ${esc(r.compound || '–')}</b>${r.on ? '<em>on</em>' : ''}<small class="num ${r.sim.state === 'good' || r.sim.state === 'new' ? '' : 'amber'}">${r.sim.state === 'new' ? 'new' : `${r.sim.used} % used`} · ${G.many(r.sim.passes, 'pass', 'passes')}</small>${G.meter(r.sim.used, r.sim.state === 'near' || r.sim.state === 'worn' ? 'near' : '')}</div>`
                  )
                  .join('')
              : '<span class="drp-line">No tyre sets yet. Add them to the car in Database › Cars.</span>'
          }</div></div>`;
        });
        return {
          sub: 'This pair · simulated life',
          body: `<div class="drh-tyres">${cols.join('')}</div>`,
          foot: `${tip}Display and advice only.`
        };
      }
    },
    {
      key: 'glance',
      name: 'At a glance',
      note: 'How much was raced here',
      icon: 'info',
      w: 1,
      draw: v => {
        const f = F.figures(v.d.passes),
          month = v.d.passes.filter(p => String(p.date).slice(0, 7) === v.now.toISOString().slice(0, 7)).length,
          far = v.d.passes
            .filter(p => ok(p.etUs) && p.etUs > 0)
            .reduce(
              (s, p) => s + (D.stripOf(G.byId(v.d.strips, p.trackId) as Rec | null).timedFt * 304.8) / G.stripScale(v.d, p.trackId),
              0
            );
        return {
          sub: 'All time',
          body: G.figs([
            G.fig('Events', String(v.d.events.filter(e => e.status === 'done').length)),
            G.fig('Passes', String(f.all), `${month} this month`),
            G.fig('Distance', far >= 1e6 ? `${(far / 1e6).toFixed(2)} km` : `${(far / 1000).toFixed(0)} m`, 'under power'),
            G.fig('Red lights', G.pct(f.redPct, 1))
          ])
        };
      }
    },
    {
      key: 'recent',
      name: 'Recent events',
      note: 'The last five, with their winner',
      icon: 'database',
      w: 1,
      draw: v => {
        const list = v.d.events
          .filter(e => e.status === 'done')
          .sort((a, b) => String(b.date).localeCompare(String(a.date)))
          .slice(0, 5);
        if (!list.length) return line('Your events show here after they are raced.');
        return {
          body: `<ul class="drh-list">${list.map(e => `<li><button type="button" data-h-event="${esc(e.id)}"><b>${esc(e.name || '')}</b><span>${esc(G.day(e.date, { day: 'numeric', month: 'short' }))} · ${esc(G.PHASE[String(e.kind)] || '')}</span><em>${[e.ladder, e.koth, e.match].some(Boolean) && e.results && e.results[0] ? esc(G.short(String(e.results[0].driverName || ''))) : ''}</em></button></li>`).join('')}</ul>`
        };
      }
    },
    {
      key: 'quickest',
      name: 'Quickest this week',
      note: 'The best clean ETs of the last seven days on this strip',
      icon: 'bolt',
      w: 1,
      draw: v => {
        const from = +v.now - 7 * 864e5,
          best = new Map<string, Pass>();
        for (const p of here(v).filter(F.clean))
          if (
            +new Date(String(p.date)) >= from &&
            ok(p.etUs) &&
            (!best.has(p.driverId || '') || p.etUs < best.get(p.driverId || '')!.etUs!)
          )
            best.set(p.driverId || '', p);
        const list = [...best.values()].sort((a, b) => a.etUs! - b.etUs!).slice(0, 6);
        if (!list.length) return line('Nobody made a clean pass here in the last seven days.');
        return {
          sub: v.strip ? esc(v.strip.name) : '',
          body: `<table><tbody>${list.map((p, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(G.racerName(v.d, p.driverId))}</b></td><td class="n${i ? '' : ' purple'}">${et(p.etUs)}</td><td class="n">${G.speed(p.speedMmps)}</td></tr>`).join('')}</tbody></table>`
        };
      }
    },
    {
      key: 'records',
      name: 'Records per strip',
      note: 'Every ET record that is held',
      icon: 'star',
      w: 1,
      draw: v => {
        const list = RecordPage.books(v.d)
          .filter(b => b.et.now)
          .slice(0, 6);
        if (!list.length) return line('No record is held yet.');
        return {
          cls: 'gold',
          body: `<table><tbody>${list.map(b => `<tr><td><b>${esc(G.className(v.d, b.classId))}</b><small>${esc(G.stripName(v.d, b.trackId))}</small></td><td>${esc(G.short(G.racerName(v.d, b.et.now!.pass.driverId)))}</td><td class="n gold"><b>${et(b.et.now!.value)}</b></td></tr>`).join('')}</tbody></table>`
        };
      }
    },
    {
      key: 'top',
      name: 'Top racers',
      note: 'The most pairs won this year',
      icon: 'users',
      w: 1,
      draw: v => {
        const y = String(v.now.getFullYear()),
          by = new Map<string, Pass[]>();
        for (const p of v.d.passes) if (p.driverId && String(p.date).startsWith(y)) by.set(p.driverId, [...(by.get(p.driverId) || []), p]);
        const list = [...by]
          .map(([id, a]) => ({ id, f: F.figures(a) }))
          .filter(x => x.f.wins)
          .sort((a, b) => b.f.wins - a.f.wins)
          .slice(0, 6);
        if (!list.length) return line('The racers with the most wins show here.');
        return {
          sub: y,
          body: `<table><thead><tr><th>Racer</th><th class="n">Wins</th><th class="n">Pairs</th><th class="n">Avg R/T</th></tr></thead><tbody>${list.map(x => `<tr><td><b>${esc(G.racerName(v.d, x.id))}</b></td><td class="n">${x.f.wins}</td><td class="n">${x.f.pairs}</td><td class="n">${rt(x.f.avgRtUs)}</td></tr>`).join('')}</tbody></table>`
        };
      }
    },
    {
      key: 'service',
      name: 'Service due',
      note: 'Cars that need servicing, by their passes',
      icon: 'cog',
      w: 1,
      draw: v => {
        const list = CarStats.dueList({
          cars: v.d.cars as never,
          name: (c: unknown) => G.carName(c as SF.Slotcar),
          picture: () => '',
          soon: 10
        }) as Rec[];
        if (!list.length) return line('No car is due. The service interval is set per car, in passes.');
        return {
          body: `<ul class="drh-list">${list
            .slice(0, 5)
            .map(
              x =>
                `<li><button type="button" data-h-carcard="${esc(x.carId)}"><b>${esc(x.name)}</b><span>${x.left > 0 ? `in ${G.many(x.left, 'pass', 'passes')}` : 'due now'}</span></button></li>`
            )
            .join('')}</ul>`
        };
      }
    },
    {
      key: 'h2h',
      name: 'Head to head',
      note: 'How often the two racers of the pair met, and who won',
      icon: 'parallel',
      w: 1,
      draw: v => {
        const two = pairList(v);
        if (two.length < 2) return line('Choose two racers: their pairs against each other show here.');
        const [a, b] = two.map(x => x.r.driverId),
          h = StatsPage.versus(
            v.d.passes.filter(p => p.driverId === a),
            v.d.passes,
            a
          ).find(x => x.key === b),
          wins = h ? [h.won, h.met - h.won] : [0, 0];
        return {
          body: `<div class="drh-h2h"><div class="L"><b class="num">${wins[0]}</b><span>${esc(G.racerName(v.d, a))}</span></div><i>:</i><div class="R"><b class="num">${wins[1]}</b><span>${esc(G.racerName(v.d, b))}</span></div></div>`,
          foot: `${G.many(wins[0] + wins[1], 'pair')} with a winner.`
        };
      }
    },
    {
      key: 'series',
      name: 'Series',
      note: 'The first five of the newest series',
      icon: 'championship',
      w: 1,
      draw: v => {
        const s = (v.setup && (G.byId(v.d.series, v.setup.series) as Rec | null)) || (v.d.series[v.d.series.length - 1] as Rec | undefined);
        if (!s) return line('Make a series in Race Setup › Series: the standings show here.');
        const rounds = DragSystems.roundsOf(v.d, s),
          rows = DragSystems.table(rounds, Number(s.best) || 0).slice(0, 5);
        return {
          sub: `${esc(s.name)} · ${G.many(rounds.length, 'round')}`,
          body: rows.length
            ? `<table><tbody>${rows.map(r => `<tr><td class="num">${r.place}</td><td><b>${esc(G.racerName(v.d, r.id))}</b></td><td class="n"><b>${r.total}</b></td></tr>`).join('')}</tbody></table>`
            : '<p class="drp-line">No round raced yet.</p>'
        };
      }
    },
    {
      key: 'planned',
      name: 'Planned events',
      note: 'The events that are waiting, with who is checked in',
      icon: 'flag',
      w: 1,
      draw: v => {
        const list = v.d.events
          .filter(e => e.status === 'planned')
          .sort((a, b) => String(a.date).localeCompare(String(b.date)))
          .slice(0, 5);
        if (!list.length) return line('Plan an event in Race Setup › Events: check the racers in before the night starts.');
        return {
          body: `<ul class="drh-list">${list.map(e => `<li><button type="button" data-h-plan="${esc(e.id)}"><b>${esc(e.name || '')}</b><span>${esc(G.day(e.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</span><em>${(e.entries || []).filter((x: Rec) => x.checkedIn).length} of ${(e.entries || []).length} in</em></button></li>`).join('')}</ul>`
        };
      }
    },
    {
      key: 'rules',
      name: 'Rules of this session',
      note: 'The rule profile in plain words',
      icon: 'shield',
      w: 1,
      draw: v => ({
        sub: esc(v.profile.name),
        body: `<ul class="drh-rules">${([] as string[])
          .concat(P.describe(v.profile) as never)
          .slice(0, 5)
          .map(t => `<li>${esc(t)}</li>`)
          .join('')}</ul>`
      })
    }
  ];
  const DEFAULT = ['record', 'deck', 'dials', 'lanes', 'last', 'bests', 'weather', 'tyres'];
  // the cards of Home as they were chosen: [{ k, w }] in order; a card that does not exist any more is left out
  function cardsOf(saved: unknown): { k: string; w: number }[] {
    const list = Array.isArray(saved) ? saved : DEFAULT.map(k => ({ k }));
    const seen = new Set<string>();
    return list
      .map((x: unknown) => x as { k?: unknown; w?: unknown })
      .filter(x => x && CARDS.some(c => c.key === x.k) && !seen.has(String(x.k)) && !!seen.add(String(x.k)))
      .map(x => ({ k: String(x.k), w: [1, 2, 3].includes(Number(x.w)) ? Number(x.w) : CARDS.find(c => c.key === x.k)!.w }));
  }
  function cardHtml(v: View, k: string, w: number) {
    const c = CARDS.find(x => x.key === k)!;
    let x: ReturnType<Card['draw']>;
    try {
      x = c.draw(v);
    } catch (err) {
      console.error('Home card ' + k, err);
      x = line('This card could not be drawn.');
    }
    if (!x) return '';
    return `<section class="drp-card drh-card${x.cls ? ' ' + x.cls : ''}" data-card="${k}" style="--w:${w}"><header>${icon(c.icon, 17)}<h3>${esc(c.name)}</h3>${x.sub ? `<span class="drp-right drp-sub">${x.sub}</span>` : ''}</header><div class="drh-body">${x.body}</div>${x.foot ? `<footer>${x.foot}</footer>` : ''}</section>`;
  }

  // ---- choosing: a racer or a car from a list with a search ----
  function pick(
    o: { title: string; many?: boolean; items: { id: string; name: string; sub: string; pic: string; used?: string }[]; add?: string },
    done: (ids: string[]) => void
  ) {
    G.css();
    const dlg = document.createElement('dialog');
    dlg.className = 'appdlg drp-dlg drh-pickdlg';
    dlg.setAttribute('aria-label', o.title);
    let q = '';
    const chosen = new Set<string>();
    const list = () => {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean),
        hit = o.items.filter(i => words.every(w => `${i.name} ${i.sub}`.toLowerCase().includes(w)));
      return hit.length
        ? hit
            .map(
              i =>
                `<button type="button" data-pick="${esc(i.id)}" aria-pressed="${chosen.has(i.id)}"${i.used ? ' disabled' : ''}>${i.pic}<span><b>${esc(i.name)}</b><small>${esc(i.used || i.sub)}</small></span></button>`
            )
            .join('')
        : `<p class="drp-line">${o.items.length ? 'Nothing found.' : 'Nothing here yet.'}</p>`;
    };
    dlg.innerHTML = `<header class="drp-dhead"><div><h3>${esc(o.title)}</h3></div><button type="button" class="btn" data-dclose aria-label="Close">✕</button></header><div class="drp-dbody"><input type="search" placeholder="Search" aria-label="Search" data-q><div class="drh-picks">${list()}</div></div><footer class="drp-dfoot">${o.add ? `<button type="button" class="btn" data-new>${esc(o.add)}</button>` : ''}<span class="sp" style="flex:1"></span><button type="button" class="btn" data-dclose>Cancel</button>${o.many ? '<button type="button" class="btn primary" data-ok disabled>Add</button>' : ''}</footer>`;
    const close = () => {
      dlg.close();
      dlg.remove();
    };
    dlg.addEventListener('cancel', close);
    dlg.oninput = e => {
      q = (e.target as HTMLInputElement).value;
      dlg.querySelector('.drh-picks')!.innerHTML = list();
      G.loadPictures(dlg);
    };
    dlg.onclick = e => {
      const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.dclose !== undefined) return close();
      if (b.dataset.new !== undefined) {
        close();
        return done(['+']);
      }
      if (b.dataset.ok !== undefined) {
        close();
        return done([...chosen]);
      }
      const id = b.dataset.pick;
      if (!id) return;
      if (!o.many) {
        close();
        return done([id]);
      }
      if (chosen.has(id)) chosen.delete(id);
      else chosen.add(id);
      b.setAttribute('aria-pressed', String(chosen.has(id)));
      const okb = dlg.querySelector('[data-ok]') as HTMLButtonElement;
      okb.disabled = !chosen.size;
      okb.textContent = chosen.size ? `Add ${chosen.size}` : 'Add';
    };
    document.body.appendChild(dlg);
    dlg.showModal();
    G.loadPictures(dlg);
    (dlg.querySelector('[data-q]') as HTMLElement).focus();
  }
  // (a photo that was shown before is there at once, and read again: it may have been changed or taken away since)
  const carPic = (c: Rec) => {
    if (typeof c.picture === 'string' && c.picture) return `<img src="${esc(c.picture)}" alt="">`;
    const drawn = Garage.carSvg(
        Garage.carColors(c as never, c.colour ? [c.colour] : undefined),
        Garage.numberOf(c as never, ''),
        c.id + 'pk'
      ),
      seen = G.picSeen('slotcars', c.id);
    if (!seen) return `<i${G.picAttr('slotcars', c.id)}>${drawn}</i>`;
    const none = 'data:image/svg+xml,' + encodeURIComponent(drawn.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
    return `<img src="${esc(seen)}"${G.picAttr('slotcars', c.id)} data-pic-none="${esc(none)}" alt="">`;
  };
  const racerPic = (r: Rec) => {
    if (typeof r.avatar === 'string' && r.avatar) return `<img src="${esc(r.avatar)}" alt="">`;
    const none = `avatars/Lane${Garage.helmetOf(r as never)}.png`;
    return `<img src="${esc(G.picSeen('drivers', r.id) || none)}"${G.picAttr('drivers', r.id)} data-pic-none="${esc(none)}" alt="">`;
  };
  const carSub = (d: Data, c: Rec) => {
    const f = F.figures(d.passes.filter(p => p.carId === c.id));
    return [c.raceClass ? G.className(d, c.raceClass) : 'No class', f.bestEtUs ? `best ${et(f.bestEtUs)}` : 'no passes yet'].join(' · ');
  };
  // the car a racer ran last, else the one they own
  const carOf = (d: Data, driverId: string, taken: string[]) => {
    const last = d.passes.filter(p => p.driverId === driverId && p.carId).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0],
      id = (last && last.carId) || (d.cars.find(c => (c as Rec).owner === driverId || (c as Rec).driver === driverId) || { id: '' }).id;
    return id && !taken.includes(id) && G.byId(d.cars, id) ? id : '';
  };

  function editConditions(now: Conditions | null, done: (c: Conditions) => void) {
    return G.editor({
      eye: 'Weather',
      title: 'Conditions now',
      icon: 'weather',
      tone: '#4b8ff0',
      lead: () =>
        'Read them from a thermometer and type them in. They are saved with every pass and feed the dial-in advice. They never change a time.',
      value: { trackC: now?.trackC ?? '', airC: now?.airC ?? '', humidity: now?.humidity ?? '', prep: now?.prep ?? '' },
      fields: [
        { key: 'trackC', label: 'Track temperature', type: 'num', unit: '°C', min: -20, max: 80, step: 1 },
        { key: 'airC', label: 'Air temperature', type: 'num', unit: '°C', min: -20, max: 60, step: 1 },
        { key: 'humidity', label: 'Humidity', type: 'num', unit: '%', min: 0, max: 100, step: 1 },
        { key: 'prep', label: 'Track prep', hint: 'What was put on the start area, and when.', type: 'text', placeholder: 'Compound 19:40' }
      ],
      save: async v => {
        const c: Conditions = {
          trackC: G.numOf(v.trackC),
          airC: G.numOf(v.airC),
          humidity: G.numOf(v.humidity),
          prep: String(v.prep || '').trim(),
          at: new Date().toISOString(),
          ...(now && now.prepAt && v.prep === now.prep ? { prepAt: now.prepAt } : {})
        };
        await saveConditions(c);
        done(c);
      }
    });
  }
  async function saveConditions(c: Conditions) {
    const l = EventPages.liveNow();
    if (l && l.ses.setConditions) l.ses.setConditions({ trackC: c.trackC, airC: c.airC, humidity: c.humidity, prep: c.prep });
    state.settings = await api.setSettings({ dragConditions: c } as Partial<SF.Settings>);
  }
  function customize(done: () => void) {
    const now = cardsOf((state.settings as Rec).homeCards);
    const row = (k: string, w: number, on: boolean, i: number, n: number) => {
      const c = CARDS.find(x => x.key === k)!;
      return `<div class="drp-row"><div><b>${esc(c.name)}</b><small>${esc(c.note)}</small></div><div class="drp-ctl">${on ? `<button type="button" class="btn small" data-hc-up="${k}"${i ? '' : ' disabled'} aria-label="Earlier">${icon('up', 14)}</button><button type="button" class="btn small" data-hc-down="${k}"${i < n - 1 ? '' : ' disabled'} aria-label="Later">${icon('down', 14)}</button><span class="drp-seg" role="group" aria-label="Width">${[1, 2, 3].map(x => `<button type="button" data-hc-w="${k}|${x}" aria-pressed="${w === x}">${x}</button>`).join('')}</span>` : ''}<button type="button" class="drp-switch" role="switch" aria-checked="${on}" data-hc-on="${k}" aria-label="${esc(c.name)}"><i></i></button></div></div>`;
    };
    G.editor({
      eye: 'Home',
      title: 'Customize Home',
      icon: 'custom',
      value: { list: now },
      ok: 'Save',
      fields: [
        {
          key: 'list',
          label: '',
          type: 'html',
          html: v => {
            const l = v.list as { k: string; w: number }[];
            return `<div class="drp-group">On Home, in this order · width in columns</div>${l.map((x, i) => row(x.k, x.w, true, i, l.length)).join('')}<div class="drp-group">More cards</div>${CARDS.filter(
              c => !l.some(x => x.k === c.key)
            )
              .map(c => row(c.key, c.w, false, 0, 0))
              .join(
                ''
              )}<p class="drp-line" style="margin-top:12px">The picture and the welcome words on top are in App Settings › Home page.</p><button type="button" class="btn" data-hc-reset>Back to the usual cards</button>`;
          }
        }
      ],
      click: (b, v, redraw) => {
        const l = v.list as { k: string; w: number }[],
          k = b.dataset;
        const at = l.findIndex(x => x.k === (k.hcUp || k.hcDown || k.hcOn));
        if (k.hcOn) {
          if (at >= 0) l.splice(at, 1);
          else l.push({ k: k.hcOn, w: CARDS.find(c => c.key === k.hcOn)!.w });
        } else if (k.hcUp && at > 0) l.splice(at - 1, 0, l.splice(at, 1)[0]);
        else if (k.hcDown && at >= 0) l.splice(at + 1, 0, l.splice(at, 1)[0]);
        else if (k.hcW) l.find(x => x.k === k.hcW!.split('|')[0])!.w = Number(k.hcW.split('|')[1]);
        else if (k.hcReset !== undefined) v.list = cardsOf(null);
        else return false;
        redraw();
        return true;
      },
      save: async v => {
        state.settings = await api.setSettings({ homeCards: v.list } as Partial<SF.Settings>);
        done();
      }
    });
  }

  // ---- the page ----
  const art = `<svg class="drh-art" viewBox="0 0 420 170" aria-hidden="true"><g stroke-linecap="round" fill="none"><path d="M250 168 L330 12M410 168 L356 12" stroke="var(--line)" stroke-width="2"/><path d="M290 168 L338 12" stroke="#2f9fc5" stroke-width="4"/><path d="M370 168 L349 12" stroke="#76a747" stroke-width="4"/><path d="M330 168 L343 12" stroke="var(--line)" stroke-width="2" stroke-dasharray="10 8"/><path d="M322 26 H362" stroke="var(--ink)" stroke-width="4" opacity=".6"/><path d="M270 128 H398M296 78 H378" stroke="var(--line)" stroke-width="1.5"/></g><rect x="130" y="18" width="58" height="132" rx="7" fill="#0c0f13" stroke="var(--line)"/>${[0, 1].map(c => `${[30, 41].map(y => `<circle cx="${c ? 169 : 143}" cy="${y}" r="3.4" fill="#fff6d8"/><circle cx="${c ? 176 : 150}" cy="${y}" r="3.4" fill="#fff6d8"/>`).join('')}${[62, 84, 106].map(y => `<circle cx="${c ? 172 : 146}" cy="${y}" r="8.5" fill="#f2b705"/>`).join('')}<circle cx="${c ? 172 : 146}" cy="130" r="8.5" fill="#1d3b2c"/>`).join('')}</svg>`;
  let drawNo = 0;
  async function render(opts: { into?: HTMLElement | null } = {}): Promise<void> {
    G.css();
    const display = !!opts.into,
      box = opts.into || view,
      no = display ? 0 : ++drawNo,
      current = () => display || (no === drawNo && state.tab === 'home');
    let v: View;
    try {
      v = await look(display);
    } catch (x) {
      // (no line-up is drawn and none is saved: an empty one here would take the racers and cars off the lanes)
      if (!current()) return;
      box.innerHTML = `<div class="drh"><section class="drp-note warn" role="alert"><span><b>The racers and cars could not be read.</b> ${esc((x as Error).message || x)} Nothing was changed.</span>${display ? '' : '<button type="button" class="btn" data-h-again>Try again</button>'}</section></div>`;
      box.onchange = null;
      box.onclick = display
        ? null
        : (e: MouseEvent) => {
            if ((e.target as Element).closest('[data-h-again]')) void render();
          };
      return;
    }
    const d = v.d;
    if (!current()) return;
    const resume = !display && !v.live && api.getResume ? await api.getResume().catch(() => null) : null;
    if (!current()) return;
    if (!display && !v.live && typeof SetupWizard !== 'undefined' && SetupWizard.shouldShow(state.settings, { setups: d.setups.length }))
      return void SetupWizard.render(view, { tracks: d.strips, drivers: d.racers, cars: d.cars });
    // what the status lights of the main menu say about the next pair
    if (!display) {
      const rain = v.setup ? rainAt(G.byId(d.trackweather, v.setup.trackWeather) as Rec | null, v.now) : null;
      if (rain)
        v.checks.know.push({
          text: `Rain delay until ${G.time(rain.until.toISOString())}`,
          sub: 'Simulated: the schedule waits, no time changes'
        });
      state.raceCheckInput = {
        hasSetup: !!v.setup,
        setupName: v.setup ? String(v.setup.name || '') : '',
        items: [
          ...v.checks.bad.map(x => ({
            level: 'bad',
            title: x.text,
            sub: '',
            fix: x.go === 'setup' ? { go: 'setup', label: 'Open the race setup' } : { go: 'home', label: 'Show on Home' }
          })),
          ...v.checks.know.map(x => ({
            level: 'warn',
            title: x.text,
            sub: x.sub || '',
            fix:
              x.go === 'cars'
                ? { go: 'cars', label: 'Open Cars' }
                : x.go === 'classes'
                  ? { go: 'classes', label: 'Open Classes' }
                  : x.go === 'conditions'
                    ? { go: 'conditions', label: 'Type them in' }
                    : undefined
          })),
          ...(v.checks.bad.length
            ? []
            : [
                {
                  level: 'ok',
                  title: v.rows.length > 1 ? `${G.many(v.rows.length, 'racer')} with a car` : 'Racer and car ready',
                  sub: v.rows
                    .slice(0, 6)
                    .map(r => G.racerName(d, r.driverId))
                    .join(', ')
                }
              ]),
          {
            level: 'ok',
            title: `Rule profile: ${v.profile.name}`,
            sub: `${v.profile.tree === 'pro' ? 'Pro tree' : 'Full tree'}`,
            fix: { go: 'profiles', label: 'Open' }
          },
          ...(v.conditions
            ? [
                {
                  level: 'ok',
                  title: `Conditions typed in ${G.time(v.conditions.at)}`,
                  sub: [
                    ok(v.conditions.trackC) ? `Track ${v.conditions.trackC} °C` : '',
                    ok(v.conditions.airC) ? `air ${v.conditions.airC} °C` : '',
                    ok(v.conditions.humidity) ? `${v.conditions.humidity} %` : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')
                }
              ]
            : [])
        ]
      } as typeof state.raceCheckInput;
      state.raceCheckChips = {
        drivers: d.racers.length,
        cars: d.cars.length,
        tracks: d.strips.length
      };
      if (typeof MainBar !== 'undefined' && MainBar.lights) MainBar.lights();
    }
    const header = homeHeaderHtml(state.settings),
      s = state.settings as Rec,
      day = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(v.now),
      cards = (
        display
          ? CARDS.filter(c => c.crowd)
              .map(c => ({ k: c.key, w: 1 }))
              .reverse()
          : cardsOf(s.homeCards)
      )
        .map(x => cardHtml(v, x.k, x.w))
        .join('');
    const resumeHtml =
      resume && resume.race
        ? `<section class="drp-note warn" id="resumecard"><span><b>A race was interrupted.</b> ${esc(resume.name || '')}${resume.trackName ? ' on ' + esc(resume.trackName) : ''}. The passes that were finished are kept; the pair that was running is called again.</span><button type="button" class="btn primary" id="resumego">Bring it back</button><button type="button" class="btn" id="resumedrop">Delete it</button></section>`
        : '';
    if (display) box.classList.add('hm-display');
    box.innerHTML = `<div class="drh${display ? ' crowd' : ''}"><div class="drh-hero${header ? ' pic' : ''}">${header || art}<div class="drh-words"><p>${esc(display && v.setup ? String(v.setup.name) : day)}${v.strip ? ' · ' + esc(v.strip.name) : ''}</p><h1>${display ? 'Next pair on the line' : esc(welcomeOf())}</h1></div>${display ? '' : `<button type="button" class="btn drh-custom" data-h-custom>${icon('custom', 15)} Customize</button>`}</div><div class="drh-main">${startCard(v)}${resumeHtml}<div id="hm-detect" hidden></div>${!display && Devices.notice(state.settings) ? `<p class="drp-note warn" role="status"><span>${esc(Devices.notice(state.settings))}</span><button type="button" class="btn" data-h-hw>Choose timing hardware</button></p>` : ''}${state.homeMsg && Date.now() - (state.homeMsgAt || 0) < 30000 && !display ? `<p class="drp-note warn" role="status">${esc(state.homeMsg)}</p>` : ''}<div class="drh-grid">${cards}</div></div></div>`;
    G.loadPictures(box);
    if (display) return;
    if (api.homeChanged) api.homeChanged();
    if (typeof mountHwDetect === 'function') mountHwDetect();

    const again = () => void render();
    const save = async (rows: Row[]) => {
      const now = (state.settings as Rec).assignments || {};
      state.settings = await api.setSettings({
        lastSetupId: v.setup!.id,
        assignments: { ...now, [v.setup!.id]: rows }
      } as Partial<SF.Settings>);
      again();
    };
    const at = (i: number): Row => v.rows[i] || { driverId: '', carId: '' };
    const put = (i: number, r: Row) => {
      const rows = v.rows.slice();
      while (rows.length < i) rows.push({ driverId: '', carId: '' });
      rows[i] = r;
      return save(rows);
    };
    const newOne = (e: 'drivers' | 'slotcars') => {
      state.tab = 'database';
      state.sub = e;
      root.render();
      setTimeout(
        () =>
          (
            document.getElementById('add') ||
            document.querySelector('[data-add]') ||
            (document.querySelector('#view .btn.primary') as HTMLElement | null)
          )?.click(),
        500
      );
    };
    const usedBy = (key: 'driverId' | 'carId', not: number) => (id: string) =>
      v.rows.some((r, i) => i !== not && r[key] === id) ? 'Already in this session' : '';
    box.onchange = async (e: Event) => {
      const t = e.target as HTMLSelectElement;
      if (t.dataset.hSetup === undefined) return;
      state.settings = await api.setSettings({ lastSetupId: t.value });
      again();
    };
    box.oninput = null;
    box.onclick = async (e: MouseEvent) => {
      const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
      if (!b || !box.contains(b)) return;
      const k = b.dataset;
      if (k.hRacer !== undefined) {
        const i = Number(k.hRacer),
          used = usedBy('driverId', i);
        return pick(
          {
            title: 'Choose a racer',
            add: 'New racer',
            items: (d.racers as Rec[])
              .filter(r => !r.retired)
              .map(r => ({
                id: r.id,
                name: G.racerName(d, r.id),
                sub: `${G.many(F.figures(d.passes.filter(p => p.driverId === r.id)).wins, 'win')}${used(r.id) ? ' · already in this session' : ''}`,
                pic: racerPic(r)
              }))
          },
          ([id]) => {
            if (id === '+') return newOne('drivers');
            const r = at(i);
            put(i, {
              ...r,
              driverId: id,
              carId:
                r.carId ||
                carOf(
                  d,
                  id,
                  v.rows.map(x => x.carId)
                )
            });
          }
        );
      }
      if (k.hCar !== undefined) {
        const i = Number(k.hCar),
          used = usedBy('carId', i);
        return pick(
          {
            title: 'Choose a car',
            add: 'New car',
            items: (d.cars as Rec[]).map(c => ({
              id: c.id,
              name: G.carName(c as SF.Slotcar),
              sub: carSub(d, c),
              pic: carPic(c),
              used: used(c.id)
            }))
          },
          ([id]) => (id === '+' ? newOne('slotcars') : put(i, { driverId: at(i).driverId, carId: id }))
        );
      }
      if (k.hSecond !== undefined) return save([...v.rows, { driverId: '', carId: '' }]);
      if (k.hAlone !== undefined) return save(v.rows.filter((_r, i) => i !== Number(k.hAlone)));
      if (k.hDrop !== undefined) return save(v.rows.filter((_r, i) => i !== Number(k.hDrop)));
      if (k.hAdd !== undefined) {
        const used = usedBy('carId', -1);
        return pick(
          {
            title: 'Add entrants: choose their cars',
            many: true,
            items: (d.cars as Rec[]).map(c => ({
              id: c.id,
              name: G.carName(c as SF.Slotcar),
              sub: carSub(d, c),
              pic: carPic(c),
              used: used(c.id)
            }))
          },
          ids => {
            const rows = v.rows.filter(r => r.driverId || r.carId);
            for (const id of ids) {
              const last = d.passes
                  .filter(p => p.carId === id && p.driverId)
                  .sort((a, b2) => String(b2.date).localeCompare(String(a.date)))[0],
                c = G.byId(d.cars, id) as Rec;
              const who = String((last && last.driverId) || c.owner || c.driver || ''),
                free = (d.racers as Rec[]).find(x => !x.retired && !rows.some(r => r.driverId === x.id));
              rows.push({ driverId: G.byId(d.racers, who) ? who : free ? String(free.id) : '', carId: id }); // (its own racer, else the next one who is not in yet: a tap on the name changes it)
            }
            save(rows);
          }
        );
      }
      if (k.hDial !== undefined) {
        const i = Number(k.hDial),
          r = at(i),
          car = G.byId(d.cars, r.carId) as Rec,
          a = F.dialAdvice(
            here(v).filter(p => p.carId === r.carId),
            { trackC: v.conditions ? v.conditions.trackC : null, usPerC: F.temperature(here(v)).usPerC }
          );
        return void G.editor({
          eye: G.racerName(d, r.driverId),
          title: 'Dial-in',
          icon: 'clock',
          lead: () =>
            a
              ? `Advice: <b class="num">${et(a.us)}</b>, from ${G.many(a.passes, 'clean pass', 'clean passes')}.`
              : 'No clean pass yet to work an advice out from.',
          value: { dial: ok(r.dialUs) ? r.dialUs / 1e6 : D.dialOf(car) ? D.dialOf(car)! / 1e6 : '' },
          fields: [
            {
              key: 'dial',
              label: 'Dial-in',
              hint: 'For this session. Empty: the default of the car.',
              type: 'num',
              unit: 's',
              min: 0.1,
              max: 60,
              step: 0.001
            }
          ],
          save: x =>
            put(i, { driverId: r.driverId, carId: r.carId, ...(G.numOf(x.dial) ? { dialUs: Math.round(G.numOf(x.dial)! * 1e6) } : {}) })
        });
      }
      if (k.hCond !== undefined) return void editConditions(v.conditions, again);
      if (k.hPrep !== undefined) {
        const now = new Date();
        await saveConditions({
          trackC: null,
          airC: null,
          humidity: null,
          ...(v.conditions || {}),
          prep: `Prepped ${G.time(now.toISOString())}`,
          prepAt: now.toISOString(),
          at: v.conditions?.at || now.toISOString()
        });
        return again();
      }
      if (k.hCustom !== undefined) return customize(again);
      if (k.hCheck !== undefined) {
        e.stopPropagation();
        return MainBar.openStatus();
      }
      if (k.hEvent) {
        state.tab = 'database';
        state.sub = 'results';
        RecordPage.openEvent(k.hEvent);
        return root.render();
      }
      if (k.hPlan) {
        state.eventOpen = k.hPlan;
        state.tab = 'setup';
        state.setupSub = 'events';
        return root.render();
      }
      if (k.hCarcard) {
        state.focusCar = k.hCarcard;
        state.tab = 'database';
        state.sub = 'slotcars';
        return root.render();
      }
      if (k.hGo) {
        state.tab = k.hGo;
        if (k.hGo === 'setup') state.setupSub = 'setups';
        return root.render();
      }
      if (k.hHw !== undefined) {
        state.tab = 'settings';
        state.settingsSub = 'hardware';
        return root.render();
      }
      if (k.hGuide !== undefined) {
        state.settings = await api.setSettings({ setupGuide: { step: 0 } });
        return again();
      }
      if (b.id === 'resumego' && resume && resume.race) {
        return EventPages.bringBack(resume);
      }
      if (b.id === 'resumedrop') {
        if (
          !(await Dialog.confirm('Delete the race that was interrupted? Its passes are lost.', {
            ok: 'Delete the race',
            cancel: 'Keep it',
            danger: true
          }))
        )
          return;
        await api.clearResume!();
        return again();
      }
      if (k.hStart !== undefined) {
        if (v.checks.bad.length || EventPages.liveNow()) return;
        if (!(await timingReady()) || EventPages.liveNow()) return;
        const rain = rainAt(G.byId(d.trackweather, v.setup!.trackWeather) as Rec | null, new Date());
        if (
          rain &&
          !(await Dialog.confirm(
            `Rain delay until ${G.time(rain.until.toISOString())}. The schedule waits; the delay is simulated and changes no time.`,
            { title: 'Rain delay', ok: 'Start anyway', cancel: 'Wait' }
          ))
        )
          return;
        if (EventPages.liveNow() || !(await EventPages.askKept())) return;
        const full = v.rows.filter(r => r.driverId && r.carId);
        state.race = {
          setup: v.setup,
          track: v.strip,
          rows: full.map((r, i) => ({
            entryId: entryId(r, i),
            driverId: r.driverId,
            carId: r.carId,
            ...(ok(r.dialUs) ? { dialUs: r.dialUs } : {}),
            ...((G.byId(d.cars, r.carId) as Rec | null)?.raceClass ? { raceClass: (G.byId(d.cars, r.carId) as Rec).raceClass } : {})
          })),
          ...(rain ? { rainSkip: +rain.until } : {}), // (Start anyway: the race window does not ask again)
          ...(v.conditions ? { conditions: v.conditions } : {})
        } as unknown as typeof state.race;
        state.tab = 'race';
        return root.render();
      }
    };
  }

  const lib = { render, check, rainAt, cardsOf, CARDS, tyreOf, editConditions, pick, entryId };
  root.DragHome = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragHome: typeof DragHomeLib;
