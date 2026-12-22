// App Settings > Race Director (SlotForge Stage): the page of a phone or tablet, with its password and the QR code. The race window has the buttons of the
// race director itself (dragcontrol.ts); the pads for penalty points, laps and time went with the lap race.
function renderPadSettings(box: any) {
  // any: the settings box (it keeps its own _goBound mark)
  box.innerHTML = `<section data-settings-group="view"><h3>Race Director</h3><p class="muted" style="max-width:70ch">The race director calls the pairs, starts the tree, gives fouls, runs a pair again and has the last word on a result. On this computer that is the race window, with buttons and keys; a phone or tablet can do it too.</p></section>${typeof netAccessHtml === 'function' ? netAccessHtml() : ''}`;
  if (typeof AppSettingsPage !== 'undefined') AppSettingsPage.enhance(box, 'director');
  // (2.4.0, Settings Hub) Phones and tablets: the password and pairing a phone (they were Director access under Connections)
  if (typeof bindNetAccess === 'function') bindNetAccess();
  box.onchange = null;
  box.onclick = null;
  if (box.addEventListener && !box._goBound) {
    box._goBound = true;
    box.addEventListener('click', (ev: MouseEvent & { target: Element }) => {
      const g = ev.target.closest && (ev.target.closest('[data-settings-go]') as HTMLElement | null);
      if (!g) return;
      state.settingsSub = g.dataset.settingsGo!;
      renderSettings();
    });
  }
}
