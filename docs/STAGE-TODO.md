# SlotForge Stage: notes for later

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
