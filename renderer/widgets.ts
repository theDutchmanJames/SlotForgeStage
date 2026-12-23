// The widget register and the layout geometry (moving, resizing, snapping).
// The layout editor and the live timing page both read their widget list from REGISTRY.
const WidgetsLib = (function (root: any) {
  // any: the page's window (or Node's globalThis), read for the sibling modules by name
  const U = 1000; // a layout is always 1000 units wide; its height follows the proportions
  const GRID = 5; // grid size in units
  const LANES = 2; // the lanes of a strip: left and right
  const MAG = 3; // how close (in units) another widget's edge pulls a moving widget (it was 8 before 1.46.1, wider than one grid step)
  const MIN = 5; // smallest widget size (one grid step: 0.5% of the width; it was 40 before 1.34.1)

  const PM = typeof module !== 'undefined' ? require!('./picmemo.js') : root.PicMemo; // the text of a picture is built once (1.60.2)
  const link = (src: string) => (PM && typeof PM.link === 'function' ? PM.link(src) : src); // a big picture as a short link, once the app has switched that on (1.60.6, picmemo.js): the page is not given the picture itself
  const SITE_AV = PM.site(),
    SITE_IMG = PM.site();
  const Drg: typeof DragWidgetsLib = typeof module !== 'undefined' ? require!('./dragwidgets.js') : root.DragWidgets; // (SlotForge Stage) the Drag widgets
  const T = (type: string, label: string, group: string, o: any) => ({
    // any: a kind's own fields (its option list is a loose literal)
    type,
    label,
    group,
    perLane: false,
    w: 150,
    h: 60,
    textSize: 30,
    options: [],
    ...o,
    sample: runtimeSample(type)
  });

  const esc = (x?: string | number | null) =>
    String(x ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  // A colour that is put into a style: only plain colour text (#fa0, rgb(1,2,3), var(--accent), a name) gets through, so a damaged or imported file can never add anything else to the page.
  const cssVal = (v?: string) => {
    const t = String(v ?? '').trim();
    return /^[#\w\s.,%()-]{1,60}$/.test(t) && !/url|expression|import|@/i.test(t) ? t : '';
  };
  const frameModule = () => (typeof module !== 'undefined' ? require!('./frame.js') : root.Frame);

  // the words of a drag race (dragframe.ts)
  const DfV: typeof DragFrameLib = typeof module !== 'undefined' ? require!('./dragframe.js') : root.DragFrame;
  const DRAG_LANE_VARS = DfV.LANE_VARS,
    DRAG_RACE_VARS = DfV.RACE_VARS;
  const TEXT_LANE_DEFAULT = '{name}  {et}',
    TEXT_RACE_DEFAULT = '{round}  {pair}';
  const fillText = (text: string, vars: Record<string, unknown>) =>
    esc(String(text ?? '')).replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k] ?? '') : m));
  const textOpts = (vars: string[][], dflt: string) => [
    { key: 'text', label: 'Text, with {variables}', type: 'text', default: dflt },
    { key: 'vars', label: 'Variables: ' + vars.map((v: string[]) => '{' + v[0] + '} ' + v[1]).join(', '), type: 'note' }
  ];

  const r2 = (n: number) => Math.round(n * 100) / 100;
  // Custom image widgets: a fixed picture, or the first rule that matches picks another one. A rule compares a {variable} with a value.
  const IMG_OPS = [
    ['=', 'is'],
    ['!=', 'is not'],
    ['<', 'is less than'],
    ['>', 'is more than'],
    ['<=', 'is at most'],
    ['>=', 'is at least']
  ];
  // a number in the text of a variable: "30", "30 °C", "10 km/h", "84 m", "+2 s", "50%", "1:05.123" (a time is worth its seconds); anything else is not a number
  const numOf = (x: string) => {
    const t = String(x ?? '').trim();
    let m = /^([-+]?)(\d+):(\d{1,2}(?:[.,]\d+)?)$/.exec(t);
    if (m) return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + parseFloat(m[3].replace(',', '.')));
    m = /^[-+]?\d+(?:[.,]\d+)?(?=\s*(?:%|°\s?[A-Za-z]?|[A-Za-z]{1,6}(?:\/[A-Za-z]{1,4})?)?$)/.exec(t);
    return m ? parseFloat(m[0].replace(',', '.')) : NaN;
  };
  const pureNum = (t: string) => /^[-+]?\d+(?:[.,]\d+)?$/.test(t);
  const unesc = (t: string) =>
    t
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&'); // (the values of the variables are made safe for the page: a name with an & is compared as typed)
  // (2.4.0) a rule of a simple picture: its condition, and every condition of its "and" list
  function ruleHolds(r: any, vars: Record<string, unknown>) {
    // any: a rule as saved (an imported layout's too): its and list is checked as it is read
    return (
      oneHolds(r, vars) &&
      (Array.isArray(r && r.and) ? r.and : []).every((c: Pick<SF.WidgetImageRule, 'var' | 'op' | 'value'>) => oneHolds(c, vars))
    );
  }
  function oneHolds(r: Partial<Pick<SF.WidgetImageRule, 'var' | 'op' | 'value'>> | null | undefined, vars: Record<string, unknown>) {
    if (!r || !r.var || !Object.prototype.hasOwnProperty.call(vars, r.var)) return false;
    const a = unesc(String(vars[r.var] ?? '').trim()),
      b = String(r.value ?? '').trim(),
      na = numOf(a),
      nb = numOf(b),
      num = Number.isFinite(na) && Number.isFinite(nb);
    const eq = num && (pureNum(a) || pureNum(b)) ? na === nb : a.toLowerCase() === b.toLowerCase(); // ("2 Fast" is not "2 Furious": two texts with a number in them are compared as texts)
    switch (r.op) {
      case '!=':
        return !eq;
      case '<':
        return num && na < nb;
      case '>':
        return num && na > nb;
      case '<=':
        return num && na <= nb;
      case '>=':
        return num && na >= nb;
      default:
        return eq;
    }
  }
  const pickImage = (opt: SF.WidgetOptions | null | undefined, vars: Record<string, unknown>) => {
    const hit = ((opt && opt.rules) || []).find((r: SF.WidgetImageRule) => r.image && ruleHolds(r, vars));
    return hit ? hit.image : (opt && opt.image) || '';
  };
  const imageHtml = (src: string | undefined, fit?: string) =>
    src
      ? PM.once(
          SITE_IMG,
          [src, fit === 'cover'],
          () =>
            `<img class="flagimg" src="${esc(link(src))}" alt=""${fit === 'cover' ? ' style="width:100%;height:100%;object-fit:cover"' : ''}>`
        )
      : '';

  const SET_OPTION = (kind: string) => ({
    key: 'imageSet',
    label: 'Picture set (made under Customization > Picture sets)',
    type: 'imageset',
    kind,
    default: ''
  });
  // (2026-12) Driver Name: the name, or a three-letter code as on a timing tower (the callsign, else the first three letters of the name)
  const NAME_OPTIONS = [{ key: 'code', label: 'Show as a three-letter code (SVE)', type: 'checkbox', default: false }];
  // the three-letter code of a driver: the callsign, else the first three letters of the name (no spaces), in capitals
  const codeOf = (c: { callsign?: string | null; driverName?: string | null } | null | undefined) =>
    String((c && c.callsign) || String((c && c.driverName) || '').replace(/[^\p{L}\p{N}]/gu, ''))
      .slice(0, 3)
      .toUpperCase();

  // Picture framing: zoom (1 to 4) and where the picture sits. x and y run from -1 to 1 (0 = centred); the picture can
  // never be moved so far that the frame shows an empty edge.
  const frameOf = (f: SF.PictureFrame | null | undefined) => ({
    zoom: Math.max(1, Math.min(4, Number(f && f.zoom) || 1)),
    x: Math.max(-1, Math.min(1, Number(f && f.x) || 0)),
    y: Math.max(-1, Math.min(1, Number(f && f.y) || 0))
  });
  const frameTransform = (f: SF.PictureFrame | null | undefined) => {
    const g = frameOf(f),
      k = ((g.zoom - 1) / 2) * 100,
      r = (v: number) => Math.round(v * 100) / 100;
    return `translate(${r(g.x * k)}%, ${r(g.y * k)}%) scale(${r(g.zoom)})`;
  };
  // dx, dy: how far the pointer moved, as a fraction of the frame's width / height
  const panFrame = (f: SF.PictureFrame | null | undefined, dx: number, dy: number) => {
    const g = frameOf(f),
      k = (g.zoom - 1) / 2;
    return k <= 0 ? g : frameOf({ zoom: g.zoom, x: g.x + dx / k, y: g.y + dy / k });
  };
  const zoomFrame = (f: SF.PictureFrame | null | undefined, zoom: number) => frameOf({ ...frameOf(f), zoom });
  // A picture set chosen in a widget stands in for the pictures that were uploaded in the widget itself. A set that no longer exists is ignored.
  // A Logo widget without a picture of its own shows the club logo from App Settings (`clubLogo`); a picture of its own wins.
  function resolveOpt(w: SF.Widget, sets: SF.ImageSet[] | null | undefined, clubLogo?: string) {
    const o = (w && w.opt) || {};
    if (w && w.type === 'logo' && !o.image && clubLogo) return { ...o, image: clubLogo };
    if (!o.imageSet) return o;
    const set = (sets || []).find((x: SF.ImageSet) => x.id === o.imageSet);
    if (!set) return o;
    if (w.type === 'avatar' && set.kind === 'avatars') return { ...o, laneAvatars: set.images || {} };
    return o;
  }
  // an avatar or a slotcar picture in its round (or square) frame, with the position and zoom of the widget; mirror flips the picture left to right inside the frame
  const avatarHtml = (src: string, opt: SF.WidgetOptions | null | undefined) => {
    const ft = frameTransform(opt && opt.frame),
      mirror = !!(opt && opt.avatarMirror);
    return PM.once(
      SITE_AV,
      [src, ft, mirror],
      () =>
        `<span class="avframe"><img class="avimg" src="${esc(link(src))}" alt="" style="transform:${ft}${mirror ? ' scaleX(-1)' : ''}"></span>`
    );
  };
  // The Avatar widget: the driver's picture, or when the driver has none the avatar of the lane (the standard ones, or a picture set of the kind Avatars)
  // Team Name and Team Picture (1.8.0): the team of the lane (a team chosen on Home), or one team from Database > Teams that the widget always shows
  const TEAM_OPTION = { key: 'team', label: 'Team to show', type: 'team', default: '' };
  const TEAMPIC_OPTIONS = [TEAM_OPTION, { key: 'frame', label: 'Picture position and zoom', type: 'frame', from: 'team' }];
  const AVATAR_OPTIONS = [
    { ...SET_OPTION('avatars'), label: 'Avatars for a racer without a picture (sets are made under Customization > Picture sets)' },
    { key: 'avatarMirror', label: 'Mirror the pictures (flip them left to right)', type: 'checkbox', default: false },
    { key: 'frame', label: 'Picture position and zoom', type: 'frame', from: 'avatar' }
  ];
  const CARPIC_OPTIONS = [
    { key: 'carMirror', label: 'Mirror the picture (flip it left to right)', type: 'checkbox', default: false }, // (1.30.1: as the Avatar widget has)
    { key: 'frame', label: 'Picture position and zoom', type: 'frame', from: 'car' }
  ];

  // (2026-12) Car Make Logo: the logo of the car make of the car in the lane (one for every car of the make, set in the car's form)
  const MAKELOGO_OPTIONS = [
    {
      key: 'fit',
      label: 'Fit',
      type: 'select',
      choices: [
        ['contain', 'Show the whole logo'],
        ['cover', 'Fill the widget (may crop)']
      ],
      default: 'contain'
    },
    {
      key: 'tone',
      label: 'Colour',
      type: 'select',
      choices: [
        ['', 'As uploaded'],
        ['light', 'Light (one colour, for a dark background)'],
        ['dark', 'Dark (one colour, for a light background)']
      ],
      default: ''
    },
    {
      key: 'noLogo',
      label: 'When the make has no logo',
      type: 'select',
      choices: [
        ['name', "Show the make's name"],
        ['none', 'Show nothing']
      ],
      default: 'name'
    }
  ];

  const runtimeSample = (type: string) => (lane: number | null, widget: Partial<SF.Widget>) => {
    const preview = typeof module !== 'undefined' ? require!('./widgetpreview.js') : root.WidgetPreview;
    return preview.content({ ...widget, type, lane: lane || 0 }).html;
  };
  const REGISTRY = [
    T('logo', 'Logo', 'Custom', {
      w: 200,
      h: 100,
      noTitle: true,
      options: [
        { key: 'image', label: 'Logo picture', type: 'image', fallback: 'clubLogo' },
        {
          key: 'fit',
          label: 'Fit',
          type: 'select',
          choices: [
            ['contain', 'Show the whole logo'],
            ['cover', 'Fill the widget (may crop)']
          ],
          default: 'contain'
        }
      ]
    }),
    // ---- Driver ----
    T('name', 'Racer Name', 'Racer', { title: 'Name', perLane: true, w: 200, options: NAME_OPTIONS }),
    T('nickname', 'Racer Nickname', 'Racer', { title: 'Nickname', perLane: true, w: 170 }),
    T('callsign', 'Racer Callsign', 'Racer', { title: 'Callsign', perLane: true, w: 100 }),
    T('avatar', 'Racer Avatar', 'Racer', { title: 'Avatar', perLane: true, w: 80, h: 80, options: AVATAR_OPTIONS }),
    T('driverflag', 'Racer Flag', 'Racer', { title: 'Racer flag', perLane: true, w: 90 }),
    T('lanecolor', 'Lane Colour', 'Racer', { title: 'Lane colour', perLane: true, w: 60 }),
    // ---- Slotcar ----
    T('carpicture', 'Slotcar Picture', 'Slotcar', { title: 'Slotcar picture', perLane: true, w: 160, h: 100, options: CARPIC_OPTIONS }),
    T('makelogo', 'Car Make Logo', 'Slotcar', {
      title: 'Car make logo',
      perLane: true,
      w: 90,
      h: 90,
      noTitle: true,
      options: MAKELOGO_OPTIONS
    }),
    T('carname', 'Slotcar Name', 'Slotcar', { title: 'Slotcar', perLane: true, w: 260 }),
    // ---- Team ----
    T('teamname', 'Team Name', 'Team', { title: 'Team', perLane: true, w: 220, options: [TEAM_OPTION] }),
    T('teampicture', 'Team Picture', 'Team', { title: 'Team picture', perLane: true, w: 100, h: 100, options: TEAMPIC_OPTIONS }),
    // ---- Custom ----
    T('textlane', 'Custom text (per lane)', 'Custom', {
      hidden: true,
      perLane: true,
      w: 300,
      noTitle: true,
      options: textOpts(DRAG_LANE_VARS, TEXT_LANE_DEFAULT)
    }),
    T('textrace', 'Custom text (race)', 'Custom', {
      hidden: true,
      w: 300,
      noTitle: true,
      options: textOpts(DRAG_RACE_VARS, TEXT_RACE_DEFAULT)
    }),
    T('imagelane', 'Custom image (per lane)', 'Custom', { hidden: true, perLane: true, w: 150, h: 150, noTitle: true }),
    T('imagerace', 'Custom image (race)', 'Custom', { hidden: true, w: 150, h: 150, noTitle: true })
  ];
  // (SlotForge Stage) the Drag widgets come first; they write their own header, so a lane chip and a badge can stand beside the title
  REGISTRY.unshift(
    ...Drg.KINDS.map(k =>
      T(k.type, k.label, 'Drag', {
        title: k.title,
        perLane: !!k.lane,
        w: k.w,
        h: k.h,
        textSize: 12,
        options: k.options,
        layoutOnly: true,
        ownTitle: true
      })
    )
  );
  REGISTRY.splice(
    REGISTRY.findIndex(d => d.group === 'Custom'),
    0,
    T('pluginlane', 'Plugin lane widget', 'Plugins', { perLane: true, layoutOnly: true, w: 240, h: 160, textSize: 28, noTitle: true }),
    T('pluginrace', 'Plugin race widget', 'Plugins', { layoutOnly: true, w: 400, h: 220, textSize: 28, noTitle: true })
  );
  // (2.4.0 review, speed) looked up in a map, built again whenever the list grows; the live page asks this for every widget on every frame
  const DEF_MAP = new Map();
  let defLen = -1;
  const def = (type: unknown) => {
    if (defLen !== REGISTRY.length) {
      DEF_MAP.clear();
      for (const d of REGISTRY) if (!DEF_MAP.has(d.type)) DEF_MAP.set(d.type, d);
      defLen = REGISTRY.length;
    }
    return DEF_MAP.get(type);
  };
  // All content previews use the same formatter as the live race.
  const sampleOf = (d: SF.WidgetKind, lane: number | null, widget: Partial<SF.Widget>) => (d ? runtimeSample(d.type)(lane, widget) : '');
  const uid = () => Math.random().toString(36).slice(2, 10);
  const heightOf = (layout: SF.WidgetLayout) => Math.round((U * layout.ratioH) / layout.ratioW);
  // ---- geometry ----
  // Snap a position (or a moving edge): pull to a nearby edge of another widget, otherwise to the grid.
  // snap: false = free (whole units), true = the grid and the magnets, 'grid' = the grid only (hold Ctrl while dragging).
  function snapMove(pos: number, size: number, targets: number[], snap: string | boolean) {
    if (!snap) return Math.round(pos);
    if (snap === 'grid') return Math.round(pos / GRID) * GRID;
    let best = null;
    for (const t of targets)
      for (const d of [t - pos, t - (pos + size)]) if (Math.abs(d) <= MAG && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    return best === null ? Math.round(pos / GRID) * GRID : Math.round((pos + best) * 100) / 100; // (a hundredth of a unit: no 96.99999999999999 in a saved layout)
  }
  function snapEdge(v: number, targets: number[], snap: string | boolean) {
    if (!snap) return Math.round(v);
    if (snap === 'grid') return Math.round(v / GRID) * GRID;
    let best = null;
    for (const t of targets) {
      const d = t - v;
      if (Math.abs(d) <= MAG && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
    return best === null ? Math.round(v / GRID) * GRID : v + best; // (v + (t - v) is exactly t, so no rounding is needed here)
  }
  const edgesX = (others: any, W: number, g: SF.LayoutGuides | null | undefined) => [
    // any: widgets (SF.Widget's x and y are optional: a placed widget has them)
    0,
    W,
    ...((g && g.v) || []),
    ...others.flatMap((o: any) => [o.x, o.x + o.w]) // any: one of them
  ];
  const edgesY = (others: any, H: number, g: SF.LayoutGuides | null | undefined) => [
    // any: widgets (SF.Widget's x and y are optional: a placed widget has them)
    0,
    H,
    ...((g && g.h) || []),
    ...others.flatMap((o: any) => [o.y, o.y + o.h]) // any: one of them
  ];
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  function moveWidget(
    w: SF.LayoutRect,
    dx: number,
    dy: number,
    others: any, // any: widgets, as edgesX
    W: number,
    H: number,
    snap: string | boolean,
    guides: SF.LayoutGuides | null | undefined
  ) {
    const x = snapMove(w.x + dx, w.w, edgesX(others, W, guides), snap),
      y = snapMove(w.y + dy, w.h, edgesY(others, H, guides), snap);
    return { x: clamp(x, 0, W - w.w), y: clamp(y, 0, H - w.h) };
  }
  // handle: 'nw' | 'ne' | 'sw' | 'se' (the corner being dragged)
  function resizeWidget(
    w: any, // any: a widget or a box (SF.Widget's x and y are optional: a placed widget has them)
    handle: string,
    dx: number,
    dy: number,
    others: any, // any: widgets, as edgesX
    W: number,
    H: number,
    snap: string | boolean,
    guides: SF.LayoutGuides | null | undefined
  ) {
    let l = w.x,
      r = w.x + w.w,
      t = w.y,
      b = w.y + w.h;
    if (handle.includes('w')) l = snapEdge(l + dx, edgesX(others, W, guides), snap);
    if (handle.includes('e')) r = snapEdge(r + dx, edgesX(others, W, guides), snap);
    if (handle.includes('n')) t = snapEdge(t + dy, edgesY(others, H, guides), snap);
    if (handle.includes('s')) b = snapEdge(b + dy, edgesY(others, H, guides), snap);
    l = clamp(l, 0, W);
    r = clamp(r, 0, W);
    t = clamp(t, 0, H);
    b = clamp(b, 0, H);
    if (r - l < MIN) {
      if (handle.includes('e')) r = Math.min(W, l + MIN);
      else l = r - MIN;
    }
    if (b - t < MIN) {
      if (handle.includes('s')) b = Math.min(H, t + MIN);
      else t = b - MIN;
    }
    return { x: l, y: t, w: r - l, h: b - t };
  }

  // The lines to draw while dragging: where an edge of the box lines up exactly with an edge of another widget or a guideline
  // (the page's own edges are left out). { v: [x...], h: [y...] }
  function snapLines(box: SF.LayoutRect, others: any, W: number, H: number, guides: SF.LayoutGuides | null | undefined) {
    // any: widgets, as edgesX
    const near = (a: number, b: number) => Math.abs(a - b) < 0.01,
      hit = (edges: number[], mine: number[]) => [
        ...new Set(mine.filter((m: number) => edges.some((e: number) => near(e, m))).map((m: number) => Math.round(m * 100) / 100))
      ];
    const ex = edgesX(others, W, guides).filter(e => e > 0 && e < W),
      ey = edgesY(others, H, guides).filter(e => e > 0 && e < H);
    return { v: hit(ex, [box.x, box.x + box.w]), h: hit(ey, [box.y, box.y + box.h]) };
  }
  // Tidy to the grid: every edge goes to the nearest grid line (or the page's edge when that is closer), so widgets that touched still touch.
  // Returns the new { x, y, w, h } for each widget in the list, in the same order.
  function tidy(list: any, W: number, H: number) {
    // any: widgets, as edgesX
    const edge = (v: number, max: number) => {
      const g = clamp(Math.round(v / GRID) * GRID, 0, max);
      return Math.abs(max - v) < Math.abs(g - v) ? max : g;
    };
    return list.map((w: any) => {
      // any: one of them
      let l = edge(w.x, W),
        r = edge(w.x + w.w, W),
        t = edge(w.y, H),
        b = edge(w.y + w.h, H);
      if (r - l < MIN) {
        if (l + MIN <= W) r = l + MIN;
        else l = r - MIN;
      }
      if (b - t < MIN) {
        if (t + MIN <= H) b = t + MIN;
        else t = b - MIN;
      }
      return { x: l, y: t, w: r - l, h: b - t };
    });
  }

  // ---- arranging several widgets (1.47.0) ----
  // Each of these takes the widgets (anything with x, y, w, h) and gives back the new { x, y, w, h } for each one, in the same order. Nothing is changed in place.
  // where: 'left' | 'center' | 'right' (across) or 'top' | 'middle' | 'bottom' (down); to: the box they line up with ({ x, y, w, h }: the selection's box, or the page for one widget)
  function alignRects(list: any, where: string, to: SF.LayoutRect) {
    // any: widgets, as edgesX
    return list.map((g: any) => {
      // any: one of them
      const q = { x: g.x, y: g.y, w: g.w, h: g.h };
      if (where === 'left') q.x = to.x;
      else if (where === 'right') q.x = to.x + to.w - g.w;
      else if (where === 'center') q.x = r2(to.x + (to.w - g.w) / 2);
      else if (where === 'top') q.y = to.y;
      else if (where === 'bottom') q.y = to.y + to.h - g.h;
      else if (where === 'middle') q.y = r2(to.y + (to.h - g.h) / 2);
      return q;
    });
  }
  // The same gap between neighbours: the first and the last (by place) stay, the ones between spread out. axis: 'x' (across) or 'y' (down).
  // Gives null when the widgets are wider together than the room between the outer ones (there would be no gap).
  function distributeRects(list: any, axis: string) {
    // any: widgets, as edgesX
    const pos = axis === 'x' ? 'x' : 'y',
      size = axis === 'x' ? 'w' : 'h';
    const order = list.map((_g: any, i: number) => i).sort((a: number, b: number) => list[a][pos] - list[b][pos] || a - b); // any: one of them
    if (order.length < 3) return list.map((g: any) => ({ x: g.x, y: g.y, w: g.w, h: g.h })); // any: one of them
    const first = list[order[0]],
      last = list[order[order.length - 1]];
    const span = last[pos] + last[size] - first[pos],
      used = order.reduce((n: number, i: number) => n + list[i][size], 0),
      gap = (span - used) / (order.length - 1);
    if (gap < 0) return null;
    const out: SF.LayoutRect[] = list.map((g: any) => ({ x: g.x, y: g.y, w: g.w, h: g.h })); // any: one of them
    let at = first[pos];
    order.forEach((i: number) => {
      out[i][pos] = r2(at);
      at += list[i][size] + gap;
    });
    return out;
  }
  // Mirrored places. kind: 'sel-x' left to right inside the box of the list, 'page-x' around the middle of the page, 'sel-y' top to bottom inside the box of the list
  function mirrorRects(list: any, kind: string, W: number, _H: number) {
    // any: widgets, as edgesX
    const b = bbox(list);
    return list.map((g: any) => {
      // any: one of them
      const q = { x: g.x, y: g.y, w: g.w, h: g.h };
      if (kind === 'sel-x') q.x = r2(2 * b.x + b.w - g.x - g.w);
      else if (kind === 'page-x') q.x = r2(W - g.x - g.w);
      else if (kind === 'sel-y') q.y = r2(2 * b.y + b.h - g.y - g.h);
      return q;
    });
  }
  // A widget mirrored left to right also swaps its left and right text alignment (center stays) and flips its pictures when it has a Mirror setting.
  // Gives only what changes: { titleAlign, valueAlign, opt } (opt is a complete new copy of the widget's settings).
  const MIRROR_KEYS = ['carMirror', 'avatarMirror'];
  function mirrorSettings(w: SF.Widget) {
    const d = def(w.type),
      out: { titleAlign?: string; valueAlign?: string; opt?: SF.WidgetOptions } = {},
      swap = (a: string | undefined) => (a === 'left' ? 'right' : a === 'right' ? 'left' : a);
    const t = titleAlignOf(w),
      v = valueAlignOf(w);
    if (t !== 'center') out.titleAlign = swap(t);
    if (v !== 'center') out.valueAlign = swap(v);
    const keys = MIRROR_KEYS.filter(k => (d.options || []).some((o: SF.WidgetOptionSpec) => o.key === k));
    if (keys.length) {
      out.opt = { ...(w.opt || {}) };
      keys.forEach(k => {
        out.opt![k] = !out.opt![k];
      });
    }
    return out;
  }
  // Resizing several widgets at once: the box that held them (box0) became nb; every widget keeps its place in it (its edges scale with the box).
  // An edge that was the edge of the box goes exactly where the box's edge went (so a magnet or a guideline stays exact); the others go to the grid when snapping (snap is true or 'grid') or to whole units.
  function scaleGroup(from: any, box0: SF.LayoutRect, nb: SF.LayoutRect, snap: string | boolean, W: number, H: number) {
    // any: widgets, as edgesX
    const sx = box0.w > 0 ? nb.w / box0.w : 1,
      sy = box0.h > 0 ? nb.h / box0.h : 1;
    // (2.4.0 review) the axis is named: with the same scale across and down, the bottom edge was taken for a right edge
    const edge = (v: number, lo: number, newLo: number, scale: number, across: boolean) => {
      if (v === lo) return newLo;
      if (v === lo + (across ? box0.w : box0.h)) return newLo + (across ? nb.w : nb.h);
      if (scale === 1) return newLo + (v - lo); // (this way is not resized: the widgets are not moved to the grid)
      const at = newLo + (v - lo) * scale;
      return snap ? Math.round(at / GRID) * GRID : Math.round(at);
    };
    return from.map((g: any) => {
      // any: one of them
      let l = edge(g.x, box0.x, nb.x, sx, true),
        r = edge(g.x + g.w, box0.x, nb.x, sx, true),
        t = edge(g.y, box0.y, nb.y, sy, false),
        b = edge(g.y + g.h, box0.y, nb.y, sy, false);
      l = clamp(l, 0, W);
      r = clamp(r, 0, W);
      t = clamp(t, 0, H);
      b = clamp(b, 0, H);
      if (r - l < MIN) {
        if (l + MIN <= W) r = l + MIN;
        else l = r - MIN;
      }
      if (b - t < MIN) {
        if (t + MIN <= H) b = t + MIN;
        else t = b - MIN;
      }
      return { x: r2(l), y: r2(t), w: r2(r - l), h: r2(b - t) };
    });
  }

  // Explicit presentation adapters. Saved layouts retain only their existing type.
  const MEDIA = new Set([
    'logo',
    'avatar',
    'driverflag',
    'lanecolor',
    'carpicture',
    'makelogo',
    'teampicture',
    'imagelane',
    'imagerace',
    ...Drg.TYPES
  ]);
  for (const d of REGISTRY) {
    d.layout = MEDIA.has(d.type) ? 'media' : 'text';
    d.updates = ['name', 'nickname', 'callsign', 'carname'].includes(d.type) ? 'identity' : 'frame';
  }
  function layoutOfWidget(w: any) {
    // any: a widget of a layout
    if (w.opt?.composition) return 'composition';
    return def(w.type)?.layout || 'text';
  }

  const newWidget = (type: string, lane?: number | null, x?: number, y?: number): any => {
    // any: an SF.Widget, but editor.ts (set r2) still reads its x, y and lane as plain numbers (typing it surfaces 4 errors there)
    const d = def(type);
    return {
      id: uid(),
      type,
      lane: d.perLane ? lane || 0 : null,
      x,
      y,
      w: d.w,
      h: d.h,
      textSize: '',
      textColor: '',
      bgColor: '',
      title: '',
      showTitle: !d.noTitle,
      titleSize: '',
      titleBold: false,
      valueBold: true,
      valueItalic: false,
      opt: {}
    };
  };

  // ---- groups, titles, colours, guidelines, duplicating ----
  const bbox = (list: any) => {
    // any: widgets, as edgesX
    const l = Math.min(...list.map((g: any) => g.x)), // any: one of them
      t = Math.min(...list.map((g: any) => g.y)); // any: one of them
    return { x: l, y: t, w: Math.max(...list.map((g: any) => g.x + g.w)) - l, h: Math.max(...list.map((g: any) => g.y + g.h)) - t }; // any: one of them; any: one of them
  };
  // A widget's own colour wins, then its lane's colour, then the theme (an empty string means "theme").
  const colorsOf = (w: SF.Widget, layout: SF.WidgetLayout | null | undefined) => {
    const lc = (layout && layout.laneColors && w.lane !== null && w.lane !== undefined && layout.laneColors[w.lane]) || {};
    const F = frameModule(),
      mode = F ? F.laneStyle(w, layout) : 'full';
    if (F?.modern(w, layout)) return { color: w.textColor || '', bg: F.baseColour(w, layout) };
    if (mode !== 'full' && def(w.type)?.perLane)
      return { color: w.textColor || (w.bgColor ? (F.hex(w.bgColor) ? F.onColor(w.bgColor) : lc.text || '') : ''), bg: w.bgColor || '' };
    return { color: w.textColor || lc.text || '', bg: w.bgColor || lc.bg || '' };
  };
  const laneBackgroundOf = (w: any, layout: SF.WidgetLayout | undefined) =>
    // any: a widget: Number.isInteger checks its lane before it is compared and read with
    def(w.type)?.perLane && Number.isInteger(w.lane) && w.lane >= 0 && w.lane < LANES
      ? cssVal(layout && layout.laneColors && layout.laneColors[w.lane]?.bg)
      : '';
  // Text styling shared by the editor and the live page. Old layouts without these
  // settings look as before (bold value). Titles are overlays, so they never move
  // the displayed value away from the mathematical centre of its widget.
  // (a widget theme can change what is not set: the weight, italic and alignment come from --wt-* when the widget has no choice of its own;
  // without a theme they fall back to the standard ones, so a Classic widget looks exactly as before)
  const valueStyleOf = (w: SF.Widget) => {
    const a = valueAlignOf(w),
      justify = a === 'left' ? 'flex-start' : a === 'right' ? 'flex-end' : 'center',
      own = !!w.valueAlign;
    // (bold, the standard, is the theme's weight; italic off is the theme's style: a theme's italics are a switch of the theme)
    const weight = w.valueBold === false ? '400' : 'var(--wt-weight,600)',
      italic = w.valueItalic ? 'font-style:italic;' : 'font-style:var(--wt-style,normal);';
    return `font-weight:${weight};${italic}justify-content:${own ? justify : `var(--wt-justify,${justify})`};text-align:${own ? a : `var(--wt-align,${a})`};`;
  };
  const titleStyleOf = (w: SF.Widget) => {
    const a = titleAlignOf(w);
    // The title is a layer of its own in the corner (2.11.0): it never moves the value (Frame.fitTitle).
    // Kept titleSpace data from older layouts is still ignored.
    const pos = `left:12px;right:12px;top:6px;text-align:${a};`;
    return `font-size:${(w.titleSize || 12) / 10}cqw;${w.titleBold ? 'font-weight:700;' : ''}${pos}`;
  };
  // Alignment of the title and of the text (the value) in a widget: left, center or right. The standard is what the widgets always did: title left, value centered.
  const ALIGNS = [
    ['left', 'Left'],
    ['center', 'Center'],
    ['right', 'Right']
  ];
  const alignOf = (v: string | undefined, standard: string) => (ALIGNS.some(a => a[0] === v) ? v : standard);
  const titleAlignOf = (w: SF.Widget) => alignOf(w && w.titleAlign, 'left'),
    valueAlignOf = (w: SF.Widget) => alignOf(w && w.valueAlign, 'center');
  const alignClassOf = (w: SF.Widget) =>
    (titleAlignOf(w) === 'left' ? '' : titleAlignOf(w) === 'center' ? ' ta-c' : ' ta-r') +
    (valueAlignOf(w) === 'center' ? '' : valueAlignOf(w) === 'left' ? ' va-l' : ' va-r');
  const titleOf = (w: SF.Widget) => (w.title && w.title.trim()) || def(w.type).title || def(w.type).label;
  const showTitleOf = (w: SF.Widget) => w.showTitle !== false && !def(w.type).ownTitle;
  // dir: 'vertical' | 'horizontal' | 'both'; count lanes give count - 1 evenly spaced lines
  function guidesFor(count: number, dir: string, W: number, H: number) {
    const at = (len: number, i: number) => Math.round(((len * i) / count) * 100) / 100,
      v = [],
      h = [];
    for (let i = 1; i < count; i++) {
      if (dir !== 'horizontal') v.push(at(W, i));
      if (dir !== 'vertical') h.push(at(H, i));
    }
    return { v, h };
  }
  // Copies of the selection for the next lane, one step away (default: just below the group).
  function duplicateWidgets(sel: any, step: { x: number; y: number } | null | undefined, W: number, H: number) {
    // any: widgets, as edgesX
    const box = bbox(sel),
      s = step || { x: 0, y: box.h + 2 * GRID };
    let dx = clamp(s.x, -box.x, W - box.x - box.w),
      dy = clamp(s.y, -box.y, H - box.y - box.h);
    // (2.4.0 review) no room below (the bottom of the page, a row design): beside it, so the copies do not lie exactly on the originals
    if (!step && Math.abs(dy) < box.h && Math.abs(dx) < box.w) {
      const right = clamp(box.w + 2 * GRID, -box.x, W - box.x - box.w),
        left = clamp(-(box.w + 2 * GRID), -box.x, W - box.x - box.w),
        side = Math.abs(right) >= box.w ? right : Math.abs(left) >= box.w ? left : null;
      if (side !== null) dx = side; // (dy stays what fits: a copy never leaves the page)
    }
    return sel.map((g: any) => {
      // any: one of them
      const copy = {
        ...JSON.parse(JSON.stringify(g)),
        id: uid(),
        x: g.x + dx,
        y: g.y + dy,
        lane: g.lane === null || g.lane === undefined ? g.lane : Math.min(LANES - 1, g.lane + 1)
      };
      delete copy.follow; // (audit 2026-11: a copy for the next lane shows that lane, not the followed one again)
      return copy;
    });
  }
  // The saved order is the paint order: later widgets appear in front of earlier
  // ones, including their shadows. Move a selection by one neighbouring layer or
  // all the way to either edge without changing its internal order.
  function stackWidgets(list: SF.Widget[], selected: SF.Widget[] | null | undefined, where: string) {
    const all = Array.isArray(list) ? [...list] : [],
      pick = new Set(selected || []);
    if (!pick.size || !['front', 'forward', 'backward', 'back'].includes(where)) return all;
    if (where === 'front') return [...all.filter(w => !pick.has(w)), ...all.filter(w => pick.has(w))];
    if (where === 'back') return [...all.filter(w => pick.has(w)), ...all.filter(w => !pick.has(w))];
    if (where === 'forward')
      for (let i = all.length - 2; i >= 0; i--) if (pick.has(all[i]) && !pick.has(all[i + 1])) [all[i], all[i + 1]] = [all[i + 1], all[i]];
    if (where === 'backward')
      for (let i = 1; i < all.length; i++) if (pick.has(all[i]) && !pick.has(all[i - 1])) [all[i], all[i - 1]] = [all[i - 1], all[i]];
    return all;
  }
  const stepFrom = (srcBox: SF.LayoutRect, copies: SF.Widget[]) => {
    const b = bbox(copies);
    return { x: b.x - srcBox.x, y: b.y - srcBox.y };
  };

  const api = {
    layoutOfWidget,

    cssVal,

    IMG_OPS,
    ruleHolds,
    pickImage,
    imageHtml,

    avatarHtml,
    fillText,

    DRAG_LANE_VARS,
    DRAG_RACE_VARS,
    TEXT_LANE_DEFAULT,
    TEXT_RACE_DEFAULT,
    U,
    GRID,
    MIN,
    MAG,
    LANES,
    bbox,
    colorsOf,
    laneBackgroundOf,
    titleOf,
    showTitleOf,
    guidesFor,
    duplicateWidgets,
    stackWidgets,
    stepFrom,
    REGISTRY,
    def,
    valueStyleOf,
    titleStyleOf,
    ALIGNS,
    titleAlignOf,
    valueAlignOf,
    alignClassOf,

    sampleOf,
    frameOf,
    frameTransform,
    panFrame,
    zoomFrame,

    codeOf,

    resolveOpt,
    heightOf,
    moveWidget,
    resizeWidget,
    snapLines,
    tidy,
    alignRects,
    distributeRects,
    mirrorRects,
    mirrorSettings,
    MIRROR_KEYS,
    scaleGroup,
    newWidget
  };
  root.Widgets = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Widgets: typeof WidgetsLib;
