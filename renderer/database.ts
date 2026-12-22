function openForm(e: string, item?: any, preset?: any) {
  // any: a record of any kind, read by field key; any: the values a new record starts with, read by key
  // preset: values a new item starts with (Race Setups: Start from a kind)
  const s = state.schema[e];
  const fields = [
    ...s.fields.map((f: SF.DbField) => ({ ...f, id: f.key, custom: false })),
    ...(e === 'slotcars' ? [...CAR_STATS, CAR_TRACKS] : []),
    ...(state.custom[e] || []).map((f: SF.DbCustomField) => ({ ...f, custom: true }))
  ];
  // (1.1.0) a retired group (the old SlotForge Nano / Uno sketch's 'box') is not in the form at all: not drawn and not read on save, so the values a record
  // already has are kept as they are (the save keeps the keys the form does not have)
  const retired = new Set(
    (Array.isArray(s.groups) ? s.groups : []).filter((g: { retired?: boolean }) => g.retired).map((g: { id: string }) => g.id)
  );
  for (let i = fields.length - 1; i >= 0; i--) if (!fields[i].custom && retired.has(fields[i].group as string)) fields.splice(i, 1);
  if (e === 'racesetups') {
    const f = fields.find(f => f.key === 'rulePlugin');
    if (f) {
      f.options = [
        ['', 'None — built-in race rules'],
        ...(state.rulePlugins || []).map((p: SF.DbRulePlugin) => [p.id, `${p.label} · ${p.state}`])
      ];
      const id = item?.rulePlugin || preset?.rulePlugin;
      if (id && !f.options.some((x: string[]) => x[0] === id)) f.options.push([id, id + ' — unavailable']);
    }
    // (2.3.0) the systems the club hid (Race Setup, Choose systems): their choice is left out, unless this setup uses one
    const hide = typeof setupHiddenFields === 'function' ? setupHiddenFields() : [],
      has = (k: string) => {
        const v: unknown = (item || preset || {})[k];
        return v !== undefined && v !== null && v !== '' && v !== 'none';
      };
    for (let i = fields.length - 1; i >= 0; i--)
      if (!fields[i].custom && hide.includes(fields[i].key) && !has(fields[i].key)) fields.splice(i, 1);
  }
  // a track saved before the lane length modifier shows what it always did: calculated as a loop (or what version 0.60.0's track shape said)
  const legacyTrackCall =
    item && item.trackCallAction === undefined
      ? (
          {
            yellowred: ['yellowred', 'on', 'on'],
            yellowredcut: ['yellowred', 'on', 'off'],
            yellow: ['yellow', 'on', 'on'],
            yellowcut: ['yellow', 'off', 'on'],
            red: ['red', 'on', 'on'],
            redcut: ['red', 'on', 'off'],
            power: ['power', 'on', 'on'],
            none: ['none', 'on', 'on']
          } as Record<string, string[]>
        )[item.trackcall || 'yellowred'] || ['yellowred', 'on', 'on']
      : null;
  // (2.4.0 review) a copy (Duplicate) brings its own extra fields: preset.custom when there is no item
  const customStart = (item ? item.custom : preset && preset.custom) || {};
  const val = (f: SF.DbFormField) =>
    f.custom
      ? customStart[f.id]
      : item
        ? e === 'racesetups' && legacyTrackCall && f.key === 'trackCallAction'
          ? legacyTrackCall[0]
          : e === 'racesetups' && legacyTrackCall && f.key === 'trackCallYellowPower'
            ? legacyTrackCall[1]
            : e === 'racesetups' && legacyTrackCall && f.key === 'trackCallRedPower'
              ? legacyTrackCall[2]
              : e === 'slotcars' && f.key === 'lapsSinceService'
                ? CarStats.sinceOf(item)
                : e === 'slotcars' && f.key === 'lapsDriven'
                  ? CarStats.lapsDriven(item)
                  : e === 'slotcars' && f.key === 'servicesDone'
                    ? CarStats.servicesOf(item)
                    : e === 'tracks' && f.key === 'laneModifier'
                      ? Speed.modifier(item)
                      : e === 'tracks' && f.key === 'netTurns' && item.netTurns === undefined
                        ? f.default
                        : item[f.key]
        : preset && !f.custom && preset[f.key] !== undefined
          ? preset[f.key]
          : f.default;
  const imgs: Record<string, string> = {},
    frames: Record<string, SF.PictureFrame> = {},
    mainKey = s.image;
  let pieces = ((item && item.lengthPieces) || (!item && preset && preset.lengthPieces) || []).map(
    (p: { count: unknown; mm: unknown }) => ({
      count: p.count,
      mm: p.mm
    })
  );
  if (!pieces.length) pieces = [{ count: '', mm: 200 }];
  let types = Array.isArray(item && item.types)
    ? item.types.map((t: SF.FormDraftRow) => ({ ...t }))
    : item
      ? []
      : PT_DEFAULTS.map(t => ({ ...t }));
  // A record from before the ladder keeps its old rule until the user deliberately adds a level.
  let prules = Array.isArray(item && item.rules) ? item.rules.map((r: SF.FormDraftRow) => ({ ...r })) : item ? null : [];
  let gal = Array.isArray(item && item[s.gallery]) ? [...item[s.gallery]] : [],
    galSel: number | null = null;
  const memF = fields.find(f => f.type === 'members');
  let members = memF && item && Array.isArray(item[memF.key]) ? item[memF.key].filter(Boolean) : []; // (the drivers of a team, in order)
  fields
    .filter(f => f.type === 'image')
    .forEach(f => {
      imgs[f.id] = val(f) || '';
      if (!f.custom) frames[f.id] = Widgets.frameOf(item && item[f.key + 'Frame']);
    });
  const frameBlock = (f: SF.DbFormField) =>
    f.type === 'image' && !f.custom
      ? `<div class="field frame full" id="frame-${f.id}" data-frame="${f.id}">${frameInner(imgs[f.id], frames[f.id], '4 / 3', false)}</div>`
      : '';
  const redrawFrame = (key: string) => {
    byId('frame-' + key).innerHTML = frameInner(imgs[key], frames[key], '4 / 3', false);
    attachFrames(
      dlg,
      k => frames[k],
      (k, f) => {
        frames[k] = f;
      }
    );
  };
  // Race Setups (1.70.0): the answers that the Session type used to give at once (kind, format) and the list of the points in boxes
  const fieldOf = (k: string) => fields.find(f => !f.custom && f.key === k);
  const startParts =
    e === 'racesetups' && fieldOf('sessionType')
      ? SetupWords.parts({
          sessionType: val(fieldOf('sessionType'))
        })
      : null;
  let raceMemory = startParts && startParts.kind === 'race' ? { format: startParts.format } : { format: 'one' }; // (what the race was before another kind was chosen, so Race comes back as it was)
  const places: Record<string, string[]> = {}; // the numbers of a list that is shown in boxes, by setting
  fields
    .filter(f => f.ui === 'boxes')
    .forEach(f => {
      const l = FormUI.listOf(val(f));
      places[f.id] = l.length ? l : FormUI.listOf(f.default);
    }); // (a setup that has no list yet counts the standard one, as the race does: its boxes show it)
  const valueOf = (k: string) => {
    const g = fieldOf(k);
    const x: unknown = g ? val(g) : '';
    return x === undefined || x === null ? '' : x;
  };
  const one = (f: SF.DbFormField) =>
    fieldHtml(f, f.ui === 'boxes' ? FormUI.joinList(places[f.id]) : val(f), {
      pieces,
      types,
      prules,
      members,
      parts: startParts,
      value: valueOf,
      partner: f.with && fieldOf(f.with) ? { f: fieldOf(f.with), v: val(fieldOf(f.with)) } : null
    }) + frameBlock(f);
  // a schema with groups: the fields in collapsible sections with a coloured header, in the order of the groups (fields without a group of their own, such as your own fields, go last)
  const live = fields; // (a retired group's fields are already out of the form, above)
  const defs: Omit<SF.DbFormGroup, 'fields'>[] | null =
    Array.isArray(s.groups) && s.groups.length ? s.groups.filter((g: { retired?: boolean }) => !g.retired) : null;
  const groups: SF.DbFormGroup[] | null = defs
    ? [
        ...defs.map(g => ({ ...g, fields: live.filter(f => f.group === g.id) })),
        { id: '_more', title: 'More', note: '', fields: live.filter(f => !defs.some(g => g.id === f.group)) }
      ].filter(g => g.fields.length)
    : null;
  // Race Setups (1.71.0) and the Penalty systems (1.73.0): the form has a rail, and its sections are made of the groups (Advanced holds four of them); see schema.js, rail
  const railDefs = groups && Array.isArray(s.rail) && s.rail.length ? s.rail : null;
  const sections: SF.DbFormSection[] | null = railDefs
    ? railDefs
        .map((r: any) => ({ ...r, groups: r.groups.map((id: string) => groups!.find(g => g.id === id)).filter(Boolean) })) // any: a section of the schema's rail, its groups by id (state.schema is not typed)
        .filter((r: SF.DbFormSection) => r.groups.length)
    : null;
  if (sections) {
    const left = groups!.filter(g => !sections.some(x => x.groups.includes(g)));
    if (left.length) sections.push({ id: '_more', title: 'More', ask: 'Other settings.', icon: 'sliders', optional: true, groups: left });
  } // (a setting that is in no section is not lost)
  const opened = (
    defs
      ? ((formOpen as Record<string, Set<string>>)[e] =
          (formOpen as Record<string, Set<string>>)[e] ||
          new Set((railDefs || defs).filter((g: { open?: boolean }) => g.open).map((g: { id: string }) => g.id)))
      : null
  ) as Set<string>; // (read only in a form whose schema has groups)
  const nameField = sections ? fieldOf('name') : null; // (in a form with a rail the name is in the header, not in the first section)
  const usedBy = !sections
    ? null
    : e === 'racesetups'
      ? item && Array.isArray(state.refs.championships)
        ? state.refs.championships
            .filter(c => ((c.rounds || []) as SF.ChampRound[]).some(r => (r.sessions || []).some(x => x.setup === item.id)))
            .map(c => String(c.name || '').trim() || '(unnamed)')
        : null
      : s.used && Array.isArray(state.refs[s.used.entity])
        ? state.refs[s.used.entity]
            .filter((r: SF.RaceSetup) => item && r[s.used.key] === item.id)
            .map(r => String(r.name || '').trim() || '(unnamed)')
        : null; // (a system: the race setups that choose it)
  // (2.4.0, SlotForgeRestyle.md "Track Sheet", "Driver Sheet", "Team Sheet") a track, a driver or a team: a sheet with a rail (sheets.js)
  const sheet = !!sections && typeof DbSheet !== 'undefined' && DbSheet.ENTITIES.includes(e);
  const sheetCtx = {
    ft: dUnit() === 'ft',
    country: (code: string) => ((typeof COUNTRIES !== 'undefined' ? COUNTRIES : []).find(c => c[0] === code) || [])[1] || '',
    className: (id: string) => {
      const c = id && (state.refs.raceclasses || []).find(x => x.id === id);
      return c ? titleOf('raceclasses', c) : '';
    },
    members: () => members
  };
  let sheetUpdate: ReturnType<typeof DbSheet.wire> | null = null;
  const rsBoxes: ReturnType<typeof DbSheet.listBoxes>[] = []; // (a race setup: the lane boxes over Distance of every lane)
  const tileName = (v: SF.SystemFormValues) =>
    e === 'racesetups'
      ? (SETUP_KIND_ICON as Record<string, string>)[v.sessionType as string] || 'racesetups'
      : e === 'slotcars'
        ? 'car'
        : ((SETUP_LOOK as Record<string, string[]>)[e] || [])[0] || 'racesetups'; // (the picture in the header: the kind of a race setup, the picture of a system)
  const frameWords =
    e === 'racesetups'
      ? {}
      : {
          navLabel: `The sections of this ${s.label.toLowerCase()}`,
          caption: e === 'slotcars' ? 'This car' : sheet ? `This ${s.label.toLowerCase()}` : 'This system',
          save: `Save ${s.label.toLowerCase()}`,
          usedNone: e === 'tracks' ? 'No race setup races on it yet.' : 'Not used yet. Choose it under Rules and systems in a race setup.',
          usedIcon: 'racesetups',
          ...(sheet ? { more: DbSheet.moreHtml(e, item) } : {})
        };
  if (sheet) sections.forEach(x => opened.add(x.id)); // (a sheet shows every section, one under the other, as the car's Build Sheet)
  let railCurrent = sections ? (sections.find(x => opened.has(x.id)) || sections[0]).id : ''; // (the section that the rail points at: the one that was opened last)
  const sectionBody = (x: SF.DbFormSection) =>
    x.groups.length === 1 && x.groups[0].id === x.id
      ? RailForm.grid(
          x.groups[0].fields
            .filter(f => f !== nameField)
            .map(one)
            .join(''),
          x.cols
        )
      : x.groups
          .map(g =>
            RailForm.sub(
              g.id,
              g.bare ? '' : g.title,
              g.bare ? '' : g.note,
              g.fields
                .filter(f => f !== nameField)
                .map(one)
                .join(''),
              x.cols
            )
          )
          .join('');
  dlg.innerHTML = sections
    ? RailForm.shell({
        eyebrow: `${item ? 'Edit' : 'New'} ${s.label.toLowerCase()}`,
        cls: (setupToneClass(e) + (sheet ? ` ts-sheet ts-${e}` : '')).trim(),
        icon: (n: string) => Icons.svg(n, { size: 20, stroke: 1.7 }),
        used: usedBy,
        ...frameWords,
        tile: Icons.svg(tileName(e === 'racesetups' ? { sessionType: val(fieldOf('sessionType')) } : {}), { size: 26, stroke: 1.6 }),
        name: nameField ? one(nameField) : '',
        sections: sections.map(x => ({
          id: x.id,
          title: x.title,
          ask: x.ask,
          icon: x.icon,
          open: opened.has(x.id),
          optional: !!x.optional,
          live: !!x.live,
          body: sectionBody(x)
        }))
      })
    : `<form id="frm"${setupToneClass(e) ? ` class="${setupToneClass(e).trim()}"` : ''}><h3>${item ? 'Edit' : 'New'} ${esc(s.label.toLowerCase())}</h3>
    ${
      groups
        ? `<div class="formgrid grouped"><div class="fgtools"><button type="button" class="btn" data-fgall="1">Open all</button><button type="button" class="btn" data-fgall="0">Close all</button></div>${groups
            .map(
              g =>
                `<details class="fgroup" data-fg="${esc(g.id)}"${opened.has(g.id) ? ' open' : ''}><summary><strong>${esc(g.title)}</strong>${g.note ? ` <span class="muted">${esc(g.note)}</span>` : ''}</summary><div class="fgrid">${g.fields.map(one).join('')}</div></details>`
            )
            .join('')}</div>`
        : `<div class="formgrid">${fields.map(one).join('')}</div>`
    }
    <p class="error" id="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">Save</button><button class="btn" type="button" id="cancel">Cancel</button></div></form>`;
  const getValue = (k: string) => byId('f-' + k)?.value;
  const drawTrackPreview = () => {
    if (e !== 'racesetups') return;
    const box = byId('f-track-preview');
    if (!box) return;
    const track = (state.refs.tracks || []).find(x => x.id === getValue('track'));
    if (!track) {
      box.innerHTML = `<span>${Icons.svg('racesetups', { size: 18, stroke: 1.8 })}</span><p><b>Choose a track</b><small>The lane count and track picture will appear here.</small></p>`;
      drawTrackCards();
      return;
    }
    const lanes = Number(track.lanes) > 0 ? `${track.lanes} ${Number(track.lanes) === 1 ? 'lane' : 'lanes'}` : 'Lane count not set';
    const pic = track.picture
      ? `<img src="${esc(track.picture)}" alt="">`
      : `<span>${Icons.svg('racesetups', { size: 18, stroke: 1.8 })}</span>`;
    box.innerHTML = `${pic}<p><b>${esc(track.name || 'Unnamed track')}</b><small>${esc(lanes)}${track.length ? ` · ${esc(Distance.text(track.length, dUnit()))}` : ''}</small></p>`;
    drawTrackCards();
  };
  // (2.4.0, Setup Sheet) the tracks as cards under the choice: the picture (or a drawn oval with its lanes), the name, the lanes and the length; the
  // chosen one is lit. A click chooses it (the list stays, for a keyboard and a screen reader).
  const drawTrackCards = () => {
    if (e !== 'racesetups') return;
    const row = dlg.querySelector('.field[data-key="track"]');
    if (!row || typeof row.appendChild !== 'function' || typeof document === 'undefined') return;
    let grid = row.querySelector('.rs-tracks');
    if (!grid) {
      grid = document.createElement('div');
      grid.className = 'rs-tracks';
      grid.setAttribute('role', 'group');
      grid.setAttribute('aria-label', 'Tracks');
      row.appendChild(grid);
    }
    const now = getValue('track'),
      LC = ['#e5484d', '#3b82f6', '#f5c211', '#3ecf8e'];
    const oval = (n: number) =>
      `<svg viewBox="0 0 64 40" aria-hidden="true"><rect x="3" y="3" width="58" height="34" rx="17" fill="none" stroke="currentColor" stroke-opacity=".22" stroke-width="6"/>${Array.from({ length: Math.min(4, Math.max(1, Number(n) || 1)) }, (_, k) => `<rect x="${3 + k * 1.6}" y="${3 + k * 1.6}" width="${58 - k * 3.2}" height="${34 - k * 3.2}" rx="${17 - k * 1.6}" fill="none" stroke="${LC[k]}" stroke-width="1"/>`).join('')}</svg>`;
    const html = (state.refs.tracks || [])
      .map(t => {
        const n = Number(t.lanes) > 0 ? Number(t.lanes) : 0;
        return `<button type="button" class="rs-track${t.id === now ? ' on' : ''}" data-trackpick="${esc(t.id)}" aria-pressed="${t.id === now}">${t.picture ? `<img src="${esc(t.picture)}" alt="">` : oval(n)}<span><b>${esc(t.name || 'Unnamed track')}</b><small>${n ? `${n} ${n === 1 ? 'lane' : 'lanes'}` : 'lanes not set'}${t.length ? ' · ' + esc(Distance.text(t.length, dUnit())) : ''}</small></span></button>`;
      })
      .join('');
    if (grid.innerHTML !== html) grid.innerHTML = html;
  };
  // (2.4.0, Setup Sheet) quick picks for the length: a few common numbers of laps and minutes beside their field
  const drawQuickPicks = () => {
    if (e !== 'racesetups') return;
    [
      ['laps', [20, 50, 100, 200]],
      ['duration', [5, 10, 15, 30]]
    ].forEach(([key, list]: any) => {
      // any: a [key, numbers] pair of the list above
      const row = dlg.querySelector(`.field[data-key="${key}"]`);
      if (!row || typeof row.appendChild !== 'function' || !row.querySelector || row.querySelector('.rs-quick')) return;
      const q = document.createElement('span');
      q.className = 'rs-quick';
      q.setAttribute('role', 'group');
      q.setAttribute('aria-label', 'Quick picks');
      q.innerHTML = list
        .map((n: number) => `<button type="button" class="btn" data-quick="${n}" data-quick-key="${key}">${n}</button>`)
        .join('');
      row.appendChild(q);
    });
  };
  const drawTrackCallSummary = () => {
    if (e !== 'racesetups') return;
    const box = byId('f-trackCallSummary-summary');
    if (!box) return;
    const action = getValue('trackCallAction') || 'yellowred';
    const words = {
      yellowred: 'Yellow on one press; Red on a second quick press',
      yellow: 'Toggle the Yellow flag',
      red: 'Toggle the Red flag',
      power: 'Toggle track power',
      none: 'Do nothing'
    };
    const power =
      action === 'yellowred'
        ? `Yellow power ${getValue('trackCallYellowPower') === 'off' ? 'off' : 'on'} · Red power ${getValue('trackCallRedPower') === 'off' ? 'off' : 'on'}`
        : '';
    box.innerHTML = `<b>${esc((words as Record<string, string>)[action] || words.yellowred)}</b>${power ? `<small>${esc(power)}</small>` : ''}`;
  };
  // Race Setups (1.69.0): the pills and the sentence "In plain words" at the top of the form follow what is typed (the words are made in setupwords.js)
  const formValues = () => {
    // what the form holds now, by setting
    const v: SF.SystemFormValues = {};
    fields.forEach(f => {
      if (f.custom) return;
      const el = byId('f-' + f.id);
      if (el) v[f.key] = el.dataset && el.dataset.du === 'ft' ? keptValue(f, el) : el.value;
    });
    if (e === 'penaltysystems') {
      v.types = types;
      if (Array.isArray(prules)) v.rules = prules;
    } // the tables of a system are not fields: the words read their live rows
    return v;
  };
  // the notes and the dots of the rail (1.71.0): worked out in setupwords.js from the values of the form, drawn by railform.js
  const defaultsOf: Record<string, string | number | null | undefined> = {};
  fields.forEach(f => {
    if (!f.custom) defaultsOf[f.key] = f.default;
  });
  // (2.4.0, "Build Sheet") a car in one line: its name, scale, number and gearing; ready to race once it has a name
  const carSheet = (v: SF.SystemFormValues) => {
    const t = titleOf(e, v),
      gear = typeof Garage !== 'undefined' ? Garage.gearing({ gearing: v.gearing }, v.scale as string) : null,
      pills = [v.scale, v.number ? '#' + v.number : '', gear ? gear.ratioText : '', v.availability || '']
        .filter(Boolean)
        .map(text => ({ text, tone: '' }));
    const say = t
      ? [
          { t: t, b: true },
          {
            t:
              [v.scale ? ', ' + v.scale : '', v.motor ? ', with a ' + v.motor : '', gear ? `, geared ${gear.ratioText}` : ''].join('') + '.'
          }
        ]
      : [{ t: 'Give the car a brand or a model, so it can be found on the grid.' }];
    return {
      pills,
      say,
      ready: t ? { ok: true, text: v.availability ? v.availability : 'Ready to race' } : { ok: false, text: 'Give it a name' },
      notes: {},
      strip: null
    };
  };
  const railDraw = (v: SF.SystemFormValues, rctx: SF.DbFormContext, notes: Parameters<typeof RailForm.live>[2]) => {
    if (!sections) return;
    const info =
      e === 'racesetups'
        ? SetupWords.rail(v, {
            ...rctx,
            defaults: defaultsOf,
            shown: (k: string) => {
              const f = fieldOf(k);
              return !!f && isShown(f, getValue);
            }
          })
        : sheet
          ? DbSheet.rail(e, v, sheetCtx)
          : SystemWords.rail(e, v, {
              ...rctx,
              defaults: defaultsOf,
              lists: { types: PT_DEFAULTS, rules: [] }
            });
    const visible: Record<string, boolean> = {};
    sections.forEach(x => {
      visible[x.id] = x.groups.some(g => g.fields.some(f => isShown(f, getValue)));
    });
    RailForm.sync(byId, info, visible, railCurrent);
    if (sheet && byId('rs-optional')) {
      // (a sheet: "Only if you need it" only when one of its rows is shown)
      let n = byId('rs-optional').nextElementSibling,
        any = false;
      for (; n && n.classList && n.classList.contains('rsri'); n = n.nextElementSibling) if (!n.hidden) any = true;
      byId('rs-optional').hidden = !any;
    }
    RailForm.live(byId, info, notes, (n: string) => Icons.svg(n, { size: 18, stroke: 1.8 })); // (1.73.0: the note under the settings of a section that has one)
  };
  // the header (the picture of the kind, the pills, Ready to race), the sentence "In plain words" and the rail follow what is typed and chosen
  const sayDraw = () => {
    drawTrackPreview();
    drawQuickPicks();
    drawTrackCallSummary();
    const box = byId('rssay');
    if (!box) return;
    const v = formValues();
    if (e === 'racesetups') {
      const form = byId('frm');
      if (form) form.dataset.sessionKind = v.sessionType || 'race';
    }
    const rctx: SF.DbFormContext =
      e === 'racesetups'
        ? {
            track: (state.refs.tracks || []).find(t => t.id === v.track) || null,
            rotation: ((state.refs.rotationsetups || []).find(r => r.id === v.rotation) || {}).name || '',
            dist: (n: number) => Distance.text(n, dUnit())
          }
        : {};
    const d =
      e === 'racesetups'
        ? SetupWords.describe(v, rctx)
        : e === 'slotcars'
          ? carSheet(v)
          : sheet
            ? DbSheet.describe(e, v, sheetCtx)
            : SystemWords.describe(e, v, rctx);
    const pills = byId('rspills'),
      ready = byId('rsready'),
      tile = byId('rstile');
    if (pills)
      pills.innerHTML = d.pills
        .map((p: { text: string; tone?: string }) => `<span class="rspill${p.tone ? ' ' + p.tone : ''}">${esc(p.text)}</span>`)
        .join('');
    if (ready) {
      ready.className = 'rsready' + (d.ready.ok ? ' ok' : '');
      ready.innerHTML = `${Icons.svg(d.ready.ok ? 'check' : 'penalty', { size: 15, stroke: 2 })}${esc(d.ready.text)}`;
    }
    if (tile)
      tile.innerHTML =
        e === 'slotcars' && typeof Garage !== 'undefined'
          ? Garage.carSvg(
              Garage.carColors(
                { id: item?.id || 'new', name: titleOf(e, v) },
                v.colour ? [v.colour] : (item && GarageLooks.of(item.id).colors) || []
              ),
              Garage.numberOf(v, titleOf(e, v)),
              'form'
            )
          : sheet
            ? e === 'tracks'
              ? DbSheet.trackSvg(v)
              : v[e === 'drivers' ? 'avatar' : 'picture']
                ? `<img class="ts-face" src="${esc(v[e === 'drivers' ? 'avatar' : 'picture'])}" alt="">`
                : e === 'drivers'
                  ? '<img class="ts-face ts-helmet" src="avatars/Lane1.png" alt="">'
                  : Icons.svg('users', { size: 30, stroke: 1.6 })
            : Icons.svg(tileName(v), { size: 26, stroke: 1.6 });
    if (tile) tile.classList.toggle('rscar', e === 'slotcars');
    if (tile) tile.classList.toggle('ts-tile', sheet);
    if (sheetUpdate) sheetUpdate(); // (the lanes, the lane strip, the sector boxes, the callsign follow the form)
    if (rsBoxes.length) rsBoxes.forEach(x => x());
    // (2.4.0, SlotForgeRestyle.md "Setup Sheet") a race setup in one line, with chips: ready or not, Track Call, the systems, the screens and the sound
    const sheetChips = () => {
      if (e !== 'racesetups' || typeof SetupWords.rail !== 'function') return '';
      const r = SetupWords.rail(v, rctx),
        chip = (text: string, c: string) =>
          `<span class="rs-chip" style="--c:${c || '#8a93a0'}"><i aria-hidden="true"></i>${esc(text)}</span>`;
      return `<div class="rs-chips">${[
        chip(d.ready.ok ? 'Ready to race' : d.ready.text, d.ready.ok ? '#3ecf8e' : '#f2b705'),
        r.start && r.start.rail ? chip(r.start.rail.split(' · ').pop(), '#f5c518') : '',
        ...String((r.rules && r.rules.rail) || '')
          .split(' · ')
          .filter(Boolean)
          .map((x: string) => chip(x, /off$|No systems/.test(x) ? '' : '#3ecf8e')),
        ...String((r.screens && r.screens.rail) || '')
          .split(' · ')
          .filter(Boolean)
          .map((x: string) => chip(x, ''))
      ].join('')}</div>`;
    };
    box.innerHTML = `<span class="rsic rssayic">${Icons.svg(e === 'racesetups' ? tileName(v) : 'say', { size: 20, stroke: 1.7 })}</span><div class="rssaytext"><span class="rseye">${e === 'racesetups' ? 'This race in one line' : 'In plain words'}</span><p>${d.say.map((p: { t: string; b?: boolean }) => (p.b ? `<b>${esc(p.t)}</b>` : esc(p.t))).join('')}</p>${sheetChips()}</div>`;
    railDraw(v, rctx, d.notes);
  };
  // the buttons, the switches and the cards show what the form holds (1.70.0: they are only a face for the settings, which are kept as before)
  const syncControls = () => {
    fields.forEach(f => {
      if (f.ui === 'switch' || f.ui === 'seg' || f.ui === 'cards') FormUI.sync(dlg, f, getValue(f.key));
    });
    if (fields.some(f => f.ui === 'kind')) FormUI.syncKind(dlg, byId, SetupWords.parts({ sessionType: getValue('sessionType') }));
  };
  // a button was pressed: the setting takes its value, and everything that follows from it (what is shown, the words, the buttons) is drawn again
  const setValues = (out: Record<string, unknown>) => {
    let changed = false;
    Object.entries(out).forEach(([k, v]) => {
      const el = byId('f-' + k);
      if (el && el.value !== v) {
        el.value = v;
        changed = true;
      }
    });
    if (changed) refreshShown();
  };
  const refreshShown = () => {
    sayDraw();
    syncControls();
    fields.forEach(f => {
      const w = dlg.querySelector(`[data-key="${f.id}"]`);
      if (w) w.hidden = !isShown(f, getValue);
    });
    if (groups)
      groups.forEach(g => {
        const el = dlg.querySelector(`[data-fg="${g.id}"]`);
        if (el) el.hidden = !g.fields.some(f => isShown(f, getValue));
      }); // a group with nothing to show is not shown
    if (sections)
      sections.forEach(x => {
        const el = dlg.querySelector(`[data-fg="${x.id}"]`);
        if (el) el.hidden = !x.groups.some(g => g.fields.some(f => isShown(f, getValue)));
      }); // (1.71.0: nor is a section whose groups have nothing to show)
  };
  const drawGallery = () => {
    const box = byId('gal-box');
    if (!box) return;
    box.innerHTML =
      gal
        .map(
          (
            src,
            i
          ) => `<figure class="galitem${i === galSel ? ' sel' : ''}"><img class="galthumb" src="${esc(src)}" alt="Picture ${i + 1}" data-galview="${i}">
      <figcaption><button type="button" class="btn" data-galmain="${i}">Make main</button> <button type="button" class="btn danger" data-galdel="${i}">Remove</button></figcaption></figure>`
        )
        .join('') + (galSel !== null && gal[galSel] ? `<img class="galbig" src="${esc(gal[galSel])}" alt="Selected picture">` : '');
  };
  // (2.4.0 review) what the sheet holds, to tell whether something was changed since it opened
  let sheetStart: string | null = null;
  const sheetNow = () => JSON.stringify([formValues(), members, imgs, gal]);
  // (2.4.0) the controls of a sheet over its fields, and the lane boxes of a race setup
  if (sheet)
    sheetUpdate = DbSheet.wire(dlg, e, {
      ...sheetCtx,
      item,
      values: formValues,
      sessions: () => api.list('sessions'),
      act: async (act: string) => {
        if (!item) return;
        // (2.4.0 review) the More menu closes the form: what was typed and not saved is asked about first
        if (
          sheetStart !== null &&
          sheetNow() !== sheetStart &&
          !(await Dialog.confirm('This form has changes that are not saved. Close it without saving them?', {
            ok: 'Discard changes',
            cancel: 'Keep editing',
            danger: true
          }))
        )
          return;
        dlg.close();
        // (2.4.0 review) the whole record goes with it: the list is drawn again when the form closes, and could not look it up then
        if (manager && manager.e === e && typeof manager.act === 'function') return manager.act(act, item, item);
      }
    });
  if (e === 'racesetups' && typeof DbSheet !== 'undefined') {
    const lanesNow = () => {
      const t = (state.refs.tracks || []).find(x => x.id === getValue('track'));
      return Math.max(1, Math.min(8, Number(t && t.lanes) || 4));
    };
    const u = dUnit() === 'ft' ? 'ft' : 'm';
    rsBoxes.push(
      DbSheet.listBoxes(dlg, 'laneDistances', {
        count: lanesNow,
        label: (i: number) => `Lane ${i + 1}`,
        color: (i: number) => (typeof Garage !== 'undefined' && Garage.LANES && Garage.LANES[i]) || '#888',
        unit: u
      })
    );
  }
  drawGallery();
  refreshShown();
  if (sheet) sheetStart = sheetNow(); // (2.4.0 review)
  // the statistics of a slotcar (1.30.0): what the form says about the service interval, the button that starts the count again, and the mileage
  let serviceReset: false | string = false; // (false, or the time of the reset)
  const syncService = () => {
    const el = byId('svc-note');
    if (!el) return;
    const st = CarStats.status(
      { serviceInterval: (byId('f-serviceInterval') || {}).value },
      serviceReset ? 0 : item ? CarStats.sinceOf(item) : 0
    );
    el.textContent = CarStats.note(st) + (serviceReset ? ' The count starts again at 0 when you save.' : '');
    el.classList.toggle('due', st.due);
  };
  syncService();
  if (e === 'slotcars' && byId('f-_mileage')) {
    // the statistics that are worked out from the database (1.30.0 the mileage, 1.33.0 the others)
    const target = byId('f-_byTrack'),
      current = () => byId('f-_byTrack') === target;
    const fill = (d: ReturnType<typeof CarStats.details>) => {
      if (!current()) return;
      const t = carStatTexts(d);
      CAR_STATS.forEach(f => {
        byId('f-' + f.key).value = (t as Record<string, string>)[f.key];
      });
      target.innerHTML = carTracksHtml(d);
      if (serviceReset) byId('f-_mileageSince').value = Stats.fmtDist(0, dUnit());
    }; // (after Reset the distance since the service starts again at 0)
    if (!item) fill(CarStats.details({}, [], [], []));
    else {
      CAR_STATS.forEach(f => {
        byId('f-' + f.key).value = 'Calculating…';
      });
      loadCarStats(item)
        .then(fill)
        .catch(() => {
          if (!current()) return;
          CAR_STATS.forEach(f => {
            byId('f-' + f.key).value = '–';
          });
          target.textContent = '–';
        });
    }
  }
  if (groups)
    dlg.querySelectorAll('.fgroup').forEach((el: HTMLDetailsElement) => {
      el.ontoggle = () => {
        const g = el.dataset.fg!;
        if (el.open) {
          const fresh = !opened.has(g);
          opened.add(g);
          if (sections && fresh) {
            railCurrent = g;
            sayDraw();
          }
        } else opened.delete(g);
      };
    }); // remembered for the next time the form opens (1.71.0: the rail points at the section that was opened last)
  attachFrames(
    dlg,
    k => frames[k],
    (k, f) => {
      frames[k] = f;
    }
  );
  const onClick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'cancel') dlg.close();
    const d = b.dataset || {};
    if (d.rail !== undefined && sections) {
      // a row of the rail: open that section and go to it (1.71.0)
      const el = dlg.querySelector(`[data-fg="${d.rail}"]`);
      if (!el) return;
      el.open = true;
      opened.add(d.rail);
      railCurrent = d.rail;
      sayDraw();
      const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
      const head = el.querySelector && el.querySelector('summary');
      if (head && typeof head.focus === 'function') head.focus({ preventScroll: true });
      return;
    }
    // (2.4.0, Setup Sheet) a track card, and the quick picks of the length (laps, minutes)
    if (d.trackpick !== undefined) {
      setValues({ track: d.trackpick });
      return;
    }
    if (d.quick !== undefined && d.quickKey) {
      setValues({ [d.quickKey]: d.quick });
      return;
    }
    if (d.pick) {
      setValues({ [d.pick]: d.on !== undefined ? (getValue(d.pick) === d.on ? d.off : d.on) : d.val });
      return;
    } // (a button of a segmented choice or of cards, or a switch: 1.70.0)
    if (d.kind !== undefined || d.format !== undefined) {
      // the picker of a race setup: another kind or format
      const now = SetupWords.parts(formValues());
      if (now.kind === 'race') raceMemory = { format: now.format };
      setValues(SetupWords.pick(formValues(), d.kind !== undefined ? { kind: d.kind } : { format: d.format }, raceMemory));
      return;
    }
    if (d.pbadd !== undefined || d.pbdrop !== undefined) {
      // the points of a list in boxes: one place more, or one less
      const id = d.pbadd !== undefined ? d.pbadd : d.pbdrop,
        list = places[id],
        word = byId('pb-' + id)?.dataset.pbword || undefined, // (2.7.1: 'round', the rounds of a Qualy Shootout)
        max = FormUI.maxOf({ boxWord: word });
      if (!list) return;
      places[id] = d.pbadd !== undefined ? (list.length >= max ? list : FormUI.addPlace(list, word)) : FormUI.dropPlace(list);
      byId('pb-' + id).innerHTML = FormUI.boxRows(id, places[id], word);
      byId('f-' + id).value = FormUI.joinList(places[id]);
      byId('pb-add-' + id).disabled = places[id].length >= max;
      byId('pb-drop-' + id).disabled = places[id].length <= 1;
      refreshShown();
      return;
    }
    if (d.svcreset) {
      // the car was serviced: the count starts again at 0 (kept when the form is saved), and the day is today
      serviceReset ||= new Date().toISOString();
      byId('f-lapsSinceService').value = 0;
      byId('f-serviceDate').value = plainDate(serviceReset);
      byId('f-servicesDone').value = CarStats.servicesOf(item) + 1;
      byId('f-_mileageSince').value = Stats.fmtDist(0, dUnit());
      syncService();
      return;
    }
    if (d.fgall !== undefined && groups) {
      // open or close every group
      opened.clear();
      if (d.fgall === '1') groups.forEach(g => opened.add(g.id));
      dlg.querySelectorAll('.fgroup').forEach((el: HTMLDetailsElement) => {
        el.open = d.fgall === '1';
      });
      return;
    }
    if (memF && (d.memadd || d.memup !== undefined || d.memdown !== undefined || d.memdel !== undefined)) {
      // the drivers of a team: add, move, remove
      if (d.memadd) {
        const pick = byId('mem-pick').value;
        if (pick && !members.includes(pick)) members.push(pick);
      } else if (d.memdel !== undefined) members.splice(Number(d.memdel), 1);
      else {
        const i = Number(d.memup !== undefined ? d.memup : d.memdown),
          j = d.memup !== undefined ? i - 1 : i + 1;
        if (j >= 0 && j < members.length && i >= 0 && i < members.length) [members[i], members[j]] = [members[j], members[i]];
      }
      byId('mem-box').innerHTML = memRows(members, state.refs[memF.ref] || []);
      if (sheet) sayDraw(); // (2.4.0: the Team Sheet counts the drivers in its header and rail)
      return;
    }
    if (d.ptadd) {
      types.push({ name: '', points: 0, effect: 'none', amount: 0 });
      byId('pt-box').innerHTML = ptRows(types);
      return;
    }
    if (d.ptdel !== undefined) {
      types.splice(Number(d.ptdel), 1);
      byId('pt-box').innerHTML = ptRows(types);
      return;
    }
    if (d.pradd) {
      if (!Array.isArray(prules)) prules = [];
      prules.push({
        from: prules.length ? Math.max(...prules.map((r: SF.FormDraftRow) => Number(r.from) || 0)) + 1 : 1,
        time: 0,
        laps: 0,
        pit: 0
      });
      byId('pr-box').innerHTML = prRows(prules);
      return;
    }
    if (d.prdel !== undefined && Array.isArray(prules)) {
      prules.splice(Number(d.prdel), 1);
      byId('pr-box').innerHTML = prRows(prules);
      return;
    }
    if (d.calcopen) {
      byId('calc').hidden = !byId('calc').hidden;
      return;
    }
    if (d.calcadd) {
      pieces.push({ count: '', mm: pieces.length ? pieces[pieces.length - 1].mm : 200 });
      byId('calc-rows').innerHTML = calcRows(pieces);
      byId('calc-total').textContent = Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit());
      return;
    }
    if (d.calcdel !== undefined) {
      pieces.splice(Number(d.calcdel), 1);
      if (!pieces.length) pieces.push({ count: '', mm: 200 });
      byId('calc-rows').innerHTML = calcRows(pieces);
      byId('calc-total').textContent = Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit());
      return;
    }
    if (d.calcuse) {
      const t = Speed.lengthFromPieces(pieces);
      if (t > 0) {
        const el = byId('f-length');
        el.value = Speed.lengthTyped(t, dUnit());
        if (dUnit() === 'ft' && el.dataset) {
          el.dataset.du = 'ft';
          el.dataset.shown = String(el.value);
          el.dataset.keep = String(t);
        }
      }
      return;
    }
    if (d.galview !== undefined) {
      galSel = galSel === Number(d.galview) ? null : Number(d.galview);
      drawGallery();
      return;
    }
    if (d.galdel !== undefined) {
      gal.splice(Number(d.galdel), 1);
      galSel = null;
      drawGallery();
      return;
    }
    if (d.galmain !== undefined) {
      // this picture becomes the main one; the old main picture goes into the gallery
      const i = Number(d.galmain),
        old = imgs[mainKey];
      imgs[mainKey] = gal[i];
      frames[mainKey] = Widgets.frameOf(null);
      if (old) gal[i] = old;
      else gal.splice(i, 1);
      galSel = null;
      const im = byId('f-' + mainKey + '-img');
      im.src = imgs[mainKey];
      im.hidden = false;
      redrawFrame(mainKey);
      drawGallery();
      return;
    }
    if (b.dataset.clear) {
      imgs[b.dataset.clear] = '';
      frames[b.dataset.clear] = Widgets.frameOf(null);
      byId('f-' + b.dataset.clear + '-img').hidden = true;
      byId('f-' + b.dataset.clear).value = '';
      redrawFrame(b.dataset.clear);
    }
  };
  let classSaving = false;
  dlg.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const button = ev.target.closest('[data-class-create]');
    if (button?.dataset?.classCreate) {
      if (classSaving) return;
      const key = button.dataset.classCreate,
        input = byId('f-' + key + '-new'),
        label = input.value.trim();
      if (!label) {
        byId('err').textContent = 'Enter a Race Class name, such as GT3 or Prototype.';
        input.focus();
        return;
      }
      classSaving = true;
      button.disabled = true;
      try {
        const list = await api.list('raceclasses');
        let cls = list.find(
          c =>
            String(c.name || '')
              .trim()
              .toLocaleLowerCase() === label.toLocaleLowerCase()
        ); // (2.4.0 review: a class without a name)
        if (!cls) {
          cls = await api.add('raceclasses', { name: label, color: '#63b9db', icon: 'car' });
          list.push(cls);
        }
        state.refs.raceclasses = list;
        const select = byId('f-' + key);
        select.innerHTML =
          '<option value="">No class selected</option>' + list.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
        select.value = cls.id;
        input.value = '';
        onInput({ target: select });
        byId('err').textContent = '';
      } catch (x) {
        byId('err').textContent = 'Could not create the Race Class: ' + (x as Error).message;
      } finally {
        classSaving = false;
        button.disabled = false;
      }
      return;
    }
    onClick(ev);
    if (sections && e !== 'racesetups') sayDraw();
  }; // (1.73.0: a system's words follow a row that is added or taken away; the table is changed first)
  const onInput = (ev: { target: SF.DataInput }) => {
    const t = ev.target;
    if (e === 'racesetups') sayDraw(); // (the sentence follows every key that is typed)
    if (t && t.dataset && t.dataset.pbf !== undefined) {
      // a box of a list of numbers: the list is kept as text, as it always was ("10, 8, 6")
      const id = t.dataset.pbf,
        list = places[id];
      if (list) {
        list[Number(t.dataset.pb)] = t.value;
        byId('f-' + id).value = FormUI.joinList(list);
        sayDraw();
      }
      return;
    }
    if (t && t.id === 'f-serviceInterval') {
      syncService();
      return;
    }
    if (t && t.dataset && t.dataset.pt !== undefined) {
      const ty = types[Number(t.dataset.pt)];
      if (ty) ty[t.dataset.ptk] = t.value;
      return;
    }
    if (t && t.dataset && t.dataset.pr !== undefined) {
      const rule = Array.isArray(prules) && prules[Number(t.dataset.pr)];
      if (rule) rule[t.dataset.prk] = t.value;
      return;
    }
    const c = t && t.classList && t.dataset && t.dataset.i !== undefined;
    if (!c) return;
    const p = pieces[Number(t.dataset.i)];
    if (!p) return;
    if (t.className.includes('calc-count')) p.count = t.value;
    else if (t.className.includes('calc-mm')) p.mm = dUnit() === 'ft' && t.value !== '' ? Speed.smallKept(t.value, 'ft') : t.value;
    byId('calc-total').textContent = Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit());
  };
  dlg.oninput = (ev: { target: SF.DataInput }) => {
    onInput(ev);
    if (sections && e !== 'racesetups') sayDraw();
  }; // (and a system's words follow every key that is typed, also in a table: the row is changed first)
  dlg.onchange = async (ev: { target: SF.DataInput }) => {
    const t = ev.target;
    refreshShown();
    if (t.dataset && t.dataset.gallery && t.files) {
      // more pictures for the gallery
      const room = GALLERY_MAX - gal.length;
      try {
        for (const file of [...t.files].slice(0, Math.max(0, room))) gal.push(await resizeImage(file, 1024));
        byId('err').textContent = t.files.length > room ? `Only ${GALLERY_MAX} extra pictures fit; the rest were skipped.` : '';
      } catch (x) {
        byId('err').textContent = (x as Error).message;
      }
      t.value = '';
      drawGallery();
      return;
    }
    if (t.type === 'file' && t.files![0]) {
      const key = t.id.slice(2);
      try {
        imgs[key] = await resizeImage(t.files![0], 512);
        frames[key] = Widgets.frameOf(null); // a new picture starts centred
        const im = byId(t.id + '-img');
        im.src = imgs[key];
        im.hidden = false;
        redrawFrame(key);
        byId('err').textContent = '';
      } catch (x) {
        byId('err').textContent = (x as Error).message;
      }
    }
    if (t.tagName === 'SELECT' && byId(t.id + '-flag')) byId(t.id + '-flag').innerHTML = flagHtml(t.value);
  };
  // (2.4.0 review) a copy keeps what is not a field of the form (the design of a track, for example); the form's own values go over it
  const presetExtra = () =>
    Object.fromEntries(
      Object.entries((!item && preset) || {}).filter(
        ([k]) => !['id', 'custom', 'lengthPieces'].includes(k) && !k.startsWith('_') && !fields.some(f => f.key === k)
      )
    );
  let saving = false;
  let makeLogo: ReturnType<typeof CarMakers.mount> | null = null; // (2026-12: the logo of the car make, below)
  // the car is saved, its make's logo not: say so (saving the car again could add it twice), the logo can be chosen again
  const logoFailed = (x: Error) =>
    void Dialog.alert(
      'The car is saved, but the logo of its make could not be saved: ' +
        (x && x.message ? x.message : x) +
        ' Open the car and upload it again.'
    );
  byId('frm').onsubmit = async (ev: SubmitEvent) => {
    ev.preventDefault();
    if (saving || classSaving) return;
    const built: any = {}, // any: the record being built from the form, a value per field key
      custom = { ...customStart };
    for (const f of fields) {
      if (f.automatic) {
        if (!item) built[f.key] = f.type === 'datetime' ? '' : 0;
        continue;
      }
      if (f.transient || f.type === 'carstat' || f.type === 'cartracks') continue; // (worked out or drawn for the form, not kept)
      if (f.type === 'gallery') {
        built[f.key] = [...gal];
        continue;
      }
      if (f.type === 'members') {
        built[f.key] = members.filter((id: string) => (state.refs[f.ref] || []).some(x => x.id === id));
        continue;
      }
      if (f.type === 'penaltytypes') {
        built[f.key] = types
          .filter((t: SF.FormDraftRow) => String(t.name || '').trim())
          .map((t: SF.FormDraftRow) =>
            t.effect === undefined
              ? {
                  name: String(t.name).trim(),
                  kind: t.kind === 'drivethrough' ? 'drivethrough' : 'stopgo',
                  seconds: Number(t.seconds) || 0,
                  cost: Number(t.cost) || 0,
                  extra: Number(t.extra) || 0,
                  unserved: Number(t.unserved) || 0
                }
              : {
                  name: String(t.name).trim(),
                  points: Math.max(0, Math.floor(Number(t.points) || 0)),
                  effect: ['time', 'laps', 'pit'].includes(t.effect as string) ? t.effect : 'none',
                  amount: Math.max(0, Number(t.amount) || 0)
                }
          );
        continue;
      }
      if (f.type === 'penaltyrules') {
        if (Array.isArray(prules))
          built[f.key] = prules
            .map(r => ({
              from: Math.max(1, Math.floor(Number(r.from) || 1)),
              time: Math.max(0, Number(r.time) || 0),
              laps: Math.max(0, Math.floor(Number(r.laps) || 0)),
              pit: Math.max(0, Number(r.pit) || 0)
            }))
            .sort((a, b) => a.from - b.from);
        continue;
      }
      const el = byId('f-' + f.id);
      let v;
      if (f.type === 'image') {
        v = imgs[f.id];
        if (!f.custom) built[f.key + 'Frame'] = v ? frames[f.id] : null;
      } else if (f.type === 'number' || f.type === 'tracklength')
        v = el.value === '' ? '' : el.dataset && el.dataset.du === 'ft' ? keptValue(f, el) : Number(el.value);
      else {
        v = el.dataset && el.dataset.du === 'ft' ? keptValue(f, el) : el.value.trim();
        if (f.uppercase) v = v.toUpperCase();
      }
      if (f.type === 'padlist' && v !== '' && isShown(f, getValue)) {
        // (the values of an Adjust pad: tidied up - smallest first, no doubles, at most six - or the field is empty, which means the App Settings values)
        const own = AdjustPad.ownOf({ [AdjustPad.byId(f.pad)!.key]: v }, f.pad);
        if (!own) {
          byId('err').textContent =
            'Please enter numbers above zero, separated by commas, for example 1, 3, 10. Leave the field empty to use the values from App Settings.';
          return;
        }
        v = AdjustPad.listText(own);
      }
      if (f.type === 'numberlist' && isShown(f, getValue)) {
        v = ListNum.tidy(v); // (a decimal comma is made a dot: 15,4 is 15.4 metres)
        if (!(f.optional && v === '') && !/^\s*\d+(\.\d+)?(\s*,\s*\d+(\.\d+)?)*\s*$/.test(v)) {
          // (an optional list may stay empty)
          byId('err').textContent = 'Please enter numbers separated by commas, for example 10, 8, 6.';
          return;
        }
      }
      if (f.type === 'tracklength') {
        // keep the pieces only while they still add up to the length
        const used = pieces
          .filter((p: { count: unknown; mm: unknown }) => Number(p.count) > 0 && Number(p.mm) > 0)
          .map((p: { count: unknown; mm: unknown }) => ({ count: Number(p.count), mm: Number(p.mm) }));
        built.lengthPieces = used.length && Speed.lengthFromPieces(used) === v ? used : [];
      }
      if (f.custom) custom[f.id] = v;
      else built[f.key] = v;
    }
    if (e === 'slotcars') {
      // the service interval is a whole number of laps (empty = none); Reset starts the count again today
      // Laps Driven (1.51.0) can be typed: a whole number from 0. It is only sent when it was changed (a race that is saved while the form is open keeps its laps), and an empty box leaves it as it is (a new car starts at 0).
      const typedLaps = built.lapsDriven;
      if (typedLaps !== '' && typedLaps !== undefined && !(Number.isInteger(typedLaps) && typedLaps >= 0)) {
        byId('err').textContent = 'Please enter Laps Driven as a whole number, 0 or more.';
        return;
      }
      if (item && (typedLaps === '' || typedLaps === undefined || typedLaps === CarStats.lapsDriven(item))) delete built.lapsDriven;
      else if (typedLaps === '' || typedLaps === undefined) built.lapsDriven = 0;
      if (built.serviceInterval !== '' && built.serviceInterval !== undefined)
        built.serviceInterval = Math.max(1, Math.floor(Number(built.serviceInterval)) || 1);
      if (serviceReset) {
        built.lapsSinceService = 0;
        built.serviceDate = serviceReset;
        built.servicesDone = CarStats.servicesOf(item) + 1;
      }
    }
    if (e === 'tracks' && built.laneModifier === 'measured') {
      // one length for every lane
      const list = String(built.laneLengths || '')
          .split(',')
          .map((x: string) => x.trim())
          .filter((x: string, i, a) => x !== '' || i < a.length - 1),
        n = Number(built.lanes);
      if (list.length !== n || list.some((x: string) => !(Number(x) > 0))) {
        byId('err').textContent =
          `Please enter the length of every lane: ${n} numbers above 0, separated by commas (you entered ${list.filter((x: string) => Number(x) > 0).length}).`;
        return;
      }
    }
    if (!s.title.some((k: string) => String(built[k] ?? '').length)) {
      byId('err').textContent =
        'Please fill in ' + s.title.map((k: string) => s.fields.find((f: SF.DbField) => f.key === k).label).join(' or ') + '.';
      return;
    }
    saving = true; // (a second click while the first is being written would add the row twice)
    try {
      await (item
        ? api.update(e as SF.Entity, item.id, { ...built, custom })
        : api.add(e as SF.Entity, { ...presetExtra(), ...built, custom }));
      if (e === 'slotcars' && makeLogo) await makeLogo.save(String(built.manufacturer ?? '')).catch((x: Error) => logoFailed(x)); // (2026-12: the logo of the car make)
      if (e === 'slotcars' && item && serviceReset && typeof GarageLooks !== 'undefined')
        await GarageLooks.log(item.id, { laps: CarStats.sinceOf(item) }).catch(() => {}); // (2.4.0: a line in the service log of the car)
      if (e === 'drivers' && item && typeof homeAvatarCache !== 'undefined') homeAvatarCache.delete(item.id); // (2.4.0 review: Home reads the avatar again)
      dlg.close();
    } catch (x) {
      byId('err').textContent = 'It could not be saved: ' + (x && (x as Error).message ? (x as Error).message : x);
    } finally {
      // (the form stays open: nothing is lost)
      saving = false;
    }
  };
  if (!dlg.open) dlg.showModal(); // (it is already open when Edit was pressed in the view card)
  // (2026-12) the logo of the car make, after the Model: one for every car of the make (renderer/carmakers.ts)
  const modelBox = e === 'slotcars' && typeof CarMakers !== 'undefined' ? dlg.querySelector('.field[data-key="model"]') : null;
  if (modelBox) {
    const box = document.createElement('div');
    box.className = 'field full cm-box';
    box.dataset.cmBox = '';
    modelBox.after(box);
    const makeInput = () => byId('f-manufacturer') as HTMLInputElement | null;
    makeLogo = CarMakers.mount(
      box,
      () => (makeInput() ? makeInput()!.value : ''),
      (make: string) => CarMakers.countOf(make),
      () => {}
    );
    makeInput()?.addEventListener('input', () => makeLogo && makeLogo.draw());
  }
  if (groups) {
    const first = byId('f-' + fields[0].id);
    if (first && first.focus) first.focus();
  } // the first field, as before, not the Open all button above the groups
}

