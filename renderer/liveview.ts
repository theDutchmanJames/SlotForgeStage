// The Live Race pages: a landing page of tiles and read-only pages that follow the running race.
// They run in the main window (Live Race tab) and in the second-screen window, fed by liveshare.js.
const LiveView = (() => {
  // The pages that change the race (the others only show it). They get a look of their own: a tinted tile, and a tinted header with a "Control" badge.
  const isControl = (id: string) => id === 'director';
  const BADGE = '<span class="lv-badge">Control</span>';
  let keyOff: ((ev: KeyboardEvent) => void) | null = null,
    host: any = null, // any: the element the pages are drawn in, null when unmounted (read without a check while mounted)
    V: any = null, // any: the viewer (LiveShare.viewer), null when unmounted; what it holds is wire data
    page = 'tiles',
    nodes: ReturnType<typeof LiveCanvas.build> | null = null,
    ticker: ReturnType<typeof setInterval> | null = null,
    offs: (() => void)[] = [],
    second = false,
    gone = false, // the race computer left the race this device still holds: its slips and results stay, the pages that follow a race are empty
    followedFrom: string | null = null, // (2.4.0 review: the page the second screen showed before it followed the results)
    homeTimer: ReturnType<typeof setTimeout> | null = null, // (2.5.0: the second screen's Home is drawn again a moment after the race computer's Home changed)
    mountN = 0; // (2.4.0 review: counts mount and unmount, so a mount that waits knows it is still the one)

  const $ = (id: string) => document.getElementById(id);
  const live = () => !!V && V.hasRace();
  const S = () => V.shared(performance.now());

  // ---- the frame around every page ----
  function shell() {
    if (page === 'home') {
      // (2.5.0) the second screen before a race: the Home page of the race computer for the audience; the two buttons show when the mouse moves
      host.innerHTML = `<div class="lv-head lv-homehead"><span class="lv-sr" id="lv-status" role="status"></span><span style="flex:1"></span><button class="btn" id="lv-pages">Live Race pages</button><button class="btn" id="lv-full">Full screen</button></div><div id="lv-body" class="lv-body lv-home"></div>`;
      $('lv-pages').onclick = () => go('tiles');
      $('lv-full').onclick = async () => {
        const on = await api.liveFullscreen();
        $('lv-full').textContent = on ? 'Exit full screen' : 'Full screen';
      };
      status();
      return;
    }
    const tile = [...DragPhone.TILES, ...DragPhone.RUN, ['results', 'Results']].find(t => t[0] === page);
    host.innerHTML = `<div class="lv-head${isControl(page) ? ' special' : ''}">${page === 'tiles' ? '<h2 style="margin:0">Live Race</h2>' : `<button class="btn" id="lv-back">‹ Live Race</button><div class="lv-titles"><strong class="lv-title">${esc(tile![1])}${isControl(page) ? BADGE : ''}</strong><span class="lv-sr" id="lv-status" role="status"></span><span class="muted lv-stline" id="lv-stline" aria-hidden="true"></span></div>`}
      ${page === 'tiles' ? '<span class="muted" id="lv-status" role="status"></span>' : ''}<span style="flex:1"></span>${second ? '' : '<span class="lv-link" id="lv-link" hidden></span>'}
      ${second ? '<button class="btn" id="lv-full">Full screen</button>' : '<button class="btn" id="lv-open">Open on a second screen</button>'}</div><div id="lv-body" class="lv-body"></div>${second ? '<span class="lv-link lv-corner" id="lv-link" hidden></span>' : ''}`;
    if ($('lv-back')) $('lv-back').onclick = () => go('tiles');
    if ($('lv-full'))
      $('lv-full').onclick = async () => {
        const on = await api.liveFullscreen();
        $('lv-full').textContent = on ? 'Exit full screen' : 'Full screen';
      };
    if ($('lv-open'))
      $('lv-open').onclick = async () => {
        const r = await api.liveOpen();
        $('lv-status').textContent =
          r && r.second ? 'Opened on your second screen.' : 'Opened. Only one screen was found, so drag the window where you want it.';
        if ($('lv-stline')) {
          $('lv-stline').textContent = $('lv-status').textContent;
          $('lv-stline').dataset.k = '';
        }
      };
    status();
    linkDraw(true);
  }
  // the ON AIR panel of the landing page: off air, or the race with its phase, clock, lap and leader
  // (SlotForge Stage) a drag race: its frame, or null
  const dragNow = (): SF.DragFrame | null => (live() && !(gone && ['tiles', 'timing'].includes(page)) && V.dyn() && V.dyn().drag) || null;
  // the words of a drag race's phase for the bars of the pages
  const dragWords = (f: SF.DragFrame) => DragPhone.phaseWords(f);
  function air() {
    const el = $('lv-air');
    if (!el) return;
    const df = dragNow();
    if (df) {
      const html = `<span class="lv-airtag"><i aria-hidden="true"></i>On air</span><div class="lv-airtext" aria-live="polite"><strong>${esc(V.stat().title || 'Race')}</strong><span class="lv-airphase">${esc(dragWords(df))}</span></div><div class="lv-airfacts">${DragPhone.airFacts(df)}</div>`;
      if (el.dataset.k !== html) {
        el.dataset.k = html;
        el.className = 'lv-air on';
        el.innerHTML = html;
      }
      return;
    }
    if (!live() || gone) {
      if (el.dataset.k === 'off') return;
      el.dataset.k = 'off';
      el.className = 'lv-air';
      el.innerHTML =
        '<span class="lv-airtag">Off air</span><div class="lv-airtext" aria-live="polite"><strong>No race is running</strong><span class="muted">The pages below fill in as soon as a race starts on the race computer.</span></div>';
      return;
    }
  }
  function status() {
    air();
    const el = $('lv-status');
    if (!el) return;
    const df = dragNow();
    if (df) {
      const words = gone ? 'Closed on the race computer' : dragWords(df),
        sr = `${V.stat().title} · ${words}`,
        st = $('lv-stline');
      if (el.textContent !== sr) el.textContent = sr;
      if (st && st.dataset.k !== sr) {
        st.dataset.k = sr;
        st.innerHTML = `<span class="lv-st-t">${esc(V.stat().title)}</span><span class="lv-st-ph" data-phase="${esc(V.dyn().phase)}">${esc(words)}</span>`;
      }
      return;
    }
    el.textContent = 'No race is running.';
    const line = $('lv-stline');
    if (!line || line.dataset.k === '-') return;
    line.dataset.k = '-';
    line.innerHTML = '<span class="lv-st-t">No race is running</span>';
  }

  function go(p: string) {
    page = p;
    followedFrom = null; // (2.4.0 review: a page that is picked is kept; followResults sets it again after its own go)
    LiveCanvas.dispose(nodes);
    nodes = null;
    shell();
    draw(true);
  }

  // (2.5.0) the second screen's Home: the race computer's Home page, read-only (landing.js renderHome with into); a window without it shows the Live Race pages
  function drawHome(body: HTMLElement) {
    if (typeof renderHome !== 'function') return go('tiles');
    // (the settings of the race computer first: the setup, the drivers and cars in the lanes, the cards)
    Promise.resolve(api.getSettings ? api.getSettings() : null)
      .then((st): ReturnType<typeof renderHome> | void => {
        if (st) state.settings = st;
        if (page === 'home' && body.isConnected) return renderHome({ into: body });
      })
      .catch(() => {});
  }
  const homeAgain = () => {
    clearTimeout(homeTimer as ReturnType<typeof setTimeout>); // (null: nothing to clear; the DOM type takes no null)
    homeTimer = setTimeout(() => {
      if (page === 'home' && $('lv-body')) drawHome($('lv-body'));
    }, 500);
  };

  // ---- the pages ----
  function draw(fresh: boolean) {
    const body = $('lv-body');
    if (!body) return;
    setClean((['timing', 'results'].includes(page) && !!dragNow()) || page === 'home');
    if (page === 'home') {
      if (fresh) drawHome(body);
      return;
    }
    if (page === 'tiles') {
      // Live Desk (2.4.0): the ON AIR panel on top, then the pages that follow the race and the ones that run it, each as its own group
      dialWas = !!(dragNow() && dragNow()!.dials.open);
      body.innerHTML = `<div class="lv-desk"><section class="lv-air" id="lv-air"></section>${DragPhone.tilesHtml({ frame: dragNow(), locked: !!api.web && !api.directorAuthed!() })}</div>`;
      air();
      body.onclick = (e: MouseEvent) => {
        const b = (e.target as HTMLElement).closest('[data-go]');
        if (b && !b.disabled) go(b.dataset.go);
      };
      return;
    }
    if (page === 'rules') {
      body.innerHTML = `<div class="lv-rules">${RichText.text(state.settings.rules) ? RichText.clean(state.settings.rules) : '<span class="muted">No racing rules written yet. Add them under Racing Rules.</span>'}</div>`;
      return;
    }
    if (page === 'database') {
      if (fresh) {
        body.innerHTML = '';
        body.classList.add('ro');
        renderDatabase(body);
      }
      return;
    }
    body.classList.remove('ro');
    if (page === 'director' && api.web && !api.directorAuthed!()) return drawLogin(body, fresh); // log in first, race or not
    if (!dragNow()) {
      body.innerHTML = '<p class="muted lv-empty">No race is running. This page fills in as soon as a race starts.</p>';
      LiveCanvas.dispose(nodes);
      nodes = null;
      return;
    }
    if (page === 'timing') return drawTiming(body, fresh);
    if (page === 'results') return drawResults(body);
    if (DragPhone.PAGES.includes(page)) DragPhone.draw(page, body, dragCtx(), fresh);
  }

  const dragCtx = () => ({
    dyn: V.dyn(),
    now: V.clock(performance.now()),
    second,
    authed: !api.web || api.directorAuthed!(),
    raceId: V.stat().raceId,
    send,
    // (a phone sends its own dial-in without a login; the race computer's own page sends it as the race director)
    dial: (c: Record<string, unknown>) =>
      api.web && api.dialSend
        ? api.dialSend(c)
        : Promise.resolve(send({ type: 'drag', op: 'dial', entryId: c.entryId, us: c.us })).then(() => ({ ok: true, why: '' })),
    canSave: !api.web
  });
  // (SlotForge Stage) the result screen of a drag race: the one the race window has up, without its buttons
  function drawResults(body: HTMLElement) {
    const d = V.dyn();
    const html = `<div class="fullview drr-tvfit"><div>${DragResult.html({ frame: d.drag, book: d.book, rows: d.rows || [], view: (d.show && d.show.view) || (d.over ? 'over' : 'result'), runId: (d.show && d.show.runId) || '', look: V.stat().look || '', tv: true, over: !!d.over })}</div></div>`;
    const el = body as HTMLElement & { _drr?: string };
    if (el._drr === html && body.querySelector('.drr-tvfit')) return;
    el._drr = html;
    body.innerHTML = html;
  }

  // The second screen shows a result screen while the race window has one up (after a pair, a round and the event), and the race screen again after it.
  // A page that was picked by hand is kept.
  function followResults() {
    if (!second || !dragNow()) return false;
    const d = V.dyn(),
      up = !!(d.show && d.show.view) && !!d.book && d.book.slips.length > 0;
    if (up && page === 'timing') {
      go('results');
      followedFrom = 'timing';
      return true;
    }
    if (!up && page === 'results' && followedFrom !== null) {
      go(followedFrom);
      return true;
    }
    return false;
  }

  // On another device (a browser) the Race Director page asks for the password that was set in App Settings > Race Director.
  async function drawLogin(body: HTMLElement, fresh: boolean) {
    if (!fresh && $('lv-login')) return;
    let info = { passwordSet: true };
    try {
      info = await api.directorInfo!();
    } catch {
      /* the host is not reachable: show the form anyway */
    }
    if (!info.passwordSet) {
      body.innerHTML = `<div id="lv-login" class="card"><p>The Race Director can only be used on the main computer, because no password is set. Set one in App Settings > Race Director.</p></div>`;
      return;
    }
    body.innerHTML = `<form id="lv-login" class="card" style="max-width:360px"><div class="field"><label for="lv-pass">Password for the Race Director</label><input id="lv-pass" type="password" autocomplete="current-password"></div>
      <div class="row"><button class="btn primary" type="submit">Log in</button><span id="lv-loginmsg" class="error" role="alert">${esc((api.pairError && api.pairError()) || '')}</span></div>
      <p class="muted">Quicker: in App Settings > Race Director on the timing computer, press <em>Pair a phone</em> and scan the QR code.</p></form>`;
    $('lv-login').onsubmit = async (ev: SubmitEvent) => {
      ev.preventDefault();
      try {
        await api.directorLogin!($('lv-pass').value);
        draw(true);
      } catch (e: unknown) {
        $('lv-loginmsg').textContent =
          (e as Error & { code?: string }).code === 'wrong'
            ? 'Wrong password.'
            : (e as Error & { code?: string }).code === 'nopassword'
              ? 'No password is set on the main computer.'
              : 'Could not log in: ' + (e as Error & { code?: string }).message;
      }
    };
  }

  // The timing page shows only the widgets of the layout, as large as the window allows: no bar on top, no buttons (the control widgets are left out).
  // The bar (back, status, full screen) shows when the pointer moves or the screen is touched, and goes away again after a moment.
  function drawTiming(body: HTMLElement, fresh: boolean) {
    if (!nodes || fresh) {
      LiveCanvas.dispose(nodes);
      body.innerHTML = '<div class="fullview" id="lv-fv"><div class="canvas live" id="lv-canvas"></div></div>';
      nodes = LiveCanvas.build($('lv-canvas'), V.stat().layout, V.stat().lanes, {
        maxH: 0,
        imageSets: V.stat().imageSets
      });
    }
    LiveCanvas.paint(nodes, S());
  }
  const setClean = (on: boolean) => {
    if (host && host.classList) {
      if (on) host.classList.add('lv-clean');
      else {
        host.classList.remove('lv-clean');
        host.classList.remove('lv-show');
      }
    }
  };
  let revealT: ReturnType<typeof setTimeout> | null = null;
  const reveal = () => {
    if (!host || !host.classList) return;
    host.classList.add('lv-show');
    clearTimeout(revealT as ReturnType<typeof setTimeout>); // (null: nothing to clear; the DOM type takes no null)
    revealT = setTimeout(() => {
      if (host && host.classList) host.classList.remove('lv-show');
    }, 2500);
  };

  // Race Director: the race's buttons. The buttons are sent to the race in the main window.
  // The page is built once and then only updated, so a button never changes under your finger.
  // (audit 2026-11) every command names the race it was meant for, and Pause says which way it goes, so a slow phone or a double tap does no harm
  // (2.5.2) every command gets an id; the race answers in its live messages: the button that sent it shows Sending…, then Done, or a message says why not
  const pending = new Map();
  const mark = (el: HTMLElement | null | undefined, how: string) => {
    if (!el || !el.classList) return;
    el.classList.toggle('lv-sending', how === 'sending');
    el.classList.toggle('lv-done', how === 'done');
    if (how === 'done') setTimeout(() => el.classList && el.classList.remove('lv-done'), 1500);
  };
  const toast = (text: string) => {
    if (!host || !host.appendChild || typeof document === 'undefined') return;
    let t = $('lv-ack');
    if (!t) {
      t = document.createElement('div');
      t.id = 'lv-ack';
      t.className = 'lv-ack';
      t.setAttribute('role', 'alert');
      host.appendChild(t);
    }
    t.textContent = text;
    t.hidden = false;
    clearTimeout(t._t);
    t._t = setTimeout(() => (t.hidden = true), 6000);
  };
  const answered = () => {
    const acks = (V && V.dyn() && V.dyn().acks) || [];
    for (const [cid, ok, why] of acks) {
      const p = pending.get(cid);
      if (!p) continue;
      pending.delete(cid);
      clearTimeout(p.timer);
      mark(p.el, ok ? 'done' : '');
      if (!ok) toast('Not done: ' + (why || 'the race did not take it.'));
    }
  };
  const send = (cmd: SF.LiveCommand, el?: HTMLElement) => {
    const raceId = V && V.stat() ? V.stat().raceId : undefined,
      cid = Math.random().toString(36).slice(2, 12).padEnd(6, '0');
    const out = { ...cmd, ...(raceId ? { raceId } : {}), cid };
    mark(el, 'sending');
    // (follow-up audit) after 4 s without an answer the phone says the command was sent and keeps waiting, instead of asking for a second tap
    // (a second penalty); only after 30 s it says that nothing came back
    pending.set(cid, {
      el,
      timer: setTimeout(() => {
        if (!pending.has(cid)) return;
        toast('Sent. Waiting for the timing computer to confirm…');
        pending.get(cid).timer = setTimeout(() => {
          if (!pending.delete(cid)) return;
          mark(el, '');
          toast('No answer from the timing computer. Check the race screen before you press it again.');
        }, 26000);
      }, 4000)
    });
    return Promise.resolve(api.liveCommand(out)).then(sent => {
      if (sent === false) {
        // (it did not leave this device: the page has said so already)
        const p = pending.get(cid);
        if (p) clearTimeout(p.timer);
        pending.delete(cid);
        mark(el, '');
      }
      if (api.web && host && page === 'director' && !api.directorAuthed!()) draw(true); // (the login ran out: its page now)
    });
  };
  // ---- keeping up with the race ----
  let lastPaint = 0;
  // (2.5.2) how old the data is: the Live / Reconnecting pill, and the clock held while nothing comes in during a race
  let lastMsgAt = 0,
    linkKey = '',
    clockHeld = false;
  const heard = () => {
    lastMsgAt = performance.now();
    if (clockHeld && V) V.freeze(null);
    clockHeld = false;
  };
  function linkDraw(force?: boolean) {
    const el = $('lv-link'),
      ph = V && V.dyn() ? V.dyn().phase : '',
      flowing = ['running', 'paused'].includes(ph), // (follow-up audit: not the start lights: the race sends nothing during their random wait)
      age = lastMsgAt ? (performance.now() - lastMsgAt) / 1000 : 0,
      link = api.liveLink ? api.liveLink() : null;
    // a race whose messages stopped (one comes every second): the clocks stop where they are, instead of running on without the race
    if (V && flowing && lastMsgAt && age > 5 && !clockHeld) {
      clockHeld = true;
      V.freeze(lastMsgAt + 1000); // (follow-up audit: where the last real data put it, not 5 s on)
    }
    if (!el) return;
    let tone = '',
      text = '';
    if ((link && !link.connected) || (flowing && lastMsgAt && age > 5)) {
      tone = 'warn';
      text = 'Reconnecting' + (flowing && lastMsgAt && age >= 1 ? ` · ${Math.round(age)} s old` : ''); // (an age only while a race runs: outside one nothing is sent)
    } else if (link) {
      tone = 'ok';
      text = 'Live';
    }
    const key = tone + text;
    if (!force && key === linkKey) return;
    linkKey = key;
    el.hidden = !text;
    // (2.5.2) a tap on Reconnecting tries at once
    if (tone === 'warn' && api.liveReconnect) {
      if (el.setAttribute) el.setAttribute('role', 'button');
      el.title = 'Tap to reconnect now';
      el.onclick = () => api.liveReconnect!();
    } else {
      el.removeAttribute && el.removeAttribute('role');
      el.title = '';
      el.onclick = null;
    }
    if (el.classList) {
      el.classList.toggle('ok', tone === 'ok');
      el.classList.toggle('warn', tone === 'warn');
    }
    el.innerHTML = text ? `<i></i>${esc(text)}` : '';
  }
  // the dial-in tile opens and closes with the event
  let dialWas = false;
  function tilesAgain() {
    const f = dragNow(),
      open = !!(f && f.dials.open);
    if (open !== dialWas) {
      dialWas = open;
      draw(true);
    }
  }
  function repaint() {
    lastPaint = performance.now();
    status();
    if (!['tiles', 'rules', 'database', 'home'].includes(page)) draw(false);
  }
  async function mount(el: HTMLElement, opts: { second?: boolean } = {}) {
    unmount();
    const my = mountN; // (2.4.0 review: an unmount or another mount while this one waits ends this one)
    host = el;
    second = !!opts.second;
    gone = false;
    V = LiveShare.viewer();
    page = 'tiles';
    followedFrom = null;
    LiveCanvas.dispose(nodes);
    nodes = null;
    try {
      state.settings = await api.getSettings();
    } catch {
      /* keep what we have */
    }
    if (my !== mountN) return;
    if (api.web && api.startPage && api.startPage()) {
      await api.pairing!(); // (a scanned pairing QR code: logged in first, then straight to the page)
      if (my !== mountN) return;
      page = api.startPage();
    }
    let got = null;
    try {
      got = await api.liveGet();
    } catch {
      /* no race data yet: the pages open empty and fill in from the live messages */
    }
    if (my !== mountN) return;
    if (got && got.stat && !(second && got.closed)) {
      V.feedStatic(got.stat);
      if (got.dyn) V.feedDynamic(got.dyn, performance.now());
    }
    // (2.5.0) the second screen: Home until a race is there, then Race Timing (a phone or the Live Race tab keeps the tiles)
    if (second && page === 'tiles') page = live() ? 'timing' : 'home';
    offs.push(
      api.onLiveStatic((s: any) => {
        // any: wire data
        heard();
        gone = false;
        V.feedStatic(s);
        LiveCanvas.dispose(nodes);
        nodes = null;
        if (second && page === 'home') return go('timing'); // (2.5.0: Start race on the race computer: Race Timing by itself)
        if (followResults()) return;
        if (page !== 'tiles') draw(true);
        status();
      })
    );
    // a message that does not fit (one was missed, for instance after the wifi dropped out for a moment): fetch the whole state from the app and carry on from there
    // (audit 2026-11) messages that come in while the whole state is fetched are kept and fed after it (the ones already in it are skipped as stale),
    // so a phone does not stay a step behind or fetch again and again
    let syncing = false,
      held: any[] = []; // any: wire data, the messages kept while the whole state is fetched
    const onDyn = (d: any) => {
      // any: wire data
      if (!V) return;
      heard();
      if (syncing) {
        if (held.length < 200) held.push(d);
        return;
      }
      const fed = V.feedDynamic(d, performance.now());
      if (fed) gone = false;
      answered();
      if (fed) {
        if (second && page === 'home' && live()) return go('timing'); // (audit 2026-11: the race was there before its first message: Home leaves now)
        if (followResults()) return;
        if (page === 'tiles') tilesAgain();
        if (page !== 'tiles' && !nodes && page === 'timing') draw(true);
        else repaint();
      } else if (V.needsSync()) resync();
    };
    const resync = async () => {
      if (syncing) return;
      syncing = true;
      held = [];
      const mine = V; // (2.4.0 review: the viewer from before the wait, so an unmount or a new mount is seen)
      let ok = false;
      try {
        const g = await api.liveGet();
        if (V && V === mine && g && g.stat) {
          if (!V.stat() || V.stat().raceId !== g.stat.raceId) {
            V.feedStatic(g.stat);
            LiveCanvas.dispose(nodes);
            nodes = null;
          }
          if (g.dyn) V.feedDynamic(g.dyn, performance.now());
          gone = false;
          ok = true;
        }
      } catch {
        /* the next message tries again */
      } finally {
        syncing = false;
      }
      const later = held;
      held = [];
      if (!V || V !== mine) return;
      answered(); // (follow-up audit: an answer that came with the whole state)
      // the kept messages, oldest first; the last one that fits paints
      let painted = false;
      for (const d of later) if (V.feedDynamic(d, performance.now())) painted = true;
      if (later.length) answered();
      if (ok || painted) {
        if (second && page === 'home' && live()) return go('timing');
        if (followResults()) return;
        if (page === 'tiles') tilesAgain();
        if (page !== 'tiles' && !nodes && page === 'timing') draw(true);
        else repaint();
      }
    };
    offs.push(api.onLive(onDyn));
    if (api.onLiveClosed)
      offs.push(
        api.onLiveClosed(() => {
          // (2.5.0) the race computer left its race: Home again, and the next race starts fresh
          if (!second) {
            gone = true;
            if (page === 'tiles' || page === 'timing') draw(true);
            status();
            return;
          }
          V = LiveShare.viewer();
          go('home');
        })
      );
    if (second && api.onHomeChanged) offs.push(api.onHomeChanged(homeAgain));
    if (second && api.onSettingsChanged) {
      // (audit 2026-11) a theme, depth or layer change on the race computer shows here at once (debounced: the settings are written often)
      let lookT: ReturnType<typeof setTimeout> | null = null;
      offs.push(
        api.onSettingsChanged(() => {
          clearTimeout(lookT as ReturnType<typeof setTimeout>); // (null: nothing to clear; the DOM type takes no null)
          lookT = setTimeout(async () => {
            try {
              state.settings = await api.getSettings();
            } catch {
              return;
            }
            if (typeof applyTheme === 'function') applyTheme();
            if (typeof applyDepth === 'function') applyDepth();
            if (typeof applyLayers === 'function') applyLayers();
          }, 300);
        })
      );
    }
    lastMsgAt = performance.now();
    linkKey = '';
    clockHeld = false;
    if (api.onLiveLink) offs.push(api.onLiveLink(() => linkDraw()));
    let tick = 0;
    ticker = setInterval(() => {
      if (tick++ % 3 === 0) linkDraw();
      if (!live() || page === 'tiles') return;
      const df = dragNow(),
        going = ['running', 'countdown'].includes(V.dyn().phase);
      // (2.4.0 review, speed) no second paint when a live message has just painted; the tree of a drag race is painted 30 times a second, so a lamp
      // on the second screen is not a tenth of a second late
      if (going && performance.now() - lastPaint >= (df && page === 'timing' ? 28 : 90)) repaint();
      else if (df && page === 'director' && performance.now() - lastPaint >= 900) repaint(); // (its clock)
    }, 33); // clocks keep running between messages
    if (second && !keyOff) {
      keyOff = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          api.liveFullscreen(false);
          if ($('lv-full')) $('lv-full').textContent = 'Full screen';
        }
      };
      document.addEventListener('keydown', keyOff);
    }
    host.onpointermove = reveal;
    host.onpointerdown = reveal;
    shell();
    if (!followResults()) draw(true); // A second display can open after the race has already ended: use the state we just fetched, not only a later live message.
  }
  function unmount() {
    mountN++; // (2.4.0 review)
    clearTimeout(homeTimer as ReturnType<typeof setTimeout>); // (null: nothing to clear; the DOM type takes no null)
    if (host) {
      host.onpointermove = null;
      host.onpointerdown = null;
      if (host.classList) {
        host.classList.remove('lv-clean');
        host.classList.remove('lv-show');
      }
    }
    clearTimeout(revealT as ReturnType<typeof setTimeout>); // (null: nothing to clear; the DOM type takes no null)
    if (keyOff) {
      document.removeEventListener('keydown', keyOff);
      keyOff = null;
    }
    offs.forEach(f => f());
    offs = [];
    clearInterval(ticker as ReturnType<typeof setInterval>); // (null: nothing to clear; the DOM type takes no null)
    ticker = null;
    host = null;
    V = null;
    LiveCanvas.dispose(nodes);
    nodes = null;
  }
  return { mount, unmount, go, nodes: () => nodes };
})();
