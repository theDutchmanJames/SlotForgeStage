'use strict';
// 2.4.0: the audio set editor as a Commentary Booth (renderer/audiobooth.js, audioboothview.js, audiostudio.js, SlotForgeRestyle.md "Commentary Booth"): the voice
// first with the speaker and a sentence to hear, the presets as cards, how every driver's name is said (written as it sounds or recorded), a sample race,
// and the editor that keeps its place.
const test = require('node:test'),
  assert = require('node:assert/strict');
const AB = require('../renderer/audiobooth.js');
const Sound = require('../renderer/sound.js');
const { code, has } = require('./source.cjs');
const Announcer = require('../renderer/announcer.js');
require('../renderer/dragcalls.js'); // (the calls of a drag session join the announcer's list)

test('the presets as cards: how many calls each has on, what changes, and the one the set is closest to', () => {
  const ids = Object.keys(Sound.defaultSet().calls);
  const club = Sound.profile(Sound.defaultSet(), 'Club');
  const P = AB.presets(club, Sound.profile, ids);
  assert.deepEqual(
    P.list.map((p: { name: string }) => p.name),
    ['Essential', 'Club', 'Broadcast']
  );
  assert.equal(P.closest, 'Club');
  assert.equal(P.list[1].differ, 0, 'a set that is the Club preset: nothing differs');
  assert(P.list[0].on < P.list[1].on && P.list[1].on < P.list[2].on, 'Essential < Club < Broadcast');
  assert(P.list[0].goOff > 0 && P.list[2].comeOn > 0);
  const html = AB.presetCardsHtml(P);
  assert.match(html, /<article class="ab-pre on"><b>Club<\/b>/);
  assert.match(html, /This is your set/);
  assert.match(html, /data-audio-preset="Broadcast">Use Broadcast<\/button>/);
});

test('a name as it is said: written as it sounds, or a recording marked in the sentence', () => {
  const names = { b: { say: 'Byorn', name: 'Bjorn' }, c: { file: 'data:audio/wav;base64,AA', name: 'Chris' } };
  assert.equal(AB.spoken(names, 'b', 'Bjorn'), 'Byorn');
  assert.equal(AB.spoken(names, 'x', 'Anna'), 'Anna', 'as written');
  assert.equal(AB.spoken(names, 'c', 'Chris'), '⟦c⟧');
  assert.equal(AB.plainText('Wins: ⟦c⟧!', names), 'Wins: Chris!');
  const rows = AB.namesHtml(
    [
      { id: 'b', name: 'Bjorn', callsign: 'BJO' },
      { id: 'c', name: 'Chris' }
    ],
    names
  );
  assert.match(rows, /data-name-say="b" value="Byorn"/);
  assert.match(rows, /data-name-record="b"/);
  assert.match(rows, /✓ Recorded<\/span><button type="button" class="btn sm ghost" data-name-clear="c">/);
});

test('the sound engine plays a recorded name inside a sentence, and the speaker it plays on', async () => {
  const heard: string[] = [];
  Sound.state.backend = {
    voices: () => [],
    speak: (t: string, _o: unknown, done: () => void) => {
      heard.push(t);
      done();
    },
    file: (_u: string, _o: unknown, done: () => void) => {
      heard.push('[file]');
      done();
    },
    stop() {}
  };
  const set = { ...Sound.defaultSet(), names: { c: { file: 'data:audio/wav;base64,AA', name: 'Chris' } } };
  set.calls.newleader = { on: true, lines: [{ text: 'Wins: {driver}!', mode: 'text' }] };
  Sound.say(set, 'newleader', { driver: '⟦c⟧' });
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(heard, ['Wins: ', '[file]', '!']);
  assert.equal(typeof Sound.sink, 'function');
  assert(has(code('renderer/sound.js'), "if (sinkId && a && typeof a.setSinkId === 'function') a.setSinkId(sinkId).catch(() => {});"));
  Sound.stop();
});

