// Made by tools/types-from-schema.cts from schema.js: do not change it by hand (run node tools/types-from-schema.cts after a change of schema.js).
// The records of the database, as they are stored (docs/typescript-plan.md, phase 1). Global types: SF.Slotcar, SF.Driver, ...
declare namespace SF {
  /** a number, or the text of one as a form kept it; empty when it is not set */
  type Num = number | string;
  /** what every record has */
  interface RecordBase {
    id: string;
    /** fields that schema.js does not list (statistics, looks, data of a later version): read them with a check */
    [extra: string]: unknown;
  }

  /** Strip (tracks) */
  interface Track extends RecordBase {
    /** Name */
    name?: string;
    /** Scale */
    scale?: string;
    /** Timed distance */
    timedFt?: "660" | "1000" | "1320" | "custom";
    /** Timed distance (scale feet) */
    customFt?: Num;
    /** Lanes */
    lanes?: Num;
    /** Beams on each lane */
    beamRoles?: string[];
    /** Prestage beam (mm from the stage beam) */
    posPrestage?: Num;
    /** Start beam (mm from the stage beam) */
    posStart?: Num;
    /** Guard beam (mm from the stage beam) */
    posGuard?: Num;
    /** 60 ft beam (mm from the stage beam) */
    posS60?: Num;
    /** 330 ft beam (mm from the stage beam) */
    posS330?: Num;
    /** 1/8 mile beam (mm from the stage beam) */
    posS660?: Num;
    /** 1000 ft beam (mm from the stage beam) */
    posS1000?: Num;
    /** Speed trap beam (mm from the stage beam) */
    posTrapIn?: Num;
    /** Finish beam (mm from the stage beam) */
    posFinish?: Num;
    /** Staging area (mm) */
    stagingMm?: Num;
    /** Shutdown (mm) */
    shutdownMm?: Num;
    /** Car length (mm) */
    carLengthMm?: Num;
    /** Surface */
    surface?: string;
    /** Track prep notes */
    prep?: string;
    /** Picture */
    picture?: string;
    /** Notes */
    notes?: string;
    /** (lap race, until WP5) */
    length?: Num;
    /** (lap race, until WP5) */
    laneModifier?: "none" | "bends" | "measured";
    /** (lap race, until WP5) */
    outsideLane?: "last" | "first";
    /** (lap race, until WP5) */
    laneSpacing?: Num;
    /** (lap race, until WP5) */
    netTurns?: Num;
    /** (lap race, until WP5) */
    laneLengths?: string;
    /** (lap race, until WP5) */
    sectors?: Num;
    /** (lap race, until WP5) */
    sectorNames?: string;
    /** (lap race, until WP5) */
    targetLap?: Num;
    /** (lap race, until WP5) */
    minLap?: Num;
    /** (lap race, until WP5) */
    maxLap?: Num;
    /** (lap race, until WP5) */
    deslotTime?: Num;
  }

  /** Car (slotcars) */
  interface Slotcar extends RecordBase {
    /** Race Class */
    raceClass?: string;
    /** Brand */
    brand?: string;
    /** Manufacturer */
    manufacturer?: string;
    /** Model */
    model?: string;
    /** Race number */
    number?: string;
    /** Body colour */
    colour?: string;
    /** Can it race? */
    availability?: "" | "Kept for one driver" | "Out for repair";
    /** Scale */
    scale?: string;
    /** Motor */
    motor?: string;
    /** Tyres */
    tyres?: string;
    /** Tyre compound */
    tyreCompound?: "H" | "M" | "S" | "SS" | "US" | "HS" | "SH" | "INT" | "W";
    /** Damage factor */
    damageFactor?: Num;
    /** Failure factor */
    failureFactor?: Num;
    /** Gearing */
    gearing?: string;
    /** Weight */
    weight?: string;
    /** Default dial-in (seconds) */
    dialIn?: Num;
    /** Class index (seconds) */
    classIndex?: Num;
    /** Tyre system */
    tyreSystem?: string;
    /** Tyre sets */
    tyreSets?: unknown;
    /** Main picture */
    picture?: string;
    /** More pictures (chassis, parts list…) */
    extraPictures?: unknown[];
    /** Service Interval */
    serviceInterval?: Num;
    /** Passes */
    lapsDriven?: Num;
    /** Passes since the last service */
    lapsSinceService?: Num;
    /** Last Serviced */
    serviceDate?: string;
    /** Services Done */
    servicesDone?: Num;
  }

  /** Racer (drivers) */
  interface Driver extends RecordBase {
    /** Name */
    name?: string;
    /** Nickname */
    nickname?: string;
    /** Callsign */
    callsign?: string;
    /** Colour */
    color?: string;
    /** Still racing? */
    retired?: "" | "retired";
    /** Default class */
    raceClass?: string;
    /** Date of birth */
    dateOfBirth?: string;
    /** Country flag */
    flag?: string;
    /** Avatar */
    avatar?: string;
  }

