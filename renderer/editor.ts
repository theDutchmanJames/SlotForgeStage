// Race Setup tab: race setups and timing page layouts, plus the drag-and-drop layout editor.
const PRESETS = [
  ['16:9', 16, 9],
  ['16:10', 16, 10],
  ['4:3', 4, 3],
  ['21:9', 21, 9]
];
let editorKeyHandler: ((e: KeyboardEvent) => void) | null = null;
// The widget list and the settings panel stand beside the canvas, stay at the top of the window while the page scrolls, and scroll inside themselves when they are long.
// Their height is what the window has left from where they start (1.29.1): a panel as tall as the whole window that starts below the top bar would push the whole page past the bottom of the window, and the app got a scrollbar of its own.
const panelRoom = (windowH: number, top: number, below: number | null | undefined) =>
  Math.max(160, Math.floor(windowH - Math.max(8, top) - Math.max(8, below || 0))); // top: where the panels start in the window; below: the room the page keeps under them (its padding)
let panelFitWired = false;
function fitEditorWidgets(elements?: HTMLElement[]) {
  if (!state.editing) return;
  const ed = state.editing,
    canvas = document.getElementById('canvas');
  if (!canvas) return;
  // (2.4.0) every widget's box is measured first, before any is fitted: a widget's size does not follow what it shows (.canvas>.lw contain:size), so the
  // sizes hold through the fits, and the browser lays the canvas out once instead of once per widget
  const list = [...(elements || canvas.querySelectorAll('.lw[data-i]'))].filter(el => canvas.contains(el));
  for (const el of list) el._sfBox = { width: el.getBoundingClientRect().width, cw: el.clientWidth, ch: el.clientHeight };
  try {
    fitEach(ed, list);
  } finally {
    for (const el of list) el._sfBox = null;
  }
}
function fitEach(ed: SF.LayoutEditing, list: HTMLElement[]) {
  for (const el of list) {
    const w = ed.draft.widgets[Number(el.dataset.i)],
      val = el.querySelector(':scope > .lw-val');
    if (!w || !val) continue;
    if (w.opt?.composition) val.innerHTML = previewOf(Widgets.def(w.type), w);
    const preview = WidgetPreview.content({ ...w, previewContext: editorPreviewContext(ed) });
    WidgetView.fit({ el, val, w, layout: ed.draft }, preview || {}, {});
  }
}
let editorFitFrame: number | null = null,
  editorFitAll = false;
const editorFitElements = new Set<HTMLElement>();
function scheduleEditorFit(elements?: HTMLElement[]) {
  if (elements) elements.forEach((el: HTMLElement) => editorFitElements.add(el));
  else editorFitAll = true;
  if (editorFitFrame !== null) return;
  editorFitFrame = requestAnimationFrame(() => {
    editorFitFrame = null;
    const list = editorFitAll ? undefined : [...editorFitElements];
    editorFitAll = false;
    editorFitElements.clear();
    fitEditorWidgets(list);
  });
}
let widgetEditorResizeWired = false;
function fitPanels() {
  const main = typeof document !== 'undefined' && document.querySelector ? document.querySelector('.ed-main') : null;
  if (!main || !main.children) return;
  if (!(window.innerHeight > 0)) return;
  let below = 0; // the padding and margin under the editor, up to the page
  if (typeof getComputedStyle === 'function')
    for (let e = main, n = 0; e && e.parentElement && e !== document.body && n < 12; e = e.parentElement, n++) {
      const c = getComputedStyle(e);
      below += (parseFloat(c.paddingBottom) || 0) + (parseFloat(c.marginBottom) || 0) + (parseFloat(c.borderBottomWidth) || 0);
    }
  const narrow = window.innerWidth <= 900,
    room = panelRoom(window.innerHeight, main.getBoundingClientRect().top, below); // (in one column, under 900 px, the panels are part of the page: the style sheet's height stays)
  Array.from<HTMLElement>(main.children)
    .filter(x => x.classList && (x.classList.contains('ed-pal') || x.classList.contains('ed-side')))
    .forEach(x => {
      x.style.maxHeight = narrow ? '' : room + 'px';
    });
}
const clone = (x: unknown) => JSON.parse(JSON.stringify(x));
const knownWidgets = (list: unknown) => (Array.isArray(list) ? list : []).filter(w => w && Widgets.def(w.type)); // a widget type this version does not know (from a file of another version) is left out instead of breaking the editor
// (2.4.0 review) ...but it is kept aside and written back on save, so saving never deletes it
const unknownWidgets = (list: unknown) => (Array.isArray(list) ? list : []).filter(w => w && !Widgets.def(w.type));
const editorDirty = () => !!(state.editing && state.editing.dirty);
// Every editor that holds a draft in memory, with changes that are not saved (asked before the window closes, see main.js closeGuard)
function unsavedDrafts() {
  const out: string[] = [];
  const add = (ed: { dirty?: boolean } | false | null, name: string) => {
    if (ed && ed.dirty) out.push(name);
  };
  add(typeof state !== 'undefined' && state.editing, 'Layout editor');
  add(typeof audEd !== 'undefined' ? audEd : null, 'Audio set');
  add(typeof imgEd !== 'undefined' ? imgEd : null, 'Picture set');
  add(typeof wbEd !== 'undefined' ? wbEd : null, 'Widget');
  return out;
}

function editorLeave() {
  state.editing?.cancelGesture?.();
  if (editorKeyHandler) document.removeEventListener('keydown', editorKeyHandler);
  if (state.editing && state.editing.history) state.editing.history.dispose();
  editorKeyHandler = null;
  state.editing = null;
}

// Undo and redo: a remembered state is put back into the draft itself (the editor holds on to that object). The widgets that are new or different now
// are selected, so you see what came back (a deleted widget) or what moved back.
function restoreDraft(ed: SF.LayoutEditing, s: { draft: SF.WidgetLayout }) {
  const d = ed.draft,
    had = new Map();
  d.widgets.forEach((w: SF.Widget) => {
    const k = JSON.stringify(w);
    had.set(k, (had.get(k) || 0) + 1);
  });
  Object.keys(d).forEach(k => delete (d as unknown as Record<string, unknown>)[k]);
  Object.assign(d, s.draft);
  ed.sel = d.widgets.filter((w: SF.Widget) => {
    const k = JSON.stringify(w),
      n = had.get(k) || 0;
    if (n) {
      had.set(k, n - 1);
      return false;
    }
    return true;
  });
  ed.lastDup = null;
  ed.bgKey = null;
  ed.bgNode = null;
}
// typing in a text box has its own undo (the browser's); the other controls (a slider, a tick box, a colour) leave Ctrl+Z to the editor
const typingIn = (t: (Element & { type?: string }) | null) =>
  !!(
    t &&
    t.matches &&
    t.matches('input,textarea') &&
    !/^(checkbox|radio|range|color|button|submit|reset|file|image)$/.test(String(t.type || 'text'))
  );

// Undo and redo for the editors that hold one draft: Audio Settings, Image Settings and Widget Builder (ed is audEd, imgEd or wbEd, with its draft and dirty).
// Called every time the editor is drawn (after its HTML is in place): the steps themselves stay in ed.history, so they survive the redraws. p is the start of the
// ids of its buttons: p-undo, p-redo and p-msg. Returns mark() for a change that goes on (typing: a quiet moment ends the step) and step() for a single action.
let draftKeyHandler: ((e: KeyboardEvent) => void) | null = null;
function draftUndo(ed: SF.DraftEditor, p: string, redraw: () => void) {
  const byId = (id: string) => document.getElementById(id);
  const hist =
    ed.history ||
    (ed.history = Undo.create({
      clean: !ed.dirty,
      get: () => ({ draft: ed.draft }),
      apply: (s: { draft: Record<string, unknown> }) => {
        const d = ed.draft;
        Object.keys(d).forEach(k => delete d[k]);
        Object.assign(d, s.draft);
      }, // (put back into the draft itself: what the editor holds stays valid)
      onchange: () => {
        if (ed.syncUndo) ed.syncUndo();
      }
    }));
  ed.syncUndo = () => {
    const u = byId(p + '-undo'),
      r = byId(p + '-redo');
    if (u) u.disabled = !hist.canUndo();
    if (r) r.disabled = !hist.canRedo();
  };
  const say = (t: string) => {
    const m = byId(p + '-msg');
    if (m) m.textContent = t;
  };
  const go = (redo: boolean) => {
    if (!(redo ? hist.redo() : hist.undo())) {
      say(redo ? 'Nothing to redo.' : 'Nothing to undo.');
      return false;
    }
    ed.dirty = !hist.isClean();
    redraw();
    const m = byId(p + '-msg');
    if (m) m.textContent = redo ? 'Redone.' : 'Undone.';
    return true;
  };
  const u = byId(p + '-undo'),
    r = byId(p + '-redo');
  if (u) u.onclick = () => go(false);
  if (r) r.onclick = () => go(true);
  if (draftKeyHandler) document.removeEventListener('keydown', draftKeyHandler);
  draftKeyHandler = (e: KeyboardEvent) => {
    const key = String(e.key).toLowerCase();
    if (
      !(e.ctrlKey || e.metaKey) ||
      (key !== 'z' && key !== 'y') ||
      typingIn(e.target as Element | null) ||
      dlg.open === true ||
      !byId(p + '-undo')
    )
      return; // (a text box has its own undo; and not when this editor is not on the screen)
    e.preventDefault();
    go(key === 'y' || !!e.shiftKey);
  };
  document.addEventListener('keydown', draftKeyHandler);
  ed.syncUndo();
  const mark = () => {
    ed.dirty = true;
    hist.touch();
  };
  return {
    hist,
    mark,
    step: () => {
      mark();
      hist.commit();
    },
    go
  };
}
// the editor is closed: its steps are forgotten
function draftUndoEnd(ed: SF.DraftEditor | null) {
  if (draftKeyHandler) document.removeEventListener('keydown', draftKeyHandler);
  draftKeyHandler = null;
  if (ed && ed.history) ed.history.dispose();
}
const undoButtons = (p: string) =>
  `<button class="btn" id="${p}-undo" title="Undo the last change (Ctrl+Z)" disabled>Undo</button><button class="btn" id="${p}-redo" title="Redo (Ctrl+Y)" disabled>Redo</button>`;

// The sub-tabs of the Race Setup tab: Race Setups leads, then the race systems in
// the order they are chosen in a setup. Extras hold the standalone tools.
// Every sub-tab has a colour of its own. The buttons keep role "tab" and data-id, as every tab in the app does.
const SETUP_HERO = ['setups', 'Race Setups', 'racesetups', 'race'];
const SETUP_GROUPS: [string, string[][]][] = [
  ['Setups', [['events', 'Events', 'flag', 'ch']]],
  [
    'Systems',
    [
      ['profiles', 'Rule Profiles', 'shield', 'rule'],
      ['classes', 'Classes & Index', 'layers', 'mc'],
      ['tyres', 'Tyre systems', 'gauge', 'rot'],
      ['weather', 'Track & weather', 'weather', 'wx'],
      ['series', 'Series', 'championship', 'ch'],
      ['ladders', 'Ladder templates', 'parallel', 'pen']
    ]
  ]
];
// (2.3.0) a club hides the systems it never uses (App setting setupHidden): their tab is gone from this strip, and their choice from the race setup form
// when a setup does not use it. "Show N hidden" shows them for a moment; the Basic set keeps what most clubs use.
const SETUP_FIELD = {
  profiles: 'ruleProfile',
  classes: 'classes',
  tyres: 'tyreSystem',
  weather: 'trackWeather',
  series: 'series',
  ladders: 'ladderTemplate'
};
const SETUP_BASIC = ['events', 'profiles', 'classes', 'series'];
const setupHidden = (settings = typeof state !== 'undefined' ? state.settings : {}) => {
  const all = SETUP_GROUPS.flatMap(g => g[1].map((t: string[]) => t[0]));
  return Array.isArray(settings && settings.setupHidden) ? settings.setupHidden!.filter((id: string) => all.includes(id)) : []; // (!: Array.isArray checked it just before)
};
// the race setup fields of the hidden systems (the form leaves them out unless the setup uses one)
const setupHiddenFields = (settings = typeof state !== 'undefined' ? state.settings : {}) =>
  setupHidden(settings)
    .map((id: string) => (SETUP_FIELD as Record<string, string>)[id])
    .filter(Boolean);
let setupShowHidden = false; // ("Show N hidden": for as long as the app runs)
function chooseSetupTabs() {
  const all = SETUP_GROUPS.flatMap(g => g[1]),
    hidden = new Set(setupHidden());
  const d = document.createElement('dialog');
  d.className = 'appdlg ss-choose';
  d.setAttribute('aria-labelledby', 'ss-choose-title');
  d.innerHTML = `<h3 id="ss-choose-title">Which systems does your club use?</h3><p class="muted">Ticked systems have a tab here and a choice in the race setup form. Untick what you never use: nothing is deleted, and a race setup that already uses a system keeps it.</p>
    ${SETUP_GROUPS.map(([name, items]) => `<fieldset class="vsgroup"><legend>${esc((SETUP_HEADINGS as Record<string, string>)[name] || name)}</legend>${items.map(([id, label]: string[]) => `<label class="vschip"><input type="checkbox" data-sstab="${id}"${hidden.has(id) ? '' : ' checked'}> ${esc(label)}</label>`).join('')}</fieldset>`).join('')}
    <div class="row"><button type="button" class="btn" data-sspreset="basic">Basic set (${SETUP_BASIC.length} that most clubs use)</button><button type="button" class="btn" data-sspreset="all">Everything</button></div>
    <div class="row appdlg-buttons"><button type="button" class="btn" data-ssdone="0">Cancel</button><button type="button" class="btn primary" data-ssdone="1">Save</button></div>`;
  document.body.appendChild(d);
  const boxes = () => [...d.querySelectorAll('[data-sstab]')];
  d.onclick = async (ev: MouseEvent) => {
    const p = (ev.target as Element).closest('[data-sspreset]');
    if (p) boxes().forEach(b => (b.checked = p.dataset.sspreset === 'all' || SETUP_BASIC.includes(b.dataset.sstab)));
    const done = (ev.target as Element).closest('[data-ssdone]');
    if (!done) return;
    if (done.dataset.ssdone === '1')
      state.settings = await api.setSettings({
        setupHidden: boxes()
          .filter(b => !b.checked)
          .map(b => b.dataset.sstab)
      });
    d.close();
    d.remove();
    if (state.tab === 'setup') renderSetup();
  };
  d.addEventListener('cancel', () => d.remove());
  d.showModal();
  all.length && d.querySelector('[data-sstab]').focus();
}
const setupColorOf = (id?: string) => {
  const all = [SETUP_HERO, ...SETUP_GROUPS.flatMap(g => g[1])].find(t => t[0] === id);
  return all ? all[3] : 'race';
};
// (2.4.0) the sections as a side list: Race Setups first, then the race systems, the events and the rest, each under a small heading.
// The icons are plain; the one of the section that is open takes its colour (the colour of its folder on the race screen). A dot marks a system that a race setup
// uses (used: the ids, filled in by renderSetup once the race setups are read). The buttons keep role "tab" and data-id, as every tab in the app does.
const SETUP_HEADINGS = { Systems: 'Systems', Setups: 'Racing' };
const setupTabsHtml = (current: string, used = new Set()) => {
  const [hid, hlabel, hicon] = SETUP_HERO;
  const chip = ([id, label, icon, c]: string[]) =>
    `<button type="button" class="sstab ss-${c}" role="tab" aria-selected="${id === current}" data-id="${id}">${Icons.svg(icon, { size: 16, stroke: 1.8, cls: 'ssico' })}<span class="sstext">${esc(label)}</span>${used.has(id) ? '<i class="ssuse" title="Used by a race setup"></i>' : ''}</button>`;
  const hidden = setupShowHidden ? [] : setupHidden(),
    shown = (items: string[][]) => items.filter((t: string[]) => !hidden.includes(t[0]) || t[0] === current),
    n = setupHidden().length;
  // (2.4.0) a clear button at the end of the list, with what it does in its name (it hides tabs: a race setup that uses a system keeps it)
  const tools = `<div class="sstools"><button type="button" class="sstool" data-sschoose title="Choose which systems have a tab here and a choice in the race setup form. Nothing is deleted.">${Icons.svg('sliders', { size: 16, stroke: 1.8 })}<span class="sstext">Hide unused systems…</span></button>${n ? `<button type="button" class="sstool" data-ssall aria-pressed="${setupShowHidden}">${Icons.svg(setupShowHidden ? 'up' : 'down', { size: 16, stroke: 1.8 })}<span class="sstext">${setupShowHidden ? 'Hide the ' + n + ' unused again' : 'Show ' + n + ' hidden'}</span></button>` : ''}</div>`;
  const groups = SETUP_GROUPS.map(([name, all]) => {
    const items = shown(all);
    return items.length
      ? `<div class="ssgroup"><span class="sslabel">${esc((SETUP_HEADINGS as Record<string, string>)[name] || name)}</span>${items.map(chip).join('')}</div>`
      : '';
  }).join('');
  return `<div class="ssrailtitle">Race Setup</div><button type="button" class="ssbig" role="tab" aria-selected="${hid === current}" data-id="${hid}"><span class="ssbigico">${Icons.svg(hicon, { size: 18, stroke: 1.8 })}</span><span class="sstext">${esc(hlabel)}</span></button>${groups}${[...used].some(id => SETUP_GROUPS.some(g => g[1].some((t: string[]) => t[0] === id && !hidden.includes(id)))) ? '<div class="sslegend"><i class="ssuse" aria-hidden="true"></i>used by a race setup</div>' : ''}${tools}`;
};
// (2.4.0) the note under the title of a page: what it is (one line), a few more words, and where you use it. A box with the icon of the section.
const SETUP_NOTES = {
  racesetups: [
    'A race setup is one way to race: the session, the strip, the class and the rule profile in one.',
    'A club night can be a whole program (Test & Tune, qualifying, eliminations) in one setup. The rules themselves live in a rule profile, so ten setups can share one set of rules.',
    'Pick one on the Home tab to start a session.'
  ],
  profiles: [
    'A rule profile is the rules of a race: the tree, staging, fouls and who wins, each setting with a sensible default.',
    'The standard rules are used by a race setup that chooses no profile. Start from a ready-made profile or copy one, then change what your club does differently.',
    'Choose one in a race setup (Rules and classes).'
  ],
  events: [
    'An event is one evening of racing: its entries, qualifying, the ladder and every time slip.',
    'Plan one before the night to check the racers in, or start a session from Home: it shows here afterwards.',
    'Finished events are in the Record Book too.'
  ],
  classes: [
    'A class groups cars that race each other, with records of its own on every strip.',
    'Give it an index and it can race to that ET; give it a minimum weight and the check-in says when a car is under it.',
    'Choose the class of a car in Database › Cars, and the classes that race in a race setup.'
  ],
  tyres: [
    'A tyre system says how many passes each compound lasts.',
    'The life of a tyre set is simulated from its passes. It is shown and spoken as advice, and never changes a time or a result.',
    'Choose one for a car in Database › Cars, or in a race setup.'
  ],
  weather: [
    'A simulated evening of track and weather: the track cools and rubbers in.',
    'The real conditions are typed in at the start of a session. The simulation feeds the dial-in advice and the Weather card, and never changes a time.',
    'Choose one in a race setup (Series, tyres and weather).'
  ],
  series: [
    'A series is a season of events with one table of points.',
    'The points per round reached come from the rule profile of each event.',
    'Choose one in a race setup (Series, tyres and weather): every event raced with it is a round.'
  ],
  ladders: [
    'A ladder template says who meets whom in round 1 and where the byes go.',
    'Without one the classic ladder is used: the best qualifier meets the last.',
    'Choose one in a race setup (Event).'
  ]
};
function setupNote(box: HTMLElement | null, sub: string) {
  if (!box) return;
  const [lead, more, use] = (SETUP_NOTES as Record<string, string[]>)[sub] || SETUP_NOTES.racesetups;
  const tab = [SETUP_HERO, ...SETUP_GROUPS.flatMap(g => g[1])].find(t => t[0] === sub) || SETUP_HERO;
  box.innerHTML = `<span class="sn-tile">${Icons.svg(tab[2], { size: 20, stroke: 1.8 })}</span><p class="sn-lead">${esc(lead)}</p>${more ? `<p class="sn-more">${esc(more)}</p>` : ''}<p class="sn-use">${Icons.svg('arrow', { size: 14, stroke: 2 })}<span>${esc(use)}</span></p>`;
}
// the title of the page of a section
const setupTitleOf = (id: string) => ([SETUP_HERO, ...SETUP_GROUPS.flatMap(g => g[1])].find(t => t[0] === id) || SETUP_HERO)[1];

