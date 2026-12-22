# SlotForge Stage: to do and decisions

## Engine decisions

The drag engine (`renderer/drag/*.ts`, phase 3) implements `Drag/ENGINE-SPEC.md`. Where the spec is silent these choices were made; each file's
header comment repeats the ones that concern it. Every time is an integer number of µs; every rule comes from the profile.

**Names and shapes**
- The event module's global is `DragEvents`, not `DragEvent` (that is the browser's drag-and-drop event; hanging ours on `window` would break it).
- Shared types are global in `types/renderer/drag.d.ts` (`Drag.Lane`, `Drag.Profile`, `Drag.RunData`, `Drag.Verdict`, ...).
- Beam positions (`posMm`) are measured from the stage beam; prestage is 20 mm behind it and a start beam 6 mm after it at 1/24, scaled by 24/scale.
- The strip's run timeout (`maxRunMs` 0) is the time a car needs at 1 m/s real, at least 3 s.

**Profile**
- `laneChoice` default `betterLastEt` = the better qualifier in round 1, then the lower ET of the pair's previous round (the spec's "betterQualifier then betterLastEt").
- `startBy: 'countdown'` = the tree starts a fixed `countdownMs` (new, default 3000) after both cars are staged, no random delay (home racing).
- New options: `countdownMs`, `maxRunMs` (0 = from the strip), `redToleranceMs` (research.md §7 "red-light tolerance", default 0),
  `passBye: 'keepsLaneChoice'` as the alternative, `qualifyBy` (`et`/`package`/`rt`/`index`) and `qualifyTie` (default ET → speed → RT).
- `lockoutMs` may be one number or a number per beam; `clean()` stores a number per beam.

**Staging and the tree**
- Staging opens with `startStaging()` (director) or at once at `call()` (auto, countdown); the shot clock runs from staging open.
- Staging bulbs follow the beams. Deep = staged while the prestage beam is clear again; `deepStage: 'notAllowed'` makes a deep car not staged until it backs up.
- Overshoot while staging = the start beam (when it is a separate beam) or any timed beam blocks, or the stage beam clears while the car is deep.
  Without a prestage or start beam a clearing stage beam is a car backing out (the direction cannot be told). `recoverable` = temporary red until
  back on the stage or prestage beam; still through at the tree start = red light with the rollout moment as the leave.
- Auto-start: the tree starts `max(stageHoldMs, random in randomDelayMs)` after the last car staged (one draw per arming), or `autoTimeoutMs` after
  arming. Losing the arm condition disarms.
- A lane not staged when the tree starts is red (it prestaged) or a no-show (it never prestaged).
- Handicap: the quicker dial (or index) waits for the difference; the slower one has offset 0. Index racing puts the class index in `entry.dialUs`.
- A red-lit lane never shows green; with `redShowsStaging` false only its red bulb burns. Ambers go out when the next lights (Full) / at green (Pro).
- The repair pause stops the shot clock, the stage limit and the auto-start; it ends by itself after `repairPauseMs`; the tree start ends it.

**Timing**
- Leave per `etStart`, from the tree start. Missing beam (or a car already off the prestage beam at the tree start) → falls back by sensor count:
  start beam → start trigger, two staging beams → prestage release, else stage release. A missed edge → guard beam (`guardBeam`), then any other
  leave edge (warning `leaveFallback`), but only once the car is clearly past (a timed beam blocked) or the lane is done, so a prestage release
  alone never makes a false red light.
- Edges are kept as lists; the first one at/after the tree start (timed beams: at/after the leave) counts → out-of-order events give the same
  result, a stray block before the leave does not hide the real one. `lockoutMs` drops repeats of the same beam edge within the lockout.
- `carLength` speed: car length / finish block time, the block ending at the last finish clear within the lockout of the first (tail bounces).
  The lane then waits up to 1 s for the finish clear. `trap` falls back to `lastSegment`, which falls back to the average from the leave beam.
- The board's `treeGreen` replaces the computed green and re-checks the red light; a red light for leaving early is taken back (power restored)
  when the real green or a late leave edge shows the car left after its green.
- A lane is done when it finished, deslotted, is out, had its power cut for a foul (no extra timeout deslot on top of a red light), or timed out:
  never left = `noStart`; left = deslot (timeout), unless it passed the last beam before the finish (`finishMissed`, review); ran through the finish
  without any leave edge = `noLeave` (review). `etWindow` outside = review. `resolve()` accepts, `deslot()`/`dq()` settle it.
- A deslot before the tree is ignored (the car is put back); after the lane finished it is `deslotAfterFinish` and the profile decides.

**Judge**
- Fixed above the profile's foul order: dq and no-show (equal: dq vs no-show = no winner), then `noStart`.
- Both red: the earliest absolute leave loses (handicap-proof); same moment → more negative RT; still equal → rerun. Both deslot: the first
  deslot loses, unclear → rerun. Both break out: the smaller breakout wins. Both dq/no-show: no winner, no rerun.
- Bye: `free` wins outright; `mustStage` wins once the lane staged and the tree started, fouls and all; otherwise no winner.
- `etOnly`/`closestToDial` use reason `faster`. Dead heat → `profile.tie` (`rt`, `et`, `rerun`). Margin in car lengths uses the trailing car's speed.

**Events and records**
- Qualifying passes count with an ET and no deslot/dq (a red light still qualifies). Entrants without a pass come last. Bump spot only when
  entrants > field. Ladders cut the field to 32; byes go to the top seeds; a pair with nobody in it gives the next round a bye.
- Ladder, KOTH and match objects are plain JSON; every function returns a new object (undo/replay friendly). Match race best-of is made odd.
- Series points: `points.rounds` is indexed by rounds won (a bye counts); qualifying bonus by position; record bonus; attendance.
- Records: only runs without any foul; best RT = lowest non-negative; backup = another clean run of the same car at the same `eventId` within
  `backupPct` (ET ≤ value × (1 + pct), speed ≥ value × (1 − pct)); unbacked better values are reported as pending.

**Simulator and slip**
- Sim model: time to x mm = `et × (x/D)^p`, p from the 60 ft time (≈ 0.43); trap from the car's speed. Prestage releases 6 ms and a start beam
  blocks 5 ms before the stage release. `DragSim.drive` honours the run's timers through `next()`/`tick()`.
- Slip: on a 1/4-mile strip the 1/8 speed is the 330 ft → 1/8 segment; speed in real mph with the scale mph as a second line.

## Open (engine)

- The engine is not wired into the UI or `renderer/index.html` yet (next step). Load order: units, profile, strip, tree, judge, run, event, records, sim, slip.
- TrackMate drag protocol: needs a capture before a device adapter can feed `sensor()` / `treeGreen()`.
