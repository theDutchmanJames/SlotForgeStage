'use strict';
// TypeScript, phase 1 (docs/typescript-plan.md): the window.api that preload.js gives the page, made from preload.js so it never drifts from it.
// node tools/types-from-preload.cts writes types/renderer/api-generated.d.ts: every method with its parameter names and the channel it calls. A method
// is typed loosely here (any): types/renderer/api.d.ts types the ones that matter by hand on top of it, and later phases type the rest.
// tests/typescript.test.js checks the file is what this makes, and that every channel preload.js calls has a handler in the main process.
const fs = require('node:fs'),
  path = require('node:path'),
  espree = require('espree');
const root = path.join(__dirname, '..'),
  file = path.join(root, 'types', 'renderer', 'api-generated.d.ts');

// the methods of the api: [{ name, params: [name, optional], kind: 'invoke' | 'send' | 'other', channel }]
function methods(src: string) {
  const ast = espree.parse(src, { ecmaVersion: 'latest', sourceType: 'script', range: true });
  let obj = null as SF.EspreeRangeNode | null;
  const visit = (n: any) => {
    // any: a node or any value of one (the walk visits every field), read by name
    if (!n || typeof n !== 'object' || obj) return;
    if (
      n.type === 'CallExpression' &&
      n.callee.type === 'MemberExpression' &&
      n.callee.property.name === 'exposeInMainWorld' &&
      n.arguments[0] &&
      n.arguments[0].value === 'api'
    )
      obj = n.arguments[1];
    for (const k of Object.keys(n)) if (k !== 'range') Array.isArray(n[k]) ? n[k].forEach(visit) : visit(n[k]);
  };
  visit(ast);
  if (!obj || obj.type !== 'ObjectExpression') throw new Error("preload.js: no exposeInMainWorld('api', { ... })");
  const out = [];
  for (const p of obj.properties) {
    if (p.type !== 'Property' || p.computed) throw new Error('preload.js: the api has a member that is not a plain method');
    const name = p.key.name || p.key.value,
      fn = p.value;
    if (!/Function/.test(fn.type)) throw new Error(`preload.js: api.${name} is not a function`);
    const params = fn.params.map((q: SF.EspreeRangeNode, i: number) => {
      if (q.type === 'Identifier') return [q.name, false];
      if (q.type === 'AssignmentPattern' && q.left.type === 'Identifier') return [q.left.name, true];
      if (q.type === 'RestElement' && q.argument.type === 'Identifier') return ['...' + q.argument.name, false];
      return ['arg' + i, false];
    });
    let kind = 'other',
      channel = '';
    const body = fn.body;
    if (body.type === 'CallExpression') {
      const c = body.callee,
        callee = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' ? (c.object.name || '') + '.' + c.property.name : '';
      const lit = (i: number) => (body.arguments[i] && body.arguments[i].type === 'Literal' ? body.arguments[i].value : '');
      if (callee === 'call' || callee === 'catalogueCall' || callee === 'ipcRenderer.invoke') ((kind = 'invoke'), (channel = lit(0)));
      else if (callee === 'editorSave') ((kind = 'invoke'), (channel = lit(1)));
      else if (callee === 'ipcRenderer.send') ((kind = 'send'), (channel = lit(0)));
    }
    out.push({ name, params, kind, channel });
  }
  return out;
}

// the methods the page already treats as maybe missing (a phone or a second screen gets a smaller api, renderer/webapi.js; a test has none): it checks
// for them before calling (api.x && ..., api.x ? ... , api.x?.(...), if (api.x), if (!api.x), typeof api.x). Those are optional in the types, so the
// check is needed and is not "always true".
function guarded() {
  const set = new Set(),
    dir = path.join(root, 'renderer');
  const files = fs
    .readdirSync(dir, { recursive: true })
    .map(String)
    .filter((f: string) => /\.(js|ts)$/.test(f) && !/^(fonts|assets|avatars)[\/]/.test(f));
  const patterns = [
    /\bapi\.(\w+)\s*&&/g,
    /\bapi\.(\w+)\s*\?(?![.?])/g,
    /\bapi\.(\w+)\?\.\(/g,
    /\bif\s*\(\s*!?\s*api\.(\w+)\s*\)/g,
    /!api\.(\w+)\s*(?:\|\||\)|&&)/g,
    /\btypeof\s+api\.(\w+)/g
  ];
  for (const f of files.sort()) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const re of patterns) for (const m of src.matchAll(re)) set.add(m[1]);
  }
  set.delete('web');
  return set;
}
// the methods the phone's api has (renderer/webapi.ts, TypeScript since phase 4: window.api = { ... }), read as the JavaScript it becomes
function webMethods() {
  const ts = path.join(root, 'renderer', 'webapi.ts'),
    src = fs.existsSync(ts)
      ? require('./quiet-strip.cts')(fs.readFileSync(ts, 'utf8'), { mode: 'strip' })
      : fs.readFileSync(path.join(root, 'renderer', 'webapi.js'), 'utf8'),
    ast = espree.parse(src, { ecmaVersion: 'latest', sourceType: 'script' }),
    names = new Set();
  const visit = (n: any) => {
    // any: a node or any value of one (the walk visits every field), read by name
    if (!n || typeof n !== 'object') return;
    if (
      n.type === 'AssignmentExpression' &&
      n.left.type === 'MemberExpression' &&
      n.left.object.name === 'window' &&
      n.left.property.name === 'api' &&
      n.right.type === 'ObjectExpression'
    )
      for (const p of n.right.properties) if (p.type === 'Property' && !p.computed) names.add(p.key.name || p.key.value);
    for (const k of Object.keys(n)) Array.isArray(n[k]) ? n[k].forEach(visit) : visit(n[k]);
  };
  visit(ast);
  if (names.size < 5) throw new Error('renderer/webapi.js: no window.api = { ... }');
  return names;
}
// optional in the types: the page checks for it, and a phone does not have it
function optional() {
  const web = webMethods();
  return new Set([...guarded()].filter(n => !web.has(n)));
}

