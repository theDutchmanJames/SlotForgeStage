// Rule profiles (SlotForge Stage; SlotForgeRestyle.md "Profile Cards", docs/previews/race-setup.html sections 4 and 5): Race Setup › Rule Profiles lists
// the standard rules (the Club default: what a race setup races when it chooses no profile, DragProfile.DEFAULTS) and every rule profile as a card (its
// key settings as chips, four rows in plain words, the race setups that use it). Edit opens the profile as a window: a rail with the sections (Simple
// settings first: Tree, Staging, Timing, Fouls, Winner & ties; Only if you need it: Lane choice & byes, Power policy, Points), "In plain words" from
// DragProfile.describe that follows every change, and one slim row per setting (segments, steppers, switches); the settings a section rarely needs sit
// under its own "Only if you need it". A profile can start from a ready-made one (DragProfile.READY). Records: entity dragprofiles, every Drag.Profile key.
// Choices: the Club default is the standard rules and is not edited (Copy makes an editable profile of it); a setting with a unit of seconds is kept in
// ms as the engine wants it; the lockout is one number for every beam here (the engine keeps one per beam).
// Pure part (tested without a screen): GROUPS, valueOf, setValue, chips, facts, changed, usedBy, nameError, fresh. The page uses the app's globals.
const RuleProfilesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof DragProfileLib = typeof module !== 'undefined' ? require!('./drag/profile.js') : root.DragProfile;
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  type Row = {
    key: string; // a Drag.Profile key, or 'points.rounds', 'randomDelayMs', 'lockout' (every beam)
    label: string;
    hint?: string;
    type: 'seg' | 'num' | 'switch' | 'range' | 'list';
    options?: [string, string][];
    unit?: 's' | 'ms' | '%' | '';
    step?: number;
    min?: number;
    max?: number;
    more?: boolean; // under "Only if you need it" of its section
    when?: (p: Drag.Profile) => boolean; // enabled only then (faded otherwise)
  };
  type Group = { id: string; title: string; ask: string; icon: string; simple: boolean; rows: Row[] };
  const FOUL_ORDERS: [string, string][] = [
    ['deslot,redLight,breakout', 'Deslot › red light › breakout'],
    ['redLight,deslot,breakout', 'Red light › deslot › breakout'],
    ['redLight,breakout,deslot', 'Red light › breakout › deslot'],
    ['deslot,breakout,redLight', 'Deslot › breakout › red light']
  ];
  const GROUPS: Group[] = [
    {
      id: 'tree',
      title: 'Tree',
      ask: 'How does the tree count down?',
      icon: 'lights',
      simple: true,
      rows: [
        {
          key: 'tree',
          label: 'Tree',
          hint: 'Full: ambers one after another. Pro: all ambers at once.',
          type: 'seg',
          options: [
            ['full', 'Full'],
            ['pro', 'Pro']
          ]
        },
        {
          key: 'proDelayMs',
          label: 'Green after the ambers',
          type: 'num',
          unit: 's',
          step: 0.05,
          min: 0.1,
          max: 2,
          when: p => p.tree === 'pro'
        },
        {
          key: 'amberMs',
          label: 'Time between ambers',
          hint: 'Full tree only.',
          type: 'num',
          unit: 's',
          step: 0.05,
          min: 0.1,
          max: 2,
          when: p => p.tree === 'full'
        },
        {
          key: 'handicap',
          label: 'Handicap start',
          hint: 'The slower dial-in (or class index) gets the tree first. For bracket and index racing.',
          type: 'seg',
          options: [
            ['none', 'Heads-up'],
            ['dial', 'Dial-in'],
            ['index', 'Class index']
          ]
        },
        {
          key: 'ambersStayLit',
          label: 'Ambers stay lit',
          hint: 'Full tree: each amber stays on until the green.',
          type: 'switch',
          more: true,
          when: p => p.tree === 'full'
        },
        { key: 'redShowsStaging', label: 'A red light keeps the staging bulbs lit', type: 'switch', more: true },
        {
          key: 'redToleranceMs',
          label: 'Red-light tolerance',
          hint: 'A start this much before green still counts as a perfect light. Leave at 0.',
          type: 'num',
          unit: 's',
          step: 0.001,
          min: 0,
          max: 0.1,
          more: true
        }
      ]
    },
    {
      id: 'staging',
      title: 'Staging',
      ask: 'How do cars stage, and when does the tree start?',
      icon: 'flag',
      simple: true,
      rows: [
        {
          key: 'startBy',
          label: 'The tree starts',
          hint: 'When both cars are staged, or when the race director presses Arm tree.',
          type: 'seg',
          options: [
            ['director', 'Race director'],
            ['countdown', 'Countdown'],
            ['auto', 'Auto-start']
          ]
        },
        {
          key: 'countdownMs',
          label: 'Countdown',
          type: 'num',
          unit: 's',
          step: 0.5,
          min: 0,
          max: 60,
          when: p => p.startBy === 'countdown'
        },
        {
          key: 'autoArm',
          label: 'Auto-start arms when',
          type: 'seg',
          options: [
            ['threeBulbs', 'One staged, one prestaged'],
            ['bothStaged', 'Both staged']
          ],
          when: p => p.startBy === 'auto'
        },
        {
          key: 'autoTimeoutMs',
          label: 'Auto-start timeout',
          hint: 'After this, a car not staged lets the staged car run alone.',
          type: 'num',
          unit: 's',
          step: 1,
          min: 1,
          max: 120,
          when: p => p.startBy === 'auto'
        },
        {
          key: 'randomDelayMs',
          label: 'Random delay before the tree',
          type: 'range',
          unit: 's',
          step: 0.1,
          min: 0,
          max: 10,
          when: p => p.startBy === 'auto'
        },
        {
          key: 'stageHoldMs',
          label: 'Shortest hold after staging',
          type: 'num',
          unit: 's',
          step: 0.1,
          min: 0,
          max: 10,
          when: p => p.startBy === 'auto'
        },
        {
          key: 'shotClockMs',
          label: 'Shot clock (time to stage)',
          hint: '0 = off.',
          type: 'num',
          unit: 's',
          step: 5,
          min: 0,
          max: 3600,
          more: true
        },
        { key: 'repairPauseMs', label: 'Repair pause', hint: '0 = none.', type: 'num', unit: 's', step: 10, min: 0, max: 3600, more: true },
        {
          key: 'prestageLimitMs',
          label: 'Prestage within',
          hint: '0 = no limit.',
          type: 'num',
          unit: 's',
          step: 5,
          min: 0,
          max: 600,
          more: true
        },
        {
          key: 'stageLimitMs',
          label: 'Stage within (after prestaging)',
          hint: '0 = no limit.',
          type: 'num',
          unit: 's',
          step: 5,
          min: 0,
          max: 600,
          more: true
        },
        {
          key: 'overshoot',
          label: 'Rolling through the stage beam',
          type: 'seg',
          options: [
            ['recoverable', 'May back up'],
            ['dq', 'Disqualified']
          ],
          more: true
        },
        {
          key: 'courtesy',
          label: 'Courtesy staging',
          type: 'seg',
          options: [
            ['off', 'Off'],
            ['warn', 'Warning'],
            ['warnThenDq', 'Warning, then DQ']
          ],
          more: true
        },
        {
          key: 'deepStage',
          label: 'Deep staging',
          type: 'seg',
          options: [
            ['allowed', 'Allowed'],
            ['notAllowed', 'Not allowed']
          ],
          more: true
        },
        { key: 'guardBeam', label: 'Guard beam backs up a missed leave', type: 'switch', more: true }
      ]
    },
    {
      id: 'timing',
      title: 'Timing',
      ask: 'When does the clock start, and how is speed measured?',
      icon: 'clock',
      simple: true,
      rows: [
        {
          key: 'etStart',
          label: 'ET starts when the car',
          type: 'seg',
          options: [
            ['stageRelease', 'Leaves the stage beam'],
            ['prestageRelease', 'Leaves the prestage beam'],
            ['startTrigger', 'Triggers the start beam']
          ]
        },
        {
          key: 'speedFrom',
          label: 'Speed',
          type: 'seg',
          options: [
            ['trap', 'Speed trap'],
            ['lastSegment', 'Last timed part'],
            ['carLength', 'Car length at the finish']
          ]
        },
        {
          key: 'decimals',
          label: 'ET decimals',
          type: 'seg',
          options: [
            ['3', '0.001'],
            ['4', '0.0001']
          ]
        },
        {
          key: 'rtDecimals',
          label: 'Reaction time decimals',
          type: 'seg',
          options: [
            ['3', '0.001'],
            ['4', '0.0001']
          ]
        },
        {
          key: 'lockout',
          label: 'Beam lockout (every beam)',
          hint: 'A beam that bounces within this time counts once.',
          type: 'num',
          unit: 'ms',
          step: 10,
          min: 0,
          max: 5000,
          more: true
        },
        {
          key: 'etWindow',
          label: 'Plausible ET',
          hint: '0 to 0 = off; outside it the run waits for review.',
          type: 'range',
          unit: 's',
          step: 0.1,
          min: 0,
          max: 600,
          more: true
        },
        {
          key: 'maxRunMs',
          label: 'Run timeout',
          hint: '0 = from the strip.',
          type: 'num',
          unit: 's',
          step: 1,
          min: 0,
          max: 600,
          more: true
        }
      ]
    },
    {
      id: 'fouls',
      title: 'Fouls',
      ask: 'Which foul is worse when both lanes foul?',
      icon: 'alert',
      simple: true,
      rows: [
        { key: 'order', label: 'First or worse (worst first)', type: 'seg', options: FOUL_ORDERS },
        {
          key: 'bothRedLight',
          label: 'Both red',
          type: 'seg',
          options: [
            ['firstLoses', 'The first to leave loses'],
            ['rerun', 'Rerun']
          ]
        },
        {
          key: 'deslotAfterFinish',
          label: 'A deslot after the finish',
          type: 'seg',
          options: [
            ['ignore', 'Does not count'],
            ['counts', 'Counts']
          ]
        }
      ]
    },
    {
      id: 'winner',
      title: 'Winner & ties',
      ask: 'Who wins a pair, and what if it is a dead heat?',
      icon: 'star',
      simple: true,
      rows: [
        {
          key: 'winBy',
          label: 'The winner',
          type: 'seg',
          options: [
            ['firstToFinish', 'First to the finish'],
            ['etOnly', 'Lower ET'],
            ['closestToDial', 'Closest to the dial-in']
          ]
        },
        {
          key: 'breakout',
          label: 'Breakout rule',
          hint: 'Quicker than the dial-in or the index loses. With the standard rules it always counts in a bracket and an index race.',
          type: 'switch'
        },
        {
          key: 'tie',
          label: 'A dead heat goes to',
          type: 'seg',
          options: [
            ['rt,rerun', 'Better reaction'],
            ['et,rerun', 'Lower ET'],
            ['rerun', 'A rerun']
          ]
        }
      ]
    },
    {
      id: 'lanes',
      title: 'Lane choice & byes',
      ask: 'Who picks a lane, and what does a bye have to do?',
      icon: 'layers',
      simple: false,
      rows: [
        {
          key: 'laneChoice',
          label: 'Lane choice',
          type: 'seg',
          options: [
            ['betterLastEt', 'Qualifier, then last ET'],
            ['betterQualifier', 'Better qualifier'],
            ['alternate', 'Alternate']
          ]
        },
        {
          key: 'byeRun',
          label: 'A bye run',
          type: 'seg',
          options: [
            ['mustStage', 'Must stage and take the tree'],
            ['free', 'Goes on without running']
          ]
        },
        {
          key: 'passBye',
          label: 'After a bye',
          type: 'seg',
          options: [
            ['losesLaneChoice', 'Loses lane choice'],
            ['keepsLaneChoice', 'Keeps lane choice']
          ]
        },
        {
          key: 'qualifyBy',
          label: 'Qualifying order by',
          type: 'seg',
          options: [
            ['et', 'ET'],
            ['package', 'Package (RT + ET)'],
            ['rt', 'Reaction'],
            ['index', 'Closest to the index']
          ]
        },
        {
          key: 'qualifyTie',
          label: 'Qualifying ties',
          type: 'seg',
          options: [
            ['et,speed,rt', 'ET › speed › RT'],
            ['et,rt,speed', 'ET › RT › speed'],
            ['speed,et,rt', 'Speed › ET › RT']
          ]
        }
      ]
    },
    {
      id: 'power',
      title: 'Power policy',
      ask: 'When do the lanes get power, and when is it cut?',
      icon: 'bolt',
      simple: false,
      rows: [
        {
          key: 'powerOn',
          label: 'Lane power',
          type: 'seg',
          options: [
            ['always', 'Always on'],
            ['atStage', 'When staging opens'],
            ['atGreen', 'At green']
          ]
        },
        { key: 'cutOnFoul', label: 'A foul cuts the power of that lane', type: 'switch' },
        {
          key: 'cutAfterFinishMs',
          label: 'Cut the power after the finish',
          hint: '0 = off.',
          type: 'num',
          unit: 's',
          step: 0.5,
          min: 0,
          max: 60
        },
        {
          key: 'launch',
          label: 'Launch',
          hint: 'Relay: the board switches the lane on at green (proxy racing, no racer).',
          type: 'seg',
          options: [
            ['driver', 'The racer'],
            ['relay', 'Relay at green']
          ]
        }
      ]
    },
    {
      id: 'points',
      title: 'Points',
      ask: 'Series points and the record backup.',
      icon: 'championship',
      simple: false,
      rows: [
        {
          key: 'points.rounds',
          label: 'Points by rounds won',
          hint: 'The first number is for a loss in round 1, the last one for the winner.',
          type: 'list'
        },
        { key: 'points.qualifying', label: 'Qualifying bonus', hint: 'No. 1, No. 2, ...', type: 'list' },
        { key: 'points.record', label: 'Record bonus', type: 'num', unit: '', step: 1, min: 0, max: 1000 },
        { key: 'points.attendance', label: 'Points for taking part', type: 'num', unit: '', step: 1, min: 0, max: 1000 },
        { key: 'backupPct', label: 'Record backup within', type: 'num', unit: '%', step: 0.5, min: 0, max: 20 }
      ]
    }
  ];
  const ROWS = GROUPS.flatMap(g => g.rows);

  // ---- values: what a row shows (seconds for a value kept in ms) and how a typed value goes back ----
  const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;
  function valueOf(p: Drag.Profile, key: string): unknown {
    if (key === 'lockout') return p.lockoutMs.finish;
    if (key.startsWith('points.')) return (p.points as unknown as Record<string, unknown>)[key.slice(7)];
    const v = (p as unknown as Record<string, unknown>)[key];
    return Array.isArray(v) && (key === 'order' || key === 'tie' || key === 'qualifyTie') ? v.join(',') : v;
  }
  // a new profile with one setting changed (raw: the value as a row gives it); cleaned, so nothing out of range is kept
  function setValue(p: Drag.Profile, key: string, raw: unknown): Drag.Profile {
    const n: Record<string, unknown> = JSON.parse(JSON.stringify(p));
    if (key === 'lockout') n.lockoutMs = raw;
    else if (key.startsWith('points.')) {
      const sub = key.slice(7),
        pts = n.points as Record<string, unknown>;
      pts[sub] =
        sub === 'rounds' || sub === 'qualifying'
          ? String(raw ?? '')
              .split(/[,;\s]+/)
              .filter(Boolean)
              .map(Number)
              .filter(Number.isFinite)
          : raw;
    } else if (key === 'order' || key === 'tie' || key === 'qualifyTie') n[key] = String(raw).split(',');
    else if (key === 'decimals' || key === 'rtDecimals') n[key] = Number(raw);
    else n[key] = raw;
    return P.clean(n as Partial<Record<keyof Drag.Profile, unknown>>);
  }
  const shown = (row: Row, v: unknown) => (row.unit === 's' && typeof v === 'number' ? round(v / 1000, 3) : v); // (ms kept, seconds shown)
  const kept = (row: Row, v: number) => (row.unit === 's' ? Math.round(v * 1000) : v);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // the sections whose settings differ from the standard
  function changed(p: Drag.Profile): string[] {
    const d = P.clean(P.DEFAULTS);
    return GROUPS.filter(g => g.rows.some(r => !same(valueOf(p, r.key), valueOf(d, r.key)))).map(g => g.id);
  }

  // ---- the card: chips and four rows ----
  const s = (ms: number) => (ms / 1000).toFixed(3);
  function chips(p: Drag.Profile): string[] {
    const out = [p.tree === 'pro' ? `Pro tree ${s(p.proDelayMs)}` : `Full tree ${s(p.amberMs)}`];
    out.push(
      p.startBy === 'auto'
        ? `Auto-start ${Math.round(p.autoTimeoutMs / 1000)} s`
        : p.startBy === 'countdown'
          ? 'Countdown'
          : 'Director starts'
    );
    if (p.handicap !== 'none') out.push(p.handicap === 'dial' ? 'Handicap start' : 'Index start');
    if (p.breakout) out.push('Breakout on');
    if (p.launch === 'relay') out.push('Relay launch');
    if (p.bothRedLight === 'firstLoses') out.push('Both red: first loses');
    return out.slice(0, 4);
  }
  function facts(p: Drag.Profile): [string, string][] {
    const foul: Record<string, string> = { deslot: 'Deslot', redLight: 'red light', breakout: 'breakout' };
    return [
      [
        'Tree',
        p.tree === 'pro'
          ? `All ambers together, green ${s(p.proDelayMs)} s later`
          : `Full tree, ambers ${s(p.amberMs)} s apart${p.handicap !== 'none' ? '; the slower dial-in gets it first' : ''}`
      ],
      [
        'Staging',
        (p.startBy === 'auto'
          ? 'Starts by itself when both are staged'
          : p.startBy === 'countdown'
            ? 'A countdown once both are staged'
            : 'The race director starts') + (p.overshoot === 'recoverable' ? ' · overshoot can be backed out of' : ' · overshoot is a DQ')
      ],
      [
        'Fouls',
        p.order
          .filter(f => f !== 'breakout' || p.breakout)
          .map(f => foul[f])
          .join(' › ')
          .replace(/^./, c => c.toUpperCase())
      ],
      [
        'Winner',
        (p.winBy === 'firstToFinish' ? 'First to the finish' : p.winBy === 'etOnly' ? 'Lower ET' : 'Closest to the dial-in') +
          (p.breakout ? ' · breakouts lose' : '')
      ]
    ];
  }
  // the race setups that race a profile ('' = the standard rules: setups that choose none, or one that is gone)
  function usedBy(setups: { name?: string; ruleProfile?: string }[] | null | undefined, id: string, ids: string[] = []) {
    const known = new Set(ids);
    return (setups || [])
      .filter(x => {
        const own = x.ruleProfile && known.has(x.ruleProfile) ? x.ruleProfile : '';
        return own === (id || '');
      })
      .map(x => String(x.name || '').trim() || 'Race setup');
  }
  function nameError(name: string | null | undefined, others: string[] = []) {
    const n = String(name || '').trim();
    if (!n) return 'Give the profile a name.';
    if (n.length > 60) return 'Use 60 letters or fewer.';
    if (/^(club default|standard rules)$/i.test(n)) return 'That name is kept for the standard rules.';
    if (
      others.some(
        o =>
          String(o || '')
            .trim()
            .toLowerCase() === n.toLowerCase()
      )
    )
      return 'Another profile has that name.';
    return '';
  }
  // a new profile from a ready-made one (or the standard rules), named so it does not clash
  function fresh(from: Partial<Drag.Profile> | null, others: string[] = []): Drag.Profile {
    const base = P.clean(from || P.DEFAULTS);
    let name = from && from.name && from.id !== 'default' ? String(from.name) : 'New rule profile',
      k = 2;
    const taken = (x: string) =>
      others.some(
        o =>
          String(o || '')
            .trim()
            .toLowerCase() === x.toLowerCase()
      );
    const stem = name;
    while (taken(name)) name = `${stem} (${k++})`;
    const { id: _id, ...rest } = base;
    return { ...rest, name } as Drag.Profile;
  }

  // ---- the page ----
  const icon = (n: string, size = 18) => (typeof Icons !== 'undefined' ? Icons.svg(n, { size, stroke: 1.8 }) : '');
  function ensureCss() {
    if (
      typeof document === 'undefined' ||
      typeof document.querySelector !== 'function' ||
      typeof document.createElement !== 'function' ||
      !document.head ||
      document.querySelector('link[href="ruleprofiles.css"]')
    )
      return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'ruleprofiles.css';
    document.head.appendChild(l);
  }
  const card = (o: { id: string; p: Drag.Profile; used: string[]; club?: boolean }) =>
    `<article class="rscard syscard ss-rule rp-card${o.club ? ' rp-club' : ''}"><div class="rsidentity" data-kind="system"><div class="rshead"><span class="rstile">${icon('shield', 22)}</span><div class="rstitle"><div class="rseye">Rule profile</div><div class="rsname">${esc(o.club ? 'Standard rules' : o.p.name)}</div></div>${o.club ? '<span class="rp-tag">Club default</span>' : ''}</div>
    <div class="rp-chips">${chips(o.p)
      .map(c => `<span class="rp-chip">${esc(c)}</span>`)
      .join('')}</div>
    <div class="rp-facts">${facts(o.p)
      .map(([k, v]) => `<div class="rp-fact"><span class="k">${esc(k)}</span><span>${esc(v)}</span></div>`)
      .join('')}</div></div>
    <section class="rslinked" aria-label="What uses ${esc(o.p.name)}"><div class="rslinked-head"><strong>Used by</strong><span>${o.used.length ? o.used.length + ' race setup' + (o.used.length === 1 ? '' : 's') : 'Not used yet'}</span></div>${
      o.used.length
        ? `<div class="rspills">${o.used
            .slice(0, 3)
            .map(u => `<span class="rspill">${esc(u)}</span>`)
            .join('')}${o.used.length > 3 ? `<span class="rspill">+${o.used.length - 3}</span>` : ''}</div>`
        : `<p class="rslinked-empty">${o.club ? 'Race setups that choose no profile race these rules.' : 'Choose it under Rules and classes in a race setup.'}</p>`
    }</section><div class="row rsactions">${
      o.club
        ? `<button class="btn" data-rp-view="">View</button><button class="btn" data-rp-copy="">Copy</button>`
        : `<button class="btn" data-rp-edit="${esc(o.id)}">Edit</button><button class="btn" data-rp-copy="${esc(o.id)}">Copy</button><button class="btn danger" data-rp-delete="${esc(o.id)}">Delete</button>`
    }</div></article>`;

  async function render(box: HTMLElement | null) {
    if (!box) return;
    ensureCss();
    const [list, setups] = await Promise.all([api.list('dragprofiles').catch(() => []), api.list('racesetups').catch(() => [])]);
    if (box.isConnected === false) return;
    const ids = list.map(r => r.id),
      names = list.map(r => String(r.name || ''));
    const profiles = list.map(r => ({ id: r.id, p: P.clean(r as Partial<Record<keyof Drag.Profile, unknown>>) }));
    const std = P.clean({ ...P.DEFAULTS, name: 'Standard rules' });
    box.innerHTML = `<div class="row rp-top"><button type="button" class="btn primary" data-rp-new>${icon('plus', 16)} Add rule profile</button><label class="rp-ready">Start from a ready-made profile <select data-rp-ready><option value="">Choose…</option>${P.READY.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select></label><span class="muted">A race setup chooses one; the standard rules are used when it chooses none.</span></div>
      <div class="rscards syscards">${card({ id: '', p: std, used: usedBy(setups, '', ids), club: true })}${profiles
        .map(x => card({ id: x.id, p: x.p, used: usedBy(setups, x.id, ids) }))
        .join('')}</div>`;
    const again = () => render(box);
    box.onclick = async (ev: MouseEvent) => {
      const b = (ev.target as Element).closest('button');
      if (!b || !box.contains(b)) return;
      const d = b.dataset;
      if (d.rpNew !== undefined) return edit(null, fresh(null, names), again, setups, ids);
      if (d.rpView !== undefined) return edit(null, std, again, setups, ids, true);
      if (d.rpCopy !== undefined) {
        const src = d.rpCopy ? profiles.find(x => x.id === d.rpCopy) : null;
        const p = fresh(src ? { ...src.p, name: src.p.name + ' (copy)' } : { ...std, id: 'default', name: 'Standard rules' }, names);
        if (!src) p.name = fresh({ name: 'My rules' } as Partial<Drag.Profile>, names).name;
        await api.add('dragprofiles', p as unknown as Partial<SF.RecordBase>);
        return again();
      }
      if (d.rpEdit) {
        const x = profiles.find(y => y.id === d.rpEdit);
        if (x) edit(x.id, x.p, again, setups, ids);
        return;
      }
      if (d.rpDelete) {
        const x = profiles.find(y => y.id === d.rpDelete);
        if (!x) return;
        const used = usedBy(setups, x.id, ids);
        if (
          !(await Dialog.confirm(
            `Delete the rule profile "${x.p.name}"?${used.length ? `\n\n${used.length === 1 ? 'One race setup uses' : used.length + ' race setups use'} it (${used.join(', ')}); ${used.length === 1 ? 'it races' : 'they race'} the standard rules after this.` : ''}`,
            { ok: 'Delete profile', danger: true }
          ))
        )
          return;
        await api.remove('dragprofiles', x.id);
        return again();
      }
    };
    box.onchange = async (ev: Event) => {
      const t = ev.target as HTMLSelectElement;
      if (!t || t.dataset.rpReady === undefined || !t.value) return;
      const r = P.ready(t.value);
      t.value = '';
      if (r) edit(null, fresh(r, names), again, setups, ids);
    };
  }

  // ---- the editor: a window over the page ----
  function rowHtml(row: Row, p: Drag.Profile, readOnly: boolean) {
    const v = valueOf(p, row.key),
      off = row.when ? !row.when(p) : false,
      dis = readOnly || off ? ' disabled' : '';
    let ctl = '';
    if (row.type === 'seg')
      ctl = `<span class="rp-seg" role="group" aria-label="${esc(row.label)}">${(row.options || [])
        .map(
          ([k, l]) =>
            `<button type="button" data-rp-set="${esc(row.key)}" data-val="${esc(k)}" aria-pressed="${String(v) === k}" class="${String(v) === k ? 'on' : ''}"${dis}>${esc(l)}</button>`
        )
        .join('')}</span>`;
    else if (row.type === 'switch')
      ctl = `<button type="button" class="rp-switch${v ? ' on' : ''}" role="switch" aria-checked="${!!v}" aria-label="${esc(row.label)}" data-rp-set="${esc(row.key)}" data-val="${v ? '' : '1'}"${dis}><i></i></button>`;
    else if (row.type === 'num') {
      const step = row.step || 1;
      ctl = `<span class="rp-step"><button type="button" data-rp-step="${esc(row.key)}" data-by="-1" aria-label="Less"${dis}>−</button><input type="number" data-rp-num="${esc(row.key)}" value="${esc(shown(row, v))}" step="${step}"${row.min !== undefined ? ` min="${row.min}"` : ''}${row.max !== undefined ? ` max="${row.max}"` : ''} aria-label="${esc(row.label)}"${dis}><button type="button" data-rp-step="${esc(row.key)}" data-by="1" aria-label="More"${dis}>+</button></span>${row.unit ? `<span class="rp-unit">${esc(row.unit)}</span>` : ''}`;
    } else if (row.type === 'range') {
      const a = Array.isArray(v) ? v : [0, 0];
      ctl = `<input type="number" class="rp-in" data-rp-range="${esc(row.key)}" data-i="0" value="${esc(shown(row, a[0]))}" step="${row.step || 0.1}" aria-label="${esc(row.label)} from"${dis}><span class="rp-to">to</span><input type="number" class="rp-in" data-rp-range="${esc(row.key)}" data-i="1" value="${esc(shown(row, a[1]))}" step="${row.step || 0.1}" aria-label="${esc(row.label)} to"${dis}>${row.unit ? `<span class="rp-unit">${esc(row.unit)}</span>` : ''}`;
    } else
      ctl = `<input type="text" class="rp-list" data-rp-list="${esc(row.key)}" value="${esc(Array.isArray(v) ? v.join(', ') : v)}" aria-label="${esc(row.label)}"${dis}>`;
    return `<div class="rp-row${row.more ? ' rp-more' : ''}${off ? ' rp-off' : ''}${row.when ? ' rp-dep' : ''}" data-rp-row="${esc(row.key)}"><div class="rp-words"><b>${esc(row.label)}</b>${row.hint ? `<small>${esc(row.hint)}</small>` : ''}</div><div class="rp-ctl">${ctl}</div></div>`;
  }
  // the control of a row shows what the profile holds now; its elements stay the same ones
  function syncRow(root: ParentNode, row: Row, p: Drag.Profile) {
    const el = root.querySelector<HTMLElement>(`[data-rp-row="${row.key}"]`);
    if (!el) return;
    const v = valueOf(p, row.key),
      off = row.when ? !row.when(p) : false,
      text = (i: HTMLInputElement, t: unknown) => {
        if (i.value !== String(t)) i.value = String(t);
      };
    el.classList.toggle('rp-off', off);
    el.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button,input').forEach(x => {
      x.disabled = off;
      const k = x.dataset;
      if (k.rpSet && row.type === 'switch') {
        x.classList.toggle('on', !!v);
        x.setAttribute('aria-checked', String(!!v));
        k.val = v ? '' : '1';
      } else if (k.rpSet) {
        x.classList.toggle('on', String(v) === k.val);
        x.setAttribute('aria-pressed', String(String(v) === k.val));
      } else if (k.rpNum) text(x as HTMLInputElement, shown(row, v));
      else if (k.rpRange) text(x as HTMLInputElement, shown(row, (Array.isArray(v) ? v : [0, 0])[Number(k.i)]));
      else if (k.rpList) text(x as HTMLInputElement, Array.isArray(v) ? v.join(', ') : v);
    });
  }
  function groupHtml(g: Group, p: Drag.Profile, readOnly: boolean) {
    const main = g.rows.filter(r => !r.more),
      more = g.rows.filter(r => r.more);
    return `<section class="rp-sec" id="rp-sec-${g.id}" data-rp-sec="${g.id}"><header><span class="rp-secic">${icon(g.icon)}</span><div><h4>${esc(g.title)}</h4><p>${esc(g.ask)}</p></div></header><div class="rp-rows">${main.map(r => rowHtml(r, p, readOnly)).join('')}</div>${more.length ? `<div class="rp-onlyif">Only if you need it</div><div class="rp-rows">${more.map(r => rowHtml(r, p, readOnly)).join('')}</div>` : ''}</section>`;
  }
  function railHtml(p: Drag.Profile, used: string[]) {
    const ch = new Set(changed(p));
    const item = (g: Group) =>
      `<button type="button" class="rp-ri" data-rp-go="${g.id}"><span class="rp-riic">${icon(g.icon, 16)}</span><span class="rp-rit"><b>${esc(g.title)}</b></span>${ch.has(g.id) ? '<span class="rp-changed">Changed</span>' : ''}</button>`;
    return `<div class="rp-rlabel">Simple settings first</div>${GROUPS.filter(g => g.simple)
      .map(item)
      .join('')}<div class="rp-rlabel">Only if you need it</div>${GROUPS.filter(g => !g.simple)
      .map(item)
      .join(
        ''
      )}<div class="rp-used"><b>Used by</b>${used.length ? used.map(u => `<span>${esc(u)}</span>`).join('') : '<span class="muted">No race setup yet</span>'}</div>`;
  }
  const plainHtml = (p: Drag.Profile) =>
    `<span class="rp-plainic">${icon('info')}</span><div><div class="rp-eye">In plain words</div><p>${P.describe(p).map(esc).join(' ')}</p></div>`;

  function edit(id: string | null, start: Drag.Profile, done: () => unknown, setups: SF.RaceSetup[], ids: string[], readOnly = false) {
    let p = P.clean(start),
      dirty = false;
    const used = id || readOnly ? usedBy(setups as { name?: string; ruleProfile?: string }[], id || '', ids) : [];
    const d = document.createElement('dialog');
    d.className = 'appdlg rp-dlg';
    d.setAttribute('aria-label', 'Rule profile');
    d.innerHTML = `<header class="rp-head"><span class="rp-headic">${icon('shield', 24)}</span><div class="rp-headw"><div class="rp-eye">Rule profile${used.length ? ` · used by ${used.length} race setup${used.length === 1 ? '' : 's'}` : ''}</div>${readOnly ? `<h3 class="rp-name">Standard rules</h3>` : `<input class="rp-name" data-rp-name value="${esc(p.name)}" maxlength="60" aria-label="Name of the profile">`}<div class="rp-chips" data-rp-chips></div></div><button type="button" class="btn rp-x" data-rp-close aria-label="Close">✕</button></header>
      <div class="rp-body"><nav class="rp-rail"><input type="search" class="rp-search" data-rp-search placeholder="Search settings" aria-label="Search settings"><div class="rp-rlist" data-rp-rail></div></nav><div class="rp-main"><div class="rp-plain" data-rp-plain></div><div data-rp-secs></div></div></div>
      <footer class="rp-foot"><p class="error" data-rp-err role="alert"></p>${readOnly ? '<span class="muted">The standard rules cannot be changed: Copy them on the page to make your own profile.</span><button type="button" class="btn" data-rp-close>Close</button>' : '<button type="button" class="btn" data-rp-close>Cancel</button><button type="button" class="btn primary" data-rp-save>Save profile</button>'}</footer>`;
    document.body.appendChild(d);
    const $ = (sel: string) => d.querySelector(sel) as HTMLElement | null;
    const words = () => {
      $('[data-rp-chips]')!.innerHTML = chips(p)
        .map(c => `<span class="rp-chip">${esc(c)}</span>`)
        .join('');
      $('[data-rp-plain]')!.innerHTML = plainHtml(p);
      $('[data-rp-rail]')!.innerHTML = railHtml(p, used);
    };
    words();
    $('[data-rp-secs]')!.innerHTML = GROUPS.map(g => groupHtml(g, p, readOnly)).join('');
    // A number that was typed is taken when the mouse goes down on something else. What is under the mouse stays where it is until the button is up, or
    // that click is lost: the rows change in place (which also keeps the focus and the search), the words and the rail follow after the click.
    let down = false,
      later = false;
    const caughtUp = () => {
      down = false;
      if (!later) return;
      later = false;
      words();
    };
    d.addEventListener('pointerdown', () => {
      down = true;
    });
    for (const up of ['pointerup', 'pointercancel']) d.addEventListener(up, () => setTimeout(caughtUp, 0));
    const set = (key: string, raw: unknown) => {
      p = setValue(p, key, raw);
      dirty = true;
      for (const r of ROWS) syncRow(d, r, p);
      if (down) later = true;
      else words();
    };
    const rowOf = (key: string) => ROWS.find(r => r.key === key)!;
    const close = async () => {
      if (
        dirty &&
        !readOnly &&
        !(await Dialog.confirm('Discard your changes to this rule profile?', { ok: 'Discard changes', danger: true }))
      )
        return;
      d.close();
      d.remove();
    };
    d.addEventListener('cancel', ev => {
      ev.preventDefault();
      close();
    });
    d.onclick = async (ev: MouseEvent) => {
      const b = (ev.target as Element).closest('button');
      if (!b || !d.contains(b)) return;
      const k = b.dataset;
      if (k.rpClose !== undefined) return close();
      if (k.rpGo) {
        const sec = $('#rp-sec-' + k.rpGo);
        if (sec && typeof sec.scrollIntoView === 'function') sec.scrollIntoView({ block: 'start' });
        return;
      }
      if (readOnly) return;
      if (k.rpSet) return set(k.rpSet, rowOf(k.rpSet).type === 'switch' ? !!k.val : k.val);
      if (k.rpStep) {
        const row = rowOf(k.rpStep),
          cur = Number(shown(row, valueOf(p, row.key))) || 0;
        const next = round(cur + Number(k.by) * (row.step || 1), 4);
        return set(row.key, kept(row, Math.max(row.min ?? -Infinity, Math.min(row.max ?? Infinity, next))));
      }
      if (k.rpSave !== undefined) {
        const name = String(($('[data-rp-name]') as HTMLInputElement).value || '').trim();
        const others = (await api.list('dragprofiles').catch(() => [])).filter(r => r.id !== id).map(r => String(r.name || ''));
        const err = nameError(name, others);
        if (err) {
          $('[data-rp-err]')!.textContent = err;
          return;
        }
        const rec = { ...p, name } as unknown as Partial<SF.RecordBase>;
        delete (rec as Record<string, unknown>).id;
        try {
          if (id) await api.update('dragprofiles', id, rec);
          else await api.add('dragprofiles', rec);
        } catch (x) {
          $('[data-rp-err]')!.textContent = 'It could not be saved: ' + ((x as Error).message || x);
          return;
        }
        d.close();
        d.remove();
        done();
      }
    };
    d.onchange = (ev: Event) => {
      const t = ev.target as HTMLInputElement;
      if (readOnly || !t || !t.dataset) return;
      const key = t.dataset.rpNum || t.dataset.rpRange;
      if (key && !String(t.value).trim()) return syncRow(d, rowOf(key), p); // (emptied: the value it had comes back, it is not a 0)
      if (t.dataset.rpNum) {
        const row = rowOf(t.dataset.rpNum),
          n = Number(String(t.value).replace(',', '.'));
        if (Number.isFinite(n)) set(row.key, kept(row, n));
      } else if (t.dataset.rpRange) {
        const row = rowOf(t.dataset.rpRange),
          cur = (valueOf(p, row.key) as number[]).slice(),
          n = Number(String(t.value).replace(',', '.'));
        if (Number.isFinite(n)) {
          cur[Number(t.dataset.i)] = kept(row, n);
          set(row.key, cur);
        }
      } else if (t.dataset.rpList) set(t.dataset.rpList, t.value);
    };
    d.oninput = (ev: Event) => {
      const t = ev.target as HTMLInputElement;
      if (t && t.dataset && t.dataset.rpName !== undefined) dirty = true;
      if (t && t.dataset && t.dataset.rpSearch !== undefined) {
        const q = t.value.trim().toLowerCase();
        d.querySelectorAll<HTMLElement>('[data-rp-row]').forEach(r => {
          r.hidden = !!q && !r.textContent!.toLowerCase().includes(q);
        });
      }
    };
    d.showModal();
  }

  ensureCss(); // (the checklists and tyre sets of the database forms use it too)
  const lib = { GROUPS, ROWS, FOUL_ORDERS, valueOf, setValue, changed, chips, facts, usedBy, nameError, fresh, render };
  root.RuleProfiles = lib;
  if (typeof module !== 'undefined') module.exports = lib;
  return lib;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RuleProfiles: typeof RuleProfilesLib;
