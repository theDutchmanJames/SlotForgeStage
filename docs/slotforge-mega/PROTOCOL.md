# SlotForge Mega, Nano and Uno — the serial protocol (version 1)

(1.1.0) The same sketch and protocol run on three boards: SlotForge **Mega** (an Arduino Mega 2560), SlotForge **Nano** and SlotForge **Uno** (an Arduino Nano V3
or Uno R3, as in the guide's chapter "The Arduino Uno R3 or Nano V3 instead of the Mega": pins D2–D13 and A0–A5, lanes 1–8, the guide's layouts A and B).
Pin names below are the Mega's; a Nano or Uno has the same names for the pins it has. Everything else is the same.

The SlotForge Mega is an Arduino Mega 2560 wired as in the *Slotcar Timing Setup Guide* (v1.42; the Mega's pins are the same as in v1.30): IR break-beam sensors at the finish line (and optionally
two sector sensors per lane), a latching central call button (1 NO + 1 NC, the NC is a hard cut of Relay A's coil), a latching yellow flag button,
momentary lane call buttons, Relay A (track power), Relay B (full or reduced voltage through a buck), a start light bridge (greens, yellows, reds 1–5)
on a driver board, and red and yellow flag lights on two MOSFET modules. Its sketch is `firmware/SlotForge`
(`slotforge_core.h`, `board_mega.h`, `board_uno.h`), its link, page and race glue `renderer/mega*.ts`. (The old SlotForge Nano / Uno sketch, `firmware/SlotForgeBox`, was removed in 1.1.0.)

The Mega times every crossing itself (micros(), pin-change and external interrupts, 0.001 s) and reacts to the buttons itself (a call cuts the track and shows
red at once, the yellow button lowers the voltage and shows yellow at once), then tells Timing. Timing's own flags (screen, phones) drive the same relays and lights.

## Line format

115200 baud, 8N1. Every message is one line of printable ASCII ending in `\n` (a `\r` before it is ignored). Fields are separated by one space. A Mega line
starts with an upper-case tag; anything else (a boot banner of a bootloader, noise) is ignored by Timing. Numbers are decimal. Timestamps are the Mega's clock
in milliseconds with three decimals (`12345.678`), from micros() extended past its 71-minute wrap; the clock starts at the Mega's reset.

## Mega → Timing

| Line | Meaning |
|---|---|
| `HELLO SFMEGA <fw> <proto> <board>` | After reset and in answer to `?`. `<fw>` e.g. `1.1.0`, `<proto>` is `1`, `<board>` (1.1.0) `mega`, `uno` or `nano` (a sketch before 1.1.0 sends none: a Mega). |
| `T <ms>` | Clock tick every 250 ms (`<ms>` with three decimals). Timing maps the Mega clock to its own with the lowest (arrival − tick) of recent ticks. |
| `X <lane> <s> <ms>` | A car broke a beam: lane 1–16, s = 0 finish line, 1 end of sector 1, 2 end of sector 2. Sent once per pass (the beam must be clear again and the pin's blackout over before that pin counts again). Since 1.0.1 the beam must stay broken 0.1 ms to count (a spike on the wire is not a pass); `<ms>` is still the moment it broke. |
| `B <lane> <1\|0> <ms>` | (1.2.0) A car stands on the lane's finish-line beam: `1` once the beam has stayed broken 250 ms (`<ms>` = when it broke, a pass or not: also a car put back during the blackout), `0` when that beam is clear again (`<ms>` = then). Timing's pit stops: a car on the beam for the race's pit hold time is in the pits, as on a Trackmate; a beam clear for 600 ms is a car that has gone (a car put back breaks it again within that). Older sketches send none. |
| `C <n> <ms>` | A call: n = 0 the central call (pushed in), 1–16 the lane call of that lane. The Mega has already cut the track and lit red. |
| `c 0 <ms>` | The central call was released (pulled out). The track stays off until Timing sends `R` (resume) and power. |
| `Y <1\|0> <ms>` | The yellow button was pushed in (1) or released (0). The Mega has already switched Relay B and the lights. |
| `Q <power> <full> <lights> <cause>` | The outputs as they are now, after every change: power 0/1 (Relay A pulled in), full 0/1 (Relay B pulled in: full voltage), lights = the light state shown (see `L`), cause = `-` none, `c` central held, `l` lane call latched, `y` yellow button held, `s` safe state, `t` Timing. |
| `F <pin> <0\|1>` | Finder mode only: an input pin changed to that level (0 = low). Pin names as `D2`, `A8`. |
| `P <pin> <role> <arg> <flags>` | One pin of the saved layout (answer to `D`). |
| `O <key> <value>` | One option (answer to `D`). |
| `D.` | End of the dump. |
| `S <1\|0>` | Safe state entered (no keep-alive for `safe` ms) / left. |
| `K` | Answer to a keep-alive `!`. |
| `E <text>` | A message for the user: a refused command, a bad pin, EEPROM empty. |

## Timing → Mega

| Command | Meaning |
|---|---|
| `?` | Hello again (`HELLO …`), then the current `Q`. |
| `!` | Keep-alive, every second while connected. After the first `!`, `safe` ms without one = safe state: Relay A off, the reds and the red flags on, `S 1`. The next `!` ends it (`S 0`); Timing then sends its state again. |
| `M <0\|1>` | Track power wanted by Timing (Relay A). Effective only when no central call is held, no lane call is latched and not safe. |
| `V <0\|1>` | Full voltage wanted by Timing (Relay B); 0 = reduced (Timing's yellow flag). Effective full = wanted and the yellow button not pushed in. |
| `L <state>` | The lights Timing wants: `0` all off; `1`..`5` the countdown, that many reds from R1; `G` racing (both greens); `Y` yellow (the three yellows and the yellow flags); `S` stop (all five reds and the red flags); `R` (1.2.0) the red flag: as `S` (and `Q` says `S`), but the red flag lights flash when `flashred` is 1; `A` every bridge lamp (for example "track live" before a start). A held call or the safe state shows `S` over it; the yellow button shows `Y` over `G`. |
| `R` | Resume: clears a latched lane call (Timing restarted the race). A central call that is still pushed in stays in force. |
| `F <1\|0>` | Finder mode on/off: report every change of every input pin (`F <pin> <level>`), assigned or not. Off after a reset. |
| `t <pin> <ms>` | Test an output: drive it active for ms (20–3000). Only for a pin that has an output role, or no role (then driven as an output for the test only). Refused (`E`) for a pin with an input role and for D0/D1 (serial). Timing offers it only outside a race. |
| `P <pin> <role> <arg> <flags>` | Set the role of a pin (not saved yet). |
| `W` | Save the layout and options to EEPROM (`E saved`). |
| `D` | Dump the layout and options (`P …`, `O …`, `D.`). |
| `Z` | Forget the layout (every pin back to no role: a plain input), not saved until `W`. |
| `O <key> <value>` | Set an option: `blackout` (ms a sensor pin ignores after a pass, default 300), `safe` (ms, default 3000, 0 = never), `debounce` (ms for buttons, default 20), `flash` (0/1: the yellow lights flash at 2 Hz, default 0), `flashred` (1.2.0, 0/1: the red flag lights flash at 2 Hz for a red flag, `L R`, a call and the safe state, default 0; the five reds of the bridge and `L S` stay steady). |

## Roles

| Code | Role | arg | Kind |
|---|---|---|---|
| 0 | none | – | plain input, no pull-up (a pull-up could pull a relay module in); while `F 1` listens it gets a pull-up, except D24 and D25 (the guide's relay pins) |
| 1 | finish-line sensor | lane 1–16 | input (fast pin wanted) |
| 2 | end of sector 1 sensor | lane | input (fast pin wanted) |
| 3 | end of sector 2 sensor | lane | input (fast pin wanted) |
| 4 | central call button | – | input |
| 5 | yellow flag button | – | input |
| 6 | lane call button | lane | input |
| 10 | Relay A, track power | – | output |
| 11 | Relay B, full voltage | – | output |
| 20 | bridge greens | – | output |
| 21 | bridge yellows | – | output |
| 22 | bridge red | 1–5 | output |
| 23 | red flag lights | – | output |
| 24 | yellow flag lights | – | output |

flags bit 0 = inverted: an input that is active HIGH (default: active LOW, pulled up), an output that is active LOW (default: active HIGH, as the guide's
H-trigger relay modules, the ULN2803A and the D4184). Several pins may share a role (e.g. two pins for Relay A). An output is driven to its inactive level
before it becomes an output, so Relay A never blips at start-up. D13 takes no output role (1.0.1: `E D13 blinks while the Mega starts`): the bootloader
drives it and blinks its LED for about a second after every reset and port open.

Fast pins (0.001 s from an interrupt): A8–A15 (PCINT2), D10–D13 and D50–D53 (PCINT0), D14, D15 (PCINT1), D2, D3, D18–D21 (INT0–5). A sensor on another
pin is polled in the loop (good to about 0.1 ms on an idle loop, worse while the Mega prints) and Timing warns about it.

## The Mega's own reactions (no PC needed)

- Central call pushed in: Relay A off, lights `S`, `C 0`. While it is in, nothing switches Relay A on. Pulled out: `c 0`; the track stays off and the lights
  red until Timing sends `R`, `M 1` and a light state.
- Lane call pressed: the same, latched until `R`.
- Yellow button in: Relay B off (reduced), lights `Y` (over `G`), `Y 1`. Out: Relay B back to what Timing wants, the lights back to Timing's, `Y 0`.
- Safe state: as a held call (`s`).
- Reset/power-up: Relay A off, Relay B off (reduced, the guide's safe rest), lights off, then `HELLO`.

Bytes other than printable ASCII, LF and CR are dropped before a line is collected (1.0.1).

## Timing side

Timing sends nothing to a real Mega while it is silent: until it is first heard after the port opens, and from 400 ms after its last line (it ticks
every 250 ms) until it is heard again, for at most 3 s. After a reset the Mega's bootloader listens for about a second, and a byte arriving then keeps
it in the bootloader for seconds. What would have been sent waits, and goes out the moment the Mega is heard (the same bytes once).

`renderer/megalink.ts` (parser, link, clock mapping, command builders, the guide's pin layouts), `renderer/megasim.ts` (a virtual Mega that runs the same rules),
`renderer/megarace.ts` (the race glue), `renderer/megaui.ts` (App Settings › Timing Hardware › SlotForge Mega).
