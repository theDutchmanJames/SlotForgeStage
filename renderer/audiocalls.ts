// What the audio set editor and the player ask about a call: the values its sentences can use, whether a sentence can be said, its subject and its
// short name; and the settings of a set that are numbers.
const AudioCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const numeric = (v: unknown, fallback: number, lo: number, hi: number) =>
    v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Math.max(lo, Math.min(hi, Number(v)));
  const SETTINGS: Record<string, [number, number, number]> = { queueAge: [12, 0, 120] };
  const cleanSettings = (s: Record<string, unknown> | null | undefined) =>
    Object.fromEntries(Object.entries(SETTINGS).map(([k, [d, lo, hi]]) => [k, numeric(s && s[k], d, lo, hi)]));
  const TITLES: Record<string, string> = {
    prerace: 'Before the start',
    dragondeck: 'On deck',
    dragprestaged: 'Prestaged',
    dragstaged: 'Staged',
    dragredlight: 'Red light',
    dragperfect: 'Perfect light',
    dragbreakout: 'Breakout',
    dragholeshot: 'Holeshot win',
    dragmov: 'Winner and margin of victory',
    dragfoulwin: 'Win on a foul',
    dragbye: 'Bye run',
    dragrun: 'The figures of a lane',
    dragno1: 'New No. 1 qualifier',
    dragbump: 'Bump spot',
    dragroundwinner: 'Round winner',
    dragfinal: 'Winner of the final'
  };
  const variablesFor = (c: SF.AnnouncerCall | null | undefined) => [...new Set(c?.vars || [])];
  const inspect = (
    text: string | null | undefined,
    c: SF.AnnouncerCall | null | undefined,
    vars: Record<string, unknown> | null | undefined
  ) => {
    const keys = [...new Set([...String(text || '').matchAll(/\{(\w+)\}/g)].map(m => m[1]))],
      allowed = variablesFor(c);
    return {
      unknown: keys.filter(k => !allowed.includes(k)),
      missing: keys.filter(k => allowed.includes(k) && vars && (vars[k] == null || vars[k] === ''))
    };
  };
  const category = (c: SF.AnnouncerCall) => c.group || c.section!;
  const title = (c: SF.AnnouncerCall) => TITLES[c.id] || c.label;
  const api = { SETTINGS, cleanSettings, variablesFor, inspect, category, title };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
