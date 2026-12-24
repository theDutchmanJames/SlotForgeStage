// (2026-12) The settings of a widget in the Layout Editor: main folders (Arrange, Content, Text, Look, Effects, Rules, Saved styles) with
// subfolders of one line inside. A line says how its subject is set; one subfolder is open at a time; a rare setting waits behind "More
// settings"; a setting that depends on another shows when that one is on; a setting that does nothing for the widget is left out.
// Pure functions that make HTML. Every control keeps its id and its data attributes, so the editor's handlers (editor.ts) work as they did.
const WidgetPanel = (() => {
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

  /** a control of the widget's own options (Widgets: its option's key, its kind and its HTML) */
  type Item = { key: string; type: string; html: string; label: string };
  /** a subfolder: keys are the settings it holds (paths in the widget), for the dot and Back to standard; find: its old names */
  type Sub = { name: string; main: string; more?: string; state?: string; keys?: string[]; find?: string };
  type Opt = Record<string, unknown>;

  // ---- Content: the subjects of each kind of widget ----
  // [name, the options, the rare ones (behind More settings)]; a subject without a name stands directly in the folder, above the others. A kind
  // that is not here shows its options directly. An option no subject names is shown directly too, so none is ever lost.
  type Subject = [string, string, string?];
  const SUBJECTS: Record<string, Subject[]> = {
    avatar: [['', 'imageSet avatarMirror frame @iconSize']],
    carpicture: [['', 'carMirror frame @iconSize']],
    teampicture: [['', 'team frame @iconSize']]
  };

  // a shorter name for an option; the full one stays as its tooltip, and Find knows both
  const NAMES: Record<string, string> = {
    imageSet: 'Picture set',
    'avatar.imageSet': 'Picture when a racer has none',
    avatarMirror: 'Mirror the picture',
    carMirror: 'Mirror the picture',
    code: 'Three-letter code (SVE)'
  };
  const nameOf = (type: string, key: string) => NAMES[type + '.' + key] || NAMES[key] || '';
  const renamed = (type: string, it: Item) => {
    const short = nameOf(type, it.key),
      html = it.html.replace(/>The widget theme(?:'|&#39;)s own</g, '>As the theme<');
    return short && it.label && short !== it.label
      ? html.replace(esc(it.label), () => `<span title="${esc(it.label)}">${esc(short)}</span>`)
      : html;
  };

  // ---- is a setting the widget's own? ----
  // A path: 'textColor', 'opt.look', 'appearance.fill', 'typography.mode', 'fonts.title', 'effects.trail', 'glow.text', 'themeExtras'
  const G = globalThis as any; // any: the page's modules (Widgets, Frame), each looked at before it is used
  const standard = (w: SF.Widget, path: string): unknown => {
    const fresh = G.Widgets?.newWidget?.(w.type, w.lane) || {};
    const [a, b] = path.split('.');
    if (!b) return fresh[a];
    if (a === 'opt') {
      if (fresh.opt?.[b] !== undefined) return fresh.opt[b];
      const o = (G.Widgets?.def?.(w.type)?.options || []).find((x: { key: string }) => x.key === b);
      return o ? (o.defaultOf ? o.defaultOf({ ...w.opt, [b]: undefined }) : o.default) : undefined;
    }
    return undefined;
  };
  const value = (w: any, path: string) => path.split('.').reduce((o, k) => o?.[k], w); // any: dynamic key
  const isOwn = (w: SF.Widget, path: string, layout: SF.WidgetLayout) => {
    const v = value(w, path);
    if (v === undefined || v === null || v === '' || (typeof v === 'object' && !Object.keys(v).length)) return false;
    const [a, b] = path.split('.');
    const F = G.Frame;
    // (a value as it would be without it is no setting of its own)
    if (a === 'appearance' && F)
      return String(F.appearance({ ...w, appearance: { ...w.appearance, [b]: undefined } }, layout)[b]) !== String(v);
    if (a === 'typography' && F) return String(F.typography({ ...w, typography: { ...w.typography, [b]: undefined } })[b]) !== String(v);
    return JSON.stringify(v) !== JSON.stringify(standard(w, path));
  };
  // Back to standard: the settings of one subfolder off again (a setting of the widget as a new one has it)
  function reset(w: any, keys: string[]) {
    // any: dynamic key
    for (const path of keys) {
      const [a, b] = path.split('.');
      if (!b) {
        const v = standard(w, path);
        if (v === undefined) delete w[a];
        else w[a] = v;
      } else if (w[a]) {
        const fresh = a === 'opt' ? G.Widgets?.newWidget?.(w.type, w.lane)?.opt?.[b] : undefined;
        w[a] = { ...w[a] };
        if (fresh === undefined) delete w[a][b];
        else w[a][b] = fresh;
        if (a !== 'opt' && !Object.keys(w[a]).length) delete w[a];
      }
    }
  }

  // ---- the folders ----
  const DOT = '<i class="sub-dot" title="Changed for this widget"></i>';
  type Open = { folder: (name: string) => boolean; sub: (folder: string, name: string) => boolean; more: (id: string) => boolean };
  const back = (keys: string[]) =>
    `<button type="button" class="sub-reset" data-ws-action="sub-reset" data-keys="${esc(keys.join(' '))}">Back to standard</button>`;
  // how many settings wait behind More settings
  const count = (html: string) => (html.match(/<(?:select|input|textarea|button)\b/g) || []).length || 1;
  function subHtml(folder: string, s: Sub, sel: SF.Widget[], layout: SF.WidgetLayout, open: Open) {
    let { main, more = '' } = s;
    if (!main.trim()) [main, more] = [more, ''];
    if (!main.trim()) return { html: '', own: false };
    const id = folder + '|' + s.name,
      keys = s.keys || [],
      own = keys.some(k => sel.some(w => isOwn(w, k, layout)));
    return {
      own,
      html:
        `<details class="ws-sub" data-sub="${esc(id)}"${s.find ? ` data-find="${esc(s.find.toLowerCase())}"` : ''}${open.sub(folder, s.name) ? ' open' : ''}>` +
        `<summary><b>${esc(s.name)}</b><span class="sub-s">${esc(s.state || (folder === 'opts' ? (own ? 'My own' : 'Standard') : ''))}</span>${own ? DOT : ''}</summary><div class="sub-b">${main}` +
        (more.trim()
          ? `<details class="sub-more" data-submore="${esc(id)}"${open.more(id) ? ' open' : ''}><summary>More settings (${count(more)})</summary>${more}</details>`
          : '') +
        (own ? back(keys) : '') +
        '</div></details>'
    };
  }
  // quick: what stands directly in the folder, above its subfolders
  function folder(
    name: string,
    heading: string,
    parts: { quick?: string; quickKeys?: string[]; subs: Sub[]; state?: string },
    sel: SF.Widget[],
    layout: SF.WidgetLayout,
    open: Open
  ) {
    const subs = parts.subs.map(s => subHtml(name, s, sel, layout, open)),
      body = subs.map(s => s.html).join(''),
      keys = parts.quickKeys || [],
      quickOwn = keys.some(k => sel.some(w => isOwn(w, k, layout))),
      quick = parts.quick?.trim() ? `<div class="ws-quick">${parts.quick}${quickOwn ? back(keys) : ''}</div>` : '';
    if (!quick && !body) return '';
    const own = subs.some(s => s.own) || quickOwn;
    return (
      `<details class="sidegroup sg-subs" data-side="${name}"${open.folder(name) ? ' open' : ''}><summary>${heading}` +
      `<span class="sg-state">${esc(parts.state || '')}</span>${own ? DOT : ''}</summary>${quick}${body}</details>`
    );
  }

  // ---- the state line of a subject of Content ----
  const word = (items: Item[], key: string, opt: Opt) => {
    // (the words of the chosen option, as the control has them)
    const html = items.find(i => i.key === key)?.html || '',
      m = /<option value="[^"]*" selected>([^<]*)</.exec(html);
    if (m)
      return m[1]
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/\s*\(.*$/, '')
        .replace(/^The widget theme's own$/, 'As the theme');
    return opt[key] === undefined ? '' : String(opt[key]);
  };
  function subjectState(keys: string[], items: Item[], opt: Opt) {
    const first = keys.find(k => items.some(i => i.key === k && ['select', 'imageset'].includes(i.type)));
    return first ? word(items, first, opt) : '';
  }
  /** the Content folder: the widget's options in their subjects. extra: controls from elsewhere (@iconSize) */
  function content(type: string, items: Item[], opt: Opt, extra: Record<string, string> = {}) {
    const shown = items.filter(i => i.key !== 'sizeNote'),
      left = new Set(shown),
      subs: Sub[] = [];
    let quick = '',
      quickKeys: string[] = [];
    const take = (list = '') =>
      list
        .split(' ')
        .filter(Boolean)
        .map(k => {
          if (k[0] === '@') return extra[k] || '';
          const it = shown.find(i => i.key === k);
          if (!it) return '';
          left.delete(it);
          return renamed(type, it);
        })
        .join('');
    const paths = (list = '') =>
      list
        .split(' ')
        .filter(Boolean)
        .flatMap(k => (k === '@iconSize' ? ['typography.iconSize'] : ['opt.' + k]));
    for (const [name, main, more] of SUBJECTS[type] || []) {
      const m = take(main),
        r = take(more),
        keys = [...paths(main), ...paths(more)];
      if (!name) {
        quick += m + r;
        quickKeys.push(...keys);
      } else if (m || r)
        subs.push({
          name,
          main: m,
          more: r,
          keys,
          state: subjectState(main.split(' '), shown, opt),
          find: 'what to show'
        });
    }
    // (what no subject names: first, so it is seen; a kind without subjects is all here)
    const rest = [...left];
    quick = rest.map(i => renamed(type, i)).join('') + quick;
    quickKeys = [...rest.filter(i => i.type !== 'note').map(i => 'opt.' + i.key), ...quickKeys];
    return { quick, quickKeys, subs };
  }

  // ---- the folders every widget shares ----
  const ap = (...keys: string[]) => keys.map(k => 'appearance.' + k),
    ty = (...keys: string[]) => keys.map(k => 'typography.' + k);
  const button = (action: string, label: string, scope = 'ws') =>
    `<button type="button" class="btn" data-${scope}-action="${action}">${esc(label)}</button>`;
  const hint = (text: string) => `<p class="muted hint">${esc(text)}</p>`;
  type Pair = [string, string];
  /** the pieces the editor draws itself (editor.ts sideHtml), by name */
  type Pieces = Record<
    'title' | 'titleAlign' | 'showTitle' | 'italic' | 'align' | 'theme' | 'touches' | 'borrowed' | 'slant' | 'angle' | 'fx',
    string
  > & { glow: Record<string, string>; slanted: boolean };
  function shared(sel: SF.Widget[], layout: SF.WidgetLayout, p: Pieces) {
    const S = typeof WidgetSettings !== 'undefined' ? WidgetSettings : G.WidgetSettings, // (a script's own const is not on the window)
      F = G.Frame,
      T = G.WidgetThemes,
      w = sel[0],
      c = S.tools(w, layout, sel, undefined, undefined, true),
      a = c.a,
      t = c.t,
      every = (f: (x: SF.Widget) => boolean) => sel.every(f),
      some = (f: (x: SF.Widget) => boolean) => sel.some(f),
      // (a widget for the whole race has no lane colour; one that has it from before keeps the choice)
      laned = some(x => x.lane !== null && x.lane !== undefined),
      lane = (key: string): Pair[] => (laned || a[key] === 'lane' ? [['lane', 'Lane colour']] : []),
      same = (f: (x: SF.Widget) => unknown) => every(x => JSON.stringify(f(x)) === JSON.stringify(f(w))),
      say = (f: (x: SF.Widget) => unknown, text: string) => (same(f) ? text : 'Different'),
      A = (x: SF.Widget) => F.appearance(x, layout),
      named = (list: Pair[], v: unknown) => list.find(x => x[0] === String(v))?.[1] || '';
    const fonts = (role: string, font: string, weight: string, bold?: number | null): { font: string; weight: string; note: string } =>
      G.WidgetFonts ? G.WidgetFonts.controls(w, layout, sel, role, { line: { font, weight, bold } }) : { font: '', weight: '', note: '' };

    // Text
    const shown = some(x => x.showTitle !== false),
      tf = fonts('title', 'Font', 'Weight', w.titleBold ? 700 : null),
      vf = fonts('value', 'Font', 'Weight', w.valueBold === false ? 400 : null),
      sf = fonts('support', 'Small text', 'Its weight'),
      family = String((w.fonts as Opt | undefined)?.value || ''),
      // (a Drag widget draws its own title and figures, in the size and fonts of its theme: only the words of its title count)
      drawn = every(x => !!G.Widgets?.def(x.type)?.ownTitle),
      text: Sub[] = [];
    text.push({
      name: 'Title',
      main: p.showTitle + (shown ? p.title + (drawn ? '' : p.titleAlign + c.ty('titleSize', 'Size')) : ''),
      more: shown && !drawn ? tf.font + tf.weight + tf.note : '',
      state: say(x => [x.showTitle !== false, x.title], shown ? w.title || 'Standard' : 'Off'),
      keys: drawn
        ? ['title', 'showTitle']
        : ['title', 'showTitle', 'titleAlign', 'titleSize', 'titleBold', ...ty('titleSize'), 'fonts.title', 'fonts.titleWeight'],
      find: drawn ? 'widget title' : 'widget title title alignment title in bold title font title weight title size'
    });
    const sizeSub: Sub = {
      name: 'Size',
      main:
        c.ty('mode', '', [
          ['auto', 'Fits by itself'],
          ['manual', 'My size']
        ]) +
        (t.mode === 'manual' ? c.ty('valueSize', 'Size') + c.ty('shrink', 'Smaller when it does not fit') : '') +
        c.ty('longText', 'Long names', [
          ['wrap', 'On two lines'],
          ['fit', 'Smaller'],
          ['ellipsis', 'Cut off with …']
        ]),
      more: c.ty(
        'minSize',
        'Never smaller than (pixels)',
        null,
        'The least size on the screen. Make the widget larger, or show less, when it does not fit.'
      ),
      state: say(x => F.typography(x).mode, t.mode === 'manual' ? 'My size' : 'Fits by itself'),
      keys: ['textSize', ...ty('mode', 'valueSize', 'shrink', 'longText', 'minSize')],
      find: 'text sizing minimum value size primary value size shrink to fit long names and descriptions'
    };
    const fontSub: Sub = {
      name: 'Font and colour',
      main:
        vf.font +
        vf.weight +
        vf.note +
        p.italic +
        c.ty('textSource', 'Colour', [
          ['auto', 'Readable on the background'],
          ['theme', 'As the theme'],
          ['custom', 'My own']
        ]) +
        (t.textSource === 'custom'
          ? `<label class="ws-control ws-line"><span>My colour</span><input type="color" data-color="textColor" value="${esc(F.hex(w.textColor) || '#ffffff')}"></label>`
          : '') +
        p.align,
      more:
        sf.font +
        sf.weight +
        sf.note +
        `<div class="row">${button('font-scan', 'Fonts of this computer')}${button('font-highvis', 'High Visibility fonts')}</div>` +
        hint('Another computer that lacks a font of this one shows Inter instead.'),
      state: say(
        x => x.fonts,
        family ? (G.WidgetFonts?.FAMILIES?.[family]?.label || family.replace('local:', '')).replace(/ — .*/, '') : 'As the theme'
      ),
      keys: [
        'textColor',
        'valueBold',
        'valueItalic',
        'valueAlign',
        ...ty('textSource'),
        ...['fonts.value', 'fonts.valueWeight', 'fonts.support', 'fonts.supportWeight']
      ],
      find: 'fonts text colour automatic contrast value styling and alignment value in bold value in italic text alignment value font value weight supporting text font browse installed fonts'
    };
    if (!drawn) text.push(sizeSub, fontSub);
    // Look
    const theme = T ? named(T.THEMES, T.of(w, layout)) : '',
      source = (key: string): Pair[] => [['theme', 'As the theme'], ...lane(key), ['custom', 'My own']],
      BORDER: Pair[] = [
        ['theme', 'As the theme'],
        ...lane('border'),
        ['shade', 'Shade of the background'],
        ['custom', 'My own'],
        ['none', 'No border']
      ],
      STRIPE: Pair[] = [['none', 'None'], ...lane('accent'), ['shade', 'Shade of the background'], ['custom', 'My own']],
      SPACE: Pair[] = [
        ['legacy', 'Standard'],
        ['compact', 'Tight'],
        ['comfortable', 'Roomy'],
        ['custom', 'My own']
      ],
      SHADE = 'Below 0 is darker, above 0 is lighter.',
      tiles = every(x => !!(x.opt as Opt | undefined)?.composition),
      turns = S.directions as [number, string][];
    const look: Sub[] = [
      {
        name: 'Theme',
        main: p.theme + p.touches,
        more: p.borrowed,
        state: T ? say(x => T.of(x, layout), theme || 'Classic') : '',
        keys: ['theme', 'themeExtras'],
        find: 'widget theme theme touches touches from the other themes'
      },
      {
        name: 'Background',
        main:
          c.ap('fill', '', [
            ['solid', 'Solid'],
            ['gradient', 'Gradient'],
            ['none', 'None']
          ]) +
          (a.fill !== 'none'
            ? c.ap('source', 'Colour', source('source')) + (a.source === 'custom' ? c.ap('baseColor', 'My colour') : '')
            : '') +
          (a.fill === 'gradient'
            ? c.ap('gradientSource', 'Second colour', source('gradientSource')) +
              (a.gradientSource === 'custom' ? c.ap('gradientColor', 'My second colour') : '') +
              c.ap('gradientOpacity', 'How much of it') +
              c.ap('angle', 'Angle (degrees)', null, '0 points up, 90 right, 180 down, 270 left.')
            : '') +
          (a.fill !== 'none' ? c.ap('surfaceOpacity', 'Opacity') : ''),
        more:
          a.fill === 'gradient'
            ? `<label class="ws-control ws-line"><span>Direction</span><select data-ws="appearance" data-key="angle"><option value="" disabled${turns.some(x => x[0] === a.angle) ? '' : ' selected'}>My own angle</option>${turns.map(([v, l]) => `<option value="${v}"${a.angle === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><div class="row">${button('reverse', 'Turn it round')}</div>`
            : '',
        state: say(
          x => [A(x).fill, A(x).source],
          a.fill === 'none' ? 'None' : a.fill === 'gradient' ? 'Gradient' : named(source('source'), a.source)
        ),
        keys: [
          'bgColor',
          'transparency',
          ...ap('fill', 'source', 'baseColor', 'gradientSource', 'gradientColor', 'gradientOpacity', 'strength', 'angle', 'surfaceOpacity')
        ],
        find: 'background fill style background opacity gradient opacity gradient colour direction preset reverse direction'
      },
      {
        name: 'Border',
        main:
          c.ap('border', 'Colour', BORDER) +
          (a.border === 'custom'
            ? c.ap('borderColor', 'My colour')
            : a.border === 'shade'
              ? c.ap('borderShade', 'Shade (%)', null, SHADE)
              : '') +
          (a.border !== 'none' ? c.ap('borderWidth', 'Thickness') + c.ap('borderOpacity', 'Opacity') : ''),
        state: say(x => A(x).border, named(BORDER, a.border)),
        keys: [
          ...['borderMode', 'borderColor', 'borderShade', 'borderWidth'],
          ...ap('border', 'borderColor', 'borderShade', 'borderWidth', 'borderOpacity')
        ],
        find: 'border colour border opacity thickness'
      },
      {
        name: 'Stripe',
        main:
          c.ap('accent', 'Colour', STRIPE) +
          (a.accent === 'custom'
            ? c.ap('accentColor', 'My colour')
            : a.accent === 'shade'
              ? c.ap('accentShade', 'Shade (%)', null, SHADE)
              : '') +
          (a.accent !== 'none'
            ? c.ap('edge', 'Side', [
                ['left', 'Left'],
                ['top', 'Top'],
                ['right', 'Right']
              ]) +
              c.ap('accentWidth', 'Thickness') +
              c.ap('accentOpacity', 'Opacity')
            : ''),
        state: say(x => A(x).accent, named(STRIPE, a.accent)),
        keys: ['laneColorStyle', ...ap('accent', 'accentColor', 'accentShade', 'edge', 'accentWidth', 'accentOpacity')],
        find: 'accent stripe accent colour accent position accent opacity'
      }
    ];
    look.push(
      {
        name: 'Shape',
        main:
          c.ap('radiusPixels', 'Round corners', null, 'Empty is the standard corner. 0 is square.') +
          c.ap('depth', 'Shadow', [
            ['follow', 'As the app'],
            ['0', 'None'],
            ['35', 'Soft'],
            ['55', 'Medium'],
            ['75', 'Strong']
          ]) +
          p.slant +
          (p.slanted ? p.angle : ''),
        state: say(
          x => [A(x).radiusPixels, x.slant],
          p.slanted ? 'Slanted' : a.radiusPixels === 0 ? 'Square' : a.radiusPixels ? 'Round' : 'Standard'
        ),
        keys: ['radius', 'slant', 'slantAngle', ...ap('radiusPixels', 'depth')],
        find: 'shape and depth corner radius rounded corners slant slant angle'
      },
      {
        name: 'Space inside',
        main:
          (a.separatePadding
            ? c.ap('separatePadding', 'Each side by itself') + ['Top', 'Right', 'Bottom', 'Left'].map(s => c.ap('padding' + s, s)).join('')
            : c.ap('spacing', 'Space', SPACE) + (a.spacing === 'custom' ? c.ap('padding', 'All sides') : '')) +
          (tiles ? c.ap('contentGap', 'Between the parts') : ''),
        more: a.separatePadding ? '' : c.ap('separatePadding', 'Each side by itself'),
        state: say(x => [A(x).spacing, A(x).separatePadding], a.separatePadding ? 'Each side' : named(SPACE, a.spacing)),
        keys: ap(...['spacing', 'padding', 'separatePadding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'contentGap']),
        find: 'content spacing padding space between parts'
      }
    );

    // Effects
    const fx = T?.effectsOf(w, layout) || {},
      g = T?.glowOf(w) || {},
      on = (...xs: [unknown, string][]) =>
        xs
          .filter(x => x[0])
          .map(x => x[1])
          .join(', ') || 'None',
      styled = t.shadow !== 'none' || Number(t.outline) > 0,
      lit = [fx.trail, fx.wash, fx.outline, g.text, g.border, g.stripe, styled].filter(Boolean).length;
    const effects: Sub[] = [
      {
        name: 'Light in the lane colour',
        main: p.fx,
        state: say(x => T?.effectsOf(x, layout), on([fx.trail, 'Trail'], [fx.wash, 'Side'], [fx.outline, 'Outline'])),
        keys: ['trail', 'trailStrength', 'trailLength', 'wash', 'washStrength', 'washFrom', 'washReach', 'outline', 'outlineStrength'].map(
          k => 'effects.' + k
        ),
        find: 'lane light light trail lane wash outlined text'
      },
      {
        name: 'Glow',
        main: (p.glow.text || '') + (p.glow.border || '') + (a.accent !== 'none' || g.stripe ? p.glow.stripe || '' : ''),
        state: say(x => T?.glowOf(x), on([g.text, 'Text'], [g.border, 'Border'], [g.stripe, 'Stripe'])),
        keys: ['glow'],
        find: 'neon glow'
      },
      {
        name: 'Shadow and outline of the text',
        main:
          c.ty('shadow', 'Shadow', [
            ['none', 'None'],
            ['soft', 'Soft'],
            ['strong', 'Strong']
          ]) +
          c.ty('outline', 'Outline (pixels)') +
          (styled ? c.ty('effectColor', 'Colour') : ''),
        state: say(
          x => [F.typography(x).shadow, F.typography(x).outline],
          on([t.shadow !== 'none', 'Shadow'], [Number(t.outline) > 0, 'Outline'])
        ),
        keys: ty('shadow', 'outline', 'effectColor'),
        find: 'text outline & shadow text shadow outline width effect colour'
      }
    ];

    // My own rules
    const states: Sub[] = [];
    const design: { styles?: string; rules?: string } = G.WidgetDesign?.panels(w, layout) || {},
      rules = G.WidgetDesign?.cleanRules(w.designRules) || [];
    if (design.rules)
      states.push({
        name: 'My own rules',
        main: design.rules,
        state: rules.length ? `${rules.length} rule${rules.length === 1 ? '' : 's'}` : 'None',
        keys: ['designRules'],
        find: 'custom appearance rules'
      });

    // Saved styles
    const saved: { id: string; name: string }[] = G.WidgetDesign?.cleanStyles(layout.widgetStyles) || [],
      part = (re: RegExp) => re.exec(design.styles || '')?.[0] || '',
      list = part(/<select data-wd-style[\s\S]*?<\/select>/),
      manage = part(/<details class="wd-style-tools">[\s\S]*?<\/details>/)
        .replace(/<details class="wd-style-tools"><summary>[^<]*<\/summary>/, '')
        .replace(/<\/details>$/, '');
    const styles: Sub[] = [
      {
        name: 'Use a saved style',
        main: saved.length
          ? `<label class="ws-control ws-line"><span>Style</span>${list}</label><div class="row">${button('apply-style', 'Use it', 'wd')}${button('link-style', 'Use it and follow its changes', 'wd')}</div>`
          : // (the list stays in the page: the buttons read it)
            hint('No styles yet. Save the look of a widget below, then use it on any widget of this layout.') +
            `<span hidden>${list}</span>`,
        more: `<label class="ws-control ws-line"><span>New name</span><input type="text" data-wd-name maxlength="80" placeholder="to rename it"></label>${manage}`,
        state: say(x => x.appearanceStyle, saved.find(s => s.id === w.appearanceStyle)?.name || ''),
        find: 'saved appearance styles manage apply copy apply & link import export rename delete unlink'
      },
      {
        name: 'Save this look',
        main: `<label class="ws-control ws-line"><span>Name</span><input type="text" data-wd-name maxlength="80" placeholder="My style"></label><div class="row">${button('save-style', 'Save', 'wd')}</div>${hint('Keeps the whole look, as Copy the look does, without the colour rules and the decimals.')}`,
        find: 'save new style style name'
      },
      {
        name: 'Copy to other widgets',
        main:
          `<div class="row">${button('copy', 'Copy the look')}${button('paste', 'Paste the look')}${button('reset', 'Back to standard')}</div>` +
          hint(
            'Copies everything under Text, Look, Effects and Rules, and between two widgets of the same kind also its colours and style. The lane, the place and size, the title text and what the widget shows stay as they are.'
          ),
        find: 'reuse appearance copy appearance paste appearance reset appearance overrides'
      }
    ];
    return {
      text: { subs: text, state: drawn ? text[0].state : sizeSub.state },
      look: { subs: look, state: look[0].state },
      effects: { subs: effects, state: lit ? lit + ' on' : 'None' },
      states: { subs: states, state: states[0]?.state || '' },
      styles: { subs: styles, state: styles[0].state }
    };
  }

  return { content, shared, folder, reset, isOwn, SUBJECTS, NAMES, nameOf };
})();
if (typeof module !== 'undefined') module.exports = WidgetPanel;
