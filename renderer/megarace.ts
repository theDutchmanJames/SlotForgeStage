// Connects a running race to the SlotForge Mega (2026-12, docs/slotforge-mega/PROTOCOL.md). In: laps from the finish-line beams (sector beams go to
// onSector), the central call and the lane calls (the Mega has cut the track and shows red already; 2.10.3: the race decides by its Track Call, see o.trackcall), the yellow button (the Mega
// has lowered the voltage and shows yellow: the race gets its yellow flag; released: the flag is cleared). Out: the race's flags, countdown and phase drive
// the Mega's lights (L), its track power (M, Relay A) and its voltage (V, Relay B), so a flag raised on the screen or a phone switches the track as the
// buttons do. Pure: it is given the race screen's functions and reads the phase back, so it can be tested with fakes.
//
// bind(o):
//   o.link         SlotMega.link (or a test link with send() and on())
//   o.cars         () => eng.cars (each with .lane 0..15)
//   o.crossCar(i, at)                         a lap
//   o.actions      { yellow(), red(), call(lane) }   the race screen's flag actions (yellow and red toggle in the engine)
//   o.phase        () => live.phase ('ready' | 'countdown' | 'running' | 'paused' | 'between' | 'finished' | 'review')
//   o.lights       () => live.lights (0..5 during the countdown)
//   o.flag         () => eng.flag ('' | 'yellow' | 'red')
//   o.setup        the race setup: startPower ('on' | 'off')
//   o.onSector(i, sector, at)   optional: a car passed the end of sector 1 or 2
//   o.onJump(lane, at)          optional: a finish-line crossing during the countdown
//   o.onNotice(text)            optional: a word for the race screen (the central call is still pushed in)
//   o.onSafe(), o.onReboot()    optional: the Mega lost the keep-alive / started again
//   o.onHello()                 optional: the board said HELLO (its sketch version is known now)
//   (2.10.3) o.trackcall()      optional: the central call as Race Settings › Track Call says (yellow then red, yellow, red, track power, disabled, Solo's
//                               lane switch). Given: a lane call is a yellow flag and a call for the Race Director (as a Trackmate's lane buttons), the
//                               central call is the Track Call, and the track then gets what the race wants (the Mega cut it the moment the button was
//                               pressed). Not given: every call is a red flag (as before 2.10.3).
//   o.followPower               (2.10.3) true: the track power is what the race asks for with power(on) (Race Settings › Track power during Yellow / Red),
//                               also during a red flag; false: on while racing without a red flag, off while paused (as before 2.10.3)
//   (1.2.0) pit stops on the finish-line sensor, as on a Trackmate: a car that stands on its beam for the pit hold time is in the pits (the board's sketch 1.2.0
//   says when a beam stays broken and when it is clear again: the link's 'held' events)
//   o.pitMs                     the pit hold time (ms): how long a car must stand on the sensor
//   o.holdCar(i, at)            optional: the car has stood on the sensor since at (its crossing was counted then) for the pit hold time: the stop starts
//   o.unblockCar(i, at)         optional: the car that stood in the pits has gone (at: when its beam was clear)
//   o.now()                     optional: the PC clock (ms), as the link's times (tests)
//   (the board back after the cable or a restart, HELLO: the link asks again; a car in the pits that the board does not report standing has gone, and its stop ends)
const SlotMegaRaceLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const M = typeof module !== 'undefined' ? require!('./megalink.js') : root.SlotMega;
  const C = M.C;

  // the lights for a phase: '0'..'5' during the countdown (the race's own countdown, random lights-out included), G racing, Y yellow, R the red flag (1.2.0: its flag lights may
  // flash; an older sketch gets S), S paused or over
  function lightsFor(phase: string, lights: number, flag: string) {
    if (phase === 'countdown') return String(Math.max(0, Math.min(5, lights | 0)));
    if (flag === 'red' && (phase === 'running' || phase === 'paused')) return 'R';
    if (phase === 'running') return flag === 'yellow' ? 'Y' : 'G';
    if (phase === 'ready' || phase === 'between') return '0';
    return 'S'; // paused, finished, review
  }
  // the track power the race wants: on while racing without a red flag; before the start as the Trackmate setting says (race.js switches it at lights out)
  function powerFor(phase: string, flag: string, startPower: boolean, follow?: boolean) {
    if (follow) {
      // (2.10.3) as the race asks (race.js switches it by the flag power settings, off for a pause and after the finish); a red flag is a pause
      if (phase === 'running' || phase === 'ready') return startPower;
      if (phase === 'paused') return flag === 'red' && startPower;
      if (phase === 'countdown') return startPower && flag !== 'red'; // (the restart lights after a red flag: the track stays off until lights out)
      return false;
    }
    if (phase === 'running') return flag !== 'red';
    if (phase === 'countdown') return startPower && flag !== 'red'; // (the restart lights after a red flag: the track stays off until lights out)
    if (phase === 'ready') return startPower;
    return false; // paused, between heats, finished, review
  }

  function bind(o: any) {
    // any: the race screen's functions (see above)
    const L = o.link,
      setup = o.setup || {};
    let startPower = setup.startPower !== 'off';
    const carOf = (lane: number) => (o.cars() || []).findIndex((c: SF.Car | null | undefined) => c && c.lane === lane);
    let last = { lights: '', power: null as null | boolean, full: null as null | boolean },
      yellowByButton = false, // (the race's yellow flag was raised by the button: releasing it clears it; a flag the Race Director raised stays)
      was = '', // (the phase at the last look)
      told = false, // (the race screen says that the central call is still pushed in)
      yellowIn = !!(L.q && L.q.cause === 'y'), // (the yellow button is pushed in now)
      keep: any = null; // any: the keep-alive timer
    const sync = () => {
      const phase = o.phase(),
        flag = o.flag(),
        // (2.10.3, following the race: racing with the track switched off by the Track Call "track power" shows the reds, not the greens)
        look = o.followPower && phase === 'running' && !flag && !startPower ? 'S' : lightsFor(phase, o.lights ? o.lights() : 0, flag),
        lights = look === 'R' && !(L.canHold && L.canHold() === true) ? 'S' : look, // (R: sketch 1.2.0 and later)
        power = powerFor(phase, flag, startPower, !!o.followPower),
        full = flag !== 'yellow',
        entered = phase !== was;
      let sent = false;
      was = phase;
      // (2.10.3) the start lights begin: a call pressed before them is over, whatever the power is before the start, and the board is told everything again
      // (it kept its reds on over the countdown)
      const fresh = entered && phase === 'countdown';
      if (fresh) last = { lights: '', power: null, full: null };
      if (fresh || (power && last.power !== true)) {
        L.send(C.resume()); // (a lane call latched on the Mega is over: the race goes on)
        if (L.q && L.q.cause === 'c' && o.onNotice) {
          told = true;
          o.onNotice('The central call button is still pushed in: pull it out, the track stays off until then.');
        }
      }
      if (power !== last.power) {
        L.send(C.power(power));
        last.power = power;
        sent = true;
      }
      if (full !== last.full) {
        L.send(C.full(full));
        last.full = full;
        sent = true;
      }
      if (lights !== last.lights) {
        L.send(C.lights(lights));
        last.lights = lights;
        sent = true;
      }
      if (flag !== 'yellow') yellowByButton = false;
      // (2.10.3) the race goes on with the yellow button still pushed in (pressed before the start, or under a red flag): the board shows yellow and slows the
      // track, so the race gets its yellow flag too
      if (entered && phase === 'running' && yellowIn && flag === '') {
        yellowByButton = true;
        o.actions.yellow();
      }
      return sent;
    };
    const resend = () => {
      last = { lights: '', power: null, full: null };
      sync();
    };
    // (1.2.0) the pit stops: the lanes whose car stands on the beam (waiting for the pit hold time, or in the pits)
    // (a pit hold time of 0 in the race setup: the shortest stay the board reports, 250 ms; none given: 2 s)
    const pitMsIn = o.pitMs === undefined || o.pitMs === null || o.pitMs === '' ? NaN : Number(o.pitMs),
      holdMs = Number.isFinite(pitMsIn) && pitMsIn >= 0 ? Math.max(250, pitMsIn) : 2000,
      waits: (ReturnType<typeof setTimeout> | null)[] = [],
      inPits: boolean[] = [];
    const stopWait = (lane: number) => {
      if (waits[lane]) clearTimeout(waits[lane]!);
      waits[lane] = null;
    };
    // the car of a lane is still in the pits (a Pit button or the Race Director may have ended its stop; a test car without blockAt: as the binding says)
    const stillIn = (lane: number) => {
      const c = (o.cars() || [])[carOf(lane)];
      return !!inPits[lane] && !!c && (!('blockAt' in c) || c.blockAt != null);
    };
    const held = (e: { lane: number; on: boolean; at: number }) => {
      const lane = e.lane;
      if (!o.holdCar) return;
      if (e.on) {
        stopWait(lane);
        if (stillIn(lane)) return; // (the board says again that the car stands: after a HELLO)
        inPits[lane] = false;
        const fire = () => {
          waits[lane] = null;
          const i = carOf(lane);
          if (i < 0 || o.phase() !== 'running') return;
          inPits[lane] = true;
          o.holdCar(i, e.at);
        };
        const left = e.at + holdMs - (o.now ? o.now() : now());
        if (left <= 0) fire();
        else waits[lane] = setTimeout(fire, left);
      } else {
        stopWait(lane);
        if (!inPits[lane]) return;
        inPits[lane] = false;
        const i = carOf(lane);
        if (i >= 0 && o.unblockCar) o.unblockCar(i, e.at);
      }
    };
    const off = L.on((e: any) => {
      // any: an event of the link (its fields depend on its type)
      const phase = o.phase();
      if (e.type === 'held') held(e);
      else if (e.type === 'hit') {
        if (!Number.isFinite(e.at)) return;
        const i = carOf(e.lane);
        if (e.sector === 0) {
          if (phase === 'countdown') {
            if (o.onJump) o.onJump(e.lane, e.at);
            return;
          }
          if (phase === 'ready' || i < 0) return;
          o.crossCar(i, e.at);
        } else if (i >= 0 && phase === 'running' && o.onSector) o.onSector(i, e.sector, e.at);
      } else if (e.type === 'call') {
        if (!['running', 'paused', 'countdown'].includes(phase)) return;
        if (o.trackcall && phase !== 'countdown') {
          // (2.10.3) a lane's button: the yellow flag and a call for the Race Director; the central call: Race Settings › Track Call
          yellowByButton = false; // (the yellow is the call's now: releasing the yellow button does not take it in)
          if (e.lane !== null) {
            if (o.actions.call) o.actions.call(e.lane);
          } else o.trackcall();
          // (the Mega cut the track itself and latched its red: released, it gets what the race wants, also its yellow lights with the power off; a central
          // call still pushed in keeps it off until pulled out)
          L.send(C.resume());
          resend();
          return;
        }
        if (e.lane !== null && o.actions.call) o.actions.call(e.lane); // (the Race Director sees which lane called)
        // the Mega has stopped the track: the race stops with it. (2.10.3: also during the restart lights after a red flag, which are then called off)
        if (phase === 'countdown' || o.flag() !== 'red') o.actions.red();
      } else if (e.type === 'callReleased') {
        if (told && o.onNotice) o.onNotice(''); // (pulled out: the word about it goes)
        told = false;
        // (2.10.3) the central call pulled out: the latch released, the track and the lights as the race wants them
        if (o.trackcall) {
          L.send(C.resume());
          resend();
        }
      } else if (e.type === 'state') {
        // (what the board says its outputs follow: the yellow button, or nothing; a call or the safe state hides it)
        if (e.q && e.q.cause === 'y') yellowIn = true;
        else if (e.q && (e.q.cause === '-' || e.q.cause === 't')) yellowIn = false;
      } else if (e.type === 'yellow') {
        yellowIn = !!e.on;
        if (phase !== 'running' && phase !== 'paused') return;
        const flag = o.flag();
        if (e.on && flag === '') {
          yellowByButton = true;
          o.actions.yellow();
        } else if (!e.on && flag === 'yellow' && yellowByButton) {
          yellowByButton = false;
          o.actions.yellow(); // (the engine's yellow toggles: this clears it)
        }
      } else if (e.type === 'safe' && e.on) {
        if (o.onSafe) o.onSafe();
      } else if (e.type === 'safe' && !e.on) resend();
      else if (e.type === 'hello') {
        // the Mega started again (a power dip, a reset): it woke with the track off; tell it everything again. (Its hellos right after it was bound are
        // the reset that opening the port causes, and the answer to the page's '?': not a reboot in the race.)
        resend();
        if (o.onReboot && now() - boundAt > 3000) o.onReboot();
        if (o.onHello) o.onHello();
      }
    });
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
      boundAt = now();
    if (typeof setInterval === 'function' && o.keepalive !== false) keep = setInterval(() => L.send(C.keepalive()), M.KEEPALIVE_MS);
    if (o.onHello && L.version) o.onHello(); // (the version is known already: the board was connected before the race)
    L.send(C.finder(false)); // (the page's finder never runs during a race)
    L.send(C.keepalive());
    sync();
    return {
      sync,
      // race.js switches the track power at lights out when the setting is "off before the start", and from its Track power button
      power: (on: boolean) => {
        startPower = !!on;
        sync();
      },
      powerWanted: () => startPower, // (the Track Call "track power" switches it over)
      off: () => {
        off();
        if (keep) clearInterval(keep);
        waits.forEach((t, lane) => t && stopWait(lane));
        L.send(C.resume()); // (a lane call latched in this race is over with it; a central call still pushed in keeps the track off)
        L.send(C.power(false));
        L.send(C.full(false));
        L.send(C.lights('0'));
      },
      lightsFor: () => lightsFor(o.phase(), o.lights ? o.lights() : 0, o.flag())
    };
  }
  const api = { lightsFor, powerFor, bind };
  root.SlotMegaRace = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SlotMegaRace: typeof SlotMegaRaceLib;
