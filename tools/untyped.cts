'use strict';
// A TypeScript file as the JavaScript it was written as (docs/typescript-plan.md, phases 4 to 6): the type text taken out, not blanked as the
// build does, and the parentheses that only a type needed taken out with it: `(d: any) =>` reads `d =>`, `(x as any).y` reads `x.y`,
// `({ a } as any)[k]` reads `{ a }[k]` (where the language allows it). Every line stays where it was; columns move.
// tools/ts-sources.cts gives this to whoever reads a converted file by its old .js name as text (the tests that check how the code is wired),
// and tests/source.cts to code(). (The code is formatted with arrowParens "avoid": a lone parameter had no parentheses.)
// The result always parses to the same code as the build's blanked output (checked over every file when it changed).
//   require('./untyped.cts')(tsText) -> the JavaScript text
const strip = require('./quiet-strip.cts');
const TAIL = 400; // (the checks look at the end of what is written so far: a bounded tail keeps a long file linear)
module.exports = function untyped(ts: string): string {
  const blank: string = strip(ts, { mode: 'strip' });
  const out: string[] = []; // written so far, in pieces
  let i = 0;
  // (only the last pieces are looked at or changed: the work per step stays small however long the file is)
  const tail = () => {
    let s = '';
    for (let k = out.length - 1; k >= 0 && s.length < TAIL; k--) s = out[k] + s;
    return s.slice(-TAIL);
  };
  const dropEnd = (n: number) => {
    while (n > 0 && out.length) {
      const last = out[out.length - 1];
      if (last.length <= n) {
        n -= last.length;
        out.pop();
      } else {
        out[out.length - 1] = last.slice(0, last.length - n);
        n = 0;
      }
    }
  };
  const trimEndSpaces = () => {
    while (out.length) {
      const last = out[out.length - 1].replace(/ +$/, '');
      if (last) {
        out[out.length - 1] = last;
        return;
      }
      out.pop();
    }
  };
  // a call's or a control statement's own parentheses before this point: `f(`, `if (`, `x)(` ... (not a wrapper we may take away)
  const callBefore = (lead: string) =>
    /[\w$)\]]\s*$/.test(lead) && !/\b(?:async|return|typeof|await|void|in|of|case|delete|throw|yield|new|else|do)\s*$/.test(lead);
  while (i < ts.length) {
    if (ts[i] === blank[i]) {
      let k = i;
      while (k < ts.length && ts[k] === blank[k]) k++;
      out.push(ts.slice(i, k));
      i = k;
      continue;
    }
    // [i, j): type text, which the stripper blanked: up to the last changed character before the blanks end (`: any` holds a space of its own)
    let j = i + 1;
    for (let k = i; k < ts.length && blank[k] === ' '; k++) if (ts[k] !== ' ') j = k + 1;
    const t = tail(),
      wrapped = /\(([A-Za-z_$][\w$.]*)\s*$/.exec(t),
      lead = wrapped ? t.slice(0, -wrapped[0].length) : '';
    // (not when the type ran over lines: `(s: {⏎…⏎}) =>` keeps its parentheses, as a line break may not come before `=>`, and the lines stay)
    if (wrapped && !wrapped[0].includes('\n') && !callBefore(lead) && /^\)(\s*=>|[.[(])/.test(ts.slice(j, j + 8))) {
      dropEnd(wrapped[0].length);
      out.push((/[\w$]$/.test(lead) ? ' ' : '') + wrapped[1]); // (d: any) => -> d =>; (x as any).y -> x.y; async (d: any) => -> async d =>
      i = j + 1;
      continue;
    }
    // ({ a: 1 } as any)[k] -> { a: 1 }[k]; ([x] as any[]).map -> [x].map: the parentheses around a cast literal
    const end = t.replace(/\s+$/, ''),
      // (the closing parenthesis may be on a later line when a formatter wrapped the cast: `(⏎  { … } as T⏎)[k]`; its line breaks stay)
      closing = /^\s*\)[.[(]/.exec(ts.slice(j, j + 200));
    if (/[}\]]$/.test(end) && closing) {
      const close = end[end.length - 1],
        open = close === '}' ? '{' : '[';
      let depth = 0,
        k = end.length - 1;
      for (; k >= 0; k--) {
        if (end[k] === close) depth++;
        else if (end[k] === open && --depth === 0) break;
      }
      const p = k > 0 ? end.slice(0, k).replace(/\s+$/, '') : '',
        before = p.slice(0, -1);
      // (not where the language needs them: an arrow's body `=> ({ ... })[k]`, a statement that starts with them (after ; { } ) : else do, or
      // the start), where `{` would open a block; not a call's own parentheses: f({ a } as T).b)
      const needed = /(=>|[;{}):]|\b(?:else|do)|^)\s*$/.test(before) || callBefore(before);
      if (k > 0 && p.endsWith('(') && !needed) {
        const whole = out.join(''),
          trimmed = whole.replace(/\s+$/, ''),
          litStart = trimmed.length - (end.length - k), // where the literal starts in the whole text
          parenAt = whole.lastIndexOf('(', litStart - 1);
        const breaks = (s: string) => s.replace(/[^\n]/g, ''); // (the line breaks of the text taken out: every line stays where it was)
        const gap = closing[0].slice(0, -2); // (what comes between the type and the closing parenthesis)
        out.splice(
          0,
          out.length,
          // (and the line breaks after the literal: a type over several lines, `as Record<⏎ string,⏎ string⏎>`, left its own there)
          whole.slice(0, parenAt) +
            breaks(whole.slice(parenAt + 1, litStart)) +
            trimmed.slice(litStart) +
            breaks(whole.slice(trimmed.length)) +
            breaks(gap)
        );
        i = j + gap.length + 1;
        continue;
      }
    }
    if (/^[),\]}]/.test(ts.slice(j, j + 1))) trimEndSpaces(); // (f(e as T) -> f(e), not f(e ))
    i = j;
  }
  return out.join('');
};
