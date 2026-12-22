// App Settings › Timing Hardware › SlotForge Mega, SlotForge Nano and SlotForge Uno (2026-12, docs/slotforge-mega/PROTOCOL.md, SlotForgeRestyle.md "SlotForge
// Mega"): an Arduino Mega, Nano or Uno wired as in the Slotcar Timing Setup Guide, running the SlotForge sketch (firmware/SlotForge). One page for the three
// boards (1.1.0): mgBoard says which, and the page draws that board, its pins and the guide's layouts for it (the Uno and Nano: layouts A and B). The connection (kept while the app runs, used by the race), "Start from the
// guide" (the number of lanes and the parts that are fitted decide every pin), the board with what is on each pin, Find a wire (trip a sensor or press a button:
// its pin lights up, ready to assign), a Test for every lamp and relay, the light states, Save to the Mega, and the download of the sketch.
// Settings kept in the app: mgBoard ('mega' | 'nano' | 'uno'), mgAuto, mgDevice ({ vid, pid }), mgVirtual, mgLanes, mgParts. Kept on the MEGA (P ... then W): the pin layout and its options.
// The finder is on only while this page is shown and no race is bound to the Mega.
const mg: {
  dev: any; // any: a Web Serial port, or the virtual Mega's asPort()
  info: { usbVendorId?: number; usbProductId?: number };
  open: boolean;
  writer: any; // any: the port's stream writer
  reader: any; // any: the port's stream reader
  gen: number;
  keep: ReturnType<typeof setInterval> | null;
  lines: string[];
  pick: { list: SF.HwPickDevice[]; res: (id: string | undefined) => void } | null;
  draft: Record<string, { role: string; arg: number; flags: number }> | null; // the layout being edited (sent to the Mega as it changes; saved with W)
  dirty: boolean;
  flash: Record<string, number>; // (1.2.0) the flag lights chosen but not saved on the board yet: flash (yellow), flashred. Apart from dirty, which is about the pins: a choice here must not keep the page from reading the board's pins
  sel: string; // the pin chosen on the board
  found: string; // the pin Find a wire heard last
  levels: Record<string, number>;
  msg: string;
} = { dev: null, info: {}, open: false, writer: null, reader: null, gen: 0, keep: null, lines: [], pick: null, draft: null, dirty: false, flash: {}, sel: '', found: '', levels: {}, msg: '' };

