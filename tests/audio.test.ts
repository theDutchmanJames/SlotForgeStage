// The audio sets (renderer/sound.ts with announcer.ts and dragcalls.ts): the words, the values of the calls, the presets, the conditions of a sentence, and "not again within".
const A = require('../renderer/announcer.js');
const DragCalls = require('../renderer/dragcalls.js');
const Sound = require('../renderer/sound.js');
let fails = 0;
const ok: (name: string, cond: unknown, detail?: unknown) => void = (name, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

// words and values
ok('fill: placeholders and tidy spaces', A.fill('{driver} takes {x} the lead!', { driver: 'Alex' }) === 'Alex takes the lead!');
ok('every value of the help is used by a call, and every value a call lists has a help text and an example', Object.keys(A.VARS).every(k => A.CALLS.some((c: SF.AnnouncerCall) => (c.vars || []).includes(k))) && A.CALLS.every((c: SF.AnnouncerCall) => (c.vars || []).every(v => A.VARS[v] && A.SAMPLE[v])));
ok('every ready-made sentence uses only values its call has', A.CALLS.every((c: SF.AnnouncerCall) => (c.lines || []).every(l => { const x = A.catalogue.inspect(l, c, A.SAMPLE); return !x.unknown.length && !x.missing.length; })));
ok('which calls can have a sentence for one racer: the ones about a racer', A.CALLS.every((c: SF.AnnouncerCall) => A.conditionsOf(c).driver === (c.vars || []).includes('driver')) && A.conditionsOf(undefined).driver === false);

// the presets
{
  const on = (name: string) => A.CALLS.filter((c: SF.AnnouncerCall) => Sound.profile(Sound.defaultSet(), name).calls[c.id].on).map((c: SF.AnnouncerCall) => c.id);
  const said = (name: string, id: string, vars: Record<string, unknown>) => Sound.choose(Sound.profile(Sound.defaultSet(), name), id, vars, () => 0, {});
  ok('a preset never leaves the race without a voice: Essential says who won and why', ['dragmov', 'dragholeshot', 'dragfoulwin', 'dragbye', 'dragfinal'].every(id => on('Essential').includes(id)) && said('Essential', 'dragmov', { driver: 'Alex', other: 'Sam', margin: 'one tenth' }).text === 'Alex wins by one tenth.');
  ok('...Club says everything but the staging, the dial-ins and own bests, Broadcast everything', !on('Club').includes('dragstaged') && on('Club').length === A.CALLS.length - 4 && on('Broadcast').length === A.CALLS.length);
  ok('Broadcast does not repeat itself about one racer, and the call of the first pair never waits', (() => { const s = Sound.profile(Sound.defaultSet(), 'Broadcast'); return s.calls.dragrun.cooldown === 20 && s.calls.dragrun.coolFor === 'driver' && !s.calls.prerace.cooldown; })());
  ok('a sentence whose value the race does not have is not said, another one is', Sound.choose({ calls: { dragrun: { on: true, lines: [{ text: '{driver} at {speed}', file: '' }, { text: '{driver}: {et}', file: '' }] } } }, 'dragrun', { driver: 'Alex', et: '1.087', speed: '' }, () => 0, {}).text === 'Alex: 1.087');
}
ok('the drag calls are joined once, also when the module is loaded again', (() => { const n = A.CALLS.length; DragCalls.register(A); return A.CALLS.length === n && new Set(A.CALLS.map((c: SF.AnnouncerCall) => c.id)).size === n; })());

// ---------- conditions of a sentence, and "not again within" ----------
{
  const L = (text: string, only?: { driver?: string; top?: number; time?: number; gap?: number }) => (only ? { text, file: '', only } : { text, file: '' }), pick = (lines: ReturnType<typeof L>[], facts: unknown, rnd = () => 0, extra: Record<string, unknown> = {}) => Sound.choose({ calls: { dragmov: { on: true, lines, ...extra } } }, 'dragmov', { driver: 'Alex' }, rnd, facts);
  // the conditions one by one
  ok('no conditions, or empty ones, always hold', Sound.passes(undefined, {}) && Sound.passes({}, {}) && Sound.passes({ driver: '', top: 0, time: 0, gap: 0 }, undefined) && Sound.hasOnly({ driver: '' }) === false && Sound.hasOnly({ top: 3 }) === true);
  ok('only for a driver: his id must be the one in the facts', Sound.passes({ driver: 'a' }, { driverId: 'a' }) && !Sound.passes({ driver: 'a' }, { driverId: 'b' }) && !Sound.passes({ driver: 'a' }, {}) && !Sound.passes({ driver: 'a' }, undefined));
  ok('a condition of the lap app (top, time, gap) is never met: no drag call has such a fact', [{ top: 3 }, { time: 9 }, { gap: 9 }, { driver: 'a', top: 1 }].every(o => Sound.hasOnly(o) && !Sound.passes(o, { driverId: 'a', place: 1, time: 1, gap: 0 })));
  // choosing
  ok('without conditions nothing changes: a random sentence', pick([L('one'), L('two')], undefined, () => 0).text === 'one' && pick([L('one'), L('two')], undefined, () => 0.99).text === 'two');
  ok('a sentence whose conditions hold is said instead of the ones without', pick([L('plain'), L('special', { driver: 'a' })], { driverId: 'a' }).text === 'special' && pick([L('plain'), L('special', { driver: 'a' })], { driverId: 'a' }, () => 0.99).text === 'special');
  ok('...and for another driver the one without conditions is said', pick([L('plain'), L('special', { driver: 'a' })], { driverId: 'b' }, () => 0.99).text === 'plain');
  ok('...with several that hold, one of them is picked at random (the plain ones are left out)', pick([L('plain'), L('s1', { driver: 'a' }), L('s2', { driver: 'a' }), L('s3', { driver: 'b' })], { driverId: 'a' }, () => 0).text === 's1' && pick([L('plain'), L('s1', { driver: 'a' }), L('s2', { driver: 'a' }), L('s3', { driver: 'b' })], { driverId: 'a' }, () => 0.99).text === 's2' && pick([L('plain'), L('s1', { driver: 'a' }), L('s2', { driver: 'a' }), L('s3', { driver: 'b' })], { driverId: 'b' }, () => 0.99).text === 's3');
  ok('a call whose sentences all have conditions that do not hold says nothing', pick([L('a', { driver: 'a' }), L('b', { driver: 'b' })], { driverId: 'c' }) === null && pick([L('a', { top: 1 })], undefined) === null);
  ok('a sentence with an empty condition counts as one without', pick([L('plain'), L('empty', { driver: '', top: 0 })], undefined, () => 0.99).text === 'empty' && pick([L('plain', {})], undefined).text === 'plain');
  ok('a sound file sentence has conditions too', Sound.choose({ calls: { dragmov: { on: true, lines: [{ text: '', file: 'data:audio/wav;base64,AAAA', only: { driver: 'a' } }, L('plain')] } } }, 'dragmov', {}, () => 0, { driverId: 'a' }).file === 'data:audio/wav;base64,AAAA');
  ok('an empty sentence is not chosen, whatever its conditions', pick([L('  ', { driver: 'a' }), L('plain')], { driverId: 'a' }).text === 'plain');
  ok('the words are filled in as before', pick([L('{driver} wins', { driver: 'a' })], { driverId: 'a' }).text === 'Alex wins');
  ok('a call that is off says nothing, with or without conditions', pick([L('x', { driver: 'a' })], { driverId: 'a' }, () => 0, { on: false }) === null);
  // not again within
  { const sets = (calls: Record<string, Record<string, unknown>>, id = 'S1') => ({ id, calls: Object.fromEntries(Object.entries<Record<string, unknown>>(calls).map(([k, v]) => [k, { on: true, lines: [L(k)], ...v }])) });
    const played = [], waiting: (() => void)[] = []; Sound.state.backend = { speak: (t: string, _o: { rate: number }, done: () => void) => { played.push(t); waiting.push(done); }, file: (_u: string, _o: unknown, done: () => void) => { played.push('file'); waiting.push(done); }, stop: () => { waiting.length = 0; } };
    let clock = 1000; Sound.state.now = () => clock; Sound.stop(); Sound.resetCool();
    const say = (set: unknown, id: string, facts: unknown, vars = { driver: 'Alex' }) => { const r = Sound.say(set, id, vars, () => 0, undefined, facts); while (waiting.length) waiting.shift()!(); return r; };
    let set = sets({ dragrun: { cooldown: 10 } });
    ok('not again within 10 seconds: said the first time', !!say(set, 'dragrun', { driverId: 'a' }) && played.length === 1);
    clock += 9999; ok('...held back 9.999 seconds later (nothing is said, and null comes back)', say(set, 'dragrun', { driverId: 'a' }) === null && played.length === 1);
    clock += 1; ok('...said again 10 seconds after the first', !!say(set, 'dragrun', { driverId: 'a' }) && played.length === 2);
    clock += 5000; say(set, 'dragrun', { driverId: 'a' }); clock += 5000; ok('...a call that was held back does not start a new wait (10 seconds after the last one that was said)', !!say(set, 'dragrun', { driverId: 'a' }) && played.length === 3);
    clock += 100; ok('...for anyone: another driver is held back too', say(set, 'dragrun', { driverId: 'b' }, { driver: 'Sam' }) === null);
    set = sets({ dragrun: { cooldown: 10, coolFor: 'driver' } }); Sound.resetCool(); played.length = 0;
    say(set, 'dragrun', { driverId: 'a' }); ok('counted for each driver: another driver is said at once', !!say(set, 'dragrun', { driverId: 'b' }, { driver: 'Sam' }) && played.length === 2);
    ok('...the same driver again is held back', say(set, 'dragrun', { driverId: 'a' }) === null && say(set, 'dragrun', { driverId: 'b' }, { driver: 'Sam' }) === null && played.length === 2);
    ok('...a call without a driver id uses the name', (() => { Sound.resetCool(); played.length = 0; say(set, 'dragrun', undefined, { driver: 'Kim' }); return say(set, 'dragrun', undefined, { driver: 'Kim' }) === null && !!say(set, 'dragrun', undefined, { driver: 'Lee' }); })());
    set = sets({ dragrun: { cooldown: 10 }, dragmov: { cooldown: 10 }, dragperfect: {} }); Sound.resetCool(); played.length = 0;
    say(set, 'dragrun', {}); ok('each call has its own wait', !!say(set, 'dragmov', {}) && !!say(set, 'dragperfect', {}) && !!say(set, 'dragperfect', {}) && played.length === 4);
    ok('...and so has each audio set', (() => { Sound.resetCool(); played.length = 0; say(sets({ dragrun: { cooldown: 10 } }, 'S1'), 'dragrun', {}); return !!say(sets({ dragrun: { cooldown: 10 } }, 'S2'), 'dragrun', {}) && say(sets({ dragrun: { cooldown: 10 } }, 'S1'), 'dragrun', {}) === null; })());
    ok('a new race starts without waits', (() => { Sound.resetCool(); played.length = 0; const st = sets({ dragrun: { cooldown: 10 } }); say(st, 'dragrun', {}); Sound.resetCool(); return !!say(st, 'dragrun', {}); })());
    ok('no wait, 0, nothing or nonsense: no limit', ['', 0, undefined, 'x', -5, null].every(v => { const st = sets({ dragrun: { cooldown: v } }); Sound.resetCool(); return !!say(st, 'dragrun', {}) && !!say(st, 'dragrun', {}); }));
    ok('...at most an hour', (() => { const st = sets({ dragrun: { cooldown: 99999 } }); Sound.resetCool(); say(st, 'dragrun', {}); clock += 3599000; const held = say(st, 'dragrun', {}) === null; clock += 1000; return held && !!say(st, 'dragrun', {}); })());
    ok('a call that has nothing to say does not start a wait', (() => { const st = { id: 'S3', calls: { dragrun: { on: true, cooldown: 10, lines: [L('x', { driver: 'a' })] } } }; Sound.resetCool(); const no = say(st, 'dragrun', { driverId: 'b' }); return no === null && !!say(st, 'dragrun', { driverId: 'a' }); })());
    ok('a call that is off does not start a wait either', (() => { const st = sets({ dragrun: { cooldown: 10, on: false } }); Sound.resetCool(); return say(st, 'dragrun', {}) === null && !Sound.state.cool.size; })());
    ok('the callback does not come for a call that is held back (the caller must not wait)', (() => { const st = sets({ dragrun: { cooldown: 10 } }); Sound.resetCool(); say(st, 'dragrun', {}); let n = 0; const r = Sound.say(st, 'dragrun', {}, () => 0, () => { n++; }, {}); return r === null && n === 0; })());
    ok('a held-back urgent call does not clear what is waiting to be said', (() => { const st = sets({ prerace: { cooldown: 30 }, dragperfect: {} }); Sound.resetCool(); Sound.stop(); played.length = 0; say(st, 'prerace', {}); Sound.say(st, 'dragperfect', {}, () => 0); Sound.say(st, 'dragperfect', {}, () => 0); const queued = Sound.state.queue.length; const r = Sound.say(st, 'prerace', {}, () => 0); const after = Sound.state.queue.length; while (waiting.length) waiting.shift()!(); return r === null && queued === after && queued >= 1; })());
    Sound.stop(); Sound.resetCool(); Sound.state.backend = null; Sound.state.now = () => Date.now();
  }
  ok('the real clock is the default', Math.abs(Sound.state.now() - Date.now()) < 1000);
}

console.log(fails ? `${fails} FAILED` : 'audio: all PASSED'); process.exit(fails ? 1 : 0);