test('an urgent call stops what plays and the queue goes on with it; Stop empties the queue and stops the sound; the log stays short', () => {
  let stops = 0;
  const said: string[] = [],
    ends: (() => void)[] = [];
  Sound.stop();
  Sound.state.backend = {
    voices: () => [],
    speak: (t: string, _o: unknown, done: () => void) => (said.push(t), ends.push(done)),
    file: (_u: string, _o: unknown, done: () => void) => (said.push('[file]'), ends.push(done)),
    stop: () => stops++
  };
  const line = (text: string) => ({ on: true, lines: [{ text, mode: 'text' }] });
  const set = {
    ...Sound.defaultSet(),
    id: 'q',
    calls: {
      dragrun: { on: true, lines: [{ file: 'data:audio/wav;base64,AA', mode: 'file' }] },
      dragmov: line('Second'),
      prerace: line('Urgent')
    }
  };
  assert(Announcer.CALLS.some((c: { id: string }) => c.id === 'dragrun'));
  Sound.say(set, 'dragrun', {});
  Sound.say(set, 'dragmov', {});
  assert.deepEqual(said, ['[file]'], 'one at a time');
  Sound.say(set, 'prerace', {});
  assert.equal(stops, 1, 'the recording is stopped');
  assert.deepEqual(said, ['[file]', 'Urgent'], 'what was waiting is dropped');
  Sound.say(set, 'dragmov', {});
  ends[0](); // (the end of the call that was cut off comes late)
  assert.equal(said.length, 2, 'it does not start the next one over the urgent call');
  ends[1]();
  assert.deepEqual(said, ['[file]', 'Urgent', 'Second'], 'the queue goes on');
  Sound.say(set, 'dragmov', {});
  Sound.stop();
  assert.equal(stops, 2);
  ends[2]();
  assert.equal(said.length, 3, 'nothing is left after Stop');
  for (let i = 0; i < 230; i++) {
    Sound.say(set, 'dragmov', {});
    ends[ends.length - 1]();
  }
  assert(Sound.state.log.length <= 200, 'the log is bounded');
  Sound.stop();
  Sound.state.backend = null;
});

test('the sample race: the pair staged, the winner, the figures, a new No. 1 and the final, with the names as they are said', () => {
  const steps = AB.sampleRace(
    [
      { id: 'a', name: 'Anna' },
      { id: 'b', name: 'Bjorn' }
    ],
    { names: { b: { say: 'Byorn' } } }
  );
  assert.deepEqual(
    steps.filter((s: { title?: string }) => s.title).map((s: { title?: string }) => s.title),
    [
      'Before the start',
      'To the strip',
      'Prestaged',
      'Staged',
      'A perfect light',
      'The winner',
      'The figures',
      'New No. 1 qualifier',
      'The winner of the final'
    ]
  );
  assert.equal(steps.find((s: { id: string }) => s.id === 'dragmov').vars.driver, 'Byorn');
  assert.equal(steps.find((s: { id: string }) => s.id === 'dragmov').vars.other, 'Anna');
  for (const s of steps)
    assert(
      Announcer.CALLS.some((c: { id: string }) => c.id === s.id),
      s.id + ' is a call of the catalogue'
    );
  const html = AB.sampleHtml(steps, 0, { prerace: true, dragmov: 'now' });
  assert.match(html, /class="ab-tr done"[^]*Before the start[^]*said/);
  assert.match(html, /class="ab-tr now"[^]*The winner[^]*● speaking/);
});

test('the editor: the booth first, Racer names in the rail, the presets under the voice, the names said in a race, the place kept', () => {
  const st = code('renderer/audiostudio.js'),
    ed = code('renderer/audioedit.js'),
    view = code('renderer/audioboothview.js');
  assert(has(st, "let audioView = { tab: 'mix',"), 'the editor opens on the voice and the presets');
  assert(has(st, "railItem('data-audio-tab=\"names\"', 'driver', 'Racer names'"));
  assert(has(st, 'AudioBooth.presetCardsHtml(AudioBooth.presets(d, Sound.profile, Announcer.CALLS.map(c => c.id)))'));
  assert(has(code('renderer/race.js'), 'AudioBooth.spoken(set.names, e.driverId'), 'the race says a name as the set says it');
  assert(has(ed, "return typeof audioKeepPlace === 'function' ? audioKeepPlace(() => drawAudioSetEditor(box)) : drawAudioSetEditor(box);"));
  assert(has(view, 'const recorder = new MediaRecorder(stream),'), 'a name is recorded with the microphone');
  const html = code('renderer/index.html');
  assert(
    html.indexOf('audiobooth.js') < html.indexOf('audiostudio.js') && html.indexOf('audioboothview.js') < html.indexOf('audioedit.js')
  );
});