function render(list: ReturnType<typeof methods>, optional = new Set()) {
  const out = [];
  out.push(
    '// Made by tools/types-from-preload.cts from preload.js and the renderer: do not change it by hand (run node tools/types-from-preload.cts after a change).'
  );
  out.push(
    '// Every method of window.api, typed loosely (any) until it is typed by hand in api.d.ts (docs/typescript-plan.md, phase 1). A method the page'
  );
  out.push('// checks for before it calls it is optional (?): a phone or a second screen has a smaller api (renderer/webapi.js).');
  out.push('declare namespace SF {');
  out.push(
    "  interface ApiGenerated { // any: untrusted IPC payload (a method not typed by hand yet in api.d.ts: what it sends goes to main as it is, and its answer is main's)"
  );
  for (const m of list) {
    const params = m.params
      .map(([n, opt]: [string, boolean]) => (n.startsWith('...') ? `${n}: any[]` : `${n}${opt ? '?' : ''}: any`))
      .join(', ');
    const ret = m.kind === 'invoke' ? 'Promise<any>' : m.kind === 'send' ? 'void' : 'any';
    if (m.channel) out.push(`    /** ${m.kind === 'send' ? 'sends' : 'asks'} '${m.channel}' */`);
    out.push(`    ${m.name}${optional.has(m.name) ? '?' : ''}(${params}): ${ret};`);
  }
  out.push('  }');
  out.push('}');
  return out.join('\n') + '\n';
}

// the channels preload.js uses, by kind: invoke (an answer is awaited: the main process must handle it) and send (no answer: the main process must
// listen with on or once). Every route counts, also outside the api object.
function channels(preloadSrc: string) {
  const invoke = new Set(),
    send = new Set();
  for (const m of preloadSrc.matchAll(/\b(?:call|catalogueCall|ipcRenderer\.invoke)\(\s*'([^']+)'/g)) invoke.add(m[1]);
  for (const m of preloadSrc.matchAll(/\beditorSave\(\s*'[^']*',\s*'([^']+)'/g)) invoke.add(m[1]);
  for (const m of preloadSrc.matchAll(/\bipcRenderer\.send\(\s*'([^']+)'/g)) send.add(m[1]);
  return { invoke, send };
}
// the channels the main process answers (handle) and listens to (on, once)
function handled() {
  const handle = new Set(),
    on = new Set();
  const dir = path.join(root, 'main');
  for (const f of fs.readdirSync(dir).filter((f: string) => /\.(c?js|c?ts)$/.test(f))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/\b(?:ipcMain|bulkAccess)\.handle\(\s*'([^']+)'/g)) handle.add(m[1]);
    for (const m of src.matchAll(/\bipcMain\.(?:on|once)\(\s*'([^']+)'/g)) on.add(m[1]);
    // pluginipc and packipc name their channels with a prefix: handle('list', ...) is 'plugins:list' / 'packs:list' (an ipcMain.handle)
    const prefix = ({ pluginipc: 'plugins:', packipc: 'packs:' } as Record<string, string>)[f.replace(/\.(c?js|c?ts)$/, '')];
    if (prefix) for (const m of src.matchAll(/(?<![.\w])handle\(\s*'([^']+)'/g)) handle.add(prefix + m[1]);
  }
  return { handle, on };
}

module.exports = { methods, render, channels, handled, guarded, webMethods, optional, file };
if (require.main === module) {
  const text = render(methods(fs.readFileSync(path.join(root, 'main', 'preload.js'), 'utf8')), optional());
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  console.log('types/renderer/api-generated.d.ts: ' + (text.match(/^    \w+\(/gm) || []).length + ' methods');
}
