// The virtual SlotForge Mega (2026-12): the protocol of docs/slotforge-mega/PROTOCOL.md and the Mega's own reactions (a call cuts the track and shows red,
// the yellow button lowers the voltage and shows yellow), with imaginary cars that break the beams of the layout it was given. So the SlotForge Mega page and a
// race can be tried without a board. The page can also "press" its buttons and "trip" any pin (press(pin, level)), as you would on the real track.
// Pure apart from asPort(): the page drives it with tick(now) and write(bytes); what the Mega "sends" comes out of onData(cb).
const SlotMegaSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const M = typeof module !== 'undefined' ? require!('./megalink.js') : root.SlotMega;
  const DEFAULT_CARS = [
    { lane: 1, lapMs: 5200, noise: 250 },
    { lane: 2, lapMs: 5500, noise: 300 }
  ];
  const HELD_MS = 250; // (1.2.0, as the sketch's SFM_HELD_US) a finish-line beam broken this long: a car stands on it
  const text = (s: string) => Uint8Array.from(Array.from(s, c => c.charCodeAt(0)));
  type PinRole = { role: string; arg: number; flags: number };

  // (1.1.0) board: 'mega' (default), 'uno' or 'nano': the virtual board has that board's pins and says so in HELLO
  // (1.2.0) version: the sketch the virtual board says it runs (default: the app's); before 1.2.0 it never says that a car stands on a beam (B)
  function createSim(o: { now?: () => number; random?: () => number; cars?: { lane: number; lapMs: number; noise: number }[]; layout?: Record<string, PinRole>; board?: string; version?: string } = {}) {
    const board = M.boardOf(o.board),
      version = o.version || M.VERSION,
      holds = M.newerOrSame(version, '1.2.0');
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now())),
      rnd = o.random || Math.random;
    const S: any = {
      // any: the virtual Mega: its methods are added below, and the page drives it by name
      layout: M.cleanLayout(o.layout || M.layout(2, { laneCalls: true, central: true, yellow: true, startLight: true, flags: true }, board), board),
      saved: null as null | Record<string, PinRole>,
      options: { blackout: 300, safe: 3000, debounce: 20, flash: 0, flashred: 0 } as Record<string, number>,
      cars: (o.cars || DEFAULT_CARS).map(c => ({ ...c, next: null as number | null, sector: 0, pitMs: 0, standUntil: 0 })),
      broke: {} as Record<string, number>, // (1.2.0) when a finish-line beam broke (ms on the board's clock), while it is broken
      heldSent: {} as Record<string, boolean>, // a finish-line beam reported held (B 1)
      levels: {} as Record<string, number>, // the input pins a test or the page holds low or high (an input with a pull-up reads 1)
      outputs: {} as Record<string, number>,
      finder: false,
      running: false,
      t0: 0,
      // what Timing wants, and what the buttons did
      want: { power: false, full: false, lights: '0' },
      central: false,
      latched: false,
      yellowIn: false,
      safe: false,
      keepArmed: false,
      lastKeep: 0,
      nextTick: 0,
      tests: [] as { pin: string; until: number }[],
      lastQ: '',
      flashOn: true,
      nextFlash: 0,
      look: ''
    };
    S.saved = { ...S.layout };
    S.savedOptions = { ...S.options };
    const subs = new Set<(b: Uint8Array) => void>();
    const send = (line: string) => subs.forEach(f => f(text(line + '\n')));
    const ms = () => Math.max(0, clock() - S.t0);
    const stamp = (t = ms()) => t.toFixed(3);
    S.onData = (f: (b: Uint8Array) => void) => {
      subs.add(f);
      return () => subs.delete(f);
    };
    const pinsOf = (role: string, arg?: number) =>
      Object.entries(S.layout as Record<string, PinRole>)
        .filter(([, p]) => p.role === role && (arg === undefined || p.arg === arg))
        .map(([pin]) => pin);
    // ---- the outputs, as the sketch works them out ----
    const lightsNow = () => {
      if (S.central || S.latched || S.safe) return 'S';
      if (S.yellowIn && S.want.lights === 'G') return 'Y'; // (the yellow button shows over racing only, as the sketch)
      return S.want.lights === 'R' ? 'S' : S.want.lights;
    };
    // (1.2.0, as the sketch) flashing: the yellows for yellow, the red flag lights for a red flag (L R), a call or the safe state
    const blinks = () => (lightsNow() === 'Y' && !!S.options.flash) || ((stopped() || S.want.lights === 'R') && !!S.options.flashred);
    // (as the sketch: a call or the safe state drops what Timing wanted; after R the track stays off and red until Timing sends M 1 and a light state)
    const stop = () => {
      S.want.power = false;
      S.want.lights = 'S';
      S.tests = [];
    };
    const stopped = () => S.central || S.latched || S.safe;
    const cause = () => (S.central ? 'c' : S.latched ? 'l' : S.safe ? 's' : S.yellowIn ? 'y' : '-');
    function apply() {
      const power = S.want.power && !S.central && !S.latched && !S.safe,
        full = S.want.full && !S.yellowIn,
        lights = lightsNow(),
        out: Record<string, number> = {},
        look = lights + (stopped() || S.want.lights === 'R');
      if (look !== S.look || !blinks()) {
        S.look = look;
        S.flashOn = true;
        S.nextFlash = clock() + 250;
      }
      const on = (role: string, v: boolean, arg?: number) => pinsOf(role, arg).forEach(p => (out[p] = v ? 1 : 0));
      on('power', power);
      on('full', full);
      on('greens', lights === 'G' || lights === 'A');
      on('yellows', (lights === 'Y' && S.flashOn) || lights === 'A');
      for (let r = 1; r <= 5; r++) on('red', lights === 'S' || lights === 'A' || (/^[1-5]$/.test(lights) && r <= Number(lights)), r);
      on('flagred', lights === 'S' && S.flashOn);
      on('flagyellow', lights === 'Y' && S.flashOn);
      S.tests.forEach((x: { pin: string }) => (out[x.pin] = 1));
      S.outputs = out;
      const q = `Q ${power ? 1 : 0} ${full ? 1 : 0} ${lights} ${cause()}`;
      if (q !== S.lastQ) {
        S.lastQ = q;
        send(q);
      }
    }
    S.state = () => ({ power: !!pinsOf('power').some(p => S.outputs[p]), outputs: { ...S.outputs }, lights: lightsNow(), cause: cause() });
    // ---- the inputs ----
    const level = (pin: string) => (pin in S.levels ? S.levels[pin] : 1);
    const active = (pin: string) => {
      const p = S.layout[pin],
        inv = p ? p.flags & 1 : 0;
      return level(pin) === (inv ? 1 : 0);
    };
    // the page (or a test) sets an input pin: a beam broken (0) or clear (1), a button pressed (0) or released (1)
    S.press = (pin: string, lvl: number) => {
      if (!M.isPinOf(pin, board) || M.SERIAL.has(pin)) return;
      const before = level(pin);
      S.levels[pin] = lvl ? 1 : 0;
      if (before === S.levels[pin]) return;
      if (S.finder) send(`F ${pin} ${S.levels[pin]}`);
      const p = S.layout[pin];
      if (!p) return;
      const on = active(pin);
      if (['finish', 'sector1', 'sector2'].includes(p.role)) {
        // (1.2.0, as the sketch) the time the beam broke, for B 1 once it stays broken HELD_MS (tick); B 0 when a held beam is clear again
        if (on) S.broke[pin] = ms();
        else {
          delete S.broke[pin];
          if (S.heldSent[pin]) {
            delete S.heldSent[pin];
            send(`B ${p.arg} 0 ${stamp()}`);
          }
        }
        if (!S.clear) S.clear = {};
        if (!on) S.clear[pin] = true;
        else if (S.clear[pin] !== false) {
          // (a pass needs the beam clear again and the blackout over, as the sketch)
          S.clear[pin] = false;
          const t = ms();
          if (!S.lastPass) S.lastPass = {};
          if (t - (S.lastPass[pin] || -1e9) >= S.options.blackout) {
            S.lastPass[pin] = t;
            send(`X ${p.arg} ${p.role === 'finish' ? 0 : p.role === 'sector1' ? 1 : 2} ${stamp(t)}`);
          }
        }
      } else if (p.role === 'central') {
        if (on && !S.central) {
          S.central = true;
          stop();
          apply();
          send(`C 0 ${stamp()}`);
        } else if (!on && S.central) {
          S.central = false;
          S.latched = true; // (the track stays off until Timing resumes)
          apply();
          send(`c 0 ${stamp()}`);
        }
      } else if (p.role === 'lanecall' && on) {
        S.latched = true;
        stop();
        apply();
        send(`C ${p.arg} ${stamp()}`);
      } else if (p.role === 'yellow') {
        if (on !== S.yellowIn) {
          S.yellowIn = on;
          apply();
          send(`Y ${on ? 1 : 0} ${stamp()}`);
        }
      }
    };
    // (1.2.0) the car of the lane (1-based) stops on its finish-line beam the next time it gets there, for ms
    S.pit = (lane: number, ms = 4000) => {
      const c = S.cars.find((x: { lane: number }) => x.lane === lane);
      if (c) c.pitMs = Math.max(1, ms);
      return !!c;
    };
    // a short press of a momentary button or a car through a beam
    S.pulse = (pin: string, holdMs = 40) => {
      S.press(pin, 0);
      setTimeout(() => S.press(pin, 1), holdMs);
    };
    // ---- the commands ----
    let inbuf = '';
    S.write = (bytes: Uint8Array) => {
      for (const b of Array.from(bytes)) {
        if (b === 10) {
          command(inbuf.trim());
          inbuf = '';
        } else if (b !== 13) inbuf += String.fromCharCode(b);
      }
    };
    function dump() {
      Object.entries(S.layout as Record<string, PinRole>).forEach(([pin, p]) => send(`P ${pin} ${M.roleOf(p.role).code} ${p.arg} ${p.flags}`));
      Object.entries(S.options).forEach(([k, v]) => (k !== 'flashred' || holds) && send(`O ${k} ${v}`));
      send('D.');
    }
    function command(c: string) {
      const f = c.split(/ +/);
      switch (f[0]) {
        case '?':
          // (1.2.0, as the sketch: a car standing on a beam is reported again, in the same pass and before the HELLO)
          if (holds)
            Object.entries(S.broke as Record<string, number>).forEach(([pin, t]) => {
              const p = S.layout[pin];
              if (p && p.role === 'finish' && ms() - t >= HELD_MS) {
                S.heldSent[pin] = true;
                send(`B ${p.arg} 1 ${stamp(t)}`);
              } else if (p) S.heldSent[pin] = false;
            });
          send(`HELLO SFMEGA ${version} ${M.PROTO} ${board}`);
          S.lastQ = '';
          apply();
          break;
        case '!':
          S.keepArmed = true;
          S.lastKeep = clock();
          if (S.safe) {
            S.safe = false;
            send('S 0');
            apply();
          }
          send('K');
          break;
        case 'M':
          if (f[1] === '1' && stopped()) send('E track stopped by a call or the safe state: power refused');
          else S.want.power = f[1] === '1';
          apply();
          break;
        case 'V':
          S.want.full = f[1] === '1';
          apply();
          break;
        case 'L':
          S.want.lights = (holds ? /^[0-5GYSRA]$/ : /^[0-5GYSA]$/).test(f[1]) ? f[1] : '0';
          apply();
          break;
        case 'R':
          S.latched = false;
          apply();
          break;
        case 'F':
          S.finder = f[1] === '1';
          break;
        case 't': {
          const pin = f[1],
            p = S.layout[pin];
          if (!M.isPinOf(pin, board) || M.SERIAL.has(pin)) send(`E ${pin} cannot be tested`);
          else if (p && M.roleOf(p.role).kind === 'input') send(`E ${pin} is an input (${M.roleLabel(p)}): not tested`);
          else if (p && p.role === 'power' && stopped()) send(`E ${pin} is Relay A: not tested while the track is stopped`);
          else {
            S.tests.push({ pin, until: clock() + Math.max(20, Math.min(3000, Number(f[2]) || 500)) });
            apply();
          }
          break;
        }
        case 'P': {
          const pin = f[1],
            r = M.roleByCode(Number(f[2]));
          if (!M.isPinOf(pin, board) || M.SERIAL.has(pin)) {
            send(`E bad pin ${pin}`);
            break;
          }
          if (r.kind === 'output' && M.NO_OUTPUT.has(pin)) {
            send(`E ${pin} blinks while the Mega starts: no relay or light on it`);
            break;
          }
          if (r.key === 'none') delete S.layout[pin];
          else S.layout[pin] = { role: r.key, arg: Number(f[3]) || 0, flags: Number(f[4]) & 1 };
          apply();
          break;
        }
        case 'Z':
          S.layout = {};
          apply();
          break;
        case 'W':
          S.saved = { ...S.layout };
          S.savedOptions = { ...S.options };
          send('E saved');
          break;
        case 'D':
          dump();
          break;
        case 'O':
          if (f[1] in S.options && (f[1] !== 'flashred' || holds) && /^\d+$/.test(f[2])) {
            S.options[f[1]] = Number(f[2]);
            apply();
          } else send(`E unknown option ${f[1]}`);
          break;
        default:
          if (c) send(`E unknown command ${f[0]}`);
      }
    }
    // ---- time: ticks, the keep-alive rule, tests that end, the cars ----
    S.tick = () => {
      const now = clock();
      if (!S.running) return;
      if (now >= S.nextTick) {
        send(`T ${stamp()}`);
        S.nextTick = now + 250;
      }
      if (blinks() && now >= S.nextFlash) {
        S.flashOn = !S.flashOn;
        S.nextFlash = now + 250;
        apply();
      }
      if (S.keepArmed && S.options.safe > 0 && !S.safe && now - S.lastKeep > S.options.safe) {
        S.safe = true;
        stop();
        send('S 1');
        apply();
      }
      if (S.tests.length && S.tests.some((x: { until: number }) => x.until <= now)) {
        S.tests = S.tests.filter((x: { until: number }) => x.until > now);
        apply();
      }
      // (1.2.0) a finish-line beam broken HELD_MS: a car stands on it
      if (holds)
        Object.entries(S.broke as Record<string, number>).forEach(([pin, t]) => {
          const p = S.layout[pin];
          if (p && p.role === 'finish' && !S.heldSent[pin] && ms() - t >= HELD_MS) {
            S.heldSent[pin] = true;
            send(`B ${p.arg} 1 ${stamp(t)}`);
          }
        });
      // the cars drive while the track has power: each beam of its lane in turn (sector 1, sector 2, the finish line)
      const powered = S.state().power || !pinsOf('power').length;
      S.cars.forEach((c: { lane: number; lapMs: number; noise: number; next: number | null; sector: number; pitMs: number; standUntil: number }) => {
        // (1.2.0) a car that stopped on its finish-line beam for a pit stop drives off when its time is up
        if (c.standUntil) {
          if (now < c.standUntil) return;
          c.standUntil = 0;
          const pin = pinsOf('finish', c.lane)[0];
          if (pin) S.press(pin, 1);
          c.next = now + (c.lapMs + (rnd() - 0.5) * c.noise) / (pinsOf('sector1', c.lane).length && pinsOf('sector2', c.lane).length ? 3 : 1);
          return;
        }
        if (!powered) {
          c.next = null;
          return;
        }
        const sectors = pinsOf('sector1', c.lane).length && pinsOf('sector2', c.lane).length ? 3 : 1;
        const legMs = () => ((S.yellowIn || !S.state().outputs[pinsOf('full')[0]] ? 1.35 : 1) * (c.lapMs + (rnd() - 0.5) * c.noise)) / sectors;
        if (c.next === null) c.next = now + legMs();
        if (now < c.next) return;
        const role = sectors === 3 ? ['sector1', 'sector2', 'finish'][c.sector] : 'finish';
        const pin = pinsOf(role, c.lane)[0];
        if (pin && role === 'finish' && c.pitMs > 0) {
          // the car stops on the beam: a pit stop of pitMs
          S.press(pin, 0);
          c.standUntil = now + c.pitMs;
          c.pitMs = 0;
          c.sector = 0;
          return;
        } else if (pin) S.pulse(pin, 30);
        c.sector = sectors === 3 ? (c.sector + 1) % 3 : 0;
        c.next = now + legMs();
      });
    };
    S.start = () => {
      S.running = true;
      S.t0 = clock();
      S.nextTick = 0;
      S.central = false;
      S.latched = false;
      S.yellowIn = false;
      S.safe = false;
      S.keepArmed = false;
      S.finder = false;
      S.layout = { ...(S.saved || {}) };
      if (S.savedOptions) S.options = { ...S.savedOptions }; // (as the board: what was not saved is gone after a restart)
      S.want = { power: false, full: false, lights: '0' };
      S.lastQ = '';
      // (1.2.0, as the sketch at start-up) a beam broken now is held from now on
      S.heldSent = {};
      S.broke = {};
      Object.keys(S.layout).forEach(pin => {
        if (active(pin)) S.broke[pin] = 0;
      });
      send(`HELLO SFMEGA ${version} ${M.PROTO} ${board}`);
      apply();
    };
    S.asPort = (tickMs = 10) => {
      let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null,
        timer: any = null, // any: an interval's id, or null
        off: (() => void) | null = null;
      const port: any = {
        // any: a stand-in for a Web Serial port (the DOM types have none), its streams set when it opens
        virtual: true,
        getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x0042, virtual: true }),
        async open() {
          port.readable = new ReadableStream({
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
          S.start(); // (a Mega resets when its port opens)
        },
        async close() {
          clearInterval(timer);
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
  const api = { createSim, DEFAULT_CARS };
  root.SlotMegaSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SlotMegaSim: typeof SlotMegaSimLib;
