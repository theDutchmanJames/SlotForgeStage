// The units of a speed and of a length: how they are shown and typed. Kept free of screen code so they can be tested on their own.
// (TypeScript, phase 2: SpeedLib is the same object as window.Speed, so the other files know its type: declare var Speed below)
const SpeedLib = (function (root: any) {
  // the speed unit of the tables (1.22.0): the setting speedUnit of App Settings, General, Display; anything but 'kmh' is mph (SlotForge Stage: a time slip says mph)
  const UNITS = [
    ['kmh', 'Kilometres per hour (km/h)'],
    ['mph', 'Miles per hour (mph)']
  ];
  const unitOf = (s: { speedUnit?: unknown } | null | undefined): 'mph' | 'kmh' => (s && s.speedUnit === 'kmh' ? 'kmh' : 'mph');
  const unitName = (unit: string): string => (unit === 'mph' ? 'mph' : 'km/h');
  // ---- 1.27.0: the distance unit ----
  // Every length stays in metres in the database (a track, a lane, a distance driven; a lane spacing and a piece of track in millimetres). The setting distanceUnit of
  // App Settings, General, Display only changes how a length is shown and typed: 'm' (metres, kilometres, millimetres) or 'ft' (feet, miles, inches). Anything but 'ft' is metres.
  const M_PER_FT = 0.3048,
    M_PER_MILE = 1609.344,
    MM_PER_IN = 25.4;
  const DIST_UNITS = [
    ['m', 'Metres and kilometres (m, km)'],
    ['ft', 'Feet and miles (ft, mi)']
  ];
  const distUnitOf = (s: { distanceUnit?: unknown } | null | undefined): 'ft' | 'm' => (s && s.distanceUnit === 'ft' ? 'ft' : 'm');
  const distUnitName = (u: string): string => (u === 'ft' ? 'feet and miles' : 'metres and kilometres');
  const round = (n: number, d: number): number => {
    const k = 10 ** d;
    return Math.round(n * k) / k;
  };
  // a distance driven (metres) as written in a table: 845 m, 1.23 km; or 2774 ft, 1.24 mi (feet up to a mile)
  const distText = (m: number, u: string): string =>
    u === 'ft'
      ? m < M_PER_MILE
        ? Math.round(m / M_PER_FT) + ' ft'
        : (m / M_PER_MILE).toFixed(2) + ' mi'
      : m < 1000
        ? Math.round(m) + ' m'
        : (m / 1000).toFixed(2) + ' km';
  // a length of a track as typed in a form (metres, or feet to two decimals), and back to the metres that are kept (to the millimetre)
  const lengthTyped = (m: SF.Num, u: string): SF.Num =>
    u === 'ft' && m !== '' && Number.isFinite(Number(m)) ? round(Number(m) / M_PER_FT, 2) : m;
  const lengthKept = (n: SF.Num, u: string): number => (u === 'ft' ? round(Number(n) * M_PER_FT, 3) : Number(n));
  // a short length (the spacing of the lanes, a piece of track) is kept in millimetres and typed in inches (two decimals)
  const smallTyped = (mm: SF.Num, u: string): SF.Num =>
    u === 'ft' && mm !== '' && Number.isFinite(Number(mm)) ? round(Number(mm) / MM_PER_IN, 2) : mm;
  const smallKept = (n: SF.Num, u: string): number => (u === 'ft' ? round(Number(n) * MM_PER_IN, 2) : Number(n));
  const api = {
    UNITS,
    unitOf,
    unitName,

    M_PER_FT,
    M_PER_MILE,
    MM_PER_IN,
    DIST_UNITS,
    distUnitOf,
    distUnitName,
    distText,

    lengthTyped,
    lengthKept,
    smallTyped,
    smallKept
  };
  root.Speed = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Speed: typeof SpeedLib;
