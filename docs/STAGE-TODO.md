# SlotForge Stage: open points

Found while building Stage; each needs a decision or a later step. Newest at the bottom of its section.

## Identity (done in the rename step)

- **Own profile and identity.** Data in `%APPDATA%\slotforge-stage` (`slotforge-stage.json`, `.settings.json`, `.packs.json`), backups in
  `Documents\SlotForge Stage backups` (`SlotForge-Stage-auto-…`), app id `io.github.thedutchmanjames.slotforgestage`, release files
  `SlotForgeStage-…`, repo `theDutchmanJames/SlotForgeStage`. `migrate.ts` (the Slot Lap Timer → Timing copy at start) is gone. Timing and Stage
  can run side by side. **A Timing backup (JSON or native SQLite) or export is refused** with a clear message (`backup.ts`, `transfer.ts`,
  `sqlite-bulk.ts`, `sqlite-store.ts`).
- **Words the rename left alone on purpose:** `docs/update-check-handoff.md` (the family's shared doc) and the shared `update-check.cts` /
  `renderer/update-ui.ts` code, which keep Circuit's defaults by the handoff's "copy as they are" rule (Stage passes its own names: `main.ts`
  `startUpdateCheck`, `renderer/app.ts` `UPDATE_UI`); `docs/screenshots/README.md` (the pictures are still Timing's; new ones at release);
  `SlotForgeRestyle.md` (history); `CHANGELOG.md` / code comments that say where something came from; the Timing hardware / Timing Desk /
  Timing Colours / Timing Bar names and the `Timing` renderer global (not the app's name).

## Left after removing the integrations (clean-up step 1)

- **Old Timing data is read tolerantly, not migrated.** Sessions may still carry `paddockDelivery` / `paddockJournal`, cars `paddock`, tracks
  `trackDesign` when a Timing backup or export is brought in. Exports and imports strip those fields (`transfer.ts`); history reads leave the
  session fields out. A SQLite working copy made by Timing keeps its unused `delivery_outbox` table, and its `catalogue_index.local` column is now
  always 1. Decided in the rename step: Stage does not import Timing data (backups and exports are refused), so these tolerances can go with the next clean-up.
- **Car "archived" state.** Only the shared library archived cars. The Garage still has an "Archived" filter/badge for `archived` cars
  (`renderer/garage.ts`, `garageContext`; tested in `tests/garage.test.ts`); nothing sets it now. Remove it or give it a local meaning.
- **`readOnly` sessions/laps** ("Recorded by another source", `renderer/database/results.ts`, `recordbook.ts`, `recordbookview.ts`) came from the
  shared library; nothing sets them now. Remove with the Results rework.
- **Live Track chart is oval-only now** (Circuit designs removed). It will be replaced by the drag strip view; the `direction` option of the chart
  ("Clockwise") makes no sense for a strip.
- **Layout Editor "Preview track" select** for the Race Chart widget now only changes the number of sample lanes.
- **Update check**: now points at `theDutchmanJames/SlotForgeStage` releases and `SlotForgeStage-…` files (no releases exist yet, so a
  check finds nothing until the first one).
- **QA tools that write outside the repo** (`tools/qa/*`, default output `../outputs/...`, some folders still named `paddock-followup`). Many
  `tools/qa` Electron checks are Timing-specific and were not run; review which ones Stage keeps.
- **README** is a short placeholder now; the full README (pictures, features, install) comes with the first release.
- **SlotForgeRestyle.md** still describes the removed Paddock screens (Pit Lane, Parc Fermé, Build Sheet, Review Sheet, Dealership Sheet). Some CSS
  of the Build Sheet (`.bs-*`) is still used by the database sheets.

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

## Stage board firmware (firmware/SlotForgeStage)

- ~~ESP32 not compiled~~ **Done 2026-12-22:** compiles cleanly with esp32:esp32 4.0.0 (`esp32:esp32:esp32`: 319,281 B flash (24 %), 27,424 B RAM (8 %)). Still to do on real hardware: a timing bench test.
- **Host test not run locally.** `npm run stagetest` needs a desktop g++/clang++ (none on this machine; prints SKIPPED). CI runs it (Linux job in
  `.github/workflows/desktop-builds.yml`). The test compiles cleanly with avr-g++ `-Wall -Wextra -fsyntax-only` for all three variants, and the same
  scenarios pass against the TypeScript port of the logic (`tests/stagesim.test.ts`). Check the first CI run.
- **Timing bench test** (PLAN.md §8): measure edge accuracy and green-to-output latency with a signal generator or a second Arduino, per board; compare
  with Drag RC on the same strip (reference only).
- **Sketch download from the app**: a `tools/pack-stage-sketch.ts` + `renderer/stagesketch.js` (like the Mega's `megasketch.js`) when the hardware page
  is built.
- **Uno / Nano flash**: about 25 KB of 32 KB (77% / 81%). Room is fine for now; the 64-bit microsecond printing costs some (`fmtU64`).
- The engine's DragTree (renderer/drag/tree.ts) should use the same rules as the board: full tree ambers 500 ms apart, green at 3 × amber; with
  "ambers stay lit" they add up; in both modes the ambers go out at the green; a red-light lane shows only its red (PROTOCOL.md, "The tree").
- The app side (`renderer/stagelink.ts`, `renderer/stagesim.ts`) is not wired into the UI yet (device registry, hardware page, race glue).

## Left after removing the game systems and the unsupported hardware (clean-up step 2)

Removed: Fuel, Damage + Car Failures, Safety Car + Random Flags, Push & Save, Balance of Power (+ its Profile Cards), Time Tokens (token sessions,
profiles, Token Records, the token Live tile), Resources (+ the main-process resource store), Endurance (the session kind, swaps, stints, rosters),
pit hold / service stop / pit sensors / box lane power / mandatory stops, tyre wear / temperature / sets / compounds as systems, Weather, Virtual
Rival, the race-system live toggles, the Engineer's Bench formula library; DS Electronics, the parallel port (+ native helper), serial-line
sensors and the oXigen placeholder.

- **Pits now only serve penalties.** The penalty system stays (points, time, laps, Drivethrough / Stop-and-Go). Its Drivethrough and Stop-and-Go
  are served by standing on the lap sensor, so the engine keeps a minimal "car on the sensor" stop (`R.block` / `unblock`, `pitCheck`, the
  setup's `pitHold` seconds, read with `RaceEngine.pitHoldOf`) and the screens keep the Pit button, the 'pit' row state, Pit stops / Pit time
  result columns and the pit-stop announcer calls. All of it goes with the lap engine when the drag race replaces it.
- **The Weather and Tyres Available Home cards are kept as cards** (user decision): they show what is typed under Customize (homecards.ts draws its
  own icons; no weather or tyre system behind them). To feed them later from the new tyre-set / track-conditions data (CONCEPT-tyres-weather.md).
- **Car fields kept, unused:** `tyreCompound` (its options are now a fixed list in schema.ts), `damageFactor`, `failureFactor` stay in the car form
  and data (user decision, PLAN.md §10); no race reads them. Labels say "Kept from SlotForge Timing; not used by a race yet".
- **App Settings › Calculations** is a shell that names the coming drag calculators (calculationsui.ts); the drag calculators are a later step.
- **Rule plugins** (ruleplugin.ts, pluginrulehost.ts): the rules API still offers `fuel`/`tyreLife` variables (now always 0 / 100) and fuel / tyre
  multiplier outputs that nothing reads. Redo with the drag rules API (inventory pl02).
- **Plugin timing** keeps its separate pit-sensor inputs (`pitMode` / `pitMap` in timingplugin.ts and main-side plugintiming.ts): the plugin
  contract, left alone. A car standing on a pit input still serves a penalty. Decide with the drag plugin API (inventory hw16).
- **Storage tolerances:** the SQLite history tables keep their `token` column (always 0, reads filter `token = 0`); a working copy made before
  this step keeps an unused `resource_sessions` table and `resourceLedger` record; an old JSON database keeps its unused system arrays
  (fuelrules, ...), which are ignored. No migration (Stage refuses Timing data anyway).
- **Random Flags** were part of the Safety Car system and went with it. The plain yellow flag (and `cfg.yellow`'s lap target, now always 0 for
  a new race) stays.
- **`onSensor` / `sensorLevels`** (beam presence) in megalink / trackmate / digitalinputs stay without a listener; useful for "staged = beam
  held" (inventory en15).
- **Help, Find and the settings search** were cut to match; the help articles about the removed systems are gone and the help groups were
  re-made. Screenshots in docs/ still show Timing.
- **Old types:** the type sets in types/renderer were pruned of every unused declaration; some header comments of those files still name
  screens that no longer exist.
- **tools/qa**: the widget lists of widget-memory, widget-options-visual, layout-editor-performance and lap-highlights were switched to kept
  widgets (not run). Still written for the removed systems and not run: comparison-rows-electron.cts (the race-system strip of the setup cards),
  database-actions-electron.cts (copies a Fuel System), audio-navigation-electron.cts (the "Fuel Systems" call category), media-read-benchmark /
  media-reads-electron / widget-options-probe (picture sets of the removed kinds fuel, tyres, weather, conditions). Review or drop them with
  the rest of the Timing-specific QA tools.
- **Timing hardware chosen before** as `ds`, `parallel` or `serlines` now reads as "None" (`Hardware.timingChosen`).

## Left after removing the lap race window (WP5a)

Removed: `renderer/racecontrol.ts` (the lap bar; `dragcontrol.ts` replaced it, the `.rc-` classes it shares stay), `renderer/linkrace.ts` (a timing
plugin in a lap race; `dragsources.ts` replaced it), the CSS of the lane buttons, tokens, heat list, final picks and next-heat box, and the tests of
heats, laps, pits and pads on the race window. What the drag window guarantees is in `tests/drag-window.test.ts`.

**Modules of the lap race window that other files still use**
- `racedeck.ts`, `lanecards.ts`, `adjustui.ts`, `penaltyui.ts`, `dirfolder.ts`: the Race Director page (`liveview.ts`); `lanecards.ts` also
  `padui.ts` and `settingsoverview.ts`. They go when that page is a drag page, with the `.rdeck` / `.lc` / `.rt-folders` / `.rd-` CSS. Until then no
  drag screen may use the class names `rdeck` and `lc` (`display:contents`); `tests/drag-control.test.ts` checks it.
- `adjustpad.ts`: `liveview.ts`, `review.ts`, `padui.ts`, `database.ts`, `landing.ts`.
- `review.ts`, `raceover.ts`, `racereport.ts`, `laphighlights.ts`: Results, Customization and the Live Race pages.
- `racelimit.ts` (Home, main side), `season.ts` (main side; its script tag in `index.html` has no reader any more), `racecheck.ts` (main menu).
- `megarace.ts` (the SlotForge Mega in a lap race): only its tests run it. SlotForge Mega, Nano and Uno can still be chosen under Timing Hardware
  but have no drag source, so a race can not use them. Decide: a drag source for them (then this file goes), or take them off that page.

**Open in the drag window**
- `api.onCommand` (the Race Director page and phones) is not answered yet.
- The Race over screen, the Chequered Flag graphics on the second screen (`raceover.ts`) and the points awarded at once are not wired to a drag race.
- Ambient sounds and "Before the start": the drag window says the drag calls only; it does not make the `prerace` moment, nor the moments of the lap announcer (winner,
  podium, crowd) the ambient sounds wait for.
- `live.strip` (the race in the main menu while another tab is open) is not filled.
- Home, `landing.ts` `timingReady()`: knows only the lap devices, so it calls the virtual strip, the Stage board, tree only, typed slips and the
  judge "not connected" and asks to start anyway. Home and Race Setup still have the heat plan of the removed setup kinds.
- A device that comes back in the middle of a race keeps the lane power it has; the next run sets it again. Check on real hardware.

To resume WP1+2 (data model + race window, Drag/UI-SPEC.md):
1. Run `npm run build`, `npm run typecheck`, `npm run lint` and `npm test`, then fix whatever fails.
2. The race window must match Drag/docs/previews/race-control.html. User feedback on the current window:
   - The "Event over" state is a dead end: every button is disabled. Add Show results, Back to Race Setup and New session. Check the other end and idle states (aborted, after Undo, no event) for the same problem.
   - Lanes should be two equal columns, each with its lane tile and its desk directly underneath. Right now the blocks are scattered and a desk floats in the middle.
   - "Saved N passes" is shown twice in the bar.
   - The top-right corner is cluttered: mini PRE/STAGE strips, a lone "—" and a loose Tools button.
   - The key-cap row repeats the bar buttons.
   - The Runs table shows a rerun as a duplicate "r1s1" row. Label it as a rerun.
3. Electron smoke test: an 8-entrant eliminations event on stagesim, with a red light and a rerun. Take screenshots at 1600×1000 and 1280×800 in the idle, staging, running, result, red light and event-over states. The smoke must close its windows when it is done.
4. After that: WP3, WP4, then WP5.

## Left after WP4 (pages)

- **After an event is saved its result is final.** The race director can change a verdict or run a pair again until "Finish and save results". Changing
  a saved event would also have to change the ladder, the records and the series points; not built.
- **Event pages** are tabs inside the event (Program & entries, Qualifying, Eliminations / Bracket, Results, Time slips); the mockup event.html has them
  in the left rail.
- **Setup guide**: the test pass opens the real race window and comes back with the pill; the mockup shows the pass inside the card.
- **Beam Check**: tree lamps, lane relays and win lights are steps after the two lanes, not three cards beside them.
- **Both cars red**: the board gives no green for a lane that left early. With one red light the app takes the green of the other lane; with two it uses
  its own computed green, so both reaction times are off by the time the start took to reach the board (some ms). Who left first is not affected.
  A "tree started at" message in the protocol would solve it.
- **Mockup speeds**: home.html and race-control.html show about 24.6 mph at 1.07 s on 1/8 mile in 1/24, which does not fit their own splits (the average
  is already 17.4 mph and the splits give about 38 mph in the trap). The app calculates; its virtual cars run 36-40 mph.
- **Rain delay** (Track & weather preset): Home asks "Start anyway?" while it rains. A session that is already running is not paused by it.
- **Old lap code that no page opens any more**: renderer/database/recordbookview.ts, statisticsview.ts and results.ts (replaced by recordpage.ts,
  statspage.ts and eventpages.ts), the lap Home in landing.ts and homecards.ts, championshipui.ts, padui's pads (adjustpad.ts), hwdeskview.ts. Take them out
  with their tests (recordbook, clubstats, homestats, hwdesk, startcard, homecards, championship*) after the merge.
- **Help** about widgets, charts and the Live Race names the screens as they are in this branch; check those articles after the merge with WP3.
- **A device that was taken out** (SlotForge Mega / Nano / Uno of the lap app, serial lines): the app falls back to the virtual strip and asks at every
  start until another source is chosen.
- **Not tried on real hardware**: Find the beams, the pin map and the sketch were tried with the simulated board only.
- **The board sketch in the app** is a generated copy: run `node tools/pack-stage-sketch.ts` after a change in firmware/SlotForgeStage
  (tests/timingdesk.test.ts fails when they differ).
- **QA smokes** must also isolate the Documents folder: automatic backups go there, not to the profile folder.
