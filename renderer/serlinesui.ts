// (2026-12) App Settings › Timing Hardware › Serial Port Sensors: the COM port, the virtual sensors, the pins' lanes, which change counts, DTR and RTS,
// and the Live monitor. Web Serial has no pin-change events, so the pins are read over and over while connected (slcPoll) and every reading goes to
// SerialLines.link (serlines.ts), which counts the laps. Settings kept: slConfig, slDevice (the remembered adapter), slAuto.
let slc: any = {
  // any: the connection: its Web Serial port (no DOM types yet) and its info, the open port choice, the monitor's lines; other pages read it too
  dev: null,
  info: {},
  open: false,
  gen: 0,
  t0: 0,
  lines: [] as string[],
  message: '',
  needsClose: null,
  pick: null,
  picked: ''
};
const SLC_SHOWN = 400,
  SLC_KEPT = 10000;
let slcOpening = false,
  slcClosing = false,
  slcFinding = false;
const slcCfg = (): SF.SerialLinesConfig =>
  SerialLines.config(typeof state !== 'undefined' && state.settings ? state.settings.slConfig : null);
const slcSecs = () => ((performance.now() - slc.t0) / 1000).toFixed(3).padStart(9);
const slcMsg = (t: string) => {
  slc.message = t;
  const m = typeof document !== 'undefined' && document.getElementById('sl-msg');
  if (m) m.textContent = t;
};
let slcPaint: ReturnType<typeof setTimeout> | null = null;
const slcShowLog = () => {
  const l = typeof document !== 'undefined' && document.getElementById('sl-log');
  if (l) {
    l.textContent = slc.lines.slice(-SLC_SHOWN).join('\n');
    l.scrollTop = l.scrollHeight;
  }
};
const slcPush = (text: string) => {
  slc.lines.push(text);
  if (slc.lines.length > SLC_KEPT) slc.lines.splice(0, 1000);
  if (slcPaint === null)
    slcPaint = setTimeout(() => {
      slcPaint = null;
      slcShowLog();
      slcStats();
    }, 100);
};
const slcNote = (text: string) => slcPush('          ' + text);
const slcStatsText = () => {
  const L = SerialLines.link,
    secs = (performance.now() - slc.t0) / 1000;
  return L.connected
    ? `${L.readings} readings (${secs > 1 ? Math.round(L.readings / secs) : '–'} a second) · ${L.changes} pin changes · ${L.hits} counted`
    : '';
};
const slcStats = () => {
  const e = typeof document !== 'undefined' && document.getElementById('sl-stats');
  if (e) e.textContent = slcStatsText();
};
// (the rate is shown while the monitor is on screen)
setInterval(slcStats, 1000);
const slcRedraw = () => {
  const b = typeof document !== 'undefined' && document.getElementById('hwbox');
  if (b && document.querySelector('.serlines-setup') && typeof renderSerLinesSettings === 'function') renderSerLinesSettings(b);
};
// the lights and the monitor follow every pin change; the time since the last counted change of a pin shows as its lap
const slcLastHit: number[] = [];
SerialLines.link.on((e: SF.SerialLinesEvent) => {
  const P = SerialLines.PINS[e.index];
  if (e.type === 'line') {
    const led = typeof document !== 'undefined' && document.getElementById('sl-led-' + e.index);
    if (led) {
      led.classList.toggle('on', e.on);
      led.setAttribute('aria-label', `${P[2]}: ${e.on ? 'on' : 'off'}`);
    }
    const said = typeof document !== 'undefined' && document.getElementById('sl-say-' + e.index);
    if (said && e.lane >= 0) said.textContent = `Lane ${e.lane + 1}: a car passed`;
    if (e.lane < 0) slcPush(`${slcSecs()}  ${P[2].padEnd(3)} ${e.on ? 'on ' : 'off'}`);
    return;
  }
  const last = slcLastHit[e.index];
  slcLastHit[e.index] = e.at;
  slcPush(
    `${slcSecs()}  ${P[2].padEnd(3)} ${e.on ? 'on ' : 'off'}  → lane ${e.lane + 1}${last !== undefined ? `   ${((e.at - last) / 1000).toFixed(3)} s since the last` : ''}`
  );
});

