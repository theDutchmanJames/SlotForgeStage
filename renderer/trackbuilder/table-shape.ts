(function (root: any, factory: () => unknown) {
  // any: the page's global object, given TableShape
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TableShape = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function shape(raw: any, l: number, w: number) {
    // any: imported file (a table shape), checked below
    if (raw === undefined) return undefined;
    if (
      !raw ||
      Array.isArray(raw) ||
      Object.keys(raw).some(k => !['type', 'corner', 'cutoutLengthMm', 'cutoutWidthMm'].includes(k)) ||
      raw.type !== 'l' ||
      !['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(raw.corner)
    )
      throw Error('Choose a supported L-table shape and cut-out corner.');
    if (
      !Number.isFinite(raw.cutoutLengthMm) ||
      raw.cutoutLengthMm < 10 ||
      raw.cutoutLengthMm > l - 10 ||
      !Number.isFinite(raw.cutoutWidthMm) ||
      raw.cutoutWidthMm < 10 ||
      raw.cutoutWidthMm > w - 10
    )
      throw Error('The cut-out and both remaining table legs must be at least 10 mm wide.');
    return { type: 'l', corner: raw.corner, cutoutLengthMm: raw.cutoutLengthMm, cutoutWidthMm: raw.cutoutWidthMm };
  }
  function polygon(g: SF.TableGuide) {
    const l = g.lengthMm,
      w = g.widthMm,
      s = shape(g.shape, l, w);
    let points = s
      ? [
          [0, 0],
          [l - s.cutoutLengthMm, 0],
          [l - s.cutoutLengthMm, s.cutoutWidthMm],
          [l, s.cutoutWidthMm],
          [l, w],
          [0, w]
        ]
      : [
          [0, 0],
          [l, 0],
          [l, w],
          [0, w]
        ];
    if (s) {
      if (s.corner.endsWith('left')) points = points.map(([x, y]) => [l - x, y]);
      if (s.corner.startsWith('bottom')) points = points.map(([x, y]) => [x, w - y]);
    }
    return points.map(([x, y]) => [x + g.x, y + g.y]);
  }
  const path = (g: SF.TableGuide) =>
    'M ' +
    polygon(g)
      .map(p => p.join(' '))
      .join(' L ') +
    ' Z';
  function contains(g: SF.TableGuide, p: number[], tol = 1e-7) {
    const x = p[0] - g.x,
      y = p[1] - g.y;
    if (x < -tol || y < -tol || x > g.lengthMm + tol || y > g.widthMm + tol) return false;
    const s = g.shape;
    if (!s) return true;
    const xx = s.corner.endsWith('right') ? g.lengthMm - x : x,
      yy = s.corner.startsWith('bottom') ? g.widthMm - y : y;
    return !(xx < s.cutoutLengthMm - tol && yy < s.cutoutWidthMm - tol);
  }
  function distanceSegment(p: number[], a: number[], b: number[]) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function clearance(g: SF.TableGuide, p: number[]) {
    const poly = polygon(g),
      d = Math.min(...poly.map((a, i) => distanceSegment(p, a, poly[(i + 1) % poly.length])));
    return contains(g, p) ? d : -d;
  }
  function fits(g: SF.TableGuide, points: number[][], closed = false, margin = 0) {
    if (points.some(p => clearance(g, p) < margin - 0.1)) return false;
    const poly = polygon(g);
    for (let i = 1; i < points.length + (closed ? 1 : 0); i++) {
      const a = points[i - 1],
        b = points[i % points.length],
        cuts = [0, 1];
      for (const v of poly)
        for (let axis = 0; axis < 2; axis++) {
          const t = (v[axis] - a[axis]) / (b[axis] - a[axis]);
          if (t > 0 && t < 1) cuts.push(t);
        }
      cuts.sort((a, b) => a - b);
      for (let j = 1; j < cuts.length; j++) {
        const t = (cuts[j - 1] + cuts[j]) / 2,
          p = a.map((v, k) => v + (b[k] - v) * t);
        if (!contains(g, p, 0.1)) return false;
      }
      if (margin) for (const v of poly) if (distanceSegment(v, a, b) < margin - 0.1) return false;
    }
    return true;
  }
  function resized(g: SF.TableGuide, l: number, w: number) {
    if (g.shape) {
      l = Math.max(20, l);
      w = Math.max(20, w);
    }
    return {
      ...g,
      lengthMm: l,
      widthMm: w,
      ...(g.shape
        ? {
            shape: {
              ...g.shape,
              cutoutLengthMm: Math.max(10, Math.min(l - 10, (g.shape.cutoutLengthMm * l) / g.lengthMm)),
              cutoutWidthMm: Math.max(10, Math.min(w - 10, (g.shape.cutoutWidthMm * w) / g.widthMm))
            }
          }
        : {})
    };
  }
  const description = (g: SF.TableGuide) =>
    g.shape
      ? 'L-shaped table · ' +
        g.lengthMm +
        ' × ' +
        g.widthMm +
        ' mm; ' +
        g.shape.corner +
        ' cut-out ' +
        g.shape.cutoutLengthMm +
        ' × ' +
        g.shape.cutoutWidthMm +
        ' mm'
      : g.lengthMm + ' × ' + g.widthMm + ' mm';
  return { shape, polygon, path, contains, clearance, fits, resized, description };
});
