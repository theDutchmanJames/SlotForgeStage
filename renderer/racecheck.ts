// The checks before a race (2.4.0, SlotForgeRestyle.md "Status Lights"): what the three lights of the main menu say and what their drop-down shows.
// Three subjects, each a light: Timing (the timing hardware), Next pair (the race setup on Home: what must be fixed before Start, what is good to know,
// what is ready) and Network (sharing, the backup). Red: must be put right (for the race: Start stays off); amber: good to
// know; green: ready; grey: off. Pure: Home gives it what it knows (draghome.ts), the main menu draws it (mainbar.ts).
const RaceCheckLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): RaceCheck is set on it
  const esc = (s: string | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const RANK = { bad: 3, warn: 2, ok: 1, off: 0 };
  const worst = (items: { level: string }[]) =>
    items.reduce(
      (w: string, x: { level: string }) => ((RANK as Record<string, number>)[x.level] > (RANK as Record<string, number>)[w] ? x.level : w),
      'off'
    ); // (only things that are off: grey)
  const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

  // what the lights are made of: [{ key, text, state }]  state: 'on' (green), 'off' (grey), 'warn' (red or amber), '' (no light)
  // timing: the source in use ({ name, ready, retired: the name of one that cannot time a pass any more }), unused: the names of what is connected but not in use
  function chips(ctx: SF.StatusChipsContext) {
    const t = ctx.timing,
      out: SF.StatusChip[] = [
        t
          ? {
              key: 'tm',
              state: t.ready && !t.retired ? 'on' : 'warn',
              text: t.retired ? `${t.retired} cannot time a pass` : t.ready ? t.name : `${t.name} is not connected`
            }
          : { key: 'tm', state: 'off', text: 'No timing hardware chosen' }
      ];
    if (ctx.unused && ctx.unused.length)
      out.push({
        key: 'unused',
        text: ctx.unused.join(' and ') + (ctx.unused.length > 1 ? ' are' : ' is') + ' connected but not in use',
        state: 'warn'
      });
    if (ctx.lamps) out.push({ key: 'lamps', text: 'Lamp board · ' + ctx.lamps, state: 'warn' });
    if (ctx.backupFailed) out.push({ key: 'backup', text: 'The automatic backup failed', state: 'warn' });
    out.push({ key: 'net', text: ctx.netOn ? 'Shared on the network' : 'Not shared on the network', state: ctx.netOn ? 'on' : 'off' });
    out.push({
      key: 'count',
      text: [
        plural(ctx.drivers || 0, 'racer', 'racers'),
        plural(ctx.cars || 0, 'car', 'cars'),
        plural(ctx.tracks || 0, 'strip', 'strips')
      ].join(' · '),
      state: ''
    });
    return out;
  }

  // o = { hasSetup, setupName, raceOn, stale, items (the checks of the drag Home, draghome.ts), chips (above) }
  function build(o: SF.RaceCheckInput = {}) {
    const chips = o.chips || [],
      chip = (k: string) => chips.find((c: SF.RaceCheckChip) => c.key === k);
    // ---- the next pair ----
    const race: SF.RaceCheckItem[] = [];
    if (o.raceOn)
      race.push({
        level: 'ok',
        title: 'A race is on',
        sub: 'Finish it on the Race tab before the next one',
        fix: { go: 'race', label: 'Open the race' }
      });
    else {
      if (o.stale && o.hasSetup)
        race.push({
          level: 'warn',
          title: 'Open Home to check the next pair again',
          sub: 'Racers, cars or setups may have changed since',
          fix: { go: 'home', label: 'Open Home' }
        });
      if (o.hasSetup) race.push(...(o.items || []));
      else race.push({ level: 'warn', title: 'No race setup chosen', sub: 'Pick one on Home', fix: { go: 'home', label: 'Choose one' } });
    }
    // (what must be fixed first, then what is good to know, then what is ready)
    race.sort((a, b) => (RANK as Record<string, number>)[b.level] - (RANK as Record<string, number>)[a.level]);
    // ---- the timing hardware ----
    const tm = chip('tm'),
      timing = [];
    if (tm) {
      const lvl = tm.state === 'on' || tm.state === 'ok' ? 'ok' : tm.state === 'warn' || tm.state === 'bad' ? 'bad' : 'bad';
      timing.push({
        level: lvl,
        title: tm.text,
        sub:
          lvl === 'ok' ? '' : /none|no timing/i.test(tm.text) ? 'Times are typed in by hand' : 'Passes are not timed until it is connected',
        fix:
          lvl === 'ok'
            ? { go: 'sensors', label: 'Test the beams' }
            : { go: 'hardware', label: /none|no timing/i.test(tm.text) ? 'Choose hardware' : 'Connect it' }
      });
    }
    const unused = chip('unused');
    if (unused)
      timing.push({
        level: 'warn',
        title: unused.text,
        sub: 'Only the timing hardware in use times the passes',
        fix: { go: 'hardware', label: 'Choose it' }
      });
    const lamps = chip('lamps');
    if (lamps)
      timing.push({
        level: 'warn',
        title: lamps.text,
        sub: 'A race can run without it',
        fix: { go: 'lamps', label: 'Open its page' }
      });
    // ---- sharing ----
    const sharing = [],
      net = chip('net'),
      bk = chip('backup');
    if (net)
      sharing.push({
        level: net.state === 'on' ? 'ok' : net.state === 'warn' ? 'warn' : 'off',
        title: net.text,
        sub: o.netAddress || '',
        fix: net.state === 'on' ? { go: 'qr', label: 'Show QR code' } : { go: 'connections', label: 'Connections' }
      });
    if (bk) sharing.push({ level: 'warn', title: bk.text, sub: 'Make a backup now, or see why', fix: { go: 'backup', label: 'Backups' } });
    const count = chip('count');
    const sections: SF.RaceCheckSection[] = [
      { key: 'race', title: o.raceOn ? 'This race' : o.setupName ? 'Next pair · ' + o.setupName : 'Next pair', items: race },
      { key: 'timing', title: 'Timing', items: timing },
      { key: 'sharing', title: 'Network', items: sharing }
    ].map(s => ({ ...s, level: worst(s.items) }));
    const bad = race.filter(x => x.level === 'bad').length,
      warn = race.filter(x => x.level === 'warn').length;
    sections[0].note = o.raceOn
      ? 'On the Race tab'
      : bad
        ? `Not ready: ${bad} to fix`
        : warn
          ? `Ready to start · ${warn} to know`
          : o.hasSetup
            ? 'Ready to start'
            : '';
    sections[1].note = timing[0] && timing[0].level === 'ok' ? 'Ready to time' : timing.length ? 'Not timing' : '';
    sections[2].note = sections[2].level === 'ok' ? 'Shared' : '';
    // (sharing that is off is grey, not red: it is a choice)
    return {
      sections,
      lights: { timing: sections[1].level, race: sections[0].level, sharing: sections[2].level },
      ready: !bad,
      bad,
      warn,
      foot: count ? count.text : ''
    };
  }

  const COLOR = { bad: '#e5484d', warn: '#f2b705', ok: '#3ecf8e', off: '#5b6270' };
  const NAMES = { timing: 'Timing', race: 'Next pair', sharing: 'Network' };
  // the button of the main menu: three lights in the order Timing, Next race, Sharing
  function lightsHtml(c: { lights: Record<string, string> }, open: boolean) {
    const say = (k: string) =>
      `${(NAMES as Record<string, string>)[k]}: ${({ bad: 'needs you', warn: 'good to know', ok: 'ready', off: 'off' } as Record<string, string>)[c.lights[k]]}`;
    return `<button type="button" class="mb-st" id="mb-st" aria-haspopup="dialog" aria-expanded="${open ? 'true' : 'false'}" title="${esc(['timing', 'race', 'sharing'].map(say).join(' · '))}" aria-label="Status: ${esc(['timing', 'race', 'sharing'].map(say).join(', '))}">${[
      'timing',
      'race',
      'sharing'
    ]
      .map(k => `<i class="${esc(c.lights[k])}" style="--c:${(COLOR as Record<string, string>)[c.lights[k]]}" aria-hidden="true"></i>`)
      .join('')}<b aria-hidden="true">▾</b></button>`;
  }
  const mark = { ok: '✓', bad: '!', warn: 'i', off: '–' };
  // the drop-down: a section per light, what is in it, a button to put it right; along the bottom what is in the database
  function panelHtml(c: { sections: any[]; foot?: string }, o: { live?: string } = {}) {
    // any: the sections of build(), looked up by key (the types would keep the ones that are not found)
    const order = ['race', 'timing', 'sharing'];
    return `${order
      .map(k => c.sections.find((s: SF.RaceCheckSection) => s.key === k))
      .filter(s => s && s.items.length)
      .map(
        s =>
          `<section class="mbs-sec" data-sec="${esc(s.key)}"><div class="mbs-h" style="--c:${(COLOR as Record<string, string>)[s.level]}"><i aria-hidden="true"></i><b>${esc(s.title)}</b>${s.note ? `<small>${esc(s.note)}</small>` : ''}</div><ul>${s.items
            .map(
              (x: SF.RaceCheckItem) =>
                `<li class="${esc(x.level)}"><i aria-hidden="true">${(mark as Record<string, string>)[x.level]}</i><span>${esc(x.title)}${x.sub && x.sub !== x.title ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.fix ? `<button type="button" class="btn" data-st-go="${esc(x.fix.go)}">${esc(x.fix.label)}</button>` : '<span></span>'}</li>`
            )
            .join('')}</ul></section>`
      )
      .join(
        ''
      )}${c.foot || o.live ? `<div class="mbs-foot"><span>${esc(c.foot || '')}</span>${o.live ? `<span>${esc(o.live)}</span>` : ''}</div>` : ''}`;
  }

  const api = { chips, build, lightsHtml, panelHtml, COLOR, worst };
  root.RaceCheck = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceCheck: typeof RaceCheckLib;
