// The strip's own window and Beam Check (SlotForge Stage, Drag/docs/previews/database.html). StripWizard: scale and distance, the beams with the place they
// should have and where they were measured in each lane, the room the strip needs, the recommended places per scale. BeamCheck: roll a car through by hand
// and every beam lights in order; a dead beam and swapped wires are named, with the fix; then the bulbs, the lane relays and the win lights.
const StripPageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const G: typeof DragUILib = node ? require!('./dragui.js') : root.DragUI,
    S: typeof DragStripLib = node ? require!('./drag/strip.js') : root.DragStrip,
    U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits,
    D: typeof DragDataLib = node ? require!('./dragdata.js') : root.DragData;
  const { esc, tile, icon } = G;
  type Lane = Drag.Lane;
  type Role = Drag.Role;
  type Values = Record<string, any>; // any: the values of the window by key
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const mm = (v: number) => `${Math.round(v).toLocaleString('en-US')} mm`.replace('-', '−');
  const ALWAYS: Role[] = ['stage', 'finish'];
  const USED: Record<string, string> = {
    prestage: 'Prestage light',
    stage: 'Stage light, reaction time, start of the ET',
    start: 'Start of the ET, when the rule profile starts it there',
    guard: 'Catches a missed start beam',
    s60: '60 ft time',
    s330: '330 ft time',
    s660: '1/8-mile time',
    s1000: '1000 ft time',
    trapIn: 'Start of the speed trap: the last 66 ft',
    finish: 'ET, speed, win light'
  };

  // ---- the window ----
  // the record as the window edits it, and back
  function valuesOf(rec: Record<string, unknown> | null | undefined): Values {
    const r = rec || {},
      strip = D.stripOf(r),
      scales = ['1:24', '1:32', '1:43', 'HO'],
      scale = String(r.scale || '1:24');
    const roles = strip.beams.L.map(b => b.role),
      right = (r.rightBeams || {}) as Record<string, unknown>;
    const v: Values = {
      name: r.name || '',
      scale: scales.includes(scale) ? scale : 'other',
      otherScale: scales.includes(scale) ? '' : String(strip.scale),
      timedFt: String(r.timedFt || '660'),
      customFt: r.customFt ?? '',
      lanes: String(D.laneIds(r).length),
      staging: Math.round((strip.stagingMm / strip.carLengthMm) * 10) / 10,
      stagingMm: r.stagingMm ?? null,
      stagingWas: Math.round((strip.stagingMm / strip.carLengthMm) * 10) / 10,
      shutdownM: r.shutdownMm ? Number(r.shutdownMm) / 1000 : '',
      roomM: r.roomMm ? Number(r.roomMm) / 1000 : '',
      carLengthMm: r.carLengthMm ?? '',
      surface: r.surface || '',
      prep: r.prep || '',
      notes: r.notes || '',
      picture: r.picture || ''
    };
    for (const role of D.ROLES) {
      v['on:' + role] = roles.includes(role);
      v['L:' + role] = r[D.POS_KEY(role)] ?? '';
      v['R:' + role] = right[role] ?? '';
    }
    return v;
  }
  function recordOf(v: Values): Record<string, unknown> {
    const n = G.numOf,
      scale = v.scale === 'other' ? '1:' + (n(v.otherScale) || 24) : v.scale,
      out: Record<string, unknown> = {
        name: String(v.name).trim(),
        scale,
        timedFt: v.timedFt,
        customFt: v.timedFt === 'custom' ? n(v.customFt) : null,
        lanes: v.lanes === '1' ? 1 : 2,
        carLengthMm: n(v.carLengthMm),
        surface: String(v.surface || '').trim(),
        prep: v.prep || '',
        notes: v.notes || '',
        picture: v.picture || '',
        roomMm: n(v.roomM) ? Math.round(n(v.roomM)! * 1000) : null
      };
    const base = D.stripOf({ scale, timedFt: v.timedFt, customFt: v.customFt, carLengthMm: v.carLengthMm }),
      rec = S.recommended(base.scale, base.timedFt, D.ROLES);
    out.beamRoles = rec.filter(b => ALWAYS.includes(b.role) || v['on:' + b.role]).map(b => b.role);
    const right: Record<string, number> = {};
    for (const role of D.ROLES) {
      if (role === 'stage') continue;
      out[D.POS_KEY(role)] = n(v['L:' + role]);
      if (n(v['R:' + role]) !== null) right[role] = n(v['R:' + role])!;
    }
    out.rightBeams = right;
    const cars = n(v.staging);
    out.stagingMm =
      cars === v.stagingWas ? v.stagingMm : cars !== null && Math.abs(cars - 2) > 0.01 ? Math.round(cars * base.carLengthMm) : null;
    out.shutdownMm = n(v.shutdownM) !== null ? Math.round(n(v.shutdownM)! * 1000) : null;
    return out;
  }
  const PLACE = 3; // mm: a beam this far off is worth a word
  // the beams of the strip against where they should be: [{ role, should, L, R, off }]
  function places(strip: Drag.Strip) {
    const rec = S.recommended(strip.scale, strip.timedFt, D.ROLES);
    return rec.map(b => {
      const L = S.posOf(strip, 'L', b.role),
        R = S.posOf(strip, 'R', b.role),
        off = Math.max(...[L, R].filter(ok).map(x => Math.abs(x - b.posMm)), 0);
      return { role: b.role, should: b.posMm, L, R, off: L === null ? null : off };
    });
  }
  // what a beam in another place does, in words: only the speed trap of one lane next to the other, and anything that cannot be right
  function warnings(strip: Drag.Strip) {
    const out: string[] = S.validate(strip)
      .filter(x => strip.beams.R.length || x.lane !== 'R')
      .map(x => x.text);
    for (const p of places(strip))
      if (p.off !== null && p.off >= PLACE && p.role !== 'prestage')
        out.push(
          `${G.ROLE_NAME[p.role]} is ${mm(p.off)} from the recommended place. The app uses the measured places, so times and speeds stay right.`
        );
    if (strip.beams.R.length) {
      const l = S.between(strip, 'L', 'stage', 'finish'),
        r = S.between(strip, 'R', 'stage', 'finish');
      if (l && r && Math.abs(l - r) >= PLACE)
        out.push(
          `The lanes are not equally long: ${mm(Math.abs(l - r))} apart from the stage beam to the finish. That is not a fair race.`
        );
    }
    return out;
  }
  function plainWords(strip: Drag.Strip, roomMm: number | null) {
    const r = S.room(strip);
    return `A <b>${G.scaleName(strip.scale)}</b> strip timed over <b>${G.distName(strip.timedFt)}</b>: ${strip.timedFt.toLocaleString('en-US')} scale ft is <b class="num">${G.feet(r.timedMm)}</b> (${G.metres(r.timedMm)}) of real track. With ${G.len(r.stagingMm)} to stage and ${G.len(r.shutdownMm)} to stop it is <b class="num">${G.feet(r.totalMm)}</b> (${G.metres(r.totalMm)}) long.${ok(roomMm) ? (roomMm >= r.totalMm ? ' It fits your room.' : ` <span class="warn">Your room is ${G.metres(r.totalMm - roomMm)} short.</span>`) : ''}`;
  }
  function beamTable(v: Values) {
    const strip = D.stripOf(recordOf(v)),
      two = strip.beams.R.length > 0;
    const rows = places(strip)
      .map(p => {
        const on = ALWAYS.includes(p.role) || v['on:' + p.role],
          input = (l: Lane) =>
            p.role === 'stage'
              ? '0 mm'
              : `<input inputmode="decimal" data-in="${l}:${p.role}" value="${esc(v[l + ':' + p.role] ?? '')}" placeholder="${l === 'R' && String(v['L:' + p.role]).trim() !== '' ? esc(v['L:' + p.role]) : p.should}" aria-label="${G.laneName(l)} lane, ${G.ROLE_NAME[p.role]}, mm from the stage beam">`;
        const scaleFt = U.mmToScaleFt(p.should, strip.scale);
        return `<tr class="${on ? '' : 'off'}"><td>${ALWAYS.includes(p.role) ? '' : `<button type="button" class="drp-switch" role="switch" aria-checked="${!!on}" data-switch="on:${p.role}" aria-label="${G.ROLE_NAME[p.role]} beam"><i></i></button>`}</td><td><b>${G.ROLE_NAME[p.role]}</b></td><td class="n">${Math.round(scaleFt * 10) / 10} ft</td><td class="n">${mm(p.should)}</td><td class="n">${on ? input('L') : '–'}</td>${two ? `<td class="n">${on ? input('R') : '–'}</td>` : ''}<td class="n ${p.off !== null && p.off >= PLACE ? 'warn' : 'good'}">${on && p.off !== null ? (p.off ? mm(p.off) : '0') : ''}</td><td>${USED[p.role]}</td></tr>`;
      })
      .join('');
    const warn = warnings(strip);
    return `<div class="drp-drawing">${G.stripSvg(strip, { labels: true })}</div><table class="drp-beams"><thead><tr><th></th><th>Beam</th><th class="n">Scale</th><th class="n">Should be</th><th class="n">Left measured</th>${two ? '<th class="n">Right measured</th>' : ''}<th class="n">Off by</th><th>Used for</th></tr></thead><tbody>${rows}</tbody></table><p class="drp-line" style="margin:8px 0">Measured in mm from the stage beam. Leave a place empty and the recommended one counts; the right lane follows the left.</p>${warn.map(t => `<div class="drp-note warn">${icon('alert', 18)}<span>${esc(t)}</span></div>`).join('')}`;
  }
  function scaleTable(strip: Drag.Strip) {
    const at = (ft: number, sc: number) => Math.round(U.scaleFtToMm(ft, sc)).toLocaleString('en-US');
    return `<table class="drp-beams"><thead><tr><th>Scale</th><th class="n">60 ft</th><th class="n">330 ft</th><th class="n">1/8 mile</th><th class="n">1000 ft</th><th class="n">1/4 mile</th><th class="n">Trap (66 ft)</th></tr></thead><tbody>${[64, 43, 32, 24].map(sc => `<tr${sc === strip.scale ? ' class="this"' : ''}><td>${G.scaleName(sc)}</td>${[60, 330, 660, 1000, 1320, 66].map(ft => `<td class="n">${at(ft, sc)}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="drp-line" style="margin-top:6px">In mm of real track from the stage beam.</p>`;
  }
  function open(rec?: Record<string, unknown> | null, done?: (id: string) => void) {
    const stripNow = (v: Values) => D.stripOf(recordOf(v)),
      room = (v: Values) => (G.numOf(v.roomM) ? G.numOf(v.roomM)! * 1000 : null);
    const e = G.editor({
      eye: 'Drag strip',
      title: rec ? String(rec.name || 'Strip') : 'New strip',
      icon: 'pin',
      tone: 'var(--drp-l)',
      wide: true,
      ok: 'Save strip',
      rail: [
        ['Scale and distance', 'sliders', v => `${G.scaleName(stripNow(v).scale)} · ${G.distName(stripNow(v).timedFt)}`],
        ['Beams', 'timing', v => `${stripNow(v).beams.L.length} a lane${warnings(stripNow(v)).length ? ' · look at them' : ''}`],
        ['Room needed', 'gauge', v => G.len(S.room(stripNow(v)).totalMm)],
        ['Picture and notes', 'layers', v => String(v.surface || 'Surface, prep, notes')]
      ],
      value: valuesOf(rec),
      lead: v => plainWords(stripNow(v), room(v)),
      fields: [
        { key: 'name', group: 'Scale and distance', label: 'Name', type: 'text', placeholder: 'Clubhouse Strip' },
        {
          key: 'scale',
          group: 'Scale and distance',
          label: 'Scale',
          hint: 'Distances and speeds are scaled with it.',
          type: 'seg',
          options: [
            ['HO', 'HO · 1/64'],
            ['1:43', '1/43'],
            ['1:32', '1/32'],
            ['1:24', '1/24'],
            ['other', 'Other']
          ]
        },
        {
          key: 'otherScale',
          group: 'Scale and distance',
          label: 'Which scale',
          hint: '25 for 1/25.',
          type: 'num',
          min: 8,
          max: 160,
          when: v => v.scale === 'other',
          placeholder: '25'
        },
        {
          key: 'timedFt',
          group: 'Scale and distance',
          label: 'Timed distance',
          hint: 'In scale feet, as on a real strip.',
          type: 'seg',
          options: [
            ['660', '1/8 mile'],
            ['1000', '1000 ft'],
            ['1320', '1/4 mile'],
            ['custom', 'Other']
          ]
        },
        {
          key: 'customFt',
          group: 'Scale and distance',
          label: 'How far',
          type: 'num',
          unit: 'scale ft',
          min: 60,
          max: 5280,
          step: 10,
          placeholder: '660',
          when: v => v.timedFt === 'custom'
        },
        {
          key: 'worked',
          group: 'Scale and distance',
          label: 'Worked out',
          hint: 'Real length from the stage beam to the finish beam.',
          type: 'html',
          html: v =>
            `<b class="num">${G.feet(S.timedMm(stripNow(v)))}</b> <span class="num drp-line">· ${G.metres(S.timedMm(stripNow(v)))}</span>`
        },
        {
          key: 'lanes',
          group: 'Scale and distance',
          label: 'Lanes',
          hint: 'One lane is a test strip: single passes only.',
          type: 'seg',
          options: [
            ['1', '1'],
            ['2', '2: left and right']
          ]
        },
        { key: 'beams', group: 'Beams', label: '', type: 'html', html: beamTable },
        {
          key: 'roomfigs',
          group: 'Room needed',
          label: '',
          type: 'html',
          html: v => {
            const r = S.room(stripNow(v)),
              f = (t: string, x: number, s: string) => G.fig(t, G.len(x), `${s} · ${G.alt(x)}`);
            return G.figs([
              f('Staging', r.stagingMm, 'before the beam'),
              f('Timed', r.timedMm, G.distName(stripNow(v).timedFt)),
              f('Shutdown', r.shutdownMm, 'to stop'),
              f('The whole strip', r.totalMm, 'in all')
            ]);
          }
        },
        {
          key: 'staging',
          group: 'Room needed',
          label: 'Staging area',
          hint: 'The room behind the stage beam.',
          type: 'num',
          unit: 'car lengths',
          min: 0,
          max: 20,
          step: 0.5,
          placeholder: '2'
        },
        {
          key: 'shutdownM',
          group: 'Room needed',
          label: 'Shutdown',
          hint: 'Room to stop after the finish. Empty: half the timed length.',
          type: 'num',
          unit: 'm',
          min: 0,
          max: 100,
          step: 0.1
        },
        {
          key: 'roomM',
          group: 'Room needed',
          label: 'Your room',
          hint: 'Optional: the app says whether the strip fits.',
          type: 'num',
          unit: 'm',
          min: 0,
          max: 200,
          step: 0.1
        },
        {
          key: 'carLengthMm',
          group: 'Room needed',
          label: 'Car length',
          hint: 'For a margin in car lengths, and the speed when there is no trap. Empty: a typical car of the scale.',
          type: 'num',
          unit: 'mm',
          min: 10,
          max: 1000
        },
        { key: 'scales', group: 'Recommended places per scale', label: '', type: 'html', html: v => scaleTable(stripNow(v)) },
        { key: 'surface', group: 'Picture and notes', label: 'Surface', type: 'text', placeholder: 'Routed MDF, flat black' },
        {
          key: 'prep',
          group: 'Picture and notes',
          label: 'Track prep',
          hint: 'What the club puts on the start area, and when.',
          type: 'area'
        },
        { key: 'picture', group: 'Picture and notes', label: 'Picture', type: 'image' },
        { key: 'notes', group: 'Picture and notes', label: 'Notes', type: 'area' }
      ],
      check: v => {
        if (!String(v.name).trim()) return 'Give the strip a name.';
        if (v.scale === 'other' && !(G.numOf(v.otherScale)! > 0)) return 'Type the scale, for example 25 for 1/25.';
        if (v.timedFt === 'custom' && !(G.numOf(v.customFt)! > 0)) return 'Type the timed distance in scale feet.';
        const typed = D.ROLES.flatMap(r => ['L:' + r, 'R:' + r]).find(k => String(v[k] ?? '').trim() !== '' && G.numOf(v[k]) === null);
        if (typed) return `The place of the ${G.ROLE_NAME[typed.slice(2)]} beam is not a number.`;
        const strip = stripNow(v),
          bad = S.validate(strip).filter(x => strip.beams.R.length || x.lane !== 'R');
        return bad.length ? bad[0].text : '';
      },
      save: async v => {
        const data = recordOf(v) as Partial<SF.Track>;
        const id = rec && rec.id ? (await api.update('tracks', String(rec.id), data), String(rec.id)) : (await api.add('tracks', data)).id;
        if (done) done(id);
        else if (typeof manager !== 'undefined' && manager && document.body.contains(manager.box)) mountManager(manager.box, manager.e);
      }
    });
    document.querySelector('dialog.drp-dlg:last-of-type')?.classList.add('drp-rail2');
    return e;
  }

  // ---- Beam Check ----
  // One lane's roll: the beams in the order the car meets them. A hit says what it was; judge() what is wrong.
  interface Roll {
    lane: Lane;
    beams: { role: Role; posMm: number; at: number | null; other: number }[];
    order: Role[];
    done: boolean;
  }
  const createRoll = (strip: Drag.Strip, lane: Lane, fitted?: string[] | null): Roll => ({
    lane,
    beams: S.beamsOf(strip, lane)
      .filter(b => !fitted || fitted.includes(b.role))
      .map(b => ({ role: b.role, posMm: b.posMm, at: null, other: 0 })),
    order: [],
    done: false
  });
  // a beam was blocked: `us` on any one clock. The first block of a beam counts; a block in the other lane is noted
  function hit(r: Roll, lane: Lane, role: string, us: number) {
    const b = r.beams.find(x => x.role === role);
    if (lane !== r.lane) {
      if (b) b.other++;
      return;
    }
    if (!b || b.at !== null) return;
    b.at = us;
    r.order.push(b.role);
    if (role === 'finish') r.done = true;
  }
  // the time from the beam before that was seen
  const gapOf = (r: Roll, i: number) => {
    const b = r.beams[i];
    for (let k = i - 1; k >= 0; k--) if (b.at !== null && r.beams[k].at !== null) return b.at - r.beams[k].at!;
    return null;
  };
  type Finding = { kind: 'swap'; a: Role; b: Role } | { kind: 'lanes'; role: Role } | { kind: 'dead'; role: Role } | { kind: 'mixed' };
  // what is wrong: two beams that lit in the other's turn, a beam that lit in the other lane, a beam that never lit although a later one did
  function judge(r: Roll): Finding[] {
    const out: Finding[] = [],
      want = r.beams.filter(b => b.at !== null).map(b => b.role),
      off = want.map((x, i) => (r.order[i] === x ? -1 : i)).filter(i => i >= 0);
    if (off.length === 2) out.push({ kind: 'swap', a: want[off[0]], b: want[off[1]] });
    else if (off.length > 2) out.push({ kind: 'mixed' });
    r.beams.forEach((b, i) => {
      if (b.at !== null) return;
      if (b.other) out.push({ kind: 'lanes', role: b.role });
      else if (r.done || r.beams.slice(i + 1).some(x => x.at !== null)) out.push({ kind: 'dead', role: b.role });
    });
    return out;
  }

  const STEPS = ['Left lane', 'Right lane', 'Tree lamps', 'Lane relays', 'Win lights'];
  // the check drawn into a box: o.strip (a strip record) and o.after (the setup guide's own line under it). It listens until the box is gone.
  function mount(box: HTMLElement, o: { strip?: Record<string, unknown> | null; compact?: boolean } = {}) {
    G.css();
    const strip = D.stripOf(o.strip),
      lanes = D.laneIds(o.strip),
      steps = STEPS.map((t, i) => ({ t, i })).filter(s => lanes.length > 1 || s.i !== 1);
    let step = 0,
      off: (() => void) | null = null,
      offs: (() => void) | null = null,
      timers: ReturnType<typeof setTimeout>[] = [],
      msg = '';
    const seenOk = new Set<number>();
    const source = () => {
      const id = Devices.chosen(state.settings),
        dev = Devices.get(id)!;
      const link = id === 'virtual' ? DragSources.virtualStart().link : id === 'stage' ? DragSources.boardLink() : null;
      return { id, dev, link, sim: id === 'virtual' ? DragSources.virtual().sim : null };
    };
    const fitted = (l: Lane) => {
      const s = source();
      return s.link && s.link.layout && s.link.layoutRead ? Object.keys(s.link.layout.inputs[l]) : null;
    };
    const rolls: Record<Lane, Roll> = { L: createRoll(strip, 'L', fitted('L')), R: createRoll(strip, 'R', fitted('R')) };
    const laneNow = (): Lane | null => (step === 0 ? 'L' : step === 1 ? 'R' : null);
    const gone = () => box.isConnected === false;
    const stop = () => {
      if (off) off();
      if (offs) offs();
      timers.forEach(clearTimeout);
      timers = [];
      off = offs = null;
    };
    function listen() {
      stop();
      const s = source();
      if (!s.link) return;
      off = s.link.on((e: any) => {
        // any: a link event (its fields depend on its type)
        if (gone()) return stop();
        const l = laneNow();
        if (e.type === 'edge' && e.edge === 'block' && l) {
          hit(rolls[l], e.lane, e.role, e.boardUs);
          draw();
        }
        if (e.type === 'layout') {
          rolls.L = createRoll(strip, 'L', fitted('L'));
          rolls.R = createRoll(strip, 'R', fitted('R'));
          draw();
        }
      });
      offs = s.link.onStatus(() => (gone() ? stop() : draw()));
      if (s.link.connected && !s.link.layoutRead) s.link.send(StageLink.C.dump());
    }
    const head = (s: ReturnType<typeof source>) => {
      const on = s.link ? s.link.connected : s.dev.connected();
      const n = lanes.reduce((k, l) => k + rolls[l].beams.length, 0);
      return `<div class="drp-evtop"><div><div class="drp-eye">Beam Check · ${esc(s.dev.name)}${o.strip ? ` · ${esc(o.strip.name)}` : ''}</div><h2 class="drp-h2">${step < 2 ? 'Roll a car through' : steps.find(x => x.i === step)!.t}</h2></div>${G.badge(on ? `Connected · ${lanes.length} ${lanes.length === 1 ? 'lane' : 'lanes'} · ${n} beams` : 'Not connected', on ? 'green' : 'amber')}</div>`;
    };
    const laneHtml = (l: Lane) => {
      const r = rolls[l],
        bad = judge(r),
        seen = r.beams.filter(b => b.at !== null).length;
      return `<section class="drp-bc ${l}${laneNow() === l ? ' now' : ''}"><header>${tile(l)}<h3>${G.laneName(l)} lane</h3>${bad.length ? G.badge(`${bad.length} to fix`, 'amber') : seen === r.beams.length ? G.badge(`All ${seen} seen`, 'green') : G.badge(`${seen} of ${r.beams.length}`)}</header>${r.beams
        .map((b, i) => {
          const dead = bad.some(x => (x.kind === 'dead' || x.kind === 'lanes') && x.role === b.role),
            gap = gapOf(r, i);
          return `<div class="drp-beamrow${b.at !== null ? ' seen' : dead ? ' dead' : ''}"><i></i><div><b>${G.ROLE_NAME[b.role]}</b><small>${mm(b.posMm)}</small></div><span class="num">${ok(gap) ? `${gap < 0 ? '−' : '+'}${(Math.abs(gap) / 1e6).toFixed(3)} s` : ''}</span><em>${b.at !== null ? '✓ seen' : dead ? '! not seen' : 'waiting'}</em></div>`;
        })
        .join('')}</section>`;
    };
    const fixes = (l: Lane) =>
      judge(rolls[l])
        .map(f => {
          const name = (r: Role) => G.ROLE_NAME[r],
            can = source().id === 'stage' && source().link.layoutRead;
          if (f.kind === 'swap')
            return `<div class="drp-note warn"><span><b>${G.laneName(l)} lane: ${name(f.b)} lit before ${name(f.a)}.</b> The two wires are probably swapped on the board.</span>${can ? `<button type="button" class="btn" data-bc-swap="${l}|${f.a}|${l}|${f.b}">Swap ${name(f.a)} and ${name(f.b)}</button>` : ''}</div>`;
          if (f.kind === 'lanes')
            return `<div class="drp-note warn"><span><b>Rolling the ${G.laneName(l).toLowerCase()} lane lit the other lane's ${name(f.role)} beam.</b> The lanes are crossed for this beam.</span>${can ? `<button type="button" class="btn" data-bc-swap="L|${f.role}|R|${f.role}">Swap the lanes of ${name(f.role)}</button>` : ''}</div>`;
          if (f.kind === 'mixed')
            return `<div class="drp-note warn"><span><b>${G.laneName(l)} lane: several beams lit out of order.</b> Roll the car once in one go, forward only. If it stays, check the wires against the pin map.</span></div>`;
          return `<div class="drp-note warn"><span><b>${G.laneName(l)} lane: ${name(f.role)} did not light.</b> Check the sensor and its wire${pinOf(l, f.role)}, then roll again.</span></div>`;
        })
        .join('');
    const pinOf = (l: Lane, role: Role) => {
      const s = source(),
        lay = s.link && s.link.layoutRead ? s.link.layout : null,
        p = lay && lay.inputs[l][role];
      return p ? ` (${G.laneText(l)} · ${role} · ${StageLink.pinLabel(p.pin)})` : '';
    };
    function lampsHtml() {
      const lit = lamps;
      const btn = (l: Lane, k: string, t: string) => `<button type="button" class="btn" data-bc-lamp="${l}|${k}">${tile(l)} ${t}</button>`;
      const B: [string, string][] = [
        ['prestage', 'Prestage'],
        ['stage', 'Stage'],
        ['amber1', 'Amber 1'],
        ['amber2', 'Amber 2'],
        ['amber3', 'Amber 3'],
        ['green', 'Green'],
        ['red', 'Red']
      ];
      return `<div class="drp-card"><div class="drp-lampbox">${G.treeSvg(lit, 260)}<div style="flex:1;min-width:300px"><p class="drp-line" style="margin-bottom:10px">Press a bulb: it burns for two seconds on your tree and here. The wrong bulb or the wrong lane? Correct its pin on the board page.</p><div class="drp-lampbtns">${B.map(([k, t]) => lanes.map(l => btn(l, k, t)).join('')).join('')}</div><div class="row" style="margin-top:10px"><button type="button" class="btn" data-bc-all>Light every bulb</button></div></div></div></div>`;
    }
    let lamps: Partial<Record<Lane, string[]>> = {};
    const outHtml = (k: 'power' | 'win') =>
      `<div class="drp-cols">${lanes.map(l => `<section class="drp-bc ${l}"><header>${tile(l)}<h3>${G.laneName(l)} lane</h3></header><div class="drp-beamrow"><i style="${lamps[l]?.includes(k) ? 'background:var(--drp-green)' : ''}"></i><div><b>${k === 'power' ? 'Lane power relay' : 'Win light'}</b><small>${k === 'power' ? 'A car on the lane may drive: hold it.' : 'At the finish line'}</small></div><button type="button" class="btn" data-bc-out="${l}|${k}">${k === 'power' ? 'Power on for 1 s' : 'Light it for 2 s'}</button></div></section>`).join('')}</div>`;
    function draw() {
      if (gone()) return stop();
      const s = source();
      if (raceKept()) {
        box.innerHTML = `<div class="drp">${head(s)}${G.none('A race is open', 'Beam Check uses the same beams. Finish or leave the race first.')}</div>`;
        return;
      }
      if (!s.dev.caps.beams) {
        box.innerHTML = `<div class="drp">${head(s)}${G.none('This timing has no beams along the strip', `${s.dev.note} Beam Check needs a SlotForge Stage board or the virtual strip.`, '<button type="button" class="btn" data-bc-hw>Open Timing Hardware</button>')}</div>`;
        return;
      }
      if (!s.link) {
        box.innerHTML = `<div class="drp">${head(s)}${G.none('Beam Check cannot listen to this timing', `Beam Check needs a SlotForge Stage board or the virtual strip. The beams of the ${esc(s.dev.name)} are on its own page under Timing Hardware: roll a car through and watch them there.`, '<button type="button" class="btn" data-bc-hw>Open Timing Hardware</button>')}</div>`;
        return;
      }
      if (!s.link.connected) {
        box.innerHTML = `<div class="drp">${head(s)}${G.none('Connect the SlotForge Stage board first', msg || 'Beam Check listens to the board. Plug it in by USB, or choose another timing device.', '<div class="row"><button type="button" class="btn primary" data-bc-connect>Connect</button><button type="button" class="btn" data-bc-hw>Open Timing Hardware</button></div>')}</div>`;
        return;
      }
      const l = laneNow();
      for (const x of lanes)
        if (rolls[x].beams.length && rolls[x].beams.every(b => b.at !== null) && !judge(rolls[x]).length) seenOk.add(x === 'L' ? 0 : 1);
      const bars = `<div class="drp-steps">${steps.map((x, n) => `<button type="button" class="${step === x.i ? 'now' : ''}${seenOk.has(x.i) ? ' ok' : ''}" data-bc-step="${x.i}"><i>${seenOk.has(x.i) ? '✓' : n + 1}</i>${x.t}</button>`).join('')}</div>`;
      const next = steps[steps.findIndex(x => x.i === step) + 1];
      box.innerHTML = `<div class="drp">${head(s)}${bars}${l ? `<p class="drp-line">Push a car by hand from behind the prestage beam past the finish, in one go. Every beam lights green in the order the car meets it, with the time since the beam before.</p><div class="drp-cols">${lanes.map(laneHtml).join('')}</div>${fixes(l)}` : step === 2 ? lampsHtml() : outHtml(step === 3 ? 'power' : 'win')}<div class="row"><span class="sp"></span>${l ? `${s.sim ? `<button type="button" class="btn" data-bc-roll>Roll a virtual car</button>` : ''}<button type="button" class="btn" data-bc-again>Start again</button>` : `<button type="button" class="btn" data-bc-ok>It works</button>`}${next ? `<button type="button" class="btn${o.compact ? '' : ' primary'}" data-bc-step="${next.i}">Next: ${next.t.toLowerCase()}</button>` : ''}</div></div>`;
    }
    const show = (l: Lane, k: string, ms: number) => {
      lamps = { ...lamps, [l]: [...(lamps[l] || []), k] };
      draw();
      timers.push(
        setTimeout(() => {
          lamps = { ...lamps, [l]: (lamps[l] || []).filter(x => x !== k) };
          draw();
        }, ms)
      );
    };
    const SVG_OF: Record<string, string> = { prestage: 'pre', amber1: 'a1', amber2: 'a2', amber3: 'a3' };
    box.onclick = async (e: MouseEvent) => {
      const b = (e.target as Element).closest('button') as HTMLElement | null;
      if (!b) return;
      const k = b.dataset,
        s = source();
      if (k.bcStep) {
        step = Number(k.bcStep);
        return draw();
      }
      if (k.bcAgain !== undefined) {
        const l = laneNow()!;
        rolls[l] = createRoll(strip, l, fitted(l));
        seenOk.delete(step);
        return draw();
      }
      if (k.bcOk !== undefined) {
        seenOk.add(step);
        const next = steps[steps.findIndex(x => x.i === step) + 1];
        if (next) step = next.i;
        return draw();
      }
      if (k.bcConnect !== undefined) {
        try {
          const on = await s.dev.connect!(true);
          msg = on ? '' : 'No board was chosen.';
        } catch (x) {
          msg = 'It did not connect: ' + ((x as Error).message || x) + ' Close other programs that use the port.';
        }
        listen();
        return draw();
      }
      if (k.bcHw !== undefined) {
        state.tab = 'settings';
        state.settingsSub = 'hardware';
        return root.render();
      }
      if (k.bcRoll !== undefined && s.sim) {
        const l = laneNow()!;
        rolls[l] = createRoll(strip, l, fitted(l));
        draw();
        // a slow push: about 2 m/s, every beam at its place on the strip
        const from = Math.min(...rolls[l].beams.map(x => x.posMm));
        for (const x of rolls[l].beams) {
          const at = 200 + (x.posMm - from) / 2;
          timers.push(
            setTimeout(() => s.sim.beam(l, x.role, true), at),
            setTimeout(() => s.sim.beam(l, x.role, false), at + 60)
          );
        }
        return;
      }
      if (k.bcLamp) {
        const [l, role] = k.bcLamp.split('|') as [Lane, string];
        s.link.send(StageLink.C.testOutput(l, role, 2000));
        return show(l, SVG_OF[role] || role, 2000);
      }
      if (k.bcAll !== undefined) {
        s.link.send(StageLink.C.testBulbs(2000));
        for (const l of lanes) for (const x of ['pre', 'stage', 'a1', 'a2', 'a3', 'green', 'red']) show(l, x, 2000);
        return;
      }
      if (k.bcOut) {
        const [l, role] = k.bcOut.split('|') as [Lane, string],
          ms = role === 'power' ? 1000 : 2000;
        if (
          role === 'power' &&
          !(await Dialog.confirm(
            `Power on for the ${G.laneName(l).toLowerCase()} lane for one second?\n\nA car on the lane can drive off. Take it out, or hold it.`,
            { ok: 'Power on', cancel: 'Cancel' }
          ))
        )
          return;
        s.link.send(StageLink.C.testOutput(l, role, ms));
        return show(l, role, ms);
      }
      if (k.bcSwap) {
        const [l1, r1, l2, r2] = k.bcSwap.split('|') as [Lane, string, Lane, string],
          lay = JSON.parse(JSON.stringify(s.link.layout));
        const a = lay.inputs[l1][r1],
          c = lay.inputs[l2][r2];
        lay.inputs[l1][r1] = { ...a, pin: c.pin, inv: c.inv };
        lay.inputs[l2][r2] = { ...c, pin: a.pin, inv: a.inv };
        StageLink.layoutCommands(lay, s.link.board(), s.link.version ? s.link.version.version : undefined).forEach(x => s.link.send(x));
        s.link.send(StageLink.C.save());
        s.link.send(StageLink.C.dump());
        // (the pins kept in the app follow, or its page would offer to put the old ones back)
        const type = s.link.board();
        state.settings = await api.setSettings({
          stageBoard: { type, layout: StageLink.cleanLayout(lay, type) }
        } as Partial<SF.Settings>);
        rolls.L = createRoll(strip, 'L', fitted('L'));
        rolls.R = createRoll(strip, 'R', fitted('R'));
        seenOk.clear();
        return draw();
      }
    };
    listen();
    draw();
    return { close: stop, done: () => lanes.every(l => seenOk.has(l === 'L' ? 0 : 1)) };
  }
  let chosen = '';
  // Database › Beam Check: for the strip chosen on top (the first one when there is only one)
  async function render(box: HTMLElement) {
    const strips = (await G.read()).strips;
    if (box.isConnected === false) return;
    if (state.focusStrip) chosen = state.focusStrip; // (the strip a page sent you here with)
    state.focusStrip = undefined;
    const rec = strips.find(s => s.id === chosen) || strips[0] || null;
    box.onchange = null;
    if (!rec) {
      box.innerHTML = `<div class="drp">${G.none('Add your strip first', 'Beam Check looks for the beams your strip has, in the order a car meets them.', '<button type="button" class="btn primary" data-bc-add>Add a strip</button>')}</div>`;
      box.onclick = e => {
        if ((e.target as Element).closest('[data-bc-add]')) open(null, () => render(box));
      };
      return;
    }
    box.onclick = null;
    box.innerHTML = `${
      strips.length > 1
        ? `<div class="drp-bar"><label>Strip ${G.select(
            'strip',
            strips.map((s): [string, string] => [s.id, String(s.name)]),
            rec.id,
            'Strip'
          )}</label></div>`
        : ''
    }<div data-bc-box style="margin-top:12px"></div>`;
    box.onchange = e => {
      const t = e.target as HTMLSelectElement;
      if (t.dataset.sel !== 'strip') return;
      chosen = t.value;
      render(box);
    };
    mount(box.querySelector('[data-bc-box]')!, { strip: rec as unknown as Record<string, unknown> });
  }

  const lib = { open, valuesOf, recordOf, places, warnings, plainWords, createRoll, hit, judge, gapOf, mount, render };
  root.StripWizard = lib;
  root.BeamCheck = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StripWizard: typeof StripPageLib;
declare var BeamCheck: typeof StripPageLib;
