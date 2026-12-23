// database: the Strip, Racer and Team editors as sheets (2.4.0, SlotForgeRestyle.md "Track Sheet", "Driver Sheet", "Team Sheet"). The form itself is the form of
// every entity with a rail (database.js openForm, railform.js); this file gives it the words of the header and the rail, the picture in the header (the strip
// seen from above), and the controls that sit over the fields it keeps: the callsign in three letter boxes, the record from the saved passes, a More menu;
// and the question when a racer is deleted. (SlotForge Stage: the strip is the entity tracks.) Every control writes the field it covers,
// so what is stored does not change. The pure parts are exported for the tests.
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
const DbSheet = (() => {
  const SP = typeof Speed !== 'undefined' ? Speed : typeof require !== 'undefined' ? require('../speed.js') : null;
  const ENTITIES = ['tracks', 'drivers', 'teams'];
  const LANES = ['#e5484d', '#3b82f6', '#f5c211', '#3ecf8e', '#a855f7', '#f97316', '#14b8a6', '#ec4899'];
  const laneColor = (i: number) => (typeof Garage !== 'undefined' && Array.isArray(Garage.LANES) && Garage.LANES[i]) || LANES[i % 8];
  const h = (s: string | null | undefined) =>
    String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const entry = (rail: string, _row: string, state: string) => ({
    rail,
    row: rail ? rail[0].toUpperCase() + rail.slice(1) : '',
    state: state || 'plain'
  });
  const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  const num = (v?: string | number | null) => (v === '' || v === undefined || v === null ? NaN : Number(v));
  // a length in metres as it is shown: metres with two decimals, or feet (ctx.ft)
  const lenText = (m: number, ctx: SF.SheetContext | null | undefined) =>
    !(m > 0) ? '–' : ctx && ctx.ft && SP ? `${SP.lengthTyped(m, 'ft')} ft` : `${(Math.round(m * 100) / 100).toFixed(2)} m`;
  // ---- the strip (SlotForge Stage: the entity tracks) ----
  const DISTANCE: Record<string, string> = { '660': '1/8 mile', '1000': '1000 ft', '1320': '1/4 mile' };
  const distText = (v: SF.SheetValues) =>
    String(v.timedFt || '660') === 'custom'
      ? num(v.customFt) > 0
        ? `${num(v.customFt)} ft`
        : 'Distance not set'
      : DISTANCE[String(v.timedFt || '660')] || '';
  const stripLanes = (v: SF.SheetValues) => (Math.round(num(v.lanes)) === 1 ? 1 : 2);
  const rolesOf = (v: SF.SheetValues): string[] =>
    (Array.isArray(v.beamRoles) ? v.beamRoles : String(v.beamRoles || '').split(',')).map((x: unknown) => String(x).trim()).filter(Boolean);
  // the strip in real metres: the timed distance of a scale (660 scale ft at 1/24 = 8.38 m)
  function stripMetres(v: SF.SheetValues) {
    const t = String(v.timedFt || '660'),
      ft = t === 'custom' ? num(v.customFt) : num(t);
    const sc = String(v.scale || '1:24').toUpperCase() === 'HO' ? 64 : Number(String(v.scale || '1:24').replace(/^1\s*[:/]\s*/, ''));
    return ft > 0 && sc > 0 ? (ft * 0.3048) / sc : 0;
  }
  function describeTrack(v: SF.SheetValues, ctx: SF.SheetContext | null | undefined) {
    const n = stripLanes(v),
      roles = rolesOf(v),
      named = String(v.name || '').trim() !== '',
      m = stripMetres(v);
    const pills = [
      v.scale || '',
      distText(v),
      plural(n, 'lane', 'lanes'),
      roles.length ? plural(roles.length, 'beam', 'beams') : 'recommended beams'
    ]
      .filter(Boolean)
      .map(text => ({ text, tone: '' }));
    const say = named
      ? `${distText(v)} at ${v.scale || '1:24'}: ${m > 0 ? lenText(m, ctx) + ' timed, ' : ''}${n === 1 ? 'one lane' : 'Left and Right'}, ${roles.length ? plural(roles.length, 'beam', 'beams') + ' a lane' : 'the recommended beams'}.`
      : 'Give the strip a name, so it can be chosen in a race setup.';
    return {
      pills,
      say: [{ t: say }],
      ready: named ? { ok: true, text: 'Ready to race' } : { ok: false, text: 'Give it a name' },
      notes: {},
      strip: null
    };
  }
  function railTrack(v: SF.SheetValues) {
    const roles = rolesOf(v),
      own = ['posPrestage', 'posStart', 'posGuard', 'posS60', 'posS330', 'posS660', 'posS1000', 'posTrapIn', 'posFinish'].filter(k =>
        Number.isFinite(num(v[k] as string))
      ).length;
    const room = [
      num(v.stagingMm) > 0 ? `staging ${num(v.stagingMm)} mm` : '',
      num(v.shutdownMm) > 0 ? `shutdown ${num(v.shutdownMm)} mm` : ''
    ].filter(Boolean);
    return {
      basics: entry(
        `${v.scale || '1:24'} · ${distText(v)} · ${plural(stripLanes(v), 'lane', 'lanes')}`,
        '',
        String(v.name || '').trim() ? 'ok' : 'todo'
      ),
      beams: entry(
        `${roles.length ? plural(roles.length, 'beam', 'beams') : 'Recommended beams'}${own ? ` · ${own} placed by hand` : ''}`,
        '',
        roles.length || own ? 'ok' : 'plain'
      ),
      room: entry(room.length ? room.join(' · ') : 'From the scale', '', room.length ? 'ok' : 'plain'),
      extras: entry(v.picture ? 'Own picture' : 'Drawn strip', '', v.picture || v.notes || v.surface ? 'ok' : 'plain')
    };
  }
  // the picture in the header: the strip seen from above, Left and Right lanes in their colours, the beams as ticks
  const STRIP_COLORS = ['#2f9fc5', '#76a747'];
  function trackSvg(v: SF.SheetValues) {
    const n = stripLanes(v),
      roles = rolesOf(v),
      ticks = roles.length ? roles.length : 8;
    const lane = (k: number) =>
      `<line x1="14" y1="${n === 1 ? 46 : 34 + k * 24}" x2="156" y2="${n === 1 ? 46 : 34 + k * 24}" stroke="${STRIP_COLORS[k]}" stroke-width="3" stroke-linecap="round"/>`;
    const tick = (i: number) => {
      const x = (30 + (120 * i) / Math.max(1, ticks - 1)).toFixed(1);
      return `<line x1="${x}" y1="22" x2="${x}" y2="70" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2" opacity=".6"/>`;
    };
    return `<svg class="ts-pic" viewBox="0 0 170 92" aria-hidden="true"><rect x="8" y="16" width="154" height="60" rx="8" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".5"/>${Array.from({ length: ticks }, (_, i) => tick(i)).join('')}${Array.from({ length: n }, (_, k) => lane(k)).join('')}</svg>`;
  }

  // ---- the driver and the team ----
  function describeDriver(v: SF.SheetValues, ctx: SF.SheetContext | null | undefined) {
    const named = String(v.name || '').trim() !== '',
      cs = String(v.callsign || '').toUpperCase(),
      flag = ctx && ctx.country ? ctx.country(v.flag) : v.flag || '',
      cls = ctx && ctx.className ? ctx.className(v.raceClass) : '';
    return {
      pills: [cs, flag, cls ? `${cls} by default` : ''].filter(Boolean).map(text => ({ text, tone: '' })),
      say: named
        ? [
            { t: v.name, b: true },
            {
              t: `${v.nickname ? ` “${v.nickname}”` : ''} ${cs ? `shows as ${cs} where a screen shows callsigns.` : 'has no callsign yet.'}`
            }
          ]
        : [{ t: 'Give the racer a name, so they can be put in a lane.' }],
      ready: !named
        ? { ok: false, text: 'Give it a name' }
        : v.retired === 'retired'
          ? { ok: false, text: 'Retired' }
          : { ok: true, text: 'Racing' },
      notes: {},
      strip: null
    };
  }
  function railDriver(v: SF.SheetValues) {
    const cs = String(v.callsign || '').toUpperCase(),
      year = /^\d{4}/.test(String(v.dateOfBirth || '')) ? String(v.dateOfBirth).slice(0, 4) : '';
    return {
      basics: entry(
        `${cs || 'No callsign'}${v.retired === 'retired' ? ' · retired' : ''}`,
        '',
        String(v.name || '').trim() ? 'ok' : 'todo'
      ),
      personal: entry(
        [v.flag || '', year ? 'born ' + year : ''].filter(Boolean).join(' · ') || 'Nothing filled in',
        '',
        v.flag || year ? 'ok' : 'plain'
      ),
      avatar: entry(v.avatar ? 'Own picture' : 'The lane helmet', '', v.avatar ? 'ok' : 'plain')
    };
  }
  const membersOf = (v: SF.SheetValues | null | undefined) =>
    String((v && v.drivers) || '')
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);
  function describeTeam(v: SF.SheetValues, ctx: SF.SheetContext | null | undefined) {
    const named = String(v.name || '').trim() !== '',
      n = ctx && ctx.members ? ctx.members().length : Array.isArray(v.drivers) ? v.drivers.length : membersOf(v).length,
      cls = ctx && ctx.className ? ctx.className(v.raceClass) : '';
    return {
      pills: [plural(n, 'racer', 'racers'), cls].filter(Boolean).map(text => ({ text, tone: '' })),
      say: named ? [{ t: v.name, b: true }, { t: ` races with ${plural(n, 'racer', 'racers')}.` }] : [{ t: 'Give the team a name.' }],
      ready: !named
        ? { ok: false, text: 'Give it a name' }
        : n
          ? { ok: true, text: 'Ready to race' }
          : { ok: false, text: 'No racers yet' },
      notes: {},
      strip: null
    };
  }
  function railTeam(v: SF.SheetValues, ctx: SF.SheetContext | null | undefined) {
    const n = ctx && ctx.members ? ctx.members().length : Array.isArray(v.drivers) ? v.drivers.length : membersOf(v).length;
    return {
      basics: entry(plural(n, 'racer', 'racers'), '', String(v.name || '').trim() && n ? 'ok' : 'todo'),
      picture: entry(v.picture ? 'Own picture' : 'No picture', '', v.picture ? 'ok' : 'plain')
    };
  }
  const describe = (e: string, v: SF.SheetValues | null | undefined, ctx: SF.SheetContext | null | undefined) =>
    e === 'tracks' ? describeTrack(v || {}, ctx) : e === 'drivers' ? describeDriver(v || {}, ctx) : describeTeam(v || {}, ctx);
  const rail = (e: string, v: SF.SheetValues | null | undefined, ctx: SF.SheetContext | null | undefined) =>
    e === 'tracks' ? railTrack(v || {}) : e === 'drivers' ? railDriver(v || {}) : railTeam(v || {}, ctx);

  // ---- the record from the saved passes ----
  // a racer's, team's or strip's events, passes, wins, low ET and first day; a strip also has who ran its low ET (Garage.statsOf counts them all)
  function recordOf(e: string, id: string, passes: unknown, teams: { id: string; drivers?: unknown }[] = []) {
    const list = Array.isArray(passes) ? passes : [],
      all = (typeof module !== 'undefined' ? require!('../garage.js') : Garage).statsOf(list, teams),
      s = (e === 'tracks' ? all.tracks : e === 'teams' ? all.teams : all.drivers).get(id);
    const out = { events: 0, passes: 0, wins: 0, pairs: 0, best: 0, records: 0, first: '', holder: '' };
    if (!s) return out;
    const team = e === 'teams' ? teams.find(t => t.id === id) : null,
      mine = new Set<unknown>(team && Array.isArray(team.drivers) ? team.drivers : [id]);
    const first = list
      .filter(p => p && p.date && (e === 'tracks' ? p.trackId === id : mine.has(p.driverId)))
      .map(p => String(p.date))
      .sort()[0];
    const by = s.holder ? list.find(p => p && p.driverId === s.holder && p.driverName) : null;
    return {
      ...out,
      events: s.events,
      passes: s.passes,
      wins: s.wins,
      pairs: s.pairs,
      best: s.best,
      records: [...all.tracks.values()].filter((t: { best: number; holder: string }) => t.best && mine.has(t.holder)).length, // (strips whose low ET is theirs)
      first: first || '',
      holder: by ? String(by.driverName || '') : ''
    };
  }
  const etText = (us: number) => (us > 0 ? DragUI.et(us) : '–');
  const since = (iso: string) => {
    const d: any = new Date(iso); // (isNaN of a Date: its time) // any: a Date, given to isNaN (its time)
    return iso && !isNaN(d) ? 'since ' + d.toLocaleDateString([], { month: 'short', year: 'numeric' }) : '';
  };
  // the tiles "On the record" (a racer or a team)
  function recordHtml(e: string, name: string | undefined, r: ReturnType<typeof recordOf>) {
    const tile = (k: string, v: string | number, note: string, cls?: string) =>
      `<div class="bs-tile"><small>${h(k)}</small><b${cls ? ` class="${cls}"` : ''}>${v}</b><em>${h(note)}</em></div>`;
    if (!r.passes) return `<p class="muted ts-norec">${h(name || 'This ' + (e === 'teams' ? 'team' : 'racer'))} has no saved pass yet.</p>`;
    return `<div class="ts-tiles">${tile('Events', r.events, since(r.first))}${tile('Wins', r.wins, r.pairs ? `${Math.round((100 * r.wins) / r.pairs)}% of the pairs` : 'no pair raced yet')}${tile('Low ET', etText(r.best), 'on the strip raced most', 'ts-purple')}${tile('Passes', r.passes.toLocaleString(), 'in the records')}</div>`;
  }
  // the box under the rail
  function underRail(e: string, r: ReturnType<typeof recordOf>) {
    if (e === 'tracks')
      return `<div class="ts-rec"><span>Raced on</span><b>${plural(r.events, 'event', 'events')}${r.best ? ` · low ET ${etText(r.best)}` : ''}</b>${r.holder ? `<span>${h(r.holder)}</span>` : ''}</div>`;
    return `<div class="ts-rec"><span>In the results</span><b>${plural(r.events, 'event', 'events')} · ${plural(r.wins, 'win', 'wins')}</b><span>${plural(r.passes, 'pass', 'passes')}</span></div>`;
  }

  // ---- the controls over the fields ----
  // a row of buttons over a select (the select stays, hidden, and is what is saved)
  const segHtml = (key: string, pairs: string[][], v: string) =>
    `<span class="bs-gearsel ts-seg" role="group" data-ts-segfor="${h(key)}">${pairs.map(([k, l]: string[]) => `<button type="button" class="${k === v ? 'on' : ''}" data-ts-seg="${h(key)}" data-val="${h(k)}" aria-pressed="${k === v}">${h(l)}</button>`).join('')}</span>`;
  const lettersHtml = (cs: string | null | undefined) => {
    const l = String(cs || '').toUpperCase();
    return `<span class="ts-cs" role="group" aria-label="Callsign">${[0, 1, 2].map(i => `<input maxlength="1" data-ts-cs="${i}" value="${h(l[i] || '')}" aria-label="Letter ${i + 1} of the callsign">`).join('')}</span>`;
  };
  const towerHtml = (v: SF.SheetValues, color: string | undefined) =>
    `<span class="ts-tower"><i style="background:${h(color || laneColor(0))}"></i><b>${h(v.name || 'Name')}</b>${h(String(v.callsign || '').toUpperCase())}</span>`;

  // ---- in the form ----
  // Put the controls over the fields of the sheet. dlg: the window; e; ctx: { item, values(), ft, refs, sessions(): Promise, act(act) } -> update() (called after every change)
  // (a page that cannot hold the controls, such as the stand-in page of a test, keeps the plain fields)
  const domOk = (el: Element | null | undefined) =>
    !!el &&
    !!el.classList &&
    typeof el.after === 'function' &&
    typeof document !== 'undefined' &&
    typeof document.createElement === 'function';
  function wire(dlg: HTMLElement & { _tsClick?: (ev: MouseEvent) => void }, e: string, ctx: SF.SheetWireContext) {
    if (!dlg || !dlg.querySelector || !domOk(dlg.querySelector('#frm'))) return () => {};
    const $ = (id: string) => dlg.querySelector('#' + id),
      field = (key: string) => dlg.querySelector(`.field[data-key="${key}"]`);
    const fire = (el: EventTarget, type: string) => el.dispatchEvent(new Event(type, { bubbles: true }));
    const setVal = (el: HTMLInputElement | HTMLSelectElement, v: string) => {
      el.value = v;
      fire(el, 'input');
      fire(el, 'change');
    };
    const form = $('frm');
    if (form) form.classList.add('ts-sheet', 'ts-' + e);
    const parts: (() => unknown)[] = [];
    // a select as a row of buttons
    const seg = (key: string, labels: () => string[][]) => {
      const sel = $('f-' + key),
        f = field(key);
      if (!sel || !f) return;
      f.classList.add('ts-segfield');
      const box = document.createElement('span');
      box.className = 'ts-segbox';
      sel.after(box);
      sel.classList.add('ts-hidden');
      const draw = () => {
        box.innerHTML = segHtml(key, labels(), sel.value);
      };
      draw();
      parts.push(draw);
    };
    // (the window is used again for every form: one listener, of the sheet that is open now)
    if (dlg._tsClick) dlg.removeEventListener('click', dlg._tsClick);
    dlg._tsClick = (ev: MouseEvent) => {
      const b = (ev.target as Element).closest && (ev.target as Element).closest('[data-ts-seg],[data-sheet-act]');
      if (!b || !dlg.contains(b) || !form || !form.isConnected) return;
      if (b.dataset.tsSeg) return setVal($('f-' + b.dataset.tsSeg), b.dataset.val);
      if (b.dataset.sheetAct && ctx.act) {
        const d = b.closest('details');
        if (d) d.open = false;
        return ctx.act(b.dataset.sheetAct);
      }
    };
    dlg.addEventListener('click', dlg._tsClick);
    if (e === 'drivers') {
      seg('retired', () => [
        ['', 'Racing'],
        ['retired', 'Retired: kept in the results']
      ]);
      const cs = $('f-callsign'),
        cf = field('callsign');
      if (cs && cf) {
        cs.classList.add('ts-hidden');
        const box = document.createElement('span');
        box.className = 'ts-csbox';
        box.innerHTML = lettersHtml(cs.value) + '<span data-ts-tower></span>';
        cs.after(box);
        box.addEventListener('input', ev => {
          const t: any = ev.target; // any: a letter box: its neighbours are read as letter boxes too
          if (!t.dataset || t.dataset.tsCs === undefined) return;
          ev.stopPropagation();
          t.value = t.value
            .replace(/[^a-z0-9]/gi, '')
            .toUpperCase()
            .slice(-1);
          const letters = [...box.querySelectorAll('[data-ts-cs]')].map(x => x.value || ' ');
          setVal(cs, letters.join('').trimEnd().replace(/ /g, ''));
          if (t.value && t.nextElementSibling && t.nextElementSibling.dataset.tsCs !== undefined) t.nextElementSibling.focus();
        });
        box.addEventListener('keydown', (ev: KeyboardEvent) => {
          const t = ev.target as HTMLInputElement;
          if (ev.key === 'Backspace' && t.dataset && t.dataset.tsCs !== undefined && !t.value && t.previousElementSibling)
            (t.previousElementSibling as HTMLElement).focus();
        });
        parts.push(() => {
          const v = ctx.values();
          box.querySelector('[data-ts-tower]').innerHTML = towerHtml(v, v.color);
        });
      }
    }
    // the record from the saved results (an item that is saved), on top and under the rail
    if (ctx.item && ctx.record) {
      const main = dlg.querySelector('.rsmain'),
        say = $('rssay');
      let sec = null;
      if (main && e !== 'tracks') {
        sec = document.createElement('section');
        sec.className = 'ts-record';
        sec.innerHTML = `<h3>On the record</h3><p class="muted">What ${h(ctx.item.name || 'this ' + (e === 'teams' ? 'team' : 'racer'))} has done so far, from the saved results.</p><div class="ts-tiles"><span class="muted">Counting…</span></div>`;
        (say || main.firstChild) && (say ? say.after(sec) : main.prepend(sec));
      }
      ctx
        .record()
        .then(r => {
          if (sec) sec.querySelector('.ts-tiles').outerHTML = recordHtml(e, ctx.item!.name, r);
          const nav = dlg.querySelector('.rsrail');
          if (nav && (r.passes || e === 'tracks')) nav.insertAdjacentHTML('beforeend', underRail(e, r));
          const note = dlg.querySelector('.ts-footnote');
          if (note && e === 'drivers' && r.passes)
            note.textContent = `In ${plural(r.events, 'saved event', 'saved events')}: Retire keeps them, Delete also deletes the passes`;
          if (note && e === 'tracks' && r.passes) note.textContent = `${plural(r.events, 'event', 'events')} saved on this strip`;
        })
        .catch(() => sec && sec.remove());
    }
    const update = () => parts.forEach(p => p());
    update();
    return update;
  }
  // the More menu in the foot of a sheet (an item that is saved)
  function moreHtml(e: string, item: SF.RecordBase | null | undefined) {
    if (!item) return '';
    const acts =
      e === 'tracks'
        ? [
            ['duplicate', 'Duplicate strip'],
            ['delete', 'Delete strip…']
          ]
        : e === 'drivers'
          ? [
              ['merge', 'Merge into another racer…'],
              [item.retired ? 'unretire' : 'retire', item.retired ? 'Back to racing' : 'Retire racer'],
              ['delete', 'Delete racer…']
            ]
          : [['delete', 'Delete team…']];
    return `<span class="muted ts-footnote"></span><details class="bs-more ts-more"><summary class="btn">More</summary><div class="bs-menu">${acts.map(([a, l]) => `<button type="button" class="btn${a === 'delete' ? ' ts-del' : ''}" data-sheet-act="${a}">${h(l)}</button>`).join('')}</div></details>`;
  }

  // ---- Delete a driver: what goes, Retire or Merge first, and the name typed for a driver with results ----
  // r: { events, passes, records } -> Promise of 'retire' | 'merge' | 'delete' | null
  function deleteDriverHtml(name: string, r: { events: number; passes: number; records: number }) {
    const n = h(name || 'this racer'),
      has = r.events > 0 || r.passes > 0;
    return `<h3>Delete ${n}?</h3><div class="appdlg-body">${
      has
        ? `<p>${n} is in saved results. Deleting ${n} deletes these passes and the records they hold for good. The ladders and results of past events keep the name.</p><div class="ts-gone"><div><small>Events</small><b>${r.events}</b></div><div><small>Passes</small><b>${r.passes.toLocaleString()}</b></div><div><small>Records</small><b>${r.records}</b></div></div>`
        : `<p>${n} has no saved results yet.</p>`
    }<p class="ts-usually">Usually one of these is what you want:</p><div class="ts-alt"><button type="button" class="ts-rec1" data-del-pick="retire"><b>Retire ${n} instead</b><span>Off the lists for a new race; every result, pass and record stays.</span></button><button type="button" data-del-pick="merge"><b>Merge into another racer…</b><span>${n} is a duplicate: the passes go to the other racer.</span></button></div>${
      has ? `<label class="ts-type">To delete anyway, type the name<input data-del-name placeholder="${n}" autocomplete="off"></label>` : ''
    }</div><div class="row appdlg-buttons"><button type="button" class="btn" data-del-pick="">Keep ${n}</button><button type="button" class="btn danger" data-del-pick="delete"${has ? ' disabled' : ''}>Delete ${n}${has ? ' and the passes' : ''}</button></div>`;
  }
  const nameMatches = (typed: string | null | undefined, name: string | null | undefined) =>
    String(typed || '')
      .trim()
      .toLowerCase() ===
      String(name || '')
        .trim()
        .toLowerCase() && String(name || '').trim() !== '';
  function askDeleteDriver(name: string, r: { events: number; passes: number; records: number }) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'appdlg ts-deldlg';
      d.innerHTML = deleteDriverHtml(name, r);
      document.body.appendChild(d);
      const done = (v: string | null) => {
        d.close();
        d.remove();
        resolve(v);
      };
      const del = d.querySelector('[data-del-pick="delete"]'),
        typed = d.querySelector('[data-del-name]');
      if (typed) typed.addEventListener('input', () => (del.disabled = !nameMatches(typed.value, name)));
      d.addEventListener('click', (ev: MouseEvent) => {
        const b = (ev.target as Element).closest && (ev.target as Element).closest('[data-del-pick]');
        if (!b || b.disabled) return;
        done(b.dataset.delPick || null);
      });
      d.addEventListener('cancel', ev => {
        ev.preventDefault();
        done(null);
      });
      d.showModal();
      d.querySelector('[data-del-pick="retire"]').focus();
    });
  }

  return {
    ENTITIES,
    describe,
    rail,
    trackSvg,
    recordOf,
    recordHtml,
    underRail,
    lettersHtml,
    towerHtml,
    moreHtml,
    deleteDriverHtml,
    nameMatches,
    askDeleteDriver,
    wire
  };
})();
if (typeof module !== 'undefined') module.exports = DbSheet;
