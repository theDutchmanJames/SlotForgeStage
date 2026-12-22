// Set x1 (phase 8, tests typed by hand): the types that several test files share. A type one test needs is local to that test.
declare namespace SF {
  /** the tables of a test's JSON database as a seed function fills them (tests/support/shared-library-merge-fixture.ts hands it db.data) */
  interface TestDbData {
    tracks: Track[];
    drivers: Driver[];
    slotcars: Slotcar[];
    sessions: Session[];
    laps: Lap[];
    [table: string]: unknown;
  }
}
