# SlotForge Stage board sketch 1.0.0 (protocol SFSTAGE 1)

The sketch for the **SlotForge Stage board**: the beams, the Christmas tree, the win lights and the lane relays of a two-lane slot car drag strip, driven
by SlotForge Stage over USB (115200 baud). One sketch for an **Arduino Mega 2560**, **Uno R3**, **Nano V3** and an **ESP32** (DevKit / WROOM-32).

The board timestamps every edge of every beam itself (pin interrupts: 4 µs steps on an AVR, 1 µs on an ESP32), block and clear, with a glitch filter and a
lockout per beam. It **runs the tree itself** (full or pro, handicap offsets, ambers that stay lit or not), reports the real time of each green and lights
the red of a car that leaves before its green at once. It switches lane power, launch relays (proxy / relay launch) and the win lights, and goes to a
safe state (power off, reds on) when the app stops sending its keep-alive. The protocol is `docs/slotforge-stage/PROTOCOL.md`.

## Files

- `SlotForgeStage.ino`: `setup()` and `loop()`; it includes the board's file.
- `stage_core.h`: all the logic in plain C++ (no Arduino calls), the same on every board. `npm run stagetest` runs it on a desktop against a fake board,
  as a Mega, an Uno / Nano and an ESP32 (`tools/stagehost`, needs g++ or clang++).
- `board_mega.h`: a Mega: the 64-bit clock, the pin-change and external interrupts, the pins, the EEPROM, an optional 74HC595 chain.
- `board_uno.h`: an Uno or Nano: the same, every pin with a pin-change interrupt, the outputs on a 74HC595 chain.
- `board_esp32.h`: an ESP32: `esp_timer` (1 µs), GPIO interrupts in IRAM with a spinlock, NVS (Preferences), the outputs on a 74HC595 chain.

## Flashing it

1. Arduino IDE 2; Boards Manager: "Arduino AVR Boards" (Mega, Uno, Nano) or "esp32" by Espressif (ESP32).
2. Open `SlotForgeStage.ino` (the files stay together in their folder).
3. Tools > Board: **Arduino Mega or Mega 2560**, **Arduino Uno**, **Arduino Nano** (a clone may need Processor "ATmega328P (Old Bootloader)") or
   **ESP32 Dev Module**. Tools > Port: the board. Upload. No extra libraries.
4. `npm run stage:compile` builds it with the IDE's arduino-cli for the AVR boards (and the ESP32 when its core is installed). With Arduino AVR Boards
   1.8.8 there are no warnings; a Mega uses about 27 KB of flash (11%) and 1.8 KB of RAM (21%), an Uno or Nano about 25 KB (77% / 81%) and 1.24 KB of RAM
   (60%, 808 bytes left for the stack).

The pins are set from the app and kept in the board (EEPROM; NVS on an ESP32). A new board says `I config empty` and has every pin as a plain input until
a configuration is saved.

## Wiring

### Beams

An IR break-beam sensor per beam, its output to a pin: by default a sensor that pulls the line **LOW when the beam is broken** (the pin's pull-up holds it
HIGH otherwise; inverted with `IN ... 1` for an active-HIGH sensor, which then needs its own pull-down). Keep sensor wires short or shielded; the glitch
filter (100 µs) ignores spikes from motors and relays. Put the beams on fast pins (see below): only they are timed by an interrupt.

### Outputs

Bulbs and relays never hang straight on a pin: use a driver. On a Mega a ULN2803A (8 channels, sinks up to 500 mA, built-in flyback diodes) or a relay
module per output; an output is active HIGH by default (inverted with `OUT ... 1` for an active-LOW relay module). Lane power: a relay rated for the
track current, its coil from a ULN2803A channel or a relay module.

