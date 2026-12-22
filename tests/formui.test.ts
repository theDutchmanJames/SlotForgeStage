// The controls of the Race Setup form (1.70.0, renderer/formui.js): a switch, a row of buttons, cards, a row of boxes for the points and the picker (Kind, Format).
// They are only a face for the settings that were there before, so the main thing to prove is that nothing that is stored changed: every setting of the race setup has the type, group, default and values
// that it had in 1.69.0 (the list below is that version, kept here), and an old setup opens with the same answers.
require('../renderer/listnum.js'); // (the list of the points is read by it, as in the app)
const F = require('../renderer/formui.js'), W = require('../renderer/setupwords.js'), schema = require('../schema.js');
/** a field of a kind of record in schema.js, with the parts of a form control (formui.js) that these tests read */
interface FormSchemaField extends SF.SchemaPickFieldDef {
  ask?: string;
  /** the form control: 'switch', 'seg', 'cards', 'boxes', 'kind', ... */
  ui?: string;
  /** the values a row of buttons or cards offers (all options when missing) */
  offer?: string[];
  /** a switch's On value */
  on?: string;
  /** a card's picture, by value */
  icons?: Record<string, string>;
  suffix?: string;
  full?: boolean;
}
/** a FormSchemaField that is a choice (it has its options: a switch, a row of buttons, cards) */
interface FormChoiceField extends FormSchemaField {
  options: string[][];
}
/** a FormSchemaField that is asked only at times (it has a showIf) */
interface FormShownField extends FormSchemaField {
  showIf: Record<string, unknown[]>[];
}
/** a FormChoiceField that offers only some of its options */
interface FormOfferField extends FormChoiceField {
  offer: string[];
}
let fails = 0; const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const fields = require('./fixtures/lap-setup-fields.json').racesetups.fields, fld = (k: string) => fields.find((f: FormSchemaField) => f.key === k);
const one = (k: string) => ({ ...fld(k), id: k });
const icon = (n: string) => '<svg data-icon="' + n + '"></svg>';
const html = (k: string, v?: string, extra?: Record<string, unknown>) => F.field(one(k), v, { label: fld(k).ask || fld(k).label, hint: fld(k).hint, icon, picker: W.PICKER, parts: W.parts({ sessionType: v }), ...(extra || {}) });

// ---- nothing that is stored changed ----
ok('the Race Setup schema has uniquely named settings, with the penalty system and no retired race system (SlotForge Stage)', new Set(fields.map((f: FormSchemaField) => f.key)).size === fields.length && !!fld('penaltySystem') && ['fuelRules', 'damageSystem', 'safetyCar', 'tyreWear', 'weather', 'pushSave', 'bop', 'bopSystem', 'tokenSystem', 'resourceSystem', 'serviceStop', 'enduranceBy'].every(k => !fld(k)));
ok('...Start and flags owns red-flag, first-lap and Track Call behaviour, the rules the pit hold that serves a penalty, with safe defaults (2.4.0)', fld('redFlagSeconds').group === 'start' && fld('firstLap').group === 'start' && fld('pitHold').group === 'rules' && fld('trackCallAction').group === 'call' && fld('redFlagSeconds').default === 0 && fld('restartAfterRed').options.map((o: string[]) => o[0]).join() === 'resume,countdown' && fld('firstLap').options.map((o: string[]) => o[0]).join() === 'skip,count' && fld('pitHold').default === 2 && fld('trackCallAction').options.map((o: string[]) => o[0]).join() === 'yellowred,yellow,red,power,none');
ok('...each stored choice has a valid default and every conditional field refers to a setting in this same setup', fields.filter((f: FormSchemaField) => f.options).every((f: FormChoiceField) => f.default === undefined || f.options.some((o: string[]) => o[0] === f.default)) && fields.filter((f: FormSchemaField) => f.showIf).every((f: FormShownField) => f.showIf.every((rule: Record<string, unknown[]>) => Object.keys(rule).every(k => !!fld(k)))));
ok('the settings that are shown only at times still have their showIf (no showIf names a retired kind of session)', fields.filter((f: FormSchemaField) => f.showIf).length > 40 && fields.filter((f: FormSchemaField) => f.showIf).every((f: FormShownField) => !/endurance|tokens/.test(JSON.stringify(f.showIf))));

