'use strict';
// Review of December 2026: the commentary (findings 108, 109, 110), the opening page of Timing Hardware (111), Find in every alphabet (112), the settings
// search (113: every entry is opened on the real pages, and must be there), the Help drawer (114) and what Help says (121, 122, and 3, 7, 13, 67).
const test = require('node:test'),
  assert = require('node:assert/strict'),
  vm: typeof import('node:vm') = require('node:vm'),
  fs: typeof import('node:fs') = require('node:fs'),
  path: typeof import('node:path') = require('node:path');
const { order } = require('./renderer-scripts.cjs');
const { code, has } = require('./source.cjs');
const R = path.join(__dirname, '..', 'renderer');
type Rec = Record<string, any>; // any: test fakes and what the page's scripts give back

// ---- a small page: it reads HTML, answers CSS selectors and moves elements, so the App Settings pages draw themselves here as in the window ----
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAWTEXT = new Set(['script', 'style', 'textarea', 'title']);
const BLOCK = /^(p|div|section|article|header|footer|ul|ol|table|h[1-6]|details|form|fieldset|nav|main|aside|pre|blockquote)$/;
const ENT: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  hellip: '…',
  rarr: '→',
  times: '×',
  middot: '·'
};
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e] ?? m)
  );
const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kebab = (k: string) => 'data-' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
/** split at a separator that is not inside brackets or quotes */
function cut(s: string, sep: string): string[] {
  const out: string[] = [];
  let deep = 0,
    q = '',
    cur = '';
  for (const c of s) {
    if (q) q = c === q ? '' : q;
    else if (c === '"' || c === "'") q = c;
    else if (c === '(' || c === '[') deep++;
    else if (c === ')' || c === ']') deep--;
    if (c === sep && !deep && !q) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  return [...out, cur];
}
// a selector, read once: per part of the list the simple selectors as checks, with > + ~ between them
type Check = (e: El, scope: El) => boolean;
const read = new Map<string, (Check[] | string)[][]>();
function selector(sel: string) {
  let out = read.get(sel);
  if (!out)
    read.set(
      sel,
      (out = cut(sel, ',').map(s =>
        cut(s.trim().replace(/\s*([>+~])(?!=)\s*/g, ' $1 '), ' ')
          .filter(Boolean)
          .map(p => (/^[>+~]$/.test(p) ? p : checks(p)))
      ))
    );
  return out;
}
const PSEUDO: Record<string, (arg: string) => Check> = {
  not: a => (e, s) => !e.matches(a, s),
  is: a => (e, s) => e.matches(a, s),
  has: a => e => !!e.querySelector(a),
  scope: () => (e, s) => e === s,
  checked: () => e => !!e.checked,
  disabled: () => e => !!e.disabled,
  modal: () => e => !!e.isModal,
  'first-child': () => e => !e.previousElementSibling,
  'last-child': () => e => !e.nextElementSibling
};
function checks(part: string): Check[] {
  const out: Check[] = [];
  for (let s = part, m: RegExpExecArray | null; s;) {
    if ((m = /^(\*|[a-z][\w-]*)/i.exec(s))) {
      const t = m[1].toUpperCase();
      if (t !== '*') out.push(e => e.tagName === t);
    } else if ((m = /^#((?:[\w-]|\\.)+)/.exec(s))) {
      const id = m[1].replace(/\\/g, '');
      out.push(e => e.at.get('id') === id);
    } else if ((m = /^\.([\w-]+)/.exec(s))) {
      const c = m[1];
      out.push(e => (' ' + (e.at.get('class') || '').replace(/\s+/g, ' ') + ' ').includes(' ' + c + ' '));
    } else if ((m = /^\[([\w-]+)(?:([*^$]?)=("[^"]*"|'[^']*'|[^\]]*))?\]/.exec(s))) {
      const [, k, op, raw] = m,
        v = raw === undefined ? null : raw.replace(/^["']|["']$/g, '').replace(/\\/g, '');
      out.push(e => {
        const have = e.at.get(k);
        if (have === undefined || v === null) return have !== undefined;
        return op === '*' ? have.includes(v) : op === '^' ? have.startsWith(v) : op === '$' ? have.endsWith(v) : have === v;
      });
    } else if ((m = /^:([\w-]+)/.exec(s)) && PSEUDO[m[1]]) {
      let arg = '';
      if (s[m[0].length] === '(') {
        let i = m[0].length,
          deep = 0;
        do deep += s[i] === '(' ? 1 : s[i] === ')' ? -1 : 0;
        while (deep && ++i < s.length);
        arg = s.slice(m[0].length + 1, i);
        m[0] = s.slice(0, i + 1);
      }
      out.push(PSEUDO[m[1]](arg));
    } else throw new Error('selector: ' + part);
    s = s.slice(m![0].length);
  }
  return out;
}
class Nd {
  nodeType: number;
  data: string;
  parentNode: El | null = null;
  constructor(type: number, data = '') {
    this.nodeType = type;
    this.data = data;
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.data : '';
  }
  set textContent(v: string) {
    this.data = String(v);
  }
  get parentElement(): El | null {
    return this.parentNode;
  }
  get isConnected(): boolean {
    let n: Nd | null = this;
    while (n && n.parentNode) n = n.parentNode;
    return !!n && (n as El).tagName === 'HTML';
  }
  sib(d: number): Nd | null {
    const l: Nd[] = this.parentNode ? this.parentNode.childNodes : [];
    return l[l.indexOf(this) + d] || null;
  }
  get nextSibling() {
    return this.sib(1);
  }
  get previousElementSibling(): El | null {
    let n = this.sib(-1);
    while (n && n.nodeType !== 1) n = n.sib(-1);
    return n as El | null;
  }
  get nextElementSibling(): El | null {
    let n = this.sib(1);
    while (n && n.nodeType !== 1) n = n.sib(1);
    return n as El | null;
  }
  remove() {
    if (!this.parentNode) return;
    const l = this.parentNode.childNodes;
    l.splice(l.indexOf(this), 1);
    this.parentNode = null;
  }
  put(at: number, list: (Nd | string)[], into = this.parentNode) {
    if (!into) return;
    const anchor = into.childNodes[at] || null;
    for (const x of list) {
      const n = typeof x === 'string' ? new Nd(3, x) : x;
      if (n === anchor) continue;
      n.remove();
      const i = anchor ? into.childNodes.indexOf(anchor) : into.childNodes.length;
      into.childNodes.splice(i, 0, n);
      n.parentNode = into;
    }
  }
  before(...l: (Nd | string)[]) {
    this.put(this.parentNode ? this.parentNode.childNodes.indexOf(this) : 0, l);
  }
  after(...l: (Nd | string)[]) {
    this.put(this.parentNode ? this.parentNode.childNodes.indexOf(this) + 1 : 0, l);
  }
  replaceWith(...l: (Nd | string)[]) {
    if (!this.parentNode) return;
    const mark = new Nd(8);
    this.before(mark);
    this.remove();
    mark.before(...l);
    mark.remove();
  }
}
class El extends Nd {
  [more: string]: any; // any: what the page hangs on an element (handlers and marks of its own)
  tagName: string;
  childNodes: Nd[] = [];
  at: Map<string, string> = new Map();
  heard: Record<string, ((ev: Rec) => void)[]> = {};
  val: string | null = null;
  constructor(tag: string) {
    super(1);
    this.tagName = tag.toUpperCase();
  }
  // attributes
  getAttribute(k: string) {
    return this.at.has(k) ? this.at.get(k)! : null;
  }
  setAttribute(k: string, v: unknown) {
    this.at.set(k, String(v));
  }
  hasAttribute(k: string) {
    return this.at.has(k);
  }
  removeAttribute(k: string) {
    this.at.delete(k);
  }
  get attributes() {
    return [...this.at].map(([name, value]) => ({ name, value }));
  }
  get dataset(): Record<string, string> {
    return new Proxy({} as Record<string, string>, {
      get: (_t, k) => (typeof k === 'string' ? this.at.get(kebab(k)) : undefined),
      set: (_t, k, v) => (this.at.set(kebab(String(k)), String(v)), true),
      has: (_t, k) => this.at.has(kebab(String(k))),
      deleteProperty: (_t, k) => (this.at.delete(kebab(String(k))), true)
    });
  }
  get classList() {
    const all = (): string[] => (this.at.get('class') || '').split(/\s+/).filter(Boolean),
      set = (l: string[]) => (this.className = [...new Set(l)].join(' '));
    return {
      add: (...c: string[]) => void set([...all(), ...c]),
      remove: (...c: string[]) => void set(all().filter(x => !c.includes(x))),
      contains: (c: string) => all().includes(c),
      toggle: (c: string, on = !all().includes(c)) => (set(on ? [...all(), c] : all().filter(x => x !== c)), !!on)
    };
  }
  get style() {
    return (this.css ||= { setProperty() {}, removeProperty() {} });
  }
  // the tree
  get children() {
    return this.childNodes.filter(n => n.nodeType === 1) as El[];
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get lastElementChild() {
    return this.children[this.children.length - 1] || null;
  }
  get textContent(): string {
    return this.childNodes.map(n => n.textContent).join('');
  }
  set textContent(v: string) {
    this.replaceChildren(...(v === '' || v === null || v === undefined ? [] : [String(v)]));
  }
  append(...l: (Nd | string)[]) {
    this.put(this.childNodes.length, l, this);
  }
  prepend(...l: (Nd | string)[]) {
    this.put(0, l, this);
  }
  appendChild(n: Nd) {
    this.append(n);
    return n;
  }
  insertBefore(n: Nd, at: Nd | null) {
    if (at) at.before(n);
    else this.append(n);
    return n;
  }
  replaceChildren(...l: (Nd | string)[]) {
    [...this.childNodes].forEach(n => n.remove());
    this.append(...l);
  }
  contains(n: Nd | null) {
    for (let x: Nd | null = n; x; x = x.parentNode) if (x === this) return true;
    return false;
  }
  cloneNode() {
    const box = new El('div');
    box.innerHTML = this.outerHTML;
    return box.firstElementChild;
  }
  get innerHTML(): string {
    return this.childNodes.map(n => (n.nodeType === 1 ? (n as El).outerHTML : n.nodeType === 3 ? encode(n.data) : '')).join('');
  }
  set innerHTML(html: string) {
    [...this.childNodes].forEach(n => n.remove());
    parse(String(html), this);
  }
  get outerHTML(): string {
    const t = this.tagName.toLowerCase();
    return `<${t}${[...this.at].map(([k, v]) => ` ${k}="${encode(v)}"`).join('')}>${VOID.has(t) ? '' : `${this.innerHTML}</${t}>`}`;
  }
  insertAdjacentHTML(where: string, html: string) {
    const box = new El('div');
    box.innerHTML = html;
    const l = [...box.childNodes];
    if (where === 'beforebegin') this.before(...l);
    else if (where === 'afterend') this.after(...l);
    else if (where === 'afterbegin') this.prepend(...l);
    else this.append(...l);
  }
  // finding
  matches(sel: string, scope: El = this): boolean {
    return selector(sel).some(parts => {
      const go = (e: El | null, i: number): boolean => {
        if (!e || !(parts[i] as Check[]).every(f => f(e, scope))) return false;
        if (!i) return true;
        const mark = parts[i - 1],
          c = typeof mark === 'string' ? mark : ' ',
          j = c === ' ' ? i - 1 : i - 2;
        if (j < 0) return c === '>' ? e.parentNode === scope : false;
        if (c === '>') return go(e.parentNode, j);
        if (c === '+') return go(e.previousElementSibling, j);
        for (let x = c === '~' ? e.previousElementSibling : e.parentNode; x; x = c === '~' ? x.previousElementSibling : x.parentNode)
          if (go(x, j)) return true;
        return false;
      };
      return go(this, parts.length - 1);
    });
  }
  closest(sel: string): El | null {
    for (let e: El | null = this; e; e = e.parentNode) if (e.matches(sel)) return e;
    return null;
  }
  querySelectorAll(sel: string): El[] {
    const out: El[] = [];
    const walk = (e: El) =>
      e.children.forEach(c => {
        if (c.matches(sel, this)) out.push(c);
        walk(c);
      });
    walk(this);
    return out;
  }
  querySelector(sel: string): El | null {
    return this.querySelectorAll(sel)[0] || null;
  }
  // forms
  get options() {
    return this.querySelectorAll('option');
  }
  get selectedOptions() {
    const v = this.value;
    return this.options.filter((o: El) => o.value === v).slice(0, 1);
  }
  get value(): string {
    if (this.tagName === 'OPTION') return this.getAttribute('value') ?? this.textContent.trim();
    if (this.val !== null) return this.val;
    if (this.tagName !== 'SELECT') return this.tagName === 'TEXTAREA' ? this.textContent : this.getAttribute('value') || '';
    const o = this.options.find((x: El) => x.hasAttribute('selected')) || this.options[0];
    return o ? o.value : '';
  }
  set value(v: string) {
    this.val = String(v);
  }
  get checked() {
    return this.ticked ?? this.hasAttribute('checked');
  }
  set checked(v: boolean) {
    this.ticked = !!v;
  }
  get control(): El | null {
    if (this.tagName !== 'LABEL') return null;
    const id = this.getAttribute('for');
    if (!id) return this.querySelector('input,select,textarea');
    let top: El = this;
    while (top.parentNode) top = top.parentNode;
    return top.querySelector('#' + id);
  }
  // events
  addEventListener(t: string, f: (ev: Rec) => void) {
    (this.heard[t] ||= []).push(f);
  }
  removeEventListener(t: string, f: (ev: Rec) => void) {
    this.heard[t] = (this.heard[t] || []).filter(x => x !== f);
  }
  dispatchEvent(ev: Rec) {
    ev.target ||= this;
    for (let e: El | null = this; e; e = ev.bubbles && !ev.stopped ? e.parentNode : null) {
      if (typeof e['on' + ev.type] === 'function') e['on' + ev.type](ev);
      (e.heard[ev.type] || []).forEach(f => f(ev));
    }
    return true;
  }
  click() {
    this.dispatchEvent({ type: 'click', bubbles: true, preventDefault() {}, stopPropagation: () => {} });
  }
  focus() {
    El.focused = this;
  }
  blur() {}
  scrollIntoView() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
  }
  get offsetParent(): El | null {
    return this.isConnected ? this.parentNode : null;
  }
  show() {
    this.open = true;
  }
  showModal() {
    this.open = this.isModal = true;
  }
  close() {
    this.open = this.isModal = false;
  }
  /** what a person sees: nothing above it is hidden, and every folder it is in is open */
  get seen(): boolean {
    for (let e: El = this, p = this.parentNode; ; e = p, p = p.parentNode) {
      if (e.hidden || e.style.display === 'none') return false;
      if (!p) return true;
      if (p.tagName === 'DETAILS' && !p.open && e.tagName !== 'SUMMARY') return false;
    }
  }
  static focused: El | null = null;
}
// what an attribute is to the page's code
for (const [prop, attr] of [
  ['id'],
  ['className', 'class'],
  ['title'],
  ['type'],
  ['htmlFor', 'for'],
  ['name'],
  ['href'],
  ['src'],
  ['tabIndex', 'tabindex']
])
  Object.defineProperty(El.prototype, prop, {
    get(this: El) {
      return this.getAttribute(attr || prop) || '';
    },
    set(this: El, v: unknown) {
      this.setAttribute(attr || prop, v);
    }
  });
for (const prop of ['hidden', 'disabled', 'open', 'multiple'])
  Object.defineProperty(El.prototype, prop, {
    get(this: El) {
      return this.hasAttribute(prop);
    },
    set(this: El, v: unknown) {
      if (v) this.setAttribute(prop, '');
      else this.removeAttribute(prop);
    }
  });
function parse(html: string, into: El) {
  const open: El[] = [into],
    top = () => open[open.length - 1];
  const re =
    /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)\s*>|<([a-z][\w-]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?|\s+|\/(?!>))*)\s*(\/?)>/gi;
  let last = 0,
    m: RegExpExecArray | null;
  const text = (s: string) => s && top().append(new Nd(3, decode(s)));
  const shut = (tag: string) => {
    const i = open.map(e => e.tagName).lastIndexOf(tag.toUpperCase());
    if (i > 0) open.length = i;
  };
  while ((m = re.exec(html))) {
    text(html.slice(last, m.index));
    last = re.lastIndex;
    if (m[1]) shut(m[1]);
    else if (m[2]) {
      const tag = m[2].toLowerCase(),
        own = top().tagName.toLowerCase();
      if ((own === 'p' && BLOCK.test(tag)) || (own === tag && /^(li|option|tr|td|th)$/.test(tag))) shut(own);
      const e = new El(tag);
      for (const a of m[3].matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g))
        e.at.set(a[1], decode(a[2] ?? a[3] ?? a[4] ?? ''));
      top().append(e);
      if (RAWTEXT.has(tag)) {
        const end = html.toLowerCase().indexOf('</' + tag, last);
        if (end >= 0) {
          e.append(new Nd(3, tag === 'textarea' ? decode(html.slice(last, end)) : html.slice(last, end)));
          re.lastIndex = last = html.indexOf('>', end) + 1;
        }
      } else if (!VOID.has(tag) && !m[4]) open.push(e);
    }
  }
  text(html.slice(last));
}

// ---- the window: every script of index.html on that page, with a stand-in for the app behind it ----
let over = false; // (the last test is done: nothing on the page starts again)
test.after(() => (over = true));
const settle = () => new Promise(r => setTimeout(r, 0));
async function windowOf(settings: Rec, api: Rec = {}, speechSynthesis?: Rec) {
  const html = new El('html'),
    body = new El('body');
  html.append(body);
  body.innerHTML = /<body[^>]*>([\s\S]*?)<script/.exec(fs.readFileSync(path.join(R, 'index.html'), 'utf8'))![1];
  const keys: { f: (ev: Rec) => void; capture: boolean }[] = [];
  const document = {
    documentElement: html,
    body,
    head: new El('head'),
    title: '',
    get activeElement() {
      return El.focused && El.focused.isConnected ? El.focused : body;
    },
    createElement: (t: string) => new El(t),
    createElementNS: (_ns: string, t: string) => new El(t),
    createComment: () => new Nd(8),
    createTextNode: (t: string) => new Nd(3, t),
    getElementById: (id: string) => html.querySelector('[id="' + id + '"]'),
    querySelector: (s: string) => html.querySelector(s),
    querySelectorAll: (s: string) => html.querySelectorAll(s),
    addEventListener: (t: string, f: (ev: Rec) => void, capture: unknown) => t === 'keydown' && keys.push({ f, capture: !!capture }),
    removeEventListener() {}
  };
  const schema = require('../main/schema.js');
  const known: Rec = {
    schema: () => new Promise(() => {}), // (the start of app.ts waits here: the test sets the page's state itself)
    getSettings: async () => settings,
    setSettings: async (p: Rec) => Object.assign(settings, p),
    list: async () => [],
    dbPath: async () => 'C:/data/slotforge.db',
    storageStatus: async () => ({ backend: 'json' }),
    ...api
  };
  const ctx: Rec = {
    document,
    console,
    api: new Proxy(known, { get: (t, k) => (k in t ? t[k as string] : /^on[A-Z]/.test(String(k)) ? () => {} : async () => null) }),
    navigator: { serial: { getPorts: async () => [], addEventListener() {} }, hid: { getDevices: async () => [], addEventListener() {} } },
    location: { hash: '', search: '', href: 'file:///index.html', pathname: '/index.html', reload() {} },
    speechSynthesis,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    performance,
    CSS: { escape: (s: string) => s },
    Event: class {
      constructor(type: string, o: Rec = {}) {
        Object.assign(this, { type, ...o });
      }
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    HTMLElement: El,
    Element: El,
    Node: Nd,
    structuredClone,
    TextEncoder,
    TextDecoder,
    URL,
    Blob,
    Intl,
    getComputedStyle: () => ({ getPropertyValue: () => '', lineHeight: '20px' }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (f: () => void) => (over ? 0 : setTimeout(f, 0)),
    cancelAnimationFrame: clearTimeout,
    setTimeout: (f: () => void, ms = 0) => (ms < 2000 && !over ? setTimeout(f, 0) : 0), // (no waiting in a test; a mark that goes after some seconds stays)
    clearTimeout,
    setInterval: () => 0,
    clearInterval() {}
  };
  ctx.window = ctx.self = ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of order) vm.runInContext(fs.readFileSync(path.join(R, f), 'utf8'), ctx, { filename: f });
  const run = (s: string) => vm.runInContext(s, ctx);
  ctx.__s = { settings, schema: schema.SCHEMA || schema };
  run('state.settings = __s.settings; state.schema = __s.schema; state.tab = "settings"');
  // a key pressed on an element of the page, as the browser hands it out: the capture listeners first
  const press = (key: string, target: Rec = body, more: Rec = {}) => {
    const ev: Rec = {
      key,
      target,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      ...more,
      preventDefault: () => (ev.defaultPrevented = true)
    };
    let stop = false;
    ev.stopImmediatePropagation = ev.stopPropagation = () => (stop = true);
    for (const k of [...keys.filter(x => x.capture), ...keys.filter(x => !x.capture)]) if (!stop) k.f(ev);
    return { ev, stopped: stop };
  };
  return { ctx, run, document, body, press };
}

// ---- 113: the settings search ----
const PIC = 'data:image/png;base64,AAAA';
// everything that can be on: pictures, sharing, backups, a plugin with every feature
const fullSettings = () => ({
  theme: 'dark',
  homeHeader: PIC,
  clubLogo: PIC,
  homeLogoSide: 'left',
  netOn: true,
  netPassword: 'x',
  timingHw: 'stage',
  hwIgnored: ['1234:5678']
});
const PLUGIN = {
  manifest: {
    id: 'demo.all',
    name: 'Demo',
    version: '1.0.0',
    author: 'A',
    settings: [],
    commands: [],
    timing: { label: 'Demo', channels: 2, outputs: [] },
    display: { widgets: [{}], pages: [{}], tools: [{}] }
  },
  state: 'stopped',
  logs: [],
  digest: 'd'
};
const fullApi = {
  netStatus: async () => ({ on: true, urls: [{ url: 'http://192.168.1.2:8787', svg: '<svg></svg>' }], passwordSet: true }),
  backupList: async () => ({
    list: [{ id: 'b1', name: 'b.json', date: '2026-12-20T10:00:00Z', kind: 'auto', bytes: 1000, counts: { drivers: 2 } }],
    status: { on: true, dir: 'C:/b', keep: 10 }
  }),
  transferChoices: async () => ({ drivers: [{ id: 'd1', name: 'Ann' }] }),
  exportDeps: async () => ({}),
  pluginsList: async () => ({ plugins: [PLUGIN], raceLocked: false, error: '', safeMode: false }),
  packsList: async () => ({ packs: [], choices: {}, apiVersion: 1, appVersion: '1' }),
  updateCheck: async () => ({ value: { current: '0.10.0', kindLabel: 'Installed', automatic: true, enabled: true } }),
  pluginTimingList: async () => ({ entries: [] })
};
async function openAll(settings: Rec, api: Rec) {
  const w = await windowOf(settings, api),
    lost: string[] = [],
    byNear: string[] = [];
  for (const e of w.ctx.SettingsIndex.ENTRIES) {
    w.run('state.settingsSub = "overview"');
    w.ctx.__e = e;
    await w.run('settingsGo(__e)');
    const box = w.document.getElementById('settingsbox')!,
      hit = box.querySelector('.search-hit'),
      say = (t: string) => lost.push(`${e.s}${e.hw ? '/' + e.hw : ''}: ${e.t}: ${t}`),
      norm = w.ctx.SettingsIndex.norm;
    if (w.run('state.settingsSub') !== e.s) say('opens ' + w.run('state.settingsSub'));
    else if (e.k === 'page') {
      if (!box.textContent.trim()) say('an empty page');
    } else if (!hit) say('not on the page');
    else if (!hit.seen) say('out of sight');
    else if (hit.closest('nav')) say('only in the side list');
    else if (!norm(hit.textContent).includes(norm(e.t))) {
      if (e.near && norm(hit.textContent).includes(norm(e.near))) byNear.push(e.t);
      else say('shows ' + hit.textContent.trim().slice(0, 40));
    }
    w.document.querySelectorAll('.search-hit').forEach(x => x.classList.remove('search-hit'));
  }
  return { lost, byNear, w };
}
test('113: every entry of the settings search opens its page with that setting in view', async () => {
  const { lost, byNear, w } = await openAll(fullSettings(), fullApi);
  assert.deepEqual(lost, []);
  // (the buttons that need hardware on the desk: their section is shown, and the page has them in its source)
  assert.deepEqual(byNear.sort(), ['Find a wire', 'Find the beams', 'Simulate a disconnect', 'Test the beams']);
  // the setting itself gets the focus, and the words of before still find it
  await w.run('settingsGo(SettingsIndex.search("app name")[0])');
  assert.equal(El.focused?.id, 'appname');
  const first = (q: string) => w.ctx.SettingsIndex.search(q)[0]?.t;
  assert.equal(first('speed unit'), 'Speed');
  assert.equal(first('header picture home tab'), 'Header picture');
  assert.equal(first('save changes database'), 'Save changes in the background');
});
test('113: with nothing set up and nothing connected no entry leads nowhere', async () => {
  const { lost } = await openAll(
    { theme: 'dark' },
    {
      ...fullApi,
      netStatus: async () => ({ on: false, urls: [] }),
      backupList: async () => ({ list: [], status: { on: false, dir: 'C:/b', keep: 10 } }),
      pluginsList: async () => ({ plugins: [], error: '' })
    }
  );
  assert.deepEqual(lost, []);
});

// ---- 108, 109, 110: the commentary ----
/** a player that plays nothing: what was said, what waits to be over, and the ambient sounds that play */
function fakePlayer(Sound: Rec) {
  const spoken: string[] = [],
    plays: { stopped: boolean; vol: number }[] = [];
  let waiting: (() => void)[] = [];
  const S = Sound.state;
  S.backend = {
    speak(text: string, _o: unknown, done: () => void) {
      spoken.push(text);
      waiting.push(done);
    },
    file(_u: string, _o: unknown, done: () => void) {
      waiting.push(done);
    },
    stop() {
      const l = waiting;
      waiting = [];
      l.forEach(f => f()); // (as the browser: what is cut off says it is over)
    }
  };
  S.ambBackend = {
    play(_u: string, vol: number) {
      const p = { stopped: false, vol };
      plays.push(p);
      return { stop: () => void (p.stopped = true), volume: (v: number) => void (p.vol = v) };
    }
  };
  return { spoken, plays, finish: () => waiting.shift()?.(), alive: () => plays.filter(p => !p.stopped) };
}
const SOUND = 'data:audio/wav;base64,AAAA';
const paddockSet = (Sound: Rec) => {
  const d = Sound.defaultSet('Club');
  d.calls.dragprestaged.on = d.calls.dragstaged.on = true;
  d.calls.ambparaddock = { on: true, fadeIn: 0, fadeOut: 3, lines: [{ text: '', file: SOUND }] };
  return d;
};
test('110: stopVoice ends the speech and leaves the paddock playing, at its own volume, until green', () => {
  require('../renderer/dragcalls.js'); // (it adds the calls of a drag race to the list)
  const Sound = require('../renderer/sound.js');
  const p = fakePlayer(Sound),
    set = paddockSet(Sound),
    timers: (() => void)[] = [];
  Sound.state.later = (f: () => void) => timers.push(f);
  Sound.say(set, 'prerace', {});
  Sound.say(set, 'dragfinal', { driver: 'Ann' });
  assert.equal(p.alive().length, 1);
  const low = p.plays[0].vol;
  Sound.stopVoice();
  assert.equal(p.spoken.length, 1, 'what waited is not said');
  assert.equal(p.alive().length, 1, 'the paddock goes on');
  assert(p.plays[0].vol > low, 'and is not lowered any more');
  Sound.say(set, 'dragfinal', { driver: 'Ann' });
  assert.equal(p.spoken.length, 2, 'the next call is said');
  p.finish();
  Sound.ambientFor(set, 'lightsout');
  assert.equal(p.alive().length, 1, 'at green it fades');
  while (timers.length) timers.shift()!();
  assert.equal(p.alive().length, 0);
  Sound.ambientFor(set, 'prerace');
  Sound.stop();
  assert.equal(p.alive().length, 0, 'stop still ends everything');
});
test('109: the voices are asked for at the start, and the list of the editor is filled when they come', async () => {
  let asked = 0,
    come = () => {},
    voices: Rec[] = [];
  const g = globalThis as Rec,
    file = require.resolve('../renderer/sound.js');
  delete require.cache[file];
  g.speechSynthesis = { getVoices: () => (asked++, []), cancel() {} };
  try {
    require(file);
  } finally {
    delete g.speechSynthesis;
    delete require.cache[file];
  }
  assert(asked > 0, 'the browser is asked before the first call');
  const w = await windowOf({}, {}, { getVoices: () => voices, addEventListener: (_t: string, f: () => void) => (come = f), cancel() {} });
  w.run('audEd = { id: "a", draft: { ...Sound.defaultSet(), voice: "Daniel" }, dirty: false }');
  w.document.getElementById('view')!.innerHTML = '<b id="rest"></b><select id="au-voice"><option value="">Default voice</option></select>';
  const rest = w.document.getElementById('rest');
  voices = [{ name: 'Frank' }, { name: 'Daniel' }];
  come();
  const list = w.document.getElementById('au-voice')!;
  assert.equal(list.options.length, 3);
  assert.equal(list.value, 'Daniel');
  assert.equal(w.document.getElementById('rest'), rest, 'the rest of the page stays');
});
test('108: a sample run ends with its sounds, when something else stops the sound, and when the page is left', async () => {
  const w = await windowOf({}),
    { Sound } = w.ctx,
    p = fakePlayer(Sound),
    view = w.document.getElementById('view')!,
    begin = async () => {
      view.innerHTML = '<div id="ed"><div data-ab-samplebox></div></div>';
      p.spoken.length = 0;
      w.ctx.__d = paddockSet(Sound);
      w.run('audioSampleRace(document.getElementById("ed"), __d)');
      await settle();
    },
    playing = () => w.run('!!audSample'),
    on = async (n: number) => {
      for (let i = 0; i < n; i++) {
        p.finish();
        await settle();
        await settle();
      }
    };
  await begin();
  assert.equal(p.alive().length, 1);
  await on(3);
  assert(playing() && p.spoken.length === 4, 'it goes from call to call');
  await on(20);
  assert(!playing());
  assert.equal(p.alive().length, 0, 'the paddock ends with the run');
  // a Test button, or a race that goes quiet
  for (const how of ['Sound.stop()', 'Sound.stopVoice()']) {
    await begin();
    await on(1);
    w.run(how);
    await on(5);
    assert.equal(p.spoken.length, 2, how);
    assert(!playing(), how);
    Sound.stop();
  }
  // another tab, or a race
  await begin();
  w.run('state.tab = "rules"; render()');
  assert(!playing() && !p.alive().length);
  await on(5);
  assert.equal(p.spoken.length, 1);
  // another page of Customization: the editor is gone
  w.run('state.tab = "custom"');
  await begin();
  view.innerHTML = '';
  await on(3);
  assert(!playing() && !p.alive().length);
  assert.equal(p.spoken.length, 1);
});

// ---- 111: the first page of Timing Hardware ----
test('111: Timing Hardware opens on the Overview, also from the lights of the bar', async () => {
  const w = await windowOf({ timingHw: 'stage' });
  assert.equal(w.run('state.hwSub'), 'overview');
  w.body.insertAdjacentHTML('beforeend', '<div id="mb-lights"></div>');
  for (const go of ['sensors', 'hardware']) {
    w.run('state.hwSub = "trackmate"; state.tab = "rules"; render = () => {}; MainBar.openStatus()');
    const b = new El('button');
    b.dataset.stGo = go;
    w.document.getElementById('mb-status')!.append(b);
    b.click();
    assert.equal(w.run('state.settingsSub'), 'hardware', go);
    assert.equal(w.run('state.hwSub'), 'overview', go);
  }
});

// ---- 112: Find in every alphabet ----
test('112: Find finds names in every alphabet, and what holds no letter finds nothing', () => {
  const F = require('../renderer/findindex.js');
  const items = F.build({
    drivers: [
      { id: 'a', name: 'Иван Петров' },
      { id: 'b', name: 'Γιώργος' },
      { id: 'c', name: '山田 太郎' },
      { id: 'd', name: 'José' }
    ],
    actions: [{ id: 'start', t: 'Start the race', w: 'Do', icon: 'lights' }]
  });
  const best = (q: string) => F.search(items, q).best?.t;
  assert.equal(best('Иван'), 'Иван Петров');
  assert.equal(best('петр'), 'Иван Петров');
  assert.equal(best('γιωργος'), 'Γιώργος');
  assert.equal(best('山田'), '山田 太郎');
  assert.equal(best('jose'), 'José');
  assert.deepEqual(F.search(items, '!?').list, [], 'no action under Enter');
  assert.equal(best(' '), 'Start the race', 'an empty box still shows what you can do');
  assert.equal(best('>'), 'Start the race');
});

// ---- 114: the Help drawer ----
test('114: Escape closes the Help drawer without aborting the run, and Ctrl K opens Find beside it', async () => {
  const w = await windowOf({});
  const open = () => w.run('HelpDesk.open("hardware")'),
    isOpen = () => w.run('HelpDesk.isOpen()');
  open();
  assert(isOpen());
  const r = w.press('Escape');
  assert(!isOpen());
  assert(r.stopped && r.ev.defaultPrevented, 'the race window never sees this Escape');
  assert(!w.press('Escape').stopped, 'without the drawer Escape is not ours');
  // its search: the text first, then the drawer
  open();
  const q = w.document.querySelector('.hlp-drawer [data-help-search]')!;
  q.value = 'tree';
  assert(!w.press('Escape', q).stopped && isOpen());
  q.value = '';
  w.press('Escape', q);
  assert(!isOpen());
  // Ctrl K beside it; then Escape is for Find
  open();
  w.press('k', w.body, { ctrlKey: true });
  const find = w.document.querySelector('.mb-find-box')!;
  assert(find && !find.hidden);
  assert(!w.press('Escape', find.querySelector('input')!).stopped && isOpen());
  find.hidden = true;
  // a question over the page keeps both keys
  const dlg = new El('dialog');
  w.body.append(dlg);
  dlg.showModal();
  assert(!w.press('Escape').stopped && isOpen());
  w.press('k', w.body, { ctrlKey: true });
  assert(find.hidden);
});

// ---- 121, 122 and the rest of Help ----
test('121, 122, 3, 7, 13, 67: Help says what the app does', () => {
  const help = code('renderer/help.js'),
    E = require('../renderer/drag/event.js'),
    D = require('../renderer/dragdata.js');
  assert(!has(help, 'the best clean ET of the sessions') && has(help, 'A red light still counts'));
  // (the byes Help names are the byes a ladder makes)
  const byes = (n: number) => {
    const ids = Array.from({ length: n }, (_, i) => 'c' + i),
      l = E.createLadder(ids, D.profileOf(null));
    return l.pairs.filter((p: Rec) => p.round === 1 && !p.a !== !p.b).length;
  };
  assert(has(help, 'with 7 racers one, with 6 two, with 5 three'));
  assert.deepEqual([8, 7, 6, 5].map(byes), [0, 1, 2, 3]);
  assert(has(help, 'one <b>repair pause</b> per pair'));
  assert(has(help, 'unless the rule profile you chose has them off'));
  assert(has(help, 'switches the power of both lanes off'));
});
