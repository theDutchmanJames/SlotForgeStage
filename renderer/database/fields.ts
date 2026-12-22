// database: form fields: one input of a form, pictures (resized), galleries
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
function fieldHtml(f: SF.DbFormField, v: any, extra: any) {
  // any: its value as the form keeps it; any: what the form adds (the words, the race setup's parts, a value reader)
  if (f.ui && FormUI.has(f.ui))
    return FormUI.field(f as SF.DbFormField & SF.FormUISetting, v, {
      label: f.ask || ffl(f),
      hint: fh(f),
      icon: (n: string) => Icons.svg(n, { size: 18, stroke: 1.8 }),
      picker: SetupWords.PICKER,
      parts: extra && extra.parts,
      partner: extra && extra.partner
    }); // (switches, buttons, cards and boxes for a setting: 1.70.0, formui.js; a sentence with two numbers: 1.73.0)
  const id = 'f-' + f.id;
  const lab = `<label for="${id}">${f.icon ? `<span class="field-label-icon" aria-hidden="true">${Icons.svg(f.icon, { size: 16, stroke: 1.8 })}</span>` : ''}${esc(ffl(f))}${f.optional && f.optionalMark !== false ? ' <span class="muted">(optional)</span>' : ''}</label>`;
  let inp;
  switch (f.type) {
    case 'longtext':
      inp = `<textarea id="${id}" rows="3">${esc(v)}</textarea>`;
      break;
    case 'number':
      inp = `<input id="${id}" type="number" step="${f.step || 'any'}"${f.min !== undefined ? ` min="${f.min}"` : ''} value="${esc(typedText(f, v) ?? v)}"${unitAttrs(f, v)}>`;
      if (f.suffix) inp = `<span class="inunit">${inp}${FormUI.unitSpan(f.suffix, null)}</span>`;
      break; // (suffix: the unit in the box, 1.73.0)
    case 'date':
      inp = `<input id="${id}" type="date" value="${esc(v)}">`;
      break;
    case 'choice': // (a choice's and a list's options are plain values, not the [value, label] pairs DbField names)
      inp = `<input id="${id}" list="${id}-l" value="${esc(v)}"><datalist id="${id}-l">${(f.options as unknown as string[]).map((o: string) => `<option value="${esc(o)}">`).join('')}</datalist>`;
      break;
    case 'list':
      inp = `<select id="${id}"><option value=""></option>${(f.options as unknown as string[]).map((o: string) => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
      break;
    case 'color': {
      // (2.4.0) the lane colours as swatches and one of your own; an optional colour can be left empty
      const sw = typeof Garage !== 'undefined' ? Garage.LANES : [];
      inp = `<span class="gx-swatches" role="group" aria-label="${esc(ffl(f))}"><input id="${id}" type="hidden" value="${esc(v)}">${f.optional ? `<button type="button" class="gx-sw none${v ? '' : ' on'}" data-swatch="" data-for="${id}" aria-label="No colour" aria-pressed="${!v}"></button>` : ''}${sw.map(c => `<button type="button" class="gx-sw${String(v).toLowerCase() === c ? ' on' : ''}" style="--sw:${c}" data-swatch="${c}" data-for="${id}" aria-label="Colour ${c}" aria-pressed="${String(v).toLowerCase() === c}"></button>`).join('')}<input type="color" class="gx-swpick" data-swatch-own data-for="${id}" value="${esc(/^#[0-9a-f]{6}$/i.test(v) ? v : '#888888')}" aria-label="Another colour"></span>`;
      break;
    }
    case 'select':
      inp = `<select id="${id}">${f.options!.map(([k, l]: string[]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      break;
    case 'ref': {
      const pick = `<select id="${id}"><option value="">${esc(f.blank || '(none)')}</option>${(state.refs[f.ref!] || []).map((r: SF.RecordBase) => `<option value="${esc(r.id)}"${r.id === v ? ' selected' : ''}>${esc(titleOf(f.ref!, r))}</option>`).join('')}</select>`;
      inp = f.createClass
        ? pick +
          `<div class="row class-create"><input id="${id}-new" maxlength="60" placeholder="New class, e.g. Pro Stock or Gasser" aria-label="New Race Class name"><button type="button" class="btn" data-class-create="${f.id}">Create class</button></div>`
        : f.featured
          ? `<div class="rs-track-pick">${pick}<div class="rs-track-preview" id="${id}-preview"></div></div>`
          : pick;
      break;
    }
    case 'trackcallsummary':
      inp = `<div class="rs-trackcall-summary" id="${id}-summary"></div>`;
      break;
    case 'country':
      inp = `<select id="${id}"><option value=""></option>${COUNTRIES.map(([c, n]) => `<option value="${c}"${c === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select><span id="${id}-flag">${flagHtml(v)}</span>`;
      break;
    case 'tracklength':
      inp = `<div class="imgrow"><input id="${id}" type="number" min="0" step="any" value="${esc(typedText(f, v) ?? Speed.parseLength(v))}"${unitAttrs(f, v)}> <span>${dUnit() === 'ft' ? 'feet' : 'metres'}</span>
      <button type="button" class="btn" data-calcopen="1">Calculate from track pieces…</button></div><div id="calc" class="card" hidden>${calcHtml((extra && extra.pieces) || [])}</div>`;
      break;
    case 'penaltytypes':
      inp = `<p class="muted hint">A named button for the Race Director. It can add penalty points and/or immediately add time, deduct scoring laps or queue a mandatory pit stop. Older saved pit penalties remain available unchanged.</p><div id="pt-box">${ptRows((extra && extra.types) || [])}</div><button type="button" class="btn" data-ptadd="1">Add a special penalty</button>`;
      break;
    case 'penaltyrules':
      inp = `<p class="muted hint">The highest level reached is the total result. For example: 3 points = 5 seconds, then 5 points = 10 seconds means 5 points is +10 seconds, not +15.</p><div id="pr-box">${prRows((extra && extra.prules) || [])}</div><button type="button" class="btn" data-pradd="1">Add a point level</button>`;
      break;
    case 'carstat':
      inp = `<input id="${id}" type="text" value="${esc(v ?? '')}" disabled>`;
      break; // (1.30.0: a figure worked out for the form, such as the Mileage of a slotcar; the screen fills it in)
    case 'cartracks':
      inp = `<div id="${id}" class="svc-tracks-box"></div>`;
      break; // (1.33.0: the table of the tracks of a slotcar; the screen fills it in)
    case 'members':
      inp = `<div id="mem-box">${memRows((extra && extra.members) || [], state.refs[f.ref!] || [])}</div>`;
      break;
    case 'gallery':
      inp = `<div id="gal-box" class="gallery"></div><input id="${id}" type="file" accept="image/*" multiple data-gallery="1"><p class="muted">Up to ${GALLERY_MAX} extra pictures. A screenshot of a parts list is fine.</p>`;
      break;
    case 'checklist': {
      // (SlotForge Stage) several of the options, kept as a list: the beams of a strip, the steps of a program, the classes of a setup
      const opts: string[][] = f.optionsFrom
        ? (state.refs[f.optionsFrom] || []).map((r: SF.RecordBase) => [r.id, titleOf(f.optionsFrom!, r)])
        : (f.options as string[][]) || [];
      const on = new Set(checkList(v));
      inp = opts.length
        ? `<div id="${id}" class="fchecks" role="group" aria-label="${esc(ffl(f))}">${opts.map(([k, l]) => `<label class="vschip"><input type="checkbox" data-check="${esc(f.id)}" value="${esc(k)}"${on.has(k) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div>`
        : `<div id="${id}" class="fchecks"><span class="muted">None yet.</span></div>`;
      break;
    }
    case 'tyresets':
      inp = `<div id="${id}" class="ftyres" data-tyresets="${esc(f.id)}">${(Array.isArray(v) ? v : []).map((t: SF.FormDraftRow) => tyreRowHtml(t)).join('')}</div><button type="button" class="btn" data-tyadd="${esc(f.id)}">Add a tyre set</button>`;
      break;
    case 'image':
      inp = `<div class="imgrow"><img id="${id}-img" class="thumb" ${v ? `src="${esc(v)}"` : 'hidden'} alt=""><input id="${id}" type="file" accept="image/*"><button type="button" class="btn" data-clear="${f.id}">Remove</button></div>`;
      break;
    default:
      inp = `<input id="${id}" type="text"${f.maxLength ? ` maxlength="${f.maxLength}"` : ''}${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''} value="${esc(typedText(f, v) ?? v)}"${unitAttrs(f, v)}>`;
  }
  if (f.automatic) {
    // (a number or a day that the database keeps by itself; Laps Since Last Interval has the button that starts the count again, 1.30.0)
    inp =
      f.type === 'datetime'
        ? `<input id="${id}" type="text" value="${esc(v ? plainDate(v) : 'Never')}" disabled>`
        : `<input id="${id}" type="number" value="${esc(v ?? 0)}" disabled>`;
    if (f.reset) inp = `<div class="imgrow">${inp}<button type="button" class="btn" data-svcreset="1">Reset</button></div>`;
  }
  const wide =
    (f.full ? ' full' : '') +
    ([
      'longtext',
      'gallery',
      'tracklength',
      'image',
      'penaltytypes',
      'penaltyrules',
      'members',
      'cartracks',
      'trackcallsummary',
      'checklist',
      'tyresets'
    ].includes(f.type)
      ? ' full'
      : '') +
    (['penaltytypes', 'penaltyrules'].includes(f.type) ? ' listfield' : '') +
    (f.tone ? ` rs-system-field rs-system-${esc(f.tone)}` : ''); // (listfield: a table of rows that has a section of its own; in the rail form the section says what it is, so its name is not repeated, 1.73.0)
  return `<div class="field${wide}" data-key="${f.id}">${lab}${inp}${fh(f) ? `<span class="muted hint">${esc(fh(f))}</span>` : ''}${f.reset ? '<span class="muted hint svc-note" id="svc-note"></span>' : ''}</div>`;
}

// (SlotForge Stage) a checklist's value as a list: an array, or the text of one ('a, b')
const checkList = (v: unknown): string[] =>
  (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x: unknown) => String(x ?? '').trim()).filter(Boolean);
// (SlotForge Stage) one tyre set of a car as a row of the form: compound, the day it was mounted, passes, simulated life and notes
const tyreRowHtml = (t: SF.FormDraftRow = {}) =>
  `<div class="fty-row" data-ty-row data-id="${esc(t.id || '')}"><input data-ty="compound" placeholder="Compound" aria-label="Compound" value="${esc(t.compound ?? '')}"><input data-ty="mounted" type="date" aria-label="Mounted" value="${esc(t.mounted ?? '')}"><input data-ty="passes" type="number" min="0" step="1" aria-label="Passes" placeholder="Passes" value="${esc(t.passes ?? '')}"><input data-ty="life" type="number" min="0" max="100" step="1" aria-label="Simulated life (%)" placeholder="Life %" value="${esc(t.life ?? '')}"><input data-ty="notes" placeholder="Notes" aria-label="Notes" value="${esc(t.notes ?? '')}"><button type="button" class="btn" data-tydel aria-label="Remove this tyre set">Remove</button></div>`;
// the tyre sets as the form holds them now
const tyreRowsOf = (box: Element | null) =>
  box
    ? Array.from(box.querySelectorAll('[data-ty-row]')).map((row, i) => {
        const val = (k: string) => String((row.querySelector(`[data-ty="${k}"]`) as HTMLInputElement | null)?.value ?? '').trim();
        const n = (k: string) => (val(k) === '' ? '' : Number(val(k)));
        return {
          id: (row as HTMLElement).dataset.id || 'set' + Date.now().toString(36) + i,
          compound: val('compound'),
          mounted: val('mounted'),
          passes: n('passes'),
          life: n('life'),
          notes: val('notes')
        };
      })
    : [];

// A field with showIf is shown when any one of its conditions matches the current form values.
const isShown = (f: { showIf?: Record<string, unknown[]>[] }, get: SF.FormGet) =>
  !f.showIf || f.showIf.some((c: Record<string, unknown[]>) => Object.entries<unknown[]>(c).every(([k, vs]) => vs.includes(get(k) ?? ''))); // (a setting that has no value yet is empty: a race setup from before the setting existed)

// A picture file as the address to keep in the database. How much it is shrunk depends on the picture quality setting (picture.js, App Settings > General > Pictures):
// by default it is kept as it was uploaded. `max` is the size the place was made for (used by the standard quality); `png` is not needed any more: a picture is kept in the kind it came in.
const fileAsDataUrl = (file: Blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('That file could not be read.'));
    r.readAsDataURL(file);
  });
function resizeImage(file: File, max = 256, _png = false) {
  // eslint-disable-line no-unused-vars
  return Picture.load(file, max, Picture.levelOf(state.settings && state.settings.pictureQuality), {
    url: { create: (f: Blob) => URL.createObjectURL(f), revoke: (u: string) => URL.revokeObjectURL(u) },
    newImage: () => new Image(),
    read: fileAsDataUrl,
    newCanvas: (w: number, h: number) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
  });
}

const GALLERY_MAX = 12;

// the groups of fields that are open in the form of each kind of item (kept while the app is open); a kind of item without groups has one flat list
const formOpen = {};