  /** Team (teams) */
  interface Team extends RecordBase {
    /** Default racing class */
    raceClass?: string;
    /** Team name */
    name?: string;
    /** Drivers of the team */
    drivers?: string[];
    /** Team picture */
    picture?: string;
  }

  /** Race setup (racesetups) */
  interface RaceSetup extends RecordBase {
    /** Name */
    name?: string;
    /** Session type */
    sessionType?: "testTune" | "qualifying" | "ladder" | "bracket" | "index" | "koth" | "match" | "proxy" | "program" | "practice" | "race" | "heats" | "shootout" | "solo" | "timed";
    /** Strip */
    track?: string;
    /** The program, in this order */
    programSteps?: string[];
    /** Qualifying sessions */
    qualifySessions?: Num;
    /** Field */
    fieldSize?: "auto" | "4" | "8" | "16" | "32";
    /** Dial-ins */
    dialsBy?: "racer" | "car";
    /** Best of */
    bestOf?: Num;
    /** Passes per car */
    proxyRuns?: Num;
    /** Track conditions */
    askConditions?: "yes" | "no";
    /** Rule profile */
    ruleProfile?: string;
    /** Classes that race */
    classes?: string[];
    /** Ladder template */
    ladderTemplate?: string;
    /** Series */
    series?: string;
    /** Tyre system */
    tyreSystem?: string;
    /** Track & weather */
    trackWeather?: string;
    /** Race screen — Main */
    layout?: string;
    /** Race screen — Second display */
    layout2?: string;
    /** Audio Set (announcements) */
    audioSet?: string;
    /** (lap race, until WP5) */
    shootRounds?: string;
    /** (lap race, until WP5) */
    shootLanes?: "keep" | "rotate";
    /** (lap race, until WP5) */
    shootBreak?: Num;
    /** (lap race, until WP5) */
    shootBreakAuto?: "no" | "yes";
    /** (lap race, until WP5) */
    soloSwitch?: "button" | "auto";
    /** (lap race, until WP5) */
    rotation?: string;
    /** (lap race, until WP5) */
    participants?: "drivers" | "teams";
    /** (lap race, until WP5) */
    heatCars?: "driver" | "lanes";
    /** (lap race, until WP5) */
    teamDriver?: "order" | "random" | "chosen";
    /** (lap race, until WP5) */
    heatPlan?: "manual" | "perdriver" | "roundrobin" | "rotation";
    /** (lap race, until WP5) */
    heats?: Num;
    /** (lap race, until WP5) */
    heatsEach?: Num;
    /** (lap race, until WP5) */
    heatEven?: "no" | "yes" | true | false;
    /** (lap race, until WP5) */
    heatSeeding?: "random" | "mixed" | "speed";
    /** (lap race, until WP5) */
    breakSeconds?: Num;
    /** (lap race, until WP5) */
    breakAuto?: "no" | "yes" | true | false;
    /** (lap race, until WP5) */
    raceBy?: "laps" | "time" | "distance";
    /** (lap race, until WP5) */
    heatBy?: "laps" | "time" | "distance";
    /** (lap race, until WP5) */
    laps?: Num;
    /** (lap race, until WP5) */
    distance?: Num;
    /** (lap race, until WP5) */
    distanceMode?: "same" | "laps" | "manual";
    /** (lap race, until WP5) */
    laneDistances?: string;
    /** (lap race, until WP5) */
    distanceRound?: "up" | "nearest";
    /** (lap race, until WP5) */
    distanceMax?: Num;
    /** (lap race, until WP5) */
    duration?: Num;
    /** (lap race, until WP5) */
    compareBy?: "laps" | "distance";
    /** (lap race, until WP5) */
    endRule?: "all" | "leader";
    /** (lap race, until WP5) */
    resultBy?: "laps" | "points" | "time";
    /** (lap race, until WP5) */
    resultByTime?: "lapstime" | "laps" | "points";
    /** (lap race, until WP5) */
    unfinished?: "below" | "estimate";
    /** (lap race, until WP5) */
    points?: string;
    /** (lap race, until WP5) */
    fastestBonus?: Num;
    /** (lap race, until WP5) */
    countBy?: "total" | "average" | "best";
    /** (lap race, until WP5) */
    bestHeats?: Num;
    /** (lap race, until WP5) */
    dropWorst?: "no" | "yes" | true | false;
    /** (lap race, until WP5) */
    tieBreak?: "default" | "bestlap" | "wins" | "time";
    /** (lap race, until WP5) */
    finals?: "none" | "a" | "ab";
    /** (lap race, until WP5) */
    finalMode?: "places" | "added";
    /** (lap race, until WP5) */
    finalLaps?: Num;
    /** (lap race, until WP5) */
    finalDuration?: Num;
    /** (lap race, until WP5) */
    finalDistance?: Num;
    /** (lap race, until WP5) */
    lightsMin?: Num;
    /** (lap race, until WP5) */
    lightsMax?: Num;
    /** (lap race, until WP5) */
    redFlagSeconds?: Num;
    /** (lap race, until WP5) */
    restartAfterRed?: "resume" | "countdown";
    /** (lap race, until WP5) */
    firstLap?: "skip" | "count";
    /** (lap race, until WP5) */
    pitHold?: Num;
    /** (lap race, until WP5) */
    trackCallAction?: "yellowred" | "yellow" | "red" | "power" | "none";
    /** (lap race, until WP5) */
    trackCallYellowPower?: "on" | "off";
    /** (lap race, until WP5) */
    trackCallRedPower?: "on" | "off";
    /** (lap race, until WP5) */
    trackcallWindow?: Num;
    /** (lap race, until WP5) */
    penaltySystem?: string;
    /** (lap race, until WP5) */
    multiClass?: string;
    /** (lap race, until WP5) */
    rulePlugin?: string;
    /** (lap race, until WP5) */
    startPower?: "on" | "off";
    /** (lap race, until WP5) */
    trackCallSummary?: unknown;
  }