// Race Setup tab: the race setups you can pick on the Home tab, and the presets they can use
async function renderSetup() {
  view.innerHTML = `<div class="setupshell"><nav class="setupstrip" id="setuptabs" role="tablist" aria-label="Race Setup sections" aria-orientation="vertical"></nav><div class="setuppage ss-${setupColorOf(state.setupSub)}" id="setuppage"><h2 id="setuptitle">${esc(setupTitleOf(state.setupSub))}</h2><div class="sn" id="setupnote"></div><div id="setupmgr"></div></div></div>`;
  const strip = document.getElementById('setuptabs');
  strip.innerHTML = setupTabsHtml(state.setupSub);
  // (the dots of the systems that a race setup uses: drawn when the race setups are read, without holding up the page)
  if (api.list)
    Promise.resolve(api.list('racesetups'))
      .then(list => {
        const used = new Set(
          Object.entries(SETUP_FIELD)
            .filter(([, field]) => (list || []).some(x => x && (Array.isArray(x[field]) ? x[field].length : x[field])))
            .map(([id]) => id)
        );
        if (used.size && strip.isConnected !== false && state.tab === 'setup') strip.innerHTML = setupTabsHtml(state.setupSub, used);
      })
      .catch(() => {});
  strip.onclick = async (e: SF.DomEventOn) => {
    const b = e.target.closest('[data-id]');
    if (!b) {
      if (e.target.closest('[data-sschoose]')) return chooseSetupTabs();
      if (e.target.closest('[data-ssall]')) {
        setupShowHidden = !setupShowHidden;
        return renderSetup();
      }
      return;
    }
    const id = b.dataset.id;
    state.setupSub = id;
    state.eventOpen = null;
    if (typeof DragSystems !== 'undefined') DragSystems.reset();
    renderSetup();
  };
  const sub = state.setupSub;
  setupNote(document.getElementById('setupnote'), sub);

  if (sub === 'events') {
    manager = null;
    return EventPages.list(document.getElementById('setupmgr'));
  }
  if (typeof DragSystems !== 'undefined' && DragSystems.KINDS[sub]) {
    manager = null;
    return DragSystems.render(document.getElementById('setupmgr'), sub);
  }
  if (sub === 'profiles') {
    manager = null;
    return RuleProfiles.render(document.getElementById('setupmgr'));
  }

  await mountManager(document.getElementById('setupmgr'), 'racesetups');
}

// Customization tab: Layout Editor, Leaderboard Editor, Race Results, Audio Settings, Image Settings and Widget Builder
// the sections of Customization: id, name, icon, and the heading of the group it starts (2.4.0: Race screen, After the race, Sound and pictures, Add-ons)
const CUSTOM_TABS = [
  ['layouts', 'Layout Editor', 'screen', 'Race screen'],
  ['widgets', 'Widget Builder', 'layers'],
  ['resultscreen', 'Race Results Screen', 'flag', 'After the race'],
  ['audio', 'Audio sets', 'say', 'Libraries'],
  ['images', 'Picture sets', 'paint'],
  ['pluginpages', 'Plugin Pages & Tools', 'cog', 'Add-ons']
];
// (2.4.0) the note under the title of a Customization page, as on the Race Setup pages (Page Note): what it is, a few more words, and where you use it
const CUSTOM_NOTES = {
  layouts: [
    'A layout is a timing page you design once and use in any race setup.',
    'Place the widgets you want on it: the tree, the time slips, the ladder, names, pictures and more.',
    'Choose a layout in a race setup.'
  ],
  widgets: [
    'Build your own widgets: values, icons, meters and pictures, arranged the way you like.',
    'A canvas widget is drawn freely, with groups, layers and snapping. A simple widget is one line of text with variables such as {name} and {et}, or a picture that changes with a rule (a trophy when the result is Winner). Each card says which layouts use the widget; when you save a change, those layouts can follow it (or keep their own copy).',
    'Saved widgets appear under My widgets in the Layout Editor.'
  ],
  resultscreen: [
    'The screens the race page shows after every run: the time slip, the photo finish, the run graph and what comes next.',
    'Choose their look: the standard follows the theme of the layout the race uses; or pick one look for every race. The second screen shows the same.',
    'Used for every run and at the end of the event.'
  ],
  audio: [
    'An audio set holds everything the race says: the voice and, for each call (the next pair, staged, the winner, low ET…), one or more sentences.',
    'A race setup with "No audio" stays silent. Sound is played on the computer that runs the race.',
    'Choose one in a race setup.'
  ],
  images: [
    'Avatars of your own: a picture for each lane, for a racer without a picture.',
    '',
    'Make a set once here, then choose it in the Avatar widget of any layout.'
  ],
  pluginpages: [
    'Plugins can add pages that show information, and tools that you run yourself.',
    'Tools run only when you choose them, outside an active race or results review.',
    'Install plugins and switch them on in App Settings › Plugins.'
  ]
};
function customNote(box: HTMLElement | null, sub: string) {
  if (!box) return;
  const [lead, more, use] = (CUSTOM_NOTES as Record<string, string[]>)[sub] || CUSTOM_NOTES.layouts;
  const tab = CUSTOM_TABS.find(t => t[0] === sub) || CUSTOM_TABS[0];
  box.innerHTML = `<span class="sn-tile">${Icons.svg(tab[2], { size: 20, stroke: 1.8 })}</span><p class="sn-lead">${esc(lead)}</p>${more ? `<p class="sn-more">${esc(more)}</p>` : ''}<p class="sn-use">${Icons.svg('arrow', { size: 14, stroke: 2 })}<span>${esc(use)}</span></p>`;
}
async function renderCustom() {
  if (typeof PluginDisplayClient !== 'undefined') await PluginDisplayClient.refresh();
  if (state.editing) {
    const ed = state.editing;
    await EditorData.load(api, ed);
    if (state.editing !== ed || state.tab !== 'custom') return;
    return renderEditor();
  }
  // (2.4.0) the sections are a side list, grouped by when you use them (the design in docs/ui-reference/redesign-2026-11), and the page has the name of its section
  const sub = CUSTOM_TABS.some(t => t[0] === state.customSub) ? state.customSub : 'layouts';
  view.innerHTML = `<div class="setupshell custshell"><nav class="custrail" aria-label="Customization sections"><div class="ssrailtitle">Customization</div><div class="sub" id="customtabs" role="tablist"></div></nav><div class="custpage"><h2 id="customtitle">${esc(CUSTOM_TABS.find(t => t[0] === sub)![1])}</h2><div class="sn" id="setupnote"></div><div id="setupbox"></div></div></div>`;
  customNote(document.getElementById('setupnote'), sub);
  const tabsEl = document.getElementById('customtabs');
  renderTabs(
    tabsEl,
    CUSTOM_TABS.map(([id, label]) => [id, label]),
    state.customSub,
    async (id: string) => {
      // the picture set and widget editors are closed by another tab: ask first when there are changes that are not saved
      // (the audio set editor, audEd, is kept open with its draft when you change tab and comes back with the Audio Settings tab, so nothing is lost here; closing the window asks about it, see unsavedDrafts)
      const sub = state.customSub,
        was = [imgEd, wbEd];
      // (the window goes on while a question is open: still on this page, with the same editors open?)
      const here = () => state.tab === 'custom' && !state.editing && state.customSub === sub && imgEd === was[0] && wbEd === was[1];
      const discard = async (ed: { dirty?: boolean } | null, message: string) =>
        !(ed && ed.dirty) || ((await Dialog.confirm(message, { ok: 'Discard changes', cancel: 'Keep editing', danger: true })) && here());
      if (!(await discard(imgEd, 'Discard your unsaved changes to this picture set?'))) return;
      if (!(await discard(wbEd, 'Discard your unsaved changes to this widget?'))) return;

      state.customSub = id;
      draftUndoEnd(imgEd);
      draftUndoEnd(wbEd);
      imgEd = null;
      wbEd = null;
      renderCustom();
    },
    Object.fromEntries(CUSTOM_TABS.map(t => [t[0], t[2]]))
  );
  tabsEl.setAttribute('aria-orientation', 'vertical');
  // (a small heading before the first section of each group; the headings are for the eye, the tabs keep their names)
  CUSTOM_TABS.forEach(([id, , , group]) => {
    const b = tabsEl.querySelector?.(`[data-id="${id}"]`);
    if (b && group && b.insertAdjacentHTML)
      b.insertAdjacentHTML('beforebegin', `<span class="sslabel" aria-hidden="true">${esc(group)}</span>`);
  });
  const box = document.getElementById('setupbox');
  // (a heading of the section that only repeats the title of the page is left out of sight)
  const titled = (p: Promise<unknown>) =>
    Promise.resolve(p).then(() => {
      const t = document.getElementById('customtitle'),
        h = box.querySelector?.('h2,h3');
      if (t && h && h.classList && String(h.textContent || '').trim() === String(t.textContent || '').trim()) h.classList.add('custdup');
    });
  if (state.customSub === 'pluginpages') return titled(renderPluginPages(box));
  if (state.customSub === 'audio') return titled(renderAudioSets(box));

  if (state.customSub === 'resultscreen') return titled(renderResultsScreen(box));
  if (state.customSub === 'images') return titled(renderImageSets(box));
  if (state.customSub === 'widgets') return titled(renderWidgetBuilder(box));
  return titled(renderLayoutList(box));
}

// (2026-12) Customization › Race Results Screen: the look of the screens after a race (dragresult.ts lookOf), with a preview of a sample run in it.
// Room for this screen's own settings and widgets later.
const RESULT_LOOKS: [string, string, string][] = [
  ['follow', 'Follow the race screen', 'The theme of the layout the race used'],
  ['classic', 'Classic', 'The look of the app'],
  ['grandprix', 'Grand Prix TV', 'A broadcast result graphic'],
  ['heritage', 'Heritage', 'The official programme']
];
async function renderResultsScreen(box: HTMLElement) {
  const set = String(state.settings.resultsLook || 'follow'),
    cur = RESULT_LOOKS.some(([id]) => id === set) ? set : 'classic', // (a look of another version shows as Classic)
    sample = DragSample.play({ moment: 'finish', t: DragSample.length('finish') });
  const picks = RESULT_LOOKS.map(
    ([id, name, sub]) =>
      `<button type="button" class="rlk-pick${id === cur ? ' on' : ''}" data-rlk="${id}" aria-pressed="${id === cur}"><span class="rlk-th rlk-th-${id}" aria-hidden="true">${id === 'follow' ? 'Same theme as the race screen' : ''}</span><b>${esc(name)}</b><small>${esc(sub)}</small></button>`
  ).join('');
  const preview = DragResult.html({
    frame: sample.frame,
    book: DragScreen.bookOf(sample.ses, {
      cars: DragSample.CARS,
      classes: DragSample.CLASSES,
      labels: sample.frame.labels,
      club: String(state.settings.appName || ''),
      recordUs: null
    }),
    rows: [],
    view: 'result',
    runId: '',
    look: DragResult.lookOf(cur, ''),
    tv: true
  });
  box.innerHTML = `<div class="rlk-page"><div class="rlk-picks" role="group" aria-label="The look of the race results screen">${picks}</div>
    <p class="muted rlk-note">${cur === 'follow' ? 'A race on a Heritage layout shows Heritage results, one on a Grand Prix TV layout the TV results, and every other layout the Classic ones. The preview shows Classic.' : 'Every race shows its results in this look, whatever its layout.'} The second screen shows the same.</p>
    <div class="rlk-prev" aria-label="Preview with a sample run" inert>${preview}</div></div>`;
  box.querySelectorAll('[data-rlk]').forEach((b: Element) =>
    b.addEventListener('click', async () => {
      const v = (b as HTMLElement).dataset.rlk;
      state.settings = await api.setSettings({ resultsLook: v });
      if (state.tab === 'custom' && state.customSub === 'resultscreen' && box.isConnected) renderResultsScreen(box); // (still on this page)
    })
  );
}

// Image Settings: picture sets for the Avatar widget. A set is made once and chosen in any widget of any layout.
let imgEd: SF.ImageSetEditor | null = null; // the set being edited: { id, draft, dirty }
const AVATAR_SLOTS = [
  ['1', 'Left lane'],
  ['2', 'Right lane']
];
const setCount = (d: Pick<SF.ImageSet, 'images'>) => AVATAR_SLOTS.filter(([k]) => (d.images || {})[k]).length;

async function renderImageSets(box: HTMLElement) {
  if (imgEd) return renderImageSetEditor(box);
  manager = null;
  // (a set of a kind this app does not use stays in the file and is not listed)
  const sets = ((await EditorData.choices(api, 'imagesets', 'media')) as SF.ImageSet[]).filter(r => r.kind === 'avatars');
  // (2.4.0) every set is a card: a few of its pictures, what it is for, and how many of its pictures it has
  const pics = (r: { images?: unknown }) =>
    (Array.isArray(r.images) ? r.images : Object.values(r.images || {})).filter((x: string) => typeof x === 'string' && x).slice(0, 6);
  box.innerHTML =
    `<div class="row"><button class="btn primary" id="newset"${sets.length ? '' : ' hidden'}>＋ New picture set</button></div>` +
    (sets.length
      ? `<div class="lgrid">${sets
          .map((r: SF.ImageSet) => {
            const have = setCount(r),
              all = AVATAR_SLOTS.length,
              p = pics(r);
            return `<div class="card lcard"><div class="lsketch lpics">${p.length ? p.map((src: string) => `<img src="${esc(src)}" alt="" loading="lazy">`).join('') : '<span class="muted">No pictures yet</span>'}</div><div class="lbody"><h3>${esc(r.name)}</h3><p class="muted">Avatars (a picture per lane)</p><div class="lprog${all && have >= all ? ' full' : ''}"><i style="width:${all ? Math.round((100 * have) / all) : 0}%"></i></div><div class="lmeta"><span>${have} of ${all}</span>${all && have >= all ? '<span>complete</span>' : ''}</div><div class="lt-usedline" data-lt-uses="${esc(r.id)}"></div></div><div class="lactions"><button class="btn" data-edit="${esc(r.id)}">Edit</button> <button class="btn" data-dup="${esc(r.id)}">Duplicate</button> <button class="btn danger" data-del="${esc(r.id)}">Delete</button></div></div>`;
          })
          .join('')}</div>`
      : EmptyCard.html('pictures', { proxy: 'newset' }));

  LayoutTry.uses(box).catch(() => {}); // (2.4.0: the layouts that use each set)
  const onSetClick = (box.onclick = async (ev: MouseEvent) => {
    const b = (ev.target as Element).closest('button');
    if (!b) return;
    if (b.id === 'newset') {
      imgEd = { id: null, draft: { name: 'New picture set', kind: 'avatars', images: {} }, dirty: true };
      return renderImageSets(box);
    }
    let r = sets.find((x: { id: string }) => x.id === (b.dataset.edit || b.dataset.dup || b.dataset.del));
    if (!r || b.disabled) return;
    b.disabled = true;
    try {
      if (b.dataset.edit || b.dataset.dup) {
        r = ((await api.getRecord!('imagesets', r.id)) || undefined) as SF.ImageSet | undefined;
        if (box.isConnected === false || box.onclick !== onSetClick) return;
        if (!r) throw Error('This picture set no longer exists. Reopen the list and try again.');
      }
      if (b.dataset.edit) {
        imgEd = {
          id: r.id,
          draft: clone({ name: r.name, kind: r.kind, images: r.images || {} }),
          dirty: false
        };
        return renderImageSets(box);
      }
      if (b.dataset.dup) {
        await api.add('imagesets', clone({ name: r.name + ' (copy)', kind: r.kind, images: r.images }));
        if (box.isConnected !== false && box.onclick === onSetClick) return await renderImageSets(box);
      }
      if (
        b.dataset.del &&
        (await Dialog.confirm(
          `Delete the picture set "${r.name}"?\n\nWidgets that use it show text or a number instead, until you choose another set.\n\nThis can't be undone.`,
          { ok: 'Delete', danger: true }
        ))
      ) {
        await api.remove('imagesets', r.id);
        if (box.isConnected !== false && box.onclick === onSetClick) await renderImageSets(box);
      }
    } catch (error: unknown) {
      Dialog.alert((error as Error).message);
    } finally {
      b.disabled = false;
    }
  });
}

