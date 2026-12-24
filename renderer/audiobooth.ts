// (2.4.0, SlotForgeRestyle.md "Commentary Booth") the audio set editor as a booth: the voice first (with the speaker it plays on and a sentence to hear),
// the presets as cards with how many calls each turns on and which one the set is closest to, how every driver's name is said (written as it sounds, or a
// recording), and a sample run that plays the set from the call to the winner.
// Pure: words, numbers and markup only, so it can be tested without a screen. audiostudio.js and audioedit.js draw it and wire it; sound.js and
// announcer.js say the names.
const AudioBoothLib = (function (root: any) {
  // any: the page's global object (window), given AudioBooth below
  'use strict';
  const esc = (v: string | null | undefined) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const PRESETS = [
    ['Essential', 'Who comes to the strip, who won and why, and what stops the race. Quiet for practice nights.'],
    ['Club', 'A club night: also the figures, records, the qualifying and who is next.'],
    ['Broadcast', 'Everything, like TV. Calls wait their turn so it never talks over itself.']
  ];
  // what every preset would do to this set: how many calls it has on, how many switch on or off, and which preset the set is closest to
  // profile(set, name) is Sound.profile; ids: the ids of the calls
  function presets(
    set: { calls: Record<string, { on?: boolean }> },
    profile: (set: { calls: Record<string, { on?: boolean }> }, name: string) => { calls: Record<string, { on?: boolean }> },
    ids: string[]
  ) {
    const onNow = (id: string) => (set.calls[id] || {}).on !== false;
    const list = PRESETS.map(([name, text]) => {
      const p = profile(set, name),
        on = ids.filter((id: string) => (p.calls[id] || {}).on !== false);
      const comeOn = ids.filter((id: string) => (p.calls[id] || {}).on !== false && !onNow(id)).length,
        goOff = ids.filter((id: string) => (p.calls[id] || {}).on === false && onNow(id)).length;
      return { name, text, on: on.length, comeOn, goOff, differ: comeOn + goOff };
    });
    const closest = list.reduce((a, b) => (b.differ < a.differ ? b : a));
    return { list, closest: closest.name, now: ids.filter(onNow).length, total: ids.length };
  }
  function presetCardsHtml(P: ReturnType<typeof presets>) {
    return `<div class="ab-presets">${P.list
      .map(p => {
        const mine = p.name === P.closest,
          fill = Math.round((20 * p.on) / Math.max(1, P.total));
        return `<article class="ab-pre${mine ? ' on' : ''}"><b>${esc(p.name)}</b><span class="n">${p.on}<small> calls</small></span><p>${esc(p.text)}</p><div class="ab-pbar" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => `<span class="${i < fill ? 'on' : ''}"></span>`).join('')}</div><div class="ft"><span>${
          !p.differ
            ? 'This is your set'
            : mine
              ? `Closest to your set · ${p.differ} differ`
              : [p.comeOn ? `${p.comeOn} come on` : '', p.goOff ? `${p.goOff} go off` : ''].filter(Boolean).join(' · ')
        }</span>${p.differ ? `<button type="button" class="btn sm" data-audio-preset="${esc(p.name)}">${mine ? `See the ${p.differ}` : `Use ${esc(p.name)}`}</button>` : ''}</div></article>`;
      })
      .join('')}</div>`;
  }

  // ---- how a driver's name is said ----
  // names: the set's { driverId: { say, file, fileName, name } }; the name as the voice says it, or a mark ⟦id⟧ where the recording plays
  const MARK = /⟦([^⟧]+)⟧/g;
  function spoken(names: Record<string, SF.AudioName> | null | undefined, id: string | null | undefined, name: string | null | undefined) {
    const n = names && id !== undefined && id !== null ? names[id] : null;
    if (n && n.file) return '⟦' + id + '⟧';
    return (n && String(n.say || '').trim()) || name || '';
  }
  const plainText = (text: string | null | undefined, names: Record<string, SF.AudioName> | null | undefined) =>
    String(text || '').replace(MARK, (_m, id) => {
      const n = (names && names[id]) || {};
      return n.say || n.name || '';
    });
  function namesHtml(
    drivers: SF.AudioBoothDriver[],
    names: Record<string, SF.AudioName> | null | undefined,
    o: { helmet?(dr: SF.AudioBoothDriver): string } = {}
  ) {
    if (!drivers.length)
      return '<div class="gx-empty small"><div><h3>No racers yet</h3><p>Add racers in the Database; then you can set how each name is said.</p></div></div>';
    return `<div class="ab-names" role="table"><div class="ab-nr h" role="row"><span></span><span>Racer</span><span>Callsign</span><span>Said as</span><span></span><span>Recording</span></div>${drivers
      .map(dr => {
        const n = (names && names[dr.id]) || {};
        return `<div class="ab-nr" role="row" data-name-row="${esc(dr.id)}">${o.helmet ? o.helmet(dr) : '<span></span>'}<b>${esc(dr.name || 'Racer')}</b><span class="cs">${esc(dr.callsign || '')}</span><input type="text" data-name-say="${esc(dr.id)}" value="${esc(n.say || '')}" placeholder="as written: ${esc(dr.name || '')}" maxlength="60" aria-label="How ${esc(dr.name || 'this racer')} is said"><button type="button" class="ab-pl" data-name-play="${esc(dr.id)}" title="Hear it" aria-label="Hear ${esc(dr.name || 'this racer')}">▶</button><span class="ab-rec">${
          n.file
            ? `<span class="has" title="${esc(n.fileName || 'Recording')}">✓ Recorded</span><button type="button" class="btn sm ghost" data-name-clear="${esc(dr.id)}">Remove</button>`
            : `<button type="button" class="btn sm" data-name-record="${esc(dr.id)}"><i aria-hidden="true">●</i>Record</button><label class="btn sm ghost">File…<input type="file" accept="audio/*" data-name-file="${esc(dr.id)}" hidden></label>`
        }</span></div>`;
      })
      .join('')}</div>`;
  }

  // ---- a sample pair: the set from the call to the winner of the final ----
  // drivers: [{ id, name }]; returns [{ at (seconds), id (call), title, vars }]
  function sampleRace(
    drivers: SF.AudioBoothDriver[],
    o: { names?: Record<string, SF.AudioName>; track?: string } = {}
  ): SF.AudioSampleStep[] {
    const nm = (i: number) => (drivers[i] ? spoken(o.names, drivers[i].id, drivers[i].name) : ['Alex', 'Sam'][i]);
    const a = nm(0),
      b = nm(1);
    return [
      { at: 0, id: 'prerace', title: 'Before the start', vars: { track: o.track || 'Club Strip' } },
      { at: 3, id: 'dragcall', title: 'To the strip', vars: { driver: a, other: b } },
      { at: 6, id: 'dragprestaged', title: 'Prestaged', vars: { driver: a, lane: 'left' } },
      { at: 9, id: 'dragstaged', title: 'Staged', vars: { driver: a, lane: 'left' } },
      { at: 15, id: 'dragperfect', title: 'A perfect light', vars: { driver: b, rt: 'point zero zero zero' } },
      { at: 18, id: 'dragmov', title: 'The winner', vars: { driver: b, other: a, margin: 'two hundredths' } },
      {
        at: 22,
        id: 'dragrun',
        title: 'The figures',
        vars: { driver: b, rt: 'point zero zero zero', et: '1.087', speed: '24.6 miles per hour' }
      },
      { at: 30, id: 'dragno1', title: 'New No. 1 qualifier', vars: { driver: b, et: '1.087' } },
      { at: 36, id: 'dragfinal', title: 'The winner of the final', vars: { driver: b } }
    ];
  }
  function sampleHtml(steps: SF.AudioSampleStep[], _now: number, said: Record<string, unknown>, o: { foot?: string } = {}) {
    const shown = steps.filter(s => s.title);
    return `<div class="ab-tl" role="list">${shown
      .map(s => {
        const st = said[s.id] === 'now' ? 'now' : said[s.id] ? 'done' : s.off ? 'off' : '';
        return `<div class="ab-tr ${st}" role="listitem"><span class="t">${String(Math.floor(s.at / 60))}:${String(s.at % 60).padStart(2, '0')}</span><span class="what">${esc(s.title)}</span><span>${s.text ? `“${esc(s.text)}”` : s.off ? '<i class="muted">off in this set</i>' : ''}</span><span class="st">${st === 'done' ? 'said' : st === 'now' ? '● speaking' : st === 'off' ? 'skipped' : 'next'}</span></div>`;
      })
      .join('')}</div>${o.foot || ''}`;
  }

  const api = { PRESETS, presets, presetCardsHtml, spoken, plainText, namesHtml, sampleRace, sampleHtml, MARK };
  root.AudioBooth = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioBooth: typeof AudioBoothLib;
