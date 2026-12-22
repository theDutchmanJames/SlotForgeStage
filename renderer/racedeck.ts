// The Lane Desk (2.4.0, SlotForgeRestyle.md "Lane Desk"): everything under the widgets of the race screen as one desk.
// One card per lane holds what is for that car: its Lap / Pit / Call buttons and the Race Director's pads and menus (the lane card of
// LaneCards). A race column holds what is for the whole race: the Race Director's last action and Undo, the calls and the log. The wide
// table of the pit stops is a tab under the desk.
// Nothing is built twice: the existing panels are moved into place and keep their own handlers and updates. The Race Director box
// (#lcpanel, with its clicks delegated on it) is moved as a whole; CSS (display: contents) lets its parts sit in the desk's grid.
// Only on the race screen with the lane cards on (App Settings > Race Director); the folders setting and the Race Director page of other
// devices keep their folders.
const RaceDeckLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  const TABS: [string, string][] = []; // (the tabs of Timing were folders of the removed race systems and the pit stops; none is left, so the tab row stays hidden)
  let lastTab = ''; // (the tab that was open stays open for the next race of this app session)
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, text?: string) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const set = (e: HTMLElement | null | undefined, v: string) => {
    if (e && e.textContent !== v) e.textContent = v;
  };
  const show = (e: HTMLElement | null | undefined, on: unknown) => {
    if (e && e.hidden === !!on) e.hidden = !on;
  };
  function mount(host: unknown, o: SF.RaceDeckOptions) {
    if (typeof document === 'undefined' || typeof Element === 'undefined' || !(host instanceof Element)) return null;
    const dirPage = o.page === 'director', // (the Race Director page of Live Race: the same desk, its own buttons; every click there goes through the page)
      q = (s: string) => host.querySelector(s),
      folders = q(dirPage ? '#lv-dir' : '.rt-folders'),
      lc = q(dirPage ? '#dir-cards' : '#lcpanel');
    if (!folders || !lc) return null;
    const lanes = o.lanes;
    const deck = el('div', 'rdeck');
    deck.setAttribute('role', 'region');
    deck.setAttribute('aria-label', 'Race Control');
    deck.style.setProperty('--n', String(lanes.length));
    deck.dataset.n = String(lanes.length);
    const fTrack = q('[data-dirf="track"]'),
      fDir = q('[data-dirf="director"]');
    if (dirPage && fDir) fDir.before(deck);
    else folders.prepend(deck);
    folders.classList.add('rd-on');
    deck.dataset.page = dirPage ? 'director' : 'race';
    // the hint (press Start first), the Race Director box, and the track buttons when there is nothing to direct (a practice)
    const hint = q('#trkhint'),
      grid = q('#trackgrid');
    if (hint) folders.insertBefore(hint, deck);
    deck.appendChild(lc);
    if (grid) deck.appendChild(grid);
    show(fTrack, false);
    if (fDir) fDir.classList.add('rd-gone'); // (empty now; its hidden state still says whether there is anything to direct)

    // ---- the Control Strip: the race, its clock, then the tools that are there already ----
    const tools = q(dirPage ? '#lv-dir > .lv-ctl' : '#raceactive .rt-tools'),
      clock = el('span', 'rd-clock', '0:00');
    if (tools) {
      if (o.title) {
        const who = el('div', 'rd-race');
        who.append(el('b', null, o.title), el('span', null, o.sub || ''));
        tools.prepend(who, clock);
      } else tools.prepend(clock);
      tools.classList.add('rd-strip');
    }
    const clockText = (ms: unknown) => {
      const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000)),
        h = Math.floor(s / 3600),
        m = Math.floor((s % 3600) / 60),
        x = String(s % 60).padStart(2, '0');
      return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
    };

    // ---- the race column ----
    const box = (cls: string, title: string) => {
      const b = el('section', 'rd-box ' + cls),
        h = el('div', 'rd-bh');
      h.appendChild(el('b', null, title));
      b.appendChild(h);
      deck.appendChild(b);
      return { b, h };
    };
    const side: any = {}; // any: the race column's boxes
    // the calls that wait (Race Director page): the list in the race column, the Call button of a lane in its card
    const calls = dirPage ? q('#dir-calls') : null;
    if (calls) {
      side.calls = box('rd-calls', 'Calls');
      const card = calls.closest('.card');
      side.calls.b.appendChild(calls);
      if (card) card.classList.add('rd-gone');
    }
    // ---- the tabs under the desk ----
    const tabs = el('div', 'rd-tabs'),
      bar = el('div', 'rd-tabbar'),
      panes = el('div', 'rd-panes rd-sheet');
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Race details');
    tabs.append(bar, panes);
    deck.after(tabs);
    const tabList: { id: string; b: HTMLButtonElement; f: HTMLDetailsElement }[] = [];
    TABS.forEach(([id, label]) => {
      const f: HTMLDetailsElement | null = q(`[data-dirf="${id}"]`);
      if (!f) return;
      if (!f.id) f.id = 'fd-' + id;
      const b = el('button', 'rd-tab', label);
      b.type = 'button';
      b.id = 'rdt-' + id;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', f.id);
      b.dataset.rdTab = id;
      f.open = true;
      f.classList.add('rd-pane');
      f.setAttribute('role', 'tabpanel');
      f.setAttribute('aria-labelledby', b.id);
      bar.appendChild(b);
      panes.appendChild(f);
      tabList.push({ id, b, f });
    });
    const pick = (id: string) => {
      tabList.forEach(t => {
        const on = t.id === id;
        t.b.setAttribute('aria-selected', String(on));
        t.b.tabIndex = on ? 0 : -1;
        t.f.classList.toggle('rd-off', !on);
      });
      if (id) lastTab = id;
    };
    bar.addEventListener('click', (ev: MouseEvent) => {
      const b = (ev.target as HTMLElement).closest('[data-rd-tab]');
      if (b) pick(b.dataset.rdTab);
    });
    bar.addEventListener('pointerdown', () => bar.classList.remove('rd-kbd'));
    bar.addEventListener('keydown', (ev: KeyboardEvent) => {
      bar.classList.add('rd-kbd');
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return;
      const on = tabList.filter(t => !t.b.hidden),
        i = on.findIndex(t => t.b.getAttribute('aria-selected') === 'true');
      if (!on.length) return;
      const n = ev.key === 'Home' ? 0 : ev.key === 'End' ? on.length - 1 : (i + (ev.key === 'ArrowRight' ? 1 : -1) + on.length) % on.length;
      pick(on[n].id);
      on[n].b.focus();
      ev.preventDefault();
    });
    // (Race Director page) the Call button of a lane, in its card
    const callRows = new Map();
    const callRow = (lane: number) => {
      if (!dirPage) return null;
      if (callRows.has(lane)) return callRows.get(lane);
      const b = q(`[data-cmd="call"][data-lane="${lane}"]`);
      if (!b) return null;
      const r = el('div', 'rd-callrow');
      r.appendChild(b);
      callRows.set(lane, r);
      return r;
    };
    function update() {
      const usable = !!fDir && !fDir.hidden;
      deck.dataset.mode = usable ? 'desk' : 'track';
      if (o.elapsed) set(clock, clockText(o.elapsed()));
      show(lc, usable);
      if (grid) show(grid, !usable);
      // the Lap / Pit / Call buttons into the lane cards (again after the lane cards were drawn anew: a new layout of the pads)
      const trk = o.trkCards ? o.trkCards() : [];
      for (const lane of lanes) {
        const card = usable ? lc.querySelector(`.lc-card[data-lc-lane="${lane}"]`) : null,
          tc = trk.find((x: SF.RaceDeckTrackCard) => x.lane === lane);
        if (!card) {
          if (tc && grid && tc.card.parentNode !== grid) grid.appendChild(tc.card);
          continue;
        }
        if (!card.dataset.rdc) {
          card.dataset.rdc = '1';
          card.style.setProperty('--c', o.color(lane));
          card.classList.add('rd-lane');
        }
        const head = card.querySelector('.lc-head'),
          top = tc ? tc.card : callRow(lane);
        if (top && top.parentNode !== card) head.after(top);
        if (tc && tc.ret && tc.ret.parentNode !== head) head.appendChild(tc.ret); // (2.5.2: Retire car, DNF and Undo in the head of the lane card)
      }
      // the tabs: one for every folder that has something to show
      let open = '';
      tabList.forEach(x => {
        show(x.b, !x.f.hidden);
        if (!x.f.hidden && x.b.getAttribute('aria-selected') === 'true') open = x.id;
      });
      const vis = tabList.filter(x => !x.f.hidden);
      show(tabs, vis.length > 0);
      if (!open && vis.length) pick((vis.find(x => x.id === lastTab) || vis[0]).id);
    }

    pick('');
    return { update, pick, deck };
  }

  const api = { mount, TABS };
  root.RaceDeck = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceDeck: typeof RaceDeckLib;