// ---- which settings have which control ----
const ui = fields.filter((f: FormSchemaField) => f.ui);
ok('every control is one the form knows, and a setting has only the controls that fit: switches have exactly two choices and say which is On; buttons and cards offer values that exist; boxes are for a list of numbers; the picker is for the session type',
  ui.every((f: FormSchemaField) => F.has(f.ui)) && ui.filter((f: FormSchemaField) => f.ui === 'switch').every((f: FormChoiceField) => f.options.length === 2 && f.options.some((o: string[]) => o[0] === f.on))
  && ui.filter((f: FormSchemaField) => f.offer).every((f: FormOfferField) => f.offer.every((k: string) => f.options.some((o: string[]) => o[0] === k))) && ui.filter((f: FormSchemaField) => f.ui === 'boxes').every((f: FormSchemaField) => f.type === 'numberlist') && ui.filter((f: FormSchemaField) => f.ui === 'kind').map((f: FormSchemaField) => f.key).join() === 'sessionType');
ok('the switches cover the simple yes/no choices, including the two Track Call power behaviours and the track power at the start', ui.filter((f: FormSchemaField) => f.ui === 'switch').map((f: FormSchemaField) => f.key).join() === 'shootBreakAuto,heatEven,breakAuto,dropWorst,trackCallYellowPower,trackCallRedPower,startPower');
ok('...a short choice is a row of buttons and a choice that needs a line is cards, and the points are boxes', ui.filter((f: FormSchemaField) => f.ui === 'seg').map((f: FormSchemaField) => f.key).join() === 'shootLanes,soloSwitch,participants,teamDriver,heatSeeding,raceBy,heatBy,compareBy,endRule,countBy,finals'
  && ui.filter((f: FormSchemaField) => f.ui === 'cards').map((f: FormSchemaField) => f.key).join() === 'heatCars,heatPlan,resultBy,resultByTime' && ui.filter((f: FormSchemaField) => f.ui === 'boxes').map((f: FormSchemaField) => f.key).join() === 'shootRounds,points');
ok('every card has a line under its name, and the buttons are short (no option of a row of buttons is longer than 40 characters)', ui.filter((f: FormSchemaField) => f.ui === 'cards').every((f: FormChoiceField) => (f.offer || f.options.map((o: string[]) => o[0])).every((k: string) => f.options.find((o: string[]) => o[0] === k)![2])) && ui.filter((f: FormSchemaField) => f.ui === 'seg').every((f: FormChoiceField) => (f.offer || f.options.map((o: string[]) => o[0])).every((k: string) => f.options.find((o: string[]) => o[0] === k)![1].length <= 40)));
ok('every other kind of item has no such control: only the Race Setup form (1.70.0) and the form of the penalty system (1.73.0) use them', Object.keys(schema).filter(e => !['racesetups', 'penaltysystems'].includes(e)).every(e => schema[e].fields.every((f: FormSchemaField) => !f.ui)));
{ // the Penalty system
  const pu = schema.penaltysystems.fields.filter((f: FormSchemaField) => f.ui);
  const rule = schema.penaltysystems.fields.find((f: FormSchemaField) => f.key === 'ruleMode');
  ok('the penalty system has consequence cards and its two disqualification switches', pu.map((f: FormSchemaField) => f.ui + ':' + f.key).join() === 'cards:ruleMode,switch:dqOn,switch:dqUnserved');
  ok('...every control is known and the consequence cards have explanatory lines and icons', pu.every((f: FormSchemaField) => F.has(f.ui)) && rule.options.every((o: string[]) => o[2] && rule.icons[o[0]]));
}

