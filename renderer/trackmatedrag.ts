// TrackMate's wired drag units (DragPro 2000, 3000 and 500) as a timing source: docs/trackmate-drag/PROTOCOL.md. The unit runs the tree and times every
// beam itself; the app asks for the staging beams, starts the tree and gets the times. This module is pure up to `bind` and `connect`, so it can be tested:
// the settings, the commands, the parser, the link and the binding to a race.
//
// - DragPro 2000 / 3000: 9600 baud, commands of a letter; an answer is lines that end with '!': two lines are the beams as they are now, fourteen lines are
//   the times of a run, sent when both lanes are done or the unit's time limit is over.
// - DragPro 500 (wired): 38400 baud, commands "@0201123" + a letter; an answer is one line "@01....." with its kind at the ninth character; the times come
//   one by one while the cars run.
// Times are ten-thousandths of a second from the green of the lane itself (the reaction time is below zero on a red light), so a handicap does not change
// them. The unit does not say when its green lit: the app counts from the moment it sent the start. The figures of a run do not depend on that, only the clock
// on screen.
const TrackmateDragLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Lane = Drag.Lane;
  type Model = '3000' | '500';
  type Split = 's60' | 's330' | 's660' | 's1000' | '';
  type Beam = 'prestage' | 'stage' | 'mid1' | 'mid2' | 'aux' | 'speed' | 'finish';
  type Conf = {
    model: Model;
    stageMode: 'in' | 'before'; // where the cars stand: in both beams, or only in the prestage beam
    invertSensors: boolean;
    invertTree: boolean;
    mid1: Split; // which beam of the strip the unit's middle sensors are
    mid2: Split;
    aux: Split;
  };
  const LANES: Lane[] = ['L', 'R'];
  const MODELS: Record<Model, { name: string; baud: number; pollMs: number; paceMs: number }> = {
    '3000': { name: 'DragPro 2000 / 3000', baud: 9600, pollMs: 200, paceMs: 20 },
    '500': { name: 'DragPro 500 (wired)', baud: 38400, pollMs: 700, paceMs: 100 }
  };
  const SPLITS: Split[] = ['', 's60', 's330', 's660', 's1000'];
  const BEAMS: { key: Beam; label: string }[] = [
    { key: 'prestage', label: 'Prestage' },
    { key: 'stage', label: 'Stage' },
    { key: 'mid1', label: 'Mid 1' },
    { key: 'mid2', label: 'Mid 2' },
    { key: 'aux', label: 'AUX' },
    { key: 'speed', label: 'Speed trap' },
    { key: 'finish', label: 'Finish' }
  ];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  function conf(x: unknown): Conf {
    const s: any = x && typeof x === 'object' ? x : {}; // any: stored settings, checked field by field
    const split = (v: unknown, d: Split) => (SPLITS.includes(v as Split) ? (v as Split) : d);
    const out: Conf = {
      model: s.model === '500' ? '500' : '3000',
      stageMode: s.stageMode === 'before' ? 'before' : 'in',
      invertSensors: s.invertSensors === true,
      invertTree: s.invertTree === true,
      mid1: split(s.mid1, 's60'),
      mid2: split(s.mid2, 's660'),
      aux: split(s.aux, 's1000')
    };
    // (one beam of the strip is never two sensors: the later one is then not used)
    if (out.mid2 && out.mid2 === out.mid1) out.mid2 = '';
    if (out.aux && (out.aux === out.mid1 || out.aux === out.mid2)) out.aux = '';
    return out;
  }

  // ---- the commands ----
  const ticks = (ms: number) => String(Math.max(0, Math.round(ms * 10))); // ten-thousandths of a second
  type RunTimes = { amberMs: number; proDelayMs: number; limitMs: number };
  const C = {
    version: () => ['V'],
    beams: (m: Model) => [m === '500' ? 'M' : 'T'],
    times: () => ['s'], // (DragPro 500: it is asked for the times; the others send them by themselves)
    test: () => ['T'],
    testStart: (m: Model) => (m === '500' ? ['g'] : []),
    treeOff: () => ['O'],
    cancel: () => ['Q'],
    show: () => ['J'],
    win: (l: Lane) => [l === 'L' ? '1' : '2'],
    start: (tree: 'full' | 'pro') => [tree === 'pro' ? 'P' : 'N'],
    // what each lane waits after the start (the quicker car of a handicap race)
    handicap: (m: Model, offUs: Record<Lane, number>) => {
      const L = ticks(offUs.L / 1000),
        R = ticks(offUs.R / 1000);
      return m === '500' ? [`A${L},${R}`, `A${L},${R}`] : ['A', L, R];
    },
    setup: (c: Conf, t: RunTimes) => [
      'C' + ticks(t.limitMs),
      c.invertTree ? 'U0' : 'U1',
      c.stageMode === 'in' ? 'R' : 'S',
      'O',
      c.invertSensors ? 'Y' : 'X',
      'B' + ticks(t.proDelayMs),
      'K' + ticks(t.amberMs),
      't0',
      'I'
    ]
  };
  const wire = (m: Model, cmd: string) =>
    Uint8Array.from(Array.from((m === '500' ? '@0201123' : '') + cmd + '\n', c => c.charCodeAt(0) & 0x7f));

  // ---- what the unit sends ----
  type Key = 'rt' | 'mid1' | 'mid2' | 'aux' | 'speed' | 'finish';
  type Msg =
    | { type: 'version'; text: string }
    | { type: 'beams'; beams: Record<Lane, Partial<Record<Beam, boolean>>> }
    | { type: 'time'; lane: Lane; key: Key; us: number | null } // null: the unit has no time for it
    | { type: 'end' } // (DragPro 2000 / 3000: all times of the run have been given)
    | { type: 'button' } // the start button on the unit
    | { type: 'damaged'; text: string };
  const KEYS: Key[] = ['rt', 'mid1', 'mid2', 'aux', 'speed', 'finish'];
  const NO_TIME = 9990000; // (a unit writes 999.99 s or more for "no time")
  function timeOf(key: Key, s: string): number | null | undefined {
    if (!/^\s*[+-]?\d{1,10}\s*$/.test(s)) return undefined;
    const v = Number(s);
    if (Math.abs(v) >= NO_TIME) return null;
    if (key !== 'rt' && v <= 0) return null;
    return v * 100;
  }
  function parser(model: Model) {
    let cur = '',
      lines: string[] = [];
    // DragPro 2000 / 3000
    function block(out: Msg[]) {
      const l = lines;
      lines = [];
      const nums = l.map(s => (/^\s*[+-]?\d{1,10}\s*$/.test(s) ? Number(s) : NaN));
      if (l.length === 2 && nums.every(n => n >= 0 && n <= 255)) {
        const [a, b] = nums,
          side = (i: 0 | 1): Partial<Record<Beam, boolean>> => ({
            aux: !!(a & (1 << i)),
            prestage: !!(a & (4 << i)),
            stage: !!(a & (16 << i)),
            mid1: !!(a & (64 << i)),
            mid2: !!(b & (4 << i)),
            speed: !!(b & (16 << i)),
            finish: !!(b & (64 << i))
          });
        out.push({ type: 'beams', beams: { L: side(0), R: side(1) } });
      } else if (l.length === 14 && nums.every(n => !Number.isNaN(n))) {
        KEYS.forEach((key, k) =>
          LANES.forEach((lane, i) => out.push({ type: 'time', lane, key, us: timeOf(key, l[2 + 2 * k + i]) as number | null }))
        );
        out.push({ type: 'end' });
      } else if (l.length) out.push({ type: 'damaged', text: l.join(' ').slice(0, 60) });
    }
    // DragPro 500
    function packet(s: string, out: Msg[]) {
      const i = s.lastIndexOf('@');
      if (i < 0) return;
      s = s.slice(i);
      if (!s.startsWith('@01') || s.length < 9) return; // (not for the computer)
      const kind = s[8],
        rest = s.slice(9);
      if (kind === 'M' && rest.length >= 4)
        out.push({
          type: 'beams',
          beams: { L: { prestage: rest[0] === 'p', stage: rest[1] === 's' }, R: { prestage: rest[2] === 'p', stage: rest[3] === 's' } }
        });
      else if (kind === 'T') {
        const m = /^([SXMF])(-?\d+),(-?\d+)/.exec(rest),
          key = m && ({ S: 'stage', X: 'mid1', M: 'speed', F: 'finish' } as Record<string, Beam>)[m[1]];
        if (m && key) out.push({ type: 'beams', beams: { L: { [key]: Number(m[2]) > 0 }, R: { [key]: Number(m[3]) > 0 } } });
      } else if (kind === 'v') out.push({ type: 'version', text: rest.trim() });
      else if (kind === 'z') out.push({ type: 'button' });
      else if (kind === 'S') {
        const m = /^(\d{1,2})=(.*)$/.exec(rest),
          n = m ? Number(m[1]) - 3 : -1,
          key = KEYS[Math.floor(n / 2)],
          us = m && key ? timeOf(key, m[2]) : undefined;
        if (n < 0 || !key || us === undefined) out.push({ type: 'damaged', text: s.slice(0, 60) });
        else out.push({ type: 'time', lane: LANES[n % 2], key, us });
      }
    }
    return {
      feed(bytes: ArrayLike<number>): Msg[] {
        const out: Msg[] = [];
        for (let i = 0; i < bytes.length; i++) {
          const c = bytes[i];
          if (c === 13) continue;
          if (model === '500') {
            if (c === 10) {
              packet(cur, out);
              cur = '';
            } else cur = c === 1 ? '' : c === 64 ? '@' : cur + String.fromCharCode(c);
          } else if (c === 10 || c === 33) {
            if (cur.trim()) {
              if (/DP\d+v/i.test(cur)) {
                out.push({ type: 'version', text: cur.trim() });
                lines = [];
              } else lines.push(cur);
            }
            cur = '';
            if (c === 33) block(out);
          } else cur += String.fromCharCode(c);
          if (cur.length > 120) cur = '';
          if (lines.length > 40) lines = [];
        }
        return out;
      }
    };
  }

  // ---- the link: the unit on a port (or a test) ----
  type LinkEvent = Msg | { type: 'status' };
  const none = (): Record<Lane, Partial<Record<Beam, boolean>>> => ({ L: {}, R: {} });
  function createLink(o: { every?: (f: () => void, ms: number) => () => void; now?: () => number } = {}) {
    const every =
      o.every ||
      ((f: () => void, ms: number) => {
        const t = setInterval(f, ms);
        return () => clearInterval(t);
      });
    const now = o.now || (() => Date.now());
    const subs = new Set<(e: LinkEvent) => void>();
    let queue: { cmd: string; sent?: () => void }[] = [],
      p = parser('3000'),
      stops: (() => void)[] = [],
      sender: ((b: Uint8Array) => void) | null = null;
    const emit = (e: LinkEvent) =>
      [...subs].forEach(f => {
        try {
          f(e);
        } catch (x) {
          console.error(x);
        }
      });
    const link = {
      connected: false,
      model: '3000' as Model,
      version: '',
      heardAt: 0,
      openedAt: 0,
      beams: none(),
      /** what the unit is asked for all the time: the beams (staging), the times (a DragPro 500 during a run), the sensor test, or nothing */
      mode: 'beams' as 'beams' | 'times' | 'test' | 'quiet',
      on(f: (e: LinkEvent) => void) {
        subs.add(f);
        return () => void subs.delete(f);
      },
      /** sent: called when the last of them is really on its way (they go out one by one) */
      send(cmds: string[], sent?: () => void) {
        if (link.connected) cmds.forEach((cmd, i) => queue.push(i === cmds.length - 1 ? { cmd, sent } : { cmd }));
      },
      /** drops what still waits to be sent (a cancel must not wait behind it) */
      flush: () => void (queue = []),
      open(model: Model, send: (b: Uint8Array) => void) {
        link.close();
        link.model = model;
        p = parser(model);
        sender = send;
        link.connected = true;
        link.version = '';
        link.heardAt = 0;
        link.openedAt = now();
        link.beams = none();
        link.mode = 'beams';
        const m = MODELS[model];
        stops = [
          every(() => {
            const c = queue.shift();
            if (!c || !sender) return;
            sender(wire(model, c.cmd));
            if (c.sent) c.sent();
          }, m.paceMs),
          every(() => {
            if (queue.length) return; // (a command goes first)
            if (link.mode === 'beams') link.send(C.beams(model));
            else if (link.mode === 'test') link.send(C.test());
            else if (link.mode === 'times' && model === '500') link.send(C.times());
          }, m.pollMs)
        ];
        link.send(C.version());
        emit({ type: 'status' });
      },
      close() {
        stops.forEach(f => f());
        stops = [];
        queue = [];
        sender = null;
        const was = link.connected;
        link.connected = false;
        if (was) emit({ type: 'status' });
      },
      feed(bytes: ArrayLike<number>) {
        for (const e of p.feed(bytes)) {
          const first = !link.heardAt;
          link.heardAt = now();
          if (e.type === 'version') link.version = e.text;
          if (e.type === 'beams') for (const l of LANES) Object.assign(link.beams[l], e.beams[l]);
          emit(e);
          if (first) emit({ type: 'status' });
        }
      },
      /** the port is open, but nothing sensible came for a while (another device, the wrong model, no power) */
      silent: () => link.connected && link.mode !== 'quiet' && link.mode !== 'times' && now() - Math.max(link.openedAt, link.heardAt) > 3000
    };
    return link;
  }
  type Link = ReturnType<typeof createLink>;

  // ---- a race on it ----
  function bind(
    link: Link,
    ctx: SF.DragBindContext,
    getConf: () => Conf,
    o: { later?: (f: () => void, ms: number) => () => void } = {}
  ): SF.DragBinding {
    const St = () => root.DragStrip as typeof DragStripLib;
    const later =
      o.later ||
      ((f: () => void, ms: number) => {
        const t = setTimeout(f, ms);
        return () => clearTimeout(t);
      });
    let greens: Partial<Record<Lane, number>> = {},
      got = new Set<string>(),
      rt: Partial<Record<Lane, number | null>> = {},
      staging = false,
      onTree = false, // the unit was told to start, and its times are not all in yet
      lamps: (() => void) | null = null,
      last: Record<Lane, Record<string, boolean>> = { L: {}, R: {} };
    const fault = (text: string) => ctx.emit({ type: 'fault', text });
    const sensor = (ev: DragRunEvent) => ctx.emit({ type: 'sensor', ev });
    // the staging beams as the engine wants them; with the cars in front of the stage beam, the prestage beam is both
    function staged(all = false) {
      const s = ctx.strip(),
        c = getConf();
      for (const l of ctx.lanes()) {
        const b = link.beams[l],
          pre = !!b.prestage,
          st = c.stageMode === 'before' ? pre || !!b.stage : !!b.stage;
        const roles: [Drag.Role | null, boolean][] = [
          [St().prestageRole(s, l), pre],
          [St().stageRole(s, l), st]
        ];
        for (const [role, on] of roles)
          if (role && (all ? on : !!last[l][role] !== on)) {
            last[l][role] = on;
            sensor({ lane: l, role, edge: on ? 'block' : 'clear', us: ctx.now() });
          }
      }
    }
    const roleOf = (key: Key): Drag.Role | null => {
      const c = getConf();
      return key === 'finish' ? 'finish' : key === 'speed' ? 'trapIn' : key === 'rt' ? null : c[key as 'mid1' | 'mid2' | 'aux'] || null;
    };
    function time(l: Lane, key: Key, us: number | null) {
      const g = greens[l];
      if (!ok(g) || got.has(l + key) || !ctx.lanes().includes(l)) return;
      const s = ctx.strip(),
        S = St();
      if (us === null) {
        if (key === 'rt') rt[l] = null;
        return;
      }
      got.add(l + key);
      const at = g + us;
      if (key === 'rt') {
        rt[l] = us;
        const pre = S.prestageRole(s, l),
          st = S.stageRole(s, l);
        // (the unit gives one moment, the leave: every way the rules can start the ET is that moment)
        if (pre && pre !== st) sensor({ lane: l, role: pre, edge: 'clear', us: at });
        if (S.has(s, l, 'start') && st !== 'start') sensor({ lane: l, role: 'start', edge: 'block', us: at });
        if (st) sensor({ lane: l, role: st, edge: 'clear', us: at });
        return;
      }
      const role = roleOf(key);
      if (!role || !S.has(s, l, role)) return;
      if (key !== 'finish') return sensor({ lane: l, role, edge: 'block', us: at });
      // (the unit does not say when the car has left the finish beam, so there is no speed from the length of the car)
      const noSpeed = ctx.profile().speedFrom === 'carLength' ? { speedMmps: null } : {};
      sensor({ lane: l, role, edge: 'block', us: at, ...noSpeed });
      sensor({ lane: l, role, edge: 'clear', us: at + 20000 });
    }
    function done() {
      if (!onTree) return;
      onTree = false;
      link.mode = 'beams';
    }
    let sent = '';
    const unsub = link.on(e => {
      if (e.type === 'beams') {
        if (staging) staged();
      } else if (e.type === 'time') time(e.lane, e.key, e.us);
      else if (e.type === 'end') done();
      else if (e.type === 'button') ctx.emit({ type: 'button', button: 'start' });
      else if (e.type === 'damaged') {
        if (onTree)
          fault(
            'A message of the TrackMate unit came in damaged, so a time of this run may be missing. Look at the run before you accept it.'
          );
      } else if (e.type === 'status') {
        // (a drop while the cars stage costs nothing: the next beams message goes on where it was. The times of a run are lost)
        if (!link.connected && onTree) fault('The connection to the TrackMate unit was lost. Abort the run and call the pair again.');
        if (link.connected) setup();
        else {
          onTree = false;
          sent = '';
        }
        ctx.emit({ type: 'status' });
      }
    });
    // the settings of this race, once per connection and again when they changed
    function setup() {
      const p = ctx.profile(),
        run = p.maxRunMs > 0 ? p.maxRunMs : St().maxRunUs(ctx.strip()) / 1000;
      // (the unit gives up a second before the app does: its times must be in before the app calls a lane a deslot)
      const cmds = C.setup(getConf(), { amberMs: p.amberMs, proDelayMs: p.proDelayMs, limitMs: Math.max(1000, run - 1000) }),
        now = link.openedAt + '|' + cmds.join('|');
      if (now === sent || !link.connected) return;
      sent = now;
      link.send(cmds);
    }
    function send(cmd: Drag.Command) {
      if (cmd.cmd === 'state') {
        if (cmd.state === 'called') {
          if (lamps) lamps();
          lamps = null;
          greens = {};
          got = new Set();
          rt = {};
          last = { L: {}, R: {} };
          staging = false;
          if (onTree) {
            link.flush();
            link.send(C.cancel());
          }
          done();
          link.mode = 'beams';
          setup();
          link.send(C.treeOff());
        } else if (cmd.state === 'prestage' && !staging) {
          staging = true;
          staged(true);
        } else if (['finished', 'review', 'judged', 'aborted'].includes(cmd.state)) {
          staging = false;
          if (cmd.state === 'judged' || cmd.state === 'aborted') done();
        }
      } else if (cmd.cmd === 'tree') {
        staging = false;
        if (!link.connected) return fault('The TrackMate unit is not connected, so its tree did not start. Abort the run and connect it.');
        greens = { ...cmd.greens };
        onTree = true;
        link.mode = link.model === '500' ? 'times' : 'quiet';
        const lanes = LANES.filter(l => ok(cmd.greens[l]));
        setup();
        link.send(
          [
            ...C.treeOff(),
            ...C.handicap(link.model, { L: cmd.schedule.L.offsetUs, R: cmd.schedule.R.offsetUs }),
            ...C.start(ctx.profile().tree)
          ],
          () => {
            // (the commands before it took their time: the tree starts now, and so does the one on screen)
            const start = ctx.now();
            for (const l of lanes) {
              greens[l] = start + cmd.schedule[l].green;
              ctx.emit({ type: 'green', lane: l, us: greens[l]! });
            }
          }
        );
      } else if (cmd.cmd === 'treeAbort') {
        link.flush();
        link.send([...C.cancel(), ...C.treeOff()]);
        greens = {};
        done();
      } else if (cmd.cmd === 'win') {
        if (lamps) lamps();
        lamps = null;
        link.send(cmd.lane ? C.win(cmd.lane) : C.treeOff());
        if (cmd.lane) lamps = later(() => link.send(C.treeOff()), 10000);
      }
    }
    return {
      send,
      off() {
        unsub();
        if (lamps) {
          lamps();
          link.send(C.treeOff());
        }
        link.mode = 'beams';
      },
      status: () =>
        !link.connected
          ? { text: 'TrackMate DragPro · not connected', tone: 'warn' }
          : link.silent()
            ? { text: 'TrackMate DragPro · no answer', tone: 'warn' }
            : { text: 'TrackMate ' + (link.version || 'DragPro'), tone: 'on' },
      info: () => ({ id: 'dragpro', fw: link.version || null, board: MODELS[link.model].name })
    };
  }

  // ---- the port ----
  const link = createLink();
  let port: any = null, // any: a Web Serial port and its streams (not in the DOM types)
    writer: any = null,
    reader: any = null,
    opening = false;
  const settingsNow = (): any => (typeof state !== 'undefined' && state && state.settings) || {}; // any: the settings, or none (a test)
  const confNow = () => conf(settingsNow().tmDrag);
  // (one attempt at a time; a press during one waits for it: asking a lamp board which port is which takes a few seconds)
  let pending: Promise<boolean> | null = null;
  function connect(force: boolean | 'choose' = false, given: any = null, since = Date.now()): Promise<boolean> {
    // any: a Web Serial port that was found
    if (link.connected) return Promise.resolve(true);
    if (pending)
      return force || given ? pending.catch(() => false).then(on => (on && force !== 'choose') || connect(force, given, since)) : pending;
    const p: Promise<boolean> = openUnit(force, given, since).finally(() => (pending = null));
    return (pending = p);
  }
  async function openUnit(force: boolean | 'choose', given: any, since: number): Promise<boolean> {
    // any: as above
    const LB = root.LampBoard;
    const serial = typeof navigator !== 'undefined' ? (navigator as any).serial : null; // any: Web Serial (Electron)
    if (!serial || opening) return false;
    opening = true;
    try {
      let p =
        given ||
        (force === 'choose' ? null : await root.DragSources.findPort(await serial.getPorts(), settingsNow().tmDragDevice, 'dragpro'));
      const asked = !p && !!force;
      if (asked)
        try {
          p = await (LB ? LB.askPort(serial, since) : serial.requestPort());
        } catch (x) {
          if ((x as Error).name !== 'NotFoundError') throw x; // (NotFoundError: Cancel)
        }
      if (!p) return false;
      if (LB) {
        await LB.finder.idle();
        if (LB.openPort() === p || LB.finder.kind(p) === 'lamps') throw new Error('that port is your lamp board');
      }
      const model = confNow().model;
      await p.open({ baudRate: MODELS[model].baud });
      try {
        await p.setSignals({ dataTerminalReady: false, requestToSend: false }); // (as DragPro opens it)
      } catch {
        /* not every port can */
      }
      port = p;
      const w = (writer = p.writable.getWriter());
      const info = p.getInfo ? p.getInfo() : {};
      if (asked && info.usbVendorId !== undefined && typeof api !== 'undefined' && api.setSettings)
        Promise.resolve(
          api.setSettings({
            tmDragDevice: { vid: info.usbVendorId, pid: info.usbProductId, at: new Date().toISOString() }
          } as Partial<SF.Settings>)
        )
          .then((s: SF.Settings) => {
            if (s && typeof state !== 'undefined') state.settings = s;
          })
          .catch(() => {}); // (not remembered then: it is asked again next time)
      link.open(model, b => void Promise.resolve(w.write(b)).catch(() => {}));
      void read(p);
      return true;
    } finally {
      opening = false;
    }
  }
  async function read(p: any) {
    // any: the open Web Serial port
    let ended = false;
    while (!ended && port === p && p.readable) {
      const r = (reader = p.readable.getReader());
      try {
        for (;;) {
          const { value, done } = await r.read();
          if (done) {
            ended = true;
            break;
          }
          if (value && port === p) link.feed(value);
        }
      } catch {
        /* a line error, or the port went away */
      }
      try {
        r.releaseLock();
      } catch {
        /* already released */
      }
    }
    if (port === p) await close();
  }
  async function close() {
    const [p, r, w] = [port, reader, writer];
    port = reader = writer = null;
    link.close();
    for (const f of [() => r && r.cancel(), () => r && r.releaseLock(), () => w && w.releaseLock(), () => p && p.close()])
      try {
        await f();
      } catch {
        /* already closed */
      }
  }

  const def: SF.DragSourceDef = {
    id: 'dragpro',
    name: 'TrackMate DragPro',
    sub: 'The wired drag units DragPro 2000, 3000 and 500: staging beams, their own tree, reaction time, splits and ET',
    note: 'The unit runs the tree and times the beams to 0.0001 s. It cannot switch lane power or launch relays.',
    caps: { tree: 'board', beams: true, rt: true, et: true, keys: 'none', manual: false, autoStage: false },
    connected: () => link.connected,
    connect,
    close,
    bind: ctx => bind(link, ctx, confNow)
  };
  if (root.Devices && typeof root.Devices.register === 'function') root.Devices.register(def);
  const lib = { MODELS, BEAMS, SPLITS, C, conf, wire, parser, createLink, bind, link, connect, close, def, openPort: () => port };
  root.TrackmateDrag = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var TrackmateDrag: typeof TrackmateDragLib;