// The groups an extra field can be put in: the groups of the form, then More (the default, and where a field goes whose group is not known)
const groupChoices = (e: string, current?: string) => {
  const known = (state.schema[e].groups || []).some((g: SF.DbFormGroup) => g.id === current);
  return [...(state.schema[e].groups || []).map((g: SF.DbFormGroup) => [g.id, g.title]), ['', 'More']]
    .map(([id, title]) => `<option value="${esc(id)}"${id === (known ? current : '') ? ' selected' : ''}>${esc(title)}</option>`)
    .join('');
};

async function openExtra(e: string) {
  const s = state.schema[e];
  const list = await api.customFields(e);
  state.custom[e] = list;
  const grouped = (s.groups || []).length > 0;
  dlg.innerHTML =
    `<div${setupToneClass(e) ? ` class="${setupToneClass(e).trim()}"` : ''}><h3>Extra fields for ${esc(s.plural.toLowerCase())}</h3>
    <p class="muted">Extra fields are for your own information. They don't affect lap times or records.</p>` +
    (list.length
      ? `<ul class="xf">${list.map((f: SF.DbFormField) => `<li><span>${esc(f.label)} <span class="muted">(${(XTYPES as Record<string, string>)[f.type]})</span></span>${grouped ? `<select data-grp="${esc(f.id)}" aria-label="Group of ${esc(f.label)}" title="Where this field appears in the form">${groupChoices(e, f.group)}</select>` : ''}${f.shared ? '<span class="muted">Shared field</span>' : `<button class="btn danger" data-rm="${esc(f.id)}">Delete</button>`}</li>`).join('')}</ul>`
      : '<p class="muted">No extra fields yet.</p>') +
    `<div class="field"><label for="xl">New field name</label><input id="xl" type="text"></div>
     <div class="field"><label for="xt">Type</label><select id="xt">${Object.entries(XTYPES)
       .map(([k, v]) => `<option value="${k}">${v}</option>`)
       .join('')}</select></div>
     <div class="field" id="xow" hidden><label for="xo">Options (separate with commas)</label><input id="xo" type="text"></div>
     ${grouped ? `<div class="field"><label for="xg">Group in the form</label><select id="xg">${groupChoices(e, '')}</select><span class="muted hint">Where the field appears. You can change it later in the list above.</span></div>` : ''}
     <p class="error" id="err" role="alert"></p>
     <div class="row"><button class="btn primary" id="xadd">Add field</button><button class="btn" id="xclose">Close</button></div></div>`;
  dlg.onchange = async (ev: SF.DomEventOn<HTMLInputElement | HTMLSelectElement>) => {
    const t = ev.target;
    if (t.id === 'xt') byId('xow').hidden = t.value !== 'list';
    if (t.dataset && t.dataset.grp) {
      const f = list.find((x: SF.DbFormField) => x.id === t.dataset.grp);
      if (!f) return;
      const before = f.group || '';
      try {
        const saved = await api.setCustomFieldGroup(e, f.id, t.value);
        f.group = saved && typeof saved.group === 'string' ? saved.group : t.value;
      } catch (x) {
        t.value = before;
        byId('err').textContent = 'The group could not be changed: ' + (x as Error).message;
      }
    }
  };
  dlg.onclick = async (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'xclose') return dlg.close();
    if (
      b.dataset.rm &&
      (await Dialog.confirm('Delete this extra field? Its values are removed from every item.', { ok: 'Delete the field', danger: true }))
    ) {
      await api.removeCustomField(e, b.dataset.rm);
      if (b.isConnected === false) return; // (the window was closed or changed while the question was open)
      return openExtra(e);
    }
    if (b.id === 'xadd') {
      const label = byId('xl').value.trim(),
        type = byId('xt').value;
      const options = byId('xo')
        .value.split(',')
        .map((x: string) => x.trim())
        .filter(Boolean);
      if (!label) return void (byId('err').textContent = 'Please enter a name for the field.');
      if (type === 'list' && !options.length) return void (byId('err').textContent = 'Please enter at least one option.');
      await api.addCustomField(e, { label, type, options: type === 'list' ? options : [], group: grouped ? byId('xg').value : '' });
      openExtra(e);
    }
  };
  if (!dlg.open) dlg.showModal();
}
