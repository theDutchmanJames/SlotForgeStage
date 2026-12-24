// The virtual SlotForge Stage board: the protocol of docs/slotforge-stage/PROTOCOL.md and the board's own reactions, ported from the sketch's logic
// (firmware/SlotForgeStage/stage_core.h): the beams with their glitch filter and lockout, the tree run by the board (full / pro, offsets, ambers that stay
// lit, red lights), lane power, launch relays, win lights, tests, finder mode, the keep-alive safe state and the configuration (IN / OUT / O, DUMP, SAVE,
// FORGET). So the Stage pages and a race can be tried without a board, and cars can be sent down the strip (car()).
// Pure apart from asPort(): the page drives it with tick() and write(bytes); what the board "sends" comes out of onData(cb). Unlike a real board it has
// no loop latency: a tree step happens at its exact time, so G is the scheduled green.
const StageSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const K = typeof module !== 'undefined' ? require!('./stagelink.js') : root.StageLink;
  type Lane = 'L' | 'R';
  const LANES: Lane[] = ['L', 'R'];
  const IN: string[] = K.IN_KEYS,
    OUT: string[] = K.OUT_KEYS,
    NB = 7; // (prestage..red: the bulbs)
  const text = (s: string) => Uint8Array.from(Array.from(s, c => c.charCodeAt(0)));
  const GLITCH = 100,
    STAGE = K.STAGE_FILTER as number,
    EVENTS_KEPT = 24,
    NOISE_US = 250000,
    NOISE_EDGES = 20,
    NOISE_QUIET = 5,
    LOCKOUT_MAX = 60000,
    TICK_US = 250000;
  type Cfg = {
    sr: number;
    pin: Record<string, string>;
    inv: Record<string, number>;
    lockout: Record<string, number>;
    glitch: number;
    stage: number;
    safe: number;
    launchmax: number;
    stagebulbs: number;
    btn: Record<string, string>; // the pin of each button
    btnInv: Record<string, number>;
  };
  type Beam = {
    raw: number;
    rep: boolean;
    pend: boolean;
    pendT: number;
    hide: boolean;
    lock: boolean;
    lastBlk: number;
    n: number;
    hot: boolean;
    noisy: boolean;
  };
  // a function: 'L stage' (a beam) or 'L green' with out = true
  const fkey = (lane: Lane, role: string, out: boolean) => (out ? 'o ' : 'i ') + lane + ' ' + role;
  function defaults(board: string): Cfg {
    const lockout: Record<string, number> = {};
    for (const l of LANES) for (const r of IN) lockout[fkey(l, r, false)] = K.lockoutDefault(r);
    return {
      sr: K.infoOf(board).srDefault,
      pin: {},
      inv: {},
      lockout,
      glitch: GLITCH,
      stage: STAGE,
      safe: 3000,
      launchmax: 10000,
      stagebulbs: 1,
      btn: {},
      btnInv: {}
    };
  }
  const copy = (c: Cfg): Cfg => ({
    ...c,
    pin: { ...c.pin },
    inv: { ...c.inv },
    lockout: { ...c.lockout },
    btn: { ...c.btn },
    btnInv: { ...c.btnInv }
  });

  // o.layout: a StageLink layout set up (and saved) at the start; o.board: 'mega' (default), 'uno', 'nano', 'esp32'
  function createSim(o: { now?: () => number; board?: string; layout?: any; version?: string } = {}) {
    // any: a StageLink layout
    const board = K.boardOf(o.board),
      version = o.version || K.VERSION;
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const S: any = {
      // any: the virtual board: its methods are added below, and the page drives it by name
      board,
      running: false,
      t0: 0,
      cfg: defaults(board),
      saved: null as null | Cfg,
      levels: {} as Record<string, number>, // the level outside drives each direct pin to (1: idle, pulled up)
      beams: {} as Record<string, Beam>,
      tree: { state: 'i', pro: false, stay: false, amberUs: 500000, proUs: 400000, launch: [] as Lane[], power: [] as Lane[], t0: 0 },
      lane: {} as Record<Lane, { step: number; red: boolean; due: number; greenAt: number; leave: string | null; leaveOnBlock: boolean }>,
      wantPower: { L: false, R: false } as Record<Lane, boolean>,
      launchOn: { L: false, R: false } as Record<Lane, boolean>,
      launchT: { L: 0, R: 0 } as Record<Lane, number>,
      win: { L: false, R: false } as Record<Lane, boolean>,
      pcBulb: { L: {}, R: {} } as Record<Lane, Record<string, boolean>>,
      tests: [] as { kind: string; id: string; end: number }[],
      safe: false,
      halted: false, // the stop button was pressed: nothing on until RESUME
      btns: {} as Record<string, { raw: boolean; on: boolean; at: number }>,
      lastH: null as null | boolean,
      kaSeen: false,
      lastKa: 0,
      finder: false,
      finderLvl: {} as Record<string, number>,
      nextTick: 0,
      lastQ: '',
      events: [] as { at: number; f: () => void }[], // (scheduled beam changes: cars)
      outputs: {} as Record<string, boolean>, // 'L green' -> on
      pins: {} as Record<string, number> // an output pin or chain bit -> its level
    };
    const subs = new Set<(b: Uint8Array) => void>();
    const checked = K.newer(version, '1.1.0'), // (an older sketch: plain lines)
      buttons = K.newer(version, '1.2.0');
    let seq = 0,
      kept: string[] = [],
      drop = 0,
      noiseT = 0;
    const send = (line: string) => {
      const out = checked ? K.seal(line, seq) : line;
      seq = (seq + 1) & 255;
      if (drop > 0) {
        drop--;
        return;
      }
      subs.forEach(f => f(text(out + '\n')));
    };
    // something that happened: kept among the last ones for AGAIN
    const event = (line: string) => {
      kept.push(line);
      if (kept.length > EVENTS_KEPT) kept.shift();
      send(line);
    };
    // the next n lines get lost on the way (to try what the app does then)
    S.lose = (n: number) => {
      drop = n;
    };
    const nowUs = () => Math.max(0, Math.round((clock() - S.t0) * 1000));
    S.nowUs = nowUs;
    S.onData = (f: (b: Uint8Array) => void) => {
      subs.add(f);
      return () => subs.delete(f);
    };
    const C = () => S.cfg as Cfg;
    const filterOf = (k: string) => (K.lockoutDefault(k.split(' ')[2]) ? C().glitch : checked ? C().stage : C().glitch);
    const running = (l: Lane) => S.lane[l].step >= 0;
    const level = (pin: string) => (pin in S.levels ? S.levels[pin] : 1);
    const fnOfPin = (pin: string) => Object.keys(C().pin).find(k => C().pin[k] === pin) || null;
    const btnOfPin = (pin: string) => Object.keys(C().btn).find(k => C().btn[k] === pin) || null;
    const btnDown = (k: string) => (level(C().btn[k]) === 0) !== !!C().btnInv[k];
    const btnAttach = (k: string) => {
      const held = k !== 'stop' && btnDown(k);
      S.btns[k] = { raw: held, on: held, at: nowUs() };
    };
    // (a stop stays until RESUME, also when its button gets another pin; a button that was down counts as let go)
    const btnDetach = (k: string, now: number) => {
      const down = !!S.btns[k] && S.btns[k].on;
      delete S.btns[k];
      if (down) event(`C ${k} 0 ${now}`);
    };
    const blockedLevel = (k: string, lv: number) => (C().inv[k] ? lv !== 0 : lv === 0);
    const inBlocked = (l: Lane, role: string) => {
      const k = fkey(l, role, false);
      return !!C().pin[k] && !!S.beams[k] && S.beams[k].rep;
    };
    const resetLanes = () => {
      for (const l of LANES) S.lane[l] = { step: -1, red: false, due: 0, greenAt: 0, leave: null, leaveOnBlock: false };
    };
    resetLanes();

    // ---- the beams ----
    const attach = (k: string) => {
      const pin = C().pin[k];
      if (!pin || k[0] !== 'i') return;
      const raw = level(pin);
      S.beams[k] = {
        raw,
        rep: blockedLevel(k, raw),
        pend: false,
        pendT: 0,
        hide: false,
        lock: false,
        lastBlk: 0,
        n: 0,
        hot: false,
        noisy: false
      };
    };
    const beamLine = (k: string) => {
      const [, lane, role] = k.split(' ');
      send(`BEAM ${lane} ${role} ${S.beams[k] && S.beams[k].rep ? 'b' : 'c'}`);
    };
    function inputLevel(k: string, lv: number, t: number) {
      const b: Beam = S.beams[k];
      if (!b || b.raw === lv) return;
      b.raw = lv;
      b.n++;
      if (b.pend) {
        b.pend = false;
        if (t - b.pendT >= filterOf(k)) confirm(k, b.pendT);
      }
      if (blockedLevel(k, lv) !== b.rep) {
        if (filterOf(k) === 0) return confirm(k, t);
        b.pend = true;
        b.pendT = t;
      }
    }
    function confirm(k: string, t: number) {
      const b: Beam = S.beams[k],
        [, lane, role] = k.split(' ') as [string, Lane, string];
      b.rep = !b.rep;
      if (b.rep) {
        const lock = C().lockout[k] * 1000;
        if (b.lock && t - b.lastBlk < lock) {
          b.hide = true;
          return;
        }
        b.hide = false;
        if (lock) {
          b.lock = true;
          b.lastBlk = t;
        }
      } else if (b.hide) {
        b.hide = false;
        return;
      }
      event(`X ${lane} ${role} ${b.rep ? 'b' : 'c'} ${t}`);
      const ln = S.lane[lane];
      if (ln.leave === k && b.rep === ln.leaveOnBlock) leaveCheck(lane, t);
      if (role === 'finish' && b.rep && S.launchOn[lane]) S.launchOn[lane] = false;
    }
    function leaveCheck(lane: Lane, t: number) {
      const ln = S.lane[lane];
      // (also when the tree is done: a leave in the last moment before the green is only known after the staging filter, when the green is already lit)
      if (S.tree.state === 'i' || !running(lane) || ln.red || t < S.tree.t0 || t >= ln.greenAt) return;
      ln.red = true;
      S.launchOn[lane] = false;
      if (S.tree.power.includes(lane)) S.wantPower[lane] = false;
      event(`RL ${lane} ${t}`);
      treeDone();
    }
    function treeDone() {
      if (S.tree.state !== 'r') return;
      if (LANES.every(l => !running(l) || S.lane[l].red || S.lane[l].step === 4)) S.tree.state = 'd';
    }
    function treeStop() {
      for (const l of LANES) {
        S.lane[l].step = -1;
        S.lane[l].leave = null;
      }
      S.launchOn = { L: false, R: false };
      S.tree.state = 'i';
    }
    // the tree steps due at t (exactly at their time)
    function stepLane(l: Lane) {
      const ln = S.lane[l],
        tr = S.tree;
      ln.step = tr.pro ? (ln.step === 0 ? 1 : 4) : ln.step + 1;
      if (ln.step === 4) {
        ln.greenAt = ln.due;
        if (tr.launch.includes(l)) {
          S.launchOn[l] = true;
          S.launchT[l] = ln.due;
        }
        if (tr.power.includes(l) && !S.safe && !S.halted) S.wantPower[l] = true;
        event(`G ${l} ${ln.due}`);
      } else ln.due = tr.pro || ln.step >= 3 ? ln.greenAt : ln.due + tr.amberUs;
      treeDone();
    }

    // ---- outputs ----
    const tested = (kind: string, id = '') => S.tests.some((x: { kind: string; id: string }) => x.kind === kind && x.id === id);
    function outWanted(l: Lane, role: string) {
      const ln = S.lane[l],
        st = ln.step,
        lit = running(l) && !ln.red;
      let on = tested('fn', fkey(l, role, true));
      const ri = OUT.indexOf(role);
      if (ri < NB && (S.pcBulb[l][role] || tested('bulbs'))) on = true;
      switch (role) {
        case 'prestage':
          return on || (!!C().stagebulbs && inBlocked(l, 'prestage'));
        case 'stage':
          return on || (!!C().stagebulbs && inBlocked(l, 'stage'));
        case 'amber1':
        case 'amber2':
        case 'amber3': {
          const k = ri - 1;
          if (!lit || st <= 0 || st >= 4) return on;
          return on || S.tree.pro || (S.tree.stay ? st >= k : st === k);
        }
        case 'green':
          return on || (lit && st === 4);
        case 'red':
          return on || ln.red || S.safe || S.halted;
        case 'win':
          return on || tested('bulbs') || S.win[l];
        case 'power':
          return !S.safe && !S.halted && (on || S.wantPower[l]);
        case 'launch':
          return !S.safe && !S.halted && (on || S.launchOn[l]);
      }
      return false;
    }
    function refresh() {
      const outs: Record<string, boolean> = {},
        pins: Record<string, number> = {};
      for (const l of LANES)
        for (const r of OUT) {
          const k = fkey(l, r, true),
            on = outWanted(l, r);
          outs[l + ' ' + r] = on;
          if (C().pin[k]) pins[C().pin[k]] = on !== !!C().inv[k] ? 1 : 0;
        }
      S.tests.forEach((x: { kind: string; id: string }) => x.kind === 'raw' && (pins[x.id] = 1));
      S.outputs = outs;
      S.pins = pins;
      const mask = (r: string) => (outs['L ' + r] ? 'L' : '') + (outs['R ' + r] ? 'R' : '') || '0';
      const q = `Q ${mask('power')} ${mask('launch')} ${(S.win.L ? 'L' : '') + (S.win.R ? 'R' : '') || '0'} ${S.tree.state} ${S.safe ? 1 : 0} ${S.tests.length ? 1 : 0}`;
      if (q !== S.lastQ) {
        if (!S.lastQ && C().btn.stop) S.lastH = null;
        S.lastQ = q;
        send(q);
      }
      if (buttons && S.lastH !== S.halted && (S.halted || S.lastH !== null || C().btn.stop)) {
        S.lastH = S.halted;
        send('H ' + (S.halted ? 1 : 0));
      }
    }
    // the state of the strip for a page: { L: { prestage: true, ... }, R: {...} } (the outputs, assigned or not)
    S.state = () => {
      const out: Record<Lane, Record<string, boolean>> = { L: {}, R: {} };
      for (const l of LANES) for (const r of OUT) out[l][r] = !!S.outputs[l + ' ' + r];
      return {
        outputs: out,
        tree: S.tree.state,
        safe: S.safe,
        beams: { L: Object.fromEntries(IN.map(r => [r, inBlocked('L', r)])), R: Object.fromEntries(IN.map(r => [r, inBlocked('R', r)])) }
      };
    };

    // ---- the inputs from outside ----
    // a direct pin goes to a level now (a beam: 0 = blocked with the usual sensor; a free pin while finder mode listens)
    const setPin = (p: string, lvl: number, t: number) => {
      S.levels[p] = lvl ? 1 : 0;
      const k = fnOfPin(p);
      if (k && k[0] === 'i') inputLevel(k, S.levels[p], t);
      const b = btnOfPin(p);
      if (b && S.btns[b].raw !== btnDown(b)) Object.assign(S.btns[b], { raw: btnDown(b), at: t });
    };
    const setBeam = (lane: Lane, role: string, blocked: boolean, t: number) => {
      const k = fkey(lane, role, false),
        pin = C().pin[k];
      if (!pin) return false;
      setPin(pin, blockedLevel(k, 0) === blocked ? 0 : 1, t);
      return true;
    };
    S.press = (pin: string, lvl: number, t = nowUs()) => {
      const p = K.normPin(pin, board);
      if (!p || K.isQ(p)) return;
      setPin(p, lvl, t);
      run(t);
    };
    // a lane's beam blocked or clear now (on its pin, as the sensor drives it)
    S.beam = (lane: Lane, role: string, blocked: boolean, t = nowUs()) => {
      const ok = setBeam(lane, role, blocked, t);
      run(t);
      return ok;
    };
    // a car down the strip: its beams relative to its lane's green (ms; reactionMs < 0 is a red light), each beam blocked for holdMs. Without its own times
    // the car takes the default ones; beams the layout lacks are skipped
    S.car = (lane: Lane, c: { reactionMs?: number; etMs?: number; holdMs?: number; times?: Record<string, number> } = {}) => {
      const ln = S.lane[lane];
      if (!running(lane)) return false;
      const rt = c.reactionMs ?? 50,
        et = c.etMs ?? 1100,
        hold = c.holdMs ?? 20,
        frac: Record<string, number> = { start: 0.1, s60: 0.357, s330: 0.742, s660: 0.86, s1000: 0.93, trapIn: 0.956, finish: 1 };
      const leave = ln.greenAt + Math.round(rt * 1000);
      const at = (t: number, f: () => void) => S.events.push({ at: t, f });
      at(leave, () => setBeam(lane, 'stage', false, leave));
      at(leave + 30000, () => setBeam(lane, 'prestage', false, leave + 30000));
      for (const [role, fr] of Object.entries(frac)) {
        const t = leave + Math.round((c.times && c.times[role] !== undefined ? c.times[role] : et * fr) * 1000);
        at(t, () => setBeam(lane, role, true, t));
        at(t + hold * 1000, () => setBeam(lane, role, false, t + hold * 1000));
      }
      S.events.sort((a: { at: number }, b: { at: number }) => a.at - b.at);
      return true;
    };
    // a car rolls into the beams: prestage, then stage
    S.stageCar = (lane: Lane) => {
      S.beam(lane, 'prestage', true);
      S.beam(lane, 'stage', true);
    };

    // ---- time passes: every scheduled thing up to now, in time order, each at its own time ----
    function next(now: number) {
      let best: { at: number; f: () => void } | null = null;
      const consider = (at: number, f: () => void) => {
        if (at <= now && (!best || at < best.at)) best = { at, f };
      };
      if (S.events.length) consider(S.events[0].at, () => S.events.shift().f());
      for (const [k, b] of Object.entries(S.beams) as [string, Beam][])
        if (b.pend && C().pin[k])
          consider(b.pendT + filterOf(k), () => {
            b.pend = false;
            confirm(k, b.pendT);
          });
      for (const [k, b] of Object.entries(S.btns) as [string, { raw: boolean; on: boolean; at: number }][])
        if (b.raw !== b.on)
          consider(b.at + (b.raw ? 5000 : 30000), () => {
            b.on = b.raw;
            if (b.on && k === 'stop') enterStop(b.at);
            event(`C ${k} ${b.on ? 1 : 0} ${b.at}`);
          });
      if (S.tree.state === 'r')
        for (const l of LANES) if (running(l) && !S.lane[l].red && S.lane[l].step < 4) consider(S.lane[l].due, () => stepLane(l));
      return best as { at: number; f: () => void } | null;
    }
    function run(now: number) {
      for (let n = 0; n < 10000; n++) {
        const x = next(now);
        if (!x) break;
        x.f();
      }
      for (const [k, b] of Object.entries(S.beams) as [string, Beam][])
        if (b.lock && now - b.lastBlk >= C().lockout[k] * 1000) b.lock = false;
      if (S.kaSeen && !S.safe && C().safe && now - S.lastKa >= C().safe * 1000) enterSafe(now);
      for (const l of LANES) if (S.launchOn[l] && C().launchmax && now - S.launchT[l] >= C().launchmax * 1000) S.launchOn[l] = false;
      S.tests = S.tests.filter((x: { end: number }) => x.end > now);
      if (checked && now - noiseT >= NOISE_US) noiseCheck(now);
      if (S.finder) finderScan();
      refresh();
    }
    // beams that keep switching: this many changes in two windows after each other
    function noiseCheck(now: number) {
      noiseT = now;
      for (const [k, b] of Object.entries(S.beams) as [string, Beam][]) {
        const was = b.noisy;
        if (b.n >= NOISE_EDGES) {
          if (b.hot) b.noisy = true;
          b.hot = true;
        } else {
          b.hot = false;
          if (b.n <= NOISE_QUIET) b.noisy = false;
        }
        b.n = 0;
        if (b.noisy !== was) noiseLine(k);
      }
    }
    const noiseLine = (k: string) => send(`N ${k.slice(2)} ${S.beams[k].noisy ? 1 : 0}`);
    function enterSafe(now: number) {
      S.safe = true;
      S.wantPower = { L: false, R: false };
      S.pcBulb = { L: {}, R: {} };
      S.tests = [];
      if (S.tree.state === 'r') event(`TA ${now}`);
      treeStop();
      send('S 1');
    }
    function enterStop(t: number) {
      S.halted = true;
      S.wantPower = { L: false, R: false };
      S.pcBulb = { L: {}, R: {} };
      S.tests = [];
      if (S.tree.state === 'r') event(`TA ${t}`);
      treeStop();
    }
    // a button at the strip goes down or up
    S.button = (key: string, down: boolean, t = nowUs()) => {
      const pin = C().btn[key];
      if (!pin) return false;
      setPin(pin, down === !!C().btnInv[key] ? 1 : 0, t);
      run(t);
      return true;
    };
    S.tick = () => {
      if (!S.running) return;
      const now = nowUs();
      run(now);
      while (now >= S.nextTick) {
        send(`T ${S.nextTick}`);
        S.nextTick += TICK_US;
      }
    };

    // ---- finder ----
    const finderPin = (p: string) =>
      !K.infoOf(board).noInput.has(p) && !(C().sr && K.srPins(board).includes(p)) && !((fnOfPin(p) || '')[0] === 'o');
    function finderScan() {
      for (const p of K.infoOf(board).pins as string[]) {
        if (!finderPin(p)) continue;
        const lv = level(p);
        if ((S.finderLvl[p] ?? 1) !== lv) {
          S.finderLvl[p] = lv;
          send(`F ${p} ${lv}`);
        }
      }
    }

    // ---- the serial line in ----
    let lineBuf = '';
    S.write = (bytes: Uint8Array) => {
      if (!S.running) return;
      for (const b of Array.from(bytes)) {
        if (b === 10) {
          const l = lineBuf;
          lineBuf = '';
          const m = checked ? /^(.*) \*([0-9A-F]{2})$/.exec(l) : null;
          if (l.length > 63) send('E line too long');
          else if (m && K.crc8(m[1]) !== parseInt(m[2], 16)) send('E damaged command, not done');
          else if (l.trim()) command(m ? m[1] : l);
        } else if (b >= 32 && b < 127) lineBuf += String.fromCharCode(b);
      }
    };
    const err = (s: string) => send('E ' + s);
    const mask = (s: string | undefined): Lane[] | null => (s === undefined ? null : K.maskLanes(s));
    function command(line: string) {
      const now = nowUs();
      run(now);
      const f = line.trim().split(/ +/);
      if (f.length > 11) return err('too many fields');
      const c = f[0].toUpperCase();
      switch (c) {
        case '?':
          send(hello());
          for (const k of Object.keys(C().pin))
            if (k[0] === 'i') {
              beamLine(k);
              if (S.beams[k] && S.beams[k].noisy) noiseLine(k);
            }
          S.lastQ = '';
          break;
        case 'AGAIN':
          if (!checked) return err('unknown command ' + f[0]);
          kept.forEach(send);
          S.lastQ = '';
          refresh();
          send('A.');
          break;
        case '!':
          S.kaSeen = true;
          S.lastKa = now;
          if (S.safe) {
            S.safe = false;
            send('S 0');
          }
          send('K');
          break;
        case 'TREE':
          cmdTree(f, now);
          break;
        case 'P':
        case 'LAUNCH': {
          const m = mask(f[1]),
            v = f[2];
          if (f.length !== 3 || !m || !m.length || (v !== '0' && v !== '1'))
            return err(c === 'P' ? 'bad command: P <L|R|LR> <0|1>' : 'bad command: LAUNCH <L|R|LR> <0|1>');
          if (v === '1' && S.safe) return err('refused: safe state');
          if (v === '1' && S.halted) return err('refused: stop button');
          for (const l of m) {
            if (c === 'P') S.wantPower[l] = v === '1';
            else {
              S.launchOn[l] = v === '1';
              S.launchT[l] = now;
            }
          }
          break;
        }
        case 'W': {
          const m = mask(f[1]);
          if (f.length !== 2 || !m) return err('bad command: W <0|L|R|LR>');
          S.win = { L: m.includes('L'), R: m.includes('R') };
          break;
        }
        case 'B': {
          const m = mask(f[1]),
            r = K.outRole(f[2]);
          if (f.length !== 4 || !m || !m.length || !r || OUT.indexOf(r) >= NB || (f[3] !== '0' && f[3] !== '1'))
            return err('bad command: B <L|R|LR> <bulb> <0|1>');
          for (const l of m) S.pcBulb[l][r] = f[3] === '1';
          break;
        }
        case 'TEST':
          cmdTest(f, now);
          break;
        case 'F':
          if (f.length !== 2 || (f[1] !== '0' && f[1] !== '1')) return err('bad command: F <0|1>');
          S.finder = f[1] === '1';
          S.finderLvl = {};
          if (S.finder) for (const p of K.infoOf(board).pins as string[]) S.finderLvl[p] = level(p);
          break;
        case 'IN':
        case 'OUT':
          cmdPin(f, c === 'OUT');
          break;
        case 'BTN':
          if (!buttons) return err('unknown command ' + f[0]);
          cmdBtn(f);
          break;
        case 'RESUME':
          if (!buttons) return err('unknown command ' + f[0]);
          if (S.halted && S.btns.stop && (S.btns.stop.on || S.btns.stop.raw)) return err('refused: stop button still pressed');
          S.halted = false;
          break;
        case 'O':
          cmdOption(f);
          break;
        case 'DUMP':
          dump();
          break;
        case 'SAVE':
          if (S.tree.state === 'r') return err('refused: tree running');
          S.saved = copy(C());
          send('I saved');
          break;
        case 'FORGET':
          if (S.tree.state === 'r') return err('refused: tree running');
          S.tests = [];
          S.cfg = defaults(board);
          S.beams = {};
          for (const k of Object.keys(S.btns)) btnDetach(k, now);
          send('I forgotten (not saved)');
          break;
        default:
          err('unknown command ' + f[0]);
      }
      run(now);
    }
    function cmdTree(f: string[], now: number) {
      const tr = S.tree;
      if (f.length === 2 && f[1].toUpperCase() === 'ABORT') {
        if (tr.state === 'r') event(`TA ${now}`);
        return treeStop();
      }
      if (f.length === 2 && f[1].toUpperCase() === 'CLEAR') {
        if (tr.state === 'r') event(`TA ${now}`);
        treeStop();
        for (const l of LANES) S.lane[l].red = false;
        S.pcBulb = { L: {}, R: {} };
        S.win = { L: false, R: false };
        return;
      }
      if (f.length < 7 || f.length > 10) return err('bad command: TREE <full|pro> <amber> <pro> <offL> <offR> <stay> [...]');
      const mode = f[1].toLowerCase();
      if (mode !== 'full' && mode !== 'pro') return err('bad tree mode ' + f[1]);
      const pro = mode === 'pro',
        num = (s: string) => (/^\d{1,9}$/.test(s) ? Number(s) : NaN);
      const a = num(f[2]),
        p = num(f[3]);
      if (!(a <= 10000) || (!pro && !(a >= 100 && a <= 5000))) return err('bad amberMs ' + f[2]);
      if (!(p <= 10000) || (pro && !(p >= 100 && p <= 5000))) return err('bad proDelayMs ' + f[3]);
      const off: Record<Lane, number | null> = { L: null, R: null };
      for (const [i, l] of [
        [4, 'L'],
        [5, 'R']
      ] as [number, Lane][]) {
        if (f[i] === '-') continue;
        const v = num(f[i]);
        if (!(v <= 60000000)) return err('bad offset ' + f[i]);
        off[l] = v;
      }
      if (off.L === null && off.R === null) return err('bad command: no lane in the run');
      if (f[6] !== '0' && f[6] !== '1') return err('bad ambersStayLit ' + f[6]);
      const lv = (f[7] || 's').toLowerCase();
      if (!['s', 'p', 't'].includes(lv)) return err('bad leave ' + f[7]);
      const lm = f.length > 8 ? mask(f[8]) : [],
        pm = f.length > 9 ? mask(f[9]) : [];
      if (!lm) return err('bad launch ' + f[8]);
      if (!pm) return err('bad powerAtGreen ' + f[9]);
      if (S.safe) return err('refused: safe state');
      if (S.halted) return err('refused: stop button');
      if (tr.state === 'r') return err('refused: tree running, send TREE ABORT first');
      S.tests = [];
      Object.assign(tr, { pro, stay: f[6] === '1', amberUs: a * 1000, proUs: p * 1000, launch: lm, power: pm, t0: now, state: 'r' });
      S.launchOn = { L: false, R: false };
      for (const l of pm) S.wantPower[l] = false;
      S.win = { L: false, R: false };
      S.pcBulb = { L: {}, R: {} };
      for (const l of LANES) {
        const ln = S.lane[l];
        ln.red = false;
        if (off[l] === null) {
          ln.step = -1;
          ln.leave = null;
          continue;
        }
        ln.step = 0;
        ln.due = now + (off[l] as number);
        ln.greenAt = ln.due + (pro ? tr.proUs : 3 * tr.amberUs);
        let role = lv === 'p' ? 'prestage' : lv === 't' ? 'start' : 'stage',
          blk = lv === 't';
        if (!C().pin[fkey(l, role, false)]) {
          role = 'stage';
          blk = false;
        }
        if (!C().pin[fkey(l, role, false)]) role = 'prestage';
        ln.leave = C().pin[fkey(l, role, false)] ? fkey(l, role, false) : null;
        ln.leaveOnBlock = blk;
      }
      event(`TS ${now}`);
    }
    function cmdTest(f: string[], now: number) {
      if (f.length === 2 && f[1].toUpperCase() === 'OFF') {
        S.tests = [];
        return;
      }
      if (f.length < 3 || f.length > 4) return err('bad command: TEST BULBS <ms> | PIN <pin> <ms> | <L|R> <output> <ms> | OFF');
      const msS = f[f.length - 1];
      if (!/^\d{1,9}$/.test(msS)) return err('bad ms ' + msS);
      const ms = Math.max(20, Math.min(10000, Number(msS)));
      if (S.tree.state === 'r') return err('refused: tree running');
      const end = now + ms * 1000,
        add = (kind: string, id: string) => {
          S.tests = S.tests.filter((x: { kind: string; id: string }) => !(x.kind === kind && x.id === id));
          if (S.tests.length >= 4) return err('busy: too many tests at once');
          S.tests.push({ kind, id, end });
        };
      if (f.length === 3) return f[1].toUpperCase() === 'BULBS' ? add('bulbs', '') : err('bad command: TEST BULBS <ms>');
      let k: string | null;
      if (f[1].toUpperCase() === 'PIN') {
        const p = K.normPin(f[2], board);
        if (!p) return err('bad pin ' + f[2]);
        const why = K.problemOf(p, false, board, C().sr);
        if (why) return err(why.replace(/ \(\d+ registers\)$/, ' (O sr)'));
        k = fnOfPin(p);
        if (btnOfPin(p)) return err(`${f[2]} is a button: not tested`);
        if (k && k[0] === 'i') return err(`${f[2]} is a beam: not tested`);
        if (!k) return add('raw', p);
      } else {
        const l = K.laneOf(f[1]),
          r = K.outRole(f[2]);
        if (!l || !r) return err('bad command: TEST <L|R> <output> <ms>');
        k = fkey(l, r, true);
      }
      const role = k.split(' ')[2];
      if (S.safe && (role === 'power' || role === 'launch')) return err('refused: safe state');
      if (S.halted && (role === 'power' || role === 'launch')) return err('refused: stop button');
      add('fn', k);
    }
    function cmdPin(f: string[], out: boolean) {
      if (f.length < 4 || f.length > (out ? 5 : 6))
        return err(out ? 'bad command: OUT <L|R> <role> <pin|-> [<inv>]' : 'bad command: IN <L|R> <role> <pin|-> [<inv> [<lockoutMs>]]');
      const lane = K.laneOf(f[1]),
        role = out ? K.outRole(f[2]) : K.inRole(f[2]);
      if (!lane) return err('bad lane ' + f[1]);
      if (!role) return err('bad role ' + f[2]);
      const pin = f[3] === '-' ? '' : K.normPin(f[3], board);
      if (pin === null) return err('bad pin ' + f[3]);
      const inv = f[4] === undefined ? 0 : f[4] === '0' || f[4] === '1' ? Number(f[4]) : -1;
      if (inv < 0) return err('bad inv ' + f[4]);
      const lk = f[5] === undefined ? null : /^\d{1,9}$/.test(f[5]) && Number(f[5]) <= LOCKOUT_MAX ? Number(f[5]) : -1;
      if (lk !== null && lk < 0) return err('bad lockoutMs ' + f[5]);
      const k = fkey(lane, role, out);
      if (pin) {
        const why = K.problemOf(pin, !out, board, C().sr);
        if (why)
          return err(
            why.replace(/ \(\d+ registers\)$/, ' (O sr)').replace(/drives the 74HC595 chain$/, 'drives the 74HC595 chain (O sr 0 frees it)')
          );
        const other = fnOfPin(pin);
        if ((other && other !== k) || btnOfPin(pin)) return err(`${f[3]} is in use`);
      }
      if (S.tree.state === 'r') return err('refused: tree running');
      if (lk !== null) C().lockout[k] = lk;
      if ((C().pin[k] || '') === pin && (C().inv[k] || 0) === inv) return;
      S.tests = S.tests.filter(
        (x: { kind: string; id: string }) => !(x.kind === 'raw' && x.id === pin) && !(x.kind === 'fn' && x.id === k)
      );
      if (pin) C().pin[k] = pin;
      else delete C().pin[k];
      C().inv[k] = inv;
      delete S.beams[k];
      attach(k);
      if (pin && !out) beamLine(k);
    }
    function cmdBtn(f: string[]) {
      const key = (K.BTN_KEYS as string[]).find(k => k.toLowerCase() === String(f[1]).toLowerCase());
      if (f.length < 3 || f.length > 4 || !key) return err('bad command: BTN <button> <pin|-> [<inv>]');
      const pin = f[2] === '-' ? '' : K.normPin(f[2], board);
      if (pin === null) return err('bad pin ' + f[2]);
      const inv = f[3] === undefined || f[3] === '0' ? 0 : f[3] === '1' ? 1 : -1;
      if (inv < 0) return err('bad inv ' + f[3]);
      if (pin && K.problemOf(pin, true, board, C().sr)) return err(`${f[2]} cannot be an input`);
      if (pin && (fnOfPin(pin) || (btnOfPin(pin) || key) !== key)) return err(`${f[2]} is in use`);
      if (S.tree.state === 'r') return err('refused: tree running');
      if ((C().btn[key] || '') === pin && (C().btnInv[key] || 0) === inv) return;
      delete C().btn[key];
      btnDetach(key, nowUs());
      C().btnInv[key] = inv;
      if (!pin) return;
      C().btn[key] = pin;
      btnAttach(key);
    }
    function cmdOption(f: string[]) {
      if (f.length !== 3) return err('bad command: O <key> <value>');
      const key = f[1].toLowerCase(),
        v = /^\d{1,9}$/.test(f[2]) ? Number(f[2]) : NaN,
        bad = () => err('bad value ' + f[2]);
      const c = C();
      if (key === 'glitch') {
        if (!(v <= 10000)) return bad();
        c.glitch = v;
      } else if (key === 'stagefilter' && checked) {
        if (!(v <= 20000)) return bad();
        c.stage = v;
      } else if (key === 'safe') {
        if (!(v === 0 || (v >= 1000 && v <= 60000))) return bad();
        c.safe = v;
      } else if (key === 'launchmax') {
        if (!(v === 0 || (v >= 100 && v <= 60000))) return bad();
        c.launchmax = v;
      } else if (key === 'stagebulbs') {
        if (!(v <= 1)) return bad();
        c.stagebulbs = v;
      } else if (key === 'sr') {
        if (!(v <= 4)) return bad();
        if (v === c.sr) return;
        if (S.tree.state === 'r') return err('refused: tree running');
        const used = [...Object.values(c.pin), ...Object.values(c.btn)].find(
          p => (K.isQ(p) && K.qIndex(p) >= 8 * v) || (v && K.srPins(board).includes(p))
        );
        if (used) return err(`${used} is in use: free it first`);
        c.sr = v;
      } else err('unknown option ' + f[1]);
    }
    function dump() {
      const c = C();
      for (const out of [false, true])
        for (const l of LANES)
          for (const r of out ? OUT : IN) {
            const k = fkey(l, r, out);
            send(`${out ? 'OUT' : 'IN'} ${l} ${r} ${c.pin[k] || '-'} ${c.inv[k] || 0}${out ? '' : ' ' + c.lockout[k]}`);
          }
      send(`O glitch ${c.glitch}`);
      send(`O safe ${c.safe}`);
      send(`O launchmax ${c.launchmax}`);
      send(`O stagebulbs ${c.stagebulbs}`);
      send(`O sr ${c.sr}`);
      if (checked) send(`O stagefilter ${c.stage}`);
      if (buttons) for (const k of K.BTN_KEYS) send(`BTN ${k} ${c.btn[k] || '-'} ${c.btnInv[k] || 0}`);
      send('D.');
    }
    const hello = () => {
      const i = K.infoOf(board);
      return `HELLO SFSTAGE ${version} ${K.PROTO} ${board} lanes=2 pins=${board === 'mega' ? 70 : board === 'esp32' ? 40 : 20} q=32 res=${i.resUs} store=${i.store}${checked ? ' chk=1' : ''}`;
    };
    // a layout as IN / OUT commands would set it (no lines)
    function applyLayout(lay: any) {
      // any: a StageLink layout
      const l = K.cleanLayout(lay, board),
        c = defaults(board);
      c.sr = l.sr;
      c.stage = l.stageUs;
      for (const [k, p] of Object.entries(l.buttons) as [string, any][]) {
        // any: a button's pin
        c.btn[k] = p.pin;
        c.btnInv[k] = p.inv;
      }
      for (const lane of LANES) {
        for (const [r, p] of Object.entries(l.inputs[lane]) as [string, any][]) {
          // any: an InPin
          const k = fkey(lane, r, false);
          c.pin[k] = p.pin;
          c.inv[k] = p.inv;
          c.lockout[k] = p.lockoutMs;
        }
        for (const [r, p] of Object.entries(l.outputs[lane]) as [string, any][]) {
          // any: an OutPin
          const k = fkey(lane, r, true);
          c.pin[k] = p.pin;
          c.inv[k] = p.inv;
        }
      }
      return c;
    }
    if (o.layout) S.saved = applyLayout(o.layout);
    // the board starts (a reset, or the port opening): the saved configuration, everything off, HELLO
    S.start = () => {
      S.running = true;
      S.t0 = clock();
      S.cfg = S.saved ? copy(S.saved) : defaults(board);
      S.beams = {};
      for (const k of Object.keys(S.cfg.pin)) attach(k);
      S.btns = {};
      S.halted = false;
      S.lastH = null;
      for (const k of Object.keys(S.cfg.btn)) btnAttach(k);
      resetLanes();
      Object.assign(S.tree, { state: 'i', launch: [], power: [] });
      S.wantPower = { L: false, R: false };
      S.launchOn = { L: false, R: false };
      S.win = { L: false, R: false };
      S.pcBulb = { L: {}, R: {} };
      S.tests = [];
      S.events = [];
      S.safe = false;
      S.kaSeen = false;
      S.finder = false;
      S.nextTick = TICK_US;
      S.lastQ = '';
      lineBuf = '';
      seq = 0;
      kept = [];
      noiseT = 0;
      send(hello());
      if (!S.saved) send('I config empty');
      for (const k of Object.keys(S.cfg.pin)) if (k[0] === 'i') beamLine(k);
      refresh();
    };
    // a Web Serial-like port the app's serial code can open (as megasim's)
    S.asPort = (tickMs = 5) => {
      let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null,
        off: (() => void) | null = null,
        timer: ReturnType<typeof setInterval> | null = null;
      const port: any = {
        // any: a Web Serial-like port
        getInfo: () => ({ usbVendorId: 0, usbProductId: 0, sim: 'stage' }),
        async open() {
          port.readable = new ReadableStream<Uint8Array>({
            start(c) {
              ctrl = c;
              off = S.onData((b: Uint8Array) => {
                try {
                  ctrl!.enqueue(b);
                } catch (x) {
                  /* closed */
                }
              });
            },
            cancel() {
              if (off) off();
            }
          });
          port.writable = new WritableStream({
            write(chunk) {
              S.write(chunk);
            }
          });
          timer = setInterval(S.tick, tickMs);
          S.start(); // (an AVR board resets when its port opens)
        },
        async close() {
          if (timer) clearInterval(timer);
          timer = null;
          S.running = false;
          if (off) {
            off();
            off = null;
          }
          try {
            if (ctrl) ctrl.close();
          } catch (x) {
            /* already closed */
          }
          ctrl = null;
          port.readable = null;
          port.writable = null;
        },
        async setSignals() {},
        async getSignals() {
          return { clearToSend: true, dataSetReady: true, dataCarrierDetect: false, ringIndicator: false };
        },
        readable: null,
        writable: null,
        sim: S
      };
      return port;
    };
    return S;
  }
  const api = { createSim };
  root.StageSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageSim: typeof StageSimLib;
