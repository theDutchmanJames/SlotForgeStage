// DS-030, DS-200, DS-200b, DS-300 and DS-300 RC race timing (2.7.1: all five) and passive capture diagnostics for the DS-0045.
// No protocol commands are sent. Timing remains the race controller.
// Settings kept: dsType (the model that was chosen) and dsSerial (2.4.0: the serial settings, remembered like the model).
let dsc: any = {
  // any: the DS connection: its Web Serial port and streams (no DOM types yet), the capture, and the open port choice; other pages read it too
  dev: null,
  info: {},
  open: false,
  lines: [],
  t0: 0,
  bytes: 0,
  pieces: 0,
  last: null,
  cfg: Hardware.serialConfig(),
  gen: 0,
  omitted: 0,
  message: '',
  capture: null
};

// (2.4.0) the serial settings that were saved, the first time they are needed
const dscSavedCfg = () => {
  if (!dsc.cfgLoaded && typeof state !== 'undefined' && state.settings && state.settings.dsSerial)
    dsc.cfg = Hardware.serialConfig(state.settings.dsSerial);
  dsc.cfgLoaded = true;
  return dsc.cfg;
};
const DSC_SHOWN = 500,
  DSC_KEPT = 20000; // lines shown on the page; lines kept for saving (the oldest go first)
const dscType = () => {
  const t = (typeof state !== 'undefined' && state.settings && state.settings.dsType) || '';
  return Hardware.DS_TYPES.some(d => d[0] === t) ? t : '';
};
const dscSecs = () => ((performance.now() - dsc.t0) / 1000).toFixed(3).padStart(9);
const dscShow = () => {
  const l = document.getElementById('ds-log');
  if (l) {
    l.textContent = dsc.lines.slice(-DSC_SHOWN).join('\n');
    l.scrollTop = l.scrollHeight;
  }
};
// Serial traffic must not rebuild the entire monitor for every incoming chunk.
let dscPaint: ReturnType<typeof setTimeout> | null = null;
const dscRefresh = () => {
  if (dscPaint === null)
    dscPaint = setTimeout(() => {
      dscPaint = null;
      dscShow();
      dscStats();
    }, 100);
};
const dscPush = (text: string) => {
  dsc.lines.push(text);
  if (dsc.lines.length > DSC_KEPT) dsc.omitted += dsc.lines.splice(0, 2000).length;
  dscRefresh();
};
const dscLog = (bytes: Uint8Array) => {
  const ms = performance.now() - dsc.t0;
  for (let i = 0; i < bytes.length; i += 64) dscPush(Hardware.line(ms, '<-', bytes.slice(i, i + 64)));
};
const dscNote = (text: string) => dscPush('          ' + text);
const dscMsg = (t: string) => {
  dsc.message = t;
  const m = document.getElementById('ds-msg');
  if (m) m.textContent = t;
};
const dscStatsText = () =>
  !dsc.open
    ? dsc.pieces
      ? `Last connection: ${dsc.bytes} byte(s) received in ${dsc.pieces} piece(s).`
      : ''
    : dsc.pieces
      ? `Received: ${dsc.bytes} byte(s) in ${dsc.pieces} piece(s). The last one came ${(dsc.last / 1000).toFixed(1)} s after connecting.`
      : 'Connected. No data yet: check the serial settings and pass a car over a sensor.';
const dscStats = () => {
  const e = document.getElementById('ds-stats');
  if (e)
    e.textContent =
      dscStatsText() +
      (DsTiming.link.connected ? ' Decoded packets: ' + DsTiming.link.packets + '; rejected frames: ' + DsTiming.link.rejected + '.' : '');
};
const dscRedraw = () => {
  const b = document.getElementById('hwbox');
  if (b && document.getElementById('ds-log') && typeof renderDsSettings === 'function') renderDsSettings(b);
};

