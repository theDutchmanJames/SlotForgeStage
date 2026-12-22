'use strict';
// TypeScript, phase 1 (docs/typescript-plan.md): the types of the records (a slotcar, a driver, a race setup, ...), made from schema.js, so they never drift
// from it. node tools/types-from-schema.cts writes types/shared/records.d.ts; tests/typescript.test.js checks the file is what this makes.
// The types say what can be stored: a field may be missing (old data), a number may be the text of one (a form keeps what was typed), and a record may
// hold more than its fields (statistics, looks): those are `unknown` until a later phase names them.
require('./ts-sources.cts'); // (schema.js is schema.ts now: the hook finds it)
const fs = require('node:fs'),
  path = require('node:path');
const root = path.join(__dirname, '..'),
  file = path.join(root, 'types', 'shared', 'records.d.ts');

// the name of each kind of record in TypeScript (sessions and laps are written by hand in results.d.ts)
const NAMES = {
  tracks: 'Track',
  slotcars: 'Slotcar',
  drivers: 'Driver',
  teams: 'Team',
  racesetups: 'RaceSetup',
  penaltysystems: 'PenaltySystem',
  layouts: 'Layout',
  raceclasses: 'RaceClass',
  multiclasssystems: 'MultiClassSystem',
  audiosets: 'AudioSet',
  customwidgets: 'CustomWidget',
  imagesets: 'ImageSet',
  rotationsetups: 'RotationSetup',
  championships: 'Championship',
  chartdesigns: 'ChartDesign',
  rowdesigns: 'RowDesign',
  carmakers: 'CarMaker',
  dragprofiles: 'RuleProfileRecord',
  tyresystems: 'TyreSystem',
  trackweather: 'TrackWeather',
  dragseries: 'DragSeries',
  laddertemplates: 'LadderTemplate',
  dragevents: 'DragEventRecord'
};
const BY_HAND = ['sessions', 'laps'];
// values a select field also accepts beyond its options (older data, or what the code takes as well): racesetups.heatEven 'yes' or true
const ALSO = {
  'racesetups.sessionType': ['"practice"', '"race"', '"heats"', '"shootout"', '"solo"', '"timed"']
};
// (SlotForge Stage, WP1) the lap-race fields of a race setup and a track that the drag schema no longer has: the lap engine (engine.ts, heats,
// distance, timing ...) still reads them until it is removed (WP5), so they keep their old types here. Remove an entry with the code that reads it.
const LEGACY: Record<string, Record<string, string>> = {
  racesetups: {
    shootRounds: 'string',
    shootLanes: '"keep" | "rotate"',
    shootBreak: 'Num',
    shootBreakAuto: '"no" | "yes"',
    soloSwitch: '"button" | "auto"',
    rotation: 'string',
    participants: '"drivers" | "teams"',
    heatCars: '"driver" | "lanes"',
    teamDriver: '"order" | "random" | "chosen"',
    heatPlan: '"manual" | "perdriver" | "roundrobin" | "rotation"',
    heats: 'Num',
    heatsEach: 'Num',
    heatEven: '"no" | "yes" | true | false',
    heatSeeding: '"random" | "mixed" | "speed"',
    breakSeconds: 'Num',
    breakAuto: '"no" | "yes" | true | false',
    raceBy: '"laps" | "time" | "distance"',
    heatBy: '"laps" | "time" | "distance"',
    laps: 'Num',
    distance: 'Num',
    distanceMode: '"same" | "laps" | "manual"',
    laneDistances: 'string',
    distanceRound: '"up" | "nearest"',
    distanceMax: 'Num',
    duration: 'Num',
    compareBy: '"laps" | "distance"',
    endRule: '"all" | "leader"',
    resultBy: '"laps" | "points" | "time"',
    resultByTime: '"lapstime" | "laps" | "points"',
    unfinished: '"below" | "estimate"',
    points: 'string',
    fastestBonus: 'Num',
    countBy: '"total" | "average" | "best"',
    bestHeats: 'Num',
    dropWorst: '"no" | "yes" | true | false',
    tieBreak: '"default" | "bestlap" | "wins" | "time"',
    finals: '"none" | "a" | "ab"',
    finalMode: '"places" | "added"',
    finalLaps: 'Num',
    finalDuration: 'Num',
    finalDistance: 'Num',
    lightsMin: 'Num',
    lightsMax: 'Num',
    redFlagSeconds: 'Num',
    restartAfterRed: '"resume" | "countdown"',
    firstLap: '"skip" | "count"',
    pitHold: 'Num',
    trackCallAction: '"yellowred" | "yellow" | "red" | "power" | "none"',
    trackCallYellowPower: '"on" | "off"',
    trackCallRedPower: '"on" | "off"',
    trackcallWindow: 'Num',
    penaltySystem: 'string',
    multiClass: 'string',
    rulePlugin: 'string',
    startPower: '"on" | "off"',
    trackCallSummary: 'unknown'
  },
  tracks: {
    length: 'Num',
    laneModifier: '"none" | "bends" | "measured"',
    outsideLane: '"last" | "first"',
    laneSpacing: 'Num',
    netTurns: 'Num',
    laneLengths: 'string',
    sectors: 'Num',
    sectorNames: 'string',
    targetLap: 'Num',
    minLap: 'Num',
    maxLap: 'Num',
    deslotTime: 'Num'
  }
};
const quote = (v: unknown) => JSON.stringify(String(v));
// the type of a field as it is stored
function typeOf(f: SF.SchemaFieldDef, where = '') {
  switch (f.type || 'text') {
    case 'text':
    case 'longtext':
    case 'color':
    case 'country':
    case 'image':
    case 'date':
    case 'datetime':
    case 'ref':
    case 'numberlist': // (the text of the numbers: "10.1, 11.4")
      return 'string';
    case 'choice': // (one of the options, or one of your own)
      return 'string';
    case 'number':
    case 'tracklength':
      return 'Num';
    case 'select': {
      const values = [...new Set((f.options || []).map((o: unknown) => (Array.isArray(o) ? o[0] : o)))];
      return values.length
        ? [
            ...values.map(v => (typeof v === 'number' || typeof v === 'boolean' ? String(v) : quote(v))),
            ...((ALSO as Record<string, string[]>)[where] || [])
          ].join(' | ')
        : 'string';
    }
    case 'members':
    case 'checklist': // (the values of the options that are ticked)
      return 'string[]';
    case 'gallery':
      return 'unknown[]';
    default:
      return 'unknown'; // (the editors of their own: penalty rules, tables, ...)
  }
}
const comment = (s: string | null | undefined) =>
  String(s || '')
    .replace(/\*\//g, '* /')
    .replace(/\s+/g, ' ')
    .trim();

function render(schema: Record<string, SF.SchemaKindDef>) {
  const out = [];
  out.push(
    '// Made by tools/types-from-schema.cts from schema.js: do not change it by hand (run node tools/types-from-schema.cts after a change of schema.js).'
  );
  out.push(
    '// The records of the database, as they are stored (docs/typescript-plan.md, phase 1). Global types: SF.Slotcar, SF.Driver, ...'
  );
  out.push('declare namespace SF {');
  out.push('  /** a number, or the text of one as a form kept it; empty when it is not set */');
  out.push('  type Num = number | string;');
  out.push('  /** what every record has */');
  out.push('  interface RecordBase {');
  out.push('    id: string;');
  out.push('    /** fields that schema.js does not list (statistics, looks, data of a later version): read them with a check */');
  out.push('    [extra: string]: unknown;');
  out.push('  }');
  const missing = Object.keys(schema).filter(k => !(NAMES as Record<string, string>)[k] && !BY_HAND.includes(k));
  if (missing.length)
    throw new Error('schema.js has kinds of record without a type name in tools/types-from-schema.cts: ' + missing.join(', '));
  for (const [key, name] of Object.entries(NAMES)) {
    const def = schema[key];
    if (!def) throw new Error(`schema.js has no ${key} (named ${name} here)`);
    out.push('');
    out.push(`  /** ${comment(def.label || key)} (${key}) */`);
    out.push(`  interface ${name} extends RecordBase {`);
    const seen = new Set(['id']);
    const fields = (def.fields || []).filter((f: SF.SchemaFieldDef) => f && f.key && !seen.has(f.key) && seen.add(f.key));
    if (!fields.some((f: SF.SchemaFieldDef) => f.key === 'name') && (def.title || []).includes('name'))
      fields.unshift({ key: 'name', type: 'text', label: 'Name' });
    for (const f of fields) {
      const label = comment(f.label);
      if (label) out.push(`    /** ${label} */`);
      out.push(`    ${/^[A-Za-z_$][\w$]*$/.test(f.key) ? f.key : quote(f.key)}?: ${typeOf(f, key + '.' + f.key)};`);
    }
    for (const [k, t] of Object.entries(LEGACY[key] || {}))
      if (!seen.has(k)) {
        out.push(`    /** (lap race, until WP5) */`);
        out.push(`    ${k}?: ${t};`);
      }
    out.push('  }');
  }
  const unused = Object.keys(ALSO).filter(
    k => !schema[k.split('.')[0]]?.fields?.some((f: SF.SchemaFieldDef) => f.key === k.split('.')[1] && f.type === 'select')
  );
  if (unused.length) throw new Error('ALSO names a select field schema.js does not have: ' + unused.join(', '));
  out.push('');
  out.push("  /** the kinds of record by the name the database uses (api.list('slotcars') gives SF.Records['slotcars'][]) */");
  out.push('  interface Records {');
  for (const [key, name] of Object.entries(NAMES)) out.push(`    ${key}: ${name};`);
  out.push('    sessions: Session;');
  out.push('    laps: Lap;');
  out.push('  }');
  out.push('  type Entity = keyof Records;');
  out.push('}');
  return out.join('\n') + '\n';
}

module.exports = { render, typeOf, NAMES, ALSO, file };
if (require.main === module) {
  const text = render(require(path.join(root, 'schema.js')));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  console.log('types/shared/records.d.ts: ' + text.split('\n').length + ' lines');
}
