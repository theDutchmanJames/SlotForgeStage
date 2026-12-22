// Set x5 (phase 8, tests typed by hand): the types that several of its test files share. A type one test needs is local to that test.
declare namespace SF {
  // The stand-in for the app window that tests/startcard.test.ts and tests/pushsavescreen.test.ts both build (a fake document and the fake
  // app interface; the live link between windows is SF.ScreenTestSent, types/tools/x3.d.ts).

  /** the fake document of the screen tests: the page scripts run against it */
  interface X5FakeDocument {
    addEventListener(t: string, f: unknown): void;
    removeEventListener(t: string, f: unknown): void;
    querySelector(sel: string): ScreenTestElement;
    querySelectorAll(sel: string): ScreenTestElement[];
    getElementById(id: string): ScreenTestElement;
    documentElement: { dataset: Record<string, string>; style: { setProperty(k: string, v: string): void } };
    body: { contains(n: unknown): boolean };
    createElement(tag: string): ScreenTestElement;
  }
  /** a call of the fake app interface: a stand-in takes what its app call takes (a method type, so a stand-in with its own parameters fits) */
  type X5FakeApiCall = { call(...args: unknown[]): unknown }['call'];
  /** the fake app interface of the screen tests: a stand-in for every api call the page makes */
  interface X5FakeApi {
    [call: string]: X5FakeApiCall;
  }

  // The SQLite worker and repository that tests/paddock-scalable.test.ts and tests/paddock-history-write.test.ts open.

  /** the SQLite worker's client (sqlite-client.ts SqliteClient) as the Paddock tests open, read and close it (new Client() of a required module) */
  interface X5SqliteWorker {
    openWorking(destination: string): Promise<unknown>;
    close(): Promise<unknown>;
    sessionLaps(id: string): Promise<Lap[]>;
    deliverySnapshot(key: string): Promise<PaddockStoredDelivery>;
    outbox(databaseId: string, options?: { limit?: number }): Promise<DeliveryOutboxRow[]>;
  }
  /** the working copy's repository (sqlite-repository.ts SqliteRepository) as the Paddock tests read and write it (new Repo() of a required module) */
  interface X5SqliteRepository {
    get(entity: string, id: string, includeMedia?: boolean): Promise<any>; // any: wire data (the worker's answer: the record and its revision)
    execute(commandId: string, type: string, values: Record<string, unknown>): Promise<any>; // any: wire data (the worker's answer to the command)
  }
}
