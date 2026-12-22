/*
  SlotForge Mega, Nano and Uno 1.2.0 (protocol 1) - an Arduino wired as in the Slotcar Timing Setup Guide, driven by SlotForge Stage.
  The same sketch for the three boards: SlotForge Stage hands it out as SlotForgeMega, SlotForgeNano or SlotForgeUno; the board you choose in the IDE picks its pins.

  It times every crossing of the IR beams itself (pin interrupts, 0.001 s), reacts to the buttons itself (a call cuts the track and shows red at once, the
  yellow button lowers the voltage and shows yellow at once) and tells SlotForge Stage over USB at 115200 baud. SlotForge Stage's own flags drive the same relays and lights.
  The protocol is docs/slotforge-mega/PROTOCOL.md; the pin layout is set from SlotForge Stage and kept in the EEPROM.

  Files: slotforge_core.h (all the logic, plain C++, also run on a desktop by tools/megahost), board_mega.h (a Mega: clock, interrupts, pins, serial, EEPROM),
  board_uno.h (an Uno or Nano: the same).
  Board: Arduino Mega or Mega 2560, Arduino Uno, or Arduino Nano (Tools > Board; a Nano clone may need Processor "ATmega328P (Old Bootloader)").
  No libraries beyond the board package.
  Licence: MIT. (c) SlotForge Stage.
*/
#if defined(__AVR_ATmega2560__)
#include "board_mega.h"
#elif defined(__AVR_ATmega328P__)
#include "board_uno.h"
#else
#error "SlotForge: choose the board Arduino Mega or Mega 2560, Arduino Uno, or Arduino Nano (Tools > Board)"
#endif

static sfm::Core core;

void setup() {
  Serial.begin(115200);
  core.begin(&sfmhal::hw);  // (every output is written inactive before it becomes an output: Relay A off, Relay B off, lights off; then HELLO)
}

void loop() {
  // at most one serial buffer per pass, so the inputs are read often even while Timing sends a lot
  for (uint8_t n = 0; n < 64 && Serial.available() > 0; n++) core.onByte((char)Serial.read());
  sfmhal::drainEdges(core);
  core.poll();
}
