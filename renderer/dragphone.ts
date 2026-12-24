// The Live Race pages of a drag race (docs/previews/second-screens.html §1, §4 and §5): the tiles, the qualifying order and the ladder, the time
// slips (looked up by car number or name), who is on deck, a racer's own dial-in and the Race Director page. Everything is drawn from what the race
// window sent (the frame and the book, liveshare.ts); a button only sends a command, which server.ts and dragscreen.ts check. liveview.ts owns the
// page around it: it calls draw() with the box, and send() goes out with its own answer.
const DragPhoneLib = (function (root: any) {
  // any: the page's window or Node's globalThis; the modules it uses are read from it by name
  const node = typeof module !== 'undefined';
  const F: typeof DragFrameLib = node ? require!('./dragframe.js') : root.DragFrame;
  const SL: typeof DragSlipUiLib = node ? require!('./dragslipui.js') : root.DragSlipUi;
  const LANES: Drag.Lane[] = ['L', 'R'];
  const { esc, fmt, fmtRt } = SL;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  // id, name, what it is, picture; the last two change the race
  const TILES: [string, string, string, string][] = [
    ['timing', 'Race timing', 'The tree, the run as it happens and the last time slip', 'timer'],
    ['board', 'Qualifying / Ladder', 'The qualifying order with the bump line, then the ladder', 'trophy'],
    ['slips', 'Time slips', 'Look up any pass by car number or name', 'slip'],
    ['pairs', 'Pairings / On deck', 'Who runs now, who is on deck, when you are up', 'pairs'],
    ['database', 'Database', 'Racers, cars and the strip records', 'db'],
    ['rules', 'Racing rules', "The club's rules and the rule profile in words", 'book']
  ];
  const RUN: [string, string, string, string][] = [
    ['director', 'Race Director', 'Call pairs, arm the tree, fouls and reruns', 'radio'],
    ['dial', 'Enter your dial-in', 'Bracket: send your dial-in (when the event allows it)', 'dial']
  ];
  const PAGES = ['board', 'slips', 'pairs', 'dial', 'director'];
  const I: Record<string, string> = {
    swap: '<path d="M7 4L3 8l4 4M3 8h18M17 12l4 4-4 4M21 16H3"/>',
    timer: '<circle cx="12" cy="14" r="8"/><path d="M12 10v4l2 2M10 2h4"/>',
    trophy:
      '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2z"/>',
    slip: '<path d="M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h3"/>',
    pairs:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5M3 12c0 1.66 4 3 9 3s9-1.34 9-3"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M6.5 17H20v5H6.5A2.5 2.5 0 0 1 4 19.5"/>',
    radio:
      '<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14"/>',
    dial: '<path d="M12 20a8 8 0 1 0-8-8"/><path d="m12 12 4-4M4 20h4"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    call: '<path d="m3 11 18-5v12L3 13v-2z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    arm: '<path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    abort: '<path d="M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86z"/><path d="m15 9-6 6M9 9l6 6"/>',
    rerun: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    next: '<path d="m5 4 10 8-10 8z"/><path d="M19 5v14"/>',
    pencil: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    bye: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 1-2-2z"/>'
  };
  const ico = (n: string) =>
    `<i class="dph-i dph-i-${n}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg></i>`;

  // what the pages are drawn from: the viewer's data and what this device may do
  interface Ctx {
    dyn: any; // any: the live race as it came in (wire data; the race window made it, applyDynamic checked its shape)
    now: number;
    second: boolean;
    /** this device can send Race Director commands (the race computer itself, or a phone that logged in) */
    authed: boolean;
    raceId: string;
    send: (cmd: SF.LiveCommand, el?: HTMLElement) => unknown;
    dial: ((c: Record<string, unknown>) => Promise<{ ok: boolean; why: string }>) | null;
    canSave: boolean;
  }
  const frameOf = (c: Ctx): SF.DragFrame => c.dyn.drag;
  const bookOf = (c: Ctx): SF.DragBook => c.dyn.book;
  const short = (n: string) => {
    const p = n.split(' ');
    return p.length > 1 ? p.slice(1).join(' ') : n;
  };

  // ---- the race computer left its race: the pages say so until the next race sends something ----
  const CLOSED = 'This race was closed on the race computer.';
  let listening = false,
    closed = false,
    closedAt: number | null = null, // (the moment of the last picture of that race; a newer one is a race that is on)
    box_: HTMLElement | null = null;
  function listen() {
    const api: typeof window.api | undefined = root.api;
    if (listening || !api || !api.onLiveClosed) return;
    listening = true;
    api.onLiveClosed(() => {
      closed = true;
      closedAt = null;
      if (cur && box_ && box_.isConnected && box_.querySelector('.dph-page')) again(box_.querySelector('.dph-page') as HTMLElement);
    });
  }
  function isClosed(f: SF.DragFrame) {
    if (!closed) return false;
    if (closedAt === null) closedAt = f.at;
    if (f.at !== closedAt) closed = false;
    return closed;
  }

  // ---- the tiles ----
  const tile = (t: [string, string, string, string], o: { lock?: boolean; run?: boolean; off?: boolean } = {}) =>
    `<button type="button" class="dph-tile${t[0] === 'director' ? ' dph-special' : ''}" data-go="${t[0]}"${o.off ? ' disabled' : ''}>${ico(t[3])}<strong>${esc(t[1])}</strong><span>${esc(t[2])}</span><em aria-hidden="true"></em>${o.lock ? `<b class="dph-lock" title="Password">${ico('lock')}</b>` : ''}</button>`;
  function tilesHtml(o: { frame: SF.DragFrame | null; locked: boolean }) {
    listen();
    if (o.frame && isClosed(o.frame)) o = { ...o, frame: null };
    const open = !!(o.frame && o.frame.dials.open);
    return `<section class="dph-g"><h3 class="lv-gh">Follow the race<small>These pages only show the race</small></h3><div class="dph-tiles">${TILES.map(t => tile(t)).join('')}</div></section><section class="dph-g"><h3 class="lv-gh">Run the race<small>These pages change the race</small></h3><div class="dph-tiles">${tile(RUN[0], { lock: o.locked })}${tile(open || !o.frame ? RUN[1] : ['dial', 'Enter your dial-in', o.frame && o.frame.event.done ? 'The event is over' : 'Not in this event', 'dial'], { off: !open })}</div></section>`;
  }
  // the facts beside ON AIR: the round, the pair, who is on the strip
  function airFacts(f: SF.DragFrame) {
    if (isClosed(f)) return '';
    const r = f.round,
      fact = (k: string, v: string) => `<span class="lv-airfact"><small>${esc(k)}</small><b class="mono">${v}</b></span>`;
    if (f.state === 'done') return fact('Runs', String(f.event.runs));
    const on = LANES.filter(l => f.lane[l] && f.lane[l]!.name);
    return (
      (r.of > 1 ? fact(f.qual && r.step === 'qualifying' ? 'Session' : 'Round', `${r.no} / ${r.of}`) : '') +
      (r.pairs ? fact('Pair', `${r.pair} / ${r.pairs}`) : '') +
      (on.length
        ? `<span class="lv-airfact"><small>${['idle', 'between', 'aborted'].includes(f.state) ? 'Next pair' : 'On the strip'}</small><b class="dph-who">${on.map(l => `<i class="dph-lt dph-${l}">${esc(f.labels[l])}</i>${esc(f.lane[l]!.name.split(' ')[0])}`).join(' ')}</b></span>`
        : '')
    );
  }
  const phaseWords = (f: SF.DragFrame) => (isClosed(f) ? 'Closed' : [f.round.stepName, F.STATE[f.state] || ''].filter(Boolean).join(' · '));

  // ---- the qualifying order and the ladder ----
  function boardHtml(c: Ctx) {
    const f = frameOf(c),
      b = bookOf(c);
    let out = '';
    if (f.ladder && f.ladder.rounds.length) {
      const seat = (s: SF.DragSeatVm, p: SF.DragLadderPair) =>
        `<div class="${s.win ? 'dph-win' : ''} ${s.out ? 'dph-out' : ''} ${s.lane ? 'dph-' + s.lane : ''}"><small>${s.seed ?? ''}</small><span>${esc(s.name || s.tbd || 'Bye')}</span><em>${s.name && p.done && !p.bye ? fmt(b, s.et) : ''}</em></div>`;
      out += `<section class="dph-card"><h3>Ladder${f.ladder.cls ? ' · ' + esc(f.ladder.cls) : ''}</h3><div class="dph-lad">${f.ladder.rounds
        .map(
          r =>
            `<div class="dph-rd"><h4>${esc(r.name)}</h4>${r.pairs.map(p => `<div class="dph-pr${p.now ? ' dph-now' : ''}">${seat(p.a, p)}${seat(p.b, p)}</div>`).join('')}</div>`
        )
        .join('')}</div></section>`;
    }
    const q = f.qual;
    if (q && q.rows.length)
      out += `<section class="dph-card"><h3>Qualifying<small>${q.sessions > 1 ? `Session ${Math.min(q.session, q.sessions)} of ${q.sessions}` : ''}</small></h3><table class="dph-q"><thead><tr><th>No.</th><th>Racer</th><th>ET</th><th>${SL.unitHead(b)}</th><th class="dph-wide">R/T</th></tr></thead><tbody>${q.rows
        .map(
          r =>
            `<tr class="${r.inField ? '' : 'dph-dim'}"><td>${ok(r.et) ? r.pos : '–'}</td><td><b>${esc(r.name)}</b><small>${esc(r.car)}</small></td><td>${fmt(b, r.et)}</td><td>${SL.speed(b, r.mmps)}</td><td class="dph-wide">${fmtRt(b, r.rt)}</td></tr>${r.bump && q.showBump ? `<tr class="dph-bump"><td colspan="5">Bump · ${fmt(b, r.et)}</td></tr>` : ''}`
        )
        .join('')}</tbody></table></section>`;
    if (!out) {
      const rows = c.dyn.rows as SF.DragResultRow[] | undefined;
      const list = rows && rows.length ? rows.map(r => [r.name, r.car, r.et] as const) : best(b);
      out = list.length
        ? `<section class="dph-card"><h3>Best passes</h3><table class="dph-q"><tbody>${list.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r[0])}</b><small>${esc(r[1])}</small></td><td>${fmt(b, r[2])}</td></tr>`).join('')}</tbody></table></section>`
        : '<p class="dph-none">No passes yet.</p>';
    }
    return out;
  }
  function racers(b: SF.DragBook) {
    const m = new Map<
      string,
      { id: string; name: string; car: string; num: string; cls: string; passes: { s: SF.DragSlip; x: SF.DragSlipLane }[] }
    >();
    for (const s of b.slips)
      for (const l of LANES) {
        const x = s.lanes[l];
        if (!x || !x.id) continue;
        const r = m.get(x.id) || { id: x.id, name: x.name, car: x.car, num: x.num, cls: x.cls, passes: [] };
        r.passes.push({ s, x });
        m.set(x.id, r);
      }
    return [...m.values()].sort((a, c) => a.name.localeCompare(c.name));
  }
  const bestOf = (r: ReturnType<typeof racers>[number]) => {
    const l = r.passes.filter(p => SL.counts(p.x) && !p.s.rerun).map(p => p.x.et!);
    return l.length ? Math.min(...l) : null;
  };
  const best = (b: SF.DragBook) =>
    racers(b)
      .map(r => [r.name, r.car, bestOf(r)] as const)
      .filter(r => ok(r[2]))
      .sort((a, c) => a[2]! - c[2]!);

  // ---- the time slips ----
  const mem = { q: '', who: '', run: '', me: '', dial: null as number | null, dialFor: '', sent: '', sending: false, buzzed: '', edit: '' };
  try {
    mem.me = (typeof localStorage !== 'undefined' && localStorage.getItem('dph-me')) || '';
  } catch {
    /* a browser that keeps nothing: picked again next time */
  }
  // a search: every word is found in the number, the name, the car or the class ('427', 'bakker pro')
  function find(b: SF.DragBook, q: string) {
    const words = q.toLowerCase().replace(/#/g, '').split(/\s+/).filter(Boolean);
    const all = racers(b);
    if (!words.length) return all;
    const hit = all.filter(r => {
      const t = [r.num, r.name, r.car, r.cls].join(' ').toLowerCase();
      return words.every(w => t.includes(w));
    });
    // (a number that is a car's own comes first)
    return hit.sort((a, c) => Number(c.num === words[0]) - Number(a.num === words[0]));
  }
  const initials = (n: string) =>
    n
      .split(' ')
      .filter(Boolean)
      .map((w, i, a) => (i === 0 || i === a.length - 1 ? w[0] : ''))
      .join('')
      .toUpperCase();
  const whoHtml = (r: { name: string; car: string; num: string; cls: string }, k: string, v: string, tag = 'div', attr = '') =>
    `<${tag} class="dph-whoc" ${attr}><span class="dph-av">${esc(initials(r.name))}</span><span><b>${esc(r.name)}</b><small>${esc([r.num ? '#' + r.num : '', r.car, r.cls].filter(Boolean).join(' · '))}</small></span><span class="dph-best"><small>${esc(k)}</small><b>${v}</b></span></${tag}>`;
  const tagOf = (s: SF.DragSlip) => {
    const n = (/\d+/.exec(s.roundName) || [''])[0];
    return s.step === 'qualifying'
      ? 'Q' + (n || s.round || '')
      : /final/i.test(s.roundName)
        ? /semi/i.test(s.roundName)
          ? 'SF'
          : /quarter/i.test(s.roundName)
            ? 'QF'
            : 'F'
        : /round/i.test(s.roundName) && n
          ? 'R' + n
          : s.stepName.slice(0, 2);
  };
  function slipRow(b: SF.DragBook, p: { s: SF.DragSlip; x: SF.DragSlipLane }, top: number | null) {
    const { s, x } = p,
      other = s.lanes[x.lane === 'L' ? 'R' : 'L'];
    const vs = s.step === 'qualifying' || s.step === 'practice' ? s.stepName : other && other.name ? 'vs ' + other.name : 'Bye run';
    const res = s.rerun
      ? 'RERUN'
      : x.fouls.length
        ? (SL.WHY[x.fouls[0]] || x.fouls[0]).toUpperCase()
        : s.winner
          ? x.win
            ? 'WIN'
            : 'OUT'
          : '';
    const sub = s.title.split(' · ').slice(1).join(' · ');
    return `<button type="button" class="dph-srow dph-${x.lane}" data-dph-run="${esc(s.runId)}"><span class="dph-rd2">${esc(tagOf(s))}<small>${esc(sub)}</small></span><i class="dph-ls"></i><span class="dph-vs"><b>${esc(vs)}</b>R/T ${fmtRt(b, x.rt)}${s.reason === 'holeshot' && x.win ? ' · <u>HOLE</u>' : ''}</span><span class="dph-et${ok(x.et) && x.et === top && !x.fouls.length ? ' dph-bst' : ''}">${fmt(b, x.et)}<small class="${x.win ? 'dph-w' : ''}">${esc(res)}</small></span><em aria-hidden="true"></em></button>`;
  }
  function slipHtml(b: SF.DragBook, s: SF.DragSlip, canSave: boolean) {
    const st = SL.story(b, s),
      t = SL.when(s.date),
      xs = LANES.filter(l => s.lanes[l]).map(l => s.lanes[l]!);
    const row = (k: string, f: (x: SF.DragSlipLane) => string, cls = '') =>
      `<tr class="${cls}"><td>${esc(k)}</td>${xs.map(x => f(x)).join('')}</tr>`;
    const td = (v: string, cls = '') => `<td class="${cls}">${v}</td>`;
    const c = s.conditions,
      cond = c
        ? [
            ok(c.trackC) ? `Track ${c.trackC} °C` : '',
            ok(c.airC) ? `Air ${c.airC} °C` : '',
            ok(c.humidity) ? `Humidity ${c.humidity} %` : '',
            c.prep ? 'Prep ' + c.prep : ''
          ].filter(Boolean)
        : [];
    return `<article class="dph-slip"><header><b>${esc(s.title)}</b><span>${esc([b.name, t.time].filter(Boolean).join(' · '))}</span></header><table><thead><tr><th></th>${xs.map(x => `<th class="dph-${x.lane}">${x.win ? '<i class="dph-wl" aria-label="Winner"></i>' : ''}${esc(short(x.name))}<small>${x.lane === 'L' ? 'Left' : 'Right'}${x.num ? ' · #' + esc(x.num) : ''}</small></th>`).join('')}</tr></thead><tbody>${s.handicap !== 'none' ? row(s.handicap === 'index' ? 'Index' : 'Dial-in', x => td(fmt(b, x.dialUs))) : ''}${row('R/T', x => td(fmtRt(b, x.rt), x.fouls.includes('redLight') ? 'dph-neg' : ''))}${SL.roles(
      b
    )
      .map(r => row(r.label, x => td(fmt(b, x.splits[r.role]))))
      .join(
        ''
      )}${row('ET', x => td(fmt(b, x.et), x.low || x.record ? 'dph-lo' : ''), 'dph-etr')}${row(SL.unitHead(b), x => td(SL.speed(b, x.mmps)))}${row('Package', x => td(fmt(b, x.package)))}${xs.some(x => x.fouls.length) ? row('Foul', x => td(esc(x.fouls.map(q => SL.WHY[q] || q).join(', ')), 'dph-neg dph-txt')) : ''}</tbody></table><footer><b>${esc(st.big)}${st.unit ? `<small> ${esc(st.unit)}</small>` : ''}</b><span>${s.reason === 'holeshot' ? '<u>HOLESHOT</u> ' : ''}${esc(st.plain || st.note)}</span></footer></article>${cond.length ? `<p class="dph-cond">${esc(cond.join(' · '))}</p>` : ''}${canSave ? `<button type="button" class="btn primary dph-wideb" data-dph="save">${SL.icon('image')}Save picture, print or PDF</button>` : ''}`;
  }
  function slipsList(c: Ctx) {
    const b = bookOf(c);
    const run = mem.run && b.slips.find(s => s.runId === mem.run);
    if (run) return `<button type="button" class="btn dph-back" data-dph="list">All slips</button>${slipHtml(b, run, c.canSave)}`;
    if (!b.slips.length) return '<p class="dph-none">No passes yet. The slips come here after every run.</p>';
    const hits = find(b, mem.q),
      one = (mem.who && hits.find(r => r.id === mem.who)) || (hits.length === 1 ? hits[0] : null);
    if (one) {
      const top = bestOf(one);
      return `${hits.length > 1 ? '<button type="button" class="btn dph-back" data-dph="all">All racers</button>' : ''}${whoHtml(one, 'Best ET', `<u class="dph-lo">${fmt(b, top)}</u>`)}<div class="dph-list"><div class="dph-sh">${one.passes.length} ${one.passes.length === 1 ? 'pass' : 'passes'} · newest first</div>${one.passes.map(p => slipRow(b, p, top)).join('')}</div>`;
    }
    if (!hits.length) return `<p class="dph-none">No racer of this event has “${esc(mem.q)}” in the number, the name or the car.</p>`;
    return hits.map(r => whoHtml(r, 'Best ET', fmt(b, bestOf(r)), 'button', `type="button" data-dph-who="${esc(r.id)}"`)).join('');
  }

  // ---- the pairings ----
  function pairs(f: SF.DragFrame) {
    const idle = ['idle', 'between', 'aborted', 'done'].includes(f.state);
    const cur = !idle
      ? { L: (f.lane.L && f.lane.L.name) || '', R: (f.lane.R && f.lane.R.name) || '', label: f.round.label || f.round.sub }
      : null;
    return { cur, next: f.state === 'done' ? [] : f.next };
  }
  // where a racer stands in the queue: 0 = on the strip, 1 = the next pair ...; -1: not in it
  function queueOf(f: SF.DragFrame, name: string) {
    const p = pairs(f);
    if (!name) return { at: -1, lane: '' as '' | Drag.Lane, pair: null as SF.DragFramePair | null };
    if (p.cur && (p.cur.L === name || p.cur.R === name)) return { at: 0, lane: (p.cur.L === name ? 'L' : 'R') as Drag.Lane, pair: null };
    const i = p.next.findIndex(x => x.L === name || x.R === name);
    return i < 0
      ? { at: -1, lane: '' as const, pair: null }
      : { at: i + 1, lane: (p.next[i].L === name ? 'L' : 'R') as Drag.Lane, pair: p.next[i] };
  }
  const names = (f: SF.DragFrame): { id: string; name: string }[] => {
    const m = new Map<string, string>();
    const add = (id: string, n: string) => id && n && m.set(id, n);
    if (f.qual) f.qual.rows.forEach(r => add(r.id, r.name));
    if (f.ladder) f.ladder.rounds.forEach(r => r.pairs.forEach(p => [p.a, p.b].forEach(s => add(s.id, s.name))));
    f.dials.rows.forEach(r => add(r.id, r.name));
    LANES.forEach(l => f.lane[l] && add(f.lane[l]!.entryId, f.lane[l]!.name));
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  };
  const lt = (f: SF.DragFrame, l: Drag.Lane) => `<i class="dph-lt dph-${l}">${esc(f.labels[l])}</i>`;
  const seatOf = (f: SF.DragFrame, l: Drag.Lane, n: string) => (n ? `<span class="dph-seat">${lt(f, l)}${esc(n)}</span>` : '');
  function pairsHtml(c: Ctx) {
    const f = frameOf(c),
      list = names(f),
      me = list.find(r => r.id === mem.me),
      p = pairs(f),
      q = queueOf(f, me ? me.name : '');
    const both = (L: string, R: string) =>
      `<span class="dph-qn">${seatOf(f, 'L', L)}${L && R ? '<s>vs</s>' : ''}${seatOf(f, 'R', R)}${!L || !R ? '<s>bye run</s>' : ''}</span>`;
    let deck = '';
    if (me && q.at >= 0) {
      const L = q.at ? q.pair!.L : p.cur!.L,
        R = q.at ? q.pair!.R : p.cur!.R,
        words = q.at === 0 ? "You're up now" : q.at === 1 ? (p.cur ? "You're on deck" : "You're up next") : 'Get ready';
      const box = (l: Drag.Lane, n: string) =>
        `<div class="dph-${l}${n === me.name ? ' dph-me' : ''}"><small>${l === 'L' ? 'Left' : 'Right'}${n === me.name ? ' · you' : ''}</small><b>${esc(n || 'Bye run')}</b></div>`;
      const before = q.at === 0 ? 0 : q.at - (p.cur ? 0 : 1);
      deck = `<section class="dph-deck"><span class="dph-k"><i></i>${words}</span><h3>${esc(q.at ? q.pair!.label : p.cur!.label)} · ${q.lane === 'L' ? 'Left' : 'Right'} lane</h3><div class="dph-vsbox">${box('L', L)}<em>vs</em>${box('R', R)}</div><p>${q.at === 0 ? 'Bring your car to the start.' : before === 0 ? 'You run as soon as this pair is called.' : `${before} ${before === 1 ? 'pair' : 'pairs'} before you.`}</p></section>`;
    } else if (me && f.state !== 'done') deck = `<p class="dph-none">${esc(me.name)} is not in the next pairs.</p>`;
    const row = (k: string, L: string, R: string, tag: string, cls = '') =>
      `<div class="dph-qrow ${cls}"><span class="dph-p">${esc(k)}</span>${both(L, R)}<span class="dph-pill">${esc(tag)}</span></div>`;
    const mine = (L: string, R: string) => (me && (L === me.name || R === me.name) ? ' dph-meq' : '');
    const words = p.cur ? ['On deck', 'In the hole'] : ['Next', 'On deck', 'In the hole'];
    const queue =
      (p.cur ? row(p.cur.label, p.cur.L, p.cur.R, 'Now', 'dph-nowq' + mine(p.cur.L, p.cur.R)) : '') +
      p.next.map((x, i) => row(x.label, x.L, x.R, words[i] || '', mine(x.L, x.R))).join('');
    let round = '';
    if (f.ladder && f.ladder.rounds.length && f.round.step !== 'qualifying') {
      const r = f.ladder.rounds.find(x => x.no === f.ladder!.current) || f.ladder.rounds[0];
      round = `<div class="dph-list"><div class="dph-sh">${esc(r.name)}</div>${r.pairs.map((x, i) => `<div class="dph-qrow"><span class="dph-p">Pair ${i + 1}</span><span class="dph-qn">${[x.a, x.b].map(s => `<span class="${s.win ? 'dph-win' : s.out ? 'dph-out' : ''}">${esc(s.name || s.tbd || 'Bye')}</span>`).join('<s>vs</s>')}</span><span class="dph-pill">${x.done ? 'Done' : x.now ? 'Now' : ''}</span></div>`).join('')}</div>`;
    }
    return `${deck}<div class="dph-list"><div class="dph-sh">${esc([f.round.title.startsWith(f.round.stepName) ? '' : f.round.stepName, f.round.title].filter((x, i, a) => x && a.indexOf(x) === i).join(' · '))}</div>${queue || '<p class="dph-none">No more pairs in this step.</p>'}</div>${round}<label class="dph-sw">${ico('bell')}<span>Follow<small>Your phone buzzes when you are on deck and when you are called (if it can)</small></span><select data-dph-me><option value="">Nobody</option>${list.map(r => `<option value="${esc(r.id)}"${r.id === mem.me ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>`;
  }
  // a buzz when the followed racer is on deck and when the pair is called
  function buzz(c: Ctx) {
    const f = frameOf(c),
      me = names(f).find(r => r.id === mem.me);
    if (!me) return '';
    const q = queueOf(f, me.name);
    const k = q.at === 0 ? 'now' + f.runId : q.at === 1 ? 'deck' + q.pair!.id : '';
    if (!k || k === mem.buzzed) return '';
    mem.buzzed = k;
    if (typeof navigator !== 'undefined' && navigator.vibrate && navigator.userActivation?.hasBeenActive)
      navigator.vibrate(q.at === 0 ? [300, 120, 300] : 200);
    return k;
  }

  // ---- a racer's own dial-in ----
  const STEPS = [-10000, -5000, 5000, 10000];
  function dialHtml(c: Ctx) {
    const f = frameOf(c),
      b = bookOf(c);
    if (!f.dials.open) return '<p class="dph-none">This event does not take dial-ins from phones. Tell yours to the race director.</p>';
    const r = f.dials.rows.find(x => x.id === mem.me);
    const pick = `<label class="dph-sw"><span>You are</span><select data-dph-me><option value="">Pick your name</option>${f.dials.rows.map(x => `<option value="${esc(x.id)}"${x.id === mem.me ? ' selected' : ''}>${esc(x.name)}${x.car ? ' · ' + esc(x.car) : ''}</option>`).join('')}</select></label>`;
    if (!r) return pick;
    if (mem.dialFor !== r.id) {
      mem.dialFor = r.id;
      mem.dial = null;
      mem.sent = '';
    }
    const who = racers(b).find(x => x.id === r.id),
      last = who ? who.passes.filter(p => SL.counts(p.x)).slice(0, 3) : [];
    const base = r.us ?? (last.length ? Math.round(last[0].x.et! / 1000) * 1000 : 1000000);
    const v = mem.dial ?? base;
    const d3 = (us: number | null) => (us === null ? 'none' : (us / 1e6).toFixed(Math.max(3, us % 1000 ? 4 : 3)));
    const same = v === r.us;
    return `${pick}${whoHtml({ name: r.name, car: r.car, num: who ? who.num : '', cls: who ? who.cls : '' }, 'Now', d3(r.us))}<section class="dph-dial"><div class="dph-bigd"><button type="button" data-dph-step="-1000" aria-label="Quicker"${r.locked ? ' disabled' : ''}>−</button><div><b>${d3(v)}</b><small>${r.us !== null && !same ? 'was ' + d3(r.us) + ' · ' : ''}step 0.001 s</small></div><button type="button" data-dph-step="1000" aria-label="Slower"${r.locked ? ' disabled' : ''}>+</button></div><div class="dph-steps">${STEPS.map(s => `<button type="button" data-dph-step="${s}"${r.locked ? ' disabled' : ''}>${s < 0 ? '−' : '+'}${(Math.abs(s) / 1e6).toFixed(3).slice(1)}</button>`).join('')}</div>${last.length ? `<div class="dph-sh2">Your last passes</div><div class="dph-lasts">${last.map(p => `<div>${esc(tagOf(p.s))}<b>${fmt(b, p.x.et)}</b></div>`).join('')}</div>` : ''}<div class="dph-lockl">${ico('lock')}${r.locked ? 'Your pair is called: the dial-in is locked.' : 'Locks when your pair is called.'}</div><button type="button" class="btn primary dph-send" data-dph="senddial"${r.locked || same || mem.sending ? ' disabled' : ''}>${mem.sending ? 'Sending…' : same ? 'This is your dial-in' : 'Send dial-in ' + d3(v)}</button></section>${mem.sent ? `<div class="dph-sent" role="status">${mem.sent}</div>` : ''}`;
  }

  // ---- the Race Director page ----
  const RC: Record<string, string> = {
    prestage: '#ffe28a',
    staged: '#f2b705',
    tree: '#f2b705',
    running: '#3ecf8e',
    result: '#f4f1e8',
    red: '#e5484d',
    review: '#6b9bd8'
  };
  function saying(f: SF.DragFrame): { title: string; what: string } {
    if (f.call && ['stop', 'lanecall', 'repair'].includes(f.call.kind)) return { title: f.call.title, what: f.call.text };
    const on = LANES.filter(l => f.lane[l] && f.lane[l]!.name),
      first = (l: Drag.Lane) => f.lane[l]!.name.split(' ')[0];
    switch (f.state) {
      case 'called':
      case 'prestage':
      case 'staged':
        return {
          title: on.map(l => `${first(l)} ${(f.lane[l]!.status || 'not staged').toLowerCase()}`).join(' · '),
          what: f.state === 'staged' ? 'Ready: arm the tree' : 'Waiting for the cars to stage'
        };
      case 'tree':
        return { title: 'The tree runs', what: '' };
      case 'running':
        return { title: on.length > 1 ? 'Both cars away' : 'Car away', what: '' };
      case 'done':
        return { title: 'All pairs are run', what: 'The results are on the race computer.' };
      case 'aborted':
        return { title: 'Run stopped · nothing saved', what: 'Call the pair again.' };
      case 'result':
      case 'review':
      case 'red': {
        const v = f.verdict;
        if (!v && f.state === 'review')
          return { title: 'Check this run', what: 'A beam missed a car, or a time looks wrong. Accept the run as it is, or run it again.' };
        if (!v) return { title: f.state === 'red' ? 'Red light' : 'Result', what: '' };
        return {
          title: v.rerun ? 'No winner: run again' : v.winner && f.lane[v.winner] ? f.lane[v.winner]!.name + ' wins' : 'Run complete',
          what: [F.why(v.reason), 'Accept it, or change a foul first'].filter(Boolean).join(' · ')
        };
      }
    }
    const rain = f.call && f.call.kind === 'rain' ? f.call : null;
    if (rain) return { title: rain.title, what: rain.text };
    return {
      title:
        LANES.map(l => (f.lane[l] && f.lane[l]!.name) || '')
          .filter(Boolean)
          .join(' vs ') || 'Next pair',
      what: 'Call them to the lanes'
    };
  }
  const FOULS: [string, string, string][] = [
    ['redLight', 'Red light', 'x'],
    ['deslot', 'Deslot', 'x'],
    ['breakout', 'Breakout', 'x'],
    ['dq', 'Disqualify', 'ban'],
    ['noShow', 'No-show', 'x']
  ];
  function directorHtml(c: Ctx) {
    const f = frameOf(c),
      b = bookOf(c),
      s = saying(f),
      idle = ['idle', 'between', 'aborted'].includes(f.state),
      judged = !!f.verdict,
      held = f.state === 'review' && !judged, // (kept for a look: it can be accepted, run again or stopped)
      ended = judged || held,
      done = f.state === 'done',
      going = !idle && !done;
    const btn = (op: string, label: string, ic: string, on: boolean, cls = '') =>
      `<button type="button" class="btn ${cls}" data-dph-op="${op}"${on ? '' : ' disabled'}>${ico(ic)}${label}</button>`;
    const hold = !!f.call && ['stop', 'lanecall', 'repair'].includes(f.call.kind);
    const main = idle ? 'call' : ended ? 'accept' : 'arm';
    const lane = (l: Drag.Lane) => {
      const x = f.lane[l];
      if (!x || !x.name)
        return `<article class="dph-lc dph-${l}"><div class="dph-lch">${lt(f, l)}<div><b>Empty lane</b></div></div></article>`;
      const bulb = (on: boolean, t: string) => `<span class="dph-bulb${on ? ' dph-on' : ''}"><i></i>${t}</span>`;
      const h = x.hist.filter(q => !q.now && ok(q.et)).slice(-1)[0];
      const lastEt = x.stats.lastEt;
      const canDial = f.rules.handicap === 'dial' || f.dials.open || ok(x.dialUs);
      const fouls = FOULS.map(
        ([k, t, i]) =>
          `<button type="button" class="btn${x.fouls.includes(k) ? ' dph-fon' : ''}" data-dph-op="foul" data-lane="${l}" data-foul="${judged && x.fouls.includes(k) ? '' : k}"${going && (k !== 'breakout' || ok(x.dialUs)) ? '' : ' disabled'}${x.fouls.includes(k) ? ' aria-pressed="true"' : ''}>${ico(i)}${t}</button>`
      ).join('');
      return `<article class="dph-lc dph-${l}"><div class="dph-lch">${lt(f, l)}<div><b>${esc(x.name)}</b><small>${esc([x.car, x.cls, x.seed ? 'No. ' + x.seed : ''].filter(Boolean).join(' · '))}</small></div><span>${l === 'L' ? 'Left' : 'Right'}</span></div><div class="dph-stg">${bulb(x.bulbs.prestage, 'Prestage')}${bulb(x.bulbs.stage, 'Stage')}${bulb(x.deep, 'Deep')}</div>${judged && ok(x.et) ? `<div class="dph-fr"><small>This run</small><span class="dph-v">${fmt(b, x.et)}<s>R/T ${fmtRt(b, x.rt)}</s></span><span></span></div>` : ''}<div class="dph-fr"><small>Dial-in</small>${
        mem.edit === x.entryId && idle
          ? `<span class="dph-v"><input type="text" inputmode="decimal" data-dph-dialin="${esc(x.entryId)}" value="${ok(x.dialUs) ? (x.dialUs / 1e6).toFixed(3) : ''}" aria-label="Dial-in of ${esc(x.name)}"></span><button type="button" class="btn" data-dph="setdial">Set</button>`
          : `<span class="dph-v">${ok(x.dialUs) ? fmt(b, x.dialUs) : '—'}<s>${canDial ? '' : 'heads-up'}</s></span>${canDial ? `<button type="button" class="btn" data-dph-edit="${esc(x.entryId)}" aria-label="Edit dial-in" title="${idle ? 'Edit dial-in' : 'Locked: the pair is called'}"${idle ? '' : ' disabled'}>${ico('pencil')}</button>` : '<span></span>'}`
      }</div><div class="dph-fr"><small>Last pass</small><span class="dph-v dph-sm">${ok(lastEt) ? fmt(b, lastEt) + (h ? `<s>${esc(h.label)}</s>` : '') : '—'}</span><span></span></div><div class="dph-fouls"><span>Override the result</span>${fouls}<button type="button" class="btn" data-dph-op="bye" data-lane="${l}"${going && f.state !== 'tree' && f.state !== 'running' && !judged ? '' : ' disabled'}>${ico('bye')}Give a bye</button>${f.repair ? `<button type="button" class="btn" data-dph-op="repair" data-lane="${l}"${f.repair.includes(l) ? '' : ' disabled'}>${ico('wrench')}Repair pause</button>` : ''}</div></article>`;
    };
    const wall = (at: number) => {
      const d = new Date(Date.now() - Math.max(0, c.now * 1000 - at) / 1000);
      return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
    };
    const log = f.log.slice(0, 6); // (newest first)
    return `<div class="dph-dir"><section class="dph-bar" style="--rc:${RC[f.state] || '#8a93a0'}"><div class="dph-in"><div><div class="dph-race">${esc([f.round.title.startsWith(f.round.stepName) ? '' : f.round.stepName, f.round.title, f.rules.tree === 'pro' ? 'Pro tree' : 'Full tree'].filter((x, i, a) => x && a.indexOf(x) === i).join(' · '))}</div><div class="dph-stk" role="status">${esc([F.STATE[f.state], f.round.pairs && !done ? 'Pair ' + f.round.pair : ''].filter(Boolean).join(' · '))}</div><h3>${esc(s.title)}</h3><div class="dph-what">${esc(s.what)}</div></div><div class="dph-clock"><b data-dph-clock></b><small>${f.round.pairs && !done ? `pair ${f.round.pair} of ${f.round.pairs}` : ''}</small></div><div class="dph-ctl">${done ? '' : hold ? btn('resume', 'Continue', 'call', true, 'primary') : f.call && f.call.kind === 'rain' ? btn('rainskip', 'Go on anyway', 'call', idle) : btn('call', 'Call pair', 'call', idle, main === 'call' ? 'primary' : '')}${done ? '' : ended ? btn('accept', 'Accept', 'check', true, hold ? '' : 'primary') : hold ? '' : btn('arm', 'Arm tree', 'arm', f.state === 'staged', main === 'arm' ? 'primary' : '')}${done ? '' : btn('abort', 'Abort', 'abort', going && !judged, 'dph-abort') + btn('rerun', 'Rerun', 'rerun', ended) + btn('next', 'Next pair', 'next', idle && !hold) + (f.laneIds.length === 2 ? btn('swap', 'Swap lanes', 'swap', idle && !hold) : '')}</div></div></section><div class="dph-grid">${done ? '' : lane('L') + lane('R')}<div class="dph-col"><section class="dph-card"><h3>Last action</h3><div class="dph-last"><div>${log.length ? `${esc(log[0].text)}<small>${wall(log[0].at)}</small>` : 'Nothing yet'}</div><button type="button" class="btn" data-dph-op="undo"${(idle || done) && c.dyn.canUndo ? '' : ' disabled'}>${ico('undo')}Undo</button></div></section>${done ? '' : `<section class="dph-card"><h3>Up next</h3>${f.next.map(p => `<div class="dph-qrow"><span class="dph-p">${esc(p.label)}</span><span class="dph-qn">${seatOf(f, 'L', p.L)}${seatOf(f, 'R', p.R)}${p.bye ? '<s>bye run</s>' : ''}</span></div>`).join('') || '<p class="dph-none">No more pairs in this step.</p>'}</section>`}<section class="dph-card"><h3>Log</h3><ul class="dph-log">${log.map(x => `<li><span>${wall(x.at)}</span><span>${esc(x.text)}</span></li>`).join('')}</ul></section></div></div></div>`;
  }

  // ---- a page in its box: built once, then only what changed (a box that is typed in stays as it is) ----
  let cur: Ctx | null = null;
  function html(page: string, c: Ctx) {
    if (isClosed(frameOf(c))) {
      const note = `<p class="dph-none" role="status">${CLOSED} ${['board', 'slips'].includes(page) ? 'These are its last results.' : 'This page fills in again when a race starts.'}</p>`;
      return note + (page === 'board' ? boardHtml(c) : page === 'slips' ? slipsList(c) : '');
    }
    return page === 'board'
      ? boardHtml(c)
      : page === 'slips'
        ? slipsList(c)
        : page === 'pairs'
          ? pairsHtml(c)
          : page === 'dial'
            ? dialHtml(c)
            : page === 'director'
              ? directorHtml(c)
              : '';
  }
  function draw(page: string, box: HTMLElement, c: Ctx, fresh: boolean) {
    cur = c;
    box_ = box;
    listen();
    const el = box as HTMLElement & { _dph?: string; _dphH?: string };
    if (fresh || el._dph !== page || !box.querySelector('.dph-page')) {
      el._dph = page;
      el._dphH = '';
      if (fresh) {
        mem.run = '';
        mem.edit = '';
      }
      box.innerHTML = `<div class="dph-page dph-p-${page}">${page === 'slips' ? `<label class="dph-srch">${ico('search')}<input type="search" data-dph-q value="${esc(mem.q)}" placeholder="Car number or name" aria-label="Car number or name"></label>` : ''}<div data-dph-in></div></div>`;
      const root_ = box.firstElementChild as HTMLElement;
      root_.addEventListener('click', click);
      root_.addEventListener('input', input);
      root_.addEventListener('change', input);
      root_.addEventListener('keydown', (ev: KeyboardEvent) => {
        if (ev.key === 'Enter' && (ev.target as HTMLElement).dataset.dphDialin !== undefined) setDial(root_);
      });
    }
    if (!isClosed(frameOf(c))) buzz(c);
    const inner = box.querySelector('[data-dph-in]') as HTMLElement;
    const busy =
      document.activeElement && inner.contains(document.activeElement) && ['SELECT', 'INPUT'].includes(document.activeElement.tagName);
    const h = html(page, c);
    // (the times in the log and the picker do not move by themselves, so an unchanged page is never built again under a finger)
    if (h !== el._dphH && !busy) {
      el._dphH = h;
      inner.innerHTML = h;
    }
    const clock = inner.querySelector('[data-dph-clock]');
    if (clock) {
      const d = new Date(),
        t = [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':');
      if (clock.textContent !== t) clock.textContent = t;
    }
  }
  const again = (el: HTMLElement) => {
    const box = el.closest('.dph-page')?.parentElement as (HTMLElement & { _dph?: string }) | null;
    if (box && cur) draw(box._dph || '', box, cur, false);
  };
  function setDial(r: HTMLElement) {
    const i = r.querySelector('[data-dph-dialin]') as HTMLInputElement | null;
    if (!i || !cur) return;
    const t = i.value.trim().replace(',', '.'),
      us = t ? Math.round(Number(t) * 1e6) : null;
    if (us !== null && !(us >= 50000 && us <= 60000000)) {
      i.setCustomValidity('A dial-in is a time in seconds, such as 1.178');
      i.reportValidity();
      return;
    }
    cur.send({ type: 'drag', op: 'dial', entryId: i.dataset.dphDialin!, us }, i);
    mem.edit = '';
    i.blur();
    again(r);
  }
  async function sendDial(el: HTMLElement) {
    if (!cur || !cur.dial || mem.dial === null || mem.sending) return;
    const us = mem.dial;
    mem.sending = true;
    mem.sent = '';
    again(el);
    const page = el.closest('.dph-page') as HTMLElement;
    const r = await cur.dial({
      raceId: cur.raceId,
      cid: Math.random().toString(36).slice(2, 12).padEnd(6, '0'),
      entryId: mem.me,
      us
    });
    mem.sending = false;
    const d = new Date();
    mem.sent = r.ok
      ? `${ico('check')}<div><b>Sent ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</b> · the race director sees it on your lane. You can change it until your pair is called.</div>`
      : `<div><b>Not sent.</b> ${esc(r.why)}</div>`;
    if (page) again(page);
  }
  function input(ev: Event) {
    const t = ev.target as HTMLInputElement;
    if (t.dataset.dphQ !== undefined) {
      mem.q = t.value;
      mem.who = '';
      mem.run = '';
      again(t);
    } else if (t.dataset.dphMe !== undefined && ev.type === 'change') {
      mem.me = t.value;
      mem.buzzed = '';
      try {
        localStorage.setItem('dph-me', mem.me);
      } catch {
        /* not kept: picked again next time */
      }
      t.blur();
      again(t);
    } else if (t.dataset.dphDialin !== undefined) t.setCustomValidity('');
  }
  function click(ev: Event) {
    const t = (ev.target as HTMLElement).closest('button') as HTMLElement | null;
    if (!t || !cur || (t as HTMLButtonElement).disabled) return;
    const D = t.dataset;
    if (D.dphOp) {
      const f = frameOf(cur),
        cmd: SF.LiveCommand = { type: 'drag', op: D.dphOp };
      if (['arm', 'abort', 'accept', 'rerun', 'foul', 'bye', 'repair'].includes(D.dphOp)) cmd.run = f.runId;
      if (D.lane) cmd.lane = D.lane;
      if (D.foul !== undefined) cmd.foul = D.foul;
      cur.send(cmd, t);
      return;
    }
    if (D.dphEdit) mem.edit = D.dphEdit;
    else if (D.dph === 'setdial') return setDial(t.closest('.dph-page') as HTMLElement);
    else if (D.dph === 'senddial') {
      sendDial(t);
      return;
    } else if (D.dphStep) {
      const f = frameOf(cur),
        r = f.dials.rows.find(x => x.id === mem.me);
      if (!r) return;
      const shown = mem.dial ?? r.us ?? Number(lastEtOf(cur, r.id) ?? 1000000);
      mem.dial = Math.min(60000000, Math.max(50000, shown + Number(D.dphStep)));
      mem.sent = '';
    } else if (D.dphRun) mem.run = D.dphRun;
    else if (D.dphWho) mem.who = D.dphWho;
    else if (D.dph === 'list') mem.run = '';
    else if (D.dph === 'all') mem.who = '';
    else if (D.dph === 'save') {
      const b = bookOf(cur),
        s = b.slips.find(x => x.runId === mem.run);
      if (s) SL.share(b, s, {});
      return;
    } else return;
    const page = t.closest('.dph-page') as HTMLElement;
    again(page);
    if (D.dphEdit) (page.querySelector('[data-dph-dialin]') as HTMLInputElement | null)?.focus();
  }
  function lastEtOf(c: Ctx, id: string) {
    const r = racers(bookOf(c)).find(x => x.id === id),
      p = r && r.passes.find(q => SL.counts(q.x));
    return p ? Math.round(p.x.et! / 1000) * 1000 : null;
  }

  const lib = { TILES, RUN, PAGES, tilesHtml, airFacts, phaseWords, html, draw, find, queueOf, mem };
  root.DragPhone = lib;
  if (node) module!.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragPhone: typeof DragPhoneLib;
