// SlotForge Stage board (docs/slotforge-stage/PROTOCOL.md, "SFSTAGE" protocol 1): an Arduino Mega 2560, Uno R3, Nano V3 or an ESP32 with the sketch
// firmware/SlotForgeStage, at the beams, the Christmas tree, the win lights and the lane relays of a two-lane drag strip. This module is the app side of the
// line protocol, pure so it can be tested: the boards' pins, the roles, the recommended layouts, the line parser, the link (events with the PC clock, the
// state the board reports) and the command builders. Not wired into the app yet.
//
// Times: the board stamps every edge with its own microsecond clock (an integer: boardUs). Differences of board times are exact (use them for reaction
// times, ETs, splits); `at` is the same moment on the PC clock (ms, performance.now()), mapped from the board's 250 ms ticks with the lowest
// (arrival - tick) of the recent ones, as SlotForge Timing's Mega link does.
//
// Link events (link.on(f)):
//   { type: 'hello', version, proto, board, caps }         the board started or answered '?'
//   { type: 'edge', lane, role, edge, boardUs, at }        a beam was blocked ('block') or cleared ('clear'); lane 'L' | 'R'
//   { type: 'beam', lane, role, blocked }                  a beam's state now (after HELLO and after IN): no time
//   { type: 'treeStart', boardUs, at }                     the board started the tree (TS): every lane's green is due at this + greenDueUs()
//   { type: 'green', lane, boardUs, at }                   the lane's green came on (G): its real time
//   { type: 'redLight', lane, boardUs, at }                the lane's car left before its green (RL): the time it left
//   { type: 'treeAbort', boardUs, at }                     a running tree was stopped (TA)
//   { type: 'button', button, on, boardUs, at }           a button at the strip was pressed or let go (C); button 'stop' | 'callL' | 'callR' | 'next' | 'swap'
//   { type: 'stopped', on }                                the stop button cut the power (H): it stays off until C.resume()
//   { type: 'state', q }                                   the outputs changed (q: { power, launch, win: lane lists, tree: 'idle'|'running'|'done', safe, test })
//   { type: 'restart' }                                    the board's clock went back: it restarted (everything off, a tree gone)
//   { type: 'notSent', text }                              a command that would switch something on waited while the board restarted: not sent
//   { type: 'finder', pin, level }                         finder mode: an input pin changed
//   { type: 'layout', layout, options }                    the end of a dump: the board's configuration
//   { type: 'safe', on }                                   the board's safe state (no keep-alive)
//   { type: 'info', text }                                 I <text> (saved, config empty, ...)
//   { type: 'message', text }                              E <text> (a refused command, a bad pin, ...)
//   { type: 'ack' }                                        the answer to a keep-alive
const StageLinkLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const VERSION = '1.2.1',
    PROTO = 1,
    BAUD = 115200,
    KEEPALIVE_MS = 1000,
    TICK_MS = 250,
    SAFE_MS = 3000;
  type Lane = 'L' | 'R';
  const LANES: Lane[] = ['L', 'R'];

  // ---- the boards ----
  type Board = 'mega' | 'uno' | 'nano' | 'esp32';
  const BOARDS: Board[] = ['mega', 'uno', 'nano', 'esp32'];
  const boardOf = (b: unknown): Board => (BOARDS.includes(b as Board) ? (b as Board) : 'mega');
  const BOARD_NAMES: Record<Board, string> = {
    mega: 'Arduino Mega 2560',
    uno: 'Arduino Uno R3',
    nano: 'Arduino Nano V3',
    esp32: 'ESP32 (DevKit / WROOM-32)'
  };
  const range = (p: string, a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => p + (a + i));
  const ESP_PINS = [2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].map(n => 'IO' + n);
  type BoardInfo = {
    pins: string[]; // the direct pins a function may have (not the serial port)
    fast: Set<string>; // beams timed by an interrupt
    noInput: Set<string>;
    noOutput: Set<string>;
    noPullup: Set<string>; // inputs without a pull-up on the chip
    sr: { data: string; clock: string; latch: string; oe: string };
    srDefault: number; // 74HC595s in the chain by default
    resUs: number;
    store: string;
  };
  const MEGA_FAST = [
    'A8',
    'A9',
    'A10',
    'A11',
    'A12',
    'A13',
    'A14',
    'A15',
    'D10',
    'D11',
    'D12',
    'D13',
    'D50',
    'D51',
    'D52',
    'D53',
    'D14',
    'D15',
    'D2',
    'D3',
    'D18',
    'D19',
    'D20',
    'D21'
  ];
  const AVR_UNO: BoardInfo = {
    pins: [...range('D', 2, 13), ...range('A', 0, 5)],
    fast: new Set([...range('D', 2, 13), ...range('A', 0, 5)]),
    noInput: new Set(),
    noOutput: new Set(['D13']), // (the bootloader blinks it after every reset)
    noPullup: new Set(),
    sr: { data: 'D11', clock: 'D12', latch: 'D10', oe: 'D9' },
    srDefault: 3,
    resUs: 4,
    store: 'eeprom'
  };
  const INFO: Record<Board, BoardInfo> = {
    mega: {
      pins: [...range('D', 2, 53), ...range('A', 0, 15)],
      fast: new Set(MEGA_FAST),
      noInput: new Set(),
      noOutput: new Set(['D13']),
      noPullup: new Set(),
      sr: { data: 'D44', clock: 'D45', latch: 'D46', oe: 'D47' },
      srDefault: 0,
      resUs: 4,
      store: 'eeprom'
    },
    uno: AVR_UNO,
    nano: AVR_UNO,
    esp32: {
      pins: ESP_PINS,
      fast: new Set(ESP_PINS.filter(p => !['IO2', 'IO12', 'IO15'].includes(p))),
      noInput: new Set(['IO2', 'IO12', 'IO15']), // (strapping pins: outputs only)
      noOutput: new Set(['IO34', 'IO35', 'IO36', 'IO39']), // (inputs only)
      noPullup: new Set(['IO34', 'IO35', 'IO36', 'IO39']),
      sr: { data: 'IO15', clock: 'IO2', latch: 'IO12', oe: 'IO4' },
      srDefault: 3,
      resUs: 1,
      store: 'nvs'
    }
  };
  const infoOf = (b?: unknown) => INFO[boardOf(b)];
  const SR_MAX = 4,
    Q_MAX = 32;
  const srPins = (b?: unknown) => Object.values(infoOf(b).sr);
  // a pin name as the protocol writes it: 'D2', 'A8', 'IO13', 'Q5'; ESP32 names in other spellings ('GPIO13', 'G13', 'D13') are made 'IO13'
  function normPin(p: unknown, board?: unknown): string | null {
    const s = String(p ?? '')
      .trim()
      .toUpperCase();
    let m = /^Q(\d{1,2})$/.exec(s);
    if (m) return Number(m[1]) < Q_MAX ? 'Q' + Number(m[1]) : null;
    if (boardOf(board) === 'esp32') {
      m = /^(?:GPIO|IO|G|D)(\d{1,2})$/.exec(s);
      const n = m ? 'IO' + Number(m[1]) : '';
      return ESP_PINS.includes(n) ? n : null;
    }
    m = /^([DA])(\d{1,2})$/.exec(s);
    const n = m ? m[1] + Number(m[2]) : '';
    return infoOf(board).pins.includes(n) ? n : null;
  }
  const isQ = (p: string) => /^Q\d+$/.test(p);
  const qIndex = (p: string) => (isQ(p) ? Number(p.slice(1)) : -1);
  // how the app shows a pin: 'D2', 'A8', 'GPIO 13', 'Q5 (595 #1, QF)'
  function pinLabel(p: string) {
    if (isQ(p)) {
      const n = qIndex(p);
      return `${p} (595 #${Math.floor(n / 8) + 1}, Q${'ABCDEFGH'[n % 8]})`;
    }
    return /^IO\d+$/.test(p) ? 'GPIO ' + p.slice(2) : p;
  }

  // ---- roles (the names are the protocol's) ----
  const IN_ROLES = [
    { key: 'prestage', label: 'Prestage beam' },
    { key: 'stage', label: 'Stage beam' },
    { key: 'start', label: 'Start beam' },
    { key: 'guard', label: 'Guard beam' },
    { key: 's60', label: '60 ft beam' },
    { key: 's330', label: '330 ft beam' },
    { key: 's660', label: '660 ft (1/8 mile) beam' },
    { key: 's1000', label: '1000 ft beam' },
    { key: 'trapIn', label: 'Speed trap beam' },
    { key: 'finish', label: 'Finish line beam' }
  ] as const;
  const OUT_ROLES = [
    { key: 'prestage', label: 'Prestage bulb' },
    { key: 'stage', label: 'Stage bulb' },
    { key: 'amber1', label: 'Amber 1' },
    { key: 'amber2', label: 'Amber 2' },
    { key: 'amber3', label: 'Amber 3' },
    { key: 'green', label: 'Green' },
    { key: 'red', label: 'Red' },
    { key: 'win', label: 'Win light' },
    { key: 'power', label: 'Lane power relay' },
    { key: 'launch', label: 'Launch relay' }
  ] as const;
  type InRole = (typeof IN_ROLES)[number]['key'];
  type OutRole = (typeof OUT_ROLES)[number]['key'];
  // the buttons (sketch 1.2): a contact between the pin and GND
  const BUTTONS = [
    { key: 'stop', label: 'Stop button', short: 'Stop' },
    { key: 'callL', label: 'Call button, left lane', short: 'Call left' },
    { key: 'callR', label: 'Call button, right lane', short: 'Call right' },
    { key: 'next', label: 'Next pair button', short: 'Next pair' },
    { key: 'swap', label: 'Swap lanes button', short: 'Swap lanes' }
  ] as const;
  type ButtonKey = (typeof BUTTONS)[number]['key'];
  const BTN_KEYS = BUTTONS.map(b => b.key) as ButtonKey[];
  const buttonOf = (s: unknown) => BTN_KEYS.find(k => k.toLowerCase() === String(s ?? '').toLowerCase()) || null;
  const IN_KEYS = IN_ROLES.map(r => r.key) as InRole[],
    OUT_KEYS = OUT_ROLES.map(r => r.key) as OutRole[],
    BULBS = OUT_KEYS.slice(0, 7);
  // the protocol takes role names in any case; the app keeps them as written here
  const inRole = (s: unknown) => IN_KEYS.find(k => k.toLowerCase() === String(s ?? '').toLowerCase()) || null;
  const outRole = (s: unknown) => OUT_KEYS.find(k => k.toLowerCase() === String(s ?? '').toLowerCase()) || null;
  const laneOf = (s: unknown): Lane | null => {
    const c = String(s ?? '').toUpperCase();
    return c === 'L' || c === '1' ? 'L' : c === 'R' || c === '2' ? 'R' : null;
  };
  // a set of lanes, as the protocol writes it: '0', 'L', 'R', 'LR'
  const maskText = (lanes: unknown) => {
    const a = Array.isArray(lanes) ? lanes : typeof lanes === 'string' ? lanes.toUpperCase().split('') : [];
    const t = (a.includes('L') ? 'L' : '') + (a.includes('R') ? 'R' : '');
    return t || '0';
  };
  const maskLanes = (s: string): Lane[] | null =>
    s === '0' ? [] : /^[LR]{1,2}$/i.test(s) ? LANES.filter(l => s.toUpperCase().includes(l)) : null;

  // ---- layouts: { inputs: { L: { stage: { pin, inv, lockoutMs } } }, outputs: { L: { green: { pin, inv } } }, sr } ----
  type InPin = { pin: string; inv: number; lockoutMs: number };
  type OutPin = { pin: string; inv: number };
  type Layout = {
    inputs: Record<Lane, Partial<Record<InRole, InPin>>>;
    outputs: Record<Lane, Partial<Record<OutRole, OutPin>>>;
    sr: number;
    stageUs: number; // how long a staging beam must stay changed before it counts (O stagefilter)
    buttons: Partial<Record<ButtonKey, OutPin>>; // inv 1: the contact opens when the button is pressed (NC)
  };
  const STAGE_FILTER = 2000,
    STAGE_FILTER_MAX = 20000;
  const lockoutDefault = (role: string) => (role === 'prestage' || role === 'stage' || role === 'guard' ? 0 : 300);
  // the recommended wiring (firmware/SlotForgeStage/README.md). A Mega: every beam on a fast pin, every output on its own pin. An Uno or Nano: the beams on
  // pins, the outputs on three 74HC595s (Q0-Q7 lane L's tree and win light, Q8-Q15 lane R's, Q16/Q17 lane power L/R, Q18/Q19 launch L/R). An ESP32: the
  // same chain; IO34-IO39 have no pull-up.
  const UNO_IN: Record<Lane, Partial<Record<InRole, string>>> = {
    L: { prestage: 'A0', stage: 'A1', s60: 'D2', s330: 'D4', s660: 'D6', finish: 'A2' },
    R: { prestage: 'A3', stage: 'A4', s60: 'D3', s330: 'D5', s660: 'D7', finish: 'A5' }
  };
  const REC_IN: Record<Board, Record<Lane, Partial<Record<InRole, string>>>> = {
    mega: {
      L: {
        prestage: 'A8',
        stage: 'A9',
        start: 'A10',
        guard: 'A11',
        s60: 'A12',
        s330: 'A13',
        s660: 'A14',
        s1000: 'A15',
        trapIn: 'D2',
        finish: 'D3'
      },
      R: {
        prestage: 'D50',
        stage: 'D51',
        start: 'D52',
        guard: 'D53',
        s60: 'D10',
        s330: 'D11',
        s660: 'D12',
        s1000: 'D14',
        trapIn: 'D15',
        finish: 'D18'
      }
    },
    uno: UNO_IN,
    nano: UNO_IN,
    esp32: {
      L: {
        prestage: 'IO32',
        stage: 'IO33',
        start: 'IO34',
        guard: 'IO35',
        s60: 'IO25',
        s330: 'IO26',
        s660: 'IO27',
        s1000: 'IO14',
        trapIn: 'IO13',
        finish: 'IO5'
      },
      R: {
        prestage: 'IO16',
        stage: 'IO17',
        start: 'IO39',
        s60: 'IO18',
        s330: 'IO19',
        s660: 'IO21',
        s1000: 'IO22',
        trapIn: 'IO36',
        finish: 'IO23'
      }
    }
  };
  const REC_OUT_SR: Record<Lane, Record<OutRole, string>> = {
    L: {
      prestage: 'Q0',
      stage: 'Q1',
      amber1: 'Q2',
      amber2: 'Q3',
      amber3: 'Q4',
      green: 'Q5',
      red: 'Q6',
      win: 'Q7',
      power: 'Q16',
      launch: 'Q18'
    },
    R: {
      prestage: 'Q8',
      stage: 'Q9',
      amber1: 'Q10',
      amber2: 'Q11',
      amber3: 'Q12',
      green: 'Q13',
      red: 'Q14',
      win: 'Q15',
      power: 'Q17',
      launch: 'Q19'
    }
  };
  const REC_OUT_MEGA: Record<Lane, Record<OutRole, string>> = {
    L: {
      prestage: 'D22',
      stage: 'D23',
      amber1: 'D24',
      amber2: 'D25',
      amber3: 'D26',
      green: 'D27',
      red: 'D28',
      win: 'D29',
      power: 'D30',
      launch: 'D31'
    },
    R: {
      prestage: 'D32',
      stage: 'D33',
      amber1: 'D34',
      amber2: 'D35',
      amber3: 'D36',
      green: 'D37',
      red: 'D38',
      win: 'D39',
      power: 'D40',
      launch: 'D41'
    }
  };
  // the recommended layout for the beams a strip has (default: every beam the board's layout has room for), with or without launch relays, power, win lights
  function layout(board?: unknown, fit: { beams?: string[]; launch?: boolean; power?: boolean; win?: boolean } = {}): Layout {
    const b = boardOf(board),
      out: Layout = { inputs: { L: {}, R: {} }, outputs: { L: {}, R: {} }, sr: infoOf(b).srDefault, stageUs: STAGE_FILTER, buttons: {} };
    for (const lane of LANES) {
      for (const role of IN_KEYS) {
        const pin = REC_IN[b][lane][role];
        if (pin && (!fit.beams || fit.beams.includes(role))) out.inputs[lane][role] = { pin, inv: 0, lockoutMs: lockoutDefault(role) };
      }
      for (const role of OUT_KEYS) {
        if (
          (role === 'launch' && fit.launch === false) ||
          (role === 'power' && fit.power === false) ||
          (role === 'win' && fit.win === false)
        )
          continue;
        out.outputs[lane][role] = { pin: (b === 'mega' ? REC_OUT_MEGA : REC_OUT_SR)[lane][role], inv: 0 };
      }
    }
    return out;
  }
  // the beams a board's recommended layout has room for (an Uno or Nano: six per lane)
  const beamsOf = (board?: unknown) => IN_KEYS.filter(r => REC_IN[boardOf(board)].L[r]);
  // why a pin cannot have a function of this kind ('' = it can), as the board would refuse it
  function problemOf(pin: string, input: boolean, board?: unknown, sr = infoOf(board).srDefault) {
    const i = infoOf(board);
    if (isQ(pin)) {
      if (input) return `${pin} is an output of the 74HC595 chain`;
      return qIndex(pin) < 8 * sr ? '' : `${pin} is not on the 74HC595 chain (${sr} registers)`;
    }
    if (!i.pins.includes(pin)) return `${pin} is not a pin of this board`;
    if (sr && srPins(board).includes(pin)) return `${pin} drives the 74HC595 chain`;
    if (input && i.noInput.has(pin)) return `${pin} cannot be an input`;
    if (!input && i.noOutput.has(pin)) return `${pin} cannot be an output`;
    return '';
  }
  // a stored or reported layout, cleaned: only the board's pins, valid for their kind, each pin once; a lockout 0..60000 ms; sr 0..4; the staging filter 0..20 ms
  function cleanLayout(x: unknown, board?: unknown): Layout {
    const src: any = x && typeof x === 'object' ? x : {}; // any: a stored layout, checked field by field
    const sr = Number.isInteger(src.sr) && src.sr >= 0 && src.sr <= SR_MAX ? src.sr : infoOf(board).srDefault;
    const stageUs = Number.isInteger(src.stageUs) && src.stageUs >= 0 && src.stageUs <= STAGE_FILTER_MAX ? src.stageUs : STAGE_FILTER;
    const out: Layout = { inputs: { L: {}, R: {} }, outputs: { L: {}, R: {} }, sr, stageUs, buttons: {} },
      used = new Set<string>();
    for (const kind of ['inputs', 'outputs'] as const)
      for (const lane of LANES)
        for (const role of kind === 'inputs' ? IN_KEYS : OUT_KEYS) {
          const v = src[kind] && src[kind][lane] && src[kind][lane][role];
          if (!v || typeof v !== 'object') continue;
          const pin = normPin(v.pin, board);
          if (!pin || used.has(pin) || problemOf(pin, kind === 'inputs', board, sr)) continue;
          used.add(pin);
          if (kind === 'inputs') {
            const lk = Math.floor(Number(v.lockoutMs));
            (out.inputs[lane] as Record<string, InPin>)[role] = {
              pin,
              inv: Number(v.inv) & 1,
              lockoutMs: lk >= 0 && lk <= 60000 ? lk : lockoutDefault(role)
            };
          } else (out.outputs[lane] as Record<string, OutPin>)[role] = { pin, inv: Number(v.inv) & 1 };
        }
    for (const key of BTN_KEYS) {
      const v = src.buttons && src.buttons[key],
        pin = v && typeof v === 'object' ? normPin(v.pin, board) : null;
      if (!pin || used.has(pin) || problemOf(pin, true, board, sr)) continue;
      used.add(pin);
      out.buttons[key] = { pin, inv: Number(v.inv) & 1 };
    }
    return out;
  }
  // what to look at: a beam on a slow pin, a beam without a pull-up on the chip, a lane without a finish beam, a prestage beam without a stage beam
  function check(lay: Layout, board?: unknown) {
    const warn: string[] = [],
      i = infoOf(board);
    for (const lane of LANES) {
      for (const [role, p] of Object.entries(lay.inputs[lane]) as [InRole, InPin][]) {
        if (!i.fast.has(p.pin)) warn.push(`Lane ${lane} ${role}: ${p.pin} is not a fast pin, so the beam is timed less exactly there.`);
        if (i.noPullup.has(p.pin))
          warn.push(
            `Lane ${lane} ${role}: ${pinLabel(p.pin)} has no pull-up on the chip, so use a sensor with its own pull-up or a 10k resistor to 3V3.`
          );
      }
      if (Object.keys(lay.inputs[lane]).length && !lay.inputs[lane].finish) warn.push(`Lane ${lane} has beams but no finish line beam.`);
      if (lay.inputs[lane].prestage && !lay.inputs[lane].stage) warn.push(`Lane ${lane} has a prestage beam but no stage beam.`);
    }
    for (const b of BUTTONS) {
      const p = (lay.buttons || {})[b.key];
      if (p && i.noPullup.has(p.pin)) warn.push(`${b.label}: ${pinLabel(p.pin)} has no pull-up on the chip, so add a 10k resistor to 3V3.`);
    }
    return warn;
  }

  // ---- commands ----
  const enc = (s: string) => Uint8Array.from(Array.from(s + '\n', c => c.charCodeAt(0) & 0x7f));
  const int = (v: unknown, lo: number, hi: number, dflt: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
  };
  type TreeOpts = {
    mode?: 'full' | 'pro';
    amberMs?: number;
    proDelayMs?: number;
    offsetUs?: Partial<Record<Lane, number | null>>; // null: the lane is not in this run (missing: offset 0)
    ambersStayLit?: boolean;
    leave?: 'stage' | 'prestage' | 'start'; // the beam whose leave before the green is a red light
    launch?: Lane[]; // launch relays that pull in at their lane's green
    powerAtGreen?: Lane[]; // lanes whose power comes on at their green (off until then)
  };
  const C = {
    hello: () => enc('?'),
    keepalive: () => enc('!'),
    // TREE <full|pro> <amberMs> <proDelayMs> <offL|-> <offR|-> <stay> <leave> <launch> <power>
    tree: (o: TreeOpts = {}) => {
      const off = (l: Lane) => {
        const v = o.offsetUs ? o.offsetUs[l] : 0;
        return v === null ? '-' : String(int(v ?? 0, 0, 60000000, 0));
      };
      const leave = o.leave === 'prestage' ? 'p' : o.leave === 'start' ? 't' : 's';
      return enc(
        `TREE ${o.mode === 'pro' ? 'pro' : 'full'} ${int(o.amberMs, 100, 5000, 500)} ${int(o.proDelayMs, 100, 5000, 400)} ${off('L')} ${off('R')} ${o.ambersStayLit ? 1 : 0} ${leave} ${maskText(o.launch)} ${maskText(o.powerAtGreen)}`
      );
    },
    treeAbort: () => enc('TREE ABORT'),
    treeClear: () => enc('TREE CLEAR'),
    power: (lanes: Lane[] | string, on: boolean) => enc(`P ${maskText(lanes)} ${on ? 1 : 0}`),
    launch: (lanes: Lane[] | string, on: boolean) => enc(`LAUNCH ${maskText(lanes)} ${on ? 1 : 0}`),
    win: (lanes: Lane[] | string) => enc(`W ${maskText(lanes)}`),
    bulb: (lanes: Lane[] | string, bulb: string, on: boolean) => enc(`B ${maskText(lanes)} ${outRole(bulb) || 'red'} ${on ? 1 : 0}`),
    testBulbs: (ms: number) => enc(`TEST BULBS ${int(ms, 20, 10000, 2000)}`),
    testPin: (pin: string, ms: number) => enc(`TEST PIN ${pin} ${int(ms, 20, 10000, 500)}`),
    testOutput: (lane: Lane, role: string, ms: number) => enc(`TEST ${lane} ${outRole(role) || 'red'} ${int(ms, 20, 10000, 500)}`),
    testOff: () => enc('TEST OFF'),
    finder: (on: boolean) => enc('F ' + (on ? 1 : 0)),
    input: (lane: Lane, role: string, p: InPin | null) =>
      enc(
        p
          ? `IN ${lane} ${inRole(role)} ${p.pin} ${p.inv & 1} ${int(p.lockoutMs, 0, 60000, lockoutDefault(String(role)))}`
          : `IN ${lane} ${inRole(role)} -`
      ),
    output: (lane: Lane, role: string, p: OutPin | null) =>
      enc(p ? `OUT ${lane} ${outRole(role)} ${p.pin} ${p.inv & 1}` : `OUT ${lane} ${outRole(role)} -`),
    button: (key: ButtonKey, p: OutPin | null) => enc(p ? `BTN ${key} ${p.pin} ${p.inv & 1}` : `BTN ${key} -`),
    resume: () => enc('RESUME'), // (after the stop button: the board takes orders for the power again)
    option: (key: string, value: number) => enc(`O ${key} ${Math.max(0, Math.round(value) || 0)}`),
    dump: () => enc('DUMP'),
    again: () => enc('AGAIN'),
    save: () => enc('SAVE'),
    forget: () => enc('FORGET')
  };
  // the commands that put a whole layout on the board: FORGET, the chain, one IN / OUT per function (SAVE keeps it)
  // sketch: the version on the board; one before 1.1 does not know the staging filter, one before 1.2 no buttons
  function layoutCommands(lay: Layout, board?: unknown, sketch = VERSION) {
    const l = cleanLayout(lay, board),
      out = [C.forget(), C.option('sr', l.sr)];
    if (newer(sketch, '1.1.0')) out.push(C.option('stagefilter', l.stageUs));
    for (const lane of LANES) {
      for (const [role, p] of Object.entries(l.inputs[lane])) out.push(C.input(lane, role, p as InPin));
      for (const [role, p] of Object.entries(l.outputs[lane])) out.push(C.output(lane, role, p as OutPin));
    }
    if (newer(sketch, '1.2.0')) for (const [key, p] of Object.entries(l.buttons)) out.push(C.button(key as ButtonKey, p as OutPin));
    return out;
  }

  // when the green of a lane is due after the board's tree start (TS), in us: as the board works it out from the TREE command of the same options
  // (whole milliseconds, its handicap offset included), whether that lane gets its green or a red light
  function greenDueUs(o: TreeOpts, lane: Lane): number | null {
    const v = o.offsetUs ? o.offsetUs[lane] : 0;
    if (v === null) return null;
    return int(v ?? 0, 0, 60000000, 0) + 1000 * (o.mode === 'pro' ? int(o.proDelayMs, 100, 5000, 400) : 3 * int(o.amberMs, 100, 5000, 500));
  }

  // is version a at least version b?
  function newer(a: string, b: string) {
    const x = String(a).split('.').map(Number),
      y = b.split('.').map(Number);
    for (let i = 0; i < y.length; i++) if ((x[i] || 0) !== y[i]) return (x[i] || 0) > y[i];
    return true;
  }

  // ---- the check behind a line (sketch 1.1): " *SSCC", its number and the CRC-8 of all before it; behind a command " *CC" ----
  const hex2 = (n: number) => (n & 255).toString(16).toUpperCase().padStart(2, '0');
  function crc8(s: string) {
    let c = 0;
    for (let i = 0; i < s.length; i++) {
      c ^= s.charCodeAt(i) & 255;
      for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255;
    }
    return c;
  }
  const seal = (line: string, seq: number) => {
    const s = `${line} *${hex2(seq)}`;
    return s + hex2(crc8(s));
  };
  // a line without its check: ok null when it has none (an older sketch, a boot banner), false when it was damaged on the way
  function unseal(line: string): { text: string; seq: number; ok: boolean | null } {
    const m = /^(.*) \*([0-9A-F]{2})([0-9A-F]{2})$/.exec(line);
    if (!m) return { text: line, seq: -1, ok: null };
    return { text: m[1], seq: parseInt(m[2], 16), ok: crc8(line.slice(0, -2)) === parseInt(m[3], 16) };
  }

  // ---- the parser: bytes in, lines out ----
  function lineReader() {
    let buf = '';
    return (bytes: Iterable<number> | ArrayLike<number>) => {
      const lines: string[] = [];
      for (const b of Array.from(bytes as ArrayLike<number>)) {
        if (b === 10) {
          lines.push(buf);
          buf = '';
        } else if (b >= 32 && b < 127) {
          buf += String.fromCharCode(b);
          if (buf.length > 200) buf = ''; // (noise without a newline is dropped)
        } // (a CR and other control bytes are left out)
      }
      return lines;
    };
  }
  const US = /^\d{1,16}$/; // (16 digits: below 2^53, an exact Number)
  const usOf = (s: string | undefined) => (s !== undefined && US.test(s) ? Number(s) : NaN);
  const TREE_STATES: Record<string, string> = { i: 'idle', r: 'running', d: 'done' };
  // one line -> a message, or null for anything that is not the protocol's (a boot banner, noise)
  function parseLine(line: string): any {
    // any: a message (its fields depend on its type)
    const f = String(line || '')
        .trim()
        .split(/ +/),
      t = f[0];
    switch (t) {
      case 'HELLO': {
        if (f[1] !== 'SFSTAGE') return null;
        const caps: Record<string, string> = {};
        f.slice(5).forEach(kv => {
          const m = /^([a-z]+)=(\S+)$/.exec(kv);
          if (m) caps[m[1]] = m[2];
        });
        return { type: 'hello', version: f[2] || '', proto: Number(f[3]) || 0, board: boardOf(f[4]), caps };
      }
      case 'T':
        return f.length === 2 && Number.isFinite(usOf(f[1])) ? { type: 'tick', us: usOf(f[1]) } : null;
      case 'X': {
        const lane = laneOf(f[1]),
          role = inRole(f[2]),
          u = usOf(f[4]);
        return f.length === 5 && lane && role && (f[3] === 'b' || f[3] === 'c') && Number.isFinite(u)
          ? { type: 'edge', lane, role, edge: f[3] === 'b' ? 'block' : 'clear', us: u }
          : null;
      }
      case 'BEAM': {
        const lane = laneOf(f[1]),
          role = inRole(f[2]);
        return f.length === 4 && lane && role && (f[3] === 'b' || f[3] === 'c')
          ? { type: 'beam', lane, role, blocked: f[3] === 'b' }
          : null;
      }
      case 'TS':
      case 'TA':
        return f.length === 2 && Number.isFinite(usOf(f[1])) ? { type: t === 'TS' ? 'treeStart' : 'treeAbort', us: usOf(f[1]) } : null;
      case 'G':
      case 'RL': {
        const lane = laneOf(f[1]),
          u = usOf(f[2]);
        return f.length === 3 && lane && Number.isFinite(u) ? { type: t === 'G' ? 'green' : 'redLight', lane, us: u } : null;
      }
      case 'Q': {
        const pw = maskLanes(f[1] || ''),
          ln = maskLanes(f[2] || ''),
          wn = maskLanes(f[3] || '');
        if (f.length !== 7 || !pw || !ln || !wn || !TREE_STATES[f[4]] || !/^[01]$/.test(f[5]) || !/^[01]$/.test(f[6])) return null;
        return { type: 'state', q: { power: pw, launch: ln, win: wn, tree: TREE_STATES[f[4]], safe: f[5] === '1', test: f[6] === '1' } };
      }
      case 'F':
        return f.length === 3 && /^(D|A|IO)\d{1,2}$/.test(f[1]) && (f[2] === '0' || f[2] === '1')
          ? { type: 'finder', pin: f[1], level: Number(f[2]) }
          : null;
      case 'IN': {
        const lane = laneOf(f[1]),
          role = inRole(f[2]);
        if (f.length !== 6 || !lane || !role) return null;
        return { type: 'in', lane, role, pin: f[3] === '-' ? null : f[3], inv: Number(f[4]) & 1, lockoutMs: Number(f[5]) || 0 };
      }
      case 'OUT': {
        const lane = laneOf(f[1]),
          role = outRole(f[2]);
        if (f.length !== 5 || !lane || !role) return null;
        return { type: 'out', lane, role, pin: f[3] === '-' ? null : f[3], inv: Number(f[4]) & 1 };
      }
      case 'C': {
        const button = buttonOf(f[1]);
        return f.length === 4 && button && /^[01]$/.test(f[2]) && Number.isFinite(usOf(f[3]))
          ? { type: 'button', button, on: f[2] === '1', us: usOf(f[3]) }
          : null;
      }
      case 'H':
        return f.length === 2 && /^[01]$/.test(f[1]) ? { type: 'stopped', on: f[1] === '1' } : null;
      case 'BTN': {
        const button = buttonOf(f[1]);
        return f.length === 4 && button ? { type: 'btn', button, pin: f[2] === '-' ? null : f[2], inv: Number(f[3]) & 1 } : null;
      }
      case 'O':
        return f.length === 3 && /^[a-z]+$/.test(f[1]) && /^\d+$/.test(f[2]) ? { type: 'option', key: f[1], value: Number(f[2]) } : null;
      case 'N': {
        const lane = laneOf(f[1]),
          role = inRole(f[2]);
        return f.length === 4 && lane && role && /^[01]$/.test(f[3]) ? { type: 'noise', lane, role, on: f[3] === '1' } : null;
      }
      case 'A.':
        return f.length === 1 ? { type: 'againEnd' } : null;
      case 'D.':
        return f.length === 1 ? { type: 'dumpEnd' } : null;
      case 'S':
        return f.length === 2 && (f[1] === '1' || f[1] === '0') ? { type: 'safe', on: f[1] === '1' } : null;
      case 'K':
        return f.length === 1 ? { type: 'ack' } : null;
      case 'I':
        return { type: 'info', text: f.slice(1).join(' ') };
      case 'E':
        return { type: 'message', text: f.slice(1).join(' ') };
      default:
        return null;
    }
  }

  // ---- the board clock on the PC's: the lowest (arrival - tick) of the recent ticks is the tick with the least delay on the way ----
  function createClock() {
    let recent: number[] = [],
      last = -1,
      offset: number | null = null;
    return {
      // a tick (board us) arrived at the PC time arrival (ms)
      tick(boardUs: number, arrival: number) {
        const d = arrival - boardUs / 1000;
        if (boardUs <= last) recent = []; // (its time went back: the board restarted, however short it had been on)
        last = boardUs;
        recent.push(d);
        if (recent.length > 20) recent.shift();
        offset = Math.min(...recent);
        // (a board that restarted counts from 0 again: an offset far above the others means a new clock; start the window again)
        if (d - offset > 5000) {
          recent = [d];
          offset = d;
        }
      },
      reset() {
        recent = [];
        last = -1;
        offset = null;
      },
      known: () => offset !== null,
      offset: () => offset,
      // a board time (us) on the PC clock (ms); null before the first tick
      toPc: (boardUs: number) => (offset === null || !Number.isFinite(boardUs) ? null : boardUs / 1000 + offset)
    };
  }

  // ---- the link: what the pages and the race share ----
  function createLink(o: { now?: () => number; board?: unknown } = {}) {
    const clockNow = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const L: any = {
      // any: the link: its state and its methods, added below
      connected: false,
      version: null as null | { version: string; proto: number; board: Board; caps: Record<string, string> },
      q: null as null | { power: Lane[]; launch: Lane[]; win: Lane[]; tree: string; safe: boolean; test: boolean },
      safe: false,
      stopped: false, // the stop button was pressed: no power until C.resume()
      pressed: {} as Record<string, boolean>, // the buttons that are down
      beams: { L: {}, R: {} } as Record<Lane, Record<string, boolean>>, // blocked now, as the board said (BEAM, X)
      noisy: { L: {}, R: {} } as Record<Lane, Record<string, boolean>>, // beams that keep switching (N)
      layout: null as null | Layout,
      options: {} as Record<string, number>,
      layoutRead: false,
      lastAck: 0,
      ticks: 0,
      edges: 0,
      lost: 0, // lines that were damaged or lost on the way (a sketch that numbers its lines)
      lastDataAt: 0, // (when the board last sent anything; it ticks every 250 ms: a race notices a board that went silent)
      lastLines: [] as string[]
    };
    const subs = new Set<(e: any) => void>(), // any: an event (its fields depend on its type)
      statusSubs = new Set<(on: boolean) => void>(),
      clock = createClock();
    let read = lineReader(),
      dump: any = null, // any: the configuration being dumped, cleaned at its end
      sender: ((b: Uint8Array) => void) | null = null,
      // the restart guard (an AVR board): after a reset the bootloader listens for about a second, and a byte arriving then keeps it there for seconds with
      // the sketch not running. So nothing is sent while the board is silent (it ticks every 250 ms): until it is first heard after the port opens, or from
      // QUIET_MS after its last line until it is heard again. What would have been sent waits and goes out the moment it is heard (or after GUARD_MS).
      guard = false,
      openedAt = 0,
      heardAt = 0,
      held: { b: Uint8Array; mid: boolean }[] = [], // (mid: the board had been heard on this connection before it went silent)
      seq = -1, // the number of the last good line (-1: none yet)
      dumpAsked = false, // (DUMP went out, its end is not here yet)
      dumpAt = 0, // (when it was asked for, or its last line came)
      dumpBad = false, // a line of the running dump was lost: it is asked for again
      dumpTries = 0,
      // after a gap the events wait until the board has sent its last ones again (AGAIN ... A.), so that they come out in the order they happened
      waiting: null | { since: number; tries: number; more: boolean; from: number; events: { m: any; arrival: number }[] } = null, // any: messages
      seen: string[] = [], // the last events, so that a repeated one counts once
      sentLately: { at: number; text: string }[] = [],
      lastTickUs = -1, // (kept over a reconnect: a tick that goes back is a board that restarted)
      heldTimer: ReturnType<typeof setTimeout> | null = null;
    const AGAIN_MS = 600,
      AGAIN_MAX = 4,
      EVENTS_KEPT = 16, // (the board keeps at least this many)
      QUIET_MS = 400,
      GUARD_MS = 3000,
      SWITCH_ON = /^((P|LAUNCH) \S+ 1|TREE (full|pro) .*|TEST (?!OFF).*)$/i;
    const emptyDump = () => ({ inputs: { L: {}, R: {} }, outputs: { L: {}, R: {} }, buttons: {}, options: {} as Record<string, number> });
    const emit = (e: any) =>
      // any: as above
      subs.forEach(f => {
        try {
          f(e);
        } catch (x) {
          /* a listener problem never stops the stream */
        }
      });
    const at = (u: number) => {
      const t = clock.toPc(u);
      return t === null ? clockNow() : t;
    };
    const quiet = () => {
      if (!guard || !L.connected) return false;
      const t = clockNow();
      return heardAt ? t - heardAt > QUIET_MS && t - heardAt < GUARD_MS : t - openedAt < GUARD_MS;
    };
    const transmit = (b: Uint8Array) => {
      if (sender && L.connected)
        try {
          const text = String.fromCharCode(...b).trim(),
            t = clockNow();
          if (text === 'DUMP') {
            dumpAsked = true;
            dumpAt = t;
          }
          if (!L.checked()) return sender(b);
          sentLately = sentLately.filter(x => t - x.at < 500);
          sentLately.push({ at: t, text });
          sender(enc(`${text} *${hex2(crc8(text))}`));
        } catch (x) {
          /* the page reports it */
        }
    };
    // what waited goes out. stale: the board restarted, or stayed silent for GUARD_MS: what was asked of the board as it was before (a relay on, a tree)
    // is not done now by itself; the app hears it ('notSent')
    const flushHeld = (stale = false) => {
      const out = held;
      held = [];
      for (const h of out) {
        const cmd = String.fromCharCode(...h.b).trim();
        if (stale && h.mid && SWITCH_ON.test(cmd)) emit({ type: 'notSent', text: cmd });
        else transmit(h.b);
      }
    };
    L.on = (f: (e: any) => void) => {
      // any: as above
      subs.add(f);
      return () => subs.delete(f);
    };
    L.onStatus = (f: (on: boolean) => void) => {
      statusSubs.add(f);
      return () => statusSubs.delete(f);
    };
    // the port is open, but nothing came for a while (another device, no power, a board without the sketch). It ticks every 250 ms; the start of a Mega or
    // an ESP32 after the port opens stays well below this
    L.silent = () => L.connected && clockNow() - Math.max(openedAt, heardAt) > 3000;
    L.board = () => (L.version ? L.version.board : boardOf(o.board));
    // the board checks and numbers its lines
    L.checked = () => !!L.version && L.version.caps.chk === '1';
    L.toPc = (boardUs: number) => clock.toPc(boardUs);
    L.clockKnown = () => clock.known();
    L.setConnected = (on: boolean) => {
      on = !!on;
      if (on === L.connected) return;
      L.connected = on;
      openedAt = clockNow();
      heardAt = 0;
      L.lastDataAt = 0;
      held = [];
      L.layoutRead = false;
      if (!on) L.reset();
      statusSubs.forEach(f => f(on));
    };
    L.reset = () => {
      read = lineReader();
      clock.reset();
      dump = null;
      dumpAsked = false;
      dumpBad = false;
      dumpTries = 0;
      seq = -1;
      waiting = null;
      seen = [];
      sentLately = [];
      L.noisy = { L: {}, R: {} };
      L.lost = 0;
      L.version = null;
      L.q = null;
      L.safe = false;
      L.stopped = false;
      L.pressed = {};
      L.beams = { L: {}, R: {} };
      L.lastAck = 0;
      L.ticks = 0;
    };
    L.setSender = (f: (b: Uint8Array) => void) => {
      sender = f;
    };
    L.setGuard = (on: boolean) => {
      guard = !!on;
      held = [];
    };
    // true when b must wait (the board may be in its bootloader); the same bytes waiting twice go out once, at the place of the last. Once something
    // waits, all that follows waits behind it, until a tick or a HELLO tells whether the board restarted
    L.hold = (b: Uint8Array) => {
      if (!quiet() && !held.length) return false;
      const mid = held.length ? held[0].mid : heardAt > 0;
      held = held.filter(h => !(h.b.length === b.length && h.b.every((x, i) => x === b[i])));
      held.push({ b, mid });
      if (held.length > 512) held.shift();
      if (!heldTimer && typeof setTimeout === 'function') {
        const later = () => {
          heldTimer = null;
          if (!held.length) return;
          if (!quiet() && clockNow() - (heardAt || openedAt) >= GUARD_MS) flushHeld(true);
          else {
            heldTimer = setTimeout(later, 250);
            if (heldTimer && typeof (heldTimer as any).unref === 'function') (heldTimer as any).unref(); // any: Node's timer has unref(), the page's is a number
          }
        };
        heldTimer = setTimeout(later, 250);
        if (heldTimer && typeof (heldTimer as any).unref === 'function') (heldTimer as any).unref(); // any: as above
      }
      return true;
    };
    L.send = (b: Uint8Array) => {
      if (L.hold(b)) return;
      // (a board silent for longer than a boot takes is gone or hangs: nothing is switched on into the silence)
      const cmd = String.fromCharCode(...b).trim();
      if (guard && L.connected && clockNow() - (heardAt || openedAt) >= GUARD_MS && SWITCH_ON.test(cmd))
        emit({ type: 'notSent', text: cmd });
      else transmit(b);
    };
    // lines went missing: the board is asked for its last events once more; the ones that come now wait for the answer
    const missed = (n: number) => {
      L.lost += n;
      if (dump || dumpAsked) dumpBad = true;
      if (waiting)
        waiting.more = true; // (part of the answer got lost too: asked once more at its end)
      else {
        waiting = { since: clockNow(), tries: 1, more: false, from: lastTickUs - 1000000, events: [] };
        transmit(C.again());
      }
      emit({ type: 'lost', lines: n, sure: n <= EVENTS_KEPT }); // (sure: every event among them can still come back)
    };
    const release = () => {
      const w = waiting;
      if (w && w.more && w.tries < AGAIN_MAX) {
        w.more = false;
        w.tries++;
        w.since = clockNow();
        return transmit(C.again());
      }
      waiting = null;
      if (w) w.events.sort((a, b) => a.m.us - b.m.us).forEach(x => take(x.m, x.arrival));
    };
    // a dump that lost a line would be a wrong layout: it is thrown away and asked for again
    const dumpAgain = () => {
      dump = null;
      dumpBad = false;
      if (dumpTries++ < 3) transmit(C.dump());
      else {
        dumpAsked = false;
        emit({ type: 'message', text: 'the pins did not come over in one piece: check the USB cable' });
      }
    };
    // commands that are safe to give twice, after the board said one came in damaged: the last of each kind, in their order. A tree, a launch or a test
    // is never given again by itself
    const sendAgain = () => {
      const last = new Map<string, string>();
      for (const x of sentLately) {
        const f = x.text.split(' '),
          key = f.slice(0, f[0] === 'IN' || f[0] === 'OUT' || f[0] === 'B' ? 3 : 2).join(' ');
        if (/^(TREE (full|pro)|LAUNCH|TEST|AGAIN)/i.test(x.text)) continue;
        last.delete(key);
        last.set(key, x.text);
      }
      sentLately = [];
      last.forEach(x => transmit(enc(x)));
      sentLately = []; // (once: not again and again over a line that keeps failing)
    };
    const EVENTS = ['edge', 'treeStart', 'treeAbort', 'green', 'redLight', 'button'];
    L.feed = (bytes: Iterable<number> | ArrayLike<number>) => {
      const arrival = clockNow();
      heardAt = arrival;
      L.lastDataAt = arrival;
      read(bytes).forEach(raw => {
        const u = unseal(raw),
          line = u.ok ? u.text : raw;
        L.lastLines.push(u.ok === false ? raw + '   (damaged)' : line);
        if (L.lastLines.length > 200) L.lastLines.shift();
        // a damaged line: nothing in it is believed. What was lost shows from the number of the next good line
        if (u.ok === false || (u.ok === null && seq >= 0)) return;
        const m = parseLine(line);
        if (u.ok) {
          const back = !!m && ((m.type === 'tick' && m.us <= lastTickUs) || (m.type === 'hello' && u.seq === 0)); // (a restart counts from 0 again)
          const gap = seq < 0 || back ? 0 : (u.seq - seq - 1) & 255;
          seq = u.seq;
          if (back) {
            seen = [];
            waiting = null;
          }
          if (gap) missed(gap);
        }
        if (!m) return;
        if (EVENTS.includes(m.type)) {
          if (u.ok) {
            // (a repeated one from before the gap: known, or from before the app listened)
            if (seen.includes(line) || (waiting && m.us < waiting.from)) return;
            seen.push(line);
            if (seen.length > 64) seen.shift();
          }
          if (waiting) {
            waiting.events.push({ m, arrival });
            return;
          }
        }
        if (m.type === 'againEnd') return release();
        if (waiting && arrival - waiting.since > AGAIN_MS) release(); // (no answer came: go on with what there is)
        take(m, arrival);
      });
    };
    // any: a message of parseLine
    const take = (m: any, arrival: number) => {
      switch (m.type) {
        case 'tick':
          L.ticks++;
          if (dumpAsked && dumpBad && arrival - dumpAt > AGAIN_MS) dumpAgain(); // (its end was lost)
          clock.tick(m.us, arrival);
          {
            const back = m.us <= lastTickUs;
            lastTickUs = m.us;
            if (back) emit({ type: 'restart' });
            if (held.length) flushHeld(back);
          }
          return;
        case 'hello':
          L.version = { version: m.version, proto: m.proto, board: m.board, caps: m.caps };
          clock.reset(); // (the board may have started again: a new clock)
          L.beams = { L: {}, R: {} };
          L.noisy = { L: {}, R: {} };
          L.stopped = false; // (H follows when it has a stop button)
          L.pressed = {};
          emit(m);
          // (a HELLO that ends a silence is a restart; when it is the first of the connection, what waited was asked after the port opened: it goes)
          if (held.length) flushHeld(true);
          return;
        case 'edge':
          L.edges++;
          L.beams[m.lane as Lane][m.role] = m.edge === 'block';
          emit({ type: 'edge', lane: m.lane, role: m.role, edge: m.edge, boardUs: m.us, at: at(m.us) });
          return;
        case 'beam':
          L.beams[m.lane as Lane][m.role] = m.blocked;
          emit(m);
          return;
        case 'treeStart':
        case 'treeAbort':
          emit({ type: m.type, boardUs: m.us, at: at(m.us) });
          return;
        case 'green':
        case 'redLight':
          emit({ type: m.type, lane: m.lane, boardUs: m.us, at: at(m.us) });
          return;
        case 'noise':
          L.noisy[m.lane as Lane][m.role] = m.on;
          emit(m);
          return;
        case 'state':
          L.q = m.q;
          L.safe = m.q.safe;
          emit(m);
          return;
        case 'button':
          L.pressed[m.button] = m.on;
          emit({ type: 'button', button: m.button, on: m.on, boardUs: m.us, at: at(m.us) });
          return;
        case 'stopped': {
          const was = L.stopped;
          L.stopped = m.on;
          if (was !== m.on) emit(m);
          return;
        }
        case 'btn':
          dumpAt = arrival;
          if (!dump) dump = emptyDump();
          if (m.pin) dump.buttons[m.button] = { pin: m.pin, inv: m.inv };
          return;
        case 'in':
        case 'out':
          dumpAt = arrival;
          if (!dump) dump = emptyDump();
          if (m.pin)
            dump[m.type === 'in' ? 'inputs' : 'outputs'][m.lane][m.role] =
              m.type === 'in' ? { pin: m.pin, inv: m.inv, lockoutMs: m.lockoutMs } : { pin: m.pin, inv: m.inv };
          return;
        case 'option':
          dumpAt = arrival;
          if (!dump) dump = emptyDump();
          dump.options[m.key] = m.value;
          return;
        case 'dumpEnd': {
          if (dumpBad) return dumpAgain();
          const d = dump || emptyDump();
          dump = null;
          dumpAsked = false;
          dumpTries = 0;
          L.layoutRead = true;
          L.layout = cleanLayout({ ...d, sr: d.options.sr, stageUs: d.options.stagefilter }, L.board());
          L.options = d.options;
          emit({ type: 'layout', layout: L.layout, options: L.options });
          return;
        }
        case 'safe':
          L.safe = m.on;
          emit(m);
          return;
        case 'ack':
          L.lastAck = arrival;
          emit(m);
          return;
        default:
          if (m.type === 'message' && /^damaged command/.test(m.text)) sendAgain();
          emit(m); // finder, info, message
      }
    };
    return L;
  }

  const api = {
    VERSION,
    PROTO,
    BAUD,
    KEEPALIVE_MS,
    TICK_MS,
    SAFE_MS,
    LANES,
    BOARDS,
    BOARD_NAMES,
    SR_MAX,
    Q_MAX,
    boardOf,
    infoOf,
    srPins,
    normPin,
    isQ,
    qIndex,
    pinLabel,
    BUTTONS,
    BTN_KEYS,
    IN_ROLES,
    OUT_ROLES,
    IN_KEYS,
    OUT_KEYS,
    BULBS,
    inRole,
    outRole,
    laneOf,
    maskText,
    maskLanes,
    lockoutDefault,
    layout,
    beamsOf,
    cleanLayout,
    problemOf,
    check,
    C,
    layoutCommands,
    greenDueUs,
    lineReader,
    parseLine,
    crc8,
    seal,
    unseal,
    newer,
    STAGE_FILTER,
    createClock,
    createLink
  };
  root.StageLink = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageLink: typeof StageLinkLib;
