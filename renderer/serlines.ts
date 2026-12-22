// (2026-12) Serial Port Sensors: lap detectors that switch the input pins of a serial port (CTS, DSR, DCD, RI), each pin a lane. The Scalextric RMS
// setup of PC Lap Counter: its RMS interface (rcrms.exe) opens the port at 9600 baud, 8N1, leaves DTR and RTS alone and counts the changes of CTS
// (lane 1) and DSR (lane 2). Web Serial has no pin-change events, so serlinesui.ts reads the pins over and over and feeds every reading here.
// Nothing is sent to the port but DTR and RTS, when the person switches them on (some detectors take their power from them).
const SerialLinesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  // the four input pins: key, the name in Web Serial's getSignals(), short name, long name
  const PINS: readonly (readonly [string, string, string, string])[] = [
    ['cts', 'clearToSend', 'CTS', 'Clear To Send'],
    ['dsr', 'dataSetReady', 'DSR', 'Data Set Ready'],
    ['dcd', 'dataCarrierDetect', 'DCD', 'Data Carrier Detect'],
    ['ri', 'ringIndicator', 'RI', 'Ring Indicator']
  ];
  type Edge = 'any' | 'on' | 'off';
  interface Config {
    /** the lane of each pin (0 = lane 1), -1 = not used */
    lanes: number[];
    /** which change counts a lap: 'any' (PC Lap Counter: the pin leaves its resting state, whichever way), 'on', 'off' */
    edge: Edge;
    dtr: boolean;
    rts: boolean;
  }
  const BAUD = 9600;
  const MAX_LANES = 4;
  // after a counted change the same pin is not counted again for this long: a car that bounces on the sensor (the race's minimum lap time also applies)
  const HOLD_MS = 300;
  // 'any': a pin's resting state is its level when it is first read after connecting, for as long as the connection lasts. A car parked on the sensor
  // does not change it, so driving off is never a lap. (Connected while a car stood on a sensor: that pin counts its cars as they leave, one count a pass.)
  const DEFAULT: Config = { lanes: [0, 1, -1, -1], edge: 'any', dtr: false, rts: false };
  function config(c?: Partial<Config> | null): Config {
    const o = c && typeof c === 'object' ? c : {};
    const lanes = PINS.map((_p, i) => {
      const v = Array.isArray(o.lanes) ? Number(o.lanes[i]) : DEFAULT.lanes[i];
      return Number.isInteger(v) && v >= 0 && v < MAX_LANES ? v : -1;
    });
    return {
      lanes,
      edge: o.edge === 'on' || o.edge === 'off' ? o.edge : 'any',
      dtr: o.dtr === true,
      rts: o.rts === true
    };
  }
  // how many lanes the pins cover: the race lanes 1..n must each have a pin
  function lanesCovered(c: Config) {
    let n = 0;
    while (n < MAX_LANES && c.lanes.includes(n)) n++;
    return n;
  }
  const edgeText = (e: Edge) =>
    e === 'on' ? 'counts when a pin switches on' : e === 'off' ? 'counts when a pin switches off' : 'counts a change either way';

  function createLink(options: { now?: () => number; onError?: (error: unknown) => void } = {}) {
    const now = options.now || (() => performance.now()),
      events = new Set<(value: SF.SerialLinesEvent) => void>(),
      statuses = new Set<(value: boolean) => void>();
    const report = options.onError || ((error: unknown) => console.error('Serial Port Sensors observer failed:', error));
    const notify = <T>(set: Set<(value: T) => void>, value: T) => {
      for (const f of set) {
        try {
          f(value);
        } catch (error) {
          try {
            report(error);
          } catch (_) {
            /* reporting cannot stop the readings */
          }
        }
      }
    };
    // per pin: its level (null: not read yet), its resting level, since when it is at its level, and the last counted change
    const pin = PINS.map(() => ({ on: null as boolean | null, rest: null as boolean | null, since: 0, counted: -Infinity }));
    const link = {
      connected: false,
      virtual: false,
      config: config(),
      readings: 0,
      changes: 0,
      hits: 0,
      lastReadAt: 0,
      /** the level of every pin now (false while not read) */
      levels: () => pin.map(p => !!p.on),
      on(f: (value: SF.SerialLinesEvent) => void) {
        events.add(f);
        return () => events.delete(f);
      },
      onStatus(f: (value: boolean) => void) {
        statuses.add(f);
        return () => statuses.delete(f);
      },
      setConfig(c: Partial<Config> | null | undefined) {
        link.config = config(c);
      },
      // connected or not: every pin is read afresh (its first reading is its resting level, and never counts)
      setConnected(on: boolean, virtual = false) {
        link.connected = !!on;
        link.virtual = !!on && !!virtual;
        link.readings = 0;
        link.changes = 0;
        link.hits = 0;
        for (const p of pin) {
          p.on = null;
          p.rest = null;
          p.since = 0;
          p.counted = -Infinity;
        }
        notify(statuses, link.connected);
      },
      // one reading of the pins (Web Serial getSignals(), or the same names) at 'at'. -> the hits it made
      feed(signals: Record<string, unknown> | null | undefined, at = now()) {
        if (!link.connected || !signals) return [];
        link.readings++;
        link.lastReadAt = at;
        const made: SF.SerialLinesEvent[] = [];
        PINS.forEach(([key, name], i) => {
          const p = pin[i],
            v = !!signals[name];
          if (p.on === null) {
            p.on = v;
            p.rest = v;
            p.since = at;
            return;
          }
          if (v === p.on) return;
          p.on = v;
          p.since = at;
          link.changes++;
          const lane = link.config.lanes[i],
            edge = link.config.edge,
            wanted = edge === 'on' ? v : edge === 'off' ? !v : v !== p.rest,
            counts = wanted && lane >= 0 && at - p.counted >= HOLD_MS;
          const line: SF.SerialLinesEvent = { type: 'line', pin: key, index: i, on: v, at, lane: counts ? lane : -1 };
          made.push(line);
          if (counts) {
            p.counted = at;
            link.hits++;
            made.push({ type: 'hit', pin: key, index: i, on: v, at, lane });
          }
        });
        for (const e of made) notify(events, e);
        return made.filter(e => e.type === 'hit');
      }
    };
    return link;
  }
  const api = { PINS, BAUD, MAX_LANES, HOLD_MS, DEFAULT, config, lanesCovered, edgeText, createLink, link: createLink() };
  root.SerialLines = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SerialLines: typeof SerialLinesLib;
