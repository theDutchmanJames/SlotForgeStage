// App Settings › Calculations: the place of the drag calculators (PLAN.md §10, decision 13: scale speed and ET, beam spacing per scale, a dial-in
// suggestion, package and margin of victory). The lap-race formula library (pace, fuel, tyres) of SlotForge Timing is gone; until the drag calculators
// are built the page says what comes here.
const CalculationPage = (() => {
  const COMING = [
    ['Scale speed and ET', 'From a car’s time on the strip to the real speed and ET it stands for, at 1/24, 1/32 and the other scales.'],
    ['Beam spacing', 'Where the stage, timing and trap beams go on a strip of your scale and length.'],
    ['Dial-in suggestion', 'A dial-in from a driver’s last runs, for bracket and handicap racing.'],
    ['Package and margin of victory', 'Reaction time plus elapsed time, and the margin of a win in time and in car lengths.']
  ];
  function render(box: HTMLElement | null) {
    if (!box) return;
    box.innerHTML = `<section class="calc-page setuppage"><header class="calc-head"><div><p class="eyebrow">DRAG CALCULATORS</p><h3>Calculations</h3><p>In plain words: the calculators for drag racing come here. Nothing on this page changes a race.</p></div></header><div class="calc-coming">${COMING.map(([t, line]) => `<article class="card"><b>${esc(t)}</b><p class="muted">${esc(line)}</p><span class="muted">Coming in a later version</span></article>`).join('')}</div></section>`;
  }
  return { render };
})();
