'use strict';
// 2.4.0 review: the audio sets and Import and Export: the fixes of the review, one test each.
const test = require('node:test'),
  assert = require('node:assert/strict');
const { code, has } = require('./source.cjs');

test('F4: a sound file or a recorded name goes to the sentence and the set it was chosen for', () => {
  const ae = code('renderer/audioedit.js');
  assert(has(ae, 'line = ref(t.dataset.file)'));
  assert(has(ae, 'if (!audEd || audEd.draft !== d || !line || !(d.calls[id] && d.calls[id].lines.includes(line))) return;'));
  assert(has(ae, 'line.file = String(rd.result);'));
  const bv = code('renderer/audioboothview.js');
  assert(has(bv, 'booth = audBooth;'));
  assert(has(bv, "const same = () => audBooth === booth && typeof audEd !== 'undefined' && audEd && audEd.draft === booth.d;"));
  assert(has(bv, "if (audBooth !== b || typeof audEd === 'undefined' || !audEd || audEd.draft !== b.d) return;"));
});

test('F9: an import row that is not shown and already here is skipped unless chosen, and the hidden rows are counted', () => {
  const tr = code('renderer/transferui.js');
  assert(has(tr, "(m.match ? (unseen.has(m) || (m.e === 'sessions' && m.how === 'id') ? 'skip' : m.how === 'id' ? 'replace' : 'copy') : 'copy')")); // (audit 2026-11: and a race that is already here)
  assert(has(tr, '.slice(0, TR_SHOWN)'));
  assert(has(tr, 'more not shown:'));
});

test('F10: picking a backup of the list forgets the file chosen before', () => {
  const tr = code('renderer/transferui.js');
  const at = tr.indexOf('const pick = await api.backupPick(d.bvRestore);');
  assert(at > 0);
  assert(has(tr.slice(at, at + 600), 'if (trState.bk) { trState.bk = null;'));
});

test('F11: Back stops the sample race', () => {
  assert(has(code('renderer/audioedit.js'), "if (typeof audSample !== 'undefined' && audSample) audSample.stop();"));
});

test('F15: the audio editor says when a save failed', () => {
  assert(/catch \(x\) \{\s*msg\('Could not save: '/.test(code('renderer/audioedit.js')));
});
