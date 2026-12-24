// The announcer's calls, shared by the page and the tests. Global types: SF.AnnouncerCall.
declare namespace SF {
  /** a call of the announcer (announcer.ts CALLS, and the ones dragcalls.ts adds): its words, and the values they may use */
  interface AnnouncerCall {
    id: string;
    group: string;
    label: string;
    section?: string;
    vars?: string[];
    lines?: string[];
    /** shorter sentences, said only when none of the ready-made lines can be */
    spare?: string[];
    defaultOn?: boolean;
    added?: boolean;
  }
}
