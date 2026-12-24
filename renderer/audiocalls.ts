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
    dragphase: 'What comes now',
    dragcall: 'Pair to the strip',
    draglanechoice: 'Lane choice',
    dragdial: 'Dial-ins',
    dragclock: 'Ten seconds to stage',
    dragswap: 'Lanes swapped',
    dragout: 'Out before the run',
    dragchanged: 'Result changed',
    dragundo: 'Result taken back',
    dragqualyend: 'Qualifying is over',
    dragdirector: 'Race director decides',
    dragnowin: 'No winner',
    dragrecord: 'Strip record',
    dragbest: 'Best run of a racer',
    dragstop: 'Run stopped',
    dragrerun: 'Pair runs again',
    draglanecall: 'A racer calls',
    dragrepair: 'Repair pause',
    dragresume: 'The race goes on',
    dragrain: 'Rain delay',
    draglost: 'Connection lost',
    dragback: 'Connection restored',
    dragking: 'New King of the Hill',
    dragkingstays: 'King stays',
    dragscore: 'Match score',
    dragover: 'Event over',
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
  // How soon a call is said. 1 right away: it cuts off news and extras. 2 must be heard: it waits its turn and never gets too old. 3 news. 4 extras:
  // these make way first when it gets busy.
  const RANKS: Record<number, string[]> = {
    1: ['prerace', 'dragstop', 'draglanecall', 'draglost', 'dragclock'],
    2: [
      'dragcall',
      'dragswap',
      'dragout',
      'dragchanged',
      'dragundo',
      'dragqualyend',
      'dragondeck',
      'dragredlight',
      'dragmov',
      'dragholeshot',
      'dragfoulwin',
      'dragdirector',
      'dragbye',
      'dragnowin',
      'dragrerun',
      'dragrepair',
      'dragresume',
      'dragrain',
      'dragback',
      'dragphase',
      'dragroundwinner',
      'dragking',
      'dragfinal',
      'dragover'
    ],
    4: ['dragrun', 'dragprestaged', 'dragstaged', 'dragdial', 'dragbest']
  };
  const rankMap = new Map(Object.entries(RANKS).flatMap(([n, ids]) => ids.map(id => [id, Number(n)] as [string, number])));
  const rank = (id: string) => rankMap.get(id) || 3;
  // these end everything that is being said or waits
  const CLEARS = ['prerace', 'dragstop'];
  // what waits and is no longer true, or no longer matters, once a call comes
  const RESULT = [
    'dragmov',
    'dragholeshot',
    'dragfoulwin',
    'dragdirector',
    'dragbye',
    'dragnowin',
    'dragperfect',
    'dragbreakout',
    'dragrecord'
  ];
  const REPLACES: Record<string, string[]> = {
    dragcall: ['dragcall', 'dragondeck', 'dragrun', 'dragprestaged', 'dragstaged'],
    dragondeck: ['dragondeck'],
    dragswap: ['dragswap', 'dragcall', 'dragondeck'],
    dragchanged: ['dragchanged', ...RESULT],
    dragundo: [...RESULT, 'dragchanged', 'dragbest', 'dragrun', 'dragno1', 'dragbump', 'dragroundwinner', 'dragondeck'],
    dragrerun: [...RESULT, 'dragbest', 'dragrun', 'dragondeck'],
    dragresume: ['draglanecall', 'dragrepair', 'dragrain'],
    draglost: ['dragback'],
    dragback: ['draglost']
  };
  // the ready-made sentences of before 0.10.1: a saved set that still has them gets the new ones
  const OLD_LINES: Record<string, string[]> = {
    prerace: ['Racers, get ready. The race is about to start!'],
    dragondeck: ['On deck: {driver} and {other}.'],
    dragprestaged: ['{driver} is prestaged.'],
    dragstaged: ['{driver} is staged.'],
    dragredlight: ['Red light! {driver} by {rt}.', '{driver} went red, {rt}.'],
    dragperfect: ['A perfect light for {driver}!'],
    dragbreakout: ['{driver} breaks out: {et} on a {dial} dial.'],
    dragholeshot: ['Holeshot! {driver} takes it on the light by {margin}.'],
    dragmov: ['{driver} wins by {margin}.'],
    dragfoulwin: ['{driver} wins: {reason} for {other}.'],
    dragbye: ['{driver} takes the bye run.'],
    dragrun: ['{driver}: {rt} light, {et} at {speed}.'],
    dragno1: ['{driver} is the new number one qualifier with a {et}.'],
    dragbump: ['The bump spot is now {driver} with a {et}.'],
    dragroundwinner: ['{driver} goes on from the {round}.'],
    dragfinal: ['{driver} wins the final!', 'And the winner is {driver}!']
  };
  // a call that is new in a saved set is on when the call it belongs to is
  const LIKE: Record<string, string> = {
    dragphase: 'prerace',
    dragcall: 'dragondeck',
    draglanechoice: 'dragondeck',
    dragclock: 'prerace',
    dragswap: 'dragondeck',
    dragout: 'dragfoulwin',
    dragchanged: 'dragfoulwin',
    dragundo: 'dragfoulwin',
    dragqualyend: 'dragno1',
    dragdirector: 'dragfoulwin',
    dragnowin: 'dragfoulwin',
    dragrecord: 'dragno1',
    dragking: 'dragroundwinner',
    dragkingstays: 'dragroundwinner',
    dragscore: 'dragroundwinner',
    dragover: 'dragfinal'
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
  const api = { rank, CLEARS, REPLACES, OLD_LINES, LIKE, SETTINGS, cleanSettings, variablesFor, inspect, category, title };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
