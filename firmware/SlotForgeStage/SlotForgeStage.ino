/*
  SlotForge Stage board 1.1.0 (protocol SFSTAGE 1) - the beams, the Christmas tree, the win lights and the lane relays of a two-lane slot car drag strip,
  driven by SlotForge Stage over USB at 115200 baud. One sketch for four boards: the board you choose in the IDE picks its file.

  It timestamps every edge of every beam itself (pin interrupts: 4 us on an AVR, 1 us on an ESP32) and runs the tree itself, so every amber and the green
  come on at their exact time and a car that leaves before its green gets its red at once. The app sends "start the tree with these settings"; the board
  reports the beams (X), the actual green time of each lane (G) and red lights (RL). The protocol is docs/slotforge-stage/PROTOCOL.md; the pins are set
  from the app and kept in the board (EEPROM, NVS on an ESP32).

  Files: stage_core.h (all the logic, plain C++, also run on a desktop by tools/stagehost), board_mega.h (a Mega 2560: every output on its own pin),
  board_uno.h (an Uno or Nano: the outputs on a 74HC595 chain), board_esp32.h (an ESP32: the outputs on a 74HC595 chain).
  Board: Arduino Mega or Mega 2560, Arduino Uno, Arduino Nano (a clone may need Processor "ATmega328P (Old Bootloader)"), or ESP32 Dev Module.
  No libraries beyond the board package.
  Licence: MIT. (c) SlotForge.
*/
#if defined(__AVR_ATmega2560__)
#include "board_mega.h"
#elif defined(__AVR_ATmega328P__)
#include "board_uno.h"
#elif defined(ARDUINO_ARCH_ESP32)
#include "board_esp32.h"
#else
#error "SlotForge Stage: choose the board Arduino Mega or Mega 2560, Arduino Uno, Arduino Nano, or ESP32 Dev Module (Tools > Board)"
#endif

static sfs::Core core;

void setup() {
  Serial.begin(115200);
  core.begin(&sfshal::hw);  // (every output is written inactive before it becomes an output: lane power off, launch relays off, bulbs off; then HELLO)
}

void loop() {
  // at most 64 bytes per pass, so the beams and the tree are looked at often even while the app sends a lot
  for (uint8_t n = 0; n < 64 && Serial.available() > 0; n++) core.onByte((char)Serial.read());
  sfshal::drainEdges(core);
  core.poll();
}
