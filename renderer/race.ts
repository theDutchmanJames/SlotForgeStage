// The race window of SlotForge Stage (docs/previews/race-control.html): a drag session, pair after pair. The Race Control bar (the state of the pair
// with its stripe colour, a lamp pair per lane, the clock, the key caps), the Lane Desk (a card per lane), the race column (the pair, the ladder, the
// next pairs, the conditions, the log), the runs table and the pair review (Finalize). The session (drag/session.ts) runs the rules: DragRun for
// the run, DragEvents for the pairs; the timing source (devices.ts, dragsources.ts) brings the beams and runs the tree; this page wires them, keeps
// a checkpoint after every change (Home offers it back after a crash: the pair that was on is called again) and saves the passes at the end.
// Keys (race-control.html): C call pair, Space arm tree, Enter accept, R rerun, N next pair, F foul / DQ (the pair review), Esc abort, U undo,
// 1 / 2 finish judge or launch (the sources without beams), Shift+1/2 red light, Ctrl+1/2 breakout, D then 1/2 deslot.
let raceDraw = 0;
let live: any = null; // any: the race window's live state, a bag read by app.ts (alive, phase, leave, repaintNow, linkFault) and the tests
const raceActive = () => !!live && !!live.alive && ['running', 'between', 'review'].includes(live.phase);
// The race window has its own place on the page (#racehost), so a session can keep running while another tab is shown (app.js: showRace, raceKept).
const raceHost = () => document.getElementById('racehost') || view;

// the entrants of the race from Home's rows and the records they name
function dragEntrants(
  rows: Record<string, unknown>[],
  lists: { drivers: SF.RecordBase[]; cars: SF.RecordBase[]; classes: SF.RecordBase[] }
) {
  const find = (list: SF.RecordBase[], id: unknown) => list.find(x => x.id === id) || null;
  return (rows || []).map((row, i) => {
    const d: any = find(lists.drivers, row.driverId) || {}, // any: a racer record
      c: any = find(lists.cars, row.carId) || {}; // any: a car record
    const own: any = row.ownerId ? find(lists.drivers, row.ownerId) || {} : {}; // any: the proxy owner's record
    return {
      id: String(row.entryId || [row.driverId || 'd', row.carId || 'c', i].join(':')),
      name: String(d.name || [d.firstName, d.lastName].filter(Boolean).join(' ') || row.name || 'Racer ' + (i + 1)),
      car: String(c.name || c.model || ''),
      driverId: String(row.driverId || ''),
      carId: String(row.carId || ''),
      classId: String(row.raceClass || c.raceClass || c.classId || ''),
      dialUs: typeof row.dialUs === 'number' && row.dialUs > 0 ? row.dialUs : DragData.dialOf(c), // (typed on Home for this session, else the car's)
      indexUs: DragData.classIndexOf(c, lists.classes),
      ownerId: String(row.ownerId || ''),
      ownerName: String(own.name || ''),
      tyreSetId: (DragData.mountedSet(c) || { id: '' }).id
    };
  });
}