const mgEl = (id: string) => document.getElementById(id) as HTMLElement;
const mgLocked = () => (typeof raceKept === 'function' && raceKept()) || !!(typeof live !== 'undefined' && live?.mega);
// (1.1.0) the board of this page: the desk entry that is open (SlotForge Mega, Nano or Uno), else the board in use (mgBoard)
const mgBoard = (): 'mega' | 'nano' | 'uno' => {
  const st = typeof state !== 'undefined' ? state : null,
    sub = st ? st.hwSub : '';
  if (sub === 'mega' || sub === 'nano' || sub === 'uno') return sub;
  return SlotMega.boardOf(st && st.settings ? st.settings.mgBoard : '');
};
const mgW = () => SlotMega.SHORT_NAMES[mgBoard()]; // 'Mega', 'Nano', 'Uno'
const mgSettings = () => {
  const s: SF.Settings = (typeof state !== 'undefined' && state.settings) || {},
    max = SlotMega.maxLanesOf(mgBoard());
  return {
    auto: s.mgAuto !== false,
    virtual: s.mgVirtual === true,
    device: s.mgDevice || null,
    lanes: Number(s.mgLanes) >= 1 && Number(s.mgLanes) <= max ? Number(s.mgLanes) : 2,
    parts: { sectors: false, laneCalls: false, central: true, yellow: true, startLight: true, flags: true, ...(s.mgParts || {}) }
  };
};
function mgNote(text: string) {
  mg.lines.push(text);
  if (mg.lines.length > 300) mg.lines.shift();
}
function mgMsg(text: string) {
  mg.msg = text;
  const el = document.getElementById('mg-msg');
  if (el) el.textContent = text;
}
async function mgSend(bytes: Uint8Array) {
  if (!mg.open || !mg.writer) return false;
  if (SlotMega.link.hold(bytes)) return true; // (the Mega may be starting: it goes out once the Mega is heard)
  try {
    await mg.writer.write(bytes);
    mgNote('-> ' + String.fromCharCode(...Array.from(bytes)).trim());
    return true;
  } catch (x: unknown) {
    mgMsg('Could not send: ' + (x as Error).message);
    return false;
  }
}
// ---- the connection ----
let mgOpening = false;
async function mgOpen() {
  if (mgOpening || !mg.dev) return false;
  mgOpening = true;
  try {
    const L = SlotMega.link;
    await mg.dev.open({ baudRate: SlotMega.BAUD, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
    mg.open = true;
    mgNote(mg.dev.virtual ? `-- connected to the virtual ${mgW()} --` : `-- connected at ${SlotMega.BAUD} baud --`);
    try {
      await mg.dev.setSignals({ dataTerminalReady: true, requestToSend: true });
    } catch (x) {
      /* not every port can */
    }
    mg.writer = mg.dev.writable ? mg.dev.writable.getWriter() : null;
    L.setSender((b: Uint8Array) => {
      mg.writer.write(b).catch(() => {});
    });
    L.setGuard(!mg.dev.virtual); // (a real Mega's bootloader must not hear a byte while it starts; the virtual one has none)
    L.setConnected(true);
    const gen = ++mg.gen;
    (async () => {
      while (mg.open && mg.gen === gen && mg.dev.readable) {
        mg.reader = mg.dev.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await mg.reader.read();
            if (done) break;
            if (mg.open && mg.gen === gen && value && value.length) L.feed(value);
          }
        } catch (x: unknown) {
          mgNote('ERROR ' + (x as Error).message);
        } finally {
          try {
            mg.reader.releaseLock();
          } catch (e) {
            /* gone */
          }
        }
      }
      if (mg.open && mg.gen === gen) {
        mg.open = false;
        if (mg.keep) clearInterval(mg.keep);
        mg.keep = null;
        L.setConnected(false);
        mgNote(`-- the ${mgW()} went away --`);
        try {
          if (mg.writer) mg.writer.releaseLock();
          mg.writer = null;
          await mg.dev.close();
        } catch (x) {
          /* it is gone */
        }
        mgRedraw();
      }
    })();
    // a Mega resets when its port opens: give it a moment, then hello and the saved layout
    setTimeout(async () => {
      if (!mg.open || mg.gen !== gen) return;
      await mgSend(SlotMega.C.hello());
      await mgSend(SlotMega.C.dump());
      for (const [k, v] of Object.entries(mg.flash)) await mgSend(SlotMega.C.option(k, v)); // (flag lights chosen before it was connected, not saved yet)
      mgWatchPage();
    }, 1800);
    // the keep-alive while connected (the race sends its own too; two are harmless). The Mega goes safe only after the first one.
    mg.keep = setInterval(() => {
      if (mg.open) void mgSend(SlotMega.C.keepalive());
    }, SlotMega.KEEPALIVE_MS);
    return true;
  } catch (x: unknown) {
    mg.open = false;
    mgMsg('Could not open the port: ' + (x as Error).message);
    return false;
  } finally {
    mgOpening = false;
  }
}
async function mgClose() {
  if (!mg.open) return;
  mg.open = false;
  if (mg.keep) clearInterval(mg.keep);
  mg.keep = null;
  SlotMega.link.setConnected(false);
  try {
    if (mg.reader) await mg.reader.cancel().catch(() => {});
    if (mg.writer) {
      mg.writer.releaseLock();
      mg.writer = null;
    }
    await mg.dev.close();
  } catch (x) {
    /* already closed */
  }
  mgNote('-- disconnected --');
}
// another board: what the page knew of the last one (its pins, an unsaved change, its flag lights) is not this one's, and must never be saved on it
function mgForget() {
  if (!mg.dev) return; // (the first board: a layout made ready before it was connected stays)
  mg.draft = null;
  mg.dirty = false;
  mg.flash = {};
  SlotMega.link.layout = {};
  SlotMega.link.options = {};
}
async function mgUsePort(port: any) {
  // any: a Web Serial port
  if (!port || mg.open) return false;
  if (mg.dev !== port) mgForget();
  mg.dev = port;
  mg.info = port.getInfo ? port.getInfo() : {};
  return mgOpen();
}
// a virtual board of the board in use, for this app session (the setup guide's "Try a virtual one")
async function mgUseVirtual() {
  if (mg.open) return false;
  const t = mgSettings(),
    board = SlotMega.boardOf(typeof state !== 'undefined' && state.settings ? state.settings.mgBoard : '');
  mg.dev = SlotMegaSim.createSim({ layout: SlotMega.layout(t.lanes, t.parts, board), board }).asPort();
  mg.info = mg.dev.getInfo();
  return mgOpen();
}
async function mgAutoConnect(force = false) {
  try {
    const t = mgSettings();
    if ((!t.auto && !force) || mg.open || Hardware.timingChosen(state.settings) !== 'mega') return false;
    if (t.virtual) {
      mg.dev = SlotMegaSim.createSim({ layout: SlotMega.layout(t.lanes, t.parts, mgBoard()), board: mgBoard() }).asPort();
      mg.info = mg.dev.getInfo();
      return await mgOpen();
    }
    if (!t.device || typeof navigator === 'undefined' || !navigator.serial) return false;
    const ports = await navigator.serial.getPorts();
    const port = ports.find((p: any) => {
      // any: a Web Serial port
      const i = p.getInfo ? p.getInfo() : {};
      return i.usbVendorId === t.device!.vid && (t.device!.pid === undefined || i.usbProductId === t.device!.pid);
    });
    if (!port) return false;
    mg.dev = port;
    mg.info = port.getInfo();
    return await mgOpen();
  } catch (x) {
    return false;
  }
}
// the finder runs while this page is on screen and nothing races on the Mega
function mgWatchPage() {
  const on = mg.open && !!document.getElementById('mg-board') && !mgLocked();
  void mgSend(SlotMega.C.finder(on));
}
// what the Mega says, while this page is shown: the board and the panels follow it
let mgOff: (() => void) | null = null;
function mgListen() {
  if (mgOff) return;
  mgOff = SlotMega.link.on((e: any) => {
    // any: a link event (its fields depend on its type)
    if (!document.getElementById('mg-board')) {
      if (e.type === 'finder' && mg.open) void mgSend(SlotMega.C.finder(false)); // (the page is gone: the finder stops)
      return;
    }
    if (e.type === 'finder') {
      mg.levels[e.pin] = e.level;
      mg.found = e.pin;
      mgPaintPins();
      mgDrawFound();
    } else if (e.type === 'layout') {
      if (!mg.dirty) mg.draft = { ...e.pins };
      mgRedraw();
    } else if (e.type === 'state') mgDrawState();
    else if (e.type === 'hello' || e.type === 'safe') mgRedraw();
    else if (e.type === 'message') mgMsg(`The ${mgW()}: ` + e.text);
    else if (e.type === 'hit' || e.type === 'call' || e.type === 'yellow') mgDrawState();
  });
}
function mgRedraw() {
  const box = document.getElementById('mg-page');
  if (box && box.parentElement) renderMegaSettings(box.parentElement as HTMLElement);
}

