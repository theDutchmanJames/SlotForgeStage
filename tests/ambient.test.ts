// Ambient Race Sounds (1.48.0): sound files the user brings, played on a channel of their own, next to the spoken calls.
// The list (Announcer.AMBIENT), its moments (dragcalls.ts), the channel (Sound.ambientFor and what say() does with it): played, cut, ducked, held back.
const DragCalls = require('../renderer/dragcalls.js');
const A = require('../renderer/announcer.js');
const Sound = require('../renderer/sound.js');
/** An ambient sound of the list (Announcer.AMBIENT in renderer/announcer.js), with the fields this test reads. */
interface AmbientTestDef {
  id: string;
  section: string;
  label: string;
  /** the moments it starts on, and the ones that end it */
  on: string[];
  stop?: string[];
  vars: string[];
  opts?: string[];
  loop?: boolean;
  /** its "not again within" */
  cool?: unknown;
}
/** A spoken call of the announcer (Announcer.CALLS), with the fields this test reads. */
interface AmbientTestCall {
  id: string;
  group: string;
}
/** A sound the test's ambient player was asked to play (fake below): what it was given, and whether it was stopped. */
interface AmbientTestPlay {
  url: string;
  vol: number;
  ended: () => void;
  loop: boolean;
  stopped: boolean;
  stop(): void;
  volume(v: number): void;
}
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const S = Sound.state, FILE = 'data:audio/wav;base64,AAAA', FILE2 = 'data:audio/wav;base64,BBBB';

// ---- the list ----
{
  const ids = A.AMBIENT.map((d: AmbientTestDef) => d.id), callIds = A.CALLS.map((c: AmbientTestCall) => c.id), src = require('fs').readFileSync(__dirname + '/../renderer/race.js', 'utf8') + require('fs').readFileSync(__dirname + '/../renderer/dragcalls.js', 'utf8');
  ok('the ambient sounds have their own ids (none is the id of a spoken call)', A.AMBIENT.length > 0 && new Set(ids).size === ids.length && ids.every((i: string) => !callIds.includes(i)) && ids.every((i: string) => /^amb[a-z]+$/.test(i)));
  ok('each waits for a moment the race really gives (race.ts, dragcalls.ts), to start and to end', A.AMBIENT.every((d: AmbientTestDef) => d.on.length > 0 && [...d.on, ...(d.stop || [])].every(e => src.includes("'" + e + "'"))));
  ok('a sound that has a moment to end it is a loop (it plays until then)', A.AMBIENT.filter((d: AmbientTestDef) => (d.stop || []).length).map((d: AmbientTestDef) => d.id).join() === 'ambparaddock,ambcrowd' && A.AMBIENT.filter((d: AmbientTestDef) => d.loop).map((d: AmbientTestDef) => d.id).join() === 'ambparaddock,ambcrowd' && A.AMBIENT.filter((d: AmbientTestDef) => d.loop).every((d: AmbientTestDef) => !d.cool));
  ok('each has a label and a section, and the sections come in one piece', A.AMBIENT.every((d: AmbientTestDef) => d.label && d.section) && A.AMBIENT.map((d: AmbientTestDef) => d.section).filter((s: string, i: number, a: string[]) => s !== a[i - 1]).length === new Set(A.AMBIENT.map((d: AmbientTestDef) => d.section)).size);
  ok('the drag calls are in the list of the announcer', DragCalls.CALLS.every((c: { id: string }) => callIds.includes(c.id)));
}

