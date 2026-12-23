// database: the editable table of a team's drivers in its form
// (part of renderer/database.js: loaded just before it by index.html; the parts share the page's global scope)
// the drivers of a team (field type 'members'): in the order they take their turn, with a list to add one more from
const memRows = (ids: string[], all: SF.Driver[]) => `<ol class="memlist">${
  ids.length
    ? ids
        .map((id: string, i: number) => {
          const d = all.find((x: SF.Driver) => x.id === id);
          return `<li><span class="memname">${esc(d ? titleOf('drivers', d) : '(deleted)')}</span> <button type="button" class="btn" data-memup="${i}" aria-label="Move up"${i ? '' : ' disabled'}>&uarr;</button><button type="button" class="btn" data-memdown="${i}" aria-label="Move down"${i < ids.length - 1 ? '' : ' disabled'}>&darr;</button><button type="button" class="btn danger" data-memdel="${i}">Remove</button></li>`;
        })
        .join('')
    : '<li class="muted">No racers in this team yet.</li>'
}</ol>
  <div class="row"><select id="mem-pick" aria-label="Racer to add"><option value="">${all.some((d: SF.Driver) => !ids.includes(d.id)) ? 'Choose a racer…' : 'Every racer is in the team'}</option>${all
    .filter((d: SF.Driver) => !ids.includes(d.id))
    .map((d: SF.Driver) => `<option value="${esc(d.id)}">${esc(titleOf('drivers', d))}</option>`)
    .join('')}</select> <button type="button" class="btn" data-memadd="1">Add to the team</button></div>`;
