'use strict';
// Some tests check how the app's code is wired (that a handler calls the right thing, that markup contains an element).
// Such checks compare code with the spacing and quote style removed, so formatting the code, or moving a part of a
// renderer file into renderer/<name>/ (see renderer-scripts.cjs), does not break them.
//   const { code, has } = require('./source.cjs');
//   has(code('renderer/race.js'), "if (live) Sound.stop();")      -> true however the code is laid out
//   flat(text)                                                      -> the text without spaces and with ' for every "
const fs = require('node:fs'),
  path = require('node:path'),
  { order } = require('./renderer-scripts.cjs');
const root = path.join(__dirname, '..');
// a converted file as the JavaScript it was written as: tools/untyped.cts
const untyped = require('../tools/untyped.cts');
const read = (f: string): string => {
  const abs = path.join(root, f),
    twin = abs.replace(/\.(c?)js$/, '.$1ts');
  // (the twin first: through the hook (tools/ts-sources.cts) a missing x.js "exists" too, and reads as this same untyped text)
  return twin !== abs && fs.existsSync(twin) ? untyped(fs.readFileSync(twin, 'utf8')) : fs.readFileSync(abs, 'utf8');
};
// a file's source; a renderer file includes its parts in renderer/<name>/ in index.html order
const code = (rel: string) => {
  const parts = rel.startsWith('renderer/')
    ? order.filter((s: string) => s.startsWith(rel.slice('renderer/'.length).replace(/\.js$/, '') + '/'))
    : [];
  return [...parts.map((p: string) => 'renderer/' + p), rel].map(read).join('\n');
};
const flat = (s: string) => String(s).replace(/\s+/g, '').replace(/"/g, "'");
const has = (text: string, snippet: string) => flat(text).includes(flat(snippet));
module.exports = { code, flat, has, root, untyped };
