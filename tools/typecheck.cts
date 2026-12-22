'use strict';
// npm run typecheck: TypeScript checks the projects (docs/typescript-plan.md). Each has its own global scope: the main process (CommonJS, Node), the
// renderer (the scripts of renderer/index.html, one global scope) and the worker that makes the car pictures. Nothing is written: tools/build.cts strips the types.
const { spawnSync } = require('node:child_process'),
  path = require('node:path');
const root = path.join(__dirname, '..'),
  tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
const PROJECTS = ['tsconfig.main.json', 'tsconfig.renderer.json', 'tsconfig.worker.json', 'tsconfig.types.json', 'tsconfig.tools.json']; // (types: the shared types themselves, strictly)
let failed = 0;
for (const p of PROJECTS) {
  const r = spawnSync(process.execPath, [tsc, '-p', p, '--pretty', 'false'], { cwd: root, encoding: 'utf8' });
  const out = (r.stdout || '') + (r.stderr || '');
  if (r.status === 0) console.log('ok   ' + p);
  else {
    failed++;
    console.log('FAIL ' + p + '\n' + out.trim());
  }
}
if (failed) process.exit(1);
