// Generates renderer/widgetborrow.css: every touch of a widget theme (widgetthemes.css, allinone.css) for a widget of any theme, Classic
// too, that switched it on as a touch "from another theme" (the class wt-b-<theme>-<touch>; widgetthemes.ts classOf). Run after changing a
// touch's look: node tools/node-ts.cts tools/gen-borrowed-css.cts (tests/widgetborrow.test.ts checks the file is up to date).
const fs = require('fs'),
  path = require('path');
const ROOT = path.resolve(__dirname, '..');
const WT = require(path.join(ROOT, 'renderer/widgetthemes.js'));
const THEMES: string[] = WT.THEMES.map((t: [string, string]) => t[0]).filter(Boolean);
const touchesOf = (t: string): string[] => (WT.EXTRAS[t] || []).map((x: [string]) => x[0]);
// the custom properties a borrowed touch may not bring: they belong to the widget's own theme (its fonts, weight, alignment, shadow)
const KEEP_OWN = new Set([
  ...['--wt-font', '--wt-title-font', '--wt-weight', '--wt-style', '--wt-justify', '--wt-align', '--wt-shadow'],
  ...['--panel', '--ink', '--muted', '--line', '--accent'] // (the theme's colours of a place or a state: the widget keeps its own)
]);

// a small CSS reader: comments out, then top-level rules and @-blocks (an @media block is read inside; @keyframes are left alone)
type Block = { at?: string; sel?: string; body: string; inner?: Block[] };
function blocks(css: string): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const head = css.slice(i, open).trim();
    let depth = 1,
      j = open + 1;
    while (j < css.length && depth) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') depth--;
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    if (head.startsWith('@')) out.push(/^@media/.test(head) ? { at: head, body, inner: blocks(body) } : { at: head, body });
    else out.push({ sel: head, body });
    i = j;
  }
  return out;
}
// a selector list split at its top-level commas
function split(sel: string): string[] {
  const out: string[] = [];
  let depth = 0,
    cur = '';
  for (const ch of sel) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// dark text on a light surface, white on a dark one
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? '#1d2a44' : '#ffffff';
}
const themeRe = new RegExp(`\\.wt-(${THEMES.join('|')})(?![\\w-])`);
function borrowRule(b: Block): string {
  const touchRules: string[] = [],
    varRules: string[] = [];
  for (const s of split(b.sel!)) {
    if (/wt-canvas-|\.rrow-wt-/.test(s)) continue; // (the page and the leaderboard rows of a theme stay that theme's)
    // (a touch named only inside :not() is a rule for the widgets WITHOUT it: the theme's own rule, not one to borrow)
    const bare = s.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ''),
      tm = s.match(themeRe),
      touches = [...bare.matchAll(/\.wt-x-([a-z0-9]+)/g)].map(m => m[1]);
    if (!touches.length && /\.wt-x-/.test(s)) continue;
    if (touches.length) {
      const themes = tm ? [tm[1]] : THEMES.filter(t => touches.every(k => touchesOf(t).includes(k)));
      for (const t of themes) {
        if (!touches.every(k => touchesOf(t).includes(k))) continue;
        let x = (tm ? s.replace(themeRe, '') : s).replace(/\.wt(?![\w-])/g, ''); // (no .wt: a Classic widget can borrow too)
        x = x.replace(/\.wt-x-([a-z0-9]+)/g, (_, k) => `.wt-b-${t}-${k}.wt-b-${t}-${k}`); // (twice: as specific as the theme's own rule)
        touchRules.push(x);
      }
    } else if (tm && /^\.lw/.test(s) && !/[\s>+~]/.test(s)) varRules.push(s.replace(themeRe, `.wtb-${tm[1]}`)); // (on the widget itself only: what is inside it keeps its own theme's look)
  }
  let css = '';
  if (touchRules.length) {
    let body = b.body.trim();
    // (the value's text colour stays the widget's own: a theme's colour is made for its own surface)
    if (touchRules.every(r => />\s*\.lw-val$/.test(r))) body = body.replace(/(^|;)\s*color\s*:[^;]*/g, '$1');
    // (a surface of the theme brings a text colour that reads on it, when the rule sets none)
    const panel = body.match(/--panel\s*:\s*(#[0-9a-f]{6})/i);
    if (panel && !/--ink\s*:/.test(body)) body += `;--ink:${inkOn(panel[1])}!important`;
    body = body.replace(/^;+|;;+/g, m => (m.startsWith(';;') ? ';' : ''));
    if (body.trim()) css += `${touchRules.join(',')}{${body}}\n`;
  }
  if (varRules.length) {
    const vars = b.body
      .split(';')
      .map(d => d.trim())
      .filter(d => /^--[\w-]+\s*:/.test(d) && !KEEP_OWN.has(d.split(':')[0].trim()));
    // (the leader's word belongs to the LEADER touch: a widget that borrows another touch keeps its own theme's word)
    const word = vars.filter(d => d.startsWith('--wt-leader')),
      rest = vars.filter(d => !d.startsWith('--wt-leader'));
    if (rest.length) css += `${varRules.join(',')}{${rest.join(';')}}\n`;
    if (word.length)
      css += `${varRules.map(v => v.replace(/\.wtb-([a-z]+)/, (_, t) => `.wt-b-${t}-leader.wt-b-${t}-leader`)).join(',')}{${word.join(';')}}\n`;
  }
  return css;
}
function borrow(list: Block[]): string {
  let css = '';
  for (const b of list) {
    if (b.inner) {
      const inner = borrow(b.inner);
      if (inner) css += `${b.at}{\n${inner}}\n`;
    } else if (b.sel) css += borrowRule(b);
  }
  return css;
}
function generate(): string {
  let css =
    '/* GENERATED by tools/gen-borrowed-css.cts from widgetthemes.css and allinone.css: do not edit by hand.\n' +
    '   The touches of the widget themes for a widget of any theme (Classic too) that switched them on as a touch from another theme:\n' +
    '   .wt-b-<theme>-<touch> (the rule of the theme with the theme class taken out), and .wtb-<theme> for the colours and sizes the\n' +
    "   touches of that theme are drawn with (its custom properties, but not the widget's own fonts, weight, alignment and shadow). */\n";
  for (const f of ['widgetthemes.css', 'allinone.css'])
    css += `/* ---- from ${f} */\n` + borrow(blocks(fs.readFileSync(path.join(ROOT, 'renderer', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
  return css;
}
module.exports = { generate };
if (require.main === module) {
  fs.writeFileSync(path.join(ROOT, 'renderer/widgetborrow.css'), generate());
  console.log('renderer/widgetborrow.css written');
}
