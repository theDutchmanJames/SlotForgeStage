// database: the figures of a car, in its form (SlotForge Stage: worked out from its saved passes, drag/stats.ts)
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
const CAR_STATS = [
  {
    key: '_passes',
    label: 'Passes saved',
    hint: 'The passes saved with this car. A pass that was run again is left out here, but counts for the service.'
  },
  { key: '_best', label: 'Best ET', hint: 'The quickest pass without a foul, and the strip.' },
  { key: '_speed', label: 'Top speed', hint: 'The real speed in the trap, and what it is at scale.' },
  { key: '_wins', label: 'Pairs won', hint: 'Pairs of two cars with a winner.' },
  { key: '_deslots', label: 'Deslots', hint: 'Passes on which the car left its slot.' },
  { key: '_lastDriven', label: 'Last run', hint: 'The day of the last pass saved with this car.' }
].map(f => ({ ...f, id: f.key, group: 'stats', type: 'carstat', custom: false }));
const CAR_TRACKS = {
  key: '_byTrack',
  id: '_byTrack',
  group: 'stats',
  label: 'Best per strip',
  type: 'cartracks',
  custom: false,
  hint: 'The clean passes of this car on each strip.'
};
const loadCarStats = async (item: { id?: string }) => {
  const d = await DragUI.read(),
    list = d.passes.filter(p => p.carId === item.id),
    by = new Map<string, SF.DragPassRow[]>();
  for (const p of list) by.set(p.trackId || '', [...(by.get(p.trackId || '') || []), p]);
  return {
    all: DragStats.figures(list),
    strips: [...by]
      .map(([id, a]) => ({ id, name: DragUI.stripName(d, id), scale: DragUI.stripScale(d, id), f: DragStats.figures(a) }))
      .sort((a, b) => b.f.passes - a.f.passes)
  };
};
type CarFigures = Awaited<ReturnType<typeof loadCarStats>>;
// what the statistics say, in words: [id of the field] = text (the best ET and speed of the strip it ran most)
const carStatTexts = (d: CarFigures) => {
  const m = d.strips[0];
  return {
    _passes: String(d.all.passes),
    _best: m && m.f.bestEtUs ? `${DragUI.et(m.f.bestEtUs)} on ${m.name}` : '–',
    _speed:
      m && m.f.bestSpeedMmps
        ? `${DragUI.speed(m.f.bestSpeedMmps)} ${DragUI.speedUnit()} (scale ${DragUI.scaleSpeed(m.f.bestSpeedMmps, m.scale)})`
        : '–',
    _wins: `${d.all.wins} of ${d.all.pairs}`,
    _deslots: String(d.all.deslots),
    _lastDriven: d.all.last ? DragUI.day(d.all.last) : 'Never'
  };
};
const carTracksHtml = (d: Pick<CarFigures, 'strips'>) =>
  !d.strips.length
    ? '<span class="muted">No passes yet.</span>'
    : `<table class="fields svc-tracks"><thead><tr><th>Strip</th><th>Passes</th><th>Best ET</th><th>60 ft</th><th>${DragUI.speedUnit()}</th></tr></thead><tbody>${d.strips.map(t => `<tr><td>${esc(t.name || '–')}</td><td>${t.f.passes}</td><td>${DragUI.et(t.f.bestEtUs)}</td><td>${DragUI.et(t.f.best60Us)}</td><td>${DragUI.speed(t.f.bestSpeedMmps)}</td></tr>`).join('')}</tbody></table>`;
// a mark for the list and the cards of the cars that need servicing
const rowMark = (e: string, i: Parameters<typeof CarStats.status>[0]) =>
  e === 'slotcars' && CarStats.status(i).due
    ? '<span class="svc-due" title="The passes since the last service have reached the service interval">Service due</span>'
    : '';
