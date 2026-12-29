<p align="left">
  <img src="build/icon.png" alt="SlotForge Stage icon: the two lanes of a drag tree" width="96" align="right">
  <img src="docs/images/slotforge-brand.png" alt="SlotForge — Slotcar App Collection" width="400">
</p>
<br clear="both">

# SlotForge Stage

**Every thousandth counts.**

SlotForge Stage is a desktop app for slot car **drag racing**. It runs the Christmas tree and the staging, times the reaction, the splits, the ET and the speed, prints the time slips, and manages a race day from the first test pass to the final: qualifying, ladders, bracket races, match races, series and records.

Use it for a few passes at home or a full club event, with live displays on a second monitor, TV or phone. What clubs disagree about is a setting, so the race follows your rules.

> **Before you connect a strip:** version 0.11.0 is tested with simulated hardware. The timing board and the TrackMate units have not been tried on a real strip yet. Test your wiring, and above all the stop button and the lane power, before you race with it.

[Download Stage](https://github.com/theDutchmanJames/SlotForgeStage/releases/latest) · [See the app](#pictures-of-the-app) · [Explore the features](#features-and-functionality) · [How to install](#how-to-install) · [Report a problem](#reporting-problems)

## SlotForge App Collection

SlotForge Stage is part of the **SlotForge App Collection**—apps for running your races, designing and 3D printing tracks, bodies and chassis, managing your cars, designing their appearance and exploring their performance.

- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTiming/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Timing](https://github.com/theDutchmanJames/SlotForgeTiming)** — Time laps, manage races and championships, and create custom race displays for analogue slotcar tracks.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeGrid/main/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Grid](https://github.com/theDutchmanJames/SlotForgeGrid)** — Race management for digital tracks with Slot.it oXigen and Carrera Digital: control the cars and race up to 39 of them.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgePaddock/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Paddock](https://github.com/theDutchmanJames/SlotForgePaddock)** — Organize your slotcar collection, photographs, parts, setups and maintenance in a virtual garage and workshop.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeCircuit/main/app/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Circuit](https://github.com/theDutchmanJames/SlotForgeCircuit)** — Design slotcar tracks, including routed and FreeForm layouts, and export track data for Timing's Live Tracker.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFoundry/main/assets/slotforge-foundry.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Foundry](https://github.com/theDutchmanJames/SlotForgeFoundry)** — Turn slotcar track into printable parts, plan a layout and edit any STL.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeAnvil/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Anvil](https://github.com/theDutchmanJames/SlotForgeAnvil)** — Turn any car model into a light, printable slotcar body.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeFrame/main/desktop/build/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Frame](https://github.com/theDutchmanJames/SlotForgeFrame)** — Design a printable slotcar chassis and motor pod around your wheels, motor and gears.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeTelemetry/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Telemetry](https://github.com/theDutchmanJames/SlotForgeTelemetry)** — Explore gearing, motors, tyres and weight, compare setups, and analyse recorded lap times.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeLivery/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Livery](https://github.com/theDutchmanJames/SlotForgeLivery)** — Plan paint schemes, stripes, race numbers and decals on editable 2D car templates.
- <img src="https://raw.githubusercontent.com/theDutchmanJames/SlotForgeDecals/main/assets/icon.png" alt="" width="24" height="24" align="absmiddle"> **[SlotForge Decals](https://github.com/theDutchmanJames/SlotForgeDecals)** — Size and arrange artwork into decal sheets, then export a PDF for printing.

Visit each app's repository for its features, downloads and getting-started guide. Stage works on its own and keeps its own data.

## Pictures of the app

[![Home: the next pair, who races, the record to beat and the pairs on deck](docs/screenshots/home.png)](docs/screenshots/home.png)

*Home with a sample club night on the virtual strip. Click any picture to open it at full size.*

| The race | Time slip | Ladder |
| :---: | :---: | :---: |
| [![The race window: the tree, both lanes, the winner and the time slip](docs/screenshots/race.png)](docs/screenshots/race.png) | [![A time slip after a pair](docs/screenshots/slip.png)](docs/screenshots/slip.png) | [![The elimination ladder of an event](docs/screenshots/ladder.png)](docs/screenshots/ladder.png) |

| Layout Editor | Timing board | Help |
| :---: | :---: | :---: |
| [![The Layout Editor with a race screen and the list of drag widgets](docs/screenshots/layout-editor.png)](docs/screenshots/layout-editor.png) | [![The SlotForge Stage board: choose the board and the pin of every beam and lamp](docs/screenshots/board.png)](docs/screenshots/board.png) | [![Help with the first-race guide and topics by task](docs/screenshots/help.png)](docs/screenshots/help.png) |

## Features and functionality

Use Stage for a few passes at home or a complete race day. Start with the tree and a time slip, then choose the rules, displays and announcements that suit your event.

### The tree and staging

- **Pro** and **Full** tree with your own amber times, prestage and stage lights, deep staging and a shot clock.
- The race director starts the tree, or it starts by itself or after a countdown.
- **Handicap starts** for bracket and index racing: the slower car gets its green first.
- Red lights, overshooting and a car that is not ready follow your rule profile.

### Time slips

- **Reaction time, 60 ft, 330 ft, 1/8 mile, 1000 ft, ET and speed**, as far as your strip has the beams.
- Real and scale speed, margin of victory, package and holeshot wins.
- Print a slip, or save it as a PDF or a picture.

### Race formats and events

| Format | What it does |
| --- | --- |
| **Test & Tune** | Free passes, for one car or two. |
| **Qualifying** | Sessions that set the order for the ladder. |
| **Eliminations** | A ladder of up to 32 cars, with byes and lane choice. |
| **Bracket race** | Every racer has a dial-in; running quicker is a breakout. |
| **Index** | Classes that race against a fixed time. |
| **Match race** | Two racers, best of a number of rounds. |
| **King of the Hill** | The winner stays on the strip. |

An **event** puts it together: entries and check-in, qualifying, eliminations and results. Join events into a **series** with points. The **Record Book** keeps records per strip and class, with a backup rule.

### Your track, your rules

What clubs disagree about is a setting: when the ET starts, overshooting, red lights, breakouts, deslots, byes, lane choice and ties. A **rule profile** keeps a set of rules together. Seven are ready-made; copy one and change what your club does differently.

### Every scale

Give the scale and the distance of your strip, and the app says where the beams go. **Beam Check** walks along them and tells you which one does not answer or is on the wrong pin.

### Logbook and advice

- Every pass of every car: consistency, lane advantage and head to head.
- Tyre sets, tyre preparation, and track and weather conditions, noted with each pass. They never change a time.
- Advice for the next dial-in, from the car's own passes.

### Design your own race screens

Start from **six ready-made race screens**, or build your own in **Customization → Layout Editor**: place, move, resize and layer the widgets freely, for the main screen and a second display. Press **Try it** to see a sample run on your design. Build your own widgets in the **Widget Builder**.

### Sound and look

A voice calls the pairs, the red lights, the winners and new records. Make **audio sets** with your own sounds and texts, add **picture sets**, and choose a theme or your own colours and logo.

### Phones, tablets and a second display

On your own network, racers follow the race, look up their slips and send their dial-in with a phone. The race director can run the evening from a tablet, behind a password. Show the race on a second monitor or TV.

### Connect your timing hardware

Choose what times the passes in **App Settings → Timing Hardware**.

| Source | Support in this version |
| --- | --- |
| SlotForge Stage board | An Arduino Mega 2560, Uno, Nano or an ESP32 with beams. The sketch comes with the app. The Mega drives the tree, win lights and relays directly; the others use shift registers. Every pin can be changed in the app. Not yet tried on a real strip. |
| Buttons at the strip | On the SlotForge Stage board: a stop button that cuts the lane power, a call button for each lane, next pair and swap lanes. |
| TrackMate DragPro 2000, 3000 and 500 | The wired drag units: staging beams, their own tree and win lights, reaction time, splits, speed and ET. They do not switch lane power. Not yet tried on a real unit. |
| TrackMate lap interface | As a finish timer: ET only. |
| Timing plugin | A separately installed driver, for the finish beams. |
| Lamp board *(optional, next to any of these)* | A second Arduino or ESP32 for lamps far from the timing board: win lights at the finish, or a second tree for the spectators. |
| No hardware | The tree on the screen with two keys, times you type in, or a judge at the finish. |
| Virtual strip | Two simulated cars, to try the app. |

A board cannot carry the current of a track: lane power always goes through relays or a power stage. Read the wiring help in the app before you connect a track.

- [The SlotForge Stage board: wiring and serial protocol](docs/slotforge-stage/PROTOCOL.md) (the sketch: `firmware/SlotForgeStage`)
- [TrackMate DragPro: the messages Stage uses](docs/trackmate-drag/PROTOCOL.md)

### Import, export and plugins

Share layouts, widgets, audio and picture sets with other users through **App Settings → Backups and storage**, or as [Content Packs](docs/content-packs.md). **Plugins** add [widgets, pages and tools](docs/PLUGIN-DISPLAYS.md) or a [timing driver](docs/PLUGIN-TIMING.md). Run a plugin only when you trust its author.

### Help and safety net

**F1** opens the Help of the page you are on, and **Ctrl K** finds anything. After a crash or a power cut, Home offers to continue the race.

## How to install

Open the **[latest release](https://github.com/theDutchmanJames/SlotForgeStage/releases/latest)** and expand **Assets**. Choose the finished app for your computer. **Desktop downloads need no Node.js, coding or terminal commands.** The source ZIP and GitHub's automatic Source code downloads are for building it yourself.

| Your computer | Choose this download |
| --- | --- |
| **Windows · Intel/AMD 64-bit** | **Portable-x64.exe** to try the app, or **Setup-x64.exe** to install it for regular use. |
| **macOS** | Use a Mac DMG or ZIP only when listed in that release's assets. **mac-x64** supports Intel; **universal** supports Intel and Apple Silicon. Check the release notes for the build provided. |
| **Linux · Debian/Ubuntu-based, Intel/AMD 64-bit** | **.deb**, opened with your package installer. |
| **Linux · other compatible distributions, Intel/AMD 64-bit** | **.AppImage**, with permission to execute enabled. |

### Windows: try Portable, then install if you like it

1. Download the file ending in **Portable-x64.exe**. If supplied inside a ZIP, extract it first.
2. Double-click it and explore Stage without installing. The **Virtual strip** under Timing Hardware races two simulated cars, so you need no hardware to try it.
3. If you like the app and want to use it long term, download **Setup-x64.exe**, run it and follow the installation wizard. Use the installed shortcut for everyday racing.

Windows downloads are unsigned. If Windows displays a security prompt, check that the file came from this repository before choosing any option to run it. An Arduino, ESP32 or TrackMate unit may need its own USB driver.

### macOS

1. Check the release notes and assets for a Mac build compatible with your computer, then download and open its **.dmg**. If that release has no Mac download, keep your existing version until a compatible build is available.
2. Drag **SlotForge Stage** into **Applications**.
3. Open it from Applications, then eject the disk image.

The Mac app is ad-hoc signed, not Apple Developer ID signed or notarized. If macOS blocks the first launch, use **System Settings → Privacy & Security → Open Anyway** if offered and you trust the download. The ZIP is an alternative: extract it and move the app into Applications.

### Linux

**Debian/Ubuntu-based systems:** open the **.deb** with your software/package installer, choose **Install**, then launch Stage from the applications menu.

**AppImage:** save the file, open **Properties → Permissions**, enable **Allow executing file as program** or your distribution's equivalent, then double-click it. AppImage support depends on your distribution and FUSE configuration; the DEB is an alternative on Debian-based systems.

The timing board and the TrackMate units connect as serial devices; your user may need access to them (on most distributions, membership of the `dialout` group). See [native build and platform details](docs/DESKTOP-RELEASES.md).

### Run or build from source

For new users building the source, start with the **Quick Build files**. They skip the automated checks while installing missing build dependencies and packaging the app. The regular build scripts run the checks first.

The **[complete source guide](docs/BUILDING-FROM-SOURCE.md)** explains Node.js installation, extracting the correct folder, double-click builds and complete terminal command blocks.

### Your first race

1. A fresh install shows the **setup guide** on Home: your strip, two racers, their cars and the timing.
2. Open **App Settings → Timing Hardware** and choose what times the passes. To explore without a strip, use the **Virtual strip**.
3. Choose a race setup on **Home** and press **Start session**.
4. Press **Call pair** (C) and then **Arm tree** (Space).
5. After the pass, **Accept** (Enter) keeps the run. **Next pair** (N) brings the next two.
6. Configure race screens, widgets, sound and the results screen under **Customization**.

Open **App Settings → Help** whenever you need an explanation. **App Settings → Calculations** has calculators for scale speed, distances and beam positions.

### Updating, backups and moving computers

The app keeps its database in its user-data folder, separately from the installed program. On Windows this is normally:

```text
%APPDATA%/slotforge-stage/
```

Everything stays on your computer: Stage has no account and no cloud service, and sharing the race is off until you switch it on and stays on your local network. Stage tells you when a new release is available here. Automatic backups go to `Documents/SlotForge Stage backups`.

Before updating, create a complete backup through **App Settings → Backups and storage**, close Stage, then install or open the new release. Make a backup before moving to another computer or replacing an existing database. The portable executable also uses the app's normal user-data folder.

## Reporting problems

Open a [GitHub issue](https://github.com/theDutchmanJames/SlotForgeStage/issues) and include:

- Your app version and operating system.
- What you expected, what happened, and the steps needed to reproduce it.
- A screenshot and the exact error message, if one appears.
- For timing problems: the board or TrackMate unit, the version of the sketch, the lane and the beam, and how your strip is wired.
- For display problems: window size, interface scaling, theme and a sample layout/widget export if relevant.

Use sample data or a small export where possible. **App Settings → Updates and help → Save diagnostics** writes a report without passwords, names or pictures; read it before you share it. The in-app **Help** and [source-build troubleshooting](docs/BUILDING-FROM-SOURCE.md) may answer setup questions.

## License and copyright

SlotForge Stage is made by theDutchmanJames. Copyright 2026 theDutchmanJames.

SlotForge Stage is provided under the **SlotForge Source-Available License 1.0 — No Software Sales or Paid Access**.

- Personal, educational, club and internal business use are permitted without charge.
- You may study, modify and share free copies, keeping the licence and notices and identifying your modifications.
- Selling the app, including modified versions or copies bundled into paid offerings, or charging for access requires separate written permission.
- You may use or sell your own original widgets, layouts, audio/image sets and race reports, subject to any rights in included third-party material. This does not permit selling the app itself.
- Voluntary donations are allowed when access and use do not depend on payment.

See [LICENSE](LICENSE) for the full terms. Third-party components retain their own licences. For an older release, check the licence included with that download.
