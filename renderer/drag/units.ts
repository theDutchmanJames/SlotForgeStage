// Drag units (SlotForge Stage): every time in the drag engine is an integer number of microseconds (µs), straight from the board. This formats them
// ("1.0874", a reaction time "0.043" or "-0.006"), converts scale distances (scale feet ↔ real mm) and speeds (real mm/s ↔ real and scale mph, km/h),
// and turns a margin into car lengths. Pure: no page, no clock.
// Rounding: a time is rounded half away from zero to the decimals shown, in integer µs (no floating point drift): 1087449 µs is "1.0874" with
// 4 decimals, -400 µs is "0.000" with 3 (no minus on a time that rounds to zero).
const DragUnitsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const US = 1000000; // µs in a second
  const MM_PER_FT = 304.8;
  const MM_PER_MILE = 1609344;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  // seconds / milliseconds → whole µs, and back
  const fromSec = (s: number) => Math.round(s * US);
  const fromMs = (ms: number) => Math.round(ms * 1000);
  const toSec = (us: number) => us / US;
  const toMs = (us: number) => us / 1000;
  const clampDecimals = (d: unknown, dflt: number) => {
    const n = Math.round(Number(d));
    return Number.isFinite(n) ? Math.max(0, Math.min(6, n)) : dflt;
  };

  // a time in µs as seconds with `decimals` decimals (null/undefined/NaN: '–'); a negative time keeps its minus ("-0.006")
  function fmt(us: number | null | undefined, decimals = 4): string {
    if (!ok(us)) return '–';
    const d = clampDecimals(decimals, 4),
      step = 10 ** (6 - d),
      neg = us < 0,
      units = Math.round(Math.abs(us) / step); // (in steps of the last decimal shown)
    const whole = Math.floor((units * step) / US),
      frac = d ? '.' + String(units % 10 ** d).padStart(d, '0') : '';
    return (neg && units ? '-' : '') + whole + frac;
  }
  // a reaction time (3 decimals unless the profile says otherwise)
  const fmtRt = (us: number | null | undefined, decimals = 3) => fmt(us, decimals);
  // a margin of victory with a leading plus for screens that show "+0.0218"
  const fmtGap = (us: number | null | undefined, decimals = 4) => (ok(us) ? (us > 0 ? '+' : '') + fmt(us, decimals) : '–');

  // the scale from a number or text: 24, '24', '1/24', '1:24', 'HO' (= 64, as slot racers use it); anything else: 24
  function scaleOf(v: unknown): number {
    if (ok(v) && v > 0) return v;
    const s = String(v ?? '')
      .trim()
      .toUpperCase();
    if (s === 'HO') return 64;
    const m = /^(?:1\s*[/:]\s*)?(\d+(?:[.,]\d+)?)$/.exec(s);
    const n = m ? Number(m[1].replace(',', '.')) : NaN;
    return Number.isFinite(n) && n > 0 ? n : 24;
  }
  // scale feet ↔ real millimetres (660 scale ft at 1/24 = 8382 mm, the 27.5 ft of a 1/24 1/8-mile strip)
  const scaleFtToMm = (ft: number, scale: number) => (ft * MM_PER_FT) / scaleOf(scale);
  const mmToScaleFt = (mm: number, scale: number) => (mm * scaleOf(scale)) / MM_PER_FT;

  // a speed from a real distance (mm) over a time (µs): mm per second (null when it cannot be told)
  const mmps = (mm: number, us: number) => (ok(mm) && ok(us) && us > 0 && mm > 0 ? (mm * US) / us : null);
  const mpsOf = (v: number) => v / 1000;
  const realMph = (v: number) => (v * 3600) / MM_PER_MILE;
  const realKmh = (v: number) => (v * 3600) / US;
  // every figure of a speed given in real mm/s (the scale speed is the real speed times the scale)
  function speeds(v: number | null | undefined, scale: number): Drag.Speed | null {
    if (!ok(v) || v <= 0) return null;
    const s = scaleOf(scale);
    return { mmps: v, mps: mpsOf(v), realMph: realMph(v), realKmh: realKmh(v), scaleMph: realMph(v) * s, scaleKmh: realKmh(v) * s };
  }
  // real mph → mm/s (for sample data and the simulator)
  const mphToMmps = (mph: number) => (mph * MM_PER_MILE) / 3600;
  const fmtSpeed = (v: number | null | undefined, decimals = 2) => (ok(v) ? v.toFixed(clampDecimals(decimals, 2)) : '–');

  // a car length per scale when the strip does not say (a 1/24 drag car is about 200 mm, 1/32 about 145 mm, HO about 65 mm): a real car of ~4.7 m
  const carLengthMm = (scale: number) => Math.round(4700 / scaleOf(scale));
  // a margin in car lengths: how far the trailing car still had to go when the winner crossed (its own speed at the finish, mm/s)
  function carLengths(movUs: number | null | undefined, trailingMmps: number | null | undefined, lengthMm: number) {
    if (!ok(movUs) || !ok(trailingMmps) || !ok(lengthMm) || lengthMm <= 0 || trailingMmps <= 0) return null;
    return (Math.abs(movUs) * trailingMmps) / US / lengthMm;
  }

  const api = {
    US,
    MM_PER_FT,
    fromSec,
    fromMs,
    toSec,
    toMs,
    fmt,
    fmtRt,
    fmtGap,
    scaleOf,
    scaleFtToMm,
    mmToScaleFt,
    mmps,
    realMph,
    realKmh,
    speeds,
    mphToMmps,
    fmtSpeed,
    carLengthMm,
    carLengths
  };
  root.DragUnits = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragUnits: typeof DragUnitsLib;
