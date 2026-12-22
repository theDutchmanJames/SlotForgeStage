// The words of the Penalty system form (renderer/systemwords.js, 1.73.0): the pills, the sentence "In plain words", the notes and the dots of the rail (SlotForge Stage: the other race systems are gone)
const W = require('../renderer/systemwords.js'), Eng = require('../renderer/engine.js');
/** A piece of a sentence of systemwords.js (describe's say and the parts of a note): its text, bold or not. */
interface SysWordsPart { t: string; b?: boolean }
/** A pill of systemwords.js describe: its words, and its tone when it is marked. */
interface SysWordsPill { text: string; tone?: string }
/** A note of systemwords.js describe (under a box of the form): its tone and its sentence. */
interface SysWordsNote { tone?: string; parts: SysWordsPart[] }
/** A part of the bar of a system (systemwords.js strip, SF.RailStrip of the renderer): its name and kind, where it sits, its step of the colours, and where a weather part starts. */
interface SysWordsStripPart { name: string; kind?: string; left: number; width: number; step: number; of: number; from?: number }
/** A mark under the bar of a system (systemwords.js strip): where it is, its words, and whether it is shown and is the end. */
interface SysWordsTick { at: number; label: string | number; show?: boolean; end?: boolean }
/** The bar of a system (systemwords.js strip): its parts and its marks. */
interface SysWordsStrip { parts: SysWordsStripPart[]; ticks: SysWordsTick[] }
/** What systemwords.js describe gives for a system form: the sentence, the pills, the notes and the bar (the parts the checks read). */
interface SysWordsView { say: SysWordsPart[]; pills: SysWordsPill[]; notes: Record<string, SysWordsNote>; strip?: SysWordsStrip }
let fails = 0; const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const flat = (d: SysWordsView) => d.say.map((p: SysWordsPart) => p.t).join('');
const bolds = (d: SysWordsView) => d.say.filter((p: SysWordsPart) => p.b).map((p: SysWordsPart) => p.t);
const PT = [{ name: 'Drivethrough', kind: 'drivethrough', seconds: 0, cost: 5, extra: 1, unserved: 10 }, { name: 'Stop-and-Go 5 s', kind: 'stopgo', seconds: 5, cost: 5, extra: 1, unserved: 10 }, { name: 'Stop-and-Go 10 s', kind: 'stopgo', seconds: 10, cost: 10, extra: 1, unserved: 15 }];
const P0 = { name: 'Club penalties', timeRule: 'every', everyPoints: '5', everySeconds: '5', steps: '5=5, 10=12, 15=30', dqPoints: '20', fuelPoints: '2', types: PT };
const pen = (o: Record<string, unknown>, _c?: unknown) => W.describe('penaltysystems', { ...P0, ...o }), penRail = (o: Record<string, unknown>) => W.rail('penaltysystems', { ...P0, ...o }, { lists: { types: PT } });
console.log('-- the Penalty system');
{
  const d = pen({});
  ok('the sentence of the design: every 5 points add 5 seconds, the special penalties and disqualification (no empty tank: there is no fuel)', flat(d) === 'Every 5 penalty points add 5 seconds to the race time, so 12 points are 10 seconds. The Race Director can also give a Drivethrough or a Stop-and-Go (3 special penalties). A driver is disqualified at 20 points.');
  ok('...the numbers and the names are the bold parts', bolds(d).join('|') === '5 penalty points|5 seconds|Drivethrough|Stop-and-Go|disqualified at 20 points');
  ok('the pills: the rule first (marked), then the special penalties and the disqualification', d.pills.map((p: SysWordsPill) => p.text + (p.tone ? '*' : '')).join('|') === 'Every 5 points add 5 s*|3 special penalties|Disqualified at 20 points');
  ok('a system with a name is ready to use, one without a name is told to get one', d.ready.ok && d.ready.text === 'Ready to use' && !pen({ name: '  ' }).ready.ok && pen({ name: '' }).ready.text === 'Give it a name');
  ok('the note under the time rule says what 12 points are, and that only full blocks count', d.notes.basics.tone === 'info' && d.notes.basics.parts.map((p: SysWordsPart) => p.t).join('') === '12 points are 10 seconds. Only full blocks of 5 points count, so 4 points are no time at all and 5 points are 5 seconds.');
}
{
  // the example in the sentence is the time the race will really give
  let allSame = true;
  for (const every of [1, 2, 3, 4, 5, 6, 7, 10, 12]) for (const seconds of [1, 2, 5, 7.5, 10, 30]) {
    const d = pen({ timeRule: 'every', everyPoints: String(every), everySeconds: String(seconds) }), m = /so (\d+) points? (?:is|are) ([\d.]+) seconds?/.exec(flat(d));
    const P = Eng.penaltyConfig({ timeRule: 'every', everyPoints: every, everySeconds: seconds });
    if (!m || Number(m[2]) * 1000 !== Eng.penaltyMs(P, Number(m[1])) || Number(m[1]) < 1) allSame = false;
  }
  ok('the example "so N points are S seconds" is what the race gives for N points (9 x 6 rules)', allSame);
  ok('one point at a time: "Every penalty point adds 5 seconds", and the pill', flat(pen({ everyPoints: '1' })).startsWith('Every penalty point adds 5 seconds to the race time, so 2 points are 10 seconds.') && pen({ everyPoints: '1' }).pills[0].text === 'Every point adds 5 s');
  ok('an empty or wrong rule is what the race uses: every 5 points, 5 seconds', flat(pen({ everyPoints: '', everySeconds: 'x' })).startsWith('Every 5 penalty points add 5 seconds'));
  ok('0 seconds: no example, and no note', flat(pen({ everySeconds: '0' })).startsWith('Every 5 penalty points add 0 seconds to the race time. ') && !pen({ everySeconds: '0' }).notes.basics);
  ok('a number that the race cannot read is the standard one, also in the words (7,5 is not a number: 5 seconds)', flat(pen({ everySeconds: '7,5' })).includes('add 5 seconds') && pen({ everySeconds: '7,5' }).pills[0].text === 'Every 5 points add 5 s' && flat(pen({ everySeconds: '7.5' })).includes('add 7.5 seconds'));
}
{
  const d = pen({ timeRule: 'steps' });
  ok('steps: "from 5 points it is 5 seconds, from 10 points 12 seconds and from 15 points 30 seconds", the highest step counts', flat(d).startsWith('Penalty points turn into time in steps: from 5 points it is 5 seconds, from 10 points it is 12 seconds and from 15 points it is 30 seconds. The highest step a driver has reached counts.') && d.pills[0].text === 'Time in 3 steps');
  ok('...the note takes a number between the steps and tells what the race gives', d.notes.basics.parts.map((p: SysWordsPart) => p.t).join('') === '12 points are 12 seconds. The highest step reached counts. Below 5 points there is no time at all.' && Eng.penaltyMs(Eng.penaltyConfig({ timeRule: 'steps', steps: P0.steps }), 12) === 12000);
  ok('...one step is said as one step', flat(pen({ timeRule: 'steps', steps: '5=5' })).includes('in steps: from 5 points it is 5 seconds.') && pen({ timeRule: 'steps', steps: '5=5' }).pills[0].text === 'Time in 1 step');
  const many = pen({ timeRule: 'steps', steps: '5=5, 10=12, 15=30, 20=60, 25=90, 40=200' });
  ok('...six steps are told as the first and the last', flat(many).startsWith('Penalty points turn into time in 6 steps: from 5 points it is 5 seconds, and from 40 points it is 200 seconds.'));
  const none = pen({ timeRule: 'steps', steps: 'nonsense' });
  ok('...steps that cannot be read say so (the race gives no time then)', flat(none).startsWith('No steps are entered yet, so penalty points add no time.') && none.pills[0].text === 'No steps yet' && !none.notes.basics && Eng.penaltyMs(Eng.penaltyConfig({ timeRule: 'steps', steps: 'nonsense' }), 30) === 0);
  ok('...steps are put in order of points, as the race does', flat(pen({ timeRule: 'steps', steps: '10=12, 5=5' })).includes('from 5 points it is 5 seconds and from 10 points it is 12 seconds'));
}
{
  ok('no special penalties: no sentence and no pill', !flat(pen({ types: [] })).includes('Race Director') && pen({ types: [] }).pills.map((p: SysWordsPill) => p.text).join('|') === 'Every 5 points add 5 s|Disqualified at 20 points');
  ok('one kind: "a Stop-and-Go (1 special penalty)"; a row without a name does not count', flat(pen({ types: [{ name: 'Long', kind: 'stopgo' }, { name: '  ', kind: 'drivethrough' }] })).includes('can also give a Stop-and-Go (1 special penalty).'));
  ok('no limit: "never disqualified by points"; points for an empty tank left in an old system say nothing', flat(pen({ dqPoints: '', fuelPoints: '' })).endsWith('A driver is never disqualified by points.') && flat(pen({ dqPoints: '', fuelPoints: '3' })).endsWith('A driver is never disqualified by points.') && flat(pen({ fuelPoints: '' })).endsWith('A driver is disqualified at 20 points.'));
  ok('...and no pill for the disqualification', !pen({ dqPoints: '' }).pills.some((p: SysWordsPill) => /Disqualified/.test(p.text)));
}
{
  const r = penRail({});
  ok('the rail: Basics says the rule, Special penalties the kinds, the last section the limits (as in the design)', r.basics.rail === 'Every 5 points add 5 s' && r.special.rail === 'Drivethrough · 2 Stop-and-Go' && r.limits.rail === 'Out at 20 points');
  ok('...a closed section says a little more', r.basics.row === 'Every 5 points add 5 seconds' && r.special.row === '3 special penalties: Drivethrough, Stop-and-Go 5 s, Stop-and-Go 10 s' && r.limits.row === 'Disqualified at 20 points.');
  ok('...the dots: Basics filled in (green), the special penalties as they start (open ring), the limits changed (green)', r.basics.state === 'ok' && r.special.state === 'plain' && r.limits.state === 'ok');
  ok('...a name that is missing makes Basics amber; steps that cannot be read too', penRail({ name: '' }).basics.state === 'todo' && penRail({ timeRule: 'steps', steps: '' }).basics.state === 'todo' && penRail({ timeRule: 'steps', steps: '5=5' }).basics.state === 'ok');
  ok('...special penalties that are not the ones a new system starts with are changed; none at all is an open ring', penRail({ types: [{ name: 'Long', kind: 'stopgo', seconds: 20 }] }).special.state === 'ok' && penRail({ types: [] }).special.state === 'plain' && penRail({ types: [] }).special.rail === 'None');
  ok('...no limits: "Never out", an open ring', penRail({ dqPoints: '', fuelPoints: '' }).limits.rail === 'Never out' && penRail({ dqPoints: '', fuelPoints: '' }).limits.state === 'plain' && penRail({ dqPoints: '', fuelPoints: '' }).limits.row === 'Nobody is disqualified by points.');
  ok('...steps with no name are amber too (a name is needed whatever the rule is), and steps with a name are green', penRail({ timeRule: 'steps', name: '' }).basics.state === 'todo' && penRail({ timeRule: 'steps', name: 'x' }).basics.state === 'ok');
  ok('...a disqualification limit makes the last section green; the points of an empty tank (no fuel any more) do not', penRail({ dqPoints: '20', fuelPoints: '' }).limits.state === 'ok' && penRail({ dqPoints: '', fuelPoints: '2' }).limits.state === 'plain' && penRail({ dqPoints: '20', fuelPoints: '2' }).limits.state === 'ok');
  ok('...steps in the rail: the number of steps, and the first three in the closed section', penRail({ timeRule: 'steps' }).basics.rail === '3 steps' && penRail({ timeRule: 'steps' }).basics.row === 'In steps: 5 = 5 s, 10 = 12 s, 15 = 30 s');
}

