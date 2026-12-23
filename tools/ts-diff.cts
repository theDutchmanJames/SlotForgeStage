'use strict';
// node tools/ts-diff.cts [revision]: for every .ts file that was a .js file at that revision (default HEAD), the old JavaScript and the TypeScript with its
// types stripped, compared as parsed code (the syntax tree: spacing, comments and extra parentheses do not count, a change of precedence does). A renderer
// file converted in phase 2 gets a wrapper (const XLib = (function ...)(...) and return api;): the comparison takes that out first, so "same code" means
// nothing else changed. Otherwise the tokens that differ are listed (docs/typescript-plan.md).
const fs = require('node:fs'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process'),
  espree = require('espree'),
  strip = require('./quiet-strip.cts');
const root = path.join(__dirname, '..'),
  rev = process.argv[2] || 'HEAD';
const OPTS = { ecmaVersion: 'latest', sourceType: 'script' };
// the syntax tree without positions
const tree = (src: string) =>
  JSON.parse(
    JSON.stringify(espree.parse(src, OPTS), (k, v) =>
      k === 'start' || k === 'end' || k === 'range' || k === 'loc' ? undefined : typeof v === 'bigint' ? v + 'n' : v
    )
  );
// the phase 2 wrapper taken out: const XLib = (function (root) { ... return api; })(...) (or return api_; any plain name); declare var X (stripped already) -> (function ...)(...);
function unwrap(ast: { body: SF.EspreeNode[] }) {
  ast.body = ast.body.map((n: SF.EspreeNode) => {
    const d = n.type === 'VariableDeclaration' && n.declarations.length === 1 ? n.declarations[0] : null;
    if (!d || !/Lib$/.test(d.id.name || '') || !d.init || d.init.type !== 'CallExpression') return n;
    const fn = d.init.callee,
      body = fn && fn.body && fn.body.body,
      last = body && body[body.length - 1];
    if (!last || last.type !== 'ReturnStatement' || !last.argument || last.argument.type !== 'Identifier') return n; // (return api; or another name: a name has no side effects)
    body.pop();
    return { type: 'ExpressionStatement', expression: d.init };
  });
  return ast;
}
const toks = (src: string) =>
  espree
    .tokenize(src, OPTS)
    .map((t: { value: string }) => t.value)
    .filter((v: string) => v !== '(' && v !== ')');
function diff(a: string[], b: string[]) {
  const n = a.length,
    m = b.length,
    dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0,
    j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) (i++, j++);
    else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) out.push('+' + b[j++]);
    else out.push('-' + a[i++]);
  }
  return out;
}
const git = (args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
// (also the files that are not added to git yet)
const files = [
  ...new Set([
    ...git(['ls-files', '*.ts', '*.cts']).split('\n'),
    ...git(['ls-files', '--others', '--exclude-standard', '*.ts', '*.cts']).split('\n')
  ])
].filter(f => f && !/\.d\.(c|m)?ts$/.test(f) && !f.startsWith('types/'));
// (a revision that does not exist is an error, not "nothing to compare")
try {
  git(['rev-parse', '--verify', '--quiet', rev + '^{commit}']);
} catch {
  console.error('No such revision: ' + rev);
  process.exit(2);
}
let shown = 0,
  changed = 0;
for (const f of files.sort()) {
  const was = f.replace(/\.ts$/, '.js').replace(/\.cts$/, '.cjs');
  let old;
  try {
    old = git(['show', `${rev}:${was}`]);
  } catch {
    // (the files of main/ were in the project root before)
    if (was.startsWith('main/'))
      try {
        old = git(['show', `${rev}:${was.slice(5)}`]);
      } catch {}
    if (old === undefined) continue; // (not a .js file at that revision: a new file)
  }
  const now = strip(fs.readFileSync(path.join(root, f), 'utf8'), { mode: 'strip' });
  const same = JSON.stringify(tree(old)) === JSON.stringify(unwrap(tree(now)));
  if (same) console.log(`${f}: same code (only the wrapper)`);
  else {
    changed++;
    const d = diff(toks(old), toks(now));
    console.log(`${f}: CHANGED: ${d.length ? d.join(' ') : '(only parentheses: a change of precedence, look at it)'}`);
  }
  shown++;
}
if (!shown) console.log(`No .ts file was a .js file at ${rev}.`);
if (changed) process.exitCode = 1;
