# SlotForge Stage board: the serial protocol ("SFSTAGE", version 1)

The SlotForge Stage board is an Arduino **Mega 2560**, **Uno R3**, **Nano V3** or an **ESP32** (DevKit / WROOM-32) running the sketch
`firmware/SlotForgeStage`, at the beams, the Christmas tree, the win lights and the lane relays of a two-lane slot car drag strip. The board timestamps
every edge of every beam itself (pin interrupts: 4 µs steps on an AVR, 1 µs on an ESP32) and **runs the tree itself**, so every amber and the green come
on at their exact time and a car that leaves early gets its red at once. The app sends "start the tree with these settings" and reads beams, greens and
red lights back. App side: `renderer/stagelink.ts` (parser, commands, clock mapping, layouts), `renderer/stagesim.ts` (a virtual board).

## Line format

115200 baud, 8N1. Every message is one line of printable ASCII ending in `\n` (a `\r` before it is ignored, other control bytes are dropped). Fields are
separated by spaces. A board line starts with an upper-case tag; anything else (a bootloader or ESP32 boot banner, noise) is ignored by the app. Numbers
are decimal. **Times are integers in microseconds** of the board's clock, which starts at its reset (64-bit: past 71.6 minutes too). Command words, role
names and lane letters are read in any case. A command line is at most 63 characters (a longer one is refused whole: `E line too long`).

**The check behind a line** (sketch 1.1 and later, `chk=1` in `HELLO`). Every board line ends in ` *SSCC`: `SS` its number (hexadecimal, 00–FF, from 00
again after a reset and after FF) and `CC` the CRC-8 (polynomial 0x07, start 0) of everything before it, the number included. The tables below leave it
out. The app throws a line with a wrong check away and sees from the numbers that a line is missing; it then sends `AGAIN`. A command may end in ` *CC`, the
CRC-8 of what is before the space; with a wrong one it is not done (`E damaged command, not done`). Commands without it, typed by hand, work as well.

Lanes are `L` and `R` (`1` and `2` are read too). A set of lanes is `0` (none), `L`, `R` or `LR`.

## Board → app

| Line | Meaning |
|---|---|
| `HELLO SFSTAGE <fw> <proto> <board> lanes=2 pins=<n> q=32 res=<us> store=<eeprom\|nvs> chk=1` | After reset and in answer to `?`. `<fw>` e.g. `1.1.0`, `<proto>` `1`, `<board>` `mega`, `uno`, `nano` or `esp32`; `pins` direct pins (70, 20, 40), `q` chain bits the board can drive, `res` clock step in µs (4 on an AVR, 1 on an ESP32), `store` where the configuration is kept, `chk=1` lines carry a check. Then the `BEAM` lines and the `Q` line. |
| `I config empty` | After `HELLO`: nothing saved yet (every function without a pin). |
| `T <us>` | Clock tick every 250 ms, sent only when nothing waits in the queue before it. The app maps the board clock to its own with the lowest (arrival − tick) of the recent ticks. |
| `X <lane> <role> <b\|c> <us>` | A beam was blocked (`b`) or cleared (`c`) at `<us>`, after the glitch filter (`glitch`; `stagefilter` for the staging beams); the time is the edge's own. Roles: `prestage` `stage` `start` `guard` `s60` `s330` `s660` `s1000` `trapIn` `finish`. A block within the beam's lockout after its last reported block is not reported, nor its clear. |
| `C <button> <1\|0> <us>` | (sketch 1.2) A button was pressed (`1`) or let go (`0`): `stop`, `callL`, `callR`, `next`, `swap`. A press counts after 5 ms, a release after 30 ms; `<us>` is when it began. |
| `H <1\|0>` | (sketch 1.2) The stop button cut the power (`1`), or `RESUME` ended that (`0`). Sent on every change, and with the state after `HELLO` and `AGAIN` when a stop button is fitted or its stop still counts. |
| `BTN <button> <pin\|-> <inv>` | (sketch 1.2) One button of the configuration (answer to `DUMP`). |
| `BEAM <lane> <role> <b\|c>` | A beam's state now, without a time: after `HELLO` for every fitted beam, and after an `IN` that gives a beam a pin. |
| `N <lane> <role> <1\|0>` | A beam keeps switching (20 or more changes per 250 ms, two windows after each other, or 200 in one) / is quiet again. Sent when it changes; with a full queue as soon as there is room (sketch 1.2.1). A beam with 200 changes in a window loses its interrupt until it is quiet; it is then read in the loop. |
| `TS <us>` | The tree started: t0, the board time at which it took the `TREE` line. Every lane's green is due at t0 + offset + 3 × `amberMs` (full) or + `proDelayMs` (pro), whether it gets its green or a red light. |
| `G <lane> <us>` | The lane's green came on: the time read right after the outputs were written (within a few µs of the schedule; the board waits for a step in a tight loop from 1.5 ms before it). |
| `RL <lane> <us>` | Red light: the lane's car left before its green; `<us>` is the leave. Only that lane's red burns from now; its green never comes. The other lane runs on. A leave less than about 2 ms (plus `stagefilter`) before the green is only known when the green is already lit: then `RL` follows the lane's `G`, its green, its launch relay and its power at green go off again. |
| `TA <us>` | A running tree was stopped (`TREE ABORT`, `TREE CLEAR`, the safe state). |
| `Q <power> <launch> <win> <tree> <safe> <test>` | The outputs, after every change (when the queue is full: as soon as there is room): lane power on (`0`/`L`/`R`/`LR`), launch relays pulled in, win lights wanted, the tree `i` idle / `r` running / `d` done (every running lane green or red), `1` in the safe state, `1` while a test runs. |
| `F <pin> <0\|1>` | Finder mode only: an input pin changed to that level (0 = low). |
| `IN <lane> <role> <pin\|-> <inv> <lockoutMs>` | One beam of the configuration (answer to `DUMP`). |
| `OUT <lane> <role> <pin\|-> <inv>` | One output of the configuration (answer to `DUMP`). |
| `O <key> <value>` | One option (answer to `DUMP`). |
| `D.` | End of the dump. |
| `A.` | End of the answer to `AGAIN`. |
| `S <1\|0>` | Safe state entered (no keep-alive for `safe` ms) / left. |
| `K` | Answer to a keep-alive `!`. |
| `I <text>` | Information: `saved`, `forgotten (not saved)`, `config empty`. |
| `E <text>` | A refused command and why (`bad pin x`, `refused: safe state`, `A9 is in use`, ...), or a problem (`capture buffer full: edges lost`, `serial queue full: lines lost`, `damaged command, not done`). |

