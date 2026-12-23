// Home (the page itself is draghome.ts): the question before a start when the timing is not there, and whether the last automatic backup failed.
let homeBackupFailed = false; // (the last automatic backup failed: the status lights of the main menu say it)

// Starting while the timing source that was chosen is not there: the person is told and asked. true = go on. The registry (devices.ts) knows whether a source
// is ready: the ones without hardware always are, the board, TrackMate and a plugin only while they are connected.
async function timingReady() {
  const say = Devices.notice(state.settings),
    dev = Devices.get(Devices.chosen(state.settings));
  if (say) {
    const go = await Dialog.choose(say, {
      title: 'Your timing hardware was replaced',
      choices: [
        { value: 'choose', label: 'Choose timing hardware', note: 'App Settings, Timing Hardware' },
        { value: 'start', label: 'Start anyway', note: dev ? 'With ' + dev.name : '' }
      ]
    });
    if (go === 'choose') {
      state.tab = 'settings';
      state.settingsSub = 'hardware';
      render();
    }
    if (go !== 'start') return false;
  }
  if (!dev || Devices.ready(dev.id)) return true;
  const go = await Dialog.choose(`${dev.name} is not connected. Passes are timed once it is.`, {
    title: 'Timing is not connected',
    choices: [
      ...(dev.connect ? [{ value: 'connect', label: 'Connect and start', note: 'The race screen opens as soon as it answers' }] : []),
      { value: 'open', label: 'Open the race screen', note: 'Connect it later; nothing is timed until then' }
    ]
  });
  if (go !== 'connect') return go === 'open';
  try {
    if (await dev.connect!(true)) return true;
    await Dialog.alert(`${dev.name} did not connect.`);
  } catch (x) {
    await Dialog.alert('It did not connect: ' + ((x as Error).message || x));
  }
  return false;
}

// opts.into: Home drawn read-only into that element for the audience (the second screen, liveview.ts): no controls, nothing saved
async function renderHome(opts: { into?: HTMLElement | null } = {}) {
  await DragHome.render(opts);
  if (opts.into || !api.autoBackupStatus) return;
  try {
    const st = await api.autoBackupStatus(),
      failed = !!(st && st.on && st.ok === false);
    if (failed === homeBackupFailed) return;
    homeBackupFailed = failed;
    if (typeof MainBar !== 'undefined' && MainBar.lights) MainBar.lights();
  } catch {
    /* (no answer: the lights stay as they are) */
  }
}
