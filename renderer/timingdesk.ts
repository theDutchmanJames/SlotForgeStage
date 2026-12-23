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
    const pin = K.normPin(text, board);
    if (!pin) return { error: `${text.trim().toUpperCase()} is not a pin of the ${K.BOARD_NAMES[board]}` };
    const no = K.problemOf(pin, kind === 'inputs', board, next.sr);
    if (no) return { error: no };
    for (const k of ['inputs', 'outputs'] as const)
      for (const l of LANES)
        for (const [r, p] of Object.entries(next[k][l]) as [string, { pin: string }][])
          if (p.pin === pin && !(k === kind && l === lane && r === role))
            return { error: `${K.pinLabel(pin)} is in use: ${G.laneName(l)} lane, ${labelOf(k, r)}` };
    side[role] = {
      pin,
      inv: side[role] ? side[role].inv : 0,
      ...(kind === 'inputs' ? { lockoutMs: side[role] ? side[role].lockoutMs : K.lockoutDefault(role) } : {})
    };
    return { layout: next };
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
    ['trackmate', 'TrackMate', 'gauge'],
    ['virtual', 'Virtual strip', 'parallel'],
    ['nohw', 'No hardware', 'clock'],
    ['plugin', 'Plugin', 'layers'],
    ['forgotten', 'Forgotten devices', 'ban']
  ];
  const NOHW = ['treeonly', 'manual', 'judge'];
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
    offs: (() => void)[] = [],
    timer: ReturnType<typeof setInterval> | null = null;

  const chosen = () => Devices.chosen(state.settings);
  const linkOf = (id: string) => (id === 'virtual' ? DragSources.virtualStart().link : id === 'stage' ? DragSources.boardLink() : null);
  const deskOf = (id: string) => (NOHW.includes(id) ? 'nohw' : id);
  const standing = (id: string): [string, string] => {
    const now = chosen(),
      use = deskOf(now) === id;
    if (id === 'forgotten') return ['off', `${(state.settings.hwIgnored || []).length} set aside`];
    if (id === 'nohw')
      return use ? ['on', `In use · ${Devices.get(now)!.name.replace(' (keys)', '')}`] : ['off', 'Tree only · typed · judge'];
    const on = Devices.ready(id);
    if (use) return on ? ['on', id === 'virtual' ? 'In use' : 'In use · connected'] : ['warn', 'In use · not connected'];
    if (id === 'virtual') return ['ready', 'Ready · 2 simulated cars'];
    return on
      ? ['ready', 'Connected · not in use']
      : ['off', id === 'trackmate' && state.settings.tmDevice ? 'Remembered' : 'Not connected'];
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
      K.layoutCommands(lay, board).forEach(c => l.send(c));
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
  const stop = () => {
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
      hw = !!dev.connect && dev.id !== 'virtual';
    const act = (a: string, t: string, main = false, ic = '') =>
      `<button type="button" class="btn${main ? ' primary' : ''}" data-t-act="${a}|${dev.id}">${ic ? icon(ic, 15) + ' ' : ''}${t}</button>`;
    const acts = [
      use ? '' : act('use', dev.connect && hw && !on ? 'Connect and use' : 'Use it', true, 'bolt'),
      use && hw && !on ? act('connect', 'Connect', true, 'bolt') : '',
      on && dev.caps.beams ? act('test', 'Test the beams', use, 'check') : '',
      on && dev.id === 'stage' ? act('find', 'Find the beams', false, 'search') : '',
      on && hw ? act('disconnect', 'Disconnect') : ''
    ].join('');
    return `<section class="drt-hero ${use ? (on ? 'on' : 'warn') : ''}"><span class="drt-dev">${icon((RAIL.find(r => r[0] === deskOf(dev.id)) || RAIL[0])[2], 40)}</span><div><div class="drp-eye">${use ? 'Times the passes' : 'Not in use'}</div><h2>${esc(dev.name)}</h2><p class="drt-state">${G.badge(on ? (hw ? 'Connected' : 'Ready') + (use ? ' · timing' : '') : 'Not connected', on ? 'green' : 'amber')} <span class="drt-facts">${dev.caps.beams ? facts(strip, rec, link) : esc(dev.sub)}</span></p><p class="drp-line">${esc(note || dev.note)}</p></div><div class="drt-acts">${acts}</div></section>`;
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
      return `<p class="drp-line">${Devices.get(id)!.caps.beams ? 'The beams show here as soon as the board is connected.' : 'This timing has no beams along the strip, so there is nothing to show here.'}</p>`;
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
      ['stage', 'trackmate', 'virtual', 'nohw', 'plugin'] as const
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
    return `<section class="drp-card"><header><h3>The board</h3><span class="drp-right drp-sub">${onBoard ? 'As the connected board says' : 'Choose the board you have'}</span></header><div class="drt-boards" role="radiogroup" aria-label="Board">${(['mega', 'nano', 'uno', 'esp32'] as Board[]).map(x => `<button type="button" role="radio" aria-checked="${x === b}" data-t-board="${x}"${onBoard && x !== b ? ' disabled' : ''}><b>${esc(K.BOARD_NAMES[x].replace(/^Arduino /, ''))}</b><em class="num">${BOARD_LINE[x][0]}</em><small>${BOARD_LINE[x][1]}</small></button>`).join('')}</div></section>
    <section class="drp-card"><header><h3>Pins per lane</h3><span class="drp-right">${onBoard ? `<button type="button" class="btn small" data-t-act="wire|stage" aria-pressed="${wireOn}">${icon('search', 14)} ${wireOn ? 'Stop finding' : 'Find a wire'}</button>` : ''}<button type="button" class="btn small" data-t-act="rec|stage">Recommended wiring</button><button type="button" class="btn small" data-t-act="print|stage">${icon('pdf', 14)} Print the pin map</button></span></header>${
      wireOn
        ? `<div class="drp-note${wire ? ' good' : ''}"><span>${wire ? `<b class="num">${esc(K.pinLabel(wire.pin))}</b> · ${esc(whoHas(lay, wire.pin))} · seen ${wire.at}` : 'Break a beam by hand, or touch its wire to GND: the pin that changes shows here.'}</span></div>`
        : ''
    }${missing.length ? `<div class="drp-note warn"><span><b>${esc(missing.map(r => G.ROLE_NAME[r as Drag.Role]).join(', '))}</b> of this strip ${missing.length === 1 ? 'has' : 'have'} no pin${b === 'nano' || b === 'uno' ? `. A ${K.BOARD_NAMES[b].replace(/^Arduino /, '')} has room for six beams per lane: use a Mega or an ESP32 for more` : ''}.</span></div>` : ''}${warn.map(w => `<div class="drp-note warn"><span>${esc(w)}</span></div>`).join('')}<div class="drp-tablebox drt-pins"><table><thead><tr><th>What</th><th>${tile('L')} Left · lane 1</th><th>${tile('R')} Right · lane 2</th></tr></thead><tbody><tr class="g"><td colspan="3">Beams · inputs, in strip order</td></tr>${rows('inputs', K.IN_ROLES)}<tr class="g"><td colspan="3">Tree and lights · outputs</td></tr>${rows('outputs', K.OUT_ROLES)}</tbody></table></div><footer>${lay.sr ? `The outputs go through ${lay.sr} shift registers (74HC595): data ${K.pinLabel(sr.data)}, clock ${K.pinLabel(sr.clock)}, latch ${K.pinLabel(sr.latch)}, OE ${K.pinLabel(sr.oe)}. ` : ''}Bulbs and relays need a driver between the pin and the lamp. ${onBoard ? 'A changed pin is saved on the board at once.' : ''}</footer>${onBoard && saved().layout && JSON.stringify(K.cleanLayout(saved().layout, b)) !== JSON.stringify(lay) ? `<div class="row"><button type="button" class="btn" data-t-act="send|stage">Send the pins kept in the app to the board</button></div>` : ''}</section>`;
  }
  const whoHas = (lay: Layout, pin: string) => {
    for (const k of ['inputs', 'outputs'] as const)
      for (const l of LANES)
        for (const [r, p] of Object.entries(lay[k][l]) as [string, { pin: string }][])
          if (p.pin === pin) return `${G.laneName(l)} lane, ${labelOf(k, r)}`;
    return 'not in use yet: type it in the table';
  };
  function sketchHtml(strip: Drag.Strip) {
    const b = boardNow(),
      link = DragSources.boardLink(),
      v = link.connected && link.version ? link.version.version : '',
      mine = typeof StageSketch !== 'undefined' ? StageSketch.version : '',
      lay = layoutNow(strip),
      ins = LANES.flatMap(l => Object.entries(lay.inputs[l]) as [string, { inv: number; lockoutMs: number }][]),
      timed = ins.filter(([r]) => K.lockoutDefault(r) > 0),
      lock = timed.length ? timed[0][1].lockoutMs : 300,
      inv = ins.length ? ins[0][1].inv : 0;
    const row = (t: string, s: string, c: string) =>
      `<div class="drp-row"><div><b>${t}</b><small>${s}</small></div><div class="drp-ctl">${c}</div></div>`;
    return `<section class="drp-card"><header><h3>The sketch</h3></header>${row('Sketch for the board', `One sketch for the Mega, Uno, Nano and ESP32. Open it in the Arduino IDE, choose ${esc(K.BOARD_NAMES[b])} and upload. The pins are set from this page, so you upload it once.`, `<code>SlotForgeStage-${esc(mine)}.zip</code><button type="button" class="btn${v ? '' : ' primary'}" data-t-act="sketch|stage">${icon('down', 14)} Download</button>`)}${row('On the board now', 'The board says which sketch it runs when it connects.', v ? G.badge(v === mine ? `${v} · up to date` : `${v} · this app has ${mine}`, v === mine ? 'green' : 'amber') : G.badge('Not connected'))}${row(
      'A blocked beam reads',
      'Low for the usual break-beam sensor. High for a sensor that switches the other way.',
      G.seg(
        'inv',
        [
          ['0', 'Low'],
          ['1', 'High']
        ],
        String(inv),
        'A blocked beam reads'
      )
    )}${row('Ignore a beam again for', 'One car can break a beam more than once: its body, its wing. The first break counts.', `<span class="drp-step"><button type="button" data-t-lock="-50" aria-label="Less">−</button><input inputmode="numeric" data-t-lockin value="${lock}" aria-label="Milliseconds"><button type="button" data-t-lock="50" aria-label="More">+</button></span><span class="drp-unit">ms</span>`)}<footer>The staging beams are never ignored: the tree must see a car move in and out of them.</footer></section>`;
  }
  const connHtml = () => {
    const link = DragSources.boardLink(),
      on = link.connected;
    return `<section class="drp-card"><header><h3>Connection</h3></header><ol class="drt-steps"><li class="${on ? 'ok' : ''}"><b>Upload the sketch</b> once with the Arduino IDE (the Sketch tab has it).</li><li class="${on ? 'ok' : ''}"><b>Plug the board in</b> by USB and press Connect. The first time you choose its port; after that SlotForge Stage remembers it.</li><li class="${on && link.version ? 'ok' : ''}"><b>Check the pins</b>, then roll a car in Test the beams.</li></ol><div class="row">${on ? '<button type="button" class="btn" data-t-act="disconnect|stage">Disconnect</button>' : '<button type="button" class="btn" data-t-act="connect|stage">Connect the board</button>'}</div><footer>When the app stops, or the cable comes out, the board switches the lane power off and both red bulbs on after three seconds.</footer></section>`;
  };
  const diagHtml = () => {
    const l = linkOf(chosen() === 'virtual' ? 'virtual' : 'stage');
    return `<section class="drp-card"><header><h3>Diagnostics</h3><span class="drp-right drp-sub">${l && l.connected ? `${l.edges} beam changes · ${l.ticks} clock ticks` : 'Not connected'}</span></header><p class="drp-line">The raw lines from the board. X is a beam (lane, beam, b blocked or c clear, µs), G a green, RL a red light, T the clock.</p><pre class="drt-log" data-t-log>${esc((l ? l.lastLines : []).slice(-40).join('\n')) || 'Nothing received yet.'}</pre></section>`;
  };
  function stageHtml(strip: Drag.Strip) {
    const TABS: [string, string][] = [
      ['connection', 'Connection'],
      ['pins', 'Board & pins'],
      ['sketch', 'Sketch'],
      ['diag', 'Diagnostics']
    ];
    return `<div class="drp-tabs" role="tablist">${TABS.map(([id, t]) => `<button type="button" role="tab" aria-selected="${tab === id}" data-t-tab="${id}">${esc(t)}</button>`).join('')}</div>${tab === 'pins' ? pinsHtml(strip) : tab === 'sketch' ? sketchHtml(strip) : tab === 'diag' ? diagHtml() : connHtml()}`;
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
      if (sub !== 'forgotten' && sub !== 'plugin') hero.innerHTML = heroHtml(id, strip, rec);
      if (sub === 'overview') body.innerHTML = `${Devices.get(id)!.caps.beams ? liveCard() : ''}${treeHtml(profile)}${cardsHtml()}`;
      else if (sub === 'stage') body.innerHTML = stageHtml(strip);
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
    else if (sub === 'forgotten') {
      body.innerHTML = `<h3 class="drp-h2">Forgotten devices</h3><p class="drp-line" style="margin:6px 0 12px">USB devices you said are not timing hardware. SlotForge Stage does not ask about them again until you choose Ask again.</p>${forgottenHtml(state.settings.hwIgnored, (k: string) => (typeof HwDetect !== 'undefined' && (HwDetect as any).nameOf ? (HwDetect as any).nameOf(k) : ''))}`; // any: HwDetect has no nameOf (yet), read only when it is there
    } else draw();

    // the link of the source in use: the live strip, the pins that light, a wire that is looked for
    const link = linkOf(sub === 'stage' ? 'stage' : chosen());
    let dirty = false;
    if (link) {
      offs.push(
        link.on((e: any) => {
          // any: a link event (its fields depend on its type)
          if (e.type === 'edge') {
            edge(lanes[e.lane as Lane], e.role, e.edge, e.boardUs);
            dirty = true;
          } else if (e.type === 'beam') dirty = true;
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
        link.onStatus(() => (box.isConnected === false ? stop() : again()))
      );
      if (link.connected && !link.layoutRead) link.send(K.C.dump());
    }
    const sig = () => `${chosen()}|${Devices.ready(chosen())}`;
    const was = sig();
    timer = setInterval(() => {
      if (box.isConnected === false || !box.querySelector('.drt')) return stop();
      if (sig() !== was) return again();
      if (!dirty) return;
      dirty = false;
      const l = liveBox();
      if (l) l.innerHTML = liveHtml(strip);
      else if (
        sub === 'stage' &&
        (tab === 'pins' || tab === 'diag') &&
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
      if (['use', 'connect', 'disconnect', 'find', 'runtree', 'bulbs', 'wire', 'send'].includes(a) && busy) {
        note = 'Finish or leave the race first: it uses the timing hardware.';
        return draw();
      }
      if (a === 'use') {
        if ((await setTimingHw(dev)) === false) return;
        state.hwSub = sub === 'overview' ? 'overview' : deskOf(dev);
        if (dev === 'virtual') DragSources.virtualStart();
      }
      if (a === 'use' || a === 'connect') {
        if (d && !Devices.ready(dev)) {
          if (d.connect)
            try {
              if (!(await d.connect(true))) note = 'No board was chosen.';
            } catch (x) {
              note = 'It did not connect: ' + ((x as Error).message || x);
            }
          else if (dev === 'trackmate' || dev === 'plugin') state.hwSub = dev; // (these connect on their own page)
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
          ))
        )
          return;
        note = await saveLayout(K.layout(b, { beams: S.beamsOf(strip, 'L').map(x => x.role) }), b);
        return again();
      }
      if (a === 'send') {
        note = await saveLayout(K.cleanLayout(saved().layout, boardNow()), boardNow());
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
        if (wireOn) DragSources.boardLink().send(K.C.finder(false));
        wireOn = false;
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
          for (const x of LANES)
            for (const id2 of treeAt === 'red' ? [x === 'L' ? 'red' : 'green'] : lit) l.send(K.C.testOutput(x, role[id2] || id2, 2000));
        }
        return draw();
      }
      if (k.seg === 'treekind') treeKind = k.val as 'pro' | 'full';
      else if (k.seg === 'inv') return void every(p => ({ ...p, inv: Number(k.val) }));
      else if (k.tLock)
        return void every((p, r) =>
          K.lockoutDefault(r) ? { ...p, lockoutMs: Math.max(0, Math.min(5000, p.lockoutMs + Number(k.tLock))) } : p
        );
      else if (k.tBoard) return void board(k.tBoard as Board);
      else if (k.hdUnforget) return void unforget(k.hdUnforget);
      else return;
      draw();
    };
    box.onchange = async (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.tLockin !== undefined) {
        const n = G.numOf(t.value);
        if (n !== null) await every((p, r) => (K.lockoutDefault(r) ? { ...p, lockoutMs: Math.max(0, Math.min(5000, Math.round(n))) } : p));
        return;
      }
      if (!t.dataset.tPin) return;
      const [kind, l, role] = t.dataset.tPin.split('|') as ['inputs' | 'outputs', Lane, string],
        r = setPin(layoutNow(strip), boardNow(), kind, l, role, t.value);
      if (r.error) {
        await Dialog.alert(r.error + '.', { title: 'This pin cannot be used' });
        return draw();
      }
      note = await saveLayout(r.layout!, boardNow());
      again();
    };
    async function every(
      f: (p: { pin: string; inv: number; lockoutMs: number }, role: string) => { pin: string; inv: number; lockoutMs: number }
    ) {
      const lay: Layout = JSON.parse(JSON.stringify(layoutNow(strip)));
      for (const l of LANES)
        for (const [r, p] of Object.entries(lay.inputs[l]) as [string, { pin: string; inv: number; lockoutMs: number }][])
          (lay.inputs[l] as Rec)[r] = f(p, r);
      note = await saveLayout(lay, boardNow());
      again();
    }
    async function board(b: Board) {
      state.settings = await api.setSettings({
        stageBoard: { type: b, layout: K.layout(b, { beams: S.beamsOf(strip, 'L').map(x => x.role) }) }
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
    return `<h1>Pin map · ${esc(K.BOARD_NAMES[b])}</h1><p>${rec ? esc(rec.name) + ' · ' : ''}SlotForge Stage board</p><table><thead><tr><th>What</th><th>From the start line</th><th>Left · lane 1</th><th>Right · lane 2</th><th>Done</th></tr></thead><tbody>${K.IN_ROLES.map(r => row('inputs', r)).join('')}${K.OUT_ROLES.map(r => row('outputs', r)).join('')}</tbody></table>${lay.sr ? `<p>Shift registers (74HC595) × ${lay.sr}: data ${K.pinLabel(sr.data)}, clock ${K.pinLabel(sr.clock)}, latch ${K.pinLabel(sr.latch)}, OE ${K.pinLabel(sr.oe)} with a 10 k pull-up.</p>` : ''}<p>Bulbs and relays need a driver (ULN2803A or a relay module) between the pin and the lamp.</p>`;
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
