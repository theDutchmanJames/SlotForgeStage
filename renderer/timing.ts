// Works out what each widget shows on the live timing page. Pure: it only reads the state it is given,
// so it can be tested without a screen. The Drag widgets draw themselves from the drag frame (dragwidgets.ts); the widgets made in the
// Widget Builder are drawn here too.
const TimingLib = (function (root: any) {
  const Wd = typeof module !== 'undefined' ? require!('./widgets.js') : root.Widgets;
  const F = typeof module !== 'undefined' ? require!('./frame.js') : root.Frame;
  const themesModule = () => root.WidgetThemes || (typeof module !== 'undefined' ? require!('./widgetthemes.js') : null); // (the look of the parts of a composed widget)
  const Av = typeof module !== 'undefined' ? require!('./avatars.js') : root.Avatars; // the standard avatars of the lanes (avatars.js)
  const esc = (s?: string) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  // A cache belongs to one synchronous paint.
  const FRAME = Symbol('widget-frame');
  const beginFrame = (S: SF.TimingFrame) => ({ ...S, [FRAME]: new WeakMap() });
  function contentKey(w: SF.TimingWidget, S: SF.TimingFrame) {
    if (Wd.def(w.type)?.updates !== 'identity' || Object.keys(w.opt || {}).length) return null;
    const c = S.carByLane(w.lane);
    const field = (
      { name: 'driverName', nickname: 'nickname', callsign: 'callsign', carname: 'carName' } as Record<string, keyof SF.TimingCar>
    )[w.type];
    return JSON.stringify([w.type, w.lane, !!c, c?.[field], c?.driverName]);
  }
  // the drag frame of the race (dragframe.ts): the {variables} of the custom text widgets. Plain text: fillText makes it safe for the page.
  const DrgW: typeof DragWidgetsLib = typeof module !== 'undefined' ? require!('./dragwidgets.js') : root.DragWidgets;
  const DrgF: typeof DragFrameLib = typeof module !== 'undefined' ? require!('./dragframe.js') : root.DragFrame;
  const frameOf = (S: SF.TimingFrame): SF.DragFrame | null => S.drag || null;
  const dragLane = (c: { lane: number }): Drag.Lane => (c.lane === 1 ? 'R' : 'L');
  function laneVars(S: SF.TimingFrame, c: SF.TimingCar): Record<string, unknown> {
    const f = frameOf(S);
    return f ? DrgF.laneVars(f, dragLane(c), S.nowUs ?? f.at) : {};
  }
  function raceVars(S: SF.TimingFrame): Record<string, unknown> {
    const f = frameOf(S);
    return f ? DrgF.raceVars(f, S.nowUs ?? f.at) : {};
  }
  const designValueFrames = new WeakMap();
  function content(w: SF.TimingWidget, S: SF.TimingFrame) {
    const d = Wd.def(w.type);
    let out: SF.TimingContent = d?.group === 'Drag' ? DrgW.content(w, S) : widgetContent(w, S);
    if (w.designRules?.length) {
      const design = typeof module !== 'undefined' ? require!('./widgetdesign.js') : root.WidgetDesign;
      const car = d?.perLane ? S.carByLane(w.lane) : null;
      let cache = S[FRAME] ? designValueFrames.get(S) : null;
      if (!cache) {
        cache = new Map();
        if (S[FRAME]) designValueFrames.set(S, cache);
      }
      let values = cache.get(car);
      if (!values) {
        values = composeValues(S, car);
        cache.set(car, values);
      }

      out = { ...out, designRule: design.evaluate(w.designRules, values) };
    }
    return out;
  }
  function composedContent(
    C: any, // any: widgetcompose.ts, read from the page by name
    composition: unknown,
    w: SF.TimingWidget,
    S: SF.TimingFrame,
    values: Record<string, unknown>,
    scope: string
  ) {
    const components: SF.WidgetComponentDescriptor[] = [];
    const html = C.render(composition, values, {
      scope,
      components,
      part: (n: SF.ComposeBlock) => themesModule()?.partLook(n, w, S.layout) || null,
      component: (n: { component: string; options?: SF.WidgetOptions }) => {
        const child = { ...w, type: n.component, opt: n.options };
        return content({ ...child, designRules: undefined }, S);
      }
    });
    return { html, components };
  }
  function widgetContent(w: SF.TimingWidget, S: SF.TimingFrame): SF.TimingContent {
    if (w.type === 'pluginlane' || w.type === 'pluginrace')
      return (
        (typeof module !== 'undefined' ? require!('./plugindisplay') : root.PluginDisplay)?.content(w, S) || { html: 'Plugin unavailable' }
      );
    const type = w.type,
      opt = Wd.resolveOpt(w, S.imageSets, S.clubLogo); // the widget's own settings, with a chosen picture set (or the club logo) filled in
    const perLane = !!(Wd.def(type) && Wd.def(type).perLane); // a widget that shows one lane's car
    // (c! below: the widgets of one lane that read their car always have one, the return after this line)
    const c = perLane ? S.carByLane(w.lane) : null;
    if (perLane && !c && !((type === 'teamname' || type === 'teampicture') && opt.team)) return { html: '' }; // (a widget that shows one chosen team needs no car)
    if (opt.composition && ['textlane', 'textrace'].includes(type)) {
      const C = typeof module !== 'undefined' ? require!('./widgetcompose.js') : root.WidgetCompose;
      if (C) return composedContent(C, opt.composition, w, S, composeValues(S, c), c ? 'lane' : 'race');
    }
    switch (type) {
      case 'lanecolor': {
        const lc = S.laneColorsOf ? S.laneColorsOf(c!.lane) : {};
        return { html: '', ...(lc.bg && !w.bgColor && (!F || F.laneStyle(w, S.layout) === 'full') ? { bg: lc.bg } : {}) };
      } // stripes use the shared frame; explicit widget backgrounds still win
      case 'nickname':
        return { html: esc(c!.nickname || c!.driverName) };
      case 'carpicture':
        return { html: c!.carPicture ? Wd.avatarHtml(c!.carPicture, { frame: opt.frame, avatarMirror: !!opt.carMirror }) : '' }; // (the picture in its frame; 1.30.1: mirror flips it left to right inside the frame, as for the Avatar)
      case 'makelogo': {
        // (2026-12) the logo of the car make of the car (one for every car of the make: renderer/carmakers.ts); without one its name, or nothing
        const logo = c!.makeLogo,
          tone = opt.tone === 'light' || opt.tone === 'dark' ? ' mk-' + opt.tone : '';
        if (logo) return { html: `<span class="mklogo${tone}">${Wd.imageHtml(logo, opt.fit)}</span>` };
        return { html: opt.noLogo === 'none' || !c!.carMake ? '' : `<span class="mkname">${esc(c!.carMake)}</span>` };
      }
      case 'textlane':
        return { html: Wd.fillText(opt.text ?? Wd.TEXT_LANE_DEFAULT, laneVars(S, c!)) };
      case 'imagelane':
        return { html: Wd.imageHtml(Wd.pickImage(opt, laneVars(S, c!)), opt.fit) };
      case 'logo':
        return { html: Wd.imageHtml(opt.image, opt.fit) };
      case 'imagerace':
        return { html: Wd.imageHtml(Wd.pickImage(opt, raceVars(S)), opt.fit) };
      case 'textrace':
        return { html: Wd.fillText(opt.text ?? Wd.TEXT_RACE_DEFAULT, raceVars(S)) };
      case 'teamname':
      case 'teampicture': {
        // the team of the lane, or the team that was chosen in the widget (Database > Teams)
        const t = opt.team
          ? (S.teams || []).find((x: { id: string }) => x.id === opt.team)
          : c && c.teamName
            ? { name: c.teamName, picture: c.teamPicture }
            : null;
        if (!t) return { html: '' };
        return type === 'teamname'
          ? { html: esc(t.name || '') }
          : { html: t.picture ? Wd.avatarHtml(t.picture, { frame: opt.frame }) : '' }; // (the picture's text is built once: 1.60.2)
      }
      case 'carname':
        return { html: esc(c!.carName || '') };
      case 'callsign':
        return { html: esc(c!.callsign || '') };
      case 'name':
        return { html: esc(opt.code === true ? Wd.codeOf(c) : c!.driverName) };
      case 'avatar': {
        // the driver's own picture; without one the avatar of the lane; with "no avatars" the first letter of the name
        const pic = c!.avatar || Av.forLane(opt, c!.lane);
        return { html: pic ? Wd.avatarHtml(pic, opt) : `<span class="av">${esc((c!.driverName || '?')[0])}</span>` };
      }
      case 'driverflag':
        return { html: c!.flag ? `<span class="fi fi-${esc(String(c!.flag).toLowerCase())}"></span>` : '' };
      default:
        return { html: '' };
    }
  }

  // the readings of the race and of a lane as typed values, for compositions and design rules
  function composeValues(S: SF.TimingFrame, c: SF.TimingCar | null): Record<string, any> {
    // any: numbers, texts and booleans by name (dragframe.ts values)
    const f = frameOf(S);
    return f ? DrgF.values(f, c ? dragLane(c) : null, S.nowUs ?? f.at) : {};
  }
  const api = {
    beginFrame,
    contentKey,
    content,
    composeValues
  };
  root.Timing = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Timing: typeof TimingLib;
