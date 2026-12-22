# Changelog

## 2.12.2 — 2026-12-21

- **The race screen asks less of the computer.** A new number restyles only the widget it is in, not every widget; a widget without a fault is no longer marked as such at every update; the pulsing dot of Race Control no longer redraws the page all the time; and Race Control is not drawn behind the full-screen race screen. Nothing looks different.

## 2.12.1 — 2026-12-21

- **Linux: the app's own icon** in the menu and the dock. A grey gear showed instead, because the package had one very large picture, a size Linux does not look for.
- **Race Control's order list:** a driver's name keeps its room when the driver has several labels (a call, in the pits, out); the labels go under each other.

## 2.12.0 — 2026-12-21

- **The heat plan on Home is drawn as cards.** Every heat has its own card: the lanes with their number and colour, the driver with their picture, and under it who waits. The first heat is marked. The facts of the plan stand on one line beside its title, a warning (not everybody races as often) stands out, and with many heats the first two rows show, the rest after *Show all heats*. *Shuffle again*, *Print the heat list* and the list of how often every driver races stay.
- **Swap two drivers by dragging** one onto the other, or onto a free lane; clicking one and then the other still works.
- **The Qualy Shootout on Home** shows its rounds on one line, with their minutes and the break between them, and a card per group with every driver once and the lane of each round behind the name (it was a table that repeated the lane and the group for every driver). It also says that the break comes between the groups.
- **A race no longer refuses to start with "The catalogue changed"** when only a setting was saved after Home was read: the first time a new heat race was opened, or when Start race followed a choice on Home within a few seconds. A driver, car, track, team or setup that really changed still asks to open Home again.
- **The driver selection on Home** shows a helmet for the ninth and later drivers without a picture (it showed a broken picture).

## 2.11.1 — 2026-12-21

- **Faults Grid found in the shared widgets, fixed here too:** Fuel Level with its value before or after the bar draws a bar of full height (it was 3 px thick, and the editor called the widget too small), and a theme's own fuel bar keeps clear of a slanted side. A widget title that is hard to read on the background really drawn (a purple best lap, a light theme, a car colour) takes the nearest shade that reads; on a slotcar or team picture it is white with a dark edge. Race Overview has a line of its own for the race up to 6 : 1, so its name, the lead and the fastest lap are not cut short. Head to Head fills its widget in Heritage and names keep their last letters. A delta widget's title and the record holder's name stop before the badge. Gap to Class Leader says "Leader".
- **The screens after a race on the second screen** keep the headline font of their look, and the names under the slot cars are larger.

## 2.11.0 — 2026-12-20

- **Widget titles no longer push the value around.** A title is now a layer of its own: the value sits in the middle of the whole widget and is as large as the widget allows, with or without a title (often nearly twice as large in a small widget). A title without a size of its own grows and shrinks with its widget and stays in its corner. Only widgets that fill up with lines (Leaderboard, Heat List, Needs Attention and such) keep the title as their heading.
- **Values are centred by their figures,** not by the line they are set on, so no font sits a little high or low; short phrases such as "14 laps to go" stay on one line.
- **Delta Timers fit any widget:** the value and the badge are sized together, so neither is cut off in a small widget, and both fill a large one.
- **Fuel Level:** the themes' bars no longer predict laps, and *Fuel value placement* puts the percentage before, after or above the bar.
- **Available Tyres** are drawn as large as the widget allows, in as many rows as that takes.
- **Fastest Lap Banner:** the clock fills the left edge, in the look of each theme. **Race Flag** in Grand Prix TV: the colour runs from top to bottom. **Endurance:** the slanted stripe beside the lane number is gone.
- **Service Stop, Penalty to Serve and Fuel Range** show their value alone, without a second line under it; several waiting penalties are counted before the time ("2 × 00:10.0").
- **The All-in-One cards are redesigned to be read from a distance:** Lane Card, Timing Bar, Driver Dashboard, Pit & Service Card, Strategy Card, Sector Bar and Best Sectors. Each card is divided into tiles that fill it completely, every value as large as its tile allows, with a layout of its own for a small, a normal, a wide and a tall card, in the look of each widget theme.
- **You choose what the cards show.** On Lane Card, Timing Bar, Driver Dashboard and Best Sectors every value is a list under *Content, Values*: lap times, gaps, laps or time to go, fuel, tyres, Push & Save, penalties, repairs, stint time, or nothing, which gives its room to the others. Cards in your layouts keep what they showed.
- **Pit & Service Card says what to do next** in large letters (pit for a penalty, repair, fuel or tyres, or stay out), and counts the stop down in the pits. **Strategy Card** sets the laps the fuel and tyres last against the laps to go.
- **The "Live" badge is gone** from the cards: a state shows only when it says something (in pits, retired, finished).
- **More widgets redesigned in the same way,** with large values on tiles in the look of each theme: Race Info, Endurance Clock, Race Control Banner, Leaderboard, Heat List, Next Heat, Safety Car Target, Damage, Repair Timer, Car Failure, Balance of Power, Push & Save, Class, Class Position, Track Record, Stint Timeline and Race Lap Counter. Each shows a short label with every value; a title you type yourself takes the place of the first label.
- **Leaderboard:** the rows fill the widget, with the names of the columns above them (a switch), the place on its plate and the fastest lap on purple. A row design of your own draws as before.
- **Heat List** marks the winner in the heat itself and shows every driver on the lane colour; **Next Heat** does the same; the **Stint Timeline** shows who drove how many laps, who drives now and who is next.
- **The Start, Pause, Stop, Yellow Flag and Red Flag buttons have an icon** in the colour of what they do, and fill with that colour while the flag is out.
- **Lap Times List:** up to 6 columns (was 3).
- **Endurance and Grand Prix TV names:** the number plate and the lane bar can be seen on a lane-coloured widget, and the name starts right beside them at every size. **Endurance positions** no longer have the class-coloured stripe unless you switch it on. **Heritage positions** are a round plate with the lane colour around it, no square behind it. **Grand Prix TV's Race Flag** has no red edge any more. **Gap to Leader** and **Lap Number** can be read on every lane colour (the gap was red on a red lane in Endurance and Heritage, the lap number grey).
- **The widget settings are reorganised.** The folders stay, but inside each are now subjects of one line that say how they are set ("Border: As the theme", "Columns: 3 shown"); one is open at a time. Seldom-used settings wait under *More settings*, a setting that depends on another appears when that one is on, and what does nothing for a widget is not shown. An amber dot marks what you changed, with *Back to standard* beside it. *Find a setting* knows the older names too.
- **Type the exact place and size of a widget** under *Arrange, Position and size*.
- **Copy and Paste the look take everything along.** They only copied the background, border, stripe, shape and spacing. Now the widget theme and its touches, fonts and text, glow, effects, slant, lap flash, number format and colour rules go too, and between two widgets of the same kind their colours and style. A copied widget theme's colours are no longer fixed on the other widget. The lane, place, size, title text and what a widget shows stay.
- **Saved styles keep the whole look as well,** as Copy the look does: the widget theme and its touches, glow, effects, slant and the widget's own colours were left out, and a theme's colours were fixed on the widgets that used the style. Styles you saved before keep working as they did; save them again, or use *Update linked widgets*, to complete them. A style never changes the colour rules, the decimals, a picture set, a row design or what a widget shows.
- **The screens after a race are remade to be read from a few metres away.** Everything fits on one screen: the winner and at most three facts on top, under it one subject that fills the rest, with names and times about four times as large as before (the fewer cars, the larger). Buttons at the bottom right change the subject: *Result*, *Title fight*, *Photo finish* and *Race story*; in a break *Next heat*, the last heat, *Standings* and *The heats*. *Open in Results*, *Save a result card* and *Announce the result* are under *More*. All five looks keep their own style.
- **The second screen shows every subject after a race in turn,** now with the photo finish too. A long list goes up and down by itself.
- **The gaps in the result count time penalties and corrections,** as the places do: a car with a 5-second penalty still showed its gap from the track. A round of a Qualy Shootout shows its best laps.
- **Removed widgets:** Driver Results Card, Starting Grid, Lap Validity and Ideal Lap. A layout that has one keeps working without it.

