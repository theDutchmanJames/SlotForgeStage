// Set x7 (phase 8, tests typed by hand): the global types its tests need. A type one test needs is local to that test.
declare namespace SF {
  interface RaceEvent {
    /** a mandatory-stops verdict with no penalty system to give it (engine.ts, the 'mandatory' event: else e.noSystem = true; read by tests/mandatory.test.ts) */
    noSystem?: boolean;
  }
}
