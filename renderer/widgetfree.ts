// Geometry uses percentages of a parent canvas; editing never changes race data.
const WidgetFreeLib = (function (root: any) {
  // any: globalThis, given its global by name (or this, out of a module)
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const number = (v: unknown, d: number) => (v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : d);
  const round = (v: number) => Math.round(v * 10000) / 10000;
  function rect(raw: any = {}) {
    // any: a frame as stored (any value): each number is checked
    raw = raw && typeof raw === 'object' ? raw : {};
    const w = clamp(number(raw.w, 45), 1, 100),
      h = clamp(number(raw.h, 25), 1, 100);
    return { x: round(clamp(number(raw.x, 5), 0, 100 - w)), y: round(clamp(number(raw.y, 5), 0, 100 - h)), w: round(w), h: round(h) };
  }
  function bounds(nodes: any[]) {
    // any: frames, or nodes with their frame (rect reads either)
    const a = nodes.map((n: any) => rect(n.frame || n)), // any: a frame, or a node with its frame
      x = Math.min(...a.map((r: SF.FreeFrame) => r.x)),
      y = Math.min(...a.map((r: SF.FreeFrame) => r.y));
    return { x, y, w: Math.max(...a.map((r: SF.FreeFrame) => r.x + r.w)) - x, h: Math.max(...a.map((r: SF.FreeFrame) => r.y + r.h)) - y };
  }
  function move(frames: SF.FreeFrame[], dx: number, dy: number) {
    const b = bounds(frames);
    dx = clamp(dx, -b.x, 100 - b.x - b.w);
    dy = clamp(dy, -b.y, 100 - b.y - b.h);
    return frames.map((r: SF.FreeFrame) => ({ ...r, x: round(r.x + dx), y: round(r.y + dy) }));
  }
  function resize(r: SF.FreeFrame, handle: string, dx: number, dy: number, minW = 1, minH = 1) {
    let l = r.x,
      t = r.y,
      right = r.x + r.w,
      bottom = r.y + r.h;
    if (handle.includes('w')) l = clamp(l + dx, 0, right - minW);
    if (handle.includes('e')) right = clamp(right + dx, l + minW, 100);
    if (handle.includes('n')) t = clamp(t + dy, 0, bottom - minH);
    if (handle.includes('s')) bottom = clamp(bottom + dy, t + minH, 100);
    return { x: round(l), y: round(t), w: round(right - l), h: round(bottom - t) };
  }
  function snap(r: SF.FreeFrame, others: SF.FreeFrame[], grid = 2, tx = 1, ty = 1, handle = '') {
    const out = { ...r },
      guides = {};
    for (const [axis, size, tol] of [
      ['x', 'w', tx],
      ['y', 'h', ty]
    ] as [string, string, number][]) {
      const start = axis === 'x' ? 'w' : 'n',
        end = axis === 'x' ? 'e' : 's';
      if (handle && !handle.includes(start) && !handle.includes(end)) continue;
      const factors = handle ? [handle.includes(start) ? 0 : 1] : [0, 0.5, 1],
        targets = [0, 50, 100, ...others.flatMap((o: SF.FreeFrame) => [o[axis], o[axis] + o[size] / 2, o[axis] + o[size]])];
      let best = null;
      for (const f of factors)
        for (const t of targets) {
          const delta = t - (r[axis] + r[size] * f);
          if (Math.abs(delta) <= tol && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, target: t };
        }
      const delta =
        best?.delta ??
        (grid > 0
          ? Math.round((r[axis] + (handle && handle.includes(end) ? r[size] : 0)) / grid) * grid -
            (r[axis] + (handle && handle.includes(end) ? r[size] : 0))
          : 0);
      if (handle) {
        if (handle.includes(start)) {
          out[axis] += delta;
          out[size] -= delta;
        } else out[size] += delta;
      } else out[axis] += delta;
      if (best) (guides as Record<string, number>)[axis] = best.target;
    }
    return { frame: rect(out), guides };
  }
  function group(parent: SF.FreeGroup, ids: string[], id: string) {
    const nodes = parent.children.filter((n: SF.FreeNode) => ids.includes(n.id));
    if (nodes.length < 2 || nodes.some((n: SF.FreeNode) => n.locked)) return null;
    const b = bounds(nodes),
      index = Math.max(...nodes.map((n: SF.FreeNode) => parent.children.indexOf(n)));
    const g = {
      id,
      kind: 'free',
      label: 'Group',
      frame: b,
      children: nodes.map((n: SF.FreeNode) => ({
        ...n,
        frame: {
          x: ((n.frame.x - b.x) / b.w) * 100,
          y: ((n.frame.y - b.y) / b.h) * 100,
          w: (n.frame.w / b.w) * 100,
          h: (n.frame.h / b.h) * 100
        }
      }))
    };
    parent.children.splice(index + 1, 0, g);
    parent.children = parent.children.filter((n: SF.FreeNode) => !ids.includes(n.id));
    return g;
  }
  function ungroup(parent: SF.FreeGroup, node: SF.FreeGroup) {
    if (node.kind !== 'free' || node.locked || node.children.some((n: SF.FreeNode) => n.locked)) return false;
    const b = node.frame,
      k = parent.children.indexOf(node);
    const kids = node.children.map((n: SF.FreeNode) => ({
      ...n,
      frame: rect({
        x: b.x + (n.frame.x / 100) * b.w,
        y: b.y + (n.frame.y / 100) * b.h,
        w: (n.frame.w / 100) * b.w,
        h: (n.frame.h / 100) * b.h
      })
    }));
    parent.children.splice(k, 1, ...kids);
    return kids;
  }
  function align(nodes: SF.FreeNode[], how: string) {
    if (!nodes.length || nodes.some((n: SF.FreeNode) => n.locked)) return;
    const b = nodes.length === 1 ? { x: 0, y: 0, w: 100, h: 100 } : bounds(nodes);
    for (const n of nodes) {
      const r = n.frame;
      if (how === 'left') r.x = b.x;
      if (how === 'center') r.x = b.x + (b.w - r.w) / 2;
      if (how === 'right') r.x = b.x + b.w - r.w;
      if (how === 'top') r.y = b.y;
      if (how === 'middle') r.y = b.y + (b.h - r.h) / 2;
      if (how === 'bottom') r.y = b.y + b.h - r.h;
      n.frame = rect(r);
    }
  }
  function selected(doc: unknown, ui: SF.FreeUi, C: SF.FreeFinder): { nodes: SF.FreeNode[]; parent: SF.FreeGroup | null } {
    const hit = C.find(doc, ui.selected);
    if (!hit?.parent || hit.parent.kind !== 'free') return { nodes: [], parent: null };
    const ids = ui.multi?.includes(ui.selected) ? ui.multi : [ui.selected];
    return { parent: hit.parent, nodes: hit.parent.children.filter((n: SF.FreeNode) => ids.includes(n.id)) };
  }
  function attach(
    target: HTMLElement,
    doc: unknown,
    ui: SF.FreeUi,
    C: SF.FreeFinder,
    onChange: () => void,
    onSelect: () => void,
    fit: () => void
  ) {
    let drag: SF.FreeDrag | null = null,
      raf = 0,
      pending: { x: number; y: number; alt: boolean } | null = null;
    target.tabIndex = 0;
    target.setAttribute('aria-label', 'Widget canvas. Drag elements, resize with handles, or use arrow keys.');
    const element = (id: string) => target.querySelector(`[data-wc-id="${id}"]`);
    const layer = document.createElement('div');
    layer.className = 'wc-selection-layer';
    target.appendChild(layer);
    function decorate(guides: Record<string, number> = {}, parent: SF.FreeNode | null = null) {
      layer.innerHTML = '';
      const tr = target.getBoundingClientRect(),
        { nodes } = selected(doc, ui, C);
      for (const n of nodes) {
        const el = element(n.id);
        if (!el) continue;
        const r = el.getBoundingClientRect(),
          box = document.createElement('div');
        box.className = 'wc-selection' + (n.locked ? ' locked' : '');
        Object.assign(box.style, {
          left: r.left - tr.left + 'px',
          top: r.top - tr.top + 'px',
          width: r.width + 'px',
          height: r.height + 'px'
        });
        if (nodes.length === 1 && !n.locked)
          for (const dir of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
            const handle = document.createElement('span');
            handle.className = 'wc-handle wc-handle-' + dir;
            handle.dataset.wcHandle = dir;
            handle.dataset.wcOwner = n.id;
            handle.setAttribute('aria-label', 'Resize ' + dir);
            box.appendChild(handle);
          }
        layer.appendChild(box);
      }
      if (parent) {
        const r = element(parent.id)?.getBoundingClientRect();
        if (r)
          for (const [axis, value] of Object.entries<number>(guides)) {
            const guide = document.createElement('div');
            guide.className = 'wc-guide ' + axis;
            Object.assign(
              guide.style,
              axis === 'x'
                ? { left: r.left - tr.left + (r.width * value) / 100 + 'px', top: r.top - tr.top + 'px', height: r.height + 'px' }
                : { top: r.top - tr.top + (r.height * value) / 100 + 'px', left: r.left - tr.left + 'px', width: r.width + 'px' }
            );
            layer.appendChild(guide);
          }
      }
    }
    function setFrames(frames: SF.FreeFrame[]) {
      drag!.nodes.forEach((n: SF.FreeNode, i: number) => {
        n.frame = frames[i];
        const el = element(n.id);
        if (el) for (const k of ['x', 'y', 'w', 'h']) el.style.setProperty('--wc-' + k, n.frame[k] + '%');
      });
    }
    function apply() {
      raf = 0;
      if (!drag || !pending) return;
      const p = pending;
      pending = null;
      const dx = ((p.x - drag.x) * 100) / drag.rect.width,
        dy = ((p.y - drag.y) * 100) / drag.rect.height;
      let frames,
        guides = {};
      if (drag.handle) {
        let r = resize(
          drag.frames[0],
          drag.handle,
          dx,
          dy,
          Math.min(drag.frames[0].w, 1600 / drag.rect.width),
          Math.min(drag.frames[0].h, 1600 / drag.rect.height)
        );
        if (ui.snap !== false && !p.alt) {
          const sn = snap(r, drag.others, ui.grid ?? 2, 400 / drag.rect.width, 400 / drag.rect.height, drag.handle);
          r = resize(
            drag.frames[0],
            drag.handle,
            drag.handle.includes('w') ? sn.frame.x - drag.frames[0].x : sn.frame.x + sn.frame.w - drag.frames[0].x - drag.frames[0].w,
            drag.handle.includes('n') ? sn.frame.y - drag.frames[0].y : sn.frame.y + sn.frame.h - drag.frames[0].y - drag.frames[0].h,
            Math.min(drag.frames[0].w, 1600 / drag.rect.width),
            Math.min(drag.frames[0].h, 1600 / drag.rect.height)
          );
          guides = sn.guides;
        }
        frames = [r];
      } else {
        frames = move(drag.frames, dx, dy);
        if (ui.snap !== false && !p.alt) {
          const b = bounds(frames),
            sn = snap(b, drag.others, ui.grid ?? 2, 400 / drag.rect.width, 400 / drag.rect.height);
          frames = move(frames, sn.frame.x - b.x, sn.frame.y - b.y);
          guides = sn.guides;
        }
      }
      setFrames(frames);
      if (drag.handle) fit();
      decorate(guides, drag.parent);
    }
    function end(cancel = false) {
      if (!drag) return;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      if (!cancel && pending) apply();
      const old = drag;
      if (cancel) setFrames(old.frames);
      drag = null;
      pending = null;
      ui.dragging = false;
      try {
        target.releasePointerCapture(old.pointer);
      } catch {}
      const changed = !cancel && old.nodes.some((n: SF.FreeNode, i: number) => JSON.stringify(n.frame) !== JSON.stringify(old.frames[i]));
      if (changed) onChange();
      else onSelect();
    }
    target.onpointerdown = (e: PointerEvent) => {
      if (e.button !== 0 || drag) return;
      const handle = (e.target as Element).closest('[data-wc-handle]');
      let el = handle ? element(handle.dataset.wcOwner) : (e.target as Element).closest('[data-wc-id]');
      if (!el) return;
      let hit = C.find(doc, el.dataset.wcId),
        current = C.find(doc, ui.selected);
      if (
        !handle &&
        !e.altKey &&
        current?.node.kind === 'free' &&
        current.parent?.kind === 'free' &&
        C.find({ root: current.node }, hit?.node.id)
      )
        hit = current;
      if (hit?.parent?.kind !== 'free') return;
      e.preventDefault();
      e.stopPropagation();
      target.focus({ preventScroll: true });
      const same = selected(doc, ui, C);
      if ((e.shiftKey || e.ctrlKey || e.metaKey) && !handle) {
        const ids = same.parent === hit.parent ? same.nodes.map((n: SF.FreeNode) => n.id) : [];
        ui.multi = ids.includes(hit.node.id) ? ids.filter((id: string) => id !== hit.node.id) : [...ids, hit.node.id];
        ui.selected = ui.multi.at(-1) || hit.parent.id;
        decorate();
        onSelect();
        return;
      }
      if (!ui.multi?.includes(hit.node.id)) ui.multi = [hit.node.id];
      ui.selected = hit.node.id;
      const sel = selected(doc, ui, C);
      decorate();
      if (sel.nodes.some((n: SF.FreeNode) => n.locked)) {
        onSelect();
        return;
      }
      const pr = element(hit.parent.id).getBoundingClientRect();
      if (!pr.width || !pr.height) return;
      drag = {
        nodes: sel.nodes,
        parent: hit.parent,
        frames: sel.nodes.map((n: SF.FreeNode) => ({ ...n.frame })),
        others: hit.parent.children.filter((n: SF.FreeNode) => !sel.nodes.includes(n)).map((n: SF.FreeNode) => n.frame),
        handle: handle?.dataset.wcHandle || '',
        x: e.clientX,
        y: e.clientY,
        rect: pr,
        pointer: e.pointerId
      };
      ui.dragging = true;
      target.setPointerCapture(e.pointerId);
    };
    target.onpointermove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      pending = { x: e.clientX, y: e.clientY, alt: e.altKey };
      if (!raf) raf = requestAnimationFrame(apply);
    };
    target.onpointerup = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pointer) {
        e.preventDefault();
        e.stopPropagation();
        end();
      }
    };
    target.onpointercancel = () => end(true);
    target.onlostpointercapture = () => {
      if (drag) end(true);
    };
    // A completed drag must not bubble a second selection click into the editor.
    target.onclick = (e: MouseEvent) => {
      if ((e.target as Element).closest('[data-wc-handle]') || (e.target as Element).closest('.wc-free > .wc-block')) e.stopPropagation();
    };
    target.onkeydown = (e: KeyboardEvent) => {
      if (e.target !== target) return;
      if (e.key === 'Escape' && drag) {
        e.preventDefault();
        end(true);
        return;
      }
      const { nodes, parent } = selected(doc, ui, C);
      if (!nodes.length || nodes.some((n: SF.FreeNode) => n.locked) || drag) return;
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if ((arrows as Record<string, number[]>)[e.key]) {
        e.preventDefault();
        const r = element(parent!.id).getBoundingClientRect(),
          step = e.shiftKey ? 10 : 1,
          [x, y] = (arrows as Record<string, number[]>)[e.key],
          frames = move(
            nodes.map((n: SF.FreeNode) => n.frame),
            (x * step * 100) / r.width,
            (y * step * 100) / r.height
          );
        nodes.forEach((n: SF.FreeNode, i: number) => (n.frame = frames[i]));
        onChange();
      }
    };
    decorate();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (drag) {
        setFrames(drag.frames);
        drag = null;
        ui.dragging = false;
      }
      target.onpointerdown =
        target.onpointermove =
        target.onpointerup =
        target.onpointercancel =
        target.onlostpointercapture =
        target.onkeydown =
        target.onclick =
          null;
      layer.remove();
    };
  }
  const api = { rect, bounds, move, resize, snap, group, ungroup, align, selected, attach };
  if (typeof module !== 'undefined') module.exports = api;
  else root.WidgetFree = api;
  return api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
declare var WidgetFree: typeof WidgetFreeLib;
