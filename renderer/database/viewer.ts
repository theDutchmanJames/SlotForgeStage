// database: the read-only view of a record
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
// The view card of a slotcar, a track or a driver (click its row or card): everything that is filled in, to look at, with nothing to change here.
// The main picture is on top, then the details, then (slotcars) the other pictures as small ones to click. A click on a picture shows it large; a click on that, or Escape, closes it.
function openView(e: string, item: any) {
  // any: a record of the database (a slotcar, a track or a driver), its fields read by the schema's keys
  const s = state.schema[e];
  const getv = (k: string) =>
    e === 'tracks' && k === 'laneModifier'
      ? Speed.modifier(item)
      : e === 'slotcars' && k === 'servicesDone'
        ? CarStats.servicesOf(item)
        : item[k]; // (a track saved before the lane length modifier shows what it always did)
  const filled = (v?: unknown) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
  const named = (s.title || []).length === 1; // (a name is the title of the card already; brand, manufacturer and model are three facts, so they stay in the list)
  const rows = [
    ...s.fields
      .filter(
        (f: SF.DbField) =>
          !['image', 'gallery', 'tyresets'].includes(f.type) &&
          f.key !== 'beamRoles' && // (the drawing of the strip shows its beams, with their names and places)
          !(named && s.title.includes(f.key)) &&
          isShown(f, getv) &&
          filled(getv(f.key))
      )
      .map((f: SF.DbField) => ({
        label: fl(f),
        html: f.type === 'longtext' ? esc(getv(f.key)).replace(/\n/g, '<br>') : cell(f, getv(f.key)),
        wide: f.type === 'longtext',
        sec: e === 'slotcars' && f.group === 'stats' ? 'service' : 'details'
      })),
    ...(state.custom[e] || [])
      .filter((f: { id: string }) => filled((item.custom || {})[f.id]))
      .map((f: { id: string; label: string }) => ({ label: f.label, html: esc(item.custom[f.id]), sec: 'details' }))
  ];
  // (2.4.0, SlotForgeRestyle.md "Record Card") the parts of the card: the figures as tiles first, then the service with its meter, the tracks, the details, the progress of a driver last
  const SECS = [
    ['service', 'Service'],
    ['details', 'Details']
  ];
  const svcSt = e === 'slotcars' ? CarStats.status(item) : null,
    meter =
      svcSt && svcSt.interval
        ? `<div class="vcmeter${svcSt.due ? ' due' : ''}" role="img" aria-label="${esc(svcSt.since + ' of ' + svcSt.interval + ' passes since the last service')}"><i style="--p:${Math.min(100, Math.round((svcSt.since / svcSt.interval) * 100))}%"></i><span>${esc(svcSt.since.toLocaleString('en-US'))} / ${esc(svcSt.interval.toLocaleString('en-US'))} passes</span></div>`
        : '';
  const rowHtml = (r: { wide?: boolean; label: string; html: string }) =>
    `<div${r.wide ? ' class="wide"' : ''}><dt>${esc(r.label)}</dt><dd>${r.html}</dd></div>`;
  const sections = SECS.map(([k, title]) => {
    const mine = rows.filter(r => (r.sec || 'details') === k);
    if (!mine.length) return '';
    return `<section class="vcsec vcsec-${k}">${title ? `<h4 class="vcsechead">${esc(title)}</h4>` : ''}${k === 'service' ? meter : ''}<dl class="vcfields">${mine.map(rowHtml).join('')}</dl></section>`;
  }).join('');
  const kind = ({ slotcars: 'Car', drivers: 'Racer', tracks: 'Drag strip' } as Record<string, string>)[e] || '';
  // (2.4.0, "Garage") without a photo: the car drawn in its livery, the driver's helmet, the track with its lanes
  const noPictureDrawn = (e: string, i: any, t: string) =>
    // any: the record (see openView), handed to the Garage drawings
    typeof Garage === 'undefined'
      ? `<span class="ph" style="background:${hue(t)}">${esc((t.trim()[0] || '?').toUpperCase())}</span>`
      : `<span class="ph vcdrawn">${
          e === 'slotcars'
            ? Garage.carSvg(
                Garage.carColors(
                  i,
                  typeof GarageLooks !== 'undefined' ? GarageLooks.of(i.id).colors || (i.colour ? [i.colour] : undefined) : undefined
                ),
                Garage.numberOf(i, t),
                i.id + 'vc'
              )
            : e === 'tracks'
              ? Garage.trackSvg(i)
              : e === 'drivers'
                ? `<img src="avatars/Lane${Garage.helmetOf(i)}.png" alt="">`
                : esc((t.trim()[0] || '?').toUpperCase())
        }</span>`;
  const t = titleOf(e, item),
    main = s.image && item[s.image],
    frame = s.image && item[s.image + 'Frame'];
  const gal = s.gallery && Array.isArray(item[s.gallery]) ? item[s.gallery].filter(Boolean) : [];
  const pics = [main, ...gal].filter(Boolean); // (what a click can show large: the main picture first)
  // (2.5.5) its statistics: Database › Statistics
  const statsKind = ({ slotcars: 'cars', drivers: 'racers', tracks: 'strips' } as Record<string, 'cars' | 'racers' | 'strips'>)[e];
  dlg.oninput = null;
  dlg.onchange = null;
  dlg.innerHTML = `<div class="vcard vc-${esc(e)}"><div class="vchead"><button type="button" class="vcpic gimg${main ? '' : ' nopic'}"${main ? ' data-big="0" aria-label="Show the picture large"' : ' tabindex="-1" aria-hidden="true"'}>${main ? `<img src="${esc(main)}" alt="" style="transform:${Widgets.frameTransform(frame)}">` : noPictureDrawn(e, item, t)}</button>
    <div class="vchead-t">${kind ? `<span class="vckind">${kind}</span>` : ''}<h3 class="vctitle">${esc(t)}</h3>${svcSt && svcSt.due ? '<span class="svc-due">Service due</span>' : ''}</div></div>
    ${statsKind ? '<div class="drp" id="vc_drag"></div>' : ''}${rows.length ? sections : '<p class="muted">Nothing more is filled in.</p>'}
    ${gal.length ? `<h4 class="vcgaltitle">${gal.length === 1 ? 'Another picture' : gal.length + ' more pictures'}</h4><div class="vcgal">${gal.map((src: string, i: number) => `<button type="button" class="vcthumb" data-big="${i + (main ? 1 : 0)}" aria-label="Show picture ${i + 1} large"><img class="galthumb" src="${esc(src)}" alt="Picture ${i + 1}"></button>`).join('')}</div>` : ''}
    <div class="row"><button class="btn" type="button" id="vcclose">Close</button>${statsKind && item.id ? '<button class="btn" type="button" id="vcstats">Statistics</button>' : ''}<button class="btn primary" type="button" id="vcedit">Edit</button></div>
    <div class="vcbig" id="vcbig" hidden role="dialog" aria-label="Large picture"><img id="vcbigimg" alt=""><p>Click the picture or press Escape to close it</p></div></div>`;
  let large = false; // is a picture shown large at the moment? (it covers the card, so any click while it is shown is a click on it)
  const showLarge = (on: boolean) => {
    large = on;
    byId('vcbig').hidden = !on;
  };
  dlg.oncancel = (ev: Event) => {
    if (large) {
      ev.preventDefault();
      showLarge(false);
    }
  }; // (Escape closes the large picture first, then the card)
  dlg.onclick = (ev: SF.DomEventOn<HTMLElement, MouseEvent>) => {
    if (large) return showLarge(false);
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'vcclose') return dlg.close();
    if (b.id === 'vcedit') return openForm(e, item);
    if (b.id === 'vcstats') {
      dlg.close();
      return StatsPage.open(statsKind, item.id);
    }
    if (b.dataset && b.dataset.big !== undefined && pics[Number(b.dataset.big)]) {
      byId('vcbigimg').src = pics[Number(b.dataset.big)];
      showLarge(true);
    }
  };
  if (!dlg.open) dlg.showModal();
  const target = byId('vc_drag');
  if (target)
    DragUI.read()
      .then(d => {
        if (byId('vc_drag') !== target) return;
        target.innerHTML = DragCards.html(statsKind, item, d);
        target.onclick = async (ev: MouseEvent) => {
          const b = (ev.target as Element).closest('[data-card]') as HTMLElement | null;
          if (!b) return;
          ev.stopPropagation();
          if (b.dataset.card === 'service') await garageServiced('slotcars', item);
          else if (b.dataset.card === 'mount') await DragCards.mount(item, b.dataset.set!, d);
          else if (b.dataset.card === 'dial')
            await api.update('slotcars', item.id, { dialIn: Number(b.dataset.us) / 1e6 } as Partial<SF.Slotcar>);
          else if (b.dataset.card === 'check') {
            dlg.close();
            state.sub = 'beamcheck';
            return drawSub();
          }
          const fresh = (await api.list(e as SF.Entity)).find(x => x.id === item.id);
          openView(e, fresh || item);
        };
      })
      .catch(x => {
        if (byId('vc_drag') === target) target.textContent = 'The figures could not be worked out: ' + x.message;
      });
  byId('vcclose').focus({ preventScroll: true }); // (so the card opens at its top)
}
