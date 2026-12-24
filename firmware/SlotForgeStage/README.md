# SlotForge Stage board sketch 1.2.1 (protocol SFSTAGE 1)

The sketch for the **SlotForge Stage board**: the beams, the Christmas tree, the win lights and the lane relays of a two-lane slot car drag strip, driven
by SlotForge Stage over USB (115200 baud). One sketch for an **Arduino Mega 2560**, **Uno R3**, **Nano V3** and an **ESP32** (DevKit / WROOM-32).

The board timestamps every edge of every beam itself (pin interrupts: 4 µs steps on an AVR, 1 µs on an ESP32), block and clear, with a glitch filter and a
lockout per beam. It **runs the tree itself** (full or pro, handicap offsets, ambers that stay lit or not), reports the real time of each green and lights
the red of a car that leaves before its green at once. It switches lane power, launch relays (proxy / relay launch) and the win lights, and goes to a
safe state (power off, reds on) when the app stops sending its keep-alive. The protocol is `docs/slotforge-stage/PROTOCOL.md`.

## Files

- `SlotForgeStage.ino`: `setup()` and `loop()`; it includes the board's file.
- `stage_core.h`: all the logic in plain C++ (no Arduino calls), the same on every board. `npm run stagetest` runs it on a desktop against a fake board,
  as a Mega, an Uno / Nano and an ESP32 (`tools/stagehost`, needs g++, clang++ or the C++ build tools of Visual Studio).
- `board_mega.h`: a Mega: the 64-bit clock, the pin-change and external interrupts, the pins, the EEPROM, an optional 74HC595 chain.
- `board_uno.h`: an Uno or Nano: the same, every pin with a pin-change interrupt, the outputs on a 74HC595 chain.
- `board_esp32.h`: an ESP32: `esp_timer` (1 µs), GPIO interrupts in IRAM with a spinlock, NVS (Preferences), the outputs on a 74HC595 chain.

## Flashing it

1. Arduino IDE 2; Boards Manager: "Arduino AVR Boards" (Mega, Uno, Nano) or "esp32" by Espressif (ESP32).
2. Open `SlotForgeStage.ino` (the files stay together in their folder).
3. Tools > Board: **Arduino Mega or Mega 2560**, **Arduino Uno**, **Arduino Nano** (a clone may need Processor "ATmega328P (Old Bootloader)") or
   **ESP32 Dev Module**. Tools > Port: the board. Upload. No extra libraries.
4. `npm run stage:compile` builds it with the IDE's arduino-cli for the AVR boards (and the ESP32 when its core is installed). With Arduino AVR Boards
   1.8.8 there are no warnings; a Mega uses about 32 KB of flash (12%) and 2 KB of RAM (23%), an Uno or Nano about 30 KB (92% / 97%) and 1.4 KB of RAM
   (67%, 664 bytes left for the stack).

The pins are set from the app and kept in the board (EEPROM; NVS on an ESP32). A new board says `I config empty` and has every pin as a plain input until
a configuration is saved; the app then offers **Put these pins on the board**. A board that comes from sketch 1.1 keeps its pins; from 1.0, put the pins on the board
once more after the upload.

## Wiring

**Every pin below is a suggestion.** Wired differently? Type your own pins in the app (App Settings, Timing Hardware, Board & pins). Check them against the
wires **before** the board is connected: the board cannot see what hangs on an output.

**A Mega that is still wired for SlotForge Timing:** there D24 and D25 switch relays and D40 and D41 are buttons to GND. In the layout below D24 and D25
are amber lamps and D40 and D41 are outputs. Give those functions other pins in the app, or move the wires, before you put the pins on the board. A button
to GND on an output shorts that pin when it is pressed.

### Beams

An infrared break-beam pair per beam, its signal to a pin. By default a sensor pulls the line **LOW when the beam is broken** (the usual open-collector
output). A sensor that goes HIGH instead needs "A blocked beam reads: High" in the app, and a 10 k resistor from its signal to GND.

- **A 4.7 k resistor from each signal to 5 V** (on an ESP32 to 3.3 V, never 5 V). The pull-up inside the chip is weak; without the resistor motor noise
  can switch a beam.
- Take sensors that react within 2 ms, and the same type for a whole lane: a delay they share falls out of the times.
- Keep the wires short or shielded and away from the track wires. Keep sunlight and halogen light off the receivers.
- Mount a pair across the slot or overhead, at a height where every car breaks the beam. When the guide flag has to break it from inside the slot, check
  that the flag reaches the light: another builder found that with a 3/4 inch (19 mm) deck it did not. Some white and yellow flags did not trigger the
  sensors there either, until they were coloured with a black marker. So try every colour of flag in the sensor test.
