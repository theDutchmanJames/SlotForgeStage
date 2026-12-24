// Drag Race Control (SlotForge Stage, docs/previews/race-control.html): the race window of a drag session as HTML. The bar on top (the state of the
// pair in words with its stripe colour, a lamp pair per lane, the clock, the key caps: Call pair, Arm tree, Accept, Rerun, Next pair, Foul / DQ,
// Abort), the Lane Desk (a card per lane: racer, car, foul buttons, staging lamps, dial-in, this run, best today, tyres), the race column (the pair,
// the ladder, the next pairs, the conditions, the log), the runs table and the pair review (Finalize: the slip per lane, a foul per lane, the
// winner, the changes). Pure: it builds HTML from a view model the race window (race.ts) makes; the buttons carry data-dr="..." for race.ts.
const DragControlLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const F: typeof DragFrameLib = typeof module !== 'undefined' ? require!('./dragframe.js') : root.DragFrame;
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const LANE_COLOR: Record<string, string> = { L: '#2f9fc5', R: '#76a747' };
  // the stripe colour of every state (race-control.html section 2)
  const COLOR: Record<string, string> = {
    between: '#8a93a0',
    called: '#8a93a0',
    prestage: '#ffe28a',
    staged: '#f2b705',
    tree: '#f2b705',
    running: '#3ecf8e',
    result: '#f4f1e8',
    red: '#e5484d',
    review: '#6b9bd8',
    aborted: '#8a93a0',
    done: '#8a93a0'
  };
  const KEYS: [string, string][] = [
    ['C', 'Call pair'],
    ['Space', 'Arm tree'],
    ['Enter', 'Accept'],
    ['R', 'Rerun'],
    ['N', 'Next pair'],
    ['F', 'Foul / DQ'],
    ['Esc', 'Abort']
  ];
  type Ctl = { act: string; label: string; key: string; cls: string; disabled: boolean };
  // the key caps of a state: the one main action red, Foul / DQ outlined red, Abort as red text; what the state cannot do is dimmed, never hidden
  // (when nothing is left to run the race keys make way for where to go next: the bar never stands there without a way on)
  function controlsOf(
    key: string,
    o: {
      manual?: boolean;
      canCall?: boolean;
      rain?: boolean;
      saved?: boolean;
      saving?: boolean;
      rescue?: boolean;
      hasResults?: boolean;
      hold?: string;
    } = {}
  ): Ctl[] {
    // (the stop button, a lane that calls or a repair pause: nothing starts until the director goes on)
    if (o.hold)
      return [
        { act: 'resume', label: 'Continue', key: 'G', cls: 'primary', disabled: false },
        ...(['lanecall', 'repair'].includes(o.hold) && ['called', 'prestage', 'staged'].includes(key)
          ? [{ act: 'abort', label: 'Abort', key: 'Esc', cls: 'rc-stop', disabled: false }]
          : [])
      ];
    if (key === 'done') {
      const c = (act: string, label: string, k: string, cls = '', disabled = false): Ctl => ({ act, label, key: k, cls, disabled });
      const off = !!o.saving;
      return [
        ...(o.saved
          ? o.hasResults
            ? [c('results', 'Show results', 'Enter', 'primary')]
            : []
          : [
              c('save', o.saving ? 'Saving…' : 'Save results', 'Enter', 'primary', off),
              ...(o.rescue ? [c('rescue', 'Save to a file…', '', '', off)] : [])
            ]),
        c('newsession', 'New session', 'N', o.saved && !o.hasResults ? 'primary' : '', off),
        c('setup', 'Race Setup', 'S', '', off)
      ];
    }
    const on: Record<string, string[]> = {
      between: ['call', 'next'],
      called: ['foul', 'abort'],
      prestage: ['foul', 'abort'],
      staged: ['arm', 'foul', 'abort'],
      tree: ['abort'],
      running: ['foul', 'abort'],
      result: ['accept', 'rerun', 'foul'],
      red: ['accept', 'rerun', 'foul'],
      review: ['accept', 'rerun', 'foul'],
      aborted: ['call', 'rerun', 'next']
    };
    const main: Record<string, string> = {
      between: 'call',
      staged: 'arm',
      result: 'accept',
      red: 'accept',
      review: 'accept',
      aborted: 'call'
    };
    const can = new Set(on[key] || []);
    if (o.manual && (key === 'called' || key === 'prestage')) {
      can.add('arm');
      main[key] = 'arm';
    }
    if (o.canCall === false) {
      can.delete('call');
      can.delete('next');
    }
    return KEYS.map(([k, label]) => {
      // (a rain delay: the key C does not skip it by accident, the button does)
      if (o.rain && label === 'Call pair' && can.has('call'))
        return { act: 'rainskip', label: 'Go on anyway', key: '', cls: '', disabled: false };
      const act = {
        'Call pair': 'call',
        'Arm tree': 'arm',
        Accept: 'accept',
        Rerun: 'rerun',
        'Next pair': 'next',
        'Foul / DQ': 'foul',
        Abort: 'abort'
      }[label]!;
      const cls = main[key] === act && can.has(act) ? 'primary' : act === 'foul' ? 'rc-redf' : act === 'abort' ? 'rc-stop' : '';
      return { act, label: o.manual && act === 'arm' ? 'Enter slip' : label, key: k, cls, disabled: !can.has(act) };
    });
  }
  const lamp = (on: boolean, cls = 'on') => `<i class="${on ? cls : ''}"></i>`;
  // a lane in the bar: PRE and STAGE lamps, the tree lamp (amber / green / red), the name, WIN or RED
  function barLane(l: SF.DragLaneVm) {
    const b = l.bulbs;
    const tree = b.red ? lamp(true, 'rd') : b.green ? lamp(true, 'gr') : b.amber.some(Boolean) ? lamp(true, 'am') : '';
    return `<div class="rc-ln" style="--lc:${LANE_COLOR[l.lane]}"><span class="lt">${esc(l.label)}</span><span class="lp">PRE ${lamp(b.prestage)}</span><span class="lp">STAGE ${lamp(b.stage)}${tree}</span><b>${esc(l.name || '—')}</b>${l.tag === 'win' ? '<span class="win">WIN</span>' : l.tag === 'red' ? '<span class="rl">RED</span>' : '<span></span>'}</div>`;
  }
  // the bar: vm = { race, state: { key, kicker, title, sub }, clock, clockNote, lanes, controls, pills, msg }
  function barHtml(vm: SF.DragBarVm) {
    const ctl = vm.controls
      .map(
        x =>
          `<button type="button" class="btn ${esc(x.cls)}" data-dr="${esc(x.act)}"${x.disabled ? ' disabled' : ''}><span>${esc(x.label)}</span>${x.key ? `<kbd>${esc(x.key)}</kbd>` : ''}</button>`
      )
      .join('');
    return `<div class="rc-flag${vm.state.key === 'result' ? ' chq' : ''}" aria-hidden="true"></div><div class="rc-in dr-in"><div class="rc-state"><span class="rc-dot" aria-hidden="true"></span><div class="rc-words"><div class="rc-race">${esc(vm.race)}</div><div role="status" aria-live="polite"><div class="rc-k">${esc(vm.state.kicker)}</div><div class="rc-t">${esc(vm.state.title)}</div>${vm.state.sub ? `<div class="rc-s">${esc(vm.state.sub)}</div>` : ''}</div>${vm.msg ? `<div class="rc-msg">${vm.msg}</div>` : ''}</div></div>${vm.state.key === 'done' ? '<span></span><span></span>' : `<div class="rc-lanes">${vm.lanes.map(barLane).join('')}</div><div class="rc-clock"><b>${esc(vm.clock)}</b><small>${esc(vm.clockNote || '')}</small></div>`}<div class="rc-ctl dr-ctl" role="group" aria-label="Race controls">${ctl}<span class="dr-pills">${vm.pills}</span></div></div>`;
  }

  // ---- the Lane Desk ----
  const FOULS: [string, string, string][] = [
    ['redLight', 'Red light', 'Shift'],
    ['breakout', 'Breakout', 'Ctrl'],
    ['deslot', 'Deslot', 'D']
  ];
  const warn =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>';
  function cells(c: SF.DragCellsVm) {
    const one = (k: Exclude<keyof SF.DragCellsVm, 'unit'>, label: string) =>
      `<span class="${c.best === k ? 'best' : ''}"><small>${label}</small>${esc(c[k] || '–')}</span>`;
    return `<div class="mini">${one('rt', 'RT')}${one('s60', "60'")}${one('s330', "330'")}${one('et', 'ET')}${one('mph', F.unitHead(c.unit || 'mph'))}</div>`;
  }
  function laneCard(l: SF.DragLaneVm, o: { manual?: boolean; keys?: string; n: number } = { n: 1 }) {
    const badges = l.badges.map(b => `<span class="chipx ${esc(b.cls)}">${esc(b.text)}</span>`).join('');
    const fin =
      o.keys === 'finish' || o.keys === 'launch'
        ? `<button type="button" class="btn fin" data-dr="press" data-lane="${l.lane}"${l.can.press ? '' : ' disabled'}><span>${o.keys === 'launch' ? 'Launch' : 'Finish · judge'}</span><small><kbd>${o.n}</kbd>${o.keys === 'launch' ? 'key or foot switch' : 'at the finish line'}</small></button>`
        : `<button type="button" class="btn fin" data-dr="deslot" data-lane="${l.lane}"${l.can.deslot ? '' : ' disabled'}><span>Deslot</span><small><kbd>D</kbd><kbd>${o.n}</kbd>car left the slot</small></button>`;
    const fouls = FOULS.filter(f => !(f[0] === 'deslot' && !(o.keys === 'finish' || o.keys === 'launch')))
      .map(
        ([f, label, mod]) =>
          `<button type="button" class="btn foul" data-dr="lanefoul" data-foul="${f}" data-lane="${l.lane}"${l.can.foul ? '' : ' disabled'}><span>${warn}${label}</span><small><kbd>${mod}</kbd><kbd>${o.n}</kbd></small></button>`
      )
      .join('');
    const more = `<div class="dr-more"><button type="button" class="btn" data-dr="lanefoul" data-foul="noShow" data-lane="${l.lane}"${l.can.foul ? '' : ' disabled'}>No-show</button><button type="button" class="btn" data-dr="bye" data-lane="${l.lane}"${l.can.bye ? '' : ' disabled'}>Bye run</button>${l.can.repair === undefined ? '' : `<button type="button" class="btn" data-dr="repair" data-lane="${l.lane}" title="The shot clock waits while the racer repairs the car: once per racer and pair"${l.can.repair ? '' : ' disabled'}>Repair pause</button>`}${l.dialEdit ? `<label class="dr-dial">Dial-in <input type="text" inputmode="decimal" data-dr-dial="${esc(l.entryId)}" value="${esc(l.dial)}" aria-label="Dial-in of ${esc(l.name)}"></label>` : ''}</div>`;
    const manual = o.manual
      ? `<div class="dr-fr dr-manual"><i>Slip</i><span class="dr-man">${(['rt', 'et', l.run.unit || 'mph'] as const)
          .map(
            k =>
              `<label>${k === 'kmh' ? F.unitHead(k) : k.toUpperCase()}<input type="text" inputmode="decimal" data-dr-man="${l.lane}:${k}" placeholder="${k === 'rt' ? '0.050' : k === 'et' ? '1.0874' : k === 'kmh' ? '39.61' : '24.61'}"></label>`
          )
          .join('')}</span><span></span></div>`
      : '';
    return `<section class="dr-lane" style="--lc:${LANE_COLOR[l.lane]}" aria-label="Lane ${esc(l.label)}"><div class="dr-lane-h"><span class="lt">${esc(l.label)}</span><span><b>${esc(l.name || 'Empty lane')}</b><small>${esc(l.sub)}</small></span><span class="st">${badges}</span></div>${l.name ? `<div class="dr-lane-btns">${fin}${fouls}</div>${more}` : ''}<div class="dr-facts"><div class="dr-fr"><i>Staging</i><span class="lamps"><span>PRE ${lamp(l.bulbs.prestage)}</span><span>STAGE ${lamp(l.bulbs.stage)}</span></span><span class="muted">${esc(l.stagingText)}</span></div><div class="dr-fr"><i>Dial-in</i><span class="mono">${esc(l.dial || '—')}</span><span class="muted">${esc(l.dialNote)}</span></div>${manual}<div class="dr-fr"><i>This run</i>${cells(l.run)}<span></span></div><div class="dr-fr"><i>Best today</i><span class="mono">${esc(l.best || '—')}</span><span class="muted">${esc(l.bestNote)}</span></div>${l.tyres ? `<div class="dr-fr"><i>Tyres</i><span class="muted">${esc(l.tyres)}</span><span></span></div>` : ''}</div></section>`;
  }
  function keysHtml(o: { keys?: string } = {}) {
    const k = (a: string) => `<kbd>${esc(a)}</kbd>`;
    const parts: string[] = []; // (the race keys stand on the bar's own buttons: here only the keys that have no button there)
    if (o.keys === 'finish') parts.push(`<span>${k('1')}${k('2')} Finish judge</span>`);
    if (o.keys === 'launch') parts.push(`<span>${k('1')}${k('2')} Launch</span>`);
    parts.push(
      `<span>${k('Shift 1')}${k('Shift 2')} Red light</span>`,
      `<span>${k('Ctrl 1')}${k('Ctrl 2')} Breakout</span>`,
      `<span>${k('D 1')}${k('D 2')} Deslot</span>`,
      `<span>${k('U')} Undo</span>`
    );
    return `<div class="dr-keys" aria-label="Keys">${parts.join('')}</div>`;
  }

  // the event is over: the winner and what stood out, in place of the lane cards
  function overHtml(vm: SF.DragOverVm) {
    return `<section class="dr-over" aria-label="Event over"><h3>${esc(vm.title)}</h3><dl>${vm.facts
      .map(f => `<div><dt>${esc(f.k)}</dt><dd>${esc(f.v)}${f.note ? `<small>${esc(f.note)}</small>` : ''}</dd></div>`)
      .join('')}</dl></section>`;
  }

  // ---- the race column ----
  const box = (title: string, body: string, btn = '') => `<section class="dr-box"><h4>${esc(title)}${btn}</h4>${body}</section>`;
  function columnHtml(vm: SF.DragColumnVm) {
    const kv = (rows: [string, string][]) =>
      `<div class="kv">${rows.map(([a, b]) => `<span>${esc(a)}</span><span>${esc(b)}</span>`).join('')}</div>`;
    const lt = (l: string) => `<span class="lt" style="--lc:${LANE_COLOR[l]}">${l === 'L' ? vm.labels.L : vm.labels.R}</span>`;
    const np = (title: string, p: SF.DragPairVm | undefined) =>
      p
        ? `<div><small>${esc(title)}</small><span>${p.L ? lt('L') + esc(p.L) : ''}${p.L && p.R ? ' vs ' : ''}${p.R ? lt('R') + esc(p.R) : ''}${p.note ? ' · ' + esc(p.note) : ''}</span></div>`
        : '';
    const ladder = vm.ladder
      ? box(
          'Ladder',
          `<div class="lad">${vm.ladder
            .map(r =>
              r.head
                ? `<small>${esc(r.head)}</small>`
                : `<div class="${esc(r.cls || '')}" style="--lc:${LANE_COLOR[r.lane || 'L']}"><i></i>${esc(r.text)}${r.et ? `<em>${esc(r.et)}</em>` : ''}</div>`
            )
            .join('')}</div>`
        )
      : '';
    const cond = vm.conditions;
    return `<div class="dr-col">${box('Pair', kv(vm.pair))}${ladder}${box('Next pairs', vm.next.length ? `<div class="np2">${np('Next pair', vm.next[0])}${np('On deck', vm.next[1])}${np('In the hole', vm.next[2])}</div>` : '<p>No more pairs in this step.</p>', `<button type="button" class="btn" data-dr="swap" title="The two racers of the next pair change lanes (S)"${vm.canSwap ? '' : ' disabled'}>Swap lanes</button>`)}${box(
      'Conditions',
      `${kv([
        ['Track', cond.trackC !== null ? cond.trackC + ' °C' : '—'],
        ['Air', (cond.airC !== null ? cond.airC + ' °C' : '—') + (cond.humidity !== null ? ' · ' + cond.humidity + ' %' : '')],
        ['Prep', cond.prep || '—']
      ])}<p>Typed in by hand · saved with every run</p>`,
      '<button type="button" class="btn" data-dr="conditions">Edit</button>'
    )}${box(
      'Log',
      `<div class="log">${vm.log.map(x => `<div><em>${esc(x.at)}</em><span>${esc(x.text)}</span></div>`).join('') || '<p>Nothing yet.</p>'}</div>`,
      `<button type="button" class="btn" data-dr="undo"${vm.canUndo ? '' : ' disabled'}>Undo</button>`
    )}</div>`;
  }
  // the runs table (and qualifying / ladder tabs)
  function runsHtml(vm: SF.DragRunsVm) {
    const tabs = vm.tabs
      .map(t => `<button type="button" class="${t.id === vm.tab ? 'on' : ''}" data-dr-tab="${esc(t.id)}">${esc(t.name)}</button>`)
      .join('');
    const head = `<tr>${vm.head.map((h, i) => `<th${vm.rows[0] && vm.rows[0][i] && vm.rows[0][i].cls === 'nm' ? ' class="nm"' : ''}>${esc(h)}</th>`).join('')}</tr>`;
    const rows = vm.rows
      .map(
        r =>
          `<tr${r.some(c => c.cls === 'void') ? ' class="void"' : ''}>${r.map(c => `<td class="${esc(c.cls || '')}"${c.lane ? ` style="--lc:${LANE_COLOR[c.lane]}"` : ''}>${esc(c.text)}</td>`).join('')}</tr>`
      )
      .join('');
    return `<section class="dr-tabs"><div class="dr-tb" role="tablist">${tabs}</div><table class="slip runs dr-runs"><thead>${head}</thead><tbody>${rows || `<tr><td colspan="${vm.head.length}" class="muted">Nothing yet.</td></tr>`}</tbody></table></section>`;
  }

  // ---- the pair review (Finalize) ----
  const FOUL_CHOICES: [string, string][] = [
    ['', 'None'],
    ['redLight', 'Red light'],
    ['breakout', 'Breakout'],
    ['deslot', 'Deslot'],
    ['noShow', 'No-show'],
    ['dq', 'Disqualified']
  ];
  function reviewHtml(vm: SF.DragReviewVm) {
    const lane = (l: SF.DragReviewLaneVm) =>
      `<div class="fz-l" style="--lc:${LANE_COLOR[l.lane]}"><div class="dr-lane-h"><span class="lt">${esc(l.label)}</span><span><b>${esc(l.name)}</b><small>${esc(l.car)}</small></span><span class="st">${l.badge ? `<span class="chipx ${esc(l.badgeCls)}">${esc(l.badge)}</span>` : ''}</span></div>${cells(l.cells)}<div class="fz-row"><span>Foul</span><select data-dr-foul="${l.lane}" class="${l.changed ? 'chg' : ''}">${FOUL_CHOICES.map(([v, t]) => `<option value="${v}"${v === l.foul ? ' selected' : ''}>${t}</option>`).join('')}</select></div><div class="fz-row"><span>Package</span><span class="mono">${esc(l.pkg || '–')}</span></div></div>`;
    const win = vm.winners
      .map(
        w => `<button type="button" class="${w.on ? 'on' : ''}" data-dr-win="${esc(w.id)}" aria-pressed="${w.on}">${esc(w.text)}</button>`
      )
      .join('');
    const changes = vm.changes.length
      ? `<div class="rf-changes"><h4>Your changes · ${vm.changes.length} <span>What accepting saves differently</span></h4>${vm.changes.map(c => `<div class="rf-ch"><span class="k">${esc(c.k)}</span><b>${esc(c.who)}</b><span>${esc(c.text)}</span><span class="rf-mv">${esc(c.mv)}</span></div>`).join('')}<div><button type="button" class="btn" data-dr="revert">Undo my changes</button></div></div>`
      : '';
    return `<section class="fz dr-review" aria-label="Finalize the pair"><div class="fz-h"><div class="rc-race">${esc(vm.kicker)}</div><h3>${esc(vm.title)}</h3><p>${esc(vm.text)}</p></div><div class="fz-b"><div class="fz-lanes">${vm.lanes.map(lane).join('')}</div><div class="fz-win"><span>Winner</span><span class="rc-seg dr-seg" role="group" aria-label="Winner">${win}</span></div><p class="muted">${esc(vm.reason)}</p>${changes}</div><div class="fz-f"><span class="muted">${esc(vm.foot)}</span><span class="r"><button type="button" class="btn" data-dr="rerun">Rerun <kbd>R</kbd></button><button type="button" class="btn primary" data-dr="accept">Accept <kbd>Enter</kbd></button></span></div></section>`;
  }

  // the state of the bar in words, from what the race knows (o: SF.DragStateInput)
  function stateOf(o: SF.DragStateInput): { key: string; kicker: string; title: string; sub: string } {
    const names = o.names || {};
    const nm = (l: string) => (names as Record<string, string>)[l] || (l === 'L' ? 'Left' : 'Right');
    if (o.done)
      return {
        key: 'done',
        kicker: 'Event over',
        title: o.title || 'All pairs are run',
        sub: o.sub || ''
      };
    if (o.hold && o.hold.kind === 'stop') return { key: 'red', kicker: 'Stop button', title: o.hold.title, sub: o.hold.sub };
    if (o.hold)
      return {
        key: !o.runState || o.aborted ? 'between' : o.runState === 'called' ? 'called' : o.runState === 'prestage' ? 'prestage' : 'staged',
        kicker: o.hold.kind === 'repair' ? 'Repair pause' : 'Lane call',
        title: o.hold.title,
        sub: o.hold.sub
      };
    if (o.rain && (!o.runState || o.aborted))
      return {
        key: 'between',
        kicker: 'Rain delay',
        title: `Wait until ${o.rain}`,
        sub: 'The next pair waits. It is simulated: no time changes. Go on anyway if you do not want to wait.'
      };
    if (o.aborted)
      return { key: 'aborted', kicker: 'Aborted', title: 'Run stopped · nothing saved', sub: o.sub || 'Call the pair again or rerun it.' };
    const rs = o.runState;
    if (!rs)
      return {
        key: 'between',
        kicker: 'Between pairs',
        title: o.nextTitle || 'Next pair',
        sub: o.sub || 'Press C to call them to the lanes.'
      };
    if (rs === 'called') return { key: 'called', kicker: 'Pair called · staging lanes', title: 'Waiting for the cars', sub: o.sub || '' };
    if (rs === 'prestage') {
      const pre = (o.prestaged || []) as string[];
      if (!pre.length) return { key: 'called', kicker: 'Pair called · staging lanes', title: 'Waiting for the cars', sub: o.sub || '' };
      return {
        key: 'prestage',
        kicker: 'Prestage · ' + pre.map(l => (l === 'L' ? 'left' : 'right')).join(' and ') + (pre.length > 1 ? ' lanes' : ' lane'),
        title: pre.length > 1 ? 'Both prestaged' : (pre[0] === 'L' ? 'Left' : 'Right') + ' is prestaged',
        sub: o.sub || ''
      };
    }
    if (rs === 'staged' || rs === 'armed')
      return {
        key: 'staged',
        kicker: 'Staged · ' + (o.lanes > 1 ? 'both lanes' : 'the lane'),
        title: rs === 'armed' ? 'Ready · tree armed' : 'Ready · arm the tree',
        sub: o.sub || ''
      };
    if (o.red && (rs === 'tree' || rs === 'running'))
      return { key: 'red', kicker: 'Red light · ' + nm(o.red), title: nm(o.red) + ' left early', sub: o.sub || '' };
    if (rs === 'tree')
      return { key: 'tree', kicker: 'Tree · ' + (o.tree === 'pro' ? 'Pro tree' : 'Full tree'), title: 'Ambers', sub: o.sub || '' };
    if (rs === 'running')
      return { key: 'running', kicker: 'Green · running', title: o.lanes > 1 ? 'Both cars away' : 'Car away', sub: o.sub || '' };
    if (rs === 'review')
      return {
        key: 'review',
        kicker: 'Review · result held',
        title: o.title || 'Check the run',
        sub: o.sub || 'Open Finalize to change the winner or a foul, or accept it as it is.'
      };
    if (rs === 'aborted')
      return { key: 'aborted', kicker: 'Aborted', title: 'Run stopped · nothing saved', sub: o.sub || 'Call the pair again or rerun it.' };
    if (o.reason === 'redLight' || o.reason === 'dq')
      // (both lanes out: there is no loser to name)
      return {
        key: 'red',
        kicker: (o.reason === 'dq' ? 'Disqualified' : 'Red light') + (o.loser ? ' · ' + nm(o.loser) : ''),
        title: o.title || 'Result',
        sub: o.sub || ''
      };
    if (o.reason === 'rerun') return { key: 'review', kicker: 'Rerun', title: o.title || 'No winner: run again', sub: o.sub || '' };
    return {
      key: 'result',
      kicker: 'Result' + (o.reason === 'holeshot' ? ' · holeshot' : ''),
      title: o.title || 'Result',
      sub: o.sub || 'Enter saves it.'
    };
  }

  // why a run was won or lost, in words (the codes of Drag.Reason and Drag.LaneFoul)
  const WHY: Record<string, string> = {
    faster: 'faster',
    holeshot: 'holeshot',
    redLight: 'red light',
    breakout: 'breakout',
    deslot: 'deslot',
    noShow: 'no-show',
    noStart: 'no start',
    overshoot: 'rolled through',
    bye: 'bye run',
    dq: 'disqualified',
    director: "race director's decision",
    rerun: 'rerun'
  };
  const why = (code: string) => WHY[code] || code;

  const api = {
    why,
    COLOR,
    KEYS,
    LANE_COLOR,
    controlsOf,
    barHtml,
    barLane,
    laneCard,
    keysHtml,
    overHtml,
    columnHtml,
    runsHtml,
    reviewHtml,
    stateOf,
    esc
  };
  root.DragControl = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragControl: typeof DragControlLib;