// A read error (a wrong speed gives framing errors, over and over): the same error in a row is one line with a count
function dscError(msg: string) {
  const e = dsc.err,
    lastLine = dsc.lines[dsc.lines.length - 1];
  if (e && e.msg === msg && lastLine === e.text) {
    e.n++;
    e.text = `${e.at}  ERROR  ${msg}  (${e.n} times)`;
    dsc.lines[dsc.lines.length - 1] = e.text;
    dscRefresh();
    return;
  }
  const at = dscSecs();
  dsc.err = { msg, n: 1, at, text: `${at}  ERROR  ${msg}` };
  dscPush(dsc.err.text);
}
function dscReceive(bytes: Uint8Array) {
  dsc.bytes += bytes.length;
  dsc.pieces++;
  dsc.last = performance.now() - dsc.t0;
  dscLog(bytes);
  DsTiming.link.feed(bytes);
}

// the control lines (CTS, DSR, DCD, RI) are written to the log whenever one of them changes: some units signal with them
async function dscPoll() {
  const names = { clearToSend: 'CTS', dataSetReady: 'DSR', dataCarrierDetect: 'DCD', ringIndicator: 'RI' };
  let last: string | null = null;
  const gen = dsc.gen,
    dev = dsc.dev;
  const tick = async () => {
    if (!dsc.open || dsc.gen !== gen) return;
    try {
      const sg = await dev.getSignals();
      if (!dsc.open || dsc.gen !== gen) return;
      const cur = Object.keys(names)
        .map(k => `${(names as Record<string, string>)[k]}=${sg[k] ? 1 : 0}`)
        .join(' ');
      if (cur !== last) {
        dscPush(`${dscSecs()}  LINES  ${cur}`);
        last = cur;
      }
    } catch (x) {
      /* port gone */
    }
    // Every 100 ms only while the log is on screen; otherwise once a second. Each read is a request to the serial driver, and some drivers
    // (virtual pairs, some USB adapters) answer slowly: a race does not need these lines, and the app should not keep asking for them ten times a second.
    if (dsc.open && dsc.gen === gen) setTimeout(tick, document.getElementById('ds-log') ? 100 : 1000);
  };
  tick();
}

// connect and listen. Nothing is written to the port.
let dscOpening = false,
  dscClosing = false,
  dscFinding = false,
  dscSaving = false;
