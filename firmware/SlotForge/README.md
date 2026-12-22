# SlotForge sketch 1.2.0 (protocol 1): SlotForge Mega, Nano and Uno

The sketch for an Arduino wired as in the *Slotcar Timing Setup Guide* (v1.42): an **Arduino Mega 2560**, or an **Arduino Nano V3** or **Uno R3** as in the guide's
chapter "The Arduino Uno R3 or Nano V3 instead of the Mega". IR break-beam sensors at the finish line (and optionally two sector sensors per lane), a latching
central call button, a latching yellow flag button, momentary lane call buttons, Relay A (track power), Relay B (full or reduced voltage), the start light
bridge and the red and yellow flag lights.

The board times every crossing itself (pin interrupts, 0.001 s) and reacts to the buttons itself: a call cuts the track and shows red at once, the yellow
button lowers the voltage and shows yellow at once. Then it tells SlotForge Stage over USB (115200 baud). SlotForge Stage's own flags drive the same relays and
lights. The protocol is `docs/slotforge-mega/PROTOCOL.md`.

**One sketch, three boards.** SlotForge Stage hands it out as SlotForgeMega, SlotForgeNano or SlotForgeUno (the folder and the .ino named after the board); the board
you choose in the Arduino IDE picks its pins. On a Mega: D0-D53 and A0-A15, up to 16 lanes. On a Nano or Uno: D2-D13 and A0-A5 (D0/D1 are the USB port; the
Nano's A6/A7 read analog only), up to 8 lanes, every pin timed by an interrupt.

## Files

- `SlotForge.ino` (named after the board in the download): `setup()` and `loop()`; it includes the board's file.
- `slotforge_core.h`: all the logic, in plain C++ (no Arduino calls), the same on every board. `npm run megatest` runs it on a desktop against a fake board,
  as a Mega and as an Uno / Nano (`tools/megahost`).
- `board_mega.h`: a Mega: the 64-bit clock, the interrupts of the fast pins, the pins, the serial port and the EEPROM.
- `board_uno.h`: a Nano or Uno (the ATmega328P): the same, with a pin-change interrupt on every pin.

## Flashing it

1. Install the Arduino IDE 2 (arduino.cc) and, under Boards Manager, "Arduino AVR Boards".
2. Open the .ino of the download (the files must stay together in their folder).
3. Tools > Board: **Arduino Mega or Mega 2560**, **Arduino Uno** or **Arduino Nano** (a Nano clone may need Processor "ATmega328P (Old Bootloader)").
   Tools > Port: the board.
4. Upload. No extra libraries are needed. With Arduino AVR Boards 1.8.8 it builds without warnings: on a Mega about 20 KB of flash (7%) and 2.9 KB of RAM
   (36%); on a Nano or Uno about 17.8 KB of flash (55-58%) and 1.4 KB of RAM (67%). The text the sketch sends stays in flash, so it fits a Nano's 2 KB.

## The layout is set from SlotForge Stage

The sketch has no pins built in. In SlotForge Stage: App Settings > Timing Hardware > SlotForge Mega, Nano or Uno > find the board, start from the guide's
layout (a Nano or Uno: layout A on 1-2 lanes, layout B on 3-8 lanes), test every pin, then save it to the board. The layout is kept in the board's EEPROM.
A new board says "EEPROM empty" and has every pin as a plain input (no pull-up) until a layout is saved.

## Safety

- **The central call's NC contact is a hard cut of Relay A's coil.** It stops the track with no help from the sketch, the board or the PC: keep it wired.
  The sketch also switches Relay A off when it sees the call, and nothing switches it on while the call is pushed in.
- **Relay A is off at rest.** At power-up and reset every output is written inactive before it becomes an output: Relay A off (no track power), Relay B off
  (reduced voltage), all lights off. After a call the track stays off until SlotForge Stage resumes the race and asks for power again.
- **Safe state.** Once SlotForge Stage has sent its first keep-alive, 3 s without one (option `safe`) switches Relay A off and lights the reds and the red flags,
  as a held call does.
- A pin with no role is a plain input without a pull-up, so a relay module on it is never pulled in. Only while Find a wire listens do free pins get a pull-up,
  never the guide's relay pins (a Mega: D24, D25; a Nano or Uno: A4, A5, D6, D7). Still: change the layout with the track power off.
- D13 takes no relay or light on any board: the bootloader blinks it for about a second after every reset.