function renderImageSetEditor(box: any) {
  // any: the page's box; it is also given an expando (_psDrop) and handed a made-up change event (a dropped file)
  const d = imgEd!.draft;
  // (2.4.0) Picture Bench: the pictures as tiles you drop a file on (or click), and a big live preview on the right
  const slots = AVATAR_SLOTS,
    have = setCount(d),
    all = slots.length;
  const tile = ([k, label]: (string | number)[]) => {
    const img = (d.images || {})[k],
      std = `<img class="ps-std" src="${esc(Avatars.STANDARD[Number(k) - 1])}" alt="">`;
    return `<div class="ps-tile${img ? ' has' : ''}" data-drop="${esc(k)}"><label class="ps-pic" title="Choose or drop a picture for ${esc(String(label))}">${
      img
        ? `<img src="${esc(img)}" alt="">`
        : `${std}<span class="ps-drop">${Icons.svg('arrow', { size: 14, stroke: 2 })}Drop your own</span>`
    }<input type="file" accept="image/*" aria-label="Picture for ${esc(String(label))}" data-slot="${k}"></label><div class="ps-lab"><b>${esc(String(label))}</b>${img ? `<button class="btn ghost icon sm" type="button" data-clear="${k}" title="Remove this picture" aria-label="Remove the picture of ${esc(String(label))}">${Icons.svg('trash', { size: 14, stroke: 1.8 })}</button>` : ''}</div></div>`;
  };
  const pv = () => {
    const keys = slots.map((x: string[]) => x[0]),
      cur = keys.includes(imgEd!.pvSlot || '') ? imgEd!.pvSlot! : keys[0],
      img = (d.images || {})[cur];
    const std = `<img class="ps-bigstd" src="${esc(Avatars.STANDARD[Number(cur) - 1])}" alt="">`;
    return `<div class="ps-big">${img ? `<img src="${esc(img)}" alt="">` : std}</div><label class="ps-field">Show<select id="is-pv">${slots.map(([k, t]: string[]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(String(t))}</option>`).join('')}</select></label>`;
  };
  box.innerHTML = `<div class="ps-bench">${pitBoard({
    cls: 'ps-pitboard',
    back: 'Picture sets',
    backId: 'is-back',
    eyebrow: 'Picture set · avatars',
    name: `<input type="text" class="pb-name" id="is-name" value="${esc(d.name)}" maxlength="40" aria-label="Name">`,
    msgId: 'is-msg',
    undoId: 'is-undo',
    redoId: 'is-redo',
    saveId: 'is-save',
    save: 'Save picture set'
  })}<div class="ps-cols"><div class="ps-main">
    <div class="ps-head"><span class="ps-eye">Pictures</span><p class="ps-note">One avatar for each lane. The Avatar widget shows the picture of the racer; a racer without a picture gets the avatar of the lane he or she races in. A lane you leave empty uses the standard avatar shown dimmed in it. Pictures keep their transparency (a PNG stays a PNG).${Picture.NOTE}</p></div>
    <div class="ps-tiles">${slots.map(tile).join('')}</div>
    <div class="ps-prog"><span>${have} of ${all} pictures</span><span class="ps-bar"><i style="width:${all ? Math.round((100 * have) / all) : 0}%"></i></span><span>${have >= all ? 'Complete' : 'Drop a file on a tile to fill it'}</span></div></div>
    <aside class="ps-preview" aria-label="Preview"><header><strong>Live preview</strong></header><div id="is-pvbox">${pv()}</div></aside></div></div>`;
  // Undo and redo (a typed name is one step after a quiet moment; every other change is a step of its own)
  const U = draftUndo(imgEd!, 'is', () => renderImageSetEditor(box)),
    mark = U.mark,
    step = U.step;
  const $ = (id: string) => document.getElementById(id);
  $('is-name').oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
    d.name = e.target.value;
    mark();
  };
  pbWatch(box, () => imgEd && imgEd.dirty);
  const pvBox = $('is-pvbox');
  if (pvBox)
    pvBox.oninput = pvBox.onchange = (e: SF.DomEventOn<HTMLInputElement>) => {
      if (e.target.id === 'is-pv') {
        imgEd!.pvSlot = e.target.value;
        renderImageSetEditor(box);
      }
    };
  if (box.addEventListener && !box._psDrop) {
    box._psDrop = true; // (one set of listeners for the box: they act on the editor that is open)
    box.addEventListener('dragover', (ev: SF.DomEventOn<HTMLElement, DragEvent>) => {
      const t = ev.target.closest && ev.target.closest('[data-drop]');
      if (!t || !imgEd) return;
      ev.preventDefault();
      t.classList.add('over');
    });
    box.addEventListener('dragleave', (ev: SF.DomEventOn<HTMLElement, DragEvent>) => {
      const t = ev.target.closest && ev.target.closest('[data-drop]');
      if (t) t.classList.remove('over');
    });
    box.addEventListener('drop', (ev: SF.DomEventOn<HTMLElement, DragEvent>) => {
      const t = ev.target.closest && ev.target.closest('[data-drop]');
      const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (!t || !imgEd || !file) return;
      ev.preventDefault();
      t.classList.remove('over');
      if (box.onchange) box.onchange({ target: { dataset: { slot: t.dataset.drop }, files: [file] } });
    });
  }
  let imgSaving = false; // (a second click while the first is being written would add the set twice)
  $('is-save').onclick = async () => {
    if (imgSaving) return;
    d.name = d.name.trim();
    if (!d.name) {
      $('is-msg').textContent = 'Please give the set a name.';
      return;
    }
    imgSaving = true;
    try {
      U.hist.touch();
      const token = U.hist.commit(); // (the state that is written is the one the steps call saved)
      const data = clone({ name: d.name, kind: d.kind, images: d.images || {} });
      const ed = imgEd!; // (the editor is open: its Save button is on the screen)
      if (ed.id) await api.update('imagesets', ed.id, data);
      else ed.id = (await api.add('imagesets', data)).id;
      if (imgEd !== ed) return; // (Back closed the editor while the set was being written: it is saved, and there is nothing left to show)
      U.hist.markSaved(token);
      ed.dirty = !U.hist.isClean();
      $('is-msg').textContent = 'Saved.'; // (a change made while it was being written is not saved yet)
    } catch (x: unknown) {
      const box = $('is-msg'); // (gone when the editor was left meanwhile)
      if (box) box.textContent = 'Could not save: ' + ((x as Error)?.message || x);
    } finally {
      imgSaving = false;
    }
  };
  $('is-back').onclick = async () => {
    const ed = imgEd!;
    if (ed.dirty) {
      if (
        !(await Dialog.confirm('Discard your unsaved changes to this picture set?', {
          ok: 'Discard changes',
          cancel: 'Keep editing',
          danger: true
        }))
      )
        return;
      if (imgEd !== ed || state.tab !== 'custom') return; // (the editor was closed meanwhile)
    }
    draftUndoEnd(imgEd);
    imgEd = null;
    renderImageSets(box);
  };
  box.onclick = (ev: SF.DomEventOn) => {
    const b = ev.target.closest('button');
    if (b && b.dataset.clear !== undefined) {
      delete d.images[b.dataset.clear];
      step();
      renderImageSetEditor(box);
    }
  }; // (a removed picture leaves no empty entry)
  box.onchange = async (ev: SF.DomEventOn<HTMLInputElement>) => {
    const t = ev.target;
    if (t.dataset.slot === undefined || !t.files || !t.files[0]) return;
    try {
      const img = await resizeImage(t.files[0], 512, true);
      d.images = d.images || {};
      d.images[t.dataset.slot] = img;
      step();
      renderImageSetEditor(box);
    } catch (x: unknown) {
      $('is-msg').textContent = (x as Error).message;
    }
  };
}

async function renderLayoutList(box: any) {
  // any: the page's box, or a test's stand-in (it is checked for querySelector)
  manager = null;
  const layouts = await EditorData.choices(api, 'layouts');
  const prop = (l: SF.LayoutListItem) => `${l.ratioW}:${l.ratioH}`;
  // (2.4.0) every layout is a card with a sketch of its page: the boxes of its widgets, drawn once the layout is read (the list itself does not carry them)
  // (2.4.0, "Try It") usedId: the race setups that use the layout come in under it
  const card = (key: string, name: string, note: string, ratio: string, count: number, actions: string, builtIn = false, usedId = '') =>
    `<div class="card lcard"><div class="lsketch" style="aspect-ratio:${ratio.replace(':', ' / ')}" data-sketch="${esc(key)}"></div><div class="lbody"><h3>${esc(name)}${builtIn ? ' <span class="ltag">Built in</span>' : ''}</h3>${note ? `<p class="muted">${esc(note)}</p>` : ''}<div class="lmeta"><span>${esc(ratio)}</span><span>${count} widgets</span></div>${usedId ? `<div class="lt-usedline" data-lt-used="${esc(usedId)}"></div>` : ''}</div><div class="lactions">${actions}</div></div>`;
  box.innerHTML =
    `<div class="row"><button class="btn primary" id="newl">＋ New layout</button></div>
    <div class="lgrid">` +
    layouts
      .map((l: SF.LayoutListItem) =>
        card(
          l.id,
          l.name,
          l.note || '',
          prop(l),
          l.widgetCount ?? (l.widgets || []).length,
          `<button class="btn" data-try="${esc(l.id)}" title="Open it and play a sample race">Try it</button> <button class="btn" data-edit="${esc(l.id)}">Edit</button> <button class="btn" data-dup="${esc(l.id)}">Duplicate</button> <button class="btn danger" data-del="${esc(l.id)}">Delete</button>`,
          false,
          l.id
        )
      )
      .join('') +
    // (SlotForge Stage) the six ready-made race screens
    DragLayouts.LIST.map(l =>
      card(
        'builtin:' + l.id,
        l.name,
        l.note,
        '16:9',
        DragLayouts.make(l.id).widgets.length,
        `<button class="btn" data-copydrag="${l.id}" data-play="1" title="Open a copy and play a sample run">Try it</button> <button class="btn" data-copydrag="${l.id}">Copy to edit</button>`,
        true
      )
    ).join('') +
    '</div>';
  // the sketches: the widgets of each layout as boxes on its page
  const sketch = (el: HTMLElement | null, l: any) => {
    // any: a layout record as read (getRecord) or a built-in layout, its widgets and proportions read with a fallback
    const ws = (l && l.widgets) || [];
    if (!el || !ws.length) return;
    const W = Math.max(1, ...ws.map((w: SF.Widget) => (Number(w.x) || 0) + (Number(w.w) || 0))),
      H = Math.max(
        1,
        ...ws.map((w: SF.Widget) => (Number(w.y) || 0) + (Number(w.h) || 0)),
        (W * (Number(l.ratioH) || 9)) / (Number(l.ratioW) || 16)
      );
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${ws
      .slice(0, 120)
      .map(
        (w: SF.Widget) =>
          `<rect x="${Number(w.x) || 0}" y="${Number(w.y) || 0}" width="${Math.max(1, Number(w.w) || 0)}" height="${Math.max(1, Number(w.h) || 0)}" rx="${W / 160}"></rect>`
      )
      .join('')}</svg>`;
  };
  if (typeof document !== 'undefined' && box.querySelector) {
    DragLayouts.LIST.forEach(l => sketch(box.querySelector(`[data-sketch="builtin:${l.id}"]`), DragLayouts.make(l.id)));
    if (api.getRecord)
      layouts.forEach((l: SF.LayoutListItem) =>
        Promise.resolve(api.getRecord!('layouts', l.id))
          .then(
            r =>
              box.isConnected !== false &&
              sketch(box.querySelector(`[data-sketch="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(l.id) : l.id}"]`), r)
          )
          .catch(() => {})
      );
  }

  if (box.querySelector) LayoutTry.cards(box, layouts).catch(() => {});
  const open = (draft: SF.WidgetLayout, id: string | null, tryIt = false) => {
    state.editing = {
      id,
      draft: { guides: { v: [], h: [] }, laneColors: [], note: '', ...draft, widgets: knownWidgets(draft.widgets) },
      unknown: unknownWidgets(draft.widgets),
      sel: [],
      snap: true,
      dirty: id === null,
      dupStep: null,
      lastDup: null
    };
    if (tryIt) LayoutTry.start(state.editing, { fresh: true }); // (Try it: the editor opens playing)
    render();
  };
  box.onclick = async (ev: MouseEvent) => {
    const b = (ev.target as Element).closest('button');
    if (!b) return;
    if (b.id === 'newl') return open({ name: 'New layout', ratioW: 16, ratioH: 9, widgets: [] }, null);
    if (b.dataset.copydrag) {
      const d = DragLayouts.make(b.dataset.copydrag);
      return open({ ...d, name: 'My ' + d.name.charAt(0).toLowerCase() + d.name.slice(1) }, null, b.dataset.play === '1');
    }
    let l = layouts.find((x: SF.LayoutListItem) => x.id === (b.dataset.edit || b.dataset.dup || b.dataset.del || b.dataset.try));
    if (!l) return;
    if (b.dataset.edit || b.dataset.dup || b.dataset.try) {
      try {
        l = api.getRecord ? await api.getRecord('layouts', l.id) : l;
        if (!l) throw Error('This layout is no longer available. Refresh the list.');
      } catch (error: unknown) {
        Dialog.alert((error as Error).message);
        return;
      }
    }
    if (b.dataset.edit || b.dataset.try)
      open(
        clone({
          name: l.name,
          note: l.note || '',
          ratioW: l.ratioW,
          ratioH: l.ratioH,
          widgets: l.widgets,
          guides: l.guides,
          laneColors: l.laneColors,
          ...Frame.pickLayout(l),
          ...Backdrop.pick(l)
        }),
        l.id,
        !!b.dataset.try
      );
    if (b.dataset.dup) {
      await api.add(
        'layouts',
        clone({
          name: l.name + ' (copy)',
          note: l.note || '',
          ratioW: l.ratioW,
          ratioH: l.ratioH,
          widgets: l.widgets,
          guides: l.guides,
          laneColors: l.laneColors,
          ...Frame.pickLayout(l),
          ...Backdrop.pick(l)
        })
      );
      renderLayoutList(box);
    }
    // (2.4.0, "Try It") Delete names the race setups that use the layout and lets you choose what they use instead (a backup first)
    if (b.dataset.del) {
      if ((await LayoutTry.remove(l, layouts)) && box.isConnected !== false && !state.editing) renderLayoutList(box);
    }
  };
}

function editorPreviewContext(ed: SF.LayoutEditing) {
  return {
    layout: ed.draft,
    imageSets: ed.imageSets || [],
    clubLogo: state.settings?.clubLogo || '',
    play: LayoutTry.shared(ed) // (2.4.0, "Try It": the sample race on the canvas, when it plays)
  };
}
function previewOf(def: SF.WidgetKind, w: SF.Widget) {
  return Widgets.sampleOf(def, w.lane, {
    ...w,
    previewContext: editorPreviewContext(state.editing!)
  });
}
const TINY = 60; // a widget narrower or lower than this many units (6% of the width) is small on the screen
function widgetHtml(w: SF.Widget, sel: boolean, single: boolean, d: SF.WidgetLayout) {
  const def = Widgets.def(w.type),
    tiny = single && (w.w < TINY || w.h < TINY);
  const badge = def.perLane ? `<span class="lw-lane">${w.lane ? 'R' : 'L'}</span>` : '';
  const handles = single
    ? '<i class="h nw" data-h="nw"></i><i class="h ne" data-h="ne"></i><i class="h sw" data-h="sw"></i><i class="h se" data-h="se"></i>'
    : '';
  // (2.4.0, "Try It") a lane the sample race does not have is faded; a custom text with a word it does not know is ringed
  return WidgetView.html(w, d, previewOf(def, w), {
    extraClass:
      (sel ? ' sel' : '') +
      (tiny ? ' tiny' : '') +
      '' +
      (LayoutTry.off(state.editing, w) ? ' lt-off' : '') +
      (LayoutTry.bad(w) ? ' lt-bad' : ''),
    attributes: `data-i="${d.widgets.indexOf(w)}"`,
    decoration: badge + handles
  });
}

