// The lamp board: a second Arduino or ESP32 with the same SlotForge Stage sketch, that only drives lamps far from the timing board: a copy of the tree, the
// win lights, or both. It times nothing and switches no relay. Its lamps go through the PC, so they are a little later than those of the timing board: the
// tree that starts the race stays on the timing board (or whatever times the race).
//
// What it gets are B (a bulb), W (the win lights) and TREE CLEAR (all off), never TREE, P or LAUNCH. A board with a beam, a button or a relay on its pins
// is a timing board: it is left alone (kindOf).
//
// Two boards of the same type have the same USB numbers. When the lamp board and the timing hardware share theirs, the boards are asked what is on their
// pins (createFinder, probe): a port is only listened to until a checked line of our sketch comes in, and only then written to. What cannot be told apart is
// not guessed: the person is asked, as before. With different numbers nothing is asked at all.
//
// The first half is pure (tests/lampboard.test.ts); the port and the race are below it, the page is lampboardui.ts.
const LampBoardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const K: typeof StageLinkLib = typeof module !== 'undefined' ? require!('./stagelink.js') : root.StageLink;
  type Lane = Drag.Lane;
  type Layout = ReturnType<typeof K.layout>;
  type Board = ReturnType<typeof K.boardOf>;
  type Fit = 'both' | 'tree' | 'win';
  type Kind = 'lamps' | 'timing' | 'blank';
  type Ids = { vid?: number; pid?: number } | null | undefined;
  const LANES: Lane[] = ['L', 'R'];
  const LAMPS = [...K.BULBS, 'win'] as string[];

  // ---- the pins ----
  const fitOf = (v: unknown): Fit => (v === 'tree' || v === 'win' ? v : 'both');
  const rolesOf = (fit: unknown) => LAMPS.filter(r => (fitOf(fit) === 'both' ? true : (r === 'win') === (fitOf(fit) === 'win')));
  const run = (p: string, a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => p + (a + i));
  const io = (...n: number[]) => n.map(x => 'IO' + x);
  // sixteen lamps, each on its own pin (left lane first, its win light last). On a Mega where the timing board has them too
  const SMALL = [...run('D', 2, 12), ...run('A', 0, 4)],
    OWN: Record<Board, string[]> = {
      mega: [...run('D', 22, 29), ...run('D', 32, 39)],
      uno: SMALL,
      nano: SMALL,
      esp32: io(16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 4, 13, 14, 5)
    };
  // chain: through shift registers (74HC595), as on the timing board. A Mega has pins enough
  function layout(board?: unknown, fit?: unknown, chain = false): Layout {
    const b = K.boardOf(board),
      withSr = chain && b !== 'mega',
      lay = K.layout(b, { beams: [], launch: false, power: false });
    lay.sr = withSr ? K.infoOf(b).srDefault : 0;
    LANES.forEach((l, li) => {
      const out = lay.outputs[l] as Record<string, { pin: string; inv: number }>;
      LAMPS.forEach((r, i) => {
        if (!rolesOf(fit).includes(r)) delete out[r];
        else if (!withSr) out[r] = { pin: OWN[b][li * 8 + i], inv: 0 };
      });
    });
    return lay;
  }
  // another choice of lamps: the pins of the lamps that stay are kept, a new lamp gets its usual pin, or the first free one
  function refit(lay: Layout, fit: unknown, board?: unknown): Layout {
    const b = K.boardOf(board),
      next = onlyLamps(lay, b),
      usual = layout(b, 'both', next.sr > 0),
      used = new Set<string>(),
      out = (l: Lane) => next.outputs[l] as Record<string, { pin: string; inv: number }>;
    let inv = 0;
    for (const l of LANES)
      for (const r of Object.keys(out(l)))
        if (!rolesOf(fit).includes(r)) delete out(l)[r];
        else {
          used.add(out(l)[r].pin);
          inv = out(l)[r].inv;
        }
    const spare = [...(next.sr ? run('Q', 0, 8 * next.sr - 1) : []), ...OWN[b], ...K.infoOf(b).pins];
    for (const l of LANES)
      for (const r of rolesOf(fit)) {
        if (out(l)[r]) continue;
        const want = (usual.outputs[l] as Record<string, { pin: string }>)[r].pin,
          pin = [want, ...spare].find(p => !used.has(p) && !K.problemOf(p, false, b, next.sr));
        if (!pin) continue;
        used.add(pin);
        out(l)[r] = { pin, inv };
      }
    return next;
  }
  // which lamps a layout has
  function fitIn(lay: Layout): Fit {
    const all = LANES.flatMap(l => Object.keys(lay.outputs[l])),
      win = all.includes('win'),
      tree = all.some(r => (K.BULBS as string[]).includes(r));
    return win && !tree ? 'win' : tree && !win ? 'tree' : 'both';
  }
  // a stored or typed layout with the lamps only
  function onlyLamps(lay: unknown, board?: unknown): Layout {
    const next = K.cleanLayout(lay, board);
    next.inputs = { L: {}, R: {} };
    next.buttons = {};
    for (const l of LANES) {
      delete next.outputs[l].power;
      delete next.outputs[l].launch;
    }
    return next;
  }
  // what a board is for, by what is on its pins
  function kindOf(lay: Layout | null | undefined): Kind {
    if (!lay) return 'blank';
    const outs = LANES.flatMap(l => Object.keys(lay.outputs[l]));
    if (LANES.some(l => Object.keys(lay.inputs[l]).length) || Object.keys(lay.buttons || {}).length) return 'timing';
    if (outs.includes('power') || outs.includes('launch')) return 'timing';
    return outs.length ? 'lamps' : 'blank';
  }

  // ---- what the lamps show: the lit ones, as 'L:amber1' ----
  function litOf(o: { L?: Drag.Bulbs | null; R?: Drag.Bulbs | null; win?: Lane[] }): Set<string> {
    const lit = new Set<string>();
    for (const l of LANES) {
      const b = o[l];
      if (b) {
        for (const r of ['prestage', 'stage', 'green', 'red'] as const) if (b[r]) lit.add(l + ':' + r);
        b.amber.forEach((on, i) => on && lit.add(`${l}:amber${i + 1}`));
      }
      if (o.win && o.win.includes(l)) lit.add(l + ':win');
    }
    return lit;
  }
  // the commands from one look to the next: what goes on first, so a tree that moves on is never dark in between. Both lanes at once where they do the same
  function changes(was: Set<string>, now: Set<string>): Uint8Array[] {
    const out: Uint8Array[] = [];
    for (const on of [true, false])
      for (const r of K.BULBS as string[]) {
        const lanes = LANES.filter(l => now.has(l + ':' + r) === on && was.has(l + ':' + r) !== on);
        if (lanes.length) out.push(K.C.bulb(lanes, r, on));
      }
    const win = (s: Set<string>) => LANES.filter(l => s.has(l + ':win'));
    if (win(was).join() !== win(now).join()) out.push(K.C.win(win(now)));
    return out;
  }
  // keeps the lamps of a link as they are wanted, also after the board restarted or was in its safe state (it forgot them then)
  function createDriver(link: any) {
    // any: a StageLink link (its methods are added at run time)
    let want = new Set<string>(),
      sent: Set<string> | null = null, // (null: not known what the board shows)
      active = false;
    const may = () => link.connected && link.layoutRead && kindOf(link.layout) === 'lamps' && !link.safe;
    const fitted = (s: Set<string>) =>
      new Set(
        [...s].filter(x => {
          const [l, r] = x.split(':');
          return !!link.layout.outputs[l][r];
        })
      );
    function apply() {
      if (!active || !may()) return;
      if (!sent) {
        link.send(K.C.treeClear());
        sent = new Set();
      }
      const now = fitted(want);
      changes(sent, now).forEach(c => link.send(c));
      sent = now;
    }
    const offs = [
      link.on((e: any) => {
        // any: a link event (its fields depend on its type)
        if (e.type === 'hello' || e.type === 'restart' || e.type === 'safe') sent = null;
        if (e.type === 'hello' || e.type === 'restart' || e.type === 'safe' || e.type === 'layout' || e.type === 'state') apply();
      }),
      link.onStatus(() => (sent = null))
    ];
    return {
      set(lit: Set<string>) {
        want = lit;
        apply();
      },
      // a race has the lamps, or lets them go: then they are all off
      use(on: boolean) {
        if (!on && active && may()) link.send(K.C.treeClear());
        active = on;
        want = new Set();
        sent = null;
        apply();
      },
      lit: () => (sent ? [...sent] : []),
      ready: may,
      off: () => offs.forEach(f => f())
    };
  }

  // ---- which port is which board ----
  const idsOf = (p: any): Ids => {
    // any: a Web Serial port
    const i = p && p.getInfo ? p.getInfo() : {};
    return { vid: i.usbVendorId, pid: i.usbProductId };
  };
  const sameIds = (a: Ids, b: Ids) => !!a && !!b && a.vid !== undefined && a.vid === b.vid && a.pid === b.pid;
  // o.probe(port) -> what is on the pins of the board there, or null when no SlotForge Stage board answered; o.inUse() -> the ports that are open now
  function createFinder(o: { probe: (port: any) => Promise<Kind | null>; inUse: () => { lamps: any; timing: any[] } }) {
    // any: Web Serial ports
    const roles = new Map<any, 'lamps' | 'timing'>(); // any: as above
    let busy: Promise<unknown> = Promise.resolve();
    // foreign: the timing hardware is of another make, so it never answers as our sketch
    async function choose(want: 'lamps' | 'timing', ports: any[], dev: Ids, other: Ids, foreign: boolean) {
      const used = o.inUse(),
        open = [used.lamps, ...used.timing].filter(Boolean),
        list = ports.filter(p => !open.includes(p) && sameIds(dev, idsOf(p)));
      if (!list.length) return null;
      if (!sameIds(dev, other)) return list.length === 1 ? list[0] : null;
      const known = list.filter(p => roles.get(p) === want);
      if (known.length) return known.length === 1 ? known[0] : null;
      const otherKind = want === 'lamps' ? 'timing' : 'lamps',
        otherOpen = [used.lamps, ...used.timing].some(p => p && roles.get(p) === otherKind);
      // (the lamp board is connected, said so itself, and one port is left: a timing board put back in a race is not kept waiting)
      if (want === 'timing' && otherOpen && list.length === 1 && !roles.has(list[0])) return list[0];
      const said = new Map<any, Kind | null>(); // any: as above
      for (const p of list) {
        if (roles.has(p)) continue;
        const kind = await o.probe(p);
        said.set(p, kind);
        if (kind === 'lamps' || kind === 'timing') roles.set(p, kind);
      }
      const mine = list.filter(p => roles.get(p) === want);
      if (mine.length) return mine.length === 1 ? mine[0] : null;
      // no board says that it is the one: only taken when there is no doubt left
      const left = list.filter(p => !roles.has(p)),
        silent = left.filter(p => said.get(p) === null),
        blank = left.filter(p => said.get(p) === 'blank');
      if (want === 'timing' && foreign) return silent.length === 1 ? silent[0] : null;
      const otherKnown = otherOpen || list.some(p => roles.get(p) === otherKind);
      return otherKnown && blank.length === 1 && !silent.length ? blank[0] : null;
    }
    return {
      claim(port: any, kind: Kind) {
        // any: as above
        if (!port) return;
        if (kind === 'blank') roles.delete(port);
        else roles.set(port, kind);
      },
      // (unplugged: another board may come back on the same port)
      forget: (port: any) => void roles.delete(port), // any: as above
      idle: () => busy, // (no board is being asked any more: its port is closed again)
      kind: (port: any) => roles.get(port) || null, // any: as above
      // one question at a time: both boards connect at the same moment when the app starts
      pick(want: 'lamps' | 'timing', ports: any[], dev: Ids, other: Ids, foreign = false): Promise<any> {
        // any: as above
        const next = busy.then(() => choose(want, ports, dev, other, foreign));
        busy = next.catch(() => {});
        return next;
      }
    };
  }

  // ---- the ports ----
  const PROBE_MS = 4500; // (an AVR board restarts when its port opens and is heard after about two seconds)
  const settingsNow = (): any => (typeof state !== 'undefined' && state && state.settings) || {}; // any: the settings, or none (a test)
  const serialNow = (): any => (typeof navigator !== 'undefined' ? (navigator as any).serial : null); // any: Web Serial (Electron)
  const KEYS = { stage: 'stageDevice', dragpro: 'tmDragDevice', trackmate: 'tmDevice' }; // (as hwdetect.ts)
  // the timing hardware that is remembered with the same USB numbers as the lamp board, in use or not
  const twinOf = (dev: Ids): Ids =>
    Object.values(KEYS)
      .map(k => settingsNow()[k] as Ids)
      .find(d => sameIds(d, dev)) || null;
  // reads a port until it ends or is closed; a line error ends the stream but not the port
  async function readAll(port: any, mine: () => boolean, take: (b: Uint8Array) => void, keep: (r: any) => void) {
    // any: a Web Serial port and its reader
    let ended = false;
    while (!ended && mine() && port.readable) {
      const reader = port.readable.getReader();
      keep(reader);
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            ended = true;
            break;
          }
          if (value) take(value);
        }
      } catch {
        /* a line error, or the port went away */
      }
      try {
        reader.releaseLock();
      } catch {
        /* already released */
      }
    }
  }
  async function shut(port: any, reader: any, writer: any) {
    // any: a Web Serial port and its streams
    for (const f of [
      () => reader && reader.cancel(),
      () => reader && reader.releaseLock(),
      () => writer && writer.releaseLock(),
      () => port && port.close()
    ])
      try {
        await f();
      } catch {
        /* already closed */
      }
  }
  // a line that only our sketch sends: one with a good check, or the HELLO of a sketch before 1.1, which has none
  const isOurs = (line: string) => {
    const ok = K.unseal(line).ok;
    return ok ? /^(T|HELLO SFSTAGE) /.test(line) : ok === null && /^HELLO SFSTAGE \d+\.\d+\.\d+ 1 (mega|uno|nano|esp32) /.test(line);
  };
  // asks the board at a port what is on its pins. Nothing is written until a line of our sketch with a good check was heard
  async function probe(port: any): Promise<Kind | null> {
    // any: a Web Serial port
    try {
      await port.open({ baudRate: K.BAUD });
    } catch {
      return null; // (in use by another program, or gone)
    }
    let reader: any = null, // any: the streams of the port
      writer: any = null,
      done = false;
    const link: any = K.createLink(); // any: as above
    const kind = await new Promise<Kind | null>(resolve => {
      const end = (k: Kind | null) => {
        done = true;
        clearTimeout(timer);
        resolve(k);
      };
      const timer = setTimeout(() => end(null), PROBE_MS);
      link.setGuard(true);
      link.setConnected(true);
      link.on((e: any) => e.type === 'layout' && end(kindOf(e.layout))); // any: a link event
      const lines = K.lineReader();
      let ours = false;
      void readAll(
        port,
        () => !done,
        b => {
          link.feed(b);
          if (ours || !lines(b).some(isOurs)) return;
          ours = true;
          writer = port.writable.getWriter();
          link.setSender((x: Uint8Array) => void Promise.resolve(writer.write(x)).catch(() => {}));
          if (!link.version) link.send(K.C.hello()); // (an ESP32 does not restart when its port opens)
          link.send(K.C.dump());
        },
        r => (reader = r)
      ).then(() => end(null));
    });
    link.setConnected(false);
    await shut(port, reader, writer);
    return kind;
  }
  // turn: goes up with every connect and close, so an attempt that was overtaken stops; again: a device was plugged in during one
  const own: any = { port: null, reader: null, writer: null, ka: null, connecting: null, asked: false, turn: 0, again: false }; // any: the open port of the lamp board and its streams
  const link: any = K.createLink(); // any: a StageLink link (its methods are added at run time)
  const driver = createDriver(link);
  // the ports that time the race now
  const timingPorts = () => {
    const D = root.DragSources,
      T = root.TrackmateDrag;
    return [D && D.openPort && D.openPort(), T && T.openPort && T.openPort(), typeof hw !== 'undefined' && hw && hw.open && hw.dev].filter(
      Boolean
    );
  };
  const finder = createFinder({ probe, inUse: () => ({ lamps: own.port, timing: timingPorts() }) });
  // the window that asks for a port only opens shortly after a click: when asking the boards took longer, the person is told what to do
  const askPort = (serial: any, since: number): Promise<any> => {
    // any: Web Serial (Electron) and one of its ports
    if (Date.now() - since > 4000) throw new Error('the app could not tell which port it is. Press Choose another port.');
    return serial.requestPort();
  };
  // the port of the timing hardware that is remembered (dragsources.ts, trackmatedrag.ts, hwdetect.ts): never the one of the lamp board
  const timingPort = (ports: any[], dev: Ids, id: string): Promise<any> =>
    // any: Web Serial ports
    finder.pick('timing', ports, dev, settingsNow().lampDevice, id !== 'stage');

  async function open(force: boolean | 'choose', given: any, since: number, mine: () => boolean): Promise<boolean> {
    // any: a Web Serial port
    const serial = serialNow();
    if (!serial) return false;
    const dev = settingsNow().lampDevice as Ids;
    let port = given;
    if (!port && force !== 'choose' && dev) port = await finder.pick('lamps', await serial.getPorts(), dev, twinOf(dev));
    if (!mine()) return false;
    const asked = !port && !!force;
    if (asked)
      try {
        port = await askPort(serial, since);
      } catch (x) {
        if ((x as Error).name !== 'NotFoundError') throw x; // (NotFoundError: Cancel)
      }
    if (!port) return false;
    await finder.idle();
    if (!mine()) return false;
    if (timingPorts().includes(port)) throw new Error('that port is your timing board');
    await port.open({ baudRate: K.BAUD });
    if (!mine()) {
      await shut(port, null, null);
      return false;
    }
    own.port = port;
    own.asked = asked;
    const ids = idsOf(port);
    if (asked && ids!.vid !== undefined && typeof api !== 'undefined' && api.setSettings)
      await Promise.resolve(api.setSettings({ lampDevice: { ...ids, at: new Date().toISOString() } } as Partial<SF.Settings>))
        .then((s: SF.Settings) => {
          if (s && typeof state !== 'undefined') state.settings = s;
        })
        .catch(() => {}); // (not remembered then: it is asked again next time)
    if (own.port !== port) return false; // (closed in the meantime)
    const writer = (own.writer = port.writable.getWriter());
    link.setSender((b: Uint8Array) => {
      Promise.resolve(writer.write(b)).catch(() => {}); // (the port went away: the read loop says so)
    });
    link.setGuard(true);
    link.setConnected(true);
    link.send(K.C.keepalive());
    link.send(K.C.hello());
    link.send(K.C.dump());
    own.ka = setInterval(() => link.connected && link.send(K.C.keepalive()), K.KEEPALIVE_MS);
    void readAll(
      port,
      () => own.port === port,
      b => link.feed(b),
      r => (own.reader = r)
    ).then(() => (own.port === port ? close() : undefined));
    return true;
  }
  // force: true asks for the port when it is not known, 'choose' always asks
  function connect(force: boolean | 'choose' = false, given: any = null, since = Date.now()): Promise<boolean> {
    // any: a Web Serial port
    if (link.connected) return Promise.resolve(true);
    const pending: Promise<boolean> | null = own.connecting;
    if (pending && !force) {
      own.again = true;
      return pending;
    }
    if (pending && force === true) return pending.catch(() => false).then(on => on || connect(true, given, since));
    const turn = ++own.turn;
    const p: Promise<boolean> = open(force, given, since, () => own.turn === turn).finally(() => {
      if (own.connecting !== p) return;
      own.connecting = null;
      const again = own.again;
      own.again = false;
      if (again && !link.connected && settingsNow().lampDevice) connect(false).catch(() => {});
    });
    own.connecting = p;
    return p;
  }
  async function close() {
    own.turn++;
    const { port, reader, writer } = own;
    clearInterval(own.ka);
    own.port = own.reader = own.writer = null;
    link.setConnected(false);
    await shut(port, reader, writer);
  }
  link.on((e: any) => {
    // any: a link event. What is on its pins says which board it is
    if (e.type !== 'layout') return;
    const kind = kindOf(e.layout);
    finder.claim(own.port, kind);
    if (kind === 'timing' && !own.asked) void close(); // (it connected by itself: let go of it, the race may need it)
  });
  // the remembered board connects by itself, at the start and when it is plugged in (again)
  function start() {
    const serial = serialNow();
    if (!serial) return;
    const now = () => {
      if (settingsNow().lampDevice) connect(false).catch(() => {}); // (its page says that it is not connected)
    };
    // a lamp board that was connected as the timing board (its port chosen by hand) is let go of
    const D = root.DragSources,
      timing = D && D.boardLink();
    if (timing)
      timing.on((e: any) => {
        // any: a link event
        const port = D.openPort();
        if (e.type !== 'layout' || !port || kindOf(e.layout) !== 'lamps' || !sameIds(idsOf(port), settingsNow().lampDevice)) return;
        finder.claim(port, 'lamps');
        void D.boardClose();
      });
    serial.addEventListener('connect', now);
    serial.addEventListener('disconnect', (ev: any) => finder.forget(ev.target || ev.port)); // any: a SerialEvent
    now();
  }

  // ---- the race ----
  // look() -> what the tree on the screen shows now and who won, or null when no pair is on the strip: the lamps then stay as they are, like those of the
  // timing board, until the next pair is called. lost(on): the board dropped out, or is back
  function bindRace(
    look: () => { L?: Drag.Bulbs | null; R?: Drag.Bulbs | null; win?: Lane[]; tree?: boolean } | null,
    lost: (gone: boolean) => void = () => {}
  ) {
    let n = 0,
      tree = false;
    driver.use(true);
    const sync = () => {
      const o = link.connected ? look() : null;
      tree = !!(o && o.tree);
      if (o) driver.set(litOf(o));
    };
    // (every 10 ms while the ambers may move, else every 50 ms)
    const t = setInterval(() => (tree || n++ % 5 === 0) && sync(), 10);
    if (typeof (t as any).unref === 'function') (t as any).unref(); // any: Node's timer has unref(), the page's is a number
    const unstat = link.onStatus((on: boolean) => lost(!on));
    sync();
    return {
      sync,
      off() {
        clearInterval(t);
        unstat();
        driver.use(false);
      }
    };
  }

  const lib = {
    LAMPS,
    PROBE_MS,
    fitOf,
    fitIn,
    rolesOf,
    layout,
    refit,
    onlyLamps,
    kindOf,
    litOf,
    changes,
    createDriver,
    sameIds,
    createFinder,
    probe,
    link,
    driver,
    finder,
    timingPort,
    askPort,
    connect,
    close,
    start,
    bindRace,
    openPort: () => own.port
  };
  root.LampBoard = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LampBoard: typeof LampBoardLib;
