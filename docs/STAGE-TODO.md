# SlotForge Stage: notes for later

## Stage board firmware (firmware/SlotForgeStage)

- **ESP32 not compiled.** The ESP32 core is not installed on the build machine (and not installed on purpose). `board_esp32.h` was reviewed by hand
  (IRAM_ATTR GPIO handler reading GPIO_IN_REG / GPIO_IN1_REG, `esp_timer_get_time()`, portMUX spinlock around the ring buffer, Preferences for the
  configuration, `#error` for S2/S3/C3). Before release: install "esp32" by Espressif, run `npm run stage:compile` (it builds `esp32:esp32:esp32` once the
  core is there) and test on a DevKit: boot with beams connected (strapping pins), save/restore of the configuration, edge timing.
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
