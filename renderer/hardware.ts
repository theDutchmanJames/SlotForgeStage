// Timing hardware connection (used by the Trackmate page): it connects to a USB device and shows exactly what the device sends,
// so the data format can be worked out. Works with a COM port (Web Serial) or a USB HID device (WebHID); Electron provides both.
const HardwareLib = (function (root: any) {
  // any: the page's global object (window), given Hardware below
  const hex = (bytes: ArrayLike<number>) => Array.from<number, string>(bytes, b => b.toString(16).padStart(2, '0')).join(' ');
  const ascii = (bytes: ArrayLike<number>) =>
    Array.from<number, string>(bytes, b => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
  const hex4 = (n?: number | null) => (n === undefined || n === null ? '----' : Number(n).toString(16).padStart(4, '0').toUpperCase());
  // one line of the log: seconds since the connection, direction, byte count, hex and text
  const line = (ms: number, dir: string, bytes: ArrayLike<number>, note?: string) =>
    `${(ms / 1000).toFixed(3).padStart(9)}  ${dir}  ${String(bytes.length).padStart(3)} B  ${hex(bytes)}${note ? '  ' + note : ''}  |${ascii(bytes)}|`;
  // "A5 0d 10" or "a50d10" or "0xA5, 0x0D" -> bytes; null when it is not hex
  function parseHex(text: string) {
    const t = String(text || '')
      .replace(/0x/gi, ' ')
      .replace(/[,;]/g, ' ')
      .trim();
    if (!t) return null;
    const parts = /\s/.test(t) ? t.split(/\s+/) : t.length % 2 ? null : t.match(/../g);
    if (!parts) return null;
    if (!parts.every(p => /^[0-9a-f]{1,2}$/i.test(p))) return null;
    return Uint8Array.from(parts.map(p => parseInt(p, 16)));
  }
  const describe = (kind: string, info: SF.HwPortInfo | null | undefined) =>
    kind === 'serial'
      ? `${info && info.portName ? String(info.portName).slice(0, 80) : 'COM port'}${info && info.usbVendorId !== undefined ? ` (USB ${hex4(info.usbVendorId)}:${hex4(info.usbProductId)})` : ''}`
      : `USB HID ${info && info.productName ? info.productName + ' ' : ''}(${hex4(info && info.vendorId)}:${hex4(info && info.productId)})`;
  // ---- what is known of the Trackmate serial protocol (9600 baud, 8N1; every command ends with a line feed) ----
  // From the device: A..H = a car is over the sensor of lane 1..8 (repeated while it is there), W = the Trackcall button, digits + CR = a time, LF = a tick.
  // To the device: A<n> number of lanes, C<0|1> sensors normally open/closed, D<n> debounce, I0, then S = start; R / E = track power on / off.
  const cmd = (text: string) => Uint8Array.from(Array.from(text + '\n', c => c.charCodeAt(0)));
  function trackmateInit({ lanes, closed, debounce }: { lanes?: unknown; closed?: unknown; debounce?: unknown }) {
    const n = Math.max(1, Math.min(8, Math.round(Number(lanes)) || 2)),
      d = Math.max(0, Math.min(9, Math.round(Number(debounce)) || 0));
    return [cmd('A' + n), cmd('C' + (closed ? 1 : 0)), cmd('D' + d), cmd('I0'), cmd('S')];
  }
  // relayClosed: the relay is wired "normally closed" (R = power on); otherwise normally open (E = power on)
  const trackmatePower = (on: boolean, relayClosed: boolean) => cmd(relayClosed ? (on ? 'R' : 'E') : on ? 'E' : 'R');
  // a short explanation of received bytes for the log
  function trackmateNote(bytes: number[]) {
    const out: string[] = [];
    Array.from(bytes).forEach(b => {
      if (b >= 65 && b <= 72) out.push(`lane ${b - 64} sensor`);
      else if (b === 87) out.push('Trackcall button');
      else if (b === 10) out.push('LF');
      else if (b === 13) out.push('CR');
      else if (b >= 48 && b <= 57) out.push('digit ' + (b - 48));
    });
    return out.length ? '[' + out.join(', ') + ']' : '';
  }
  // Reads the byte stream of the Trackmate (which can arrive in any pieces) and gives whole messages:
  // { type: 'lane', lane } for A..H, { type: 'call' } for W, { type: 'tick', ms } for "digits LF CR" (the device sends one every 200 ms), { type: 'other' }. Each has raw: the bytes of that message.
  // (audit 2.2.5) What came before a CR, as clock ticks. A tick is "digits LF". When a CR got lost on the way, two ticks arrive as one ("200 LF 200 LF CR"):
  // each counts, so the clock stays right. Anything that cannot be a clock step (no digits, more than 4 digits, over 5 s) is not a tick: counting it would
  // jump the clock and make every sensor that is covered let go at once (a car on the pit sensor would leave and count a lap).
  function ticksOf(cur: number[]): SF.TrackmateMessage[] {
    const parts = [];
    let digits = [],
      raw = []; // (raw: the bytes as they came, for the monitor)
    for (const b of cur) {
      raw.push(b);
      if (b === 10) {
        if (digits.length) {
          parts.push({ digits, raw });
          digits = [];
          raw = [];
        }
      } else digits.push(b);
    }
    if (digits.length) parts.push({ digits, raw });
    else if (parts.length) parts[parts.length - 1].raw.push(...raw);
    const text = (p: { digits: number[] }) => String.fromCharCode(...p.digits);
    if (!parts.length || !parts.every(p => /^\d{1,4}$/.test(text(p)) && Number(text(p)) <= 5000))
      return [{ type: 'other', raw: cur.concat(13) }];
    parts[parts.length - 1].raw.push(13);
    return parts.map(p => ({ type: 'tick', ms: Number(text(p)), raw: p.raw }));
  }
  function trackmateParser() {
    let cur: number[] = [];
    return {
      feed(bytes: ArrayLike<number>) {
        const out: SF.TrackmateMessage[] = [];
        Array.from(bytes).forEach(b => {
          if (b >= 65 && b <= 72) out.push({ type: 'lane', lane: b - 64, raw: [b] });
          else if (b === 87) out.push({ type: 'call', raw: [b] });
          else if ((b >= 48 && b <= 57) || b === 10) {
            cur.push(b);
            if (cur.length > 15) {
              out.push({ type: 'other', raw: cur });
              cur = [];
            }
          } else if (b === 13) {
            out.push(...ticksOf(cur));
            cur = [];
          } else out.push({ type: 'other', raw: [b] });
        });
        return out;
      }
    };
  }
  // ---- which timing hardware the app uses: one at a time ----
  // The setting timingHw is the choice. Before anything was chosen it follows what was set up: the Trackmate (the first hardware), unless a virtual SlotForge
  // board is ticked, or a SlotForge board is remembered and no Trackmate is.
  const TIMING = [
    ['none', 'None (keys or simulated cars)'],
    ['trackmate', 'Trackmate Interface'],
    ['mega', 'SlotForge Mega, Nano or Uno'],
    ['plugin', 'Plugin interface']
  ];
  // (1.1.0) SlotForge Mega, Nano and Uno: the guide's boards, one interface (timingHw 'mega', the SlotForge sketch), three names. mgBoard says which board it is.
  const megaBoard = (s: SF.Settings | null | undefined): 'mega' | 'nano' | 'uno' =>
    s && (s.mgBoard === 'nano' || s.mgBoard === 'uno') ? s.mgBoard : 'mega';
  const megaName = (s: SF.Settings | null | undefined) => 'SlotForge ' + { mega: 'Mega', nano: 'Nano', uno: 'Uno' }[megaBoard(s)];
  const timingChosen = (s: SF.Settings | null | undefined) => {
    s = s || {};
    // SlotForge Stage: the drag sources (devices.ts) say what is chosen, as soon as they are there
    const dev = typeof window !== 'undefined' ? (window as any).Devices : (globalThis as any).Devices; // any: the page global, which loads later
    if (dev && dev.all().length) return dev.chosen(s) as string;
    // Removed hardware must not silently select another connected interface.
    // (the old SlotForge Nano / Uno sketch is retired: SlotForge Nano / Uno now run the guide's sketch; SlotForge Stage does not support DS Electronics,
    // the parallel port or serial-port sensors)
    if (['phidget', 'arduino', 'ds', 'parallel', 'serlines'].includes(s.timingHw as string)) return 'none';
    if (TIMING.some(t => t[0] === s.timingHw)) return s.timingHw as string;
    return s.mgVirtual === true || (s.mgDevice && !s.tmDevice) ? 'mega' : 'trackmate';
  };

  const api = {
    TIMING,
    timingChosen,
    megaBoard,
    megaName,
    trackmateParser,
    cmd,
    trackmateInit,
    trackmatePower,
    trackmateNote,
    hex,
    ascii,
    hex4,
    line,
    parseHex,
    describe
  };
  root.Hardware = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Hardware: typeof HardwareLib;