async function dscReleasePort(dev: any) {
  // any: a Web Serial port (navigator.serial has no DOM types yet)
  dsc.needsClose = dev;
  try {
    await dev.close();
    dsc.needsClose = null;
    return true;
  } catch (x: unknown) {
    dscMsg('Could not close the port: ' + (x as Error).message + '. Use Retry disconnect before reconnecting.');
    return false;
  }
}
async function dscOpen() {
  if (dscOpening || dscClosing || dscFinding || dscSaving || dsc.needsClose || dsc.open) return false;
  dscOpening = true;
  dscRedraw();
  try {
    return await dscOpenNow();
  } finally {
    dscOpening = false;
    dscRedraw();
  }
}
async function dscOpenNow() {
  if (!dsc.dev || !dscType()) return false;
  const c = (dsc.cfg = Hardware.serialConfig(dscSavedCfg()));
  dsc.bytes = 0;
  dsc.pieces = 0;
  dsc.last = null;
  const dev = dsc.dev,
    type = dscType(),
    info = { ...dsc.info };
  let opened = false;
  dscMsg('');
  try {
    dsc.t0 = performance.now();
    await dev.open({ baudRate: c.baud, dataBits: c.data, stopBits: c.stop, parity: c.parity, flowControl: 'none' });
    opened = true;
    dsc.open = true;
    dsc.gen++;
    DsTiming.link.setConnected(true, type);
    dsc.capture = { type, info, cfg: { ...c } };
    dsc.err = null;
    dscNote(
      `-- connected to ${Hardware.dsTypeName(type)} / ${Hardware.describe('serial', info)} at ${c.baud} baud, ${c.data} data bits, parity ${c.parity}, ${c.stop} stop bit(s), DTR ${c.dtr ? 'on' : 'off'}, RTS ${c.rts ? 'on' : 'off'} --`
    );
    try {
      await dev.setSignals({ dataTerminalReady: c.dtr, requestToSend: c.rts });
    } catch (x: unknown) {
      dscError('Could not set DTR/RTS: ' + (x as Error).message);
    }
    dscPoll();
    dsc.loop = (async () => {
      // read until disconnected
      try {
        while (dsc.open && dev.readable) {
          const stream = dev.readable,
            reader = stream.getReader();
          dsc.reader = reader;
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              if (dsc.open && value && value.length) dscReceive(value);
            }
          } catch (x: unknown) {
            dscError((x as Error).name ? `${(x as Error).name}: ${(x as Error).message}` : (x as Error).message);
          } finally {
            reader.releaseLock();
            dsc.reader = null;
          }
          if (dev.readable === stream) break;
        }
      } catch (x: unknown) {
        dscError('Read failed: ' + (x as Error).message);
      }
      if (dsc.open) {
        dsc.open = false;
        dsc.gen++;
        DsTiming.link.setConnected(false);
        dscClosing = true;
        dscNote('-- receive stream ended --');
        try {
          if (await dscReleasePort(dev)) dscNote('-- connection closed --');
        } finally {
          dscClosing = false;
          dscRedraw();
        }
        if (!dsc.info.virtual && !dsc.needsClose) dscRetryStart(); // (2.7.1: a cable that came loose: try again until the box is back)
      }
    })();
    return true;
  } catch (x: unknown) {
    dsc.open = false;
    dsc.gen++;
    DsTiming.link.setConnected(false);
    if (opened) await dscReleasePort(dev);
    if (!dsc.needsClose)
      dscMsg(
        'Could not connect: ' +
          (x as Error).message +
          ' (is another program using this port? Close PC Lap Counter, Race Coordinator and other timing programs first.)'
      );
    return false;
  }
}
// (2.7.1) reconnecting by itself after the connection was lost (a cable that came loose, a box switched off and on):
// every 2 seconds, and at once when a serial port is plugged in, until the same port is back. Disconnect stops it.
// A race that was running stays paused: the person checks the track and resumes it in Timing.
let dscRetry: { timer: ReturnType<typeof setInterval> | null; dev: any; info: any; tries: number } | null = null; // any: a Web Serial port and its info
function dscRetryStop() {
  if (dscRetry && dscRetry.timer) clearInterval(dscRetry.timer);
  dscRetry = null;
}
function dscRetryStart() {
  dscRetryStop();
  dscRetry = { timer: null, dev: dsc.dev, info: { ...dsc.info }, tries: 0 };
  dscRetry.timer = setInterval(() => void dscRetryNow(), 2000);
  dscMsg('The connection to the DS box was lost. SlotForge Stage reconnects by itself as soon as the box is back.');
}
// one try -> reconnected?
async function dscRetryNow() {
  const r = dscRetry;
  if (!r) return false;
  if (dsc.open || (typeof state !== 'undefined' && Hardware.timingChosen(state.settings) !== 'ds')) {
    dscRetryStop();
    return false;
  }
  if (dscOpening || dscClosing || dscFinding || dscSaving || dsc.needsClose || typeof navigator === 'undefined' || !navigator.serial)
    return false;
  r.tries++;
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
  // (the person may have connected, found another port or switched hardware while the ports were listed)
  if (!port || dscRetry !== r || dsc.open || dscOpening || dscClosing || dscFinding || dscSaving || dsc.needsClose) return false;
  dsc.dev = port;
  dsc.info = { ...r.info };
  const ok = await dscOpen();
  if (ok && dscRetry === r) {
    dscRetryStop();
    dscNote('-- reconnected by itself --');
    dscMsg('Reconnected to the DS box. A race that was paused stays paused: check the track, then resume it in SlotForge Stage.');
  } else if (dscRetry === r)
    dscMsg('The connection to the DS box was lost. SlotForge Stage reconnects by itself as soon as the box is back.');
  return ok;
}
if (typeof navigator !== 'undefined' && navigator.serial && navigator.serial.addEventListener)
  navigator.serial.addEventListener('connect', () => void dscRetryNow());
