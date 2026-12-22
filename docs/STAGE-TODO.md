# SlotForge Stage: open points

Found while building Stage; each needs a decision or a later step. Newest at the bottom of its section.

## Before anyone runs Stage on a real computer

- **Profile folder is still Timing's.** `main.ts` keeps the data in `%APPDATA%\slotforge-timing` (and the automatic backups in
  `Documents\SlotForge Timing backups`, the single-instance lock, `package.json` name/appId/productName). Started as it is, Stage opens and
  writes the user's real SlotForge Timing database, and Timing and Stage cannot run at the same time. Rename the profile, the backup folder,
  the file names (`slotforge-timing.json`, `slotforge-timing.packs.json`, export/backup names) and the app id in the rename step.

## Left after removing the integrations (clean-up step 1)

- **Old Timing data is read tolerantly, not migrated.** Sessions may still carry `paddockDelivery` / `paddockJournal`, cars `paddock`, tracks
  `trackDesign` when a Timing backup or export is brought in. Exports and imports strip those fields (`transfer.ts`); history reads leave the
  session fields out. A SQLite working copy made by Timing keeps its unused `delivery_outbox` table, and its `catalogue_index.local` column is now
  always 1. Decide whether Stage should import Timing data at all; if not, these tolerances can go.
- **Car "archived" state.** Only the shared library archived cars. The Garage still has an "Archived" filter/badge for `archived` cars
  (`renderer/garage.ts`, `garageContext`; tested in `tests/garage.test.ts`); nothing sets it now. Remove it or give it a local meaning.
- **`readOnly` sessions/laps** ("Recorded by another source", `renderer/database/results.ts`, `recordbook.ts`, `recordbookview.ts`) came from the
  shared library; nothing sets them now. Remove with the Results rework.
- **Live Track chart is oval-only now** (Circuit designs removed). It will be replaced by the drag strip view; the `direction` option of the chart
  ("Clockwise") makes no sense for a strip.
- **Layout Editor "Preview track" select** for the Race Chart widget now only changes the number of sample lanes.
- **`update-check.cts` / `renderer/update-ui.ts`** still have SlotForge Circuit's defaults in comments and fallbacks (shared update module) and
  point at the Timing GitHub releases. Rework with the rename / release step.
- **QA tools that write outside the repo** (`tools/qa/*`, default output `../outputs/...`, some folders still named `paddock-followup`). Many
  `tools/qa` Electron checks are Timing-specific and were not run; review which ones Stage keeps.
- **README** only had the integration sections removed; the full rewrite is still to do (the App Collection list still names Paddock, Circuit and
  Telemetry as sibling apps).
- **SlotForgeRestyle.md** still describes the removed Paddock screens (Pit Lane, Parc Fermé, Build Sheet, Review Sheet, Dealership Sheet). Some CSS
  of the Build Sheet (`.bs-*`) is still used by the database sheets.