// (2.4.0, "Editor Panels") the arrange tools as small pictures: a box against a line for Align, the box in a stack for Layer
const ARR_SVG = (body: string) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
const ARR_ICON = {
  'align-left': ARR_SVG(
    '<path d="M2.5 2v12"/><rect x="5" y="4" width="8" height="3" rx=".8"/><rect x="5" y="9" width="5" height="3" rx=".8"/>'
  ),
  'align-center': ARR_SVG(
    '<path d="M8 2v12"/><rect x="3.5" y="4" width="9" height="3" rx=".8"/><rect x="5" y="9" width="6" height="3" rx=".8"/>'
  ),
  'align-right': ARR_SVG(
    '<path d="M13.5 2v12"/><rect x="3" y="4" width="8" height="3" rx=".8"/><rect x="6" y="9" width="5" height="3" rx=".8"/>'
  ),
  'align-top': ARR_SVG(
    '<path d="M2 2.5h12"/><rect x="4" y="5" width="3" height="8" rx=".8"/><rect x="9" y="5" width="3" height="5" rx=".8"/>'
  ),
  'align-middle': ARR_SVG(
    '<path d="M2 8h12"/><rect x="4" y="3.5" width="3" height="9" rx=".8"/><rect x="9" y="5" width="3" height="6" rx=".8"/>'
  ),
  'align-bottom': ARR_SVG(
    '<path d="M2 13.5h12"/><rect x="4" y="3" width="3" height="8" rx=".8"/><rect x="9" y="6" width="3" height="5" rx=".8"/>'
  ),
  'layer-front': ARR_SVG('<path d="M3 2.5h10"/><path d="M8 13.5V5.5M5 8.5l3-3 3 3"/>'),
  'layer-forward': ARR_SVG('<path d="M8 12.5V3.5M5 6.5l3-3 3 3"/>'),
  'layer-backward': ARR_SVG('<path d="M8 3.5v9M5 9.5l3 3 3-3"/>'),
  'layer-back': ARR_SVG('<path d="M3 13.5h10"/><path d="M8 2.5v8M5 7.5l3 3 3-3"/>'),
  'dist-x': ARR_SVG('<path d="M2 2v12M14 2v12"/><rect x="6" y="5" width="4" height="6" rx=".8"/>'),
  'dist-y': ARR_SVG('<path d="M2 2h12M2 14h12"/><rect x="5" y="6" width="6" height="4" rx=".8"/>')
};
// (2.4.0, "Editor Panels") an explanation in the settings shows one line; More opens the rest, when there is more
// (2026-12) Find a setting: only the sections (and their folders) whose words (and tooltips) hold what was typed; empty shows every folder
// as it was. The search stays while the panel is drawn again (sideFind), and the folders it opens are not remembered as opened.
let sideFind = '';
function findSetting(side: HTMLElement, query: string) {
  sideFind = String(query || '');
  const words = (el: Element) =>
    ((el.textContent || '') + ' ' + [...el.querySelectorAll('[title]')].map(t => t.getAttribute('title')).join(' ')).toLowerCase();
  const q = String(query || '')
    .trim()
    .toLowerCase();
  const sub = state.sideSubs;
  side.querySelectorAll('details.sidegroup').forEach(gEl => {
    const g = gEl as HTMLDetailsElement,
      folder = g.dataset.side || '',
      parts = [...g.querySelectorAll('.ws-sub,.ws-quick')] as HTMLElement[];
    if (!q) {
      g.hidden = false;
      g.open = !!state.sideOpen?.has(folder);
      parts.forEach(x => {
        x.hidden = false;
        if (x.dataset.sub) (x as HTMLDetailsElement).open = sub?.open[folder] === x.dataset.sub.split('|')[1];
      });
      g.querySelectorAll('.sub-more').forEach(
        m => ((m as HTMLDetailsElement).open = !!sub?.more.has((m as HTMLElement).dataset.submore || ''))
      );
      return;
    }
    // (the name of a folder shows all of it, still closed inside)
    const all = !parts.length
      ? words(g).includes(q)
      : (g.querySelector(':scope>summary>span')?.textContent || '').toLowerCase().includes(q);
    let any = all;
    for (const x of parts) {
      const hit = words(x).includes(q) || (x.dataset.find || '').includes(q);
      x.hidden = !hit && !all;
      any = any || hit;
      if (x.dataset.sub) {
        (x as HTMLDetailsElement).open = hit;
        const more = x.querySelector('.sub-more') as HTMLDetailsElement | null;
        if (more) more.open = hit && words(more).includes(q);
      }
    }
    g.hidden = !any;
    if (any) g.open = true;
  });
}
// (2026-12) A short choice (up to four, each a word or two) as a row of buttons in place of its drop-down; the drop-down stays (hidden), so
// every handler works as before
function segmentSelects(root: ParentNode | null) {
  root?.querySelectorAll?.('select:not([data-seg],[data-noseg])').forEach(selEl => {
    const sel = selEl as HTMLSelectElement,
      opts = [...sel.options].filter(o => !o.disabled && !/^\(/.test(o.text.trim())); // (not the "(different)" of a mixed selection)
    if (opts.length < 2 || opts.length > 4 || opts.some(o => o.text.trim().length > (opts.length === 2 ? 15 : 12)) || sel.multiple) return;
    if (opts.length > 2 && opts.reduce((n, o) => n + o.text.trim().length, 0) > 28) return;
    sel.dataset.seg = '1';
    const box = document.createElement('div');
    box.className = 'seg-btns';
    box.setAttribute('role', 'group');
    // (the name of the choice: its label's own words, not the options a label around the drop-down also holds)
    const lab = sel.labels?.[0],
      name = lab
        ? lab.querySelector(':scope > span')?.textContent ||
          [...lab.childNodes]
            .filter(n => n.nodeType === 3)
            .map(n => n.textContent)
            .join(' ')
            .trim()
        : '';
    if (name) box.setAttribute('aria-label', name);
    for (const o of opts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o.text;
      b.setAttribute('aria-pressed', String(o.value === sel.value && !sel.selectedOptions[0]?.disabled));
      b.onclick = () => {
        if (sel.value === o.value) return;
        box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        sel.value = o.value;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      };
      box.append(b);
    }
    sel.hidden = true;
    sel.after(box);
  });
}
function foldSideHints(root: ParentNode | null) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('.hint:not([data-fold]),.sidegroup p.muted:not([data-fold])').forEach((h: HTMLElement) => {
    if (!h.offsetParent) return; // (in a closed folder: measured when it opens)
    h.dataset.fold = '1';
    if (h.scrollHeight <= h.clientHeight + 2) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hint-more';
    b.textContent = 'More';
    b.onclick = ev => {
      ev.stopPropagation();
      b.textContent = h.classList.toggle('open') ? 'Less' : 'More';
    };
    h.after(b);
  });
}
function sideHtml() {
  const sel = state.editing!.sel;
  // The settings are grouped like folders (Title, Text, Background and border, the widget's own options); they start closed, and a folder stays as you left it
  const opened = state.sideOpen || (state.sideOpen = new Set()); // (1.29.1: the folders start closed; the ones you open stay open for the next widget)
  const group = (name: string, label: string, inner: string, summary = '') =>
    inner.trim()
      ? `<details class="sidegroup" data-side="${name}"${opened.has(name) ? ' open' : ''}><summary>${WidgetSettings.folderHeading(name, label)}${summary}</summary>${inner}</details>`
      : '';
  const tidyHint =
    '<span class="muted hint">Moves every edge to the nearest grid line (5 units), so widgets that touch keep touching. Undo puts them back.</span>';
  const snapHint =
    '<p class="muted hint">Hold Ctrl (Cmd on a Mac) while you drag to snap to the grid only. A pink line shows where an edge lines up with another widget or a guideline.</p>';
  if (!sel.length)
    return `<p class="muted">Click a widget to change its settings. Shift-click or drag a rectangle to select several, and Ctrl+A selects all. Add widgets from the list on the left.</p>
    ${group('arrange', 'Arrange', `${snapHint}<div class="row"><button class="btn" id="s-tidyall">Tidy all widgets to the grid</button></div>${tidyHint}`)}`;
  const single = sel.length === 1,
    w0 = sel[0],
    defs = sel.map((w: SF.Widget) => Widgets.def(w.type));
  const common = <T>(get: (w: SF.Widget) => T): T | undefined => {
    const v = get(w0);
    return sel.every((w: SF.Widget) => get(w) === v) ? v : undefined;
  };
  const lane = common((w: SF.Widget) => w.lane),
    allLane = defs.every((d: SF.WidgetKind) => d.perLane);
  const showT = common((w: SF.Widget) => w.showTitle !== false);
  const sameType = sel.every((w: SF.Widget) => w.type === w0.type),
    d0 = defs[0];
  const optHtml = (o: any): string => {
    // any: an option spec of the kind, or of a plugin's view (PluginDisplayClient.options)
    // (show: a setting that only appears when it is of use, for instance the lane to compare with)
    const v = common((w: SF.Widget) => (w.opt || {})[o.key]) ?? (o.defaultOf ? o.defaultOf(w0.opt || {}) : o.default),
      id = `o-${o.key}`;
    if (o.type === 'imageset')
      return `<div class="field"><label for="${id}">${esc(o.label)}</label><select id="${id}" data-opt="${o.key}"><option value="">${d0.type === 'avatar' ? 'Standard avatars (built in)' : o.noneLabel || 'None'}</option>${d0.type === 'avatar' ? `<option value="none"${v === 'none' ? ' selected' : ''}>No avatars (the first letter of the name)</option>` : ''}${(
        state.editing!.imageSets || []
      )
        .filter((r: SF.ImageSet) => r.kind === o.kind)
        .map((r: SF.ImageSet) => `<option value="${esc(r.id)}"${r.id === v ? ' selected' : ''}>${esc(r.name)}</option>`)
        .join(
          ''
        )}</select>${d0.type === 'avatar' || (state.editing!.imageSets || []).some((r: SF.ImageSet) => r.kind === o.kind) ? '' : '<p class="muted">No sets yet. Make one under Customization > Picture sets.</p>'}</div>`;
    if (o.type === 'team')
      return `<div class="field"><label for="${id}">${esc(o.label)}</label><select id="${id}" data-opt="${o.key}"><option value="">The team of the lane</option>${(state.editing!.teams || []).map((t: SF.Team) => `<option value="${esc(t.id)}"${t.id === v ? ' selected' : ''}>${esc(t.name || '(unnamed)')}</option>`).join('')}</select><span class="muted hint">A team of the lane is the team you chose on the Home tab. Choose a team from the database to always show that team.</span></div>`;

    if (o.type === 'checkbox')
      return `<div class="field"><label class="inline"><input id="${id}" type="checkbox" data-opt="${o.key}" ${v ? 'checked' : ''}> ${esc(o.label)}</label></div>`;
    if (o.type === 'range')
      return `<div class="field"><label for="${id}">${esc(o.label)} <output id="${id}-v">${esc(v)}${o.unit || ''}</output></label><input id="${id}" type="range" min="${o.min ?? 0}" max="${o.max ?? 100}" step="${o.step ?? 1}" data-opt="${o.key}" data-unit="${esc(o.unit || '')}" value="${esc(v)}">${o.hint ? `<span class="muted hint">${esc(o.hint)}</span>` : ''}</div>`;
    if (o.type === 'select')
      return `<div class="field"><label for="${id}">${esc(o.label)}</label><select id="${id}" data-opt="${o.key}">${o.choices.map(([k, t]: [string | number, string]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${(o.hintOf ? o.hintOf(v, w0.opt || {}) : o.hint) ? `<span class="muted hint">${esc(o.hintOf ? o.hintOf(v, w0.opt || {}) : o.hint)}</span>` : ''}</div>`;

    if (o.type === 'frame') {
      const car = o.from === 'car',
        team = o.from === 'team',
        pk = car || team ? 'picture' : 'avatar',
        pic = ((car ? state.editing!.cars || [] : team ? state.editing!.teams || [] : state.editing!.drivers || []).find(
          (x: SF.Slotcar | SF.Team | SF.Driver) => x[pk]
        ) || {})[pk] as string | undefined, // (a picture or an avatar: a data URL)
        f = Widgets.frameOf(common((w: SF.Widget) => (w.opt || {})[o.key]) ?? null);
      return `<div class="field frame" data-frame="${o.key}"><label>${esc(o.label)}</label>${pic ? '' : `<p class="muted">Add ${car ? 'a slotcar' : team ? 'a team' : 'a racer'} with a picture to see a preview. The setting still applies.</p>`}${frameInner(pic, f, `${w0.w} / ${w0.h}`, false)}</div>`;
    }
    if (o.type === 'image') {
      // `fallback`: the App Settings picture that shows while this widget has none of its own
      const fb = o.fallback ? (state.settings || {})[o.fallback] || '' : '';
      return (
        `<div class="field"><label for="${id}">${esc(o.label)}</label><div class="inline">${v ? `<img class="optimg" src="${esc(v)}" alt=""> ` : fb ? `<img class="optimg" src="${esc(fb)}" alt=""> <span class="muted">your club logo, from App Settings</span> ` : `<span class="muted">${o.fallback ? 'none: set your club logo in App Settings, or choose a picture here' : 'none (shows text)'}</span> `}` +
        `<input id="${id}" type="file" accept="image/*" data-optimg="${o.key}">${v ? ` <button class="btn" type="button" data-clearopt="${o.key}">${fb ? 'Use the club logo' : 'Remove'}</button>` : ''}</div></div>`
      );
    }
    if (o.type === 'note') return `<p class="muted">${esc(o.label)}</p>`;
    if (o.type === 'text')
      return `<div class="field"><label for="${id}">${esc(o.label)}</label><input id="${id}" type="text" maxlength="200" data-opt="${o.key}" value="${esc(v)}"></div>`;
    const num = o.type === 'number';
    return `<div class="field"><label for="${id}">${esc(o.label)}</label><input id="${id}" type="${num ? 'number' : 'color'}" ${num ? `min="${o.min ?? 0}" ${o.max ? `max="${o.max}" ` : ''}step="${o.step ?? 0.5}"` : ''} data-opt="${o.key}" value="${esc(v)}"></div>`;
  };
  type PanelItem = { key: string; type: string; label: string; html: string };
  const optItems: PanelItem[] | string = w0.opt?.composition
    ? '<p class="muted">Composed widget · content is an independent copy from Widget Builder. The appearance controls below apply to this copy.</p>'
    : !sameType
      ? ''
      : (typeof PluginDisplay !== 'undefined' && PluginDisplay.TYPES.has(w0.type)
          ? PluginDisplayClient.options(w0).filter(
              (_, i) => i === 0 || sel.every((w: SF.Widget) => w.opt?.pluginView === w0.opt?.pluginView)
            )
          : d0.options
        )
          .filter(
            (o: any) =>
              // any: an option spec of the kind, or of a plugin's view (PluginDisplayClient.options)
              !(o.show && !o.show(w0.opt || {}))
          )
          .map((o: any) => ({ key: o.key, type: o.type, label: String(o.label || ''), html: optHtml(o) }));
  const opts = typeof optItems === 'string' ? optItems : optItems.map(i => i.html).join('');
  const alignSelect = (id: string, label: string, v: string | undefined) =>
    `<div class="field"><label for="${id}">${label}</label><select id="${id}">${v === undefined ? '<option value="" selected>(different)</option>' : ''}${Widgets.ALIGNS.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`;
  // Arrange (1.47.0): line up, spread out, one size, mirror. Several widgets line up with the box that holds them; one widget with the page.
  // (Neon glow, any widget: the parts that glow in their own colour, and how strongly)
  const TD = state.editing!.draft;
  const glowParts: Record<string, string> = {};
  {
    // a switch and its own strength for each part (the strength shows while the part glows)
    const of = (w: SF.Widget) => WidgetThemes.glowOf(w) as unknown as Record<string, number | boolean>;
    for (const [k, t] of WidgetThemes.GLOW_PARTS) {
      const on = sel.every((w: SF.Widget) => of(w)[k] === true),
        some = !on && sel.some((w: SF.Widget) => of(w)[k] === true),
        n = of(w0)[k + 'Strength'] as number,
        same = sel.every((w: SF.Widget) => of(w)[k + 'Strength'] === n);
      glowParts[k] =
        `<div class="field fx-row"><label class="inline fx-on"><input type="checkbox" id="s-glow-${k}" data-glow="${k}"${on ? ' checked' : ''}${some ? ' data-mixed="1"' : ''}> ${k === 'stripe' ? 'Stripe' : t}</label>${on ? `<input id="s-glow-${k}-strength" class="fx-strength" type="range" data-glow="${k}Strength" min="${WidgetThemes.GLOW.min}" max="${WidgetThemes.GLOW.max}" step="5" value="${n}" aria-label="${t} glow strength"><output id="s-glow-${k}-strength-v" class="fx-pct">${same ? n + '%' : '–'}</output><span class="fx-gap" aria-hidden="true"></span>` : ''}</div>`;
    }
  }
  // (Effects, any widget: the Light trail, the Lane wash and Outlined text, each a switch with its own strength; a switch shows the theme's
  // choice until it is set; the trail's length and the wash's side and reach show while they are on)
  const fxBox = (() => {
    if (typeof WidgetThemes === 'undefined') return '';
    const of = (w: SF.Widget) => WidgetThemes.effectsOf(w, TD) as unknown as Record<string, number | string | boolean>;
    const choice = (k: string, label: string, list: [string, string][]) => {
      const v = of(w0)[k] as string,
        same = sel.every((w: SF.Widget) => of(w)[k] === v);
      return `<label for="s-fx-${k}">${label}</label><select id="s-fx-${k}" data-fx="${k}">${same ? '' : '<option value="" selected>(different)</option>'}${list.map(([key, t]) => `<option value="${key}"${same && key === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    };
    const HINT: Record<string, string> = {
      trail: 'A glowing line in the lane colour under the text.',
      wash: 'The lane colour bleeding in from one side.',
      outline: 'The text drawn as a glowing outline in the lane colour.'
    };
    return (
      WidgetThemes.FX_PARTS.map(([k, t]) => {
        const on = sel.every((w: SF.Widget) => of(w)[k] === true),
          some = !on && sel.some((w: SF.Widget) => of(w)[k] === true),
          n = of(w0)[k + 'Strength'] as number,
          same = sel.every((w: SF.Widget) => of(w)[k + 'Strength'] === n);
        const more =
          k === 'trail'
            ? choice('trailLength', 'Length', WidgetThemes.TRAIL_LENGTHS)
            : k === 'wash'
              ? choice('washFrom', 'From', WidgetThemes.WASH_FROM) + choice('washReach', 'Reach', WidgetThemes.WASH_REACH)
              : '';
        // (2026-12: one line each: the switch, its strength and ⋯ for its details; the explanation is the switch's tooltip)
        return `<div class="field fx-row"><label class="inline fx-on" title="${esc(HINT[k])}"><input type="checkbox" id="s-fx-${k}" data-fx="${k}"${on ? ' checked' : ''}${some ? ' data-mixed="1"' : ''}> ${t}</label>${on ? `<input id="s-fx-${k}-strength" class="fx-strength" type="range" data-fx="${k}Strength" min="${WidgetThemes.FX.min}" max="${WidgetThemes.FX.max}" step="5" value="${n}" aria-label="${t} strength"><output id="s-fx-${k}-strength-v" class="fx-pct">${same ? n + '%' : '–'}</output>${more ? `<details class="fx-more"><summary title="More settings" aria-label="More settings for ${t}">⋯</summary><div class="fx-more-body">${more}</div></details>` : ''}` : ''}</div>`;
      }).join('') +
      '<span class="muted hint">In the lane colour (a widget without a lane: the accent colour), in every widget theme. Night Race has the wash on its names; switch it off here.</span>'
    );
  })();
  // (the theme's own touches for this kind of widget, each a switch: on unless it is switched off)
  // (2026-12: the touches of the widget's theme, and the ones it can borrow from the other themes, off to begin with)
  // (the name without its explanation, which is the tooltip; a borrowed one keeps the theme it comes from)
  const touchName = (label: string, from: string) => {
    const all = label.match(/\([^)]*\)/g) || [],
      theme = from && all.length ? ' ' + all[all.length - 1] : '';
    return label.replace(/\s*\([^)]*\)/g, '') + theme;
  };
  const touchBox = (borrowed: boolean, title = '') => {
    if (typeof WidgetThemes === 'undefined') return '';
    const xs = WidgetThemes.extrasOf(w0, TD).filter(x => !!x.from === borrowed);
    return xs.length
      ? `<div class="field touches"><span class="lbl">${title}</span>${xs.map(x => `<label class="inline"><input type="checkbox" id="s-wtx-${esc(x.key)}" data-wtx="${esc(x.key)}"${sel.every((w: SF.Widget) => WidgetThemes.extrasOf(w, TD).find(e => e.key === x.key)?.on !== false) ? ' checked' : ''}> <span title="${esc(x.label)}">${esc(touchName(x.label, x.from))}</span></label>`).join('')}</div>`
      : '';
  };
  // (a slanted side and its angle, for any widget: the widget's own choice, or empty for the theme's)
  const [slantSide, slantAngle] = (() => {
    if (typeof WidgetThemes === 'undefined') return ['', ''];
    const same = (k: 'slant' | 'slantAngle') => sel.every((w: SF.Widget) => (w[k] ?? '') === (w0[k] ?? ''));
    const own = same('slant') ? WidgetThemes.ownSlant(w0) : null;
    return [
      `<div class="field"><label for="s-slant">Slanted side</label><select id="s-slant">${own === null ? '<option value="" selected>(different)</option>' : ''}<option value=""${own === '' ? ' selected' : ''}>As the theme</option>${WidgetThemes.SLANTS.map(([k, t]) => `<option value="${k}"${own === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`,
      `<div class="field"><label for="s-slantangle">Angle (degrees)</label><input id="s-slantangle" type="number" min="${WidgetThemes.ANGLE.min}" max="${WidgetThemes.ANGLE.max}" step="1" value="${same('slantAngle') ? esc(w0.slantAngle ?? '') : ''}" placeholder="${same('slantAngle') ? WidgetThemes.ANGLE.standard : 'different'}"><span class="muted hint">A slanted side, like a broadcast name plate (it cuts off a side stripe and an outer shadow on that side). Empty is ${WidgetThemes.ANGLE.standard}°.</span></div>`
    ];
  })();
  // (the widget's own theme: '' follows the layout's, 'classic' is Classic on a themed layout)
  const ownTheme = sel.every((w: SF.Widget) => (w.theme || '') === (w0.theme || '')) ? w0.theme || '' : null;
  const themeBox = `<div class="field"><label for="s-wtheme">Theme</label><select id="s-wtheme">${ownTheme === null ? '<option value="" selected>(different)</option>' : ''}<option value=""${ownTheme === '' ? ' selected' : ''}>Same as the layout (${esc(WidgetThemes.THEMES.find(t => t[0] === WidgetThemes.layoutTheme(state.editing!.draft))![1])})</option>${WidgetThemes.THEMES.map(([k, t]) => `<option value="${k || 'classic'}"${ownTheme === (k || 'classic') ? ' selected' : ''}>${t}</option>`).join('')}</select><p class="muted hint">The layout's theme is under Widget appearance in the top bar. Every setting below changes the theme's look, as it changes Classic.</p></div>`;
  // (2026-12) The settings in seven folders with subfolders of one line (widgetpanel.ts): Arrange, Content, Text, Look, Effects, Rules and
  // Saved styles. The controls are the same as before; widgetpanel.ts says where each one sits, how it is called and when it shows.
  const subs = state.sideSubs || (state.sideSubs = { open: {}, more: new Set() });
  const open = {
    folder: (name: string) => opened.has(name),
    sub: (folder: string, name: string) => subs.open[folder] === name,
    more: (id: string) => subs.more.has(id)
  };
  type PanelParts = Parameters<typeof WidgetPanel.folder>[2];
  const panelFolder = (name: string, label: string, parts: PanelParts) =>
    WidgetPanel.folder(name, WidgetSettings.folderHeading(name, label), parts, sel, state.editing!.draft, open);
  const alignBox = (title: boolean) =>
    alignSelect(
      title ? 's-talign' : 's-valign',
      'Place',
      common((w: SF.Widget) => (title ? Widgets.titleAlignOf(w) : Widgets.valueAlignOf(w)))
    );
  const tickBox = (id: string, label: string, on: boolean) =>
    `<div class="field"><label class="inline"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${label}</label></div>`;
  const contentFolder = () => {
    if (typeof optItems === 'string') return opts ? panelFolder('opts', 'Content', { quick: opts, subs: [] }) : '';
    const items = optItems;
    const icon = WidgetSettings.tools(w0, state.editing!.draft, sel, undefined, undefined, true).ty('iconSize', 'Size of the picture');
    const parts = WidgetPanel.content(d0.type, items, (w0.opt || {}) as Record<string, unknown>, { '@iconSize': icon });
    return panelFolder('opts', 'Content', { ...parts, state: parts.subs.length ? `${parts.subs.length} subjects` : '' });
  };
  const taskFolders = () => {
    const s = WidgetPanel.shared(sel, state.editing!.draft, {
      showTitle: tickBox('s-showtitle', 'Show a title', showT !== false),
      title: single
        ? `<div class="field"><label for="s-title">Text</label><input id="s-title" type="text" maxlength="40" value="${esc(w0.title || '')}" placeholder="${esc(d0.title || d0.label)}"></div>`
        : '',
      titleAlign: alignBox(true),
      italic: tickBox('s-vital', 'Italic', !!common((w: SF.Widget) => !!w.valueItalic)),
      align: alignBox(false),
      theme: themeBox,
      touches: touchBox(false),
      borrowed: touchBox(true, 'Details from the other themes'),
      slant: slantSide,
      angle: slantAngle,
      slanted: sel.some((w: SF.Widget) => !!WidgetThemes.slantOf(w)),
      fx: fxBox,
      glow: glowParts
    });
    return (
      contentFolder() +
      panelFolder('title', 'Text', s.text) +
      panelFolder('frame', 'Look', s.look) +
      panelFolder('effects', 'Effects', s.effects) +
      panelFolder('status', 'Rules', s.states) +
      panelFolder('advanced', 'Saved styles', s.styles)
    );
  };
  const abtn = (k: string, t: string, tip?: string) =>
      (ARR_ICON as Record<string, string>)[k]
        ? `<button type="button" class="arr-i" data-arr="${k}" title="${esc(tip || t)}" aria-label="${esc(t)}">${(ARR_ICON as Record<string, string>)[k]}</button>`
        : `<button type="button" class="arr-t" data-arr="${k}"${tip ? ` title="${esc(tip)}"` : ''}>${t}</button>`,
    many = sel.length > 1;
  const sizeIn = (k: string, label: string) => {
    const v = common((w: any) => w[k]); // any: dynamic key
    return `<label>${label} <input type="number" data-size="${k}" min="${Widgets.MIN}" step="1" value="${v === undefined ? '' : esc(v)}" placeholder="${v === undefined ? 'different' : ''}"></label>`;
  };
  const alignTools = `<div class="field arrf"><label>Align ${many ? 'with the selection' : 'with the page'}</label>
      <div class="arr">${[
        ['left', 'Left'],
        ['center', 'Center'],
        ['right', 'Right']
      ]
        .map(([k, t]) => abtn('align-' + k, t))
        .join('')}</div><div class="arr">${[
        ['top', 'Top'],
        ['middle', 'Middle'],
        ['bottom', 'Bottom']
      ]
        .map(([k, t]) => abtn('align-' + k, t))
        .join('')}</div></div>`,
    spreadTools =
      sel.length > 2
        ? `<div class="field arrf"><label>Spread out evenly (the outer two stay)</label><div class="arr">${abtn('dist-x', 'Across')}${abtn('dist-y', 'Down')}</div></div>`
        : '',
    sizeTools = many
      ? `<div class="field"><label>Same size for all</label><div class="arrsize">${sizeIn('w', 'Width')}${sizeIn('h', 'Height')}</div><span class="muted hint">A widget stops at the edge of the page. Drag a corner of the frame round the selection to resize them all together.</span></div>`
      : '',
    mirrorTools = `<div class="field arrf"><label>Mirror</label><div class="arr">${many ? abtn('mirror-sel', 'In the selection', 'Left to right inside the box that holds the selection') : ''}${abtn('mirror-page', 'Across the page', 'To the other side of the middle of the page')}${many ? abtn('flip-sel', 'Flip top to bottom', 'Top to bottom inside the box that holds the selection') : ''}</div>
      <span class="muted hint">Mirroring left to right also swaps left and right text alignment and flips the pictures that have a Mirror setting. Made copies for the next lane with Duplicate? Mirror them across the page.</span></div>`,
    layerTools = `<div class="field arrf"><label>Layer</label><div class="arr">${abtn('layer-front', 'Bring to front', 'Place over every other widget')}${abtn('layer-forward', 'Bring forward', 'Move one layer closer to the front')}${abtn('layer-backward', 'Send backward', 'Move one layer closer to the back')}${abtn('layer-back', 'Send to back', 'Place behind every other widget')}</div><span class="muted hint">Layers decide which widget and shadow is on top where widgets overlap. The same order is used on every live race screen.</span></div>`;
  const geoBox = `<div class="field"><label>0 to ${Widgets.U} across, 0 to ${Math.round(Widgets.heightOf(state.editing!.draft))} down</label><div class="inline geo">${[
    ['x', 'Left'],
    ['y', 'Top'],
    ['w', 'Width'],
    ['h', 'Height']
  ]
    .map(
      ([k, t]) =>
        `<label>${t} <input type="number" data-geo="${k}" value="${Math.round(Number(w0[k as 'x' | 'y' | 'w' | 'h']) || 0)}" style="width:5em"></label>`
    )
    .join(' ')}</div></div>`;
  const tidyTools = `<div class="row"><button class="btn" id="s-tidy">Tidy to grid</button></div>${tidyHint}`;
  const n0 = (k: 'x' | 'y' | 'w' | 'h') => Math.round(Number(w0[k]) || 0);
  const arrangeFolder = () =>
    panelFolder('arrange', 'Arrange', {
      state: single ? `${n0('w')} × ${n0('h')}` : '',
      subs: [
        {
          name: 'Position and size',
          main: single ? geoBox : '',
          state: `${n0('w')} × ${n0('h')}`,
          find: 'place left top width height'
        },
        {
          name: many ? 'Align with each other' : 'Align with the page',
          main: alignTools + snapHint,
          find: 'align left center right top middle bottom'
        },
        { name: 'Spread and same size', main: spreadTools + sizeTools, find: 'spread out evenly same size for all' },
        { name: 'Layer', main: layerTools, find: 'bring to front send to back' },
        { name: 'Mirror and tidy', main: mirrorTools + tidyTools, find: 'mirror flip tidy to grid' }
      ]
    });
  // (2.4.0, SlotForgeRestyle.md "Editor Panels") the head: what kind of widget, its name, and its lane as two buttons (the Lane list stays, hidden, and does the work)
  const kindLine = single ? `${d0.perLane ? 'Per lane' : 'Once on screen'} · ${esc(d0.group || '')}` : 'Selection';
  const LANE_NAMES = ['Left lane', 'Right lane'];
  const laneBtns = allLane
    ? `<div class="insp-lanes" role="group" aria-label="Lane">${LANE_NAMES.map(
        (t, l) => `<button type="button" data-lanebtn="${l}" aria-pressed="${l === (lane ?? 0)}" title="${t}">${t.split(' ')[0]}</button>`
      ).join('')}</div>`
    : '';
  return `<header class="ed-insp"><span class="insp-k">${kindLine}</span><h3>${single ? esc(d0.label) : sel.length + ' widgets selected'}</h3>${laneBtns}</header>
    ${allLane ? `<div class="field insp-lanefield" hidden><label for="s-lane">Lane</label><select id="s-lane">${lane === undefined ? '<option value="" selected>(different)</option>' : ''}${LANE_NAMES.map((t, l) => `<option value="${l}"${l === lane ? ' selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}
    ${'<div class="side-find"><input type="search" id="s-find" placeholder="Find a setting…" aria-label="Find a setting" autocomplete="off"></div>'}
    ${arrangeFolder() + taskFolders()}
    <div class="row"><button class="btn" id="s-dup">Duplicate${allLane ? ' (other lane)' : ''}</button><button class="btn danger" id="s-del">Remove</button></div>`;
}

// drawing the editor: decorations, rows, geometry, the canvas and the side panel
function edDrawing({
  $,
  Hh,
  U,
  d,
  ed,
  hasGuides,
  mark,
  mounted,
  paintVersion
}: Pick<SF.LayoutEditorParts, '$' | 'Hh' | 'U' | 'd' | 'ed' | 'hasGuides' | 'mark' | 'mounted' | 'paintVersion'>) {
  const drawDecorations = () => {
    const H = Hh();
    const lines =
      d.guides.v.map((x: number) => `<i class="gl gl-v" style="left:${(x / U) * 100}%"></i>`).join('') +
      d.guides.h.map((y: number) => `<i class="gl gl-h" style="top:${(y / H) * 100}%"></i>`).join('');
    const gbox =
      ed.sel.length > 1
        ? (b =>
            `<div class="gbox" style="left:${(b.x / U) * 100}%;top:${(b.y / H) * 100}%;width:${(b.w / U) * 100}%;height:${(b.h / H) * 100}%">${['nw', 'ne', 'sw', 'se'].map(c => `<i class="h ${c}" data-gh="${c}"></i>`).join('')}</div>`)(
            Widgets.bbox(ed.sel)
          )
        : ''; // (the frame round several selected widgets, with a handle in each corner, 1.47.0)
    const sl = ed.snapLines
      ? ed.snapLines.v.map((x: number) => `<i class="snapl snapl-v" style="left:${(x / U) * 100}%"></i>`).join('') +
        ed.snapLines.h.map((y: number) => `<i class="snapl snapl-h" style="top:${(y / H) * 100}%"></i>`).join('')
      : ''; // (the pink lines while you drag: an edge lines up)
    return lines + gbox + sl;
  };
  const refreshDecorations = () => {
    $('canvas')
      .querySelectorAll(':scope > .gl,:scope > .gbox,:scope > .snapl')
      .forEach((el: Element) => el.remove());
    $('canvas').insertAdjacentHTML('beforeend', drawDecorations());
  };
  const drawGeometry = (group: SF.Widget[]) => {
    if (!mounted) {
      drawCanvas();
      return;
    }
    mounted.geometry(group, ed.sel);
    refreshDecorations();
  };
  const drawCanvas: (changed?: SF.Widget[]) => void = changed => {
    const H = Hh();
    $('canvas').style.aspectRatio = `${d.ratioW} / ${d.ratioH}`;
    $('canvas').style.backgroundSize = `${(10 / U) * 100}% ${(10 / H) * 100}%`;

    if (mounted) {
      mounted.sync(ed.sel, changed);
      refreshDecorations();
    } else {
      $('canvas').innerHTML =
        d.widgets.map((w: SF.Widget) => widgetHtml(w, ed.sel.includes(w), ed.sel.length === 1 && ed.sel[0] === w, d)).join('') +
        drawDecorations();
      fitEditorWidgets();
    }
    // the background picture is kept as one element (a big picture is not rebuilt on every move of a widget)
    if (Backdrop.has(d)) {
      const key = [d.bgImage, d.bgFit, d.bgBlur, d.bgBrightness, d.bgSaturation];
      // (!: bgKey is checked at the start of the condition)
      if (!ed.bgKey || key.some((v, i) => v !== ed.bgKey![i])) {
        ed.bgNode?.remove();
        ed.bgKey = key;
        ed.bgNode = Backdrop.node(d);
      }
      if (ed.bgNode !== $('canvas').firstChild) $('canvas').insertBefore(ed.bgNode, $('canvas').firstChild);
    } else {
      ed.bgNode?.remove();
      ed.bgKey = null;
      ed.bgNode = null;
    }
    WidgetThemes.canvas($('canvas'), d); // (the page of a themed layout: its colour, glow or paper)
    if ($('e-background')) $('e-background').setAttribute('aria-pressed', String(Backdrop.has(d)));
    LayoutTry.refreshWarn(ed, $('side')); // (2.4.0: the words a widget does not know)
    if ($('e-guides')) $('e-guides').setAttribute('aria-pressed', String(hasGuides()));
  };
  // which control of the panel has the focus (it keeps it when the panel is drawn again): its id or its data attributes
  const sideFocus = () => {
    const side = $('side'),
      now = document.activeElement as HTMLElement | null;
    if (!now || !side.contains?.(now) || now === side) return null;
    const seg = now.closest('.seg-btns')?.previousElementSibling as HTMLElement | null,
      el = seg || now,
      data = Object.entries(el.dataset).filter(([k]) => k !== 'seg' && k !== 'fold');
    const at = el.id
      ? '#' + CSS.escape(el.id)
      : data.length
        ? el.tagName.toLowerCase() +
          data.map(([k, v]) => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${CSS.escape(v || '')}"]`).join('')
        : '';
    const sub = now.tagName === 'SUMMARY' ? (now.parentElement as HTMLElement).dataset.sub : '';
    return sub ? `[data-sub="${CSS.escape(sub)}"]>summary` : at && at + (seg ? '+.seg-btns>[aria-pressed=true]' : '');
  };
  const drawSide = () => {
    const focus = sideFocus(),
      // what was opened by hand and is not remembered elsewhere: the details of an effect, and any subfolder while Find shows its matches
      fxOpen = [...($('side').querySelectorAll?.('.fx-more[open]') || [])].map(
        (x: Element) => (x.parentElement?.querySelector('input[data-fx]') as HTMLElement | null)?.id || ''
      ),
      idOf = (x: HTMLElement) => x.dataset.sub || 'more:' + x.dataset.submore,
      was = new Map<string, boolean>(
        sideFind
          ? [...($('side').querySelectorAll?.('.ws-sub,.sub-more') || [])].map((x: HTMLDetailsElement): [string, boolean] => [
              idOf(x),
              x.open
            ])
          : []
      );
    $('side').innerHTML = sideHtml();
    fxOpen.forEach(id => {
      const more = id && $(id)?.closest('.fx-row')?.querySelector('.fx-more');
      if (more) more.open = true;
    });
    $('side')
      .querySelectorAll('[data-mixed]')
      .forEach((el: HTMLInputElement) => (el.indeterminate = true)); // (on for some of the selected widgets)
    foldSideHints($('side'));
    segmentSelects($('side'));
    // (a search typed before the panel was drawn again stays)
    const find = $('side').querySelector('#s-find') as HTMLInputElement | null;
    if (find && sideFind) {
      find.value = sideFind;
      findSetting($('side'), sideFind);
      $('side')
        .querySelectorAll('.ws-sub,.sub-more')
        .forEach((x: HTMLDetailsElement) => {
          if (was.has(idOf(x))) x.open = !!was.get(idOf(x));
        });
    } else sideFind = '';
    LayoutTry.refreshWarn(ed, $('side'));
    fitPanels();
    if (typeof WidgetFonts !== 'undefined')
      for (const [role, id] of [
        ['title', 's-tbold'],
        ['value', 's-vbold']
      ]) {
        const input = $(id),
          weights = ed.sel.map((w: SF.Widget) => WidgetFonts.resolve(w, d)[role + 'Weight']);
        if (input && weights.some(Boolean)) {
          input.disabled = true;
          input.checked = weights.every((n: number) => n >= 700);
          const note = document.createElement('small');
          note.className = 'muted hint';
          note.textContent = 'Weight is set under Fonts. Clear that weight override to use this switch.';
          input.closest('.field').appendChild(note);
        }
      }

    if (focus) ($('side').querySelector(focus) as HTMLElement | null)?.focus({ preventScroll: true });
    attachFrames(
      $('side'),
      (key: string) => (ed.sel[0].opt || {})[key],
      (key: string, f: unknown) => {
        ed.sel.forEach((w: SF.Widget) => {
          w.opt = w.opt || {};
          w.opt[key] = f;
        });
        mark();
      }
    );
  };
  const refreshAssets = () => {
    if (typeof EditorData === 'undefined') return;
    EditorData.refresh(api, ed)
      .then((changed: boolean) => {
        if (changed && state.editing === ed && ed.paintVersion === paintVersion && $('canvas')) {
          mounted?.invalidate();
          drawCanvas();
          drawSide();
        }
      })
      .catch((error: Error) => {
        if (state.editing === ed && ed.paintVersion === paintVersion && $('e-msg'))
          $('e-msg').textContent = 'Preview could not be loaded: ' + error.message;
      });
  };
  const redraw = () => {
    drawCanvas();
    drawSide();
    refreshAssets();
  };
  redraw();
  if (!panelFitWired && window.addEventListener) {
    panelFitWired = true;
    window.addEventListener('resize', fitPanels);
    window.addEventListener('scroll', fitPanels, { passive: true });
  }
  // only the lines that say how things are set (and Back to standard, when a setting became the widget's own): the fields stay as they are
  const refreshLines = (typed: Node | null = null) => {
    const now = document.createElement('div');
    now.innerHTML = sideHtml();
    const swap = (from: Element | null | undefined, to: Element | null) => {
      if (from && to && from.innerHTML !== to.innerHTML) to.innerHTML = from.innerHTML;
    };
    $('side')
      .querySelectorAll('.sg-subs')
      .forEach((g: HTMLElement) =>
        swap(now.querySelector(`.sg-subs[data-side="${CSS.escape(g.dataset.side || '')}"]>summary`), g.querySelector(':scope>summary'))
      );
    $('side')
      .querySelectorAll('.ws-sub')
      .forEach((x: HTMLElement) => {
        const n = now.querySelector(`.ws-sub[data-sub="${CSS.escape(x.dataset.sub || '')}"]`);
        swap(n?.querySelector(':scope>summary'), x.querySelector(':scope>summary'));
      });
    // a setting that came or went with the one that was changed (not in the part that is being typed in), and Back to standard
    const part = (root: ParentNode) => [...root.querySelectorAll('.ws-quick,.ws-sub>.sub-b')] as HTMLElement[],
      key = (x: HTMLElement) => x.parentElement?.dataset.sub || 'quick|' + x.parentElement?.dataset.side,
      holds = (x: HTMLElement) =>
        [...x.querySelectorAll('select,input,textarea')].map(c => c.id || JSON.stringify({ ...(c as HTMLElement).dataset, seg: 0 })).join();
    const fresh = new Map(part(now).map(x => [key(x), x]));
    part($('side')).forEach(x => {
      const n = fresh.get(key(x));
      if (!n) return;
      if (holds(n) !== holds(x) && !x.contains(document.activeElement) && !x.contains(typed)) {
        x.innerHTML = n.innerHTML;
        segmentSelects(x);
        foldSideHints(x);
        return;
      }
      const had = x.querySelector('.sub-reset'),
        has = n.querySelector('.sub-reset');
      if (has && !had) x.append(has);
      else if (had && !has) had.remove();
    });
  };
  return { drawCanvas, drawGeometry, drawSide, redraw, refreshLines };
}
// adding widgets; saving, going back, removing and duplicating
function edAddAndSave({
  $,
  Hh,
  U,
  d,
  ed,
  hist,
  mark,
  redraw,

  step
}: Pick<SF.LayoutEditorParts, '$' | 'Hh' | 'U' | 'd' | 'ed' | 'hist' | 'mark' | 'redraw' | 'step'>) {
  window.editorAddCustom = (id: string) => {
    // a saved widget from the Widget Builder: add its kind, then give the copy its text, size and look
    const r = (ed.customWidgets || []).find((x: { id: string }) => x.id === id);
    if (!r) return;
    const size = wbToWidget(r, 0),
      g = addWidget(r.type, size.w, size.h),
      c = wbToWidget(r, g.lane);
    Object.assign(g, {
      opt: c.opt,
      textSize: c.textSize,
      valueBold: c.valueBold,
      valueItalic: c.valueItalic,
      title: c.title,
      showTitle: c.showTitle,
      src: r.id // (2.4.0: the copy knows the widget it came from, so saving the widget can update it)
    });
    step();
    redraw();
  };
  window.editorAdd = (type: string) => {
    addWidget(type);
    hist.commit();
  };
  const addWidget = (type: string, w?: number, h?: number) => {
    const def = Widgets.def(type),
      H = Hh();
    const lane = !def.perLane ? null : Math.min(Widgets.LANES - 1, d.widgets.filter((w: SF.Widget) => w.type === type).length);
    const g = Widgets.newWidget(type, lane, 20, 20);
    g.w = Math.min(w ?? g.w, U);
    g.h = Math.min(h ?? g.h, H);

    const free = (x: number, y: number) =>
      !d.widgets.some((o: SF.Widget) => x < o.x! + o.w && o.x! < x + g.w && y < o.y! + o.h && o.y! < y + g.h);
    outer: for (let y = 10; y + g.h <= H; y += 10)
      for (let x = 10; x + g.w <= U; x += 10)
        if (free(x, y)) {
          g.x = x;
          g.y = y;
          break outer;
        }
    // (2.4.0 review) no free spot (a full page): the widget still stays on the page
    g.x = Math.max(0, Math.min(g.x, U - g.w));
    g.y = Math.max(0, Math.min(g.y, H - g.h));
    d.widgets.push(g);
    ed.sel = [g];
    mark();
    redraw();
    return g;
  };

  let savingP: Promise<boolean> | null = null; // (a second click, or Ctrl+S, while the first is being written is the same save: a layout that is new would be added twice)
  const saveNow = async () => {
    ed.cancelGesture?.();
    d.name = d.name.trim();
    if (!d.name) {
      $('e-msg').textContent = `Please give the layout a name.`;
      return false;
    }
    const token = hist.commit(); // what is saved is this state, whatever is changed while the save runs

    const data = clone({
      name: d.name,
      note: (d.note || '').trim(),
      ratioW: d.ratioW,
      ratioH: d.ratioH,
      widgets: [...d.widgets, ...(ed.unknown || [])], // (2.4.0 review: the widgets this version does not know, back)
      guides: d.guides,
      laneColors: d.laneColors,
      ...Frame.pickLayout(d),
      ...Backdrop.pick(d)
    });
    try {
      if (ed.id) await api.update('layouts', ed.id, { ...clone(Frame.LAYOUT_CLEARED), ...data });
      else {
        const row = await api.add('layouts', data);
        ed.id = row.id;
      }
    } catch (x: unknown) {
      const box = $('e-msg'); // (gone when the editor was left meanwhile)
      if (box) box.textContent = 'Could not save: ' + ((x as Error)?.message || x);
      return false;
    }
    hist.markSaved(token);
    ed.dirty = !hist.isClean();
    $('e-msg').textContent = 'Saved.';
    return true;
  };
  window.editorSave = () =>
    savingP ||
    (savingP = saveNow().finally(() => {
      savingP = null;
    }));
  // Undo and redo: the editor is drawn again from the remembered state
  const goBack = (redo: boolean) => {
    ed.cancelGesture?.();
    if (!(redo ? hist.redo() : hist.undo())) {
      $('e-msg').textContent = redo ? 'Nothing to redo.' : 'Nothing to undo.';
      return false;
    }
    ed.dirty = !hist.isClean();
    renderEditor();
    document.getElementById('e-msg').textContent = redo ? 'Redone.' : 'Undone.';
    return true;
  };
  window.editorUndo = () => goBack(false);
  window.editorRedo = () => goBack(true);
  const removeSel = () => {
    d.widgets = d.widgets.filter((w: SF.Widget) => !ed.sel.includes(w));
    ed.sel = [];
    step();
    redraw();
  };
  const duplicateSel = () => {
    if (!ed.sel.length) return;
    const src = [...ed.sel],
      copies = Widgets.duplicateWidgets(src, ed.dupStep, U, Hh());
    // (2.4.0 review: a cell of a row design has no lane of its own to move on to)
    d.widgets.push(...copies);
    ed.lastDup = { srcBox: Widgets.bbox(src), copies };
    ed.sel = copies;
    step();
    redraw();
    $('e-msg').textContent = '';
  };
  return { duplicateSel, removeSel };
}
// arranging and tidying the selection
function edArranging({
  $,
  Hh,
  U,
  d,
  ed,
  mark,
  redraw,
  step
}: Pick<SF.LayoutEditorParts, '$' | 'Hh' | 'U' | 'd' | 'ed' | 'mark' | 'redraw' | 'step'>) {
  // Arrange (1.47.0): line up, spread out, mirror. Each is one step for Undo.
  const arrange = (kind: string) => {
    const list = ed.sel;
    if (!list.length) return;
    const H = Hh(),
      n = list.length,
      words = `${n} widget${n === 1 ? '' : 's'}`;
    let nb = null,
      msg = '',
      mirrorX = false;
    if (kind.startsWith('layer-')) {
      const where = kind.slice(6),
        stacked = Widgets.stackWidgets(d.widgets, list, where);
      if (stacked.every((w, i) => w === d.widgets[i])) {
        $('e-msg').textContent =
          where === 'front' ? 'Already at the front.' : where === 'back' ? 'Already at the back.' : 'Already at that layer.';
        return;
      }
      d.widgets = stacked;
      step();
      redraw();
      $('e-msg').textContent =
        `${where === 'front' ? 'Brought' : where === 'back' ? 'Sent' : 'Moved'} ${words} ${where === 'front' ? 'to the front' : where === 'back' ? 'to the back' : where === 'forward' ? 'forward' : 'backward'}.`;
      return;
    } else if (kind.startsWith('align-')) {
      const where = kind.slice(6);
      nb = Widgets.alignRects(list, where, n > 1 ? Widgets.bbox(list) : { x: 0, y: 0, w: U, h: H });
      msg = `Aligned ${words} ${({ left: 'to the left', center: 'in the center', right: 'to the right', top: 'to the top', middle: 'in the middle', bottom: 'to the bottom' } as Record<string, string>)[where]}.`;
    } else if (kind === 'dist-x' || kind === 'dist-y') {
      if (n < 3) return;
      nb = Widgets.distributeRects(list, kind === 'dist-x' ? 'x' : 'y');
      if (!nb) {
        $('e-msg').textContent = 'The widgets are wider together than the room between the outer two, so there is no space to share out.';
        return;
      }
      msg = `Spread ${words} out evenly ${kind === 'dist-x' ? 'across' : 'down'}.`;
    } else if (kind === 'mirror-sel' || kind === 'mirror-page' || kind === 'flip-sel') {
      if (kind !== 'mirror-page' && n < 2) return;
      mirrorX = kind !== 'flip-sel';
      nb = Widgets.mirrorRects(list, kind === 'mirror-sel' ? 'sel-x' : kind === 'mirror-page' ? 'page-x' : 'sel-y', U, H);
      msg =
        kind === 'flip-sel'
          ? `Flipped ${words} top to bottom.`
          : `Mirrored ${words} ${kind === 'mirror-sel' ? 'in the selection' : 'across the page'}.`;
    } else return;
    const moved = list.filter((g: SF.Widget, i: number) => g.x !== nb[i].x || g.y !== nb[i].y).length;
    if (!moved && !mirrorX) {
      $('e-msg').textContent = 'They were already there.';
      return;
    }
    list.forEach((g: SF.Widget, i: number) => {
      Object.assign(g, nb[i]);
      if (mirrorX) Object.assign(g, Widgets.mirrorSettings(g));
    });
    step();
    redraw();
    $('e-msg').textContent = msg;
  };
  // Tidy to grid: the selected widgets, or all of them when nothing is selected
  const tidySel = () => {
    const list = ed.sel.length ? ed.sel : d.widgets,
      nb = Widgets.tidy(list, U, Hh());
    const changed = list.filter(
      (g: SF.Widget, i: number) => g.x !== nb[i].x || g.y !== nb[i].y || g.w !== nb[i].w || g.h !== nb[i].h
    ).length;
    if (changed) {
      list.forEach((g: SF.Widget, i: number) => Object.assign(g, nb[i]));
      step();
      redraw();
    }
    $('e-msg').textContent = changed
      ? `Tidied ${changed} widget${changed === 1 ? '' : 's'} to the grid.`
      : 'Everything was already on the grid.';
  };

  // toolbar
  $('e-name').oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
    d.name = e.target.value;
    mark();
  };
  $('e-note').oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
    d.note = e.target.value;
    mark();
  };
  return { arrange, tidySel };
}
// the size and the ratio of the canvas
function edCanvasSize({
  $,
  Hh,
  d,
  drawCanvas,
  ed,
  hist,
  mark,
  redraw,

  step
}: Pick<SF.LayoutEditorParts, '$' | 'Hh' | 'd' | 'drawCanvas' | 'ed' | 'hist' | 'mark' | 'redraw' | 'step'>) {
  // the widgets the last ratio cut or moved, and where they were: from 4:3 to 16:10 the page is 16:3 for a moment, and what did not fit then
  // goes back when the page is higher again (unless the widget was changed meanwhile)
  let cut: { g: SF.Widget; y: number; h: number; toY: number; toH: number }[] = [];
  const setRatio = (w: number | string, h: number | string) => {
    d.ratioW = w as number;
    d.ratioH = h as number;
    const H = Hh(),
      before = cut;
    cut = [];
    d.widgets.forEach((g: SF.Widget) => {
      const was = before.find(c => c.g === g && c.toY === g.y && c.toH === g.h),
        y = was ? was.y : g.y!,
        h0 = was ? was.h : g.h;
      g.y = Math.min(y, Math.max(0, H - h0));
      g.h = Math.min(h0, H);
      if (g.y !== y || g.h !== h0) cut.push({ g, y, h: h0, toY: g.y, toH: g.h });
    });
    mark();
    drawCanvas();
  };
  $('e-ratio').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => {
    if (e.target.value === 'custom') {
      $('e-custom').hidden = false;
      return;
    }
    const p = PRESETS.find(x => x[0] === e.target.value);
    $('e-custom').hidden = true;
    $('e-rw').value = p![1];
    $('e-rh').value = p![2];
    setRatio(p![1], p![2]);
    hist.commit();
  };
  const customRatio = () => {
    const w = Number($('e-rw').value),
      h = Number($('e-rh').value);
    if (!(w >= 1 && h >= 1)) return;
    setRatio(w, h);
    hist.commit();
  };

  // (when the number is finished, not at every key: the 1 of 10 would make the page 16:1 and cut every widget to it)
  $('e-rw').onchange = customRatio;
  $('e-rh').onchange = customRatio;

  $('e-lradius').oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
    const v = Frame.cornerPct(e.target.value);
    d.radius = v === null ? '' : v;
    mark();
    drawCanvas();
  };
  $('e-snap').onchange = (e: SF.DomEventOn<HTMLInputElement>) => {
    ed.snap = e.target.checked;
  };
  $('e-lanestyle').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => {
    if (!Frame.LANE_STYLES.some(x => x[0] === e.target.value)) return;
    d.laneColorStyle = e.target.value;
    step();
    redraw();
  };
  $('e-undo').onclick = () => window.editorUndo!(); // (!: edAddAndSave set the editor's window functions before this, and the two lines below)
  $('e-redo').onclick = () => window.editorRedo!();
  ed.syncUndo!(); // (!: renderEditor set it before it called this)
  $('e-save').onclick = () => window.editorSave!();
  pbWatch(view, () => ed.dirty || !hist.isClean());
  const pbPop = $('e-pagesettings');
  if (pbPop) pbPop.ontoggle = () => (ed.pbOpen = pbPop.open);
  const palSearch = $('e-palsearch');
  if (palSearch)
    palSearch.oninput = () => {
      const q = String(palSearch.value || '')
        .trim()
        .toLowerCase();
      document.querySelectorAll('.ed-pal .palgroup').forEach(g => {
        let any = false;
        g.querySelectorAll('button').forEach((b: HTMLButtonElement) => {
          const hit =
            !q ||
            String(b.textContent || '')
              .toLowerCase()
              .includes(q) ||
            String(g.dataset.pal || '')
              .toLowerCase()
              .includes(q);
          b.hidden = !hit;
          any = any || hit;
        });
        g.hidden = !any;
        if (q) g.open = any;
        else g.open = state.palOpen!.has(g.dataset.pal);
      });
    };
}
// the palette and the back button
function edPalette({
  $,
  Hh,
  U,
  d,
  drawCanvas,
  ed,
  hasGuides,
  redraw,

  step
}: Pick<SF.LayoutEditorParts, '$' | 'Hh' | 'U' | 'd' | 'drawCanvas' | 'ed' | 'hasGuides' | 'redraw' | 'step'>) {
  $('e-back').onclick = async () => {
    if (ed.dirty) {
      if (!(await Dialog.confirm('Discard your unsaved layout changes?', { ok: 'Discard changes', cancel: 'Keep editing', danger: true })))
        return;
      if (state.editing !== ed) return; // (the editor was closed meanwhile)
    }
    editorLeave();
    render();
  };
  document.querySelector('.ed-pal').addEventListener &&
    document.querySelector('.ed-pal').addEventListener(
      'toggle',
      (ev: SF.DomEventOn<HTMLDetailsElement>) => {
        const d = ev.target;
        if (d && d.dataset && d.dataset.pal) {
          if (d.open) state.palOpen!.add(d.dataset.pal);
          else state.palOpen!.delete(d.dataset.pal);
        }
      },
      true
    );
  document.querySelector('.ed-pal').onclick = (e: SF.DomEventOn) => {
    const b = e.target.closest('[data-add]');
    if (b) window.editorAdd!(b.dataset.add); // (!: set by edAddAndSave, which runs first)
    const c = e.target.closest('[data-addcw]');
    if (c) window.editorAddCustom!(c.dataset.addcw);
  };

  // guidelines: evenly spaced lines to snap to, shown only here in the editor; the button again turns them off
  $('e-guides').onclick = () => {
    if (hasGuides()) {
      d.guides = { v: [], h: [] };
      step();
      redraw();
      return;
    }
    dlg.innerHTML = `<form id="gform"><h3>Guidelines</h3><p class="muted">Evenly spaced lines that widgets stick to. They only show in the editor.</p>
      <div class="field"><label for="g-n">Number of equal parts (2 to 12)</label><input id="g-n" type="number" min="2" max="12" value="2"></div>
      <div class="field"><label><input type="radio" name="g-dir" id="g-dir-v" checked> Vertical lines (parts side by side)</label>
        <label><input type="radio" name="g-dir" id="g-dir-h"> Horizontal lines (parts below each other)</label><label><input type="radio" name="g-dir" id="g-dir-b"> Both</label></div>
      <p class="error" id="gerr" role="alert"></p><div class="row"><button class="btn primary" type="submit">Place guidelines</button><button class="btn" type="button" id="g-cancel">Cancel</button></div></form>`;
    $('g-cancel').onclick = () => dlg.close();
    $('gform').onsubmit = (ev: Event) => {
      ev.preventDefault();
      const n = Number($('g-n').value);
      if (!Number.isInteger(n) || n < 2 || n > 12) {
        $('gerr').textContent = `Please enter a number from 2 to 12.`;
        return;
      }
      d.guides = Widgets.guidesFor(n, $('g-dir-h').checked ? 'horizontal' : $('g-dir-b').checked ? 'both' : 'vertical', U, Hh());
      step();
      dlg.close();
      redraw();
    };
    dlg.onclick = null;
    dlg.onchange = null;
    dlg.showModal();
  };

  // lane colours: a text and background colour per lane, inherited by that lane's widgets unless they have their own
  $('e-lanecolors').onclick = () => {
    const row = (i: number) => {
      const c = (d.laneColors || [])[i] || {};
      return `<tr><td>${i ? 'Right' : 'Left'} lane</td><td><input type="color" id="lc-t-${i}" value="${esc(c.text || '#ffffff')}" aria-label="${i ? 'Right' : 'Left'} lane text colour"> <label><input type="checkbox" id="lc-tt-${i}" ${c.text ? '' : 'checked'}> Theme</label></td>
        <td><input type="color" id="lc-b-${i}" value="${esc(c.bg || '#333333')}" aria-label="${i ? 'Right' : 'Left'} lane background colour"> <label><input type="checkbox" id="lc-bt-${i}" ${c.bg ? '' : 'checked'}> Theme</label></td></tr>`;
    };
    dlg.innerHTML = `<form id="lform"><h3>Lane colours</h3><p class="muted">Every widget of a lane uses these colours, unless the widget has its own.</p>
      <table class="fields"><tr><th></th><th>Text</th><th>Background</th></tr>${Array.from({ length: Widgets.LANES }, (_, i) => row(i)).join('')}</table>
      <div class="row"><button class="btn primary" type="submit">Apply</button><button class="btn" type="button" id="l-cancel">Cancel</button></div></form>`;
    $('l-cancel').onclick = () => dlg.close();
    $('lform').onsubmit = (ev: Event) => {
      ev.preventDefault();
      d.laneColors = Array.from({ length: Widgets.LANES }, (_, i) => ({
        text: $('lc-tt-' + i).checked ? '' : $('lc-t-' + i).value,
        bg: $('lc-bt-' + i).checked ? '' : $('lc-b-' + i).value
      }));
      step();
      dlg.close();
      drawCanvas();
    };
    dlg.onclick = null;
    dlg.onchange = null;
    dlg.showModal();
  };
}
// the appearance folder
function edAppearance({ $, d, redraw, step }: Pick<SF.LayoutEditorParts, '$' | 'd' | 'redraw' | 'step'>) {
  // the page background: a picture behind all the widgets, and filters that only change the picture
  if ($('e-appearance'))
    $('e-appearance').onclick = () => {
      const draft = {
        appearance: clone(d.widgetAppearance || {}),
        fonts: clone(d.widgetFonts || {}),
        lane: 0,
        w: 250,
        h: 170,
        theme: WidgetThemes.layoutTheme(d)
      };
      const openDefaults = new Set(['frame']);
      const show = () => {
        const panels = WidgetSettings.panel(draft, { ...d, widgetAppearance: {}, widgetFonts: {} }, [draft], { defaults: true });
        const folder = (key: string, label: string, body: string) =>
          `<details class="sidegroup" data-side="${key}"${openDefaults.has(key) ? ' open' : ''}><summary>${WidgetSettings.folderHeading(key, label)}</summary>${body}</details>`;
        const themeField =
          typeof WidgetThemes === 'undefined'
            ? ''
            : `<div class="field"><label for="wa-theme">Widget theme</label><select id="wa-theme">${WidgetThemes.THEMES.map(([k, t]) => `<option value="${k}"${k === draft.theme ? ' selected' : ''}>${t}</option>`).join('')}</select><span class="muted hint">A whole look for every widget of this layout: Endurance (daylight rows on navy), Night Race (glass and light trails), Grand Prix TV (dark glass as on a Grand Prix broadcast) or Heritage (a sixties race programme). A widget can have its own theme (its Appearance).</span></div>`;
        dlg.innerHTML = `<div class="ws-defaults"><h3>Widget appearance — layout defaults</h3><p class="muted">Applies to widgets without their own override, including widgets added later. Individual settings win. Changes apply when you choose Save defaults.</p>${themeField}${folder('title', 'Fonts', panels.fonts)}${folder('frame', 'Appearance', panels.appearance)}${folder('advanced', 'Advanced', panels.advanced)}<div class="row"><button class="btn" id="wa-cancel">Cancel</button><button class="btn" id="wa-clear">Clear defaults</button><button class="btn primary" id="wa-save">Save defaults</button></div></div>`;
        dlg.querySelectorAll('details[data-side]').forEach(
          (el: HTMLDetailsElement) =>
            (el.ontoggle = () => {
              if (!el.isConnected) return;
              if (el.open) openDefaults.add(el.dataset.side!);
              else openDefaults.delete(el.dataset.side!);
            })
        );
        $('wa-cancel').onclick = () => dlg.close();
        $('wa-clear').onclick = () => {
          draft.appearance = {};
          draft.fonts = {};
          draft.theme = '';
          show();
        };
        $('wa-save').onclick = () => {
          d.widgetAppearance = Frame.cleanAppearance(draft.appearance);
          d.widgetFonts = WidgetFonts.clean(draft.fonts);
          {
            const t = WidgetThemes.clean(draft.theme);
            if (t) d.widgetTheme = t;
            else delete d.widgetTheme;
          }
          step();
          dlg.close();
          redraw();
        };
      };
      dlg.oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
        const t = e.target;
        if (t.id === 'wa-theme') draft.theme = t.value;
        if (t.type === 'range' && t.previousElementSibling?.tagName === 'OUTPUT') t.previousElementSibling.textContent = t.value + '%';
        if (t.dataset.ws)
          WidgetSettings.change(draft, t.dataset.ws, t.dataset.key!, (t.type === 'checkbox' ? t.checked : t.value) as string | number); // (WidgetSettings.change takes a tick box's boolean too)
      };
      dlg.onchange = (e: SF.DomEventOn<HTMLInputElement>) => {
        if (e.target.dataset.ws) show();
      };
      dlg.onclick = async (e: SF.DomEventOn) => {
        const b = e.target.closest('[data-ws-action]');
        if (!b) return;
        if (b.dataset.wsAction === 'font-scan') {
          b.disabled = true;
          try {
            await WidgetFonts.scan();
            if (dlg.open) show();
          } catch (err: unknown) {
            b.disabled = false;
            b.closest('.ws-section').querySelector('.hint').textContent = (err as Error).message;
          }
          return;
        }
        if (b.dataset.wsAction === 'font-highvis') WidgetFonts.highVisibility(draft);
        if (b.dataset.wsAction === 'font-reset') delete draft.fonts;
        if (b.dataset.wsAction === 'reverse')
          WidgetSettings.change(draft, 'appearance', 'angle', (Frame.appearance(draft).angle + 180) % 360);
        if (b.dataset.wsAction === 'inherit' && draft.appearance) delete draft.appearance[b.dataset.key];
        if (b.dataset.wsAction === 'reset-group') WidgetSettings.resetGroup(draft, b.dataset.group);
        show();
      };
      show();
      dlg.showModal();
    };
}
// the grid
function edGrid({ $, U, d, drawCanvas, hist, mark }: Pick<SF.LayoutEditorParts, '$' | 'U' | 'd' | 'drawCanvas' | 'hist' | 'mark'>) {
  $('e-background').onclick = () => {
    const slider = (
      id: string,
      label: string | number | null | undefined,
      v: number | null | undefined,
      min: number,
      max: number,
      hint: string,
      always?: boolean
    ) =>
      `<div class="field"><label for="${id}">${label} <output id="${id}-v">${v}%</output></label><input id="${id}" type="range" min="${min}" max="${max}" step="1" value="${v}"${always || Backdrop.has(d) ? '' : ' disabled'}>${hint ? `<span class="muted hint">${hint}</span>` : ''}</div>`;
    const preview = () => {
      const sample = Frame.css('', {}, 'var(--muted)', d);
      return `<div class="bgprev" id="bg-prev" style="aspect-ratio:${d.ratioW} / ${d.ratioH}">${Backdrop.html(d)}
      <div class="lw" style="left:6%;top:10%;width:38%;height:26%;font-size:5cqw;${sample}">Reaction</div><div class="lw" style="left:50%;top:10%;width:44%;height:26%;font-size:5cqw;font-weight:600;${sample}">0.514</div>
      <div class="lw" style="left:6%;top:46%;width:88%;height:40%;font-size:6cqw;font-weight:600;${sample}">Alex &nbsp; 1.0421</div></div>`;
    };
    const show = () => {
      dlg.innerHTML = `<form id="bgform"><h3>Page background</h3>
        <p class="muted">A picture behind all the widgets of this layout. The filters only change the picture, never the widgets. The widgets in the preview are samples.</p>
        ${preview()}
        <div class="field"><label for="bg-file">Picture</label><div class="inline"><input type="file" id="bg-file" accept="image/*">${Backdrop.has(d) ? ' <button class="btn" type="button" id="bg-clear">Remove</button>' : ''}</div>
          ${Backdrop.has(d) ? '' : '<span class="muted hint">No picture: the theme colour is the background.</span>'}</div>
        <div class="field"><label for="bg-fit">Fit</label><select id="bg-fit"${Backdrop.has(d) ? '' : ' disabled'}>${Backdrop.FITS.map(([k, t]) => `<option value="${k}"${k === Backdrop.fit(d) ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        ${slider('bg-blur', 'Blur', Backdrop.blur(d), 0, 100, 'Softens the picture so it does not compete with the numbers.')}
        ${slider('bg-bright', 'Brightness', Backdrop.brightness(d), 20, 150, '100% is as it is; lower makes it darker.')}
        ${slider('bg-sat', 'Colour', Backdrop.saturation(d), 0, 200, '0% is black and white, 100% is as it is.')}
        <h4>Widgets</h4>
        ${slider('bg-wtrans', 'Widget transparency', Frame.layoutTransparency(d), 0, 100, 'The look of all widgets of this layout, also the ones you add later. Fades the widget background and border, not the text. A widget can have its own setting (Background and border) that wins.', true)}
        <p class="error" id="bg-err" role="alert"></p>
        <div class="row"><button class="btn" type="button" id="bg-reset">Reset filters</button><button class="btn primary" type="submit">Done</button></div></form>`;
      const again = (single?: boolean) => {
        mark();
        drawCanvas();
        if (single) hist.commit();
      };
      const refresh: (single?: boolean) => void = single => {
        $('bg-prev').outerHTML = preview();
        again(single);
      };
      $('bg-file').onchange = async (e: SF.DomEventOn<HTMLInputElement>) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        try {
          d.bgImage = await resizeImage(f, 1920);
          again(true);
          show();
        } catch (x: unknown) {
          $('bg-err').textContent = (x as Error).message;
        }
      };
      if ($('bg-clear'))
        $('bg-clear').onclick = () => {
          d.bgImage = '';
          again(true);
          show();
        };
      $('bg-fit').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => {
        d.bgFit = e.target.value;
        refresh(true);
      };
      $('bg-wtrans').oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
        d.widgetTransparency = Frame.layoutTransparency({ widgetTransparency: e.target.value });
        $('bg-wtrans-v').textContent = `${d.widgetTransparency}%`;
        refresh();
      };
      [
        ['bg-blur', 'bgBlur'],
        ['bg-bright', 'bgBrightness'],
        ['bg-sat', 'bgSaturation']
      ].forEach(([id, key]) => {
        $(id).oninput = (e: SF.DomEventOn<HTMLInputElement>) => {
          (d as unknown as Record<string, unknown>)[key] = Number(e.target.value);
          $(id + '-v').textContent =
            `${Backdrop[{ bgBlur: 'blur', bgBrightness: 'brightness', bgSaturation: 'saturation' }[key] as 'blur' | 'brightness' | 'saturation'](d)}%`;
          refresh();
        };
      });
      $('bg-reset').onclick = () => {
        d.bgBlur = 0;
        d.bgBrightness = 100;
        d.bgSaturation = 100;
        again(true);
        show();
      };
      $('bgform').onsubmit = (ev: Event) => {
        ev.preventDefault();
        dlg.close();
      };
    };
    show();
    dlg.onclick = null;
    dlg.onchange = null;
    dlg.showModal();
  };

  // selecting, dragging and resizing: the geometry rules live in widgets.js
  const toUnits = (ev: { clientX: number; clientY: number }, rect: DOMRect) => ({
    x: ((ev.clientX - rect.left) * U) / rect.width,
    y: ((ev.clientY - rect.top) * U) / rect.width
  });
  return { toUnits };
}
// dragging, the marquee and group resize
function edGestures({
  $,
  Hh,
  U,
  d,
  drawGeometry,
  drawSide,
  ed,
  hist,
  mark,
  redraw,
  toUnits
}: Pick<SF.LayoutEditorParts, '$' | 'Hh' | 'U' | 'd' | 'drawGeometry' | 'drawSide' | 'ed' | 'hist' | 'mark' | 'redraw' | 'toUnits'>) {
  const gesture = (start: PointerEvent, apply: (ev: PointerEvent) => void, finish: (draw: boolean) => void) => {
    let ended = false;
    const queue =
      typeof EditorCanvas !== 'undefined'
        ? EditorCanvas.latest((ev: PointerEvent) => {
            if (!ended && state.editing === ed) apply(ev);
          })
        : null;
    const accepts = (ev: PointerEvent) => start.pointerId === undefined || ev.pointerId === undefined || start.pointerId === ev.pointerId;
    const move = (ev: any) => {
      // any: a pointer event, handed on to EditorCanvas.latest's queue (whose push is typed for a number, editorcanvas.ts)
      if (accepts(ev)) {
        if (queue) queue.push(ev);
        else apply(ev);
      }
    };
    const end = (draw = true) => {
      if (ended) return;
      queue?.flush();
      ended = true;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', blur);
      ed.cancelGesture = null;
      finish(draw);
    };
    const up = (ev: PointerEvent) => {
        if (accepts(ev)) end();
      },
      blur = () => end();
    ed.cancelGesture = () => end(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', blur);
  };
  const marquee = (e: PointerEvent) => {
    const rect = $('canvas').getBoundingClientRect(),
      s = toUnits(e, rect),
      base = e.shiftKey ? [...ed.sel] : [];
    const m = document.createElement('div');
    m.className = 'marq';
    $('canvas').appendChild(m);
    let moved = false;
    const hit = (r: { x: number; y: number; w: number; h: number }) =>
      d.widgets.filter((w: SF.Widget) => w.x! < r.x + r.w && r.x < w.x! + w.w && w.y! < r.y + r.h && r.y < w.y! + w.h);
    const move = (ev: PointerEvent) => {
      const p = toUnits(ev, rect),
        r = { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) };
      moved = moved || r.w > 3 || r.h > 3;
      Object.assign(m.style, {
        left: `${(r.x / U) * 100}%`,
        top: `${(r.y / Hh()) * 100}%`,
        width: `${(r.w / U) * 100}%`,
        height: `${(r.h / Hh()) * 100}%`
      });
      ed.sel = [...new Set([...base, ...hit(r)])];
      $('canvas')
        .querySelectorAll('.lw[data-i]')
        .forEach((el: HTMLElement) => el.classList.toggle('sel', ed.sel.includes(d.widgets[Number(el.dataset.i)])));
    };
    const up = (draw: boolean) => {
      if (m.remove) m.remove();
      if (!moved && !e.shiftKey) ed.sel = [];
      if (draw) redraw();
    };
    gesture(e, move, up);
  };
  // resizing the selection: a corner of the frame round several widgets. The box that holds them is resized (snapping like a single widget does); every widget scales with it.
  const groupResize = (e: PointerEvent, handle: string) => {
    const rect = $('canvas').getBoundingClientRect(),
      k = U / rect.width,
      H = Hh();
    const group = [...ed.sel],
      from = group.map(g => ({ x: g.x, y: g.y, w: g.w, h: g.h })),
      box0 = Widgets.bbox(from);
    const others = d.widgets.filter((o: SF.Widget) => !group.includes(o)),
      sx = e.clientX,
      sy = e.clientY;
    let moved = false;
    hist.hold();
    const move = (ev: PointerEvent) => {
      const mode = !ed.snap ? false : ev.ctrlKey || ev.metaKey ? 'grid' : true;
      const nb = Widgets.resizeWidget(box0, handle, (ev.clientX - sx) * k, (ev.clientY - sy) * k, others, U, H, mode, d.guides);
      Widgets.scaleGroup(from, box0, nb, mode, U, H).forEach((q: { x: number; y: number; w: number; h: number }, i: number) =>
        Object.assign(group[i], q)
      );
      ed.snapLines = Widgets.snapLines(Widgets.bbox(group), others, U, H, d.guides);
      moved = true;
      mark();
      drawGeometry(group);
    };
    const up = (draw: boolean) => {
      ed.snapLines = null;
      if (draw && moved) {
        drawGeometry(group);
      }
      hist.release();
      if (draw) drawSide();
    };
    gesture(e, move, up);
  };
  return { gesture, groupResize, marquee };
}
// the pointer on the canvas
function edCanvasPointer({
  $,
  Hh,
  U,
  d,
  drawGeometry,
  drawSide,
  ed,
  gesture,
  groupResize,
  hist,
  mark,
  marquee,
  redraw
}: Pick<
  SF.LayoutEditorParts,
  '$' | 'Hh' | 'U' | 'd' | 'drawGeometry' | 'drawSide' | 'ed' | 'gesture' | 'groupResize' | 'hist' | 'mark' | 'marquee' | 'redraw'
>) {
  $('canvas').onpointerdown = (e: SF.DomEventOn<HTMLElement | SVGElement, PointerEvent>) => {
    if (e.button !== undefined && e.button !== 0) return;
    ed.cancelGesture?.();
    hist.release(); // what was changed before (typing, a slider) is a step of its own
    if (e.target && e.target.dataset && e.target.dataset.gh && ed.sel.length > 1) {
      groupResize(e, e.target.dataset.gh);
      e.preventDefault();
      return;
    }
    const el = e.target.closest('.lw[data-i]');
    if (!el) {
      marquee(e);
      e.preventDefault();
      return;
    }
    const w = d.widgets[Number(el.dataset.i)],
      handle = e.target.dataset.h || null;
    if (e.shiftKey) {
      ed.sel = ed.sel.includes(w) ? ed.sel.filter((x: SF.Widget) => x !== w) : [...ed.sel, w];
      redraw();
      e.preventDefault();
      return;
    }
    if (!ed.sel.includes(w)) {
      ed.sel = [w];
      redraw();
    }
    const rect = $('canvas').getBoundingClientRect(),
      k = U / rect.width,
      H = Hh();
    const group = [...ed.sel],
      from = group.map(g => ({ x: g.x, y: g.y, w: g.w, h: g.h })),
      box0 = Widgets.bbox(from);
    const others = d.widgets.filter((o: SF.Widget) => !group.includes(o)),
      sx = e.clientX,
      sy = e.clientY;
    let moved = false;
    hist.hold(); // a drag is one step, however long it takes
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) * k,
        dy = (ev.clientY - sy) * k;
      const mode = !ed.snap ? false : ev.ctrlKey || ev.metaKey ? 'grid' : true; // holding Ctrl (Cmd): the grid only, no magnets
      if (handle && group.length === 1)
        Object.assign(group[0], Widgets.resizeWidget(from[0], handle, dx, dy, others, U, H, mode, d.guides));
      else {
        const nb = Widgets.moveWidget(box0, dx, dy, others, U, H, mode, d.guides),
          ox = nb.x - box0.x,
          oy = nb.y - box0.y;
        group.forEach((g, i) => {
          g.x = from[i].x! + ox;
          g.y = from[i].y! + oy;
        });
      }
      ed.snapLines = Widgets.snapLines(Widgets.bbox(group), others, U, H, d.guides);
      moved = true;
      mark();
      drawGeometry(group);
    };
    const up = (draw: boolean) => {
      ed.snapLines = null;
      if (draw && moved) {
        drawGeometry(group);
      }
      // moving the copies you just made sets the step for the next duplicate (!: lastDup is checked at the start of the condition)
      if (moved && ed.lastDup && group.length === ed.lastDup.copies.length && group.every(g => ed.lastDup!.copies.includes(g)))
        ed.dupStep = Widgets.stepFrom(ed.lastDup.srcBox, group);
      hist.release();
      if (draw) drawSide();
    };
    gesture(e, move, up);
    e.preventDefault();
  };

  // the side panel changes every selected widget at once
  const side = $('side');
  return { side };
}
// typing in the side panel
function edSideInput({
  $,
  Hh,
  U,
  d,
  drawCanvas,
  drawSide,
  ed,
  hist,
  mark,
  refreshLines,
  side
}: Pick<SF.LayoutEditorParts, '$' | 'Hh' | 'U' | 'd' | 'drawCanvas' | 'drawSide' | 'ed' | 'hist' | 'mark' | 'refreshLines' | 'side'>) {
  if (side.addEventListener)
    side.addEventListener(
      'toggle',
      (ev: SF.DomEventOn<HTMLDetailsElement>) => {
        const g = ev.target;
        // (2026-12: a subfolder: one open at a time in its folder; it and its More settings stay open for the next widget)
        if (g && g.dataset && (g.dataset.sub || g.dataset.submore)) {
          if ((side.querySelector('#s-find') as HTMLInputElement | null)?.value.trim()) return;
          const s = state.sideSubs || (state.sideSubs = { open: {}, more: new Set() });
          if (g.dataset.submore) {
            if (g.open) s.more.add(g.dataset.submore);
            else s.more.delete(g.dataset.submore);
          } else {
            const [folder, name] = g.dataset.sub!.split('|');
            if (g.open) {
              s.open[folder] = name;
              g.parentElement?.querySelectorAll(':scope > .ws-sub[open]').forEach((o: Element) => {
                if (o !== g) (o as HTMLDetailsElement).open = false;
              });
            } else if (s.open[folder] === name) delete s.open[folder];
          }
          if (g.open) foldSideHints(g);
          fitPanels();
          return;
        }
        if (g && g.dataset && g.dataset.side) {
          // (2026-12: one folder open at a time, so the panel stays short; not while Find a setting shows its matches)
          const finding = !!(side.querySelector('#s-find') as HTMLInputElement | null)?.value.trim();
          if (finding) return; // (the folders of a search are not the ones you opened)
          if (g.open)
            side.querySelectorAll('details.sidegroup[open]').forEach((o: Element) => {
              if (o !== g) {
                (o as HTMLDetailsElement).open = false;
                state.sideOpen!.delete((o as HTMLElement).dataset.side!);
              }
            });
          if (g.open) state.sideOpen!.add(g.dataset.side);
          else state.sideOpen!.delete(g.dataset.side);
          if (g.open) foldSideHints(g); // (the hints of a folder are measured when it opens)
          fitPanels();
        }
      },
      true
    );
  // (2026-12) after a change: the settings that depend on it, and the lines that say how things are set. A field that is typed in is not drawn
  // again (the click that ends the typing would land on nothing): only the lines are.
  side.addEventListener?.('change', (e: Event) => {
    const t = e.target as HTMLInputElement;
    if (typeof WidgetPanel === 'undefined' || !ed.sel.length || t.id === 's-find' || !side.contains(t)) return;
    if (t.type === 'file' || t.dataset.wdStyle !== undefined || t.dataset.wdName !== undefined) return;
    // (after the handlers of this change, which set the widget)
    setTimeout(() => {
      if (state.editing !== ed || !side.contains(t)) return;
      if (['number', 'text', 'color', 'range'].includes(t.type)) refreshLines(t);
      else drawSide();
    });
  });
  side.oninput = (e: SF.DomEventOn<SF.FormControl>) => {
    if (e.target && e.target.id === 's-find') return findSetting(side, e.target.value);
    const sel = ed.sel,
      t = e.target;
    if (!sel.length) return;
    if (t.dataset.wdRule !== undefined) {
      sel.forEach((w: SF.Widget) => WidgetDesign.input(w, t as HTMLInputElement));
      mark();
      drawCanvas(sel);
      return;
    }
    if (t.dataset.ws) {
      if (t.type === 'range' && t.previousElementSibling?.tagName === 'OUTPUT') t.previousElementSibling.textContent = t.value + '%';
      if (t.type === 'number' && t.value !== '' && !Number.isFinite((t as HTMLInputElement).valueAsNumber)) return;
      sel.forEach((w: SF.Widget) =>
        WidgetSettings.change(
          w,
          t.dataset.ws!,
          t.dataset.key!,
          (t.type === 'checkbox' ? (t as HTMLInputElement).checked : t.value) as string | number
        )
      ); // (WidgetSettings.change takes a tick box's boolean too)
      mark();
      drawCanvas(sel);
      return;
    }
    if (t.dataset.size) {
      const k = t.dataset.size,
        v = Number(t.value),
        H = Hh();
      if (!Number.isFinite(v) || t.value === '') return; // the same width or height for all of them (1.47.0)
      sel.forEach((g: SF.Widget) => {
        if (k === 'w') g.w = Math.max(Widgets.MIN, Math.min(U - g.x!, v));
        else g.h = Math.max(Math.min(Widgets.MIN, H), Math.min(H - g.y!, v));
      });
      mark();
      drawCanvas(sel);
      return;
    }
    if (t.dataset.geo && sel.length === 1) {
      const k = t.dataset.geo,
        v = Number(t.value),
        H = Hh(),
        w = sel[0];
      if (!Number.isFinite(v) || t.value === '') return;
      if (k === 'x') w.x = Math.max(0, Math.min(U - w.w, v));
      else if (k === 'y') w.y = Math.max(0, Math.min(H - w.h, v));
      else if (k === 'w') w.w = Math.max(Widgets.MIN, Math.min(U - w.x!, v));
      else w.h = Math.max(Math.min(Widgets.MIN, H), Math.min(H - w.y!, v));
      mark();
      drawCanvas(sel);
      return;
    }
    if (t.id === 's-size')
      sel.forEach((w: SF.Widget) => {
        w.textSize = t.value === '' ? '' : Number(t.value);
      });
    else if (t.id === 's-tsize')
      sel.forEach((w: SF.Widget) => {
        w.titleSize = t.value === '' ? '' : Number(t.value);
      });
    else if (t.id === 's-title') sel[0].title = t.value;
    else if (t.id === 's-bshade') {
      sel.forEach((w: SF.Widget) => {
        w.borderShade = Number(t.value);
      });
      const o = $('s-bshade-v');
      if (o) o.textContent = `${Frame.shade(sel[0])}%`;
    } else if (t.id === 's-bcolor') {
      const h = Frame.hex(t.value);
      if (h)
        sel.forEach((w: SF.Widget) => {
          w.borderColor = h;
        });
    } else if (t.id === 's-bwidth') {
      const v = Frame.widthOf({ borderWidth: t.value });
      sel.forEach((w: SF.Widget) => {
        w.borderWidth = v === null ? '' : v;
      });
    } else if (t.id === 's-radius') {
      const v = Frame.cornerPct(t.value);
      sel.forEach((w: SF.Widget) => {
        w.radius = v === null ? '' : v;
      });
    } else if (t.dataset.glow) {
      const key = t.dataset.glow;
      const strength = key.endsWith('Strength');
      sel.forEach((w: SF.Widget) => {
        const g: Record<string, unknown> = { ...(w.glow || {}) };
        if (strength) g[key] = Number(t.value);
        else if ((t as HTMLInputElement).checked) g[key] = true;
        else delete g[key];
        if (g.text || g.border || g.stripe) w.glow = g as SF.Widget['glow'];
        else delete w.glow;
      });
      const out = $(t.id + '-v');
      if (out && strength) out.textContent = `${t.value}%`;
    } else if (t.dataset.fx) {
      // an Effect's switch is written as it is set (also off: a theme can have it on); its strength, length, side and reach as chosen
      const key = t.dataset.fx;
      const strength = key.endsWith('Strength');
      if (key.endsWith('Strength') || t.value !== '' || (t as HTMLInputElement).type === 'checkbox')
        sel.forEach((w: SF.Widget) => {
          const e: Record<string, unknown> = { ...(w.effects || {}) };
          if ((t as HTMLInputElement).type === 'checkbox') {
            const on = !!(t as HTMLInputElement).checked;
            // (the theme's own choice needs no setting of its own; a leaderboard cell keeps what was chosen: its theme here is only a preview)
            if (on === WidgetThemes.themeEffect(w, ed.draft, key)) delete e[key];
            else e[key] = on;
          } else e[key] = strength ? Number(t.value) : t.value;
          if (Object.keys(e).length) w.effects = e as SF.Widget['effects'];
          else delete w.effects;
        });
      const out = $(t.id + '-v');
      if (out && strength) out.textContent = `${t.value}%`;
    } else if (t.dataset.wtx) {
      const key = t.dataset.wtx,
        on = !!(t as HTMLInputElement).checked;
      sel.forEach((w: SF.Widget) => {
        const touch = WidgetThemes.extrasOf(w, ed.draft).find(e => e.key === key);
        if (!touch) return; // (only the widgets this touch is for)
        const x = { ...(w.themeExtras || {}) };
        // (a touch as it is to begin with is not saved: on for most, off for a few such as Endurance's door-number plate)
        if (on === touch.std) delete x[key];
        else x[key] = on;
        if (Object.keys(x).length) w.themeExtras = x;
        else delete w.themeExtras;
      });
    } else if (t.id === 's-slant') {
      const v = WidgetThemes.SLANTS.some(x => x[0] === t.value) ? t.value : '';
      sel.forEach((w: SF.Widget) => {
        if (v) w.slant = v;
        else delete w.slant;
      });
    } else if (t.id === 's-slantangle') {
      sel.forEach((w: SF.Widget) => {
        if (t.value === '') delete w.slantAngle;
        else w.slantAngle = WidgetThemes.angleOf({ slantAngle: t.value });
      });
    } else if (t.id === 's-wtheme') {
      const v = t.value === 'classic' ? 'classic' : WidgetThemes.clean(t.value);
      sel.forEach((w: SF.Widget) => {
        if (v) w.theme = v;
        else delete w.theme;
      });
    } else if (t.id === 's-trans') {
      sel.forEach((w: SF.Widget) => {
        w.transparency = Number(t.value);
      });
      const o = $('s-trans-v');
      if (o) o.textContent = `${Frame.transparency(sel[0], d)}%`;
    } else if (t.dataset.color) {
      sel.forEach((w: SF.Widget) => {
        w[t.dataset.color as 'bgColor' | 'textColor'] = t.value;
      });
      const cb = side.querySelector(`[data-theme="${t.dataset.color}"]`);
      if (cb) cb.checked = false;
    } else if (t.dataset.opt)
      sel.forEach((w: SF.Widget) => {
        w.opt = w.opt || {};
        if (t.dataset.opt === 'pluginView')
          Object.keys(w.opt)
            .filter(k => k.startsWith('plugin_'))
            .forEach(k => delete w.opt[k]);

        w.opt[t.dataset.opt!] =
          t.type === 'number' || t.type === 'range' ? Number(t.value) : t.type === 'checkbox' ? !!(t as HTMLInputElement).checked : t.value;
      });
    else return;
    if (t.dataset.opt && t.type === 'range' && t.id) {
      const out = $(t.id + '-v');
      if (out) out.textContent = `${t.value}${t.dataset.unit || ''}`;
    } // (the figure beside a widget's own slider)
    mark();
    drawCanvas(sel);
    if (t.type === 'checkbox' || t.type === 'select-one') hist.commit(); // (a tick box or a choice from a list is one action; typing and sliders end their step after a quiet moment)
  };
}
// changes in the side panel
function edSideChange({
  $,
  d,
  drawCanvas,
  ed,
  redraw,
  side,
  step
}: Pick<SF.LayoutEditorParts, '$' | 'd' | 'drawCanvas' | 'ed' | 'redraw' | 'side' | 'step'>) {
  side.onchange = async (e: SF.DomEventOn<SF.FormControl>) => {
    const sel = ed.sel,
      t = e.target;
    if (!sel.length) return;
    // (the theme or the slant changed: the Slant field names the theme's own slant; a glow or an effect switched on shows its strength: the
    // panel is drawn again)
    if (
      t.id === 's-wtheme' ||
      t.id === 's-slant' ||
      /^s-glow-(text|border|stripe)$/.test(t.id) ||
      /^s-fx-(trail|wash|outline)$/.test(t.id)
    ) {
      redraw();
      return;
    }

    if (t.dataset.wdImport !== undefined) {
      try {
        const file = (t as HTMLInputElement).files?.[0];
        if (!file) return;
        if (file.size > 100000) throw Error('Style file is too large.');
        const raw = JSON.parse(await file.text());
        if (raw.kind !== 'slotforge-widget-style' || !raw.style) throw Error('Choose an exported SlotForge widget style.');
        const clean = WidgetDesign.cleanStyles([{ id: 'imported', name: raw.name, style: raw.style }])[0];
        if (!clean) throw Error('Invalid style file.');
        const saved = WidgetDesign.saveStyle(d, ed.sel[0], clean.name);
        if (!saved) throw Error('This layout already has 50 styles.');
        saved.style = clean.style;
        step();
        redraw();
        $('e-msg').textContent = 'Imported style: ' + saved.name;
      } catch (err: unknown) {
        $('e-msg').textContent = (err as Error).message;
      }
      return;
    }
    if (t.dataset.wdRule !== undefined) {
      step();
      redraw();
      return;
    }
    if (t.dataset.ws) {
      step();
      redraw();
      return;
    }
    if (t.id === 's-lanestyle' && ['', ...Frame.LANE_STYLES.map(x => x[0]), 'none'].includes(t.value)) {
      sel.forEach((w: SF.Widget) => {
        if (t.value) w.laneColorStyle = t.value;
        else delete w.laneColorStyle;
      });
      step();
      redraw();
      return;
    }
    if (t.dataset.optimglist) {
      // one of the step pictures
      if (!(t as HTMLInputElement).files || !(t as HTMLInputElement).files![0]) return;
      try {
        const img = await resizeImage((t as HTMLInputElement).files![0], 256, true),
          idx = Number(t.dataset.idx);
        sel.forEach((w: SF.Widget) => {
          w.opt = w.opt || {};
          const a = [...(w.opt[t.dataset.optimglist!] || [])];
          a[idx] = img;
          w.opt[t.dataset.optimglist!] = a;
        });
        step();
        redraw();
      } catch (x: unknown) {
        $('e-msg').textContent = (x as Error).message;
      }
      return;
    }
    if (
      t.dataset.opt === 'pluginView' ||
      t.dataset.opt === 'steps' ||
      t.dataset.opt === 'imageSet' ||
      (t.dataset.opt &&
        ((Widgets.def(sel[0].type) || {}).options || []).some((o: SF.WidgetOptionSpec) => o.rerender && o.key === t.dataset.opt))
    ) {
      if (t.dataset.opt !== 'steps') {
        sel.forEach((w: SF.Widget) => {
          w.opt = w.opt || {};
          w.opt[t.dataset.opt!] = t.value;
        });
        step();
      }
      redraw();
      return;
    } // the number of picture slots changed
    if (t.dataset.optimg) {
      // a picture for one option: shrunk, transparency kept
      if (!(t as HTMLInputElement).files || !(t as HTMLInputElement).files![0]) return;
      try {
        const img = await resizeImage((t as HTMLInputElement).files![0], 512, true);
        sel.forEach((w: SF.Widget) => {
          w.opt = w.opt || {};
          w.opt[t.dataset.optimg!] = img;
        });
        step();
        redraw();
      } catch (x: unknown) {
        $('e-msg').textContent = (x as Error).message;
      }
      return;
    }
    if (t.id === 's-transfollow') {
      sel.forEach((w: SF.Widget) => {
        w.transparency = (t as HTMLInputElement).checked ? '' : Frame.transparency(w, d);
      });
      step();
      redraw();
      return;
    } // unticking keeps what it looks like now, as the widget's own setting
    if (t.id === 's-bmode' && Frame.MODES.includes(t.value)) {
      sel.forEach((w: SF.Widget) => {
        w.borderMode = t.value;
      });
      step();
      redraw();
      return;
    } // the shade slider is only for "Shade of the background"
    if (t.id === 's-lane' && t.value !== '') {
      sel.forEach((w: SF.Widget) => {
        w.lane = Number(t.value);
      });
      step();
      drawCanvas(sel);
    }
    if (t.id === 's-tbold') {
      sel.forEach((w: SF.Widget) => {
        w.titleBold = !!(t as HTMLInputElement).checked;
      });
      step();
      drawCanvas(sel);
    }
    if (t.id === 's-talign' && Widgets.ALIGNS.some(a => a[0] === t.value)) {
      sel.forEach((w: SF.Widget) => {
        w.titleAlign = t.value;
      });
      step();
      drawCanvas(sel);
      return;
    }
    if (t.id === 's-valign' && Widgets.ALIGNS.some(a => a[0] === t.value)) {
      sel.forEach((w: SF.Widget) => {
        if (w.type !== 'leaderboard') w.valueAlign = t.value;
      });
      step();
      drawCanvas(sel);
      return;
    }
    if (t.id === 's-vbold') {
      sel.forEach((w: SF.Widget) => {
        w.valueBold = !!(t as HTMLInputElement).checked;
      });
      step();
      drawCanvas(sel);
    }
    if (t.id === 's-vital') {
      sel.forEach((w: SF.Widget) => {
        w.valueItalic = !!(t as HTMLInputElement).checked;
      });
      step();
      drawCanvas(sel);
    }
    if (t.id === 's-showtitle') {
      sel.forEach((w: SF.Widget) => {
        w.showTitle = !!(t as HTMLInputElement).checked;
      });
      step();
      drawCanvas(sel);
    }
    if (t.dataset.theme) {
      // (2.4.0 review) unticked: the colour beside it is used (before, nothing happened and the box lied)
      const pick = side.querySelector(`[data-color="${t.dataset.theme}"]`),
        v = (t as HTMLInputElement).checked ? '' : (pick && pick.value) || '';
      sel.forEach((w: SF.Widget) => {
        w[t.dataset.theme as 'bgColor' | 'textColor'] = v;
      });
      step();
      drawCanvas(sel);
    }
  };
}
// clicks in the side panel
function edSideClick({
  $,
  arrange,
  d,
  duplicateSel,
  ed,
  redraw,
  removeSel,
  side,
  step,
  tidySel
}: Pick<SF.LayoutEditorParts, '$' | 'arrange' | 'd' | 'duplicateSel' | 'ed' | 'redraw' | 'removeSel' | 'side' | 'step' | 'tidySel'>) {
  side.onclick = async (e: SF.DomEventOn) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset?.lanebtn !== undefined) {
      // (2.4.0, "Editor Panels") a lane button sets the Lane list under it, which does what it always did
      const pick = $('s-lane');
      if (pick) {
        pick.value = b.dataset.lanebtn;
        side.querySelectorAll('[data-lanebtn]').forEach((x: Element) => x.setAttribute('aria-pressed', String(x === b)));
        side.onchange({ target: pick });
      }
      return;
    }
    if (b.dataset?.wdAction) {
      const action = b.dataset.wdAction,
        index = Number(b.dataset.index);
      if (action === 'export-style') {
        const id = side.querySelector('[data-wd-style]')?.value,
          s = WidgetDesign.cleanStyles(d.widgetStyles).find(s => s.id === id);
        if (!s) {
          $('e-msg').textContent = 'Choose a saved style first.';
          return;
        }
        const url = URL.createObjectURL(
            new Blob([JSON.stringify({ kind: 'slotforge-widget-style', name: s.name, style: s.style }, null, 2)], {
              type: 'application/json'
            })
          ),
          a = document.createElement('a');
        a.href = url;
        a.download = 'SlotForge-widget-style.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      if (action === 'rule-preview') {
        const rule = WidgetDesign.cleanRules(ed.sel[0].designRules)[index],
          demo = side.querySelector('.wd-rule-preview');
        if (rule && demo) {
          demo.style.cssText = '';
          demo.style.border = '2px solid var(--line)';
          demo.style.color = 'var(--ink)';
          demo.style.background = 'var(--panel)';
          if (rule.target.includes('text')) demo.style.color = rule.color;
          if (rule.target.includes('border')) demo.style.borderColor = rule.color;
          if (rule.target === 'background') {
            demo.style.background = rule.color;
            demo.style.color = Frame.onColor(rule.color);
          }
          if (rule.target === 'accent') demo.style.borderLeft = '6px solid ' + rule.color;
          demo.scrollIntoView({ block: 'nearest' });
        }
        return;
      }
      // (a name is typed in the same subfolder as its button)
      const message = WidgetDesign.action(action, ed.sel, d, b.closest('.sub-b') || side, index);
      step();
      redraw();
      $('e-msg').textContent = message;
      return;
    }
    if (b.dataset?.wsAction) {
      const action = b.dataset.wsAction;
      if (action === 'font-scan') {
        b.disabled = true;
        try {
          const count = await WidgetFonts.scan();
          redraw();
          $('e-msg').textContent =
            count + ' installed font families available in the font selectors. Type a name while a selector is focused to find it.';
        } catch (err: unknown) {
          b.disabled = false;
          $('e-msg').textContent = (err as Error).message;
        }
        return;
      }
      if (action === 'font-highvis') ed.sel.forEach((w: SF.Widget) => WidgetFonts.highVisibility(w));
      if (action === 'font-reset')
        ed.sel.forEach((w: SF.Widget) => {
          delete w.fonts;
        });
      if (action === 'copy') {
        WidgetSettings.copy(ed.sel[0], d);
        $('e-msg').textContent = 'Look copied. Select the other widgets and choose Paste the look.';
        return;
      }
      if (action === 'paste') {
        if (!ed.sel.map((w: SF.Widget) => WidgetSettings.paste(w, d)).some(Boolean)) {
          $('e-msg').textContent = 'Copy the look of a widget first.';
          return;
        }
      }
      if (action === 'reverse')
        ed.sel.forEach((w: SF.Widget) => WidgetSettings.change(w, 'appearance', 'angle', (Frame.appearance(w, d).angle + 180) % 360));
      if (action === 'inherit')
        ed.sel.forEach((w: any) => {
          // any: dynamic key (an appearance setting by its name)
          if (w.appearance) delete w.appearance[b.dataset.key];
        });
      if (action === 'reset-group') ed.sel.forEach((w: SF.Widget) => WidgetSettings.resetGroup(w, b.dataset.group));
      if (action === 'icon-reset')
        ed.sel.forEach((w: SF.Widget) => {
          if (w.typography) delete w.typography.iconSize;
        });
      if (action === 'reset') ed.sel.forEach((w: SF.Widget) => WidgetSettings.resetLook(w));
      if (action === 'sub-reset') ed.sel.forEach((w: SF.Widget) => WidgetPanel.reset(w, (b.dataset.keys || '').split(' ').filter(Boolean)));
      step();
      redraw();
      return;
    }
    if (b.dataset && b.dataset.clearopt) {
      ed.sel.forEach((w: SF.Widget) => {
        if (!w.opt) return;
        if (b.dataset.idx !== undefined) {
          const a = [...(w.opt[b.dataset.clearopt] || [])];
          a[Number(b.dataset.idx)] = null;
          w.opt[b.dataset.clearopt] = a;
        } else delete w.opt[b.dataset.clearopt];
      });
      step();
      redraw();
      return;
    }
    if (b.dataset && b.dataset.arr) {
      arrange(b.dataset.arr);
      return;
    }
    if (b.id === 's-del') removeSel();
    if (b.id === 's-dup') duplicateSel();
    if (b.id === 's-tidy' || b.id === 's-tidyall') tidySel();
  };

  if (editorKeyHandler) document.removeEventListener('keydown', editorKeyHandler);
}
// the keyboard
function edKeys({ d, ed, redraw, removeSel }: Pick<SF.LayoutEditorParts, 'd' | 'ed' | 'redraw' | 'removeSel'>) {
  editorKeyHandler = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey,
      key = String(e.key).toLowerCase();
    if (mod && (key === 'z' || key === 'y') && !typingIn(e.target as Element | null) && dlg.open !== true) {
      e.preventDefault();
      // (!: edAddAndSave set the editor's window functions before this)
      if (key === 'y' || e.shiftKey) window.editorRedo!();
      else window.editorUndo!();
      return;
    }
    if (e.target && (e.target as Element).matches && (e.target as Element).matches('input,select,textarea')) return;
    // (2.4.0 review) a dialog is open (lane colours, guidelines, a question): its keys are not for the widgets behind it
    if (dlg.open === true || (e.target && (e.target as Element).closest && (e.target as Element).closest('dialog'))) return;
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'a') {
      e.preventDefault();
      ed.sel = [...d.widgets];
      redraw();
      return;
    }
    if (!ed.sel.length) return;
    if (e.key === 'Delete' || e.key === 'Backspace') removeSel();
    else if (e.key === 'Escape') {
      ed.sel = [];
      redraw();
    }
  };
  document.addEventListener('keydown', editorKeyHandler);
}

// (2.4.0) Pit Board: the bar on top of every full-screen editor. On top: back (to the list it came from), the name in big type with the note
// under it, whether it is saved, Undo / Redo and Save. Under it: the tools in named groups. Ids stay those of each editor (o.backId…).
const PB_BACK =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
const pbIcon = (name: string) => (typeof Icons !== 'undefined' ? Icons.svg(name, { size: 16, stroke: 1.8 }) : '');
const pbGroup = (label: string, html: string) =>
  `<div class="pb-grp">${label ? `<span class="pb-gl">${esc(label)}</span>` : ''}${html}</div>`;
function pitBoard(o: SF.PitBoardSpec) {
  const undo = o.undoId
    ? `<button class="btn ghost icon" type="button" id="${o.undoId}" title="Undo the last change (Ctrl+Z)" aria-label="Undo" disabled>${pbIcon('undo')}</button><button class="btn ghost icon" type="button" id="${o.redoId}" title="Redo (Ctrl+Y)" aria-label="Redo" disabled>${pbIcon('redo')}</button>`
    : '';
  return `<header class="pitboard${o.cls ? ' ' + o.cls : ''}"><div class="pb-top"><button type="button" class="pb-back" id="${o.backId}" title="Back to ${esc(o.back)}">${PB_BACK}<span>${esc(o.back)}</span></button><span class="pb-vline" aria-hidden="true"></span><div class="pb-who"><span class="pb-eye">${esc(o.eyebrow)}</span>${o.name}${o.note || ''}</div><div class="pb-end">${o.msgId ? `<span id="${o.msgId}" class="pb-msg" role="status"></span>` : ''}${o.end || ''}<span class="pb-state" data-pb-state aria-live="polite"></span>${undo}<button class="btn primary" type="${o.saveType || 'button'}" id="${o.saveId}">${esc(o.save)}</button></div></div>${o.tools ? `<div class="pb-tools">${o.tools}</div>` : ''}</header>`;
}
// the state beside Save: "Unsaved changes" with a yellow dot, or "Saved"; it follows the editor while it is on screen
function pbWatch(root: ParentNode | null, dirty: () => unknown) {
  const el = root && root.querySelector ? root.querySelector('[data-pb-state]') : null;
  if (!el) return;
  const show = () => {
    const d = !!dirty();
    if (el.dataset.dirty === String(d)) return;
    el.dataset.dirty = String(d);
    el.className = 'pb-state' + (d ? ' dirty' : ' clean');
    el.textContent = d ? 'Unsaved changes' : 'Saved';
  };
  show();
  if (el.isConnected === true && typeof setInterval === 'function') {
    const t = setInterval(() => (el.isConnected ? show() : clearInterval(t)), 400);
  }
}
function renderEditor() {
  state.editing?.cancelGesture?.();
  const ed = state.editing!, // (renderEditor runs only while a layout is open: renderCustom and goBack check)
    d = ed.draft,
    paintVersion = (ed.paintVersion = (ed.paintVersion || 0) + 1);
  if (!widgetEditorResizeWired && window.addEventListener) {
    widgetEditorResizeWired = true;
    window.addEventListener('resize', () => scheduleEditorFit());
    window.addEventListener('widget-fonts-ready', (e: Event) => scheduleEditorFit((e as CustomEvent).detail?.elements));
  }
  const preset = PRESETS.find(p => p[1] === d.ratioW && p[2] === d.ratioH);
  const REG = Widgets.REGISTRY.filter(x => !x.hidden); // the custom text kinds are made in the Widget Builder, not added from here
  const GROUP_ORDER = ['Drag', 'Racer', 'Slotcar', 'Team', 'Plugins', 'Custom']; // (the Layout Editor shows the folders in this order)
  const groups = [...new Set(REG.map(x => x.group))].sort(
    (a, b) => ((GROUP_ORDER.indexOf(a) + 100) % 100) - ((GROUP_ORDER.indexOf(b) + 100) % 100)
  );
  const savedWidgets = ed.customWidgets || [];
  // the widget list: each group is a folder that can be opened and closed (it stays as you left it)
  state.palOpen = state.palOpen || new Set(['Drag']); // (the Drag folder is open to begin with: layouts.html)
  // (2.4.0, SlotForgeRestyle.md "Editor Panels") a folder: its name in Barlow, how many widgets it holds, a chevron; the widgets as quiet rows with a + on hover
  const folder = (name: string, buttons: string) =>
    `<details class="palgroup" data-pal="${esc(name)}"${state.palOpen!.has(name) ? ' open' : ''}><summary><span class="pal-t">${esc(name)}</span><span class="pal-n">${(buttons.match(/<button /g) || []).length}</span></summary>${buttons}</details>`;
  const palette = () =>
    groups
      .map(g =>
        folder(
          g,
          REG.filter(x => x.group === g)
            .map(x => `<button class="pal-it" data-add="${x.type}">${esc(x.label)}</button>`)
            .join('')
        )
      )
      .join('') +
    (savedWidgets.length
      ? '<div class="pal-cap">Yours</div>' +
        folder(
          'Custom',
          savedWidgets
            .map((r: { id: string; name?: string }) => `<button class="pal-it" data-addcw="${esc(r.id)}">${esc(r.name)}</button>`)
            .join('')
        )
      : '');
  const hasGuides = () => d.guides.v.length + d.guides.h.length > 0;
  // (2.4.0) the Pit Board: back, the name and the note, Undo / Redo / Save on top; the tools in groups below; the settings of the page in one panel
  const field = (label: string, html: string, title = '') =>
    `<label class="pb-field"${title ? ` title="${esc(title)}"` : ''}><span>${label}</span>${html}</label>`;
  const pageSettings =
    field(
      'Proportions',
      `<select id="e-ratio">${PRESETS.map(p => `<option value="${p[0]}"${preset && preset[0] === p[0] ? ' selected' : ''}>${p[0]}</option>`).join('')}<option value="custom"${preset ? '' : ' selected'}>Custom</option></select><span id="e-custom" ${preset ? 'hidden' : ''}><input type="number" id="e-rw" min="1" max="50" value="${esc(d.ratioW)}" aria-label="Width"> : <input type="number" id="e-rh" min="1" max="50" value="${esc(d.ratioH)}" aria-label="Height"></span>`
    ) +
    field(
      'Rounded corners',
      `<input type="number" id="e-lradius" min="0" max="50" step="0.5" placeholder="classic" value="${esc(Frame.cornerPct(d.radius) ?? '')}">`,
      'The corners of every widget: 0 is square, 50 is fully round. Empty keeps the classic small corners. A widget can have its own setting.'
    ) +
    field(
      'Lane colour style',
      `<select id="e-lanestyle">${Frame.LANE_STYLES.map(([key, label]) => `<option value="${key}"${key === Frame.layoutLaneStyle(d) ? ' selected' : ''}>${label}</option>`).join('')}</select>`
    );
  const toggle = (id: string, on: boolean, icon: string, label: string, title: string) =>
    `<label class="pb-tool pb-toggle" title="${esc(title)}"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}>${pbIcon(icon)}<span>${label}</span></label>`;
  const tools =
    pbGroup(
      'Arrange',
      toggle(
        'e-snap',
        ed.snap,
        'pin',
        'Snap',
        'Snap to grid, widgets and guidelines. Hold Ctrl (Cmd on a Mac) while you drag to snap to the grid only.'
      ) +
        `<button class="pb-tool" type="button" id="e-guides" aria-pressed="${hasGuides()}">${pbIcon('lines')}<span>Guidelines</span></button>`
    ) +
    pbGroup(
      'Look',
      `<button class="pb-tool" type="button" id="e-appearance">${pbIcon('paint')}<span>Widget appearance</span></button><button class="pb-tool" type="button" id="e-background" aria-pressed="${Backdrop.has(d)}" title="A picture behind all the widgets, with blur and other filters">${pbIcon('square')}<span>Background</span></button><button class="pb-tool" type="button" id="e-lanecolors">${pbIcon('lines')}<span>Lane colours</span></button>`
    ) +
    `<details class="pb-pop" id="e-pagesettings"${ed.pbOpen ? ' open' : ''}><summary class="pb-tool">${pbIcon('sliders')}<span>Page settings</span></summary><div class="pb-popbody"><span class="pb-eye">Page settings</span>${pageSettings}</div></details>`;
  view.innerHTML = `${pitBoard({
    cls: 'ed-pitboard',
    back: 'Layouts',
    backId: 'e-back',
    eyebrow: `${ed.id ? 'Edit layout' : 'New layout'} · ${preset ? preset[0] : d.ratioW + ':' + d.ratioH}`,
    name: `<input type="text" class="pb-name" id="e-name" value="${esc(d.name)}" maxlength="40" aria-label="Name">`,
    note: `<input type="text" class="pb-note" id="e-note" value="${esc(d.note || '')}" maxlength="120" placeholder="Click to add a note (shown in the list)" aria-label="Note">`,
    msgId: 'e-msg',
    undoId: 'e-undo',
    redoId: 'e-redo',
    saveId: 'e-save',
    save: 'Save layout',
    tools
  })}
    <div class="ed-main"><aside class="ed-pal" aria-label="Widgets"><div class="pal-search"><input type="search" id="e-palsearch" placeholder="Find a widget" aria-label="Find a widget"></div><div class="pal-cap">Widgets</div>${palette()}</aside>
      <div class="ed-stage"><div class="lt-bar" id="e-try" role="region" aria-label="Try it with a sample race"></div><div class="canvas" id="canvas"></div></div>
      <aside class="ed-side" id="side"></aside></div>`;
  const $ = (id: string) => document.getElementById(id);
  // the steps for Undo and Redo: mark() says something changed (a drag or a typed word becomes one step after a quiet moment); step() ends the step now, for a single action
  const hist =
    ed.history ||
    (ed.history = Undo.create({
      clean: !ed.dirty,
      get: () => ({ draft: ed.draft }),
      apply: (s: { draft: SF.WidgetLayout }) => restoreDraft(ed, s),
      onchange: () => {
        if (ed.syncUndo) ed.syncUndo();
      }
    }));
  ed.syncUndo = () => {
    const u = document.getElementById('e-undo'),
      r = document.getElementById('e-redo');
    if (u) u.disabled = !hist.canUndo();
    if (r) r.disabled = !hist.canRedo();
  };
  const U = Widgets.U,
    mark = () => {
      ed.dirty = true;
      hist.touch();
    },
    step = () => {
      mark();
      hist.commit();
    };
  const Hh = () => Widgets.heightOf(d);
  // Static HTML hosts (including screen tests) do not install EditorCanvas.
  // The desktop editor keeps mounted nodes and only refits changed widgets.
  const mounted =
    typeof EditorCanvas !== 'undefined'
      ? EditorCanvas.create({
          canvas: $('canvas'),
          layout: d,
          html: (w: SF.Widget) => widgetHtml(w, false, false, d),
          fit: fitEditorWidgets,
          themeLayout: () => ed.draft
        })
      : null;
  const { drawCanvas, drawGeometry, drawSide, redraw, refreshLines } = edDrawing({
    $,
    Hh,
    U,
    d,
    ed,
    hasGuides,
    mark,
    mounted,
    paintVersion
  }); // (fitPanels does nothing when no editor is on the page)

  // (2.4.0, SlotForgeRestyle.md "Try It") the sample race above the canvas; the race setups that use the layout beside Saved

  LayoutTry.mount({
    ed,
    refresh: () => {
      mounted?.invalidate();
      drawCanvas();
    },
    select: (i: number) => {
      if (!d.widgets[i]) return;
      ed.sel = [d.widgets[i]];
      drawCanvas();
      drawSide();
    }
  });
  LayoutTry.chip(ed, $('e-msg') && $('e-msg').parentElement);

  const { duplicateSel, removeSel } = edAddAndSave({ $, Hh, U, d, ed, hist, mark, redraw, step });

  const { arrange, tidySel } = edArranging({ $, Hh, U, d, ed, mark, redraw, step });
  edCanvasSize({ $, Hh, d, drawCanvas, ed, hist, mark, redraw, step });
  edPalette({ $, Hh, U, d, drawCanvas, ed, hasGuides, redraw, step });

  edAppearance({ $, d, redraw, step });
  const { toUnits } = edGrid({ $, U, d, drawCanvas, hist, mark });
  const { gesture, groupResize, marquee } = edGestures({ $, Hh, U, d, drawGeometry, drawSide, ed, hist, mark, redraw, toUnits });
  const { side } = edCanvasPointer({
    $,
    Hh,
    U,
    d,
    drawGeometry,
    drawSide,
    ed,
    gesture,
    groupResize,
    hist,
    mark,
    marquee,
    redraw
  });
  edSideInput({ $, Hh, U, d, drawCanvas, drawSide, ed, hist, mark, refreshLines, side });
  edSideChange({ $, d, drawCanvas, ed, redraw, side, step });
  edSideClick({ $, arrange, d, duplicateSel, ed, redraw, removeSel, side, step, tidySel });
  edKeys({ d, ed, redraw, removeSel });
}
