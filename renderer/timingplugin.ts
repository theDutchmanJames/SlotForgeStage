// Shared, data-only timing-plugin contract. DigitalInputs processes sensor levels.
const TimingPluginLib = (function (root: any) {
  // any: the page's window or Node's globalThis: the module is set on it by name
  const ok = (v: boolean, m: string) => {
      if (!v) throw Error(m);
    },
    object = (v: any) => v && typeof v === 'object' && !Array.isArray(v); // any: anything to check (ok() takes the answer as true or false; a falsy value comes back as itself)
  const roles = [
    'master',
    'power',
    'go',
    'yellow',
    'red',
    'buzzer',
    ...Array.from({ length: 5 }, (_, i) => 'start' + (i + 1)),
    ...Array.from({ length: 8 }, (_, i) => 'relay' + (i + 1))
  ];
  function descriptor(v: any) {
    // any: untrusted IPC payload (a plugin's timing contribution), checked here
    ok(
      object(v) && Object.keys(v).every(k => ['api', 'label', 'channels', 'inputs', 'outputs', 'simulation'].includes(k)),
      'Invalid timing contribution.'
    );
    ok(
      v.api === 1 && typeof v.label === 'string' && v.label.trim() && v.label.length <= 80 && !/[<>\x00-\x1f]/.test(v.label),
      'Invalid timing API or label.'
    );
    ok(Number.isInteger(v.channels) && v.channels >= 1 && v.channels <= 8, 'Timing plugins support one to eight input channels per kind.');
    ok(
      Array.isArray(v.inputs) &&
        v.inputs.includes('lap') &&
        v.inputs.every((x: string) => ['lap', 'pit', 'call'].includes(x)) &&
        new Set(v.inputs).size === v.inputs.length,
      'Invalid timing inputs.'
    );
    ok(
      Array.isArray(v.outputs) && v.outputs.every((x: string) => roles.includes(x)) && new Set(v.outputs).size === v.outputs.length,
      'Invalid timing outputs.'
    );
    ok(typeof v.simulation === 'boolean', 'Declare whether this is a simulated timing interface.');
    return {
      api: 1,
      label: v.label.trim(),
      channels: v.channels,
      inputs: [...v.inputs],
      outputs: [...v.outputs],
      simulation: v.simulation
    };
  }
  function config(v: any = {}) {
    // any: a saved timing configuration, its fields read with their defaults (validateConfig checks them)
    return {
      id: v.id || '',
      lanes: v.lanes ?? 2,
      // (2.4.0 review) copies: an edit on the page must not change the saved settings
      lapMap: Array.isArray(v.lapMap) ? v.lapMap.slice() : v.lapMap || Array.from({ length: 8 }, (_, i) => i),
      pitMap: Array.isArray(v.pitMap) ? v.pitMap.slice() : v.pitMap || Array.from({ length: 8 }, (_, i) => i),
      pitMode: v.pitMode || 'shared',
      pitAsLap: v.pitAsLap ?? false,
      trackcall: v.trackcall ?? false,
      outputsOn: v.outputsOn ?? false,
      rearm: v.rearm ?? 0
    };
  }
  function validateConfig(raw: any, d: any) {
    // any: untrusted IPC payload, checked here; any: the plugin's timing contribution, checked by descriptor
    ok(object(raw) && Object.keys(raw).every(k => Object.hasOwn(config(), k)), 'Invalid timing configuration.');
    const c = config(raw);
    d = descriptor(d);
    ok(typeof c.id === 'string' && /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(c.id) && c.id.length <= 80, 'Choose a timing plugin.');
    ok(Number.isInteger(c.lanes) && c.lanes >= 1 && c.lanes <= d.channels, 'Choose lanes supported by the plugin.');
    ok(
      ['shared', 'separate', 'none'].includes(c.pitMode) &&
        (!c.trackcall || d.inputs.includes('call')) &&
        (c.pitMode !== 'separate' || d.inputs.includes('pit')),
      'Plugin does not support the chosen sensors.'
    );
    for (const k of ['pitAsLap', 'trackcall', 'outputsOn'])
      ok(typeof (c as Record<string, unknown>)[k] === 'boolean', 'Invalid ' + k + ' option.');
    ok(!c.outputsOn || d.outputs.length > 0, 'This plugin has no outputs.');
    ok(Number.isFinite(c.rearm) && c.rearm >= 0 && c.rearm <= 1000, 'Clear time must be 0–1000 ms.');
    for (const k of ['lapMap', 'pitMap']) {
      ok(
        Array.isArray((c as Record<string, number[]>)[k]) &&
          (c as Record<string, number[]>)[k].length === 8 &&
          (c as Record<string, number[]>)[k].every((n: number) => Number.isInteger(n) && n >= 0 && n < 8),
        'Invalid lane mapping.'
      );
      if (k === 'lapMap' || c.pitMode === 'separate')
        ok(
          (c as Record<string, number[]>)[k].slice(0, c.lanes).every((n: number) => n < d.channels) &&
            new Set((c as Record<string, number[]>)[k].slice(0, c.lanes)).size === c.lanes,
          'Assign each lane a unique supported channel.'
        );
    }
    return JSON.parse(JSON.stringify(c));
  }
  const channelKey = (kind: string, channel: number) => kind + ':' + channel;
  const channels = (d: { inputs: string[]; channels: number }) =>
    d.inputs.flatMap((kind: string) => Array.from({ length: kind === 'call' ? 1 : d.channels }, (_, channel) => ({ kind, channel })));
  const address = (kind: string, channel: number) => channelKey(kind, channel);
  function sensorConfig(c: ReturnType<typeof config>) {
    return {
      name: 'Plugin interface',
      lanes: c.lanes,
      lap: c.lapMap.map((n: number) => ({ address: address('lap', n), active: true })),
      pit: c.pitMap.map((n: number) => ({ address: address('pit', n), active: true })),
      call: { address: address('call', 0), active: true },
      pitMode: c.pitMode,
      pitAsLap: c.pitAsLap,
      trackcall: c.trackcall,
      outputsOn: c.outputsOn,
      outputs: [],
      rearm: c.rearm
    };
  }
  const provenance = (
    i: { id: string; version: string; digest: string; settingsDigest: string; configuration: unknown } | null | undefined
  ) =>
    i
      ? {
          id: i.id,
          version: i.version,
          digest: i.digest,
          settingsDigest: i.settingsDigest,
          configuration: JSON.parse(JSON.stringify(i.configuration))
        }
      : null;
  const api = { roles, descriptor, config, validateConfig, channels, channelKey, address, sensorConfig, provenance };
  root.TimingPlugin = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var TimingPlugin: typeof TimingPluginLib;
