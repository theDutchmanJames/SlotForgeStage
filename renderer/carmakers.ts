// Car make logos (2026-12, SlotForgeRestyle.md "Car Make Logo"): one logo for each car make (a slotcar's Car make, its manufacturer field), kept by Timing
// in the carmakers list as { name, logo }. Every car whose Car make is "Mercedes" shows the Mercedes logo: it is set once, in the form of any of those cars,
// and shown by the Car Make Logo widget (timing.ts: the car brings its logo, race.ts carBits) and in the Garage. A make is found by its name, whatever its
// capitals or spaces. The logo is saved as it was uploaded when it is an SVG (sharp at any size); any other picture goes through resizeImage, which keeps
// its see-through background (a PNG stays a PNG).
const CarMakersLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const key = (v: unknown) =>
    String(v ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  const PIC = /^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,/i;
  const SVG_MAX = 400 * 1024; // (an SVG bigger than this is drawn into a PNG, like any other big picture: every car of the make carries its logo in a race)
  let rows: SF.CarMaker[] | null = null,
    loading: Promise<SF.CarMaker[]> | null = null;
  // the list, read once and kept (changed only here, so it stays right); force reads it again
  function load(force = false): Promise<SF.CarMaker[]> {
    if (rows && !force) return Promise.resolve(rows);
    if (!loading)
      loading = Promise.resolve(root.api && root.api.list ? root.api.list('carmakers') : [])
        .then((list: SF.CarMaker[]) => (rows = Array.isArray(list) ? list : []))
        .catch(() => (rows = rows || []))
        .finally(() => (loading = null));
    return loading;
  }
  const rowOf = (name: unknown, list: SF.CarMaker[] | null = rows) => {
    const k = key(name);
    return (k && (list || []).find(m => key(m.name) === k)) || null;
  };
  // the logo of a make ('' without one), from the list given or the one kept
  const logoOf = (name: unknown, list?: SF.CarMaker[] | null) => {
    const m = rowOf(name, list === undefined ? rows : list),
      v = m && typeof m.logo === 'string' ? m.logo : '';
    return PIC.test(v) ? v : '';
  };
  // set (a picture's data address) or take away ('') the logo of a make
  async function setLogo(name: string, logo: string) {
    const list = await load(true),
      m = rowOf(name, list),
      clean = String(name || '')
        .trim()
        .replace(/\s+/g, ' ');
    if (!clean) throw Error('Fill in the Car make first.');
    if (logo && !PIC.test(logo)) throw Error('This file is not a picture.');
    if (m && logo) await root.api.update('carmakers', m.id, { name: m.name || clean, logo });
    else if (m) await root.api.remove('carmakers', m.id);
    else if (logo) await root.api.add('carmakers', { name: clean, logo });
    await load(true);
  }
  // an uploaded file as the logo to keep: an SVG as it is, anything else through the app's picture handling (see picture.ts)
  function readFile(file: File): Promise<string> {
    if (!file || !/^image\//.test(file.type || '')) return Promise.reject(Error('Choose a picture: an SVG, PNG, WebP or JPEG.'));
    if (file.type === 'image/svg+xml' && file.size <= SVG_MAX)
      return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(Error('The file could not be read.'));
        r.readAsDataURL(file);
      });
    return root.resizeImage(file, 600, true);
  }
  // the small logo in front of a car's name in the Garage ('' without one)
  const badgeHtml = (name: unknown, list?: SF.CarMaker[] | null) => {
    const v = logoOf(name, list);
    return v ? `<img class="cm-badge" src="${esc(v)}" alt="" title="${esc(String(name || '').trim())}">` : '';
  };
  // the row of the car's form under Car make: the logo of the make, and how many cars share it. pending: a logo chosen in this form, not saved yet
  // (undefined: none chosen; '': taken away); count: the cars with this make.
  function rowHtml(name: unknown, o: { pending?: string; count?: number } = {}) {
    const make = String(name ?? '')
        .trim()
        .replace(/\s+/g, ' '),
      logo = o.pending !== undefined ? o.pending : logoOf(make),
      n = Number(o.count) || 0;
    if (!make)
      return `<div class="cm-row" data-cm-row><span class="cm-logo empty" aria-hidden="true">No make</span><span class="cm-say"><b>Car make logo</b><small>Fill in the Car make, then give the make its logo: every car of that make shows it.</small></span></div>`;
    const say = logo
      ? n > 1
        ? `Shared by the ${n} ${esc(make)} cars. Changing it here changes it for all of them.`
        : `Every ${esc(make)} car shows this logo, also the ones you add later.`
      : `Upload one logo for every ${esc(make)} car. An SVG or a PNG with a see-through background looks best.`;
    return `<div class="cm-row" data-cm-row><span class="cm-logo${logo ? '' : ' empty'}">${logo ? `<img src="${esc(logo)}" alt="${esc(make)} logo">` : 'No logo'}</span><span class="cm-say"><b>${esc(make)} logo</b><small>${say}${o.pending !== undefined ? ' <em>Saved when you save the car.</em>' : ''}</small></span><span class="cm-btns"><button type="button" class="btn" data-cm-pick>${logo ? 'Change…' : 'Upload logo…'}</button>${logo ? '<button type="button" class="btn ghost" data-cm-clear>Remove</button>' : ''}<input type="file" accept="image/svg+xml,image/png,image/webp,image/jpeg,image/gif" data-cm-file hidden></span></div>`;
  }
  // the form's part: draws the row into box for the make that read() gives, and keeps what was chosen until save() (called after the car is saved).
  // onChange: the form has an edit (so closing it asks first).
  function mount(box: HTMLElement, read: () => string, count: (make: string) => number, onChange: () => void = () => {}) {
    let pending: { make: string; logo: string } | null = null,
      error = '';
    const draw = () => {
      const make = read(),
        here = pending && key(pending.make) === key(make) ? pending.logo : undefined;
      box.innerHTML =
        rowHtml(make, { pending: here, count: count(make) }) + (error ? `<small class="cm-err" role="alert">${esc(error)}</small>` : '');
      const file = box.querySelector('[data-cm-file]') as HTMLInputElement | null;
      const pick = box.querySelector('[data-cm-pick]') as HTMLButtonElement | null;
      if (pick && file) pick.onclick = () => file.click();
      if (file)
        file.onchange = async () => {
          const f = file.files && file.files[0];
          if (!f) return;
          try {
            pending = { make: read(), logo: await readFile(f) };
            error = '';
            onChange();
          } catch (e: unknown) {
            error = (e as Error).message;
          }
          draw();
        };
      const clear = box.querySelector('[data-cm-clear]') as HTMLButtonElement | null;
      if (clear)
        clear.onclick = () => {
          pending = { make: read(), logo: '' };
          error = '';
          onChange();
          draw();
        };
    };
    load().then(() => box.isConnected && draw());
    draw();
    return {
      draw,
      changed: () => !!pending,
      // saves the chosen logo for its make (nothing when none was chosen, or the make was changed after choosing)
      async save(makeNow?: string) {
        if (!pending) return;
        const p = pending;
        if (makeNow !== undefined && key(makeNow) !== key(p.make)) return;
        await setLogo(p.make, p.logo);
        pending = null;
      }
    };
  }
  // how many cars have each make: told by the Garage's list of slotcars (Database › manager.ts), read by the form
  let counts = new Map<string, number>();
  const noteCars = (cars: { manufacturer?: string }[]) => {
    counts = new Map();
    for (const c of cars || []) {
      const k = key(c && c.manufacturer);
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
  };
  const countOf = (make: unknown) => counts.get(key(make)) || 0;
  const api = { key, load, noteCars, countOf, rowOf, logoOf, setLogo, readFile, badgeHtml, rowHtml, mount, rows: () => rows || [] };
  root.CarMakers = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarMakers: typeof CarMakersLib;
