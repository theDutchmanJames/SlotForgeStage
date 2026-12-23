// The printed pages of report.ts: the racing rules of the club, and the QR code of the live race.
const { qrHtml, rulesHtml, CREDIT } = require('../renderer/report.js');
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
{ const h = rulesHtml({ title: 'Club <Rules>', html: '<h2>Safety</h2><ul><li><b>No</b> pushing</li></ul><script>x()</script><font color="#ff0000" size="5">Red</font>' });
  ok('the rules page has the title and the formatting', h.includes('<title>Club &lt;Rules&gt;</title>') && h.includes('<h2>Safety</h2>') && h.includes('<li><b>No</b> pushing</li>') && h.includes('size="5"'));
  ok('the printed rules have no credit at all (it is only on the screen)', !h.includes('credit') && !h.includes('theDutchmanJames') && !h.includes('Claude') && !h.includes('special thanks') && CREDIT.every((l: string) => !h.includes(l.slice(0, 20))));
  ok('unsafe things in the rules never reach the printed page', !h.includes('<script'));
  ok('the credit text on the screen is exactly as asked', CREDIT.join('\n') === ["This App has been made by theDutchmanJames, Codex & Claude.","Special thanks to Bjorn and Joanne and the members of:","@SlotForum.com: Kevan, Roguejackal, Jivko, Dangermouse, beardy56, DeanJ, pfuetze,","Slotranger, Angelsoft, Gripping Pneus, Steve-E-D, martincheman and many more!"].join('\n')); }
{ const rules = rulesHtml({ title: 'Rules', html: '<h2>Safety</h2>' });
  ok('the rules are the club page: the head without the wordmark', rules.includes('<span class="rp-k">Racing rules</span>') && rules.includes('.body h2 {') && !rules.includes('SF-PDF-WORDMARK'));
  const qr = qrHtml({ title: 'Live', url: 'http://x', svg: '<svg></svg>', mono: true });
  ok('the QR page: the code in a card, three steps, Monochrome', qr.includes('<span class="rp-k">Live race</span>') && qr.includes('class="qr-card"') && qr.includes('class="qr-steps"') && qr.includes('<body class="pdf-mono">'));
  ok('...in Colour when it is not Monochrome', qrHtml({ title: 'Live', url: 'http://x', svg: '<svg></svg>' }).includes('<body class="pdf-colour">')); }
console.log(fails ? fails + ' REPORT TESTS FAILED' : 'ALL REPORT TESTS PASSED'); process.exit(fails ? 1 : 0);