## App → board

| Command | Meaning |
|---|---|
| `?` | `HELLO` again, the `BEAM` lines, the current `Q`. |
| `AGAIN` | The last events (`X`, `TS`, `TA`, `G`, `RL`; 16 on an Uno / Nano, 24 on a Mega, 32 on an ESP32; none older than 36 minutes) once more, oldest first, with their own times; then `Q` and `A.`. |
| `!` | Keep-alive, every second while connected. After the first `!`, `safe` ms without one = **safe state**: lane power off, launch relays off, a running tree stopped (`TA`), every tree bulb out (also those the app lit with `B`) but both reds lit, `S 1`; the staging bulbs still follow their beams. The next `!` ends it (`S 0`); lane power stays off until the app asks again. |
| `TREE <full\|pro> <amberMs> <proDelayMs> <offL\|-> <offR\|-> <stay 0\|1> [<leave> [<launch> [<powerAtGreen>]]]` | Start the tree now (see below). Refused in the safe state and while a tree runs. |
| `TREE ABORT` | Stop a running tree: ambers and greens out, launch relays off; a red stays lit. `TA` when one was running. |
| `TREE CLEAR` | As `ABORT`, and the reds, the win lights and the bulbs the app lit (`B`) go out: ready for the next pair. |
| `P <L\|R\|LR> <0\|1>` | Lane power relay(s). `1` is refused in the safe state. |
| `LAUNCH <L\|R\|LR> <0\|1>` | Launch relay(s) by hand (also let go at the lane's finish block and after `launchmax`). `1` is refused in the safe state. |
| `W <0\|L\|R\|LR>` | The win light(s). |
| `B <L\|R\|LR> <bulb> <0\|1>` | The app lights a bulb (`prestage` `stage` `amber1` `amber2` `amber3` `green` `red`) on top of what the board shows itself, e.g. for a tree-only mode or a staging hint. |
| `TEST BULBS <ms>` | Every tree bulb and both win lights on for ms (20–10000), not the relays. |
| `TEST <L\|R> <output> <ms>` | One output on for ms. Outputs: the bulbs, `win`, `power`, `launch`. Relays are refused in the safe state. |
| `TEST PIN <pin> <ms>` | A pin or chain bit on for ms: an output's function, or a pin with no function (driven HIGH for the test only). Refused for a beam's pin. |
| `TEST OFF` | Every test ends. (Tests are refused while a tree runs; a tree start ends them.) |
| `F <0\|1>` | Finder mode: every change of every input-capable pin is reported (`F <pin> <level>`), fitted or not; free pins get their pull-up while it listens. Off after reset. |
| `IN <lane> <role> <pin\|-> [<inv> [<lockoutMs>]]` | Give a beam a pin (`-`: none). `inv 1`: active HIGH (default: active LOW, pulled up). `lockoutMs` 0–60000 (left as it was when not given; default 300, 0 for `prestage`, `stage`, `guard`). |
| `OUT <lane> <role> <pin\|-> [<inv>]` | Give an output a pin or a chain bit. `inv 1`: active LOW. Outputs: `prestage` `stage` `amber1` `amber2` `amber3` `green` `red` `win` `power` `launch`. |
| `O <key> <value>` | `glitch` (µs an edge must last, 0–10000, default 100), `stagefilter` (the same for `prestage`, `stage` and `guard`, 0–20000, default 2000; sketch 1.1), `safe` (ms, 0 = never or 1000–60000, default 3000), `launchmax` (ms a launch relay holds at most, 0 = no limit or 100–60000, default 10000), `stagebulbs` (1: the staging bulbs follow their beams on the board, default; 0: the app lights them with `B`), `sr` (74HC595s in the chain, 0–4; Mega default 0, Uno / Nano / ESP32 default 3). |
| `DUMP` | The configuration: 20 `IN`, 20 `OUT`, 6 `O`, 5 `BTN` lines, `D.`. |
| `BTN <button> <pin\|-> [<inv>]` | (sketch 1.2) Give a button a pin: a contact between the pin and GND, always pulled up. `inv 1`: the contact opens when pressed (NC), so a broken wire counts as pressed. |
| `RESUME` | (sketch 1.2) After the stop button: the board takes orders for the power, the launch relays and the tree again. Nothing goes on by itself. Refused while the button is still pressed. |
| `SAVE` | Keep the configuration (EEPROM; NVS on an ESP32): `I saved`. |
| `FORGET` | Every function back to no pin, every option to its default; not kept until `SAVE`. A stop stays until `RESUME` (sketch 1.2.1; 1.2.0 ended it here). |

Configuration changes (`IN`, `OUT`, `O sr`, `FORGET`) and `SAVE` are refused while a tree runs.

## The stop button (sketch 1.2)

When `stop` is pressed, the board itself switches off both lane power relays and both launch relays, stops the tree (`TA`) and lights both reds. It does not wait
for the app. `P … 1`, `LAUNCH … 1`, `TREE` and a power or launch test are refused (`E refused: stop button`) until `RESUME`. A button that is already pressed when
the board starts stops it too. Another pin for the stop button (`BTN`) or `FORGET` does not end a stop; a button that was down then counts as let go (`C … 0`). The call, next and swap buttons only report: the app decides what they do.

The buttons are saved behind the rest of the configuration with a check of their own, so a board that comes from sketch 1.1 keeps its pins.

## The tree

`TREE <mode> <amberMs> <proDelayMs> <offL> <offR> <stay> [<leave> [<launch> [<powerAtGreen>]]]`, started the moment the line arrives (`TS <us>` = t0):

- **full**: per lane, amber 1 at t0 + offset, amber 2 `amberMs` later, amber 3 another `amberMs` later, green at t0 + offset + 3 × `amberMs`
  (`amberMs` 100–5000; `proDelayMs` is ignored, 0–10000).
- **pro**: per lane, the three ambers together at t0 + offset, green at t0 + offset + `proDelayMs` (100–5000; `amberMs` ignored, 0–10000).
- **offsets** (µs, 0–60 000 000): the handicap per lane, from t0 (the app makes the smaller one 0). `-` = the lane is not in this run (a bye): its
  half of the tree stays dark and it gets no `G`.
- **ambersStayLit** `0`: on a full tree each amber goes out when the next lights (the default); `1`: they add up. Either way the ambers go out when the
  green comes on.
- **leave**: the beam whose leave before the green is a red light: `s` the stage beam clears (default), `p` the prestage beam clears, `t` the start beam is
  blocked. A lane without that beam falls back to its stage beam, then its prestage beam. Only a leave stamped at or after t0 counts.
- **launch** (`0`/`L`/`R`/`LR`): those lanes' launch relays pull in at their own green (proxy / relay launch) and let go at their finish block, by
  `LAUNCH`, by `launchmax`, a tree stop or the safe state; a lane with a red light never launches.
- **powerAtGreen** (`0`/`L`/`R`/`LR`): those lanes' power goes off when the tree starts and comes on at their own green (not after a red light).

The staging bulbs follow the beams on the board (`O stagebulbs 1`); the green stays lit until `TREE CLEAR` or the next `TREE`; a red stays lit until
`TREE CLEAR` or the next `TREE`.

## Pins

Pin names: Mega and Uno / Nano `D2`, `A8` (D0/D1 are the USB serial port); ESP32 `IO13` (`GPIO13`, `G13` and `D13` are read too); chain bits `Q0`–`Q31`
(Q0 = output QA of the 74HC595 next to the board, Q8 = QA of the second, ...), only as far as the chain goes (`O sr`).

| Board | Beams | Outputs | Fast (interrupt) pins | 74HC595 chain (data, clock, latch, OE) |
|---|---|---|---|---|
| Mega 2560 | D2–D53, A0–A15 | the same but D13 | A8–A15, D10–D15, D50–D53, D2, D3, D18–D21 (other pins are read in the loop) | D44, D45, D46, D47 (default `sr 0`: every output on its own pin) |
| Uno R3 / Nano V3 | D2–D13, A0–A5 | D2–D12, A0–A5 | all | D11, D12, D10, D9 (default `sr 3`) |
| ESP32 | IO4, 5, 13, 14, 16–19, 21–23, 25–27, 32–36, 39 (34–39 no pull-up) | IO2, 4, 5, 12–19, 21–23, 25–27, 32, 33 | all | IO15, IO2, IO12, IO4 (default `sr 3`) |

D13 takes no output on an AVR (the bootloader blinks it after every reset). On an ESP32, IO2, IO12 and IO15 are strapping pins: outputs only. While the
chain is on (`sr` ≥ 1) its four pins are taken. Every output is driven to its inactive level before it becomes an output, and the chain's outputs stay
disabled (OE high, by its own pull-up resistor) until its first all-off image is latched, so no relay or lamp blips at power-up.

## A second board for lamps only

The same sketch, with only bulbs and win lights on its pins (`renderer/lampboard.ts`). The app sends it `B`, `W`, `TREE CLEAR`, the keep-alive and, on its page, `TEST` and
the pins; never `TREE full|pro`, `P` or `LAUNCH`. A board with a beam, a button or a relay on its pins counts as a timing board. When both boards have the same USB numbers
the app listens at a port until it hears a checked line (or the `HELLO` of sketch 1.0) and then asks for the `DUMP`.

## The app side

The app sends nothing to an AVR board while it is silent after the port opens (its bootloader listens for about a second after the reset the port open
causes, and a byte then keeps it there) and from 400 ms after its last line until it is heard again, for at most 3 s; what would have been sent goes out
when its next `T` or `HELLO` comes. When that shows that the board restarted (a `HELLO`, or a `T` that went back), or the board stays silent for 3 s, a
waiting command that switches something on (`P`, `LAUNCH`, `TREE`, `TEST`) is thrown away, so no relay comes on by itself after a restart. The app sends
its first `!` as soon as the port opens, and `?` for a board that does not reset then. Edges carry the board time (`boardUs`: exact; use differences of board times for reaction times, ETs, splits) and the PC time
(`at`, ms, mapped from the ticks).

**The green of every lane.** At `TS` the app works out when each lane's green is due on the board's clock, from the options it sent (whole milliseconds,
the handicap offset included), and uses that for the reaction time and the red light; a lane's `G` replaces it with the time its green really came on. A
lane with a red light gets no `G`: its reaction time is its leave minus its due green, also when both lanes are red. Without a `TS` (a board that does
not send it, a lost line) the app uses its own computed green, moved with the `G` of the other lane.

**Lost lines.** After a gap in the numbers the app sends `AGAIN` and keeps the events that come in until `A.` (or 600 ms); then it takes them all in the order
of their times, each once; repeated events from more than a second before the gap are left out. When more lines were lost than the board keeps, a running race says so. A `DUMP` that lost a line is asked for again. After
`damaged command` the app repeats the commands of the last half second that are safe to give twice; never a tree, a launch or a test.