async function renderRace() {
  const r0 = state.race;
  if (!r0) {
    state.tab = 'home';
    return render();
  }
  const r = r0;
  if (live && live.alive && live.raceRef === r) {
    if (live.shown) live.shown();
    return;
  } // the same race, still there: show it again
  const draw = ++raceDraw,
    current = () => draw === raceDraw && state.race === r && state.tab === 'race';
  // (without the racers, the cars or the rules the race would be another race: that is said, and nothing starts; the rest it can do without)
  const NEEDED: Record<string, string> = {
      drivers: 'racers',
      slotcars: 'cars',
      raceclasses: 'classes',
      dragprofiles: 'rule profiles',
      laddertemplates: 'ladder templates'
    },
    LIGHT = ['drivers', 'slotcars', 'teams']; // (lists without their pictures: those of the entered ones are read one by one, further on)
  let unread = '';
  const list = async (e: string) => {
    try {
      return ((await (LIGHT.includes(e) ? api.list(e as SF.Entity, { light: true }) : api.list(e as SF.Entity))) || []) as SF.RecordBase[];
    } catch (x) {
      console.error(x);
      if (NEEDED[e] && !unread) unread = `The ${NEEDED[e]} could not be read: ${(x as Error).message}`;
      return [] as SF.RecordBase[];
    }
  };
  const [drivers, cars, classes, profiles, audioSets, layouts, imageSets, teams, ladders, weathers] = await Promise.all(
    [
      'drivers',
      'slotcars',
      'raceclasses',
      'dragprofiles',
      'audiosets',
      'layouts',
      'imagesets',
      'teams',
      'laddertemplates',
      'trackweather'
    ].map(list)
  );
  await CarMakers.load(); // (the logos of the car makes: dragscreen.ts gives them to the Car Make Logo widget)
  if (!current()) return;
  if (unread) {
    await Dialog.alert(unread + ' The race is not opened, and nothing is lost. Try it again from Home.');
    if (!current()) return;
    state.race = null;
    state.tab = 'home';
    return render();
  }
  const setup: any = r.setup || {}; // any: the race setup record (schema.ts racesetups)
  const template = ladders.find(t => t.id === setup.ladderTemplate) as unknown as Record<string, unknown> | undefined;
  const opts = { ...DragData.setupOpts(setup), ladder: DragData.ladderOf(template) };
  const profileRec = profiles.find(p => p.id === setup.ruleProfile) || null;
  const profile = DragData.profileOf(profileRec as Record<string, unknown> | null);
  const strip = DragData.stripOf(r.track as Record<string, unknown>);
  const laneIds = DragData.laneIds(r.track as Record<string, unknown>);
  const audioRow = audioSets.find(a => a.id === setup.audioSet) || null;
  // (a set saved by an older version: with the sentences and calls of now)
  const audioSet = audioRow && typeof Sound !== 'undefined' ? { ...audioRow, ...Sound.normalize(audioRow), id: audioRow.id } : audioRow;
  let resumed = r.resume && r.resume.race && r.resume.race.drag ? r.resume.race.drag : null;
  const entrants = dragEntrants((r.rows || []) as unknown as Record<string, unknown>[], { drivers, cars, classes });
  if (!resumed && !entrants.length) {
    await Dialog.alert('Add the racers of this race on Home first.');
    state.race = null;
    state.tab = 'home';
    return render();
  }
  // the whole records, with their pictures, of who and what is entered
  const inRace: Record<string, unknown>[] = resumed ? (resumed.state && resumed.state.entrants) || [] : entrants;
  const whole = (e: SF.Entity, from: SF.RecordBase[], ids: unknown[]) =>
    [...new Set(ids)].filter(Boolean).map(async id => {
      const i = from.findIndex(x => x.id === id);
      if (i < 0 || !api.getRecord) return;
      try {
        const rec = await api.getRecord(e, String(id));
        if (rec) from[i] = rec;
      } catch (x) {
        console.error(x); // (then without its picture)
      }
    });
  if (Array.isArray(inRace)) {
    await Promise.all([
      ...whole(
        'drivers',
        drivers,
        inRace.flatMap(e => [e.driverId, e.ownerId])
      ),
      ...whole(
        'slotcars',
        cars,
        inRace.map(e => e.carId)
      )
    ]);
    const teamOf = (e: Record<string, unknown>) => (drivers.find(d => d.id === e.driverId) as { team?: unknown } | undefined)?.team;
    await Promise.all(whole('teams', teams, inRace.map(teamOf)));
    if (!current()) return;
  }
  const sessionOf = (state: any /* any: the saved state (checkpoint JSON) */) =>
    DragSession.create({
      kind: opts.kind,
      steps: opts.programSteps,
      opts,
      profile,
      strip,
      entrants,
      lanes: laneIds,
      name: String(setup.name || DragData.KINDS.find((k: { id: string }) => k.id === opts.kind)?.name || 'Drag race'),
      state
    });
  let ses: ReturnType<typeof sessionOf>;
  try {
    ses = sessionOf(resumed ? resumed.state : null);
  } catch (x) {
    if (!resumed) throw x;
    console.error(x); // (a recovery that cannot be read: a new race, and the director is told)
    resumed = null;
    ses = sessionOf(null);
  }
  // (the log and the runs are timed on the clock of the page they were made in: put on the clock of this one)
  if (resumed && !resumed.fresh && Number.isFinite(resumed.timeOrigin)) {
    const by = Math.round((resumed.timeOrigin - performance.timeOrigin) * 1000);
    for (const x of [...ses.state.log, ...ses.state.runs]) x.at += by;
  }
  const lost = !!r.resume && !resumed;
  const storageRunId: string = (resumed && resumed.storageRunId) || globalThis.crypto?.randomUUID?.() || 'race-' + Date.now().toString(36);
  if (!resumed && r.conditions) ses.setConditions(r.conditions); // (typed in on Home)
  const U = DragUnits;
  const D = profile.decimals,
    RD = profile.rtDecimals;
  const labels: Record<Drag.Lane, string> = state.settings && state.settings.laneLabels === '12' ? { L: '1', R: '2' } : { L: 'L', R: 'R' };
  const nowUs = () => Math.round(performance.now() * 1000);
  // the speed unit of App Settings, looked up each time: it can be changed while the race waits behind another tab
  const unit = () => DragFrame.unitOf();
  const speed = (mmps: number | null | undefined) => DragFrame.speedText(mmps, unit());
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const host = raceHost();
  if (live && live.leave) live.leave();
  live = {
    alive: true,
    raceRef: r,
    phase: 'ready',
    greeted: !!resumed && !resumed.fresh, // ('Before the start' is said once)
    greetedNow: false, // (it was said for the pair that is being called)
    phase0: '', // (the session or round the last called pair was in: what is new is said)
    saidWin: null as Drag.Lane | null, // (who won, as it was said: a change of the director is said too)
    clockSaid: false, // (ten seconds to stage: once per pair)
    started: !!resumed && !resumed.fresh, // (a pair was called, or something was typed in: from then on the race is kept, and Home offers it after a crash)
    ses,
    binding: null,
    source: null,
    aborted: false,
    review: false,
    pending: {} as Partial<Record<Drag.Lane, Drag.LaneFoul>>,
    cuts: [] as ReturnType<typeof setTimeout>[], // (the power cuts after the finish of a run that is accepted already)
    repair: null as null | { lane: Drag.Lane; until: number }, // (a repair pause is on: whose, and until when at the latest, µs)
    repairs: { pair: '', used: [] as string[] }, // (who had the repair pause of this pair)
    prevRun: null,
    man: {} as Record<string, string>,
    tab: 'runs',
    timer: null,
    saved: false,
    saving: false,
    msg: lost ? 'The race that was interrupted could not be brought back. This is a new race.' : '',
    dKey: 0,
    editCond: false,
    lastJudged: null,
    lamp: null as Drag.Lane | null, // the lane the win light was switched on for
    cpFail: false,
    awake: false,
    linkFault: '',
    stopped: false, // (the stop button was pressed: nothing starts until Continue)
    calls: {} as Partial<Record<Drag.Lane, boolean>>, // (the lanes that pressed their call button: the start waits until Continue)
    rain: 0, // (a rain delay is on: until when, ms)
    rainSkip: Number(r.rainSkip) || 0 // (the delay the director does not wait for: until when it would have been)
  };
  const L = live;
  host.innerHTML = `<div id="raceactive" class="dr-window rc-on"><div class="rc-bar dr-bar" data-dr-part="bar"><div data-dr-part="barin"></div><details class="rc-tools dr-tools"><summary class="btn">Tools</summary><div class="rc-menu" data-dr-part="tools"></div></details></div><p class="perfline muted" data-dr-part="perf" hidden></p><div class="perfvis" id="perfvis" hidden></div><div class="dr-body"><div data-dr-part="big" class="drs-big" hidden></div><div data-dr-part="screen"></div><div class="dr-deck"><div class="dr-main"><div data-dr-part="review"></div><div data-dr-part="over"></div><div class="dr-lanes" style="--n:${laneIds.length}" data-dr-part="lanes"></div><div data-dr-part="keys"></div><div data-dr-part="runs"></div></div><div class="dr-side"><div data-dr-part="col"></div></div></div></div></div>`;
  const part = (k: string) => host.querySelector(`[data-dr-part="${k}"]`) as HTMLElement | null;
  const setHtml = (el: HTMLElement | null, html: string) => {
    if (!el) return;
    const a = document.activeElement;
    if (a && el.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA')) return; // (typing there: wait)
    if ((el as any)._h === html) return; // any: the last HTML drawn, kept on the element
    (el as any)._h = html; // any: as above
    // (somebody who works with the keyboard stays on the button, also when it is drawn again)
    const d = byKeys && a && el.contains(a) ? (a as HTMLElement).dataset : null,
      same = d
        ? (['dr', 'drTab', 'drWin', 'lane', 'foul'] as const)
            .filter(k => d[k] !== undefined)
            .map(k => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${d[k]}"]`)
            .join('')
        : '';
    el.innerHTML = html;
    if (same) (el.querySelector(same) as HTMLElement | null)?.focus({ preventScroll: true });
  };
  let byKeys = false; // (the focus was moved with the Tab key, not with the mouse)

  // ---- the timing source ----
  const carFor = (lane: Drag.Lane): SF.DragSimFigures | null => {
    const p = ses.plan,
      e = p && ses.entry(p.lanes[lane]);
    if (!e) return null;
    const mine = ses.state.passes.filter(x => x.entryId === e.id && !x.invalid && ok(x.etUs));
    const et = e.dialUs ? e.dialUs / 1000 : mine.length ? mine[mine.length - 1].etUs! / 1000 : 1100 + ((e.seed || 1) % 8) * 9;
    return { etMs: et, rtMs: 45 + (e.seed || 1) * 2, redChance: 0.03 };
  };
  // the hardware is left safe: the tree stopped, the lane power off
  function unbindSource() {
    if (!L.binding) return;
    const at = nowUs();
    dispatch([{ cmd: 'treeAbort', at }, ...laneIds.map((lane): Drag.Command => ({ cmd: 'power', lane, on: false, at }))]);
    try {
      L.binding.off();
    } catch {
      /* the source is gone */
    }
    L.binding = null;
  }
  // a device that drops out in the middle of a race is said at once; app.ts connects it again when it is plugged back in (linkFault, hwdetect.ts)
  let linked = false,
    said: { run: typeof ses.run; text: string } | null = null; // what the source itself said about a fault, and in which run: it knows better what is lost
  function watchSource() {
    const src = L.source;
    if (!src) return;
    const on = src.connected();
    if (on === linked) return;
    linked = on;
    const busy = !!ses.run && ['tree', 'running'].includes(ses.run.state),
      own = busy && said && said.run === ses.run ? said.text : '';
    if (!on) {
      if (L.started && !over()) say('draglost', {});
      L.linkFault = src.id;
      L.msg = !busy
        ? `${src.name} lost its connection. Nothing is lost: plug it in again, or pick another timing source under Tools.`
        : own || `${src.name} lost its connection during the run, so a time may be missing. Plug it in again and check the result.`;
    } else if (L.linkFault) {
      if (L.started && !over()) say('dragback', {});
      L.linkFault = '';
      if (!own) L.msg = `${src.name} is connected again.`;
    }
    paint();
  }
  function bindSource() {
    unbindSource();
    linked = false;
    said = null;
    L.linkFault = '';
    const id = Devices.chosen(state.settings);
    const src = Devices.get(id);
    L.source = src;
    if (!src) return;
    if (src.connect && !src.connected())
      src
        .connect(false)
        .then(() => paint())
        .catch(() => {});
    L.binding = src.bind({
      lanes: () => (ses.plan ? laneIds.filter(l => ses.plan!.lanes[l]) : []),
      now: nowUs,
      emit: (e: SF.DragSourceEvent) => {
        if (!L.alive) return;
        if (e.type === 'sensor') dispatch(ses.sensor(e.ev));
        else if (e.type === 'green') dispatch(ses.treeGreen(e.lane, e.us));
        else if (e.type === 'fault') {
          L.msg = e.text;
          said = { run: ses.run, text: e.text };
        } else if (e.type === 'status')
          tellSource(); // (a board says what it can do once its pins are read)
        else if (e.type === 'button') onButton(e.button);
        else if (e.type === 'stopped') {
          if (e.on) onStop();
          else L.stopped = false;
        }
        afterChange();
      },
      carFor,
      strip: () => ses.strip,
      profile: () => (ses.plan ? ses.profileFor(ses.plan.step) : ses.profile)
    });
    if (L.binding.stopped && L.binding.stopped()) L.stopped = true;
    tellSource();
  }
  function tellSource() {
    const src = L.source,
      b = L.binding;
    if (src && b) ses.setSource({ id: src.id, name: src.name, rt: src.caps.rt, et: src.caps.et, ...((b.info && b.info()) || {}) });
  }
  // ---- the buttons at the strip ----
  const BEFORE = ['called', 'prestage', 'staged', 'armed'];
  // the stop button: the board has already cut the power by itself; here the run ends and nothing starts until the director goes on
  function onStop() {
    if (L.stopped) return;
    L.stopped = true;
    L.calls = {};
    const at = nowUs(),
      run = ses.run;
    ses.log(at, 'The stop button was pressed.');
    if (!run || ![...BEFORE, 'tree', 'running'].includes(run.state)) say('dragstop', {});
    if (run && [...BEFORE, 'tree', 'running'].includes(run.state)) {
      dispatch(ses.abort(at, 'stop button'));
      L.pending = {};
      L.aborted = true;
      L.review = false;
      checkpoint();
    }
    dispatch(laneIds.map((lane): Drag.Command => ({ cmd: 'power', lane, on: false, at })));
    L.msg = '';
  }
  function onButton(b: SF.DragButton) {
    const run = ses.run,
      st = run ? run.state : '';
    if (b === 'stop') return onStop();
    if (b === 'callL' || b === 'callR') {
      const lane: Drag.Lane = b === 'callL' ? 'L' : 'R',
        how = state.settings.laneCall || 'hold';
      if (how === 'off' || L.stopped || over() || !laneIds.includes(lane) || L.calls[lane] || ['tree', 'running'].includes(st)) return;
      ses.log(nowUs(), `The ${lane === 'L' ? 'left' : 'right'} lane called.`);
      if (how === 'show') {
        L.msg = `${callers([lane])}. The race goes on.`;
        return;
      }
      L.calls[lane] = true;
      const cp = ses.plan || ses.state.current || ses.upcoming(1)[0];
      say('draglanecall', { driver: cp && cp.lanes[lane] ? ses.nameOf(cp.lanes[lane]) : '', lane: lane === 'L' ? 'left' : 'right' });
      if (BEFORE.includes(st)) dispatch(ses.pause(nowUs(), true));
      return;
    }
    if (b === 'next') return act('call');
    if (b === 'swap') return act('swap');
    if (b === 'start') return act(run && BEFORE.includes(st) ? 'arm' : 'call');
  }
  function callers(lanes: Drag.Lane[]) {
    const p = ses.plan || ses.state.current || ses.upcoming(1)[0] || null;
    const one = (l: Drag.Lane) => (p && p.lanes[l] ? ses.nameOf(p.lanes[l]) : l === 'L' ? 'the left lane' : 'the right lane');
    const text = lanes.map(one).join(' and ') + (lanes.length > 1 ? ' call' : ' calls');
    return text[0].toUpperCase() + text.slice(1);
  }
  // why nothing starts now, in words (null: nothing holds it)
  function holdNow(): { kind: string; title: string; sub: string } | null {
    if (over()) return null;
    if (L.stopped)
      return {
        kind: 'stop',
        title: L.binding && L.binding.resume ? 'Lane power is off' : 'The race is stopped',
        sub: 'Is the strip clear? Let the stop button go, then press Continue.'
      };
    const l = laneIds.filter(x => L.calls[x]);
    if (l.length) return { kind: 'lanecall', title: callers(l), sub: 'The start waits. Press Continue when it is solved.' };
    return L.repair
      ? {
          kind: 'repair',
          title: `Repair pause · ${ses.nameOf(ses.plan && ses.plan.lanes[L.repair.lane as Drag.Lane])}`,
          sub: 'The shot clock waits. Press Continue when the car is ready.'
        }
      : null;
  }
  // may the racer in this lane still have the repair pause of this pair: before the tree, once, when the rules have one
  function canRepair(lane: Drag.Lane) {
    const p = ses.plan,
      id = p && p.lanes[lane];
    if (!p || !id || !ses.run || !BEFORE.includes(ses.run.state) || holdNow() || !(ses.profile.repairPauseMs > 0)) return false;
    const s = ses.run.snapshot(nowUs()).lanes[lane];
    return !!s && !s.dq && !s.noShow && !(L.repairs.pair === p.step + ':' + p.id && L.repairs.used.includes(id));
  }
  function holdCall(): SF.DragCallVm | null {
    const h = holdNow();
    return (
      h && {
        kind: h.kind,
        title: h.kind === 'stop' ? 'Stop button' : h.title,
        text:
          h.kind === 'stop' ? h.title + ' · wait for the race director' : h.kind === 'repair' ? 'The shot clock waits' : 'The start waits',
        color: h.kind === 'stop' ? '#e5484d' : '#f2b705'
      }
    );
  }
  // the commands of the run go to the source; the tree and the win light are on screen through the snapshot
  function dispatch(cmds: Drag.Command[]) {
    for (const c of cmds || []) {
      if (c.cmd === 'win') continue; // (judgedNow sends it, once the fouls the director called are in the result)
      send(c);
    }
  }
  function send(c: Drag.Command) {
    try {
      if (L.binding) L.binding.send(c);
    } catch (x) {
      console.error(x);
    }
  }
  // "cut the power after the finish" of a run that is let go before that moment: still done then, unless a new pair is called first
  function keepCuts(cuts: Drag.Command[]) {
    for (const c of cuts) if (c.cmd === 'power') L.cuts.push(setTimeout(() => L.alive && send(c), Math.max(0, (c.at - nowUs()) / 1000)));
  }
  function dropCuts() {
    L.cuts.forEach((x: ReturnType<typeof setTimeout>) => clearTimeout(x));
    L.cuts = [];
  }
  function schedule() {
    clearTimeout(L.timer);
    const nx = ses.next();
    if (nx === null) return;
    L.timer = setTimeout(
      () => {
        if (!L.alive) return;
        dispatch(ses.tick(nowUs()));
        afterChange();
      },
      Math.max(0, Math.min(60000, (nx - nowUs()) / 1000 + 1))
    );
  }
  const namesOf = (p: { lanes: Partial<Record<Drag.Lane, string | null>> } | null) => {
    const out: Partial<Record<Drag.Lane, string>> = {};
    if (p) for (const l of laneIds) if (p.lanes[l]) out[l] = ses.nameOf(p.lanes[l]);
    return out;
  };
  // a name as the audio set says it: the nickname or the callsign when the set asks for it, written as it sounds, or a recording
  function spoken(name: string | undefined): { id: string; said: string } {
    const e = name ? ses.state.entrants.find(x => x.name === name) : null;
    if (!e) return { id: '', said: name || '' };
    const set = audioSet as unknown as SF.AudioSet,
      dr = (state.refs.drivers || []).find((d: SF.Driver) => d.id === e.driverId) as SF.Driver | undefined,
      by = set.driverBy === 'nickname' || set.driverBy === 'callsign' ? String((dr && dr[set.driverBy]) || '').trim() : '';
    return { id: e.driverId || '', said: AudioBooth.spoken(set.names, e.driverId, by || name) };
  }
  function say(call: string, vars: Record<string, string>) {
    if (!audioSet || typeof Sound === 'undefined') return;
    try {
      const who = spoken(vars.driver);
      Sound.say(
        audioSet as unknown as SF.AudioSet,
        call,
        {
          ...vars,
          ...(vars.driver ? { driver: who.said } : {}),
          ...(vars.other ? { other: spoken(vars.other).said } : {})
        } as SF.SoundVars,
        null,
        undefined,
        { driverId: who.id }
      );
    } catch {
      /* a voice problem never stops the race */
    }
  }
  // the ambient sounds of the audio set (engines, the crowd) at a moment of the run; they have their own channel beside the voice
  function ambient(events: string[]) {
    if (!audioSet || typeof Sound === 'undefined' || !Sound.ambientFor) return;
    for (const e of events)
      try {
        Sound.ambientFor(audioSet as unknown as SF.AudioSet, e);
      } catch {
        /* a sound problem never stops the race */
      }
  }
  function stopTalk() {
    try {
      if (typeof Sound !== 'undefined' && Sound.stop) Sound.stop();
    } catch {
      /* nothing was playing */
    }
  }
  // (only the voice: the paddock and the crowd play on until the tree goes green)
  function stopVoice() {
    try {
      if (typeof Sound !== 'undefined') Sound.stopVoice();
    } catch {
      /* nothing was said */
    }
  }
  // a run that was just judged: the fouls that were called before that go into the result, then the win light and the commentary. Says whether
  // there were such fouls: the director sees the changed result before it is accepted. (A run that was stopped has no result to change.)
  function judgedNow(): boolean {
    const run = ses.run;
    if (!run || !ses.judge() || L.lastJudged === run) return false;
    L.lastJudged = run;
    const pend = run.state === 'aborted' ? {} : { ...L.pending },
      called = Object.keys(pend).length > 0;
    if (called) ses.setChange({ fouls: pend });
    L.pending = {};
    if (called) L.review = true;
    const v = ses.judge();
    L.saidWin = (v && v.winner) || null;
    L.lamp = null;
    winLight();
    ambient(DragCalls.verdictAmbients(v));
    // (the best runs of before this one: the strip record, and of every racer in this event)
    const clean = ses.state.passes.filter(p => !p.invalid && !p.rerun && ok(p.etUs)),
      low = (list: typeof clean) => (list.length ? Math.min(...list.map(p => p.etUs!)) : null),
      rec = L.screen ? L.screen.record().us : null,
      best: Partial<Record<Drag.Lane, number | null>> = {};
    for (const l of laneIds) if (ses.plan && ses.plan.lanes[l]) best[l] = low(clean.filter(p => p.entryId === ses.plan!.lanes[l]));
    const recordUs = ok(rec) ? Math.min(rec, low(clean) ?? rec) : null;
    DragCalls.verdictCalls(v, namesOf(ses.plan), unit(), { recordUs, best }).forEach(c => say(c.call, c.vars));
    return called;
  }
  // the win light at the strip: on for the winner, and along with every change the director makes to the result (no winner any more: off)
  function winLight() {
    const run = ses.run,
      v = ses.judge();
    if (!run || !v || L.lastJudged !== run || run.state === 'aborted') return;
    const lane = v.winner || null;
    if (lane === L.lamp) return;
    L.lamp = lane;
    send({ cmd: 'win', lane, at: nowUs() });
  }
  // after anything changed: the pending fouls once the run is judged, the commentary, the timers, the phase, the screen
  function afterChange() {
    const run = ses.run;
    judgedNow();
    winLight();
    const now = run && L.lastJudged === run ? ses.judge() : null;
    if (now && !now.rerun && now.reason !== 'rerun' && (now.winner || null) !== L.saidWin) {
      L.saidWin = now.winner || null;
      say('dragchanged', { driver: now.winner ? namesOf(ses.plan)[now.winner] || '' : '' });
    }
    if (run && run.state === 'review') L.review = true;
    const snap = run ? run.snapshot(nowUs()) : null;
    if (L.repair && !(snap && snap.paused && BEFORE.includes(snap.state))) L.repair = null; // (over by itself, or the run went on)
    if (snap) {
      if (DragCalls.quiet(snap) && !DragCalls.quiet(L.prevRun)) stopVoice();
      const amb = DragCalls.ambients(L.prevRun, snap);
      // (before the first pair: act 'call' said the call of the audio set, which plays its own ambient sounds)
      if (amb.includes('prerace') && L.greetedNow) {
        L.greetedNow = false;
        ambient(amb.filter(e => e !== 'prerace'));
      } else ambient(amb);
      DragCalls.observe(L.prevRun, snap).forEach(c => say(c.call, c.vars));
    }
    L.prevRun = snap;
    L.phase = L.saved
      ? 'finished'
      : ses.state.done
        ? 'review'
        : run && !['judged', 'aborted'].includes(run.state)
          ? 'running'
          : L.started
            ? 'between'
            : 'ready';
    stayAwake();
    schedule();
    paint();
    if (L.screen) L.screen.publish();
  }
  // no sleep while the race is on: from the first pair until it is saved or left (also while the results are saved, or wait for another try)
  function stayAwake(on = ['running', 'between', 'review'].includes(L.phase) || L.saving) {
    if (typeof api.raceAwake !== 'function' || L.awake === on) return;
    L.awake = on;
    Promise.resolve(api.raceAwake(on)).catch(() => {});
  }

  // ---- the checkpoint (Home offers it after a crash) ----
  let cpOn: Promise<void> | null = null,
    cpAgain = false;
  // (resolves when the race as it is now is kept: the results are saved only after that, both write the same recovery)
  function checkpoint(): Promise<void> {
    if (!api.saveResume || L.saved) return Promise.resolve();
    if (!L.started && typeof PerfUI !== 'undefined') PerfUI.raceStarted(); // (the Performance line: the worst figures count from here)
    L.started = true;
    if (cpOn) {
      cpAgain = true;
      return cpOn;
    }
    cpOn = (async () => {
      do {
        cpAgain = false;
        await keepRace();
      } while (cpAgain && !L.saved);
      cpOn = null;
    })();
    return cpOn;
  }
  async function keepRace(): Promise<void> {
    try {
      const kept = await api.saveResume!({
        v: 1,
        at: new Date().toISOString(),
        name: ses.state.name,
        trackName: String((r.track as Record<string, unknown>).name || strip.name || ''),
        race: {
          storageRunId, // (a race that was saved after all is not kept again: sqlite-lifecycle.ts)
          setup: r.setup,
          track: r.track,
          rows: r.rows,
          drag: { storageRunId, state: ses.state, timeOrigin: performance.timeOrigin }
        }
      });
      if (kept === false) throw Error('The recovery of this race was refused by the storage.');
      L.cpFail = false;
    } catch (x) {
      L.cpFail = true;
      console.error(x);
    }
  }

  // ---- the actions (buttons and keys) ----
  const t = () => nowUs();
  // a result that waits for Accept: nothing may throw it away by accident
  const waiting = () => !!ses.run && ses.run.state === 'judged' && !!ses.judge();
  const WAITS = 'This result is not accepted yet: accept it (Enter), run the pair again (R) or drop it (U).';
  // ---- the rain delay (the Track & weather preset of the setup): the next pair waits; a pair on the strip finishes, and no time changes ----
  const weather = weathers.find(w => w.id === setup.trackWeather) || null;
  const hhmm = (ms: number) => {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  };
  const rainText = () => (L.rain && !over() ? hhmm(L.rain) : '');
  let rainLook = 0;
  function checkRain(now = Date.now()) {
    if (!weather || typeof DragHome === 'undefined' || over()) return;
    const x = DragHome.rainAt(weather as unknown as Record<string, unknown>, new Date(now));
    const until = x && +x.until !== L.rainSkip ? +x.until : 0;
    if (until === L.rain) return;
    const was = L.rain;
    L.rain = until;
    if (until) {
      ses.log(nowUs(), `Rain delay until ${hhmm(until)}.`);
      say('dragrain', { until: hhmm(until) });
    } else if (was) {
      ses.log(nowUs(), 'The rain delay is over.');
      say('dragresume', {});
    }
    if (L.msg && was) L.msg = '';
    paint();
  }
  L.checkRain = checkRain;
  const over = () => L.saved || ses.state.done; // nothing left to run (also after Finish and save results halfway)
  const SAVING = 'The results are being saved. One moment…';
  function act(a: string, lane?: Drag.Lane, extra?: string) {
    const run = ses.run;
    // (what is being saved is what was run: nothing changes until the answer is there)
    if (L.saving && !['resume', 'abort'].includes(a)) {
      L.msg = SAVING;
      return afterChange();
    }
    if (over() && !run) {
      // nothing left to run: the keys go to the ways on
      if (a === 'accept') a = L.saved ? (L.savedId ? 'results' : 'newsession') : 'save';
      else if (a === 'next') a = 'newsession';
      // (Show results: the result screen of the event, as large as the window; the event in the database is under Tools)
      if (a === 'results' && L.screen && L.screen.shown) {
        L.screen.set('over');
        return L.screen.full(true);
      }
      if (a === 'dbresults') a = 'results';
      if (a === 'results' || a === 'newsession' || a === 'setup') return void leaveRace(a);
      if (!['save', 'rescue', 'undo', 'conditions', 'home'].includes(a) || (L.saved && a !== 'home')) return;
    }
    L.msg = '';
    if (a === 'resume') {
      if (L.stopped) {
        const b = L.binding;
        if (b && b.resume && b.stopped && b.stopped()) {
          if (!b.resume()) {
            L.msg = 'The stop button is still pressed. Let it go first, then press Continue.';
            return afterChange();
          }
        } else L.stopped = false;
        ses.log(t(), 'Continue was pressed.');
        say('dragresume', {});
      } else if (Object.keys(L.calls).length) {
        L.calls = {};
        ses.log(t(), 'The race goes on.');
        say('dragresume', {});
        if (run && BEFORE.includes(run.state)) dispatch(ses.resume(t()));
      } else if (L.repair) {
        ses.log(t(), 'The repair pause is over.');
        say('dragresume', {});
        dispatch(ses.resume(t()));
      }
      return afterChange();
    }
    if (holdNow() && ['call', 'arm', 'next', 'swap', 'rainskip', 'press'].includes(a)) {
      L.msg = L.stopped
        ? 'The stop button was pressed. Press Continue first.'
        : L.repair && !Object.keys(L.calls).length
          ? 'A repair pause is on. Press Continue first.'
          : 'A lane calls. Press Continue first.';
      return afterChange();
    }
    if (waiting() && ['call', 'next', 'swap', 'endstep', 'save', 'home'].includes(a)) {
      L.msg = WAITS;
      return afterChange();
    }
    if (a === 'rainskip') {
      if (!L.rain) return;
      L.rainSkip = L.rain;
      L.rain = 0;
      ses.log(nowUs(), 'The rain delay was skipped.');
      say('dragresume', {});
    } else if (a === 'swap') {
      if (ses.busy()) L.msg = 'The pair is called: abort first, then swap the lanes.';
      else if (ses.swapLanes(t())) {
        const n = namesOf(ses.state.current || ses.upcoming(1)[0] || null);
        say('dragswap', { driver: n.L || '', other: n.R || '' });
        L.aborted = false;
        checkpoint();
      }
    } else if (a === 'call') {
      if (L.saved || ses.busy()) return;
      checkRain();
      if (L.rain) {
        L.msg = `Rain delay until ${hhmm(L.rain)}: the next pair waits. Press Go on anyway if you do not want to wait.`;
        return afterChange();
      }
      if (run) ses.clearRun();
      L.aborted = false;
      L.review = false;
      L.pending = {};
      L.prevRun = null;
      const cmds = ses.call(t());
      if (!ses.run) {
        L.msg = ses.state.done ? 'The event is over.' : 'There is no pair to call.';
        return afterChange();
      }
      if (!L.greeted) {
        L.greeted = L.greetedNow = true;
        say('prerace', { track: strip.name || '' });
      }
      L.clockSaid = false;
      L.man = {}; // (times typed for a run that was stopped are not those of this one)
      dropCuts();
      dispatch(cmds);
      if (ses.run.state === 'called') dispatch(ses.startStaging(t()));
      const p = ses.plan;
      const nx = ses.upcoming(2).filter(x => !p || x.id !== p.id)[0];
      if (p) {
        DragCalls.pairCalls(p, nx || null, L.phase0, (id: string) => ses.nameOf(id)).forEach(c => say(c.call, c.vars));
        L.phase0 = DragCalls.phaseOf(p).key;
      }
      checkpoint();
    } else if (a === 'arm') {
      if (!run) return;
      if (L.source && L.source.caps.manual) {
        if (!['called', 'prestage', 'staged', 'armed'].includes(run.state)) return;
        const vals: Partial<Record<Drag.Lane, { rt: number | null; et: number | null; mph: number | null }>> = {};
        const sec = (k: string) => {
          const s = String(L.man[k] || '').trim(),
            v = Number(s.replace(',', '.'));
          return s !== '' && Number.isFinite(v) ? v : null;
        };
        // (the field is named after its unit, so a speed typed in one unit is never read as the other; the timing source takes mph)
        const mphOf = (l: Drag.Lane) => {
          const v = sec(`${l}:${unit()}`);
          return v !== null && unit() === 'kmh' ? U.realMph(v / U.realKmh(1)) : v;
        };
        for (const l of laneIds) {
          if (!ses.plan || !ses.plan.lanes[l]) continue;
          const rt = sec(l + ':rt'),
            et = sec(l + ':et');
          vals[l] = { rt: rt === null ? null : Math.round(rt * 1e6), et: et === null ? null : Math.round(et * 1e6), mph: mphOf(l) };
        }
        if (!Object.values(vals).some(v => v && v.et !== null)) {
          L.msg = 'Type the ET of at least one lane, then Enter slip.';
          return afterChange();
        }
        const now = t();
        dispatch(ses.go(now, { force: true }));
        if (L.binding && L.binding.manual) L.binding.manual(vals, now);
        L.man = {};
      } else dispatch(ses.go(t(), { force: !!(L.source && L.source.caps.autoStage) }));
    } else if (a === 'abort') {
      if (!run || ['judged', 'aborted'].includes(run.state)) return;
      dispatch(ses.abort(t(), 'race director'));
      L.calls = {};
      L.pending = {}; // (a foul in a run that was stopped counts for nothing)
      L.aborted = true;
      L.review = false;
      checkpoint();
    } else if (a === 'accept') {
      if (!run || (!ses.done() && run.state !== 'review')) return;
      if (run.state === 'review') {
        dispatch(ses.resolve(t()));
        if (judgedNow()) {
          L.msg = 'The foul you called is in the result now. Check it, then accept it.';
          return afterChange();
        }
      }
      const runId = run.result().id,
        cuts = ses.openCuts();
      const on = ses.plan;
      const res = ses.accept(t());
      if (res.ok) {
        keepCuts(cuts);
        L.rescue = null; // (what was written to a file is no longer all there is)
        if (L.screen && res.passes.some(p => !p.rerun)) L.screen.accepted(runId);
        ambient(DragCalls.noteAmbients(res.notes));
        if (ses.state.done) ambient(['finalwinner']);
        // (the last run of the qualifying: who ends up first)
        const q1 = on && on.step === 'qualifying' && res.notes.some(n => n.kind === 'step') ? ses.qualifying().rows[0] : null,
          pole = q1 && q1.best && ok(q1.best.et) ? { entryId: q1.entryId, et: q1.best.et } : null;
        DragCalls.noteCalls(res.notes, (id: string) => ses.nameOf(id), { match: ses.state.match, pair: on, pole }).forEach(c =>
          say(c.call, c.vars)
        );
        L.review = false;
        L.lastJudged = null;
        checkpoint();
        if (ses.state.done) finishAll();
      }
    } else if (a === 'rerun') {
      if (!run) return;
      const on = [...BEFORE, 'tree', 'running'].includes(run.state),
        cuts = ses.openCuts();
      const pair = ses.plan;
      const res = ses.rerun(t());
      if (res.ok) {
        DragCalls.noteCalls(res.notes, (id: string) => ses.nameOf(id), { pair }).forEach(c => say(c.call, c.vars));
        L.pending = {};
        L.calls = {};
        // (the pair was still on: the session stopped the run, the power goes off here)
        if (on) dispatch(laneIds.map((l): Drag.Command => ({ cmd: 'power', lane: l, on: false, at: t() })));
        else keepCuts(cuts);
        L.rescue = null;
        L.review = false;
        L.aborted = false;
        L.lastJudged = null;
        dispatch([{ cmd: 'treeAbort', at: t() }]);
        checkpoint();
      }
    } else if (a === 'next') {
      if (ses.busy()) return;
      const ups = ses.upcoming(8);
      const cur = ses.state.current;
      const i = cur ? ups.findIndex(p => p.id === cur.id) : 0;
      ses.choose(ups.length > 1 ? ups[(Math.max(0, i) + 1) % ups.length] : ups[0] || null);
      L.aborted = false;
    } else if (a === 'repair' && lane) {
      if (!canRepair(lane)) return;
      const p = ses.plan!,
        pair = p.step + ':' + p.id;
      if (L.repairs.pair !== pair) L.repairs = { pair, used: [] };
      L.repairs.used.push(p.lanes[lane]!);
      L.repair = { lane, until: t() + ses.profile.repairPauseMs * 1000 };
      dispatch(ses.pause(t()));
      ses.log(t(), `${ses.nameOf(p.lanes[lane])}: repair pause.`);
      say('dragrepair', { driver: ses.nameOf(p.lanes[lane]) });
    } else if (a === 'foul') {
      // (a run that is held for review: the director looks at it, so it is judged now, with the fouls called so far)
      if (run && run.state === 'review') {
        dispatch(ses.resolve(t()));
        judgedNow();
        L.review = true;
      } else if (ses.judge()) L.review = !L.review;
      else if (run) L.msg = 'Call a foul with the lane buttons: Shift+1/2 red light, Ctrl+1/2 breakout, D 1/2 deslot.';
    } else if (a === 'lanefoul' && lane) {
      const f = extra as Drag.LaneFoul;
      if (!run || !ses.plan || !ses.plan.lanes[lane]) return;
      if (ses.judge()) {
        ses.setChange({ fouls: { [lane]: f } });
        L.review = true;
      } else if (f === 'deslot' && ['tree', 'running'].includes(run.state)) dispatch(ses.deslot(lane, t()));
      else if (f === 'noShow' && !['tree', 'running'].includes(run.state)) dispatch(ses.dq(lane, 'no-show', t()));
      else if (f === 'dq') dispatch(ses.dq(lane, 'race director', t()));
      else {
        L.pending[lane] = f;
        L.msg = `${f === 'redLight' ? 'Red light' : f === 'breakout' ? 'Breakout' : f === 'noShow' ? 'No-show' : 'Deslot'} for ${ses.nameOf(ses.plan.lanes[lane])}: applied when the run is judged.`;
      }
    } else if (a === 'deslot' && lane) return act('lanefoul', lane, 'deslot');
    else if (a === 'bye' && lane) {
      if (!run) return;
      const other: Drag.Lane = lane === 'L' ? 'R' : 'L';
      if (ses.judge()) {
        ses.setChange({ winner: lane });
        L.review = true;
      } else if (ses.plan && ses.plan.lanes[other] && !['tree', 'running'].includes(run.state)) dispatch(ses.dq(other, 'no-show', t()));
    } else if (a === 'press' && lane) {
      if (L.binding && L.binding.press) L.binding.press(lane, t());
    } else if (a === 'undo') {
      const cuts = run ? ses.openCuts() : [];
      if (ses.undo(t())) {
        say('dragundo', {});
        keepCuts(cuts);
        L.rescue = null;
        L.review = false;
        L.aborted = false;
        checkpoint();
      }
    } else if (a === 'revert') ses.setChange(null);
    else if (a === 'conditions') L.editCond = !L.editCond;
    else if (a === 'endstep') {
      if (ses.endStep(t())) {
        checkpoint();
        if (ses.state.done) finishAll();
      }
    } else if (a === 'save') {
      finishAll();
      return;
    } else if (a === 'rescue') {
      rescue();
      return;
    } else if (a === 'home') {
      leaveRace();
      return;
    }
    afterChange();
  }

  // ---- what the screen shows ----
  const fmt = (us: number | null | undefined) => U.fmt(us ?? null, D);
  const fmtRt = (us: number | null | undefined) => U.fmtRt(us ?? null, RD);
  const OFF: Drag.Bulbs = { prestage: false, stage: false, amber: [false, false, false], green: false, red: false };
  type Snap = ReturnType<typeof ses.snapshot>;
  const planOf = (snap: Snap) => snap.plan || snap.current || snap.upcoming[0] || null;
  function laneVm(l: Drag.Lane, snap: Snap): SF.DragLaneVm {
    const plan = planOf(snap);
    const e = plan ? ses.entry(plan.lanes[l]) : null;
    const rs = snap.run && snap.run.lanes[l];
    const v = snap.verdict;
    const pl = v && v.perLane[l];
    const st = ses.state;
    const mine = e ? st.passes.filter(p => p.entryId === e.id) : [];
    const counts = mine.filter(p => !p.rerun); // (a pass that was run again only wears the tyres)
    const best = counts.filter(p => !p.invalid && ok(p.etUs)).sort((a, b) => a.etUs! - b.etUs!)[0];
    const rts = counts.map(p => p.rtUs).filter((x): x is number => ok(x) && x >= 0);
    const q = st.steps.includes('qualifying') && e ? ses.qualifying().rows.find(x => x.entryId === e.id) : null;
    const badges: { text: string; cls: string }[] = [];
    if (v && e && ses.plan && ses.plan.lanes[l]) {
      if (v.winner === l) badges.push({ text: 'Winner', cls: 'wnr' });
      if (v.winner === l && v.reason === 'holeshot') badges.push({ text: 'Holeshot', cls: 'hs' });
      if (v.winner && v.winner !== l) badges.push({ text: 'Runner-up', cls: 'q' });
      if (pl && pl.fouls.length) badges.push({ text: DragControl.why(pl.fouls[0]), cls: 'q' });
    }
    const car: any = e ? cars.find(c => c.id === e.carId) || {} : {}; // any: the car record
    const cls: any = e ? classes.find(c => c.id === e.classId) || {} : {}; // any: the class record
    const set = e ? DragData.tyreSetsOf(car).find((s: { id: string }) => s.id === e.tyreSetId) : null;
    const handicap = plan ? ses.profileFor(plan.step).handicap : 'none';
    const dialUs = plan && plan.dials ? plan.dials[l] : null;
    const running = !!snap.run && ['tree', 'running'].includes(snap.run.state);
    const busyRun = !!snap.run && !['judged', 'aborted'].includes(snap.run.state);
    const keys = L.source ? L.source.caps.keys : 'none';
    const cells: SF.DragCellsVm = {
      rt: pl ? fmtRt(pl.rt) : rs && rs.rt !== null ? fmtRt(rs.rt) : '–',
      s60: pl ? fmt(pl.splits.s60) : '–',
      s330: pl ? fmt(pl.splits.s330) : '–',
      et: pl ? fmt(pl.et) : rs && rs.elapsed ? fmt(rs.elapsed) : '–',
      mph: pl && pl.speed ? speed(pl.speed.mmps) : '–',
      unit: unit()
    };
    if (v && pl && ok(pl.et)) {
      const o = v.perLane[l === 'L' ? 'R' : 'L'];
      if (o && ok(o.et) && pl.et < o.et) cells.best = 'et';
    }
    return {
      lane: l,
      label: labels[l],
      entryId: e ? e.id : '',
      name: e ? e.name : '',
      sub: e
        ? [e.car, cls.name, q && q.best ? 'No. ' + q.pos + ' qualifier' : '', e.ownerName ? 'owner ' + e.ownerName : '']
            .filter(Boolean)
            .join(' · ')
        : 'No racer in this lane',
      bulbs: rs ? rs.bulbs : OFF,
      tag: v && v.winner === l ? 'win' : rs && rs.red ? 'red' : '',
      badges,
      stagingText: !rs
        ? e
          ? 'Not called yet'
          : ''
        : rs.finished
          ? 'Run complete'
          : rs.deslot
            ? 'Deslot'
            : rs.dq
              ? 'Disqualified'
              : rs.noShow
                ? 'No-show'
                : rs.launched
                  ? 'Away'
                  : rs.staged
                    ? rs.deep
                      ? 'Staged deep'
                      : 'Staged'
                    : rs.prestaged
                      ? 'Prestaged'
                      : 'Waiting for the car',
      dial: ok(dialUs) ? fmt(dialUs) : '',
      dialNote: handicap === 'dial' ? 'Bracket dial-in for this round' : handicap === 'index' ? 'Class index' : 'Heads-up · no dial-in',
      dialEdit: !!e && handicap === 'dial' && !busyRun,
      run: cells,
      best: best ? fmt(best.etUs) : '',
      bestNote:
        (best ? (best.session ? 'Q' + best.session : best.round ? 'R' + best.round : '') : '') +
        (rts.length ? `${best ? ' · ' : ''}avg RT ${fmtRt(Math.round(rts.reduce((a, b) => a + b, 0) / rts.length))}` : ''),
      tyres: set
        ? `${set.compound || 'Set'} · ${(n => `${n} pass${n === 1 ? '' : 'es'}`)((Number(set.passes) || 0) + mine.length)}${set.life !== null && set.life !== undefined && String(set.life) !== '' ? ' · ' + set.life + ' % · simulated' : ''}`
        : '',
      can: {
        press: running && keys !== 'none',
        deslot: running,
        foul: !!snap.run && !!e,
        bye: !!snap.run && !!e && !!plan && !!plan.lanes.L && !!plan.lanes.R,
        repair: ses.profile.repairPauseMs > 0 ? canRepair(l) : undefined
      }
    };
  }
  function clockOf(snap: Snap, key: string): [string, string] {
    const rs = snap.run,
      v = snap.verdict;
    const n = nowUs();
    if (L.repair && holdNow()?.kind === 'repair') {
      const s = Math.max(0, Math.ceil((L.repair.until - n) / 1e6));
      return [Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'), 'repair pause'];
    }
    if (key === 'called' || key === 'prestage') {
      const left = rs && rs.shotClockLeftUs;
      if (!ok(left)) return ['—', 'to stage'];
      const s = Math.ceil(left / 1e6);
      return [Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'), 'to stage'];
    }
    if (key === 'staged') return [rs && ok(rs.treeAt) ? Math.max(0, (rs.treeAt - n) / 1e6).toFixed(2) : '0.00', 'tree'];
    if (key === 'tree' && rs && ok(rs.treeStart)) return [Math.max(0, (n - rs.treeStart) / 1e6).toFixed(3), 'tree'];
    if (key === 'running' && rs) {
      const el = laneIds.map(l => rs.lanes[l] && rs.lanes[l]!.elapsed).filter(ok);
      return [el.length ? (Math.max(...el) / 1e6).toFixed(4) : '0.0000', 'elapsed'];
    }
    if ((key === 'result' || key === 'review') && v) return [v.mov ? fmt(v.mov.us) : '—', v.mov ? 'margin' : DragControl.why(v.reason)];
    if (key === 'red' && rs) {
      const red = laneIds.find(l => rs.lanes[l] && rs.lanes[l]!.red);
      const rt = red ? (v && v.perLane[red] ? v.perLane[red]!.rt : rs.lanes[red]!.rt) : null;
      return [ok(rt) ? fmtRt(rt) : '—', red ? 'RT · ' + (red === 'L' ? 'left' : 'right') : ''];
    }
    return ['—', snap.stepName || ''];
  }
  function stateNow(snap: Snap) {
    const rs = snap.run,
      v = snap.verdict,
      plan = planOf(snap);
    const names = namesOf(plan);
    const vs = (p: typeof plan) =>
      p
        ? laneIds
            .filter(l => p.lanes[l])
            .map(l => `${ses.nameOf(p.lanes[l])} (${l === 'L' ? 'left' : 'right'})`)
            .join(' vs ')
        : '';
    let title = '',
      sub = '';
    // (a stopped run has nothing to accept, unless the director gave it a winner)
    if (v && plan && !(rs && rs.state === 'aborted' && v.reason === 'rerun')) {
      const w = v.winner ? names[v.winner] : '';
      const line = laneIds
        .filter(l => v.perLane[l])
        .map(l => `${fmt(v.perLane[l]!.et)}${v.perLane[l]!.speed ? ' @ ' + speed(v.perLane[l]!.speed!.mmps) : ''}`)
        .join(' vs ');
      title = w ? `${w} wins` : v.reason === 'rerun' ? 'No winner · rerun' : 'No winner';
      sub = (v.mov && w ? 'By ' + fmt(v.mov.us) + ' s · ' : '') + line + (L.review ? '' : ' · Enter saves it');
    } else if (!rs) sub = over() ? '' : plan ? `${vs(plan)} · press C to call them to the lanes` : '';
    else if (rs.state === 'staged' || rs.state === 'armed')
      sub =
        ses.profileFor(plan ? plan.step : null).startBy === 'director'
          ? 'Press Space to start the tree'
          : 'The tree starts by itself, or press Space';
    else if (rs.state === 'tree')
      sub = (L.source && L.source.caps.tree === 'board' ? 'The board runs the tree; ' : '') + 'Abort is the only control';
    else if (rs.state === 'running')
      sub = laneIds
        .filter(l => rs.lanes[l] && rs.lanes[l]!.rt !== null)
        .map(l => `${l === 'L' ? 'Left' : 'Right'} ${fmtRt(rs.lanes[l]!.rt)}`)
        .join(' · ');
    else if (rs.state === 'called' || rs.state === 'prestage')
      sub = L.source && L.source.caps.manual ? 'Type the slip in the lane cards, then press Space' : 'Waiting for the cars to stage';
    const prestaged = rs ? laneIds.filter(l => rs.lanes[l] && rs.lanes[l]!.prestaged) : [];
    const red = rs ? laneIds.find(l => rs.lanes[l] && rs.lanes[l]!.red) || null : null;
    return DragControl.stateOf({
      hold: holdNow(),
      done: over() && !rs,
      rain: rainText(),
      aborted: L.aborted || (!!rs && rs.state === 'aborted'),
      runState: rs ? (v && rs.state !== 'review' ? 'judged' : rs.state) : null,
      prestaged,
      red,
      reason: v ? v.reason : null,
      loser: v ? v.loser : null,
      tree: ses.profileFor(plan ? plan.step : null).tree,
      lanes: plan ? laneIds.filter(l => plan.lanes[l]).length : 2,
      names,
      title: v ? title : over() && !ses.state.done ? 'Race finished' : undefined,
      sub,
      nextTitle: plan
        ? plan.bye
          ? `${ses.nameOf(plan.lanes.L || plan.lanes.R)} · bye run`
          : `${plan.label.split(' · ').slice(-1)[0].replace(/^pair/, 'Pair')} is next`
        : 'No pair left'
    });
  }
  function columnVm(snap: Snap): SF.DragColumnVm {
    const st = ses.state;
    const plan = planOf(snap);
    const p = ses.profileFor(plan ? plan.step : null);
    const pair: [string, string][] = [
      ['Event', st.name || 'Drag race'],
      ['Step', snap.stepName || (st.done ? 'Over' : '')],
      ['Pair', plan ? plan.label.split(' · ').slice(1).join(' · ') : '—'],
      [
        'Profile',
        `${p.name} · ${p.tree === 'pro' ? 'Pro tree ' + (p.proDelayMs / 1000).toFixed(3) : 'Full tree ' + (p.amberMs / 1000).toFixed(3)}`
      ],
      ['Start', p.startBy === 'auto' ? 'Auto-start' : p.startBy === 'countdown' ? 'Countdown' : 'Race director'],
      ['Timing', L.source ? L.source.name : '—']
    ];
    let ladder: SF.DragColumnVm['ladder'] = null;
    if (st.ladder) {
      const Lr = st.ladder;
      const nx = DragEvents.nextPairs(Lr);
      const round = nx.length ? nx[0].round : Lr.rounds;
      ladder = [];
      for (const rnd of [round, round + 1]) {
        if (rnd > Lr.rounds) continue;
        ladder.push({ head: DragEvents.roundName(rnd, Lr.rounds), text: '' });
        for (const pr of Lr.pairs.filter((x: { round: number }) => x.round === rnd)) {
          for (const s of [pr.a, pr.b]) {
            if (!s) {
              ladder.push({ text: rnd === round ? 'Bye' : 'Winner of the round before', cls: 'l' });
              continue;
            }
            const lastEt = Lr.entrants[s.entryId] && Lr.entrants[s.entryId].lastEt;
            ladder.push({
              text: `${s.seed} · ${ses.nameOf(s.entryId)}`,
              et: ok(lastEt) ? fmt(lastEt) : '',
              cls: pr.done ? (pr.winner === s.entryId ? 'w' : 'l') : plan && plan.id === pr.id ? 'now' : '',
              lane: pr.lanes && pr.lanes.R === s.entryId ? 'R' : 'L'
            });
          }
        }
      }
    }
    const ups = snap.upcoming.filter(x => !plan || x.id !== plan.id);
    const pv = (x: (typeof ups)[number]): SF.DragPairVm => ({
      L: x.lanes.L ? ses.nameOf(x.lanes.L) : '',
      R: x.lanes.R ? ses.nameOf(x.lanes.R) : '',
      note: x.bye ? 'bye' : ''
    });
    const tm = (us: number) => {
      const d = new Date(performance.timeOrigin + us / 1000);
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    };
    return {
      labels,
      pair,
      ladder,
      next: [...(plan && !snap.plan ? [plan] : []), ...ups].slice(0, 3).map(pv),
      canSwap: !over() && !!plan && laneIds.length === 2 && !ses.busy() && !waiting(),
      conditions: st.conditions,
      log: snap.log.slice(0, 8).map(x => ({ at: tm(x.at), text: x.text })),
      canUndo: !L.saved && ses.canUndo()
    };
  }
  function runsVm(): SF.DragRunsVm {
    const st = ses.state;
    const tabs = [{ id: 'runs', name: 'Runs' }];
    if (st.steps.includes('qualifying')) tabs.push({ id: 'qual', name: 'Qualifying' });
    if (st.ladder) tabs.push({ id: 'ladder', name: 'Ladder' });
    tabs.push({ id: 'standings', name: 'Standings' });
    const tab = tabs.some(x => x.id === L.tab) ? L.tab : 'runs';
    const nm = (id: string | null | undefined) => (id ? ses.nameOf(id) : '—');
    if (tab === 'qual') {
      const q = ses.qualifying();
      return {
        tab,
        tabs,
        head: ['Pos', 'Racer', 'Best ET', DragFrame.unitHead(unit()), 'RT', 'Passes', ''],
        rows: q.rows.map(x => [
          { text: String(x.pos) },
          { text: nm(x.entryId), cls: 'nm' },
          { text: x.best ? fmt(x.best.et) : '–' },
          { text: x.best ? speed(x.best.speedMmps) : '–' },
          { text: x.best ? fmtRt(x.best.rt) : '–' },
          { text: String(x.passes) },
          { text: x.bump ? 'bump spot' : x.inField ? '' : 'out', cls: x.bump ? 'rl' : '' }
        ])
      };
    }
    if (tab === 'ladder' && st.ladder) {
      const Lr = st.ladder;
      return {
        tab,
        tabs,
        head: ['Round', 'Pair', 'Seat A', 'Seat B', 'Winner', 'Why'],
        rows: Lr.pairs.map((p: any) => [
          // any: a ladder pair (plain JSON of DragEvents)
          { text: DragEvents.roundName(p.round, Lr.rounds) },
          { text: String(p.slot + 1) },
          { text: p.a ? `${p.a.seed} · ${nm(p.a.entryId)}` : 'bye', cls: 'nm' },
          { text: p.b ? `${p.b.seed} · ${nm(p.b.entryId)}` : 'bye', cls: 'nm' },
          { text: p.done ? nm(p.winner) : '' },
          { text: p.reason ? DragControl.why(p.reason) : '' }
        ])
      };
    }
    if (tab === 'standings')
      return {
        tab,
        tabs,
        head: ['Pos', 'Racer', 'Car', 'Best ET', DragFrame.unitHead(unit()), 'Passes', 'Wins'],
        rows: ses.standings().map((x: any) => [
          // any: a standings row
          { text: String(x.pos) },
          { text: x.driverName, cls: 'nm' },
          { text: x.carName },
          { text: fmt(x.bestEtUs) },
          { text: speed(x.bestSpeedMmps) },
          { text: String(x.passes) },
          { text: String(x.wins) }
        ])
      };
    return {
      tab,
      tabs,
      head: ['Pair', 'Left', 'RT', 'ET', DragFrame.unitHead(unit()), 'Right', 'RT', 'ET', DragFrame.unitHead(unit()), 'Result'],
      rows: st.runs.slice(0, 40).map(x => {
        const c = (l: Drag.Lane) => {
          const p = x.per[l];
          return [
            { text: nm(x.lanes[l]), cls: 'nm', lane: l },
            { text: p ? fmtRt(p.rt) : '', cls: p && p.fouls.includes('redLight') ? 'rl' : '' },
            { text: p ? fmt(p.et) : '' },
            { text: p && ok(p.mph) ? speed(U.mphToMmps(p.mph)) : '' }
          ];
        };
        const w = x.winner ? (x.lanes.L === x.winner ? 'Left' : 'Right') : '';
        return [
          { text: runLabel(x), cls: x.rerun ? 'void' : '' },
          ...c('L'),
          ...c('R'),
          {
            text: x.rerun
              ? 'Not counted · run again'
              : w
                ? `${w}${x.reason !== 'faster' ? ' · ' + DragControl.why(x.reason) : ''}${ok(x.movUs) && x.reason !== 'bye' ? ' · ' + fmt(x.movUs) : ''}`
                : DragControl.why(x.reason)
          }
        ];
      })
    };
  }
  // the pair in words ("Round 1 · pair 2"); a pair that was run again says so
  function runLabel(x: { runId: string; pairId: string; label: string }) {
    const all = ses.state.runs; // (newest first)
    const again = all.slice(all.findIndex(y => y.runId === x.runId) + 1).some(y => y.pairId === x.pairId && y.rerun);
    const short = x.label.split(' · ').slice(1).join(' · ') || x.label;
    return short + (again ? ' · rerun' : '');
  }
  function overVm(): SF.DragOverVm {
    const st = ses.state;
    const champ = st.ladder ? DragEvents.champion(st.ladder) : null;
    const rows = ses.standings() as any[]; // any: a standings row
    const good = st.passes.filter(p => !p.invalid && p.result !== 'rerun');
    const low = good.filter(p => ok(p.etUs)).sort((a, b) => a.etUs! - b.etUs!)[0];
    const top = good.filter(p => ok(p.speedMmps)).sort((a, b) => b.speedMmps! - a.speedMmps!)[0];
    const facts: SF.DragOverVm['facts'] = [];
    if (champ && rows[1]) facts.push({ k: 'Runner-up', v: rows[1].driverName, note: rows[1].carName });
    if (low) facts.push({ k: 'Low ET', v: fmt(low.etUs), note: ses.nameOf(low.entryId) });
    if (top) facts.push({ k: 'Top speed', v: `${speed(top.speedMmps)} ${DragFrame.unitName(unit())}`, note: ses.nameOf(top.entryId) });
    facts.push({
      k: 'Passes',
      v: String(st.passes.length),
      note: L.saved ? (L.savedId ? 'Saved' : '') : L.saving ? 'Saving…' : 'Not saved yet'
    });
    return { title: champ ? `${ses.nameOf(champ)} wins the event` : st.done ? 'All pairs are run' : 'Race finished', facts };
  }
  function reviewVm(): SF.DragReviewVm | null {
    const rv = ses.review();
    if (!rv) return null;
    const v = rv.verdict,
      j = rv.judged;
    const lanes = laneIds.filter(l => v.perLane[l] && rv.plan.lanes[l]);
    const nm = (l: Drag.Lane) => ses.nameOf(rv.plan.lanes[l]);
    const changes: SF.DragReviewVm['changes'] = [];
    if (j) {
      for (const l of lanes) {
        const a = (j.perLane[l] && j.perLane[l]!.fouls[0]) || '',
          b = v.perLane[l]!.fouls[0] || '';
        if (a !== b)
          changes.push({ k: 'Foul', who: nm(l), text: `${a ? DragControl.why(a) : 'none'} → ${b ? DragControl.why(b) : 'none'}`, mv: '' });
      }
      if (j.winner !== v.winner || j.reason !== v.reason)
        changes.push({
          k: 'Winner',
          who: v.winner ? nm(v.winner) : 'nobody',
          text: `${j.winner ? nm(j.winner) : 'nobody'} (${DragControl.why(j.reason)}) → ${v.winner ? nm(v.winner) : 'nobody'} (${DragControl.why(v.reason)})`,
          mv: ''
        });
    }
    return {
      kicker: `Director's final check · ${rv.plan.label}`,
      title: 'Finalize ' + rv.plan.label.split(' · ').slice(-1)[0],
      text: 'Check the slip, change a foul or the winner, then accept: the event moves on and the passes are saved with your changes.',
      lanes: lanes.map(l => {
        const p = v.perLane[l]!;
        const e = ses.entry(rv.plan.lanes[l]);
        const f = p.fouls[0];
        return {
          lane: l,
          label: labels[l],
          name: nm(l),
          car: e ? e.car : '',
          badge: v.winner === l ? 'Winner' : v.winner ? 'Runner-up' : '',
          badgeCls: v.winner === l ? 'wnr' : 'q',
          cells: {
            rt: fmtRt(p.rt),
            s60: fmt(p.splits.s60),
            s330: fmt(p.splits.s330),
            et: fmt(p.et),
            mph: p.speed ? speed(p.speed.mmps) : '–',
            unit: unit()
          },
          foul: f === 'noStart' ? 'noShow' : f || '',
          changed: !!(j && j.perLane[l] && (j.perLane[l]!.fouls[0] || '') !== (f || '')),
          pkg: fmt(p.package)
        };
      }),
      winners: [
        ...lanes.map(l => ({ id: l as string, text: `${nm(l)} · ${l === 'L' ? 'left' : 'right'}`, on: v.winner === l && !v.rerun })),
        { id: 'rerun', text: 'No winner · rerun', on: !!v.rerun }
      ],
      reason: `Reason: ${DragControl.why(v.reason)}${v.mov ? ' · margin ' + fmt(v.mov.us) + ' s' + (v.mov.carLengths ? ' (' + v.mov.carLengths.toFixed(1) + ' car lengths)' : '') : ''}${v.notes.length ? ' · ' + v.notes.join(' ') : ''}`,
      changes,
      foot: rv.changed ? 'Your changes are saved with the passes.' : 'As the beams saw it.'
    };
  }
  function toolsHtml() {
    const esc = DragControl.esc;
    const cur = L.source ? L.source.id : '';
    const opts2 = Devices.all()
      .map((d: SF.DragSourceDef) => `<option value="${esc(d.id)}"${d.id === cur ? ' selected' : ''}>${esc(d.name)}</option>`)
      .join('');
    const busy = ses.busy();
    return `<div class="dr-tl"><label class="dr-src">Timing source<select data-dr-src${busy ? ' disabled' : ''}>${opts2}</select></label>${L.source ? `<p class="muted">${esc(L.source.note)}</p>` : ''}${L.source && L.source.connect && !L.source.connected() ? '<button type="button" class="btn" data-dr="connect">Connect…</button>' : ''}<button type="button" class="btn" data-dr="endstep"${busy || ses.state.done ? ' disabled' : ''}>End ${esc(ses.snapshot(nowUs()).stepName || 'this step')} now</button><button type="button" class="btn" data-dr="save"${busy || L.saved || !ses.state.passes.length ? ' disabled' : ''}>Finish and save results</button>${L.rescue ? '<button type="button" class="btn" data-dr="rescue">Save results to a file…</button>' : ''}${L.savedId ? '<button type="button" class="btn" data-dr="dbresults">Open the event in the Database</button>' : ''}<button type="button" class="btn" data-dr="home">Back to Home</button></div>`;
  }
  // the drag frame: what the race screen, the second screen, the phones and the result screens are drawn from
  const club = String((state.settings && state.settings.appName) || '');
  const frame = () => {
    const rec = L.screen ? L.screen.record() : { us: null, name: '' };
    const f = DragFrame.make(ses, {
      labels,
      now: nowUs(),
      speedUnit: unit(),
      source: L.source ? L.source.name : '',
      review: L.review && !!ses.judge(),
      aborted: L.aborted,
      hold: holdCall(),
      rain: rainText(),
      done: over(),
      recordUs: rec.us,
      recordName: rec.name,
      drivers: drivers as unknown as Record<string, unknown>[],
      cars: cars as unknown as Record<string, unknown>[],
      classes: classes as unknown as Record<string, unknown>[],
      teams: teams as unknown as Record<string, unknown>[],
      club
    });
    if (ses.profile.repairPauseMs > 0) f.repair = laneIds.filter(canRepair);
    return f;
  };
  L.frame = frame;
  function paint() {
    if (!L.alive || !host.isConnected || state.tab !== 'race') return; // (parked behind another tab: app.ts paints it again when it is shown)
    const perf = typeof PerfUI !== 'undefined' ? PerfUI.phases() : null,
      began = perf ? performance.now() : 0;
    if (L.screen)
      try {
        L.screen.paint();
      } catch (x) {
        console.error(x); // (the race screen never stops the race)
      }
    if (perf) perf('race screen');
    const snap = ses.snapshot(nowUs());
    const sNow = stateNow(snap);
    const [clock, note] = clockOf(snap, sNow.key);
    const lanesVm = laneIds.map(l => laneVm(l, snap));
    const src = L.source;
    const st = src && L.binding ? L.binding.status() : { text: 'No timing source', tone: 'warn' };
    const esc = DragControl.esc;
    const pills = `<span class="rc-pill ${st.tone === 'warn' ? 'warn' : 'on'}${src && src.id === 'virtual' ? ' sim' : ''}"><i></i>${esc(st.text)}</span>${L.cpFail ? '<span class="rc-pill warn"><i></i>Recovery not saved</span>' : ''}`;
    const race = [ses.state.name, snap.stepName, (planOf(snap) || { label: '' }).label.split(' · ').slice(1).join(' · '), strip.name]
      .filter(Boolean)
      .join(' · ');
    const isOver = sNow.key === 'done';
    const bar = part('bar');
    if (bar) {
      bar.dataset.state = sNow.key;
      bar.style.setProperty('--rc', DragControl.COLOR[sNow.key] || '#8a93a0');
    }
    setHtml(
      part('barin'),
      DragControl.barHtml({
        race,
        state: sNow,
        clock,
        clockNote: note,
        lanes: lanesVm,
        controls: DragControl.controlsOf(sNow.key, {
          manual: !!(src && src.caps.manual),
          canCall: !over(),
          rain: !!rainText(),
          hold: holdNow()?.kind || '',
          saved: L.saved,
          saving: L.saving,
          rescue: !!L.rescue,
          hasResults: !!L.savedId
        }),
        pills,
        msg: L.msg ? esc(L.msg) : ''
      })
    );
    const manual = !!(src && src.caps.manual) && !!ses.run && ['called', 'prestage', 'staged', 'armed'].includes(ses.run.state);
    setHtml(
      part('lanes'),
      isOver ? '' : lanesVm.map((l, i) => DragControl.laneCard(l, { manual, keys: src ? src.caps.keys : 'none', n: i + 1 })).join('')
    );
    for (const [k, v] of Object.entries(L.man)) {
      const inp = host.querySelector(`[data-dr-man="${k}"]`) as HTMLInputElement | null;
      if (inp && inp !== document.activeElement) inp.value = String(v);
    }
    setHtml(part('over'), isOver && !(L.screen && L.screen.shown) ? DragControl.overHtml(overVm()) : '');
    setHtml(part('keys'), isOver ? '' : DragControl.keysHtml({ keys: src ? src.caps.keys : 'none' }));
    setHtml(part('runs'), DragControl.runsHtml(runsVm()));
    let colHtml = DragControl.columnHtml(columnVm(snap));
    if (L.editCond) {
      const c = ses.state.conditions;
      const f = (k: string, label: string, v: unknown, unit: string) =>
        `<label>${label}<input type="text" data-dr-cond="${k}" value="${esc(v ?? '')}">${unit}</label>`;
      colHtml = colHtml.replace(
        '<p>Typed in by hand · saved with every run</p>',
        `<div class="dr-cond">${f('trackC', 'Track', c.trackC, '°C')}${f('airC', 'Air', c.airC, '°C')}${f('humidity', 'Humidity', c.humidity, '%')}${f('prep', 'Prep', c.prep, '')}<button type="button" class="btn primary" data-dr="condsave">Save</button></div>`
      );
    }
    setHtml(part('col'), colHtml);
    const rv = L.review ? reviewVm() : null;
    setHtml(part('review'), rv ? DragControl.reviewHtml(rv) : '');
    setHtml(part('tools'), toolsHtml());
    if (perf) {
      perf('controls and lists');
      PerfUI.noteUpdate(performance.now() - began);
    }
  }
  // the Performance line (App Settings › Performance), and what the report says about this race
  let perfOff = () => {};
  if (typeof PerfUI !== 'undefined') {
    PerfUI.race = () => ({
      name: ses.state.name,
      widgets: host.querySelectorAll('.drs-stage .lw, .canvas.live .lw').length,
      lanes: laneIds.length
    });
    if (state.settings && state.settings.perfLine) perfOff = PerfUI.line(part('perf'));
  }
  L.paint = paint;
  L.repaintNow = paint;
  L.shown = () => paint();
  L.act = act;

  // ---- saving ----
  async function finishAll() {
    if (L.saved || L.saving) return;
    // (a stopped run is not waited for any more: the bar goes on to the results)
    if (ses.run && ses.run.state === 'aborted') ses.clearRun();
    L.aborted = false;
    const passes = ses.state.passes;
    if (!passes.length) {
      L.msg = 'No passes were run, so nothing was saved.';
      L.saved = true;
      if (L.started && api.clearResume) await Promise.resolve(api.clearResume()).catch(() => {});
      return afterChange();
    }
    const date = new Date().toISOString();
    const trackRec = r.track as Record<string, unknown>;
    const session: Record<string, unknown> = {
      saveKey: storageRunId,
      kind: 'drag',
      audioSetId: setup.audioSet || '',
      setupId: setup.id || '',
      setupName: setup.name || '',
      sessionType: opts.kind,
      trackId: trackRec.id,
      trackName: trackRec.name || strip.name,
      date,
      eventId: ses.state.eventId,
      eventName: ses.state.name,
      profileId: profileRec ? profileRec.id : '',
      profileName: profile.name,
      profile: ses.profile,
      strip: ses.strip,
      source: L.source ? { id: L.source.id, name: L.source.name } : null,
      conditions: ses.state.conditions,
      steps: ses.state.steps,
      standings: ses.standings(),
      event: ses.eventRecord({
        setupId: setup.id || '',
        stripId: String(trackRec.id || ''),
        profileId: profileRec ? profileRec.id : '',
        date
      }),
      ...(ses.state.resumed ? { resumed: ses.state.resumed } : {})
    };
    L.saving = true;
    L.msg = 'Saving the results…';
    paint();
    try {
      await checkpoint();
      const id = await api.saveSession(session as SF.NewSession, passes as unknown as SF.NewLap[]);
      L.saved = true;
      L.savedId = id;
      L.saving = false;
      L.rescue = null;
      const cleared = await Promise.resolve(api.clearResume ? api.clearResume() : true).catch(() => false);
      L.msg = `Saved ${passes.length} ${passes.length === 1 ? 'pass' : 'passes'}.${cleared ? '' : ' Its recovery could not be removed: Home may offer it again; choose Delete there.'}`;
    } catch (x) {
      L.saving = false;
      L.rescue = { session, passes };
      L.msg =
        'Could not save the results: ' +
        (x as Error).message +
        ' Nothing is lost: the race stays here; try Finish and save again, or save them to a file.';
    }
    afterChange();
  }
  // the results that could not be saved, as an export file that Import reads back
  async function rescue() {
    const d = L.rescue;
    if (!d || !api.rescueResults) return;
    let res: any; // any: the answer of the main process
    try {
      res = await api.rescueResults(d.session, d.passes, d.session.setupName);
    } catch (x) {
      res = { saved: false, error: (x as Error).message };
    }
    if (res && res.saved) d.file = res.path;
    L.msg =
      res && res.saved
        ? `Saved to ${res.path}. Import it later in App Settings, Import and Export; saving can still be tried again here.`
        : `The file could not be written either: ${(res && res.error) || 'no answer'}.`;
    afterChange();
  }
  async function leaveRace(to = 'home') {
    if (!L.saved && L.rescue && L.rescue.file) {
      // (in a file: the way out when saving keeps failing; the checkpoint stays, so Home offers the race again)
      if (
        !(await Dialog.confirm('Leave the race? Its results are in the file, not in the database.', { ok: 'Leave', cancel: 'Stay here' }))
      )
        return;
    } else if (!L.saved && ses.state.passes.length) {
      if (!(await Dialog.confirm('Save the passes of this race before going back to Home?', { ok: 'Save and leave', cancel: 'Stay here' })))
        return;
      await finishAll();
      if (!L.saved) return;
    } else if (!L.saved && ses.busy()) {
      if (!(await Dialog.confirm('Stop the run and leave the race? The run that is on is not saved.', { ok: 'Leave', danger: true })))
        return;
      if (api.clearResume) await Promise.resolve(api.clearResume()).catch(() => {}); // (left on purpose: Home does not offer it again)
    } else if (!L.saved && L.started && api.clearResume)
      // (only its own recovery: a race that never started may have found the one of an interrupted race, which Home still offers)
      await Promise.resolve(api.clearResume()).catch(() => {});
    L.leave();
    L.alive = false;
    if (api.liveClosed) api.liveClosed(); // (the second screen goes back to Home)
    const savedId = L.savedId;
    state.race = null;
    state.tab = 'home';
    if (to === 'results' && savedId) {
      state.focusSession = savedId;
      state.tab = 'database';
      state.sub = 'results';
    } else if (to === 'setup') state.tab = 'setup';
    raceHost().innerHTML = '';
    render();
  }
  L.finish = finishAll;

  // ---- the buttons and the keys ----
  host.onclick = (ev: MouseEvent) => {
    const b = (ev.target as HTMLElement).closest('[data-dr],[data-dr-tab],[data-dr-win]') as HTMLElement | null;
    if (!b || (b as HTMLButtonElement).disabled) return;
    if (b.dataset.drTab) {
      L.tab = b.dataset.drTab;
      return paint();
    }
    if (b.dataset.drWin) {
      const w = b.dataset.drWin;
      ses.setChange(w === 'rerun' ? { rerun: true } : { winner: w as Drag.Lane, rerun: false });
      return afterChange();
    }
    const a = b.dataset.dr!;
    if (a === 'connect' && L.source && L.source.connect) {
      L.source
        .connect(true)
        .then(() => afterChange())
        .catch((x: Error) => {
          L.msg = 'Could not connect: ' + x.message;
          afterChange();
        });
      return;
    }
    if (a === 'condsave') {
      const c: Record<string, string> = {};
      host
        .querySelectorAll('[data-dr-cond]')
        .forEach((i: Element) => (c[(i as HTMLInputElement).dataset.drCond!] = (i as HTMLInputElement).value));
      if (L.saving) {
        L.msg = SAVING;
        return afterChange();
      }
      if (!ses.setConditions(c)) {
        L.msg = 'A temperature or the humidity is not a number, so it was not changed.';
        return afterChange();
      }
      L.editCond = false;
      checkpoint();
      return afterChange();
    }
    act(a, (b.dataset.lane as Drag.Lane) || undefined, b.dataset.foul);
  };
  const pointer = () => (byKeys = false);
  document.addEventListener('pointerdown', pointer, true);
  host.oninput = (ev: Event) => {
    const i = ev.target as HTMLInputElement;
    if (i.dataset && i.dataset.drMan) L.man[i.dataset.drMan] = i.value;
  };
  host.onchange = (ev: Event) => {
    const i = ev.target as HTMLInputElement;
    if (i.dataset.drFoul) {
      ses.setChange({ fouls: { [i.dataset.drFoul]: (i.value || null) as Drag.LaneFoul | null } });
      i.blur();
      return afterChange();
    }
    if (i.dataset.drDial !== undefined) {
      const v = Number(String(i.value).replace(',', '.'));
      i.blur();
      return setDial(i.dataset.drDial, String(i.value).trim() && Number.isFinite(v) && v > 0 ? Math.round(v * 1e6) : null);
    }
    if (i.dataset.drSrc !== undefined) {
      if (ses.busy()) return;
      const id = i.value;
      Promise.resolve(api.setSettings({ timingHw: id }))
        .then((s: SF.Settings) => {
          state.settings = s || { ...state.settings, timingHw: id };
          bindSource();
          afterChange();
        })
        .catch(() => {});
    }
  };
  const key = (ev: KeyboardEvent) => {
    if (ev.key === 'Tab') byKeys = true;
    if (!L.alive || state.tab !== 'race' || ev.defaultPrevented) return;
    const tgt = ev.target as HTMLElement;
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'SELECT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    const k = ev.key;
    const lane: Drag.Lane | null =
      ev.code === 'Digit1' || ev.code === 'Numpad1' ? 'L' : ev.code === 'Digit2' || ev.code === 'Numpad2' ? 'R' : null;
    // (a key that is held down does its work once, and does not scroll the page or press a button again)
    if (ev.repeat) {
      if (lane || (!ev.ctrlKey && !ev.metaKey && !ev.altKey && /^([crgnfusd ]|Enter|Escape)$/i.test(k))) ev.preventDefault();
      return;
    }
    // (a button that was reached with the Tab key is pressed; after a click with the mouse these two keys stay the shortcuts of the race)
    if ((k === 'Enter' || k === ' ') && byKeys && tgt && tgt.closest && tgt.closest('button,summary,a,[role="button"]')) return;
    let done = true;
    if (lane) {
      if (!laneIds.includes(lane)) return;
      if (ev.shiftKey) act('lanefoul', lane, 'redLight');
      else if (ev.ctrlKey || ev.metaKey) act('lanefoul', lane, 'breakout');
      else if (Date.now() - L.dKey < 1500) {
        L.dKey = 0;
        act('lanefoul', lane, 'deslot');
      } else act('press', lane);
    } else if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    else if (k === 'c' || k === 'C') act('call');
    else if (k === ' ') act('arm');
    else if (k === 'Enter') act('accept');
    else if (k === 'r' || k === 'R') act('rerun');
    else if ((k === 'g' || k === 'G') && holdNow()) act('resume');
    else if (k === 'n' || k === 'N') act('next');
    else if (k === 'f' || k === 'F') act('foul');
    else if (k === 'Escape') act('abort');
    else if (k === 'u' || k === 'U') act('undo');
    else if ((k === 's' || k === 'S') && over()) act('setup');
    else if (k === 's' || k === 'S') act('swap');
    else if (k === 'd' || k === 'D') L.dKey = Date.now();
    else done = false;
    if (done) ev.preventDefault();
  };
  document.addEventListener('keydown', key);
  const ticker = setInterval(() => {
    watchSource();
    if (!L.alive) return;
    if (performance.now() - rainLook > 1000) {
      rainLook = performance.now();
      checkRain();
    }
    if (ses.run && ['called', 'prestage', 'staged', 'armed', 'tree', 'running'].includes(ses.run.state)) {
      // (ten seconds left on the shot clock, when it is long enough to be a warning)
      if (!L.clockSaid && ses.profile.shotClockMs >= 20000 && BEFORE.includes(ses.run.state)) {
        const snap = ses.run.snapshot(nowUs());
        if (snap.shotClockLeftUs !== null && snap.shotClockLeftUs <= 10e6 && !DragCalls.quiet(snap)) {
          L.clockSaid = true;
          say('dragclock', { driver: '' });
        }
      }
      paint();
    }
    if (L.screen) L.screen.publish(); // (it only sends what changed, and a sign of life once a second)
  }, 50);
  L.leave = () => {
    perfOff();
    if (typeof PerfUI !== 'undefined') PerfUI.race = null;
    if (L.screen) L.screen.leave();
    clearInterval(ticker);
    lamps.off();
    clearTimeout(L.timer);
    document.removeEventListener('keydown', key);
    document.removeEventListener('pointerdown', pointer, true);
    dropCuts();
    stayAwake(false);
    stopTalk();
    if (ses.busy())
      try {
        dispatch(ses.abort(nowUs(), 'left the race'));
      } catch (x) {
        console.error(x);
      }
    unbindSource();
    host.onclick = host.oninput = host.onchange = null;
  };
  // a dial-in from the lane card, the Race Director page or a racer's phone
  function setDial(id: string, us: number | null, from = '') {
    if (L.saving) {
      L.msg = SAVING;
      return afterChange();
    }
    ses.setDial(id, us);
    if (from) ses.log(nowUs(), `Dial-in of ${ses.nameOf(id)}: ${us === null ? 'none' : fmt(us)} (${from}).`);
    checkpoint();
    afterChange();
  }
  bindSource();
  // the lamp board, when there is one: a copy of the tree on the screen and the win lights (lampboard.ts)
  const lamps = LampBoard.bindRace(
    () => {
      const run = ses.run;
      if (!run) return null;
      const s = run.snapshot(nowUs());
      return {
        L: s.lanes.L && s.lanes.L.bulbs,
        R: s.lanes.R && s.lanes.R.bulbs,
        win: L.lastJudged === run && L.lamp ? [L.lamp] : [],
        tree: ['armed', 'tree', 'running'].includes(run.state)
      };
    },
    gone => {
      // (what happened to the timing is said first; the status light shows the lamp board as well)
      if (L.linkFault || (ses.run && ['tree', 'running'].includes(ses.run.state))) return;
      L.msg = gone ? 'The lamp board lost its connection. The race goes on without its lamps.' : 'The lamp board is connected again.';
      paint();
    }
  );
  L.screen = DragScreen.create({
    el: part('screen')!,
    big: part('big')!,
    ses,
    raceId: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), // (a new one for every window, so a message of the race before never fits)
    L,
    frame,
    setup,
    layouts: layouts as unknown as SF.Layout[],
    imageSets,
    teams: teams as unknown as SF.Team[],
    cars: cars as unknown as Record<string, unknown>[],
    drivers: drivers as unknown as Record<string, unknown>[],
    classes: classes as unknown as Record<string, unknown>[],
    labels,
    act,
    dial: setDial,
    changed: () => afterChange()
  });
  if (resumed && resumed.fresh)
    ses.state.resumed = 0; // (an event that was planned under Race Setup › Events and starts now)
  else if (resumed) {
    ses.log(nowUs(), 'Resumed after an interruption: the pair that was on is called again.');
    L.msg = 'The race was brought back. The run that was on when it stopped is not kept: call the pair again.';
  }
  if (opts.askConditions && (!resumed || (resumed.fresh && ses.state.conditions.trackC === null))) L.editCond = true;
  stopTalk(); // (a new race: nothing of the one before is still said)
  if (typeof Sound !== 'undefined' && Sound.resetCool) Sound.resetCool();
  if (resumed && !resumed.fresh) checkpoint();
  afterChange();
}
