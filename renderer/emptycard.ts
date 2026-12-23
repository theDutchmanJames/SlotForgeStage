// The Empty Card (2026-12 design review, SlotForgeRestyle.md "Empty Card"): what a list page shows while it has nothing in it: the kind on its tile, "No … yet",
// what the thing adds in a few lines, and the one red button. Pure: it builds HTML. The button clicks the page's own New button (data-ec-proxy), so every
// page keeps its own way of making one.
const EmptyCardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const esc = (s: string | number | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const icon = (name: string, size: number) => (root.Icons && root.Icons.svg ? root.Icons.svg(name, { size, stroke: 1.6 }) : '');
  const tick = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';

  type Kind = { icon: string; one: string; lead: string; adds: string[] };

  // ---- what each page says (from its Page Note and its form: nothing a system cannot do) ----
  const KINDS: Record<string, Kind> = {
    audio: {
      icon: 'say',
      one: 'audio set',
      lead: 'Make one, then choose it in a race setup to hear the race.',
      adds: ['A voice that calls the pairs, the red lights, the winners and a new No. 1', 'Your own sound files for any call', 'Racer names said or recorded']
    },
    pictures: {
      icon: 'paint',
      one: 'picture set',
      lead: 'Make one, and those widgets show your own pictures instead of the standard ones.',
      adds: ['An avatar for each lane, for a racer without a picture', 'A live preview while you choose them']
    }
  };

  // the card: k = a key of KINDS; o.proxy = the id of the page's own New button (the card's button clicks it)
  function html(k: string, o: { proxy: string }) {
    const d = KINDS[k];
    if (!d) return '';
    return `<section class="ec" data-ec="${esc(k)}" aria-label="No ${esc(d.one)} yet"><div class="ec-card"><div class="ec-l"><span class="ec-tile">${icon(d.icon, 24)}</span><h3>No ${esc(d.one)} yet</h3><p>${esc(d.lead)}</p><ul class="ec-adds">${d.adds
      .map(a => `<li>${tick}<span>${esc(a)}</span></li>`)
      .join('')}</ul><button type="button" class="btn primary" data-ec-proxy="${esc(o.proxy)}">${icon('plus', 15)}New ${esc(d.one)}</button></div></div></section>`;
  }
  // the card's button clicks the page's own New button, wherever the card is (the page draws the card again and again: one listener for all)
  if (typeof document !== 'undefined' && document.addEventListener)
    document.addEventListener('click', ev => {
      const t = ev.target as Element | null,
        b = t && t.closest ? (t.closest('[data-ec-proxy]') as HTMLElement | null) : null;
      if (!b) return;
      const real = document.getElementById(b.dataset.ecProxy || '');
      if (real && real !== b) (real as HTMLButtonElement).click();
    });

  const api = { KINDS, html };
  root.EmptyCard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EmptyCard: typeof EmptyCardLib;
