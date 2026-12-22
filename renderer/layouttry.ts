// (2.4.0, SlotForgeRestyle.md "Try It"; SlotForge Stage) the Layout Editor tried with a sample run: a bar above the canvas plays a pair through the
// app's own drag session (dragsample.ts, WidgetPreview.play) from the call to the result, or shows it at a moment (prestage, staged, the tree, green,
// the finish, a red light, a breakout, a rerun), with a Full or a Pro tree, at 1x or a quarter of the speed; nothing is saved by it. Also the
// race setups that use the layout (a chip in the editor, a line on the cards), the widgets with words they do not know, and Delete that says what changes.
const LayoutTry = (() => {
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const ico = (n: string, size = 14) => (typeof Icons !== 'undefined' && Icons.has(n) ? Icons.svg(n, { size, stroke: 1.8 }) : '');
  const Sample: typeof DragSampleLib = typeof module !== 'undefined' ? require!('./dragsample.js') : DragSample;
  const MOMENTS = Sample.MOMENTS;
  const STILL = new Set(['finish', 'red', 'breakout', 'rerun']); // (the run is over: the result stands still)
  // the lanes a layout shows: a drag strip has two
  const lanesOf = (_d: SF.WidgetLayout) => 2;
  const STEP = 100; // (ms between two frames: the ambers of a Full tree are half a second apart)
  // ---- the sample run ----
  function start(ed: SF.LayoutEditing, o: Partial<SF.LayoutTryPlay> = {}) {
    ed.play = { t: 0, moment: 'called', lanes: 2, speed: 1, tree: 'full', running: true, ...(ed.play || {}), ...o };
    if (o.fresh) Object.assign(ed.play, { t: 0, moment: 'called', running: true });
    compute(ed);
  }
  function compute(ed: SF.LayoutEditing) {
    if (!ed.play || typeof WidgetPreview === 'undefined' || !WidgetPreview.play) return;
    const r = WidgetPreview.play({ drag: true, t: ed.play.t, moment: ed.play.moment, tree: ed.play.tree, layout: ed.draft });
    Object.assign(ed.play, { shared: r.shared, lap: r.lap, clock: r.clock, left: r.left });
  }
  // the shared state the widgets of the canvas read (null: the still sample of before)
  const shared = (ed: SF.LayoutEditing | null) => (ed && ed.play ? ed.play.shared || null : null);
  // a widget of a lane the strip does not have is shown faded, as the race leaves it out
  const off = (ed: SF.LayoutEditing | null, w: SF.Widget) =>
    !!(ed && ed.play && typeof Widgets !== 'undefined' && Widgets.def(w.type)?.perLane && (Number(w.lane) || 0) >= ed.play.lanes);
  // the moment button that is lit: the one chosen, or while the run plays the one it has come to
  const NOW: Record<string, string> = {
    called: 'called',
    prestage: 'prestage',
    staged: 'staged',
    tree: 'tree',
    running: 'green',
    result: 'finish'
  };
  const lit = (p: SF.LayoutTryPlay) => {
    if (['red', 'breakout', 'rerun'].includes(p.moment)) return p.moment;
    const f = p.shared as { drag?: SF.DragFrame } | undefined;
    return (f && f.drag && NOW[f.drag.state]) || p.moment;
  };
  function barHtml(ed: SF.LayoutEditing) {
    const p = ed.play;
    if (!p)
      return `<button type="button" class="lt-play" data-lt="start">${ico('lights')}<span>Try it</span></button><span class="lt-hint">Play a sample run on the canvas: the pair is called, stages, the tree, the pass, the result. Nothing is saved.</span>`;
    const seg = (key: string, list: (string | number)[][], on: string | number) =>
      `<span class="lt-seg" role="group">${list.map(([v, t]) => `<button type="button" data-lt-${key}="${v}" aria-pressed="${String(v) === String(on)}"${String(v) === String(on) ? ' class="on"' : ''}>${esc(t)}</button>`).join('')}</span>`;
    return `<button type="button" class="lt-play${p.running ? ' on' : ''}" data-lt="${p.running ? 'pause' : 'resume'}">${p.running ? '\u275a\u275a Pause' : '\u25b6 Play'}</button><span class="lt-clock" aria-live="off">${esc(p.clock)}</span><span class="lt-sep"></span>${seg('moment', MOMENTS, lit(p))}<span class="lt-sep"></span><span class="lt-k">Tree</span>${seg(
      'tree',
      [
        ['full', 'Full'],
        ['pro', 'Pro']
      ],
      p.tree || 'full'
    )}${seg(
      'speed',
      [
        [1, '1\u00d7'],
        [0.25, '\u00bc\u00d7']
      ],
      p.speed
    )}<button type="button" class="btn sm ghost lt-stop" data-lt="stop">Stop</button>`;
  }
  // (2.4.0) the numbers of a widget changed, nothing else (most frames of the sample race): the new numbers are written into the widget as it stands, so the
  // sizes its last fit set are kept and it is not measured again. -> false when anything else changed (then it is drawn and fitted afresh)
  const shapeOf = (h: string) => h.replace(/\d/g, '0');
  const nodesOf = (root: Element | DocumentFragment) => {
    const out = [],
      walk = root.ownerDocument.createTreeWalker(root, 5); // (elements and text)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) out.push(n);
    return out;
  };
  function patchDigits(val: HTMLElement, last: unknown, html: string) {
    if (typeof last !== 'string' || last.length !== html.length || shapeOf(last) !== shapeOf(html)) return false;
    const parse = (h: string) => {
      const t = val.ownerDocument.createElement('template');
      t.innerHTML = h;
      return nodesOf(t.content);
    };
    const live = nodesOf(val),
      a = parse(last),
      b = parse(html);
    if (live.length !== a.length || a.length !== b.length || live.some((n, i) => n.nodeName !== a[i].nodeName)) return false;
    for (let i = 0; i < b.length; i++) {
      if (b[i].nodeType === 3) {
        if ((a[i] as Text).data !== (b[i] as Text).data) (live[i] as Text).data = (b[i] as Text).data;
      } else
        for (const at of (b[i] as Element).attributes)
          if ((a[i] as Element).getAttribute(at.name) !== at.value) (live[i] as Element).setAttribute(at.name, at.value);
    }
    return true;
  }
  // a plain text whose last fit holds for any digits (a font with equal-width digits, as on the race screen) needs no new fit; the others are fitted again
  const fitHolds = (val: SF.FrameElement, w: SF.Widget) =>
    !(typeof WidgetView !== 'undefined' && WidgetView.kind?.(w) === 'text') ||
    (val._sfDigitsFit != null && typeof Frame !== 'undefined' && val._sfDigitsFit === Frame.fontEpoch?.());
  // a frame of the race: only the widgets whose content changed are painted, and only those whose shape or colour changed are fitted again
  function paintFrame(ed: SF.LayoutEditing) {
    const canvas = document.getElementById('canvas');
    if (!canvas || typeof previewOf !== 'function') return 0;
    const changed: HTMLElement[] = [],
      ctx = typeof editorPreviewContext === 'function' ? editorPreviewContext(ed) : null;
    canvas.querySelectorAll('.lw[data-i]').forEach((el: SF.LayoutTryWidgetElement): number | void => {
      const w = ed.draft.widgets[Number(el.dataset.i)],
        val = el.querySelector(':scope > .lw-val'),
        def = w && Widgets.def(w.type);
      if (!val || !def || def.button) return;
      // (one content() call gives the words and the colour; previewOf would make the same call for the words alone)
      const o =
          ctx && typeof WidgetPreview !== 'undefined' ? WidgetPreview.content({ ...w, lane: w.lane || 0, previewContext: ctx }) : null,
        html = o ? o.html : previewOf(def, w),
        look = o ? [o.color, o.bg, o.disabled].join('|') : ''; // (a car in the pits or under a penalty: the colour changes, the text may not)
      if (el._ltHtml === html && el._ltLook === look) return;
      const last = el._ltHtml,
        sameLook = el._ltLook === look;
      el._ltHtml = html;
      el._ltLook = look;
      if (sameLook && patchDigits(val, last, html) && fitHolds(val, w)) return;
      if (!sameLook && last === html) return changed.push(el); // (the colour alone)
      val.innerHTML = html;
      changed.push(el);
    });
    if (changed.length && typeof fitEditorWidgets === 'function') fitEditorWidgets(changed);
    return changed.length;
  }
  // the bar and its timer; refresh() draws the canvas again
  function mount({ ed, refresh, select }: { ed: SF.LayoutEditing; refresh: () => void; select: (i: number) => void }) {
    ed.ltSelect = select; // (a widget named in a warning: a click selects it)
    const bar = document.getElementById('e-try');
    if (!bar) return;
    const paint = () => {
      bar.innerHTML = barHtml(ed);
      bar.classList.toggle('on', !!ed.play);
    };
    const redraw = () => {
      compute(ed);
      paint();
      refresh();
    };
    paint();
    bar.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
      const b = ev.target.closest && ev.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      // (the buttons but Try it are drawn only while the sample race plays: ed.play is there)
      if (d.lt === 'start') start(ed, { fresh: true });
      if (d.lt === 'pause') ed.play!.running = false;
      if (d.lt === 'resume') {
        // (from a result: the run that led to it plays, from the start of its tree)
        if ((ed.play!.left ?? 1) <= 0) ed.play!.t = ['called', 'prestage', 'staged', 'tree', 'green'].includes(ed.play!.moment) ? 0 : -5000;
        ed.play!.running = true;
      }
      if (d.lt === 'stop') ed.play = null;
      if (d.ltMoment) {
        ed.play!.moment = d.ltMoment;
        ed.play!.t = 0;
        ed.play!.running = !STILL.has(d.ltMoment);
      }
      if (d.ltTree) ed.play!.tree = d.ltTree;
      if (d.ltSpeed) ed.play!.speed = Number(d.ltSpeed);
      redraw();
    };
    if (ed.playTimer) clearInterval(ed.playTimer);
    ed.playTimer = setInterval(() => {
      if (state.editing !== ed || !document.getElementById('e-try')) {
        clearInterval(ed.playTimer!); // (this timer: set before it first runs)
        ed.playTimer = null;
        return;
      }
      const p = ed.play;
      if (!p || !p.running || document.hidden) return;
      p.t += STEP * p.speed;
      if ((p.left ?? 0) < -6000) Object.assign(p, { t: 0, moment: ['red', 'breakout', 'rerun'].includes(p.moment) ? p.moment : 'called' }); // (the result has been up long enough: again from the call)
      if (['red', 'breakout', 'rerun'].includes(p.moment) && p.t > 0) p.running = false; // (at the result it stops)
      compute(ed);
      paint();
      paintFrame(ed);
    }, STEP);
    if (ed.play) redraw();
  }

  // ---- the widgets with words they do not know ----
  function warnHtml(ed: SF.LayoutEditing) {
    if (typeof LayoutCheck === 'undefined') return '';
    const sel = ed.sel || [],
      list = LayoutCheck.problems(ed.draft).filter(p => !sel.length || sel.includes(ed.draft.widgets[p.index]));
    if (!list.length) return '';
    const n = list.length;
    return `<b>⚠ ${sel.length ? 'This widget shows' : n === 1 ? '1 widget shows' : n + ' widgets show'} a word it does not know</b>${list
      .map(
        p =>
          `<p>${sel.length ? '' : `<button type="button" class="lt-pick" data-lt-pick="${p.index}">“${esc(p.title)}”${p.lane ? ` (lane ${p.lane})` : ''}</button>: `}${p.words
            .map(x => esc(LayoutCheck.advice(x, ed.draft.widgets[p.index].type)).replace(/\{(\w+)\}/g, '<code>{$1}</code>'))
            .join(' ')}</p>`
      )
      .join('')}`;
  }
  function refreshWarn(ed: SF.LayoutEditing, side: HTMLElement | null) {
    if (!side) return;
    let el = side.querySelector('#lt-warn');
    const html = warnHtml(ed);
    if (!html) return el && el.remove();
    if (!el) {
      el = document.createElement('div');
      el.id = 'lt-warn';
      el.className = 'lt-warn';
      el.setAttribute('role', 'status');
      el.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
        const b = ev.target.closest && ev.target.closest('[data-lt-pick]');
        if (b && ed.ltSelect) ed.ltSelect(Number(b.dataset.ltPick));
      };
      side.append(el);
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  const bad = (w: SF.Widget) => typeof LayoutCheck !== 'undefined' && LayoutCheck.unknownWords(w).length > 0;

  // ---- the race setups that use a layout ----
  let setupsP: Promise<SF.RaceSetup[]> | null = null,
    setupsAt = 0;
  function setups(fresh?: boolean) {
    if (!fresh && setupsP && Date.now() - setupsAt < 5000) return setupsP;
    setupsAt = Date.now();
    setupsP = Promise.resolve(api.list ? api.list('racesetups') : []).catch(() => []);
    return setupsP;
  }
  const SCREEN = { main: 'main screen', second: 'second display' };
  function usedLine(list: SF.LayoutTrySetupUse[]) {
    if (!list.length) return '<span class="lt-none">Not used by a race setup yet</span>';
    const names = [...new Set(list.map(u => u.id))].length;
    return `${ico('setup')}<b>Used by ${names} race ${names === 1 ? 'setup' : 'setups'}</b>${list
      .slice(0, 4)
      .map(u => `<span class="lt-pill">${esc(u.name)} · ${(SCREEN as Record<string, string>)[u.screen]}</span>`)
      .join('')}${list.length > 4 ? `<span class="lt-pill">+${list.length - 4}</span>` : ''}`;
  }
  // the chip in the editor: the race setups, each opens its form
  async function chip(ed: SF.LayoutEditing, host: HTMLElement | null) {
    if (!host || !ed.id) return;
    const list = LayoutCheck.usedBy(await setups(), ed.id);
    if (state.editing !== ed) return;
    host.querySelector('.lt-used')?.remove();
    const names = [...new Set(list.map(u => u.id))].length;
    host.insertAdjacentHTML(
      'afterbegin',
      `<details class="lt-used"><summary>${ico('setup')}${names ? `Used by ${names} race ${names === 1 ? 'setup' : 'setups'}` : 'Not used yet'}</summary><div class="lt-usedlist">${
        list.length
          ? list
              .map(
                u =>
                  `<button type="button" data-lt-setup="${esc(u.id)}"><b>${esc(u.name)}</b><small>${(SCREEN as Record<string, string>)[u.screen]}</small></button>`
              )
              .join('')
          : '<p>No race setup uses this layout. Choose it in a race setup, under Timing Page/Race Screen.</p>'
      }</div></details>`
    );
    host.querySelector('.lt-used').onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
      const b = ev.target.closest && ev.target.closest('[data-lt-setup]');
      if (!b) return;
      if (typeof MainBar !== 'undefined' && MainBar.leave && !(await MainBar.leave())) return;
      const rec = (await setups(true)).find(s => s.id === b.dataset.ltSetup);
      state.editing = null;
      state.tab = 'setup';
      state.setupSub = 'setups';
      await render();
      if (rec && typeof openForm === 'function') openForm('racesetups', rec);
    };
  }
  // the cards of the list: who uses each layout
  async function cards(box: HTMLElement, layouts: SF.LayoutListItem[]) {
    const all = await setups(true);
    layouts.forEach(l => {
      const el = box.querySelector(`[data-lt-used="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(l.id) : l.id}"]`);
      if (el) el.innerHTML = usedLine(LayoutCheck.usedBy(all, l.id));
    });
  }

  // (2.4.0) the chart designs and picture sets: the layouts and leaderboard rows that use each, filled in under its card
  async function uses(box: HTMLElement | null) {
    if (!box || !box.querySelectorAll || typeof LayoutCheck === 'undefined') return;
    const els = [...box.querySelectorAll('[data-lt-uses]')];
    if (!els.length) return;
    const read = (e: SF.Entity) => Promise.resolve(api.list ? api.list(e) : []).catch(() => []);
    const lists = await Promise.all([read('layouts'), read('rowdesigns')]);
    els.forEach(el => {
      if (el.isConnected !== false) el.innerHTML = LayoutCheck.usesLine(LayoutCheck.layoutsUsing(el.dataset.ltUses, lists));
    });
  }
  // ---- Delete: the race setups that use it, and what they use instead -> { instead } or null ----
  async function askDelete(l: SF.LayoutListItem, layouts: SF.LayoutListItem[]) {
    const all = await setups(true),
      used = LayoutCheck.usedBy(all, l.id);
    return new Promise<SF.LayoutTryDeleteAnswer | null>(resolve => {
      const d = document.createElement('dialog');
      d.className = 'appdlg lt-del';
      const others = layouts.filter(x => x.id !== l.id);
      d.innerHTML = `<h3>Delete “${esc(l.name)}”?</h3><div class="appdlg-body">${
        used.length
          ? `<p>These race setups use it. Choose what they show instead.</p><ul class="lt-dellist">${used.map(u => `<li><b>${esc(u.name)}</b><small>${(SCREEN as Record<string, string>)[u.screen]}</small></li>`).join('')}</ul>
        <label class="lt-instead">They use instead<select data-lt-instead><option value="">The default layout</option>${others.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>${used.some(u => u.screen === 'second') ? '<small class="lt-note">With the default layout, a second display shows the same as the main screen.</small>' : ''}`
          : '<p>No race setup uses it.</p>'
      }<p class="muted">This can't be undone.${used.length ? ' A backup is made first.' : ''}</p></div><div class="row appdlg-buttons"><button type="button" class="btn" data-lt-no>Keep it</button><button type="button" class="btn danger" data-lt-yes>${used.length ? 'Delete and use the default layout' : 'Delete'}</button></div>`;
      document.body.append(d);
      const sel = d.querySelector('[data-lt-instead]'),
        yes = d.querySelector('[data-lt-yes]');
      if (sel)
        sel.onchange = () => {
          const o = others.find(x => x.id === sel.value);
          yes.textContent = o ? `Delete and use “${o.name}”` : 'Delete and use the default layout';
        };
      const done = (v: SF.LayoutTryDeleteAnswer | null) => {
        d.close();
        d.remove();
        resolve(v);
      };
      d.addEventListener('cancel', ev => {
        ev.preventDefault();
        done(null);
      });
      d.querySelector('[data-lt-no]').onclick = () => done(null);
      yes.onclick = () => done({ instead: sel ? sel.value : '', setups: all, used });
      d.showModal();
      d.querySelector('[data-lt-no]').focus();
    });
  }
  // deletes the layout after asking; the race setups that use it are changed first (a backup before) -> true when it was deleted
  async function remove(l: SF.LayoutListItem, layouts: SF.LayoutListItem[]) {
    const a = await askDelete(l, layouts);
    if (!a) return false;
    const plan = LayoutCheck.deletePlan(a.setups, l.id, a.instead);
    if (plan.length && api.backupMake) {
      const r = await api
        .backupMake({ kind: 'safety', note: `Before deleting the layout ${l.name}` })
        .catch(e => ({ ok: false, error: e.message }));
      if (r && r.ok === false) {
        await Dialog.alert('The backup could not be made, so the layout is kept: ' + r.error);
        return false;
      }
    }
    for (const p of plan) await api.update('racesetups', p.id, p.patch);
    await api.remove('layouts', l.id);
    setupsP = null;
    return true;
  }
  return {
    MOMENTS,
    uses,
    paintFrame,
    patchDigits,
    lanesOf,
    start,
    compute,
    shared,
    off,
    barHtml,
    mount,
    warnHtml,
    refreshWarn,
    bad,
    usedLine,
    chip,
    cards,
    askDelete,
    remove,
    setups
  };
})();
if (typeof module !== 'undefined') module.exports = LayoutTry;
