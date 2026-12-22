// database: the Strip, Racer and Team editors as sheets (2.4.0, SlotForgeRestyle.md "Track Sheet", "Driver Sheet", "Team Sheet"). The form itself is the form of
// every entity with a rail (database.js openForm, railform.js); this file gives it the words of the header and the rail, the picture in the header (the strip
// seen from above), and the controls that sit over the fields it keeps: the callsign in three letter boxes, the record from the saved results, a More menu;
// and the question when a racer is deleted, and lane boxes in a race setup. (SlotForge Stage: the strip is the entity tracks.) Every control writes the field it covers,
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
              t: `${v.nickname ? ` “${v.nickname}”` : ''} ${cs ? `shows as ${cs} on the timing tower.` : 'has no callsign yet: the timing tower shows the name.'}`
            }
          ]
        : [{ t: 'Give the driver a name, so they can be put in a lane.' }],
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
      pills: [plural(n, 'driver', 'drivers'), cls].filter(Boolean).map(text => ({ text, tone: '' })),
      say: named ? [{ t: v.name, b: true }, { t: ` races with ${plural(n, 'driver', 'drivers')}.` }] : [{ t: 'Give the team a name.' }],
      ready: !named
        ? { ok: false, text: 'Give it a name' }
        : n
          ? { ok: true, text: 'Ready to race' }
          : { ok: false, text: 'No drivers yet' },
      notes: {},
      strip: null
    };
  }
  function railTeam(v: SF.SheetValues, ctx: SF.SheetContext | null | undefined) {
    const n = ctx && ctx.members ? ctx.members().length : Array.isArray(v.drivers) ? v.drivers.length : membersOf(v).length;
    return {
      basics: entry(plural(n, 'driver', 'drivers'), '', String(v.name || '').trim() && n ? 'ok' : 'todo'),
      picture: entry(v.picture ? 'Own picture' : 'No picture', '', v.picture ? 'ok' : 'plain')
    };
  }
  const describe = (e: string, v: SF.SheetValues | null | undefined, ctx: SF.SheetContext | null | undefined) =>
    e === 'tracks' ? describeTrack(v || {}, ctx) : e === 'drivers' ? describeDriver(v || {}, ctx) : describeTeam(v || {}, ctx);
  const rail = (e: string, v: SF.SheetValues | null | undefined, ctx: SF.SheetContext | null | undefined) =>
    e === 'tracks' ? railTrack(v || {}) : e === 'drivers' ? railDriver(v || {}) : railTeam(v || {}, ctx);

  // ---- the record from the saved results ----
  // a driver's or team's races, wins, best lap (and on which track), laps and first race; a track's races, its record and who holds it
  function recordOf(e: string, id: string, sessions: unknown) {
    const out = { races: 0, wins: 0, best: 0, bestTrack: '', laps: 0, first: '', records: 0, holder: '' };
    const RACES = new Set(['race', 'heats']),
      key = e === 'teams' ? 'teamId' : 'driverId',
      trackBest = new Map();
    for (const s of Array.isArray(sessions) ? sessions : []) {
      if (!s) continue;
      const rows = Array.isArray(s.standings) ? s.standings : [];
      rows.forEach((st: SF.Standing) => {
        const b = Number(st && st.best) > 0 ? Number(st.best) : 0;
        if (s.trackId && b) {
          const t = trackBest.get(s.trackId);
          if (!t || b < t.best) trackBest.set(s.trackId, { best: b, who: st[key], name: st.driverName || st.teamName || '' });
        }
      });
      if (e === 'tracks') {
        if (s.trackId !== id) continue;
        out.races++;
        if (!out.first || String(s.date) < out.first) out.first = String(s.date || '');
        rows.forEach((st: SF.Standing) => (out.laps += Number(st && st.laps) > 0 ? Number(st.laps) : 0));
        continue;
      }
      const mine = rows.filter((st: SF.Standing) => st && st[key] === id);
      if (!mine.length) continue;
      out.races++;
      if (!out.first || String(s.date) < out.first) out.first = String(s.date || '');
      if (RACES.has(s.sessionType) && mine.some((st: SF.Standing) => Number(st.pos) === 1 && !st.dq)) out.wins++;
      mine.forEach((st: SF.Standing) => {
        out.laps += Number(st.laps) > 0 ? Number(st.laps) : 0;
        const b = Number(st.best) > 0 ? Number(st.best) : 0;
        if (b && (!out.best || b < out.best)) {
          out.best = b;
          out.bestTrack = s.trackName || '';
        }
      });
    }
    if (e === 'tracks') {
      const t = trackBest.get(id);
      if (t) {
        out.best = t.best;
        out.holder = t.name;
      }
    } else trackBest.forEach((t: { who: unknown }) => t.who === id && out.records++);
    return out;
  }
  const lapText = (ms: number) => {
    if (!(ms > 0)) return '–';
    const s = ms / 1000;
    return s < 60 ? s.toFixed(3) : `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;
  };
  const since = (iso: string) => {
    const d: any = new Date(iso); // (isNaN of a Date: its time) // any: a Date, given to isNaN (its time)
    return iso && !isNaN(d) ? 'since ' + d.toLocaleDateString([], { month: 'short', year: 'numeric' }) : '';
  };
  // the tiles "On the record" (a driver or a team)
  function recordHtml(e: string, name: string | undefined, r: ReturnType<typeof recordOf>) {
    const tile = (k: string, v: string | number, note: string, cls?: string) =>
      `<div class="bs-tile"><small>${h(k)}</small><b${cls ? ` class="${cls}"` : ''}>${v}</b><em>${h(note)}</em></div>`;
    if (!r.races) return `<p class="muted ts-norec">${h(name || 'This ' + (e === 'teams' ? 'team' : 'driver'))} has no saved race yet.</p>`;
    return `<div class="ts-tiles">${tile('Races', r.races, since(r.first))}${tile('Wins', r.wins, `${Math.round((100 * r.wins) / r.races)}% of the races`)}${tile('Best lap', lapText(r.best), r.bestTrack, 'ts-purple')}${tile('Laps', r.laps.toLocaleString(), r.records ? plural(r.records, 'track record', 'track records') : 'in the records')}</div>`;
  }
  // the box under the rail
  function underRail(e: string, r: ReturnType<typeof recordOf>) {
    if (e === 'tracks')
      return `<div class="ts-rec"><span>Raced on</span><b>${plural(r.races, 'race', 'races')}${r.best ? ` · record ${lapText(r.best)}` : ''}</b>${r.holder ? `<span>${h(r.holder)}</span>` : ''}</div>`;
    return `<div class="ts-rec"><span>In the results</span><b>${plural(r.races, 'race', 'races')} · ${plural(r.wins, 'win', 'wins')}</b><span>${r.laps.toLocaleString()} laps</span></div>`;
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
  // what a list of numbers is joined back into: "15.4, 15.8" (empty places at the end go)
  const joinList = (list: string[]) => {
    const a = list.map((x: string | null | undefined) => String(x ?? '').trim());
    while (a.length && a[a.length - 1] === '') a.pop();
    return a.join(', ');
  };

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
    if (ctx.item && ctx.sessions) {
      const main = dlg.querySelector('.rsmain'),
        say = $('rssay');
      let sec = null;
      if (main && e !== 'tracks') {
        sec = document.createElement('section');
        sec.className = 'ts-record';
        sec.innerHTML = `<h3>On the record</h3><p class="muted">What ${h(ctx.item.name || 'this ' + (e === 'teams' ? 'team' : 'driver'))} has done so far, from the saved results.</p><div class="ts-tiles"><span class="muted">Counting…</span></div>`;
        (say || main.firstChild) && (say ? say.after(sec) : main.prepend(sec));
      }
      ctx
        .sessions()
        .then((list: unknown) => {
          const r = recordOf(e, ctx.item!.id, list);
          if (sec) sec.querySelector('.ts-tiles').outerHTML = recordHtml(e, ctx.item!.name, r);
          const nav = dlg.querySelector('.rsrail');
          if (nav && (r.races || e === 'tracks')) nav.insertAdjacentHTML('beforeend', underRail(e, r));
          const note = dlg.querySelector('.ts-footnote');
          if (note && e === 'drivers' && r.races)
            note.textContent = `In ${plural(r.races, 'saved race', 'saved races')}: Retire keeps them, Delete takes ${ctx.item!.name || 'the driver'} out of them`;
          if (note && e === 'tracks' && r.races) note.textContent = `${plural(r.races, 'race', 'races')} recorded on this track`;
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
            ['duplicate', 'Duplicate track'],
            ['delete', 'Delete track…']
          ]
        : e === 'drivers'
          ? [
              ['merge', 'Merge into another driver…'],
              [item.retired ? 'unretire' : 'retire', item.retired ? 'Back to racing' : 'Retire driver'],
              ['delete', 'Delete driver…']
            ]
          : [['delete', 'Delete team…']];
    return `<span class="muted ts-footnote"></span><details class="bs-more ts-more"><summary class="btn">More</summary><div class="bs-menu">${acts.map(([a, l]) => `<button type="button" class="btn${a === 'delete' ? ' ts-del' : ''}" data-sheet-act="${a}">${h(l)}</button>`).join('')}</div></details>`;
  }

  // ---- Delete a driver: what goes, Retire or Merge first, and the name typed for a driver with results ----
  // r: { races, laps, records } -> Promise of 'retire' | 'merge' | 'delete' | null
  function deleteDriverHtml(name: string, r: { races: number; laps: number; records: number }) {
    const n = h(name || 'this driver'),
      has = r.races > 0 || r.laps > 0;
    return `<h3>Delete ${n}?</h3><div class="appdlg-body">${
      has
        ? `<p>${n} is in saved results. Deleting takes ${n} out of them for good:</p><div class="ts-gone"><div><small>Races</small><b>${r.races}</b></div><div><small>Laps</small><b>${r.laps.toLocaleString()}</b></div><div><small>Track records</small><b>${r.records}</b></div></div>`
        : `<p>${n} has no saved results yet.</p>`
    }<p class="ts-usually">Usually one of these is what you want:</p><div class="ts-alt"><button type="button" class="ts-rec1" data-del-pick="retire"><b>Retire ${n} instead</b><span>Off the lists for a new race; every result, lap and record stays.</span></button><button type="button" data-del-pick="merge"><b>Merge into another driver…</b><span>${n} is a duplicate: the races go to the other driver.</span></button></div>${
      has ? `<label class="ts-type">To delete anyway, type the name<input data-del-name placeholder="${n}" autocomplete="off"></label>` : ''
    }</div><div class="row appdlg-buttons"><button type="button" class="btn" data-del-pick="">Keep ${n}</button><button type="button" class="btn danger" data-del-pick="delete"${has ? ' disabled' : ''}>Delete ${n}${has ? ' and the results' : ''}</button></div>`;
  }
  const nameMatches = (typed: string | null | undefined, name: string | null | undefined) =>
    String(typed || '')
      .trim()
      .toLowerCase() ===
      String(name || '')
        .trim()
        .toLowerCase() && String(name || '').trim() !== '';
  function askDeleteDriver(name: string, r: { races: number; laps: number; records: number }) {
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

  // ---- lane boxes for a list of numbers in a race setup (Distance of every lane) ----
  // key: the field; o: { count(): how many boxes, label(i), color(i) or none, grow (+ and − to add or take away a box) }
  function listBoxes(dlg: HTMLElement, key: string, o: SF.SheetListBoxes) {
    const inp = dlg.querySelector('#f-' + key),
      f = dlg.querySelector(`.field[data-key="${key}"]`);
    if (!inp || !f || !domOk(inp)) return () => {};
    inp.classList.add('ts-hidden');
    const box = document.createElement('div');
    box.className = 'ts-boxes';
    inp.after(box);
    let extra = 0;
    const draw = () => {
      if (box.contains(document.activeElement)) return;
      const vals = String(inp.value || '')
          .split(',')
          .map(x => x.trim()),
        n = Math.max(o.grow ? 1 : 0, o.grow ? Math.max(vals.filter(Boolean).length, 1) + extra : o.count());
      box.innerHTML =
        Array.from(
          { length: n },
          (_, i) =>
            `<label class="ts-box"${o.color ? ` style="--c:${o.color(i)}"` : ''}><small>${h(o.label(i))}</small><span class="bs-unit"><input type="number" step="any" min="0" data-ts-box="${i}" value="${h(vals[i] || '')}" aria-label="${h(o.label(i))}"><i>${h(o.unit || '')}</i></span></label>`
        ).join('') +
        (o.grow
          ? `<button type="button" class="btn small" data-ts-boxadd>+</button><button type="button" class="btn small" data-ts-boxdrop${n <= 1 ? ' disabled' : ''}>−</button>`
          : '');
    };
    box.addEventListener('input', (ev: Event) => {
      const t = ev.target as HTMLInputElement;
      if (!t.dataset || t.dataset.tsBox === undefined) return;
      ev.stopPropagation();
      const vals = [...box.querySelectorAll('[data-ts-box]')].map(x => x.value);
      inp.value = joinList(vals);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
    box.addEventListener('focusout', () => setTimeout(draw, 0));
    box.addEventListener('click', (ev: MouseEvent) => {
      const b = (ev.target as Element).closest && (ev.target as Element).closest('[data-ts-boxadd],[data-ts-boxdrop]');
      if (!b) return;
      if (b.dataset.tsBoxadd !== undefined) extra++;
      else {
        const vals = String(inp.value || '')
          .split(',')
          .map(x => x.trim());
        if (extra > 0) extra--;
        else {
          vals.pop();
          inp.value = joinList(vals);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      draw();
    });
    draw();
    return draw;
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
    joinList,
    moreHtml,
    deleteDriverHtml,
    nameMatches,
    askDeleteDriver,
    listBoxes,
    wire
  };
})();
if (typeof module !== 'undefined') module.exports = DbSheet;
