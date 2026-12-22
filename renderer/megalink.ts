// SlotForge Mega, Nano and Uno (2026-12, docs/slotforge-mega/PROTOCOL.md): an Arduino Mega 2560, Nano V3 or Uno R3 wired as in the Slotcar Timing Setup
// Guide, with its own sketch (firmware/SlotForge: one sketch, the board picks its pins). This module is the Timing side of the line protocol, pure so it can be
// tested: the boards' pins, the roles, the guide's pin layouts (lanes + the parts that are fitted; the Uno and Nano have the guide's layouts A and B), the line
// parser, the link (events with the PC clock, the state the board reports) and the command builders. Most functions take the board ('mega' by default).
//
// Link events (link.on(f)):
//   { type: 'hit', lane, sector, at }      a car broke a beam: lane 0-based, sector 0 = finish line, 1/2 = the end of sector 1/2; at = PC clock (ms)
//   { type: 'held', lane, on, at }         (1.2.0) a car stands on the lane's finish-line beam (on: since at, when it broke), or has gone (off: at, when it was clear;
//                                          said once it stayed clear HOLD_QUIET_MS, so a beam that flickers as a car is put back is one stay)
//   { type: 'call', lane, at }              a call: lane null = the central call, else the lane (0-based) whose call button was pressed
//   { type: 'callReleased', at }            the central call was pulled out
//   { type: 'yellow', on, at }              the yellow button was pushed in / released
//   { type: 'state', q }                    the outputs changed (q: { power, full, lights, cause })
//   { type: 'finder', pin, level }          finder mode: an input pin changed
//   { type: 'hello', version, proto, board } the board started or answered '?' (board: 'mega', 'uno' or 'nano'; a sketch before 1.1.0 says none: a Mega)
//   { type: 'layout', pins, options }       the end of a dump: the saved layout
//   { type: 'safe', on }                    the Mega's safe state (no keep-alive)
//   { type: 'message', text }               E <text>
//   { type: 'ack' }                         the answer to a keep-alive
const SlotMegaLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const VERSION = '1.2.0',
    PROTO = 1,
    BAUD = 115200,
    KEEPALIVE_MS = 1000,
    MAX_LANES = 16,
    // (1.2.0) a beam that was clear this long after a car stood on it: the car has gone (a car put back breaks it again within that, and the board says so
    // once it has stayed broken its 250 ms)
    HOLD_QUIET_MS = 600;
  // a sketch version a.b.c at least as new as b
  const newerOrSame = (a: unknown, b: string) => {
    const pa = String(a || '').split('.').map(Number),
      pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      const x = Number.isFinite(pa[i]) ? pa[i] : 0;
      if (x !== pb[i]) return x > pb[i];
    }
    return true;
  };

  // ---- the board: D0-D53 and A0-A15 (A0 is digital pin 54). Fast pins time a beam from an interrupt (0.001 s) ----
  const FAST = new Set([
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
  ]);
  const PINS = [...Array.from({ length: 54 }, (_, i) => 'D' + i), ...Array.from({ length: 16 }, (_, i) => 'A' + i)];
  const SERIAL = new Set(['D0', 'D1']);
  // D13: the Mega's bootloader blinks it for about a second after every reset and port open, so it takes no relay or light (1.0.1 refuses it)
  const NO_OUTPUT = new Set(['D13']);
  const isPin = (p: unknown) => typeof p === 'string' && PINS.includes(p);
  // (1.1.0) the boards. An Uno R3 and a Nano V3 (the ATmega328P): D0-D13 and A0-A5 (the Nano's A6/A7 read analog only), every pin a fast pin, 8 lanes at most
  type Board = 'mega' | 'uno' | 'nano';
  const UNO_PINS = [...Array.from({ length: 14 }, (_, i) => 'D' + i), ...Array.from({ length: 6 }, (_, i) => 'A' + i)];
  const UNO_FAST = new Set(UNO_PINS.filter(p => !SERIAL.has(p)));
  const boardOf = (b: unknown): Board => (b === 'uno' || b === 'nano' ? b : 'mega');
  const BOARD_NAMES: Record<Board, string> = { mega: 'Arduino Mega 2560', uno: 'Arduino Uno R3', nano: 'Arduino Nano V3' };
  const SHORT_NAMES: Record<Board, string> = { mega: 'Mega', uno: 'Uno', nano: 'Nano' };
  const pinsOf = (b?: unknown) => (boardOf(b) === 'mega' ? PINS : UNO_PINS);
  const fastOf = (b?: unknown) => (boardOf(b) === 'mega' ? FAST : UNO_FAST);
  const maxLanesOf = (b?: unknown) => (boardOf(b) === 'mega' ? MAX_LANES : 8);
  const isPinOf = (p: unknown, b?: unknown) => typeof p === 'string' && pinsOf(b).includes(p);

  // ---- roles (the codes are the protocol's) ----
  type RoleKey = 'none' | 'finish' | 'sector1' | 'sector2' | 'central' | 'yellow' | 'lanecall' | 'power' | 'full' | 'greens' | 'yellows' | 'red' | 'flagred' | 'flagyellow';
  const ROLES: { key: RoleKey; code: number; label: string; kind: 'input' | 'output' | 'none'; arg: 'lane' | 'red' | '' }[] = [
    { key: 'none', code: 0, label: 'Not used', kind: 'none', arg: '' },
    { key: 'finish', code: 1, label: 'Finish line', kind: 'input', arg: 'lane' },
    { key: 'sector1', code: 2, label: 'End of sector 1', kind: 'input', arg: 'lane' },
    { key: 'sector2', code: 3, label: 'End of sector 2', kind: 'input', arg: 'lane' },
    { key: 'central', code: 4, label: 'Central call', kind: 'input', arg: '' },
    { key: 'yellow', code: 5, label: 'Yellow flag button', kind: 'input', arg: '' },
    { key: 'lanecall', code: 6, label: 'Lane call', kind: 'input', arg: 'lane' },
    { key: 'power', code: 10, label: 'Relay A · track power', kind: 'output', arg: '' },
    { key: 'full', code: 11, label: 'Relay B · full voltage', kind: 'output', arg: '' },
    { key: 'greens', code: 20, label: 'Start light · greens', kind: 'output', arg: '' },
    { key: 'yellows', code: 21, label: 'Start light · yellows', kind: 'output', arg: '' },
    { key: 'red', code: 22, label: 'Start light · red', kind: 'output', arg: 'red' },
    { key: 'flagred', code: 23, label: 'Flag lights · red', kind: 'output', arg: '' },
    { key: 'flagyellow', code: 24, label: 'Flag lights · yellow', kind: 'output', arg: '' }
  ];
  const roleOf = (key: string) => ROLES.find(r => r.key === key) || ROLES[0];
  const roleByCode = (code: number) => ROLES.find(r => r.code === code) || ROLES[0];
  // a pin's role as the page shows it: 'Lane 2 · finish line', 'Start light · red 3'
  function roleLabel(p: { role: string; arg?: number } | null | undefined) {
    if (!p || p.role === 'none') return 'Not used';
    const r = roleOf(p.role);
    if (r.arg === 'lane') return `Lane ${p.arg} · ${r.label.toLowerCase()}`;
    if (r.arg === 'red') return `${r.label} ${p.arg}`;
    return r.label;
  }

  // ---- the guide's layouts (v1.30, unchanged in v1.39): the number of lanes and the parts that are fitted decide every pin ----
  // parts: { sectors, laneCalls, central, yellow, startLight, flags }
  type Parts = { sectors?: boolean; laneCalls?: boolean; central?: boolean; yellow?: boolean; startLight?: boolean; flags?: boolean };
  type PinRole = { role: string; arg: number; flags: number }; // (role: a RoleKey; a string here, so a layout the page edits can be passed as it is)
  const SECTOR1_8 = ['D50', 'D51', 'D52', 'D53', 'D10', 'D11', 'D12', 'D13'],
    SECTOR2_8 = ['D2', 'D3', 'D18', 'D19', 'D20', 'D21', 'D14', 'D15'],
    FINISH_9_16 = ['D50', 'D51', 'D52', 'D53', 'D10', 'D11', 'D12', 'D13'];
  // which variant of the guide a choice is: 'standard' (parts 1 and 2), 'sectors' (the eight-lane sector page: everything off the fast pins), 'expert' (9-16 lanes)
  function variantOf(lanes: number, parts: Parts) {
    if (lanes > 8) return 'expert';
    if (parts.sectors && lanes > 2) return 'sectors';
    return 'standard';
  }
  // what cannot be built: sectors need fast pins, which 9-16 lanes have none of; (1.1.0) on an Uno or Nano the guide's layouts A and B and their 18 pins
  function problemsOf(lanes: number, parts: Parts, board?: unknown) {
    const out: string[] = [];
    if (boardOf(board) !== 'mega') {
      const n = SHORT_NAMES[boardOf(board)];
      if (!(lanes >= 1 && lanes <= 8)) out.push(`Choose 1 to 8 lanes: an ${n === 'Uno' ? 'Uno' : n} has 18 pins.`);
      else if (lanes <= 2) {
        if (parts.sectors && parts.startLight) out.push(`On an ${n === 'Uno' ? 'Uno' : n} the sector sensors (D4-D7) and the start light bridge (D4-D10) share pins: choose one. The guide's steps 6B and 8B need a Mega.`);
      } else {
        const missing = [parts.sectors && 'sectors', parts.laneCalls && 'lane calls', parts.startLight && 'the start light bridge'].filter(Boolean);
        if (missing.length) out.push(`With more than 2 lanes (the guide's layout B) an ${n === 'Uno' ? 'Uno' : n} has no pins for ${missing.join(', ')}: use a Mega.`);
      }
      return out;
    }
    if (!(lanes >= 1 && lanes <= MAX_LANES)) out.push('Choose 1 to 16 lanes.');
    if (parts.sectors && lanes > 8) out.push('Sector timing works up to 8 lanes: every fast pin of the Mega is in use then.');
    return out;
  }
  // (1.1.0) an Uno or Nano, as the guide's chapter "The Arduino Uno R3 or Nano V3 instead of the Mega" wires it. Layout A (1-2 lanes): lanes A0, A1; sectors
  // D4, D5 (lane 1) and D6, D7 (lane 2); lane calls A2, A3; central call D2, yellow D3; Relay A A4, Relay B A5; start light bridge D4-D10; flags D11, D12.
  // Layout B (3-8 lanes): lanes A0-A5, D8, D9; central call D2, yellow D3; Relay A D6, Relay B D7; flags D11, D12 (no sectors, lane calls or start light).
  function unoLayout(lanesIn: number, parts: Parts): Record<string, PinRole> {
    const lanes = Math.max(1, Math.min(8, Math.floor(Number(lanesIn)) || 2)),
      a = lanes <= 2,
      out: Record<string, PinRole> = {},
      set = (pin: string, role: RoleKey, arg = 0) => {
        out[pin] = { role, arg, flags: 0 };
      };
    const FIN = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'D8', 'D9'];
    for (let n = 1; n <= lanes; n++) {
      set(FIN[n - 1], 'finish', n);
      if (a && parts.laneCalls) set('A' + (1 + n), 'lanecall', n);
      if (a && parts.sectors && !parts.startLight) {
        set('D' + (2 + n * 2), 'sector1', n);
        set('D' + (3 + n * 2), 'sector2', n);
      }
    }
    if (parts.central) set('D2', 'central');
    if (parts.yellow) set('D3', 'yellow');
    if (parts.central || (a && parts.laneCalls)) set(a ? 'A4' : 'D6', 'power');
    if (parts.yellow) set(a ? 'A5' : 'D7', 'full');
    if (a && parts.startLight) {
      set('D4', 'greens');
      set('D5', 'yellows');
      for (let r = 1; r <= 5; r++) set('D' + (5 + r), 'red', r);
    }
    if (parts.flags) {
      set('D11', 'flagred');
      set('D12', 'flagyellow');
    }
    return out;
  }
  function layout(lanesIn: number, parts: Parts = {}, board?: unknown): Record<string, PinRole> {
    if (boardOf(board) !== 'mega') return unoLayout(lanesIn, parts);
    const lanes = Math.max(1, Math.min(MAX_LANES, Math.floor(Number(lanesIn)) || 2)),
      v = variantOf(lanes, parts),
      out: Record<string, PinRole> = {},
      set = (pin: string, role: RoleKey, arg = 0) => {
        out[pin] = { role, arg, flags: 0 };
      };
    for (let n = 1; n <= lanes; n++) {
      set(n <= 8 ? 'A' + (7 + n) : FINISH_9_16[n - 9], 'finish', n);
      if (parts.laneCalls) set(n <= 8 ? 'D' + (39 + n) : 'A' + (n - 9), 'lanecall', n);
      if (parts.sectors && lanes <= 8) {
        if (v === 'standard') {
          // (two lanes: A10, A11 for lane 1 and A12, A13 for lane 2; one lane: A10, A11)
          set('A' + (10 + (n - 1) * 2), 'sector1', n);
          set('A' + (11 + (n - 1) * 2), 'sector2', n);
        } else {
          set(SECTOR1_8[n - 1], 'sector1', n);
          set(SECTOR2_8[n - 1], 'sector2', n);
        }
      }
    }
    const moved = v !== 'standard'; // (the sector page and the expert setup put the buttons and the lights elsewhere)
    if (parts.central) set(v === 'sectors' ? 'D35' : 'D2', 'central');
    if (parts.yellow) set(v === 'sectors' ? 'D36' : 'D3', 'yellow');
    if (parts.central || parts.laneCalls) set('D24', 'power');
    if (parts.yellow) set('D25', 'full');
    if (parts.startLight) {
      const b = moved ? 26 : 4;
      set('D' + b, 'greens');
      set('D' + (b + 1), 'yellows');
      for (let r = 1; r <= 5; r++) set('D' + (b + 1 + r), 'red', r);
    }
    if (parts.flags) {
      set(moved ? 'D33' : 'D11', 'flagred');
      set(moved ? 'D34' : 'D12', 'flagyellow');
    }
    return out;
  }
  // the name of a choice, the parts in a fixed order: "2-Lane Laptiming, Sectors, Lane Calls, Central Call, Yellow Call, Startlights, Flags"
  function layoutName(lanes: number, parts: Parts = {}) {
    const bits = [`${lanes}-Lane Laptiming`];
    if (parts.sectors) bits.push('Sectors');
    if (parts.laneCalls) bits.push('Lane Calls');
    if (parts.central) bits.push('Central Call');
    if (parts.yellow) bits.push('Yellow Call');
    if (parts.startLight) bits.push('Startlights');
    if (parts.flags) bits.push('Flags');
    return bits.join(', ');
  }
  // the guide's step for a choice, when it draws one (else '')
  function guideStep(lanes: number, parts: Parts = {}, board?: unknown) {
    const p = (k: keyof Parts) => !!parts[k],
      key = ['sectors', 'laneCalls', 'central', 'yellow', 'startLight', 'flags'].map(k => (p(k as keyof Parts) ? 1 : 0)).join('');
    if (boardOf(board) !== 'mega') {
      // (1.1.0) the Uno and Nano chapter: layout A on two lanes (steps 1-4, 6, 8 and 2B, 3B), layout B on eight lanes (three drawings)
      if (lanes === 2) {
        const a: Record<string, string> = { '000000': 'A, step 1', '001000': 'A, step 2', '101000': 'A, step 2B', '001100': 'A, step 3', '101100': 'A, step 3B', '011100': 'A, step 4', '011110': 'A, step 6', '011111': 'A, step 8' };
        return a[key] || '';
      }
      if (lanes === 8) return ({ '000000': 'B, timing only', '001100': 'B, race control', '001101': 'B, flag lights' } as Record<string, string>)[key] || '';
      return '';
    }
    if (lanes === 2) {
      const two: Record<string, string> = {
        '000000': '1',
        '001000': '2',
        '101000': '2B',
        '001100': '3',
        '101100': '3B',
        '011100': '4',
        '011110': '6',
        '111110': '6B',
        '011111': '8',
        '111111': '8B'
      };
      return two[key] || '';
    }
    if ([3, 4, 6, 8].includes(lanes)) {
      if (key === '011100') return `4 on ${lanes} lanes`;
      if (key === '011111') return `8 on ${lanes} lanes`;
      if (lanes === 8 && key === '111111') return 'Sector timing, eight lanes';
    }
    if (lanes === 16 && key === '011111') return '10 and 11 (expert)';
    return '';
  }
  // a saved or reported layout, cleaned: only the board's pins and known roles; a lane is 1..16 (1..8 on an Uno or Nano), a red 1..5
  function cleanLayout(x: unknown, board?: unknown): Record<string, PinRole> {
    const out: Record<string, PinRole> = {};
    if (!x || typeof x !== 'object') return out;
    Object.entries(x as Record<string, any>).forEach(([pin, v]) => {
      // any: a stored entry, checked field by field
      if (!isPinOf(pin, board) || SERIAL.has(pin) || !v || typeof v !== 'object') return;
      const r = roleOf(String(v.role));
      if (r.key === 'none' || (r.kind === 'output' && NO_OUTPUT.has(pin))) return;
      const max = r.arg === 'lane' ? maxLanesOf(board) : r.arg === 'red' ? 5 : 0,
        arg = max ? Math.floor(Number(v.arg)) : 0;
      if (max && !(arg >= 1 && arg <= max)) return;
      out[pin] = { role: r.key, arg, flags: Number(v.flags) & 1 };
    });
    return out;
  }
  // what is wrong with a layout: the same lane twice on one role, a sensor on a slow pin, a lane without a finish sensor
  function check(lay: Record<string, PinRole>, board?: unknown) {
    const warn: string[] = [],
      seen = new Map<string, string>();
    Object.entries(lay).forEach(([pin, p]) => {
      const r = roleOf(p.role);
      if (['finish', 'sector1', 'sector2', 'lanecall'].includes(p.role)) {
        const k = p.role + ':' + p.arg;
        if (seen.has(k)) warn.push(`${roleLabel(p)} is on ${seen.get(k)} and ${pin}.`);
        else seen.set(k, pin);
      }
      if (r.kind === 'input' && ['finish', 'sector1', 'sector2'].includes(p.role) && !fastOf(board).has(pin))
        warn.push(`${pin} is not a fast pin: ${roleLabel(p).toLowerCase()} is timed less exactly there.`);
    });
    const finish = new Set(Object.values(lay).filter(p => p.role === 'finish').map(p => p.arg));
    Object.values(lay)
      .filter(p => (p.role === 'sector1' || p.role === 'sector2') && !finish.has(p.arg))
      .forEach(p => warn.push(`Lane ${p.arg} has a sector sensor but no finish-line sensor.`));
    return [...new Set(warn)];
  }
  const lanesOf = (lay: Record<string, PinRole>) => Object.values(lay).reduce((n, p) => (p.role === 'finish' ? Math.max(n, p.arg) : n), 0);

  // ---- commands ----
  const enc = (s: string) => Uint8Array.from(Array.from(s + '\n', c => c.charCodeAt(0) & 0x7f));
  const C = {
    hello: () => enc('?'),
    keepalive: () => enc('!'),
    power: (on: boolean) => enc('M ' + (on ? 1 : 0)),
    full: (on: boolean) => enc('V ' + (on ? 1 : 0)),
    lights: (s: string) => enc('L ' + (/^[0-5GYSRA]$/.test(s) ? s : '0')), // ('R', 1.2.0: the red flag, as S with the red flag lights flashing when so set)
    resume: () => enc('R'),
    finder: (on: boolean) => enc('F ' + (on ? 1 : 0)),
    test: (pin: string, ms: number) => enc(`t ${pin} ${Math.max(20, Math.min(3000, Math.round(ms) || 500))}`),
    pin: (pin: string, p: PinRole | null) => {
      const r = roleOf(p ? p.role : 'none');
      return enc(`P ${pin} ${r.code} ${p && r.key !== 'none' ? p.arg || 0 : 0} ${p ? p.flags & 1 : 0}`);
    },
    clear: () => enc('Z'),
    save: () => enc('W'),
    dump: () => enc('D'),
    option: (key: string, value: number) => enc(`O ${key} ${Math.max(0, Math.round(value) || 0)}`)
  };
  // the commands that set a whole layout on the Mega: Z, one P per pin with a role (W saves it)
  const layoutCommands = (lay: Record<string, PinRole>, board?: unknown) => [C.clear(), ...Object.entries(cleanLayout(lay, board)).map(([pin, p]) => C.pin(pin, p))];

  // ---- the parser: bytes in, lines out ----
  function lineReader() {
    let buf = '';
    return (bytes: Iterable<number> | ArrayLike<number>) => {
      const lines: string[] = [];
      for (const b of Array.from(bytes as ArrayLike<number>)) {
        if (b === 10) {
          lines.push(buf.replace(/\r$/, ''));
          buf = '';
        } else if (b >= 32 && b < 127) {
          buf += String.fromCharCode(b);
          if (buf.length > 200) buf = ''; // (noise without a newline is dropped)
        } // (a CR and other control bytes are left out)
      }
      return lines;
    };
  }
  const MS = /^\d{1,10}(\.\d{1,3})?$/;
  // one line -> a message, or null for anything that is not the protocol's
  function parseLine(line: string) {
    const f = String(line || '')
        .trim()
        .split(/ +/),
      t = f[0];
    const ms = (s: string | undefined) => (s !== undefined && MS.test(s) ? Number(s) : NaN);
    const int = (s: string | undefined) => (s !== undefined && /^\d+$/.test(s) ? Number(s) : NaN);
    switch (t) {
      case 'HELLO':
        return f[1] === 'SFMEGA' ? { type: 'hello', version: f[2] || '', proto: int(f[3]), board: boardOf(f[4]) } : null;
      case 'T':
        return Number.isFinite(ms(f[1])) ? { type: 'tick', ms: ms(f[1]) } : null;
      case 'X': {
        const lane = int(f[1]),
          s = int(f[2]),
          m = ms(f[3]);
        return lane >= 1 && lane <= MAX_LANES && s >= 0 && s <= 2 && Number.isFinite(m) ? { type: 'hit', lane: lane - 1, sector: s, ms: m } : null;
      }
      case 'B': {
        // (1.2.0) B <lane> <1|0> <ms>: the finish-line beam of the lane held (a car stands on it) or clear again
        const lane = int(f[1]),
          m = ms(f[3]);
        return lane >= 1 && lane <= MAX_LANES && (f[2] === '1' || f[2] === '0') && Number.isFinite(m) ? { type: 'held', lane: lane - 1, on: f[2] === '1', ms: m } : null;
      }
      case 'C': {
        const n = int(f[1]),
          m = ms(f[2]);
        return n >= 0 && n <= MAX_LANES && Number.isFinite(m) ? { type: 'call', lane: n === 0 ? null : n - 1, ms: m } : null;
      }
      case 'c':
        return { type: 'callReleased', ms: ms(f[2]) };
      case 'Y':
        return f[1] === '1' || f[1] === '0' ? { type: 'yellow', on: f[1] === '1', ms: ms(f[2]) } : null;
      case 'Q': {
        if (f.length < 5) return null;
        const red = /^[0-5GYSA]$/.test(f[3]) ? f[3] : '0';
        return { type: 'state', q: { power: f[1] === '1', full: f[2] === '1', lights: red, cause: /^[-clyst]$/.test(f[4]) ? f[4] : '-' } };
      }
      case 'F':
        return isPin(f[1]) && (f[2] === '0' || f[2] === '1') ? { type: 'finder', pin: f[1], level: Number(f[2]) } : null;
      case 'P': {
        if (!isPin(f[1])) return null;
        const r = roleByCode(int(f[2]));
        return { type: 'pin', pin: f[1], role: r.key, arg: int(f[3]) || 0, flags: (int(f[4]) || 0) & 1 };
      }
      case 'O':
        return f[1] && Number.isFinite(int(f[2])) ? { type: 'option', key: f[1], value: int(f[2]) } : null;
      case 'D.':
        return { type: 'dumpEnd' };
      case 'S':
        return f[1] === '1' || f[1] === '0' ? { type: 'safe', on: f[1] === '1' } : null;
      case 'K':
        return { type: 'ack' };
      case 'E':
        return { type: 'message', text: f.slice(1).join(' ') };
      default:
        return null;
    }
  }

  // ---- the link: what the page and the race share ----
  function createLink(o: { now?: () => number } = {}) {
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const L: any = {
      // any: the link: its state and its methods, added below
      connected: false,
      version: null as null | { version: string; proto: number; board?: string },
      q: null as null | { power: boolean; full: boolean; lights: string; cause: string },
      safe: false,
      layout: {} as Record<string, PinRole>,
      options: {} as Record<string, number>,
      layoutRead: false, // (the board said its whole saved layout since it was connected)
      lastAck: 0,
      ticks: 0,
      hits: 0,
      lastDataAt: 0, // (when the board last sent anything; it ticks every 250 ms: a race notices a board that went silent)
      lastLines: [] as string[]
    };
    const subs = new Set<(e: any) => void>(), // any: an event (its fields depend on its type)
      statusSubs = new Set<(on: boolean) => void>();
    let read = lineReader(),
      recent: number[] = [],
      offset: number | null = null,
      dump: Record<string, PinRole> = {},
      dumpOpts: Record<string, number> = {},
      sender: ((b: Uint8Array) => void) | null = null,
      // the restart guard (a real Mega only): after a reset the Mega's bootloader listens for about a second, and a byte arriving then keeps it there for
      // seconds, with the sketch not running. So nothing is sent while the Mega is silent (it ticks every 250 ms): until it is first heard after the port
      // opens, or from QUIET_MS after its last line until it is heard again. What would have been sent waits and goes out the moment it is heard (or after
      // GUARD_MS of silence: then it is not starting, and holding on would only stop the keep-alive).
      guard = false,
      openedAt = 0,
      heardAt = 0,
      held: Uint8Array[] = [],
      heldTimer: ReturnType<typeof setTimeout> | null = null;
    const QUIET_MS = 400,
      GUARD_MS = 3000;
    // (1.2.0) a car standing on a finish-line beam: the lanes' state as the board says it (B), for the pit stops and the Service Stop
    let standing: boolean[] = [],
      leaving: (ReturnType<typeof setTimeout> | null)[] = [],
      unsure: boolean[] = [], // (lanes that had a car standing when the link closed: asked again when the board says HELLO)
      asking: boolean[] = [], // (lanes asked again after a HELLO: the board's report says again that the car stands, for the Service Stop too)
      onAt: number[] = []; // (when the board last said a car stands on a lane's beam: the answer to '?' comes just before its HELLO)
    const sensorSubs = new Set<(s: { lane: number; on: boolean; at: number }) => void>();
    const standingChange = (lane: number, on: boolean, at: number) => {
      standing[lane] = on;
      sensorSubs.forEach(f => {
        try {
          f({ lane, on, at });
        } catch (x) {
          /* a listener problem never stops the stream */
        }
      });
      emit({ type: 'held', lane, on, at });
    };
    // the beam is clear (at): the car has gone once it stays so HOLD_QUIET_MS
    const clearLater = (lane: number, at: number) => {
      if (leaving[lane]) clearTimeout(leaving[lane]!);
      leaving[lane] = null;
      if (!(L.holdQuietMs > 0) || typeof setTimeout !== 'function') {
        asking[lane] = false;
        return standingChange(lane, false, at);
      }
      leaving[lane] = setTimeout(() => {
        leaving[lane] = null;
        asking[lane] = false;
        if (standing[lane]) standingChange(lane, false, at);
      }, L.holdQuietMs);
    };
    // (the link closed: nothing is known about the beams until the board is back. Nothing is said: a car standing in the pits stays there, as with a Trackmate
    // that goes away, so a stop is not ended (and judged) by a cable. When the board says HELLO those lanes are asked again: a car the board reports
    // standing again keeps its stay, one it does not report within the quiet time has gone)
    const forgetStanding = () => {
      leaving.forEach(t => t && clearTimeout(t));
      leaving = [];
      standing.forEach((on, lane) => on && (unsure[lane] = true));
      standing = [];
      asking = [];
      onAt = [];
    };
    const quiet = () => {
      if (!guard || !L.connected) return false;
      const t = clock();
      return heardAt ? t - heardAt > QUIET_MS && t - heardAt < GUARD_MS : t - openedAt < GUARD_MS;
    };
    const flushHeld = () => {
      const out = held;
      held = [];
      out.forEach(b => {
        if (sender && L.connected)
          try {
            sender(b);
          } catch (x) {
            /* the page reports it */
          }
      });
    };
    const emit = (e: any) =>
      // any: as above
      subs.forEach(f => {
        try {
          f(e);
        } catch (x) {
          /* a listener problem never stops the stream */
        }
      });
    // the Mega's clock to the PC's: the lowest (arrival - tick) of the last ticks is the one with the least delay on the way
    const toPc = (ms: number) => (offset === null || !Number.isFinite(ms) ? clock() : ms + offset);
    L.on = (f: (e: any) => void) => {
      // any: as above
      subs.add(f);
      return () => subs.delete(f);
    };
    L.onStatus = (f: (on: boolean) => void) => {
      statusSubs.add(f);
      return () => statusSubs.delete(f);
    };
    // (1.2.0) the board's sketch reports a car standing on a finish-line beam (B): sketch 1.2.0 or later. null: not known yet (no HELLO)
    L.canHold = () => (L.version ? newerOrSame(L.version.version, '1.2.0') : null);
    // a car on the finish-line beam of each lane, for the Service Stop (pitsensors.ts): null when the board cannot tell (an older sketch)
    L.onSensor = (f: (s: { lane: number; on: boolean; at: number }) => void) => {
      sensorSubs.add(f);
      return () => sensorSubs.delete(f);
    };
    L.sensorLevels = () => {
      const can = L.canHold();
      return Array.from({ length: MAX_LANES }, (_, lane) => ({ lane, on: can ? !!standing[lane] : null }));
    };
    L.holdQuietMs = HOLD_QUIET_MS;
    L.setConnected = (on: boolean) => {
      on = !!on;
      if (on === L.connected) return;
      L.connected = on;
      openedAt = clock();
      heardAt = 0;
      L.lastDataAt = 0; // (a board that comes back is not "silent" because of the time it was away)
      held = [];
      L.layoutRead = false;
      if (!on) L.reset();
      statusSubs.forEach(f => f(on));
    };
    L.reset = () => {
      read = lineReader();
      recent = [];
      offset = null;
      dump = {};
      dumpOpts = {};
      L.version = null;
      L.q = null;
      L.safe = false;
      L.lastAck = 0;
      L.ticks = 0;
      forgetStanding();
    };
    L.setSender = (f: (b: Uint8Array) => void) => {
      sender = f;
    };
    L.setGuard = (on: boolean) => {
      guard = !!on;
      held = [];
    };
    // true when b must wait (the Mega may be in its bootloader); the same bytes waiting twice go out once
    L.hold = (b: Uint8Array) => {
      if (!quiet()) {
        if (held.length) flushHeld();
        return false;
      }
      // the same bytes again: the earlier copy goes and this one joins the end, so the order of the last of each stays (M 1, M 0, M 1 ends with the power on;
      // a second layout's Z comes after the first layout's pins)
      held = held.filter(h => !(h.length === b.length && h.every((x, i) => x === b[i])));
      held.push(b);
      if (held.length > 512) held.shift();
      // and they go out at the latest when the guard time is over, even when nothing else is sent or heard
      if (!heldTimer && typeof setTimeout === 'function') {
        const check = () => {
          heldTimer = null;
          if (!held.length) return;
          if (!quiet()) flushHeld();
          else {
            heldTimer = setTimeout(check, 250);
            if (heldTimer && typeof (heldTimer as any).unref === 'function') (heldTimer as any).unref(); // any: Node's timer has unref(), the page's is a number
          }
        };
        heldTimer = setTimeout(check, 250);
        if (heldTimer && typeof (heldTimer as any).unref === 'function') (heldTimer as any).unref(); // any: as above
      }
      return true;
    };
    L.send = (b: Uint8Array) => {
      if (L.hold(b)) return;
      if (sender && L.connected)
        try {
          sender(b);
        } catch (x) {
          /* the page reports it */
        }
    };
    L.toPc = toPc;
    L.feed = (bytes: Iterable<number> | ArrayLike<number>) => {
      const arrival = clock();
      heardAt = arrival;
      L.lastDataAt = arrival;
      if (held.length) flushHeld();
      read(bytes).forEach(line => {
        L.lastLines.push(line);
        if (L.lastLines.length > 200) L.lastLines.shift();
        const m: any = parseLine(line); // any: a parsed message (its fields depend on its type)
        if (!m) return;
        if (m.type === 'tick') {
          L.ticks++;
          recent.push(arrival - m.ms);
          if (recent.length > 20) recent.shift();
          offset = Math.min(...recent);
          // (a Mega that restarted counts from 0 again: an offset far above the others means a new clock; start the window again)
          if (arrival - m.ms - offset > 5000) {
            recent = [arrival - m.ms];
            offset = recent[0];
          }
          return;
        }
        if (m.type === 'hello') {
          L.version = { version: m.version, proto: m.proto, board: m.board };
          // (the board started again, or came back after the cable: a car still on a beam is reported again 250 ms later, which keeps its stay; one that went
          // meanwhile is gone)
          unsure.forEach((on, lane) => on && (standing[lane] = true));
          unsure = [];
          standing.forEach((on, lane) => {
            if (!on) return;
            // (the sketch answers '?' with the beams still broken first, then its HELLO, in one pass: a report just before is the answer)
            if (arrival - (onAt[lane] ?? -Infinity) < 300) {
              asking[lane] = false;
              return standingChange(lane, true, arrival);
            }
            asking[lane] = true;
            clearLater(lane, arrival);
          });
          recent = [];
          offset = null;
          emit({ type: 'hello', version: m.version, proto: m.proto, board: m.board });
        } else if (m.type === 'held') {
          const lane = m.lane as number,
            at = toPc(m.ms);
          if (leaving[lane]) {
            clearTimeout(leaving[lane]!);
            leaving[lane] = null;
          }
          if (m.on) {
            onAt[lane] = arrival;
            if (!standing[lane] || asking[lane]) standingChange(lane, true, at); // (on again before it was said to be gone: the same stay; asked after a HELLO: said again)
            asking[lane] = false;
          } else if (standing[lane]) clearLater(lane, at);
        } else if (m.type === 'hit') {
          L.hits++;
          emit({ type: 'hit', lane: m.lane, sector: m.sector, at: toPc(m.ms) });
        } else if (m.type === 'call') emit({ type: 'call', lane: m.lane, at: toPc(m.ms) });
        else if (m.type === 'callReleased') emit({ type: 'callReleased', at: toPc(m.ms) });
        else if (m.type === 'yellow') emit({ type: 'yellow', on: m.on, at: toPc(m.ms) });
        else if (m.type === 'state') {
          L.q = m.q;
          emit({ type: 'state', q: m.q });
        } else if (m.type === 'finder') emit({ type: 'finder', pin: m.pin, level: m.level });
        else if (m.type === 'pin') {
          if (m.role !== 'none') dump[m.pin] = { role: m.role, arg: m.arg, flags: m.flags };
        } else if (m.type === 'option') dumpOpts[m.key] = m.value;
        else if (m.type === 'dumpEnd') {
          L.layoutRead = true;
          L.layout = cleanLayout(dump);
          L.options = dumpOpts;
          dump = {};
          dumpOpts = {};
          emit({ type: 'layout', pins: L.layout, options: L.options });
        } else if (m.type === 'safe') {
          L.safe = m.on;
          emit({ type: 'safe', on: m.on });
        } else if (m.type === 'ack') {
          L.lastAck = arrival;
          emit({ type: 'ack' });
        } else if (m.type === 'message') emit({ type: 'message', text: m.text });
      });
    };
    return L;
  }
  const link = createLink();

  const api = {
    VERSION,
    PROTO,
    BAUD,
    KEEPALIVE_MS,
    MAX_LANES,
    HOLD_QUIET_MS,
    newerOrSame,
    PINS,
    FAST,
    UNO_PINS,
    boardOf,
    BOARD_NAMES,
    SHORT_NAMES,
    pinsOf,
    fastOf,
    maxLanesOf,
    isPinOf,
    SERIAL,
    NO_OUTPUT,
    ROLES,
    roleOf,
    roleByCode,
    roleLabel,
    variantOf,
    problemsOf,
    layout,
    layoutName,
    guideStep,
    cleanLayout,
    check,
    lanesOf,
    C,
    layoutCommands,
    lineReader,
    parseLine,
    createLink,
    link
  };
  root.SlotMega = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SlotMega: typeof SlotMegaLib;
