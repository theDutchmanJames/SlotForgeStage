// Live timing canvas. The returned node array also owns update/resize/dispose.
// Existing callers can keep using paint(nodes); all presentation uses WidgetView.
const LiveCanvas = (() => {
  const mounted = new WeakMap();
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const view = () => (typeof WidgetView !== 'undefined' ? WidgetView : require!('./widgetview.js'));
  function fail(n: any, error: any) {
    // any: a mounted widget node (WidgetView.mount) that keeps its own drawing state; any: a thrown error (its message is read)
    if (n.disposed) return;
    const message = String(error?.message || error);
    if (n.error !== message) console.error('A widget could not be drawn (' + n.w?.type + '):', error);
    n.error = message;
    n.retryAt = clock() + 1000;
    n.el.classList?.add('widget-error');
    if (n.el.setAttribute) n.el.setAttribute('data-widget-error', 'Widget unavailable — retrying');
  }
  function protect(n: any, fn: () => void) {
    // any: a mounted widget node
    if (n.disposed || (n.error && clock() < n.retryAt)) return;
    try {
      fn();
      // (speed) only a widget that had an error loses its mark: removing a class that is not there writes the attribute all the same, for every
      // widget in every update
      if (n.error || n.el.classList?.contains?.('widget-error')) {
        n.el.classList?.remove('widget-error');
        n.el.removeAttribute?.('data-widget-error');
      }
      n.error = null;
      n.retryAt = 0;
    } catch (error) {
      fail(n, error);
    }
  }
  // (2.10.2, speed) a widget's new content goes in without replacing what is still the same: when it has the same elements as what is on the
  // page (a slip with a new time, a box that changed colour), only the text and attributes that
  // changed are written. Every element that is inserted makes the browser check the page's :has() rules from the top of the page down, which
  // restyled some 300 elements, about 5 ms, for each widget that changed: at a beam, many at once.
  // Anything of another shape is written whole, as before.
  let parser: HTMLTemplateElement | null | undefined;
  function setHtml(el: any, html: string) {
    // any: the value element of a widget (a plain stand-in in the tests)
    if (parser === undefined) {
      const t = typeof document !== 'undefined' && document.createElement ? document.createElement('template') : null;
      parser = t && (t as HTMLTemplateElement).content?.childNodes ? (t as HTMLTemplateElement) : null; // (a real template only: not a stand-in page)
    }
    if (!parser || !el.firstChild || !el.childNodes || typeof el.replaceChildren !== 'function') {
      el.innerHTML = html;
      return;
    }
    parser.innerHTML = html;
    const next = parser.content;
    if (sameShape(el, next)) patch(el, next);
    else el.innerHTML = html;
    parser.innerHTML = '';
  }
  function sameShape(a: Node, b: Node): boolean {
    const x = a.childNodes,
      y = b.childNodes;
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) {
      const p = x[i],
        q = y[i];
      if (p.nodeType !== q.nodeType) return false;
      if (p.nodeType === 1) {
        const e = p as Element,
          f = q as Element;
        if (e.namespaceURI !== f.namespaceURI || e.tagName !== f.tagName || !sameShape(e, f)) return false;
      } else if (p.nodeType !== 3) return false; // (comments and the like: written whole)
    }
    return true;
  }
  function patch(a: Node, b: Node) {
    const x = a.childNodes,
      y = b.childNodes;
    for (let i = 0; i < x.length; i++) {
      const p = x[i],
        q = y[i];
      if (p.nodeType === 3) {
        if ((p as Text).data !== (q as Text).data) (p as Text).data = (q as Text).data;
        continue;
      }
      const e = p as Element,
        f = q as Element;
      // (what the fit added to an element, such as its own size, goes, as it would with a new element: the fit that follows sets it again)
      for (const at of [...e.attributes]) if (!f.hasAttribute(at.name)) e.removeAttribute(at.name);
      for (const at of f.attributes) if (e.getAttribute(at.name) !== at.value) e.setAttribute(at.name, at.value);
      patch(e, q);
    }
  }
  function fitValue(n: any, out = n?.out || {}) {
    // any: a mounted widget node
    view().fit(n, out, { refit: () => schedule(n) });
  }
  function schedule(n: any) {
    // any: a mounted widget node
    if (n.disposed || n.raf != null || typeof requestAnimationFrame === 'undefined') return;
    n.raf = requestAnimationFrame(() => {
      n.raf = null;
      if (!n.disposed && n.el.isConnected) protect(n, () => fitValue(n));
    });
  }
  function dispose(nodes: any) {
    // any: the mounted nodes of a canvas (an array that also keeps disposed, update ...)
    if (!nodes || nodes.disposed) return;
    nodes.disposed = true;
    for (const n of nodes) {
      n.disposed = true;
      n.observer?.disconnect();
      if (n.raf != null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(n.raf);
      n.raf = null;
    }
  }
  function build(canvas: any, layout: any, lanes: number, o: any = {}) {
    // any: the canvas element (it keeps its mounted nodes); any: the layout, as WidgetView.mount takes it; any: the options passed on to WidgetView.mount
    dispose(mounted.get(canvas));
    const nodes: any[] = []; // any: mounted widget nodes (WidgetView.mount)
    mounted.set(canvas, nodes);
    canvas.innerHTML = '';
    canvas.style.aspectRatio = `${layout.ratioW} / ${layout.ratioH}`;
    canvas.style.width = `min(100%, calc((100vh - ${o.maxH ?? 190}px) * ${layout.ratioW / layout.ratioH}))`;
    const back = Backdrop.node(layout);
    if (back) canvas.appendChild(back);
    if (typeof WidgetThemes !== 'undefined') WidgetThemes.canvas(canvas, layout);
    for (const w of layout.widgets) {
      const d = Widgets.def(w.type);
      if (!d || (d.perLane && w.lane >= lanes)) continue; // (a kind this app does not have, from an older or another app's layout, is left out)
      const n = view().mount(canvas, w, layout);
      nodes.push(n);
      // One observer per frame, shared by every adapter; callbacks never size
      // synchronously inside ResizeObserver delivery.
      if (typeof ResizeObserver !== 'undefined') {
        n.observer = new ResizeObserver(() => schedule(n));
        n.observer.observe(n.el);
      }
    }
    Object.defineProperties(nodes, {
      update: { value: (S: any, tm: SF.PaintTimer | null | undefined) => paint(nodes, S, tm) }, // any: the live race state (Timing's frame, untyped)
      resize: { value: () => nodes.forEach(n => schedule(n)) },
      dispose: { value: () => dispose(nodes) }
    });
    return nodes;
  }
  // (audit 2026-11, speed) drawNode writes; what it returns measures and fits. paint() writes every widget first and fits them all after, so the
  // page is laid out once for the fitting, not once per widget. The theme is read once per paint.
  function drawNode(n: any, S: any, tm: SF.PaintTimer | null | undefined, theme: string | null | undefined) {
    // any: a mounted widget node; any: the live race state (Timing's frame, untyped)
    const t0 = tm ? tm.now() : 0,
      L = n.last;
    const inputKey = n.w.designRules?.length ? null : Timing.contentKey?.(n.w, S);
    const out = inputKey != null && inputKey === n.inputKey && n.out ? n.out : Timing.content(n.w, S);
    const themeKey = theme !== undefined ? theme : Frame.themeKey?.() || '';
    const contentChanged = !L || L[0] !== out.html;
    const appearanceChanged =
      !L || L[1] !== out.color || L[2] !== out.bg || n.themeKey !== themeKey || L[3] !== JSON.stringify(out.designRule);
    if (!contentChanged) view().updateComponents?.(n, out);
    if (!contentChanged && !appearanceChanged && !n.error) {
      if (tm) tm.add(n.w.type, tm.now() - t0, 0, 0);
      return;
    }
    const t1 = tm ? tm.now() : 0;
    if (contentChanged) setHtml(n.val, out.html);
    if (appearanceChanged || n.error) {
      n.el.style.color = out.color || n.base.color || 'var(--ink)';
      // (a colour of the widget's own: a theme's gradient text stands back for it)
      if (out.color && out.color !== 'var(--ink)') n.el.setAttribute?.('data-wt-tint', '1');
      else n.el.removeAttribute?.('data-wt-tint');
      Object.assign(n.el.style, Frame.style(out.bg || n.base.bg, n.w, 'var(--line)', n.layout, Widgets.U));
      n.el.style.setProperty?.('--wf', String(Frame.solidity(n.w, n.layout)));
    }
    const t2 = tm ? tm.now() : 0;
    const wasError = !!n.error; // (protect() clears it before the fit runs)
    return () => {
      const t3 = tm ? tm.now() : 0;
      finishNode(n, { out, L, contentChanged, appearanceChanged, inputKey, themeKey, wasError });
      if (tm) tm.add(n.w.type, t1 - t0, t2 - t1, tm.now() - t3);
    };
  }
  function finishNode(
    n: any, // any: a mounted widget node
    { out, L, contentChanged, appearanceChanged, inputKey, themeKey, wasError }: any // any: what drawNode worked out (Timing.content's output and the last drawing)
  ) {
    // Colours/control state do not rebuild SVG, images or compound child nodes.
    // (2.4.0 review, speed) a running timer: only digits changed in plain text whose font has equal-width digits, so the last fit still holds
    // and the forced layouts of a new fit are skipped. A resize or a font that loaded still fits again.
    const digitsOnly =
      contentChanged &&
      !appearanceChanged &&
      !wasError &&
      L &&
      n.val._sfDigitsFit != null &&
      n.val._sfDigitsFit === Frame.fontEpoch?.() &&
      view().kind(n.w) === 'text' &&
      !/[<&]/.test(out.html) &&
      !/[<&]/.test(L[0]) &&
      out.html.length === L[0].length &&
      out.html.replace(/\d/g, '0') === L[0].replace(/\d/g, '0');
    if ((contentChanged || appearanceChanged || wasError) && !digitsOnly) fitValue(n, out);
    else if (digitsOnly) view().updateComponents?.(n, out);
    // Only a fully successful update becomes the unchanged-output baseline.
    n.last = [out.html, out.color, out.bg, JSON.stringify(out.designRule)];
    n.out = out;
    n.inputKey = inputKey;
    n.themeKey = themeKey;
  }
  // (2026-12) a font loads when it is first used (a widget theme's: Titillium Web, Courier Prime): every canvas then draws and fits its
  // widgets again on its next paint, also the ones whose value did not change (a flag, a header), so none keeps a size measured before
  let fontLoads = 0;
  if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => fontLoads++);
  function paint(nodes: any, S: any, tm?: SF.PaintTimer | null) {
    // any: the mounted nodes of a canvas; any: the live race state (Timing's frame, untyped)
    if (!nodes || nodes.disposed) return;
    if (nodes._sfFonts !== fontLoads) {
      if (nodes._sfFonts !== undefined)
        nodes.forEach?.((n: { last: unknown; inputKey?: unknown }) => ((n.last = null), (n.inputKey = undefined)));
      nodes._sfFonts = fontLoads;
    }
    const frame = Timing.beginFrame ? Timing.beginFrame(S) : S,
      theme = Frame.themeKey?.() || '',
      fits: [unknown, () => void][] = [];
    nodes.forEach((n: any) =>
      // any: a mounted widget node
      protect(n, () => {
        const fit = drawNode(n, frame, tm, theme);
        if (fit) fits.push([n, fit]);
      })
    );
    fits.forEach(([n, fit]) => protect(n, fit));
    nodes.forEach((n: { el: HTMLElement; w: SF.Widget }) => Frame.readable?.(n.el, n.w)); // (on the background those marks give)
  }
  return { build, paint, fitValue, dispose, setHtml };
})();
if (typeof module !== 'undefined') module.exports = LiveCanvas;
