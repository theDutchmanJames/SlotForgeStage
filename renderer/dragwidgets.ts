// The Drag widgets of a race screen (SlotForge Stage, UI-SPEC WP3, approved mockup widgets.html): the Christmas tree, reaction time, scoreboard,
// run bar, ladder and the others. Each is drawn from the drag frame (dragframe.ts) as plain HTML, sized in em so it fills the widget it stands in
// (fw x fh is its natural size in em; the style sheet takes the largest letter that fits). The lamp colours are fixed: a tree or a win light never
// takes a theme colour. Classes in the page all start with drw / dw- (dragwidgets.css).
const DragWidgetsLib = (function (root: any) {
  // any: the page's window or Node's globalThis; the other modules are read from it by name
  const node = typeof module !== 'undefined';
  const F: typeof DragFrameLib = node ? require!('./dragframe.js') : root.DragFrame;
  const U: typeof DragUnitsLib = node ? require!('./drag/units.js') : root.DragUnits;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  // the class names of the approved drawings, each with the dw- prefix in the page (styles.css has old rules on short names)
  const px = (html: string) =>
    html.replace(
      /class="([^"]*)"/g,
      (_m, c: string) =>
        `class="${c
          .split(/\s+/)
          .filter(Boolean)
          .map(x => 'dw-' + x)
          .join(' ')}"`
    );
  const OTHER: Record<Drag.Lane, Drag.Lane> = { L: 'R', R: 'L' };
  const LAMP = { pre: '#ffe28a', amb: '#ffb000', grn: '#2bd94a', red: '#ff2d2d' };
  const LANE: Record<Drag.Lane, string> = { L: '#2f9fc5', R: '#76a747' };
  const THEME: Record<string, string> = {
    endurance: 'end',
    nightrace: 'night',
    heritage: 'her',
    gptv: 'gp',
    grandprix: 'gp',
    grandprixtv: 'gp'
  };

  // ---- the settings ----
  type Opt = SF.WidgetOptionSpec;
  const sel = (key: string, label: string, choices: [string, string][], dflt = choices[0][0]): Opt =>
    ({ key, label, type: 'select', choices, default: dflt }) as Opt;
  const chk = (key: string, label: string, dflt: boolean): Opt => ({ key, label, type: 'checkbox', default: dflt }) as Opt;
  const num = (key: string, label: string, min: number, max: number, dflt: number): Opt =>
    ({ key, label, type: 'number', min, max, step: 1, default: dflt }) as Opt;
  const LANES: [string, string][] = [
    ['both', 'Both lanes'],
    ['L', 'Left lane'],
    ['R', 'Right lane']
  ];
  const STYLES: [string, string][] = [
    ['theme', "The theme's own"],
    ['tower', 'Tower'],
    ['bulbs', 'Classic bulbs'],
    ['pro', 'Light bars'],
    ['neon', 'Neon rings'],
    ['led', 'LED cluster'],
    ['enamel', 'Enamel']
  ];
  const SPLITS: [string, string][] = [
    ['rt', 'Reaction time'],
    ['s60', '60 ft'],
    ['s330', '330 ft'],
    ['s660', '1/8 mile'],
    ['s1000', '1000 ft'],
    ['et', 'ET'],
    ['speed', 'Speed (as in App Settings)'],
    ['mph', 'Speed (mph)'],
    ['kmh', 'Speed (km/h)'],
    ['scale', 'Scale speed']
  ];
  // every Drag widget has these: what it does between pairs and the colour of the race state
  const COMMON: Opt[] = [
    chk('stateColour', 'Frame takes the colour of the race state', false),
    sel('between', 'Between pairs', [
      ['show', 'Show'],
      ['dim', 'Dim'],
      ['hide', 'Hide']
    ])
  ];
  interface Kind {
    type: string;
    label: string;
    title: string;
    lane?: boolean;
    w: number;
    h: number;
    fw: number;
    fh: number;
    options: Opt[];
  }
  const K = (
    type: string,
    label: string,
    title: string,
    w: number,
    h: number,
    fw: number,
    fh: number,
    options: Opt[] = [],
    lane = false
  ): Kind => ({ type, label, title, w, h, fw, fh, options: [...options, ...COMMON], lane });
  const KINDS: Kind[] = [
    K('drtree', 'Christmas Tree', 'Christmas tree', 230, 354, 18, 29, [
      sel('style', 'Light style', STYLES),
      sel('tree', 'Tree', [
        ['profile', 'As the rule profile'],
        ['full', 'Full tree'],
        ['pro', 'Pro tree']
      ]),
      sel('lanes', 'Lanes', LANES),
      sel('from', 'Seen from', [
        ['stands', 'The start line and the stands'],
        ['finish', 'The finish end (left and right swap)']
      ]),
      chk('laneBar', 'Lane colour under each side', true),
      sel('staging', 'Staging lights', [
        ['both', 'Prestage and staged'],
        ['none', 'Hidden']
      ]),
      sel('onRed', 'On a red light', [
        ['profile', 'As the rule profile'],
        ['only', 'Only the red light'],
        ['keep', 'Keep the staging lights lit']
      ]),
      sel('ambers', 'Ambers of a Full tree', [
        ['profile', 'As the rule profile'],
        ['out', 'Go out one by one'],
        ['stay', 'Stay lit until the green']
      ])
    ]),
    K('drstaging', 'Staging Lights', 'Staging', 230, 90, 15, 7, [
      sel('lanes', 'Lanes', LANES),
      chk('words', 'Show the staging status in words', true)
    ]),
    K(
      'drrt',
      'Reaction Time',
      'Reaction time',
      170,
      68,
      12,
      6.3,
      [
        sel('show', 'Shows', [
          ['rt', 'Reaction time'],
          ['package', 'Package (RT + ET)'],
          ['diff', 'Difference with the other lane'],
          ['avg', 'Average reaction time']
        ]),
        chk('perfect', 'Mark a perfect light (0.000)', true),
        chk('sub', 'Second line', true),
        chk('racer', 'Name of the racer in the header', true)
      ],
      true
    ),
    K('drboard', 'Scoreboard', 'Scoreboard', 345, 140, 20, 8.2, [
      sel('lanes', 'Lanes', LANES),
      sel('figures', 'Figures', [
        ['s7', '7-segment'],
        ['led', 'LED board']
      ]),
      sel('speed', 'Speed', [
        ['app', 'As in App Settings'],
        ['mph', 'mph'],
        ['kmh', 'km/h'],
        ['scale', 'Scale speed'],
        ['none', 'Hidden']
      ]),
      chk('lamp', 'Win lamp', true),
      chk('foul', 'Say a foul on the board', true)
    ]),
    K(
      'dret',
      'Running ET',
      'Elapsed time',
      260,
      90,
      15,
      6.2,
      [chk('racer', 'Name of the racer in the header', true), chk('sub', 'Second line', true)],
      true
    ),
    K(
      'drrunbar',
      'Run Bar',
      'Run bar',
      345,
      68,
      23,
      4.6,
      [
        chk('dial', 'Dial-in', false),
        chk('package', 'Package', false),
        sel('speed', 'Speed', [
          ['app', 'As in App Settings'],
          ['mph', 'mph'],
          ['kmh', 'km/h'],
          ['scale', 'Scale speed'],
          ['none', 'Hidden']
        ]),
        chk('lead', 'Mark the splits this lane led at', true),
        chk('best', 'Mark the low ET and top speed', true),
        chk('racer', 'Name of the racer in the header', true)
      ],
      true
    ),
    K('drsplit', 'Split Time', 'Split', 130, 68, 7, 4.2, [sel('split', 'Shows', SPLITS, 's60')], true),
    K('drwin', 'Win Light', 'Win light', 167, 68, 12, 8.4, [sel('lanes', 'Lanes', LANES), chk('word', 'Say Win under the lamp', true)]),
    K('drmov', 'Margin of Victory', 'Margin of victory', 230, 68, 18, 7.6, [
      sel('len', 'Distance', [
        ['cars', 'Car lengths'],
        ['none', 'Hidden']
      ]),
      sel('why', 'Why it was won', [
        ['full', 'A badge and a line'],
        ['badge', 'A badge (holeshot, red light ...)'],
        ['none', 'Hidden']
      ])
    ]),
    K('drpair', 'Pair Card', 'Pair card', 340, 157, 23, 13, [chk('splits', 'Show the splits', true), chk('bar', 'Lead bar', true)]),
    K(
      'drname',
      'Racer Plate',
      'Racer',
      345,
      62,
      21,
      4.4,
      [
        sel('second', 'Second line', [
          ['carseed', 'Car and qualifying place'],
          ['car', 'Car'],
          ['class', 'Class'],
          ['best', 'Best ET and average RT'],
          ['none', 'Nothing']
        ])
      ],
      true
    ),
    K('drstrip', 'Strip View', 'Strip view', 960, 96, 38, 8.2, [
      chk('ticks', 'Name the beams', true),
      sel('from', 'Runs', [
        ['right', 'Left to right'],
        ['left', 'Right to left']
      ])
    ]),
    K('drdial', 'Dial-in', 'Dial-in', 250, 90, 16, 6.2, [chk('racer', 'Name of the racer in the header', true)], true),
    K('drround', 'Round Counter', 'Round', 345, 54, 20, 5.4, [chk('dots', 'A mark for each round', true)]),
    K('drnext', 'Next Pair', 'Next pair', 345, 54, 25, 4.3, [
      num('rows', 'Pairs', 1, 4, 2),
      sel('names', 'Names', [
        ['name', 'Name'],
        ['short', 'Last name']
      ])
    ]),
    K('drladder', 'Ladder', 'Eliminations', 600, 338, 60, 32, [
      sel('rounds', 'Rounds', [
        ['all', 'The whole ladder'],
        ['now', 'The round that is on']
      ]),
      chk('ets', 'Show the ETs', true),
      chk('mov', 'Show the margins', true),
      chk('seeds', 'Show the seeds', true),
      chk('choice', 'Mark who has lane choice', true),
      chk('dim', 'Dim the losers', true),
      chk('strike', 'Strike the losers through', true),
      sel('fit', 'A ladder of 32', [
        ['halves', 'Top half and bottom half in turn'],
        ['all', 'All at once (small)']
      ]),
      num('pageSec', 'Seconds per half', 5, 60, 12)
    ]),
    K('drbump', 'Bump Spot', 'Bump spot', 260, 110, 19, 6.3, [chk('need', 'Say what the racer on the strip needs', true)]),
    K('drqual', 'Qualifying Order', 'Qualifying', 345, 240, 24, 14, [
      num('rows', 'Places', 3, 32, 8),
      sel('order', 'Order by', [
        ['pos', 'Qualifying place'],
        ['rt', 'Best reaction time'],
        ['mph', 'Top speed'],
        ['name', 'Name']
      ]),
      chk('speed', 'Speed', true),
      chk('rt', 'Reaction time', false)
    ]),
    K(
      'drhist',
      'Run History',
      'Last runs',
      260,
      150,
      18,
      11,
      [
        num('rows', 'Runs', 1, 12, 5),
        chk('s60', '60 ft time', true),
        chk('speed', 'Speed', true),
        chk('racer', 'Name of the racer in the header', true)
      ],
      true
    ),
    K('drchart', 'Pass Chart', 'Passes', 470, 200, 30, 13, [
      sel('metric', 'Shows', [
        ['et', 'ET'],
        ['rt', 'Reaction time'],
        ['s60', '60 ft time'],
        ['mph', 'Speed'],
        ['package', 'Package (RT + ET)']
      ]),
      num('rows', 'Passes', 3, 24, 8)
    ]),
    K('drfeed', 'Run Feed', 'Run feed', 470, 138, 34, 9.2, [num('rows', 'Runs', 1, 12, 3)]),
    K('drfoul', 'Foul Banner', 'Foul banner', 400, 70, 26, 3.6, [
      sel('empty', 'Without a call', [
        ['hide', 'Hide'],
        ['clear', 'Say All clear']
      ])
    ]),
    K('drlow', 'Low ET Banner', 'Low ET', 320, 68, 23, 3.2, [
      sel('show', 'Shows', [
        ['lowRound', 'Low ET of the round'],
        ['lowEt', 'Low ET of the event'],
        ['topSpeed', 'Top speed'],
        ['bestRt', 'Best reaction'],
        ['record', 'Strip record']
      ])
    ]),
    K('drtyre', 'Tyre Life', 'Tyre life', 230, 90, 16, 6.6, [chk('racer', 'Name of the racer in the header', false)], true),
    K('drwx', 'Track & Weather', 'Track & weather', 345, 80, 21, 5.6, []),
    K('drslip', 'Time Slip', 'Time slip', 300, 240, 21, 17, [
      chk('scale', 'Scale speed', true),
      chk('package', 'Package', true),
      sel('hold', 'While the next pair runs', [
        ['live', 'Fill in as the beams are crossed'],
        ['blank', 'Stay empty until the finish']
      ])
    ])
  ];
  const BY = Object.fromEntries(KINDS.map(k => [k.type, k]));
  const TYPES = new Set(KINDS.map(k => k.type));

  // ---- the lamps: one drawing per light style, as the start lights have them ----
  const k6 = (c: string) => c.slice(1);
  const dim = (c: string) => `color-mix(in srgb,${c} 16%,#0b0d10)`;
  function defs(st: string) {
    const glow = (id: string, n: number) =>
      `<filter id="${id}" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="${n}"/></filter>`;
    let d = '<defs>' + glow('dwg', 7) + glow('dwg2', 2.4);
    if (st === 'bulbs') {
      d +=
        '<linearGradient id="dwb-chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset=".45" stop-color="#8d949c"/><stop offset=".7" stop-color="#d9dde1"/><stop offset="1" stop-color="#5d646c"/></linearGradient>';
      Object.values(LAMP).forEach(c => {
        d += `<radialGradient id="dwb-o-${k6(c)}" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#fffbe8"/><stop offset=".3" style="stop-color:color-mix(in srgb,${c} 75%,#fff6c8)"/><stop offset="1" style="stop-color:color-mix(in srgb,${c} 80%,#000)"/></radialGradient><radialGradient id="dwb-x-${k6(c)}" cx=".38" cy=".32" r=".8"><stop offset="0" style="stop-color:color-mix(in srgb,${c} 30%,#555)"/><stop offset="1" style="stop-color:color-mix(in srgb,${c} 18%,#0b0b0b)"/></radialGradient>`;
      });
    }
    if (st === 'pro')
      Object.values(LAMP).forEach(c => {
        d += `<linearGradient id="dwp-${k6(c)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,${c} 55%,#fff)"/><stop offset=".45" stop-color="${c}"/><stop offset="1" style="stop-color:color-mix(in srgb,${c} 70%,#000)"/></linearGradient>`;
      });
    return d + '</defs>';
  }
  function lamp(st: string, cx: number, cy: number, r: number, c: string, on: boolean): string {
    switch (st) {
      case 'bulbs':
        return `${on ? `<circle cx="${cx}" cy="${cy}" r="${r * 1.35}" fill="${c}" opacity=".55" filter="url(#dwg)"/>` : ''}<circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="url(#dwb-chrome)"/><circle cx="${cx}" cy="${cy}" r="${r + 1.5}" fill="#101214"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#dwb-${on ? 'o' : 'x'}-${k6(c)})"/><ellipse cx="${cx - r * 0.33}" cy="${cy - r * 0.38}" rx="${r * 0.3}" ry="${r * 0.18}" fill="#fff" opacity="${on ? 0.7 : 0.22}" transform="rotate(-30 ${cx - r * 0.33} ${cy - r * 0.38})"/>`;
      case 'neon':
        return on
          ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${r * 0.3}" filter="url(#dwg)"/><circle cx="${cx}" cy="${cy}" r="${r * 0.75}" fill="${c}" opacity=".3" filter="url(#dwg)"/><circle cx="${cx}" cy="${cy}" r="${r}" style="fill:none;stroke:color-mix(in srgb,${c} 55%,#fff)" stroke-width="${Math.max(2, r * 0.12)}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.5}" fill="${c}" opacity=".9" filter="url(#dwg2)"/><circle cx="${cx}" cy="${cy}" r="${r * 0.28}" style="fill:color-mix(in srgb,${c} 40%,#fff)"/>`
          : `<circle cx="${cx}" cy="${cy}" r="${r}" style="fill:none;stroke:color-mix(in srgb,${c} 28%,#2a2f38)" stroke-width="${Math.max(2, r * 0.12)}"/>`;
      case 'pro': {
        const w = r * 2.2,
          h = r * 1.3,
          x = cx - w / 2,
          y = cy - h / 2;
        return `${on ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * 0.2}" fill="${c}" filter="url(#dwg)" opacity=".8"/>` : ''}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h * 0.2}" style="fill:${on ? `url(#dwp-${k6(c)})` : dim(c)}"/>${on ? `<rect x="${x + w * 0.08}" y="${y + h * 0.1}" width="${w * 0.84}" height="${h * 0.16}" rx="${h * 0.08}" fill="#fff" opacity=".35"/>` : ''}`;
      }
      case 'led': {
        let g = '';
        const sp = r / 2.9,
          dr = sp * 0.42;
        for (let q = -4; q <= 4; q++)
          for (let p = -4; p <= 4; p++) {
            const x = p * sp + (q & 1 ? sp / 2 : 0),
              y = q * sp * 0.87;
            if (x * x + y * y <= r * 0.88 * (r * 0.88))
              g += `<circle cx="${(cx + x).toFixed(1)}" cy="${(cy + y).toFixed(1)}" r="${dr.toFixed(2)}" style="fill:${on ? `color-mix(in srgb,${c} 70%,#fff)` : '#1c2027'}"/>`;
          }
        return `<circle cx="${cx}" cy="${cy}" r="${r + 3}" fill="#07080b" stroke="#2d333c" stroke-width="2"/>${on ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}" opacity=".55" filter="url(#dwg2)"/>` : ''}${g}`;
      }
      case 'enamel':
        return `<circle cx="${cx}" cy="${cy}" r="${r + 4}" fill="#6d5426"/><circle cx="${cx}" cy="${cy}" r="${r + 1.5}" fill="#b08d4a"/>${on ? `<circle cx="${cx}" cy="${cy}" r="${r * 1.1}" fill="${c}" opacity=".6" filter="url(#dwg2)"/>` : ''}<circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="${on ? c : '#2c3c5c'}"/><circle cx="${cx - r * 0.32}" cy="${cy - r * 0.34}" r="${r * 0.24}" fill="#fff" opacity="${on ? 0.5 : 0.13}"/>`;
      default:
        return `${on ? `<circle cx="${cx}" cy="${cy}" r="${r * 1.15}" fill="${c}" filter="url(#dwg)" opacity=".85"/>` : ''}<circle cx="${cx}" cy="${cy}" r="${r}" style="fill:${on ? c : dim(c)}" stroke="#05060a" stroke-width="2.5"/>${on ? `<circle cx="${cx - r * 0.3}" cy="${cy - r * 0.3}" r="${r * 0.27}" fill="#fff" opacity=".45"/>` : ''}`;
    }
  }
  function housing(st: string, cx: number) {
    if (st === 'neon')
      return `<rect x="${cx - 48}" y="8" width="96" height="424" rx="6" fill="rgba(12,6,26,.7)" stroke="rgba(0,240,255,.45)" stroke-width="2"/>`;
    if (st === 'enamel')
      return `<rect x="${cx - 50}" y="8" width="100" height="424" rx="10" fill="#1d2a44" stroke="#b08d4a" stroke-width="4"/>${[
        [cx - 40, 20],
        [cx + 40, 20],
        [cx - 40, 420],
        [cx + 40, 420]
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#b08d4a"/>`)
        .join('')}<line x1="${cx - 40}" y1="96" x2="${cx + 40}" y2="96" stroke="#b08d4a" stroke-width="1.5" opacity=".7"/>`;
    const w = st === 'pro' ? 84 : 96;
    return `<rect x="${cx - w / 2}" y="8" width="${w}" height="424" rx="${st === 'pro' ? 10 : 16}" fill="#07080b" stroke="#2d333c" stroke-width="2.5"/><line x1="${cx - w / 2 + 10}" y1="96" x2="${cx + w / 2 - 10}" y2="96" stroke="#2d333c" stroke-width="2"/>`;
  }
  // o.sides: the lanes from left to right; the lamps of each come from its bulbs
  function treeSvg(o: {
    style?: string;
    sides: { lane: Drag.Lane; bulbs: Drag.Bulbs; color: string }[];
    laneBar?: boolean;
    staging?: boolean;
  }) {
    const st = o.style || 'tower',
      both = o.sides.length > 1,
      W = both ? 280 : 140,
      H = 452;
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Christmas tree">${defs(st)}`;
    if (both)
      s += `<rect x="${W / 2 - 8}" y="0" width="16" height="${H}" fill="${st === 'enamel' ? '#6d5426' : st === 'neon' ? 'rgba(0,240,255,.25)' : '#2a2f36'}"/>`;
    o.sides.forEach((x, i) => {
      const cx = both ? (i ? 208 : 72) : 70,
        b = x.bulbs,
        sm = st === 'pro' ? 10 : 11,
        off = o.staging === false;
      s += `<g data-lane="${x.lane}">${housing(st, cx)}`;
      if (!off)
        s +=
          lamp(st, cx - 19, 34, sm, LAMP.pre, b.prestage) +
          lamp(st, cx + 19, 34, sm, LAMP.pre, b.prestage) +
          lamp(st, cx - 19, 70, sm, LAMP.pre, b.stage) +
          lamp(st, cx + 19, 70, sm, LAMP.pre, b.stage);
      [132, 200, 268].forEach((y, n) => (s += lamp(st, cx, y, 28, LAMP.amb, b.amber[n])));
      s += lamp(st, cx, 336, 28, LAMP.grn, b.green) + lamp(st, cx, 404, 28, LAMP.red, b.red);
      if (o.laneBar !== false) s += `<rect x="${cx - 30}" y="441" width="60" height="7" rx="3.5" fill="${esc(x.color)}"/>`;
      s += '</g>';
    });
    return s + '</svg>';
  }

  // ---- 7-segment figures ----
  const SEG: Record<string, string> = {
    0: 'abcdef',
    1: 'bc',
    2: 'abged',
    3: 'abgcd',
    4: 'fgbc',
    5: 'afgcd',
    6: 'afgedc',
    7: 'abc',
    8: 'abcdefg',
    9: 'abcdfg',
    '-': 'g',
    '\u2212': 'g',
    ' ': ''
  };
  const sH = (x1: number, x2: number, y: number, t: number) => [
    [x1, y],
    [x1 + t / 2, y - t / 2],
    [x2 - t / 2, y - t / 2],
    [x2, y],
    [x2 - t / 2, y + t / 2],
    [x1 + t / 2, y + t / 2]
  ];
  const sV = (x: number, y1: number, y2: number, t: number) => [
    [x, y1],
    [x + t / 2, y1 + t / 2],
    [x + t / 2, y2 - t / 2],
    [x, y2],
    [x - t / 2, y2 - t / 2],
    [x - t / 2, y1 + t / 2]
  ];
  const SHAPE: Record<string, number[][]> = {
    a: sH(9, 43, 6, 10),
    g: sH(9, 43, 47, 10),
    d: sH(9, 43, 88, 10),
    f: sV(6, 9, 44, 10),
    b: sV(46, 9, 44, 10),
    e: sV(6, 50, 85, 10),
    c: sV(46, 50, 85, 10)
  };
  function seg7(str: string, c: string) {
    let x = 0,
      out = '',
      on = '';
    for (const ch of str) {
      if (ch === '.' || ch === ':') {
        on += `<circle cx="${x + 2}" cy="86" r="5.5"/>`;
        x += 14;
        continue;
      }
      const lit = SEG[ch] ?? '';
      for (const g of 'abcdefg') {
        const p = `<polygon points="${SHAPE[g].map(([a, b]) => a + x + ',' + b).join(' ')}"/>`;
        if (lit.includes(g)) on += p;
        else out += p;
      }
      x += 60;
    }
    return `<span class="s7"><svg viewBox="-6 -4 ${x + 8} 102" role="img" aria-label="${esc(str)}"><g transform="skewX(-6) translate(10 0)"><g fill="${c}" opacity=".09">${out}</g><g fill="${c}">${on}</g></g></svg></span>`;
  }

  const ICON = (d: string, cls = 'rcb-i') =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I_WARN = '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    I_AGAIN = '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    I_X = '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
    I_CUP = '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8"/>',
    I_CLOCK = '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
    I_OK = '<path d="m5 13 4 4L19 7"/>';
  const CAR = (c: string) =>
    `<svg class="car" viewBox="0 0 44 18" aria-hidden="true"><rect x="1" y="3" width="42" height="12" rx="5.5" fill="${esc(c)}"/><rect x="25" y="5" width="9" height="8" rx="2" fill="#0b0e12" opacity=".55"/><rect x="39" y="1" width="3" height="16" rx="1.2" fill="#0b0e12" opacity=".7"/><rect x="2" y="0" width="7" height="3" rx="1" fill="#111"/><rect x="2" y="15" width="7" height="3" rx="1" fill="#111"/><rect x="31" y="0" width="6" height="3" rx="1" fill="#111"/><rect x="31" y="15" width="6" height="3" rx="1" fill="#111"/></svg>`;

  // ---- one drawing ----
  interface Draw {
    f: SF.DragFrame;
    now: number;
    o: Record<string, any>; // any: the widget's own settings, each read with its default filled in
    lane: Drag.Lane;
    x: SF.DragFrameLane | null;
    head: (right?: string, chip?: boolean) => string;
    title: string;
    showTitle: boolean;
    theme: string;
    color: Record<Drag.Lane, string>;
    T: (us: number | null | undefined) => string;
    R: (us: number | null | undefined) => string;
  }
  interface Out {
    html: string;
    cls?: string;
    lane?: Drag.Lane | null;
    vars?: string;
    fh?: number;
    fw?: number;
    empty?: boolean;
  }
  const DASH = '\u2014';
  const chip = (d: { f: SF.DragFrame }, l: Drag.Lane, style = '') =>
    `<span class="lchip" data-lane="${l}"${style ? ` style="${style}"` : ''}>${esc(d.f.labels[l])}</span>`;
  // a speed as a widget asks for it: 'mph' or 'kmh' always so, 'scale' the scale speed, anything else ('app') as the race computer shows speeds
  const unitIn = (d: { f: SF.DragFrame }, how = 'app') => (how === 'mph' || how === 'kmh' ? how : F.unitOf(d.f));
  const speedOf = (d: { f: SF.DragFrame }, mmps: number | null | undefined, how = 'app') => {
    if (!ok(mmps) || mmps <= 0) return DASH;
    return how === 'scale' ? F.scaleText(mmps, d.f.strip.scale, F.unitOf(d.f)) : F.speedText(mmps, unitIn(d, how));
  };
  const headOf = (d: { f: SF.DragFrame }, how = 'app') =>
    how === 'scale' ? 'Scale ' + F.unitName(F.unitOf(d.f)) : F.unitName(unitIn(d, how)).toUpperCase();
  const lanesOf = (d: Draw): Drag.Lane[] => (d.o.lanes === 'L' || d.o.lanes === 'R' ? [d.o.lanes] : d.f.laneIds);
  const live = (f: SF.DragFrame) => ['tree', 'running', 'red'].includes(f.state) && !f.verdict;
  const etName = (f: SF.DragFrame) => 'ET \u00b7 ' + F.distName(f.strip.timedFt);
  const shortName = (n: string) => {
    const p = n.trim().split(/\s+/);
    return p.length > 1 ? p.slice(1).join(' ') : n;
  };
  const isLowEt = (f: SF.DragFrame, x: SF.DragFrameLane) =>
    ok(x.et) && !x.fouls.length && (!f.marks.lowEt || !ok(f.marks.lowEt.us) || x.et <= f.marks.lowEt.us);
  const isTop = (f: SF.DragFrame, x: SF.DragFrameLane) =>
    ok(x.mmps) && (!f.marks.topSpeed || !ok(f.marks.topSpeed.mmps) || x.mmps >= f.marks.topSpeed.mmps);

  const DRAW: Record<string, (d: Draw) => Out> = {
    drtree(d) {
      const { f, o } = d;
      let lanes = lanesOf(d);
      if (o.from === 'finish') lanes = [...lanes].reverse();
      const style =
        o.style && o.style !== 'theme'
          ? o.style
          : ({ end: 'led', night: 'neon', her: 'enamel', gp: 'tower' } as Record<string, string>)[d.theme] || 'tower';
      const pro = o.tree === 'pro' || (o.tree !== 'full' && f.rules.tree === 'pro');
      const sides = lanes.map(l => {
        const x = f.lane[l];
        const b: Drag.Bulbs = x
          ? { ...x.bulbs, amber: [...x.bulbs.amber] }
          : { prestage: false, stage: false, amber: [false, false, false], green: false, red: false };
        // (the widget can draw the other tree: all three ambers together, or one by one)
        if (o.tree === 'pro' && f.rules.tree !== 'pro') {
          const any = b.amber.some(Boolean);
          b.amber = [any, any, any];
        }
        // (an aborted tree is off; a real Pro tree lights its three ambers together, so none of them goes out for the next)
        const sch = f.state !== 'aborted' && f.tree.schedule ? f.tree.schedule[l] : null,
          rel = F.treeRel(f, l, d.now);
        if (sch && rel !== null && !b.red && !pro && o.ambers === 'stay') {
          b.amber = b.amber.map((_a, i) => rel >= sch.amberOn[i] && rel < sch.green) as Drag.Bulbs['amber'];
        }
        if (sch && rel !== null && !b.red && !pro && o.ambers === 'out' && sch.amberOn[0] !== sch.amberOn[2]) {
          const on = sch.amberOn;
          b.amber = b.amber.map((_a, i) => rel >= on[i] && rel < (i < 2 ? on[i + 1] : sch.green)) as Drag.Bulbs['amber'];
        }
        if (b.red && x && o.onRed === 'only') b.prestage = b.stage = false;
        if (b.red && x && o.onRed === 'keep') {
          b.prestage = x.prestaged && !x.deep;
          b.stage = x.staged;
        }
        return { lane: l, bulbs: b, color: d.color[l] };
      });
      return {
        html: `${d.head()}<div class="tree">${treeSvg({ style, sides, laneBar: o.laneBar, staging: o.staging !== 'none' })}</div>`,
        cls: 'treew',
        fw: lanes.length > 1 ? 18 : 10
      };
    },
    drstaging(d) {
      const ls = lanesOf(d);
      const one = (l: Drag.Lane) => {
        const x = d.f.lane[l],
          b = x ? x.bulbs : null;
        const pair = (on: boolean) => `<i class="stl${on ? ' on' : ''}"></i><i class="stl${on ? ' on' : ''}"></i>`;
        return `<div class="stg" data-lane="${l}"><div class="stg-r">${pair(!!b && b.prestage)}</div><div class="stg-r">${pair(!!b && b.stage)}</div>${d.o.words !== false ? `<span class="stg-t">${chip(d, l)}${esc((x && x.status) || DASH)}</span>` : ''}</div>`;
      };
      return { html: `${d.head()}<div class="stgs" style="--n:${ls.length}">${ls.map(one).join('')}</div>`, cls: 'stw' };
    },
    drrt(d) {
      const { x, f, o } = d;
      if (!x) return { html: '', empty: true };
      const other = f.lane[OTHER[d.lane]];
      const right = o.racer !== false ? esc(x.name) : '';
      if (o.show === 'package')
        return {
          html: `${d.head(right, true)}<div class="rt-v fig">${d.T(x.package)}</div>${o.sub !== false ? '<span class="wsub">reaction + ET</span>' : ''}`,
          cls: 'rt stripe',
          lane: d.lane
        };
      if (o.show === 'avg')
        return {
          html: `${d.head(right, true)}<div class="rt-v fig">${d.R(x.stats.avgRt)}</div>${o.sub !== false ? `<span class="wsub">average of ${x.stats.rts} ${x.stats.rts === 1 ? 'pass' : 'passes'}</span>` : ''}`,
          cls: 'rt stripe',
          lane: d.lane
        };
      if (o.show === 'diff') {
        const df = other && ok(x.rt) && ok(other.rt) ? x.rt - other.rt : null;
        return {
          html: `${d.head(right, true)}<div class="rt-v fig">${F.minus(df === null ? DASH : (df > 0 ? '+' : '') + U.fmtRt(df, f.rtDecimals))}</div>${o.sub !== false ? `<span class="wsub">${df === null ? 'against the other lane' : df < 0 ? 'quicker on the light' : df > 0 ? 'later on the light' : 'the same light'}</span>` : ''}`,
          cls: 'rt stripe',
          lane: d.lane
        };
      }
      const red = x.red || (ok(x.rt) && x.rt < 0),
        perfect = o.perfect !== false && ok(x.rt) && !red && U.fmtRt(x.rt, 3) === '0.000';
      const foot = red
        ? '<span class="badge bad">Red light</span>'
        : perfect
          ? '<span class="badge best">Perfect light</span>'
          : o.sub !== false
            ? `<span class="wsub">${ok(x.rt) ? 'from the green' : 'waiting for the green'}</span>`
            : '';
      return {
        html: `${d.head(right, true)}<div class="rt-v fig${ok(x.rt) ? '' : ' none'}">${ok(x.rt) ? d.R(x.rt) : DASH}</div>${foot}`,
        cls: `rt stripe${red ? ' redl' : perfect ? ' perfect' : ''}`,
        lane: d.lane,
        ...(red || perfect ? { fh: 8.2 } : {})
      };
    },
    drboard(d) {
      const { f, o } = d,
        ls = lanesOf(d),
        led = o.figures === 'led';
      const one = (l: Drag.Lane) => {
        const x = f.lane[l];
        const blank = '-.' + '-'.repeat(f.decimals || 4);
        const et = x && ok(x.et) ? U.fmt(x.et, f.decimals) : blank;
        const sp = x && ok(x.mmps) ? speedOf(d, x.mmps, o.speed) : o.speed === 'scale' ? '---' : '--.--';
        const foul = x && x.fouls.length ? F.why(x.fouls[0]) : '';
        const fig = (s: string, c: string, tone: string) =>
          led ? `<span class="ledb ${tone}"><span class="t">${esc(s)}</span></span>` : seg7(s, c);
        return `<div class="sb-h" data-lane="${l}"><div class="sb-n">${chip(d, l)}<span>${esc(x ? x.name : '')}</span>${o.lamp !== false ? `<i class="sb-win${x && x.win ? ' on' : ''}">WIN</i>` : ''}</div>
<div class="sb-et${led ? ' sb-isled' : ''}">${fig(et, '#ff3b30', '')}</div>${foul && o.foul !== false ? `<span class="sb-foul">${esc(foul)}</span>` : o.speed !== 'none' ? `<div class="sb-mph">${fig(sp, '#ffb000', 'y')}<small>${headOf(d, o.speed)}</small></div>` : ''}</div>`;
      };
      const fw = ls.length > 1 ? 28 : 15;
      return {
        html: `${d.head()}<div class="sb-b" style="grid-template-columns:repeat(${ls.length},minmax(0,1fr))">${ls.map(one).join('')}</div>`,
        cls: 'sb',
        fw,
        fh: d.showTitle ? 11.4 : 10.2
      };
    },
    dret(d) {
      const { x, f, now } = d;
      if (!x) return { html: '', empty: true };
      const et = F.etNow(f, d.lane, now),
        done = ok(x.et),
        run = !done && et !== null;
      const last = F.splitRoles(f)
        .filter(r => ok(x.splits[r.role]))
        .slice(-1)[0];
      const sub = x.out
        ? F.why(x.out)
        : done
          ? 'Finished'
          : run
            ? 'Running' + (last ? ' \u00b7 past ' + last.label : '')
            : x.staged
              ? 'Waiting for the green'
              : x.status;
      return {
        html: `${d.head(d.o.racer !== false ? esc(x.name) : '', true)}<div class="ret-v fig">${d.T(et === null ? 0 : et)}</div>${d.o.sub !== false ? `<span class="wsub">${esc(sub)}</span>` : ''}`,
        cls: `ret stripe s-${done ? 'done' : run ? 'run' : 'idle'}`,
        lane: d.lane
      };
    },
    drrunbar(d) {
      const { x, f, o, now } = d;
      if (!x) return { html: '', empty: true };
      const running = live(f) && ok(x.leaveAt) && !x.out;
      let nextOpen = running;
      const cell = (label: string, val: number | null | undefined, text: string, cls: string, role?: 'start' | Drag.Role) => {
        const has = ok(val);
        let c = cls,
          t = text;
        if (!has && nextOpen && role) {
          nextOpen = false;
          c = 'run';
          const e = F.etNow(f, d.lane, now);
          t = ok(e) ? (Math.floor(e / 100000) / 10).toFixed(1) + '\u2026' : DASH;
        } else if (!has) c = 'empty';
        const lead = role && has && o.lead !== false ? F.leadAt(f, role) : null;
        return `<div class="cell ${c}${lead && lead.lane === d.lane ? ' lead' : ''}"><small>${label}</small><b>${has || c === 'run' ? t : DASH}</b></div>`;
      };
      const cells: string[] = [];
      if (o.dial) cells.push(cell('Dial-in', x.dialUs, d.T(x.dialUs), ''));
      cells.push(cell('RT', x.rt, d.R(x.rt), x.red ? 'badv' : '', 'start'));
      for (const r of F.splitRoles(f)) cells.push(cell(r.label, x.splits[r.role], d.T(x.splits[r.role]), '', r.role));
      cells.push(cell(etName(f), x.et, d.T(x.et), 'hi' + (o.best !== false && isLowEt(f, x) ? ' best' : ''), 'finish'));
      if (o.speed !== 'none')
        cells.push(cell(headOf(d, o.speed), x.mmps, speedOf(d, x.mmps, o.speed), o.best !== false && isTop(f, x) ? 'best' : ''));
      if (o.package) cells.push(cell('Package', x.package, d.T(x.package), ''));
      return {
        html: `${d.head(o.racer !== false ? esc(x.name) : '', true)}<div class="cells" style="--n:${cells.length}">${cells.join('')}</div>`,
        cls: 'rbar stripe',
        lane: d.lane,
        fw: cells.length * (5.7 + (f.decimals - 4) * 0.7) + 1.6,
        fh: d.showTitle ? 4.7 : 3.4
      };
    },
    drsplit(d) {
      const { x, f, o } = d;
      if (!x) return { html: '', empty: true };
      const k = o.split || 's60';
      const fast = ['speed', 'mph', 'kmh', 'scale'].includes(k);
      const label = fast
        ? `${k === 'scale' ? 'Scale speed' : 'Speed'} (${F.unitName(unitIn(d, k))})`
        : k === 'et'
          ? etName(f)
          : (SPLITS.find(s => s[0] === k) || SPLITS[1])[1];
      const t =
        k === 'rt' ? d.R(x.rt) : k === 'et' ? d.T(F.etNow(f, d.lane, d.now)) : fast ? speedOf(d, x.mmps, k) : d.T(x.splits[k as Drag.Role]);
      return {
        html: `<div class="wh">${chip(d, d.lane)}${d.showTitle ? esc(d.title === 'Split' ? label : d.title) : ''}</div><div class="spl-v fig">${t === '\u2013' ? DASH : t}</div>`,
        cls: 'spl stripe',
        lane: d.lane,
        fw: 8.5,
        fh: 4.4
      };
    },
    drwin(d) {
      const ls = lanesOf(d);
      const word = d.o.word !== false;
      return {
        html: `${d.head()}<div class="wlb" style="grid-template-columns:repeat(${ls.length},1fr)">${ls.map(l => `<div class="wlt" data-lane="${l}"><i class="${d.f.lane[l] && d.f.lane[l]!.win ? 'on' : ''}"></i>${word ? `<span>${chip(d, l)}${d.f.lane[l] && d.f.lane[l]!.win ? 'Win' : ''}</span>` : ''}</div>`).join('')}</div>`,
        cls: 'wlw',
        fw: ls.length > 1 ? 13 : 7,
        fh: (d.showTitle ? 7 : 5.8) + (word ? 1.6 : 0)
      };
    },
    drmov(d) {
      const { f, o } = d,
        v = f.verdict;
      if (!v || !v.winner) {
        const t = v && v.rerun ? 'Run again' : v ? 'No winner' : live(f) ? 'Running' : 'No result yet';
        return {
          html: `${d.head()}<div class="row"><span class="mov-v fig none">${DASH}</span></div><span class="wsub">${t}</span>`,
          cls: 'mov'
        };
      }
      const w = f.lane[v.winner]!,
        b = f.lane[OTHER[v.winner]];
      const tag =
        o.why !== false && v.reason && v.reason !== 'faster'
          ? `<span class="badge ${v.reason === 'holeshot' ? 'best' : v.reason === 'bye' ? 'ghost' : 'bad'}">${esc(F.why(v.reason))}</span>`
          : '';
      const both = b && b.entryId && ok(w.et) && ok(b.et);
      const why2 =
        v.reason === 'holeshot' && both
          ? `Slower ET (${d.T(w.et)} vs ${d.T(b!.et)}), won on the reaction time`
          : v.reason === 'bye'
            ? 'Single run, no opponent'
            : v.reason === 'faster' && both && ok(w.package) && ok(b!.package)
              ? `Quicker package: ${d.T(w.package)} vs ${d.T(b!.package)}`
              : b && b.fouls.length
                ? `${b.name}: ${F.why(b.fouls[0]).toLowerCase()}`
                : '';
      const len =
        o.len !== 'none' && ok(v.carLengths)
          ? ` \u00b7 ${v.carLengths < 0.1 ? 'under 0.1' : v.carLengths.toFixed(1)} car ${v.carLengths.toFixed(1) === '1.0' ? 'length' : 'lengths'}`
          : '';
      return {
        html: `${d.head(tag)}<div class="row mov-r"><span class="mov-v fig">${ok(v.movUs) ? d.T(v.movUs) : DASH}</span>${ok(v.movUs) ? `<span class="wsub fig">s${len}</span>` : ''}</div><div class="row">${chip(d, v.winner)}<span class="wn">${esc(w.name)}</span><span class="wsub">wins</span></div>${why2 && o.why === 'full' ? `<span class="wsub">${esc(why2)}</span>` : ''}`,
        cls: 'mov',
        lane: v.winner,
        fw: Math.max(17.5, 5 + w.name.length * 0.95),
        fh: (d.showTitle ? 6.6 : 5.2) + (why2 && o.why === 'full' ? 1.4 : 0)
      };
    },
    drpair(d) {
      const { f, o } = d,
        v = f.verdict;
      const who = (l: Drag.Lane) => {
        const x = f.lane[l];
        const t = `<span><span class="wn">${esc(x && x.name ? x.name : x ? 'No opponent' : '')}</span><span class="wsub">${esc(x ? [x.car, x.seed ? 'Q' + x.seed : ''].filter(Boolean).join(' \u00b7 ') : '')}</span></span>`;
        return `<div class="pc-who${l === 'R' ? ' r' : ''}" data-lane="${l}">${l === 'L' ? chip(d, l) + t : t + chip(d, l)}</div>`;
      };
      const pts: { role: 'start' | Drag.Role; label: string }[] = [
        { role: 'start', label: 'RT' },
        ...F.splitRoles(f),
        { role: 'finish', label: 'Finish' }
      ];
      const val = (x: SF.DragFrameLane | undefined, r: string) =>
        !x ? null : r === 'start' ? x.rt : r === 'finish' ? x.et : (x.splits[r as Drag.Role] ?? null);
      let last: { lane: Drag.Lane; us: number; label: string } | null = null;
      const rows = pts
        .map(p => {
          const a = val(f.lane.L, p.role),
            b = val(f.lane.R, p.role),
            ld = F.leadAt(f, p.role);
          if (ld) last = { ...ld, label: p.label };
          const show = (n: number | null) => (ok(n) ? (p.role === 'start' ? d.R(n) : d.T(n)) : DASH);
          return `<div class="pc-r${ld ? '' : ' wait'}"><span class="fig${ld && ld.lane === 'L' ? ' ld' : ''}" data-lane="L">${show(a)}</span><small>${p.label}</small><span class="fig${ld && ld.lane === 'R' ? ' ld' : ''}" data-lane="R">${show(b)}</span><span class="pc-d"${ld ? ` data-lane="${ld.lane}"` : ''}>${ld ? `${esc(f.labels[ld.lane])} +${p.role === 'start' ? U.fmtRt(ld.us, f.rtDecimals) : U.fmt(ld.us, f.decimals)}` : live(f) && (f.lane.L?.leaveAt || f.lane.R?.leaveAt) ? 'running' : ''}</span></div>`;
        })
        .join('');
      const L = last as { lane: Drag.Lane; us: number; label: string } | null;
      const tag =
        v && v.reason && v.reason !== 'faster'
          ? `<span class="badge ${v.reason === 'holeshot' ? 'best' : v.reason === 'bye' ? 'ghost' : 'bad'}">${esc(F.why(v.reason))}</span>`
          : '';
      const mid = v
        ? `<small>${v.winner ? 'MOV' : 'Result'}</small><b class="fig">${ok(v.movUs) ? d.T(v.movUs) : DASH}</b>${tag}`
        : L
          ? `<small>Lead</small><b class="fig">${L.label === 'RT' ? U.fmtRt(L.us, f.rtDecimals) : U.fmt(L.us, f.decimals)}</b><span class="wsub">at ${L.label === 'RT' ? 'the start' : L.label}</span>`
          : `<small>${esc(f.round.sub || 'Pair')}</small><b class="fig vs">vs</b>`;
      // (the bar: a lead of a tenth of a second fills it to 85 %)
      const winLead = v && v.winner && ok(v.movUs) ? { lane: v.winner, us: v.movUs } : L;
      const at = winLead ? 50 + (winLead.lane === 'L' ? 1 : -1) * Math.min(35, (winLead.us / 100000) * 35) : 50;
      return {
        html: `<div class="pc-top">${who('L')}<div class="pc-mid">${mid}</div>${who('R')}</div>${o.splits !== false ? `<div class="pc-rows">${rows}</div>` : ''}${o.bar !== false ? `<div class="pc-bar" style="--at:${at.toFixed(1)}%"></div>` : ''}`,
        cls: 'pc',
        fw: Math.max(23, 12.5 + 1.5 * Math.max(...f.laneIds.map(l => (f.lane[l] ? f.lane[l]!.name.length : 0)))),
        fh: 4.6 + (o.splits !== false ? pts.length * 1.95 : 0) + (o.bar !== false ? 1.4 : 0)
      };
    },
    drname(d) {
      const { x, o } = d;
      if (!x) return { html: '', empty: true };
      const s = o.second || 'carseed';
      const sub =
        s === 'car'
          ? x.car
          : s === 'class'
            ? x.cls
            : s === 'best'
              ? [
                  ok(x.stats.bestEt) ? 'Best ' + d.T(x.stats.bestEt) : 'No pass yet',
                  ok(x.stats.avgRt) ? 'avg RT ' + d.R(x.stats.avgRt) : ''
                ]
                  .filter(Boolean)
                  .join(' \u00b7 ')
              : s === 'none'
                ? ''
                : [x.car, x.seed ? 'Q' + x.seed : '', x.owner ? 'owner ' + x.owner : ''].filter(Boolean).join(' \u00b7 ');
      return {
        html: `<div class="row nmr">${chip(d, d.lane, 'font-size:1.4em')}<span class="nmc"><span class="wn">${esc(x.name || 'No racer')}</span>${sub ? `<span class="wsub">${esc(sub)}</span>` : ''}</span></div>`,
        cls: 'nmw stripe',
        lane: d.lane,
        // (both lanes the same size: the longer name decides)
        fw: Math.max(11, 4.4 + Math.max(...d.f.laneIds.map(l => (d.f.lane[l] ? d.f.lane[l]!.name.length : 0))) * 0.98)
      };
    },
    drstrip(d) {
      const { f, o, now } = d;
      const S0 = 10, // (room for a whole car behind the start, also in a narrow widget)
        S1 = 91,
        len = Math.max(1, ...f.strip.beams.map(b => b.posMm)),
        pct = (mm: number) => S0 + (Math.max(-0.12 * len, mm) / len) * (S1 - S0);
      const flip = o.from === 'left';
      const put = (p: number) => (flip ? 100 - p : p).toFixed(2);
      const names: Record<string, string> = { s60: '60\u2032', s330: '330\u2032', s660: '1/8', s1000: '1000\u2032', trapIn: 'Trap' };
      const ticks = [`<i class="sv-b" style="left:${put(S0)}%">${o.ticks !== false ? '<em>Start</em>' : ''}</i>`]
        .concat(
          f.strip.beams
            .filter(b => names[b.role])
            .map(b => `<i class="sv-b" style="left:${put(pct(b.posMm))}%">${o.ticks !== false ? `<em>${names[b.role]}</em>` : ''}</i>`)
        )
        .concat(`<i class="sv-b fin" style="left:${put(S1)}%">${o.ticks !== false ? '<em>Finish</em>' : ''}</i>`)
        .join('');
      const v = f.verdict;
      // (at the finish the loser stands where the margin puts it: the distance it still had to go)
      const gapMm = v && v.winner && ok(v.carLengths) && ['faster', 'holeshot'].includes(v.reason) ? v.carLengths * f.strip.carLengthMm : 0;
      const row = (l: Drag.Lane) => {
        let p = F.posOf(f, l, now);
        if (p !== null && gapMm && v!.winner !== l) p = len - gapMm;
        const q = p === null ? null : pct(p),
          on = q !== null && !!f.lane[l] && !!f.lane[l]!.entryId;
        const trail =
          on && q! > S0 ? (flip ? `right:${S0}%;width:${(q! - S0).toFixed(2)}%` : `left:${S0}%;width:${(q! - S0).toFixed(2)}%`) : 'width:0';
        return `<div class="sv-l" data-lane="${l}"><span class="sv-n${flip ? ' fl' : ''}">${esc(f.labels[l])}</span>${on ? `<span class="sv-car${flip ? ' fl' : ''}" style="left:${put(q!)}%">${CAR(d.color[l])}</span>` : ''}<span class="sv-tr" style="${trail}"></span></div>`;
      };
      const lead = f.laneIds.map(l => F.etNow(f, l, now)).filter(ok);
      const right =
        v && v.winner
          ? `<span class="badge ${v.reason === 'holeshot' ? 'best' : 'good'}">${esc(f.labels[v.winner])} ${ok(v.movUs) ? `by ${d.T(v.movUs)} s${ok(v.carLengths) ? ` \u00b7 ${v.carLengths.toFixed(1)} car lengths` : ''}` : 'wins'}</span>`
          : lead.length
            ? `<span class="fig sv-c">${d.T(Math.max(...lead))}</span>`
            : `<span class="badge ghost">${esc(F.STATE[f.state])}</span>`;
      const zone = (a: number, b: number, c: string) =>
        `<span class="sv-zone${c}" style="left:${flip ? 100 - b : a}%;width:${b - a}%"></span>`;
      return {
        html: `<div class="wh">${d.showTitle ? esc(d.title) + (f.strip.name ? ' \u00b7 ' + esc(f.strip.name) : '') : ''}<span class="r">${right}</span></div><div class="sv-t">${zone(0, S0, '')}${zone(S1, 100, ' so')}${ticks}${f.laneIds.map(row).join('')}</div>`,
        cls: 'sv'
      };
    },
    drdial(d) {
      const { x, f } = d;
      if (!x) return { html: '', empty: true };
      const right = d.o.racer !== false ? esc(x.name) : '';
      if (!ok(x.dialUs))
        return {
          html: `${d.head(right, true)}<div class="dial-g"><div class="cell empty" style="grid-column:1/-1"><small>Dial-in</small><b>${f.rules.handicap === 'none' ? 'heads-up' : 'not given'}</b></div></div><span class="wsub">${f.rules.handicap === 'none' ? 'No dial-ins in this round' : 'The racer gives it before the call'}</span>`,
          cls: 'dial stripe',
          lane: d.lane
        };
      const other = f.lane[OTHER[d.lane]];
      const later = other && ok(other.dialUs) ? other.dialUs - x.dialUs : 0; // (the slower dial-in, the higher time, gets the tree first)
      const note =
        later > 0
          ? `Tree ${d.T(later)} s later than the other lane`
          : later < 0
            ? `Tree ${d.T(-later)} s earlier than the other lane`
            : 'Both trees start together';
      if (!ok(x.et))
        return {
          html: `${d.head(right, true)}<div class="dial-g"><div class="cell hi"><small>Dial-in</small><b class="dial-v">${d.T(x.dialUs)}</b></div><div class="cell empty" style="grid-column:span 2"><small>ET vs dial-in</small><b>${live(f) ? 'running' : 'after the run'}</b></div></div><span class="wsub">${note}</span>`,
          cls: 'dial stripe',
          lane: d.lane,
          fw: 23,
          fh: 9
        };
      const df = x.et - x.dialUs,
        under = df < 0;
      return {
        html: `${d.head(right, true)}<div class="dial-g"><div class="cell hi"><small>Dial-in</small><b class="dial-v">${d.T(x.dialUs)}</b></div><div class="cell"><small>ET</small><b>${d.T(x.et)}</b></div><div class="cell dd ${under ? 'bad' : 'good'}"><small>${under ? 'Under' : 'Over'}</small><b>${under ? '\u2212' : '+'}${U.fmt(Math.abs(df), f.decimals)}</b></div></div>${under ? `<span class="badge warn">${x.fouls.includes('breakout') ? 'Breakout' : 'Under the dial-in'}</span>` : `<span class="wsub">${d.T(df)} over the dial-in</span>`}`,
        cls: 'dial stripe',
        lane: d.lane,
        fw: 23,
        fh: 9
      };
    },
    drround(d) {
      const { f, o } = d,
        r = f.round;
      const dots =
        o.dots !== false && r.of > 1 && r.of <= 10
          ? `<div class="rnd-dots">${Array.from({ length: r.of }, (_, i) => `<i class="${i + 1 < r.no ? 'd' : i + 1 === r.no ? 'o' : ''}"></i>`).join('')}</div>`
          : '';
      const head =
        d.title !== 'Round' ? d.title : [f.event.name, r.step === 'ladder' ? 'eliminations' : ''].filter(Boolean).join(' \u00b7 ');
      const title = f.event.done && !f.runId ? 'Event over' : r.title || r.stepName || DASH;
      return {
        html: `${d.showTitle ? `<div class="wh">${esc(head)}</div>` : ''}<div class="rnd-t">${esc(title)}</div><div class="rnd-f"><span class="wsub">${esc(r.sub)}</span>${dots}</div>`,
        cls: 'rnd',
        fw: Math.max(17, title.length * 1.02 + 2),
        fh: d.showTitle ? 5.9 : 4.6
      };
    },
    drnext(d) {
      const { f, o } = d,
        n = Math.max(1, Math.min(4, Number(o.rows) || 2)),
        list = f.next.slice(0, n);
      const TAG = ['Next pair', 'On deck', 'In the hole', 'After that'];
      const nm = (s: string) => esc(o.names === 'short' ? shortName(s) : s);
      const side = (p: SF.DragFramePair, l: Drag.Lane) =>
        `<span class="np-p" data-lane="${l}">${p[l] ? chip(d, l) + `<span class="np-n">${nm(p[l])}</span>` : '<span class="badge ghost">Bye run</span>'}</span>`;
      if (!list.length)
        return {
          html: `<div class="np-r first"><small>${f.event.done ? 'Event over' : 'Next pair'}</small><span class="np-none">${f.event.done ? 'No more pairs' : 'This is the last pair for now'}</span></div>`,
          cls: 'np',
          fw: 24,
          fh: 1.5 + 2 * n
        };
      return {
        html: list
          .map(
            (p, i) =>
              `<div class="np-r${i ? '' : ' first'}"><small>${TAG[i]}</small>${side(p, 'L')}${side(p, 'R')}<em>${esc(p.label)}</em></div>`
          )
          .join(''),
        cls: 'np',
        fw: 25,
        fh: 1.1 + 2.2 * n
      };
    },
    drladder(d) {
      const { f, o } = d,
        Lr = f.ladder;
      if (!Lr)
        return {
          html: `${d.head()}<div class="lnone"><b>No ladder yet</b><span class="wsub">${f.qual ? 'It is made from the qualifying order.' : 'This race has no eliminations.'}</span></div>`,
          cls: 'ldr',
          fw: 26,
          fh: 9
        };
      const seatEt = (s: SF.DragSeatVm) =>
        o.ets === false
          ? ''
          : `<span class="et${ok(s.et) && f.marks.lowEt && ok(f.marks.lowEt.us) && s.et <= f.marks.lowEt.us ? ' low' : ''}">${ok(s.et) ? d.T(s.et) : ''}</span>`;
      const seat = (s: SF.DragSeatVm, p: SF.DragLadderPair, c: string) => {
        const cls = [
          c,
          s.win ? 'w' : '',
          s.out && o.dim !== false ? 'out' : '',
          s.out && o.strike === false ? 'nostrike' : '',
          !s.id ? (p.bye ? 'bye' : 'tbd') : ''
        ]
          .filter(Boolean)
          .join(' ');
        return `<div class="${cls}"><span class="lt${s.lane ? '' : ' e'}"${s.lane ? ` data-lane="${s.lane}"` : ''}>${s.lane ? esc(f.labels[s.lane]) : ''}</span><span class="sd">${o.seeds !== false && s.seed !== null ? s.seed : ''}</span><span class="nm">${esc(s.id ? s.name : p.bye ? 'Bye' : s.tbd)}${s.choice && o.choice !== false && s.id && !p.bye ? '<i class="lc">LC</i>' : ''}</span>${seatEt(s)}<i class="wlx${s.win ? ' on' : ''}"></i></div>`;
      };
      const foot = (p: SF.DragLadderPair) => {
        if (p.now) return '<div class="lf"><span class="nowtag">On the strip</span></div>';
        if (o.mov === false) return '';
        const tag =
          p.reason === 'holeshot'
            ? '<span class="hs">Holeshot</span>'
            : p.reason && !['faster', 'bye'].includes(p.reason)
              ? `<span class="rl">${esc(F.why(p.reason))}</span>`
              : '';
        return p.done && !p.bye
          ? `<div class="lf">${ok(p.movUs) ? `MOV <b>${d.T(p.movUs)}</b>` : ''}${tag}</div>`
          : p.bye
            ? '<div class="lf">single run</div>'
            : '<div class="lf">&nbsp;</div>';
      };
      const nextId = f.next[0] && !f.next[0].bye ? f.next[0].id : '';
      const pcls = (p: SF.DragLadderPair) =>
        p.done ? 'done' : p.now ? 'now' : p.id === nextId ? 'next' : p.a.id && p.b.id ? 'wait' : 'tbd';
      const cur = Lr.rounds[Math.min(Lr.current, Lr.rounds.length) - 1];
      const right =
        f.round.no && f.round.step !== 'qualifying' && f.state !== 'done'
          ? `${esc(f.round.title)}${f.round.sub ? ' \u00b7 ' + esc(f.round.sub) : ''}`
          : '';
      if (o.rounds === 'now') {
        const n = cur.pairs.length;
        return {
          html: `<div class="wh">${d.showTitle ? esc(cur.name) + ' \u00b7 ladder of ' + Lr.size : ''}<span class="r">${cur.pairs.filter(p => p.done).length} of ${n} run</span></div>${cur.pairs.map(p => `<div class="cm ${pcls(p)}">${seat(p.a, p, 'cr')}${seat(p.b, p, 'cr')}</div>`).join('')}${Lr.champion ? `<span class="cnext">${esc(Lr.champion)} wins the event</span>` : ''}`,
          cls: 'ldc',
          fw: 22,
          fh: 2.6 + n * 4.15 + (Lr.champion ? 1.3 : 0)
        };
      }
      // a ladder of 32: the top half and the bottom half take turns, each long enough to read
      const halves = Lr.size >= 32 && o.fit !== 'all';
      const half = halves ? Math.floor(d.now / 1e6 / Math.max(5, Number(o.pageSec) || 12)) % 2 : 0;
      const cols = Lr.rounds
        .map((r, ri) => {
          let ps = r.pairs;
          if (halves && ps.length > 1) ps = ps.slice((ps.length / 2) * half, (ps.length / 2) * (half + 1));
          const groups: string[] = [];
          for (let i = 0; i < ps.length; i += 2) {
            const g = ps.slice(i, i + 2);
            groups.push(
              `<div class="lg${g.length > 1 ? ' two' : ''}">${g.map(p => `<div class="lm ${pcls(p)}">${seat(p.a, p, 'lr')}${seat(p.b, p, 'lr')}${foot(p)}</div>`).join('')}</div>`
            );
          }
          const done = r.pairs.filter(p => p.done).length;
          return `<div class="lcol${ri + 1 === Lr.current && !Lr.champion ? ' cur' : ''}"><div class="lch"><b>${esc(r.name)}</b><small>${r.pairs.length} ${r.pairs.length === 1 ? 'pair' : 'pairs'}${done === r.pairs.length ? ' \u00b7 done' : done ? ` \u00b7 ${done} done` : ''}</small></div><div class="lcb">${groups.join('')}</div></div>`;
        })
        .join('');
      const champ = `<div class="lcol champ"><div class="lch"><b>Winner</b></div><div class="lcb"><div class="lchamp">${ICON(I_CUP, 'cup')}${Lr.champion ? `<b class="wn">${esc(Lr.champion)}</b>` : 'Winner of the final'}</div></div></div>`;
      const n1 = Lr.rounds[0].pairs.length / (halves ? 2 : 1);
      const pg = halves
        ? `<span class="pg"><i class="${half ? '' : 'on'}"></i><i class="${half ? 'on' : ''}"></i></span>${half ? 'Bottom' : 'Top'} half \u00b7 `
        : '';
      return {
        html: `<div class="wh">${d.showTitle ? `${esc(d.title)} \u00b7 ladder of ${Lr.size}` : ''}<span class="r">${pg}${right}</span></div><div class="lcols">${cols}${champ}</div>`,
        cls: 'ldr',
        fw: Lr.rounds.length * 15 + 9,
        fh: 4.2 + Math.max(2, n1) * (o.mov === false ? 3.9 : 4.9)
      };
    },
    drbump(d) {
      const { f, o } = d,
        q = f.qual;
      if (!q || !q.showBump || !q.bump)
        return {
          html: `${d.head()}<div class="row"><span class="bmp-v fig none">${DASH}</span></div><div class="bmp-out">${q ? `All ${q.rows.length} racers are in the field of ${q.field}` : 'No qualifying in this race'}</div>`,
          cls: 'bmp',
          fw: 21,
          fh: 5.6
        };
      const b = q.bump,
        n1 = q.rows[0];
      const left = Math.max(0, q.sessions - q.session);
      return {
        html: `<div class="wh">${d.showTitle ? esc(d.title) + ` \u00b7 place ${b.pos} of ${q.field}` : ''}</div><div class="row bmp-m"><span class="bmp-v fig">${ok(b.et) ? d.T(b.et) : DASH}</span><span class="bmp-w"><span class="wn">${esc(b.name)}</span><span class="wsub">${esc(b.car)}</span></span></div>${q.need && o.need !== false ? `<div class="bmp-need">${chip(d, q.need.lane)}<span>${esc(q.need.name)} needs <b class="fig">${d.T(q.need.us)}</b> or quicker</span></div>` : `<div class="bmp-out">No. 1 <span class="fig">${d.T(n1 && n1.et)}</span> ${esc(n1 ? n1.name : '')}${left ? ` \u00b7 ${left} ${left === 1 ? 'session' : 'sessions'} left` : ''}</div>`}`,
        cls: 'bmp',
        fw: 21,
        fh: 6
      };
    },
    drqual(d) {
      const { f, o } = d,
        q = f.qual,
        n = Math.max(3, Math.min(32, Number(o.rows) || 8));
      if (!q)
        return {
          html: `${d.head()}<div class="lnone"><b>No qualifying</b><span class="wsub">This race has no qualifying sessions.</span></div>`,
          cls: 'qlw',
          fw: 24,
          fh: 8
        };
      // (the racers on the strip stay in view when they stand lower than the places shown)
      const on = new Set(f.laneIds.map(l => f.lane[l] && f.lane[l]!.entryId));
      const last = (v: number | null) => (ok(v) ? v : Infinity);
      const by: Record<string, (a: SF.DragQualRow, b: SF.DragQualRow) => number> = {
        rt: (a, b) => last(a.rt) - last(b.rt) || a.pos - b.pos,
        mph: (a, b) => (b.mmps || 0) - (a.mmps || 0) || a.pos - b.pos,
        name: (a, b) => a.name.localeCompare(b.name)
      };
      const all = by[o.order] ? [...q.rows].sort(by[o.order]) : q.rows,
        keep = new Set(all.slice(0, n));
      if (f.round.step === 'qualifying')
        for (const r of all.slice(n)) {
          if (!on.has(r.id)) continue;
          const out = [...keep].reverse().find(k => !on.has(k.id)); // (the last place that is not on the strip itself)
          if (out) {
            keep.delete(out);
            keep.add(r);
          }
        }
      const rows = all.filter(r => keep.has(r));
      const row = (r: SF.DragQualRow) => {
        const l = f.laneIds.find(k => f.lane[k] && f.lane[k]!.entryId === r.id);
        return `<tr class="${[r.bump && !by[o.order] ? 'bump' : '', r.inField ? '' : 'outf', on.has(r.id) && f.round.step === 'qualifying' ? 'now' : ''].join(' ')}"${l && f.round.step === 'qualifying' ? ` data-lane="${l}"` : ''}><td>${r.pos}</td><td class="qn">${esc(r.name)}</td>${o.rt ? `<td>${ok(r.rt) ? d.R(r.rt) : DASH}</td>` : ''}<td class="${r.pos === 1 && ok(r.et) ? 'pb' : ''}">${ok(r.et) ? d.T(r.et) : DASH}</td>${o.speed !== false ? `<td>${speedOf(d, r.mmps)}</td>` : ''}</tr>`;
      };
      return {
        html: `<div class="wh">${d.showTitle ? esc(d.title) : ''}<span class="r">Session ${Math.max(1, Math.min(q.session || 1, q.sessions))} of ${q.sessions}</span></div><table class="rh qlt"><thead><tr><th></th><th class="qn">Racer</th>${o.rt ? '<th>RT</th>' : ''}<th>ET</th>${o.speed !== false ? `<th>${headOf(d)}</th>` : ''}</tr></thead><tbody>${rows.map(row).join('')}</tbody></table>`,
        cls: 'qlw',
        fw: 24,
        fh: 4 + rows.length * 1.5
      };
    },
    drhist(d) {
      const { x, o } = d;
      if (!x) return { html: '', empty: true };
      const n = Math.max(1, Math.min(12, Number(o.rows) || 5)),
        rows = x.hist.slice(-n);
      const cell = (v: string, c = '') => `<td${c ? ` class="${c}"` : ''}>${v}</td>`;
      return {
        html: `${d.head(o.racer !== false ? esc(x.name) : '', true)}<table class="rh"><thead><tr><th></th><th>RT</th>${o.s60 !== false ? '<th>60\u2032</th>' : ''}<th>ET</th>${o.speed !== false ? `<th>${headOf(d)}</th>` : ''}</tr></thead><tbody>${rows.map(r => `<tr${r.now ? ' class="now"' : ''}>${cell(esc(r.label))}${cell(ok(r.rt) ? d.R(r.rt) : DASH, ok(r.rt) && r.rt < 0 ? 'neg' : '')}${o.s60 !== false ? cell(ok(r.splits.s60) ? d.T(r.splits.s60) : DASH) : ''}${cell(ok(r.et) ? d.T(r.et) : esc(r.foul || DASH), r.best ? 'pb' : '')}${o.speed !== false ? cell(speedOf(d, r.mmps)) : ''}</tr>`).join('') || `<tr><td colspan="5">No passes yet</td></tr>`}</tbody></table>`,
        cls: 'hist stripe',
        lane: d.lane,
        fw: 18,
        fh: (d.showTitle || o.racer !== false ? 1.8 : 0.6) + 1.6 + n * 1.35
      };
    },
    // the passes of both racers as a line each: lower is quicker, but for the speed
    drchart(d) {
      const { f, o } = d,
        k = String(o.metric || 'et'),
        n = Math.max(3, Math.min(24, Number(o.rows) || 8));
      const val = (r: SF.DragHistRow) =>
        k === 'rt'
          ? r.rt
          : k === 's60'
            ? (r.splits.s60 ?? null)
            : k === 'mph'
              ? F.realSpeed(r.mmps, F.unitOf(f))
              : k === 'package'
                ? ok(r.rt) && ok(r.et)
                  ? r.rt + r.et
                  : null
                : r.et;
      const show = (v: number) => (k === 'mph' ? v.toFixed(2) : k === 'rt' ? d.R(v) : d.T(v));
      const label =
        { et: etName(f), rt: 'Reaction time', s60: '60 ft time', mph: `Speed (${F.unitName(F.unitOf(f))})`, package: 'Package (RT + ET)' }[
          k
        ] || '';
      const lines = f.laneIds.map(l => ({ l, pts: (f.lane[l] ? f.lane[l]!.hist : []).slice(-n).map(r => ({ at: r.label, v: val(r) })) }));
      const all = lines.flatMap(x => x.pts.map(p => p.v)).filter(ok);
      const head = `<div class="wh">${d.showTitle ? esc(d.title) : ''}<span class="r">${label}</span></div>`;
      if (!all.length)
        return { html: `${head}<div class="lnone"><span class="wsub">No passes yet</span></div>`, cls: 'pch', fw: 30, fh: 13 };
      const lo = Math.min(...all),
        hi = Math.max(...all),
        pad = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.12,
        most = Math.max(2, ...lines.map(x => x.pts.length));
      const X = (i: number, len: number) => 52 + ((i + (most - len)) / (most - 1)) * 228,
        Y = (v: number) => 12 + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * 76;
      const grid = [hi, (hi + lo) / 2, lo]
        .map(
          v =>
            `<line x1="52" x2="288" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="pch-g"/><text x="47" y="${(Y(v) + 2.6).toFixed(1)}" text-anchor="end" class="pch-t">${show(k === 'mph' ? v : Math.round(v))}</text>`
        )
        .join('');
      const draw = lines
        .map(({ l, pts }) => {
          const at = pts.map((p, i) => (ok(p.v) ? `${X(i, pts.length).toFixed(1)},${Y(p.v).toFixed(1)}` : '')).filter(Boolean);
          return `<polyline points="${at.join(' ')}" fill="none" stroke="${esc(d.color[l])}" stroke-width="1.8"/>${at.map(p => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="2.6" fill="${esc(d.color[l])}"/>`).join('')}`;
        })
        .join('');
      const long = [...lines].sort((a, b) => b.pts.length - a.pts.length)[0].pts;
      const ticks = long
        .map((p, i) => `<text x="${X(i, long.length).toFixed(1)}" y="99" text-anchor="middle" class="pch-t">${esc(p.at)}</text>`)
        .join('');
      return {
        html: `${head}<div class="tree"><svg viewBox="0 0 294 102" role="img" aria-label="${label} per pass">${grid}${draw}${ticks}</svg></div><div class="row">${f.laneIds.map(l => (f.lane[l] ? `${chip(d, l)}<span class="wsub">${esc(f.lane[l]!.name)}</span>` : '')).join('')}</div>`,
        cls: 'pch',
        fw: 30,
        fh: 13
      };
    },
    drfeed(d) {
      const { f, o } = d,
        n = Math.max(1, Math.min(12, Number(o.rows) || 3));
      const rows = f.feed.slice(0, n);
      const et = (a: number | null) => (ok(a) ? d.T(a) : DASH);
      return {
        html: `<div class="wh">${d.showTitle ? esc(d.title) : ''}<span class="r">${esc(f.event.name)}</span></div>${
          rows
            .map((r, i) => {
              const single = !r.lose,
                nobody = !!r.noWinner && !single,
                qual = /^Q/.test(r.tag) && !r.rerun; // (a qualifying pair has no winner: two racers each on their own time)
              const right = qual
                ? ''
                : r.rerun
                  ? '<span class="badge warn">Rerun</span>'
                  : nobody
                    ? '<span class="badge bad">No winner</span>'
                    : r.reason === 'faster' || !r.reason
                      ? ok(r.movUs)
                        ? `<span class="wsub fig">MOV ${d.T(r.movUs)}</span>`
                        : ''
                      : `<span class="badge ${r.reason === 'holeshot' ? 'best' : r.reason === 'bye' ? 'ghost' : 'bad'}">${esc(F.why(r.reason))}</span>`;
              return `<div class="fd-r${i ? '' : ' new'}"><small>${esc(r.tag)}</small><span><b>${esc(r.win)}</b>${single ? '' : qual ? ` \u00b7 <b>${esc(r.lose)}</b>` : r.rerun || nobody ? ` and ${esc(r.lose)}` : ` beat ${esc(r.lose)}`}</span><span class="fig">${et(r.winEt)}${single ? '' : ` <i>${qual ? '\u00b7' : 'vs'}</i> ${et(r.loseEt)}`}</span><span class="fd-t">${right}</span></div>`;
            })
            .join('') || '<div class="fd-r"><span></span><span class="wsub">No runs yet</span></div>'
        }`,
        cls: 'feed',
        fw: 34,
        fh: 1.9 + n * 1.85
      };
    },
    drfoul(d) {
      const c = d.f.call;
      if (!c && d.o.empty !== 'clear') return { html: '', empty: true };
      const x = c || { kind: 'ok', title: 'All clear', text: F.STATE[d.f.state], color: '#2bb673' };
      const ic =
        x.kind === 'rerun'
          ? I_AGAIN
          : x.kind === 'ok'
            ? I_OK
            : x.kind === 'redLight' || x.kind === 'breakout' || x.kind === 'rain'
              ? I_WARN
              : I_X;
      return {
        html: `<span class="rcb-b">${ICON(ic)}</span><span class="rcb-m"><b>${esc(x.title)}</b><small>${esc(x.text)}</small></span>`,
        cls: 'rcb',
        vars: `--bc:${x.color}`
      };
    },
    drlow(d) {
      const { f, o } = d,
        k = (o.show || 'lowRound') as keyof SF.DragFrame['marks'],
        m = f.marks[k],
        unit = F.unitName(F.unitOf(f));
      const label = m
        ? m.record && k !== 'record'
          ? 'New strip record'
          : m.label
        : (
            {
              lowRound: 'Low ET of the round',
              lowEt: 'Low ET of the event',
              topSpeed: 'Top speed',
              bestRt: 'Best reaction',
              record: 'Strip record'
            } as Record<string, string>
          )[k];
      const gold = k === 'record' || !!(m && m.record);
      const val = !m ? DASH : k === 'topSpeed' ? speedOf(d, m.mmps) : k === 'bestRt' ? d.R(m.us) : d.T(m.us);
      const sub = !m
        ? 'No pass yet'
        : k === 'topSpeed'
          ? `${unit} \u00b7 scale ${speedOf(d, m.mmps, 'scale')} ${unit}`
          : [m.car, m.where].filter(Boolean).join(' \u00b7 ');
      const own = d.title !== 'Low ET' ? d.title : label;
      return {
        html: `<span class="flb-b">${ICON(gold ? I_CUP : I_CLOCK)}</span><span class="flb-m"><small>${esc(own)}</small><b class="fig">${val}</b></span><span class="flb-w"><span class="wn">${esc(m ? m.name : '')}</span><span class="wsub">${esc(sub)}</span></span>`,
        cls: 'flb',
        vars: `--bc:${gold ? '#f2b33d' : '#a44bf5'}`,
        fw: 13.5 + Math.max(7, (m ? m.name.length : 0) * 0.92),
        fh: 3.7
      };
    },
    drtyre(d) {
      const { x } = d;
      if (!x) return { html: '', empty: true };
      const sim = '<span class="sim">Simulated</span>';
      const t = x.tyre;
      if (!t)
        return {
          html: `${d.head(sim, true)}<div class="row"><span class="wsub">No tyre set chosen for this car</span></div>`,
          cls: 'tyw stripe',
          lane: d.lane,
          fh: 4.4
        };
      const arc = 188.5,
        c = t.life > 50 ? '#2bd94a' : t.life > 25 ? '#f2b705' : '#e5484d';
      const g = `<svg class="ty-g" viewBox="0 0 100 92"><circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="10" stroke-dasharray="${arc} 999" transform="rotate(135 50 50)" stroke-linecap="round"/><circle cx="50" cy="50" r="40" fill="none" stroke="${c}" stroke-width="10" stroke-dasharray="${((arc * t.life) / 100).toFixed(1)} 999" transform="rotate(135 50 50)" stroke-linecap="round"/><text x="50" y="57" text-anchor="middle" class="ty-p">${t.life}%</text></svg>`;
      const badge =
        t.life <= 25 ? '<span class="badge bad">Nearly worn</span>' : t.life <= 50 ? '<span class="badge warn">Past half</span>' : '';
      return {
        html: `${d.head(sim, true)}<div class="row ty-r">${g}<span><span class="wn">${esc(t.name + (t.compound ? ' \u00b7 ' + t.compound : ''))}</span><span class="wsub">${t.passes} ${t.passes === 1 ? 'pass' : 'passes'}${t.left !== null ? ` \u00b7 \u2248 ${t.left} left` : ''}</span>${badge}</span></div>`,
        cls: 'tyw stripe',
        lane: d.lane,
        fw: 18,
        fh: 7.4
      };
    },
    drwx(d) {
      const c = d.f.conditions;
      const cell = (k: string, v: string) => `<div class="cell${v === DASH ? ' empty' : ''}"><small>${k}</small><b>${esc(v)}</b></div>`;
      const deg = (v: number | null) => (ok(v) ? `${v} \u00b0C` : DASH);
      const none = !ok(c.trackC) && !ok(c.airC) && !ok(c.humidity) && !c.prep;
      return {
        html: `<div class="wh">${d.showTitle ? esc(d.title) : ''}<span class="r">${c.at ? 'Entered ' + esc(c.at) : ''}</span></div><div class="cells" style="--n:3">${cell('Track', deg(c.trackC))}${cell('Air', deg(c.airC))}${cell('Humidity', ok(c.humidity) ? c.humidity + ' %' : DASH)}</div><span class="wsub">${none ? 'Not entered yet' : c.prep ? 'Track prep: ' + esc(c.prep) + ' \u00b7 entered by hand' : 'Entered by hand'}</span>`,
        cls: 'wx'
      };
    },
    drslip(d) {
      const { f, o } = d,
        hide = o.hold === 'blank' && !f.verdict;
      const rows: [string, (x: SF.DragFrameLane) => string, string?][] = [];
      if (f.rules.handicap !== 'none') rows.push([f.rules.handicap === 'index' ? 'Index' : 'Dial-in', x => d.T(x.dialUs)]);
      rows.push(['Reaction', x => d.R(x.rt), 'start']);
      for (const r of F.splitRoles(f)) rows.push([r.label, x => d.T(x.splits[r.role]), r.role]);
      rows.push([etName(f), x => d.T(x.et), 'finish'], [headOf(d), x => speedOf(d, x.mmps)]);
      if (o.scale !== false) rows.push([headOf(d, 'scale'), x => speedOf(d, x.mmps, 'scale')]);
      if (o.package !== false) rows.push(['Package', x => d.T(x.package)]);
      const v = f.verdict;
      const val = (t: string) => (hide || t === '\u2013' ? DASH : t);
      const body = rows
        .map(([k, g, role]) => {
          const ld = role && !hide ? F.leadAt(f, role as Drag.Role) : null;
          return `<tr class="${k === etName(f) ? 'sl-et' : ''}"><td>${k}</td>${f.laneIds.map(l => `<td class="${ld && ld.lane === l ? 'ld' : ''}" data-lane="${l}">${f.lane[l] && f.lane[l]!.entryId ? val(g(f.lane[l]!)) : ''}</td>`).join('')}</tr>`;
        })
        .join('');
      const foot = v
        ? v.winner
          ? `${esc(f.lane[v.winner]!.name)} wins${ok(v.movUs) ? ` by ${d.T(v.movUs)} s` : ''}${v.reason && v.reason !== 'faster' ? ` \u00b7 ${esc(F.why(v.reason))}` : ''}`
          : v.rerun
            ? 'Not counted \u00b7 run again'
            : 'No winner'
        : live(f)
          ? 'Running'
          : esc(F.STATE[f.state]);
      return {
        html: `<div class="wh">${d.showTitle ? esc(d.title) : ''}<span class="r">${esc(f.round.label)}</span></div><table class="slw"><thead><tr><th></th>${f.laneIds.map(l => `<th data-lane="${l}">${chip(d, l)}<span>${esc(f.lane[l] ? shortName(f.lane[l]!.name) : '')}</span></th>`).join('')}</tr></thead><tbody>${body}</tbody></table><div class="slf">${foot}</div>`,
        cls: 'slpw',
        fw: 21,
        fh: 5.6 + rows.length * 1.42
      };
    }
  };

  const STATE_COLOR: Record<string, string> = {
    prestage: '#ffe28a',
    staged: '#f2b705',
    tree: '#ffb000',
    running: '#3ecf8e',
    red: '#e5484d',
    review: '#4c9aff',
    aborted: '#e5484d'
  };
  // the content of a widget: { html, color, bg } as Timing.content gives it (S.drag is the frame, S.nowUs its clock)
  function content(w: any, S: any): { html: string } {
    // any: a widget of a layout (its options are read by key); any: the widgets' shared state (DragFrame.shared)
    const kind = BY[w.type],
      f: SF.DragFrame | null = S && S.drag ? S.drag : null;
    if (!kind || !f) return { html: '' };
    const o: Record<string, any> = {}; // any: as Draw.o
    kind.options.forEach(x => (o[x.key!] = w.opt && w.opt[x.key!] !== undefined ? w.opt[x.key!] : x.default));
    const lane: Drag.Lane = Number(w.lane) === 1 ? 'R' : 'L';
    const T = root.WidgetThemes || (node ? require!('./widgetthemes.js') : null);
    const theme = THEME[String((T && T.of(w, S.layout)) || '')] || '';
    const lc = (i: number, dflt: string) => {
      const c = S.layout && S.layout.laneColors && S.layout.laneColors[i];
      return c && /^#[0-9a-f]{6}$/i.test(c.bg || '') ? c.bg : dflt;
    };
    const color: Record<Drag.Lane, string> = { L: lc(0, LANE.L), R: lc(1, LANE.R) };
    const title = (w.title && String(w.title).trim()) || kind.title,
      showTitle = w.showTitle !== false;
    const between = f.state === 'between' || f.state === 'idle';
    if (between && o.between === 'hide') return { html: '' };
    const d: Draw = {
      f,
      now: S.nowUs ?? f.at,
      o,
      lane,
      x: f.lane[lane] || null,
      title,
      showTitle,
      theme,
      color,
      T: us => F.minus(U.fmt(us ?? null, f.decimals)),
      R: us => F.minus(U.fmtRt(us ?? null, f.rtDecimals)),
      head: (right = '', withChip = false) =>
        showTitle || right
          ? `<div class="wh">${withChip ? chip({ f }, lane) : ''}${showTitle ? esc(title) : ''}${right ? `<span class="r">${right}</span>` : ''}</div>`
          : ''
    };
    const r = DRAW[w.type](d);
    if (r.empty) return { html: '' };
    const st = o.stateColour && STATE_COLOR[f.state] ? `;box-shadow:inset 0 0 0 .22em ${STATE_COLOR[f.state]}` : '';
    const cls = [
      'drw',
      theme ? 'dw-wt-' + theme : '',
      ...(r.cls || '')
        .split(' ')
        .filter(Boolean)
        .map(c => 'dw-' + c),
      (between && o.between === 'dim') || f.state === 'review' ? 'dw-dim' : ''
    ]
      .filter(Boolean)
      .join(' ');
    return {
      html: `<div class="${cls}"${r.lane ? ` data-lane="${r.lane}"` : ''} style="--L:${esc(color.L)};--R:${esc(color.R)};--fw:${r.fw || kind.fw};--fh:${r.fh || kind.fh}${r.vars ? ';' + r.vars : ''}${st}">${px(r.html)}</div>`
    };
  }

  const api = { KINDS, TYPES, content, treeSvg, seg7: (s: string, c: string) => px(seg7(s, c)), LAMP, LANE, STATE_COLOR, THEME, esc, px };
  root.DragWidgets = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragWidgets: typeof DragWidgetsLib;