// ---- the channel ----
const fake = () => { // the ambient player, the voice, and the clock of the delay: all in the test
  const plays: AmbientTestPlay[] = [], spoken: string[] = [], waiting: any[] = [], timers: { fn: () => void; ms: number; off: boolean }[] = []; let clock = 1000; // any: the voice's callbacks are called straight from shift() (a missing one fails the test)
  S.ambBackend = { play(url: string, vol: number, ended: () => void, o: { loop?: boolean }) { const h: AmbientTestPlay = { url, vol, ended, loop: !!(o && o.loop), stopped: false, stop() { h.stopped = true; }, volume(v: number) { h.vol = v; } }; plays.push(h); return h; } };
  S.backend = { speak(text: string, _o: unknown, done: () => void) { spoken.push(text); waiting.push(done); }, file(_url: string, _o: unknown, done: () => void) { spoken.push('file'); waiting.push(done); }, stop() { waiting.length = 0; } };
  S.later = (fn: () => void, ms: number) => { timers.push({ fn, ms, off: false }); return timers.length - 1; }; S.unlater = (t: number) => { if (timers[t]) timers[t].off = true; };
  S.now = () => clock; S.queue = []; S.busy = false; S.cool = new Map(); S.amb.items = []; S.amb.pending = []; S.amb.duck = false; S.amb.log = [];
  return { plays, spoken, waiting, timers, tick: (ms: number) => { clock += ms; }, fire: (n: number) => { const t = timers[n]; if (t && !t.off) { t.off = true; t.fn(); } } };
};
const setOf = (calls: Record<string, unknown>, extra?: Record<string, unknown>) => ({ name: 'T', ...extra, calls: { ...Object.fromEntries(A.CALLS.map((c: AmbientTestCall) => [c.id, { on: true, lines: [{ text: 'x', file: '' }] }])), ...calls } });
const snd = (...files: string[]) => ({ on: true, lines: files.map(f => ({ text: '', file: f })) });
const alive = (f: ReturnType<typeof fake>) => f.plays.filter((h) => !h.stopped);
const rnd0 = () => 0;

