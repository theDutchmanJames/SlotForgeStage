// First-party settings form: plugin contributions supply data, never renderer HTML.
let ptPageDispose: (() => void) | null = null;
async function renderPluginTimingSettings(box: HTMLElement) {
  if (ptPageDispose) ptPageDispose();
  ptInit();
  const model = await api.pluginTimingList();
  if (!box.isConnected) return;
  let entries = model.entries,
    s = TimingPlugin.config(state.settings.pluginTiming || {}),
    saved = JSON.stringify(s),
    busy = false,
    dead = false,
    notice = '';
  const sections = [
    ['connection', 'Connection', 'Choose an installed driver', 'parallel'],
    ['sensors', 'Lap sensors', 'Map channels to lanes', 'timing'],
    ['pits', 'Pits and track calls', 'Use the race rules', 'director'],
    ['outputs', 'Power and lights', 'Optional output control', 'lights'],
    ['settings', 'Driver settings', 'Provided by the plugin', 'settings'],
    ['diagnostics', 'Diagnostics', 'Inputs, clock and simulation', 'info']
  ];
  const icon = (n: string) => Icons.svg(n, { size: 17 }),
    h = (v: unknown) => esc(String(v ?? ''));
  const folder = (id: string, body: string) => {
    const a = sections.find(a => a[0] === id);
    return `<details class="pp-section" data-section="${id}"${id === 'connection' ? ' open' : ''}><summary>${icon(a![3])}<span class="pp-summary-title">${a![1]}</span><span class="pp-summary-note">${a![2]}</span><span class="pp-chevron">⌄</span></summary><div class="pp-content">${body}</div></details>`;
  };
  box.innerHTML = `<section class="parallel-setup plugin-timing-setup" style="--pp-accent:var(--accent)"><div class="pp-frame"><header class="pp-header"><div class="pp-tile">${icon('parallel')}</div><div class="pp-heading"><div class="pp-eyebrow">Community timing drivers</div><h1>Plugin Interface</h1><div class="pp-pills"><span class="pp-pill">Timing API 1</span><span class="pp-pill" data-kind>Choose a driver</span></div></div><div class="pp-headerstate" data-state>Not connected</div></header><div class="pp-body"><nav class="pp-rail" aria-label="Plugin interface folders"><div class="pp-railcap">Set up your interface</div>${sections.map((a, i) => `<button type="button" class="pp-nav" data-go="${a[0]}" aria-current="${i === 0}">${icon(a[3])}<span><b>${a[1]}</b><small>${a[2]}</small></span><em class="pp-dot"></em></button>`).join('')}<div class="pp-railhelp"><b>The same race rules</b><p>SlotForge handles laps, pit stops, flags and results. The plugin connects your device.</p></div></nav><main class="pp-main"><div class="pp-say">${icon('say')}<div><b>IN PLAIN WORDS</b><p data-sentence></p></div></div><p class="pp-lock" data-lock hidden>Finish or leave the race before changing the driver or its settings. Reconnect the same saved driver after a fault, then restart the race manually.</p>
 ${folder('connection', `<label class="pp-field">Timing plugin<select data-setting="id"><option value="">Choose a timing plugin</option>${entries.map((e: SF.TimingPluginEntry) => `<option value="${h(e.id)}">${h(e.name)} · ${h(e.version)}</option>`).join('')}</select></label><p class="pp-hint">Install and start a trusted timing plugin under App Settings → Plugins. Then select it here, save your assignments and connect. Connecting is always explicit.</p><div class="pp-actions"><button class="pp-button" data-manage>Manage plugins</button><button class="pp-button" data-refresh>Refresh drivers</button><button class="pp-button pp-primary" data-connect>Connect</button></div><p class="pp-hint" data-driver-state></p>`)}
 ${folder('sensors', `<label class="pp-field">Number of lanes<select data-setting="lanes">${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></label><div data-map="lapMap"></div><label class="pp-field">Sensor must clear before another crossing<input type="number" min="0" max="1000" data-setting="rearm"><small>Milliseconds · 0 rearms on release. Race Setup still controls minimum lap time.</small></label><p class="pp-hint">Channels are numbered from 0. The driver translates electrical polarity into covered / clear. Check both states before using real sensors.</p>`)}
 ${folder('pits', `<label class="pp-field">Pit detection<select data-setting="pitMode"><option value="shared">Stop over the lap sensor</option><option value="separate">Separate pit sensors</option><option value="none">No pit sensors</option></select></label><div data-map="pitMap"></div><label class="pp-inlinecheck" data-pitlap><input type="checkbox" data-setting="pitAsLap">Pit crossing also counts as a lap</label><label class="pp-inlinecheck"><input type="checkbox" data-setting="trackcall">Use the track-call input</label><p class="pp-hint">Pit hold time, Service Stop and Track Call Behaviour come from Race Setup. A track-call input uses channel 0. Disabled sensors do not affect the race.</p>`)}
 ${folder('outputs', `<label class="pp-inlinecheck"><input type="checkbox" data-setting="outputsOn">Use plugin power and light outputs</label><p data-roles></p><p class="pp-hint">SlotForge sends race flags, start lights and lane power only to the roles declared by this driver. The driver must acknowledge writes. Disconnection requests outputs off and pauses a running race.</p><p class="pp-hint">Physical outputs need a device watchdog or suitable failsafe circuit. Software cannot switch a relay after its process or connection has died. Hardware compatibility must be verified for the specific plugin and device.</p>`)}
 ${folder('settings', `<p class="pp-hint">These settings are defined by the driver. Disconnect and stop it in Plugins before editing. Save here, then start the trusted plugin again in Plugins.</p><div class="plugin-fields" data-driver-fields></div><button class="pp-button" data-driver-save>Save driver settings</button>`)}
 ${folder('diagnostics', `<p data-clock></p><div class="pp-monitor" data-levels></div><div data-simulator hidden><b>Simulated interface — no physical hardware</b><p class="pp-hint">These controls send test sensor levels through the real timing path. During a race, they can count laps and start pit stops.</p><div class="pp-actions" data-sim-buttons></div><button class="pp-button" data-sim-disconnect>Simulate a disconnect</button></div><pre class="pp-log" data-log style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto"></pre>`)}
 </main></div><footer class="pp-foot"><span data-message role="status" aria-live="polite"></span><div class="pp-footactions"><button class="pp-button" data-undo>Undo changes</button><button class="pp-button pp-primary" data-save>Save settings</button></div></footer></div></section>`;
  const root = box.querySelector('.plugin-timing-setup'),
    q = (x: string) => root.querySelector(x),
    qa = (x: string) => [...root.querySelectorAll(x)],
    entry = () => entries.find((e: SF.TimingPluginEntry) => e.id === s.id),
    locked = () => !!pt.backend.race || (typeof raceKept === 'function' && raceKept()),
    dirty = () => JSON.stringify(s) !== saved;
  function error() {
    if (!entry()) return entries.length ? 'Choose a timing plugin.' : 'Install a plugin with a timing contribution first.';
    try {
      TimingPlugin.validateConfig(s, entry().timing);
      return '';
    } catch (e: unknown) {
      return (e as Error).message;
    }
  }
  function editors() {
    qa('[data-setting]').forEach(e => {
      const v = (s as Record<string, unknown>)[e.dataset.setting];
      if (e.type === 'checkbox') e.checked = v;
      else e.value = v;
    });
    for (const k of ['lapMap', 'pitMap'])
      q(`[data-map="${k}"]`).innerHTML =
        k === 'pitMap' && s.pitMode !== 'separate'
          ? ''
          : `<div class="pp-two">${s[k as 'lapMap' | 'pitMap']
              .slice(0, s.lanes)
              .map(
                (n: number, i: number) =>
                  `<label class="pp-field">Lane ${i + 1} ${k === 'pitMap' ? 'pit' : 'lap'} channel<select data-mapping="${k}" data-index="${i}">${Array.from({ length: entry()?.timing.channels || 8 }, (_, j) => `<option value="${j}"${n === j ? ' selected' : ''}>Channel ${j}</option>`).join('')}</select></label>`
              )
              .join('')}</div>`;
    q('[data-pitlap]').hidden = s.pitMode !== 'separate';
    const e = entry();
    q('[data-driver-fields]').innerHTML = e
      ? e.fields.map((f: SF.PluginSettingField) => PluginsPage.field(f, e.settings[f.id], false)).join('')
      : '';
    q('[data-sim-buttons]').innerHTML = e?.timing.simulation
      ? TimingPlugin.channels(e.timing)
          .map(
            (x: { kind: string; channel: number }) =>
              `<button class="pp-button" data-sim-kind="${x.kind}" data-channel="${x.channel}">${h(x.kind)} ${x.channel}: cover</button>`
          )
          .join('')
      : '';
    status();
  }
  function status() {
    if (dead) return;
    const e = entry(),
      connected = pt.link.connected,
      lock = locked(),
      invalid = error(),
      frozen = busy || connected || lock;
    q('[data-lock]').hidden = !lock;
    q('[data-state]').textContent = connected ? 'Connected' : pt.backend.error || 'Not connected';
    q('[data-kind]').textContent = e ? (e.timing.simulation ? 'SIMULATION' : e.timing.label) : 'No driver selected';
    q('[data-sentence]').textContent = e
      ? `${e.name} supplies ${s.lanes} lane inputs. Pit detection is ${s.pitMode === 'none' ? 'off' : s.pitMode === 'shared' ? 'shared with the lap sensors' : 'on separate sensors'}. Race Setup keeps control of race rules.`
      : 'Install a timing driver in Plugins, then select it here to connect its inputs to SlotForge.';
    qa('[data-setting],[data-mapping]').forEach(x => (x.disabled = frozen));
    qa('[data-setting=lanes] option').forEach(x => (x.disabled = Number(x.value) > (e?.timing.channels || 8)));
    q('[data-setting=pitMode] option[value=separate]').disabled = !e?.timing.inputs.includes('pit');
    q('[data-setting=trackcall]').disabled = frozen || !e?.timing.inputs.includes('call');
    q('[data-setting=outputsOn]').disabled = frozen || !e?.timing.outputs.length;
    q('[data-connect]').textContent = connected ? 'Disconnect' : 'Connect';
    q('[data-connect]').disabled =
      busy || (connected && lock) || (!connected && (dirty() || !!invalid || Hardware.timingChosen(state.settings) !== 'plugin'));
    q('[data-save]').disabled = frozen || !dirty() || !!invalid;
    q('[data-undo]').disabled = frozen || !dirty();
    q('[data-refresh]').disabled = busy || connected || lock;
    q('[data-driver-state]').textContent = e
      ? connected
        ? `${e.name}: connected. Disconnect before changing assignments.`
        : `${e.name}: ${e.state}. ${e.state === 'running' ? 'Ready to connect.' : 'Start this trusted plugin under Plugins first.'}`
      : 'No timing driver selected.';
    q('[data-roles]').textContent = e?.timing.outputs.length
      ? 'Declared outputs: ' + e.timing.outputs.join(', ')
      : 'This driver has no outputs.';
    qa('[data-plugin-setting]').forEach(x => (x.disabled = frozen || !e || e.state === 'running' || e.state === 'starting'));
    q('[data-driver-save]').disabled = frozen || !e?.fields.length || e.state === 'running' || e.state === 'starting';
    q('[data-clock]').textContent = connected
      ? `Clock synchronization uncertainty: ±${Number(pt.backend.uncertainty).toFixed(2)} ms. ${pt.link.total} observed crossings. ${pt.backend.rejected || 0} stale messages ignored.`
      : 'No timing connection. Capture accuracy also depends on the driver and device.';
    const levels = pt.link.sensorLevels();
    q('[data-levels]').textContent = connected
      ? levels
          .map(
            (v: { kind: string; lane?: number; on: boolean | null }) =>
              `${v.kind === 'call' ? 'Track call' : `Lane ${v.lane! + 1} ${v.kind}`}: ${v.on === null ? 'no reading' : v.on ? 'covered' : 'clear'}`
          )
          .join(' · ')
      : 'No sensor readings';
    q('[data-simulator]').hidden = !e?.timing.simulation;
    qa('[data-sim-kind],[data-sim-disconnect]').forEach(b => (b.disabled = busy || !connected || pt.identity?.id !== s.id));
    qa('[data-sim-kind]').forEach(b => {
      const on = pt.inputs.get(TimingPlugin.channelKey(b.dataset.simKind, +b.dataset.channel)) === true;
      b.textContent = `${b.dataset.simKind} ${b.dataset.channel}: ${on ? 'clear' : 'cover'}`;
    });
    q('[data-log]').textContent = pt.logs.join('\n');
    q('[data-message]').textContent =
      notice || pt.backend.error || invalid || (dirty() ? 'Unsaved changes. Save before connecting.' : 'Settings saved.');
  }
  root.addEventListener('change', (e: SF.DomEventOn<SF.FormControl>) => {
    if (locked() || pt.link.connected || busy) return;
    const el = e.target,
      k = el.dataset.setting;
    if (k) {
      (s as Record<string, unknown>)[k] =
        el.type === 'checkbox' ? (el as HTMLInputElement).checked : ['lanes', 'rearm'].includes(k) ? Number(el.value) : el.value;
      if (k === 'id') {
        const d = entry()?.timing;
        s = TimingPlugin.config({ id: s.id, lanes: Math.min(s.lanes, d?.channels || 8) });
      }
      notice = '';
      editors();
    } else if (el.dataset.mapping) {
      s[el.dataset.mapping as 'lapMap' | 'pitMap'][+el.dataset.index!] = Number(el.value);
      notice = '';
      status();
    }
  });
  root.addEventListener('click', async (e: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    const b = e.target.closest('button');
    if (!b || b.disabled || busy) return;
    if (b.dataset.go) {
      qa('[data-go]').forEach(n => n.setAttribute('aria-current', String(n === b)));
      const d = q('[data-section=' + b.dataset.go + ']');
      d.open = true;
      d.scrollIntoView({ block: 'nearest' });
      return;
    }
    busy = true;
    notice = '';
    status();
    try {
      if (b.hasAttribute('data-manage')) {
        state.settingsSub = 'plugins';
        render();
      } else if (b.hasAttribute('data-refresh')) {
        entries = (await api.pluginTimingList()).entries;
        return renderPluginTimingSettings(box);
      } else if (b.hasAttribute('data-save')) {
        state.settings = await api.setSettings({ pluginTiming: s });
        saved = JSON.stringify(s);
      } else if (b.hasAttribute('data-undo')) {
        s = JSON.parse(saved);
        editors();
      } else if (b.hasAttribute('data-connect')) {
        if (pt.link.connected) await ptClose();
        else await ptConnect();
      } else if (b.hasAttribute('data-driver-save')) {
        const e = entry(),
          values = Object.fromEntries(
            e.fields.map((f: SF.PluginSettingField) => {
              const el = q(`[data-plugin-setting="${f.id}"]`);
              return [
                f.id,
                f.type === 'boolean' ? el.checked : f.type === 'number' ? (el.value.trim() === '' ? null : Number(el.value)) : el.value
              ];
            })
          );
        await api.pluginsSettings(e.id, values);
        e.settings = values;
        notice = 'Driver settings saved. Start the plugin in Plugins, then connect.';
      } else if (b.dataset.simKind) {
        const on = pt.inputs.get(TimingPlugin.channelKey(b.dataset.simKind, +b.dataset.channel)) !== true;
        await api.pluginTimingSimulate({ kind: b.dataset.simKind, channel: +b.dataset.channel, on });
      } else if (b.hasAttribute('data-sim-disconnect')) await api.pluginTimingSimulate({ kind: 'disconnect' });
    } catch (e: unknown) {
      notice = (e as Error).message;
    } finally {
      busy = false;
      status();
    }
  });
  const timer = setInterval(() => {
    if (!root.isConnected) {
      dispose();
      return;
    }
    status();
  }, 300);
  const dispose = () => {
    dead = true;
    clearInterval(timer);
  };
  ptPageDispose = dispose;
  editors();
}
