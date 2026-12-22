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
  function register(d: SF.DragSourceDef) {
    if (!d || !d.id || list.some(x => x.id === d.id)) return;
    list.push(d);
    // the choice of timing hardware (App Settings and Hardware.timingChosen read this list)
    const H = root.Hardware;
    if (H && Array.isArray(H.TIMING) && !H.TIMING.some((t: string[]) => t[0] === d.id)) H.TIMING.push([d.id, d.name]);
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
  const api = { register, get, all, chosen, connectedNow, chipContext };
  root.Devices = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Devices: typeof DevicesLib;