{
  const f = fake(), set = setOf({ ambpass: snd(FILE) });
  Sound.say(set, 'lapdone', { driver: 'Alex', lane: 1, lap: 1 }, rnd0, undefined, { driverId: 'a', place: 1 });
  ok('a moment of the run plays the sound file at once, and says nothing (it is not a spoken call)', f.plays.length === 1 && f.plays[0].url === FILE && f.spoken.length === 0);
  ok('the volume is the one of the set (a new set: 80 percent)', Math.abs(f.plays[0].vol - 0.8) < 1e-9 && Math.abs(Sound.defaultSet('x').ambVolume - 0.8) < 1e-9);
  Sound.stop();
}
{ // a spoken call and the sound at the same time
  const f = fake(), set = setOf({ ambprerace: snd(FILE) });
  const said = Sound.say(set, 'prerace', { driver: 'Alex' }, rnd0, undefined, { driverId: 'a', place: 1 });
  ok('a spoken call and its sound start together: the voice speaks, the sound plays', !!said && f.spoken.length === 1 && f.plays.length === 1);
  Sound.say(set, 'dragondeck', { driver: 'Sam' }, rnd0, undefined, { driverId: 'b', place: 2 });
  ok('...a second call waits for the voice (one voice at a time) but the sounds are not in that queue', f.spoken.length === 1 && S.queue.length === 1);
  Sound.stop();
}
{ // the spoken call is off or has no sentence: the sound still plays
  const f = fake(), set = setOf({ prerace: { on: false, lines: [{ text: 'x', file: '' }] }, ambprerace: snd(FILE) });
  const said = Sound.say(set, 'prerace', { driver: 'Alex' }, rnd0, undefined, { driverId: 'a', place: 1 });
  ok('a spoken call that is off does not stop its sound', said === null && f.spoken.length === 0 && f.plays.length === 1);
  Sound.stop();
}
{ // an urgent call does not cut the sounds; Stop does
  const f = fake(), set = setOf({ ambpass: snd(FILE), ambprerace: snd(FILE2) });
  Sound.say(set, 'lapdone', { driver: 'Alex', lane: 1 }, rnd0, undefined, { driverId: 'a', place: 1 });
  Sound.say(set, 'prerace', {}, rnd0, undefined, {});
  ok('the call of the first pair (urgent: it cuts the voice and clears the queue) does not cut a sound that plays; its own sound starts as well', f.plays.length === 2 && alive(f).length === 2 && f.spoken.length === 1);
  Sound.stop();
  ok('Stop (leaving the race, a new race, the Back button) ends all sounds', alive(f).length === 0);
}
{ // off, no file, a spoken sentence only
  const f = fake();
  Sound.say(setOf({ ambpass: { on: false, lines: [{ text: '', file: FILE }] } }), 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, { driverId: 'a', place: 1 });
  Sound.say(setOf({ ambpass: snd('') }), 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, { driverId: 'a', place: 1 });
  Sound.say(setOf({ ambpass: { on: true, lines: [{ text: 'vroom', file: '' }] } }), 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, { driverId: 'a', place: 1 });
  Sound.say(setOf({}), 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, { driverId: 'a', place: 1 });
  ok('a sound that is off, has no file (or only text), or that the set does not know yet, is silent: and the voice stays quiet', f.plays.length === 0 && f.spoken.length === 0);
  Sound.stop();
}
{ // not again within
  const f = fake(), set = setOf({ ambpass: { ...snd(FILE), cooldown: 10 } });
  const go = (s: unknown, who: string) => { const n = f.plays.length; Sound.say(s, 'lapdone', { driver: who, lane: 1 }, rnd0, undefined, { driverId: who }); return f.plays.length > n; };
  ok('"not again within 10 seconds": a second sound within that time is held back, one after it plays', go(set, 'a') && !go(set, 'b') && (f.tick(11000), go(set, 'b')));
  Sound.stop();
}
{ // volume
  const f = fake();
  Sound.say(setOf({ ambpass: { ...snd(FILE), vol: 50 } }, { ambVolume: 0.5 }), 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {});
  Sound.say(setOf({ ambpass: { ...snd(FILE), vol: 0 } }), 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {});
  ok('the volume of the sound (percent) counts with the volume of the set: 50 percent of 0.5 is 0.25; 0 percent is silent', Math.abs(f.plays[0].vol - 0.25) < 1e-9 && f.plays[1].vol === 0);
  ok('the settings have limits and a way out of nothing (a set from before: 80 percent, ducking on to 35 percent, 6 at once)', (() => { const o = Sound.ambientOf({}), p = Sound.ambientOf({ ambVolume: 5, ambDuckLevel: -4, ambMax: 100, ambDuck: false }); return o.volume === 0.8 && o.duck && o.level === 0.35 && o.max === 6 && p.volume === 1 && p.level === 0 && p.max === 16 && !p.duck; })());
  Sound.stop();
}
{ // ducking
  const f = fake(), set = setOf({ ambpass: snd(FILE), ambprerace: snd(FILE2) }), plain = setOf({ ambpass: snd(FILE) }, { ambDuck: false });
  Sound.say(set, 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {});
  ok('a sound that plays before a call is spoken is at the full volume', Math.abs(f.plays[0].vol - 0.8) < 1e-9);
  Sound.say(set, 'prerace', { driver: 'Alex' }, rnd0, undefined, { driverId: 'a', place: 1 });
  ok('...while a call is spoken it is lowered (35 percent of it), and so is a sound that starts then', Math.abs(f.plays[0].vol - 0.8 * 0.35) < 1e-9 && Math.abs(f.plays[1].vol - 0.8 * 0.35) < 1e-9);
  f.waiting.shift()();
  ok('...when the voice is done they are back at the volume of the set', Math.abs(f.plays[0].vol - 0.8) < 1e-9 && Math.abs(f.plays[1].vol - 0.8) < 1e-9);
  Sound.say(set, 'prerace', { driver: 'Alex' }, rnd0, undefined, { driverId: 'a', place: 1 }); Sound.say(set, 'dragondeck', { driver: 'Alex' }, rnd0, undefined, { driverId: 'a', place: 1 });
  f.waiting.shift()();
  ok('...they stay lowered while a second call waits for its turn', Math.abs(f.plays[0].vol - 0.8 * 0.35) < 1e-9);
  f.waiting.shift()();
  ok('...and are back when the queue is empty', Math.abs(f.plays[0].vol - 0.8) < 1e-9);
  Sound.stop();
  const g = fake(); Sound.say(plain, 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {}); Sound.say(plain, 'prerace', { driver: 'Alex' }, rnd0, undefined, {});
  ok('ducking can be turned off in the set: the volume does not change while a call is spoken', Math.abs(g.plays[0].vol - 0.8) < 1e-9);
  Sound.stop();
  const h = fake(); Sound.say(set, 'prerace', { driver: 'Alex' }, rnd0, undefined, {}); Sound.stop();
  Sound.say(set, 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {});
  ok('Stop ends the ducking too (a sound after it is at the full volume)', Math.abs(h.plays[h.plays.length - 1].vol - 0.8) < 1e-9);
  Sound.stop();
}
{ // most at once
  const f = fake(), set = setOf({ ambpass: snd(FILE) }, { ambMax: 2 });
  for (let n = 1; n <= 3; n++) Sound.say(set, 'lapdone', { driver: 'A' + n, lane: n }, rnd0, undefined, {});
  ok('"most sounds at once": the oldest one makes room for a new one', f.plays.length === 3 && f.plays[0].stopped && !f.plays[1].stopped && !f.plays[2].stopped && S.amb.items.length === 2);
  f.plays[2].ended();
  ok('a sound that has ended is gone from the list (it does not take a place)', S.amb.items.length === 1);
  Sound.stop();
}
{ // start after
  const f = fake(), set = setOf({ ambpass: { ...snd(FILE), delay: 2.5 } });
  Sound.say(set, 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {});
  ok('"start after 2.5 seconds": nothing plays at once, a wait of 2500 ms is set', f.plays.length === 0 && f.timers.length === 1 && f.timers[0].ms === 2500);
  f.fire(0);
  ok('...and the sound plays when the wait is over', f.plays.length === 1);
  Sound.stop();
  const g = fake(); Sound.say(set, 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {}); Sound.stop();
  ok('Stop ends a wait that is not over (the sound does not play afterwards)', g.timers[0].off === true && g.plays.length === 0);
}
{ // several files
  const g = fake(), two = setOf({ ambpass: snd(FILE, FILE2) });
  Sound.say(two, 'lapdone', { driver: 'A', lane: 1 }, () => 0, undefined, {}); Sound.say(two, 'lapdone', { driver: 'A', lane: 1 }, () => 0.99, undefined, {});
  ok('with several files one is picked at random', g.plays[0].url === FILE && g.plays[1].url === FILE2);
  Sound.stop();
}
{ // the Test button
  const f = fake(), set = setOf({ ambpass: { ...snd(FILE), vol: 50 } }, { ambVolume: 1 });
  ok('Test plays a file with the volume of the set and of the sound; no file: nothing', Sound.ambientTest(set, 'ambpass', FILE) === true && Math.abs(f.plays[0].vol - 0.5) < 1e-9 && Sound.ambientTest(set, 'ambpass', '') === false && f.plays.length === 1);
  Sound.stop();
}
{ // a player that fails never stops the race or the voice
  const f = fake(); S.ambBackend = { play() { throw new Error('no sound card'); } };
  let said = null, threw = false; try { said = Sound.say(setOf({ ambprerace: snd(FILE) }), 'prerace', { driver: 'Alex' }, rnd0, undefined, {}); } catch (e) { threw = true; }
  ok('a player that cannot play: the call is still said, nothing is left in the list', !threw && !!said && f.spoken.length === 1 && S.amb.items.length === 0);
  Sound.stop();
  const g = fake(); S.ambBackend = { play(_url: string, _vol: number, ended: () => void) { ended(); return null; } };
  Sound.say(setOf({ ambpass: snd(FILE) }), 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {});
  ok('a file that cannot be read (the browser says it has ended at once) takes no place', S.amb.items.length === 0 && g.plays.length === 0);
  Sound.stop();
}
{ // a set without any ambient setting works as before
  const f = fake(), set = { name: 'Old', calls: { prerace: { on: true, lines: [{ text: '{track} is ready', file: '' }] } } };
  const said = Sound.say(set, 'prerace', { track: 'Club' }, rnd0, undefined, {});
  ok('a set from before 1.48.0 says its calls as before and plays no sound', !!said && f.spoken.join() === 'Club is ready' && f.plays.length === 0 && Sound.ambientFor(set, 'lapdone').length === 0);
  Sound.stop();
}