// ---- a row of buttons ----
{ const h = html('raceBy', 'time');
  ok('a row of buttons has a button for each choice, the chosen one is on and says so (pressed buttons in a group with the question as its name)', (h.match(/<button /g) || []).length === 3 && /class="fu-b on" aria-pressed="true" data-pick="raceBy" data-val="time"/.test(h) && /class="fu-b" aria-pressed="false" data-pick="raceBy" data-val="laps"/.test(h) && h.includes('role="group"') && h.includes('aria-labelledby="ql-raceBy"') && h.includes('id="ql-raceBy">The race is over after<'));
  ok('...the setting itself stays in the form as a hidden select with every value (also the ones that are not offered), so the form reads and saves it as before', h.includes('<select id="f-raceBy" hidden') && (h.match(/<option /g) || []).length === 3 && /<option value="time" selected>/.test(h) && h.includes('data-key="raceBy"'));
  ok('a setting that has no value yet shows its first choice, as the select of the form always did', /class="fu-b on"[^>]*data-val="laps"/.test(html('raceBy', undefined)));
  ok('words are escaped: a label with a tag in it cannot add markup', !F.field({ ...one('raceBy'), options: [['laps', '<img src=x>'], ['time', 'Time']] }, 'laps', { label: '<b>x</b>', hint: '"quote" & <i>' }).match(/<img|<b>x|<i>/) );
}
// ---- cards ----
{ const h = html('resultBy', 'points');
  ok('cards show the name and the line of each choice, in the order the setting offers them (points first), and the chosen one is on with a tick', h.indexOf('data-val="points"') < h.indexOf('data-val="laps"') && h.indexOf('data-val="laps"') < h.indexOf('data-val="time"') && h.includes('<b>Most points</b>') && h.includes('Points for the position in every heat.') && /class="fu-card on"[^>]*data-val="points"/.test(h) && h.includes('data-icon="check"') && h.includes('fu-cardfield full'));
  ok('...and a card has the same hidden select, with the values of before', /<select id="f-resultBy" hidden/.test(h) && (h.match(/<option /g) || []).length === 3 && /<option value="points" selected>/.test(h));
  ok('the winner of heats of a time has its own cards: points, then most laps then total time, then most laps', ((t) => t.indexOf('data-val="points"') < t.indexOf('data-val="lapstime"') && t.indexOf('data-val="lapstime"') < t.indexOf('data-val="laps"'))(html('resultByTime', 'lapstime')) && /class="fu-card on"[^>]*data-val="lapstime"/.test(html('resultByTime', 'lapstime')));
  ok('the four ways to plan heats are four cards with a line each', ((t) => (t.match(/<button /g) || []).length === 4 && t.includes('You set how many heats each driver races.') && t.includes('Round robin: every pair of drivers races together.'))(html('heatPlan', 'perdriver')));
}
// ---- a switch ----
{ const off = html('dropWorst', 'no'), on = html('dropWorst', 'yes');
  ok('a switch is one button that says whether it is on (aria-checked), which value On stores and which Off stores; its text is the question, with the hint under it', /role="switch" class="fu-sw" aria-checked="false"/.test(off) && /class="fu-sw on" aria-checked="true"/.test(on) && /data-pick="dropWorst" data-on="yes" data-off="no"/.test(off) && off.includes('Drop the worst heat of every driver') && off.includes('aria-describedby="hn-dropWorst"') && off.includes('id="hn-dropWorst"'));
  ok('...the hidden select keeps both values, and the one that is stored is chosen', /<option value="yes" selected>/.test(on) && /<option value="no" selected>/.test(off) && (off.match(/<option /g) || []).length === 2);
  ok('...a switch that stores on and off works too: the track power at the start', /data-on="on" data-off="off"/.test(html('startPower', 'off')) && !/class="fu-sw on"/.test(html('startPower', 'off')) && /class="fu-sw on"/.test(html('startPower', 'on')));
  ok('...the text of a switch can differ from the name of the setting (the track power switch asks it as a sentence)', html('startPower', 'on').includes('The track has power while the start lights count down') && fld('startPower').label.startsWith('Track power when a race starts'));
}
// ---- boxes ----
{ const h = html('points', '10, 8, 6');
  ok('the points are one box for each place, 1st first, with the numbers in them; the list is also kept as text in a hidden field, as it always was', (h.match(/<input type="number"/g) || []).length === 3 && h.includes('<small>1st</small>') && h.includes('<small>3rd</small>') && /data-pb="0" value="10"/.test(h) && /data-pb="2" value="6"/.test(h) && /<input id="f-points" type="text" hidden[^>]*value="10, 8, 6">/.test(h));
  ok('the places are named 1st, 2nd, 3rd, 4th, 11th, 12th, 21st', [1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(F.nth).join() === '1st,2nd,3rd,4th,11th,12th,13th,21st,22nd,23rd');
  ok('a list is read whatever separates it, also from the stored text (a decimal comma too), and written back as "10, 8, 6"', F.listOf('10,8,6').join() === '10,8,6' && F.listOf('10, 8, 6').length === 3 && F.listOf('10 8 6').length === 3 && F.listOf('1,5, 1').join('|') === '1.5|1' && F.joinList(['10', '8', '6']) === '10, 8, 6' && F.listOf('').length === 0);
  ok('a place can be added (it goes on counting down from the last, never below 0) and taken away (the last one, never the only one)', F.addPlace(['10', '8', '1']).join() === '10,8,1,0' && F.addPlace(['10', '8']).join() === '10,8,7' && F.addPlace(['0']).join() === '0,0' && F.addPlace(['0.5']).join() === '0.5,0' && F.addPlace(['2,5']).join() === '2,5,1.5' && F.addPlace([]).join() === '0' && F.dropPlace(['10', '8']).join() === '10' && F.dropPlace(['10']).join() === '10');
  ok('...at most 12 places can be added (the buttons say so), and a list that has more is shown whole', /id="pb-add-points"[^>]*disabled/.test(html('points', '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12')) && !/id="pb-add-points"[^>]*disabled/.test(h) && (html('points', '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14').match(/<input type="number"/g) || []).length === 14 && /id="pb-drop-points"[^>]*disabled/.test(html('points', '5')) && !/id="pb-drop-points"[^>]*disabled/.test(h));
  ok('the boxes of the list can be drawn again after a place is added', F.boxRows('points', ['3', '2']).includes('data-pbf="points" data-pb="1" value="2"'));
}
// ---- the picker ----
{ const race = html('sessionType', 'race'), heats = html('sessionType', 'heats');
  // (2.4.0, Setup Sheet) cards for the kind (three to a row); the Format cards are gone (SlotForge Stage: no Endurance, no Time tokens, no swaps)
  // (SlotForge Stage) the picker draws the kinds of SetupWords.PICKER: the nine drag kinds, whatever the field's own options are
  ok('the picker has a card for every drag kind, with the words of the design, and no Format cards', (race.match(/data-kind="/g) || []).length === 9 && race.includes('fu-cards fu-c3') && !race.includes('data-format="') && ['Test &amp; Tune', 'Qualifying', 'Eliminations', 'Match race'].every(w => race.includes('<b>' + w + '</b>')) && race.includes('Kind of session'));
  { const t = html('sessionType', 'koth');
    ok('...the card that is chosen is on', /class="fu-card on"[^>]*data-kind="koth"/.test(t) && (t.match(/fu-card on/g) || []).length === 1 && /class="fu-card on"[^>]*data-kind="testTune"/.test(heats)); } // (a kind that is not a drag kind shows Test & Tune)
  ok('...and the picker is a face for the session type, which stays in the form as a hidden select with the six values (2.5.2: and Solo)', /<select id="f-sessionType" hidden/.test(race) && (race.match(/<option /g) || []).length === 6 && /<option value="race" selected>/.test(race));
}
// ---- after a change the buttons show what the form holds ----
{ const mkb = (extra: Record<string, string>) => { const cls = new Set(), attr = {}; return { dataset: extra, classList: { toggle: (c: string, on: boolean) => (on ? cls.add(c) : cls.delete(c)), has: (c: string) => cls.has(c) }, setAttribute: (k: string, v: string) => { (attr as Record<string, string>)[k] = v; }, attr, cls }; };
  const raceBtns = [mkb({ val: 'laps' }), mkb({ val: 'time' }), mkb({ val: 'distance' })], sw = [mkb({ on: 'yes' })];
  const root = { querySelectorAll: (sel: string) => (sel === '[data-pick="raceBy"]' ? raceBtns : sel === '[data-pick="dropWorst"]' ? sw : []) };
  F.sync(root, one('raceBy'), 'time');
  ok('a row of buttons shows the chosen one as on, and the others as off', raceBtns.map(b => b.cls.has('on')).join() === 'false,true,false' && raceBtns.map(b => (b.attr as Record<string, string>)['aria-pressed']).join() === 'false,true,false');
  F.sync(root, one('dropWorst'), 'yes'); const a = sw[0].cls.has('on'); F.sync(root, one('dropWorst'), 'no');
  ok('a switch is on when the form holds its On value', a === true && sw[0].cls.has('on') === false && (sw[0].attr as Record<string, string>)['aria-checked'] === 'false');
  // (2.4.0: the card follows the answers: heats is the Heats card, one race the Race card)
  const kb = ['practice', 'race', 'heats', 'solo'].map(kind => mkb({ kind }));
  const kroot = { querySelectorAll: (sel: string) => (sel === '[data-kind]' ? kb : []) };
  F.syncKind(kroot, () => null, { kind: 'race', format: 'heats' });
  ok('the picker shows the card: a race in heats is the Heats card', kb.map(b => b.cls.has('on')).join() === 'false,false,true,false');
  F.syncKind(kroot, () => null, { kind: 'race', format: 'one' });
  ok('...one race is the Race card', kb.map(b => b.cls.has('on')).join() === 'false,true,false,false');
  F.syncKind(kroot, () => null, { kind: 'practice', format: '' });
  ok('...also for a practice', kb.map(b => b.cls.has('on')).join() === 'true,false,false,false');
  ok('...and a form that has nothing to draw on (no element, or one without a list of buttons) is no problem', (() => { try { F.sync(null, one('raceBy'), 'time'); F.sync({}, one('raceBy'), 'time'); F.syncKind({}, () => null, { kind: 'race' }); return true; } catch (x) { return false; } })());
}
if (fails) { console.log(fails + ' FORM CONTROL TESTS FAILED'); process.exit(1); } else console.log('ALL FORM CONTROL TESTS PASSED');
