// SlotForge Stage: the timing sources of a drag race, each registered in the device list (devices.ts). Every source turns what it sees into the
// engine's events on the app clock (µs, performance.now() × 1000): beam edges ({ type: 'sensor', ev }) and the real green of a lane ({ type:
// 'green' }), and does what the run asks (Drag.Command: tree, treeAbort, power, win, state).
//
// - stage: the SlotForge Stage board over Web Serial (stagelink.ts, docs/slotforge-stage/PROTOCOL.md). The board runs the tree (TREE with the
//   profile's mode, amber time, Pro delay, handicap offsets, ambers that stay lit, the leave beam, relay launch and power at green), switches lane
//   power (P), launch relays (LAUNCH) and the win lights (W), and stamps every beam edge in µs. Board µs map to the app clock with one offset per run
//   (latched at the first edge after the call, from the link's tick clock), so differences of board times stay exact. The board says when its tree
//   started (TS): from that every lane gets the green it has or would have had (dueGreens), so a red light's reaction time is exact too, also when both
//   lanes are red. The real green (G) replaces it. A board that sends no TS leaves the app's computed green, moved with the other lane's G (run.ts).
// - virtual: the same protocol against the virtual board (stagesim.ts): the demo without hardware. Its cars stage by themselves when staging opens and
//   run with the figures of their car (carFor) when the board starts the tree.
// - trackmate: the lap interface, ET only (the DragPro drag units are trackmatedrag.ts): the app runs the tree, the cars count as staged when staging opens, the
//   leave is the green (no RT) and the TrackMate's lane sensors are the finish. The ET is from the green, so it includes the reaction time.
// - plugin: plugin timing with the v1 timing contract: its lane inputs are finish beams, as TrackMate (a v2-drag contract with beam roles is to come).
// - treeonly: the app's tree on screen; keys 1 / 2 (or a foot switch that types them) are the launch of lane L / R: RT practice, no ET.
// - manual: typed slips: the director types RT, ET and speed per lane; they go through the engine as the beam edges they mean.
// - judge: the app's tree; keys 1 / 2 at the finish line are the finish of lane L / R (ET from the green, no RT).
const DragSourcesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const LANES: Drag.Lane[] = ['L', 'R'];
  const nowUs = () => Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 1000);
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const K = () => root.StageLink;
  const St = () => root.DragStrip as typeof DragStripLib;
  const STAGING = ['prestage', 'stage', 'start', 'guard'];

  // a port that is open while nothing comes in (another device, no power): said once when it begins and when it ends
  function watchSilence(link: any, ctx: SF.DragBindContext, name: string) {
    // any: a StageLink or Trackmate link
    let was = false;
    const t = setInterval(() => {
      const now = !!link.silent();
      if (now === was) return;
      was = now;
      ctx.emit({
        type: 'fault',
        text: now
          ? `The ${name} does not answer, so nothing is timed. Is its power on, and is this the right port?`
          : `The ${name} answers again.`
      });
    }, 500);
    if (typeof (t as any).unref === 'function') (t as any).unref(); // any: Node's timer has unref(), the page's is a number
    return () => clearInterval(t);
  }

  // ---- the board link (stage and virtual) ----
  function boardBinding(
    link: any,
    ctx: SF.DragBindContext,
    o: { sim?: any; name: string; later?: (ms: number, f: () => void) => void }
  ): SF.DragBinding {
    // any: a StageLink link and a StageSim board (their methods are added at run time)
    let off: number | null = null;
    // the TREE that was sent: its options until the board's TS answers it, then 'on' until the app stops it or calls the next pair
    let tree: any = null; // any: StageLink TreeOpts
    let treeOn = false;
    // the board dropped out (cable, restart, safe state, a tree it did not start) after the tree was sent: this run switches nothing on any more, or the
    // power at green would come on by itself on a board that is back without a tree. The next call clears it
    let lost = false;
    const drop = () => {
      if (tree || treeOn) lost = true;
      tree = null;
      treeOn = false;
    };
    const fault = (text: string) => ctx.emit({ type: 'fault', text });
    const map = (boardUs: number) => {
      if (off === null) {
        const pc = link.toPc(boardUs);
        off = Math.round((pc === null ? nowUs() / 1000 : pc) * 1000) - boardUs;
      }
      return boardUs + off;
    };
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = o.later || ((ms: number, f: () => void) => void timers.push(setTimeout(f, ms)));
    const forced: Partial<Record<Drag.Lane, { rtMs?: number; etMs?: number; noShow?: boolean }>> = {};
    let treeLanes: Drag.Lane[] = [];
    const unsub = link.on((e: any) => {
      // any: a link event (its fields depend on its type)
      if (e.type === 'edge' && ctx.lanes().includes(e.lane))
        ctx.emit({ type: 'sensor', ev: { lane: e.lane, role: e.role, edge: e.edge, us: map(e.boardUs) } });
      else if (e.type === 'green' && ctx.lanes().includes(e.lane)) ctx.emit({ type: 'green', lane: e.lane, us: map(e.boardUs) });
      else if (e.type === 'treeStart') {
        if (!tree) return; // (not this race's tree: a test on the Timing Hardware page)
        const opts = tree;
        tree = null;
        treeOn = true;
        for (const l of treeLanes) {
          const due = K().greenDueUs(opts, l);
          if (due !== null) ctx.emit({ type: 'green', lane: l, us: map(e.boardUs + due) });
        }
        if (!o.sim) return;
        // the virtual cars go: reaction and ET from their car (a forced figure first)
        for (const l of treeLanes) {
          const f = forced[l],
            car = ctx.carFor(l) || { etMs: 1100, rtMs: 60, redChance: 0 };
          if (f && f.noShow) continue;
          let rt = f && ok(f.rtMs) ? f.rtMs : car.rtMs + (Math.random() - 0.5) * 30;
          if (!(f && ok(f.rtMs)) && car.redChance && Math.random() < car.redChance) rt = -(5 + Math.random() * 30);
          const et = f && ok(f.etMs) ? f.etMs : car.etMs + (Math.random() - 0.5) * 12;
          delete forced[l];
          // the car passes every beam where this strip has it, on the curve of the drag simulator (sim.ts): so the splits and the trap speed fit the ET
          const S = St(),
            s = ctx.strip(),
            fin = S.posOf(s, l, 'finish') || S.timedMm(s),
            times: Record<string, number> = {};
          for (const b of S.beamsOf(s, l)) if (S.isTimed(b.role)) times[b.role] = et * Math.pow(Math.max(0, b.posMm) / fin, 0.43);
          o.sim.car(l, {
            reactionMs: Math.round(rt * 10) / 10,
            etMs: Math.round(et * 10) / 10,
            times: { ...times, finish: Math.round(et * 10) / 10 }
          });
        }
      } else if (e.type === 'treeAbort') {
        if (treeOn)
          fault('The board stopped the tree (its safe state, the stop button, or another page). Abort the run and call the pair again.');
        drop();
      } else if (e.type === 'restart') {
        off = null; // (a new board clock: the old offset would put every edge at the wrong time)
        if (tree || treeOn || lost)
          fault('The board restarted during the run: its tree and the lane power are off. Abort the run and call the pair again.');
        drop();
      } else if (e.type === 'notSent') {
        if (/^TREE/i.test(e.text)) drop();
        fault(
          'The board did not answer, so nothing was switched on (' + e.text.split(' ')[0] + '). Abort the run and call the pair again.'
        );
      } else if (e.type === 'button') {
        if (e.on) ctx.emit({ type: 'button', button: e.button });
      } else if (e.type === 'stopped') {
        ctx.emit({ type: 'stopped', on: e.on });
      } else if (e.type === 'message') {
        if (/^refused: stop button still/.test(e.text)) fault('The stop button is still pressed. Let it go first, then press Continue.');
        const lines = /(edges|lines) lost/.test(e.text);
        if (tree && /^(refused|damaged)/.test(e.text)) {
          drop();
          fault('The board did not start the tree (' + e.text + '). Abort the run and call the pair again.');
        } else if ((tree || treeOn) && lines)
          fault(
            'The board had more beam changes than it could keep or send, so a time of this run may be missing. Look at the run before you accept it.'
          );
      } else if (e.type === 'lost') {
        // (a few lines: the board sends its last events again and nothing is missing. More: a beam may be gone for good)
        if ((tree || treeOn) && !e.sure)
          fault(
            'Part of what the board sent did not arrive, so a time of this run may be missing. Check the USB cable, then run the pair again.'
          );
      } else if (e.type === 'noise') {
        if (e.on && ctx.lanes().includes(e.lane))
          fault(
            `The ${K().IN_ROLES.find((r: { key: string }) => r.key === e.role).label} of the ${e.lane === 'L' ? 'left' : 'right'} lane keeps switching. Check its sensor and its wire: this lane's times cannot be trusted until it stops.`
          );
      } else if (e.type === 'hello' || e.type === 'safe' || e.type === 'state' || e.type === 'layout') ctx.emit({ type: 'status' });
    });
    const unstat = link.onStatus((on: boolean) => {
      if (!on) drop();
      ctx.emit({ type: 'status' });
    });
    // (the wire finder of the Timing Hardware page is never on in a race: it pulls up the free pins)
    if (link.connected) link.send(K().C.finder(false));
    const unsilent = o.sim ? () => {} : watchSilence(link, ctx, 'board');
    // no lane has a power relay: a car that went on red then drives on to the finish. The pins of the board, or those kept in the app until they are read
    const noPower = () => {
      const kept = settingsNow().stageBoard,
        lay = link.layoutRead ? link.layout : !o.sim && kept && kept.layout && K().boardOf(kept.type) === link.board() ? kept.layout : null;
      return !!lay && LANES.every(l => !(lay.outputs && lay.outputs[l] && lay.outputs[l].power));
    };
    const prof = () => ctx.profile();
    function send(cmd: Drag.Command) {
      const C = K().C;
      if (cmd.cmd === 'state') {
        if (['finished', 'review', 'judged', 'aborted'].includes(cmd.state)) {
          tree = null;
          treeOn = false;
        }
        if (cmd.state === 'called') {
          off = null;
          tree = null;
          treeOn = lost = false;
          link.send(C.treeClear());
          if (o.sim) for (const l of LANES) for (const r of STAGING) if (link.beams[l] && link.beams[l][r]) o.sim.beam(l, r, false);
        }
        if (cmd.state === 'prestage') {
          // the beams already blocked when staging opens (a car that was staged before) count from now
          const t = nowUs();
          for (const l of ctx.lanes())
            for (const r of STAGING)
              if (link.beams[l] && link.beams[l][r])
                ctx.emit({ type: 'sensor', ev: { lane: l, role: r as Drag.Role, edge: 'block', us: t } });
          if (o.sim)
            for (const l of ctx.lanes()) {
              if (forced[l] && forced[l]!.noShow) continue;
              later(300 + Math.random() * 1200, () => o.sim.stageCar(l));
            }
        }
        return;
      }
      if (cmd.cmd === 'tree') {
        const p = prof();
        treeLanes = LANES.filter(l => ok(cmd.greens[l]));
        const offset: Partial<Record<Drag.Lane, number | null>> = {};
        for (const l of LANES) offset[l] = treeLanes.includes(l) ? cmd.schedule[l].offsetUs : null;
        tree = {
          mode: p.tree,
          amberMs: p.amberMs,
          proDelayMs: p.proDelayMs,
          offsetUs: offset,
          ambersStayLit: p.ambersStayLit,
          leave: p.etStart === 'prestageRelease' ? 'prestage' : p.etStart === 'startTrigger' ? 'start' : 'stage',
          launch: cmd.relay ? treeLanes : [],
          powerAtGreen: p.powerOn === 'atGreen' ? treeLanes : []
        };
        treeOn = false;
        link.send(C.tree(tree));
      } else if (cmd.cmd === 'treeAbort') {
        tree = null;
        treeOn = false;
        link.send(C.treeAbort());
      } else if (cmd.cmd === 'power') {
        if (!cmd.on || !lost) link.send(C.power([cmd.lane], cmd.on));
      } else if (cmd.cmd === 'win') link.send(C.win(cmd.lane ? [cmd.lane] : []));
    }
    return {
      send,
      off() {
        unsub();
        unstat();
        unsilent();
        timers.forEach(clearTimeout);
      },
      status: () =>
        link.connected
          ? link.safe
            ? { text: o.name + ' · safe state', tone: 'warn' }
            : !o.sim && link.silent()
              ? { text: o.name + ' · no answer', tone: 'warn' }
              : { text: o.name + (link.version ? ' · v' + link.version.version : ''), tone: 'on' }
          : { text: o.name + ' · not connected', tone: 'warn' },
      force(f) {
        forced[f.lane] = { rtMs: f.rtMs, etMs: f.etMs, noShow: f.noShow };
      },
      info: () => ({
        id: o.sim ? 'virtual' : 'stage',
        fw: link.version ? link.version.version : null,
        board: link.board(),
        ...(noPower() ? { power: false } : {})
      }),
      stopped: () => link.stopped,
      resume() {
        if (link.pressed.stop) return false;
        link.send(K().C.resume());
        return true;
      }
    };
  }

  // ---- the board over Web Serial ----
  const board: any = { link: null, port: null, writer: null, reader: null, ka: null, connecting: null, turn: 0 }; // any: the open port and its streams
  const boardLink = () => (board.link = board.link || K().createLink());
  // which of the ports is the board: the one device that is remembered (settings.stageDevice). Every port of the computer is in the list, so
  // nothing is guessed: not remembered, or two of the same kind (two CH340 boards), and the person is asked
  function rememberedPort(ports: any[], dev: { vid?: number; pid?: number } | null | undefined) {
    // any: Web Serial ports
    if (!dev || dev.vid === undefined) return null;
    const mine = ports.filter(p => {
      const i = p.getInfo ? p.getInfo() : {};
      return i.usbVendorId === dev.vid && i.usbProductId === dev.pid;
    });
    return mine.length === 1 ? mine[0] : null;
  }
  // the same, next to a lamp board that may have the same USB numbers: that one is never taken (lampboard.ts)
  const findPort = (ports: any[], dev: { vid?: number; pid?: number } | null | undefined, id: string): Promise<any> =>
    // any: as above
    root.LampBoard && settingsNow().lampDevice ? root.LampBoard.timingPort(ports, dev, id) : Promise.resolve(rememberedPort(ports, dev));
  const settingsNow = (): any => (typeof state !== 'undefined' && state && state.settings) || {}; // any: the settings, or none (a test)
  // one attempt at a time: asking two boards which is which takes a few seconds (findPort), and a second one would find the port in use
  function boardConnect(force: boolean | 'choose' = false, given: any = null, since = Date.now()): Promise<boolean> {
    // any: a Web Serial port that was found (hwdetect.ts)
    if (boardLink().connected) return Promise.resolve(true);
    const pending: Promise<boolean> | null = board.connecting;
    if (pending && force !== 'choose')
      return force || given ? pending.catch(() => false).then(on => on || boardConnect(force, given, since)) : pending;
    const turn = ++board.turn;
    const p: Promise<boolean> = boardOpen(force, given, since, () => board.turn === turn).finally(() => {
      if (board.connecting === p) board.connecting = null;
    });
    board.connecting = p;
    return p;
  }
  async function boardOpen(force: boolean | 'choose', given: any, since: number, mine: () => boolean) {
    // any: as above
    const link = boardLink(),
      LB = root.LampBoard;
    const serial = typeof navigator !== 'undefined' ? (navigator as any).serial : null; // any: Web Serial (Electron)
    if (!serial) return false;
    let port = given || (force === 'choose' ? null : await findPort(await serial.getPorts(), settingsNow().stageDevice, 'stage'));
    if (!mine()) return false;
    const asked = !port && !!force;
    if (asked)
      try {
        port = await (LB ? LB.askPort(serial, since) : serial.requestPort());
      } catch (x) {
        if ((x as Error).name !== 'NotFoundError') throw x; // (NotFoundError: Cancel)
      }
    if (!port) return false;
    if (LB) {
      await LB.finder.idle();
      if (LB.openPort() === port || LB.finder.kind(port) === 'lamps') throw new Error('that port is your lamp board');
    }
    if (!mine()) return false;
    await port.open({ baudRate: K().BAUD });
    if (!mine()) {
      await port.close();
      return false;
    }
    board.port = port;
    const info = port.getInfo ? port.getInfo() : {};
    if (asked && info.usbVendorId !== undefined && typeof api !== 'undefined' && api.setSettings)
      Promise.resolve(api.setSettings({ stageDevice: { vid: info.usbVendorId, pid: info.usbProductId, at: new Date().toISOString() } }))
        .then((s: SF.Settings) => {
          if (s && typeof state !== 'undefined') state.settings = s;
        })
        .catch(() => {}); // (not remembered then: it is asked again next time)
    board.writer = port.writable.getWriter();
    const writer = board.writer;
    link.setSender((b: Uint8Array) => {
      Promise.resolve(writer.write(b)).catch(() => {}); // (the port went away: the read loop says so)
    });
    link.setGuard(true);
    link.setConnected(true);
    // the first keep-alive at once (it waits until the board is heard): from then on the board goes to its safe state when the app goes silent, so no
    // relay is ever switched on without that watch. '?' for a board that does not reset when its port opens (an ESP32): it says no HELLO by itself
    link.send(K().C.keepalive());
    link.send(K().C.hello());
    link.send(K().C.dump()); // (its pins: a race wants to know whether the lanes have a power relay)
    board.ka = setInterval(() => link.connected && link.send(K().C.keepalive()), K().KEEPALIVE_MS);
    (async () => {
      // a break, a framing error or a full buffer ends the stream but not the port: port.readable is then a new stream; it is null when the port is gone
      let ended = false;
      while (!ended && board.port === port && port.readable) {
        const reader = (board.reader = port.readable.getReader());
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) {
              ended = true;
              break;
            }
            if (value) link.feed(value);
          }
        } catch {
          /* a line error, or the port went away */
        }
        try {
          reader.releaseLock();
        } catch {
          /* already released */
        }
      }
      if (board.port !== port) return; // (closed by boardClose, perhaps already open again)
      await boardClose();
    })();
    return true;
  }
  async function boardClose() {
    board.turn++;
    const link = boardLink(),
      { port, reader, writer } = board;
    clearInterval(board.ka);
    board.port = board.reader = board.writer = null;
    link.setConnected(false);
    // (each on its own: a stream that is already gone does not leave the port open, which would make the next connect fail)
    for (const f of [
      () => reader && reader.cancel(),
      () => reader && reader.releaseLock(),
      () => writer && writer.releaseLock(),
      () => port && port.close()
    ])
      try {
        await f();
      } catch {
        /* already closed */
      }
  }

  // ---- the virtual board ----
  const virt: any = { sim: null, link: null, timer: null, ka: null }; // any: the virtual board and its link
  function virtualStart() {
    if (virt.link && virt.link.connected) return virt;
    const SimLib = root.StageSim;
    virt.sim = SimLib.createSim({ board: 'mega', layout: K().layout('mega') });
    virt.link = K().createLink({ board: 'mega' });
    virt.sim.onData((b: Uint8Array) => virt.link.feed(b));
    virt.link.setSender((b: Uint8Array) => virt.sim.write(b));
    virt.link.setConnected(true);
    virt.sim.start();
    virt.timer = setInterval(() => virt.sim.tick(), 5);
    virt.link.send(K().C.keepalive());
    virt.ka = setInterval(() => virt.link.send(K().C.keepalive()), 1000);
    return virt;
  }
  function virtualStop() {
    if (virt.timer) clearInterval(virt.timer);
    if (virt.ka) clearInterval(virt.ka);
    if (virt.link) virt.link.setConnected(false);
    virt.timer = virt.ka = null;
  }

  // ---- the app's own tree (the sources without a board) ----
  // staging: the cars count as staged when staging opens; leave: at the green (or a key); greens: from the run's tree command
  function appBinding(
    ctx: SF.DragBindContext,
    o: {
      name: string;
      leaveAtGreen: boolean;
      finishKeys?: boolean;
      launchKeys?: boolean;
      manual?: boolean;
      finishFrom?: (cb: (lane: Drag.Lane, us: number) => void) => () => void;
      connected?: () => boolean;
      silent?: () => boolean;
    }
  ): SF.DragBinding {
    let greens: Partial<Record<Drag.Lane, number>> = {};
    const timers: ReturnType<typeof setTimeout>[] = [];
    const strip = () => ctx.strip();
    // (an event may say what was not measured: run.ts Extra)
    const emit = (ev: DragRunEvent) => ctx.emit({ type: 'sensor', ev });
    // the leave at one moment: whichever beam the rules start the ET from, there is only one time for it
    const leaveEdges = (l: Drag.Lane, us: number, noRt = false) => {
      const s = strip(),
        S = St();
      const out: DragRunEvent[] = [];
      if (S.has(s, l, 'prestage') && S.prestageRole(s, l)) out.push({ lane: l, role: 'prestage', edge: 'clear', us });
      if (S.has(s, l, 'start') && S.stageRole(s, l) !== 'start') out.push({ lane: l, role: 'start', edge: 'block', us });
      const st = S.stageRole(s, l);
      if (st) out.push({ lane: l, role: st, edge: 'clear', us });
      return noRt ? out.map(e => ({ ...e, noRt })) : out;
    };
    // the finish of a lane; mph: the real speed that was given (none: the run has no speed); noEt: only the order counts, there is no ET
    const finishEdges = (l: Drag.Lane, us: number, mph?: number | null, noEt = false): DragRunEvent[] => {
      const s = strip(),
        S = St();
      const out: DragRunEvent[] = [];
      const mmps = ok(mph) && mph > 0 ? (mph * 1609344) / 3600 : null;
      if (mmps && S.has(s, l, 'trapIn')) {
        const mm = S.between(s, l, 'trapIn', 'finish');
        if (mm) out.push({ lane: l, role: 'trapIn', edge: 'block', us: us - Math.round((mm / mmps) * 1e6) });
      }
      const block = mmps && s.carLengthMm > 0 ? Math.round((s.carLengthMm / mmps) * 1e6) : 20000; // (as long as the car takes to pass)
      out.push(
        { lane: l, role: 'finish', edge: 'block', us, speedMmps: mmps, noEt },
        { lane: l, role: 'finish', edge: 'clear', us: us + block }
      );
      return out;
    };
    const unfinish = o.finishFrom
      ? o.finishFrom((lane, us) => {
          if (ok(greens[lane])) finishEdges(lane, us).forEach(emit);
        })
      : () => {};
    const leftAt: Partial<Record<Drag.Lane, number>> = {};
    function send(cmd: Drag.Command) {
      if (cmd.cmd === 'state' && cmd.state === 'called') greens = {};
      if (cmd.cmd === 'state' && cmd.state === 'prestage') {
        const t = nowUs(),
          s = strip(),
          S = St();
        for (const l of ctx.lanes()) {
          const pre = S.prestageRole(s, l),
            st = S.stageRole(s, l);
          if (pre) emit({ lane: l, role: pre, edge: 'block', us: t });
          if (st) emit({ lane: l, role: st, edge: 'block', us: t + 1000 });
        }
      }
      if (cmd.cmd === 'tree') {
        greens = { ...cmd.greens };
        for (const l of LANES) delete leftAt[l];
        if (o.leaveAtGreen)
          for (const l of LANES) {
            const g = greens[l];
            if (!ok(g)) continue;
            timers.push(setTimeout(() => leaveEdges(l, g).forEach(emit), Math.max(0, (g - nowUs()) / 1000)));
          }
      }
    }
    return {
      send,
      off() {
        unfinish();
        timers.forEach(clearTimeout);
      },
      status: () =>
        o.connected && !o.connected()
          ? { text: o.name + ' · not connected', tone: 'warn' }
          : o.silent && o.silent()
            ? { text: o.name + ' · no answer', tone: 'warn' }
            : { text: o.name, tone: 'on' },
      press(lane, t) {
        if (!ok(greens[lane])) return false;
        if (o.launchKeys) {
          if (ok(leftAt[lane])) return false;
          leftAt[lane] = t;
          leaveEdges(lane, t).forEach(emit);
          // no finish beam: the lane is done about a second later, without an ET. Both lanes from the same moment plus their reaction time, so the better
          // reaction time comes first, also when a handicap gives them different greens
          const from = Math.max(...LANES.map(l => greens[l]).filter(ok)) + 1000000;
          finishEdges(lane, from + t - greens[lane]!, null, true).forEach(emit);
          return true;
        }
        if (o.finishKeys) {
          finishEdges(lane, t).forEach(emit);
          return true;
        }
        return false;
      },
      manual: o.manual
        ? (values, _t) => {
            const evs: DragRunEvent[] = [];
            for (const l of LANES) {
              const v = values[l],
                g = greens[l];
              if (!v || !ok(g)) continue;
              const rt = ok(v.rt) ? Math.round(v.rt) : 0;
              evs.push(...leaveEdges(l, g + rt, !ok(v.rt)));
              if (ok(v.et) && v.et > 0) evs.push(...finishEdges(l, g + rt + Math.round(v.et), v.mph));
            }
            evs.sort((a, b) => a.us - b.us).forEach(emit);
            return evs.length > 0;
          }
        : undefined,
      info: () => ({ id: o.name })
    };
  }

  // a lane sensor (lane 0 / 1 of TrackMate or a plugin input) as a finish of L / R; laneOf: the lane a sensor counts for, when that can be chosen
  const sensorFinish =
    (link: any, laneOf: (sensor: number) => number = n => n) =>
    (cb: (lane: Drag.Lane, us: number) => void) => {
      // any: a Trackmate or DigitalInputs link
      if (!link || typeof link.onSensor !== 'function') return () => {};
      return link.onSensor((s: { lane: number; on: boolean; at: number }) => {
        const lane = LANES[laneOf(s.lane)];
        if (s.on && lane) cb(lane, Math.round(s.at * 1000));
      });
    };

  const caps = (c: Partial<SF.DragSourceCaps>): SF.DragSourceCaps => ({
    tree: 'app',
    beams: false,
    rt: false,
    et: true,
    keys: 'none',
    manual: false,
    autoStage: true,
    ...c
  });
  const SOURCES: SF.DragSourceDef[] = [
    {
      id: 'stage',
      name: 'SlotForge Stage board',
      sub: 'Arduino Mega, Uno, Nano or ESP32 with the SlotForge Stage sketch: beams, tree, win lights and lane power',
      note: 'The board runs the tree and times every beam in microseconds.',
      caps: caps({ tree: 'board', beams: true, rt: true, autoStage: false }),
      connected: () => !!(board.link && board.link.connected),
      connect: boardConnect,
      close: boardClose,
      bind: ctx => boardBinding(boardLink(), ctx, { name: 'Stage board' })
    },
    {
      id: 'virtual',
      name: 'Virtual strip (demo)',
      sub: 'A simulated SlotForge Stage board with cars that stage and run by themselves',
      note: 'No hardware: simulated cars run with the figures of their car.',
      caps: caps({ tree: 'board', beams: true, rt: true, autoStage: false }),
      connected: () => true,
      connect: async () => {
        virtualStart();
        return true;
      },
      close: async () => virtualStop(),
      bind: ctx => {
        const v = virtualStart();
        return boardBinding(v.link, ctx, { sim: v.sim, name: 'Virtual strip' });
      }
    },
    {
      id: 'trackmate',
      name: 'TrackMate lap interface (ET only)',
      sub: 'The TrackMate lane sensors as the finish beams; the app runs the tree',
      note: 'The lap interface has no staging beams, so no reaction time: the ET runs from the green. A DragPro unit has its own entry.',
      caps: caps({}),
      connected: () => !!(root.Trackmate && root.Trackmate.link && root.Trackmate.link.connected),
      bind: ctx => {
        const link = root.Trackmate && root.Trackmate.link;
        // its call button (W) stops the race; the relay hangs on the app, so it only works while the app runs
        const quiet =
          link && link.on ? link.on((e: { type: string }) => e.type === 'call' && ctx.emit({ type: 'button', button: 'stop' })) : null;
        const b = appBinding(ctx, {
          name: 'TrackMate',
          leaveAtGreen: true,
          finishFrom: sensorFinish(root.Trackmate && root.Trackmate.link, n => root.Trackmate.laneMap(settingsNow().tmLaneMap)[n]),
          connected: () => !!(root.Trackmate && root.Trackmate.link && root.Trackmate.link.connected),
          silent: () => !!(link && link.silent && link.silent())
        });
        const unsilent = link && link.silent ? watchSilence(link, ctx, 'TrackMate') : () => {};
        return {
          ...b,
          off() {
            if (typeof quiet === 'function') quiet();
            unsilent();
            b.off();
          }
        };
      }
    },
    {
      id: 'plugin',
      name: 'Plugin timing (ET only)',
      sub: 'A timing plugin: its lane 1 and 2 inputs are the finish beams; the app runs the tree',
      note: 'The timing plugin contract has lane inputs only (v1): they are the finish beams. A drag contract with beam roles is still to come.',
      caps: caps({}),
      connected: () => !!(root.pt && root.pt.link && root.pt.link.connected),
      bind: ctx =>
        appBinding(ctx, {
          name: 'Plugin timing',
          leaveAtGreen: true,
          finishFrom: sensorFinish(root.pt && root.pt.link),
          connected: () => !!(root.pt && root.pt.link && root.pt.link.connected)
        })
    },
    {
      id: 'treeonly',
      name: 'Tree only (keys)',
      sub: 'The tree on screen; keys 1 and 2, or a foot switch, launch the left and right car',
      note: 'Reaction time practice: no finish beams, so no ET.',
      caps: caps({ rt: true, et: false, keys: 'launch' }),
      connected: () => true,
      bind: ctx => appBinding(ctx, { name: 'Tree only', leaveAtGreen: false, launchKeys: true })
    },
    {
      id: 'manual',
      name: 'Manual entry',
      sub: 'Type the time slip of every run: reaction time, ET and speed per lane',
      note: 'The figures are typed: the app judges them as if the beams had seen them.',
      caps: caps({ rt: true, manual: true }),
      connected: () => true,
      bind: ctx => appBinding(ctx, { name: 'Manual entry', leaveAtGreen: false, manual: true })
    },
    {
      id: 'judge',
      name: 'Finish judge (keys)',
      sub: 'The tree on screen; a judge at the finish presses 1 or 2 when the left or right car crosses',
      note: 'The ET runs from the green (it includes the reaction time); no reaction time of its own.',
      caps: caps({ keys: 'finish' }),
      connected: () => true,
      bind: ctx => appBinding(ctx, { name: 'Finish judge', leaveAtGreen: true, finishKeys: true })
    }
  ];
  function registerAll() {
    if (root.Devices && typeof root.Devices.register === 'function') SOURCES.forEach(d => root.Devices.register(d));
  }
  registerAll();
  const lib = {
    rememberedPort,
    findPort,
    boardClose,
    openPort: () => board.port,
    SOURCES,
    registerAll,
    boardLink,
    virtualStart,
    virtualStop,
    appBinding,
    boardBinding,
    nowUs,
    virtual: () => virt
  };
  root.DragSources = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragSources: typeof DragSourcesLib;