console.log('-- all values, also wrong ones');
{
  const junk = [undefined, null, '', ' ', 'x', '-5', '1e9', '0', 0, NaN, {}, [], '3,5'];
  let bad = 0;
  const check = (d: SysWordsView) => { const all = d.say.map((p: SysWordsPart) => p.t).join('') + d.pills.map((p: SysWordsPill) => p.text).join('') + Object.values<SysWordsNote>(d.notes).map(n => n.parts.map((p: SysWordsPart) => p.t).join('')).join(''); if (/undefined|NaN|\[object|Infinity|null/.test(all) || !d.say.length || d.pills.some((p: SysWordsPill) => !p.text)) bad++; };
  const checkRail = (r: Record<string, SF.RailNoteTest>) => { Object.values<SF.RailNoteTest>(r).forEach(x => { if (/undefined|NaN|\[object|Infinity|null/.test(x.rail + x.row) || !x.rail || !['ok', 'todo', 'plain'].includes(x.state)) bad++; }); };
  for (const a of junk) for (const b of junk) {
    const pv = { name: a, timeRule: b, everyPoints: a, everySeconds: b, steps: a, dqPoints: b, fuelPoints: a, types: [{ name: a, kind: b, seconds: a, cost: b }, null, 5] };
    check(W.describe('penaltysystems', pv)); checkRail(W.rail('penaltysystems', pv, {}));
  }
  ok('169 combinations of empty and wrong values for the penalty system: no "undefined", "NaN" or "null" in any word, a sentence and a note for every section', bad === 0);
  ok('nothing at all (no values, no context) still gives words', W.describe('penaltysystems').say.length > 0 && W.describe('penaltysystems', null).say.length > 0 && Object.keys(W.rail('penaltysystems', null, null)).length === 3);
  ok('the words of the values are not changed by asking (the lists are only read)', (() => { const v = JSON.parse(JSON.stringify(P0)), before = JSON.stringify(v); W.describe('penaltysystems', v); W.rail('penaltysystems', v, {}); return JSON.stringify(v) === before; })());
  ok('a name that is not a system has no words: has() says so (also for names every object has), describe gives nothing to show', !W.has('nosuchsystem') && !W.has('constructor') && !W.has('__proto__') && !W.has('toString') && W.has('penaltysystems') && !W.has('damagesystems') && !W.has('fuelrules') && W.describe('nosuchsystem', {}).say.length === 0 && Object.keys(W.rail('nosuchsystem', {})).length === 0);
}

console.log(fails ? fails + ' SYSTEM WORDS TESTS FAILED' : 'ALL SYSTEM WORDS TESTS PASSED'); process.exit(fails ? 1 : 0);
