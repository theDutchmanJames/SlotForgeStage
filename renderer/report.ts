// The pages to print: the QR code of the network address and the racing rules.
// Pure (it only returns HTML), so it can be tested without a screen; the app turns the HTML into a PDF.
const ReportLib = (function (root: any) {
  const RT = typeof module !== 'undefined' ? require!('./richtext.js') : root.RichText;
  const RR = typeof module !== 'undefined' ? require!('./racereport.js') : root.RaceReport; // (the look of a printed page)
  const esc = (s: string | number | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );

  // A page to print: the QR code of a network address, big enough to scan from a print on the wall
  function qrHtml({ title, url, svg, mono }: { title: string; url: string; svg: string; mono?: boolean }) {
    if (!RR)
      return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title></head><body><h1>${esc(title)}</h1><div class="qr">${svg}</div><p class="url">${esc(url)}</p></body></html>`;
    // (2.4.0) the page to pin on the wall: the head of the race report, the code large in a card with a checkered edge, the address, three steps
    const steps = ['Open the camera of your phone', 'Point it at the code', 'Follow the race live'];
    return RR.printDoc({
      title,
      mono,
      extra: `.qr-card { margin: 12mm auto 0; width: 158mm; padding: 6mm; border: 1pt solid var(--line); border-radius: 8pt; background: #fff; box-shadow: 0 0 0 3pt #fff, 0 0 0 5pt #15181d; }
      .qr { width: 146mm; height: 146mm; margin: 0 auto; } .qr svg { width: 100%; height: 100%; display: block; }
      .url { margin: 8mm 0 0; text-align: center; font: 700 17pt "SF Mono", "Roboto Mono", Consolas, monospace; word-break: break-all; }
      .qr-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; margin: 9mm 0 0; }
      .qr-steps div { display: flex; align-items: center; gap: 3mm; padding: 3mm 4mm; border: .8pt solid var(--line); border-left: 2.4pt solid var(--a); font-size: 10pt; font-weight: 600; }
      .qr-steps b { font: italic 700 20pt/1 "SF Barlow", "Barlow Condensed", "Arial Narrow", sans-serif; color: var(--a); }
      .small { margin: 6mm 0 0; text-align: center; font-size: 9pt; color: var(--mut); }`,
      body: `<main>${RR.head({ session: RR.today(), kicker: 'Live race', title, sub: 'Scan this code with your phone camera to follow the race live.', right: RR.mark })}
      <div class="qr-card"><div class="qr">${svg}</div></div><p class="url">${esc(url)}</p>
      <div class="qr-steps">${steps.map((t, i) => `<div><b>${i + 1}</b>${esc(t)}</div>`).join('')}</div>
      <p class="small">Your phone must be on the same wifi network as the timing computer.</p>
      <footer class="rp-foot"><span>Made with SlotForge Stage</span><span></span></footer></main>`
    });
  }

  // The credit under the racing rules on the screen (Racing Rules tab). It is not on the printed page: that is the club's own page.
  const CREDIT = [
    'This App has been made by theDutchmanJames, Codex & Claude.',
    'Special thanks to Bjorn and Joanne and the members of:',
    '@SlotForum.com: Kevan, Roguejackal, Jivko, Dangermouse, beardy56, DeanJ, pfuetze,',
    'Slotranger, Angelsoft, Gripping Pneus, Steve-E-D, martincheman and many more!'
  ];
  // The racing rules as a page to hand out: the club's own formatting and a clear title (no credit on it)
  function rulesHtml({ title, html, mono }: { title: string; html: string; mono?: boolean }) {
    // (2.4.0) the club's own page: the head of the race report without the wordmark, the club's formatting in the look of the app (no app credit on it)
    const body = `<main class="rl">${RR ? RR.head({ session: RR.today(), kicker: 'Racing rules', title, sub: '' }) : `<h1 class="title">${esc(title)}</h1>`}<div class="body">${RT.clean(html)}</div><footer class="rp-foot"><span>${esc(title)}</span><span></span></footer></main>`;
    const extra = `body { font-size: 10.5pt; line-height: 1.55; } .rl .rp-meta:empty { display: none; }
      .body { margin-top: 2mm; } .body h1, .body h2, .body h3 { margin: 1.1em 0 .35em; page-break-after: avoid; font-family: "SF Barlow", "Barlow Condensed", "Arial Narrow", sans-serif; font-style: italic; font-weight: 700; text-transform: uppercase; letter-spacing: 0; color: #15181d; }
      .body h1 { font-size: 18pt; } .body h2 { font-size: 14pt; padding-left: 7pt; border-left: 3pt solid var(--a); } .body h3 { font-size: 11.5pt; }
      .body ul, .body ol { padding-left: 1.4em; } .body li { margin: .15em 0; } .body li::marker { color: var(--a); font-weight: 700; } .body li, .body p { page-break-inside: avoid; }
      .body blockquote { margin: .7em 0; padding: .4em .9em; border-left: 3pt solid var(--a); background: var(--soft); color: #333; } .body hr { border: 0; border-top: 1pt solid var(--line); margin: 1.2em 0; }
      .body table { border-collapse: collapse; width: 100%; font-size: 9.5pt; } .body th { text-align: left; font: 700 7pt "Segoe UI", Arial, sans-serif; letter-spacing: 1pt; text-transform: uppercase; color: var(--mut); border-bottom: 1pt solid #15181d; padding: 3pt 5pt; } .body td { border-bottom: .6pt solid var(--line); padding: 3pt 5pt; }`;
    if (!RR)
      return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page { size: A4; margin: 18mm; }${extra}</style></head><body>${body}</body></html>`;
    return RR.printDoc({ title, mono, extra: '@page { size: A4; margin: 14mm 16mm; }' + extra, body });
  }

  const api = {
    qrHtml,
    rulesHtml,
    CREDIT
  };
  root.Report = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Report: typeof ReportLib;
