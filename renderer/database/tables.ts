// database: the editable tables of the forms: penalties, the pieces of a track's length, the drivers of a team
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
// The modern penalty editor deliberately does not start with pre-filled penalties:
// every named button is an explicit rule chosen by the Race Director.
const PT_DEFAULTS: SF.FormDraftRow[] = [];
const ptRows = (types: SF.FormDraftRow[]) =>
  types.length
    ? `<div class="ptrow pthead muted"><span>Name</span><span>Adds points</span><span>Immediate result</span><span>Amount</span><span></span></div>` +
      types
        .map((t: SF.FormDraftRow, i: number) =>
          t.effect === undefined
            ? `<div class="ptrow"><input type="text" data-pt="${i}" data-ptk="name" value="${esc(t.name)}" aria-label="Name" maxlength="40"><span class="muted">Legacy pit penalty</span><span class="muted">Costs ${esc(t.cost)} points</span><span class="muted">${esc(t.kind === 'drivethrough' ? 'Drivethrough' : `Stop ${t.seconds} s`)}</span><button type="button" class="btn ib" data-ptdel="${i}" aria-label="Remove ${esc(t.name || 'this special penalty')}" title="Remove">${Icons.svg('trash', { size: 16 })}</button></div>`
            : `<div class="ptrow"><input type="text" data-pt="${i}" data-ptk="name" value="${esc(t.name)}" aria-label="Name" maxlength="40">
  <input type="number" min="0" step="1" data-pt="${i}" data-ptk="points" value="${esc(t.points)}" aria-label="Penalty points to add">
  <select data-pt="${i}" data-ptk="effect" aria-label="Immediate result"><option value="none"${t.effect === 'none' ? ' selected' : ''}>No immediate result</option><option value="time"${t.effect === 'time' ? ' selected' : ''}>Add time</option><option value="laps"${t.effect === 'laps' ? ' selected' : ''}>Deduct scoring laps</option><option value="pit"${t.effect === 'pit' ? ' selected' : ''}>Force pit stop</option></select>
  <input type="number" min="0" step="any" data-pt="${i}" data-ptk="amount" value="${esc(t.amount)}" aria-label="Amount (seconds or scoring laps)" title="Seconds for time or a pit stop; scoring laps for a lap deduction."><button type="button" class="btn ib" data-ptdel="${i}" aria-label="Remove ${esc(t.name || 'this special penalty')}" title="Remove">${Icons.svg('trash', { size: 16 })}</button></div>`
        )
        .join('')
    : '<p class="muted">No special penalties yet. Add a named button for the Race Director when you need one.</p>';
const prRows = (rules: SF.FormDraftRow[]) =>
  rules.length
    ? `<div class="ptrow prrow pthead muted"><span>From total points</span><span>Total time (s)</span><span>Scoring laps lost</span><span>Mandatory pit stop (s)</span><span></span></div>` +
      rules
        .map(
          (r: SF.FormDraftRow, i: number) =>
            `<div class="ptrow prrow"><input type="number" min="1" step="1" data-pr="${i}" data-prk="from" value="${esc(r.from)}" aria-label="From total points"><input type="number" min="0" step="any" data-pr="${i}" data-prk="time" value="${esc(r.time)}" aria-label="Total time in seconds"><input type="number" min="0" step="1" data-pr="${i}" data-prk="laps" value="${esc(r.laps)}" aria-label="Scoring laps lost"><input type="number" min="0" step="any" data-pr="${i}" data-prk="pit" value="${esc(r.pit)}" aria-label="Mandatory pit stop seconds"><button type="button" class="btn ib" data-prdel="${i}" aria-label="Remove this level" title="Remove">${Icons.svg('trash', { size: 16 })}</button></div>`
        )
        .join('')
    : '<p class="muted">No point consequences yet. Penalty points are recorded, but do not change the result until you add a level.</p>';
const calcRows = (pieces: { count: SF.Num; mm: SF.Num }[]) =>
  pieces
    .map(
      (
        p: { count: SF.Num; mm: SF.Num },
        i: number
      ) => `<div class="calcrow"><input type="number" min="0" step="1" class="calc-count" data-i="${i}" value="${esc(p.count)}" aria-label="Number of pieces"> &times;
  <input type="number" min="0" step="any" class="calc-mm" data-i="${i}" value="${esc(Speed.smallTyped(p.mm, dUnit()))}" aria-label="Length of one piece in ${dUnit() === 'ft' ? 'inches' : 'millimetres'}"> ${dUnit() === 'ft' ? 'in' : 'mm'} <button type="button" class="btn" data-calcdel="${i}">Remove</button></div>`
    )
    .join('');
const calcHtml = (
  pieces: { count: SF.Num; mm: SF.Num }[]
) => `<p class="muted">Number of pieces &times; length of one piece. Add a row for every kind of piece.</p><div id="calc-rows">${calcRows(pieces)}</div>
  <div class="row"><button type="button" class="btn" data-calcadd="1">Add another piece type</button> <strong id="calc-total">${Speed.lengthText(Speed.lengthFromPieces(pieces), dUnit())}</strong>
  <button type="button" class="btn primary" data-calcuse="1">Use this length</button></div>`;

// the drivers of a team (field type 'members'): in the order they take their turn, with a list to add one more from
const memRows = (ids: string[], all: SF.Driver[]) => `<ol class="memlist">${
  ids.length
    ? ids
        .map((id: string, i: number) => {
          const d = all.find((x: SF.Driver) => x.id === id);
          return `<li><span class="memname">${esc(d ? titleOf('drivers', d) : '(deleted)')}</span> <button type="button" class="btn" data-memup="${i}" aria-label="Move up"${i ? '' : ' disabled'}>&uarr;</button><button type="button" class="btn" data-memdown="${i}" aria-label="Move down"${i < ids.length - 1 ? '' : ' disabled'}>&darr;</button><button type="button" class="btn danger" data-memdel="${i}">Remove</button></li>`;
        })
        .join('')
    : '<li class="muted">No drivers in this team yet.</li>'
}</ol>
  <div class="row"><select id="mem-pick" aria-label="Driver to add"><option value="">${all.some((d: SF.Driver) => !ids.includes(d.id)) ? 'Choose a driver…' : 'Every driver is in the team'}</option>${all
    .filter((d: SF.Driver) => !ids.includes(d.id))
    .map((d: SF.Driver) => `<option value="${esc(d.id)}">${esc(titleOf('drivers', d))}</option>`)
    .join('')}</select> <button type="button" class="btn" data-memadd="1">Add to the team</button></div>`;
