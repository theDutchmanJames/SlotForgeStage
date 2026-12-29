// App Settings › Timing Hardware › Lamp board: connect it, say which lamps are on it, its pins, try the lamps, how to wire them. lampboard.ts has the logic
// and the port. Drawn inside the page of timingdesk.ts, with its classes (dragpages.css, drt-).
const LampBoardUILib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Lane = Drag.Lane;
  type Layout = ReturnType<typeof StageLink.layout>;
  type Board = ReturnType<typeof StageLink.boardOf>;
  type Rec = Record<string, any>; // any: a stored record, read by its schema's keys
  const LANES: Lane[] = ['L', 'R'];
  let note = '',
    noteAt = 0; // (another visit to the page starts without it)
  const say = (t: string) => {
    note = t;
    noteAt = Date.now();
  };

  const link = () => LampBoard.link;
  const kept = () => ((state.settings as Rec).lampBoard || {}) as { type?: string; layout?: unknown; fit?: string };
  const boardNow = (): Board => (link().connected && link().version ? link().version.board : StageLink.boardOf(kept().type || 'nano'));
  // what is on the pins of the connected board; null: not connected, or not read yet
  const kindNow = () => (link().connected && link().layoutRead ? LampBoard.kindOf(link().layout) : null);
  // the pins on the page: the board's own, else the ones kept in the app, else the usual ones
  function layoutNow(): Layout {
    const b = boardNow(),
      k = kept();
    if (kindNow() === 'lamps') return link().layout;
    if (k.layout && StageLink.boardOf(k.type) === b) {
      const lay = LampBoard.onlyLamps(k.layout, b);
      if (LampBoard.kindOf(lay) === 'lamps') return lay;
    }
    return LampBoard.layout(b, k.fit);
  }
  // which way the lamps on the page switch
  const invOf = (lay: Layout) => (LANES.flatMap(x => Object.values(lay.outputs[x]) as { inv: number }[])[0] || { inv: 0 }).inv;
  const turned = (lay: Layout, inv: number): Layout => {
    for (const x of LANES) for (const p of Object.values(lay.outputs[x]) as { inv: number }[]) p.inv = inv;
    return lay;
  };
  const silent = () => link().connected && link().silent();
  // the line in the list of interfaces
  function standing(): [string, string] {
    if (!link().connected) return ['off', (state.settings as Rec).lampDevice ? 'Remembered · not connected' : 'Optional'];
    if (silent()) return ['warn', 'No answer'];
    const k = kindNow();
    return k === 'lamps' ? ['on', 'Connected'] : k === 'timing' ? ['warn', 'This is a timing board'] : ['warn', 'Connected · no pins yet'];
  }

  function html(): string {
    const { esc, icon, tile, seg, badge } = DragUI;
    const l = link(),
      on = l.connected,
      mute = silent(),
      kind = kindNow(),
      b = boardNow(),
      known = !!(state.settings as Rec).lampDevice,
      busy = raceKept(),
      off = busy ? ' disabled' : '';
    const btn = (a: string, t: string, main = false, dis = off) =>
      `<button type="button" class="btn${main ? ' primary' : ''}" data-lb="${a}"${dis}>${t}</button>`;
    const row = (t: string, s: string, c: string) =>
      `<div class="drp-row"><div><b>${t}</b><small>${s}</small></div><div class="drp-ctl">${c}</div></div>`;
    const says = busy
      ? 'A race is on: its pins and tests wait until it is over.'
      : note ||
        (mute
          ? 'The port is open, but nothing comes in. Is its power on, and is this the right port?'
          : kind === 'lamps'
            ? 'It follows every race by itself. The race goes on without it when it drops out.'
            : on
              ? 'No race uses it yet.'
              : 'A second board for lamps far from the start line. You do not need it when all lamps are on the timing board.');
    const hero = `<section class="drt-hero ${kind === 'lamps' && !mute ? 'on' : on ? 'warn' : ''}"><span class="drt-dev">${icon('lights', 40)}</span><div><div class="drp-eye">Optional · times nothing</div><h2>Lamp board</h2><p class="drt-state">${badge(mute ? 'Connected · no answer' : on ? 'Connected' : 'Not connected', kind === 'lamps' && !mute ? 'green' : on ? 'amber' : '')} <span class="drt-facts">${on && l.version ? `<b>${esc(StageLink.BOARD_NAMES[b])}</b><i>·</i>sketch <b class="num">${esc(l.version.version)}</b>` : 'Win lights at the finish, or a second tree for the spectators'}</span></p><p class="drp-line" role="status">${esc(says)}</p></div><div class="drt-acts">${
      on
        ? btn('disconnect', 'Disconnect', false, '')
        : btn('connect', 'Connect', true, '') + (known ? btn('choose', 'Choose another port…', false, '') : '')
    }${known ? btn('forget', 'Forget this board') : ''}</div></section>`;

    if (kind === 'timing')
      return `${hero}<div class="drp-note warn"><span><b>This board has beams, buttons or relays on its pins, so it is a timing board.</b> The app does not use it for the lamps. Is it the wrong one? Choose another port. Is it an old timing board that only gets lamps from now on? Then put the lamp pins on it.</span>${btn('choose', 'Choose another port…')}${btn('take', 'Put the lamp pins on it')}</div>`;

    const lay = layoutNow(),
      fit = LampBoard.fitIn(lay),
      roles = LampBoard.rolesOf(fit),
      warnBlank =
        kind === 'blank'
          ? `<div class="drp-note warn"><span><b>This board has no pins yet.</b> Choose your lamps below and check the pins, then put them on the board.</span>${btn('put', 'Put these pins on the board', true)}</div>`
          : '';
    const cell = (x: Lane, r: string) => {
      const p = (lay.outputs[x] as Record<string, { pin: string }>)[r];
      return `<td class="${x}"><input data-lb-pin="${x}|${r}" value="${p ? esc(p.pin.replace(/^IO/, 'GPIO')) : ''}" placeholder="–" aria-label="${DragUI.laneName(x)} lane, ${esc(labelOf(r))}"${off}></td>`;
    };
    return `${hero}${warnBlank}
    <section class="drp-card"><header><h3>What is on it</h3></header>${row(
      'The lamps',
      'The tree here is a copy of the one on the screen. It never starts a race.',
      seg(
        'lbfit',
        [
          ['win', 'Win lights'],
          ['tree', 'A copy of the tree'],
          ['both', 'Both']
        ],
        fit,
        'The lamps on this board'
      )
    )}${row(
      'The board',
      on ? 'As the connected board says.' : 'A Nano is enough: it has a pin for every lamp.',
      DragUI.select(
        'lbboard',
        StageLink.BOARDS.map((x): [string, string] => [x, StageLink.BOARD_NAMES[x]]),
        b,
        'The board'
      )
    )}${
      b === 'mega'
        ? ''
        : row(
            'The lamps are on',
            'Pins of its own need no extra chips. Shift registers are for a board that is wired like a timing board.',
            seg(
              'lbchain',
              [
                ['0', 'Its own pins'],
                ['1', 'Shift registers']
              ],
              lay.sr ? '1' : '0',
              'The lamps are on'
            )
          )
    }${row(
      'A lamp switches on at',
      'High with a ULN2803A driver chip.',
      seg(
        'lbinv',
        [
          ['1', 'Low'],
          ['0', 'High']
        ],
        String(invOf(lay)),
        'A lamp switches on at'
      )
    )}</section>
    <section class="drp-card"><header><h3>Pins per lane</h3><span class="drp-right">${kind === 'lamps' ? btn('all', 'Light every lamp') : ''}${btn('usual', 'Usual pins')}</span></header><div class="drp-tablebox drt-pins"><table><thead><tr><th>Lamp</th><th>${tile('L', true)} Left</th><th>${tile('R', true)} Right</th><th></th></tr></thead><tbody>${roles
      .map(
        r =>
          `<tr><th>${esc(labelOf(r))}</th>${cell('L', r)}${cell('R', r)}<td>${kind === 'lamps' ? `<button type="button" class="btn small" data-lb="try|${r}" aria-label="Try ${esc(labelOf(r))}"${off}>Try</button>` : ''}</td></tr>`
      )
      .join('')}</tbody></table></div><footer>Leave a field empty for a lamp you do not have.</footer></section>
    <section class="drp-card"><header><h3>How to set it up</h3></header><ol class="drt-steps"><li><b>Upload the sketch</b>: the same one as on the timing board. ${btn('sketch', 'Download the sketch', false, '')}</li><li><b>Wire the lamps</b> through a ULN2803A driver chip, never straight on a pin. For 12 V lamps, connect the minus of their supply to the GND of this board.</li><li><b>Plug it in</b> by USB and press Connect. After that it connects by itself.</li><li><b>Put the pins on the board</b>, then try every lamp.</li></ol><p class="drp-line">These lamps go through the computer, so they come on a moment later than the lamps of the timing board. Let the racers start on the tree of the timing board, and use this one for everybody else. When the app stops, both red lamps of a tree on this board light up after three seconds, as on the timing board.</p></section>`;
  }
  const labelOf = (r: string) =>
    String((StageLink.OUT_ROLES as readonly { key: string; label: string }[]).find(x => x.key === r)?.label || r);

  // keeps the pins in the app, and on the board when it is connected and may have them
  async function save(lay: Layout, b: Board, put = false) {
    const clean = LampBoard.onlyLamps(lay, b),
      l = link();
    state.settings = await api.setSettings({
      lampBoard: { type: b, layout: clean, fit: LampBoard.fitIn(clean) }
    } as Partial<SF.Settings>);
    if (l.connected && l.board() === b && (put || kindNow() === 'lamps')) {
      StageLink.layoutCommands(clean, b, l.version ? l.version.version : undefined).forEach((c: Uint8Array) => l.send(c));
      l.send(StageLink.C.save());
      l.send(StageLink.C.dump());
      return 'Saved on the board.';
    }
    return l.connected ? 'Kept in the app. Press Put these pins on the board.' : 'Kept in the app until the board is connected.';
  }

  // draws the page in a box and keeps it up to date; -> the end of it
  function mount(box: HTMLElement): () => void {
    if (Date.now() - noteAt > 8000) note = '';
    const typing = () => {
      const a = document.activeElement;
      return !!a && box.contains(a) && /^(INPUT|SELECT)$/.test(a.tagName);
    };
    let shown = '';
    const draw = (always = true) => {
      const h = html();
      if (!always && (h === shown || typing())) return;
      shown = h;
      box.innerHTML = h;
    };
    draw();
    const offs = [
      link().on((e: { type: string; text?: string }) => {
        if (e.type === 'message') say('The board says: ' + e.text);
        if (['message', 'layout', 'hello'].includes(e.type)) draw(false);
      }),
      link().onStatus(() => draw(false))
    ];
    const t = setInterval(() => (box.isConnected === false ? off() : draw(false)), 1000); // (a board that falls silent, a race that ends)
    const off = () => {
      clearInterval(t);
      offs.splice(0).forEach(f => f());
    };
    const change = async (lay: Layout, b = boardNow()) => {
      say(await save(lay, b));
      draw();
    };
    async function act(a: string, arg: string) {
      if (raceKept() && !['connect', 'choose', 'disconnect', 'sketch'].includes(a)) return draw();
      note = '';
      const l = link();
      if (a === 'connect' || a === 'choose') {
        if (a === 'choose') await LampBoard.close();
        try {
          say((await LampBoard.connect(a === 'choose' ? 'choose' : true)) ? '' : 'No board was chosen.');
        } catch (x) {
          say('It did not connect: ' + ((x as Error).message || x));
        }
      } else if (a === 'disconnect') await LampBoard.close();
      else if (a === 'forget') {
        if (
          !(await Dialog.confirm('Forget the lamp board? The app does not connect it by itself any more. The pins on the board stay.', {
            title: 'Lamp board',
            ok: 'Forget it'
          }))
        )
          return;
        await LampBoard.close();
        state.settings = await api.setSettings({ lampDevice: null } as unknown as Partial<SF.Settings>);
      } else if (a === 'put') say(await save(layoutNow(), boardNow(), true));
      else if (a === 'take') {
        if (
          !(await Dialog.confirm(
            'Put the lamp pins on this board? All its beams, buttons and relays are taken off. It can not time a race then.',
            {
              title: 'Use it for lamps only',
              ok: 'Put them on it'
            }
          )) ||
          raceKept()
        )
          return;
        say(await save(LampBoard.layout(boardNow(), kept().fit), boardNow(), true));
      } else if (a === 'usual') {
        const lay = layoutNow();
        say(await save(turned(LampBoard.layout(boardNow(), LampBoard.fitIn(lay), lay.sr > 0), invOf(lay)), boardNow()));
      } else if (a === 'all') l.send(StageLink.C.testBulbs(2000));
      else if (a === 'try') {
        l.send(StageLink.C.testOff());
        for (const x of LANES) if ((l.layout.outputs[x] as Rec)[arg]) l.send(StageLink.C.testOutput(x, arg, 1500));
      } else if (a === 'sketch') TimingDesk.download();
      draw();
    }
    box.addEventListener('click', e => {
      const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
      if (!b || !box.contains(b)) return;
      if (b.dataset.lb) {
        const [a, arg] = b.dataset.lb.split('|');
        return void act(a, arg || '');
      }
      const s = b.dataset.seg;
      if (!s || !s.startsWith('lb')) return;
      if (raceKept()) return draw();
      const lay: Layout = JSON.parse(JSON.stringify(layoutNow()));
      if (s === 'lbfit') return void change(LampBoard.refit(lay, b.dataset.val, boardNow()));
      if (s === 'lbchain')
        return void change(turned(LampBoard.layout(boardNow(), LampBoard.fitIn(lay), b.dataset.val === '1'), invOf(lay)));
      if (s === 'lbinv') return void change(turned(lay, Number(b.dataset.val)));
    });
    box.addEventListener('change', e => {
      const t = e.target as HTMLInputElement;
      if (raceKept()) return draw();
      if (t.dataset.sel === 'lbboard') {
        const b = StageLink.boardOf(t.value);
        if (link().connected) return draw(); // (the board itself says what it is)
        return void change(turned(LampBoard.layout(b, LampBoard.fitIn(layoutNow())), invOf(layoutNow())), b);
      }
      if (!t.dataset.lbPin) return;
      const [l, role] = t.dataset.lbPin.split('|') as [Lane, string],
        r = TimingDesk.setPin(layoutNow(), boardNow(), 'outputs', l, role, t.value);
      if (r.error) return void Dialog.alert(r.error + '.', { title: 'This pin cannot be used' }).then(() => draw());
      void change(r.layout!);
    });
    return off;
  }

  const lib = { mount, html, standing, layoutNow, save };
  root.LampBoardUI = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LampBoardUI: typeof LampBoardUILib;
