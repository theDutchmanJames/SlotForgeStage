// A virtual Trackmate (2.3.0, its own module since 1.1.0 of the SlotForge sketch: it was the retired SlotForge box's simulator in Trackmate mode), for trying
// the Trackmate page and a race without the box. Four imaginary cars lap; it sends what a Trackmate sends: a lane's letter (A..H) while its car covers the
// sensor (repeated every 50 ms), W for the Track call, and a tick (the ms since the previous one, LF CR) every 200 ms and right before every letter.
// What the PC sends (the Trackmate commands) is accepted and ignored. Pure apart from asPort(): tick() runs it, onData(cb) gets what it "sends".
const TrackmateSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const DEFAULT_CARS = [
    { lane: 1, lapMs: 5800, noise: 300, coverMs: 45 },
    { lane: 2, lapMs: 6100, noise: 350, coverMs: 50 },
    { lane: 3, lapMs: 5650, noise: 250, coverMs: 42 },
    { lane: 4, lapMs: 6400, noise: 500, coverMs: 55 }
  ];
  const text = (s: string) => Uint8Array.from(Array.from<string, number>(s, c => c.charCodeAt(0)));

  function createSim(
    o: { now?: () => number; random?: () => number; cars?: { lane: number; lapMs: number; noise: number; coverMs: number }[] } = {}
  ) {
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now())),
      rnd = o.random || Math.random;
    const cars = (o.cars || DEFAULT_CARS).map(c => ({ ...c, nextCross: null as number | null, coveredUntil: 0, laps: 0 }));
    const subs = new Set<(b: Uint8Array) => void>();
    let lastTick = clock(),
      lastLetters = 0;
    const S: any = { cars, running: false, log: [] as string[] }; // any: the virtual Trackmate, its methods added below and driven by name
    S.onData = (f: (b: Uint8Array) => void) => {
      subs.add(f);
      return () => subs.delete(f);
    };
    const out = (s: string) => subs.forEach(f => f(text(s)));
    const tick = (now: number) => {
      out(String(Math.max(0, Math.round(now - lastTick))) + '\n\r');
      lastTick = now;
    };
    S.start = () => {
      S.running = true;
      const now = clock();
      cars.forEach(c => {
        c.nextCross = now + c.lapMs * (0.5 + rnd() * 0.5);
      });
    };
    S.stop = () => {
      S.running = false;
      cars.forEach(c => {
        c.nextCross = null;
      });
    };
    S.write = (bytes: Uint8Array) => {
      S.log.push(String.fromCharCode(...Array.from(bytes)));
    }; // (the Trackmate commands: nothing to do for imaginary cars)
    S.tick = () => {
      const now = clock();
      if (S.running)
        cars.forEach(c => {
          if (c.nextCross !== null && now >= c.nextCross) {
            c.laps++;
            c.coveredUntil = now + c.coverMs;
            tick(now);
            out(String.fromCharCode(64 + c.lane));
            c.nextCross = now + c.lapMs + (rnd() - 0.5) * 2 * c.noise;
          }
          if (c.coveredUntil && now >= c.coveredUntil) c.coveredUntil = 0;
        });
      if (now - lastTick >= 200) tick(now);
      if (now - lastLetters >= 50) {
        cars.forEach(c => {
          if (c.coveredUntil && now < c.coveredUntil) out(String.fromCharCode(64 + c.lane));
        });
        lastLetters = now;
      }
    };
    S.trackCall = () => {
      tick(clock());
      out('W');
    };

    // ---- as a Web Serial port ----
    S.asPort = (tickMs = 10) => {
      let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null,
        timer: any = null, // any: an interval's id, or null (clearInterval takes both)
        off: (() => void) | null = null;
      const port: any = {
        // any: a stand-in for a Web Serial port (the DOM types have none), its streams set when it opens
        virtual: true,
        getInfo: () => ({ virtual: true }),
        async open() {
          lastTick = clock(); // (a port opened again after a while starts its ticks afresh: one tick of minutes would read as noise)
          port.readable = new ReadableStream({
            start(c) {
              ctrl = c;
              off = S.onData((b: Uint8Array) => {
                try {
                  ctrl!.enqueue(b);
                } catch (x) {
                  /* closed */
                }
              });
            },
            cancel() {
              if (off) off();
            }
          });
          port.writable = new WritableStream({
            write(chunk) {
              S.write(chunk);
            }
          });
          timer = setInterval(S.tick, tickMs);
          if (!S.running) S.start();
        },
        async close() {
          clearInterval(timer);
          timer = null;
          if (off) {
            off();
            off = null;
          }
          try {
            if (ctrl) ctrl.close();
          } catch (x) {
            /* already closed */
          }
          ctrl = null;
          port.readable = null;
          port.writable = null;
        },
        async setSignals() {},
        async getSignals() {
          return { clearToSend: true, dataSetReady: true, dataCarrierDetect: false, ringIndicator: false };
        },
        readable: null,
        writable: null,
        sim: S
      };
      return port;
    };
    return S;
  }
  const api = { createSim, DEFAULT_CARS };
  root.TrackmateSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var TrackmateSim: typeof TrackmateSimLib;
