// Shares the running race with other windows and with other devices.
// The heavy part (the layout, the pictures) is sent once as the "static" snapshot; the light part (the frame of dragframe.ts, the state of the
// result screens) is the "dynamic" data. Both are plain data. The receiving side draws its widgets from the same frame as the race window.
// Every message has a number (seq); a receiver that misses one it needs asks for the whole state again instead of guessing.
const LiveShare = (() => {
  // The frame (dragframe.ts) goes out whole when something in it changed, and once a second to keep the clocks right. The book of slips grows, so it
  // only goes along when it changed: a message without it names the version it belongs to, and a receiver that has another one asks for everything.
  function sender(opts: { heartbeat?: number } = {}) {
    const heartbeat = opts.heartbeat ?? 1000;
    let seq = 0,
      lastKey: string | null = null,
      lastAt = -Infinity,
      sentVer = -1;
    return {
      reset() {
        lastKey = null;
        sentVer = -1;
      },
      pack(c: SF.DragLiveInput, nowMs: number) {
        const { at: _at, tree, ...rest } = c.frame,
          { shotClockLeftUs: _left, ...tree2 } = tree; // (these two move by themselves)
        const key = JSON.stringify([rest, tree2, c.phase, c.bookVer, c.rows, c.show, c.over, c.canUndo, c.notice, c.acks, c.pluginViews]);
        if (key === lastKey && nowMs - lastAt < heartbeat) return null;
        const whole = lastKey === null || c.bookVer !== sentVer;
        lastKey = key;
        lastAt = nowMs;
        sentVer = c.bookVer;
        return {
          raceId: c.raceId,
          seq: ++seq,
          sentNow: c.frame.at / 1000,
          phase: c.phase,
          drag: c.frame,
          bookVer: c.bookVer,
          ...(whole ? { book: c.book } : {}),
          rows: c.rows,
          show: c.show,
          over: c.over,
          canUndo: c.canUndo,
          notice: c.notice,
          acks: c.acks,
          pluginViews: c.pluginViews || {}
        };
      }
    };
  }
  function applyDynamic(state: any, d: any) {
    // any: the state built so far and a message, wire data
    if (!d || typeof d !== 'object' || !d.drag) return { ok: false, state };
    const mine = !!state && !!state.drag && state.raceId === d.raceId;
    if (mine && Number.isFinite(d.seq) && Number.isFinite(state.seq) && d.seq <= state.seq) return { ok: true, state, stale: true };
    if (d.book) return { ok: true, state: d };
    if (!mine || state.bookVer !== d.bookVer || !state.book) return { ok: false, state };
    return { ok: true, state: { ...d, book: state.book } };
  }

  // A viewer keeps one of these per window. feed() takes what arrives, shared(now) gives the object to draw from.
  function viewer() {
    let stat: any = null, // any: the static part, wire data
      dyn: any = null, // any: the dynamic part, wire data
      offset = 0,
      need = false,
      frozen: number | null = null;
    const v = {
      hasRace: () => !!(stat && dyn && stat.raceId === dyn.raceId),
      stat: () => stat,
      dyn: () => dyn,
      feedStatic(s: any) {
        // any: wire data
        stat = s;
        dyn = null;
        need = false;
      },
      // true when there is something new to draw. When a message did not fit (one was missed), needsSync() says: fetch the whole state and feed that.
      feedDynamic(d: any, localNow: number) {
        // any: wire data
        if (!stat || d.raceId !== stat.raceId) {
          dyn = null;
          need = true;
          return false;
        } // (the message is of a race whose start we did not get, or an old one: fetch where the race window is now)
        const r = applyDynamic(dyn, d);
        if (!r.ok) {
          need = true;
          return false;
        }
        if (r.stale) return false; // this one (or a newer one) is in the state already
        need = false;
        dyn = r.state;
        offset = localNow - dyn.sentNow; // the race window's clock is not ours: remember the difference
        return true;
      },
      needsSync: () => need,
      // the race window's idea of "now", given our clock (2.5.2: held at a moment while the data is old, so a clock does not run on without the race)
      clock: (localNow: number) => (frozen !== null && localNow > frozen ? frozen : localNow) - offset,
      freeze: (at: unknown) => {
        frozen = Number.isFinite(at) ? (at as number) : null;
      },
      shared(localNow: number) {
        return DragFrame.shared(dyn.drag, { ...stat, pluginViews: dyn.pluginViews || {}, nowUs: Math.round(v.clock(localNow) * 1000) });
      }
    };
    return v;
  }
  return { sender, applyDynamic, viewer };
})();
if (typeof module !== 'undefined') module.exports = LiveShare;
