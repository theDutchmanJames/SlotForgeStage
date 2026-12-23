<p>
  <img src="build/icon.png" alt="SlotForge Stage icon: the two lanes of a drag tree" width="96" align="right">
</p>

# SlotForge Stage

**Every thousandth counts.**

SlotForge Stage is a desktop app for slot car drag racing: the Christmas tree, staging, timing to the thousandth, time slips, and everything a
club needs for a race day. Use it for a few test passes at home or for a full event with qualifying and eliminations. It is part of the
**SlotForge App Collection**, next to SlotForge Timing (analogue tracks) and SlotForge Grid (digital tracks), and keeps its own data.

> **Version 0.10.0 is a test version.** Everything is built and tested with the simulated strip. The timing board and its sketch compile for all
> four boards, but have not been tried on a real strip yet.

![The race window during an event](docs/screenshots/race.png)

| Home | Time slip | Ladder |
| :---: | :---: | :---: |
| ![Home with the next pair and who races](docs/screenshots/home.png) | ![A time slip after a pair](docs/screenshots/slip.png) | ![The ladder of an event](docs/screenshots/ladder.png) |

## What it does

- **Tree and staging.** Pro and Full tree, prestage and stage lights, shot clock, deep staging, and a start by the race director, by itself or
  with a countdown.
- **Time slips.** Reaction time, 60 ft, 330 ft, 1/8 mile, 1000 ft, ET, real and scale speed, margin of victory and holeshot. Print a slip, save it
  as a PDF or as a picture.
- **Your track, your rules.** What clubs disagree about is a setting: when the ET starts, overshooting, red lights, breakouts, deslots, byes, lane
  choice, ties. A set of rules is a rule profile. Seven are ready-made; copy one and change what your club does differently.
- **Kinds of session.** Test & Tune, qualifying, ladder, bracket race with dial-ins, match race, King of the Hill and index classes.
- **Events.** Entries and check-in, qualifying, ladders up to 32 cars, series with points, and records per strip and class with a backup rule.
- **Logbook.** Every pass of every car: consistency, lane advantage, head to head, tyre sets, track conditions and advice for the dial-in.
- **Every scale.** Give the scale and the distance; the app says where the beams go.
- **Screens and sound.** Six ready-made race screens and a Layout Editor to make your own, a second display, a voice that calls the race, and
  themes.
- **Phones and tablets.** On your own network, racers follow the race, look up slips and send their dial-in. The race director runs the evening from a
  tablet, behind a password.
- **After a crash or power cut,** Home offers to continue the race.

## Timing hardware

| Source | What you need |
| --- | --- |
| **SlotForge Stage board** | An Arduino Mega 2560, Uno, Nano or an ESP32 with beams. The sketch comes with the app (App Settings › Timing Hardware). The Mega drives the tree, win lights and relays directly; the others use shift registers. |
| **TrackMate DragPro** | The wired drag units DragPro 2000, 3000 and 500: staging beams, their own tree and win lights, reaction time, splits, speed and ET. Not yet tried on a real unit. |
| **TrackMate** | TrackMate's lap interface as finish timer. |
| **Timing plugin** | A driver made with the plugin contract, for the finish beams ([docs/PLUGIN-TIMING.md](docs/PLUGIN-TIMING.md)). |
| **No hardware** | The tree on the screen with two keys, times you type in, or a judge at the finish. |
| **Virtual strip** | Two simulated cars, to try the app. |

The wiring and the messages of the board are in [docs/slotforge-stage/PROTOCOL.md](docs/slotforge-stage/PROTOCOL.md).

## First race

1. Follow the **setup guide** on Home: your strip, two racers, their cars and the timing.
2. Choose a race setup on **Home** and press **Start**.
3. **Call pair** (C), then **Arm tree** (Space). **Accept** (Enter) keeps the run.

Press **F1** on any page for its Help, and **Ctrl K** to find anything.

## Run it from source

You need [Node.js](https://nodejs.org/) 22.18 or newer.

```text
npm install
npm start
```

`npm test` runs the tests; [docs/BUILDING-FROM-SOURCE.md](docs/BUILDING-FROM-SOURCE.md) explains building the desktop programs
(`build-windows.bat`, `build-mac.command`, `build-linux.sh`).

The app keeps its database in its own user-data folder, separate from the program. On Windows this is `%APPDATA%/slotforge-stage/`
(macOS: `~/Library/Application Support/slotforge-stage`, Linux: `~/.config/slotforge-stage`). Backups go to `Documents/SlotForge Stage backups`.

## Reporting problems

Open a [GitHub issue](https://github.com/theDutchmanJames/SlotForgeStage/issues) with the app version, your operating system, what you
expected, what happened and the steps to repeat it.

## License and copyright

SlotForge Stage is made by theDutchmanJames. Copyright 2026 theDutchmanJames.

SlotForge Stage is provided under the **SlotForge Source-Available License 1.0 — No Software Sales or Paid Access**.

- Personal, educational, club and internal business use are permitted without charge.
- You may study, modify and share free copies, keeping the licence and notices and identifying your modifications.
- Selling the app, including modified versions or copies bundled into paid offerings, or charging for access requires separate written permission.
- You may use or sell your own original layouts, audio/image sets and race reports, subject to any rights in included third-party material. This does not permit selling the app itself.
- Voluntary donations are allowed when access and use do not depend on payment.

See [LICENSE](LICENSE) for the full terms. Third-party components retain their own licences.
