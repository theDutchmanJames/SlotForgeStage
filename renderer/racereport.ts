// The look of a printed page (the QR code and the racing rules, report.ts): SlotForge on white paper, in colour or in Monochrome. Pure: it only builds HTML.
const RaceReportLib = (function (root: any) {
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );

  function head({
    session,
    label: _label,
    dateText: _dateText,
    kicker,
    title,
    sub,
    right
  }: {
    session?: SF.Session | null;
    label?: string;
    dateText?: string;
    kicker: string;
    title: string;
    sub: string;
    right?: string;
  }) {
    const d: any = session && session.date ? new Date(session.date) : null; // any: a Date or null (isNaN of a Date: its time)
    return `<header class="rp-head"><div class="rp-ht"><span class="rp-k">${esc(kicker)}</span><h1>${esc(title)}</h1><p class="rp-meta">${sub}</p></div><div class="rp-hr">${right || ''}${
      d && !isNaN(d)
        ? `<span class="rp-date"><b>${d.getDate()}</b><small>${esc(d.toLocaleString('en-GB', { month: 'short' }))} ${d.getFullYear()}</small></span>`
        : ''
    }</div></header><div class="rp-check" aria-hidden="true"></div>`;
  }

  // ---- the style sheet: SlotForge on paper. --a the accent, Monochrome sets them all to black and grey ----
  function css(mono?: boolean) {
    return `/*SF-PDF-FONTS*/
      @page { size: A4; margin: 10mm 11mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { margin: 0; color: #15181d; font: 8.6pt/1.35 "Segoe UI", Arial, Helvetica, sans-serif; --a: #e5484d; --line: #d9dde3; --soft: #f5f6f8; --mut: #6b7280; }
      ${
        mono
          ? `body { --a: #15181d; --soft: #fff; }
      .rp-check { opacity: .55; } .rp-mark svg * { fill: #15181d !important; }`
          : ''
      }
      h1, h2, .rp-k, .rp-date b { margin: 0; }
      h1 { font: italic 700 25pt/1 "SF Barlow", "Barlow Condensed", "Bahnschrift SemiCondensed", "Arial Narrow", sans-serif; text-transform: uppercase; letter-spacing: -.2pt; }
      h2 { font: 700 7pt/1.2 "Segoe UI", Arial, sans-serif; letter-spacing: 1.4pt; text-transform: uppercase; color: var(--mut); margin: 0 0 5pt; }
      .rp-k { display: block; font: 700 6.8pt/1.2 "Segoe UI", Arial, sans-serif; letter-spacing: 1.6pt; text-transform: uppercase; color: var(--a); margin-bottom: 3pt; }
      .rp-meta { margin: 4pt 0 0; color: #3d434c; font-size: 8.6pt; }
      /* the head of a page */
      .rp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 14pt; padding: 0 0 7pt; border-top: 3pt solid var(--a); padding-top: 8pt; }
      .rp-hr { display: flex; align-items: center; gap: 10pt; }
      .rp-date { display: grid; place-items: center; width: 40pt; height: 40pt; border: 1pt solid var(--line); border-radius: 6pt; background: var(--soft); line-height: 1; }
      .rp-date b { font: italic 700 18pt/1 "SF Barlow", "Barlow Condensed", "Arial Narrow", sans-serif; } .rp-date small { font-size: 6.5pt; letter-spacing: .8pt; text-transform: uppercase; color: var(--mut); }
      .rp-mark svg { display: block; height: 11pt; width: auto; }
      .rp-head .rp-mark svg { height: 14pt; }
      .rp-check { height: 5pt; margin: 0 0 9pt; background: repeating-conic-gradient(#15181d 0 25%, #fff 0 50%) 0 0 / 5pt 5pt; opacity: .85; }
      .rp-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 10pt; padding-top: 5pt; border-top: .8pt solid var(--line); font-size: 7pt; color: var(--mut); }
    `;
  }
  // a page: the style sheet, Colour or Monochrome, portrait or landscape, and the print's own rules (extra)
  function printDoc({
    title,
    mono,
    landscape,
    body,
    extra = ''
  }: {
    title: string;
    mono?: boolean;
    landscape?: boolean;
    body: string;
    extra?: string;
  }) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
      ${css(mono)}
      ${landscape ? '@page { size: A4 landscape; margin: 10mm 12mm; }' : ''}
      ${extra}
    </style></head><body class="${mono ? 'pdf-mono' : 'pdf-colour'}">${body}</body></html>`;
  }
  const mark = '<span class="rp-mark"><!--SF-PDF-WORDMARK--></span>';
  const today = () => ({ date: new Date().toISOString() });

  const api = {
    printDoc,

    mark,
    today,

    head,

    css
  };
  root.RaceReport = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceReport: typeof RaceReportLib;
