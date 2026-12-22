// (2026-12, the widget review) The widgets drawn as cells, in the language of the All-in-One cards (allinone.ts, allinone.css): every value as
// large as its own cell allows, its label small in the corner, a layout per shape, the look of the widget theme.
// Race: Race Lap Counter, Race Info, Race Control Banner, Leaderboard (the classic one), Heat List, Next Heat.
// Car: Class, Class position. Others: Track Record, the buttons.
// Only a placed widget is a card. A cell of a row design, a part of a Widget Studio widget and the driver grid keep the plain text of timing.ts:
// this module gives null for what it does not draw.
const WidgetCardsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const Aio = typeof module !== 'undefined' ? require!('./allinone.js') : root.AllInOne;
  const { esc, isWord } = Aio;
  // The user's own title of the widget being drawn. Above a list it is a row; on the others it takes the place of the first label where that
  // only names the widget, and stands before it where it says something. Title off: no label that only names.
  let own = '',
    bare = false;
  const NAMES = new Set(['Class', 'Class position', 'Track record', 'Race laps']);
  function titled(title: string, off: boolean, draw: () => string | null) {
    own = title;
    bare = off;
    try {
      return draw();
    } finally {
      own = '';
      bare = false;
    }
  }
  const box = (o: { cells: Cells; plans: unknown[]; cut: number[]; cls?: string; list?: boolean }): string => {
    const first = Object.keys(o.cells).find(id => o.cells[id]);
    if (first && !o.list && (own || bare)) {
      const c = o.cells[first]!,
        named = NAMES.has(c.label || '');
      o.cells[first] = { ...c, label: own ? (named || !c.label ? own : `${own} · ${c.label}`) : named ? '' : c.label };
    }
    return Aio.cells({ ...o, title: o.list ? own : '' });
  };
  type Cell = {
    label?: string;
    html: string;
    cls?: string;
    vars?: string;
    after?: string;
    own?: string;
    group?: string;
    n?: number;
  };
  type Cells = Record<string, Cell | null>;

  const hex = (c: unknown) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? String(c) : '');
  const of = (a: number, b: number) => `${a}<i>/ ${b}</i>`;
  const word = (html: string, o: Partial<Cell> = {}): Cell => ({ html, ...o, cls: 'aio-word ' + (o.cls || '') });
  // a cell filled with a colour: the state it stands for
  const act = (html: string, colour: string, ink: string, o: Partial<Cell> = {}): Cell => ({
    html,
    ...o,
    cls: `${isWord(html.replace(/<[^>]*>/g, '')) ? 'aio-word ' : ''}aio-act ${o.cls || ''}`,
    vars: `--st:${colour};--on-st:${ink}${o.vars ? ';' + o.vars : ''}`
  });
  // a word of two or more words on two lines (split at the space nearest the middle)
  function twoLines(text: string): Partial<Cell> & { html: string } {
    const spaces = [...text].map((ch, i) => (ch === ' ' ? i : -1)).filter(i => i > 0);
    if (!spaces.length) return { html: esc(text) };
    const at = spaces.reduce((a, b) => (Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a)),
      a = text.slice(0, at),
      b = text.slice(at + 1);
    return { html: `<span>${esc(a)} </span><span>${esc(b)}</span>`, cls: 'aio-lines', n: Math.max(a.length, b.length) };
  }
  const longest = (xs: string[]) => Math.max(1, ...xs.map(x => x.length));
  // (names of one list have one size, set by the longest of ordinary length: a longer one stands on two lines or is smaller by itself, so it
  // does not make everybody else's small)
  const LONG = 12;
  const nameWidth = (xs: string[]) => longest(xs.map(x => x.slice(0, LONG)));

  // ---- one or two values ----
  const H: unknown = ['h', [1.5, 'a'], [1, 'b']],
    V: unknown = ['v', [1.25, 'a'], [1, 'b']];
  const pair = (cells: Cells, cut = 1.7, wide: unknown = H, tall: unknown = V) =>
    box({ cells, plans: [wide, wide, tall, tall], cut: [9, cut, 0.5] });

  // ---- the race ----
  const FLAG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v19h2.2v-7c3-1 5 1 8 1 2.600 0 3.800-.8 3.800-.8V4.800s-1.200.8-3.800.8c-3 0-5-2-8-1V3z" fill="currentColor"/></svg>';
  const ICONS: Record<string, string> = {
    start:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.200v15.600a1 1 0 0 0 1.500.86l13-7.800a1 1 0 0 0 0-1.720l-13-7.800A1 1 0 0 0 7 4.200z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 4h4.500v16H5.500zM14 4h4.500v16H14z" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.500" y="4.500" width="15" height="15" rx="1.500" fill="currentColor"/></svg>',
    yellow: FLAG,
    red: FLAG
  };
  const icon = (key: string, colour: string, ink: string): Cell => ({
    html: '',
    cls: 'aio-act aio-icon',
    vars: `--st:${colour};--on-st:${ink}`,
    own: ICONS[key] || FLAG
  });

  // the five buttons: an icon in the colour of what they do, and the word; a flag that is out fills the whole button
  const BUTTONS: Record<string, [string, string]> = {
    start: ['#2bbd62', '#06210c'],
    pause: ['#ffb020', '#1d1400'],
    stop: ['#5b6675', '#fff'],
    yellow: ['#ffd400', '#1a1500'],
    red: ['#e0202b', '#fff']
  };
  function button(type: string, label: string, o: { on?: boolean; resume?: boolean } = {}) {
    const [colour, ink] = (o.resume ? BUTTONS.start : BUTTONS[type]) || BUTTONS.stop,
      key = o.resume ? 'start' : type,
      t = twoLines(label);
    return box({
      cells: {
        a: icon(key, colour, ink),
        b: o.on ? act(t.html, colour, ink, { cls: 'aio-word ' + (t.cls || ''), n: t.n }) : word(t.html, { cls: t.cls, n: t.n })
      },
      plans: [
        ['h', [0.5, 'a'], [2, 'b']],
        ['h', [0.62, 'a'], [1.4, 'b']],
        ['v', [1.2, 'a'], [1, 'b']],
        ['v', [1.2, 'a'], [1, 'b']]
      ],
      cut: [3, 1.3, 0.5],
      cls: 'aio-button'
    });
  }

  // the state of the race as Race Control says it: the flag and its message
  const BANNER: Record<string, [string, string, string?]> = {
    yellow: ['#ffd600', '#1a1500'],
    red: ['#e10600', '#fff', 'aio-st-bad'],
    grey: ['#8a93a0', '#14161c'],
    blue: ['#4c9aff', '#06121f'],
    white: ['#ffffff', '#15151e'],
    green: ['#2bd94a', '#06210c'],
    chequer: ['#ffffff', '#15151e', 'aio-chq']
  };
  // (said and msg come escaped from the timing screen)
  function banner(kind: string, said: string, msg: string) {
    const [colour, ink, cls] = BANNER[kind] || BANNER.green;
    return box({
      cells: {
        a: {
          html: '',
          cls: `aio-act aio-icon ${cls || ''}`,
          vars: `--st:${colour};--on-st:${ink}`,
          own: kind === 'chequer' ? '<span></span>' : FLAG
        },
        b: act(said, colour, ink, { cls: `aio-word ${cls === 'aio-st-bad' ? cls : ''}` }),
        c: msg ? word(msg) : null
      },
      plans: [
        ['h', [0.16, 'a'], [1, 'b'], [1, 'c']],
        ['v', [1.1, ['h', [0.3, 'a'], [1, 'b']]], [1, 'c']],
        ['v', [1.1, ['h', [0.3, 'a'], [1, 'b']]], [1, 'c']],
        ['v', [1, 'a'], [1, 'b'], [1, 'c']]
      ],
      cut: [4.5, 2, 0.8],
      cls: 'aio-banner'
    });
  }

  function info(S: any, t: number, h: any) {
    // any: the frame of the timing screen; any: timing.ts's helpers
    const rl = h.raceLaps(S),
      time = h.timeLimit(S.setup),
      cells: Cells = {};
    if (S.heat)
      cells.a = S.heat.final
        ? word(esc(String(S.heat.final)), { label: 'Final' })
        : { label: 'Heat', html: of(Math.min(S.heat.idx + 1, S.heat.count), S.heat.count) };
    if (rl.total) {
      const left = Math.max(0, rl.total - rl.most);
      cells.b = { label: left === 1 ? 'Lap to go' : 'Laps to go', html: String(left), cls: 'aio-hero' };
    } else if (time) cells.b = { label: 'Time left', html: esc(h.mmss(Math.max(0, time - S.eng.elapsed(t)))), cls: 'aio-hero' };
    else if (!S.heat) cells.b = word('Free practice', { label: 'Session' });
    if (S.heat && S.phase === 'between' && Number(S.heat.breakLeft) > 0)
      cells.c = {
        label: S.heat.final ? 'Next final in' : 'Next heat in',
        html: esc(h.mmss(S.heat.breakLeft * 1000)),
        cls: 'aio-tile aio-st-warn'
      };
    const row = ['h', [1, 'a'], [1.3, 'b'], [1.2, 'c']],
      col = ['v', [1, 'a'], [1.2, 'b'], [1, 'c']];
    return box({ cells, plans: [row, row, col, col], cut: [9, 1.5, 0.5] });
  }
  // ---- heats ----
  type Driver = { lane: number; name: string };
  const laneTile = (lane: number, text: string, h: any) => {
    // any: timing.ts's helpers
    const c = lane >= 0 ? hex(h.laneColour(lane)) : '';
    return `<i class="aio-ln" style="--lc:${c || '#8f98a3'};--li:${c ? h.contrast(c) : '#14161c'}">${esc(text)}</i>`;
  };
  const driverCell = (d: Driver, h: any, o: Partial<Cell> & { mark?: string; nums?: boolean } = {}): Cell => {
    const { mark, nums, ...rest } = o,
      name = d.name || '—',
      tile = nums === false && !mark ? '' : laneTile(d.lane, mark ?? (d.lane >= 0 ? String(d.lane + 1) : '·'), h),
      room = tile ? 2 : 0,
      split: Partial<Cell> & { html: string } = name.length > LONG ? twoLines(name) : { html: esc(name) };
    return {
      ...rest,
      html: split.html,
      ...(name.length > LONG ? { group: undefined, n: (split.n || name.length) + room } : { n: (rest.n || name.length) + room }),
      cls: `aio-word ${tile ? 'aio-driver ' : ''}${split.cls || ''} ${o.cls || ''}`,
      own: `${tile}<b>${split.html}</b>`
    };
  };
  const byLane = (x: { drivers?: Driver[] }) =>
    [...(x.drivers || [])].sort((a, b) => (a.lane < 0 ? 1e6 : a.lane) - (b.lane < 0 ? 1e6 : b.lane));
  function heatList(heat: any, phase: string, o: { show: string; detail: string; nums: boolean; figures: boolean }, h: any) {
    // any: the heat info of the race; any: timing.ts's helpers (figure: the points, laps or time of a place)
    const all = heat?.list || [];
    if (!all.length) return null;
    const racing = ['countdown', 'running', 'paused', 'review'].includes(phase),
      idx = Math.max(0, heat.idx || 0),
      start = o.show === 'all' ? 0 : Math.max(0, Math.min(idx, all.length - (o.show === 'near' ? 3 : 1))),
      shown = o.show === 'near' ? all.slice(start, start + 3) : all.slice(start);
    const names = shown.flatMap((x: any) => byLane(x).map((d: Driver) => d.name || '—')), // any: a heat of the list
      n = nameWidth(names),
      won = (x: any) => (o.detail === 'winner' ? (x.rows || []).find((r: any) => r.pos === 1) : null), // any: a heat; any: a place of its result
      cells: Cells = {},
      wide: unknown[] = ['v'],
      tall: unknown[] = ['v'];
    shown.forEach((x: any, k: number) => {
      // any: a heat of the list
      const i = start + k,
        state = i < idx ? 'done' : i === idx ? (racing ? 'now' : 'next') : 'later',
        id = 'h' + k;
      cells[id] = word(esc(x.name), {
        label: state === 'now' ? 'Racing now' : state === 'next' ? 'Next' : state === 'done' ? 'Done' : '',
        cls: state === 'now' ? 'aio-act aio-st-ok' : state === 'next' ? 'aio-act aio-st-warn' : 'aio-quiet',
        group: 'heat',
        n: longest(shown.map((y: any) => String(y.name)))
      });
      const w = won(x),
        places = o.detail === 'all' && x.rows?.length ? x.rows : null,
        list: unknown[] = ['h'];
      let marked = false;
      (places || byLane(x)).forEach((d: any, j: number) => {
        // any: a driver of the heat, or a place of its result
        const lane = places ? ((x.drivers || []).find((y: Driver) => y.name === d.name)?.lane ?? -1) : d.lane,
          best = !places && !!w && w.name === d.name && !marked;
        if (best) marked = true; // (two drivers of one name: one winner)
        cells[`${id}d${j}`] = driverCell({ lane, name: d.name }, h, {
          group: 'driver',
          n,
          nums: o.nums,
          cls: best ? 'aio-won' : state === 'done' && !places ? 'aio-past' : '',
          ...(best ? { label: o.figures ? `Winner · ${h.figure(w)}` : 'Winner' } : {}),
          ...(places ? { mark: 'P' + d.pos, label: o.figures ? h.figure(d) : '' } : {})
        });
        list.push([1, `${id}d${j}`]);
      });
      wide.push([1, ['h', [0.95, id], [Math.max(2, list.length - 1), list]]]);
      tall.push([1.8, ['v', [0.8, id], [1, list]]]);
    });
    return box({ cells, plans: [wide, wide, tall, tall], cut: [9, 1.5, 0.5], list: true });
  }
  function nextHeat(
    heat: any,
    phase: string,
    o: { many: number; title: boolean; nums: boolean; line: boolean; countdown: boolean },
    h: any
  ) {
    // any: the heat info of the race; any: timing.ts's helpers
    const all = heat?.list || [];
    if (!all.length) return null;
    const racing = ['countdown', 'running', 'paused', 'review'].includes(phase),
      idx = Math.max(0, heat.idx || 0),
      first = racing ? idx + 1 : idx;
    if (first >= all.length)
      return box({
        cells: { a: word(racing ? 'Last heat' : 'Race finished', { label: 'Next heat' }) },
        plans: ['a', 'a', 'a', 'a'],
        cut: [9, 2, 1]
      });
    const shown = all.slice(first, first + o.many),
      n = nameWidth(shown.flatMap((x: any) => byLane(x).map((d: Driver) => d.name || '—'))), // any: a heat of the list
      count = Number(heat.count) || 0,
      left = Number(heat.breakLeft) || 0,
      cells: Cells = {},
      blocks: unknown[] = [],
      lines: unknown[] = [];
    shown.forEach((x: any, k: number) => {
      // any: a heat of the list
      const id = 'h' + k,
        i = first + k,
        ds = byLane(x),
        picking = k === 0 && heat.picking && i === idx;
      if (o.title) {
        const m = /^(.*\D)(\d+)$/.exec(String(x.name));
        cells[id] = word(esc(x.name) + (m && count && i < count ? `<i>of ${count}</i>` : ''), {
          label: k === 0 ? 'Next' : 'Then',
          cls: k === 0 ? 'aio-hero' : 'aio-quiet',
          group: 'heat'
        });
      }
      if (k === 0 && phase === 'between' && left > 0 && o.countdown)
        cells[id + 'c'] = { label: 'Starts in', html: esc(h.clockSecs(left)), cls: 'aio-tile aio-st-warn' };
      if (picking) cells[id + 'p'] = word('Lanes are picked first', { cls: 'aio-off' });
      const col: unknown[] = ['v'],
        row: unknown[] = ['h'];
      ds.forEach((d, j) => {
        cells[`${id}d${j}`] = driverCell(d, h, { group: 'driver', n, nums: o.nums });
        col.push([1, `${id}d${j}`]);
        row.push([1, `${id}d${j}`]);
      });
      // (two columns in a wide widget: the names twice as large)
      const half = Math.ceil(ds.length / 2),
        two = ['h', [1, ['v', ...col.slice(1, 1 + half)]], [1, ['v', ...col.slice(1 + half)]]],
        head = ['h', [1.5, id], [1, id + 'c']],
        rows = Math.max(1, ds.length);
      blocks.push([1, ['v', [1.1, head], [o.line ? 1.2 : rows * 0.9, o.line ? row : col], [0.6, id + 'p']]]);
      lines.push([1, ['v', [1.1, head], [o.line ? 1.2 : half * 0.95, o.line ? row : ds.length > 2 ? two : col], [0.6, id + 'p']]]);
    });
    return box({
      cells,
      plans: [
        ['h', ...lines],
        ['h', ...lines],
        ['h', ...blocks],
        ['v', ...blocks]
      ],
      cut: [3, 1.5 * shown.length, 0.6],
      list: true
    });
  }

  // ---- the car ----
  const contrastOf = (h: any, c: string) => h.contrast(c); // any: timing.ts's helpers
  function raceClass(type: string, x: any, h: any) {
    // any: the row of the car with its class (multiclass.ts); any: timing.ts's helpers
    if (!x?.className) return null;
    const bg = hex(x.classColor) || '#5b6675',
      name = (o: Partial<Cell>) => act(esc(x.className), bg, contrastOf(h, bg), { ...o, cls: 'aio-word' });
    if (type === 'classname') return box({ cells: { a: name({ label: 'Class' }) }, plans: ['a', 'a', 'a', 'a'], cut: [9, 2, 1] });
    return pair(
      { a: { label: 'Class position', html: esc(x.classPos ?? '—'), cls: 'aio-hero' }, b: name({}) },
      1.9,
      ['h', [1, 'a'], [1.3, 'b']],
      ['v', [1.7, 'a'], [1, 'b']]
    );
  }

  // ---- the leaderboard (the classic one; a row design draws itself: rows.ts) ----
  // Every row fills its share of the widget; the columns are as wide as their longest text, so all rows line up and the text is as large as
  // fits (one size for the whole board: --rows and --em in allinone.css).
  type Column = { key: string; head: string; cls?: string; name?: boolean };
  function leaderboard(
    rows: any[],
    columns: Column[],
    o: { head: boolean; cell: (r: any, key: string) => string; contrast: (c: string) => string }
  ) {
    // any: the rows timing.ts made for the classic board
    if (!rows.length) return null;
    // (a column nobody has anything in takes no room: the flags of drivers without one)
    columns = columns.filter(c => c.key !== 'flag' || rows.some(r => r.flag));
    const text = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&[#\w]+;/g, '0');
    const grid = rows.map(r => columns.map(c => (c.key === 'gap' && !r.gap && r.pos === 1 ? 'Leader' : o.cell(r, c.key))));
    const widths = columns.map((c, i) => {
      const most = Math.max(...grid.map(g => Math.min(c.name ? LONG : 99, text(g[i]).length)), o.head ? c.head.length * 0.62 : 0);
      return c.key === 'pos' ? 2.1 : c.key === 'flag' ? 1.7 : Math.max(1.6, most * (c.name ? 0.8 : 0.62) + (c.name ? 1.2 : 0.9));
    });
    const tracks = widths.map(w => `minmax(0,${w.toFixed(2)}fr)`).join(' '),
      em = widths.reduce((a, b) => a + b, 0);
    const line = (r: any, i: number) => {
      // any: a row of the board
      const bg = hex(r.bg) || '',
        lane = bg || hex(r.laneBg) || '',
        stripe = hex(r.laneBg) && ['top', 'side', 'right'].includes(r.laneColorStyle) ? ' aio-lb-' + r.laneColorStyle : '';
      return `<div class="aio-lbr${bg ? ' aio-lb-full' : ''}${stripe}"${Number.isInteger(r.lane) ? ` data-lap-lane="${r.lane}"` : ''} style="--lc:${lane || '#8f98a3'};${stripe ? `--ls:${hex(r.laneBg) || lane || '#8f98a3'};` : ''}--li:${hex(r.color) || (lane ? o.contrast(lane) : '#fff')}">${columns
        .map((c, k) => {
          const v = grid[i][k],
            kind =
              c.key === 'pos'
                ? `aio-lb-pos${r.pos === 1 ? ' aio-lb-p1' : ''}`
                : c.name
                  ? 'aio-lb-name'
                  : c.key === 'flag'
                    ? 'aio-lb-flag'
                    : 'aio-lb-v';
          return `<span class="${kind} lb-${c.key}${c.key === 'best' && r.fastest ? ' aio-lb-fast' : ''}${v === 'Leader' ? ' aio-lb-lead' : ''}">${c.name ? `<b${text(v).length > LONG ? ` style="font-size:${(LONG / text(v).length).toFixed(2)}em"` : ''}>${v}</b>` : v}</span>`;
        })
        .join('')}</div>`;
    };
    const head = o.head
      ? `<div class="aio-lbh">${columns.map(c => `<span${c.name ? ' class="aio-lb-name"' : ''}>${esc(c.head)}</span>`).join('')}</div>`
      : '';
    return `<div class="aio-box aio-auto" data-aio="leaderboard" data-cut="9,2,1"${own ? '' : ' data-notitle="1"'}><div class="aio-content aio-cells aio-lb" style="--rows:${rows.length + (head ? 0.55 : 0)};--em:${em.toFixed(1)};--tracks:${tracks}">${head}${rows.map(line).join('')}</div></div>`;
  }

  const record = (time: string, name: string, title: string) => {
    const setBy: Partial<Cell> & { html: string } = name.length > 10 ? twoLines(name) : { html: esc(name) };
    return pair(
      {
        a: { label: title, html: esc(time), cls: 'aio-hero' },
        b: name ? word(setBy.html, { label: 'Set by', cls: setBy.cls, n: setBy.n }) : null
      },
      1.9
    );
  };
  const raceLaps = (cur: number, total: number, label: string) =>
    box({
      cells: { a: { label, html: total ? of(cur, total) : String(cur), cls: 'aio-bare' } },
      plans: ['a', 'a', 'a', 'a'],
      cut: [9, 2, 1]
    });

  const api = {
    titled,
    button,
    banner,
    info,
    heatList,
    nextHeat,
    raceClass,
    leaderboard,
    record,
    raceLaps
  };
  root.WidgetCards = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetCards: typeof WidgetCardsLib;
