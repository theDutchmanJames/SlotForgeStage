// What the core of the app can tell about how the computer and the app are doing (1.60.0, the Performance line): the processes and their CPU, the graphics, the screen,
// the computer, the processor's temperature and speed (Linux), how long the core was stuck, and how the race save and the database go. Everything is given to it (app, screen, os, process,
// the database, a function that reads a text file), so it can be tested without Electron. The window turns the answer into a line and a report (renderer/perf.js).
const STEP = 100; // the core looks at the clock every 100 ms to see whether it was stuck
const KEEP = 60000; // ...and remembers it for a minute
const IDLE_STOP = 30000; // nobody asked for 30 seconds: it stops looking (nothing runs when the Performance line is not shown)
const STALL_MIN = 100; // a stall of 100 ms or more is written down with its clock time (1.60.1)
const STALLS_KEEP = 10,
  MARKS_KEEP = 20; // (the last ten stalls and the last twenty notes are kept and given; 1.61.1: twenty notes, the saves and the lists sent add to them)
const WATCH_MIN = 20; // a full save of the database, or a list sent to the window, that takes 20 ms or more is written down as a note (1.61.1)

function createCollector(d: SF.PerfCollectorDeps) {
  const now = d.now || Date.now,
    setI = d.setInterval || setInterval,
    clearI = d.clearInterval || clearInterval;
  const st: SF.PerfCollectorState = { timer: null, last: 0, lags: [], all: 0, asked: 0, gpuDevice: null, stalls: [], marks: [] };
  const sample = () => {
    const t = now(),
      lag = Math.max(0, t - st.last - STEP);
    st.last = t;
    st.lags.push([t, lag]);
    if (lag > st.all) st.all = lag;
    if (lag >= STALL_MIN) {
      st.stalls.push({ at: t, ms: lag });
      while (st.stalls.length > STALLS_KEEP) st.stalls.shift();
    }
    while (st.lags.length && t - st.lags[0][0] > KEEP) st.lags.shift();
    if (t - st.asked > IDLE_STOP) stop();
  };
  const stop = () => {
    if (st.timer !== null) {
      clearI(st.timer);
      st.timer = null;
    }
  };
  const touch = () => {
    st.asked = now();
    if (st.timer === null) {
      st.last = now();
      st.timer = setI(sample, STEP);
      if (st.timer && st.timer.unref) st.timer.unref();
    }
  };
  const lagOf = (ms: number) => {
    const t = now();
    let m = 0;
    st.lags.forEach(([at, l]: [number, number]) => {
      if (t - at <= ms && l > m) m = l;
    });
    return m;
  };
  const text = async (p: string): Promise<string | null> => {
    try {
      const s = await d.readText(p);
      return typeof s === 'string' ? s : null;
    } catch {
      return null;
    }
  };

  async function gpuDevice() {
    if (st.gpuDevice !== null) return st.gpuDevice;
    let timer;
    try {
      const info = await Promise.race([
        d.app.getGPUInfo('basic'),
        new Promise((_, no) => {
          timer = setTimeout(() => no(new Error('slow')), 800);
        })
      ]);
      const devs = (info && Array.isArray(info.gpuDevice) ? info.gpuDevice : []).filter(Boolean),
        dev = devs.find((x: { active?: boolean }) => x.active) || devs[0] || {};
      const aux = (info && info.auxAttributes) || {};
      const name =
        [aux.glRenderer, dev.deviceString, dev.driverVendor, dev.driverVersion].filter(x => typeof x === 'string' && x).join(' ') ||
        (dev.vendorId ? `vendor ${dev.vendorId} device ${dev.deviceId}` : '');
      st.gpuDevice = name;
    } catch {
      return '';
    } finally {
      clearTimeout(timer);
    } // (an answer that did not come is not kept: asked again next time)
    return st.gpuDevice;
  }

  // the answer; touch() first, so the sampling is running from the first question on
  async function collect() {
    touch();
    const out: SF.PerfReport = { at: now() };
    try {
      out.metrics = (d.app.getAppMetrics() || []).map((m: SF.PerfProcessMetric) => ({
        type: m.type,
        pid: m.pid,
        cpu: m.cpu && m.cpu.percentCPUUsage,
        memMB: m.memory && m.memory.workingSetSize ? m.memory.workingSetSize / 1024 : 0
      }));
    } catch {
      out.metrics = [];
    }
    try {
      out.gpuStatus = d.app.getGPUFeatureStatus();
    } catch {
      out.gpuStatus = {};
    }
    out.gpuDevice = await gpuDevice();
    try {
      const s = d.screen.getPrimaryDisplay();
      out.display = { width: s.size.width, height: s.size.height, scale: s.scaleFactor, count: d.screen.getAllDisplays().length };
    } catch {
      out.display = {};
    }
    const env = d.process.env || {};
    out.session = env.XDG_SESSION_TYPE || (env.WAYLAND_DISPLAY ? 'wayland' : env.DISPLAY ? 'x11' : '');
    out.switches = (d.process.argv || []).filter((a: string) =>
      /^--(disable-gpu|enable-gpu|ignore-gpu|use-gl|use-angle|ozone|enable-features|disable-features|in-process-gpu|disable-software|force-device-scale|enable-unsafe-webgpu|no-sandbox)/.test(
        a
      )
    );
    try {
      const cpus = d.os.cpus() || [];
      out.os = {
        platform: d.os.platform(),
        arch: d.os.arch(),
        release: d.os.release(),
        cpuModel: cpus[0] ? cpus[0].model : '',
        cpus: cpus.length,
        memoryMB: Math.round(d.os.totalmem() / 1048576),
        freeMB: Math.round(d.os.freemem() / 1048576),
        load: d.os.loadavg()
      };
    } catch {
      out.os = {};
    }
    if (d.os && d.os.platform && d.os.platform() === 'linux') {
      // a Raspberry Pi says which one it is, and how hot and how fast the processor is (a hot processor slows itself down)
      const [model, temp, cur, max, gov] = await Promise.all(
        [
          '/proc/device-tree/model',
          '/sys/class/thermal/thermal_zone0/temp',
          '/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq',
          '/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq',
          '/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor'
        ].map(text)
      );
      if (model) out.os!.model = model.replace(/\u0000/g, '').trim();
      const n = (s: string | null) => {
        const v = Number(s && s.trim());
        return Number.isFinite(v) && s && s.trim() !== '' ? v : null;
      };
      out.thermal = {
        tempC: n(temp) === null ? null : n(temp)! / 1000,
        mhz: n(cur) === null ? null : n(cur)! / 1000,
        maxMhz: n(max) === null ? null : n(max)! / 1000,
        governor: gov ? gov.trim() : ''
      };
    } else out.thermal = {};
    out.versions = {
      app: d.version || '',
      electron: (d.process.versions && d.process.versions.electron) || '',
      chrome: (d.process.versions && d.process.versions.chrome) || '',
      node: (d.process.versions && d.process.versions.node) || ''
    };
    out.lag = { max10: lagOf(10000), max60: lagOf(KEEP), all: st.all };
    out.save = !d.storage && d.db && d.db.resumeStats ? d.db.resumeStats() : {};
    try {
      out.database = !d.storage && d.db && d.db.dbStats ? d.db.dbStats() : {};
    } catch {
      out.database = {};
    } // (1.61.0: the size of the database, how long its saves take, the settings file)
    if (d.storage) {
      try {
        const storage = await d.storage.diagnostics();
        out.database = storage.database || {};
        out.save = storage.save || {};
        out.storageBackend = storage.backend;
      } catch {
        out.database = {};
        out.save = {};
      }
    }
    out.stalls = st.stalls.map(s => ({ at: s.at, ms: s.ms }));
    out.marks = st.marks.map(x => ({ at: x.at, text: x.text }));
    try {
      out.windows = d.windows ? d.windows().slice(0, 8) : [];
    } catch {
      out.windows = [];
    } // (the windows that are open: the race window and the Live Race window)
    return out;
  }
  // something the core did that is worth knowing when the figures are read (the Live Race window was opened, and it took so long): it gets the clock time
  const mark = (text: unknown) => {
    if (typeof text !== 'string' || !text) return;
    st.marks.push({ at: now(), text: text.slice(0, 100) });
    while (st.marks.length > MARKS_KEEP) st.marks.shift();
  };
  return { collect, touch, stop, mark, running: () => st.timer !== null, sample, size: () => st.lags.length };
}

