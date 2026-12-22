// The Empty Card (2026-12 design review, SlotForgeRestyle.md "Empty Card"): what a list page shows while it has nothing in it. One card for every page:
// the kind's Paint on its tile, "No … yet", what the thing adds to a race in a few lines, a small picture of how it shows on the race screen, the one red
// button, and for the race systems of the Database form a row of ready-made starting points ("Use and edit" opens the New form filled in: nothing is
// saved before you save it). Pure: it builds HTML. The button clicks the page's own New button (data-ec-proxy), so every page keeps its own way of making one;
// a ready-made start is data-ec-start (the page that has starts handles it: Database › manager.ts).
const EmptyCardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const esc = (s: string | number | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const icon = (name: string, size: number) => (root.Icons && root.Icons.svg ? root.Icons.svg(name, { size, stroke: 1.6 }) : '');
  const tick = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';

  type Start = { name: string; say: string; values: Record<string, unknown> };
  type Picture =
    | { kind: 'bars'; unit: string; rows: [number, number, boolean?][] } // lane, value (0..100), low
    | { kind: 'chips'; rows: [number, string, string?][] } // lane, words, tone ('' | 'amber' | 'red')
    | { kind: 'strip'; steps: string[] };
  type Kind = { tone: string; icon: string; one: string; lead: string; adds: string[]; picture?: Picture; caption?: string; starts?: Start[] };

  // ---- what each page says (from its Page Note and its form: nothing a system cannot do) ----
  const KINDS: Record<string, Kind> = {
    penaltysystems: {
      tone: 'ss-pen',
      icon: 'penalty',
      one: 'penalty system',
      lead: 'Make one, then choose it in a race setup. The Race Director gives penalty points, and the points have a consequence.',
      adds: [
        'Penalty points the Race Director gives a driver, and named penalties',
        'What the points cost: added time, lost scoring laps or a pit stop',
        'Disqualification at a points limit, if you want it'
      ],
      picture: { kind: 'chips', rows: [[1, 'All clear'], [2, '2 points', 'amber'], [3, 'All clear'], [4, 'Stop and go to serve', 'amber']] },
      caption: 'The lane cards and the race screen show the points and what is still to serve.',
      starts: [
        { name: 'Time penalties', say: 'Penalty points add time to the result.', values: { name: 'Time penalties', ruleMode: 'time' } },
        { name: 'Pit stop penalties', say: 'Penalty points send the car into the pits.', values: { name: 'Pit stop penalties', ruleMode: 'pit' } },
        {
          name: 'Strict',
          say: 'Points add time, and 10 points disqualify the driver.',
          values: { name: 'Strict penalties', ruleMode: 'time', dqOn: 'on', dqPoints: 10 }
        }
      ]
    },
    multiclass: {
      tone: 'ss-mc',
      icon: 'layers',
      one: 'multi-class system',
      lead: 'Make one, then choose it in a race setup. The cars race together on the track and are ranked within their class too.',
      adds: ['A Race Class for every slotcar, set in the Database', 'A class order and class winners in the results', 'Class leaders on the race screen and in the voice']
    },
    rotation: {
      tone: 'ss-rot',
      icon: 'rotation',
      one: 'rotation setup',
      lead: 'Make one, then choose it in a Heat-based race setup under Session.',
      adds: ['Which participant races in which heat', 'In which lane, so every driver gets a fair share', 'Lane fairness, worked out for you']
    },
    championship: {
      tone: 'ss-ch',
      icon: 'championship',
      one: 'championship',
      lead: 'Make one, add its rounds and its drivers, and every race of a round counts towards the standings.',
      adds: ['Rounds with their own race setups and dates', 'A roster of drivers and the points they score', 'The standings and the title fight in Results and Records']
    },
    audio: {
      tone: '',
      icon: 'say',
      one: 'audio set',
      lead: 'Make one, then choose it in a race setup to hear the race.',
      adds: ['A voice that calls the start, a new leader, the fastest lap and the flags', 'Your own sound files for any call', 'Driver names said or recorded']
    },
    charts: {
      tone: '',
      icon: 'board',
      one: 'chart design',
      lead: 'A chart design is a reusable race chart. Make one, then use it in a layout.',
      adds: ['What the chart shows, and how it looks', 'Used by every layout that shows it']
    },
    rows: {
      tone: '',
      icon: 'lines',
      one: 'row design',
      lead: 'Make one, and every leaderboard that uses it shows your rows.',
      adds: ['The driver widgets of one leaderboard line, placed once', 'Every driver then gets that row']
    },
    pictures: {
      tone: '',
      icon: 'paint',
      one: 'picture set',
      lead: 'Make one, and those widgets show your own pictures instead of the standard ones.',
      adds: ['A picture for every state, such as a yellow or a red flag', 'A live preview while you choose them']
    }
  };

  const LANE = ['#e5484d', '#4c9aff', '#f2b705', '#3ecf8e'];
  function pictureHtml(p: Picture) {
    if (p.kind === 'bars')
      return `<div class="ec-bars">${p.rows
        .map(
          ([lane, v, low]) =>
            `<div class="ec-bar${low ? ' low' : ''}"><span style="--l:${LANE[(lane - 1) % 4]}">Lane ${lane}</span><i><b style="width:${Math.max(0, Math.min(100, v))}%"></b></i><em>${v}${esc(p.unit)}</em></div>`
        )
        .join('')}</div>`;
    if (p.kind === 'chips')
      return `<div class="ec-chips">${p.rows
        .map(([lane, t, tone]) => `<div class="ec-chiprow"><span style="--l:${LANE[(lane - 1) % 4]}">Lane ${lane}</span><em class="${esc(tone || '')}">${esc(t)}</em></div>`)
        .join('')}</div>`;
    return `<div class="ec-strip">${p.steps.map((s, i) => `<span class="${s === 'Rain' ? 'on' : ''}">${esc(s)}</span>${i < p.steps.length - 1 ? '<i>›</i>' : ''}`).join('')}</div>`;
  }

  // the card: k = a key of KINDS; o.proxy = the id of the page's own New button (the card's button clicks it); o.starts: show the ready-made starts
  function html(k: string, o: { proxy: string; starts?: boolean }) {
    const d = KINDS[k];
    if (!d) return '';
    const starts = o.starts && d.starts ? d.starts : [];
    const word = d.one[0].toUpperCase() + d.one.slice(1);
    return `<section class="ec ${esc(d.tone)}${d.picture ? '' : ' ec-one'}" data-ec="${esc(k)}" aria-label="No ${esc(d.one)} yet"><div class="ec-card"><div class="ec-l"><span class="ec-tile">${icon(d.icon, 24)}</span><h3>No ${esc(d.one)} yet</h3><p>${esc(d.lead)}</p><ul class="ec-adds">${d.adds
      .map(a => `<li>${tick}<span>${esc(a)}</span></li>`)
      .join('')}</ul><button type="button" class="btn primary" data-ec-proxy="${esc(o.proxy)}">${icon('plus', 15)}New ${esc(d.one)}</button></div>${
      d.picture
        ? `<div class="ec-r"><span class="ec-eye">On the race screen</span>${pictureHtml(d.picture)}${d.caption ? `<small>${esc(d.caption)}</small>` : ''}</div>`
        : ''
    }</div>${
      starts.length
        ? `<div class="ec-starts"><span class="ec-eye">Or start from a ready-made ${esc(d.one)}</span><div class="ec-srow">${starts
            .map(
              (s, i) =>
                `<button type="button" class="ec-start" data-ec-start="${i}" aria-label="${esc(word)}: ${esc(s.name)}. Opens the New ${esc(d.one)} form filled in."><b>${esc(s.name)}</b><small>${esc(s.say)}</small><span>Use and edit</span></button>`
            )
            .join('')}</div></div>`
        : ''
    }</section>`;
  }
  // the values of a ready-made start (a copy: the form may change it)
  const startOf = (k: string, i: number) => {
    const s = KINDS[k] && KINDS[k].starts && KINDS[k].starts![i];
    return s ? JSON.parse(JSON.stringify(s.values)) : null;
  };
  // the card's button clicks the page's own New button, wherever the card is (the page draws the card again and again: one listener for all)
  if (typeof document !== 'undefined' && document.addEventListener)
    document.addEventListener('click', ev => {
      const t = ev.target as Element | null,
        b = t && t.closest ? (t.closest('[data-ec-proxy]') as HTMLElement | null) : null;
      if (!b) return;
      const real = document.getElementById(b.dataset.ecProxy || '');
      if (real && real !== b) (real as HTMLButtonElement).click();
    });

  const api = { KINDS, html, startOf, pictureHtml };
  root.EmptyCard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EmptyCard: typeof EmptyCardLib;