// ---- release 3: sounds that keep playing (loops), with a fade in and a fade out ----
{
  const drain = (f: ReturnType<typeof fake>) => { for (let i = 0; i < f.timers.length && i < 2000; i++) f.fire(i); }; // (every timer, also the ones that the fades make on the way)
  const lset = (calls: Record<string, unknown>, extra?: Record<string, unknown>) => setOf(calls, { ambDuck: false, ...extra }), /* (the voice that speaks the call of the same moment would lower the loop: that is tested on its own) */ near = (a: number, b: number) => Math.abs(a - b) < 1e-9, say = (set: unknown, ev: string, vars?: Record<string, unknown>) => Sound.say(set, ev, vars || {}, rnd0, undefined, {});
  {
    const f = fake(), set = lset({ ambcrowd: snd(FILE) });
    say(set, 'lightsout');
    ok('a loop starts at its moment, as a loop, and silent (it fades in: 2 seconds when not set)', f.plays.length === 1 && f.plays[0].loop === true && f.plays[0].vol === 0 && f.timers.length === 1 && f.timers[0].ms === 100);
    for (let i = 0; i < 5; i++) f.fire(i);
    ok('...a quarter of the way after half a second (5 of 20 steps)', near(f.plays[0].vol, 0.8 * 0.25));
    drain(f);
    ok('...and at the volume of the set (80 percent) when the fade is over', near(f.plays[0].vol, 0.8) && !f.plays[0].stopped);
    say(set, 'lightsout');
    ok('the moment comes again while it plays: it goes on, and does not start a second time', f.plays.length === 1 && S.amb.items.length === 1);
    say(set, 'finished');
    ok('its stop moment: it fades out (3 seconds when not set) and is not stopped before that', !f.plays[0].stopped && S.amb.items.length === 1);
    const mid = f.timers.length; for (let i = 0; i < 15; i++) f.fire(mid - 1 + i);
    ok('...half way after one and a half seconds', near(f.plays[0].vol, 0.4) && !f.plays[0].stopped);
    drain(f);
    ok('...and it is stopped and gone from the list when the fade is over', f.plays[0].stopped && S.amb.items.length === 0 && f.plays[0].vol === 0);
    Sound.stop();
  }
  { // the stop moment comes twice (a run that is over twice): the fade goes on as it was
    const f = fake(), set = lset({ ambcrowd: { ...snd(FILE), fadeIn: 0, fadeOut: 3 } });
    say(set, 'lightsout'); say(set, 'finished'); const t0 = f.timers.length - 1; for (let i = 0; i < 10; i++) f.fire(t0 + i);
    say(set, 'finished'); for (let i = 10; i < 15; i++) f.fire(t0 + i);
    ok('a second stop moment while it fades out does not start the fade again (half way after one and a half seconds, as before)', near(f.plays[0].vol, 0.4) && S.amb.items.length === 1);
    Sound.stop();
  }
  { // fades of your own, none at all
    const f = fake(), set = lset({ ambcrowd: { ...snd(FILE), fadeIn: 1, fadeOut: 0 } });
    say(set, 'lightsout');
    ok('a fade in of 1 second takes ten steps of a tenth of a second', f.plays[0].vol === 0 && f.timers.length === 1 && (() => { let n = 0; for (let i = 0; i < f.timers.length; i++) { if (!f.timers[i].off) { f.fire(i); n++; } } return n === 10 && near(f.plays[0].vol, 0.8); })());
    say(set, 'finished');
    ok('no fade out: it stops at once', f.plays[0].stopped && S.amb.items.length === 0);
    const g = fake(), none = lset({ ambcrowd: { ...snd(FILE), fadeIn: 0 } });
    say(none, 'lightsout');
    ok('no fade in: it starts at the volume at once, and nothing is waited for', near(g.plays[0].vol, 0.8) && g.timers.length === 0);
    Sound.stop();
  }
  { // the volume of the sound counts, and the voice lowers a loop
    const f = fake(), set = setOf({ ambcrowd: { ...snd(FILE), vol: 50, fadeIn: 0 }, prerace: { on: true, lines: [{ text: 'x', file: '' }] } });
    say(set, 'lightsout'); Sound.say(set, 'prerace', { driver: 'Alex' }, rnd0, undefined, {});
    ok('a loop is lowered while a call is spoken (the volume of the sound, 50 percent, of the set, 80: 0.4; lowered to 35 percent of that)', near(f.plays[0].vol, 0.4 * 0.35));
    f.waiting.shift()(); // (the pre-race call)
    ok('...and comes back when the voice is done', near(f.plays[0].vol, 0.4));
    Sound.stop();
  }
  { // the loops are not counted in "most sounds at once"
    const f = fake(), set = lset({ ambcrowd: { ...snd(FILE), fadeIn: 0 }, ambpass: snd(FILE2) }, { ambMax: 1 });
    say(set, 'lightsout'); Sound.say(set, 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {}); Sound.say(set, 'lapdone', { driver: 'B', lane: 2 }, rnd0, undefined, {});
    ok('"most sounds at once" is for the other sounds: the loop is never the one that makes room, and does not take a place', f.plays.length === 3 && !f.plays[0].stopped && f.plays[1].stopped && !f.plays[2].stopped);
    Sound.stop();
  }
  { // it comes back while it fades out
    const f = fake(), set = lset({ ambcrowd: { ...snd(FILE), fadeIn: 0, fadeOut: 4 } });
    say(set, 'lightsout'); say(set, 'finished');
    for (let i = 0; i < 10; i++) f.fire(i);
    ok('a loop that is fading out when its moment comes again is not stopped: it fades back in', f.plays.length === 1 && f.plays[0].vol < 0.8 && f.plays[0].vol > 0.5 && !f.plays[0].stopped);
    say(set, 'lightsout'); drain(f);
    ok('...and plays at the full volume, once', f.plays.length === 1 && !f.plays[0].stopped && near(f.plays[0].vol, 0.8) && S.amb.items.length === 1);
    Sound.stop();
  }
  { // a very short fade has its steps too
    const f = fake(), set = lset({ ambcrowd: { ...snd(FILE), fadeIn: 0.2, fadeOut: 0.1 } });
    say(set, 'lightsout');
    ok('a fade in of 0.2 seconds has two steps: half the volume after the first, all of it after the second', f.plays[0].vol === 0 && (f.fire(0), near(f.plays[0].vol, 0.4)) && (f.fire(1), near(f.plays[0].vol, 0.8)));
    say(set, 'finished');
    ok('a fade out of 0.1 seconds has one step', !f.plays[0].stopped && (f.fire(f.timers.length - 1), f.plays[0].stopped));
    Sound.stop();
  }
  { // a wait before it starts
    const f = fake(), set = lset({ ambcrowd: { ...snd(FILE), delay: 3 } });
    say(set, 'lightsout'); say(set, 'lightsout');
    ok('"start after 3 seconds" for a loop: one wait, not two (the moment came twice)', f.plays.length === 0 && f.timers.length === 1 && f.timers[0].ms === 3000);
    say(set, 'finished');
    ok('...and the stop moment ends the wait before the loop has started', f.timers[0].off === true && f.plays.length === 0);
    Sound.stop();
  }
  { // Stop ends a loop at once, also in the middle of a fade
    const f = fake(), set = lset({ ambcrowd: snd(FILE) });
    say(set, 'lightsout'); f.fire(0); f.fire(1); Sound.stop();
    ok('Stop (a new race, Back) ends a loop at once, and the rest of its fade does not run', f.plays[0].stopped && S.amb.items.length === 0 && f.timers.every(t => t.off || t === f.timers[f.timers.length - 1]) && (() => { const n = f.plays.length, v = f.plays[0].vol; drain(f); return f.plays.length === n && f.plays[0].vol === v; })());
  }
  { // the paddock and the crowd: pair after pair
    const f = fake(), set = lset({ ambparaddock: snd(FILE), ambcrowd: snd(FILE2) });
    say(set, 'prerace', { track: 'T' }); drain(f);
    ok('the paddock starts with the pre-race call', f.plays.length === 1 && f.plays[0].url === FILE && near(f.plays[0].vol, 0.8));
    say(set, 'lightsout');
    ok('the green: the paddock fades out and the crowd fades in', f.plays.length === 2 && f.plays[1].url === FILE2 && f.plays[1].loop);
    drain(f);
    ok('...when the fades are over only the crowd plays', f.plays[0].stopped && !f.plays[1].stopped && near(f.plays[1].vol, 0.8) && S.amb.items.length === 1);
    say(set, 'finished'); say(set, 'prerace', { track: 'T' }); drain(f);
    ok('the run is over: the crowd ends, and the paddock is back with the call of the next pair (until the tree goes green again)', f.plays[1].stopped && f.plays.length === 3 && f.plays[2].url === FILE && !f.plays[2].stopped);
    say(set, 'lightsout'); say(set, 'finished'); drain(f);
    ok('the end of the last run ends the crowd, and nothing comes after it', f.plays.filter(h => !h.stopped).length === 0);
    Sound.stop();
  }
  { // the player of the browser: a loop is set to loop, the others are not
    const made: { loop: boolean; volume: number; paused: boolean }[] = [], saved = (globalThis as { Audio?: unknown }).Audio, keep = S.ambBackend;
    (globalThis as { Audio?: unknown }).Audio = class { declare loop: boolean; declare volume: number; declare url: string; constructor(url: string) { this.url = url; this.volume = 1; this.loop = false; made.push(this); } play() { return Promise.resolve(); } pause() { this.paused = true; } declare paused: boolean; };
    S.ambBackend = null; S.amb.items = []; S.amb.pending = []; S.amb.duck = false;
    const set = lset({ ambcrowd: { ...snd(FILE), fadeIn: 0 }, ambpass: snd(FILE2) });
    say(set, 'lightsout'); Sound.say(set, 'lapdone', { driver: 'A', lane: 1 }, rnd0, undefined, {});
    ok('the player of the browser: a loop is an audio element that loops, at the volume of the set; another sound is not', made.length === 2 && made[0].loop === true && made[1].loop === false && near(made[0].volume, 0.8) && near(made[1].volume, 0.8));
    Sound.stop();
    ok('...and Stop pauses them', made.every(a => a.paused === true));
    (globalThis as { Audio?: unknown }).Audio = saved; S.ambBackend = keep;
  }
  { // Test plays a loop once
    const f = fake(), set = lset({ ambcrowd: snd(FILE) });
    Sound.ambientTest(set, 'ambcrowd', FILE);
    ok('Test plays a loop sound once, at the volume it will have (no loop, no fade)', f.plays.length === 1 && f.plays[0].loop === false && near(f.plays[0].vol, 0.8));
    Sound.stop();
  }
}

