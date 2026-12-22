# SlotForge Stage: build notes for everyone working in this repo

SlotForge Stage is a **full fork of SlotForge Timing 2.12.2** (first commit of this repo), turned into a **slot car drag racing** app. The plan, research and approved designs live outside the repo in `C:\Users\theDutchmanJames\Documents\CLAUDE\Drag\`:

- `PLAN.md` — what we build and every decision (read §2 "Technical choice", §3–5, §7 phases, §10 decisions).
- `research.md` — drag racing facts and the configurable-settings list (§7).
- `CONCEPT-tyres-weather.md` — tyres/weather (display and advice only, never change a time).
- `docs/previews/*.html` — the approved design mockups (open `index.html`); `docs/previews/BRIEF.md` has the slot-car drag rules in short.
- `docs/inventory/items.json` — every Timing feature with its verdict for Stage (keep/adapt/replace/remove/new). The user's final choices override the proposals; they are summarised in PLAN.md §10.

## Ground rules

1. **Keep it working at every step.** After every change: `npm run build`, `npm run typecheck`, `npm run lint`, and the relevant tests (`node tools/node-ts.cts --test tests/<file>`); before handing back, the full `npm test`. Never leave the app unable to start.
2. **Remove cleanly.** When a feature goes: remove its UI entry points, IPC handlers, preload functions, schema entities/fields, settings, help articles, Find entries, tests and source files together. Grep for leftovers (ids, setting keys, CSS classes, icon names, help ids). Keep data reads tolerant of old fields where storage code needs it, but don't keep dead features "just in case".
3. **Review as you go.** Fix real bugs you uncover in code you touch, and note anything bigger in `docs/STAGE-TODO.md` (create it) instead of ignoring it.
4. **Same style as the codebase**: TypeScript with erasable syntax only, plain DOM renderer (IIFE modules on `window` + `module.exports`), Prettier settings in the repo, the SlotForge look (`SlotForgeRestyle.md`).
5. **No git commits, pushes or GitHub actions by agents.** The coordinator reviews and commits.
6. **Wording:** the app is "SlotForge Stage". Inside the app never use a bare "Stage" for the drag concept: say "stage beam", "stage light", "staging".

## Stage is standalone

No integration with any other SlotForge app: **no Paddock, no shared library (vendor/slotforge-library), no Telemetry, no Circuit/track-builder import, no timing-legacy integration.** No language setting. Not supported hardware: DS Electronics, parallel port, serial-line sensors, Slot Dragon, Drag RC (Drag RC is only used by us as a reference to test our own firmware).
