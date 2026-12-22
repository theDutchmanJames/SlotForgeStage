// (2026-12) Virtual Serial Port Sensors, for trying the interface without a detector: imaginary cars lap on the pins that have a lane, each pass
// switching its pin on for a moment, as a current detector does while a car is on its section. Looks like a Web Serial port to serlinesui.ts.
// Pure apart from asPort(): signals(t) says the pins' levels at t.
const SerialLinesSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const BASE = [4300, 4520, 4150, 4700];
  const PASS_MS = 70; // how long a car is on the detector section
  function createSim(o: { lanes?: number[] | (() => number[]); now?: () => number } = {}) {
    const now = o.now || (() => performance.now()),
      start = now();
    // the lane of each pin (serlines.ts config lanes): the pins with a lane get that lane's car. A function: the lanes as they are now, so a lane
    // changed on the page while connected moves its car at once.
    const lanesNow = () => {
      const l = typeof o.lanes === 'function' ? o.lanes() : o.lanes;
      return Array.isArray(l) ? l.slice(0, 4) : [0, 1, -1, -1];
    };
    // a car per lane, its own lap time with a little noise that is the same every run; made as time goes on: { its last pass, its number }
    const cars = [0, 1, 2, 3].map(lane => ({ lane, at: 900 + lane * 260, n: 0 }));
    const carOn = (lane: number, el: number) => {
      const c = cars[lane];
      if (!c || el < c.at) return false;
      // (move on to the last pass at or before el: a reading long after the last one skips the passes in between)
      for (;;) {
        const next = c.at + BASE[c.lane % BASE.length] + (((c.n * 37 + c.lane * 91) % 23) - 11) * 9;
        if (next > el) break;
        c.at = next;
        c.n++;
      }
      return el < c.at + PASS_MS;
    };
    function signals(t = now()) {
      const el = t - start,
        lanes = lanesNow(),
        on = [0, 1, 2, 3].map(i => lanes[i] >= 0 && carOn(lanes[i], el));
      return { clearToSend: on[0], dataSetReady: on[1], dataCarrierDetect: on[2], ringIndicator: on[3] };
    }
    function asPort(): SF.SerialLinesSimPort {
      let open = false;
      return {
        virtual: true,
        getInfo: () => ({ virtual: true }),
        async open() {
          open = true;
        },
        async close() {
          open = false;
        },
        async setSignals() {
          if (!open) throw Error('The port is closed.');
        },
        async getSignals() {
          if (!open) throw Error('The port is closed.');
          // (a real port answers through the serial driver; these sensors would answer at once and keep the page busy: they take a timer's step)
          await new Promise(r => setTimeout(r, 0));
          if (!open) throw Error('The port is closed.');
          return signals();
        },
        readable: null,
        writable: null
      };
    }
    return { signals, asPort, lanes: lanesNow };
  }
  const api = { createSim, PASS_MS };
  root.SerialLinesSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SerialLinesSim: typeof SerialLinesSimLib;
