// SlotForge Stage: the timing sources of a drag race (back-ported from SlotForge Grid's device registry, renderer/devices.ts there). Each source
// (dragsources.ts: the SlotForge Stage board, the virtual strip, TrackMate, plugin timing, and the no-hardware modes tree-only, manual entry and
// finish judge) registers itself here once, and the app finds it everywhere through this one list: the choice of timing hardware (Hardware.TIMING),
// the race window (bind) and its status pill. The race window never names a source.
//
// A source gives:
//   id, name, sub (one line on what it is), caps ({ tree: 'board' | 'app', beams, rt, et, keys, manual }), note (what it cannot do, in words),
//   connected(), connect?(force?) (a user gesture may pick a port), close?(),
//   bind(ctx) -> SF.DragBinding: { send(cmd), off(), status(): { text, tone }, press?(lane, t), manual?(values, t), force?(o) }
//   ctx: SF.DragBindContext { lanes(), now() (µs, the app clock), emit(e), carFor(lane), strip(), profile() }; emit takes
//   { type: 'sensor', ev } | { type: 'green', lane, us } | { type: 'status' } | { type: 'fault', text }.
const DevicesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const list: SF.DragSourceDef[] = [];
  const LAP_ONLY = ['none', 'mega'];
  function register(d: SF.DragSourceDef) {
    if (!d || !d.id || list.some(x => x.id === d.id)) return;
    list.push(d);
    // the choice of timing hardware (App Settings and Hardware.timingChosen read this list)
    const H = root.Hardware;
    if (H && Array.isArray(H.TIMING)) {
      // the lap boards (SlotForge Mega, Nano and Uno with the lap sketch) and "none" cannot time a pass: they are no choice any more
      for (let i = H.TIMING.length - 1; i >= 0; i--) if (LAP_ONLY.includes(H.TIMING[i][0])) H.TIMING.splice(i, 1);
      if (!H.TIMING.some((t: string[]) => t[0] === d.id)) H.TIMING.push([d.id, d.name]);
    }
  }
  const get = (id: string | null | undefined) => list.find(d => d.id === id) || null;
  const all = () => list.slice();
  // the source a drag race uses with these settings: the one chosen when it is a drag source; anything else (nothing chosen, the lap boards) is the
  // virtual strip, the demo without hardware
  function chosen(settings: SF.Settings | null | undefined): string {
    const id = String((settings && settings.timingHw) || '');
    if (get(id)) return id;
    return get('virtual') ? 'virtual' : list[0] ? list[0].id : 'none';
  }
  // a source without hardware is always ready; the board, TrackMate and a plugin only while they are really connected (each source says it itself)
  function ready(id: string | null | undefined) {
    const d = get(id);
    try {
      return !!(d && d.connected());
    } catch {
      return false;
    }
  }
  // a saved choice that cannot time a drag pass: its name, or '' when the choice is fine (or nothing was ever chosen)
  const RETIRED: Record<string, string> = {
    arduino: 'SlotForge Nano / Uno',
    phidget: 'Phidget',
    ds: 'DS Electronics',
    parallel: 'Parallel port',
    serlines: 'Serial-port sensors'
  };
  function retired(settings: SF.Settings | null | undefined) {
    const id = String((settings && settings.timingHw) || '');
    if (!id || id === 'none' || get(id)) return '';
    if (id === 'mega') return 'SlotForge ' + ({ nano: 'Nano', uno: 'Uno' }[String(settings!.mgBoard)] || 'Mega') + ' (lap sketch)';
    return RETIRED[id] || id;
  }
  // what to tell the person about it
  function notice(settings: SF.Settings | null | undefined) {
    const old = retired(settings),
      now = get(chosen(settings));
    if (!old) return '';
    return `${old} was your timing hardware, and it cannot time a drag pass. ${['arduino', 'mega'].includes(String(settings!.timingHw)) ? 'Put the SlotForge Stage sketch on the board and choose the SlotForge Stage board. ' : ''}Until you choose, SlotForge Stage uses ${now ? now.name : 'nothing'}${now && now.id === 'virtual' ? ': its passes are simulated' : ''}.`;
  }
  const connectedNow = (): Record<string, boolean> => {
    const out: Record<string, boolean> = {};
    list.forEach(d => {
      try {
        out[d.id] = !!d.connected();
      } catch {
        out[d.id] = false;
      }
    });
    return out;
  };
  // the status of the source in use, for the chips of Home and the race window
  const chipContext = (settings: SF.Settings | null | undefined) => {
    const d = get(chosen(settings));
    let on = false;
    try {
      on = !!(d && d.connected());
    } catch {
      on = false;
    }
    return { hardware: d ? d.id : 'none', hardwareName: d ? d.name : '', connected: on };
  };
  const api = { register, get, all, chosen, ready, retired, notice, connectedNow, chipContext };
  root.Devices = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Devices: typeof DevicesLib;
