// The race settings as the engine gets them (the engine's own defaults for penalties and the yellow flag, a Distance Race).
// docs/typescript-plan.md, phase 8: written from the code that makes them. Global types: SF.PenaltySettings, SF.YellowSettings ...
declare namespace SF {
  /** the penalty points and what they cost (engine.ts P: these defaults, then cfg.penalty) */
  interface PenaltySettings {
    on: boolean;
    mode: string;
    every: number;
    seconds: number;
    ruleMode: string;
    steps: number[][];
    rules: { from: number; time: number; laps: number; pit: number }[] | null;
    dq: number;
    dqUnserved: boolean;
    /** the penalties the Race Director can give */
    types: PenaltyType[];
    [field: string]: unknown;
  }
  /** a penalty the Race Director can give (engine.ts assign) */
  interface PenaltyType {
    name: string;
    /** an old-style penalty (kind, seconds, cost ...) or a new one (points, effect, amount) */
    legacy: boolean;
    kind?: string;
    points?: number;
    seconds?: number;
    extra?: number;
    unserved?: number;
    effect?: 'time' | 'laps' | 'pit' | 'none';
    amount?: number;
    cost?: number;
    length?: number;
  }
  /** the yellow flag (engine.ts Y): the target lap time (ms; 0 = none) and the penalty points for a fast lap under it */
  interface YellowSettings {
    target: number;
    points: number;
    [field: string]: unknown;
  }
  /** a Distance Race: per lane, its length and the laps it drives (engine.ts DS) */
  interface DistanceSettings {
    lanes: { length: number | string; laps?: number | string }[];
    max?: number | string;
    [field: string]: unknown;
  }
}
