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

  /** Track (tracks) */
  interface Track extends RecordBase {
    /** Name */
    name?: string;
    /** Number of lanes */
    lanes?: Num;
    /** Scale */
    scale?: string;
    /** Track Surface */
    surface?: string;
    /** Track length (metres) */
    length?: Num;
    /** Lane length modifier */
    laneModifier?: "none" | "bends" | "measured";
    /** The track length is that of */
    outsideLane?: "last" | "first";
    /** Distance between the lanes (millimetres, centre to centre) */
    laneSpacing?: Num;
    /** Full turns the track makes (left bends minus right bends) */
    netTurns?: Num;
    /** Length of every lane (metres), lane 1 first */
    laneLengths?: string;
    /** Number of sectors */
    sectors?: Num;
    /** Names of the sectors (optional) */
    sectorNames?: string;
    /** Reference lap time */
    targetLap?: Num;
    /** Minimum lap time (seconds) */
    minLap?: Num;
    /** Maximum lap time (seconds) */
    maxLap?: Num;
    /** Deslot time (seconds) */
    deslotTime?: Num;
    /** Picture */
    picture?: string;
    /** Notes */
    notes?: string;
  }

  /** Slot car (slotcars) */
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
    /** Main picture */
    picture?: string;
    /** More pictures (chassis, parts list…) */
    extraPictures?: unknown[];
    /** Service Interval */
    serviceInterval?: Num;
    /** Laps Driven */
    lapsDriven?: Num;
    /** Laps Since Last Interval */
    lapsSinceService?: Num;
    /** Last Serviced */
    serviceDate?: string;
    /** Services Done */
    servicesDone?: Num;
  }

  /** Driver (drivers) */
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
    /** Default racing class (physical racing) */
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
    /** Minutes of each round */
    shootRounds?: string;
    /** Lanes */
    shootLanes?: "keep" | "rotate";
    /** Break between rounds (seconds) */
    shootBreak?: Num;
    /** The start lights begin by themselves when the break is over */
    shootBreakAuto?: "no" | "yes";
    /** Session type */
    sessionType?: "practice" | "qualifying" | "shootout" | "race" | "heats" | "solo" | "timed";
    /** Track */
    track?: string;
    /** Which lane the car is on */
    soloSwitch?: "button" | "auto";
    /** Rotation setup */
    rotation?: string;
    /** The heats are raced by */
    participants?: "drivers" | "teams";
    /** The cars */
    heatCars?: "driver" | "lanes";
    /** Which driver of a team drives a heat */
    teamDriver?: "order" | "random" | "chosen";
    /** How the heats are planned */
    heatPlan?: "manual" | "perdriver" | "roundrobin" | "rotation";
    /** Number of heats */
    heats?: Num;
    /** Heats per driver */
    heatsEach?: Num;
    /** Give everyone the same number of heats */
    heatEven?: "no" | "yes" | true | false;
    /** Who races together */
    heatSeeding?: "random" | "mixed" | "speed";
    /** Break between heats (seconds) */
    breakSeconds?: Num;
    /** The start lights begin by themselves when the break is over */
    breakAuto?: "no" | "yes" | true | false;
    /** The race is over after */
    raceBy?: "laps" | "time" | "distance";
    /** Each heat is over after */
    heatBy?: "laps" | "time" | "distance";
    /** Number of laps */
    laps?: Num;
    /** Distance of the race (metres) */
    distance?: Num;
    /** The lanes drive */
    distanceMode?: "same" | "laps" | "manual";
    /** Distance of every lane (metres), lane 1 first */
    laneDistances?: string;
    /** A distance that is not a whole number of laps */
    distanceRound?: "up" | "nearest";
    /** The race may take at most (minutes, 0 = no limit) */
    distanceMax?: Num;
    /** Duration (minutes) */
    duration?: Num;
    /** Cars are compared by */
    compareBy?: "laps" | "distance";
    /** The race ends */
    endRule?: "all" | "leader";
    /** The overall winner is */
    resultBy?: "laps" | "points" | "time";
    /** The overall winner is */
    resultByTime?: "lapstime" | "laps" | "points";
    /** A heat that is not finished */
    unfinished?: "below" | "estimate";
    /** Points per position */
    points?: string;
    /** Bonus points for the fastest lap of a heat */
    fastestBonus?: Num;
    /** How the heats are added up */
    countBy?: "total" | "average" | "best";
    /** Heats that count */
    bestHeats?: Num;
    /** Drop the worst heat */
    dropWorst?: "no" | "yes" | true | false;
    /** A tie is decided by */
    tieBreak?: "default" | "bestlap" | "wins" | "time";
    /** Finals after the heats */
    finals?: "none" | "a" | "ab";
    /** What the finals decide */
    finalMode?: "places" | "added";
    /** Laps in a final (0 = as many as a heat) */
    finalLaps?: Num;
    /** Duration of a final in minutes (0 = as long as a heat) */
    finalDuration?: Num;
    /** Distance of a final (metres, 0 = the same as a heat) */
    finalDistance?: Num;
    /** Out after at least (seconds) */
    lightsMin?: Num;
    /** Out after at most (seconds) */
    lightsMax?: Num;
    /** Time added per car after a red flag (seconds) */
    redFlagSeconds?: Num;
    /** After a red flag */
    restartAfterRed?: "resume" | "countdown";
    /** The first lap */
    firstLap?: "skip" | "count";
    /** Sensor must be blocked for this long to start a pit stop (seconds) */
    pitHold?: Num;
    /** When a driver presses the call button */
    trackCallAction?: "yellowred" | "yellow" | "red" | "power" | "none";
    /** Track power during Yellow */
    trackCallYellowPower?: "on" | "off";
    /** Track power during Red */
    trackCallRedPower?: "on" | "off";
    /** Yellow then Red — second-press window (seconds) */
    trackcallWindow?: Num;
    /** Penalty System */
    penaltySystem?: string;
    /** Multi-Class System */
    multiClass?: string;
    /** Plugin race rules */
    rulePlugin?: "";
    /** Timing Page/Race Screen — Main */
    layout?: string;
    /** Timing Page/Race Screen — Second Display */
    layout2?: string;
    /** Audio Set (announcements) */
    audioSet?: string;
    /** Track power when a race starts (Trackmate relay) */
    startPower?: "on" | "off";
    /** Track Call Button */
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
    sessions: Session;
    laps: Lap;
  }
  type Entity = keyof Records;
}