  /** Penalty system (penaltysystems) */
  interface PenaltySystem extends RecordBase {
    /** Name */
    name?: string;
    /** Point consequences */
    ruleMode?: "time" | "laps" | "pit" | "custom";
    /** Penalty ladder */
    rules?: unknown;
    /** Special penalties */
    types?: unknown;
    /** Disqualify at a point limit */
    dqOn?: "off" | "on";
    /** Disqualify at this many points */
    dqPoints?: Num;
    /** Disqualify if a mandatory penalty stop is unserved at the finish */
    dqUnserved?: "off" | "on";
  }

  /** Layout (layouts) */
  interface Layout extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Racing class (raceclasses) */
  interface RaceClass extends RecordBase {
    /** Class name */
    name?: string;
    /** Class colour */
    color?: string;
    /** Class index (seconds) */
    indexEt?: Num;
    /** Dial-in rule */
    dialRule?: "" | "atIndex" | "notUnder";
    /** Minimum weight (g) */
    minWeight?: Num;
    /** Class icon */
    icon?: "car" | "driver" | "layers" | "none" | "racesetups";
  }

  /** Multi-Class System (multiclasssystems) */
  interface MultiClassSystem extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Audio set (audiosets) */
  interface AudioSet extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Custom widget (customwidgets) */
  interface CustomWidget extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Image set (imagesets) */
  interface ImageSet extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Rotation setup (rotationsetups) */
  interface RotationSetup extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Championship (championships) */
  interface Championship extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Chart design (chartdesigns) */
  interface ChartDesign extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Row design (rowdesigns) */
  interface RowDesign extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Car make logo (carmakers) */
  interface CarMaker extends RecordBase {
    /** Car make */
    name?: string;
    /** Logo */
    logo?: string;
  }

  /** Rule profile (dragprofiles) */
  interface RuleProfileRecord extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Tyre system (tyresystems) */
  interface TyreSystem extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Track & weather (trackweather) */
  interface TrackWeather extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Series (dragseries) */
  interface DragSeries extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Ladder template (laddertemplates) */
  interface LadderTemplate extends RecordBase {
    /** Name */
    name?: string;
  }

  /** Event (dragevents) */
  interface DragEventRecord extends RecordBase {
    /** Name */
    name?: string;
  }

  /** the kinds of record by the name the database uses (api.list('slotcars') gives SF.Records['slotcars'][]) */
  interface Records {
    tracks: Track;
    slotcars: Slotcar;
    drivers: Driver;
    teams: Team;
    racesetups: RaceSetup;
    penaltysystems: PenaltySystem;
    layouts: Layout;
    raceclasses: RaceClass;
    multiclasssystems: MultiClassSystem;
    audiosets: AudioSet;
    customwidgets: CustomWidget;
    imagesets: ImageSet;
    rotationsetups: RotationSetup;
    championships: Championship;
    chartdesigns: ChartDesign;
    rowdesigns: RowDesign;
    carmakers: CarMaker;
    dragprofiles: RuleProfileRecord;
    tyresystems: TyreSystem;
    trackweather: TrackWeather;
    dragseries: DragSeries;
    laddertemplates: LadderTemplate;
    dragevents: DragEventRecord;
    sessions: Session;
    laps: Lap;
  }
  type Entity = keyof Records;
}