**74HC595 chain (Uno / Nano / ESP32, optional on a Mega).** Three 74HC595s give 24 outputs (`O sr 3`, the default). Per register: pin 16 VCC, pin 8 GND,
pin 10 (SRCLR) to VCC, a 100 nF capacitor across VCC/GND; SER (pin 14) of the first from the board's DATA pin, QH' (pin 9) of each to SER of the next;
SRCLK (pin 11) of all to CLOCK, RCLK (pin 12) of all to LATCH, OE (pin 13) of all to the board's OE pin **with a 10 k pull-up to VCC** (so the outputs stay
off while the board starts). Each 595 output drives one input of a ULN2803A (or use TPIC6B595 power shift registers, same pins and logic). On an ESP32
power the 74HC595s from **3.3 V** (a 74HC595 on 5 V does not read 3.3 V reliably; a 74HCT595 on 5 V does).

| Board | DATA | CLOCK | LATCH | OE |
|---|---|---|---|---|
| Uno / Nano | D11 | D12 | D10 | D9 |
| ESP32 | IO15 | IO2 | IO12 | IO4 |
| Mega (optional) | D44 | D45 | D46 | D47 |

Chain bits (the app's recommended layout for Uno, Nano and ESP32):

| Register | Q bits | Outputs |
|---|---|---|
| 1 | Q0–Q7 | lane L: prestage, stage, amber 1, amber 2, amber 3, green, red, win light |
| 2 | Q8–Q15 | lane R: the same |
| 3 | Q16–Q19 | lane power L, lane power R, launch relay L, launch relay R (Q20–Q23 free) |

### Recommended layouts (the app starts from these)

**Mega 2560**, every beam on a fast pin, every output on its own pin:

| | prestage | stage | start | guard | 60 ft | 330 ft | 660 ft | 1000 ft | trap | finish |
|---|---|---|---|---|---|---|---|---|---|---|
| Lane L | A8 | A9 | A10 | A11 | A12 | A13 | A14 | A15 | D2 | D3 |
| Lane R | D50 | D51 | D52 | D53 | D10 | D11 | D12 | D14 | D15 | D18 |

| | prestage | stage | amber 1 | amber 2 | amber 3 | green | red | win | power | launch |
|---|---|---|---|---|---|---|---|---|---|---|
| Lane L | D22 | D23 | D24 | D25 | D26 | D27 | D28 | D29 | D30 | D31 |
| Lane R | D32 | D33 | D34 | D35 | D36 | D37 | D38 | D39 | D40 | D41 |

Free fast pins for more beams: D13, D19, D20, D21.

**Uno / Nano** (six beams per lane; the outputs on the chain above):

| | prestage | stage | 60 ft | 330 ft | 660 ft | finish |
|---|---|---|---|---|---|---|
| Lane L | A0 | A1 | D2 | D4 | D6 | A2 |
| Lane R | A3 | A4 | D3 | D5 | D7 | A5 |

D8 is free for one more beam. D13 works as a beam input on an Uno, but on a Nano its LED loads the line: avoid it there.

**ESP32** (the outputs on the chain above; IO34–IO39 have **no pull-up**: use a sensor module with its own pull-up or a 10 k resistor to 3V3):

| | prestage | stage | start | guard | 60 ft | 330 ft | 660 ft | 1000 ft | trap | finish |
|---|---|---|---|---|---|---|---|---|---|---|
| Lane L | IO32 | IO33 | IO34 | IO35 | IO25 | IO26 | IO27 | IO14 | IO13 | IO5 |
| Lane R | IO16 | IO17 | IO39 | – | IO18 | IO19 | IO21 | IO22 | IO36 | IO23 |

Never put a pull-up on IO12 (the ESP32 would not start), and keep IO0 (BOOT) free.

## Safety

- **Lane power is off at rest.** At power-up and reset every output is written inactive before it becomes an output, and the chain stays disabled until
  its all-off image is latched: no lane power, no launch relay, no bulb.
- **Safe state.** Once the app has sent its first keep-alive, 3 s without one (`O safe`) switches lane power and launch relays off, stops the tree and
  lights both reds. Power stays off after it until the app asks again.
- A launch relay lets go at its lane's finish beam and after 10 s at the latest (`O launchmax`).
- A pin with no function is a plain input without a pull-up, so a relay module on it is never pulled in; only while finder mode listens do free pins get
  their pull-up. Change the wiring with the track power off.
- Keep a hard stop (a switch in the track supply) within reach: the board is not a safety device.
