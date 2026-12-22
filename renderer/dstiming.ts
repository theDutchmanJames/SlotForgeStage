// DS timing transport and race adapter. No serial commands or hardware power control.
const DsTimingLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  'use strict';
  const Protocol = typeof module !== 'undefined' ? require!('./dsprotocol') : root.DsProtocol;
  // (2.7.1) the DS-030, DS-200b and DS-300 RC race too
  const LANES: Record<string, number> = { ds030: 4, ds200: 2, ds200b: 2, ds300: 8, ds300rc: 8 };
  const supported = (model?: string) => !!model && Object.prototype.hasOwnProperty.call(LANES, model);
  const lanes = (model: string) => (supported(model) ? LANES[model] : 0);
  function createLink(options: { now?: () => number; onError?: (error: unknown) => void } = {}) {
    const now = options.now || (() => performance.now()),
      events = new Set<(value: unknown) => void>(),
      statuses = new Set<(value: unknown) => void>(),
      beforeFeed = new Set<(value: unknown) => void>();
    let parser: { rejectedCandidates: number; reset(): void; push(bytes: unknown): any[] } | null = null; // any: a decoded DS event
    const link: any = { connected: false, model: '', packets: 0, rejected: 0 }; // any: the link: its methods are added to it one by one below, as on the other hardware links
    const report = options.onError || ((error: unknown) => console.error('DS observer failed:', error));
    const notify = (set: Set<(value: unknown) => void>, value?: unknown) => {
      for (const f of set) {
        try {
          f(value);
        } catch (error) {
          try {
            report(error);
          } catch (_) {
            /* Reporting cannot block hardware cleanup. */
          }
        }
      }
    };
    link.beforeFeed = (f: (value: unknown) => void) => {
      beforeFeed.add(f);
      return () => beforeFeed.delete(f);
    };
    link.discardPartial = () => {
      if (parser) parser.reset();
    };
    link.on = (f: (value: unknown) => void) => {
      events.add(f);
      return () => events.delete(f);
    };
    link.onStatus = (f: (value: unknown) => void) => {
      statuses.add(f);
      return () => statuses.delete(f);
    };
    link.setConnected = (on: boolean, model = link.model) => {
      link.model = model;
      link.connected = !!on && supported(model);
      parser = link.connected ? Protocol.streamFor(model) : null;
      link.packets = 0;
      link.rejected = 0;
      notify(statuses, link.connected);
    };
    link.feed = (bytes: Uint8Array | number[]) => {
      notify(beforeFeed);
      if (!parser) return [];
      const at = now(),
        decoded = parser.push(bytes);
      link.rejected = parser.rejectedCandidates;
      for (const e of decoded) {
        link.packets++;
        notify(events, { ...e, at });
      }
      return decoded;
    };
    return link;
  }
  function bind(o: SF.DsBindOptions) {
    const { link } = o,
      model = o.model || link.model,
      seen = new Map(),
      held: { lane: number; measuredMs: number }[] = []; // (laps driven while SlotForge Stage was paused, when the person chose to keep counting them: added on resume, with the box's own lap times)
    let engine: SF.Race | null = null,
      phase: string | null = null,
      previousStart: number | null = null,
      previousStarts: number | null | undefined = null,
      stopped = false;
    // A pause, a new heat or a recovered race invalidates the measured interval.
    // The first resumed crossing uses Timing's pause-adjusted clock; subsequent
    // uninterrupted intervals use the device measurement.
    function sync() {
      const next = o.engine(),
        state = o.phase();
      const changedEngine = next !== engine;
      if (changedEngine) {
        seen.clear();
        engine = next;
      }
      if (changedEngine || state !== phase || next.t0 !== previousStart) {
        // (2.4.0 review) a packet the box was still sending when the race paused or resumed is kept and finished, so its lap counts and the lap
        // counter does not skip (which paused the race for a review); only a new race or heat throws a half packet away
        if (changedEngine || next.starts !== previousStarts) link.discardPartial();
        for (const v of seen.values()) v.last = null;
        phase = state;
        previousStart = next.t0;
        previousStarts = next.starts;
      }
    }
    sync();
    const offBeforeFeed = link.beforeFeed(sync);
    const active = () => ['running', 'countdown'].includes(o.phase());
    // A fault stops a running race; while Timing is already paused (or not racing) it is reported instead of being dropped without a trace.
    const fault = (message: string) => {
      for (const v of seen.values()) v.last = null;
      if (active()) o.onFault(message);
      else if (o.onNotice) o.onNotice(message);
    };
    const offStatus = link.onStatus(() => {
      if (!link.connected || link.model !== model)
        fault(
          'The connection to the DS box was lost or its model changed. SlotForge Stage reconnects by itself when the same box is back; check the track, then resume manually.'
        );
    });
    const offEvent = link.on((e: SF.DsEvent) => {
      if (stopped || !link.connected || link.model !== model) return;
      sync();
      if (e.kind === 'control') {
        if ((['end', 'pause', 'abort'] as (string | undefined)[]).includes(e.action))
          fault('DS box reported ' + e.action + '. Check the track and resume manually in SlotForge Stage.');
        if (e.action === 'start-phase-1') fault('DS timer restarted during the race. Check the results before resuming manually.');
        return; // A DS start or resume never starts Timing.
      }
      if (!['lap', 'first-crossing-marker'].includes(e.kind) || !link.connected || link.model !== model) return;
      const i = engine!.cars.findIndex((c: SF.Car) => c.lane === e.lane - 1 && !c.virtualRival),
        c = engine!.cars[i];
      if (!c || c.done || (o.laneAllowed && !o.laneAllowed(c.lane))) {
        seen.delete(e.lane);
        return;
      }
      const previous = seen.get(e.lane);
      // restartCar replaces the lap list while retaining the car object.
      if (previous && (previous.car !== c || previous.laps !== c.laps)) seen.delete(e.lane);
      const old = seen.get(e.lane),
        marker = e.kind === 'first-crossing-marker';
      const counted = e.counter !== null && e.counter !== undefined; // (the DS-030 sends no lap counter)
      if (counted && old && e.counter === old.counter) {
        if (e.timeTicks !== old.ticks || marker !== old.marker)
          fault('Conflicting DS lap counter on lane ' + e.lane + '. Check the lap history before resuming.');
        return;
      }
      const sample: { counter: number | null; ticks: number; marker: boolean; last: number | null; car: SF.Car; laps: number[] } = {
        counter: e.counter,
        ticks: e.timeTicks,
        marker,
        last: null,
        car: c,
        laps: c.laps
      };
      seen.set(e.lane, sample);
      if (o.phase() !== 'running') {
        if (!marker && o.phase() === 'paused') {
          if (o.pauseCounts && o.pauseCounts() && e.timeTicks > 0) {
            held.push({ lane: e.lane, measuredMs: e.timeTicks / 10 });
            if (o.onHeld) o.onHeld(e.lane);
          } else if (o.onIgnored) o.onIgnored(e.lane);
        }
        return;
      } // DS has no power control: cars that keep driving while SlotForge Stage is paused are counted by the box, not by the race
      if (old && (marker || (counted && (e.counter! - old.counter! + 10000) % 10000 !== 1))) {
        fault('DS counter reset or missed crossing on lane ' + e.lane + '. No missing laps were added; review before resuming.');
        return;
      }
      const measuredMs =
        !marker && old && old.last === c.last && !c.resumed && !c.redInterrupted && e.timeTicks > 0 ? e.timeTicks / 10 : undefined;
      if (!marker && !(e.timeTicks > 0)) {
        fault('DS reported a zero lap time on lane ' + e.lane + '. Check the sensor before resuming.');
        return;
      }
      // The marker is not a timed lap, even with a standing-start setup.
      const before = { last: c.last, started: c.started, laps: c.laps.length };
      try {
        o.crossCar(i, e.at, false, { measuredMs, startOnly: marker });
      } catch (error) {
        fault('DS crossing could not be processed. Review the lap history before resuming.');
        throw error;
      }
      // A buffered batch shares one arrival timestamp. A rejected crossing may
      // therefore equal c.last without actually advancing the engine.
      if (c.last === e.at && (c.last !== before.last || c.started !== before.started || c.laps.length !== before.laps))
        sample.last = c.last; // rejected/manual/pit crossings cannot lend their interval to a later lap
    });
    return {
      sync,
      held: () => held.length,
      // on resume: the laps driven during the pause count, each with the time the box measured; the next lap carries on from them. -> how many were added
      flushHeld() {
        if (!held.length || stopped || o.phase() !== 'running') return 0;
        sync();
        let added = 0;
        for (const h of held.splice(0)) {
          const i = engine!.cars.findIndex((c: SF.Car) => c.lane === h.lane - 1 && !c.virtualRival),
            c = engine!.cars[i];
          if (!c || c.done || (o.laneAllowed && !o.laneAllowed(c.lane))) continue;
          const before = c.laps.length;
          c.pausedLap = false; // (the box timed this lap itself, pause or not: it is not "the first lap after a pause")
          o.crossCar(i, undefined, false, { measuredMs: h.measuredMs });
          if (c.laps.length > before) added++;
          const sample = seen.get(h.lane);
          if (sample && sample.car === c) {
            sample.last = c.last;
            sample.laps = c.laps;
          }
        }
        return added;
      },
      ready: () => link.connected && link.model === model && o.lanes <= lanes(model),
      off() {
        stopped = true;
        offBeforeFeed();
        offEvent();
        offStatus();
        seen.clear();
        held.length = 0;
      }
    };
  }
  const api = { supported, lanes, createLink, bind, link: createLink() };
  root.DsTiming = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DsTiming: typeof DsTimingLib;
