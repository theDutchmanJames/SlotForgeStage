# Changelog

## 0.11.0 — a second board for the lamps

- **Lamp board:** a second Arduino or ESP32 that only drives lamps far from the timing board: win lights at the finish, a copy of the tree, or both. It has the same sketch, works next to any timing hardware and is optional. The race goes on without it when it drops out. Its page is under App Settings, Timing Hardware.
- **Two boards of the same type** are told apart by what is on their pins, when one of them is the lamp board.

## 0.10.1 — the whole app reviewed

Every part of the app was gone through, and what came out of it is fixed. The board sketch is now 1.2.1; a board with an older sketch keeps working.

### Fixed: the result of a race

- **A foul called while a run is held for review counts.** It was lost before, so the wrong racer could win.
- **A dial-in changed after an abort or before a rerun is used.** The pair was called with the old one before.
- **King of the Hill:** Next pair no longer sends a challenger out alone, and the hill can not go to somebody who did not race.
- **Bracket and Index setups on the standard rules have a breakout**, as Home and Help say.
- **An index profile uses the class index** in a ladder, King of the Hill and match races as well.
- **Both lanes run out of time: rerun.** With a handicap the slower dial-in always lost before.
- **A car that never staged** no longer beats one that left a thousandth too early.
- **A red-lit car keeps its ET**, also when it finishes last.

### Fixed: safety and hardware

- **Abort and Rerun switch the lane power off** when the board does that. The power stayed on before.
- **Cut the power after the finish** also happens when you accept the run early.
- **Continue after a lane call gives the full countdown again.**
- **The win light follows the director's changes**, and goes off when there is no winner any more.
- **ESP32:** the wiring texts are for 3.3 V.

### Fixed: your data

- **A race that was interrupted is kept.** Starting another one asks first.
- **Large photo collections** no longer make the lists of cars and racers fail.
- **Backups to a USB stick** (exFAT or FAT32) work.
- **An item opened with Find** keeps its photos, notes and own fields when you save it, also in a large collection.
- **The widget theme of a layout is saved.**
- **"SQLite request queue is full"** no longer appears when a busy computer draws several pages at once.

### The spoken calls

- **You hear what matters.** The winner after a double breakout, the next pair after a qualifying run and "on deck" at the first pair were often never said, because the figures of the run were in front of them. Now who won, who comes to the strip and who is next always come through, and the figures make way when it gets busy.
- **26 new calls:** the pair that comes to the strip and in which lane, the session or round that begins, lane choice, the dial-ins, ten seconds left to stage, a racer who is out, swapped lanes, no winner, a decision of the race director, a changed result, a result that is taken back, the end of qualifying, a strip record, a racer's best run, run stopped, the pair runs again, a racer who calls, the repair pause, the race goes on, a rain delay, timing connection lost and restored, King of the Hill, the score of a match race and the end of the event.
- **Stops come first.** A stopped run ends everything that is being said; a racer who calls, the shot clock and a lost connection cut off the figures and the news.
- **New sentences,** at least two for every call. A red light says how much too soon, a double breakout says who had the bigger one, and without a speed trap the figures are said without a speed (nothing was said before).
- **Your audio sets keep what is yours.** Ready-made sentences are renewed; a sentence or recording of your own stays, and a call that was off stays off. In a new set the staging calls, the dial-ins and a racer's best run are off.

### Better

- **km/h everywhere** when you chose it: the race window, the slips, the results, the phones, the spoken calls and the widgets.
- **Repair pause** has a button in each lane card.
- **The Race Director page** can finish a run that is held for review.
- **The full-screen race screen asks less of the computer:** the page under it is no longer drawn.
- After an abort the bar and the time slip no longer ask to accept a run that was stopped.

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

## 0.9.0 — first version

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