## 2.10.3 — 2026-12-19

- **Flashing flag lights on the SlotForge Mega, Nano and Uno.** On the board's Timing Hardware page, *Flag lights* sets the yellow and the red flag to **Steady** or **Flashing** (twice a second), kept on the board with *Save*. Red flashes for a red flag, a call and lost contact with Timing, and stays steady for a pause and the finish; the five reds of the start light never flash. Yellow flashes the flag lights and the start light's yellows. Flashing red needs sketch 1.2.0 (download it from the page and upload it).
- **The SlotForge boards' page never overwrites pins it has not read.** Changing one pin, or pressing *Save*, in the first seconds after connecting could replace the board's whole layout, and after choosing another board the first board's pins could be saved on the second. The page now waits until the board's own pins are read, and forgets them when another board is chosen.
- **The start lights go out when Race Setup says.** The wait after the fifth light began a second late, so "out after 1 to 5 seconds" was really 2 to 6. It now starts as the fifth light comes on.
- **The SlotForge boards' buttons count during the start lights.** A call pressed during the restart lights after a red flag was ignored, and the race restarted by itself: it now calls the restart off. After a call that aborted a start, with the track power off before the start, all five reds stayed on through the next countdown: they now come on one by one. A yellow button pushed in before lights out slowed the track and showed yellow while the race said green: the race now gets its yellow flag. And a central call that is still pushed in when the start lights begin is said on the race screen.
- **The Race Flag widget.** The warning that a random yellow flag (or Safety Car) is about to come flashes in the theme styles too; it looked like the yellow flag itself. As text, "YELLOW FLAG" no longer runs out of a small widget.
- **The red flag on the race page** no longer says the power is off when *Track power during Red* is on.
- **The SlotForge Mega, Nano and Uno's call buttons follow Race Setup's Track Call, as a Trackmate's do.** A call always stopped the race with a red flag, whatever Track Call said. The board still cuts the track the moment a button is pressed; Timing then decides: a lane's call button is a yellow flag and a call for the Race Director, and the central call does what **Track Call** says (Yellow then Red, Yellow, Red, Track power, or Disabled; in Solo it switches the lane). The track then comes back as **Track power during Yellow / Red** says: on during yellow means slowed (the lowered voltage), off means off. Note that the default for a red flag is **On**, as on a Trackmate: switch *Track power during Red* off to keep the track dead during a red flag. A central call that is still pushed in keeps the track off until it is pulled out.
- **A pit stop survives a pulled cable on the SlotForge Mega, Nano and Uno.** When the USB cable came out while a car stood in the pits, the stop ended at once and was judged as if the car had driven off (leaving early could cost penalty points). The stop now stays, as with a Trackmate: the race stops for the timing fault, and when the board is back it says again which cars stand on their beams. A car still there carries on with its stop; one that was taken away meanwhile has its stop ended.
- **A silent SlotForge board stops the race.** A board that stays connected but no longer sends anything (a hung board or USB adapter) went unnoticed: laps simply stopped counting. As with a Trackmate, a few seconds without a word from the board in a running race is now a timing fault: the race stops with a red flag, and the restart waits until the board talks again.
- **A pit hold time of 0 on the SlotForge boards** meant 2 seconds; it now means the shortest stay the board reports (a quarter of a second).
- **Pit stops on the sensor with SlotForge Mega, Nano and Uno.** As on a Trackmate: a car that stops on its finish-line beam for the pit hold time of the race (2 seconds unless the race says otherwise) is in the pits, and its lap counts from when it arrived. The stop ends when the car drives off, or as the Service Stop says: its timer, the Race Director, or the driver taking the car off the track, putting it back and driving off. A car that drives through is never a pit stop. This needs sketch 1.2.0 on the board, which now also says when a car stands on a beam and when it has gone: download it on the board's Timing Hardware page and upload it. With an older sketch the Pit buttons still work, and a race with pit stops says that the sketch needs updating. Not yet tested on a real board.
- **The lap delta badge stays inside its widget after a long lap.** A difference of a minute or more ("+1:09.970") ran out of the red or green badge on both sides in the race screen beside the race controls, which is drawn smaller than it really is: the badge was measured on the screen and compared with its full size, so it looked as if it fitted. It is now measured at its real size and made smaller until it fits, as in full screen.

## 2.10.2 — 2026-12-18

- **Sector times on the Live Race window at the beam.** On a second screen the sector widgets kept the last lap's times until the car crossed the line, then changed all three at once; the race screen itself showed each sector as the car passed its beam. The Live Race window now does the same.
- **No more stutter at the finish line.** At every lap the race screen froze for a moment, longer in full screen and on a laptop: the lap flash put two new layers in every widget of the lane, and widgets such as the lap list, the fuel strip and the sector boxes were rebuilt whole when one figure changed. Each of these made the browser check the whole page's styles again. The flash layers are now made once and used again, a widget that only changes its figures or colours is updated in place, and a widget whose size did not change is not measured from scratch. The Race Control clock ticks without rebuilding either. On a two-lane race screen with 48 widgets, a lap crossing now takes about half the time and an ordinary screen update less than half.
- **A faster race screen in a layout's own font.** A time that only changes its digits (the race clock, lap and sector times) keeps the size it was fitted to, so the widget is not measured again on every change. This only worked for a few of the app's own fonts; it now works for every font whose digits are equally wide, as in most fonts. A layout in such a font redraws its race screen several times faster.

## 2.10.1 — 2026-12-18

- **Serial Port Sensors: Scalextric RMS style lap detectors.** A new timing interface for detectors that signal on a serial port's pins, as PC Lap Counter's Scalextric RMS interface uses them (for example the Slot Train current detector on a USB-to-serial adapter). Lane 1 is on CTS and lane 2 on DSR, as in PC Lap Counter; DCD and RI can take lanes 3 and 4. A lap counts when a pin changes either way (the first change of a pass counts, the car leaving does not), or only when it switches on or off. DTR and RTS stay off unless a detector takes its power from them. The light of every pin shows when a car is on its sensor, so the lanes are found without a race; the Live monitor (Diagnostics) shows every pin change with its time and how many times a second the pins are read. Use the virtual sensors to try it without a detector. A lost connection stops the race, and Timing reconnects by itself when the port is back. Not yet tested on a real detector.
- **The themed fuel bars read from across the room.** In Endurance, Night Race, Heritage and Grand Prix TV, the fuel widget was a small picture with its own frame, shrunk into the widget: a widget inside a widget, with tiny text. It is now drawn on the widget itself: the percentage large, the laps it lasts beside it, and the theme's bar across the bottom (Endurance's slanted navy cells, Night Race's neon segments, Heritage's petrol sight glass with E and F ends, Grand Prix TV's slim white segments). Low fuel turns the bar to the theme's warning colour with a short PIT, BOX or REFUEL. It grows with the widget and fits wide, square and narrow widgets.
- **Coloured lap times in the Endurance and Heritage themes.** Heritage printed every lap time in its navy ink, so the purple, green and yellow of a coloured lap (the Lap Times List with lap colours, the sector widgets) never showed. Endurance showed them, but its yellow was hard to read on the white lane cells. Both themes now print the colours in darker shades of purple, green and gold that read on their light lane cells; your own Timing Colours still win.

## 2.10.0 — 2026-12-13

