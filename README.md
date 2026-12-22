<p>
  <img src="build/icon.png" alt="SlotForge Stage icon: the two lanes of a drag tree" width="96" align="right">
</p>

# SlotForge Stage

**Slot car drag racing: the tree, timing and race management for Windows, macOS and Linux.**

SlotForge Stage runs drag races on a slot car strip: staging, the Christmas tree (Full and Pro), reaction times, elapsed times and speeds to the
thousandth, red lights and breakouts, qualifying, ladders and records. It is part of the **SlotForge App Collection** and stands on its own:
it keeps its own data and does not read or change the data of SlotForge Timing or any other SlotForge app.

> **Work in progress.** SlotForge Stage 0.1.0 is being built from SlotForge Timing 2.12.2. There is no release yet; a full README with
> pictures, features and install steps comes with the first release.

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
