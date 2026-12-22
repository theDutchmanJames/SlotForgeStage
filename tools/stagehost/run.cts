'use strict';
// npm run stagetest (node tools/node-ts.cts tools/stagehost/run.cts): the host test of the SlotForge Stage sketch (firmware/SlotForgeStage). Builds
// tools/stagehost/test.cpp, which runs the sketch's logic (stage_core.h) against a fake board, once as a Mega, once as an Uno / Nano and once as an ESP32,
// and runs it. It checks the logic and the protocol, not the board files (board_*.h). Needs a desktop g++ or clang++; without one it prints SKIPPED and
// exits 0. (The real sketch is built for the boards by npm run stage:compile, with arduino-cli.)
const { spawnSync } = require('node:child_process'),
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

const compiler = ['g++', 'clang++'].find(c => ok(c, ['--version']));
if (!compiler)
  console.log(
    'SKIPPED: no g++ or clang++ on this machine (the SlotForge Stage host test is not run). Install g++ (build-essential) or clang to run it.'
  );
else
  for (const [board, flags] of [
    ['Mega', []],
    ['Uno / Nano', ['-DSTAGE_BOARD_UNO']],
    ['ESP32', ['-DSTAGE_BOARD_ESP32']]
  ] as [string, string[]][]) {
    const exe = path.join(dir, 'stagetest-' + board.replace(/\W+/g, '') + (process.platform === 'win32' ? '.exe' : ''));
    const build = spawnSync(
      compiler,
      ['-std=c++11', '-O1', '-Wall', '-Wextra', ...flags, '-I', sketch, path.join(__dirname, 'test.cpp'), '-o', exe],
      { encoding: 'utf8' }
    );
    if (build.status !== 0) {
      console.error(`the SlotForge Stage host test (${board}) did not compile:\n` + (build.stderr || String(build.error)));
      failed = true;
      continue;
    }
    if (build.stderr) console.log(build.stderr);
    console.log(`\n== ${board}`);
    const run = spawnSync(exe, [], { stdio: 'inherit' });
    if (run.status !== 0) failed = true;
  }

clean();
process.exit(failed ? 1 : 0);
