# Changelog

## 0.10.0 — buttons at the strip, TrackMate DragPro

The board sketch is now 1.2.0: upload it once more to use the buttons. A board that runs 1.1 keeps its pins, and it keeps working without the upload.

- **Stop button.** The board cuts the power of both lanes at once and stops the tree, also when the app hangs. The run is aborted. Nothing starts until the
  race director presses **Continue** (G).
- **A call button for each lane.** Before the tree a call holds the start, and every screen says who called. Once the tree runs it does nothing. A setting
  makes it only show the call, or do nothing.
- **Next pair** and **Swap lanes** buttons.
- **Buttons** is a new tab on the board page: the pin of each button, a contact that closes or opens, and how to wire them. All are optional.
- **TrackMate DragPro 2000, 3000 and 500** (wired) as timing hardware: the unit runs its own Christmas tree, with handicap and win lights. You get the
  reaction time, the splits, the speed and the ET. Not tried on a real unit yet.
- **TrackMate's call button** stops the run as well, through the computer.
- **A pin may be typed as a number:** 25 is D25.
- **Fixed:** after an abort the lamps on the screen went on with the tree, even to green. They go out now.

## 0.9.3 — TrackMate lanes

- **The lane you choose for a TrackMate sensor now counts in the race.** Before, sensor 1 was always the left lane and sensor 2 the right one.

## 0.9.2 — six points from the list

- **Connect opens the right port.** It opens the board that is remembered, or asks which port it is, on every page. It no longer takes the first port of
  the computer, which could be a TrackMate. **Choose another port…** is new on the board page.
- **Swap lanes** (S, and on the Race Director page): the two racers of the next pair change lanes, for that pair only, before it is called.
- **Rain delay in the race window:** the next pair waits until it is over, or press **Go on anyway**. A pair on the strip finishes. No time changes.
- **Correct a saved result:** change a foul or the winner of a saved run on the event page. The order, the ladder, the points and the records follow; the
  times never change, and the event keeps a note of it. A winner that others already raced after can not be changed.
- **Championship points on the result screens**, once the event is saved: the points of the evening and the place in the series.
- **Gone:** the "Archived" filter of the cars, a leftover from SlotForge Timing that did nothing.

## 0.9.1 — the timing board

The board sketch is now 1.1.0: upload it once more, then press **Put these pins on the board**. A board with sketch 1.0 keeps working.

- **Nothing gets lost unseen.** Every line of the board has a number and a check. A damaged line is not believed; after a lost one the app asks for the
  last beam changes again, so the times stay exact. When too much is lost, the race says so.
- **A trembling car is no red light.** The staging beams ignore a flicker of up to 2 ms (a setting). The time stays the moment the car really left.
- **A beam that keeps switching is named**, on the hardware page and in a race. It can no longer disturb the other beams.
- **Sensor test:** how often every beam breaks, and how long the last break took.
- **Sensors & relays:** which way sensors, relays and lamps switch. Relay modules that switch on at a low signal can now be set up.
- **A new board** is no longer shown as if it had its pins already: one button puts them on.
- **Lane power explained:** the board only gives a signal, a relay module per lane switches the track voltage. With a drawing, also on the printed pin map.
- **A better wiring guide:** resistors against motor noise, the 5 V supply, lamps, light on the sensors, and a Mega that is still wired for SlotForge Timing.
- The logic test of the sketch now also runs with the C++ build tools of Visual Studio.

## 0.9.0 — first test version

SlotForge Stage, forked from SlotForge Timing 2.12.2, becomes a slot car drag racing app.

- **Its own identity.** The app is called SlotForge Stage, with its own icon (the two lanes of a drag tree on the SlotForge red tile), wordmark and
  slogan ("Every thousandth counts"), and a start-up window whose little tree runs a Full tree while the database opens.
- **Its own data.** The database lives in its own folder (`%APPDATA%\slotforge-stage` on Windows), backups in `Documents\SlotForge Stage backups`,
  and the app id, file names, backups and exports carry the Stage name. SlotForge Stage and SlotForge Timing can run side by side and never touch
  each other's data: a Timing backup or export is refused with a clear message.
- **Standing on its own.** No Paddock, shared library, Telemetry, Circuit track import or timing-legacy link.
- **The drag engine:** units, rule profiles, strips, the tree, the run state machine, the judge, events, records, the simulator and time slips.
- **The SlotForge Stage board firmware** for Mega, Uno/Nano and ESP32 (SFSTAGE protocol), with the app link and a virtual board.
- **The race window:** calling, staging, tree, result, reruns, fouls and undo, with the race screen, the time slip and a card per lane.
- **Events:** qualifying, ladders, bracket races with dial-ins, match races, King of the Hill, index classes, series and records with a backup rule.
- **Pages:** Home, setup guide, Database with Beam Check, Record Book, statistics, Race Setup with rule profiles, and drag calculators.
- **Screens:** 26 drag widgets, six ready-made race screens, result screens, time slips to print or save, phone pages and a Race Director page.
- **Continue after a crash:** a race that was interrupted comes back on Home.
- **The lap racing of SlotForge Timing is gone:** its engine, pages, widgets, board sketch and tests.
