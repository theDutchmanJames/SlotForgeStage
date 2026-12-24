// The setup guide (SlotForge Stage, after docs/previews/setup-guide.html): from an empty app to one timed pair on your own strip in eight steps:
// Welcome, Your strip, Racers, Cars, Timing hardware, Beams & tree, Commentary, Test pass. The steps are a Christmas tree on its side: two small bulbs, five
// ambers, the green; when the test pass is timed every light turns green. Every step can be skipped, and so can the whole guide.
// It shows on Home while no race setup exists and the guide was neither finished nor skipped; App Settings › Updates and help starts it again.
// Progress is kept in the setting setupGuide ({ step, trackId, driverIds, carIds, audio, setupId }), so opening another page, or closing the app, comes back to
// the same step. 'done' / 'skipped': it is over. Pure part (tested without a screen): shouldShow, progressOf, setupRecord, assignmentRows, namesOf, gantry.
const SetupWizardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  type Rec = Record<string, any>; // any: stored records and typed-in figures
  type Lane = Drag.Lane;
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  const STEPS = [
    ['welcome', 'Welcome'],
    ['strip', 'Your strip'],
    ['racers', 'Racers'],
    ['cars', 'Cars'],
    ['hardware', 'Timing hardware'],
    ['beams', 'Beams & tree'],
    ['audio', 'Commentary'],
    ['pass', 'Test pass']
  ];
  const VERSION = 2; // (the places of the steps: a guide of another version keeps its place)
  // the commentary presets (as in the Commentary Booth), with a sentence that shows how much each one says
  const PRESETS = [
    ['Essential', 'The call to the lanes, a red light and the winner. Quiet for practice nights.', 'Left lane wins!'],
    [
      'Club',
      'Reaction times, ETs, holeshots, breakouts and records.',
      'Left lane wins, one point oh eight seven four, at thirty-eight point five!'
    ],
    [
      'Broadcast',
      'Everything, like TV: the pair, the ladder, the margins and the story of the night.',
      'A holeshot win on the left! Slower on the clock, quicker on the light, and that is the round.'
    ]
  ];
  const NOHW = ['treeonly', 'manual', 'judge'];

  // settings; counts: { setups } -> show the guide on Home?
  function shouldShow(settings: SF.Settings | null | undefined, counts: { setups?: number } = {}) {
    const g = settings && settings.setupGuide;
    if (g === 'done' || g === 'skipped') return false;
    if (g && typeof g === 'object') return true;
    return !((counts.setups as number) > 0); // (none counted: undefined > 0 is false)
  }
  interface Progress {
    step: number;
    trackId: string;
    driverIds: string[];
    carIds: string[];
    setupId: string;
    audio?: { preset: string; voice: string; setId: string; own: string; none: boolean };
  }
  const progressOf = (settings: SF.Settings | null | undefined): Progress => {
    const g = settings && settings.setupGuide;
    if (!(g && typeof g === 'object')) return { step: 0, trackId: '', driverIds: [], carIds: [], setupId: '' };
    const text = (v: unknown) => (typeof v === 'string' ? v : ''),
      a = g.audio && typeof g.audio === 'object' ? g.audio : null;
    return {
      step: Math.max(0, Math.min(STEPS.length - 1, Math.floor(Number(g.step)) || 0)),
      trackId: text(g.trackId),
      driverIds: Array.isArray(g.driverIds) ? g.driverIds.filter(x => typeof x === 'string' && x) : [],
      carIds: Array.isArray(g.carIds) ? g.carIds.map(text) : [],
      setupId: text(g.setupId),
      ...(a
        ? {
            audio: {
              preset: PRESETS.some(x => x[0] === a.preset) ? a.preset : 'Club',
              voice: text(a.voice),
              setId: text(a.setId),
              own: text(a.own),
              none: !!a.none
            }
          }
        : {})
    };
  };
  // the race setup of the test pass: every setting at the value a new race setup starts with, a Test & Tune session on the strip
  function setupRecord(schema: any, trackId: string): Rec {
    // any: the field lists of schema.ts (state.schema is untyped)
    const fields = (schema && schema.racesetups && schema.racesetups.fields) || [],
      r: Rec = {};
    fields.forEach((f: any) => {
      // any: a field of schema.ts
      if (f && f.key && !f.custom && f.default !== undefined) r[f.key] = Array.isArray(f.default) ? f.default.slice() : f.default;
    });
    return Object.assign(r, { name: 'Test pass', sessionType: 'testTune', track: trackId });
  }
  // the racers of the test pass, each with the car kept at the same place
  function assignmentRows(n: number, driverIds: string[], carIds: string[]) {
    return Array.from({ length: Math.max(0, n) }, (_, i) => ({
      driverId: driverIds[i] || '',
      carId: driverIds[i] ? carIds[i] || '' : ''
    })).filter(r => r.driverId);
  }
  // names typed in a list of boxes: trimmed, no empty ones, no name twice
  const namesOf = (values: string[]) => {
    const seen = new Set();
    return values
      .map((v: string | null | undefined) => String(v || '').trim())
      .filter((v: string) => v && !seen.has(v.toLocaleLowerCase()) && seen.add(v.toLocaleLowerCase()));
  };
  // the steps as a tree on its side; timed: the test pass is in, every light is green
  const gantry = (step: number, timed = false) =>
    `<div class="wz-steps drw-steps${timed ? ' go' : ''}" aria-label="Steps">${STEPS.map(
      ([, t], i) =>
        `<span class="wz-step ${i < 2 ? 'w' : i < 7 ? 'a' : 'g'}${i === step ? ' wz-now' : ''}${i < step || timed ? ' wz-done' : ''}"${i === step ? ' aria-current="step"' : ''}><i aria-hidden="true"></i><span>${esc(t)}</span></span>`
    ).join('')}</div>`;

  // ---- drawing (uses the app: api, state, render, setTimingHw, Devices, StripWizard, BeamCheck, DragUI) ----
  let check: { close: () => void; done: () => boolean } | null = null, // the Beam Check while it listens
    drawNo = 0,
    draft: Rec | null = null, // the strip that is typed in
    names: string[] = ['', ''], // the boxes of the racers
    trees = 'pro',
    note = '';
  const stopSensors = () => {
    if (check) check.close();
    check = null;
  };
  async function save(patch: Partial<SF.Settings>) {
    state.settings = await api.setSettings(patch);
  }
  const keep = (p: object, more: object = {}) => save({ setupGuide: { ...p, ...more, v: VERSION } });
  async function finish(how: 'done' | 'skipped') {
    stopSensors();
    draft = null;
    names = ['', ''];
    await save({ setupGuide: how });
  }
  const guideSet = (p: Progress) => p.audio || { preset: 'Club', voice: '', setId: '', own: '', none: false };

  async function draw(view: HTMLElement, o: SF.SetupGuideLists = {}) {
    const no = ++drawNo;
    stopSensors();
    const G = DragUI,
      D = DragData,
      S = DragStrip,
      U = DragUnits;
    G.css();
    const p = progressOf(state.settings),
      step = STEPS[p.step][0],
      strips = (o.tracks || []) as unknown as Rec[],
      racers = o.drivers || [],
      cars = o.cars || [],
      rec = strips.find(t => t.id === p.trackId) || null,
      strip = D.stripOf(rec),
      lanes = D.laneIds(rec),
      hw = Devices.chosen(state.settings),
      dev = Devices.get(hw)!,
      mine = p.driverIds.map((id, k) => ({ id, k, d: racers.find(x => x.id === id) })).filter(x => x.d) as {
        id: string;
        k: number;
        d: SF.Driver;
      }[]; // (k: its place in the guide's list, where its car is kept)
    const ico = (n: string, size = 18) => G.icon(n, size);
    // the slip of the test pass, once it was run
    let slipHtml = '',
      timed = false,
      printable = '';
    if (step === 'pass' && p.setupId) {
      const d = await G.read(true);
      const from = new Set((d.sessions as unknown as Rec[]).filter(x => x.setupId === p.setupId).map(x => x.id)),
        run = DragStats.runs(d.passes.filter(x => from.has(x.sessionId))).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
      if (run) {
        printable = G.slip(run, d);
        slipHtml = printable;
        timed = true;
      }
      if (no !== drawNo) return;
    }
    const nav = (next: string, x: { back?: string; extra?: string; off?: boolean } = {}) =>
      `<div class="wz-nav drw-nav">${p.step > 0 ? x.back || '<button type="button" class="btn" data-wz="back">← Back</button>' : ''}<span class="wz-msg" id="wz-msg" role="status">${esc(note)}</span>${x.extra || ''}<button type="button" class="btn wz-skip" data-wz="skip">Skip the guide</button><button type="button" class="btn primary" data-wz="next"${x.off ? ' disabled' : ''}>${next}${/^(Start|Run)/.test(next) ? '' : ' →'}</button></div>`;
    const head = (right: string) =>
      `<div class="wz-top"><div class="drw-eye"><span>Setup guide · step ${p.step + 1} of ${STEPS.length}</span><span>${right}</span></div>${gantry(p.step, timed)}</div>`;
    let right = STEPS[p.step][1],
      body = '';
    if (step === 'welcome') {
      right = 'About 10 minutes';
      const plan: [string, string, string][] = [
        ['parallel', 'Your strip', 'Scale and distance; the beam places follow'],
        ['users', 'Racers', 'Who is racing'],
        ['car', 'Cars', 'What they race, with a class and a dial-in'],
        ['timing', 'Timing hardware', 'A board, a virtual strip, or none'],
        ['check', 'Beams & tree', 'Roll a car through every beam'],
        ['say', 'Commentary', 'How much the voice says'],
        ['flag', 'Test pass', 'One pair and your first time slip']
      ];
      body = `<div class="drw-two"><div><h2>Let’s run your first pass</h2><p class="wz-lead">A few short steps from an empty app to one timed pair on your own strip. No hardware yet? Choose the <b>virtual strip</b> on the way: simulated cars stage and run by themselves.</p><p class="wz-lead">Every step can be skipped, and so can the whole guide. App Settings › Updates and help starts it again.</p></div><ol class="drw-plan">${plan.map(([i, t, s]) => `<li><i>${ico(typeof Icons !== 'undefined' && Icons.has && !Icons.has(i) ? 'check' : i)}</i><span><b>${esc(t)}</b><small>${esc(s)}</small></span></li>`).join('')}</ol></div>${nav('Start')}`;
    } else if (step === 'strip') {
      if (!draft) draft = StripWizard.valuesOf(rec);
      const v = draft,
        live = D.stripOf(StripWizard.recordOf(v as any)), // any: the values of the strip window
        room = S.room(live),
        ftOf = (scale: number, ft: number) => U.scaleFtToMm(ft, scale);
      const tile = (k: string, val: string, on: boolean, a: string, b: string, c: string) =>
        `<button type="button" class="drw-tile" data-wz-${k}="${val}" aria-pressed="${on}"><b>${a}</b><small>${b}</small><em>${c}</em></button>`;
      const SC: [string, string, string, number][] = [
        ['1:24', '1/24', 'The classic drag scale', 24],
        ['1:32', '1/32', 'Scalextric, Carrera, Slot.it', 32],
        ['HO', 'HO · 1/64', 'Auto World, Viper', 64],
        ['1:43', '1/43', 'Small home strips', 43]
      ];
      const DI: [string, string, string, number][] = [
        ['1320', '1/4 mile', '1320 scale ft', 1320],
        ['1000', '1000 ft', 'Top Fuel, Funny Car', 1000],
        ['660', '1/8 mile', '660 scale ft · most club strips', 660]
      ];
      const cols = [live.scale, ...[24, 32, 64].filter(x => x !== live.scale)].slice(0, 3),
        beams = S.recommended(
          live.scale,
          live.timedFt,
          S.beamsOf(live, 'L').map(b => b.role)
        );
      body = `<h2>Your strip</h2><p class="wz-lead">Tell the app what you race on. <b>Choose the scale and the distance</b>; the beam positions, the staging area and the shutdown follow from them. You can move any beam later in Database › Strips.</p>
        ${strips.length ? `<label class="drw-f"><span>Strip</span><select data-wz-pick><option value="">A new strip</option>${strips.map(t => `<option value="${esc(t.id)}"${t.id === (v.id || p.trackId) ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
        <div class="drw-row"><label class="drw-f"><span>Name</span><input data-wz-in="name" maxlength="60" placeholder="Clubhouse Strip" value="${esc(v.name)}"></label><div class="drw-f"><span>Units</span>${G.seg(
          'units',
          [
            ['ft', 'Feet and inches'],
            ['m', 'Metres']
          ],
          state.settings.distanceUnit === 'ft' ? 'ft' : 'm',
          'Units'
        )}</div></div>
        <div class="drw-sub">Scale</div><div class="drw-tiles" style="--n:5">${SC.map(([id, t, s, n]) => tile('scale', id, v.scale === id, t, s, `1/8 mile = ${G.len(ftOf(n, 660))}`)).join('')}<div class="drw-tile" data-wz-scale="other" aria-pressed="${v.scale === 'other'}"><b>Custom</b><small>Type the scale</small><em>1 / <input data-wz-in="otherScale" inputmode="decimal" value="${esc(v.otherScale)}" aria-label="Scale, 1 to"></em></div></div>
        <div class="drw-sub">Timed distance</div><div class="drw-tiles" style="--n:4">${DI.map(([id, t, s, n]) => tile('dist', id, v.timedFt === id, t, s, `${G.len(ftOf(live.scale, n))} · ${G.alt(ftOf(live.scale, n))}`)).join('')}<div class="drw-tile" data-wz-dist="custom" aria-pressed="${v.timedFt === 'custom'}"><b>Custom</b><small>Type the scale feet</small><em><input data-wz-in="customFt" inputmode="decimal" value="${esc(v.customFt)}" aria-label="Timed distance in scale feet"> scale ft</em></div></div>
        <div class="drw-sub">Your strip, drawn to scale</div><div class="drw-fig">${G.stripSvg(live, { labels: true })}<div class="drw-room"><div class="tot"><small>Straight you need</small><b>${G.len(room.totalMm)}</b><span>${G.alt(room.totalMm)}, staging to the end</span></div><div><small>Staging area</small><span class="drw-step"><button type="button" data-wz-more="staging|-0.5" aria-label="Less">−</button><b>${esc(v.staging)}</b><button type="button" data-wz-more="staging|0.5" aria-label="More">+</button></span><span>car lengths · ${G.len(room.stagingMm)}</span></div><div><small>Shutdown</small><span class="drw-step"><button type="button" data-wz-more="shutdown|-250" aria-label="Less">−</button><b>${G.len(room.shutdownMm)}</b><button type="button" data-wz-more="shutdown|250" aria-label="More">+</button></span><span>${Math.round((room.shutdownMm / room.timedMm) * 100)} % of the timed part</span></div><div><small>Lanes</small>${G.seg(
          'lanes',
          [
            ['2', '2'],
            ['1', '1']
          ],
          v.lanes,
          'Lanes'
        )}<span>${v.lanes === '1' ? 'One lane: single passes' : 'Left (lane 1) · Right (lane 2)'}</span></div></div></div>
        <div class="drw-sub">Where the beams go · ${G.distName(live.timedFt)}, by scale</div><table class="drw-beams"><thead><tr><th>Beam</th>${cols.map((c, i) => `<th${i ? '' : ' class="me"'}>${G.scaleName(c)}${i ? '' : ' · yours'}</th>`).join('')}</tr></thead><tbody>${beams
          .map(
            b =>
              `<tr><td>${G.ROLE_NAME[b.role]}</td>${cols
                .map((c, i) => {
                  const x = S.recommended(c, live.timedFt, [b.role])[0];
                  return `<td class="n${i ? '' : ' me'}">${G.len(x.posMm)}<small>${G.alt(x.posMm)}</small></td>`;
                })
                .join('')}</tr>`
          )
          .join(
            ''
          )}</tbody></table><p class="wz-lead small">Fewer beams? Only stage and finish are needed. Each beam you leave out drops its figure from the time slip.</p>${nav('Next: Racers')}`;
    } else if (step === 'racers') {
      body = `<h2>Racers</h2><p class="wz-lead">Who is racing? One name per box. <b>Nothing per lane is fixed</b>: racers swap lanes from pair to pair. A portrait, a callsign and a number can follow in Database › Racers.</p>
        ${mine.length ? `<div class="drw-chips">${mine.map(x => `<span>${esc(x.d.name)}<button type="button" data-wz-drop="${esc(x.id)}" aria-label="Take ${esc(x.d.name)} out of the guide">✕</button></span>`).join('')}</div>` : ''}
        <datalist id="wz-known">${racers
          .filter(r => !p.driverIds.includes(r.id))
          .map(r => `<option value="${esc(r.name)}">`)
          .join('')}</datalist>
        <div class="drw-names">${names
          .map((n, i) => {
            const at = mine.length + i;
            return `<label>${at < 2 ? G.tile(at ? 'R' : 'L', true) : '<i class="drp-tile big drw-more">' + (at + 1) + '</i>'}<input data-wzname maxlength="40" list="wz-known" placeholder="Racer ${at + 1}" aria-label="Racer ${at + 1}" value="${esc(n)}"></label>`;
          })
          .join(
            ''
          )}</div><button type="button" class="btn" data-wz="more">${ico('add', 14)} Add another racer</button>${nav('Next: Cars')}`;
    } else if (step === 'cars') {
      const classes = (await api.list('raceclasses').catch(() => [])) as unknown as Rec[];
      if (no !== drawNo) return;
      body = `<h2>Cars</h2><p class="wz-lead">Give every racer a car: the time slips, the records and the statistics are kept per car. A name is enough. The class and the dial-in are optional; pictures, motor, tyres and the rest follow in Database › Cars.</p>
        <datalist id="wz-cars">${cars.map(c => `<option value="${esc(G.carName(c))}">`).join('')}</datalist>
        ${
          mine.length
            ? `<div class="drw-cars${classes.length ? '' : ' two'}"><div class="h"><span>Racer</span><span>Car</span>${classes.length ? '<span>Class</span>' : ''}<span>Dial-in (s)</span></div>${mine
                .map(({ d, k }) => {
                  const c = cars.find(x => x.id === p.carIds[k]) as Rec | undefined;
                  return `<div data-wz-row="${k}"><b>${esc(d.name)}</b><input data-wzcar maxlength="60" list="wz-cars" placeholder="’69 Camaro" value="${esc(c ? G.carName(c as unknown as SF.Slotcar) : '')}" aria-label="Car of ${esc(d.name)}">${classes.length ? `<select data-wzclass aria-label="Class of the car of ${esc(d.name)}"><option value="">No class</option>${classes.map(x => `<option value="${esc(x.id)}"${c && c.raceClass === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}<input data-wzdial inputmode="decimal" class="num" placeholder="1.08" value="${c && c.dialIn ? esc(c.dialIn) : ''}" aria-label="Dial-in of the car of ${esc(d.name)}, seconds"></div>`;
                })
                .join('')}</div>`
            : '<p class="wz-lead">There are no racers in the guide yet. Go back to add them, or go on.</p>'
        }${nav('Next: Timing hardware')}`;
    } else if (step === 'hardware') {
      const kind = NOHW.includes(hw) ? 'nohw' : hw,
        on = Devices.ready(hw);
      const T: [string, string, string, string][] = [
        [
          'stage',
          'bolt',
          'SlotForge Stage board',
          'Our sketch on an Arduino Mega, Nano, Uno or an ESP32. Beams, tree, win lights, lane power.'
        ],
        ['dragpro', 'lights', 'TrackMate DragPro', 'The wired drag units 2000, 3000 and 500, with their own tree, beams and win lights.'],
        ['trackmate', 'gauge', 'TrackMate', 'Its lane sensors as the finish beams. ET only: the app runs the tree.'],
        ['virtual', 'parallel', 'Virtual strip', 'Simulated cars with their own RT and ET. To try the app or a demo.'],
        ['nohw', 'clock', 'No hardware', 'Tree only on screen, times typed in, or a finish judge.']
      ];
      const pic = `<span class="drw-pic">${ico(T.find(t => t[0] === kind)?.[1] || 'timing', 44)}</span>`,
        pill = `<span class="drp-badge ${on ? 'green' : 'amber'}">${on ? (dev.connect || kind === 'trackmate' ? 'Connected' : 'Ready') : 'Not connected yet'}</span>`;
      const boards = StageLink.BOARDS,
        b = TimingDesk.boardNow();
      const words: Record<string, [string, string]> = {
        stage: [
          on ? 'Connected' : 'Plug it in, then connect',
          `<div class="drw-boards">${boards.map(x => `<button type="button" data-wz-board="${x}" aria-pressed="${x === b}"${on && x !== b ? ' disabled' : ''}><b>${esc(StageLink.BOARD_NAMES[x].replace('Arduino ', ''))}</b><small>up to ${StageLink.beamsOf(x).length} beams per lane</small></button>`).join('')}</div>${on ? '' : `<div class="row"><button type="button" class="btn" data-wz="connect">Connect…</button><span class="wz-lead small">or <button type="button" class="wz-link" data-wz-hw="virtual">use the virtual strip for now</button></span></div>`}`
        ],
        trackmate: [
          on ? 'Connected' : 'Connect it on its own page',
          `<p class="wz-lead small">TrackMate’s lap interface gives an ET from the green, without a reaction time. Do you have a DragPro unit? Choose that one above.</p>${on ? '' : '<div class="row"><button type="button" class="btn" data-wz="page">Open its page</button></div>'}`
        ],
        virtual: [
          'Two simulated cars are ready',
          '<p class="wz-lead small">They stage and run by themselves on a simulated SlotForge Stage board. The next step is not needed and is skipped.</p>'
        ],
        nohw: [
          dev.name,
          `<div class="drw-boards three">${NOHW.map(id => `<button type="button" data-wz-hw="${id}" aria-pressed="${id === hw}"><b>${esc(Devices.get(id)!.name)}</b><small>${esc(Devices.get(id)!.sub)}</small></button>`).join('')}</div><p class="wz-lead small">${esc(dev.note)}</p>`
        ],
        dragpro: [
          on ? 'Connected' : 'Connect it on its own page',
          `<p class="wz-lead small">Say there which unit you have. It runs its own tree and gives the reaction time, the splits and the ET.</p>${on ? '' : '<div class="row"><button type="button" class="btn" data-wz="page">Open its page</button></div>'}`
        ],
        plugin: [
          on ? 'Connected' : 'Connect it on its own page',
          on ? '' : '<div class="row"><button type="button" class="btn" data-wz="page">Open its page</button></div>'
        ]
      };
      const w = words[kind] || words.nohw;
      body = `<h2>What times your passes?</h2><p class="wz-lead">With a board the timing happens on the board, to the <b>microsecond</b>; the app only shows it. Pick what you have. You can change it any time in App Settings › Timing Hardware.</p>
        <div class="drw-hw" role="radiogroup" aria-label="Timing hardware">${T.map(([id, i, t, s]) => `<button type="button" role="radio" aria-checked="${id === kind}" data-wz-hw="${id === 'nohw' ? (kind === 'nohw' ? hw : 'treeonly') : id}"><i>${ico(i, 20)}</i><span><b>${t}</b><small>${s}</small></span></button>`).join('')}</div>
        <div class="drw-card${on ? ' on' : ''}">${pic}<div><div class="drp-eye">${esc(dev.name)}</div><h3>${esc(w[0])}</h3>${pill}${w[1]}</div></div>
        ${kind === 'stage' && !on ? `<div class="drw-how"><div><i>1</i><span><b>Put the sketch on the board</b><small>One sketch for every board. Open it in the Arduino IDE and upload it once.</small><button type="button" class="btn sm" data-wz="sketch">${ico('down', 13)} Download the sketch</button></span></div><div><i>2</i><span><b>Wire the beams and the tree</b><small>Every beam, bulb and relay with its pin, per lane, and how a relay switches the lane power. Wired differently? Change the pin there.</small><button type="button" class="btn sm" data-wz="page">${ico('pin', 13)} Open the pin map</button></span></div><div><i>3</i><span><b>Plug in USB, then Connect</b><small>The board says which one it is. A new board then gets its pins on its page: Put these pins on the board.</small></span></div></div>` : ''}${nav(hw === 'virtual' ? 'Next: Commentary' : kind === 'nohw' ? 'Next: Your tree' : 'Next: Beams & tree')}`;
    } else if (step === 'beams') {
      if (dev.caps.beams) body = `<div id="wz-sensors" class="drw-check"></div>${nav('Next: Commentary')}`;
      else {
        right = 'Your tree';
        const keys: Record<string, string> = {
          treeonly:
            'Keys <b>1</b> and <b>2</b>, or a foot switch on them, launch the left and the right car. The time from the green is the reaction time; there is no ET.',
          manual:
            'Run the tree, then type the time slip of both lanes: reaction time, ET and speed. The app judges them as if the beams had seen them.',
          judge:
            'A judge at the finish presses <b>1</b> when the left car crosses and <b>2</b> for the right car. The ET runs from the green, so it holds the reaction time.'
        };
        body = `<h2>Your tree</h2><p class="wz-lead">Without beams the Christmas tree is on the screen, or on a second screen where the racers see it. The kind of tree and its times are in the rule profile of a race.</p><div class="drw-tree"><div data-wz-tree>${G.treeSvg({}, 250)}</div><div>${G.seg(
          'tree',
          [
            ['pro', 'Pro tree · .400'],
            ['full', 'Full tree · .500']
          ],
          trees,
          'Tree'
        )}<div class="row"><button type="button" class="btn" data-wz="tree">Run the tree</button></div><p class="wz-lead small">${keys[hw] || esc(dev.note)}</p></div></div>${nav('Next: Commentary')}`;
      }
    } else if (step === 'audio') {
      const A = guideSet(p),
        own = (await api.list('audiosets').catch(() => [])).filter(x => !(A.setId && x.id === A.setId)),
        voices = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : [];
      if (no !== drawNo) return;
      body = `<h2>Commentary</h2><p class="wz-lead">How much the voice says during a race. You can change everything later in Customization › Audio sets.</p>
        <div class="drw-sets${A.none ? ' dim' : ''}" role="radiogroup" aria-label="Commentary">${PRESETS.map(([n, t, say]) => `<div class="${!A.none && !A.own && A.preset === n ? 'on' : ''}"><button type="button" role="radio" aria-checked="${!A.none && !A.own && A.preset === n}" data-wz-preset="${n}"><b>${n}</b><small>${esc(t)}</small><q>${esc(say)}</q></button><button type="button" class="btn sm" data-wz-hear="${n}">▶ Hear it</button></div>`).join('')}</div>
        <div class="drw-row">${own.length ? `<label class="drw-f"><span>Or one of your audio sets</span><select id="wz-ownset"><option value="">–</option>${own.map(x => `<option value="${esc(x.id)}"${A.own === x.id ? ' selected' : ''}>${esc(x.name || 'Audio set')}</option>`).join('')}</select></label>` : ''}<label class="drw-f"><span>Voice</span><select id="wz-voice"><option value="">The voice Windows uses</option>${voices.map(v => `<option value="${esc(v.name)}"${A.voice === v.name ? ' selected' : ''}>${esc(v.name)}${v.lang ? ' · ' + esc(v.lang) : ''}</option>`).join('')}</select></label></div>
        <label class="drw-none"><input type="checkbox" id="wz-nocomm"${A.none ? ' checked' : ''}> No commentary for now</label>${nav('Next: Test pass')}`;
    } else {
      const rows = mine
        .slice(0, lanes.length)
        .map((x, i) => ({ l: lanes[i], who: x.d.name, car: cars.find(c => c.id === p.carIds[x.k]) || null }));
      const missing = !rec
        ? 'There is no strip yet: go back to step 2.'
        : !rows.length
          ? 'There are no racers yet: go back to step 3.'
          : rows.some(r => !r.car)
            ? 'Every racer in the pair needs a car: go back to step 4.'
            : !Devices.ready(hw)
              ? `${dev.name} is not connected: go back to step 5.`
              : '';
      if (timed) {
        right = 'Timed';
        body = `<h2>Your first timed pass</h2><p class="wz-lead"><b>This is your first time slip</b>; from now on every pass is kept in the logbook of the car.</p><div class="drw-slip">${slipHtml}</div>${nav('Finish: go to Home', { back: `<button type="button" class="btn" data-wz="run"${missing ? ' disabled' : ''}>Run another pass</button>`, extra: `<button type="button" class="btn" data-wz="slip">${ico('down', 14)} Save the slip</button>` }).replace(/<button type="button" class="btn wz-skip".*?<\/button>/, '')}`;
      } else
        body = `<h2>One pass on your strip</h2><p class="wz-lead">A <b>Test &amp; Tune</b> pass: the race screen opens, you call the pair, the cars stage, the tree runs. End the session after the pass, and your first time slip is here.</p>
        <div class="drw-pair">${lanes
          .map(l => {
            const r = rows.find(x => x.l === l);
            return `<div class="${l}">${G.tile(l, true)}<span><b>${esc(r ? r.who : 'No racer')}</b><small>${esc(r && r.car ? G.carName(r.car) : r ? 'No car yet' : '')}</small></span></div>`;
          })
          .join('')}</div>
        <div class="drw-facts"><span>Strip<b>${esc(rec ? rec.name : '–')}</b></span><span>Distance<b>${G.distName(strip.timedFt)} · ${G.scaleName(strip.scale)}</b></span><span>Timing<b>${esc(dev.name)}</b></span><span>Commentary<b>${esc(guideSet(p).none ? 'None' : guideSet(p).own ? 'Your set' : p.audio ? guideSet(p).preset : 'None')}</b></span></div>
        ${missing ? `<div class="drp-note warn">${ico('alert')}<span>${esc(missing)}</span></div>` : ''}<p class="wz-lead small">The guide makes a race setup <b>Test pass</b>. Race Setup holds everything else: qualifying, ladders, bracket racing, rule profiles and series.</p>${nav('Run the test pass', { off: !!missing, extra: '<button type="button" class="btn wz-skip" data-wz="without">Finish without a pass</button>' })}`;
    }
    if (no !== drawNo || view.isConnected === false) return;
    view.innerHTML = `<section class="card wz-card drw">${head(right)}${body}</section>`;
    note = '';
    if (step === 'beams' && dev.caps.beams) check = BeamCheck.mount(document.getElementById('wz-sensors')!, { strip: rec, compact: true });
    bind(view, o, p, { rec, lanes, cars, racers, printable });
    const first = view.querySelector<HTMLInputElement>('input:not([disabled]):not([type=checkbox])');
    if (first && (step === 'racers' || step === 'cars') && !document.activeElement?.closest('.wz-card')) first.focus();
  }

  function bind(
    view: HTMLElement,
    o: SF.SetupGuideLists,
    p: Progress,
    x: { rec: Rec | null; lanes: Lane[]; cars: SF.Slotcar[]; racers: SF.Driver[]; printable: string }
  ) {
    const S: SF.AppState = state,
      step = STEPS[p.step][0],
      G = DragUI,
      again = () => draw(view, o);
    const msg = (t: string) => {
      note = '';
      const m = document.getElementById('wz-msg');
      if (m) m.textContent = t;
    };
    const go = async (n: number, more: object = {}) => {
      await keep(p, { ...more, step: n });
      await render();
    };
    const keepAudio = async (patch: object) => {
      await keep(p, { audio: { ...guideSet(p), ...patch } });
      return render();
    };
    const boxes = () => [...view.querySelectorAll<HTMLInputElement>('[data-wzname]')].map(i => i.value);
    const toPage = (sub: string) => {
      stopSensors();
      S.guideBack = { step: p.step + 1, title: STEPS[p.step][1] }; // (the pill that brings you back)
      S.tab = 'settings';
      S.settingsSub = 'hardware';
      S.hwSub = sub;
      return render();
    };
    async function choose(id: string) {
      try {
        if ((await setTimingHw(id)) === false) return;
        if (id === 'virtual') DragSources.virtualStart();
      } catch (e) {
        return msg(String((e as Error).message || e).replace(/^.*Error: /, '')); // (a race that is still open keeps its timing hardware)
      }
      return render();
    }
    // the racers and the cars typed in are kept when the step is left, also with Back
    async function keepRacers() {
      const ids = p.driverIds.slice();
      for (const name of namesOf(boxes())) {
        const same = x.racers.find(d => String(d.name || '').toLocaleLowerCase() === name.toLocaleLowerCase()); // (a racer who is already in the database is not made twice)
        const id = same ? same.id : (await api.add('drivers', { name })).id;
        if (!ids.includes(id)) ids.push(id);
      }
      names = ids.length ? [''] : ['', ''];
      return { driverIds: ids };
    }
    async function keepCars() {
      const carIds = p.carIds.slice(),
        taken = x.cars.slice();
      for (const row of view.querySelectorAll<HTMLElement>('[data-wz-row]')) {
        const k = Number(row.dataset.wzRow),
          name = row.querySelector<HTMLInputElement>('[data-wzcar]')!.value.trim(),
          dial = G.numOf(row.querySelector<HTMLInputElement>('[data-wzdial]')!.value),
          cls = row.querySelector<HTMLSelectElement>('[data-wzclass]')?.value;
        while (carIds.length < k) carIds.push('');
        if (!name) {
          carIds[k] = '';
          continue;
        }
        const more = {
          ...(dial !== null && dial > 0 ? { dialIn: dial } : {}),
          ...(cls !== undefined ? { raceClass: cls } : {})
        } as Partial<SF.Slotcar>;
        const same = taken.find(c => G.carName(c).toLocaleLowerCase() === name.toLocaleLowerCase());
        if (same) {
          carIds[k] = same.id;
          if (Object.keys(more).length) await api.update('slotcars', same.id, more);
        } else {
          const made = (await api.add('slotcars', { model: name, ...more } as Partial<SF.Slotcar>)) as SF.Slotcar;
          carIds[k] = made.id;
          taken.push(made);
        }
      }
      return { carIds };
    }
    async function runPass() {
      if (!x.rec || EventPages.liveNow()) return msg(x.rec ? 'A race is open already: finish it first.' : 'There is no strip yet.');
      const audio = p.audio && !p.audio.none ? p.audio.own || p.audio.setId : '';
      const list = (await api.list('racesetups')) as unknown as Rec[];
      const setup =
        list.find(s => s.id === p.setupId) ||
        ((await api.add('racesetups', {
          ...setupRecord(S.schema, x.rec.id),
          ...(audio ? { audioSet: audio } : {})
        } as Partial<SF.RaceSetup>)) as unknown as Rec);
      const rows = assignmentRows(Math.max(p.driverIds.length, x.lanes.length), p.driverIds, p.carIds).filter(r => r.carId);
      await save({
        lastSetupId: setup.id,
        assignments: { ...(S.settings.assignments || {}), [setup.id]: rows },
        setupGuide: { ...p, setupId: setup.id, v: VERSION }
      } as Partial<SF.Settings>);
      if (!(await timingReady()) || EventPages.liveNow() || !(await EventPages.askKept())) return;
      state.race = {
        setup,
        track: x.rec,
        rows: rows.slice(0, x.lanes.length).map((r, i) => {
          const cls = (x.cars.find(c => c.id === r.carId) as Rec | undefined)?.raceClass;
          return { entryId: DragHome.entryId(r, i), ...r, ...(cls ? { raceClass: cls } : {}) };
        })
      } as unknown as typeof state.race;
      S.guideBack = { step: p.step + 1, title: STEPS[p.step][1] };
      S.tab = 'race';
      return render();
    }
    view.oninput = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.wzIn && draft) draft[t.dataset.wzIn] = t.value;
      if (t.dataset.wzname !== undefined) names = boxes();
    };
    view.onchange = async (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.wzPick !== undefined) {
        const rec = ((o.tracks || []) as unknown as Rec[]).find(r => r.id === t.value) || null;
        p.trackId = rec ? rec.id : '';
        draft = StripWizard.valuesOf(rec);
        await keep(p);
        return again();
      }
      if (t.dataset.wzIn && draft) {
        if (t.dataset.wzIn === 'otherScale') draft.scale = 'other';
        if (t.dataset.wzIn === 'customFt') draft.timedFt = 'custom';
        if (t.dataset.wzIn !== 'name') return again();
      }
      if (t.id === 'wz-voice') return keepAudio({ voice: t.value });
      if (t.id === 'wz-ownset') return keepAudio({ own: t.value, none: false });
      if (t.id === 'wz-nocomm') return keepAudio({ none: t.checked });
    };
    view.onclick = async (e: MouseEvent) => {
      const target = e.target as Element,
        b = target.closest<HTMLElement>('button,[data-wz-scale],[data-wz-dist]');
      if (!b || (b as HTMLButtonElement).disabled || b.closest('#wz-sensors')) return;
      const k = b.dataset,
        what = k.wz;
      // the strip
      if (draft && (k.wzScale || k.wzDist)) {
        if (target.tagName === 'INPUT') return;
        if (k.wzScale) draft.scale = k.wzScale;
        else draft.timedFt = k.wzDist;
        return again();
      }
      if (draft && k.wzMore) {
        const [key, by] = k.wzMore.split('|');
        if (key === 'staging') draft.staging = Math.max(1, Math.min(10, (Number(draft.staging) || 2) + Number(by)));
        else {
          const now = DragStrip.room(DragData.stripOf(StripWizard.recordOf(draft as any))).shutdownMm; // any: the values of the strip window
          draft.shutdownM = Math.max(0.25, (Math.round((now + Number(by)) / 250) * 250) / 1000);
        }
        return again();
      }
      if (k.seg === 'lanes' && draft) {
        draft.lanes = k.val;
        return again();
      }
      if (k.seg === 'units') {
        await save({ distanceUnit: k.val as 'm' | 'ft' });
        return again();
      }
      if (k.seg === 'tree') {
        trees = k.val!;
        return again();
      }
      if (k.wzDrop) {
        const i = p.driverIds.indexOf(k.wzDrop);
        await keep(p, { driverIds: p.driverIds.filter((_, n) => n !== i), carIds: p.carIds.filter((_, n) => n !== i) });
        names = boxes();
        return render();
      }
      if (k.wzHw) return choose(k.wzHw);
      if (k.wzBoard) {
        const K = StageLink,
          now = (state.settings.stageBoard || {}) as { type?: string; layout?: unknown },
          type = K.boardOf(now.type),
          b = K.boardOf(k.wzBoard);
        if (b === type && (now.type || now.layout)) return;
        // (pins that were changed go with another board: the page of the board asks the same)
        const beams = DragStrip.beamsOf(DragData.stripOf(x.rec), 'L').map(y => y.role);
        if (
          now.layout &&
          JSON.stringify(K.cleanLayout(now.layout, type)) !== JSON.stringify(K.cleanLayout(K.layout(type, { beams }), type)) &&
          !(await Dialog.confirm(
            `Change to the ${K.BOARD_NAMES[b]}? The pins you set for the ${K.BOARD_NAMES[type]} are replaced by the recommended wiring.`,
            { title: 'Another board', ok: 'Change it' }
          ))
        )
          return;
        await save({ stageBoard: { type: k.wzBoard } });
        return again();
      }
      if (k.wzPreset) return keepAudio({ preset: k.wzPreset, own: '', none: false });
      if (k.wzHear) {
        try {
          const set = {
            ...Sound.profile(Sound.defaultSet(), k.wzHear),
            voice: (document.getElementById('wz-voice') as HTMLSelectElement | null)?.value || guideSet(p).voice
          };
          Sound.stop();
          Sound.say(
            { ...set, calls: { prerace: { on: true, lines: [{ text: PRESETS.find(q => q[0] === k.wzHear)![2], mode: 'text' }] } } },
            'prerace',
            {}
          );
        } catch (err) {
          msg('The voice could not speak: ' + ((err as Error).message || err));
        }
        return;
      }
      if (!what) return;
      if (what === 'more') {
        names = [...boxes(), ''];
        await again();
        const all = view.querySelectorAll<HTMLInputElement>('[data-wzname]');
        return all[all.length - 1]?.focus();
      }
      if (what === 'page') return toPage(NOHW.includes(Devices.chosen(S.settings)) ? 'nohw' : Devices.chosen(S.settings));
      if (what === 'sketch') return TimingDesk.download();
      if (what === 'slip') return G.printSlip(x.printable, 'My first time slip');
      if (what === 'tree') {
        const box = view.querySelector('[data-wz-tree]')!,
          show = (lit: string[], ms: number) =>
            setTimeout(() => box.isConnected && (box.innerHTML = G.treeSvg({ L: lit, R: lit }, 250)), ms),
          staged = ['pre', 'stage'];
        show(staged, 0);
        if (trees === 'pro') show([...staged, 'a1', 'a2', 'a3'], 1000);
        else ['a1', 'a2', 'a3'].forEach((a, i) => show([...staged, a], 1000 + i * 500));
        show(['green'], trees === 'pro' ? 1400 : 2500);
        return show([], 4500);
      }
      if (what === 'skip' || what === 'without') {
        if (
          what === 'skip' &&
          !(await Dialog.confirm(
            'Skip the setup guide? It does not come back by itself; App Settings › Updates and help can start it again.\n\nWhat was already added (strip, racers, cars) stays.',
            { title: 'Skip the guide', ok: 'Skip the guide', cancel: 'Keep going' }
          ))
        )
          return;
        await finish(what === 'skip' ? 'skipped' : 'done');
        return render();
      }
      (b as HTMLButtonElement).disabled = true;
      try {
        if (what === 'connect') {
          const d = Devices.get(Devices.chosen(S.settings))!;
          let on = false;
          try {
            on = await d.connect!(true);
          } catch (err) {
            note = 'It did not connect: ' + ((err as Error).message || err) + ' Close other programs that use the port.';
            return await again();
          }
          if (on) return await go(5);
          note = 'No board was chosen.';
          return await again();
        }
        if (what === 'back') {
          const more = step === 'racers' ? await keepRacers() : step === 'cars' ? await keepCars() : {};
          return await go(step === 'audio' && Devices.chosen(S.settings) === 'virtual' ? 4 : p.step - 1, more);
        }
        if (what === 'run') return await runPass();
        if (what !== 'next') return;
        if (step === 'welcome') return await go(1);
        if (step === 'strip') {
          const v = draft!;
          if (v.scale === 'other' && !((G.numOf(v.otherScale) || 0) > 1)) return msg('Type the scale: 1 / …');
          if (v.timedFt === 'custom' && !((G.numOf(v.customFt) || 0) >= 60)) return msg('Type the timed distance: 60 scale ft or more.');
          if (!String(v.name || '').trim()) v.name = 'My strip';
          const made = StripWizard.recordOf(v as any) as Partial<SF.Track>; // any: the values of the strip window
          if (p.trackId && x.rec) delete made.picture; // (no picture is asked here, and the lists come without it: the strip keeps its own)
          const row = p.trackId && x.rec ? await api.update('tracks', p.trackId, made) : await api.add('tracks', made);
          draft = null;
          return await go(2, { trackId: p.trackId && x.rec ? p.trackId : (row as { id: string }).id });
        }
        if (step === 'racers') return await go(3, await keepRacers());
        if (step === 'cars') return await go(4, await keepCars());
        if (step === 'hardware') return await go(Devices.chosen(S.settings) === 'virtual' ? 6 : 5);
        if (step === 'beams') {
          if (
            check &&
            ['stage', 'virtual'].includes(Devices.chosen(S.settings)) && // (the others light no beam here: the box says where to look)
            !check.done() &&
            !(await Dialog.confirm(
              'Not every beam of both lanes has seen a car yet. Go on anyway?\n\nDatabase › Beam Check has this test too.',
              { title: 'Beams to go', ok: 'Go on', cancel: 'Test again' }
            ))
          )
            return;
          return await go(6);
        }
        if (step === 'audio') {
          // the commentary of the test pass: a set of your own, a new set made from the preset (once), or none
          const A = { ...guideSet(p), voice: (document.getElementById('wz-voice') as HTMLSelectElement | null)?.value ?? '' };
          if (!A.none && !A.own) {
            const made = A.setId && (await api.list('audiosets')).find(q => q.id === A.setId),
              want = {
                ...Sound.profile(Sound.defaultSet(`Commentary · ${A.preset}`), A.preset),
                name: `Commentary · ${A.preset}`,
                voice: A.voice
              };
            if (made) await api.update('audiosets', made.id, want);
            else A.setId = (await api.add('audiosets', want)).id;
          }
          return await go(7, { audio: A });
        }
        if (x.printable) {
          await finish('done');
          return render();
        }
        return await runPass();
      } catch (err) {
        msg('Could not save: ' + ((err as Error).message || err));
      } finally {
        if (b.isConnected) (b as HTMLButtonElement).disabled = false;
      }
    };
  }

  // "Back to the guide": while the guide sent you to another page, a pill at the bottom of the window brings you back to its step
  function pill() {
    if (typeof document === 'undefined') return;
    const S = typeof state !== 'undefined' ? state : null,
      g = S && S.settings && S.settings.setupGuide,
      show = !!(S && S.guideBack && S.tab !== 'home' && S.tab !== 'race' && g && typeof g === 'object');
    let el = document.getElementById('wz-back');
    if (!show) {
      if (el) el.remove();
      if (S && S.tab === 'home') S.guideBack = null;
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'wz-back';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', 'Setup guide');
      document.body.appendChild(el);
      el.onclick = (ev: SF.DomEventOn) => {
        if (!(ev.target && ev.target.closest && ev.target.closest('[data-wzback]'))) return;
        S.guideBack = null;
        S.tab = 'home';
        render();
      };
    }
    el.innerHTML = `<b>Setup guide</b><span>step ${S.guideBack!.step} · ${esc(S.guideBack!.title)}</span><button type="button" class="btn primary sm" data-wzback>← Back to the guide</button>`; // (!: show checked it)
  }
  const guide = {
    STEPS,
    PRESETS,
    VERSION,
    shouldShow,
    progressOf,
    setupRecord,
    assignmentRows,
    namesOf,
    gantry,
    render: draw,
    stop: stopSensors,
    pill
  };
  root.SetupWizard = guide;
  if (typeof module !== 'undefined') module.exports = guide;
  return guide;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SetupWizard: typeof SetupWizardLib;