// ---- drawing ----
const mgGroupOf = (role: string) =>
  ['finish', 'sector1', 'sector2'].includes(role) ? 's' : ['central', 'yellow', 'lanecall'].includes(role) ? 'b' : ['power', 'full'].includes(role) ? 'r' : role === 'none' ? '' : 'l';
function mgPinHtml(pin: string) {
  const p = mg.draft && mg.draft[pin],
    g = p ? mgGroupOf(p.role) : '',
    serial = SlotMega.SERIAL.has(pin),
    fast = SlotMega.fastOf(mgBoard()).has(pin);
  return `<button type="button" class="mg-pin${g ? ' g-' + g : ''}${mg.sel === pin ? ' sel' : ''}${serial ? ' ser' : ''}${fast ? ' fast' : ''}" data-mg-pin="${pin}" title="${esc(pin + (p ? ' · ' + SlotMega.roleLabel(p) : serial ? ' · USB serial, not used' : ' · not used') + (fast ? ' · fast pin (0.001 s)' : ''))}"${serial ? ' disabled' : ''}>${pin}</button>`;
}
// a header place that is not one of the board's pins (3V3, REF, the Nano's A6/A7): drawn greyed, not clickable
const mgDeadPin = (label: string, why: string) => `<span class="mg-pin ser" title="${esc(label + ' · ' + why)}">${esc(label)}</span>`;
function mgBoardHtml() {
  const b = mgBoard(),
    key = `<div class="mg-key"><i class="g-s"></i>sensors <i class="g-b"></i>buttons <i class="g-r"></i>relays <i class="g-l"></i>lights</div>`;
  if (b === 'uno')
    // (1.1.0) the Uno R3: the digital header along the top (D13 to D0, as on the board), the analog header along the bottom
    return `<div class="mg-board mg-uno" id="mg-board" role="group" aria-label="The Arduino Uno's pins"><div class="mg-row"><span class="mg-usb">USB</span>${Array.from({ length: 14 }, (_, i) => mgPinHtml('D' + (13 - i))).join('')}</div>
    <div class="mg-mid"><div class="mg-chip"><b>Arduino Uno R3</b><span>Click a pin to see or change what is on it. Every pin is a fast pin (0.001 s).</span>${key}</div></div>
    <div class="mg-row">${Array.from({ length: 6 }, (_, i) => mgPinHtml('A' + i)).join('')}</div></div>`;
  if (b === 'nano')
    // (1.1.0) the Nano V3: two rows of pins, as on the board (A6 and A7 read analog only: greyed)
    return `<div class="mg-board mg-nano" id="mg-board" role="group" aria-label="The Arduino Nano's pins"><div class="mg-row"><span class="mg-usb">USB</span>${mgPinHtml('D13')}${mgDeadPin('3V3', 'power')}${mgDeadPin('REF', 'analog reference')}${Array.from({ length: 6 }, (_, i) => mgPinHtml('A' + i)).join('')}${mgDeadPin('A6', 'analog only: not used')}${mgDeadPin('A7', 'analog only: not used')}</div>
    <div class="mg-mid"><div class="mg-chip"><b>Arduino Nano V3</b><span>Click a pin to see or change what is on it. Every pin is a fast pin (0.001 s).</span>${key}</div></div>
    <div class="mg-row">${['D1', 'D0'].map(mgPinHtml).join('')}${Array.from({ length: 11 }, (_, i) => mgPinHtml('D' + (2 + i))).join('')}</div></div>`;
  const top = [...Array.from({ length: 14 }, (_, i) => 'D' + (13 - i)), ...Array.from({ length: 8 }, (_, i) => 'D' + (14 + i))],
    right = Array.from({ length: 32 }, (_, i) => 'D' + (22 + i)),
    bottom = Array.from({ length: 16 }, (_, i) => 'A' + i);
  return `<div class="mg-board" id="mg-board" role="group" aria-label="The Arduino Mega's pins"><div class="mg-row"><span class="mg-usb">USB</span>${top.map(mgPinHtml).join('')}</div>
    <div class="mg-mid"><div class="mg-chip"><b>Arduino Mega 2560</b><span>Click a pin to see or change what is on it. <i class="mg-fastmark"></i> fast pin</span>
    <div class="mg-key"><i class="g-s"></i>sensors <i class="g-b"></i>buttons <i class="g-r"></i>relays <i class="g-l"></i>lights</div></div>
    <div class="mg-dbl">${right.map(mgPinHtml).join('')}</div></div>
    <div class="mg-row">${bottom.map(mgPinHtml).join('')}</div></div>`;
}
function mgPaintPins() {
  document.querySelectorAll('#mg-board [data-mg-pin]').forEach((el: Element) => {
    const pin = (el as HTMLElement).dataset.mgPin!;
    el.classList.toggle('low', mg.levels[pin] === 0);
    el.classList.toggle('heard', mg.found === pin);
  });
}
const mgRoleOptions = (cur: string, pin: string) =>
  SlotMega.ROLES.filter((r: { key: string; kind: string }) => r.kind !== 'output' || !SlotMega.NO_OUTPUT.has(pin) || r.key === cur)
    .map((r: { key: string; label: string }) => `<option value="${r.key}"${r.key === cur ? ' selected' : ''}>${esc(r.label)}</option>`)
    .join('');
