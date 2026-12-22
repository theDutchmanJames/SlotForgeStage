# Changelog

## 0.1.0 — in progress

SlotForge Stage, forked from SlotForge Timing 2.12.2, becomes a slot car drag racing app.

- **Its own identity.** The app is called SlotForge Stage, with its own icon (the two lanes of a drag tree on the SlotForge red tile), wordmark and
  slogan ("Every thousandth counts"), and a start-up window whose little tree runs a Full tree while the database opens.
- **Its own data.** The database lives in its own folder (`%APPDATA%\slotforge-stage` on Windows), backups in `Documents\SlotForge Stage backups`,
  and the app id, file names, backups and exports carry the Stage name. SlotForge Stage and SlotForge Timing can run side by side and never touch
  each other's data: a Timing backup or export is refused with a clear message.
- **Standing on its own.** No Paddock, shared library, Telemetry, Circuit track import or timing-legacy link.
- **The drag engine:** units, rule profiles, strips, the tree, the run state machine, the judge, events, records, the simulator and time slips.
- **The SlotForge Stage board firmware** for Mega, Uno/Nano and ESP32 (SFSTAGE protocol), with the app link and a virtual board.
