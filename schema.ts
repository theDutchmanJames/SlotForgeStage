// One definition per kind of item. To add a field, add one line to its `fields` list;
// forms, lists and the database file pick it up automatically (old data stays valid).
// A field with unit: 'm' or 'mm' holds a length (kept in metres or millimetres). When the distance unit is feet and miles (1.27.0) it is typed in feet or inches; labelFt and hintFt are its words then.
// type: text | longtext | number | date | choice | country | image | tracklength (metres, with a calculator) | gallery (extra pictures)
// the kinds of session that are raced (Solo runs as a Free practice)
const RACING = [{ sessionType: ['practice', 'qualifying', 'shootout', 'race', 'heats'] }];
// a heat-based race (extra: the other conditions that must match)
const HEATED = (extra: object = {}) => [{ sessionType: ['heats'], ...extra }];
// a race that is limited by a distance (1.35.0): a race or heats set to Distance (extra: the other conditions that must match)
const DIST = (extra: object = {}) => [
  { sessionType: ['race'], raceBy: ['distance'], ...extra },
  { sessionType: ['heats'], heatBy: ['distance'], ...extra }
];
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
  tracks: {
    label: 'Track',
    plural: 'Tracks',
    title: ['name'],
    image: 'picture',
    card: ['lanes', 'scale', 'surface', 'targetLap'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, number of lanes, scale and surface', open: true },
      { id: 'length', title: 'Length and lanes', note: 'How long the track is, and how the lanes differ in length', open: true },
      { id: 'sectors', title: 'Sectors', note: 'Parts of the track, to say where a car that did not finish was last seen' },
      { id: 'laps', title: 'Lap timing', note: 'A reference lap time, faulty triggers and very slow laps' },
      { id: 'extras', title: 'Picture and notes', note: 'A picture for the lists and cards, and your own notes' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Track Sheet") the form as a sheet with a rail: the track, every lane's length, the sectors, lap timing
    rail: [
      { id: 'basics', title: 'The track', open: true, ask: 'How many lanes, and what it is built from.', icon: 'pin', groups: ['basics'] },
      {
        id: 'length',
        title: 'Lane lengths',
        open: true,
        ask: "How long is each lane? The speed and the distance use the length of the car's own lane.",
        icon: 'gauge',
        groups: ['length']
      },
      {
        id: 'sectors',
        title: 'Sectors',
        open: true,
        ask: 'Where was a car last seen when the race ended? Name the parts of the track in driving order.',
        icon: 'flag',
        groups: ['sectors']
      },
      { id: 'laps', title: 'Lap timing', open: true, ask: 'What counts as a lap on this track.', icon: 'timing', groups: ['laps'] },
      {
        id: 'extras',
        title: 'Picture and notes',
        optional: true,
        ask: 'A picture for the lists and cards, and your own notes.',
        icon: 'layers',
        groups: ['extras']
      }
    ],
    used: { entity: 'racesetups', key: 'track' },
    fields: [
      { key: 'name', group: 'basics', label: 'Name', type: 'text' },
      { key: 'lanes', group: 'basics', label: 'Number of lanes', type: 'number', min: 1, step: 1 },
      { key: 'scale', group: 'basics', label: 'Scale', type: 'choice', options: ['1:24', '1:32', '1:43', 'HO'], allowOther: true },
      { key: 'surface', group: 'basics', label: 'Track Surface', type: 'text' },
      {
        key: 'length',
        group: 'length',
        label: 'Track length (metres)',
        labelFt: 'Track length (feet)',
        unit: 'm',
        type: 'tracklength',
        optional: true,
        optionalMark: false, // (2.4.0: the sheet says "Missing" when it is empty; "(optional)" beside it said the opposite)
        hint: 'The length of every lane; with the Lane length modifier below, of the outside lane.'
      },
      {
        key: 'laneModifier',
        group: 'length',
        label: 'Lane length modifier',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'None: every lane has the track length'],
          ['bends', 'Calculated from the bends (loop, or enter the full turns)'],
          ['measured', 'Measured: I enter the length of every lane']
        ],
        optional: true,
        hint: "The lanes of a track are not equally long. The speed uses the length of the car's own lane."
      },
      {
        key: 'outsideLane',
        group: 'length',
        label: 'The track length is that of',
        type: 'select',
        default: 'last',
        options: [
          ['last', 'The last lane (the outside lane)'],
          ['first', 'The first lane (the outside lane)']
        ],
        optional: true,
        showIf: [{ laneModifier: ['bends'] }]
      },
      {
        key: 'laneSpacing',
        group: 'length',
        label: 'Distance between the lanes (millimetres, centre to centre)',
        labelFt: 'Distance between the lanes (inches, centre to centre)',
        unit: 'mm',
        type: 'number',
        min: 0,
        default: 100,
        optional: true,
        showIf: [{ laneModifier: ['bends'] }],
        hint: 'Each lane further in is 2 \u00d7 \u03c0 (about 6.3) times this distance shorter for every full turn of the track: 100 mm gives 0.63 m shorter per lane on a loop.',
        hintFt:
          'Each lane further in is 2 \u00d7 \u03c0 (about 6.3) times this distance shorter for every full turn of the track: 4 inches gives about 2 feet shorter per lane on a loop.'
      },
      {
        key: 'netTurns',
        group: 'length',
        label: 'Full turns the track makes (left bends minus right bends)',
        type: 'number',
        min: 0,
        step: 1,
        default: 1,
        optional: true,
        showIf: [{ laneModifier: ['bends'] }],
        hint: 'It is the angle of the bends that counts, not how many there are: a circuit that does not cross itself is 1 turn, whatever the mix of left and right bends. 0 is a figure-eight (all lanes equally long), 2 is for instance two loops the same way round that cross over each other with a bridge.'
      },
      {
        key: 'laneLengths',
        group: 'length',
        label: 'Length of every lane (metres), lane 1 first',
        labelFt: 'Length of every lane (feet), lane 1 first',
        unit: 'm',
        type: 'numberlist',
        default: '',
        optional: true,
        showIf: [{ laneModifier: ['measured'] }],
        hint: 'One number per lane, separated by commas, with a dot for decimals: for example 15.4, 15.8, 16.2. Use this when the lanes swap sides, the spacing is not the same everywhere, or you measured them.',
        hintFt:
          'One number per lane, separated by commas, with a dot for decimals: for example 50.5, 51.8, 53.1. Use this when the lanes swap sides, the spacing is not the same everywhere, or you measured them.'
      },
      {
        key: 'sectors',
        group: 'sectors',
        label: 'Number of sectors',
        type: 'number',
        min: 0,
        max: 12,
        step: 1,
        optional: true,
        hint: 'Sector 1 starts at the timing line, and the sectors follow in the order the cars drive them. When a race ends before every car has finished (the lead car finished, or the Race Director stopped it), the review before Finalize lets you say in which sector each car that did not finish was last seen: of two cars with the same laps, the one in the later sector ranks higher. Empty, 0 or 1 = no sectors.'
      },
      {
        key: 'sectorNames',
        group: 'sectors',
        label: 'Names of the sectors (optional)',
        type: 'text',
        optional: true,
        hint: 'One name per sector, in driving order, separated by commas: Start straight, Hairpin, Back straight. A sector without a name is called Sector 3 and so on.'
      },
      {
        key: 'targetLap',
        group: 'laps',
        label: 'Reference lap time',
        type: 'number',
        suffix: 'seconds',
        min: 0,
        optional: true,
        hint: 'A typical clean lap on this track, shown as the target line of the lap charts. It never rejects, slows or otherwise changes a measured lap. Leave empty when this track has no reference yet.'
      },
      {
        key: 'minLap',
        group: 'laps',
        label: 'Minimum lap time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A crossing sooner than this after the last one is ignored (faulty trigger).'
      },
      {
        key: 'maxLap',
        group: 'laps',
        label: 'Maximum lap time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A slower lap still counts as a lap, but not for best laps and records.'
      },
      {
        key: 'deslotTime',
        group: 'laps',
        label: 'Deslot time (seconds)',
        type: 'number',
        min: 0,
        optional: true,
        hint: 'A lap slower than this counts as a deslot in the car statistics. Empty or 0 = no automatic deslots.'
      },
      { key: 'picture', group: 'extras', label: 'Picture', type: 'image', optional: true },
      { key: 'notes', group: 'extras', label: 'Notes', type: 'longtext', optional: true }
    ]
  },
  slotcars: {
    label: 'Slot car',
    plural: 'Slotcars',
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
        ask: 'What is fitted, and how the race systems treat this car.',
        icon: 'gauge',
        groups: ['technical']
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
        ask: 'How often the car needs a look, the laps it has driven, and its best laps.',
        icon: 'garage',
        groups: ['stats']
      }
    ],
    groups: [
      { id: 'basics', title: 'Basics', note: 'Brand, manufacturer, model and scale', open: true },
      { id: 'technical', title: 'Technical details', note: 'Motor, tyres, gearing and weight', open: true },
      { id: 'pictures', title: 'Pictures', note: 'The main picture, and more pictures of the chassis and parts' },
      {
        id: 'stats',
        title: 'Statistics',
        note: 'The service interval, the services done, and the laps, mileage, wins and best laps counted from your races'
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
        hint: 'Label this car, for example GT3 or Prototype. Choose a class or create one here. Multi-Class setups list the classes used by your slotcars, then assign drivers to them. On Home, a driver can only choose a car in their assigned class.'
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
        hint: 'The number of laps after which this car needs servicing. Leave it empty for no service interval.'
      },
      {
        key: 'lapsDriven',
        group: 'stats',
        label: 'Laps Driven',
        type: 'number',
        min: 0,
        step: 1,
        default: 0,
        hint: 'Every lap saved with this car is counted from your races. You can also type the number yourself, for example for an old car that has driven laps already: it counts on from there. Laps Since Last Interval and the mileage do not change with it.'
      },
      {
        key: 'lapsSinceService',
        group: 'stats',
        label: 'Laps Since Last Interval',
        type: 'number',
        automatic: true,
        reset: true,
        hint: 'The laps saved with this car since it was last serviced. Press Reset when you have serviced the car: the count starts again at 0 (when you save).'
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
  drivers: {
    label: 'Driver',
    plural: 'Drivers',
    title: ['name'],
    image: 'avatar',
    card: ['nickname', 'callsign', 'flag'],
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'basics', title: 'Basics', note: 'Name, nickname and the three-letter callsign', open: true },
      { id: 'personal', title: 'Personal details', note: 'Date of birth and country flag', open: true },
      { id: 'avatar', title: 'Avatar', note: 'The picture on driver cards and timing screens' }
    ],
    // (2.4.0, SlotForgeRestyle.md "Driver Sheet") the form as a sheet with a rail; its record from the saved results goes on top
    rail: [
      {
        id: 'basics',
        title: 'The driver',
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
        ask: 'The picture on driver cards and timing screens.',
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
        hint: 'The colour of this driver on their card and helmet in the Database.'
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
        label: 'Default racing class (physical racing)',
        type: 'ref',
        ref: 'raceclasses',
        hint: 'Used by Multi-Class Systems that assign classes by driver.'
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
  racesetups: {
    label: 'Race setup',
    plural: 'Race setups',
    title: ['name'],
    extra: false,
    linked: false,
    // short list view, and grid cards that show the picture of the setup's track ('@limit' = laps or time, worked out by the screen)
    list: ['name', 'track', 'sessionType', '@limit'],
    card: ['sessionType', 'track', '@limit'],
    imageFrom: 'track',
    // The form shows the fields in these collapsible groups, in this order (a field says which group it is in); a group whose fields are all hidden is hidden too.
    groups: [
      { id: 'session', title: 'Session', note: 'Name, kind of session and track', open: true, bare: true },
      { id: 'length', title: 'Length', note: 'When the race is over, and who wins', open: true },
      { id: 'rounds', title: 'Rounds', note: 'How many rounds, how long each is, and who drives which lane', open: true },
      { id: 'heats', title: 'Heats', note: 'Who races, how the heats are planned and when they start', open: true },
      { id: 'scoring', title: 'Points and finals', note: 'How the heats are added up, and the finals after them', open: true },
      { id: 'lights', title: 'Start lights', note: 'All five on, then out after a random wait between these two times', open: true },
      {
        id: 'start',
        title: 'The first lap and a red flag',
        note: 'What the first lap counts as, and what happens when the race is stopped',
        open: true
      },
      { id: 'call', title: 'Track Call', note: 'What happens when a driver presses the call button, and the track power then', open: true },
      { id: 'rules', title: 'Race systems', note: 'Penalties, classes and plugin rules' },
      { id: 'screens', title: 'Screen and sound', note: 'Timing Page layouts and the Audio Set' },
      { id: 'trackmate', title: 'Timing hardware', note: 'Track power at the start; Track Call is set in Start and flags' }
    ],
    // The form of a race setup has a rail (1.71.0, renderer/railform.js): the sections that the person sees, in this order. A section is made of one or more of the groups above. ask: what the section answers, shown while it is open; icon: the picture on its row; open: open when the form opens;
    // optional: it is listed under "Only if you need it". Nothing here changes where a setting is stored: a setting still says which group it is in.
    rail: [
      {
        id: 'race',
        title: 'The race',
        ask: 'What kind of race, where, and how long?',
        icon: 'racesetups',
        open: true,
        groups: ['session', 'length']
      },
      {
        id: 'rounds',
        title: 'Rounds',
        ask: 'How many rounds, how long is each, and who drives which lane?',
        icon: 'layers',
        open: true,
        groups: ['rounds']
      },
      {
        id: 'heats',
        title: 'Heats',
        ask: 'Who races together, and how are the heats added up?',
        icon: 'layers',
        open: true,
        groups: ['heats', 'scoring']
      },
      {
        id: 'start',
        title: 'Start and flags',
        ask: 'How does the race start, and what do a red flag and Track Call do?',
        icon: 'board',
        open: true,
        groups: ['lights', 'start', 'call']
      },
      {
        id: 'rules',
        title: 'Race systems',
        ask: 'Which penalties, classes and plugin rules does this race use?',
        icon: 'shield',
        groups: ['rules']
      },
      { id: 'screens', title: 'Screen and sound', ask: 'What do the race screens show and say?', icon: 'screen', groups: ['screens'] },
      {
        id: 'advanced',
        title: 'Timing hardware',
        ask: 'Track power at the start.',
        icon: 'sliders',
        optional: true,
        groups: ['trackmate']
      }
    ],
    // showIf: the field is shown when ANY listed condition matches (each condition: all its keys match).
    fields: [
      { key: 'name', group: 'session', label: 'Name', type: 'text', placeholder: 'Name this race setup' },
      // (2.7.1) Qualy Shootout: qualifying in rounds (renderer/heats/shootout.ts)
      {
        key: 'shootRounds',
        group: 'rounds',
        label: 'Minutes of each round',
        ui: 'boxes',
        boxWord: 'round',
        type: 'numberlist',
        default: '5, 5, 3',
        showIf: [{ sessionType: ['shootout'] }],
        hint: "One box for each round, the first round first: 5, 5, 3 is three rounds, the last one of three minutes. Use + and - to add or take away a round (up to 10). Each round is a timed qualifying: a car finishes the lap it is on when the time is up. Each driver's fastest lap of all rounds counts."
      },
      {
        key: 'shootLanes',
        group: 'rounds',
        label: 'Lanes',
        ui: 'seg',
        type: 'select',
        default: 'rotate',
        options: [
          ['keep', 'Every driver keeps a lane'],
          ['rotate', 'Lanes rotate every round']
        ],
        showIf: [{ sessionType: ['shootout'] }],
        hint: 'Rotate: every round the drivers move one lane on, so on 2 lanes every driver drives each lane equally often with 2, 4 or 6 rounds. With more drivers than lanes, every round runs in groups (6 drivers on 2 lanes: 3 groups a round).'
      },
      {
        key: 'shootBreak',
        group: 'rounds',
        label: 'Break between rounds (seconds)',
        type: 'number',
        default: 120,
        min: 0,
        showIf: [{ sessionType: ['shootout'] }],
        hint: 'After a round the race screen shows the next round, its lanes and the times so far, and counts down. 0 is no break timer: the next round waits until you press Start. Start (or Space) always starts the next round at once.'
      },
      {
        key: 'shootBreakAuto',
        group: 'rounds',
        label: 'The start lights begin by themselves when the break is over',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: [{ sessionType: ['shootout'] }],
        hint: 'Off: you press Start for the next round. Only used when there is a break (above).'
      },
      {
        key: 'sessionType',
        group: 'session',
        label: 'Session type',
        ask: 'Kind of session',
        ui: 'kind',
        type: 'select',
        default: 'race',
        options: [
          ['practice', 'Free practice'],
          ['qualifying', 'Qualifying'],
          ['shootout', 'Qualy Shootout'],
          ['race', 'Race'],
          ['heats', 'Heat-based race'],
          ['solo', 'Solo']
        ],
        hint: 'Each kind shows only its own settings. Heats are races too, raced in heats.'
      },
      {
        key: 'track',
        group: 'session',
        label: 'Track',
        type: 'ref',
        ref: 'tracks',
        featured: true,
        hint: 'Its lanes are the lanes of the race.'
      },
      {
        key: 'soloSwitch',
        group: 'session',
        label: 'Which lane the car is on',
        ui: 'seg',
        type: 'select',
        default: 'button',
        options: [
          ['button', 'Switch lane button'],
          ['auto', 'By itself']
        ],
        showIf: [{ sessionType: ['solo'] }],
        hint: 'Solo: one driver and one car, on any lane. Switch lane button: you press it when you move the car (the Track Call button, Tab, or Switch lane on the race page). By itself: the lane whose sensor sees the car (the button still works). A lap never runs across a switch: the first crossing on the new lane starts a new lap.'
      },
      {
        key: 'rotation',
        group: 'heats',
        label: 'Rotation setup',
        type: 'ref',
        ref: 'rotationsetups',
        blank: 'None: plan the heats from the settings below',
        showIf: HEATED(),
        hint: 'A heat plan that you made yourself in Race Setup > Rotation Setups: which participant races in which heat and in which lane. With one chosen, the settings that plan the heats (up to "Who races together") are not used. Everything about how the result is counted still is.'
      },
      {
        key: 'participants',
        group: 'heats',
        label: 'The heats are raced by',
        ui: 'seg',
        type: 'select',
        default: 'drivers',
        options: [
          ['drivers', 'Drivers'],
          ['teams', 'Teams']
        ],
        showIf: [{ sessionType: ['heats'], rotation: [''] }],
        hint: 'Teams are made under Database > Teams. On Home you choose a team and a car for every team, and the drivers of a team take turns, one driver in every heat. With a rotation setup the rotation says whether the participants are drivers or teams.'
      },
      {
        key: 'heatCars',
        group: 'heats',
        label: 'The cars',
        ui: 'cards',
        type: 'select',
        default: 'driver',
        options: [
          ['driver', 'Every driver brings a car', 'Each driver races their own car, on every lane.'],
          [
            'lanes',
            'Swap Seats',
            'Each lane has its own car, and it stays there. The drivers move from lane to lane, so they drive every car.'
          ]
        ],
        showIf: [{ sessionType: ['heats'] }],
        hint: 'Swap Seats: you choose the car of every lane on Home, and the drivers have no car of their own. With "Every lane once" every driver drives every car once. Not with a Multi-Class System or virtual rivals.'
      },
      {
        key: 'teamDriver',
        group: 'heats',
        label: 'Which driver of a team drives a heat',
        ui: 'seg',
        type: 'select',
        default: 'order',
        options: [
          ['order', 'In turn'],
          ['random', 'By lot'],
          ['chosen', 'I choose']
        ],
        showIf: HEATED(),
        hint: 'In turn follows the order of the team in the database. By lot picks the driver who drove the fewest heats. I choose lets you pick before every heat (the next one in turn is suggested). Only used when the participants are teams.'
      },
      {
        key: 'heatPlan',
        group: 'heats',
        label: 'How the heats are planned',
        ui: 'cards',
        type: 'select',
        default: 'manual',
        options: [
          ['manual', 'A number I choose', 'You set how many heats there are.'],
          ['perdriver', 'Same for every driver', 'You set how many heats each driver races.'],
          ['roundrobin', 'Everyone meets everyone', 'Round robin: every pair of drivers races together.'],
          ['rotation', 'Every lane once', 'Every driver races once in every lane.']
        ],
        showIf: HEATED({ rotation: [''] }),
        hint: 'The plan is shown on the Home tab before you start, and that is the plan that is raced.'
      },
      {
        key: 'heats',
        group: 'heats',
        label: 'Number of heats',
        type: 'number',
        default: 3,
        showIf: HEATED({ rotation: [''], heatPlan: ['manual'] }),
        hint: 'The drivers are spread over the heats, so every driver races about the same number of heats: if the heats do not divide evenly over the drivers, some drivers race one heat more (the Home tab shows who).'
      },
      {
        key: 'heatsEach',
        group: 'heats',
        label: 'Heats per driver',
        type: 'number',
        default: 3,
        min: 1,
        showIf: HEATED({ rotation: [''], heatPlan: ['perdriver'] }),
        hint: 'Every driver races exactly this many heats. The number of heats follows: with 7 drivers on 4 lanes and 3 heats each there are 6 heats (21 places), some of them with one car fewer.'
      },
      {
        key: 'heatEven',
        group: 'heats',
        label: 'Give everyone the same number of heats',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED({ rotation: [''], heatPlan: ['roundrobin'] }),
        hint: 'Off: the fewest heats that make every pair meet. A round robin often gives some drivers one heat more than others, and the overall result adds the heats up. On adds a few heats until everyone has raced as many as the busiest driver.'
      },
      {
        key: 'heatSeeding',
        group: 'heats',
        label: 'Who races together',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'random',
        options: [
          ['random', 'Shuffled'],
          ['mixed', 'Mixed fast and slow'],
          ['speed', 'Fastest together, best heat last']
        ],
        showIf: HEATED({ rotation: [''], heatPlan: ['manual', 'perdriver'] }),
        hint: 'Mixed fast and slow and Fastest together use the latest qualifying on this track (Home tells you when there is none: then the drivers are shuffled). Drivers who did not take part come last. Round robin and lane rotation always shuffle.'
      },
      {
        key: 'breakSeconds',
        group: 'heats',
        label: 'Break between heats (seconds)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED(),
        hint: 'After a heat the race waits this long before the next heat can start, and counts down on the race screen (the Race Info widget and the phone page show "next heat in 1:30"). 0 is no break timer: the race just waits until you press Start, as before. Start (or Space) always starts the next heat at once, also during the break.'
      },
      {
        key: 'breakAuto',
        group: 'heats',
        label: 'The start lights begin by themselves when the break is over',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED(),
        hint: 'Off: you press Start for the next heat. Only used when there is a break (above). On runs the same start as pressing Start: the pre-race call (if the race has an audio set) and the lights. Stop still ends the race.'
      },
      {
        key: 'raceBy',
        group: 'length',
        label: 'The race is over after',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['time', 'Time'],
          ['distance', 'Distance']
        ],
        showIf: [{ sessionType: ['race'] }],
        hint: 'Time: every car finishes on its next crossing of the line after the time is up (that lap still counts), and the most laps wins (with equal laps, the lowest total time). Distance needs the lane lengths of the track (Database > Tracks): a car in a shorter lane drives more laps.'
      },
      {
        key: 'heatBy',
        group: 'length',
        label: 'Each heat is over after',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['time', 'Time'],
          ['distance', 'Distance']
        ],
        showIf: HEATED(),
        hint: 'Time: every heat runs for the same time. Distance needs the lane lengths of the track (Database > Tracks): a car in a shorter lane drives more laps.'
      },
      {
        key: 'laps',
        group: 'length',
        label: 'Number of laps',
        type: 'number',
        default: 10,
        showIf: [{ sessionType: ['race'], raceBy: ['laps', ''] }, ...HEATED({ heatBy: ['laps'] })]
      },
      {
        key: 'distance',
        group: 'length',
        label: 'Distance of the race (metres)',
        labelFt: 'Distance of the race (feet)',
        unit: 'm',
        type: 'number',
        default: 100,
        min: 1,
        showIf: DIST(),
        hint: 'What every car drives (in a heat race: every heat). The laps follow from the length of the lane: a lane of 10 m drives 10 laps for 100 m. The race ends for a car at the line it crosses after it has driven the distance.'
      },
      {
        key: 'distanceMode',
        group: 'length',
        label: 'The lanes drive',
        type: 'select',
        default: 'same',
        showIf: DIST(),
        options: [
          ['same', 'The same distance (a shorter lane drives more laps)'],
          ['laps', 'The same number of laps (from the distance and the track length)'],
          ['manual', 'A distance I set for each lane']
        ],
        hint: 'The same distance: the fairest, because the lanes of a track are never exactly as long. The same number of laps: every lane drives the laps that the distance takes on a lane of the track length, so a longer lane drives a little further. A distance for each lane: you type them below.'
      },
      {
        key: 'laneDistances',
        group: 'length',
        label: 'Distance of every lane (metres), lane 1 first',
        labelFt: 'Distance of every lane (feet), lane 1 first',
        unit: 'm',
        type: 'numberlist',
        default: '',
        optional: true,
        showIf: DIST({ distanceMode: ['manual'] }),
        hint: 'For instance 100, 105, 110. A lane without a distance here drives the distance of the race above.'
      },
      {
        key: 'distanceRound',
        group: 'length',
        label: 'A distance that is not a whole number of laps',
        type: 'select',
        default: 'up',
        showIf: DIST(),
        options: [
          ['up', 'Drive on to the line after it (at least the distance)'],
          ['nearest', 'Round to the nearest lap (a little more or less than the distance)']
        ],
        hint: 'A car is only seen when it crosses the line, so it drives whole laps. At least the distance: 100 m on a lane of 10.5 m is 10 laps (105 m). The nearest lap: 9.52 laps is 10 laps, and 9.4 laps is 9.'
      },
      {
        key: 'distanceMax',
        group: 'length',
        label: 'The race may take at most (minutes, 0 = no limit)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: DIST(),
        hint: 'A safety net: when the time is up every car finishes at its next crossing of the line, and the cars are ranked by the distance they have driven. 0 means the race lasts until the distance is driven.'
      },
      {
        key: 'duration',
        group: 'length',
        label: 'Duration (minutes)',
        type: 'number',
        default: 5,
        showIf: [{ sessionType: ['qualifying'] }, { sessionType: ['race'], raceBy: ['time'] }, ...HEATED({ heatBy: ['time'] })]
      },
      {
        key: 'compareBy',
        group: 'length',
        label: 'Cars are compared by',
        ui: 'seg',
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Laps'],
          ['distance', 'Distance']
        ],
        showIf: [{ sessionType: ['race'], raceBy: ['time'] }, ...HEATED({ heatBy: ['time'] })],
        hint: 'Laps: the car with the most laps wins. Distance: the car that drove the furthest wins (laps times the length of the lane, so every lane needs a length in the Database), which is fair when the lanes differ. With the same laps or distance, the shortest time wins.'
      },
      {
        key: 'endRule',
        group: 'length',
        label: 'The race ends',
        ui: 'seg',
        full: true,
        type: 'select',
        default: 'all',
        options: [
          ['all', 'When every car has finished'],
          ['leader', 'When the leader has finished']
        ],
        showIf: [{ sessionType: ['race'], raceBy: ['laps', 'distance', ''] }, ...HEATED({ heatBy: ['laps', 'distance'] })]
      },
      {
        key: 'resultBy',
        group: 'scoring',
        label: 'The overall winner is',
        ui: 'cards',
        offer: ['points', 'laps', 'time'],
        type: 'select',
        default: 'laps',
        options: [
          ['laps', 'Most laps', 'The total laps over the heats that count.'],
          ['points', 'Most points', 'Points for the position in every heat.'],
          ['time', 'Lowest total time', 'The shortest time over the heats that count (for the laps or the distance of the heats).']
        ],
        showIf: HEATED({ heatBy: ['laps', 'distance', ''] }),
        hint: 'Lowest total time is for the laps or the distance of the heats (the winner of a heat is the first to finish); a heat that is not finished ranks below the finished ones, by laps. Most laps is not for heats by distance: choose total time or points. How the heats are added up, and what decides a tie, is set below.'
      },
      {
        key: 'resultByTime',
        group: 'scoring',
        label: 'The overall winner is',
        ui: 'cards',
        offer: ['points', 'lapstime', 'laps'],
        type: 'select',
        default: 'lapstime',
        options: [
          [
            'lapstime',
            'Most laps, then total time',
            'The most laps (or the furthest distance) over the heats; with equal laps, the lowest total time.'
          ],
          ['laps', 'Most laps', 'Only the laps count. A tie is decided by the setting below.'],
          ['points', 'Most points', 'Points for the position in every heat.']
        ],
        showIf: HEATED({ heatBy: ['time'] }),
        hint: 'Heats of a set time. The driver with the most laps (or the furthest distance) over the heats wins, and only when those are equal does the lowest total time decide. Most points: every heat gives points for the position. A tie in Most laps is decided by the setting A tie is decided by. How the heats are added up is set below.'
      },
      {
        key: 'unfinished',
        group: 'scoring',
        label: 'A heat that is not finished',
        type: 'select',
        default: 'below',
        options: [
          ['below', 'The driver ranks below the drivers who finished (by laps)'],
          ['estimate', 'The finish time is estimated from the average lap of the driver']
        ],
        showIf: HEATED({ heatBy: ['laps'], resultBy: ['time'] }),
        hint: 'A heat can end before every car has finished its laps (the race ends when the lead car finishes, or you stop it). Ranks below: a driver who did not finish every heat that counts is ranked after those who did, by laps. Estimated: the time the driver still needed is the laps that were left at their own average lap, and that estimated time counts like any other (it is marked as an estimate). A car without a lap, that ran out of fuel or that is disqualified has no estimate and ranks below.'
      },
      {
        key: 'points',
        group: 'scoring',
        label: 'Points per position',
        ui: 'boxes',
        type: 'numberlist',
        default: '10, 8, 6, 5, 4, 3, 2, 1',
        showIf: [
          ...HEATED({ heatBy: ['laps', 'distance', ''], resultBy: ['points'] }),
          ...HEATED({ heatBy: ['time'], resultByTime: ['points'] })
        ],
        hint: 'One box for each position, 1st first. For example 10, 8, 6 gives the winner of a heat 10 points, the second 8 and the third 6. Positions further down get nothing. Use + and - to add or take away a position.'
      },
      {
        key: 'fastestBonus',
        group: 'scoring',
        label: 'Bonus points for the fastest lap of a heat',
        type: 'number',
        default: 0,
        min: 0,
        showIf: [
          ...HEATED({ heatBy: ['laps', 'distance', ''], resultBy: ['points'] }),
          ...HEATED({ heatBy: ['time'], resultByTime: ['points'] })
        ],
        hint: 'The driver with the fastest lap of a heat gets these extra points in that heat (0 is no bonus). The bonus is part of the points of the heat, so it also counts when you drop the worst heat or count only the best heats.'
      },
      {
        key: 'countBy',
        group: 'scoring',
        label: 'How the heats are added up',
        ui: 'seg',
        type: 'select',
        default: 'total',
        options: [
          ['total', 'Total'],
          ['average', 'Average'],
          ['best', 'Best heats']
        ],
        showIf: HEATED(),
        hint: 'Total: a driver who races a heat more has an advantage. Average is fair when drivers race a different number of heats (the Home tab shows when they do). Best heats: every driver counts the best few of their heats (you choose how many below), so a bad heat does not matter.'
      },
      {
        key: 'bestHeats',
        group: 'scoring',
        label: 'Heats that count',
        type: 'number',
        default: 2,
        min: 1,
        showIf: HEATED({ countBy: ['best'] }),
        hint: 'The best heats of every driver that count: the best by laps (or by points, for a result by points). A driver who raced fewer heats than this has them all counted, which is less than the others.'
      },
      {
        key: 'dropWorst',
        group: 'scoring',
        label: 'Drop the worst heat',
        ask: 'Drop the worst heat of every driver',
        ui: 'switch',
        on: 'yes',
        type: 'select',
        default: 'no',
        options: [
          ['no', 'No'],
          ['yes', 'Yes']
        ],
        showIf: HEATED(),
        hint: 'Off: every heat counts. On takes away the worst heat of every driver who raced at least two heats, before the rest is counted. A worse heat is one with fewer laps (or fewer points). It is fairest when everybody races the same number of heats.'
      },
      {
        key: 'tieBreak',
        group: 'scoring',
        label: 'A tie is decided by',
        type: 'select',
        default: 'default',
        options: [
          ['default', 'The other measure (laps or points), then the fastest lap'],
          ['bestlap', 'The fastest lap first'],
          ['wins', 'The most heat wins first'],
          ['time', 'The lowest total time first']
        ],
        showIf: HEATED(),
        hint: 'Drivers with the same result are put in this order. The lowest total time is the time of the heats that count, which is only fair for drivers who drove the same number of laps. If they are still equal, the other things follow in the order of the standard.'
      },
      {
        key: 'finals',
        group: 'scoring',
        label: 'Finals after the heats',
        ui: 'seg',
        type: 'select',
        default: 'none',
        options: [
          ['none', 'None'],
          ['a', 'A final'],
          ['ab', 'A and B final']
        ],
        showIf: HEATED(),
        hint: 'None: the heats are the race. After the last heat the best drivers race a final, with as many drivers as the track has lanes. A B final is the next group and is raced before the A final. The best-placed driver chooses a lane first. Who is in a final is only known after the heats, so the Home tab shows a note and no names.'
      },
      {
        key: 'finalMode',
        group: 'scoring',
        label: 'What the finals decide',
        type: 'select',
        default: 'places',
        options: [
          ['places', 'The finals decide the final places: the heat result only decides who is in which final'],
          ['added', 'The result of the final is added to the heat result']
        ],
        showIf: HEATED({ finals: ['a', 'ab'] }),
        hint: 'The first: the final A decides places 1 to 4 (or as many as the track has lanes), the B final the places after them, the others follow in the order of the heats. The second: what a driver scores in the final (laps, or points from the same list as a heat) is added to the result of the heats. It is not averaged and never dropped. In both cases the drivers of the A final stay above the drivers of the B final.'
      },
      {
        key: 'finalLaps',
        group: 'scoring',
        label: 'Laps in a final (0 = as many as a heat)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['laps'], finals: ['a', 'ab'] }),
        hint: 'Every final has this many laps. 0 is the same number of laps as a heat.'
      },
      {
        key: 'finalDuration',
        group: 'scoring',
        label: 'Duration of a final in minutes (0 = as long as a heat)',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['time'], finals: ['a', 'ab'] }),
        hint: 'Every final runs this long. 0 is the same time as a heat.'
      },
      {
        key: 'finalDistance',
        group: 'scoring',
        label: 'Distance of a final (metres, 0 = the same as a heat)',
        labelFt: 'Distance of a final (feet, 0 = the same as a heat)',
        unit: 'm',
        type: 'number',
        default: 0,
        min: 0,
        showIf: HEATED({ heatBy: ['distance'], finals: ['a', 'ab'] }),
        hint: 'Every final drives this distance, in the way the lanes drive it in a heat. 0 is the same distance as a heat.'
      },
      {
        key: 'lightsMin',
        group: 'lights',
        label: 'Out after at least (seconds)',
        type: 'number',
        default: 1,
        showIf: RACING,
        hint: 'After the start the lights follow the flags: green, yellow, red.'
      },
      {
        key: 'lightsMax',
        group: 'lights',
        label: 'Out after at most (seconds)',
        type: 'number',
        default: 5,
        showIf: RACING,
        hint: 'A new random wait between the two, every start.'
      },
      {
        key: 'redFlagSeconds',
        group: 'start',
        label: 'Time added per car after a red flag (seconds)',
        type: 'number',
        default: 0,
        min: 0,
        max: 3600,
        showIf: RACING,
        hint: 'Always on: a lap interrupted by Red still counts for race distance and order, but is automatically invalid and cannot count as a Personal Best or Track Record. Set an optional number of seconds to add to every active car’s result when Red is called. Measured lap times and the race-duration clock stay unchanged. 0 adds no time.'
      },
      {
        key: 'restartAfterRed',
        group: 'start',
        label: 'After a red flag',
        type: 'select',
        default: 'countdown',
        options: [
          ['resume', 'Start immediately'],
          ['countdown', 'Countdown Timer']
        ],
        showIf: RACING
      },
      {
        key: 'firstLap',
        group: 'start',
        label: 'The first lap',
        type: 'select',
        default: 'skip',
        options: [
          ['skip', 'Formation Lap — starts timing only'],
          ['count', 'First Trigger counts as a lap']
        ],
        showIf: RACING
      },
      {
        key: 'pitHold',
        group: 'rules',
        label: 'Sensor must be blocked for this long to start a pit stop (seconds)',
        type: 'number',
        default: 2,
        min: 0,
        showIf: RACING,
        hint: 'A car serves a Drivethrough or Stop-and-Go penalty by standing on the sensor. This prevents a passing car from being mistaken for a pit stop.'
      },
      {
        key: 'trackCallAction',
        group: 'call',
        label: 'When a driver presses the call button',
        type: 'select',
        default: 'yellowred',
        options: [
          ['yellowred', 'Yellow, then Red'],
          ['yellow', 'Yellow flag'],
          ['red', 'Red flag'],
          ['power', 'Track power'],
          ['none', 'Disabled']
        ],
        hint: 'This applies to the Trackmate and Arduino Track Call buttons, and the central call of a SlotForge Mega, Nano or Uno. Yellow, then Red uses a second press within the window below.'
      },
      {
        key: 'trackCallYellowPower',
        group: 'call',
        label: 'Track power during Yellow',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: [{ trackCallAction: ['yellow', 'yellowred'] }]
      },
      {
        key: 'trackCallRedPower',
        group: 'call',
        label: 'Track power during Red',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        showIf: [{ trackCallAction: ['red', 'yellowred'] }]
      },
      {
        key: 'trackcallWindow',
        group: 'call',
        label: 'Yellow then Red — second-press window (seconds)',
        type: 'number',
        default: 3,
        min: 0.1,
        showIf: [{ trackCallAction: ['yellowred'] }]
      },
      {
        key: 'penaltySystem',
        group: 'rules',
        label: 'Penalty System',
        type: 'ref',
        ref: 'penaltysystems',
        blank: 'No penalties',
        tone: 'penalty',
        showIf: RACING
      },
      {
        key: 'multiClass',
        group: 'rules',
        label: 'Multi-Class System',
        type: 'ref',
        ref: 'multiclasssystems',
        blank: 'Off — one overall classification',
        showIf: RACING,
        hint: 'Separate class positions and points alongside the overall race. Assign each entry on Home. Locked while racing.'
      },
      {
        key: 'rulePlugin',
        group: 'rules',
        showIf: RACING,
        label: 'Plugin race rules',
        type: 'select',
        default: '',
        options: [['', 'None — built-in race rules']],
        hint: 'Optional installed rule plugin. Configure and start it in App Settings → Plugins. Its lap-time consequences and competition-point bonus are frozen before racing. These rules cannot be switched during a race.'
      },
      { key: 'layout', group: 'screens', label: 'Timing Page/Race Screen — Main', type: 'ref', ref: 'layouts', blank: 'Default layout' },
      {
        key: 'layout2',
        group: 'screens',
        label: 'Timing Page/Race Screen — Second Display',
        type: 'ref',
        ref: 'layouts',
        blank: 'Same as main screen'
      },
      { key: 'audioSet', group: 'screens', label: 'Audio Set (announcements)', type: 'ref', ref: 'audiosets', blank: 'No audio' },
      {
        key: 'startPower',
        group: 'trackmate',
        label: 'Track power when a race starts (Trackmate relay)',
        ask: 'The track has power while the start lights count down',
        ui: 'switch',
        on: 'on',
        type: 'select',
        default: 'on',
        options: [
          ['on', 'On'],
          ['off', 'Off']
        ],
        hint: 'Off: the power comes on when the lights go out.'
      },
      {
        key: 'trackCallSummary',
        group: 'trackmate',
        label: 'Track Call Button',
        type: 'trackcallsummary',
        transient: true,
        hint: 'Set its behaviour in Race Settings. The same setting is used by Trackmate and the SlotForge boards.'
      }
      // (retired in 1.1.0 with the old SlotForge Nano / Uno sketch: the 'box' group is not in the form; these keys stay so saved setups keep their values)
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
  sessions: { label: 'Session', plural: 'Sessions', title: ['setupName'], internal: true, fields: [] },
  laps: { label: 'Lap', plural: 'Laps', title: ['lapNumber'], internal: true, fields: [] }
};
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
