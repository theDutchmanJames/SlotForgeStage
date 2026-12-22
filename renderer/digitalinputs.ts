// Digital level processing shared by timing plugins. No native hardware dependency.
const DigitalInputsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const key = (address: unknown) => (typeof address === 'string' ? address : '');
  const sensor = () => ({ address: null, active: true });
  function config(v: any = {}) {
    // any: a timing plugin's config: its own fields are kept, the known ones get their defaults
    return {
      ...v,
      lanes: v.lanes ?? 2,
      lap: Array.from({ length: 8 }, (_, i) => ({ ...sensor(), ...v.lap?.[i] })),
      pit: Array.from({ length: 8 }, (_, i) => ({ ...sensor(), ...v.pit?.[i] })),
      call: { ...sensor(), ...v.call },
      pitMode: v.pitMode ?? 'shared',
      pitAsLap: v.pitAsLap ?? false,
      trackcall: v.trackcall ?? false,
      rearm: v.rearm ?? 0
    };
  }
  function assignments(c: ReturnType<typeof config>) {
    const a = c.lap.slice(0, c.lanes).map((s: { address: string | null; active: boolean }, lane: number) => ({ ...s, kind: 'lap', lane }));
    if (c.pitMode === 'separate')
      a.push(
        ...c.pit.slice(0, c.lanes).map((s: { address: string | null; active: boolean }, lane: number) => ({ ...s, kind: 'pit', lane }))
      );
    if (c.trackcall) a.push({ ...c.call, kind: 'call' });
    return a;
  }
  function createLink(o: { config?: unknown; onError?: (x: unknown) => void } = {}) {
    const listeners = new Set<(e: unknown) => void>(),
      statuses = new Set<(e: unknown) => void>(),
      observers = new Set<(e: unknown) => void>();
    let c = config(o.config),
      sensors = new Map(),
      hold = 2000,
      last = -Infinity;
    const L: any = { connected: false, power: null, config: c, counts: Array(8).fill(0), total: 0, lastAt: null }; // any: the link: its methods are added to it one by one below, as on the other hardware links
    const publish = (set: Set<(e: unknown) => void>, e: unknown) =>
      set.forEach((f: (e: unknown) => void) => {
        try {
          f(e);
        } catch (x) {
          if (o.onError) o.onError(x);
          else console.error(x);
        }
      });
    L.on = (f: (e: unknown) => void) => (listeners.add(f), () => listeners.delete(f));
    L.onStatus = (f: (e: unknown) => void) => (statuses.add(f), () => statuses.delete(f));
    L.onSensor = (f: (e: unknown) => void) => (observers.add(f), () => observers.delete(f));
    L.configure = (v: unknown) => {
      c = config(v);
      L.config = c;
      sensors.clear();
      last = -Infinity;
    };
    L.setConnected = (v: boolean) => {
      v = !!v;
      if (v === L.connected) return;
      L.connected = v;
      L.power = null;
      sensors.clear();
      last = -Infinity;
      publish(statuses, v);
    };
    L.setPower = (v: boolean) => {
      if (L.power === !!v) return;
      L.power = !!v;
      publish(statuses, L.connected);
    };
    L.setHold = (ms: number) => {
      hold = Number.isFinite(ms) ? Math.max(0, ms) : 2000;
    };
    L.rearm = (options: { keepBlocked?: number[] } = {}) => {
      const keep = new Set(options.keepBlocked || []);
      for (const a of assignments(c)) {
        const st = sensors.get(key(a.address));
        if (!st) continue;
        if (keep.has(a.lane) && st.on && st.blocked) continue;
        st.armed = !st.on;
        st.accepted = false;
        st.blocked = false;
      }
    };
    L.clearMonitor = () => {
      L.counts.fill(0);
      L.total = 0;
    };
    L.sensorLevels = () =>
      assignments(c)
        .filter((a: { kind: string }) => ['lap', 'pit', 'call'].includes(a.kind))
        .map((a: { address: string | null; kind: string; lane?: number }) => ({
          lane: a.lane,
          kind: a.kind,
          on: sensors.get(key(a.address))?.on ?? null,
          value: sensors.get(key(a.address))?.value ?? null,
          type: 'digital'
        }));
    const presence = (a: { kind: string; lane?: number }, on: boolean, at: number) =>
      publish(observers, { lane: a.lane, kind: a.kind, on, at });
    L.tick = (at: number) => {
      if (!L.connected || !Number.isFinite(at)) return;
      for (const a of assignments(c)) {
        const st = sensors.get(key(a.address));
        if (a.kind === 'lap' && c.pitMode === 'shared' && st?.on && st.accepted && !st.blocked && at - st.start >= hold) {
          st.blocked = true;
          publish(listeners, { type: 'block', lane: a.lane, at: st.start });
        }
      }
    };
    L.feed = (e: { key: string; value: unknown; at: number } | null | undefined) => {
      if (!L.connected || !e || !Number.isFinite(e.at) || e.at < last) return false;
      const a = assignments(c).find((a: { address: string | null; kind: string }) => a.kind !== 'output' && key(a.address) === e.key);
      if (!a || !Number.isFinite(e.value)) return false;
      if (e.value !== 0 && e.value !== 1) return false;
      last = e.at;
      L.lastAt = e.at;
      let st = sensors.get(e.key),
        on;
      on = !!e.value === a.active;
      if (!st) {
        st = { on, value: e.value, armed: !on, start: e.at, clearAt: on ? null : e.at, accepted: false, blocked: false };
        sensors.set(e.key, st);
        presence(a, on, e.at);
        return true;
      }
      st.value = e.value;
      L.tick(e.at);
      if (on === st.on) return true;
      st.on = on;
      presence(a, on, e.at);
      if (on) {
        st.start = e.at;
        st.accepted = st.armed && st.clearAt !== null && e.at - st.clearAt >= c.rearm;
        st.armed = false;
        st.blocked = false;
        if (st.accepted) {
          if (a.kind === 'lap' || (a.kind === 'pit' && c.pitAsLap)) {
            L.counts[a.lane]++;
            L.total++;
            publish(listeners, { type: 'hit', lane: a.lane, at: e.at, shared: a.kind === 'lap' && c.pitMode === 'shared' });
          }
          if (a.kind === 'pit') {
            st.blocked = true;
            publish(listeners, { type: 'pit', lane: a.lane, in: true, at: e.at });
          }
          if (a.kind === 'call') publish(listeners, { type: 'call', at: e.at });
        }
      } else {
        if (st.blocked) publish(listeners, { type: a.kind === 'pit' ? 'pit' : 'free', lane: a.lane, in: false, at: e.at });
        st.clearAt = e.at;
        st.armed = true;
        st.accepted = st.blocked = false;
      }
      L.tick(e.at);
      return true;
    };
    return L;
  }
  const api = { key, createLink };
  root.DigitalInputs = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DigitalInputs: typeof DigitalInputsLib;
