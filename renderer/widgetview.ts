// One presentation/layout contract for live widgets, previews and embedded cells.
// Adapters own content layout, Frame owns appearance and safe text geometry.
const WidgetViewLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): Widgets, Frame and the other modules are read from it by name
  const get = (name: string) => root[name];
  const esc = (value: string | null | undefined) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      c =>
        (
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
          }) as Record<string, string>
        )[c]
    );
  function kind(w: SF.WidgetViewNode['w']) {
    return get('Widgets').layoutOfWidget(w);
  }
  // (l: the layout, for its widget theme)
  function classes(w: SF.Widget, l?: SF.WidgetLayout | null) {
    const W = get('Widgets');
    return (l ? get('WidgetThemes')?.classOf(w, l) || '' : '') + W.alignClassOf(w);
  }
  function style(w: SF.Widget, l: SF.WidgetLayout) {
    const W = get('Widgets'),
      F = get('Frame'),
      d = W.def(w.type),
      U = W.U,
      H = W.heightOf(l),
      c = W.colorsOf(w, l);
    const stripe = F.laneStripe(w, l, W.laneBackgroundOf(w, l), U);
    const radius = F.corner(w, l, U);
    return `left:${(w.x! / U) * 100}%;top:${(w.y! / H) * 100}%;width:${(w.w / U) * 100}%;height:${(w.h / H) * 100}%;font-size:${(w.textSize || d.textSize) / 10}cqw;color:${W.cssVal(c.color) || 'var(--ink)'};${F.css(c.bg, w, 'var(--line)', l, U)};--wf:${F.solidity(w, l)};${radius ? 'border-radius:' + radius + ';' : ''}${stripe?.css || ''}`;
  }
  function html(w: SF.Widget, l: SF.WidgetLayout, content: string, { extraClass = '', attributes = '', decoration = '' } = {}) {
    const W = get('Widgets'),
      F = get('Frame'),
      stripe = F.laneStripe(w, l, W.laneBackgroundOf(w, l), W.U);
    const T = get('WidgetThemes');
    return `<div class="lw${extraClass}${classes(w, l)}${stripe?.cls || ''}" ${attributes}${T ? T.attrText(w, l) : ''} style="${style(w, l)}${T ? T.styleText(w, l) : ''}">${W.showTitleOf(w) ? `<span class="lw-title" style="${W.titleStyleOf(w)}">${esc(W.titleOf(w))}</span>` : ''}<span class="lw-val" style="${W.valueStyleOf(w)}">${content}</span>${decoration}</div>`;
  }
  function mount(canvas: HTMLElement, w: SF.Widget, l: SF.WidgetLayout) {
    const W = get('Widgets'),
      F = get('Frame'),
      el = root.document.createElement('div'),
      val = root.document.createElement('span');
    el.className = 'lw live' + classes(w, l);
    val.className = 'lw-val';
    el.style.cssText = style(w, l);
    get('WidgetThemes')?.apply(el, w, l);
    val.style.cssText = W.valueStyleOf(w);
    let tit = null;
    if (W.showTitleOf(w)) {
      tit = root.document.createElement('span');
      tit.className = 'lw-title';
      tit.textContent = W.titleOf(w);
      tit.style.cssText = W.titleStyleOf(w);
      el.appendChild(tit);
    }
    const stripe = F.laneStripe(w, l, W.laneBackgroundOf(w, l), W.U);
    if (stripe.cls) {
      el.className += stripe.cls;
      el.style.setProperty('--lane-stripe', stripe.color);
      el.style.setProperty('--lane-size', stripe.size);
    }
    el.appendChild(val);
    canvas.appendChild(el);
    return { w, el, val, tit, layout: l, base: W.colorsOf(w, l), last: null };
  }
  const adapters = {
    text: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'text' }),
    composition: (n: SF.WidgetViewNode) => get('Frame').fit(n.el, { ...n.w, layoutKind: 'composition' }),
    // Media size their own content with CSS/viewBox.
    media: () => {}
  };
  // Embedded components share the host's paint/fit lifecycle. Weak keys keep state
  // scoped to mounted DOM; removing a composition needs no timer cleanup.
  const componentCells = new WeakMap();
  function paintComponent(cell: SF.WidgetComponentCell) {
    const { el, val, descriptor } = cell;
    if (!el.isConnected || !el.clientWidth || !el.clientHeight) return;
    const out = descriptor!.render({ width: el.clientWidth, height: el.clientHeight });
    if (cell.html !== out.html) {
      val.innerHTML = out.html;
      cell.html = out.html;
    }
  }
  function updateComponents(n: Pick<SF.WidgetViewNode, 'val'>, out: { components?: SF.WidgetComponentDescriptor[] } = {}) {
    if (!out.components?.length) return;
    const descriptors = new Map<string, SF.WidgetComponentDescriptor>(
      out.components.map((d): [string, SF.WidgetComponentDescriptor] => [d.id, d])
    );
    n.val.querySelectorAll('[data-wc-component]').forEach((el: HTMLElement) => {
      const descriptor = descriptors.get(el.dataset.wcComponent!);
      if (!descriptor) return;
      const val = el.querySelector(':scope > .lw-val');
      if (!val) return;
      let cell = componentCells.get(el);
      if (!cell) {
        cell = { el, val };
        componentCells.set(el, cell);
      }
      cell.descriptor = descriptor;
      paintComponent(cell);
    });
  }
  function fit(
    n: SF.WidgetViewNode,
    out: { components?: SF.WidgetComponentDescriptor[] } = {},
    o: { cell?: boolean; refit?: unknown } = {}
  ) {
    if (!n?.val?.style || !n.el?.classList) return;
    if (!o.cell) get('Frame').present(n.el, n.w, n.layout, out, o.refit);
    if (!o.cell) get('Frame').fitTitle?.(n.el, n.w);
    const result = (adapters as Record<string, (n: SF.WidgetViewNode) => unknown>)[kind(n.w)](n);
    updateComponents(n, out);
    if (!o.cell) get('Frame').readable?.(n.el, n.w);
    return result;
  }
  // A row/component only needs fit options, not pictures or a second copy of a
  // composition. These attributes retain its identity through HTML generation.
  function attributes(w: SF.WidgetViewNode['w']) {
    const opt = {};
    for (const key of ['style', 'look', 'gaugeScale', 'pictureScale'])
      if (w.opt?.[key] !== undefined) (opt as Record<string, unknown>)[key] = w.opt[key];
    return `data-wv-type="${esc(w.type)}" data-wv-fit="${esc(JSON.stringify({ opt, composition: !!w.opt?.composition, typography: w.typography }))}"`;
  }
  function fitCell(el: HTMLElement, parent: { typography?: SF.WidgetTypography } = {}) {
    const val = el?.querySelector?.(':scope > .lw-val');
    if (!val || !el.clientWidth) return;
    let saved: any = {}; // any: parsed JSON (data-wv-fit), read with a fallback for every field
    try {
      saved = JSON.parse(el.dataset.wvFit || '{}');
    } catch {
      /* older markup */
    }
    val.style.fontSize = '';
    const size = parseFloat(root.getComputedStyle(val).fontSize) || 20;
    const w = {
      type: el.dataset.wvType || 'text',
      w: el.clientWidth,
      opt: saved.opt || {},
      typography: saved.typography ||
        parent.typography || {
          mode: 'manual',
          valueSize: size,
          minSize: 11,
          shrink: true
        }
    };
    if (saved.composition) w.opt.composition = true;
    fit({ el, val, w, layout: {} }, {}, { cell: true });
    const cell = componentCells.get(el);
    if (cell) paintComponent(cell);
  }
  const api = {
    kind,
    classes,
    style,
    html,
    mount,
    fit,
    fitCell,
    attributes,
    updateComponents,
    adapters
  };
  root.WidgetView = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetView: typeof WidgetViewLib;
