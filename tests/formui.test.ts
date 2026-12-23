// The controls of the Race Setup form (1.70.0, renderer/formui.js): a switch and the picker of the kinds. They are only a face for a setting that is
// kept in the form as a hidden select, so what is stored does not depend on them.
const F = require('../renderer/formui.js'),
  W = require('../renderer/setupwords.js'),
  schema = require('../main/schema.js');
/** a field of a kind of record in schema.js, with the parts of a form control (formui.js) that these tests read */
interface FormSchemaField extends SF.SchemaPickFieldDef {
  ask?: string;
  /** the form control: 'switch' or 'kind' */
  ui?: string;
  /** a switch's On value */
  on?: string;
}
let fails = 0;
const ok = (name: string, cond: boolean) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name);
  if (!cond) fails++;
};
const fields: FormSchemaField[] = schema.racesetups.fields,
  fld = (k: string) => fields.find(f => f.key === k)!;
const one = (k: string) => ({ ...fld(k), id: k });
const icon = (n: string) => '<svg data-icon="' + n + '"></svg>';
const html = (k: string, v?: string, extra?: Record<string, unknown>): string =>
  F.field(one(k), v, {
    label: fld(k).ask || fld(k).label,
    hint: fld(k).hint,
    icon,
    picker: W.PICKER,
    parts: W.parts({ sessionType: v }),
    ...(extra || {})
  });

// ---- the settings ----
ok(
  'the Race Setup schema has uniquely named settings and none of a lap race',
  new Set(fields.map(f => f.key)).size === fields.length &&
    ['penaltySystem', 'heats', 'laps', 'duration', 'points', 'multiClass', 'trackCallAction', 'startPower', 'fuelRules'].every(k => !fld(k))
);
ok(
  '...each choice has a default that exists, and every showIf names a setting and a value of this same setup',
  fields.filter(f => f.type === 'select' && f.default !== undefined).every(f => f.options!.some(o => o[0] === f.default)) &&
    fields
      .filter(f => f.showIf)
      .every(f =>
        f.showIf!.every(c =>
          Object.entries(c).every(([k, vs]) => !!fld(k) && vs.every(v => (fld(k).options || []).some(o => o[0] === v)))
        )
      )
);
const all = Object.values<{ fields?: FormSchemaField[] }>(schema).flatMap(s => s.fields || []),
  ui = all.filter(f => f.ui);
ok(
  'every control a schema asks for is one the form knows; a switch has exactly two choices and says which is On',
  ui.length > 0 &&
    ui.every(f => F.has(f.ui)) &&
    ui.filter(f => f.ui === 'switch').every(f => f.options!.length === 2 && f.options!.some(o => o[0] === f.on))
);
ok('...the picker is for the kind of a race setup only', ui.filter(f => f.ui === 'kind').map(f => f.key).join() === 'sessionType');

// ---- a switch ----
{
  const off = html('askConditions', 'no'),
    on = html('askConditions', 'yes');
  ok(
    'a switch is one button that says whether it is on (aria-checked), which value On stores and which Off stores; its text is the question',
    /role="switch" class="fu-sw" aria-checked="false"/.test(off) &&
      /class="fu-sw on" aria-checked="true"/.test(on) &&
      /data-pick="askConditions" data-on="yes" data-off="no"/.test(on) &&
      on.includes('<b id="ql-askConditions">')
  );
  ok(
    '...the hidden select keeps both values, and the one that is stored is chosen',
    /<select id="f-askConditions" hidden/.test(on) &&
      /<option value="yes" selected>/.test(on) &&
      /<option value="no" selected>/.test(off) &&
      (off.match(/<option /g) || []).length === 2
  );
  ok('a setting that has no value yet shows its first choice', /class="fu-sw on"/.test(html('askConditions', undefined)));
  ok(
    'words are escaped: a label with a tag in it cannot add markup',
    !html('askConditions', 'yes', { label: '<b>x</b>', hint: '"quote" & <i>' }).match(/<b>x|<i>/)
  );
}
// ---- the picker ----
{
  const t = html('sessionType', 'koth'),
    old = html('sessionType', 'heats');
  ok(
    'the picker has a card for every kind, with the words of the design',
    (t.match(/data-kind="/g) || []).length === 9 &&
      t.includes('fu-cards fu-c3') &&
      ['Test &amp; Tune', 'Qualifying', 'Eliminations', 'Match race'].every(w => t.includes('<b>' + w + '</b>'))
  );
  ok(
    '...the card that is chosen is on, and only that one; a kind that is not a drag kind shows Test & Tune',
    /class="fu-card on"[^>]*data-kind="koth"/.test(t) &&
      (t.match(/fu-card on/g) || []).length === 1 &&
      /class="fu-card on"[^>]*data-kind="testTune"/.test(old)
  );
  ok(
    '...the setting stays in the form as a hidden select with the nine kinds',
    /<select id="f-sessionType" hidden/.test(t) && (t.match(/<option /g) || []).length === 9 && /<option value="koth" selected>/.test(t)
  );
}
// ---- after a change the buttons show what the form holds ----
{
  const mkb = (extra: Record<string, string>) => {
    const cls = new Set<string>(),
      attr: Record<string, string> = {};
    return {
      dataset: extra,
      classList: { toggle: (c: string, on: boolean) => (on ? cls.add(c) : cls.delete(c)) },
      setAttribute: (k: string, v: string) => {
        attr[k] = v;
      },
      attr,
      cls
    };
  };
  const sw = [mkb({ on: 'yes' })],
    kinds = ['testTune', 'ladder', 'match'].map(kind => mkb({ kind }));
  const root = {
    querySelectorAll: (sel: string) => (sel === '[data-pick="askConditions"]' ? sw : sel === '[data-kind]' ? kinds : [])
  };
  F.sync(root, one('askConditions'), 'yes');
  const a = sw[0].cls.has('on');
  F.sync(root, one('askConditions'), 'no');
  ok('a switch is on when the form holds its On value', a && !sw[0].cls.has('on') && sw[0].attr['aria-checked'] === 'false');
  F.syncKind(root, () => null, { kind: 'ladder' });
  ok('the picker shows the card of the kind', kinds.map(b => b.cls.has('on')).join() === 'false,true,false');
  ok(
    '...and a form that has nothing to draw on is no problem',
    (() => {
      try {
        F.sync(null, one('askConditions'), 'yes');
        F.sync({}, one('askConditions'), 'yes');
        F.syncKind({}, () => null, { kind: 'match' });
        return true;
      } catch {
        return false;
      }
    })()
  );
}
if (fails) {
  console.log(fails + ' FORM CONTROL TESTS FAILED');
  process.exit(1);
} else console.log('ALL FORM CONTROL TESTS PASSED');
export type {};
