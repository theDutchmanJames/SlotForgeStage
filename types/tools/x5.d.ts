// Set x5 (phase 8, tests typed by hand): the types that several of its test files share. A type one test needs is local to that test.
declare namespace SF {
  // The stand-in for the app window that tests/startcard.test.ts and tests/pushsavescreen.test.ts both build (a fake document and the fake
  // app interface; the live link between windows is SF.ScreenTestSent, types/tools/x3.d.ts).

  /** a call of the fake app interface: a stand-in takes what its app call takes (a method type, so a stand-in with its own parameters fits) */
  type X5FakeApiCall = { call(...args: unknown[]): unknown }['call'];
  /** the fake app interface of the screen tests: a stand-in for every api call the page makes */
  interface X5FakeApi {
    [call: string]: X5FakeApiCall;
  }
}
