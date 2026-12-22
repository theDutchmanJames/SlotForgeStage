'use strict';
// npm run megatest (node tools/node-ts.cts tools/megahost/run.cts): builds tools/megahost/test.cpp, which runs the SlotForge sketch's logic
// (firmware/SlotForge/slotforge_core.h) against a fake board, as a Mega and as an Uno / Nano, and runs it. It checks the logic and the protocol of the sketch, not the AVR side (board_*.h):
// that needs the Arduino IDE and a board. Needs a desktop g++ or clang++; without one it prints SKIPPED and exits 0.
const { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const root = path.join(__dirname, '..', '..');
const compiler = ['g++', 'clang++'].find((c: string) => {
  const r = spawnSync(c, ['--version']);
  return !r.error && r.status === 0;
});
if (!compiler) {
  console.log('SKIPPED: no g++ or clang++ on this machine (the SlotForge Mega host test is not run). Install g++ (build-essential) or clang to run it.');
  process.exit(0);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfmega-host-'));
const clean = () => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    /* the temp folder stays */
  }
};
// (1.1.0) twice: as a Mega, and with SFM_BOARD_UNO as an Uno or Nano (the same core, the board's pins)
let failed = false;
for (const [board, flags] of [
  ['Mega', []],
  ['Uno / Nano', ['-DSFM_BOARD_UNO']]
] as [string, string[]][]) {
  const exe = path.join(dir, (flags.length ? 'unotest' : 'megatest') + (process.platform === 'win32' ? '.exe' : ''));
  const build = spawnSync(
    compiler,
    ['-std=c++11', '-O1', '-Wall', '-Wextra', ...flags, '-I', path.join(root, 'firmware', 'SlotForge'), path.join(__dirname, 'test.cpp'), '-o', exe],
    { encoding: 'utf8' }
  );
  if (build.status !== 0) {
    console.error(`the SlotForge host test (${board}) did not compile:\n` + (build.stderr || String(build.error)));
    clean();
    process.exit(1);
  }
  if (build.stderr) console.log(build.stderr);
  console.log(`\n== ${board}`);
  const run = spawnSync(exe, [], { stdio: 'inherit' });
  if (run.status !== 0) failed = true;
}
clean();
process.exit(failed ? 1 : 0);
