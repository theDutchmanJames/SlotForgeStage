// The catalogue of the commentary and the ambient sounds of a race: the calls an audio set can switch on (the calls of a drag session join it from
// dragcalls.ts), the moments an ambient sound can start at, the values a sentence can use, and the words filled in. What is said when is worked out by
// dragcalls.ts; sound.ts plays it. Pure: nothing here plays sound.
const AnnouncerLib = (function (root: typeof globalThis) {
  const AC = typeof module !== 'undefined' ? require!('./audiocalls.js') : root.AudioCalls;
  // vars: the placeholders a line of that call can use. lines: the default sentences.
  const CALLS: SF.AnnouncerCall[] = [
    {
      id: 'prerace',
      group: 'Before the run',
      label: 'The first pair is called to the strip',
      vars: ['track'],
      lines: ['Racers, get ready. Here we go!', 'Welcome to {track}. Racers, get ready!']
    }
  ];
  // Ambient Race Sounds (1.48.0): sounds the user brings, played on a channel of their own at the same time as the spoken calls (sound.ts). They are not calls: they say nothing, have no sentences,
  // and are silent until a sound file is added. Each one starts when one of the events below happens (on: the moments of dragcalls.ts), and a loop ends at another (stop).
  // cool: the sound is the kind that comes often, so it can have "not again within".
  // loop: the sound plays again and again from its start moment (on) until its stop moment (stop), with a fade in and a fade out.
  const AMBIENT_GROUP = 'Ambient Race Sounds';
  const AMBIENT: { id: string; section: string; label: string; on: string[]; stop?: string[]; cool?: boolean; loop?: boolean }[] = [
    { id: 'ambpass', section: 'On the strip', label: 'A car crosses the finish line', on: ['lapdone'], cool: true },
    { id: 'ambprerace', section: 'The start', label: 'A pair is called (engines revving, the crowd)', on: ['prerace'] },
    { id: 'amblightsout', section: 'The start', label: 'The tree goes green (engines roar)', on: ['lightsout'] },
    { id: 'ambfinish', section: 'Race moments', label: 'A run is over (the finish horn, the crowd)', on: ['finished'] },
    { id: 'ambwinner', section: 'Race moments', label: 'The winner of a pair (a fanfare)', on: ['winner'] },
    { id: 'ambconfirmed', section: 'Race moments', label: 'The winner of the event (podium sting)', on: ['finalwinner'] },
    { id: 'ambfastest', section: 'The crowd', label: 'A new No. 1 qualifier (applause)', on: ['fastestlap'], cool: true },
    { id: 'ambred', section: 'Trouble', label: 'A run is aborted (a siren)', on: ['redflag'] },
    { id: 'ambpenalty', section: 'Trouble', label: 'A red light, a breakout or a deslot (a short buzzer)', on: ['penalty'], cool: true },
    { id: 'ambout', section: 'Trouble', label: 'A car is disqualified (a long horn)', on: ['disqualified'] },
    {
      id: 'ambparaddock',
      section: 'Background sounds',
      label: 'The paddock: from the call of a pair until the tree goes green (a murmuring crowd)',
      on: ['prerace'],
      stop: ['lightsout'],
      loop: true
    },
    {
      id: 'ambcrowd',
      section: 'Background sounds',
      label: 'The crowd during a run: from the green until the run is over (a murmuring crowd)',
      on: ['lightsout'],
      stop: ['finished'],
      loop: true
    }
  ];
  // the values a placeholder can have, in the order they are shown to the user (dragcalls.ts adds the figures of a run)
  const VARS: Record<string, string> = {
    driver: 'The racer, as the set says (name, nickname or callsign)',
    other: 'The other racer of the pair',
    lane: 'The lane, left or right',
    track: 'The name of the strip'
  };
  const SAMPLE: Record<string, string> = { driver: 'Alex', other: 'Sam', lane: 'left', track: 'Club Strip' };
  // the condition the sentences of a call can have: the racer the call is about
  const conditionsOf = (call: { id?: string; vars?: string[] } | null | undefined) => ({
    driver: !!(call && call.vars && call.vars.includes('driver'))
  });
  // a line with its placeholders filled in; an unknown placeholder is left out
  const fill = (text: string, vars: Record<string, unknown> | null | undefined) =>
    String(text ?? '')
      .replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''))
      .replace(/\s+/g, ' ')
      .replace(/\s+([,.!?])/g, '$1')
      .trim();
  const api = { catalogue: AC, CALLS, AMBIENT, AMBIENT_GROUP, VARS, SAMPLE, conditionsOf, fill };
  root.Announcer = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Announcer: typeof AnnouncerLib;
