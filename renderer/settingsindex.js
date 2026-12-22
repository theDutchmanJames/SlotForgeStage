// The settings search of App Settings (2.3.0): every section title, setting and button of the App Settings pages, and where it is.
// Made from the pages themselves (the app was opened on every page and their words were collected); tests/settingssearch.test.js checks that
// each one is still in the source, so a renamed setting is noticed. search() finds them by the words typed, in any order.
(function (root) {
  // t: the words on the page; k: 'page', 's' (a section or a setting), 'a' (a button); s: the App Settings page (2.4.0, Settings Hub: the pages by task); hw: the Timing Hardware page
  const ENTRIES = [
    { t: 'Overview', k: 'page', s: 'overview' },
    { t: 'Display and units', k: 'page', s: 'display' },
    { t: 'App Theme', k: 'page', s: 'theme' },
    { t: 'Home and club', k: 'page', s: 'home' },
    { t: 'Timing Hardware', k: 'page', s: 'hardware' },
    { t: 'Race Director', k: 'page', s: 'director' },
    { t: 'Share the race', k: 'page', s: 'sharing' },
    { t: 'Calculations', k: 'page', s: 'calculations' },
    { t: 'Backups and storage', k: 'page', s: 'transfer' },
    { t: 'Content Packs', k: 'page', s: 'packs' },
    { t: 'Plugins', k: 'page', s: 'plugins' },
    { t: 'Performance', k: 'page', s: 'performance' },
    { t: 'Updates and help', k: 'page', s: 'updates' },
    { t: 'Trackmate Interface', k: 'page', s: 'hardware', hw: 'trackmate' },
    { t: 'SlotForge Nano', k: 'page', s: 'hardware', hw: 'nano' },
    { t: 'SlotForge Uno', k: 'page', s: 'hardware', hw: 'uno' },
    { t: 'SlotForge Mega', k: 'page', s: 'hardware', hw: 'mega' },
    { t: 'Plugin interface', k: 'page', s: 'hardware', hw: 'plugin' },
    { t: 'Display', k: 's', s: 'display' },
    { t: 'Name and welcome', k: 's', s: 'home' },
    { t: 'Header picture', k: 's', s: 'home' },
    { t: 'Club logo', k: 's', s: 'home' },
    { t: 'Pictures', k: 's', s: 'display' },
    { t: 'Performance', k: 's', s: 'performance' },
    { t: 'Database storage', k: 's', s: 'transfer' },
    { t: 'Updates and diagnostics', k: 's', s: 'updates' },
    { t: 'Newest version', k: 's', s: 'updates' },
    { t: 'Diagnostics', k: 's', s: 'updates' },
    { t: 'Setup guide', k: 's', s: 'updates' },
    { t: 'Interface size (the text, buttons and check boxes of the whole app)', k: 's', s: 'display' },
    { t: 'Depth (how much cards, buttons, folders and widgets stand up from the page)', k: 's', s: 'display' },
    { t: 'PDF prints', k: 's', s: 'display' },
    { t: 'Speed unit in the tables (Results and Records, the PDF of a session)', k: 's', s: 'display' },
    { t: 'Distance unit (the distance driven in the tables and on Home, and the lengths of a track)', k: 's', s: 'display' },
    { t: 'App Name (shown at the top of the window)', k: 's', s: 'home' },
    { t: 'Welcome Message (shown at the top of the Home tab)', k: 's', s: 'home' },
    { t: 'Header picture on the Home tab', k: 's', s: 'home' },
    { t: 'Draw the changing text of each widget on its own layer', k: 's', s: 'performance' },
    { t: 'Save changes to the database in the background', k: 's', s: 'performance' },
    { t: 'Show the Performance line on the race screen', k: 's', s: 'performance' },
    { t: 'Report (updated every second while this folder is open)', k: 's', s: 'performance' },
    { t: 'Check now', k: 'a', s: 'updates' },
    { t: 'Save diagnostics', k: 'a', s: 'updates' },
    { t: 'Start the setup guide again', k: 'a', s: 'updates' },
    { t: 'Copy report', k: 'a', s: 'performance' },
    { t: 'Choose a theme', k: 's', s: 'theme' },
    { t: 'Your own colours', k: 's', s: 'theme' },
    { t: 'Background', k: 's', s: 'theme' },
    { t: 'Panels', k: 's', s: 'theme' },
    { t: 'Text', k: 's', s: 'theme' },
    { t: 'Quiet text', k: 's', s: 'theme' },
    { t: 'Lines', k: 's', s: 'theme' },
    { t: 'Accent', k: 's', s: 'theme' },
    { t: 'Start from', k: 's', s: 'theme' },
    { t: 'Midnight blue', k: 'a', s: 'theme' },
    { t: 'Forest green', k: 'a', s: 'theme' },
    { t: 'Sunset orange', k: 'a', s: 'theme' },
    { t: 'Carbon and yellow', k: 'a', s: 'theme' },
    { t: 'Ocean (light)', k: 'a', s: 'theme' },
    { t: 'Custom (your own colours)', k: 'a', s: 'theme' },
    { t: 'Copy its colours', k: 'a', s: 'theme' },
    { t: 'Director view', k: 's', s: 'director' },
    { t: 'Adjustment values', k: 's', s: 'director' },
    { t: 'Pad layout', k: 's', s: 'director' },
    { t: 'Preview', k: 's', s: 'director' },
    { t: 'Penalty points', k: 's', s: 'director' },
    { t: 'Time', k: 's', s: 'director' },
    { t: 'Laps', k: 's', s: 'director' },
    { t: 'Championship points', k: 's', s: 'director' },
    { t: 'Lane cards', k: 'a', s: 'director' },
    { t: 'Folders', k: 'a', s: 'director' },
    { t: 'Back to the standard values', k: 'a', s: 'director' },
    { t: 'Horizontal', k: 'a', s: 'director' },
    { t: 'Vertical', k: 'a', s: 'director' },
    { t: 'Share the race', k: 's', s: 'sharing' },
    { t: 'Phones and tablets', k: 's', s: 'director' },
    { t: 'Connect devices', k: 's', s: 'sharing' },
    { t: 'Share on my network', k: 's', s: 'sharing' },
    { t: 'Port', k: 's', s: 'sharing' },
    { t: 'Password for the Race Director', k: 's', s: 'director' },
    { t: 'Pair a phone', k: 'a', s: 'director' },
    { t: 'Save QR code as PDF', k: 'a', s: 'sharing' },
    { t: 'Connection', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Lane sensors', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Live monitor', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Track power', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Advanced connection', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Counts the laps', k: 's', s: 'hardware', hw: 'overview' },
    { t: 'Forgotten devices', k: 's', s: 'hardware', hw: 'forgotten' },
    { t: 'Find the lane order', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Remember this device and connect automatically when the app starts', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Lanes when Home has no race set up', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Sensors', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Debounce (0-9)', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Power relay', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Speed (baud)', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Data bits', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Parity', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Stop bits', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'DTR on', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'RTS on', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Send bytes (hex, e.g. 01 02 FF)', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Hide the steady 200 ms ticks', k: 's', s: 'hardware', hw: 'trackmate' },
    { t: 'Arduino', k: 'a', s: 'hardware', hw: 'trackmate' },
    { t: 'Find the Trackmate (COM port)', k: 'a', s: 'hardware', hw: 'trackmate' },
    { t: 'Use the virtual Trackmate', k: 'a', s: 'hardware', hw: 'trackmate' },
    { t: 'Send setup now', k: 'a', s: 'hardware', hw: 'trackmate' },
    { t: 'Power on', k: 'a', s: 'hardware', hw: 'trackmate' },
    { t: 'Power off', k: 'a', s: 'hardware', hw: 'trackmate' },
    { t: 'Find a USB (HID) device', k: 'a', s: 'hardware', hw: 'trackmate' },
    { t: 'Timing plugin', k: 's', s: 'hardware', hw: 'plugin' },
    { t: 'Number of lanes', k: 's', s: 'hardware', hw: 'plugin' },
    { t: 'Sensor must clear before another crossing', k: 's', s: 'hardware', hw: 'plugin' },
    { t: 'Pit detection', k: 's', s: 'hardware', hw: 'plugin' },
    { t: 'Pit crossing also counts as a lap', k: 's', s: 'hardware', hw: 'plugin' },
    { t: 'Use the track-call input', k: 's', s: 'hardware', hw: 'plugin' },
    { t: 'Use plugin power and light outputs', k: 's', s: 'hardware', hw: 'plugin' },
    { t: 'Manage plugins', k: 'a', s: 'hardware', hw: 'plugin' },
    { t: 'Refresh drivers', k: 'a', s: 'hardware', hw: 'plugin' },
    { t: 'Save driver settings', k: 'a', s: 'hardware', hw: 'plugin' },
    { t: 'Simulate a disconnect', k: 'a', s: 'hardware', hw: 'plugin' },
    { t: 'Backups', k: 's', s: 'transfer' },
    { t: 'Export', k: 's', s: 'transfer' },
    { t: 'Import', k: 's', s: 'transfer' },
    { t: 'Your backups', k: 's', s: 'transfer' },
    { t: 'Schedule', k: 's', s: 'transfer' },
    { t: 'How often', k: 's', s: 'transfer' },
    { t: 'Keep the newest', k: 's', s: 'transfer' },
    { t: 'File name', k: 's', s: 'transfer' },
    { t: 'Back up now', k: 'a', s: 'transfer' },
    { t: 'Open the folder', k: 'a', s: 'transfer' },
    { t: 'Restore', k: 'a', s: 'transfer' },
    { t: 'Tick all shown', k: 'a', s: 'transfer' },
    { t: 'Untick all', k: 'a', s: 'transfer' },
    { t: 'Choose a file to import', k: 'a', s: 'transfer' },
    { t: 'Installed plugins', k: 's', s: 'plugins' },
    { t: 'Install or update', k: 's', s: 'plugins' },
    { t: 'Recovery', k: 's', s: 'plugins' },
    { t: 'What plugins can do', k: 's', s: 'plugins' },
    { t: 'Timing interfaces', k: 's', s: 'plugins' },
    { t: 'Race screen widgets', k: 's', s: 'plugins' },
    { t: 'Pages & tools', k: 's', s: 'plugins' },
    { t: 'Race rules', k: 's', s: 'plugins' },
    { t: 'Background features & commands', k: 's', s: 'plugins' },
    { t: 'Refresh status', k: 'a', s: 'plugins' },
    { t: 'Choose plugin file', k: 'a', s: 'plugins' },
    { t: 'Stop and disable all plugins', k: 'a', s: 'plugins' },
    { t: 'Restart with plugins off', k: 'a', s: 'plugins' },
    { t: 'Open Timing Setup', k: 'a', s: 'plugins' },
    { t: 'Open Layout Editor', k: 'a', s: 'plugins' },
    { t: 'Open Pages & Tools', k: 'a', s: 'plugins' },
    { t: 'Open Race Setups', k: 'a', s: 'plugins' }
  ];
  const PAGE = /** @type {Record<string, string>} */ ({
    overview: 'Overview',
    display: 'Display and units',
    theme: 'App Theme',
    home: 'Home and club',
    hardware: 'Timing Hardware',
    director: 'Race Director',
    sharing: 'Share the race',
    calculations: 'Calculations',
    transfer: 'Backups and storage',
    packs: 'Content Packs',
    plugins: 'Plugins',
    performance: 'Performance',
    updates: 'Updates and help'
  });
  const SUB = /** @type {Record<string, string>} */ ({
    trackmate: 'Trackmate Interface',
    nano: 'SlotForge Nano',
    uno: 'SlotForge Uno',
    mega: 'SlotForge Mega',
    plugin: 'Plugin interface'
  });
  const norm = (/** @type {any} */ t) =>
    String(t || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  // where an entry is, in words: "Timing Hardware › Trackmate Interface"
  const where = (/** @type {any} */ e) =>
    [PAGE[e.s], SUB[e.hw]]
      .filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i)
      .join(' › ');
  const WORDS = ENTRIES.map(e => norm(e.t + ' ' + where(e)).split(' ')); // (the page counts too: "ds pause")
  // every typed word must start a word of the entry; pages first, then sections and settings, then buttons; shorter first
  function search(/** @type {string} */ q, max = 12) {
    const words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    const rank = /** @type {Record<string, number>} */ ({ page: 0, s: 1, a: 2 });
    return ENTRIES.map((e, i) => ({ e, i }))
      .filter(({ i }) => words.every(w => WORDS[i].some(x => x.startsWith(w))))
      .sort((a, b) => rank[a.e.k] - rank[b.e.k] || a.e.t.length - b.e.t.length || a.i - b.i)
      .slice(0, max)
      .map(({ e }) => ({ ...e, where: where(e) }));
  }
  const api = { ENTRIES, search, where, norm };
  root.SettingsIndex = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
