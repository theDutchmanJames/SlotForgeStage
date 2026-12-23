// The previews of the widgets: a pair of the sample event (dragsample.ts), through the same frame and formatter as the race screen.
const WidgetPreviewLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): the other modules are read from it and WidgetPreview is set on it
  const dep = (file: string, name: string) => (typeof module !== 'undefined' ? require!('./' + file + '.js') : root[name]);
  const TYPES = new Set(dep('widgets', 'Widgets').REGISTRY.map((d: SF.WidgetKind) => d.type));
  // the scenarios of the Widget Studio, as a moment of the sample race
  const MOMENT: Record<string, string> = { called: 'called', tree: 'tree', running: 'green', red: 'red' };
  const LONG = { name: 'Alexandria van den Berg-Richardson', car: "1969 Chevrolet Camaro Z/28 'Limited Championship Edition'" };
  function state(w: any = {}, options: SF.PreviewOptions = {}): SF.TimingFrame {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    const assets = w.previewContext || {},
      layout = options.layout || assets.layout || w.previewLayout || { widgets: [] };
    // (Try it in the Layout Editor: a sample race that moves comes in ready, through the preview context)
    const played = options.play || assets.play;
    if (played) return { ...played, ...assets, ...options, preview: true, layout };
    const scenario = String(options.scenario || w.previewScenario || ''),
      Dr: typeof DragSampleLib = dep('dragsample', 'DragSample');
    // the quarter-final at its result, or the moment that is asked for
    let f = Dr.frame(w.previewMoment || MOMENT[scenario] || (w.type === 'drfoul' ? 'red' : 'finish'), '', Dr.kindOf(layout));
    if (scenario === 'long') {
      const long = (x: SF.DragFrameLane | undefined) => (x ? { ...x, name: LONG.name, nickname: LONG.name, car: LONG.car } : x);
      f = { ...f, lane: { L: long(f.lane.L), R: long(f.lane.R) } };
    }
    return {
      ...dep('dragframe', 'DragFrame').shared(f, { ...assets, ...options, layout, nowUs: f.at + (options.offset || 0) * 1000 }),
      preview: true
    };
  }
  function content(w: any, options?: SF.PreviewOptions) {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    if (!TYPES.has(w.type)) return null;
    return dep('timing', 'Timing').content({ ...w, lane: w.lane ?? 0 }, state(w, options));
  }
  function values(scope: string, scenario = '', lane = 0) {
    const S = state({}, { scenario }),
      v = dep('timing', 'Timing').composeValues(S, scope === 'lane' ? S.carByLane(lane) : null);
    if (scenario === 'missing') Object.keys(v).forEach(k => (v[k] = null));
    return v;
  }
  // (2.4.0, "Try it") the sample race at a moment: the shared state the widgets read, and the words for the bar
  function play(o: SF.PreviewPlay = {}) {
    const Dr: typeof DragSampleLib = dep('dragsample', 'DragSample'),
      r = Dr.play({ moment: o.moment, t: Number(o.t) || 0, tree: o.tree, kind: Dr.kindOf(o.layout) });
    return {
      shared: dep('dragframe', 'DragFrame').shared(r.frame, { nowUs: r.now, layout: o.layout || { widgets: [] }, pics: {} }),
      clock: r.state[r.frame.state] || '',
      left: (r.marks.end - r.now) / 1000
    };
  }
  const api = { TYPES, state, content, values, play };
  root.WidgetPreview = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetPreview: typeof WidgetPreviewLib;
