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
    /** Racers of the team */
    drivers?: string[];
    /** Team picture */
    picture?: string;
  }

  /** Race setup (racesetups) */
  interface RaceSetup extends RecordBase {
    /** Name */
    name?: string;
    /** Session type */
    sessionType?: "testTune" | "qualifying" | "ladder" | "bracket" | "index" | "koth" | "match" | "proxy" | "program";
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
    layouts: Layout;
    raceclasses: RaceClass;
    audiosets: AudioSet;
    customwidgets: CustomWidget;
    imagesets: ImageSet;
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