const mgArgOptions = (role: string, cur: number) => {
  const r = SlotMega.roleOf(role),
    n = r.arg === 'lane' ? SlotMega.maxLanesOf(mgBoard()) : r.arg === 'red' ? 5 : 0;
  return n
    ? `<select data-mg-arg aria-label="${r.arg === 'lane' ? 'Lane' : 'Which red'}">${Array.from({ length: n }, (_, i) => `<option value="${i + 1}"${cur === i + 1 ? ' selected' : ''}>${r.arg === 'lane' ? 'Lane ' : 'Red '}${i + 1}</option>`).join('')}</select>`
    : '';
};
// the pin chosen on the board: its role, lane or red, inverted, and Test for an output
function mgPinEditorHtml() {
  if (!mg.sel) return '<p class="muted">Choose a pin on the board, or trip a sensor or press a button: its pin lights up here.</p>';
  const p = (mg.draft && mg.draft[mg.sel]) || { role: 'none', arg: 0, flags: 0 },
    r = SlotMega.roleOf(p.role),
    out = r.kind === 'output' || r.key === 'none';
  return `<div class="mg-edit" data-mg-edit="${mg.sel}"><b>${mg.sel}</b>${SlotMega.fastOf(mgBoard()).has(mg.sel) ? '<span class="mg-tag">fast</span>' : ''}
    <select data-mg-role aria-label="What is on ${mg.sel}">${mgRoleOptions(p.role, mg.sel)}</select>${mgArgOptions(p.role, p.arg)}
    ${r.key !== 'none' ? `<label class="mg-inv" title="${r.kind === 'input' ? 'For a sensor or button that is active HIGH' : 'For a module that switches on a LOW input'}"><input type="checkbox" data-mg-inv${p.flags & 1 ? ' checked' : ''}> Inverted</label>` : ''}
    ${out ? `<button type="button" class="btn sm" data-mg-test="${mg.sel}">Test</button>` : ''}</div>`;
}
function mgDrawFound() {
  const el = document.getElementById('mg-found');
  if (!el) return;
  const pin = mg.found,
    p = pin && mg.draft ? mg.draft[pin] : null;
  el.innerHTML = pin
    ? `<b>${pin}</b> answered${mg.levels[pin] === 0 ? ' (low now)' : ''}: ${p ? esc(SlotMega.roleLabel(p)) : 'nothing is set on it yet'}. <button type="button" class="btn sm" data-mg-pick="${pin}">${p ? 'Change' : 'Assign'}</button>`
    : '<span class="muted">Waiting… break a beam or press a button.</span>';
}
function mgDrawState() {
  const el = document.getElementById('mg-state'),
    q = SlotMega.link.q;
  if (!el) return;
  const cause: Record<string, string> = { c: 'the central call is pushed in', l: 'a lane call stopped the track', y: 'the yellow button is pushed in', s: 'safe state: no word from SlotForge Stage', t: '', '-': '' };
  el.innerHTML = q
    ? `<span class="mg-chip-s ${q.power ? 'on' : 'off'}">Track power ${q.power ? 'on' : 'off'}</span><span class="mg-chip-s ${q.full ? 'on' : 'warn'}">${q.full ? 'Full voltage' : 'Reduced voltage'}</span><span class="mg-chip-s">Lights: ${esc(({ '0': 'off', G: 'green', Y: 'yellow', S: 'red', A: 'all' } as Record<string, string>)[q.lights] || q.lights + ' reds')}</span>${cause[q.cause] ? `<span class="mg-chip-s warn">${esc(cause[q.cause])}</span>` : ''}`
    : `<span class="muted">No state from the ${mgW()} yet.</span>`;
}
function mgRolesHtml() {
  const lay = mg.draft || {},
    groups: [string, string][] = [
      ['s', 'Sensors'],
      ['b', 'Buttons'],
      ['r', 'Relays'],
      ['l', 'Lights']
    ];
  const rows = (g: string) =>
    Object.entries(lay)
      .filter(([, p]) => mgGroupOf(p.role) === g)
      .sort((a, b) => SlotMega.roleLabel(a[1]).localeCompare(SlotMega.roleLabel(b[1]), undefined, { numeric: true }))
      .map(
        ([pin, p]) =>
          `<div class="mg-rrow"><button type="button" class="mg-ptag g-${g}" data-mg-pick="${pin}">${pin}</button><span>${esc(SlotMega.roleLabel(p))}</span>${
            g === 'r' || g === 'l' ? `<button type="button" class="btn sm" data-mg-test="${pin}">Test</button>` : `<i class="mg-live${mg.levels[pin] === 0 ? ' on' : ''}" aria-hidden="true"></i>`
          }</div>`
      )
      .join('');
  const any = Object.keys(lay).length;
  return any
    ? groups
        .map(([g, label]) => {
          const r = rows(g);
          return r ? `<div class="mg-rgroup"><h4>${label}</h4>${r}</div>` : '';
        })
        .join('')
    : '<p class="muted">Nothing is set yet: start from the guide above, or assign pins with Find a wire.</p>';
}
// (1.2.0) the flag lights: steady or flashing, for the yellow and the red flag (options of the board: O flash, O flashred)
const mgFlashOf = (key: string) => (key !== 'flashred' || SlotMega.link.canHold() !== false) && (mg.flash[key] ?? (SlotMega.link.options[key] || 0)) === 1;
function mgFlashHtml() {
  const old = SlotMega.link.connected && SlotMega.link.canHold() === false; // (a sketch before 1.2.0 cannot flash the red ones)
  if (old) delete mg.flash.flashred;
  const row = (key: string, label: string, off: boolean) =>
    `<div class="mg-flash" role="group" aria-label="${label}"><span>${label}</span><span class="seg">${[0, 1]
      .map(v => {
        const on = mgFlashOf(key) === !!v;
        return `<button type="button" class="btn sm${on ? ' on' : ''}" aria-pressed="${on}" data-mg-flash="${key}" data-v="${v}" data-mg-config${off ? ' disabled' : ''}>${v ? 'Flashing' : 'Steady'}</button>`;
      })
      .join('')}</span></div>`;
  return (
    row('flash', 'Yellow flag', false) +
    row('flashred', 'Red flag', old) +
    (old ? `<p class="muted">Flashing red needs sketch 1.2.0 on the ${mgW()}: download it above and upload it.</p>` : '')
  );
}
function renderMegaSettings(box: HTMLElement) {
  mgListen();
  const t = mgSettings(),
    L = SlotMega.link,
    v = L.version,
    can = typeof navigator !== 'undefined' && !!navigator.serial,
    locked = mgLocked();
  if (!mg.draft && L.connected && Object.keys(L.layout).length) mg.draft = { ...L.layout };
  if (!mg.draft) mg.draft = {};
  const board = mgBoard(),
    W = mgW(),
    uno = board !== 'mega',
    // (an Uno or Nano with more than 2 lanes, the guide's layout B, has no pins for sectors, lane calls or the start light bridge: those count as off)
    parts = uno && t.lanes > 2 ? { ...t.parts, sectors: false, laneCalls: false, startLight: false } : t.parts,
    problems = SlotMega.problemsOf(t.lanes, parts, board),
    step = SlotMega.guideStep(t.lanes, parts, board),
    warn = SlotMega.check(mg.draft, board);
  // (an Uno or Nano with more than 2 lanes, the guide's layout B, has no pins for sectors, lane calls or the start light bridge)
  const off = (k: string) => (k === 'sectors' && t.lanes > 8) || (uno && t.lanes > 2 && ['sectors', 'laneCalls', 'startLight'].includes(k));
  const part = (k: string, label: string, hint: string) =>
    `<label class="mg-part" title="${esc(hint)}"><input type="checkbox" data-mg-part="${k}"${(parts as Record<string, boolean>)[k] && !off(k) ? ' checked' : ''}${off(k) ? ' disabled' : ''}> ${label}</label>`;
  box.innerHTML = `<div class="interface-setup mg-setup" id="mg-page">
  <div class="card mg-conn"><div class="row"><i class="hd-dot ${mg.open ? 'use' : 'off'}" aria-hidden="true"></i><b>SlotForge ${W}</b>
    <span class="muted">${mg.dev ? (mg.dev.virtual ? 'Virtual ' + (v && v.board ? SlotMega.SHORT_NAMES[SlotMega.boardOf(v.board)] : W) : esc(Hardware.describe('serial', mg.info))) + (mg.open ? ' · connected' : '') : 'No board chosen'}${v ? ` · sketch ${esc(v.version)}${v.version !== SlotMega.VERSION ? ` (SlotForge Stage ships ${SlotMega.VERSION}: download it and flash the ${W}${SlotMega.newerOrSame(v.version, '1.2.0') ? '' : '. Pit stops on the finish-line sensor need 1.2.0'})` : ''}` : ''}${v && v.board && v.board !== board ? ` · this is ${mg.dev && mg.dev.virtual ? 'a virtual' : 'an Arduino'} ${esc(SlotMega.SHORT_NAMES[SlotMega.boardOf(v.board)])}: choose SlotForge ${esc(SlotMega.SHORT_NAMES[SlotMega.boardOf(v.board)])}` : ''}${L.safe ? ' · SAFE STATE (no word from SlotForge Stage)' : ''}</span>
    <span class="grow"></span>
    <button class="btn" id="mg-find" ${can ? '' : 'disabled'} data-mg-config>Find the ${W}</button>
    <button class="btn primary" id="mg-conn" ${mg.dev ? '' : 'disabled'}>${mg.open ? 'Disconnect' : 'Connect'}</button>
    <button class="btn" id="mg-download">Download the sketch</button></div>
    <div class="row muted"><label><input type="checkbox" id="mg-auto"${t.auto ? ' checked' : ''}> Connect when the app starts</label><label><input type="checkbox" id="mg-virtual"${t.virtual ? ' checked' : ''}> Use the virtual ${W} (no board needed)</label></div>
    <div id="mg-pick"></div>
    ${locked ? `<p class="mg-lock">A race uses the ${W} now: finish or leave it before changing pins or testing lamps.</p>` : ''}
    <p id="mg-msg" class="muted" role="status">${esc(mg.msg)}</p></div>

  <div class="card"><h3>Start from the guide</h3>
    <p class="muted">Choose how many lanes and which parts your track has: Timing fills in every pin as the Slotcar Timing Setup Guide wires it${uno ? ` for the ${W} (its chapter "The Arduino Uno R3 or Nano V3 instead of the Mega": layout A on 1 or 2 lanes, layout B on 3 to 8 lanes)` : ''}. Fix any wire that went elsewhere with Find a wire.</p>
    <div class="mg-guide"><label>Lanes <select id="mg-lanes" data-mg-config>${Array.from({ length: SlotMega.maxLanesOf(board) }, (_, i) => `<option value="${i + 1}"${t.lanes === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label>
    ${part('sectors', 'Sectors', 'Two more beams per lane: three sector times a lap (up to 8 lanes)')}${part('laneCalls', 'Lane calls', 'A call button at every driver station')}${part('central', 'Central call', 'The race director’s latching stop button')}${part('yellow', 'Yellow call', 'The yellow flag button: slower track')}${part('startLight', 'Startlights', 'The start light bridge: greens, yellows, five reds')}${part('flags', 'Flags', 'Red and yellow flag lights beside the track')}</div>
    <p class="mg-name"><b>${esc(SlotMega.layoutName(t.lanes, parts))}</b>${step ? ` <span class="muted">· guide ${uno ? 'layout' : 'step'} ${esc(step)}</span>` : ' <span class="muted">· not drawn in the guide: its pins follow the guide’s rules</span>'}</p>
    ${problems.map((p: string) => `<p class="mg-warn">${esc(p)}</p>`).join('')}
    <div class="row"><button class="btn" id="mg-apply" data-mg-config${problems.length ? ' disabled' : ''}>Use this layout</button><span class="muted">Replaces the pins below. Nothing is saved on the ${W} until you press Save to the ${W}.</span></div></div>

  <div class="card"><h3>The board</h3>${mgBoardHtml()}
    <div class="mg-grid">
      <div><h4>Find a wire</h4><p class="muted">Break a beam or press a button: the pin that answers lights up on the board.${mg.open ? '' : ' Connect first.'}</p><div id="mg-found" class="mg-found"></div>
        <h4>The pin</h4><div id="mg-editor">${mgPinEditorHtml()}</div>
        <h4>Lights and track</h4><div class="row mg-states">${[
          ['3', 'Countdown 3'],
          ['G', 'Racing'],
          ['Y', 'Yellow'],
          ['R', 'Red flag'],
          ['S', 'Paused or finished'],
          ['A', 'All lamps'],
          ['0', 'Off']
        ]
          .map(([k, l]) => `<button type="button" class="btn sm" data-mg-show="${k}" data-mg-config>${l}</button>`)
          .join('')}</div><div id="mg-state" class="mg-statebar"></div>
        <h4>Flag lights</h4><p class="muted">How the lamps show a flag; try it with the buttons above. Kept on the board with Save to the ${W}.</p>${mgFlashHtml()}</div>
      <div><h4>What is on which pin</h4><div id="mg-roles">${mgRolesHtml()}</div>
        ${warn.length ? `<div class="mg-warns">${warn.map((w: string) => `<p class="mg-warn">${esc(w)}</p>`).join('')}</div>` : ''}
        <div class="row"><button class="btn primary" id="mg-save" data-mg-config${mg.open ? '' : ' disabled'}>Save to the ${W}</button>${mg.dirty || Object.keys(mg.flash).length ? `<span class="mg-tag warn">Not saved on the ${W} yet</span>` : ''}</div></div>
    </div></div></div>`;
  box.querySelectorAll('[data-mg-config]').forEach((el: Element) => {
    if (locked) (el as HTMLButtonElement).disabled = true;
  });
  mgPaintPins();
  mgDrawFound();
  mgDrawState();
  mgDrawPick();
  if (api.onHwChoose)
    api.onHwChoose(async (_kind: string, list: SF.HwPickDevice[]) => {
      api.hwChosen(await mgChoose(list));
    });
  mgWatchPage();
  const save = async (patch: Partial<SF.Settings>) => {
    state.settings = await api.setSettings(patch);
  };
  const may = () => {
    if (!mgLocked()) return true;
    mgMsg(`Finish or leave the race before changing the ${mgW()}.`);
    return false;
  };
  const setPin = (pin: string, p: { role: string; arg: number; flags: number } | null) => {
    // (one pin changed on a page that does not know the board's other pins yet would replace them all at Save)
    if (!SlotMega.link.layoutRead && !Object.keys(mg.draft || {}).length)
      return mgMsg(mg.open ? `Still reading the pins of the ${W}: try again in a moment.` : `Connect the ${W} first, so its own pins are read, or start from the guide.`);
    if (!mg.draft) mg.draft = {};
    if (!p || p.role === 'none') delete mg.draft[pin];
    else mg.draft[pin] = p;
    mg.dirty = true;
    void mgSend(SlotMega.C.pin(pin, p && p.role !== 'none' ? p : null));
  };
  (mgEl('mg-find') as HTMLButtonElement).onclick = async () => {
    if (!may()) return;
    try {
      const dev = await navigator.serial.requestPort();
      if (!dev) return mgMsg('No board chosen.');
      if (mg.open) await mgClose();
      mgForget();
      mg.dev = dev;
      mg.info = dev.getInfo ? dev.getInfo() : {};
      if (mg.info.usbVendorId !== undefined) await save({ mgDevice: { vid: mg.info.usbVendorId, pid: mg.info.usbProductId }, mgVirtual: false, mgBoard: board });
      await mgOpen();
      renderMegaSettings(box);
    } catch (x: unknown) {
      mgMsg((x as Error).name === 'NotFoundError' ? 'No board chosen.' : 'Could not find the board: ' + (x as Error).message);
    }
  };
  (mgEl('mg-conn') as HTMLButtonElement).onclick = async () => {
    if (mg.open) {
      if (!may()) return;
      await mgClose();
    } else await mgOpen();
    renderMegaSettings(box);
  };
  (mgEl('mg-auto') as HTMLInputElement).onchange = (e: Event) => save({ mgAuto: (e.target as HTMLInputElement).checked });
  (mgEl('mg-virtual') as HTMLInputElement).onchange = async (e: Event) => {
    if (!may()) return;
    const on = (e.target as HTMLInputElement).checked;
    await save(on ? { mgVirtual: true, mgBoard: board } : { mgVirtual: false });
    if (on && state.settings.timingHw !== 'mega') await setTimingHw('mega');
    if (mg.open) await mgClose();
    mgForget();
    if (on) {
      mg.dev = SlotMegaSim.createSim({ layout: SlotMega.layout(t.lanes, t.parts, board), board }).asPort();
      mg.info = mg.dev.getInfo();
      await mgOpen();
    } else mg.dev = null;
    renderMegaSettings(box);
  };
  (mgEl('mg-download') as HTMLButtonElement).onclick = mgDownloadSketch;
  (mgEl('mg-lanes') as HTMLSelectElement).onchange = async (e: Event) => {
    await save({ mgLanes: Number((e.target as HTMLSelectElement).value) });
    renderMegaSettings(box);
  };
  (mgEl('mg-apply') as HTMLButtonElement).onclick = async () => {
    if (!may()) return;
    if (Object.keys(mg.draft || {}).length && !confirm('Replace every pin with the layout of the guide?')) return;
    mg.draft = SlotMega.layout(t.lanes, parts, board);
    mg.dirty = true;
    for (const b of SlotMega.layoutCommands(mg.draft, board)) await mgSend(b);
    mgMsg(mg.open ? `The layout is on the ${W}: test it, then Save to the ${W}.` : `The layout is ready: connect the ${W}, then Save to the ${W}.`);
    renderMegaSettings(box);
  };
  (mgEl('mg-save') as HTMLButtonElement).onclick = async () => {
    if (!may()) return;
    // (nothing changed and the board's own pins not read yet: what the page shows may not be what is on the board)
    if (!mg.dirty && mg.open && !SlotMega.link.layoutRead) return mgMsg(`Still reading the pins of the ${W}: try again in a moment.`);
    for (const b of SlotMega.layoutCommands(mg.draft || {}, board)) await mgSend(b);
    for (const [k, v] of Object.entries(mg.flash)) await mgSend(SlotMega.C.option(k, v));
    if (await mgSend(SlotMega.C.save())) {
      mg.dirty = false;
      for (const k of Object.keys(mg.flash)) SlotMega.link.options[k] = mg.flash[k]; // (until the board's dump says so)
      mg.flash = {};
      mgMsg(`Saved on the ${W}: it keeps this layout, also without the PC.`);
      await mgSend(SlotMega.C.dump());
    }
    renderMegaSettings(box);
  };
  box.onchange = async (ev: Event) => {
    const el = ev.target as HTMLInputElement;
    if (el.dataset.mgPart) {
      await save({ mgParts: { ...t.parts, [el.dataset.mgPart]: el.checked } });
      return renderMegaSettings(box);
    }
    const edit = el.closest('[data-mg-edit]') as HTMLElement | null;
    if (!edit || !may()) return;
    const pin = edit.dataset.mgEdit!,
      cur = (mg.draft && mg.draft[pin]) || { role: 'none', arg: 0, flags: 0 };
    if (el.matches('[data-mg-role]')) {
      const r = SlotMega.roleOf(el.value);
      setPin(pin, { role: r.key, arg: r.arg ? 1 : 0, flags: 0 });
    } else if (el.matches('[data-mg-arg]')) setPin(pin, { ...cur, arg: Number(el.value) });
    else if (el.matches('[data-mg-inv]')) setPin(pin, { ...cur, flags: el.checked ? 1 : 0 });
    renderMegaSettings(box);
  };
  box.onclick = async (ev: MouseEvent) => {
    const el = (ev.target as Element).closest('button') as HTMLButtonElement | null;
    if (!el || el.disabled) return;
    const d = el.dataset;
    if (d.mgPin || d.mgPick) {
      mg.sel = (d.mgPin || d.mgPick)!;
      const ed = document.getElementById('mg-editor');
      if (ed) ed.innerHTML = mgPinEditorHtml();
      document.querySelectorAll('#mg-board .mg-pin').forEach(p => p.classList.toggle('sel', (p as HTMLElement).dataset.mgPin === mg.sel));
      return;
    }
    if (d.mgTest) {
      if (!may()) return;
      const p = mg.draft && mg.draft[d.mgTest];
      if (p && p.role === 'power' && !confirm('Testing Relay A switches the TRACK POWER on for a moment. Is the track clear?')) return;
      if (!mg.open) return mgMsg(`Connect the ${W} first.`);
      await mgSend(SlotMega.C.test(d.mgTest, 700));
      mgMsg(`${d.mgTest} is on for 0.7 s: look which lamp lights${p ? ' (' + SlotMega.roleLabel(p) + ')' : ''}.`);
      return;
    }
    if (d.mgFlash) {
      if (!may()) return;
      const key = d.mgFlash,
        v = Number(d.v) === 1 ? 1 : 0;
      if (mgFlashOf(key) === !!v) return;
      mg.flash[key] = v;
      await mgSend(SlotMega.C.option(key, v));
      renderMegaSettings(box);
      return;
    }
    if (d.mgShow) {
      if (!may()) return;
      if (!mg.open) return mgMsg(`Connect the ${W} first.`);
      // (the red flag's own state is of sketch 1.2.0: an older one shows its red)
      await mgSend(SlotMega.C.lights(d.mgShow === 'R' && SlotMega.link.canHold() !== true ? 'S' : d.mgShow));
      mgMsg(d.mgShow === '0' ? 'The lights are off.' : 'Shown on the lights. Off turns them off again.');
    }
  };
}
// the zip of the sketch, handed out by the browser's download
function mgDownloadSketch() {
  if (typeof MegaSketch === 'undefined' || !MegaSketch.files) return mgMsg('The sketch is not in this build of SlotForge Stage.');
  // (1.1.0) one sketch for the three boards, handed out under the board's name: the Arduino IDE wants the folder and the .ino named alike
  const board = mgBoard(),
    W = mgW(),
    base = 'SlotForge' + W,
    rename = (name: string) => name.replace(/^SlotForge\//, base + '/').replace(/\/SlotForge\.ino$/, '/' + base + '.ino'),
    ideBoard = board === 'mega' ? '"Arduino Mega or Mega 2560"' : board === 'uno' ? '"Arduino Uno"' : '"Arduino Nano" (a clone may need Processor "ATmega328P (Old Bootloader)")';
  const files = Object.keys(MegaSketch.files).map(name => ({ name: rename(name), text: MegaSketch.files[name] }));
  files.push({
    name: base + '/README.txt',
    text: `SlotForge ${W} sketch ${MegaSketch.version}\r\n\r\n1. Install the Arduino IDE 2 (arduino.cc) and, under Boards Manager, "Arduino AVR Boards".\r\n2. Unzip this file and open ${base}/${base}.ino in the IDE.\r\n3. Tools > Board: ${ideBoard}. Tools > Port: the board.\r\n4. Upload.\r\n5. In SlotForge Stage: App Settings > Timing Hardware > SlotForge ${W} > Find the ${W}. Start from the guide, test every pin, then Save to the ${W}.\r\n`
  });
  const bytes = ZipFile.make(files),
    a = document.createElement('a'),
    zip = `${base}-${MegaSketch.version}.zip`;
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  a.download = zip;
  document.body.appendChild(a);
  a.click();
  a.remove();
  mgMsg(`Sketch ${MegaSketch.version} saved as ${zip} (in your Downloads folder).`);
}
// choosing the COM port: the main process lists the ports it found and asks the page to show them
function mgDrawPick() {
  const el = document.getElementById('mg-pick');
  if (!el) return;
  const p = mg.pick;
  if (!p) {
    el.innerHTML = '';
    el.onclick = null;
    return;
  }
  el.innerHTML = `<div class="card"><strong>Choose a port</strong>${p.list.length ? p.list.map((d: SF.HwPickDevice, i: number) => `<div class="row"><button class="btn" data-pickport="${i}">${esc(d.displayName || d.name || d.portName || 'Port')} <span class="muted">${esc(d.portName || '')}</span></button></div>`).join('') : '<p class="muted">No ports found. Check the cable.</p>'}<button class="btn" data-pickport="-1">Cancel</button></div>`;
  el.onclick = (ev: MouseEvent) => {
    const b = (ev.target as Element).closest('[data-pickport]') as HTMLElement | null;
    if (!b) return;
    ev.stopPropagation();
    const i = Number(b.dataset.pickport),
      q = mg.pick;
    mg.pick = null;
    mgDrawPick();
    if (q) q.res(i >= 0 && q.list[i] ? q.list[i].portId || q.list[i].deviceId : '');
  };
}
const mgChoose = (list: SF.HwPickDevice[]) =>
  new Promise<string | undefined>(res => {
    if (mg.pick) mg.pick.res('');
    if (!document.getElementById('mg-pick')) return res('');
    mg.pick = { list, res };
    mgDrawPick();
  });