// ---- the page ----
{ const fs = require('fs'), html = fs.readFileSync(__dirname + '/../renderer/index.html', 'utf8');
  const css = fs.readFileSync(__dirname + '/../renderer/styles.css', 'utf8');
  ok('the folder has its styles: the note and the settings row on top, the sections as folders (a lighter header, a smaller arrow that turns when open, the keyboard focus), and the options row of a sound (the tick boxes in the colour of the page)', /\.ambintro\{[^}]*padding/.test(css) && /\.ambgroup\{overflow:hidden\}/.test(css) && /\.ambsection>summary\{[^}]*cursor:pointer[^}]*list-style:none/.test(css) && /\.ambsection>summary::-webkit-details-marker\{display:none\}/.test(css) && /\.ambsection\[open\]>summary::before\{transform:rotate\(45deg\)/.test(css) && /\.ambsection>summary:focus-visible\{outline:2px solid var\(--accent\)/.test(css) && /\.ambsection>\.audcall\{[^}]*border-top:1px solid var\(--line\)/.test(css) && /\.ambset\{[^}]*align-items:center/.test(css) && /\.ambset input\[type=checkbox\]\{accent-color:var\(--accent\)/.test(css) && /\.ambcall \.ambopts\{[^}]*margin-top/.test(css));
  ok('the announcer is loaded before the sound player, which needs its list', html.indexOf('announcer.js') > 0 && html.indexOf('announcer.js') < html.indexOf('sound.js'));
}

console.log(fails ? `${fails} FAILED` : 'ambient: all PASSED'); process.exit(fails ? 1 : 0);