// 1.61.1: what keeps the core busy and is not named by the stall figures alone: a full save of the database, and a list that is sent to the window (a list of slotcars holds all their
// pictures; the copy to the window is made by Electron after the handler has answered, in the same turn of the core). Each one of WATCH_MIN ms or more becomes a note with the clock time
// (the moment it was done), which the report prints under 'What happened', next to the stalls. A save tells its own time. For a list the time is taken from the call to the next turn of the
// core (setImmediate): that is how long the core was busy with it, a little more when something else was waiting. Given: mark(text), the clock in ms, the next turn, how to size a list.
const sizeWords = (n: number) => (!(n >= 0) ? '?' : n < 1e6 ? `${Math.round(n / 100) / 10} KB` : `${Math.round(n / 1e5) / 10} MB`);
function createWatcher(d: SF.PerfWatcherDeps) {
  const mark = d.mark,
    hr = d.hr || (() => Number(process.hrtime.bigint()) / 1e6),
    soon = d.soon || setImmediate,
    sizeOf = d.sizeOf || (() => NaN),
    min = typeof d.min === 'number' ? d.min : WATCH_MIN;
  const note = (text: string) => {
    try {
      mark(text);
    } catch {
      /* a note that cannot be made is left out */
    }
  };
  const whole = (n?: number) => Math.round(Number(n) || 0);
  return {
    // a full save of the database (Database.onSave tells how long each part took)
    saved(info: SF.DbSaveReport | null | undefined) {
      try {
        if (!info || !(info.ms >= min)) return;
        // (1.61.2: in the background only the making of the text keeps the core busy; the file is written by the helper threads)
        if (info.background)
          note(
            `Saved the whole database in the background: the core was busy ${whole(info.ms)} ms making the text, the file took ${whole(info.fileMs)} ms, ${sizeWords(info.bytes)}`
          );
        else
          note(
            `Saved the whole database: ${whole(info.ms)} ms (making the text ${whole(info.textMs)}, writing the file ${whole(info.fileMs)}), ${sizeWords(info.bytes)}`
          );
      } catch {
        /* nothing to note */
      }
    },
    // a list that is sent to the window: call it in the handler, with the list that is given back
    sent(name: string, value: unknown) {
      try {
        const t0 = hr(),
          label = String(name).slice(0, 30);
        soon(() => {
          try {
            const ms = hr() - t0;
            if (ms < min) return;
            let size = '?';
            try {
              size = sizeWords(sizeOf(value));
            } catch {
              /* the time is worth a note without the size */
            }
            note(`Sent the list of ${label} to the window: ${size}, the core was busy ${whole(ms)} ms`);
          } catch {
            /* nothing to note */
          }
        });
      } catch {
        /* nothing to watch */
      }
    }
  };
}

module.exports = { createCollector, createWatcher, sizeWords, STEP, KEEP, IDLE_STOP, STALL_MIN, STALLS_KEEP, MARKS_KEEP, WATCH_MIN };
export type { createCollector, createWatcher }; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3; the names are exported as types for the files that require them)
