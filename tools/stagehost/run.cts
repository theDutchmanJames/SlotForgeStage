'use strict';
// npm run stagetest (node tools/node-ts.cts tools/stagehost/run.cts): the host test of the SlotForge Stage sketch (firmware/SlotForgeStage). Builds
// tools/stagehost/test.cpp, which runs the sketch's logic (stage_core.h) against a fake board, once as a Mega, once as an Uno / Nano and once as an ESP32,
// and runs it. It checks the logic and the protocol, not the board files (board_*.h). Needs a desktop g++ or clang++, or on Windows the C++ build tools of
// Visual Studio; without one it prints SKIPPED and exits 0. (The real sketch is built for the boards by npm run stage:compile, with arduino-cli.)
const { spawn, spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const root = path.join(__dirname, '..', '..'),
  sketch = path.join(root, 'firmware', 'SlotForgeStage');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfstage-host-'));
const clean = () => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    /* the temp folder stays */
  }
};
const ok = (c: string, args: string[]) => {
  const r = spawnSync(c, args);
  return !r.error && r.status === 0;
};
let failed = false;

// Visual Studio's compiler works only with the environment its own script sets: that script is run once and what it set is kept
function visualStudio(): NodeJS.ProcessEnv | null {
  if (process.platform !== 'win32') return null;
  const where = path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  if (!fs.existsSync(where)) return null;
  const found = spawnSync(
    where,
    ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'],
    { encoding: 'utf8' }
  );
  const vars = path.join(String(found.stdout || '').trim(), 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
  if (!String(found.stdout || '').trim() || !fs.existsSync(vars)) return null;
  const script = path.join(dir, 'env.cmd');
  fs.writeFileSync(script, `@call "${vars}" >nul\r\n@set\r\n`);
  const set = spawnSync('cmd.exe', ['/d', '/c', script], { encoding: 'utf8' });
  if (set.status !== 0) return null;
  const env: NodeJS.ProcessEnv = {};
  for (const l of String(set.stdout).split(/\r?\n/)) {
    const i = l.indexOf('=');
    if (i > 0) env[l.slice(0, i)] = l.slice(i + 1);
  }
  return env;
}
const gnu = ['g++', 'clang++'].find(c => ok(c, ['--version'])),
  vs = gnu ? null : visualStudio();
if (!gnu && !vs) {
  clean();
  console.log(
    'SKIPPED: no g++, clang++ or Visual C++ on this machine (the SlotForge Stage host test is not run). Install g++ (build-essential) or clang to run it.'
  );
} else void all();

async function all() {
  // the three boards at the same time, each its own program; their output one after the other
  const one = (cmd: string, args: string[], opt: object) =>
    new Promise<{ status: number | null; text: string }>(done => {
      let text = '';
      const p = spawn(cmd, args, opt);
      p.stdout.on('data', (b: Buffer) => (text += b));
      p.stderr.on('data', (b: Buffer) => (text += b));
      p.on('error', (e: Error) => done({ status: 1, text: text + e }));
      p.on('close', (status: number | null) => done({ status, text }));
    });
  const src = path.join(__dirname, 'test.cpp');
  const results = await Promise.all(
    (
      [
        ['Mega', []],
        ['Uno / Nano', ['-DSTAGE_BOARD_UNO']],
        ['ESP32', ['-DSTAGE_BOARD_ESP32']]
      ] as [string, string[]][]
    ).map(async ([board, flags]) => {
      const exe = path.join(dir, 'stagetest-' + board.replace(/\W+/g, '') + (process.platform === 'win32' ? '.exe' : ''));
      const vc = ['/nologo', '/O1', '/W3', '/D_CRT_SECURE_NO_WARNINGS', ...flags.map(f => f.replace(/^-/, '/')), '/I', sketch, src];
      const build = gnu
        ? await one(gnu, ['-std=c++11', '-O1', '-Wall', '-Wextra', ...flags, '-I', sketch, src, '-o', exe], {})
        : await one('cl.exe', [...vc, '/Fe:' + exe, '/Fo:' + exe + '.obj'], { env: vs! });
      if (build.status !== 0) return { board, ok: false, text: 'did not compile:\n' + build.text };
      const run = await one(exe, [], {});
      return { board, ok: run.status === 0, text: (gnu ? build.text : '') + run.text };
    })
  );
  for (const r of results) {
    console.log(`\n== ${r.board}\n${r.text}`);
    if (!r.ok) failed = true;
  }
  clean();
  process.exit(failed ? 1 : 0);
}
