'use strict';
// npm run stage:compile (node tools/node-ts.cts tools/stagehost/compile.cts [fqbn ...]): builds the SlotForge Stage sketch (firmware/SlotForgeStage) with
// arduino-cli, as the Arduino IDE does, for arduino:avr:mega, arduino:avr:uno and arduino:avr:nano (or the boards given), with every warning on. A warning
// from the sketch's own files fails it (the Arduino core's own warnings do not). Prints the IDE's flash and RAM lines.
// arduino-cli is looked for in PATH and in the Arduino IDE 2 folder; without it (or without the board's core installed) it prints SKIPPED and exits 0.
// It never installs anything: a core that is not installed is SKIPPED (the ESP32 core, esp32:esp32:esp32, is only built when it is there).
const { spawnSync } = require('node:child_process'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const sketch = path.join(__dirname, '..', '..', 'firmware', 'SlotForgeStage');
const exe = process.platform === 'win32' ? '.exe' : '';
const candidates = [
  'arduino-cli',
  process.env.LOCALAPPDATA &&
    path.join(process.env.LOCALAPPDATA, 'Programs', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli' + exe),
  process.platform === 'darwin' && '/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli',
  path.join(os.homedir(), '.local', 'bin', 'arduino-cli')
].filter(Boolean) as string[];
const cli = candidates.find(c => {
  const r = spawnSync(c, ['version'], { encoding: 'utf8' });
  return !r.error && r.status === 0;
});
if (!cli) {
  console.log('SKIPPED: arduino-cli not found (PATH or the Arduino IDE 2 folder): the SlotForge Stage sketch is not compiled.');
  process.exit(0);
}
const cores = String(spawnSync(cli, ['core', 'list'], { encoding: 'utf8' }).stdout || '');
const boards = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['arduino:avr:mega', 'arduino:avr:uno', 'arduino:avr:nano', 'esp32:esp32:esp32'];
let failed = false;
for (const fqbn of boards) {
  const core = fqbn.split(':').slice(0, 2).join(':');
  if (!cores.split('\n').some(l => l.startsWith(core + ' '))) {
    console.log(`SKIPPED ${fqbn}: the core ${core} is not installed`);
    continue;
  }
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sfstage-cli-'));
  const r = spawnSync(cli, ['compile', '--fqbn', fqbn, '--warnings', 'all', '--build-path', out, sketch], { encoding: 'utf8' });
  const text = String(r.stdout || '') + String(r.stderr || '');
  // warnings and errors that point into the sketch's own folder
  const own = text.split('\n').filter((l: string) => /(warning|error):/.test(l) && l.includes('SlotForgeStage'));
  const sizes = text.split('\n').filter((l: string) => /^(Sketch uses|Global variables use)/.test(l));
  const ok = r.status === 0 && !own.length;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${fqbn}`);
  sizes.forEach((l: string) => console.log('     ' + l.trim()));
  if (!ok) {
    failed = true;
    console.log(own.length ? own.join('\n') : text);
  }
  try {
    fs.rmSync(out, { recursive: true, force: true });
  } catch (e) {
    /* the temp folder stays */
  }
}
process.exit(failed ? 1 : 0);