async function dscClose() {
  dscRetryStop(); // (the person disconnected: no reconnecting by itself)
  if (dscOpening || dscClosing || (!dsc.open && !dsc.needsClose)) return;
  const dev = dsc.needsClose || dsc.dev;
  dscClosing = true;
  dsc.open = false;
  dsc.gen++;
  DsTiming.link.setConnected(false);
  dscRedraw();
  try {
    if (dsc.reader) await dsc.reader.cancel().catch(() => {});
    if (dsc.loop) await dsc.loop;
    if (await dscReleasePort(dev)) dscMsg('');
  } catch (x: unknown) {
    dsc.needsClose = dev;
    dscMsg('Could not close the port: ' + (x as Error).message + '. Use Retry disconnect.');
  } finally {
    dscClosing = false;
    dsc.reader = null;
    dsc.loop = null;
  }
  dscNote(
    `-- ${dsc.needsClose ? 'receive stopped; port close needs retry' : 'disconnected'}: ${dsc.bytes} byte(s) received in ${dsc.pieces} piece(s) --`
  );
  dscRedraw();
}

// (2.3.0) a port that was found by itself (hwdetect.js) or remembered: connected for timing with the model that was chosen. -> connected?
async function dscUsePort(port: any) {
  // any: a Web Serial port
  if (!port || dsc.open || dsc.needsClose || dscOpening || dscClosing || !DsTiming.supported(dscType())) return false;
  dsc.dev = port;
  dsc.info = port.getInfo ? port.getInfo() : {};
  return dscOpen();
}
// (2.3.0) a virtual box with imaginary cars, for this app session only: never remembered, so a race night never runs on it by mistake. -> connected?
async function dscUseVirtual() {
  if (dsc.open || dsc.needsClose || dscOpening || dscClosing || !DsTiming.supported(dscType())) return false;
  const lanes = Math.min(4, DsTiming.lanes(dscType()));
  dsc.dev = DsSim.createSim({ model: dscType(), lanes }).asPort();
  dsc.info = { portName: 'Virtual DS box (' + lanes + ' imaginary cars)', virtual: true };
  return dscOpen();
}
// at start: the remembered DS interface, when DS Electronics is the timing hardware in use and it is plugged in. Never asks anything.
async function dscAutoConnect() {
  try {
    const d = state.settings.dsDevice;
    if (!d || dsc.open || Hardware.timingChosen(state.settings) !== 'ds' || typeof navigator === 'undefined' || !navigator.serial)
      return false;
    const port = (await navigator.serial.getPorts()).find((p: any) => {
      // any: a Web Serial port
      const i = p.getInfo ? p.getInfo() : {};
      return i.usbVendorId === d.vid && i.usbProductId === d.pid;
    });
    return port ? await dscUsePort(port) : false;
  } catch (x) {
    return false;
  }
}