- **Sector times from the SlotForge Nano, Uno and Mega.** Their sector sensors (two per lane: three sectors a lap) were wired and sent, but Timing did nothing with them. Now every lap gets its three sector times, and new widgets show them: **Sector Bar** (the lap being driven, sector by sector, the sector in progress against the driver's best of it), **Best Sectors** (the best of each sector, the ideal lap and the time still to find) and **Sector Tower** (every car with its sectors), in every widget theme; and a **Sectors** folder with Sector 1-3, Best Sector 1-3 and Ideal Lap as widgets of their own. A sector is purple when it is the fastest of all, green for the driver's own best, yellow when slower.
- **Timing Colours** in Widget Settings: the purple, green and yellow of the sector widgets, the Driver Dashboard's last-laps bars and the Lap Times List's coloured lap follow the widget theme, or your own four colours, for the whole layout or the widgets you choose.

## 2.9.0 — 2026-12-13

- **Shared car library 1.2.1** (from Paddock v1.10.4): the library also takes races from **SlotForge Grid**, the digital-racing app, and stamps every race with the app that recorded it. Timing's results, records, statistics and Home cards show only the races Timing recorded, so Grid's digital races (car slots, not lanes) stay out, and a race corrected in Paddock stays in. Timing, Paddock and Grid ship the same library again.
- **SlotForge Nano, SlotForge Uno and SlotForge Mega: one sketch, as the Setup Guide wires them.** Timing Hardware has an entry per board. The Nano and the Uno now follow the guide's chapter *The Arduino Uno R3 or Nano V3 instead of the Mega* (guide v1.42): the same sketch, page and race behaviour as the SlotForge Mega, on the board's own pins. *Start from the guide* offers the guide's **layout A** (1-2 lanes, everything of parts 1 and 2: lanes on A0/A1, sectors on D4-D7, lane calls on A2/A3, central call and yellow button on D2/D3, Relays A and B on A4/A5, the start light bridge on D4-D10, flag lights on D11/D12) and **layout B** (3-8 lanes: lanes on A0-A5, D8, D9, relays on D6/D7, with the track call, yellow flag and flag lights). Each page draws its own board, and the sketch download is named after it (SlotForgeNano, SlotForgeUno, SlotForgeMega).
- **SlotForge sketch 1.1.0** (for a Mega too: download it from the page and upload it; the Mega's pins and behaviour are unchanged). It says which board it runs on, and keeps its text in flash, so it fits the 2 KB of a Nano or Uno (63% of RAM).
- **The old SlotForge Nano / Uno sketch is removed** (its own wiring with pit sensors, LED strip and buzzer, from before the guide): its page, firmware and code are gone. A setup that used it now has no timing hardware chosen; choose SlotForge Nano or Uno and upload the new sketch. The Trackmate page's virtual Trackmate keeps working (its own small simulator now).

## 2.8.0 — 2026-12-12

- **Qualy Shootout: qualifying in rounds.** A new kind in Race Setup. Under *Rounds* you set the minutes of every round (5, 5, 3 is three rounds, the last of three minutes; up to 10), whether the lanes rotate every round, and the break between rounds. Each round is a timed qualifying, with the break screen between rounds (the next round, its lanes, the best lap of every round so far). Each driver's fastest lap of all rounds counts; a tie goes to the second-best round. With more drivers than lanes, every round runs in groups. Home shows who drives which lane in every round, and says when not every driver drives every lane equally often (on 2 lanes: choose 2, 4 or 6 rounds). The result is saved as a qualifying, so pole picks the starting lane on Home (now with that driver's best lap in each lane), and championships, heat seeding and records take it as any qualifying.
- **Finish practice:** a free practice has no limit, so the race controls now have *Finish practice* (next to Stop). It ends the practice as finished rather than stopped, then the Director's Final Check and the results screen.
- **DS Electronics: the DS-030, DS-200b and DS-300 RC race too** (before, only the DS-200 and DS-300 counted laps; the others were capture-only). The DS-200b and DS-300 RC send the same 21-byte packets as the DS-200 and DS-300; the DS-030's short messages (a lane code and three time bytes) have their own reader. The DS-030 sends no lap counter, so a missed crossing on it cannot be seen. A two-lane box may also send its lanes as the codes of lanes 1 and 2 instead of 8 and 7. The DS-200b and DS-300 RC get 57600 baud as their suggested speed, as Race Coordinator uses. The virtual DS box plays every model. Only the DS-0045 stays capture-only.
- **DS Electronics reconnects by itself** when the connection is lost (a cable that came loose, a box switched off and on): every 2 seconds, and at once when a serial port is plugged in, until the same port is back. A race that was running stays paused until it is resumed in Timing; Disconnect stops the reconnecting.
- **Fixed:** closing Timing while its first screen is still opening no longer shows an error box ("Object has been destroyed").
- **Fixed:** the SlotForge Mega's remembered device stays private, like the other timing devices: phones and second screens no longer receive it.

## 2.7.0 — 2026-12-10

- **Charts and Widget Studio parts in the widget themes.** The Race Chart and saved chart designs have a look in Grand Prix TV, Endurance and Night Race (Heritage keeps its ruled lap chart), and the Chart Editor's preview can be shown in any widget theme. A standard widget inside a Widget Studio widget can switch on any theme's touches for its kind (the Night Race diamond, the Endurance number plate, LEADER in the gap, P1 on white and more), off to begin with; they follow the race like a placed widget's. A themed part fills the height of its row, so the leader's white P1 block and the Endurance plates are as tall as the row with a big number; Endurance has a new touch, *Position on a navy plate (gold for the leader)*.
- **Championship rounds, qualifying and practice on the themed results screen:** the title fight's points cards, standings and award bar take the theme's look; a driver level on points says *Level* (not −0); a qualifying says *takes pole* and a practice *is fastest* instead of *wins*.
- **The race results screen in the widget themes.** The screen after a race (and the break between two heats, and both on the second screen) can be Grand Prix TV (a broadcast result graphic), Endurance (the scoring board), Heritage (the official programme with a WINNER stamp) or Night Race (the neon HUD on glass). New in Customization: **Race Results Screen**, with the looks as cards and a preview of a sample race. The standard follows the theme of the layout the race used. The tab of before is now called **Results Wall**.
- **The Grand Prix TV gantry grows with its widget:** its five pods are drawn one by one under the beam, as tall as the widget allows, the room between them spreading with its width (the lamps were small in a wide widget).
- **The theme clocks, flags and start lights are the whole widget**, not a plate inside a panel: the Grand Prix TV clock and flag are the white plate with the red edge, the Endurance clock and flag the white scoring band (the flag's colour fills its left part), the Endurance scoring board of lights the white board. The theme start lights draw only their lights, as large as the Original ones (no count line, no frame of their own).
- **Every theme touch on any widget, in any theme.** Under *Touches from the other themes*, a widget can borrow any cue of another theme (Classic too): the Endurance number plate on a Night Race name, the Night Race neon diamond on an Endurance position, Heritage typewriter figures on a Classic lap time, and so on. A borrowed cue keeps the widget's own text colour; a borrowed surface brings a text colour that reads on it.
  - *Tyre picture* (Current Tyres) and *Weather pictures* (Weather Forecast) can be any theme's, or the standard one, in any theme.
- **Theme review fixes:** a theme's flag (chip, plate, cloth, flooded glass) is fitted to its widget instead of running out of it; the flooded flag's title reads on its colour; Night Race's glow keeps a widget's own text colour; the LEADER word is bigger in Night Race and brighter in Grand Prix TV; the Heritage fuel bar shows its figures larger with a LOW · REFUEL NOW warning; the Heritage leaderboard column names read on the cream page; titles stay clear of the Grand Prix TV plate and the Heritage pennant; the Heritage roundel's label stays inside it; the Night Race All-in-One place is a diamond like the widgets.
- **Tyres, fuel and weather of their own for the widget themes.** Without a picture set, the Current Tyres widget, the Weather Forecast and the fuel bar are drawn in the theme's way:
  - *Tyres:* Endurance the GT endurance wheel (the compound as arcs on the sidewall, the letter on the centre nut), Heritage the fitter's card tag, Night Race a neon glass hexagon. Grand Prix TV and Classic keep the standard tyre.
  - *Fuel:* a new first choice in *Fuel Bar style*, *The widget theme's own*: Grand Prix TV twenty slim segments (BOX · LOW FUEL), Endurance the white scoring band with ten cells (PIT THIS LAP), Heritage a petrol sight glass with E · ½ · F, Night Race sixteen neon segments (PIT NOW); each says about how many laps the fuel lasts. Classic keeps the Original bar.
  - *Weather:* Grand Prix TV white pictograms, Endurance navy tiles with the state on a white band, Heritage enamel roundels, Night Race symbols bent from neon tube.
- **Night Race remade: a neon HUD on clear glass.** Panels with cut corners made of clear glass (a bright rim, a bevel line, glints of light), the neon in each widget's colour bleeding in from the edges, lane rows lit in their lane colour, the place in a neon diamond, figures in Chakra Petch (a new font, also under *Fonts*), and on the live screens a city at night with a neon grid. Switches: *Cut corners*, *Neon edge*, *Neon diamond*, *Glow*, *LEADER*.
  - *Its own start lights, the Neon gate:* five tall glass prisms that flood with red light, the count in the header, then a huge *GO* for 3 seconds.
  - *Its own flag, Flooded glass:* the whole widget fills with the flag colour and one big word (GREEN, YELLOW, SAFETY CAR, RED FLAG, LAST LAP, FINISH), readable from across the room.
  - *Its own clock, the Light trail:* big neon figures, the race as a trail of light filling to the finish; magenta in the last 10 seconds or on the last lap.
- **Start lights, flags and race clocks of their own for Grand Prix TV, Endurance and Heritage.** A widget without a style of its own (or set to *The widget theme's own*) takes its theme's; Classic keeps the look of before (Night Race's are above). Every look can also be chosen on its own in the widget's style list.
  - *Grand Prix TV:* the gantry (five pods of two), then *LIGHTS OUT – AND AWAY WE GO* for 3 seconds; the flag as a race-control chip (GREEN · TRACK CLEAR, SC · SAFETY CAR); the clock on a white plate with a red edge and a bar for the race.
  - *Endurance:* two start lights, the *LED beam* (five LED panels) and the *Scoring board* (round lamps on the white board), both counting the lights in their header and turning green at the start; the flag on a plate with its call (FULL COURSE YELLOW for the safety car); the clock on the white scoring band.
  - *Heritage:* the riveted *Enamel board* with brass-rimmed bulbs, then *THEY'RE OFF!*; a painted cloth flag on a wooden pole; the clock as *Scoreboard drums* or an *Enamel plate* with the lap in a red roundel. The stopwatch clock is gone: it did not read at a glance.
- **Fixed:** a widget theme's font loading after the race screen was drawn no longer leaves a widget sized for the font of before.
- **The widget themes made their own:**
  - **Night Race is now neon glass:** frosted, rounded glass edged by neon tubes in each widget's colour, the place glowing in a neon ring, the leader's row lit gold, leaderboard rows as glass capsules, and a rainy city behind. Switches: *Neon tubes*, *Neon ring*, *Glow*.
  - **Heritage is now the official programme:** the rows a white results sheet with a dotted line from the name to the figures, the figures typed (Courier Prime, a new font, also under *Fonts*), the race info a red pennant, the clock a stopwatch, the start lights enamel bulbs in brass rims, the Race Chart a hand-ruled lap chart. Each is a switch.
  - **Endurance:** *IN PIT* and *OUT LAP* after the name, a class colour band beside the position (Multi-Class), and a door-number plate (a switch, off to begin with). The Driver Dashboard shows the stint and the next driver swap in an Endurance Race.
  - **Grand Prix TV:** the Logo widget as the dark tile at the top of the tower, a row that flashes green or red when the car gains or loses a place, banners that wipe in, and glass that blurs what is behind it.
- **New widgets:** the *Gap Line* (every car on one line by its gap to the leader, battles marked), the *Endurance Clock* (HOUR 3 OF 6, the time left, a bar from day into night) and the *Stint Timeline* (each team's stints and who is next). They work in every theme.
- **Fixed:** a theme touch that starts off can be switched on in the editor and stays on.
- **New widget theme: Grand Prix TV.** Dark glass panels as on a Grand Prix broadcast, upright capitals in Titillium Web (a new font, also under *Fonts*), white header plates with a red edge, the leader's position on white and the fastest lap on purple. Its touches: a lane bar before the name, the leader on white, the race info plate and LEADER.
- **New for any theme:**
  - *Driver Name* can show a three-letter code (the callsign, else the first three letters: SVE).
  - *Gap to Leader* can show the interval to the car ahead instead.
  - *Position* can show an arrow with the places gained or lost on the car's last lap.
  - *Lap Times List* can colour its laps: purple the fastest of the session, green a personal best, yellow slower.
  - *Current Tyres* can be a ring in the tyre's colour with its letter (S, M, H).
  - Three new widgets in the Race folder: the *Race Control Banner* (the race state and a message: green flag and the lap, yellow flag and the target, safety car, red flag, last lap, chequered flag), the *Fastest Lap Banner* (who and the time; optionally only for 15 seconds after a new fastest lap) and the *Starting Grid* (the cars two by two, as on a grid).
  - *Driver Dashboard* can show the last five laps as coloured bars; *Head to Head* says in how many laps the car behind catches up while it is closing.
  - The race-over screen has **Save a result card (PNG)**: one picture of 1080 × 1350 with the winner, every finisher, the fastest lap, the track and the date, to post or share.
- **Credits:** the SlotForum thanks on Racing Rules now also name Gripping Pneus, Steve-E-D and martincheman.
- **Renamed:** the Arduino box (also called the Arduino Sketch) is now the Arduino Nano everywhere: the Timing Hardware choice and page, the race setup folder, Home, the race messages and the Help. Its page says "Find the Nano", "Use the virtual Nano" and "Save to the Nano". Saved settings and the sketch files keep their old names, so nothing needs setting up again.
- **SlotForge box sketch 1.0.8** (download the new sketch from the Arduino page and upload it to the box):
  - Start/Pause and Track call no longer count a second press when a long press is let go, and a spike on a long button wire is no press. The call-button ladder no longer reads a passing voltage as another lane's button.
  - The box keeps reading the sensors while it sends a long reply: the laps it kept while the PC was away, the settings list and the calibration results now go out a piece at a time. Before, a car crossing during them could be missed.
  - A new box saves its first calibration by itself. Before, it calibrated again at every reset until Save was pressed, so a car parked on the line could leave a lane dead.
  - Saved settings are checked field by field when the box starts; settings spoiled by a power cut during a save go back to the defaults.
- **SlotForge Mega sketch 1.0.1** (upload the new sketch from the SlotForge Mega page):
  - A beam must stay broken for 0.1 ms before it counts, so a spike on a sensor wire (a relay, a motor) is no lap and no jump start. The lap time is still the moment the beam broke.
  - D13 takes no relay or light: the Mega's bootloader blinks it after every reset. The page no longer offers them there.
  - A stray byte before a command no longer spoils it.
- **SlotForge Mega:** Timing sends nothing while the Mega is silent, as it is when it restarts: a byte then could keep it in its bootloader for seconds, with the timing stopped. What was waiting goes out as soon as the Mega is heard.

## 2.6.2 — 2026-12-09

- **Empty pages say what you'd get:** an empty Race Setup system page, Rotation Setups, Championships, Audio sets, Chart Editor, Leaderboard Editor and Picture sets show one card: what the thing adds to a race, a small picture of how it shows on the race screen, and the New button. The seven race systems (Fuel, Penalty, Damage, Safety Car, Tyre Wear, Weather, Push & Save) also offer three ready-made starts each; *Use and edit* opens the New form filled in, and nothing is saved until you save it.
- **Race page:**
  - At S and M the race screen is the real one, shrunk: its text no longer runs over itself.
  - Stop has its own place after the flags, and says *Stop…* because it asks first.
  - The timing hardware is a pill, like Simulated and Saved.
  - On a lane card the race time and lap correctors fold away behind **Adjust**; a lane that was corrected keeps them in sight.
- **One name for making something:** every button that makes something new says *＋ New …* (New fuel system, New slotcar, New profile…), and so does the window it opens.
- **Car make logos:** give a car make its logo once, in the form of any of its cars (under Car make), and every car of that make shows it: set the Mercedes logo on the NSR AMG GT3 and every Mercedes has it. An SVG stays sharp at any size, and a PNG keeps its see-through background. The new **Car Make Logo** widget (Slotcar) shows the logo of each lane's car, as uploaded or in one light or dark colour, and the make's name when it has no logo. The Garage shows the logo before the car's name.
- **Database:** the pictures on the Slotcars, Drivers, Tracks and Teams cards are taller, so a portrait or a car shows more.
- **Fixed, Statistics and Results and Records:** a driver's own picture shows there again, in place of the lane helmet.
- **App Settings:** Home and club, Performance and Updates and help open straight on their page, without a second side list that only repeated the title.
- **SlotForge Mega:** new timing hardware: an Arduino Mega wired as in the Slotcar Timing Setup Guide, with its own sketch (download it from its page). Start from the guide (the lanes and the parts you have fill in every pin), Find a wire (trip a sensor or press a button and its pin lights up), a Test for every lamp and relay, and Save to the Mega. In a race the Mega times the laps to 0.001 s, and its central call, lane calls and yellow button cut or slow the track at once and raise the race's flags; the start light counts down and the flag lights follow the race. A virtual Mega to try it without a board. Tried on a real Mega on the bench (a lane sensor is seen); not yet tested on a track.

## 2.6.1 — 2026-12-07

- **Fixed, race screen:**
  - Night Race: the Race Clock shows its flag colour again (green, yellow, red); the theme's white-to-blue text hid it.
  - Head to Head no longer shows "1 lap" for a moment every time the car ahead crosses the line; a car is laps down only when it has really been lapped.
  - Race Overview: no "leads by Out" or "leads by DQ"; the lead over a car a lap or more down is in laps.
  - Race Overview in practice and qualifying: a car with more laps than the fastest one is no longer drawn on the finish line.
- **Fixed, Database › Statistics:**
  - A track with a very long history (more than about 120,000 laps) no longer shows an empty page.
  - Heat races (which have no lane) are no longer counted as wins from Lane 1 in the lane comparison.
  - The lists of cars and tracks, and their search, are much faster with a large history.
  - Back goes to the page you came from (a car's driver, a track's car…), not to the list.
- **Fixed, Leaderboard Editor:** an effect switched on while previewing another theme is saved as on, whatever the leaderboard's theme.
- **Endurance:** the number on the car-number plate is dark on a light lane colour, such as yellow, so it can be read.

## 2.6.0 — 2026-12-07

- **Widget themes: Endurance, Night Race and Heritage.** A whole look for the widgets of a layout (Background › Widgets › Widget theme), or for one widget of its own. A theme is a starting look: a widget's own background, border, colours and fonts still win, and each theme's touches (car-number plate, light trail, roundel, LEADER…) can be switched off. The leader, the leader's gap and the fastest lap are marked.
- **Effects for every widget, in any theme:** Light trail, Lane wash, Outlined text and Neon glow (text, border and stripe), each with its own strength. Any widget can also have a **Slant** on one or both sides.
- **All-in-One cards redesigned** in their widget theme, and they scale with the widget: the card picks a wide, standard, square or tall shape, and the lap time grows into the room.
- **Head to Head:** a new All-in-One card for the fight for a place or two lanes of your choice, with the gap between them, who is closing and by how much a lap.
- **Race Overview remade as a race board:** a flag block that follows the race, the countdown large, the leader and the fastest lap, and a progress line with every car.
- **Built-in race layouts:** a race setup without a layout of its own uses race cards in Night Race on one to four lanes (five to eight lanes keep the timing rows). Layouts lists both with Copy to edit.
- **Start Lights: six new Light styles:** Gantry, LED cluster, Light bar, Neon rings, Classic bulbs and Tower.
- **Race Clock: an LED board style:** glowing dot-matrix figures, green while racing, yellow under a yellow flag.
- **Leaderboard rows take the widget theme**, with marks for P1, the leader's gap and the fastest lap; out, pit and penalty rows still show. A design can choose "Always Classic".
- **Widget settings sorted by task:** Arrange, Content, Text, Look, Effects, Race states and Saved styles, with a summary on every closed folder and **Find a setting**. The Leaderboard Editor has them too, with **Preview in** any theme.
- **Widget Builder:** a Look strip to preview a design in each widget theme, with its effects and slant.
- **Database › Statistics:** a page for every driver, car and track: figures, form, highlights, the lanes compared, the record as it fell, and every race. The driver pages of the Record Book move here.
- **Fixed:** a refused Download in the update check now says why; Back while a picture set is being saved; a catalogue refresh from Paddock that could fail halfway; a cancel while the database restarts its worker.
- **Under the hood:** the app is now written in TypeScript.

## 2.5.4 — 2026-11-30

- **Results and Records: a page for every driver.** *Full history* (and a top-3 card) now opens a page instead of a window, with tabs:
  - **Overview:** races, wins and podiums with their share, average place, laps and distance, best lap and track records held; the form; highlights (first race, first win, longest winning run, the car with most wins).
  - **Cars:** every car the driver raced, with races, wins, podiums, laps, when it was raced, and the best lap on every track (gold when it is the track record). A car opens it in Slotcars.
  - **Tracks:** races, wins, average place, the personal best and its car, and the gap to the record; a personal best can be taken out here.
  - **Head to head:** every rival, and who finished ahead in the races they drove together. A rival opens their page.
  - **Every race:** with the car and the lane, filtered by car, and saved as CSV (now with the car and the lane). A race opened here goes back to the page.
  - **Open in Drivers** opens the driver in the Database.
- **Fixed:** the value of a widget with a title sits on the middle line of the widget again (since 2.4.0 it sat lower, in the middle of the room under the title). It never moves onto the title.
- **Record Book:** Personal bests has a heading like Track records (the title with a line beside it), and its cards start on the same line as the record cards.

## 2.5.3 — 2026-11-30

- **Race over: Photo finish.** A track strip with the finish line shows where every car was when the winner crossed it, with the gap in time and in metres (or feet), worked out from the length of its lane and its best lap.
- **Home, Personal bests:** with two drivers on the grid the card is a timing screen: two columns in their lane colours, each with the picture, the best lap large with its car and day, and the record or the gap to it; the gap between the two in the middle. In a light theme the columns fade into white.
- **Home, Head to head:** with two drivers on the grid the card is new: split in their lane colours with a helmet each, the score in the middle and a tale of the tape (wins, best lap, podiums and the run they are on) in the races they drove together.
- **Fixed:** Start a race sits halfway over the cover photo of Home again (since 2.5.0 it sat under it).
- **Record Book:** the three fastest drivers of a track, by their personal best, next to the track records. It shows the track of the Track filter, else the first track; a card opens that driver.
- **Changed:** Start a race no longer has **Draw lanes** and **Clear all**: the card is as it was before 2.5.2. Drivers and cars already on another lane stay greyed out.
- **Credits:** the SlotForum thanks are updated.

## 2.5.2 — 2026-11-26

- **Solo:** a new kind of session for driving and testing on your own. One driver and one car, on any lane: Switch lane (the Track Call button, Tab, or the button on the race page) tells Timing which lane the car is on, or it follows the car by itself. Widgets set to the new lane "Followed" show the lane the car is on, with the best lap of that lane. The results show your laps by lane and car.
- **Small things that help on a race night:**
  - The computer and its screen stay awake while a race is on.
  - **Ctrl + Shift + lane number** takes back a lap counted by hand.
  - **Undo DNF** when you check the results.
  - "Saving the results…" while a race is saved.
  - Phones reconnect at once when you tap "Reconnecting", or when they wake up, and the Race Director page names the race and the heat.
  - Start a race: **Draw lanes** (by lot, with Undo) and **Clear all**; a driver or car already on another lane is greyed out.
  - The race check says when the setup uses a deleted layout, audio set or system, or a Solo layout without Followed widgets.
  - Record Book: "Data as of" and **Refresh**.
  - Choice questions work with the arrow keys and Enter.
- **Race night safety nets:**
  - Stop in a heat race asks: **End this heat** (then the break and the next heat) or **End the event**.
  - **Retire car** on every lane card (⋯), also on the phone: the car is listed as DNF and the race no longer waits for it. Undo puts it back.
  - A **recovery pill** in the race bar says when the race was last saved for recovery, and turns red when that fails.
  - **Reconnect** in the race bar when the Trackmate or Arduino box drops out.
  - **Save results to a file** when the results cannot be saved: Import reads it back.
  - Phones and the second screen: a **Live / Reconnecting** pill, the clock stops on old data, and Race Director buttons show **Sending… / Done**, or why nothing was done.
- **Fixes from an app-wide check:**
  - Race-night risks: resuming with DS or plugin timing, remapped pit sensors, the SQLite worker restarting after a crash, a race without a limit, the championship check on Home, imports that doubled races.
  - The race: an aborted start, the Review laps panel, Space after red, timing hardware locked during a race, track power after a disconnect, a silent Trackmate.
  - Live screens and phones: reconnecting after an error, staying in step, commands for the right heat, a double-tapped Pause, logins that last, private settings kept off phones.
  - Speed: the race screen paints less while hidden or in full screen, Home, Results and the Record Book read less.
- **Changed:** with a Trackmate or Arduino box the track power now goes off at the finish and stays off through the break between heats; it comes back on at the next start.

## 2.5.1 — 2026-11-24

- **The second screen before a race:** your Home page for the audience (banner, the next race with its line-up, your cards, "Starting soon"). It switches to Race timing by itself when you press Start race, and back to Home when you leave the race. Move the mouse for the Live Race pages.

## 2.5.0 — 2026-11-24

- **Swap Seats:** a heat race where every lane has its own car and the drivers move from lane to lane, so everyone drives every car. Choose it under Race Setup › Heats › The cars, pick the car of every lane on Home, and the results show how every car did.
- **A new app icon:** two crossed chequered flags in red and white, in the style of the other SlotForge apps.
- **Fixed:** the Weather card on Home had dark words on its dark sky in the light themes.

## 2.4.0 — 2026-11-22

- **A new look on every page:**
  - Home as a broadcast-style page with seven new cards, Start a race for up to 8 lanes and the club logo.
  - Race Setup, Database, Customization and App Settings with a side list of sections and calmer cards.
  - The screens after a race as broadcast graphics, also on the second screen for the audience.
  - Race Control: a window of its own while a race is on.
  - Live Race: the classic board, driver stats as tiles, and a Lane Desk under the widgets.
  - Race report PDF with a page for every driver, in colour or monochrome.
- **Find everything:** every kind of thing, a preview with actions, and Recent.
- **Help:** "?" and F1 on every page.
- **Lap explorer:** after the race, on the Race Director page and in the race window.
- **Finalize results:** the heat named, your changes with undo, and a heat can be run again.
- **Championships:** real round dates, a season strip, a calendar file and a points tally.
- **Rotation setups:** lanes from the track, participants from an entry list, and lane fairness.
- **Multi-Class** classes from the entry list; a **virtual rival** can be added in a lane.
- **Balance of Power and Time Tokens** as named profiles.
- **Import and Export:** every backup listed with Restore; an import can replace or skip.
- **Database:** Track, Driver and Team sheets, and a safer driver delete.
- **Layout Editor:** try a layout with a sample race, and see which setups use it.
- **Trackmate:** a Live monitor with lap times, and Track power with its state and rules.
- **Pit Lights:** choose each pit sensor's lane in Lane Check.
- **Shared library:** a race that failed can be retried or removed.
- **Update check:** the same one every SlotForge app has.
- **Much faster with a large history** (measured with 2,500 races, 450,000 laps and 800 cars):
  - Home statistics 88 s → 2 s, a car's statistics 70 s → under 0.1 s, records 77 s → 1.4 s.
  - Results and Records 167 s → 5 s, a page of the car list 3 s → 0.2 s.
  - A backup 261 s → 162 s, and Timing keeps working meanwhile.
  - The first start with a big history is 4x faster and shows progress.
  - The Layout Editor and the race screens are faster.
  - Updated shared-library engine with faster statistics, lookups, backup and restore.
- **Fixes:**
  - A full code review, with fixes in every area.
  - Penalties, disqualification, yellow flags and pit time during a pause.
  - Arduino after a reboot or a late connect.
  - DS split packets.
  - Hardware lap times on the window's own clock.

## 2.3.0 — 2026-11-17

- **Problems are visible:**
  - Home shows chips that open the page where you fix them: timing hardware connected but not in use, results waiting for the shared library, a failed automatic backup.
  - The app's own dialogs replace the Windows pop-ups. They name their buttons, Escape cancels, and laps keep counting while a question is open.
- **Updates and diagnostics:**
  - On start, the app checks GitHub for a newer release and shows it on Home. It only notifies and never installs anything; the check can be turned off.
  - **Save diagnostics** writes a bug-report file without passwords, names or user folders.
- **Setup guide for a fresh install:** track, drivers, cars, timing hardware, a sensor test and a 3-lap test race. Every step can be skipped, and App Settings, General starts it again.
- **Test sensors** on Home: each lane lights up when its sensor sees a car, and lanes that saw nothing are named.
- **DS Electronics pause choice:** laps driven during a pause are either not counted (as before), or kept and added on resume with the box's own lap times.
- **Virtual DS box and virtual Trackmate** for trying the app without hardware.
- **USB timing hardware is detected when plugged in:**
  - A remembered device reconnects by itself.
  - Another one is offered on Home.
  - DS now remembers its port.
- **Automatic backups** every day or week the app is used, keeping the newest few (Import and Export).
- **Records with the shared library:** a race the library has not accepted yet still counts in records and on Home, marked "not yet in the shared library".
- **Sharing results:** Save as web page, Save as CSV and Copy as text (for a club chat), next to Export to PDF.
- **Driver progress** on the driver card: best and average lap and consistency per track and month, with a small chart.
- **Race Setup:** "Choose systems…" hides the systems a club never uses, from the tabs and from the race setup form.
- **App Settings search** finds any setting by a few words and opens it.
- **Pair a phone:** a one-time QR code logs a phone in to the Race Director. On a phone, the race controls stay at the top.
- **Accessibility:**
  - Every built-in theme meets WCAG AA contrast for text.
  - A focus ring shows on everything you can reach with the keyboard.
  - Animations are reduced when Windows asks for less motion.
- **Fixes:**
  - Results that never reached the shared library because of lap-time rounding.
  - DS pause and resume messages.
  - Lag from DS signal polling.
  - Many issues from a full review.
  - The code was cleaned up: formatter, linter, and split modules.

## 2.2.3 — 2026-11-14

- Support Paddock's Wishlist: unpurchased cars stay out of Timing's catalogue, editors and race selection. Purchasing a car makes the same record available without duplicating it or changing existing history.
- Refresh older Dealership caches when Wishlist support is detected, even if the public catalogue revision has not changed. Preserve cached data on failed refreshes and prevent unverified older selections from racing offline.
- Retain saves and results rejected for Wishlist cars for attention and deliberate retry after purchase or correction, instead of repeatedly retrying automatically.
- Update the shared-library engine and verify purchase, pagination, restore recovery, thumbnails and result delivery with JSON and SQLite storage.
- Add Slotranger to the Racing Rules thank-you message.

## 2.2.2 — 2026-11-13

- Put **Race Sharing** and **Dealership Mode** under **App Settings → Connections**. Connect directly from **Dealership Cars**, with cached cars still available offline and existing result queues retained.
- Improve shared thumbnail reuse and recovery, including photo changes and catalogue refreshes.
- Improve widget auto-scaling, smaller manual text/title sizes, All-in-One layouts, Last Laps spacing and latest-lap emphasis, Fuel Bar number placement, and leaderboard fitting.
- Place Results and Records paging controls with their folders, keeping record grouping and calculations unchanged. Give the Race Setup toolbar quieter theme styling.
- Rework Service Stop release modes: timer, Race Director, or a sensor-observed remove/return/drive-off sequence. Service jobs keep their real durations; early departure preserves fuel added and completed work. Fix recorded timer deadlines and tyre cooling on delayed updates.
- Add Trackmate Track Call input feedback and remove unsupported Phidget hardware integration.
- Update Help and fix issues found during the regression and visual reviews.

## 2.2.1 — 2026-11-13

- Store and reuse shared car thumbnails for catalogue cards; load the full picture for car details.
- Reduce catalogue loading work and avoid overlapping requests exhausting the shared-library queue.
- Enable DS-200 and DS-300 timing through their serial interface. Timing controls starts, pauses, race systems and results; DS start signals never start a race automatically.
- Protect DS lap handling against duplicate/conflicting packets, counter gaps, buffered rejected laps, partial packets across pauses, and inactive lanes.
- Reset DS counter tracking for new Time Token stints and ignore unpaid lanes. Keep disconnect handling working if an observer fails.
- Expand protocol, race-system, catalogue and desktop regression coverage. Physical DS hardware qualification remains outstanding.

## 2.2.0 — 2026-11-10

### Shared car library and racing history

- Use a common same-computer car library with Paddock for car browsing, editing and race selection. Preserve Timing identities and race history when bringing existing collections together.
- Save finalised results, corrections and withdrawals through durable operations with retry, acknowledgement and restore protection. Support resumable history uploads and explicit historical approval in compatible Paddock versions.
- Respect car merges and source-specific simulation settings, reject stale or retired selections, and retain original raced identities and historical evidence.
- Restore the original Results and Records presentation and track/personal-best grouping. Preserve recorded dates, totals, penalties and lap details without duplicate history panels.

### Storage and reliability

- Read paginated SQLite lap history and indexed per-car/session statistics without loading full histories. Repair disposable indexes and summaries while preserving authoritative records.
- Retain editor-save identities across lost replies and reloads, fence stale writes after restore, and drain accepted writes safely when closing.
- Fix Layout Editor opening failures caused by oversized unrelated records; load targeted choices and preview assets.

### Interface and race systems

- Compact Race Setup cards with system icons, expose frequently used system tabs, and improve Home lane/class spacing and Database navigation.
- Make Push & Save the sole pace-related tyre-wear control for new races, preserve frozen legacy race rules, and clarify temperature wear modifiers.
- Update theme-aware SlotForge header/footer branding and related Help guidance.

### Distribution

- Exclude local handoffs, audit reports and design previews from release source and desktop packages. Keep build tools, regression tests, licences and user guides.

## 2.1.0 — 2026-11-03

### Database and performance

- New installations use SQLite. Existing users can convert from App Settings → General → Database storage, request a reminder, or keep JSON. Conversion verifies a separate copy before activation and preserves the original JSON files.
- Read catalogue pages, selected records, race history and Home statistics through a background database worker. Prepare race screens from their referenced assets instead of loading whole collections. Maintain indexed lap summaries and Home totals as results change.
- Store identical image/audio bodies once while preserving each reference's original representation. Bound catalogue thumbnail caches and retain full-quality originals for editing and export. Show database size, shared-media savings, reusable space and available disk space.
- Add verified native SQLite backup and restore for larger collections, retain legacy export/import support, and check available space before staging storage operations. Restore into a separate generation before switching.
- Make finalization, resource recovery and Paddock delivery durable across restarts. Keep correction and acknowledgement identities, reject stale writes, and preserve retry state without duplicating race results or resource spending.

### Paddock integration

- Use incremental catalogue updates and lazy photo loading, preserving offline browsing, signed configuration data and local race settings.
- Include reviewed race context and adjustment information in result delivery. Show Paddock's public technical specifications and installed components in a read-only, grouped view without replacing Timing's simpler local editor.

### Appearance and reliability

- Add the collection-style header with Timing's icon, SlotForge wordmark and “EVERY LAP COUNTS”. Place a 120 × 22 px SlotForge footer on main-menu pages, selecting artwork for light, dark and custom backgrounds, and update the Racing Rules credits.
- Add storage migration, disk-full, abrupt-exit, recovery, media, integration and UI regressions. Require explicit completion from single-process UI checks and block accidental test relaunches.
- Allow a slower cold start of the Windows Phidget helper without relaxing race heartbeat or output-safety deadlines.

## 2.0.0 — 2026-11-02

- Improve DS Electronics capture diagnostics using PC Lap Counter's documented settings and installed DS interface: add 56000 baud, explicit model-specific starting points, DS-0045 capture selection and comparison guidance. DS remains capture-only; no unverified race decoder or control commands are enabled.
- Preserve capture model/connection metadata, report omitted log lines, bound and throttle the monitor, retain connection errors and close ended read streams. Add an offline SlotForge log integrity check, Help guidance and serial lifecycle/UI regression tests.
- Review DS diagnostics: distinguish payload text from capture metadata, validate long rows and omission counts, retain failed-close ownership with Retry disconnect, guard pending port/model changes and stale asynchronous results, and use 4800 as the DS-200 reference starting point. Update legacy screen tests for batched painting, locked models and explicit cleared-log markers. Protocol research remains outside the shipped app.

## 1.99.9 — 2026-11-02

- Follow-up Arduino review: switch removed lane-relay outputs off using their previous polarity; reject out-of-range or malformed options before storage conversions; discard oversized diagnostic messages without interpreting their contents as race events; validate explicit release durations.
- Include Arduino Sketch 1.0.7 with matching embedded download and virtual-device behavior. Validate numeric settings in the UI and widen output inputs so full values remain visible.
- Run Nano/Mega firmware regression tests in the Linux desktop release job, in addition to application regressions and packaged-app checks.
- Make the independent sketch ZIP test report unavailable Python as skipped and genuine extraction errors as failures.

## 1.99.8 — 2026-11-01

- Rename the Arduino setup and hardware labels to Arduino Sketch. Verify the implementation against RCAI's Arduino reference while retaining SlotForge's existing protocol and saved settings.
- Ship Arduino firmware 1.0.6: discard oversized serial commands, clear old sensor assignments, release disabled plain LEDs, and prevent shared Nano LED/relay pin configurations. Use explicit sensor release in Timing so short blackout settings do not merge separate laps; show board-specific pin labels and read back changed output settings. Add firmware, parser, simulator and actual-app regression checks; compile for Nano and Mega.

- Review and repair Circuit integration: fit coloured lanes independently of invisible table/scenery bounds, prevent saving a previous design during file loading, and remove repeated geometry regeneration. Verify file-read failures, retry/cancel, animation projection and legacy import behaviour.

- Update Live Tracker to accept SlotForge Circuit 0.3.16 exports, including routed tracks, flowing curves, FreeForm circuits and lane squeezes. Preserve older Track Builder exports and saved layouts.
- Keep both coloured lanes and Circuit artwork following the same 2D paths with existing lap-time and imported tuning-profile pace choices.
- Clarify FreeForm sensor positioning and refresh import, chart and Help labels for Circuit. Add legacy compatibility, new geometry, persistence, second-display and actual-app visual checks.

## 1.99.7 — 2026-11-01

- Rename the Paddock connection field to Dealership password and accept 4–128 characters, preserving legacy Timing credentials and existing browsing/results behaviour. Update connection guidance for remembered Dealership passwords.
- Replace the application icon with the approved SlotForge red chequered-flag design, including Windows icon sizes and main/Live Race window icons.

## 1.99.6 — 2026-11-01

- Reduce Paddock-related stalls by preserving serialization caches for unchanged photos, laps and sessions. Keep durable saves and rollback behaviour for links, captures and delivery receipts.
- Send lightweight catalogue metadata to the window and load photographs one at a time for the visible page. Unchanged checks preserve cards and decoded images.
- Avoid redundant photo copies during catalogue refresh, use measured response bytes for transfer limits, and keep connection-dialog car lists paginated with photo-free local selectors.
- Add targeted persistence tests and a photo-heavy actual-app performance check covering search, pagination, changed pictures, narrow layouts and cleanup.
- Restore local-car detail navigation after browsing Paddock; bypass local photo-table reads when entering the remote database view and validating a selected race car.
- Preserve keyboard focus during background catalogue checks and finish a queued car-selection click using the refreshed data.
- Restore linked-car state after a failed archive save, and use explicit missing/archived error codes rather than matching arbitrary error text.
- Group catalogue Help under Database & app settings and clarify Paddock 0.19.0 compatibility and the exact limits of native release smoke tests.

## 1.99.5 — 2026-11-01

- Add separate Local Database and connected Paddock Database views, with direct race-car selection and automatic profile caching.
- Check catalogue revisions every 30 seconds while browsing; download only changed catalogues, retain complete caches after failures and back off retries. Empty result queues no longer poll the network.
- Preserve linked car identities and race history across renames, refresh public specifications and race classes, and retain pinned configurations for recorded races.
- Keep previously selected cars available offline, including upgrades without a full catalogue cache; prevent newly archived or reclassified cars from silently entering an unsuitable race.
- Preserve Multi-Class car filtering and the existing reviewed-results, corrections and withdrawals workflow.
- Add a Paddock host handoff for an optional public catalogue revision, with compatibility fallback to the current API.
- Add regression tests, updated Help and actual-app verification across all themes and narrow layouts.

## 1.99.4 download refresh — 2026-11-01

- Add native GitHub Actions desktop builds for Windows, universal macOS and Linux, with regression tests, packaged-app smoke checks and verified release uploads.
- Display Paddock receipt warnings and check previously delivered results on demand without resending them.
- Refresh the bundled Paddock v0.18.0 handoff schema, fixtures and guidance.
- Accept generated Paddock Timing codes and custom case-sensitive passwords without storing credentials.
- Respect authentication cooldowns across connection attempts, catalogue requests and result delivery; show the remaining wait while preserving queued results.
- Clarify independent Paddock JSON imports versus live links, with compatibility coverage for car specifications, photographs, race classes and repeat imports.

## 1.99.4 — 2026-10-31

### SlotForge Paddock integration

- Added a local-network Paddock connection under Database → Slotcars, with discovery, pairing, car linking, catalogue refresh and delivery status. Requires Paddock's Timing v1 API.
- Linked cars keep their Timing identity and race history. Paddock owns catalogue specifications and Race Class; Timing retains local simulation and service settings.
- Capture signed car configurations before racing, use dated cached configurations offline, and queue finalized results with corrections and withdrawals. Virtual rivals do not contribute physical mileage.
- Repaired lap timestamps and driver attribution after review deletion, fractional-clock boundaries, late sensor input, network retries, persistence failures, incomplete catalogues and error-state presentation.
- Fixed local Endurance stint counts, distance boundaries and driver attribution after lap deletion while preserving actual swap times.
- Improved automatic discovery with four attempts over about four seconds, per-adapter sockets, a local subnet broadcast fallback and clearer search/error messages.
- Added regression coverage and actual-app checks across all themes and at 600px. Two-PC Windows LAN connection is user-verified; the discovery retry fix still needs confirmation on that setup.

### SlotForge Track Builder integration

- Import track profiles, lane lengths, transparent artwork and supported route/tuning data into the Track Database.
- Live Track follows imported layouts with either coloured lanes or the imported artwork, including profile-based estimated movement.
- Repaired imported-track selection, validation, drawing and scrolling workflows.

### Licence

- Adopted the SlotForge source-available licence used by Track Builder. See LICENSE for the terms applying to this release.

## 1.99.3 — 2026-10-29

### Plugins

- Added separately installed JavaScript plugins with generated settings, commands, persistent data, supervised background processes, logs, safe startup, updates and rollback.
- Added plugin timing interfaces with sensor assignments and acknowledged power/light controls through the shared timing path.
- Added plugin widgets, pages and tools using app-rendered controls and existing widget styling, including shared race screens.
- Added bounded race-rule contributions for fuel use, tyre wear, time consequences and competition points. Rules are frozen before racing and preserved with recovery and results; Time Token sessions are not supported by this API.
- Improved the Plugins page with clearer feature groups, relevant navigation shortcuts and explanations of installation, settings resets, recovery and rollback.

### Content Packs and integration repairs

- Added versioned Content Packs under Import and Export for sharing reusable content and themes, with dependency handling, preview, updates and rollback. Content Packs remain separate from executable plugins.
- Fixed plugin recovery validation, package-manifest integrity checks, missing timing-event detection, tool execution/re-entry handling and display sample indexes.
- Fixed Content Pack rollback identity validation and native heat disqualification metadata; reduced race-rule lap-history processing.
- Added developer API documentation, example fixtures and automated integration tests. Physical timing hardware was not available for validation.

## 1.99.2 — 2026-10-29

### Widget customization and live feedback

- Added reusable appearance styles with linking, copying, updates and import/export; independent padding and content spacing; number formatting; text outlines and shadows; and All-in-One arrangements.
- Added conditional appearance rules for race state, driver status and numerical thresholds, with matching behaviour on the main and shared screens.
- Added configurable inward Lap Highlights for completed laps, personal bests and track records, including lane colours, intensity and duration.
- Added horizontal and vertical Fuel Bar and Tyre Wear bar display styles, including digital segments, plus revised flat tyre icons for current and historical compounds.
- Fixed units-below alignment, missing formatting on supported values, numeric driver names, text-colour restoration, specialised widget padding, imported-style validation and shared-screen threshold precision. Existing saved layouts retain their settings.

### Navigation, guidance and race setup

- Redesigned Audio Sets with a side rail for Race Calls, Ambient Sounds and Voice & Playback, preserving existing calls and settings.
- Redesigned Help & Guides with grouped navigation, search, clearer explanations and all 97 existing topics.
- Added responsive Race Setup comparison cards, consistent system controls, session-type sorting and matching editor colours. Fuel, Tyre Wear and Penalty Systems remain directly accessible.
- Clarified Tyre Performance, system guidance and calculation options, with linked visual explanations.

### Pit overviews and fixes

- Added independent Needs Attention and Recent Events widgets under Pit Stops, with lane/category filters, shared styling, readable compact layouts and second-display support. Flag changes and fuel warning transitions are logged independently of audio, with pause-safe race timestamps.
- Fuel Bar widgets now blend from green when full through yellow to red as fuel runs low, independently of the app theme. Saved warning and critical colours and thresholds remain supported.
- Audited the new overviews: added weather tyre deadlines, mandatory stops, overheating, endurance swaps, resource shortages and Service Stop release states; completed the event mappings and second-screen data. Fixed repeated resource warnings after pauses, missed fuel recovery on sensor exit, warning state on lane restart, duplicate tyre-fit history, oversized-title overlap and clipped row backgrounds. Shared history sorting now runs only when the journal changes.

### Validation

- Complete `npm test` chain passed: 184 commands.
- Focused Electron checks passed for widget customization, Audio Sets, Help, Lap Highlights and Race Setup across themes and narrow layouts.
- Physical timing hardware remains untested; see the interface documentation for requirements and limitations.

## 1.99.1 — 2026-10-28

Initial source snapshot for this repository's fresh Git history.

### Included

- Lap timing and race management for practice, qualifying, races, heats, championships and team endurance events.
- Configurable Race Systems, Multi-Class racing, Virtual Rivals, Resource Systems and simulated tyre temperature.
- Custom timing layouts, leaderboards, charts, results screens, audio and the free-canvas Widget Builder.
- Trackmate, SlotForge Arduino, Parallel Port and Phidget interface implementations, with the documented platform and hardware-validation limits. DS Electronics remains capture-only; oXigen Digital is not implemented.
- Updated App Settings and interface pages, setup copying and alphabetical driver, car and track databases.

### Repairs included in this snapshot

- Arduino configuration and output tests respect race ownership; pending light tests are cancelled when a race opens. Emergency power-off remains available without resuming an existing red flag.
- Charts embedded in custom widgets animate through the shared update loop, fit their allocated boxes and retain their state when repeated in leaderboard/results rows.
- Updated regression assertions and reviewed CSS fixtures, with independent option and surface checks retained.

### Validation

- Complete `npm test` regression chain passed.
- Eleven Electron/performance suites passed, including 24 focused repair checks and visual inspection in Electron.
- Physical timing hardware has not been validated for the new interface implementations. See the relevant documentation in `docs/`.
