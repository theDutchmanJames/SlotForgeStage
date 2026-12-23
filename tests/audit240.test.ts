// 2.4.0 audit: what the full review found, so it stays fixed. Race engine, automatic backups, Home figures.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');








test('two automatic backups in the same second keep each other', async () => {
  const A = require('../main/auto-backup.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ab-'));
  const b = A.createAutoBackup({
    settings: () => ({ autoBackup: { on: true, folder: dir, keep: 5 } }),
    defaultFolder: dir,
    stateFile: path.join(dir, 's', 'state.json'),
    now: () => Date.parse('2026-11-18T10:00:00Z'),
    folderKind: () => true,
    make: async (t: string) => {
      fs.mkdirSync(t); // (exclusive, as the shared library backup is)
      fs.writeFileSync(path.join(t, 'x'), '1');
    }
  });
  const r1 = await b.run('manual'),
    r2 = await b.run('manual');
  assert.equal(r1.ok && r2.ok, true);
  assert.equal(A.own(dir).length, 2);
  assert.ok(fs.existsSync(r1.lastPath), 'the first one is still there');
  fs.rmSync(dir, { recursive: true, force: true });
});

