// App Settings › Timing Hardware of SlotForge Stage (Drag/docs/previews/hardware.html): what times the passes, the strip live (every beam per lane, with the
// time from beam to beam), the tree, and the board: its pins, finding a wire, finding the beams by rolling a car, and the sketch to download. The sources
// come from the registry (devices.ts). TrackMate and plugin timing keep the pages they had. The pure parts (the live lane, the beam finder, the pin
// table) are tested without a page. CSS: dragpages.css (classes drt-).
const TimingDeskLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    S: typeof DragStripLib = node ? require!('./drag/strip.js') : root.DragStrip,
    U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData,
    K: typeof StageLinkLib = node ? require!('./stagelink.js') : root.StageLink;
  const { esc, tile, icon } = G;
  type Lane = Drag.Lane;
  type Layout = ReturnType<typeof K.layout>;
  type Board = ReturnType<typeof K.boardOf>;
  type Rec = Record<string, any>; // any: a stored record, read by its schema's keys
  const LANES: Lane[] = ['L', 'R'];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  // ---- one lane live: the last time every beam was blocked, and what follows from it ----
  interface LiveLane {
    at: Record<string, number>;
    left: number | null;
    run: boolean;
  }
  const newLane = (): LiveLane => ({ at: {}, left: null, run: false });
  // an edge of the board: us on the board's clock. A car that comes into the staging beams again starts a new pass
  function edge(l: LiveLane, role: string, kind: string, us: number) {
    if (kind === 'block') {
      if ((role === 'prestage' || role === 'stage') && (l.at.finish !== undefined || (l.run && l.at[role] === undefined))) {
        l.at = {};
        l.left = null;
        l.run = false;
      }
      if (l.at[role] === undefined || role === 'prestage' || role === 'stage') l.at[role] = us;
    } else if (role === 'stage' && l.at.finish === undefined) {
      l.left = us; // (the ET runs from the moment the car leaves the stage beam)
      l.run = true;
    }
  }
  // ---- the sensor test: how often every beam was broken since the last clear, and how long the last break took ----
  interface Count {
    n: number;
    from: number | null; // (blocked since, board us)
    us: number | null;
  }
  type Counts = Record<Lane, Record<string, Count>>;
  const newCounts = (): Counts => ({ L: {}, R: {} });
  function tally(c: Counts, lane: Lane, role: string, kind: string, us: number) {
    const x = (c[lane][role] = c[lane][role] || { n: 0, from: null, us: null });
    if (kind === 'block') {
      x.n++;
      x.from = us;
    } else if (x.from !== null) {
      x.us = us - x.from;
      x.from = null;
    }
  }
  // the times from beam to beam, the ET and the trap speed of the last pass, in µs and mm/s
  function passOf(l: LiveLane, strip: Drag.Strip, lane: Lane) {
    const beams = S.beamsOf(strip, lane);
    let last = l.left;
    const gaps = beams.map(b => {
      if (b.role === 'prestage' || b.role === 'stage') return null;
      const t = l.at[b.role];
      if (t === undefined || last === null) return null;
      const g = t - last;
      last = t;
      return g;
    });
    const fin = l.at.finish,
      trap = l.at.trapIn,
      a = S.posOf(strip, lane, 'trapIn'),
      z = S.posOf(strip, lane, 'finish');
    return {
      beams,
      gaps,
      etUs: fin !== undefined && l.left !== null ? fin - l.left : null,
      speedMmps: fin !== undefined && trap !== undefined && fin > trap && ok(a) && ok(z) ? U.mmps(z - a, fin - trap) : null,
      trapUs: fin !== undefined && trap !== undefined ? fin - trap : null
    };
  }

  // ---- finding the beams: every input that lights while a car rolls through a lane is the next beam of the strip ----
  interface Finder {
    roles: Record<Lane, string[]>;
    pins: Record<Lane, string[]>;
    at: Record<Lane, number[]>;
    say: string;
  }
  const newFinder = (roles: Record<Lane, string[]>): Finder => ({ roles, pins: { L: [], R: [] }, at: { L: [], R: [] }, say: '' });
  function found(f: Finder, lane: Lane, pin: string, at = 0) {
    const other: Lane = lane === 'L' ? 'R' : 'L';
    if (f.pins[lane].includes(pin) || f.pins[lane].length >= f.roles[lane].length) return false;
    if (f.pins[other].includes(pin)) {
      f.say = `${K.pinLabel(pin)} is in the ${G.laneName(other)} lane already. Is the car in the right slot?`;
      return false;
    }
    f.say = '';
    f.pins[lane].push(pin);
    f.at[lane].push(at);
    return true;
  }
  // ---- devices set aside as "not timing hardware" ----
  // keys like "2341:0043" (USB vendor:product); names: the USB names known for them
  function forgottenHtml(keys: unknown, nameOf: (key: string) => string = () => '') {
    const list = (Array.isArray(keys) ? keys : []).filter(Boolean);
    if (!list.length)
      return `<div class="gx-empty small"><div><h3>No forgotten devices</h3><p>When a USB device is plugged in, SlotForge Stage asks if it is timing hardware. A device you answer "Not timing hardware" for is listed here, so you can change your mind.</p></div></div>`;
    return `<div class="hd-forgot">${list
      .map(
        k =>
          `<div class="hd-fr"><span><b>${esc(nameOf(k) || 'USB device')}</b><small>USB ${esc(k)} · set aside as not timing hardware</small></span><button type="button" class="btn sm" data-hd-unforget="${esc(k)}">Ask again</button></div>`
      )
      .join('')}</div>`;
  }

  const finderDone = (f: Finder) => LANES.every(l => f.pins[l].length === f.roles[l].length);
  // the layout with the inputs as they were found; the settings of a beam (polarity, time to ignore) stay with its role
  function finderLayout(f: Finder, lay: Layout, board: Board): Layout {
    const next: Layout = JSON.parse(JSON.stringify(lay));
    for (const l of LANES) {
      const old = next.inputs[l] as Record<string, { pin: string; inv: number; lockoutMs: number }>,
        fresh: typeof old = {};
      f.pins[l].forEach((pin, i) => {
        const r = f.roles[l][i];
        fresh[r] = { pin, inv: old[r] ? old[r].inv : 0, lockoutMs: old[r] ? old[r].lockoutMs : K.lockoutDefault(r) };
      });
      const used = new Set(LANES.flatMap(x => f.pins[x]));
      for (const [r, p] of Object.entries(old)) if (!fresh[r] && !f.roles[l].includes(r) && !used.has(p.pin)) fresh[r] = p;
      (next.inputs as Record<Lane, typeof old>)[l] = fresh;
    }
    return K.cleanLayout(next, board);
  }
  // what the finder changes, in words
  function finderSays(f: Finder, lay: Layout) {
    const out: string[] = [];
    for (const l of LANES)
      f.pins[l].forEach((pin, i) => {
        const r = f.roles[l][i],
          was = (lay.inputs[l] as Record<string, { pin: string }>)[r];
        if (was && was.pin !== pin)
          out.push(`${G.laneName(l)} lane, ${G.ROLE_NAME[r as Drag.Role]}: ${K.pinLabel(pin)} instead of ${K.pinLabel(was.pin)}`);
      });
    return out;
  }
  // how a kind of pin switches in this layout (0: a beam reads low when blocked, an output is on when high), from the ones that are there: a pin that is
  // added goes the same way. Lamps and relays each have their own
  const RELAYS = ['power', 'launch'];
  const invOf = (lay: Layout, kind: 'inputs' | 'outputs', role = '') => {
    for (const l of LANES)
      for (const [r, p] of Object.entries(lay[kind][l]) as [string, { inv: number }][])
        if (kind === 'inputs' || RELAYS.includes(r) === RELAYS.includes(role)) return p.inv;
    return 0;
  };
  // one pin of the layout changed by hand: the new layout, or why not
  function setPin(
    lay: Layout,
    board: Board,
    kind: 'inputs' | 'outputs',
    lane: Lane,
    role: string,
    text: string
  ): { layout?: Layout; error?: string } {
    const next: Layout = JSON.parse(JSON.stringify(lay)),
      side = next[kind][lane] as Record<string, { pin: string; inv: number; lockoutMs?: number }>;
    if (!text.trim()) {
      delete side[role];
      return { layout: next };
    }
    const pin = typedPin(text, board);
    if (!pin) return { error: `${text.trim().toUpperCase()} is not a pin of the ${K.BOARD_NAMES[board]}` };
    const no = K.problemOf(pin, kind === 'inputs', board, next.sr);
    if (no) return { error: no };
    for (const k of ['inputs', 'outputs'] as const)
      for (const l of LANES)
        for (const [r, p] of Object.entries(next[k][l]) as [string, { pin: string }][])
          if (p.pin === pin && !(k === kind && l === lane && r === role))
            return { error: `${K.pinLabel(pin)} is in use: ${G.laneName(l)} lane, ${labelOf(k, r)}` };
    const btn = K.BUTTONS.find(x => next.buttons[x.key]?.pin === pin);
    if (btn) return { error: `${K.pinLabel(pin)} is in use: ${btn.label}` };
    side[role] = {
      pin,
      inv: side[role] ? side[role].inv : invOf(next, kind, role),
      ...(kind === 'inputs' ? { lockoutMs: side[role] ? side[role].lockoutMs : K.lockoutDefault(role) } : {})
    };
    return { layout: next };
  }
  // a pin as a person types it: a bare number is the digital pin with that number, as it is printed on the board
  const typedPin = (text: string, board: Board) => K.normPin(/^\s*\d+\s*$/.test(text) ? 'D' + text.trim() : text, board);
  // the pin of a button at the strip, and whether its contact opens when it is pressed (NC)
  function setButton(lay: Layout, board: Board, key: string, text: string, nc?: boolean): { layout?: Layout; error?: string } {
    const next: Layout = JSON.parse(JSON.stringify(lay)),
      all = next.buttons as Record<string, { pin: string; inv: number }>,
      old = all[key];
    if (!text.trim()) {
      delete all[key];
      return { layout: next };
    }
    const pin = typedPin(text, board);
    if (!pin) return { error: `${text.trim().toUpperCase()} is not a pin of the ${K.BOARD_NAMES[board]}` };
    const no = K.problemOf(pin, true, board, next.sr);
    if (no) return { error: no };
    for (const k of ['inputs', 'outputs'] as const)
      for (const l of LANES)
        for (const [r, p] of Object.entries(next[k][l]) as [string, { pin: string }][])
          if (p.pin === pin) return { error: `${K.pinLabel(pin)} is in use: ${G.laneName(l)} lane, ${labelOf(k, r)}` };
    const other = K.BUTTONS.find(x => x.key !== key && next.buttons[x.key]?.pin === pin);
    if (other) return { error: `${K.pinLabel(pin)} is in use: ${other.label}` };
    all[key] = { pin, inv: nc === undefined ? (old ? old.inv : 0) : nc ? 1 : 0 };
    return { layout: next };
  }
  // the pins of the board that nothing uses yet and that can take a button
  function freePins(lay: Layout, board: Board): string[] {
    const used = new Set([
      ...(['inputs', 'outputs'] as const).flatMap(k => LANES.flatMap(l => (Object.values(lay[k][l]) as { pin: string }[]).map(p => p.pin))),
      ...(Object.values(lay.buttons) as { pin: string }[]).map(p => p.pin)
    ]);
    const i = K.infoOf(board);
    return i.pins.filter(p => !used.has(p) && p !== 'D13' && !i.noPullup.has(p) && !K.problemOf(p, true, board, lay.sr));
  }
  const labelOf = (kind: 'inputs' | 'outputs', role: string) =>
    String(
      ((kind === 'inputs' ? K.IN_ROLES : K.OUT_ROLES) as readonly { key: string; label: string }[]).find(r => r.key === role)?.label || role
    );

  // ---- the page ----
  const BOARD_LINE: Record<Board, [string, string]> = {
    mega: ['54 pins · 4 µs', 'Both lanes with up to 10 beams each, the full tree, win lights and lane power, every one on its own pin.'],
    nano: ['20 pins · 4 µs', 'Up to 6 beams per lane; the tree, win lights and relays through three shift registers (74HC595).'],
    uno: ['20 pins · 4 µs', 'As the Nano, on the bigger board.'],
    esp32: [
      'timer · 1 µs',
      'Up to ' + K.beamsOf('esp32').length + ' beams per lane; the tree, win lights and relays through three shift registers. Over USB.'
    ]
  };
  const RAIL: [string, string, string][] = [
    ['overview', 'Overview', 'timing'],
    ['stage', 'SlotForge Stage board', 'bolt'],
    ['dragpro', 'TrackMate DragPro', 'lights'],
    ['trackmate', 'TrackMate', 'gauge'],
    ['virtual', 'Virtual strip', 'parallel'],
    ['nohw', 'No hardware', 'clock'],
    ['plugin', 'Plugin', 'layers'],
    ['lamps', 'Lamp board', 'lights'],
    ['forgotten', 'Forgotten devices', 'ban']
  ];
  const NOHW = ['treeonly', 'manual', 'judge'];
  const DP_ACTS = ['dpfull', 'dppro', 'dpshow', 'dpoff', 'dptest'];
  const TREE: [string, string, string, string[]][] = [
    ['idle', 'Idle', 'nobody in', []],
    ['pre', 'Prestaged', 'both pre', ['pre']],
    ['staged', 'Staged', 'both in', ['pre', 'stage']],
    ['ambers', 'Ambers', '', ['pre', 'stage']],
    ['green', 'Green', '', ['green']],
    ['red', 'Red light', 'Left went early', []]
  ];
  let tab = 'pins',
    treeKind: 'pro' | 'full' = 'pro',
    note = '',
    finding: Finder | null = null,
    findLane: Lane = 'L',
    wire: { pin: string; at: string } | null = null,
    wireOn = false,
    lanes: Record<Lane, LiveLane> = { L: newLane(), R: newLane() },
    counts = newCounts(),
    offs: (() => void)[] = [],
    timer: ReturnType<typeof setInterval> | null = null;

  const chosen = () => Devices.chosen(state.settings);
  const linkOf = (id: string) => (id === 'virtual' ? DragSources.virtualStart().link : id === 'stage' ? DragSources.boardLink() : null);
  const deskOf = (id: string) => (NOHW.includes(id) ? 'nohw' : id);
  // its port is open, but nothing comes in: another device, or no power
  const silent = (id: string): boolean => {
    const l = id === 'stage' ? DragSources.boardLink() : id === 'trackmate' ? Trackmate.link : id === 'dragpro' ? TrackmateDrag.link : null;
    return !!(l && l.connected && l.silent && l.silent());
  };
  const standing = (id: string): [string, string] => {
    const now = chosen(),
      use = deskOf(now) === id;
    if (id === 'lamps') return LampBoardUI.standing();
    if (id === 'forgotten') return ['off', `${(state.settings.hwIgnored || []).length} set aside`];
    if (id === 'nohw')
      return use ? ['on', `In use · ${Devices.get(now)!.name.replace(' (keys)', '')}`] : ['off', 'Tree only · typed · judge'];
    const on = Devices.ready(id);
    if (use && on && silent(id)) return ['warn', 'In use · no answer'];
    if (use) return on ? ['on', id === 'virtual' ? 'In use' : 'In use · connected'] : ['warn', 'In use · not connected'];
    if (id === 'virtual') return ['ready', 'Ready · 2 simulated cars'];
    return on
      ? ['ready', 'Connected · not in use']
      : [
          'off',
          (id === 'trackmate' && state.settings.tmDevice) || (id === 'dragpro' && state.settings.tmDragDevice)
            ? 'Remembered'
            : 'Not connected'
        ];
  };
  // the layout the app shows: the board's own while it is connected, else the one kept in the settings, else the recommended wiring for the strip
  const saved = () => ((state.settings as Rec).stageBoard || {}) as { type?: string; layout?: unknown };
  const boardNow = (): Board => {
    const l = DragSources.boardLink();
    return l.connected && l.version ? l.version.board : K.boardOf(saved().type);
  };
  function layoutNow(strip: Drag.Strip): Layout {
    const l = DragSources.boardLink(),
      b = boardNow();
    if (l.connected && l.layoutRead && Object.keys(l.layout.inputs.L).length + Object.keys(l.layout.inputs.R).length) return l.layout;
    const s = saved();
    if (s.layout && K.boardOf(s.type) === b) return K.cleanLayout(s.layout, b);
    return K.layout(b, { beams: S.beamsOf(strip, 'L').map(x => x.role) });
  }
  async function saveLayout(lay: Layout, board: Board) {
    const l = DragSources.boardLink();
    state.settings = await api.setSettings({ stageBoard: { type: board, layout: K.cleanLayout(lay, board) } } as Partial<SF.Settings>);
    if (l.connected && l.board() === board) {
      K.layoutCommands(lay, board, l.version ? l.version.version : undefined).forEach(c => l.send(c));
      l.send(K.C.save());
      l.send(K.C.dump());
      return 'Saved on the board.';
    }
    return 'Kept in the app. It goes to the board when it is connected: press Send to the board.';
  }
  async function stripNow() {
    const [strips, setups] = (await Promise.all([api.list('tracks'), api.list('racesetups')])) as unknown as [Rec[], Rec[]];
    const set = setups.find(x => x.id === state.settings.lastSetupId) || setups[0];
    const rec = strips.find(t => set && t.id === set.track) || strips[0] || null;
    return { rec, strip: D.stripOf(rec) };
  }
  // the wire finder off, at the board too: it pulls up the free pins, so it never stays on behind a page that is gone
  const finderOff = () => {
    const l = DragSources.boardLink();
    if (wireOn && l.connected) l.send(K.C.finder(false));
    wireOn = false;
    wire = null;
  };
  // the bulbs of the tree preview on the real tree, for two seconds. With B: the board runs four TESTs at once, and the ambers of both lanes are ten bulbs
  let lampsOff: (() => void) | null = null;
  function lamps(on: [Lane[], string][]) {
    const l = DragSources.boardLink();
    if (lampsOff) lampsOff();
    for (const [who, bulb] of on) l.send(K.C.bulb(who, bulb, true));
    const t = setTimeout(() => lampsOff && lampsOff(), 2000);
    lampsOff = () => {
      clearTimeout(t);
      lampsOff = null;
      if (l.connected) for (const [who, bulb] of on) l.send(K.C.bulb(who, bulb, false));
    };
  }
  const stop = () => {
    if (lampsOff) lampsOff();
    offs.forEach(f => f());
    offs = [];
    if (timer) clearInterval(timer);
    timer = null;
  };

  const railHtml = (sub: string) =>
    `<nav class="drt-rail" aria-label="Timing hardware"><h3>${icon('timing', 17)} Timing Hardware</h3><p>What times the passes, the tree and the lane power.</p><div class="drp-eye">Interfaces</div>${RAIL.map(
      ([id, name, ic]) => {
        const st = id === 'overview' ? [Devices.ready(chosen()) ? 'on' : 'warn', `${Devices.get(chosen())!.name} in use`] : standing(id);
        return `<button type="button" data-t-sub="${id}"${sub === id ? ' aria-current="page"' : ''}>${icon(ic, 17)}<span><b>${name}</b><small class="${st[0]}"><i></i>${esc(st[1])}</small></span></button>`;
      }
    ).join('')}</nav>`;
  const facts = (strip: Drag.Strip, rec: Rec | null, link: any) => {
    // any: the link of the board (its version and layout come over the line)
    const n = LANES.map(l => S.beamsOf(strip, l).length).filter(Boolean),
      out: string[] = [];
    if (link && link.version) out.push(`<b>${esc(K.BOARD_NAMES[link.version.board as Board])}</b>`);
    out.push(`<b>${n.length} ${n.length === 1 ? 'lane' : 'lanes'} × ${n[0]} beams</b>${rec ? `, from ${esc(rec.name)}` : ''}`);
    if (link && link.version)
      out.push(
        `sketch <b class="num">${esc(link.version.version)}</b>`,
        `clock <b class="num">${K.infoOf(link.version.board).resUs} µs</b>`
      );
    return out.join('<i>·</i>');
  };
  function heroHtml(id: string, strip: Drag.Strip, rec: Rec | null) {
    const dev = Devices.get(id === 'nohw' ? (NOHW.includes(chosen()) ? chosen() : 'treeonly') : id)!,
      use = chosen() === dev.id,
      on = Devices.ready(dev.id),
      link = linkOf(dev.id),
      hw = !!dev.connect && dev.id !== 'virtual',
      mute = on && silent(dev.id),
      says = note || (mute ? 'The port is open, but nothing comes in. Is its power on, and is this the right port?' : dev.note);
    const act = (a: string, t: string, main = false, ic = '') =>
      `<button type="button" class="btn${main ? ' primary' : ''}" data-t-act="${a}|${dev.id}">${ic ? icon(ic, 15) + ' ' : ''}${t}</button>`;
    const acts = [
      use ? '' : act('use', dev.connect && hw && !on ? 'Connect and use' : 'Use it', true, 'bolt'),
      use && hw && !on ? act('connect', 'Connect', true, 'bolt') : '',
      on && dev.caps.beams && link ? act('test', 'Test the beams', use, 'check') : '',
      on && dev.id === 'stage' ? act('find', 'Find the beams', false, 'search') : '',
      on && hw ? act('disconnect', 'Disconnect') : ''
    ].join('');
    return `<section class="drt-hero ${use ? (on && !mute ? 'on' : 'warn') : ''}"><span class="drt-dev">${icon((RAIL.find(r => r[0] === deskOf(dev.id)) || RAIL[0])[2], 40)}</span><div><div class="drp-eye">${use ? 'Times the passes' : 'Not in use'}</div><h2>${esc(dev.name)}</h2><p class="drt-state">${G.badge(mute ? 'Connected · no answer' : on ? (hw ? 'Connected' : 'Ready') + (use ? ' · timing' : '') : 'Not connected', on && !mute ? 'green' : 'amber')} <span class="drt-facts">${dev.caps.beams ? facts(strip, rec, link) : esc(dev.sub)}</span></p><p class="drp-line">${esc(says)}</p></div><div class="drt-acts">${acts}</div></section>`;
  }
  // the beams of a lane in their place on the strip, close ones pushed apart far enough to read
  function spots(beams: { posMm: number }[]) {
    const a = beams[0] ? beams[0].posMm : 0,
      z = beams.length ? beams[beams.length - 1].posMm : 1,
      x = beams.map(b => (100 * (b.posMm - a)) / (z - a || 1)),
      min = Math.min(12, 100 / Math.max(1, beams.length - 1));
    for (let i = 1; i < x.length; i++) x[i] = Math.max(x[i], x[i - 1] + min);
    for (let i = x.length - 1; i >= 0; i--) x[i] = Math.min(x[i], 100 - (x.length - 1 - i) * min);
    return x;
  }
  function liveHtml(strip: Drag.Strip) {
    const id = chosen(),
      link = linkOf(id);
    if (!link || !link.connected)
      return `<p class="drp-line">${Devices.get(id)!.caps.beams ? (id === 'dragpro' ? 'A DragPro unit sends its times when a run is over. Its beams, as they are now, are on its own page.' : 'The beams show here as soon as the board is connected.') : 'This timing has no beams along the strip, so there is nothing to show here.'}</p>`;
    const t = (us: number | null) => (us === null ? '' : G.et(us));
    return LANES.filter(l => S.beamsOf(strip, l).length)
      .map(l => {
        const p = passOf(lanes[l], strip, l),
          x = spots(p.beams),
          lit = link.beams[l] as Record<string, boolean>;
        const out = p.speedMmps
          ? `<b class="num">${t(p.etUs)}</b><small>${G.speed(p.speedMmps)} ${G.speedUnit()}<br>scale ${G.scaleSpeed(p.speedMmps, strip.scale)} ${G.speedUnit()}</small>`
          : lit.stage
            ? '<b>Staged</b><small>stage beam blocked</small>'
            : p.etUs !== null
              ? `<b class="num">${t(p.etUs)}</b><small>stage to finish</small>`
              : '<b>–</b><small>no pass yet</small>';
        return `<div class="drt-lane ${l}">${tile(l, true)}<div class="drt-track">${p.beams
          .map(
            (b, i) =>
              `${i && p.gaps[i] !== null ? `<em class="num" style="left:${((x[i - 1] + x[i]) / 2).toFixed(1)}%">${t(p.gaps[i])}</em>` : ''}<span class="${lit[b.role] ? 'lit' : ''}" style="left:${x[i].toFixed(1)}%"><i></i><b>${G.ROLE_NAME[b.role]}</b><small>${b.posMm === 0 ? '0' : G.len(b.posMm)}</small></span>`
          )
          .join('')}</div><div class="drt-out">${out}</div></div>`;
      })
      .join('');
  }
  let treeAt = 'idle';
  function treeHtml(profile: Drag.Profile) {
    const pro = treeKind === 'pro',
      g = ((pro ? profile.proDelayMs : profile.amberMs * 3) / 1000).toFixed(3),
      on = chosen() === 'stage' && Devices.ready('stage');
    return `<section class="drp-card"><header><h3>Tree preview</h3><span class="drp-right drp-sub">On the screen${on ? ' and on the real bulbs' : ''}</span></header><div class="drt-trees">${TREE.map(
      ([id, name, sub, lit]) => {
        const L = id === 'ambers' ? [...lit, ...(pro ? ['a1', 'a2', 'a3'] : ['a1'])] : id === 'red' ? ['red'] : lit,
          R = id === 'red' ? ['green'] : L,
          say = id === 'ambers' ? (pro ? 'all three' : `${(profile.amberMs / 1000).toFixed(3)} s apart`) : id === 'green' ? `+${g} s` : sub;
        return `<button type="button" data-t-tree="${id}" aria-pressed="${treeAt === id}">${G.treeSvg({ L, R }, 132)}<b>${name}</b><small>${say}</small></button>`;
      }
    ).join('')}</div><div class="row">${G.seg(
      'treekind',
      [
        ['pro', `Pro tree · ${(profile.proDelayMs / 1000).toFixed(3).slice(1)}`],
        ['full', `Full tree · ${(profile.amberMs / 1000).toFixed(3).slice(1)}`]
      ],
      treeKind,
      'Kind of tree'
    )}<span class="sp" style="flex:1"></span>${on ? `<button type="button" class="btn" data-t-act="runtree|stage">Run it on the real tree</button><button type="button" class="btn" data-t-act="bulbs|stage">Light every bulb</button>` : ''}</div><footer>The kind and the times of a session come from its rule profile. In bracket racing the slower dial-in gets its green first.</footer></section>`;
  }
  const cardsHtml = () =>
    `<section class="drp-card"><header><h3>The interfaces</h3><span class="drp-right drp-sub">One times the passes at a time</span></header><div class="drt-cards">${(
      ['stage', 'dragpro', 'trackmate', 'virtual', 'nohw', 'plugin'] as const
    )
      .map(id => {
        const d =
            id === 'nohw'
              ? { name: 'No hardware', sub: 'The tree on screen and two keys, times typed in, or a finish judge.' }
              : Devices.get(id)!,
          st = standing(id);
        return `<article class="${st[0]}"><span>${icon(RAIL.find(r => r[0] === id)![2], 24)}</span><div><b>${esc(d.name)}</b><small>${esc(d.sub)}</small><p class="${st[0]}"><i></i>${esc(st[1])}</p><button type="button" class="btn small" data-t-sub="${id}">${id === 'virtual' || id === 'nohw' ? 'Open' : 'Set up'}</button>${deskOf(chosen()) === id || id === 'nohw' ? '' : `<button type="button" class="btn small" data-t-act="use|${id}">${id === 'virtual' ? 'Use it' : 'Connect and use'}</button>`}</div></article>`;
      })
      .join('')}</div></section>`;

  // ---- the board: its pins ----
  function pinsHtml(strip: Drag.Strip) {
    const b = boardNow(),
      link = DragSources.boardLink(),
      lay = layoutNow(strip),
      onBoard = link.connected && link.version;
    const cell = (kind: 'inputs' | 'outputs', l: Lane, role: string) => {
      const p = (lay[kind][l] as Record<string, { pin: string }>)[role],
        hit = wire && p && p.pin === wire.pin,
        lit = onBoard && kind === 'inputs' && link.beams[l][role];
      return `<td class="${l}${hit ? ' hit' : ''}"><i class="${lit ? 'lit' : ''}"></i><input data-t-pin="${kind}|${l}|${role}" value="${p ? esc(p.pin.replace(/^IO/, 'GPIO')) : ''}" placeholder="–" aria-label="${G.laneName(l)} lane, ${esc(labelOf(kind, role))}">${p && K.isQ(p.pin) ? `<small>${esc(K.pinLabel(p.pin).replace(/^Q\d+ /, ''))}</small>` : ''}</td>`;
    };
    const mine = new Set(LANES.flatMap(l => S.beamsOf(strip, l).map(x => x.role as string)));
    const rows = (kind: 'inputs' | 'outputs', keys: readonly { key: string; label: string }[]) =>
      keys
        .filter(r => kind === 'outputs' || mine.has(r.key) || LANES.some(l => (lay.inputs[l] as Rec)[r.key]))
        .map(r => {
          const pos = kind === 'inputs' ? S.posOf(strip, 'L', r.key as Drag.Role) : null;
          return `<tr><th>${esc(r.label)}<small>${ok(pos) ? (pos === 0 ? 'the start line' : G.len(pos)) : kind === 'inputs' && !mine.has(r.key) ? 'not on this strip' : ''}</small></th>${cell(kind, 'L', r.key)}${cell(kind, 'R', r.key)}</tr>`;
        })
        .join('');
    const warn = K.check(lay, b),
      missing = [...mine].filter(r => LANES.some(l => S.beamsOf(strip, l).some(x => x.role === r) && !(lay.inputs[l] as Rec)[r]));
    const sr = K.infoOf(b).sr;
    const empty = onBoard && link.layoutRead && !hasPins(link.layout);
    return `<section class="drp-card"><header><h3>The board</h3><span class="drp-right drp-sub">${onBoard ? 'As the connected board says' : 'Choose the board you have'}</span></header><div class="drt-boards" role="radiogroup" aria-label="Board">${(['mega', 'nano', 'uno', 'esp32'] as Board[]).map(x => `<button type="button" role="radio" aria-checked="${x === b}" data-t-board="${x}"${onBoard && x !== b ? ' disabled' : ''}><b>${esc(K.BOARD_NAMES[x].replace(/^Arduino /, ''))}</b><em class="num">${BOARD_LINE[x][0]}</em><small>${BOARD_LINE[x][1]}</small></button>`).join('')}</div></section>
    <section class="drp-card"><header><h3>Pins per lane</h3><span class="drp-right">${onBoard ? `<button type="button" class="btn small" data-t-act="wire|stage" aria-pressed="${wireOn}">${icon('search', 14)} ${wireOn ? 'Stop finding' : 'Find a wire'}</button>` : ''}<button type="button" class="btn small" data-t-act="rec|stage">Recommended wiring</button><button type="button" class="btn small" data-t-act="print|stage">${icon('pdf', 14)} Print the pin map</button></span></header>${
      wireOn
        ? `<div class="drp-note${wire ? ' good' : ''}"><span>${wire ? `<b class="num">${esc(K.pinLabel(wire.pin))}</b> · ${esc(whoHas(lay, wire.pin))} · seen ${wire.at}` : 'Break a beam by hand, or touch its wire to GND: the pin that changes shows here.'}</span></div>`
        : ''
    }${empty ? `<div class="drp-note warn"><span><b>This board has no pins yet.</b> Below is the wiring the app suggests. Make it match yours, then put it on the board.</span><button type="button" class="btn primary" data-t-act="put|stage">Put these pins on the board</button></div>` : `<div class="drp-note"><span><b>Check that this matches your wiring</b>${onBoard ? '' : ' before you connect the board'}. The app cannot see what hangs on an output: a relay on a pin that is set as a lamp switches with that lamp. Wired differently? Type your own pin.</span></div>`}${missing.length ? `<div class="drp-note warn"><span><b>${esc(missing.map(r => G.ROLE_NAME[r as Drag.Role]).join(', '))}</b> of this strip ${missing.length === 1 ? 'has' : 'have'} no pin${b === 'nano' || b === 'uno' ? `. A ${K.BOARD_NAMES[b].replace(/^Arduino /, '')} has room for six beams per lane: use a Mega or an ESP32 for more` : ''}.</span></div>` : ''}${warn.map(w => `<div class="drp-note warn"><span>${esc(w)}</span></div>`).join('')}<div class="drp-tablebox drt-pins"><table><thead><tr><th>What</th><th>${tile('L')} Left · lane 1</th><th>${tile('R')} Right · lane 2</th></tr></thead><tbody><tr class="g"><td colspan="3">Beams · inputs, in strip order</td></tr>${rows('inputs', K.IN_ROLES)}<tr class="g"><td colspan="3">Tree and lights · outputs</td></tr>${rows('outputs', K.OUT_ROLES)}</tbody></table></div><footer>${lay.sr ? `The outputs go through ${lay.sr} shift registers (74HC595): data ${K.pinLabel(sr.data)}, clock ${K.pinLabel(sr.clock)}, latch ${K.pinLabel(sr.latch)}, OE ${K.pinLabel(sr.oe)}. ` : ''}A pin gives a 5 V signal (3.3 V on an ESP32), never power: a relay module switches the track voltage of a lane, a driver chip feeds the lamps. No lane power relays? Clear their boxes. ${onBoard && !empty ? 'A changed pin is saved on the board at once.' : ''}</footer>${onBoard && saved().layout && JSON.stringify(K.cleanLayout(saved().layout, b)) !== JSON.stringify(lay) ? `<div class="row"><button type="button" class="btn" data-t-act="send|stage">Send the pins kept in the app to the board</button></div>` : ''}</section>`;
  }
  const hasPins = (lay: Layout | null) =>
    !!lay && LANES.some(l => Object.keys(lay.inputs[l]).length > 0 || Object.keys(lay.outputs[l]).length > 0);
  const whoHas = (lay: Layout, pin: string) => {
    for (const k of ['inputs', 'outputs'] as const)
      for (const l of LANES)
        for (const [r, p] of Object.entries(lay[k][l]) as [string, { pin: string }][])
          if (p.pin === pin) return `${G.laneName(l)} lane, ${labelOf(k, r)}`;
    const btn = K.BUTTONS.find(x => lay.buttons[x.key]?.pin === pin);
    if (btn) return btn.label;
    return 'not in use yet: type it in the table';
  };
  // what a sensor signal is pulled up to: a pin of an ESP32 takes 3.3 V at most
  const volts = (b: Board) => (b === 'esp32' ? '3.3 V' : '5 V');
  // one lane's power through its relay module, drawn: the track's own circuit above, the three wires to the board below
  function powerSvg(pin: string) {
    const box = (x: number, y: number, w: number, a: string, b = '') =>
      `<rect x="${x}" y="${y}" width="${w}" height="46" rx="6" fill="none" stroke="currentColor" stroke-width="1.5"/><text x="${x + w / 2}" y="${y + (b ? 20 : 28)}" text-anchor="middle" font-weight="700">${a}</text>${b ? `<text x="${x + w / 2}" y="${y + 36}" text-anchor="middle" font-size="11">${b}</text>` : ''}`;
    const line = (d: string, dash = false) =>
      `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${dash ? 1.5 : 2.5}"${dash ? ' stroke-dasharray="5 4"' : ''}/>`;
    return `<svg viewBox="0 0 720 260" role="img" aria-label="Lane power: track supply plus, fuse, relay COM and NO, controller, lane, and straight back to minus. The board only switches the relay module." style="width:100%;max-width:720px;display:block" font-size="13" font-family="inherit" fill="currentColor">${box(10, 64, 100, 'Track supply', '+ out, − back')}${box(150, 64, 80, 'Fuse')}${box(280, 64, 150, 'Relay module', 'COM · NO')}${box(480, 64, 100, 'Controller')}${box(620, 64, 90, 'Lane')}${line('M110 87H150')}${line('M230 87H280')}${line('M430 87H480')}${line('M580 87H620')}${line('M665 64V32H60V64')}<text x="362" y="22" text-anchor="middle" font-size="12">Track −, straight back to the supply. It never goes to the board.</text>${box(280, 200, 150, 'Board', 'its own 5 V')}${line('M300 200V110', true)}${line('M355 200V110', true)}${line('M410 200V110', true)}<g font-size="11"><text x="292" y="159" text-anchor="end">5 V to VCC</text><text x="361" y="159">GND</text><text x="418" y="159">${esc(pin)} to IN</text></g></svg>`;
  }
  const powerPin = (lay: Layout) => {
    const p = lay.outputs.L.power || lay.outputs.R.power;
    return p ? K.pinLabel(p.pin) : 'its pin';
  };
  // how the sensors, the relays and the lamps on the board behave
  function wiresHtml(strip: Drag.Strip) {
    const link = DragSources.boardLink(),
      lay = layoutNow(strip),
      old = link.connected && link.version && !K.newer(link.version.version, '1.1.0'),
      timed = LANES.flatMap(l => Object.entries(lay.inputs[l]) as [string, { lockoutMs: number }][]).filter(
        ([r]) => K.lockoutDefault(r) > 0
      ),
      lock = timed.length ? timed[0][1].lockoutMs : 300;
    const row = (t: string, s: string, c: string) =>
      `<div class="drp-row"><div><b>${t}</b><small>${s}</small></div><div class="drp-ctl">${c}</div></div>`;
    const lowHigh = (id: string, v: number, name: string, low = '0') =>
      G.seg(
        id,
        [
          [low, 'Low'],
          [low === '0' ? '1' : '0', 'High']
        ],
        String(v),
        name
      );
    const step = (id: string, v: number | string, by: number, name: string) =>
      `<span class="drp-step"><button type="button" data-t-${id}="${-by}" aria-label="Less">−</button><input inputmode="decimal" data-t-${id}in value="${v}" aria-label="${name}, milliseconds"><button type="button" data-t-${id}="${by}" aria-label="More">+</button></span><span class="drp-unit">ms</span>`;
    return `<section class="drp-card"><header><h3>Sensors</h3></header>${row(
      'A blocked beam reads',
      'Low for the usual break-beam sensor. Does every beam light while nothing is in it? Then choose High.',
      lowHigh('inv', invOf(lay, 'inputs'), 'A blocked beam reads')
    )}${row(
      'Ignore a flicker of the staging beams up to',
      old
        ? 'This needs sketch 1.1 or later on the board.'
        : 'A car that stands in the stage beam can tremble. Only a change that lasts longer counts, so a flicker is no red light. The time stays the moment the car really left.',
      old ? G.badge('Not on this board') : step('stage', lay.stageUs / 1000, 0.5, 'Ignore a flicker of the staging beams')
    )}${row('Ignore a beam again for', 'One car can break a beam more than once: its body, its wing. The first break counts. This is for the beams along the strip; the staging beams must see every move.', step('lock', lock, 50, 'Ignore a beam again'))}</section>
    <section class="drp-card"><header><h3>Relays and lamps</h3></header>${row(
      'A relay switches on at',
      'High is the safe choice. Many relay modules have a jumper for it: set it to H. A module that only knows Low works too, but can click on for a moment while the board starts.',
      lowHigh('relay', invOf(lay, 'outputs', 'power'), 'A relay switches on at', '1')
    )}${row('A lamp switches on at', 'High with a ULN2803A driver chip, or with the shift registers and that chip behind them.', lowHigh('lamp', invOf(lay, 'outputs', 'green'), 'A lamp switches on at', '1'))}<footer>Take the cars off the strip before you change these, then try every relay and lamp in Beam Check. Lane power on before you asked for it? Then the relay is set the wrong way round here.</footer></section>
    <section class="drp-card"><header><h3>How a lane gets its power</h3></header><p class="drp-line">The board never carries the track voltage. It gives a small signal to a relay module, and the contact of that relay opens and closes the plus wire of one lane. One relay per lane.</p>${powerSvg(powerPin(lay))}<ul class="drp-line"><li>Use a relay <b style="font-family:inherit">module</b>, not a bare relay: a coil needs more than a pin can give.</li>${boardNow() === 'esp32' ? '<li>With an ESP32 the module must switch on at <b style="font-family:inherit">3.3 V</b>.</li>' : ''}<li>Take the <b style="font-family:inherit">NO</b> contact, so the lane is dead when the board is off.</li><li>The contact must be rated for the current of your motors, at direct current.</li><li>Lane power is optional. Without it everything is timed as usual; only power at the green and power off after a foul do nothing.</li></ul></section>`;
  }
  // the buttons at the strip: their pins, their contacts, what a lane call does
  const BTN_SAYS: Record<string, string> = {
    stop: 'Cuts the power of both lanes at once and stops the tree. The board does it by itself, also when the app hangs. It stays off until you press Continue.',
    callL: 'A racer presses it before the tree starts: the start waits, and the screen says who called.',
    callR: 'The same for the right lane.',
    next: 'Calls the next pair, like the key C. It does nothing while a pair is on the strip.',
    swap: 'Swaps the lanes of the next pair, like the key S.'
  };
  function buttonsHtml(strip: Drag.Strip) {
    const link = DragSources.boardLink(),
      b = boardNow(),
      lay = layoutNow(strip),
      on = link.connected && link.version,
      old = on && !K.newer(link.version.version, '1.2.0'),
      free = freePins(lay, b).sort((x, y) => Number(K.infoOf(b).fast.has(x)) - Number(K.infoOf(b).fast.has(y)));
    const rows = K.BUTTONS.map(x => {
      const p = lay.buttons[x.key];
      return `<tr><th>${esc(x.label)}<small>${esc(BTN_SAYS[x.key])}</small></th><td><i class="${on && link.pressed[x.key] ? 'lit' : ''}"></i><input data-t-btn="${x.key}" value="${p ? esc(p.pin.replace(/^IO/, 'GPIO')) : ''}" placeholder="–" aria-label="${esc(x.label)}, pin"${old ? ' disabled' : ''}></td><td>${
        p && !old
          ? G.seg(
              'nc-' + x.key,
              [
                ['0', 'Closes'],
                ['1', 'Opens']
              ],
              String(p.inv),
              `${x.label}: its contact when pressed`
            )
          : ''
      }</td></tr>`;
    }).join('');
    return `${
      link.stopped
        ? `<div class="drp-note warn"><span><b>The stop button was pressed: the lane power is off.</b> ${raceKept() ? 'Press Continue in the race window.' : 'Is the strip clear? Then press Continue.'}</span>${raceKept() ? '' : '<button type="button" class="btn primary" data-t-act="resume|stage">Continue</button>'}</div>`
        : ''
    }<section class="drp-card"><header><h3>Buttons at the strip</h3></header>${
      old
        ? `<div class="drp-note warn"><span><b>The board runs sketch ${esc(link.version.version)}. Buttons need 1.2 or later.</b> Download it on the Sketch tab and upload it. The board keeps its pins.</span></div>`
        : ''
    }<div class="drp-tablebox drt-pins"><table class="drt-btns"><thead><tr><th>Button</th><th>Pin</th><th>Its contact, when pressed</th></tr></thead><tbody>${rows}</tbody></table></div><footer>${free.length ? `Free pins: ${esc(free.slice(0, 8).map(K.pinLabel).join(', '))}${free.length > 8 ? ' and more' : ''}.` : 'Every pin that can take a button is in use. Free one under Board &amp; pins.'} Leave a field empty for a button you do not have.</footer></section>
    <section class="drp-card"><header><h3>What a lane call does</h3></header><div class="drp-row"><div><b>Before the tree starts</b><small>Once the tree runs, a call button does nothing: nobody can stop the other lane.</small></div><div class="drp-ctl">${G.seg(
      'lanecall',
      [
        ['hold', 'Hold the start'],
        ['show', 'Only show it'],
        ['off', 'Nothing']
      ],
      String(state.settings.laneCall || 'hold'),
      'What a lane call does'
    )}</div></div></section>
    <section class="drp-card"><header><h3>How to wire them</h3></header><ul class="drp-line"><li>Put each button between its pin and <b style="font-family:inherit">GND</b>. It needs no resistor and no voltage.</li><li>For the stop button, take one with <b style="font-family:inherit">two contacts</b>. One goes to the board. Run the other one, of the kind that opens (NC), in the wire that feeds the coils of the power relays. The lanes then lose their power even when the board or the computer hangs.</li><li>An NC contact on the board side is safer too: a broken wire then counts as pressed. Choose <b style="font-family:inherit">Opens</b> for it.</li><li>Test the stop button before every race day, with the lane power on.</li></ul><footer>TrackMate’s circuit interface has its own call button. In a race that one stops the run as well, but through the computer.</footer></section>`;
  }
  function sketchHtml() {
    const b = boardNow(),
      link = DragSources.boardLink(),
      v = link.connected && link.version ? link.version.version : '',
      mine = typeof StageSketch !== 'undefined' ? StageSketch.version : '';
    const row = (t: string, s: string, c: string) =>
      `<div class="drp-row"><div><b>${t}</b><small>${s}</small></div><div class="drp-ctl">${c}</div></div>`;
    return `<section class="drp-card"><header><h3>The sketch</h3></header>${row('Sketch for the board', `One sketch for the Mega, Uno, Nano and ESP32. Unpack the zip, open SlotForgeStage.ino in the Arduino IDE, choose ${esc(K.BOARD_NAMES[b])} and upload. The pins are set in this app, so there is nothing to change in the sketch.`, `<code>SlotForgeStage-${esc(mine)}.zip</code><button type="button" class="btn${v ? '' : ' primary'}" data-t-act="sketch|stage">${icon('down', 14)} Download</button>`)}${row('On the board now', 'The board says which sketch it runs when it connects.', v ? G.badge(v === mine ? `${v} · up to date` : `${v} · this app has ${mine}`, v === mine ? 'green' : 'amber') : G.badge('Not connected'))}<footer>A new version of the sketch may ask for the pins again: this page then offers to put them back on the board.</footer></section>`;
  }
  const connHtml = () => {
    const link = DragSources.boardLink(),
      on = link.connected;
    return `<section class="drp-card"><header><h3>Connection</h3></header><ol class="drt-steps"><li class="${on ? 'ok' : ''}"><b>Upload the sketch</b> once with the Arduino IDE (the Sketch tab has it).</li><li class="${on ? 'ok' : ''}"><b>Plug the board in</b> by USB and press Connect. The first time you choose its port; after that SlotForge Stage remembers it.</li><li class="${on && link.version && link.layoutRead && hasPins(link.layout) ? 'ok' : ''}"><b>Check the pins</b> on the next tab and put them on the board. Then roll a car in Test the beams.</li></ol><div class="row">${on ? '<button type="button" class="btn" data-t-act="disconnect|stage">Disconnect</button>' : '<button type="button" class="btn" data-t-act="connect|stage">Connect the board</button>'}${(state.settings as Rec).stageDevice ? '<button type="button" class="btn" data-t-act="choose|stage">Choose another port…</button>' : ''}</div><footer>When the app stops, or the cable comes out, the board switches the lane power off and both red bulbs on after three seconds. Keep a real switch in the track supply as well: this is not an emergency stop.</footer></section>`;
  };
  const diagHtml = () => {
    const l = DragSources.boardLink();
    const on = !!(l && l.connected),
      lost =
        on && l.lost
          ? `<div class="drp-note warn"><span><b>${l.lost} ${l.lost === 1 ? 'line' : 'lines'} of the board got lost or came in damaged.</b> The app asked for the last beam changes again, so a few lost lines do not cost you a time. Keeps it counting up? Try another USB cable, and keep it away from the motors and the track supply.</span></div>`
          : '';
    const ms = (us: number) => (us < 100000 ? (us / 1000).toFixed(1) : String(Math.round(us / 1000))) + ' ms';
    const rows = on
      ? (K.IN_ROLES as readonly { key: string; label: string }[])
          .filter(r => LANES.some(x => l.layout && l.layout.inputs[x][r.key]))
          .map(
            r =>
              `<tr><th>${esc(r.label)}</th>${LANES.map(x => {
                const p = l.layout.inputs[x][r.key],
                  c = counts[x][r.key];
                if (!p) return `<td class="${x}">–</td><td></td>`;
                return `<td class="${x}"><i class="${l.beams[x][r.key] ? 'lit' : ''}"></i><b class="num">${c ? c.n : 0}</b></td><td>${l.noisy[x][r.key] ? G.badge('Keeps switching', 'red') : c && c.from !== null ? 'blocked now' : c && c.us !== null ? `<span class="num">${ms(c.us)}</span>` : ''}</td>`;
              }).join('')}</tr>`
          )
          .join('')
      : '';
    return `<section class="drp-card"><header><h3>Sensor test</h3><span class="drp-right"><button type="button" class="btn small" data-t-act="zero|x">Start at 0</button></span></header>${lost}${rows ? `<div class="drp-tablebox drt-pins"><table><thead><tr><th>Beam</th><th>${tile('L')} Breaks</th><th>Last break</th><th>${tile('R')} Breaks</th><th>Last break</th></tr></thead><tbody>${rows}</tbody></table></div><footer>Roll a car through: every beam must count one break. More than one? Raise "Ignore a beam again for". A beam that counts by itself has a loose wire, too much light on it, or no resistor to ${volts(boardNow())}.</footer>` : `<p class="drp-line">${on ? 'No beams on the board yet: see Board & pins.' : 'The beams show here when the board is connected.'}</p>`}</section><section class="drp-card"><header><h3>What the board sends</h3><span class="drp-right drp-sub">${on ? `${l.edges} beam changes · ${l.ticks} clock ticks` : 'Not connected'}</span></header><p class="drp-line">X is a beam (lane, beam, b blocked or c clear, µs), G a green, RL a red light, N a beam that keeps switching, T the clock.</p><pre class="drt-log" data-t-log>${esc((l ? l.lastLines : []).slice(-40).join('\n')) || 'Nothing received yet.'}</pre></section>`;
  };
  function stageHtml(strip: Drag.Strip) {
    const TABS: [string, string][] = [
      ['connection', 'Connection'],
      ['pins', 'Board & pins'],
      ['wires', 'Sensors & relays'],
      ['buttons', 'Buttons'],
      ['diag', 'Sensor test'],
      ['sketch', 'Sketch']
    ];
    return `<div class="drp-tabs" role="tablist">${TABS.map(([id, t]) => `<button type="button" role="tab" aria-selected="${tab === id}" data-t-tab="${id}">${esc(t)}</button>`).join('')}</div>${tab === 'pins' ? pinsHtml(strip) : tab === 'wires' ? wiresHtml(strip) : tab === 'buttons' ? buttonsHtml(strip) : tab === 'sketch' ? sketchHtml() : tab === 'diag' ? diagHtml() : connHtml()}`;
  }

  // ---- the TrackMate drag units: which one, where the cars stage, its sensors, its tree ----
  let dpSay = '',
    dpTree = false;
  function dragproHtml(profile: Drag.Profile) {
    const T = TrackmateDrag,
      link = T.link,
      c = T.conf(state.settings.tmDrag);
    const row = (t: string, s: string, ctl: string) =>
      `<div class="drp-row"><div><b>${t}</b><small>${s}</small></div><div class="drp-ctl">${ctl}</div></div>`;
    const beam: [string, string][] = [
      ['', 'Not used'],
      ['s60', '60 ft'],
      ['s330', '330 ft'],
      ['s660', '1/8 mile'],
      ['s1000', '1000 ft']
    ];
    const yes = (id: string, v: boolean, name: string) =>
      G.seg(
        id,
        [
          ['0', 'No'],
          ['1', 'Yes']
        ],
        v ? '1' : '0',
        name
      );
    // (the port is remembered as soon as it opens, also a wrong one)
    const other = (state.settings as Rec).tmDragDevice
      ? '<button type="button" class="btn" data-t-act="choose|dragpro">Choose another port…</button>'
      : '';
    const said = !link.connected
      ? ''
      : link.silent()
        ? `<div class="drp-note warn"><span><b>The port is open, but the unit does not answer.</b> Is its power on, is the right unit chosen above, and is this the right port? Is DragPro still open? Close it first.</span>${other}</div>`
        : link.version
          ? `<p class="drp-line">The unit says: <b style="font-family:inherit">${esc(link.version)}</b></p>`
          : '';
    const lights = link.connected
      ? `<div class="drp-tablebox drt-pins"><table><thead><tr><th>Beam</th><th>Left</th><th>Right</th></tr></thead><tbody>${T.BEAMS.map(
          b =>
            `<tr><th>${b.label}</th>${LANES.map(l => {
              const v = link.beams[l][b.key];
              return `<td class="${l}"><i class="${v ? 'lit' : ''}"></i>${v === undefined ? '–' : v ? 'blocked' : 'clear'}</td>`;
            }).join('')}</tr>`
        ).join('')}</tbody></table></div>`
      : '<p class="drp-line">Connect the unit to see its beams here.</p>';
    return `<section class="drp-card"><header><h3>Your unit</h3>${other && !(link.connected && link.silent()) ? `<span class="drp-right">${other}</span>` : ''}</header>${said}${row(
      'Which one is it?',
      'The name is on the box. The DragPro 900 (wireless) is not supported.',
      G.seg(
        'dpmodel',
        [
          ['3000', 'DragPro 2000 / 3000'],
          ['500', 'DragPro 500 (wired)']
        ],
        c.model,
        'Which unit'
      )
    )}${row(
      'Where the cars stage',
      'In both beams, or only in the prestage beam, just before the stage beam. The unit lights its staging lamps that way too.',
      G.seg(
        'dpstage',
        [
          ['in', 'In the stage beam'],
          ['before', 'Before it']
        ],
        c.stageMode,
        'Where the cars stage'
      )
    )}${(['mid1', 'mid2', 'aux'] as const)
      .map((k, i) =>
        row(
          `The ${['Mid 1', 'Mid 2', 'AUX'][i]} sensor is the`,
          ['Usually the 60 ft beam.', 'Usually the beam at half track.', 'The extra pair of sensors.'][i],
          G.select('dp' + k, beam, c[k], ['Mid 1', 'Mid 2', 'AUX'][i])
        )
      )
      .join(
        ''
      )}${row('Turn the sensor signal round', 'Only when a beam reads blocked while nothing is in it.', yes('dpinvs', c.invertSensors, 'Turn the sensor signal round'))}${row(
      'Turn the tree signal round',
      'Only when the lamps that should be off are on.',
      yes('dpinvt', c.invertTree, 'Turn the tree signal round')
    )}<footer>The kind of tree, its times and the handicap come from the rule profile of the race. The unit switches no lane power.</footer></section>
    <section class="drp-card"><header><h3>Its Christmas tree</h3><span class="drp-right drp-sub">${esc(dpSay)}</span></header><div class="row"><button type="button" class="btn" data-t-act="dpfull|dragpro"${link.connected ? '' : ' disabled'}>Run the full tree</button><button type="button" class="btn" data-t-act="dppro|dragpro"${link.connected ? '' : ' disabled'}>Run the pro tree</button><button type="button" class="btn" data-t-act="dpshow|dragpro"${link.connected ? '' : ' disabled'}>Light show</button><button type="button" class="btn" data-t-act="dpoff|dragpro"${link.connected ? '' : ' disabled'}>Lamps off</button></div><footer>With the times of the rule profile: full ${(profile.amberMs / 1000).toFixed(3)} s, pro ${(profile.proDelayMs / 1000).toFixed(3)} s. The unit may wait until both stage beams are blocked.</footer></section>
    <section class="drp-card"><header><h3>Its sensors now</h3><span class="drp-right">${link.connected && c.model === '500' ? `<button type="button" class="btn small" data-t-act="dptest|dragpro">${link.mode === 'test' ? 'Back to the staging beams' : 'Test every sensor'}</button>` : ''}</span></header><div data-t-dpbeams>${lights}</div></section>`;
  }

  async function render(box: HTMLElement): Promise<void> {
    G.css();
    if (typeof ptPageDispose === 'function') ptPageDispose();
    stop();
    if (state.hwSub === 'mega' || state.hwSub === 'nano' || state.hwSub === 'uno') state.hwSub = 'stage';
    if (NOHW.includes(state.hwSub)) state.hwSub = 'nohw';
    if (!RAIL.some(r => r[0] === state.hwSub)) state.hwSub = 'overview';
    const sub = state.hwSub,
      { rec, strip } = await stripNow(),
      setups = (await api.list('racesetups')) as unknown as Rec[],
      profs = (await api.list('dragprofiles')) as unknown as Rec[],
      set = setups.find(x => x.id === state.settings.lastSetupId) || setups[0],
      profile = D.profileOf((set && profs.find(p => p.id === set.ruleProfile)) || null);
    if (box.isConnected === false || state.hwSub !== sub || state.settingsSub !== 'hardware') return;
    const old = Devices.notice(state.settings);
    box.innerHTML = `<div class="drp drt"><div class="drt-shell">${railHtml(sub)}<div class="drt-page"><p class="drp-line">Used by every session. Where the beams are comes from Database › Strips${rec ? `; this is <b style="font-family:inherit">${esc(rec.name)}</b>` : ''}.</p>${old ? `<div class="drp-note warn" role="status"><span>${esc(old)}</span></div>` : ''}<div data-t-hero></div><div data-t-body></div></div></div></div>`;
    const hero = box.querySelector('[data-t-hero]') as HTMLElement,
      body = box.querySelector('[data-t-body]') as HTMLElement;
    const id = sub === 'overview' ? chosen() : sub;
    const again = () => void render(box);
    const liveBox = () => box.querySelector('[data-t-live]') as HTMLElement | null;
    const liveCard = () =>
      `<section class="drp-card"><header><h3>Live strip</h3>${G.badge('Listening', 'green')}<span class="drp-right"><button type="button" class="btn small" data-t-act="clear|x">Clear</button></span></header><div data-t-live>${liveHtml(strip)}</div><footer>Nothing is saved here. Between the beams: the time from one to the next on the last pass.</footer></section>`;
    const draw = () => {
      if (sub !== 'forgotten' && sub !== 'plugin' && sub !== 'lamps') hero.innerHTML = heroHtml(id, strip, rec);
      if (sub === 'overview') body.innerHTML = `${Devices.get(id)!.caps.beams ? liveCard() : ''}${treeHtml(profile)}${cardsHtml()}`;
      else if (sub === 'stage') body.innerHTML = stageHtml(strip);
      else if (sub === 'dragpro') body.innerHTML = dragproHtml(profile);
      else if (sub === 'virtual')
        body.innerHTML = `${chosen() === 'virtual' ? liveCard() : ''}<section class="drp-card"><header><h3>What it does</h3></header><p class="drp-line">Two simulated cars stage and run by themselves on a simulated SlotForge Stage board, with the reaction time and ET of the cars you chose: the car's best pass, or about 1.08 s on 1/8 mile in 1/24. Use it to try a race night, the voice and the screens without a wire.</p><p class="drp-line">Its passes are saved like any other, marked with this source. Delete them with the event when you were only trying.</p></section>`;
      else if (sub === 'nohw')
        body.innerHTML = `<div class="drt-cards three">${NOHW.map(x => {
          const d = Devices.get(x)!;
          return `<article class="${chosen() === x ? 'on' : ''}"><span>${icon(x === 'judge' ? 'flag' : x === 'manual' ? 'text' : 'lights', 24)}</span><div><b>${esc(d.name)}</b><small>${esc(d.sub)}</small><p class="${chosen() === x ? 'on' : ''}"><i></i>${chosen() === x ? 'In use' : esc(d.note)}</p>${chosen() === x ? '' : `<button type="button" class="btn small" data-t-act="use|${x}">Use it</button>`}</div></article>`;
        }).join('')}</div>`;
    };
    if (sub === 'trackmate') {
      body.id = 'hwbox'; // (hardwareui.ts draws it again under this name when the Trackmate connects or its cable is pulled)
      hero.innerHTML = heroHtml(id, strip, rec);
      renderHardwareSettings(body);
    } else if (sub === 'plugin') renderPluginTimingSettings(body);
    else if (sub === 'lamps') offs.push(LampBoardUI.mount(body));
    else if (sub === 'forgotten') {
      body.innerHTML = `<h3 class="drp-h2">Forgotten devices</h3><p class="drp-line" style="margin:6px 0 12px">USB devices you said are not timing hardware. SlotForge Stage does not ask about them again until you choose Ask again.</p>${forgottenHtml(state.settings.hwIgnored, (k: string) => (typeof HwDetect !== 'undefined' && (HwDetect as any).nameOf ? (HwDetect as any).nameOf(k) : ''))}`; // any: HwDetect has no nameOf (yet), read only when it is there
    } else draw();

    // the link of the source in use: the live strip, the pins that light, a wire that is looked for
    const link = sub === 'lamps' ? null : linkOf(sub === 'stage' ? 'stage' : chosen());
    let dirty = false;
    if (link) {
      offs.push(
        link.on((e: any) => {
          // any: a link event (its fields depend on its type)
          if (e.type === 'edge') {
            edge(lanes[e.lane as Lane], e.role, e.edge, e.boardUs);
            tally(counts, e.lane, e.role, e.edge, e.boardUs);
            dirty = true;
          } else if (e.type === 'beam' || e.type === 'noise' || e.type === 'lost' || e.type === 'button') dirty = true;
          else if (e.type === 'stopped') draw();
          else if (e.type === 'finder') {
            if (finding) {
              if (found(finding, findLane, e.pin, Date.now()) || finding.say) drawFind();
            } else if (wireOn) {
              wire = { pin: e.pin, at: G.time(new Date().toISOString()) };
              dirty = true;
            }
          } else if ((e.type === 'layout' || e.type === 'hello') && sub !== 'trackmate') draw();
          else if (e.type === 'message') {
            note = 'The board says: ' + e.text;
            dirty = true;
          }
        }),
        link.onStatus((on: boolean) => {
          if (!on) wireOn = false; // (a board that comes back does not listen any more)
          if (box.isConnected !== false) return again();
          finderOff();
          stop();
        })
      );
      if (link.connected && !link.layoutRead) link.send(K.C.dump());
    }
    if (sub === 'dragpro') {
      const l = TrackmateDrag.link,
        look = () => `${JSON.stringify(l.beams)}${l.silent()}${l.version}`;
      let shown = look();
      const t = setInterval(() => {
        if (box.isConnected === false) return stop();
        const focus = document.activeElement;
        if (look() === shown || (focus && body.contains(focus) && focus.tagName === 'SELECT')) return;
        shown = look();
        draw();
      }, 200);
      offs.push(
        () => clearInterval(t),
        () => {
          if (dpTree && l.connected && !raceKept()) l.send([...TrackmateDrag.C.cancel(), ...TrackmateDrag.C.treeOff()]);
          dpTree = false;
          dpSay = '';
          if (l.mode === 'test' || (l.mode === 'quiet' && !raceKept())) l.mode = 'beams';
        }
      );
    }
    // (the page of the DragPro looks at its own silence: above)
    const sig = () =>
      `${chosen()}|${Devices.ready(chosen())}|${TrackmateDrag.link.connected}|${silent('stage')}|${silent('trackmate')}|${LampBoardUI.standing()[1]}`;
    const was = sig();
    timer = setInterval(() => {
      if (box.isConnected === false || !box.querySelector('.drt')) {
        finderOff();
        return stop();
      }
      if (sig() !== was) return again();
      if (!dirty) return;
      dirty = false;
      const l = liveBox();
      if (l) l.innerHTML = liveHtml(strip);
      else if (
        sub === 'stage' &&
        (tab === 'pins' || tab === 'diag' || tab === 'buttons') &&
        !(document.activeElement && body.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')
      )
        body.innerHTML = stageHtml(strip);
    }, 120);

    // ---- the window that finds the beams ----
    let dlg: HTMLDialogElement | null = null;
    const fitted = (l: Lane) => {
      const room = K.beamsOf(boardNow()) as string[];
      return S.beamsOf(strip, l)
        .map(b => b.role as string)
        .filter(r => room.includes(r));
    };
    function drawFind() {
      if (!dlg || !finding) return;
      const f = finding,
        l = findLane,
        used = LANES.filter(x => f.roles[x].length);
      const says = finderSays(f, layoutNow(strip));
      (dlg.querySelector('.drp-dbody') as HTMLElement).innerHTML =
        `<div class="drt-find">${used.map(x => `<button type="button" class="${x}${x === l ? ' now' : ''}" data-f-lane="${x}">${tile(x, true)}<span><b>${G.laneName(x)} lane</b><small>${f.pins[x].length === f.roles[x].length ? `${f.pins[x].length} of ${f.roles[x].length} beams found` : x === l ? `Roll the car now · ${f.pins[x].length} of ${f.roles[x].length}` : `${f.pins[x].length} of ${f.roles[x].length}`}</small></span>${f.pins[x].length === f.roles[x].length ? `<i>${icon('check', 14)}</i>` : ''}</button>`).join('')}</div><p class="drp-line">Roll a car slowly by hand through the <b style="font-family:inherit">${G.laneName(l)} lane</b>, from behind the prestage beam to past the finish. Every input that lights becomes the next beam.</p><ol class="drt-found">${f.roles[l].map((r, i) => `<li class="${i < f.pins[l].length ? 'ok' : i === f.pins[l].length ? 'now' : ''}"><i>${i + 1}</i><b class="num">${f.pins[l][i] ? esc(K.pinLabel(f.pins[l][i])) : '…'}</b><span>${G.ROLE_NAME[r as Drag.Role]}</span><small class="num">${f.pins[l][i] ? G.time(new Date(f.at[l][i]).toISOString()) : i === f.pins[l].length ? 'waiting' : ''}</small></li>`).join('')}</ol>${f.say ? `<div class="drp-note warn"><span>${esc(f.say)}</span></div>` : ''}${says.length ? `<div class="drp-note"><span><b>Your wiring can stay as it is.</b> The app will use: ${esc(says.join('; '))}.</span></div>` : ''}`;
      const okb = dlg.querySelector('[data-f-ok]') as HTMLButtonElement;
      okb.disabled = !used.every(x => f.pins[x].length === f.roles[x].length);
      if (f.pins[l].length === f.roles[l].length) {
        const next = used.find(x => f.pins[x].length < f.roles[x].length);
        if (next && next !== l) {
          findLane = next;
          drawFind();
        }
      }
    }
    function openFind() {
      const l = DragSources.boardLink();
      if (!l.connected) return;
      finding = newFinder({ L: fitted('L'), R: fitted('R') });
      findLane = 'L';
      dlg = document.createElement('dialog');
      dlg.className = 'appdlg drp-dlg drt-finddlg';
      dlg.setAttribute('aria-label', 'Find the beams');
      dlg.innerHTML = `<header class="drp-dhead"><i class="drp-dico">${icon('search', 20)}</i><div><div class="drp-eye">${rec ? esc(rec.name) : 'Your strip'} · lane power is off</div><h3>Find the beams</h3></div><button type="button" class="btn" data-f-x aria-label="Close">✕</button></header><div class="drp-dbody"></div><footer class="drp-dfoot"><button type="button" class="btn" data-f-again>Start this lane again</button><span style="flex:1"></span><button type="button" class="btn" data-f-x>Cancel</button><button type="button" class="btn primary" data-f-ok disabled>Use this order</button></footer>`;
      l.send(K.C.power(LANES, false));
      l.send(K.C.finder(true));
      const close = () => {
        l.send(K.C.finder(false));
        finding = null;
        dlg!.close();
        dlg!.remove();
        dlg = null;
      };
      dlg.addEventListener('cancel', e => {
        e.preventDefault();
        close();
      });
      dlg.onclick = async e => {
        const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
        if (!b || !finding) return;
        if (b.dataset.fX !== undefined) return close();
        if (b.dataset.fLane) findLane = b.dataset.fLane as Lane;
        if (b.dataset.fAgain !== undefined) {
          finding.pins[findLane] = [];
          finding.at[findLane] = [];
          finding.say = '';
        }
        if (b.dataset.fOk !== undefined) {
          const lay = finderLayout(finding, layoutNow(strip), boardNow());
          close();
          note = await saveLayout(lay, boardNow());
          return again();
        }
        drawFind();
      };
      document.body.appendChild(dlg);
      drawFind();
      dlg.showModal();
    }

    async function act(a: string, dev: string) {
      const d = Devices.get(dev),
        busy = raceKept();
      note = '';
      if (
        ['use', 'connect', 'choose', 'disconnect', 'find', 'runtree', 'bulbs', 'wire', 'send', 'put', 'rec'].concat(DP_ACTS).includes(a) &&
        busy &&
        !(a === 'connect' && dev === chosen()) // (the source of the race may still be connected, as under Tools in the race window)
      ) {
        note = 'Finish or leave the race first: it uses the timing hardware.';
        return draw();
      }
      if (a === 'use') {
        if ((await setTimingHw(dev)) === false) return;
        state.hwSub = sub === 'overview' ? 'overview' : deskOf(dev);
        if (dev === 'virtual') DragSources.virtualStart();
      }
      if (a === 'choose' && d && d.close) await d.close();
      if (a === 'use' || a === 'connect' || a === 'choose') {
        if (d && !Devices.ready(dev)) {
          if (d.connect)
            try {
              if (!(await d.connect(a === 'choose' ? 'choose' : true))) note = 'No board was chosen.';
            } catch (x) {
              note = 'It did not connect: ' + ((x as Error).message || x);
            }
          else if (dev === 'trackmate' || dev === 'plugin') {
            // (these connect on their own page)
            if (state.hwSub === dev) note = 'Connect it under Connection, below.';
            state.hwSub = dev;
          }
        }
        return again();
      }
      if (a === 'disconnect') {
        if (d && d.close) await d.close();
        else if (dev === 'trackmate') await tmClose();
        return again();
      }
      if (a === 'test') {
        if (rec) state.focusStrip = rec.id;
        state.tab = 'database';
        state.sub = 'beamcheck';
        return root.render();
      }
      if (a === 'clear') {
        lanes = { L: newLane(), R: newLane() };
        const l = liveBox();
        if (l) l.innerHTML = liveHtml(strip);
        return;
      }
      if (a === 'zero') {
        counts = newCounts();
        return draw();
      }
      if (DP_ACTS.includes(a)) {
        const T = TrackmateDrag,
          u = T.link;
        if (a === 'dptest') {
          if (u.mode === 'test') u.mode = 'beams';
          else {
            u.send(T.C.testStart(u.model));
            u.mode = 'test';
          }
          return draw();
        }
        if (dpTree) u.send(T.C.cancel());
        dpTree = a !== 'dpoff';
        u.mode = dpTree ? 'quiet' : 'beams';
        dpSay =
          a === 'dpfull' ? 'The full tree was started' : a === 'dppro' ? 'The pro tree was started' : a === 'dpshow' ? 'Light show' : '';
        if (a === 'dpfull' || a === 'dppro')
          u.send([
            ...T.C.setup(T.conf(state.settings.tmDrag), { amberMs: profile.amberMs, proDelayMs: profile.proDelayMs, limitMs: 10000 }),
            ...T.C.handicap(u.model, { L: 0, R: 0 }),
            ...T.C.start(a === 'dppro' ? 'pro' : 'full')
          ]);
        else u.send(a === 'dpshow' ? T.C.show() : T.C.treeOff());
        return draw();
      }
      if (a === 'find') return openFind();
      const l = DragSources.boardLink();
      if (a === 'runtree')
        return l.send(
          K.C.tree({
            mode: treeKind,
            amberMs: profile.amberMs,
            proDelayMs: profile.proDelayMs,
            ambersStayLit: profile.ambersStayLit,
            launch: [],
            powerAtGreen: []
          })
        );
      if (a === 'bulbs') return l.send(K.C.testBulbs(2000));
      if (a === 'resume') {
        if (busy) return;
        if (l.pressed.stop) note = 'The stop button is still pressed. Let it go first.';
        else l.send(K.C.resume());
        return draw();
      }
      if (a === 'wire') {
        wireOn = !wireOn;
        wire = null;
        l.send(K.C.finder(wireOn));
        return draw();
      }
      if (a === 'rec') {
        const b = boardNow();
        if (
          !(await Dialog.confirm(
            `Put back the recommended wiring of the ${K.BOARD_NAMES[b]} for this strip? Pins you changed are replaced.`,
            { title: 'Recommended wiring', ok: 'Use it' }
          )) ||
          (await inRace())
        )
          return;
        note = await saveLayout(
          K.cleanLayout({ ...K.layout(b, { beams: S.beamsOf(strip, 'L').map(x => x.role) }), buttons: layoutNow(strip).buttons }, b),
          b
        );
        return again();
      }
      if (a === 'send') {
        note = await saveLayout(K.cleanLayout(saved().layout, boardNow()), boardNow());
        return again();
      }
      if (a === 'put') {
        note = await saveLayout(layoutNow(strip), boardNow());
        return again();
      }
      if (a === 'sketch') return download();
      if (a === 'print') return printPins(strip, rec, layoutNow(strip), boardNow());
    }
    box.onclick = (e: MouseEvent) => {
      const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
      if (!b || !box.contains(b)) return;
      const k = b.dataset;
      if (k.tSub) {
        note = '';
        finderOff();
        state.hwSub = k.tSub;
        return again();
      }
      if (k.tAct) {
        const [a, dev] = k.tAct.split('|');
        return void act(a, dev);
      }
      if (k.tTab) {
        tab = k.tTab;
        return draw();
      }
      if (k.tTree) {
        treeAt = k.tTree;
        const l = DragSources.boardLink();
        if (chosen() === 'stage' && l.connected && !raceKept()) {
          l.send(K.C.testOff());
          const role: Record<string, string> = { pre: 'prestage', a1: 'amber1', a2: 'amber2', a3: 'amber3' };
          const lit = TREE.find(x => x[0] === treeAt)![3].concat(
            treeAt === 'ambers' ? (treeKind === 'pro' ? ['a1', 'a2', 'a3'] : ['a1']) : []
          );
          lamps(
            treeAt === 'red'
              ? [
                  [['L'], 'red'],
                  [['R'], 'green']
                ]
              : lit.map((x): [Lane[], string] => [LANES, role[x] || x])
          );
        }
        return draw();
      }
      const dp =
        k.seg &&
        ({ dpmodel: 'model', dpstage: 'stageMode', dpinvs: 'invertSensors', dpinvt: 'invertTree' } as Record<string, string>)[k.seg];
      if (dp) return void dragpro({ [dp]: dp.startsWith('invert') ? k.val === '1' : k.val });
      if (k.seg === 'lanecall') {
        void Promise.resolve(api.setSettings({ laneCall: k.val })).then((s: SF.Settings) => {
          state.settings = s;
          draw();
        });
        return;
      }
      if (k.seg && k.seg.startsWith('nc-')) {
        const key = k.seg.slice(3) as keyof Layout['buttons'];
        return void change(lay => {
          if (lay.buttons[key]) lay.buttons[key]!.inv = Number(k.val);
        });
      }
      if (k.seg === 'treekind') treeKind = k.val as 'pro' | 'full';
      else if (k.seg === 'inv') return void every('inputs', p => ({ ...p, inv: Number(k.val) }));
      else if (k.seg === 'relay') return void every('outputs', (p, r) => (RELAYS.includes(r) ? { ...p, inv: Number(k.val) } : p));
      else if (k.seg === 'lamp') return void every('outputs', (p, r) => (RELAYS.includes(r) ? p : { ...p, inv: Number(k.val) }));
      else if (k.tLock) return void lockout(v => v + Number(k.tLock));
      else if (k.tStage) return void stageFilter(v => v + Number(k.tStage));
      else if (k.tBoard) return void board(k.tBoard as Board);
      else if (k.hdUnforget) return void unforget(k.hdUnforget);
      else return;
      draw();
    };
    async function dragpro(x: Record<string, unknown>) {
      if (raceKept()) {
        note = 'Finish or leave the race first: it uses the timing hardware.';
        return draw();
      }
      const T = TrackmateDrag,
        was = T.link.connected,
        c = T.conf({ ...T.conf(state.settings.tmDrag), ...x });
      state.settings = await api.setSettings({ tmDrag: c } as Partial<SF.Settings>);
      if (was && c.model !== T.link.model) {
        // (the other unit talks at another speed: the port opens again)
        await T.close();
        await T.connect(false).catch(() => false);
      }
      // (the unit hears it now, so its sensors below show it at once)
      if (T.link.connected) T.link.send(T.C.setup(c, { amberMs: profile.amberMs, proDelayMs: profile.proDelayMs, limitMs: 10000 }));
      again();
    }
    box.onchange = async (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.sel && /^dp(mid1|mid2|aux)$/.test(t.dataset.sel)) return void dragpro({ [t.dataset.sel.slice(2)]: t.value });
      if (t.dataset.tLockin !== undefined) {
        const n = G.numOf(t.value);
        if (n !== null) await lockout(() => n);
        return;
      }
      if (t.dataset.tStagein !== undefined) {
        const n = G.numOf(t.value);
        if (n !== null) await stageFilter(() => n);
        return;
      }
      if (t.dataset.tBtn && !(await inRace())) {
        const r = setButton(layoutNow(strip), boardNow(), t.dataset.tBtn, t.value);
        if (r.error) {
          await Dialog.alert(r.error + '.', { title: 'This pin cannot be used' });
          return draw();
        }
        note = await saveLayout(r.layout!, boardNow());
        return again();
      }
      if (!t.dataset.tPin || (await inRace())) return;
      const [kind, l, role] = t.dataset.tPin.split('|') as ['inputs' | 'outputs', Lane, string],
        r = setPin(layoutNow(strip), boardNow(), kind, l, role, t.value);
      if (r.error) {
        await Dialog.alert(r.error + '.', { title: 'This pin cannot be used' });
        return draw();
      }
      note = await saveLayout(r.layout!, boardNow());
      again();
    };
    // a race has the board: its pins and settings stay as they are until it is over
    const inRace = async () => {
      if (!raceKept() || !DragSources.boardLink().connected) return false;
      note = 'Finish or leave the race first: it uses the timing hardware.';
      draw();
      return true;
    };
    async function change(f: (lay: Layout) => void) {
      if (await inRace()) return;
      const lay: Layout = JSON.parse(JSON.stringify(layoutNow(strip)));
      f(lay);
      note = await saveLayout(lay, boardNow());
      again();
    }
    type Pin = { pin: string; inv: number; lockoutMs?: number };
    const every = (kind: 'inputs' | 'outputs', f: (p: Pin, role: string) => Pin) =>
      change(lay => {
        for (const l of LANES) for (const [r, p] of Object.entries(lay[kind][l]) as [string, Pin][]) (lay[kind][l] as Rec)[r] = f(p, r);
      });
    const lockout = (f: (ms: number) => number) =>
      every('inputs', (p, r) =>
        K.lockoutDefault(r) ? { ...p, lockoutMs: Math.max(0, Math.min(5000, Math.round(f(p.lockoutMs || 0)))) } : p
      );
    const stageFilter = (f: (ms: number) => number) =>
      change(lay => {
        lay.stageUs = Math.round(Math.max(0, Math.min(20, f(lay.stageUs / 1000))) * 1000);
      });
    async function board(b: Board) {
      const old = saved(),
        type = K.boardOf(old.type),
        plain = (x: Board) => K.layout(x, { beams: S.beamsOf(strip, 'L').map(y => y.role) });
      if (b === boardNow() && (DragSources.boardLink().connected || (old.layout && type === b))) return;
      if (
        old.layout &&
        JSON.stringify(K.cleanLayout(old.layout, type)) !== JSON.stringify(K.cleanLayout(plain(type), type)) &&
        !(await Dialog.confirm(
          `Change to the ${K.BOARD_NAMES[b]}? The pins you set for the ${K.BOARD_NAMES[type]} are replaced by the recommended wiring.`,
          { title: 'Another board', ok: 'Change it' }
        ))
      )
        return;
      state.settings = await api.setSettings({
        stageBoard: { type: b, layout: plain(b) }
      } as Partial<SF.Settings>);
      again();
    }
    async function unforget(key: string) {
      state.settings = await api.setSettings({ hwIgnored: (state.settings.hwIgnored || []).filter((k: string) => k !== key) });
      again();
    }
  }

  // the sketch as a zip, handed out by the page itself (nothing is fetched)
  function download() {
    const files = Object.keys(StageSketch.files).map(name => ({ name, text: StageSketch.files[name] as string }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ZipFile.make(files)], { type: 'application/zip' }));
    a.download = `SlotForgeStage-${StageSketch.version}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  function pinMapHtml(strip: Drag.Strip, rec: Rec | null, lay: Layout, b: Board) {
    const row = (kind: 'inputs' | 'outputs', r: { key: string; label: string }) => {
      const p = LANES.map(l => (lay[kind][l] as Record<string, { pin: string }>)[r.key]);
      if (!p[0] && !p[1]) return '';
      const pos = kind === 'inputs' ? S.posOf(strip, 'L', r.key as Drag.Role) : null;
      return `<tr><td>${esc(r.label)}</td><td>${ok(pos) ? G.len(pos) : ''}</td>${p.map(x => `<td>${x ? esc(K.pinLabel(x.pin)) : '–'}</td>`).join('')}<td></td></tr>`;
    };
    const sr = K.infoOf(b).sr;
    return `<h1>Pin map · ${esc(K.BOARD_NAMES[b])}</h1><p>${rec ? esc(rec.name) + ' · ' : ''}SlotForge Stage board</p><table><thead><tr><th>What</th><th>From the start line</th><th>Left · lane 1</th><th>Right · lane 2</th><th>Done</th></tr></thead><tbody>${K.IN_ROLES.map(r => row('inputs', r)).join('')}${K.OUT_ROLES.map(r => row('outputs', r)).join('')}${K.BUTTONS.filter(
      x => lay.buttons[x.key]
    )
      .map(
        x =>
          `<tr><td>${esc(x.label)}</td><td></td><td colspan="2">${esc(K.pinLabel(lay.buttons[x.key]!.pin))} · ${lay.buttons[x.key]!.inv ? 'opens' : 'closes'} when pressed</td><td></td></tr>`
      )
      .join(
        ''
      )}</tbody></table>${lay.sr ? `<p>Shift registers (74HC595) × ${lay.sr}: data ${K.pinLabel(sr.data)}, clock ${K.pinLabel(sr.clock)}, latch ${K.pinLabel(sr.latch)}, OE ${K.pinLabel(sr.oe)} with a 10 k resistor to ${volts(b)}.${b === 'esp32' ? ' Feed the 74HC595s from 3.3 V, not 5 V (only a 74HCT595 may have 5 V).' : ''}</p>` : ''}${LANES.some(l => lay.outputs[l].power) ? `<h2>Lane power, per lane</h2>${powerSvg(powerPin(lay))}${b === 'esp32' ? '<p>The relay module must switch on at 3.3 V: a pin of an ESP32 gives no more.</p>' : ''}` : ''}<p>A pin gives a signal, not power: a relay module for lane power, a driver chip (ULN2803A) for the lamps. One 4.7 k resistor from each sensor signal to ${volts(b)}${b === 'esp32' ? ', never to 5 V,' : ''} keeps motor noise out.${b === 'esp32' ? ' <b>A pin of an ESP32 takes 3.3 V at most.</b> A sensor may be fed from 5 V only when its signal stays at 3.3 V.' : ''} Do not feed more than about 500 mA from USB: with many beams give the sensors a 5 V supply of their own, its minus to the board's GND.</p>`;
  }
  const printPins = (strip: Drag.Strip, rec: Rec | null, lay: Layout, b: Board) =>
    G.printSlip(`<div class="full">${pinMapHtml(strip, rec, lay, b)}</div>`, 'Pin map');

  const lib = {
    render,
    newLane,
    edge,
    passOf,
    spots,
    newFinder,
    found,
    finderDone,
    finderLayout,
    finderSays,
    setPin,
    setButton,
    freePins,
    newCounts,
    tally,
    invOf,
    pinMapHtml,
    layoutNow,
    boardNow,
    download
  };
  root.TimingDesk = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var TimingDesk: typeof TimingDeskLib;
