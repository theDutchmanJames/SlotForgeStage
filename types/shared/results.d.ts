// The results of the database: a saved session with its standings, and a saved pass (kept in the lists 'sessions' and 'laps'). Global types: SF.Session,
// SF.Standing, SF.Lap. Written from what renderer/race.ts saves. Every field may be missing in an older result; the parts with a shape of their own
// (the event, the profile, the steps, the slip of a pass) are typed in types/renderer/drag.d.ts and read with a check.
declare namespace SF {
  /** a row of the standings of a session: a driver (or a team) and their car */
  interface Standing {
    /** the place (1 = first); a number, or the text of one in an older result */
    pos?: Num | null;
    driverId?: string;
    driverName?: string;
    carId?: string;
    carName?: string;
    /** the lane, from 0 */
    lane?: number | null;
    laps?: Num | null;
    /** the best lap (ms) */
    best?: number | null;
    /** the time on the track (ms) */
    total?: number | null;
    /** time added by penalties (ms) */
    penalty?: number;
    /** penalty points */
    penaltyPoints?: number;
    points?: Num | null;
    dq?: boolean;
    retired?: boolean;
    /** retired by the Race Director (2.5.2) */
    dnf?: boolean;
    teamId?: string;
    teamName?: string;
    raceClass?: string;
    /** the rest: read with a check */
    [extra: string]: unknown;
  }

  /** a session as it is saved, before it has an id (api.saveSession) */
  interface NewSession extends SessionFields {
    id?: string;
  }
  /** a saved session: of any kind */
  interface Session extends SessionFields {
    id: string;
  }
  /** the fields of a session */
  interface SessionFields {
    /** the run it was saved from (a second save of the same run is the same session) */
    saveKey?: string;
    setupName?: string;
    sessionType?: string;
    trackId?: string;
    trackName?: string;
    /** when it was raced (ISO) */
    date?: string;
    standings?: Standing[];
    resumed?: number;
    audioSetId?: string;
    /** a result recorded by another source (the shared car library): it cannot be changed here */
    readOnly?: boolean;
    [extra: string]: unknown;
  }

  /** a pass as it is saved, before it has an id (api.saveSession) */
  interface NewLap extends LapFields {
    id?: string;
  }
  /** a saved pass */
  interface Lap extends LapFields {
    id: string;
  }
  /** the fields of a pass */
  interface LapFields {
    sessionId?: string;
    driverId?: string;
    carId?: string;
    teamId?: string;
    trackId?: string;
    /** the lane, from 1 */
    lane?: number;
    lapNumber?: number;
    /** its ET (ms) */
    time: number;
    date?: string;
    invalid?: boolean;
    /** not counted for the track records, or for the personal bests */
    noTrackRecord?: boolean;
    noPersonalBest?: boolean;
    /** recorded by another source */
    readOnly?: boolean;
    [extra: string]: unknown;
  }
}