- Put the beams on fast pins (see below): only they are timed by an interrupt.

The board ignores changes shorter than 100 µs, and on the staging beams (prestage, stage, guard) shorter than 2 ms, so a car that trembles in the stage
beam gets no red light. The time of an edge is always the moment it began. A beam that keeps switching is named in the app; when it floods the board, its
interrupt is switched off until it is quiet, so the other beams stay exact.

### The 5 V supply

A pair of sensors takes about 25 mA, a Mega 80 mA, the coil of a relay module 70 mA. USB gives 500 mA. Twenty beams and a Mega already ask 580 mA. So with
more than about 16 beams, or with relays on the same 5 V, use a separate regulated **5 V, 2 A supply**:

- its plus to the VCC of the sensors and relay modules, **never** to the 5V pin or VIN of the board;
- its minus to their GND **and** to a GND pin of the board.

The minus of the track supply (12 V, a lab supply) never goes to the board.

### Lane power

A pin gives a 5 V signal (3.3 V on an ESP32). It never carries the track voltage. One **relay module** per lane switches the plus wire of that lane:

```
 track supply +  ──  fuse  ──  relay COM │ relay NO  ──  controller  ──  lane
 track supply −  ─────────────────────────────────────────────────────  lane

 relay module:   VCC to 5 V     GND to GND     IN to D30 (left lane) or D40 (right lane) on a Mega
```

- A relay **module**, not a bare relay: a coil takes about 70 mA, a pin gives 20 mA.
- Its trigger jumper on **H** (switches on at a high signal). A module that only knows low: set "A relay switches on at: Low" in the app.
- The **NO** contact (normally open), so the lane is dead when the board is off.
- The contact rated for the current of your motors, at direct current and at the track voltage. A stalled strong motor takes far more than a running one.
- An ESP32: a module that switches on at 3.3 V.
- A real switch in the track supply, within reach.

Lane power is optional. Without relays clear those two pins in the app: everything is timed as usual, only the rules that switch the power do nothing.

### Buttons (sketch 1.2)

Five buttons, all optional, each a contact between its pin and **GND**. No resistor and no voltage. Give them their pins in the app: App Settings, Timing
Hardware, SlotForge Stage board, Buttons.

| Button | What it does |
|---|---|
| Stop | The board cuts the power of both lanes and the launch relays at once, stops the tree and lights both reds, also when the app hangs. It stays off until the Race Director presses Continue. |
| Call, left / right | A racer calls: before the tree the start waits and the screens say who called. Once the tree runs it does nothing. The app can also only show the call, or ignore it. |
| Next pair | Calls the next pair. |
| Swap lanes | Swaps the lanes of the next pair. |

**The stop button deserves two contacts.** One goes to the board. Run the other, a contact that opens when pressed (NC), in the wire that feeds the **coils** of
the power relays:

```
 5 V supply  ──  stop button NC  ──  VCC of the relay modules (JD-VCC on a module with that jumper: take the jumper off)
```

Then the lanes lose their power even when the board hangs. The contact on the board side may be NC too: choose "Opens" in the app, and a broken wire counts as
pressed. Test the button before every race day, with the lane power on.

Free pins in the layouts below: a Mega D4-D9, D16, D17, D19-D21, D42-D49 and A0-A7; an Uno or Nano only **D8**, so use that one for the stop button, or give up a
beam for more; an ESP32 has none left, so clear a beam you do not have. On an ESP32 not IO34-IO39 without a 10 k resistor to 3V3: they have no pull-up.

### Lamps

Bulbs never hang straight on a pin: use a ULN2803A (8 channels, sinks up to 500 mA together with its limits per channel, built-in flyback diodes). LEDs
with their own resistor may be fed from 5 V, bulbs from 12 V; the minus of that lamp supply goes to the GND of the board and of the ULN2803A. An output is
active HIGH by default; "A lamp switches on at: Low" turns it round for a driver that works the other way.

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

D8 is free: for the stop button, or one more beam. D13 works as a beam input on an Uno, but on a Nano its LED loads the line: avoid it there.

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
- **The stop button** works on the board itself and needs `RESUME` from the app after it. It is as good as the board: a relay whose contacts welded shut does not open.
- Keep a hard stop (a switch in the track supply) within reach: the board is not a safety device.
