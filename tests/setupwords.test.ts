// A race setup in words (renderer/setupwords.js; SlotForge Stage: the drag session kinds): the kind, the pills, the sentence "In plain words", the two
// lines of a card (Runs, Wins), the kind picker and the notes and dots of the form's rail.
let fails = 0;
const ok = (name: string, cond: boolean) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name);
  if (!cond) fails++;
};
const W = require('../renderer/setupwords.js');
const strip = { name: 'Clubhouse Strip', lanes: 2, timedFt: '660' };
const d = (s: Record<string, unknown>, ctx: Record<string, unknown> = { track: strip }) => W.describe(s, ctx);

ok(
  'the nine kinds of the form are the nine kinds of the words, in the order of the form',
  W.KINDS.map((k: string[]) => k[0]).join() ===
    require('../main/schema.js')
      .racesetups.fields.find((f: { key: string }) => f.key === 'sessionType')
      .options.map((o: string[]) => o[0])
      .join() && W.KINDS.length === 9
);
ok(
  'a setup with no kind, an odd kind or nothing at all is Test & Tune',
  [{}, { sessionType: 'race' }, null, undefined].every(s => W.kindOf(s) === 'Test & Tune')
);
{
  const r = d({ sessionType: 'ladder', qualifySessions: 3, fieldSize: '8' }, { track: strip, profile: 'Pro tree', classes: ['Pro Stock'] });
  ok(
    'an eliminations ladder: its limit, the strip, the profile in the pills',
    r.pills.map((p: { text: string }) => p.text).join('|') === 'Eliminations ladder|Q×3 · Ladder 8|Clubhouse Strip, 1/8 mile|Pro tree' &&
      r.pills[0].tone === 'red'
  );
  ok(
    '...the card: Runs and Wins in words',
    r.ends === '3 qualifying sessions, then a heads-up ladder of a field of 8.' &&
      r.wins === 'The last racer standing: the winner of every pair goes on.'
  );
  ok(
    '...the sentence names the kind, the strip, the profile and the classes (bold where it matters)',
    W.plain(r.say).startsWith(
      'An Eliminations ladder on Clubhouse Strip with the rule profile Pro tree for Pro Stock. 3 qualifying sessions'
    ) &&
      r.say
        .filter((p: { b: boolean }) => p.b)
        .map((p: { t: string }) => p.t)
        .join('|') === 'Eliminations ladder|Clubhouse Strip|Pro tree'
  );
  ok(
    '...ready with a strip',
    r.ready.ok === true &&
      r.ready.text === 'Ready to race' &&
      r.cardPills.map((p: { text: string }) => p.text).join('|') === 'Q×3 · Ladder 8|Clubhouse Strip, 1/8 mile|Pro Stock'
  );
}
ok(
  'no strip: "Choose a strip", no strip pill, the standard rules',
  (r => !r.ready.ok && r.ready.text === 'Choose a strip' && r.pills.length === 3 && r.pills[2].text === 'Standard rules')(
    d({ sessionType: 'testTune' }, {})
  )
);
ok(
  'a match race: best of (made odd) and the wins needed',
  (r => r.limit === 'Best of 5' && r.wins === 'The first to 3 wins.')(d({ sessionType: 'match', bestOf: '4' }))
);
ok(
  'a bracket with the car dial-ins and no qualifying',
  d({ sessionType: 'bracket', qualifySessions: 0, dialsBy: 'car' }).ends ===
    'A bracket ladder of everyone who entered; each car runs its default dial-in.'
);
ok('a proxy: passes per car', d({ sessionType: 'proxy', proxyRuns: 3 }).limit === '3 passes a car');
ok(
  'a club event program lists its steps, the eliminations last',
  (r => r.limit === 'T&T · Q×2 · Bracket' && r.ends === 'Test & Tune, then 2 qualifying sessions, then a bracket ladder.')(
    d({ sessionType: 'program', programSteps: ['bracket', 'testTune', 'qualifying'] })
  )
);
ok(
  'the words are given text and never change what they get',
  (() => {
    const s = { sessionType: 'qualifying', qualifySessions: '2' },
      before = JSON.stringify(s);
    return d(s).limit === '2 qualifying sessions' && JSON.stringify(s) === before;
  })()
);
ok(
  'the picker: nine kind cards, each with a picture; parts and pick store the kind only',
  W.PICKER.kinds.length === 9 &&
    W.PICKER.kinds.every((k: string[]) => W.PICKER.icons[k[0]]) &&
    W.parts({ sessionType: 'koth' }).kind === 'koth' &&
    JSON.stringify(W.pick({ sessionType: 'koth', track: 't' }, { kind: 'match' })) === '{"sessionType":"match"}' &&
    W.pick({}, { kind: 'race' }).sessionType === 'testTune'
);
{
  const r = W.rail(
    { sessionType: 'ladder', name: 'Club', qualifySessions: 3 },
    { track: strip, profile: 'Pro tree', defaults: { qualifySessions: 2 } }
  );
  ok(
    'the rail: a note and a dot for The session, Event, Rules and classes, Screen and sound',
    Object.keys(r).join() === 'race,event,rules,screens' &&
      r.race.state === 'ok' &&
      r.race.rail === 'Eliminations ladder' &&
      r.event.state === 'ok' &&
      r.rules.rail === 'Pro tree' &&
      r.screens.state === 'plain'
  );
  ok(
    '...a setup without a name or strip is amber in The session; nothing at all works too',
    W.rail({ sessionType: 'match' }, {}).race.state === 'todo' && Object.keys(W.rail(null, null)).length === 4
  );
}
if (fails) {
  console.log(fails + ' FAILED');
  process.exit(1);
}
console.log('setupwords: all passed');