// (2.4.0 review) the port list the main process asked about (dsc.pick), drawn into the page that is on screen
function dscDrawPick() {
  const el = typeof document !== 'undefined' && document.getElementById('ds-pick');
  if (!el) return;
  const p = dsc.pick;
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
    dsc.pick = null;
    dscDrawPick();
    dsc.picked = i >= 0 && list[i] ? [list[i].portName, list[i].displayName].filter(Boolean).join(' · ') : '';
    p.res(i >= 0 && list[i] ? list[i].portId || list[i].deviceId : '');
  };
}
function renderDsSettings(box: HTMLElement) {
  const H = Hardware,
    can = typeof navigator !== 'undefined' && !!navigator.serial,
    type = dscType(),
    c = dscSavedCfg(),
    $ = (id: string) => document.getElementById(id),
    save = (patch: Partial<SF.Settings>) =>
      api.setSettings(patch).then(s => {
        state.settings = s;
      });
  const busy = dscOpening || dscClosing || dscFinding || dscSaving,
    off = dsc.open || dsc.needsClose || busy ? ' disabled' : '',
    guidance = H.dsGuidance(type);
  const sel = (id: string, label: string, list: (string | number)[], cur: string | number) =>
    `<label>${label} <select id="${id}"${off}>${list.map((v: string | number) => `<option${v === cur ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`;
  const connectionBody = `<div class="row interface-models" role="radiogroup" aria-label="Model of the DS unit"><strong>Unit</strong>${H.DS_TYPES.map(([id, name]) => `<label class="inline" style="white-space:nowrap"><input type="radio" name="dstype" value="${id}"${type === id ? ' checked' : ''}${off}> ${name}</label>`).join('')}</div>
    <div class="row"><button class="btn primary" id="ds-find" ${can && !dsc.open && !dsc.needsClose && !busy ? '' : 'disabled'}>Find the DS interface (COM port)</button>
      <button class="btn" id="ds-virtual" title="Imaginary cars that lap on a virtual ${type ? esc(H.dsTypeName(type)) : 'DS box'}: for trying DS timing without the hardware" ${!dsc.open && !dsc.needsClose && !busy && DsTiming.supported(type) ? '' : 'disabled'}>Use the virtual DS box</button>
      <button class="btn primary" id="ds-conn" ${dsc.dev && (type || dsc.needsClose) && !busy ? '' : 'disabled'}>${busy ? 'Please wait…' : dsc.needsClose ? 'Retry disconnect' : dsc.open ? 'Disconnect' : 'Connect'}</button>
      <span class="led${dsc.open ? ' on' : ''}" id="ds-led" role="img" aria-label="Connection: ${dsc.open ? 'connected' : 'not connected'}"></span>
      <span id="ds-dev" class="muted">${dsc.dev ? (dsc.open && type ? esc(H.dsTypeName(type)) + ' on ' : '') + esc(H.describe('serial', dsc.info)) + (dsc.open ? ' is connected' : '') : can ? 'No port chosen.' : 'COM ports can only be used in the desktop app.'}${dsc.dev && !type ? ' Choose the model above to connect.' : ''}</span><span id="ds-msg" class="muted" role="status"></span></div>
    <div id="ds-pick"></div>`;
  const serialBody = `<div class="interface-fields">${sel('ds-baud', 'Speed (baud)', H.BAUDS, c.baud)}${sel('ds-data', 'Data bits', [7, 8], c.data)}${sel('ds-parity', 'Parity', ['none', 'even', 'odd'], c.parity)}${sel('ds-stop', 'Stop bits', [1, 2], c.stop)}
      <label class="inline"><input type="checkbox" id="ds-dtr" ${c.dtr ? 'checked' : ''}${busy ? ' disabled' : ''}> DTR on</label><label class="inline"><input type="checkbox" id="ds-rts" ${c.rts ? 'checked' : ''}${busy ? ' disabled' : ''}> RTS on</label></div>
    <p class="muted">${esc(guidance.text)}</p>${guidance.baud ? `<button class="btn" id="ds-preset"${off}>Use ${guidance.baud} baud · 8N1</button>` : ''}
    <p class="muted">Model selection does not change your serial settings. The button above, when available, applies a reference starting point. DTR and RTS change control lines, not protocol commands. Disconnect before changing speed, data bits, parity or stop bits.</p>`;
  const guideBody = `<ol class="muted">
      <li>Switch the DS unit on, connect its serial cable to the computer and connect the lane sensors.</li>
      <li>Choose the model above, press <em>Find the DS interface</em>, choose the port, then press <em>Connect</em>. The light turns green. Close other timing programs first: only one program can use a COM port.</li>
      <li>Before each thing you do, type a note below and press <em>Add note</em>, then do it. For example: <em>lane 1: car over the sensor</em>, then lane 2 and so on for every lane. Let a car pass a few times so there are several laps. Press the buttons of the unit one at a time (start, stop and so on) with a note for each.</li>
      <li>If the unit shows times on its own display, add a note with what it shows (for example <em>display lane 1: 7.35</em>). That is the best way to find out how times are sent.</li>
      <li>If nothing appears, check your cable, model and the speed guidance in <em>Serial settings</em>. Framing errors can indicate a wrong speed. Dots in the text column are normal for binary data; use the hex bytes to compare captures. For a DS-200 / DS-300, press a box button or pass a car over a sensor after connecting.</li>
      <li>To compare with PC Lap Counter, close SlotForge Stage’s connection first, then open the matching DS interface and its <em>Debug</em> window. Capture the same sensor passes, displayed lap times and start / pause / resume / stop actions. Save both logs separately; their formats differ. A green COM connection in SlotForge Stage does not mean protocol synchronization or valid laps.</li>
      <li>Press <em>Save log</em> and send the file.</li></ol>`;
  const monitorBody = `<div class="row"><label>Note for the log <input type="text" id="ds-note" maxlength="200" ${dsc.open ? '' : 'disabled'}></label><button class="btn" id="ds-addnote" ${dsc.open ? '' : 'disabled'}>Add note</button>
      <button class="btn" id="ds-copy">Copy log</button><button class="btn primary" id="ds-save">Save log</button><button class="btn" id="ds-clear">Clear</button></div>
    <p id="ds-stats" class="muted" role="status"></p>
    <pre id="ds-log" class="hwlog tm-log" tabindex="0" aria-label="Data received from the unit"></pre>
    <p class="muted">The page shows the last ${DSC_SHOWN} lines and saves up to ${DSC_KEPT}. Long reads are split into 64-byte display rows; rows are not protocol packets. Omitted lines are reported in the saved file.</p>`;
  const checkBody = `<p class="muted">Check a saved SlotForge DS log for valid hex data and byte counts without connecting hardware. This checks the capture file, not DS protocol compatibility. It does not replay a race or send data to a port. PC Lap Counter debug files must be reviewed separately.</p><label>Choose capture log <input id="ds-check" type="file" accept=".txt,text/plain" style="max-width:100%"></label><p id="ds-check-result" role="status" class="muted"></p>`;
  box.innerHTML = HardwarePage.html({
    key: 'ds',
    title: 'DS Electronics',
    icon: '⌁',
    eyebrow: 'Timing interface',
    pills: [
      type ? H.dsTypeName(type) : 'Choose a model',
      'USB / serial',
      DsTiming.supported(type) ? 'Race timing · physical verification pending' : 'Capture only'
    ],
    connected: dsc.open,
    status: dsc.open
      ? DsTiming.supported(type)
        ? 'Connected for timing'
        : 'Listening'
      : dsc.needsClose
        ? 'Close needs retry'
        : 'Not connected',
    railTitle: 'Connect and test',
    description:
      '<strong>DS-030, DS-200, DS-200b, DS-300 and DS-300 RC race timing.</strong> Connect the serial output directly or through a USB-to-serial adapter, then select DS Electronics as the timing hardware in use. The DS-0045 remains capture-only. If the connection is lost, SlotForge Stage reconnects by itself when the box is back. Protocol replay tests passed; physical hardware verification is still outstanding.',
    helpTitle: 'SlotForge Stage controls the race',
    help: 'Start and resume in SlotForge Stage. DS stop, pause, abort or a connection fault pauses the race for review. SlotForge Stage does not control DS track power. Use manual pit controls: DS packets do not report a held pit sensor.',
    sections: [
      {
        id: 'connection',
        title: 'Model and connection',
        icon: '⌁',
        note: type ? H.dsTypeName(type) + ' · choose its port' : 'Choose the unit and COM port',
        ready: dsc.open,
        open: true,
        body: connectionBody
      },
      {
        id: 'serial',
        title: 'Serial settings',
        icon: '⚙',
        note: c.baud + ' baud · ' + c.data + ' data bits · ' + c.parity + ' parity',
        body: serialBody
      },
      {
        id: 'racing',
        title: 'Race timing',
        icon: '⚑',
        note: 'DS-030: 4 lanes · DS-200 / 200b: 2 · DS-300 / 300 RC: up to 8',
        open: true,
        body:
          `<div class="field" style="max-width:560px"><label for="ds-pause">When the race is paused</label><select id="ds-pause"><option value="stop"${state.settings.dsPause === 'count' ? '' : ' selected'}>Do not count laps driven during the pause</option><option value="count"${state.settings.dsPause === 'count' ? ' selected' : ''}>Keep those laps and add them when the race resumes</option></select><span class="muted hint">A DS cannot switch the track off, so cars may keep driving while SlotForge Stage is paused. Keep: the laps count, with the lap times the box measured; the race clock, the time limit and the race systems still stand still during the pause.</span></div>` +
          '<ol class="muted"><li>Choose your DS model, set the serial speed to match the box and connect. Press <em>Connect &amp; use</em> at the top of this page.</li><li>Before racing, check every lane using the live capture. Lane 1 on the DS is lane 1 in SlotForge Stage, and so on. A connected port alone does not confirm valid packets.</li><li>Prepare the DS box to report crossings, then start the race in SlotForge Stage. DS start/resume buttons never start Timing automatically.</li><li>First-crossing markers start lap measurement and never set a lap record. Consecutive laps use the DS measured duration. The first lap after a pause uses SlotForge Stage’s pause-adjusted clock; race elapsed time stays on Timing’s clock.</li><li>A lost connection, counter reset or missing packet pauses Timing for review. No missing laps are invented. Check the results before resuming manually. Stop physical cars separately: SlotForge Stage sends no DS power commands.</li></ol>'
      },
      { id: 'guide', title: 'How to make a capture', icon: '☷', note: 'A guided check · about 5 minutes', body: guideBody },
      {
        id: 'monitor',
        title: 'Live capture',
        icon: '≋',
        note: 'Add notes, inspect data and save a log',
        ready: dsc.open,
        body: monitorBody
      },
      { id: 'check', title: 'Check saved capture', icon: '✓', note: 'Offline byte-count and format check', body: checkBody }
    ],
    footer: '<p class="muted">The model and the serial settings are saved automatically. Save log exports the capture to a text file.</p>'
  });
  HardwarePage.bind(box, 'ds');
  dscShow();
  dscStats();
  dscMsg(dsc.message);

  // the main process lists the ports it found; the person picks one here
  // (2.4.0 review) the open question is kept in dsc.pick, so a redraw of the page shows it again instead of leaving it unanswered
  const choose = (list: SF.HwPickDevice[]) =>
    new Promise(res => {
      if (dsc.pick) dsc.pick.res(null);
      if (!$('ds-pick')) {
        dsc.pick = null;
        return res('');
      }
      dsc.pick = { list, res };
      dscDrawPick();
    });
  dscDrawPick();
  if (api.onHwChoose)
    api.onHwChoose(async (_kind: string, list: SF.HwPickDevice[]) => {
      const id = await choose(list);
      if (id !== null) api.hwChosen(id); // (null: an older question the main process already dropped)
    });

  $('ds-find').onclick = async () => {
    if (dsc.open || dsc.needsClose || dscOpening || dscClosing || dscFinding || dscSaving) return;
    dscFinding = true;
    dscRedraw();
    try {
      const port = await navigator.serial.requestPort();
      if (!port) return dscMsg('No port chosen.');
      dsc.dev = port;
      dsc.info = { ...(port.getInfo ? port.getInfo() : {}), ...(dsc.picked ? { portName: dsc.picked } : {}) };
      dsc.picked = '';
      dscMsg(''); // (the name the person picked, such as COM10, goes into saved captures)
      if (dsc.info.usbVendorId !== undefined) await save({ dsDevice: { vid: dsc.info.usbVendorId, pid: dsc.info.usbProductId } }); // (2.3.0: remembered, so it connects by itself next time)
    } catch (x: unknown) {
      dscMsg((x as Error).name === 'NotFoundError' ? 'No port chosen.' : 'Could not find a port: ' + (x as Error).message);
    } finally {
      dscFinding = false;
      dscRedraw();
    }
  };
  $('ds-virtual').onclick = async () => {
    if (dscFinding || dscSaving) return;
    await dscUseVirtual();
    dscRedraw();
  };
  $('ds-pause').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => save({ dsPause: e.target.value === 'count' ? 'count' : 'stop' });
  $('ds-conn').onclick = async () => {
    if (dsc.open || dsc.needsClose) await dscClose();
    else if (dscType()) await dscOpen();
    dscRedraw();
  };
  box.onchange = async (ev: Event) => {
    const t = ev.target as SF.FormControl;
    if (
      !dsc.open &&
      !dsc.needsClose &&
      !dscOpening &&
      !dscClosing &&
      !dscFinding &&
      !dscSaving &&
      t &&
      t.name === 'dstype' &&
      Hardware.DS_TYPES.some(d => d[0] === t.value)
    ) {
      const type = t.value;
      dscSaving = true;
      dscRedraw();
      try {
        await save({ dsType: type });
      } catch (x: unknown) {
        dscMsg('Could not save model: ' + (x as Error).message);
      } finally {
        dscSaving = false;
        dscRedraw();
      }
    }
  };
  const cfgSet = (patch: Record<string, unknown>) => {
    dsc.cfg = Hardware.serialConfig({ ...dscSavedCfg(), ...patch });
    api.setSettings({ dsSerial: dsc.cfg }).then(
      x => (state.settings = x),
      () => {}
    ); // (2.4.0: remembered)
  };
  $('ds-baud').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => cfgSet({ baud: Number(e.target.value) });
  $('ds-data').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => cfgSet({ data: Number(e.target.value) });
  $('ds-parity').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => cfgSet({ parity: e.target.value });
  $('ds-stop').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => cfgSet({ stop: Number(e.target.value) });
  if ($('ds-preset'))
    $('ds-preset').onclick = () => {
      if (dsc.open || dsc.needsClose || dscOpening || dscClosing || dscFinding || dscSaving) return;
      cfgSet({ baud: guidance.baud, data: 8, parity: 'none', stop: 1 });
      renderDsSettings(box);
    };
  const setSig = async () => {
    if (dsc.open) {
      const dev = dsc.dev,
        gen = dsc.gen,
        cfg = { ...dsc.cfg };
      try {
        await dev.setSignals({ dataTerminalReady: cfg.dtr, requestToSend: cfg.rts });
        if (dsc.open && dsc.gen === gen) dscNote(`-- DTR ${cfg.dtr ? 'on' : 'off'}, RTS ${cfg.rts ? 'on' : 'off'} --`);
      } catch (x: unknown) {
        if (dsc.open && dsc.gen === gen) dscMsg('Could not set the signals: ' + (x as Error).message);
      }
    }
  };
  $('ds-dtr').onchange = (e: SF.DomEventOn<HTMLInputElement>) => {
    cfgSet({ dtr: e.target.checked });
    setSig();
  };
  $('ds-rts').onchange = (e: SF.DomEventOn<HTMLInputElement>) => {
    cfgSet({ rts: e.target.checked });
    setSig();
  };
  const addNote = () => {
    const f = $('ds-note'),
      t = String((f && f.value) || '').trim();
    if (!dsc.open || !t) return;
    dscPush(`${dscSecs()}  NOTE  ${t}`);
    f.value = '';
  };
  $('ds-addnote').onclick = addNote;
  $('ds-note').onkeydown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addNote();
    }
  };
  const text = () =>
    Hardware.dsCapture(
      {
        version: Hardware.appVersion(typeof navigator !== 'undefined' ? navigator.userAgent : ''),
        when: new Date(),
        ...(dsc.capture || { type, info: dsc.dev ? dsc.info : null }),
        omitted: dsc.omitted
      },
      dsc.lines
    );
  $('ds-clear').onclick = () => {
    dsc.omitted += dsc.lines.length;
    dsc.lines = [];
    dsc.err = null;
    dscNote('-- log cleared by user; counters still describe this connection --');
    dscShow();
  };
  $('ds-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(text());
      dscMsg('Copied.');
    } catch (x: unknown) {
      dscMsg('Could not copy: ' + (x as Error).message);
    }
  };
  $('ds-save').onclick = () => {
    const a = document.createElement('a'),
      url = URL.createObjectURL(new Blob([text()], { type: 'text/plain' }));
    a.href = url;
    a.download = Hardware.dsFileName(dsc.capture?.type || type);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  let checkRequest = 0;
  $('ds-check').onchange = async (e: SF.DomEventOn<HTMLInputElement>) => {
    const request = ++checkRequest,
      output = $('ds-check-result'),
      file = e.target.files?.[0];
    output.textContent = '';
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw Error('Choose a capture smaller than 8 MB.');
      const result = H.dsInspectCapture(await file.text());
      if (request !== checkRequest || !output.isConnected) return;
      output.textContent = `${result.bytes} byte(s) in ${result.chunks} receive row(s), ${result.sessions} connection marker(s). ${result.chunks ? 'Hex data and byte counts agree.' : 'No received data to check.'}${result.omitted ? ` Incomplete capture: ${result.omitted} log lines were omitted.` : ''} This is not a protocol or hardware validation.`;
    } catch (x: unknown) {
      if (request === checkRequest && output.isConnected) output.textContent = 'Could not check capture: ' + (x as Error).message;
    }
  };
}
