// (speed) No :has() rule on a widget styles the widget's value: `.lw:has(> .lw-val > .x) > .lw-val` makes the browser restyle the value of every widget on
// the page whenever a number changes. The rule looks at the value itself instead: `.lw > .lw-val.lw-val:has(> .x)` (the same weight).
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const DIR = path.join(__dirname, '../renderer');
const RULE = /:has\((?:[^()]|\([^()]*\))*\)[^{},]*>\s*\.lw-val(?![\w-])[^{},>\s]*\s*(?=[{,])/g;
assert.match('.lw:has(>.lw-val>.x)>.lw-val{a:b}', RULE);
RULE.lastIndex = 0;
assert.doesNotMatch('.lw>.lw-val.lw-val:has(>.x){a:b}', RULE);
const bad: string[] = [];
let seen = 0;
for (const f of fs.readdirSync(DIR).filter((x: string) => x.endsWith('.css'))) {
  const css = fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  seen += (css.match(/:has\(/g) || []).length;
  RULE.lastIndex = 0;
  for (const m of css.matchAll(RULE)) bad.push(f + ': ' + m[0]);
}
assert(seen > 100, 'the :has() rules were found (' + seen + ')');
assert.deepEqual(bad, [], 'a :has() rule on a widget styles its value: put the :has() on .lw-val itself\n' + bad.join('\n'));
console.log('ok   no :has() rule on a widget styles its value (' + seen + ' :has() rules)');
