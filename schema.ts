// One definition per kind of item. To add a field, add one line to its `fields` list;
// forms, lists and the database file pick it up automatically (old data stays valid).
// A field with unit: 'm' or 'mm' holds a length (kept in metres or millimetres). When the distance unit is feet and miles (1.27.0) it is typed in feet or inches; labelFt and hintFt are its words then.
// type: text | longtext | number | date | choice | select | country | image | gallery (extra pictures) | checklist (several of the options, kept as a list;
// optionsFrom: the records of an entity) | tyresets (the tyre sets of a car)
// the tyres a slotcar can carry (kept from SlotForge Timing's weather system; not used by a race yet): [code, name]
const TYRES = [
  ['H', 'Hard'],
  ['M', 'Medium'],
  ['S', 'Soft'],
  ['SS', 'Supersoft'],
  ['US', 'Ultrasoft'],
  ['HS', 'Hypersoft'],
  ['SH', 'Superhard'],
  ['INT', 'Intermediate'],
  ['W', 'Wet']
];
module.exports = {
  // (SlotForge Stage) the drag Strip: kept as the entity `tracks`; the app says Strip everywhere. renderer/dragdata.ts (stripOf) reads it for the engine.
  tracks: {
    label: 'Strip',
    plural: 'Strips',
    title: ['name'],
    image: 'picture',
    card: ['scale', 'timedFt', 'lanes', 'surface'],
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, scale, timed distance and lanes', open: true },
      { id: 'beams', title: 'Beams', note: 'Which beams the strip has, and where they are', open: true },
      { id: 'room', title: 'Staging and shutdown', note: 'The room before the stage beam and after the finish' },
      { id: 'extras', title: 'Picture and notes', note: 'A picture for the lists and cards, the surface and your own notes' }
    ],
    rail: [
      {
        id: 'basics',
        title: 'The strip',
        open: true,
        ask: 'The scale, how far is timed, and how many lanes.',
        icon: 'pin',
        groups: ['basics']
      },
      {
        id: 'beams',
        title: 'Beams',
        open: true,
        ask: 'Which beams does each lane have? Leave a position empty for the recommended one.',
        icon: 'timing',
        groups: ['beams']
      },
      {
        id: 'room',
        title: 'Staging and shutdown',
        optional: true,
        ask: 'The room to stage and to stop. Empty = worked out from the scale.',
        icon: 'gauge',
        groups: ['room']
      },
      {
        id: 'extras',
        title: 'Picture and notes',
        optional: true,
        ask: 'A picture for the lists and cards, the surface and prep, and your own notes.',
        icon: 'layers',
        groups: ['extras']
      }
    ],
    used: { entity: 'racesetups', key: 'track' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text' },
      {
        key: 'scale',
        group: 'basics',
        label: 'Scale',
        type: 'choice',
        options: ['1:24', '1:32', '1:43', 'HO'],
        allowOther: true,
        default: '1:24'
      },
      {
        key: 'timedFt',
        group: 'basics',
        label: 'Timed distance',
        type: 'select',
        default: '660',
        options: [
          ['660', '1/8 mile (660 scale ft)'],
          ['1000', '1000 scale ft'],
          ['1320', '1/4 mile (1320 scale ft)'],
          ['custom', 'Another distance']
        ],
        hint: 'In scale feet: a 1/8-mile strip at 1/24 is 27.5 real feet (8.38 m) from the stage beam to the finish.'
      },
      {
        key: 'customFt',
        group: 'basics',
        label: 'Timed distance (scale feet)',
        type: 'number',
        min: 1,
        optional: true,
        showIf: [{ timedFt: ['custom'] }]
      },
      {
        key: 'lanes',
        group: 'basics',
        label: 'Lanes',
        type: 'number',
        min: 1,
        max: 2,
        step: 1,
        default: 2,
        hint: 'Two lanes, Left and Right; 1 for a single-lane test strip.'
      },
      {
        key: 'beamRoles',
        group: 'beams',
        label: 'Beams on each lane',
        type: 'checklist',
        default: ['prestage', 'stage', 's60', 's330', 's660', 's1000', 'trapIn', 'finish'],
        options: [
          ['prestage', 'Prestage'],
          ['stage', 'Stage'],
          ['start', 'Start (3-beam start line)'],
          ['guard', 'Guard'],
          ['s60', '60 ft'],
          ['s330', '330 ft'],
          ['s660', '1/8 mile (on a 1/4-mile strip)'],
          ['s1000', '1000 ft (on a 1/4-mile strip)'],
          ['trapIn', 'Speed trap (start of the trap)'],
          ['finish', 'Finish']
        ],
        hint: 'A split beam past the finish is left out. Without a trap beam the speed is taken over the last timed part.'
      },
      ...[
        ['posPrestage', 'Prestage'],
        ['posStart', 'Start'],
        ['posGuard', 'Guard'],
        ['posS60', '60 ft'],
        ['posS330', '330 ft'],
        ['posS660', '1/8 mile'],
        ['posS1000', '1000 ft'],
        ['posTrapIn', 'Speed trap'],
        ['posFinish', 'Finish']
      ].map(([key, name]) => ({
        key,
        group: 'beams',
        label: `${name} beam (mm from the stage beam)`,
        type: 'number',
        step: 'any',
        optional: true,
        hint:
          key === 'posPrestage'
            ? 'Behind the stage beam, so a negative number (for example -20). Empty = recommended.'
            : 'Empty = the recommended place for the scale and distance.'
      })),
      {
        key: 'stagingMm',
        group: 'room',
        label: 'Staging area (mm)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'The room behind the stage beam. Empty = two car lengths.'
      },
      {
        key: 'shutdownMm',
        group: 'room',
        label: 'Shutdown (mm)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'The room after the finish beam to stop the car.'
      },
      {
        key: 'carLengthMm',
        group: 'room',
        label: 'Car length (mm)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'For the margin in car lengths and the speed from the finish beam. Empty = a typical car of the scale.'
      },
      { key: 'surface', group: 'extras', label: 'Surface', type: 'text', optional: true },
      { key: 'prep', group: 'extras', label: 'Track prep notes', type: 'longtext', optional: true },
      { key: 'picture', group: 'extras', label: 'Picture', type: 'image', optional: true },
      { key: 'notes', group: 'extras', label: 'Notes', type: 'longtext', optional: true }
    ]
  },
  slotcars: {
    label: 'Car',
    plural: 'Cars',
    title: ['brand', 'manufacturer', 'model'],
    image: 'picture',
    gallery: 'extraPictures',
    card: ['scale', 'motor', 'tyres', 'lapsDriven'], // (1.30.0: the Statistics folder has the service interval, Laps Driven, Laps Since Last Interval, Last Serviced and (in the form) the Mileage)
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    // (2.4.0, "Build Sheet") the form as a Tech Sheet: the car, motor and gearing, pictures, service
    rail: [
      {
        id: 'basics',
        title: 'The car',
        open: true,
        ask: 'What it is and how it looks: this is how it shows on the grid and the screens.',
        icon: 'car',
        groups: ['basics']
      },
      {
        id: 'technical',
        title: 'Motor and gearing',
        open: true,
        ask: 'What is fitted, and and what it weighs.',
        icon: 'gauge',
        groups: ['technical']
      },
      {
        id: 'drag',
        title: 'Dial-in and tyres',
        open: true,
        ask: 'The dial-in it usually runs, its class index, and the tyre sets it has.',
        icon: 'timing',
        groups: ['drag']
      },
      {
        id: 'pictures',
        title: 'Pictures',
        ask: 'The main picture, and more of the chassis and parts.',
        icon: 'layers',
        groups: ['pictures']
      },
      {
        id: 'stats',
        title: 'Service',
        ask: 'How often the car needs a look, and the passes it has run.',
        icon: 'garage',
        groups: ['stats']
      }
    ],
    groups: [
      { id: 'basics', title: 'Basics', note: 'Brand, manufacturer, model and scale', open: true },
      { id: 'technical', title: 'Technical details', note: 'Motor, tyres, gearing and weight', open: true },
      { id: 'drag', title: 'Dial-in and tyres', note: 'Default dial-in, class index and tyre sets', open: true },
      { id: 'pictures', title: 'Pictures', note: 'The main picture, and more pictures of the chassis and parts' },
      {
        id: 'stats',
        title: 'Statistics',
        note: 'The service interval, the services done, and the passes counted for it'
      }
    ],
    fields: [
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Race Class',
        type: 'ref',
        ref: 'raceclasses',
        createClass: true,
        blank: 'No class selected',
        hint: 'The class this car races in, for example Pro Stock. Records are kept per strip and class, and a class can have an index ET.'
      },
      { key: 'brand', group: 'basics', label: 'Brand', type: 'text' },
      { key: 'manufacturer', group: 'basics', label: 'Manufacturer', type: 'text' },
      { key: 'model', group: 'basics', label: 'Model', type: 'text' },
      { key: 'number', group: 'basics', label: 'Race number', type: 'text', maxLength: 3, optional: true },
      {
        key: 'colour',
        group: 'basics',
        label: 'Body colour',
        type: 'color',
        optional: true,
        hint: 'The colour of the car when it is drawn on its card.'
      },
      {
        key: 'availability',
        group: 'basics',
        label: 'Can it race?',
        type: 'select',
        default: '',
        options: [
          ['', 'Available'],
          ['Kept for one driver', 'Kept for one driver'],
          ['Out for repair', 'Out for repair']
        ]
      },
      { key: 'scale', group: 'basics', label: 'Scale', type: 'choice', options: ['1:24', '1:32', '1:43', 'HO'], allowOther: true },
      { key: 'motor', group: 'technical', label: 'Motor', type: 'text' },
      { key: 'tyres', group: 'technical', label: 'Tyres', type: 'text' },
      {
        key: 'tyreCompound',
        group: 'technical',
        label: 'Tyre compound',
        type: 'select',
        default: 'M',
        options: TYRES.map(([code, name]) => [code, `${name} (${code})`]),
        hint: 'Kept from SlotForge Timing; not used by a race yet.'
      },
      {
        key: 'damageFactor',
        group: 'technical',
        label: 'Damage factor',
        type: 'number',
        min: 0,
        step: 'any',
        default: 1,
        optional: true,
        hint: 'Kept from SlotForge Timing; not used by a race yet.'
      },
      {
        key: 'failureFactor',
        group: 'technical',
        label: 'Failure factor',
        type: 'number',
        min: 0,
        step: 'any',
        default: 1,
        optional: true,
        hint: 'Kept from SlotForge Timing; not used by a race yet.'
      },
      { key: 'gearing', group: 'technical', label: 'Gearing', type: 'text' },
      { key: 'weight', group: 'technical', label: 'Weight', type: 'text' },
      {
        key: 'dialIn',
        group: 'drag',
        label: 'Default dial-in (seconds)',
        type: 'number',
        min: 0,
        step: 'any',
        optional: true,
        placeholder: '1.1250',
        hint: 'The ET this car is dialled in at for a bracket race, unless the racer types another one for the round.'
      },
      {
        key: 'classIndex',
        group: 'drag',
        label: 'Class index (seconds)',
        type: 'number',
        min: 0,
        step: 'any',
        optional: true,
        hint: 'Only when this car runs to another index than its class. Empty = the index of its Race Class.'
      },
      {
        key: 'tyreSystem',
        group: 'drag',
        label: 'Tyre system',
        type: 'ref',
        ref: 'tyresystems',
        blank: 'The standard compounds',
        optional: true,
        hint: 'How long each compound lasts, for the simulated life of the sets. Display and advice only.'
      },
      {
        key: 'tyreSets',
        group: 'drag',
        label: 'Tyre sets',
        type: 'tyresets',
        optional: true,
        hint: 'Each set with its compound, the day it was mounted, its passes and its simulated life. Display and advice only: tyres never change a time.'
      },
      { key: 'picture', group: 'pictures', label: 'Main picture', type: 'image', optional: true },
      { key: 'extraPictures', group: 'pictures', label: 'More pictures (chassis, parts list…)', type: 'gallery', optional: true },
      {
        key: 'serviceInterval',
        group: 'stats',
        label: 'Service Interval',
        type: 'number',
        min: 1,
        step: 1,
        optional: true,
        hint: 'The number of passes after which this car needs servicing. Leave it empty for no service interval.'
      },
      {
        key: 'lapsDriven',
        group: 'stats',
        label: 'Passes',
        type: 'number',
        min: 0,
        step: 1,
        default: 0,
        hint: 'Every pass saved with this car is counted. You can also type the number yourself, for example for an old car that has run already: it counts on from there. Passes since the last service do not change with it.'
      },
      {
        key: 'lapsSinceService',
        group: 'stats',
        label: 'Passes since the last service',
        type: 'number',
        automatic: true,
        reset: true,
        hint: 'The passes saved with this car since it was last serviced. Press Reset when you have serviced the car: the count starts again at 0 (when you save).'
      },
      {
        key: 'serviceDate',
        group: 'stats',
        label: 'Last Serviced',
        type: 'datetime',
        automatic: true,
        hint: 'The day you pressed Reset (Never until then).'
      },
      {
        key: 'servicesDone',
        group: 'stats',
        label: 'Services Done',
        type: 'number',
        automatic: true,
        hint: 'How many times you pressed Reset when you saved. A car that was serviced before this count existed counts as 1.'
      }
    ]
  },
  // (SlotForge Stage) a Racer: kept as the entity `drivers`; the app says Racer everywhere
  drivers: {
    label: 'Racer',
    plural: 'Racers',
    title: ['name'],
    image: 'avatar',
    card: ['nickname', 'callsign', 'flag'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, nickname and the three-letter callsign', open: true },
      { id: 'personal', title: 'Personal details', note: 'Date of birth and country flag', open: true },
      { id: 'avatar', title: 'Avatar', note: 'The picture on racer cards and timing screens' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Driver Sheet") the form as a sheet with a rail; its record from the saved results goes on top
    rail: [
      {
        id: 'basics',
        title: 'The racer',
        open: true,
        ask: 'How the name shows on the grid and the timing screens.',
        icon: 'driver',
        groups: ['basics']
      },
      {
        id: 'personal',
        title: 'Personal',
        open: true,
        ask: 'For the flag on the screens and the birthday on Home.',
        icon: 'flag',
        groups: ['personal']
      },
      {
        id: 'avatar',
        title: 'Helmet and picture',
        open: true,
        ask: 'The picture on racer cards and timing screens.',
        icon: 'layers',
        groups: ['avatar']
      }
    ],
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text' },
      { key: 'nickname', group: 'basics', label: 'Nickname', type: 'text' },
      {
        key: 'callsign',
        group: 'basics',
        label: 'Callsign',
        type: 'text',
        maxLength: 3,
        uppercase: true,
        hint: 'Three letters for the timing screens, for example ANN.'
      },
      {
        key: 'color',
        group: 'basics',
        label: 'Colour',
        type: 'color',
        optional: true,
        hint: 'The colour of this racer on their card and helmet in the Database.'
      },
      {
        key: 'retired',
        group: 'basics',
        label: 'Still racing?',
        type: 'select',
        default: '',
        options: [
          ['', 'Racing'],
          ['retired', 'Retired: kept in the results, not offered for a race']
        ]
      },
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Default class',
        type: 'ref',
        ref: 'raceclasses',
        hint: 'The class this racer usually races in.'
      },
      { key: 'dateOfBirth', group: 'personal', label: 'Date of birth', type: 'date' },
      { key: 'flag', group: 'personal', label: 'Country flag', type: 'country' },
      { key: 'avatar', group: 'avatar', label: 'Avatar', type: 'image' }
    ]
  },
  // Teams (1.8.0): a group of drivers with a name and a picture. A driver can be in more than one team. A team races in a lane, or in a heat, instead of a single driver.
  teams: {
    label: 'Team',
    plural: 'Teams',
    title: ['name'],
    image: 'picture',
    card: ['drivers'],
    groups: [
      { id: 'basics', title: 'Basics', note: 'The name and the drivers of the team', open: true },
      { id: 'picture', title: 'Picture', note: 'The team picture on the timing screens' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Team Sheet") the form as a sheet with a rail
    rail: [
      {
        id: 'basics',
        title: 'The team',
        open: true,
        ask: 'The name, the drivers and the class of the team.',
        icon: 'users',
        groups: ['basics']
      },
      {
        id: 'picture',
        title: 'Team picture',
        open: true,
        ask: 'The team picture on the timing screens.',
        icon: 'layers',
        groups: ['picture']
      }
    ],
    fields: [
      {
        key: 'raceClass',
        group: 'basics',
        label: 'Default racing class',
        type: 'ref',
        ref: 'raceclasses',
        blank: 'Choose on Home',
        hint: 'Used by Multi-Class Systems that assign classes by team.'
      },
      { key: 'name', group: 'basics', label: 'Team name', type: 'text' },
      {
        key: 'drivers',
        group: 'basics',
        label: 'Drivers of the team',
        type: 'members',
        ref: 'drivers',
        hint: 'In the order they take their turn. A driver can be in more than one team.'
      },
      { key: 'picture', group: 'picture', label: 'Team picture', type: 'image' }
    ]
  },
  // (SlotForge Stage) a race setup is one way to race: the drag session kind, the strip, the rule profile, the classes and the screens. The race window
  // reads it through renderer/dragdata.ts (kindOf, setupOpts); the rules themselves live in the rule profile (dragprofiles).
  racesetups: {
    label: 'Race setup',
    plural: 'Race setups',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'track', 'sessionType'],
    card: ['sessionType', 'track', 'ruleProfile'],
    imageFrom: 'track',
    groups: [
      { id: 'session', title: 'Session', note: 'Name, kind of session and strip', open: true, bare: true },
      { id: 'event', title: 'Event', note: 'Qualifying, the field and the eliminations', open: true },
      { id: 'rules', title: 'Rules and classes', note: 'The rule profile and the classes that race', open: true },
      { id: 'screens', title: 'Screen and sound', note: 'Race screen layouts and the Audio Set' },
      { id: 'advice', title: 'Series, tyres and weather', note: 'Only if you need it' }
    ],
    rail: [
      {
        id: 'race',
        title: 'The session',
        ask: 'What kind of session, and on which strip?',
        icon: 'racesetups',
        open: true,
        groups: ['session']
      },
      {
        id: 'event',
        title: 'Event',
        ask: 'How many qualifying sessions, how big a field, best of how many?',
        icon: 'layers',
        open: true,
        groups: ['event']
      },
      {
        id: 'rules',
        title: 'Rules and classes',
        ask: 'Which rule profile, and which classes race?',
        icon: 'shield',
        open: true,
        groups: ['rules']
      },
      { id: 'screens', title: 'Screen and sound', ask: 'What do the race screens show and say?', icon: 'screen', groups: ['screens'] },
      {
        id: 'advice',
        title: 'Series, tyres and weather',
        ask: 'Does it count for a series? Which tyre system and evening are shown?',
        icon: 'star',
        groups: ['advice']
      }
    ],
    // showIf: the field is shown when ANY listed condition matches (each condition: all its keys match).
    fields: [
      { key: 'name', group: 'session', label: 'Name', type: 'text', placeholder: 'Name this race setup' },
      {
        key: 'sessionType',
        group: 'session',
        label: 'Session type',
        ask: 'Kind of session',
        ui: 'kind',
        type: 'select',
        default: 'testTune',
        options: [
          ['testTune', 'Test & Tune'],
          ['qualifying', 'Qualifying'],
          ['ladder', 'Eliminations ladder'],
          ['bracket', 'Bracket'],
          ['index', 'Index'],
          ['koth', 'King of the Hill'],
          ['match', 'Match race'],
          ['proxy', 'Proxy'],
          ['program', 'Club event program']
        ],
        hint: 'Each kind shows only its own settings.'
      },
      {
        key: 'track',
        group: 'session',
        label: 'Strip',
        type: 'ref',
        ref: 'tracks',
        featured: true,
        hint: 'Its lanes and beams are the ones of the session.'
      },
      {
        key: 'programSteps',
        group: 'event',
        label: 'The program, in this order',
        type: 'checklist',
        default: ['testTune', 'qualifying', 'ladder'],
        options: [
          ['testTune', 'Test & Tune'],
          ['qualifying', 'Qualifying'],
          ['ladder', 'Eliminations ladder'],
          ['bracket', 'Bracket']
        ],
        showIf: [{ sessionType: ['program'] }],
        hint: 'One eliminations step at most (a ladder or a bracket); it comes last.'
      },
      {
        key: 'qualifySessions',
        group: 'event',
        label: 'Qualifying sessions',
        type: 'number',
        min: 0,
        max: 10,
        step: 1,
        default: 2,
        showIf: [{ sessionType: ['qualifying', 'ladder', 'bracket', 'index', 'program'] }],
        hint: 'Every entrant runs once a session; the lanes swap every session. 0 = no qualifying (the ladder follows the entry order).'
      },
      {
        key: 'fieldSize',
        group: 'event',
        label: 'Field',
        type: 'select',
        default: 'auto',
        options: [
          ['auto', 'Everyone who entered (up to 32)'],
          ['4', '4 cars'],
          ['8', '8 cars'],
          ['16', '16 cars'],
          ['32', '32 cars']
        ],
        showIf: [{ sessionType: ['qualifying', 'ladder', 'bracket', 'index', 'program'] }],
        hint: 'The best qualifiers race the ladder; the last place in the field is the bump spot when more entered.'
      },
      {
        key: 'dialsBy',
        group: 'event',
        label: 'Dial-ins',
        type: 'select',
        default: 'racer',
        options: [
          ['racer', 'The racer types one every round'],
          ['car', "The car's default dial-in"]
        ],
        showIf: [{ sessionType: ['bracket', 'program'] }]
      },
      {
        key: 'bestOf',
        group: 'event',
        label: 'Best of',
        type: 'number',
        min: 1,
        max: 15,
        step: 2,
        default: 3,
        showIf: [{ sessionType: ['match'] }],
        hint: 'An odd number of passes; the lanes swap after every pass.'
      },
      {
        key: 'proxyRuns',
        group: 'event',
        label: 'Passes per car',
        type: 'number',
        min: 1,
        max: 20,
        step: 1,
        default: 2,
        showIf: [{ sessionType: ['proxy'] }],
        hint: 'The best ET of its passes counts.'
      },
      {
        key: 'askConditions',
        group: 'event',
        label: 'Track conditions',
        ask: 'Ask for the track conditions at the start of every session',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'yes',
        options: [
          ['yes', 'Yes'],
          ['no', 'No']
        ],
        hint: 'Track and air temperature, humidity and track prep, typed in and saved with every pass.'
      },
      {
        key: 'ruleProfile',
        group: 'rules',
        label: 'Rule profile',
        type: 'ref',
        ref: 'dragprofiles',
        blank: 'Standard rules',
        hint: 'The tree, staging, fouls and who wins. Make profiles in Race Setup › Rule Profiles.'
      },
      {
        key: 'classes',
        group: 'rules',
        label: 'Classes that race',
        type: 'checklist',
        optionsFrom: 'raceclasses',
        default: [],
        optional: true,
        hint: 'Empty = every class.'
      },
      {
        key: 'ladderTemplate',
        group: 'event',
        label: 'Ladder template',
        type: 'ref',
        ref: 'laddertemplates',
        blank: 'Classic: best against last',
        showIf: [{ sessionType: ['ladder', 'bracket', 'index', 'program'] }],
        hint: 'Who meets whom in round 1, and where the byes go. Make your own in Race Setup › Ladder templates.'
      },
      {
        key: 'series',
        group: 'advice',
        label: 'Series',
        type: 'ref',
        ref: 'dragseries',
        blank: 'Counts for no series',
        hint: 'Every event raced with this setup is a round of the series. The points come from the rule profile.'
      },
      {
        key: 'tyreSystem',
        group: 'advice',
        label: 'Tyre system',
        type: 'ref',
        ref: 'tyresystems',
        blank: 'The standard compounds',
        hint: 'How long each compound lasts. Shown and spoken as advice, never changes a time.'
      },
      {
        key: 'trackWeather',
        group: 'advice',
        label: 'Track & weather',
        type: 'ref',
        ref: 'trackweather',
        blank: 'No simulated evening',
        hint: 'A simulated evening for the dial-in advice. The real conditions are typed in; nothing here changes a time.'
      },
      { key: 'layout', group: 'screens', label: 'Race screen — Main', type: 'ref', ref: 'layouts', blank: 'Default layout' },
      {
        key: 'layout2',
        group: 'screens',
        label: 'Race screen — Second display',
        type: 'ref',
        ref: 'layouts',
        blank: 'Same as main screen'
      },
      { key: 'audioSet', group: 'screens', label: 'Audio Set (announcements)', type: 'ref', ref: 'audiosets', blank: 'No audio' }
    ]
  },
  // Penalty systems: penalty points unlock consequences. Chosen per race setup.
  penaltysystems: {
    label: 'Penalty system',
    plural: 'Penalty systems',
    title: ['name'],
    extra: false,
    linked: false,
    list: ['name', 'ruleMode', 'dqPoints'],
    card: ['ruleMode', 'dqPoints'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, and what a driver’s growing point total does', open: true },
      { id: 'special', title: 'Special penalties', note: 'Named penalties the Race Director can give straight away', open: true },
      { id: 'limits', title: 'Disqualification', note: 'When a driver is out, by points or by penalties left unserved' }
    ],
    // The form of a penalty system has a rail, as the form of a race setup has (1.73.0, renderer/railform.js, words in renderer/systemwords.js): a section for every group, in the colour of the system.
    // See racesetups.rail for what the parts mean; live: the section has a note under its settings that follows what is typed. used: where this system is chosen (the race setups that use it).
    // 2.4.0 (System Sheet): reworded; three sections.
    rail: [
      {
        id: 'basics',
        title: 'Points and what they cost',
        ask: 'What a driver’s growing point total does',
        icon: 'clock',
        open: true,
        live: true,
        groups: ['basics']
      },
      {
        id: 'special',
        title: 'Named penalties',
        ask: 'Buttons the Race Director can give straight away',
        icon: 'racesetups',
        open: true,
        groups: ['special']
      },
      {
        id: 'limits',
        title: 'Disqualification',
        ask: 'When a driver is out, by points or by penalties left unserved',
        icon: 'ban',
        optional: true,
        groups: ['limits']
      }
    ],
    used: { entity: 'racesetups', key: 'penaltySystem' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text', placeholder: 'Name this penalty system' },
      {
        key: 'ruleMode',
        group: 'basics',
        label: 'Point consequences',
        ui: 'cards',
        type: 'select',
        default: 'custom',
        icons: { time: 'clock', laps: 'flag', pit: 'pit', custom: 'sliders' },
        options: [
          ['time', 'Add time', 'Set a time total for each point level.'],
          ['laps', 'Deduct scoring laps', 'Set the scoring-lap total lost at each level.'],
          ['pit', 'Force pit stops', 'Set the mandatory stop at each level.'],
          ['custom', 'Custom rules', 'Mix time, scoring laps and mandatory pit stops in one ladder.']
        ]
      },
      {
        key: 'rules',
        group: 'basics',
        label: 'Penalty ladder',
        type: 'penaltyrules',
        full: true,
        hint: 'Each row is the total consequence from that point level onwards. A higher row replaces the earlier total; it does not add it again.'
      },
      { key: 'types', group: 'special', label: 'Special penalties', type: 'penaltytypes', optional: true },
      {
        key: 'dqOn',
        group: 'limits',
        label: 'Disqualify at a point limit',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ]
      },
      {
        key: 'dqPoints',
        group: 'limits',
        label: 'Disqualify at this many points',
        formLabel: 'Point limit · A driver with this many points is out',
        type: 'number',
        min: 1,
        suffix: 'points',
        default: 10,
        showIf: [{ dqOn: ['on'] }]
      },
      {
        key: 'dqUnserved',
        group: 'limits',
        label: 'Disqualify if a mandatory penalty stop is unserved at the finish',
        formLabel: 'Unserved penalty stop · Disqualify a driver who has not served it by the finish',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'off',
        options: [
          ['off', 'Off'],
          ['on', 'On']
        ]
      }
    ]
  },
  // Timing page layouts, built in the layout editor (Customization > Layout Editor).
  layouts: { label: 'Layout', plural: 'Layouts', title: ['name'], internal: true, fields: [] },
  raceclasses: {
    label: 'Racing class',
    plural: 'Racing classes',
    title: ['name'],
    fields: [
      { key: 'name', label: 'Class name', type: 'text' },
      { key: 'color', label: 'Class colour', type: 'color', default: '#63b9db' },
      {
        key: 'indexEt',
        label: 'Class index (seconds)',
        type: 'number',
        min: 0,
        step: 'any',
        optional: true,
        placeholder: '1.1500',
        hint: 'The ET every car of the class runs to in index racing (its dial-in); running under it is a breakout. Empty = no index.'
      },
      {
        key: 'dialRule',
        label: 'Dial-in rule',
        type: 'select',
        default: '',
        options: [
          ['', 'Any dial-in'],
          ['atIndex', 'At the class index'],
          ['notUnder', 'Not quicker than the class index']
        ],
        optional: true,
        hint: 'What a racer of this class may dial in for a bracket race (shown as advice; the race director checks it).'
      },
      {
        key: 'minWeight',
        label: 'Minimum weight (g)',
        type: 'number',
        min: 0,
        step: 'any',
        optional: true,
        hint: 'The check-in of an event says when a car is under it.'
      },
      {
        key: 'icon',
        label: 'Class icon',
        type: 'select',
        default: 'car',
        options: [
          ['car', 'Car'],
          ['driver', 'Driver'],
          ['layers', 'Team'],
          ['none', 'No icon'],
          ['racesetups', 'Flag']
        ]
      }
    ]
  },
  multiclasssystems: { label: 'Multi-Class System', plural: 'Multi-Class Systems', title: ['name'], internal: true, fields: [] },
  // Picture sets for the Race flag widgets and the avatars, made in Customization > Image Settings and chosen in the widget.
  audiosets: { label: 'Audio set', plural: 'Audio sets', title: ['name'], internal: true, fields: [] },
  customwidgets: { label: 'Custom widget', plural: 'Custom widgets', title: ['name'], internal: true, fields: [] },
  imagesets: { label: 'Image set', plural: 'Image sets', title: ['name'], internal: true, fields: [] },
  // Rotation setups (1.6.0): a heat plan made by hand, in Race Setup > Rotation Setups, and chosen in a race setup (see rotation.js).
  rotationsetups: { label: 'Rotation setup', plural: 'Rotation setups', title: ['name'], internal: true, fields: [] },
  // Championships (1.55.0): rounds with their sessions, and a roster of drivers, made in Race Setup > Championships (see championship.js). A session that counts for one carries the tag of it (session.champ).
  championships: { label: 'Championship', plural: 'Championships', title: ['name'], internal: true, fields: [] },
  // Leaderboard row designs, built in Customization > Leaderboard Editor.
  chartdesigns: { label: 'Chart design', plural: 'Chart designs', title: ['name'], internal: true, fields: [] },
  rowdesigns: { label: 'Row design', plural: 'Row designs', title: ['name'], internal: true, fields: [] },
  // (2026-12) one logo per car make (a slotcar's Car make, its manufacturer field): set in the car's form, shown by the Car Make Logo widget and in the Garage (renderer/carmakers.ts).
  // { name, logo }: the make is found by its name, whatever its capitals or spaces.
  carmakers: {
    label: 'Car make logo',
    plural: 'Car make logos',
    title: ['name'],
    internal: true,
    fields: [
      { key: 'name', label: 'Car make', type: 'text' },
      { key: 'logo', label: 'Logo', type: 'image', optional: true }
    ]
  },
  // Saved by the app itself while racing; never edited through forms.
  // (SlotForge Stage) rule profiles: every rule of a run and an event (Drag.Profile keys, renderer/drag/profile.ts), made in Race Setup › Rule Profiles
  // (renderer/ruleprofiles.ts) and chosen by a race setup (ruleProfile). Read with DragData.profileOf.
  dragprofiles: { label: 'Rule profile', plural: 'Rule profiles', title: ['name'], internal: true, fields: [] },
  // (SlotForge Stage) a drag event: { name, date, setupId, kind, stripId, profileId, program, entries, qualifying, ladder, koth, match, results,
  // status, sessionIds }, written by the race window (mostly plain JSON from DragEvents); its pages come with the event pages of Race Setup.
  dragevents: { label: 'Event', plural: 'Events', title: ['name'], internal: true, fields: [] },
  // (SlotForge Stage) made in Race Setup (renderer/dragsystems.ts) and chosen in a race setup: a tyre system { name, compounds: [{ name, passes }], warnAt } and
  // an evening of track and weather { name, fromC, toC, hours, passesPerHour, rainChance, rainMin } are shown and give advice, they never change a time; a series
  // { name, classId, from, to, rounds, best, teams }; a ladder template { name, size, order: 'classic' | 'own' | 'draw', seeds, reseed, keepSize }.
  tyresystems: { label: 'Tyre system', plural: 'Tyre systems', title: ['name'], internal: true, fields: [] },
  trackweather: { label: 'Track & weather', plural: 'Track & weather', title: ['name'], internal: true, fields: [] },
  dragseries: { label: 'Series', plural: 'Series', title: ['name'], internal: true, fields: [] },
  laddertemplates: { label: 'Ladder template', plural: 'Ladder templates', title: ['name'], internal: true, fields: [] },
  sessions: { label: 'Session', plural: 'Sessions', title: ['setupName'], internal: true, fields: [] },
  laps: { label: 'Lap', plural: 'Laps', title: ['lapNumber'], internal: true, fields: [] }
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