// ---- reading the pins ----
// (a reading is a request to the serial driver: the next one is asked as soon as the last one is in, with the page given its turn in between through a
// message (no timer: a timer waits at least about 10 ms on Windows, and a car on a short 1/43 detector section can be gone in less). A driver that
// answers faster than SLC_MAX_RATE readings a second gets a timer rest now and then, so it cannot keep a processor busy. The Live monitor shows the rate.)
const SLC_MAX_RATE = 4000;
const slcYield = () =>
  new Promise<void>(r => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      r();
    };
    ch.port2.postMessage(0);
  });
function slcPoll() {
  const gen = slc.gen,
    dev = slc.dev;
  void (async () => {
    let windowAt = performance.now(),
      inWindow = 0;
    while (slc.open && slc.gen === gen) {
      let sg: Record<string, unknown>;
      try {
        sg = await dev.getSignals();
      } catch (x: unknown) {
        if (slc.open && slc.gen === gen) await slcLost((x as Error).message);
        return;
      }
      if (!slc.open || slc.gen !== gen) return;
      const at = performance.now();
      SerialLines.link.feed(sg, at);
      if (at - windowAt >= 250) {
        windowAt = at;
        inWindow = 0;
      }
      if (++inWindow > SLC_MAX_RATE / 4) await new Promise(r => setTimeout(r, 0));
      else await slcYield();
    }
  })();
}
// the port went away (a cable that came loose, an adapter unplugged): closed, and tried again until it is back (not the virtual sensors)
async function slcLost(why: string) {
  slc.open = false;
  slc.gen++;
  SerialLines.link.setConnected(false);
  slcNote(`-- connection lost: ${why} --`);
  slcClosing = true;
  try {
    await slcRelease(slc.dev);
  } finally {
    slcClosing = false;
  }
  if (!slc.info.virtual && !slc.needsClose) slcRetryStart();
  slcRedraw();
}
async function slcRelease(dev: any) {
  // any: a Web Serial port
  slc.needsClose = dev;
  try {
    await dev.close();
    slc.needsClose = null;
    return true;
  } catch (x: unknown) {
    // (a port that is already gone cannot be closed: there is nothing left to close)
    if (/not open|closed|lost|disconnected|NetworkError/i.test(String((x as Error).message || x))) {
      slc.needsClose = null;
      return true;
    }
    slcMsg('Could not close the port: ' + (x as Error).message + '. Use Retry disconnect.');
    return false;
  }
}
async function slcOpen() {
  if (slcOpening || slcClosing || slcFinding || slc.needsClose || slc.open || !slc.dev) return false;
  slcOpening = true;
  slcRedraw();
  const dev = slc.dev,
    c = slcCfg();
  let opened = false;
  slcMsg('');
  try {
    slc.t0 = performance.now();
    await dev.open({ baudRate: SerialLines.BAUD, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' });
    opened = true;
    try {
      await dev.setSignals({ dataTerminalReady: c.dtr, requestToSend: c.rts });
    } catch (x: unknown) {
      slcNote('-- could not set DTR / RTS: ' + (x as Error).message + ' --');
    }
    slc.open = true;
    slc.gen++;
    SerialLines.link.setConfig(c);
    SerialLines.link.setConnected(true, !!slc.info.virtual);
    slcLastHit.length = 0;
    slcNote(
      `-- connected to ${slc.info.virtual ? 'the virtual sensors' : Hardware.describe('serial', slc.info)} at ${SerialLines.BAUD} baud, DTR ${c.dtr ? 'on' : 'off'}, RTS ${c.rts ? 'on' : 'off'} --`
    );
    slcPoll();
    return true;
  } catch (x: unknown) {
    slc.open = false;
    slc.gen++;
    SerialLines.link.setConnected(false);
    if (opened) await slcRelease(dev);
    if (!slc.needsClose)
      slcMsg(
        'Could not connect: ' +
          (x as Error).message +
          ' (is another program using this port? Close PC Lap Counter and other timing programs first: only one program can use a COM port.)'
      );
    return false;
  } finally {
    slcOpening = false;
    slcRedraw();
  }
}
async function slcClose() {
  slcRetryStop(); // (the person disconnected: no reconnecting by itself)
  if (slcOpening || slcClosing || (!slc.open && !slc.needsClose)) return;
  const dev = slc.needsClose || slc.dev;
  slcClosing = true;
  slc.open = false;
  slc.gen++;
  SerialLines.link.setConnected(false);
  try {
    if (await slcRelease(dev)) slcMsg('');
  } finally {
    slcClosing = false;
  }
  slcNote('-- disconnected --');
  slcRedraw();
}
// DTR and RTS changed on the page: the port that is open follows at once
async function slcSetSignals() {
  if (!slc.open) return;
  const c = slcCfg(),
    gen = slc.gen;
  try {
    await slc.dev.setSignals({ dataTerminalReady: c.dtr, requestToSend: c.rts });
    if (slc.open && slc.gen === gen) slcNote(`-- DTR ${c.dtr ? 'on' : 'off'}, RTS ${c.rts ? 'on' : 'off'} --`);
  } catch (x: unknown) {
    if (slc.open && slc.gen === gen) slcMsg('Could not set DTR / RTS: ' + (x as Error).message);
  }
}

// ---- reconnecting by itself: every 2 seconds, and at once when a serial port is plugged in, until the same adapter is back. Disconnect stops it. ----
let slcRetry: { timer: ReturnType<typeof setInterval> | null; dev: any; info: any } | null = null; // any: a Web Serial port and its info
function slcRetryStop() {
  if (slcRetry && slcRetry.timer) clearInterval(slcRetry.timer);
  slcRetry = null;
}
function slcRetryStart() {
  slcRetryStop();
  slcRetry = { timer: null, dev: slc.dev, info: { ...slc.info } };
  slcRetry.timer = setInterval(() => void slcRetryNow(), 2000);
  slcMsg('The connection to the serial port was lost. SlotForge Stage reconnects by itself as soon as it is back.');
}
async function slcRetryNow() {
  const r = slcRetry;
  if (!r) return false;
  if (slc.open || (typeof state !== 'undefined' && Hardware.timingChosen(state.settings) !== 'serlines')) {
    slcRetryStop();
    return false;
  }
  if (slcOpening || slcClosing || slcFinding || slc.needsClose || typeof navigator === 'undefined' || !navigator.serial) return false;
  let port: any = null; // any: a Web Serial port
  try {
    const ports = await navigator.serial.getPorts();
    const same = (p: any) => {
      // any: a Web Serial port
      const i = p.getInfo ? p.getInfo() : {};
      return r.info.usbVendorId !== undefined && i.usbVendorId === r.info.usbVendorId && i.usbProductId === r.info.usbProductId;
    };
    port = ports.find((p: any) => p === r.dev) || ports.find(same) || null; // any: a Web Serial port
  } catch (_) {
    return false;
  }
  if (!port || slcRetry !== r || slc.open || slcOpening || slcClosing || slc.needsClose) return false;
  slc.dev = port;
  slc.info = { ...r.info };
  const ok = await slcOpen();
  if (ok && slcRetry === r) {
    slcRetryStop();
    slcNote('-- reconnected by itself --');
    slcMsg('Reconnected. A race that was stopped stays stopped: check the track, then restart it in SlotForge Stage.');
  }
  return ok;
}
if (typeof navigator !== 'undefined' && navigator.serial && navigator.serial.addEventListener)
  navigator.serial.addEventListener('connect', () => void slcRetryNow());

// a port that was found by itself (hwdetect.ts) or remembered. -> connected?
async function slcUsePort(port: any) {
  // any: a Web Serial port
  if (!port || slc.open || slc.needsClose || slcOpening || slcClosing) return false;
  slc.dev = port;
  slc.info = port.getInfo ? port.getInfo() : {};
  if (slc.info.usbVendorId !== undefined && typeof api !== 'undefined')
    state.settings = await api.setSettings({ slDevice: { vid: slc.info.usbVendorId, pid: slc.info.usbProductId } });
  return slcOpen();
}
// the virtual sensors: imaginary cars on the pins that have a lane, for this app session only (never remembered)
async function slcUseVirtual() {
  if (slc.open || slc.needsClose || slcOpening || slcClosing) return false;
  slc.dev = SerialLinesSim.createSim({ lanes: () => slcCfg().lanes }).asPort();
  slc.info = { portName: 'Virtual sensors (imaginary cars)', virtual: true };
  return slcOpen();
}
// at start: the remembered adapter, when Serial Port Sensors is the timing hardware in use and it is plugged in. Never asks anything.
async function slcAutoConnect() {
  try {
    const d = state.settings.slDevice;
    if (!d || state.settings.slAuto === false || slc.open) return false;
    if (Hardware.timingChosen(state.settings) !== 'serlines' || typeof navigator === 'undefined' || !navigator.serial) return false;
    const port = (await navigator.serial.getPorts()).find((p: any) => {
      // any: a Web Serial port
      const i = p.getInfo ? p.getInfo() : {};
      return i.usbVendorId === d.vid && i.usbProductId === d.pid;
    });
    return port ? await slcUsePort(port) : false;
  } catch (x) {
    return false;
  }
}

// ---- the page ----
function slcDrawPick() {
  const el = typeof document !== 'undefined' && document.getElementById('sl-pick');
  if (!el) return;
  const p = slc.pick;
  if (!p) {
    el.innerHTML = '';
    el.onclick = null;
    return;
  }
  const list = p.list;
  el.innerHTML = `<div class="card"><strong>Choose a port</strong>${list.length ? list.map((d: SF.HwPickDevice, i: number) => `<div class="row"><button class="btn" data-pick="${i}">${esc(d.displayName || d.name || d.portName || 'Port')} <span class="muted">${esc(d.portName || '')} ${d.vendorId !== undefined ? '(' + Hardware.hex4(d.vendorId) + ':' + Hardware.hex4(d.productId) + ')' : ''}</span></button></div>`).join('') : '<p class="muted">No ports found. Check the cable, or the adapter.</p>'}<button class="btn" data-pick="-1">Cancel</button></div>`;
  el.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = ev.target.closest('[data-pick]');
    if (!b) return;
    const i = Number(b.dataset.pick);
    slc.pick = null;
    slcDrawPick();
    slc.picked = i >= 0 && list[i] ? [list[i].portName, list[i].displayName].filter(Boolean).join(' · ') : '';
    p.res(i >= 0 && list[i] ? list[i].portId || list[i].deviceId : '');
  };
}
function renderSerLinesSettings(box: HTMLElement) {
  const can = typeof navigator !== 'undefined' && !!navigator.serial,
    c = slcCfg(),
    L = SerialLines.link,
    lit = L.connected ? L.levels() : [false, false, false, false],
    busy = slcOpening || slcClosing || slcFinding,
    locked = typeof raceKept === 'function' && raceKept(),
    $ = (id: string) => document.getElementById(id),
    save = (patch: Partial<SF.Settings>) =>
      api.setSettings(patch).then(s => {
        state.settings = s;
      });
  const n = SerialLines.lanesCovered(c);
  const pins = SerialLines.PINS.map(([key, , short, long], i) => {
    const lane = c.lanes[i],
      opts =
        `<option value="-1"${lane < 0 ? ' selected' : ''}>Not used</option>` +
        Array.from(
          { length: SerialLines.MAX_LANES },
          (_, l) => `<option value="${l}"${lane === l ? ' selected' : ''}>Lane ${l + 1}</option>`
        ).join('');
    return (
      `<div class="tm-sensor${lane < 0 ? ' off' : ''}" data-pin="${key}"><span class="led${lit[i] ? ' on' : ''}" id="sl-led-${i}" role="img" aria-label="${short}: ${lit[i] ? 'on' : 'off'}"></span>` +
      `<span><b>${short} · ${long}</b><small id="sl-say-${i}">${lane < 0 ? 'Not used: choose a lane to count with it' : L.connected ? 'Pass a car to test it' : 'Connect, then pass a car to test it'}</small></span>` +
      `<select data-sl-lane="${i}" aria-label="Lane of ${short}"${locked ? ' disabled' : ''}>${opts}</select></div>`
    );
  }).join('');
  const portText = slc.dev
    ? (slc.info.virtual ? 'The virtual sensors' : esc(Hardware.describe('serial', slc.info))) + (slc.open ? ' is connected' : '')
    : can
      ? 'No port chosen.'
      : 'COM ports can only be used in the desktop app.';
  const connection = `<div class="row"><button class="btn primary" id="sl-find" ${can && !slc.open && !slc.needsClose && !busy ? '' : 'disabled'}>Find the serial port (COM port)</button>
      <button class="btn" id="sl-virtual" title="Imaginary cars that pass the sensors of the pins that have a lane: for trying Serial Port Sensors without a detector" ${!slc.open && !slc.needsClose && !busy ? '' : 'disabled'}>Use the virtual sensors</button>
      <button class="btn primary" id="sl-conn" ${slc.dev && !busy && !(locked && slc.open) ? '' : 'disabled'}>${busy ? 'Please wait…' : slc.needsClose ? 'Retry disconnect' : slc.open ? 'Disconnect' : 'Connect'}</button>
      <span class="led${slc.open ? ' on' : ''}" role="img" aria-label="Connection: ${slc.open ? 'connected' : 'not connected'}"></span>
      <span id="sl-dev" class="muted">${portText}</span><span id="sl-msg" class="muted" role="status"></span></div>
    <div id="sl-pick"></div>
    <div class="row"><label class="inline"><input type="checkbox" id="sl-auto"${state.settings.slAuto === false ? '' : ' checked'}> Remember this port and connect by itself when the app starts</label></div>
    <p class="muted">For lap detectors that signal on the serial port's control pins: the Scalextric RMS setup of PC Lap Counter (lane 1 on CTS, lane 2 on DSR, 9600 baud). Two more pins, DCD and RI, take lanes 3 and 4. Close other timing programs first: only one program can use a COM port.</p>`;
  const lanes = `<div class="tm-sensors">${pins}</div>
    <div class="row"><label>A lap counts when a pin <select id="sl-edge"${locked ? ' disabled' : ''}><option value="any"${c.edge === 'any' ? ' selected' : ''}>changes either way (as PC Lap Counter)</option><option value="on"${c.edge === 'on' ? ' selected' : ''}>switches on</option><option value="off"${c.edge === 'off' ? ' selected' : ''}>switches off</option></select></label></div>
    <div class="row"><strong>Power for the detector</strong><label class="inline"><input type="checkbox" id="sl-dtr"${c.dtr ? ' checked' : ''}> DTR on</label><label class="inline"><input type="checkbox" id="sl-rts"${c.rts ? ' checked' : ''}> RTS on</label></div>
    <p class="muted">PC Lap Counter's Scalextric RMS interface leaves DTR and RTS alone, so they are off here too. Switch them on only if your detector takes its power from them (its lights never change otherwise).</p>
    <p class="muted">The light beside a pin turns green while a car is on that sensor, so you can find which pin is which lane without starting a race: pass a car on lane 1, see which light flashes, and give that pin lane 1.</p>`;
  const racing = `<ol class="muted"><li>Start, pause and stop the race in SlotForge Stage. The detector cannot switch the track off: stop the cars yourself when the race is paused.</li>
    <li>Crossings while the race is paused are not counted.</li>
    <li>If the connection is lost the race stops. SlotForge Stage reconnects by itself when the port is back; check the track, then restart the race.</li>
    <li>A car gives two changes on its pin (arriving and leaving): the first one counts and the other is ignored. The race's minimum lap time also catches a car that bounces on the sensor.</li>
    <li>SlotForge Stage reads the pins over and over (there is no signal from the port when a pin changes), many times a second.</li></ol>`;
  const monitor = `<div class="row"><button class="btn" id="sl-copy">Copy log</button><button class="btn primary" id="sl-save">Save log</button><button class="btn" id="sl-clear">Clear</button></div>
    <p class="muted" id="sl-stats" role="status">${slcStatsText()}</p>
    <pre id="sl-log" class="hwlog tm-log" tabindex="0" aria-label="Pin changes"></pre>
    <p class="muted">Every change of a pin, with its time since connecting. A change that counts says its lane.</p>`;
  box.innerHTML = HardwarePage.html({
    key: 'serlines',
    title: 'Serial Port Sensors',
    icon: '⌁',
    eyebrow: 'Timing interface',
    pills: ['USB / serial', 'Up to 4 lanes', 'Not yet tested on a real track'],
    connected: slc.open,
    status: slc.open
      ? slc.info.virtual
        ? 'Virtual sensors'
        : 'Connected for timing'
      : slc.needsClose
        ? 'Close needs retry'
        : 'Not connected',
    railTitle: 'Connect and test',
    description:
      '<strong>Lap detectors on the serial port’s pins.</strong> Each lane’s sensor switches one of the four input pins (CTS, DSR, DCD, RI). Connect the serial port directly or through a USB-to-serial adapter, give each pin its lane, then choose Serial Port Sensors as the timing hardware in use.',
    helpTitle: 'SlotForge Stage controls the race',
    help: 'Start and resume in SlotForge Stage. A lost connection stops the race for review. SlotForge Stage cannot switch the track power through these pins.',
    sections: [
      { id: 'connection', title: 'Connection', icon: '⌁', note: 'Choose the COM port', ready: slc.open, open: true, body: connection },
      {
        id: 'lanes',
        title: 'Lane sensors',
        icon: '◉',
        note: `${n} lane${n === 1 ? '' : 's'} · ${SerialLines.edgeText(c.edge)}`,
        ready: n > 0,
        open: true,
        body: lanes
      },
      { id: 'racing', title: 'Race timing', icon: '⚑', note: 'What SlotForge Stage does during a race', open: true, body: racing },
      {
        id: 'monitor',
        title: 'Live monitor',
        icon: '≋',
        note: 'Every pin change, with its time',
        optional: true,
        ready: slc.open,
        body: monitor
      }
    ],
    footer: '<p class="muted">The settings are saved automatically.</p>'
  });
  HardwarePage.bind(box, 'serlines');
  slcShowLog();
  slcMsg(slc.message);
  slcDrawPick();
  // the main process lists the ports it found; the person picks one here (kept in slc.pick, so a redraw shows the open question again)
  const choose = (list: SF.HwPickDevice[]) =>
    new Promise(res => {
      if (slc.pick) slc.pick.res(null);
      if (!$('sl-pick')) {
        slc.pick = null;
        return res('');
      }
      slc.pick = { list, res };
      slcDrawPick();
    });
  if (api.onHwChoose)
    api.onHwChoose(async (_kind: string, list: SF.HwPickDevice[]) => {
      const id = await choose(list);
      if (id !== null) api.hwChosen(id);
    });
  $('sl-find').onclick = async () => {
    if (slc.open || slc.needsClose || busy) return;
    slcFinding = true;
    slcRedraw();
    try {
      const port = await navigator.serial.requestPort();
      if (!port) return slcMsg('No port chosen.');
      slc.dev = port;
      slc.info = { ...(port.getInfo ? port.getInfo() : {}), ...(slc.picked ? { portName: slc.picked } : {}) };
      slc.picked = '';
      slcMsg('');
      if (slc.info.usbVendorId !== undefined) await save({ slDevice: { vid: slc.info.usbVendorId, pid: slc.info.usbProductId } });
    } catch (x: unknown) {
      slcMsg((x as Error).name === 'NotFoundError' ? 'No port chosen.' : 'Could not find a port: ' + (x as Error).message);
    } finally {
      slcFinding = false;
      slcRedraw();
    }
  };
  $('sl-virtual').onclick = async () => {
    await slcUseVirtual();
    slcRedraw();
  };
  $('sl-conn').onclick = async () => {
    if (slc.open || slc.needsClose) await slcClose();
    else await slcOpen();
    slcRedraw();
  };
  $('sl-auto').onchange = (e: SF.DomEventOn<HTMLInputElement>) => save({ slAuto: e.target.checked });
  const setCfg = async (patch: Partial<SF.SerialLinesConfig>) => {
    const next = SerialLines.config({ ...slcCfg(), ...patch });
    await save({ slConfig: next });
    SerialLines.link.setConfig(next);
  };
  box.querySelectorAll('[data-sl-lane]').forEach((s: HTMLSelectElement) => {
    s.onchange = async () => {
      const lanesNow = slcCfg().lanes.slice();
      lanesNow[Number(s.dataset.slLane)] = Number(s.value);
      await setCfg({ lanes: lanesNow });
      renderSerLinesSettings(box);
    };
  });
  $('sl-edge').onchange = async (e: SF.DomEventOn<HTMLSelectElement>) => {
    await setCfg({ edge: e.target.value as SF.SerialLinesConfig['edge'] });
    renderSerLinesSettings(box);
  };
  $('sl-dtr').onchange = async (e: SF.DomEventOn<HTMLInputElement>) => {
    await setCfg({ dtr: e.target.checked });
    await slcSetSignals();
  };
  $('sl-rts').onchange = async (e: SF.DomEventOn<HTMLInputElement>) => {
    await setCfg({ rts: e.target.checked });
    await slcSetSignals();
  };
  const text = () =>
    `SlotForge Stage — Serial Port Sensors log\r\nSaved: ${new Date().toISOString()}\r\nPort: ${slc.info.virtual ? 'virtual sensors' : Hardware.describe('serial', slc.info)}\r\nPins: ${SerialLines.PINS.map(([, , s], i) => `${s}=${c.lanes[i] < 0 ? 'not used' : 'lane ' + (c.lanes[i] + 1)}`).join(', ')}; ${SerialLines.edgeText(c.edge)}; DTR ${c.dtr ? 'on' : 'off'}, RTS ${c.rts ? 'on' : 'off'}\r\n\r\n` +
    slc.lines.join('\r\n');
  if ($('sl-clear'))
    $('sl-clear').onclick = () => {
      slc.lines = [];
      slcShowLog();
    };
  if ($('sl-copy'))
    $('sl-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(text());
        slcMsg('Copied.');
      } catch (x: unknown) {
        slcMsg('Could not copy: ' + (x as Error).message);
      }
    };
  if ($('sl-save'))
    $('sl-save').onclick = () => {
      const a = document.createElement('a'),
        url = URL.createObjectURL(new Blob([text()], { type: 'text/plain' }));
      a.href = url;
      a.download = 'SlotForge Serial Port Sensors log.txt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
}
