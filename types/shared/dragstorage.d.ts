// The drag passes as they are stored (SlotForge Stage): a pass is a row of the entity `laps` with kind 'pass' (renderer/drag/session.ts passRows,
// drag-passes.ts). Global types: SF.DragPassRow, SF.DragPassQuery.
declare namespace SF {
  /** a stored drag pass: one lane of one run (times in µs, speed in real mm/s); `time` is the ET in ms (0 without an ET) */
  interface DragPassRow extends LapFields {
    id: string;
    kind: 'pass';
    runId: string;
    pairId?: string;
    eventId?: string;
    phase?: string;
    round?: number | null;
    session?: number | null;
    entryId?: string;
    ownerId?: string;
    classId?: string;
    laneId?: 'L' | 'R';
    dialUs?: number | null;
    rtUs?: number | null;
    etUs?: number | null;
    speedMmps?: number | null;
    splits?: Record<string, number | null> | null;
    result?: 'win' | 'loss' | 'single' | 'bye' | 'rerun' | 'none';
    reason?: string;
    winner?: boolean;
    fouls?: string[];
    movUs?: number | null;
    rerun?: boolean;
    director?: boolean;
  }
  /** api.dragPasses(query): the passes asked for, newest first */
  interface DragPassQuery {
    carId?: string;
    driverId?: string;
    stripId?: string;
    classId?: string;
    eventId?: string;
    sessionId?: string;
    /** every pass there is, without a limit */
    all?: boolean;
    limit: number;
  }
  /** api.list(entity, options): light = the full records without their pictures (each is null) */
  interface ListOptions {
    light?: boolean;
  }
}
