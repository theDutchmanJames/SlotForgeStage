// SlotForge Stage - the board side of an Arduino Uno R3 or Nano V3 (the ATmega328P): the 64-bit clock, the edge capture, the pins, the serial port, the
// EEPROM and the 74HC595 chain, handed to the core (stage_core.h) as an sfs::Hw, as board_mega.h does for a Mega.
//
// Pins: D2-D13 and A0-A5 (D0/D1 are the USB serial port; the Nano's A6/A7 read analog only and are not used). The beams go straight to pins; the tree,
// the win lights and the relays hang on a chain of 74HC595 shift registers (O sr, 3 by default = Q0..Q23):
//   D11 = DATA (595 pin 14, SER)   D12 = CLOCK (pin 11, SRCLK)   D10 = LATCH (pin 12, RCLK)   D9 = OUTPUT ENABLE (pin 13, OE, with 10k to 5V)
// Edge capture: every pin of the ATmega328P has a pin-change interrupt, so every beam is timed to 4 us:
//   PCINT0: D8..D13 = PB0..PB5     PCINT1: A0..A5 = PC0..PC5     PCINT2: D0..D7 = PD0..PD7 (D0/D1, the serial port: never)
// An interrupt takes micros() and the pin's level and puts them in a ring buffer (32 entries, lock-free: the interrupts write the head, the loop reads
// the tail; AVR interrupts do not nest, so there is one writer at a time). The loop hands the edges to the core with their 64-bit time.
#ifndef SFSTAGE_HAL_UNO_H
#define SFSTAGE_HAL_UNO_H

#if !defined(__AVR_ATmega328P__)
#error "SlotForge Stage (Nano / Uno): choose the board Arduino Uno or Arduino Nano (Tools > Board)"
#endif

#define STAGE_BOARD_UNO
#if defined(ARDUINO_AVR_NANO)
#define SFS_BOARD_NAME "nano"
#else
#define SFS_BOARD_NAME "uno"
#endif

#include <Arduino.h>
#include <EEPROM.h>
#include <avr/interrupt.h>
#include <avr/io.h>
#include "stage_core.h"

namespace sfshal {

// ---- the ring buffer of edges (smaller than the Mega's: an Uno has 2 KB of RAM; the loop drains it at once) ----
static const uint8_t RING_SIZE = 32;  // (a power of two)
struct EdgeEv {
  uint8_t pin;
  uint8_t level;
  uint32_t us;
};
static volatile EdgeEv ring[RING_SIZE];
static volatile uint8_t ringHead = 0, ringTail = 0, ringLost = 0;

static inline void pushEdge(uint8_t pin, uint8_t level, uint32_t us) {
  uint8_t h = ringHead, n = (uint8_t)((h + 1) & (RING_SIZE - 1));
  if (n == ringTail) { ringLost = 1; return; }
  ring[h].pin = pin;
  ring[h].level = level;
  ring[h].us = us;
  ringHead = n;  // (published last: the loop never sees a half-written entry)
}

// the levels the pin-change interrupts saw last, per port
static volatile uint8_t lastB = 0, lastC = 0, lastD = 0;

}  // namespace sfshal

ISR(PCINT0_vect) {  // D8..D13
  uint32_t t = micros();
  uint8_t v = PINB, ch = (uint8_t)((v ^ sfshal::lastB) & PCMSK0);
  sfshal::lastB = v;
  for (uint8_t b = 0; ch; b++, ch >>= 1)
    if (ch & 1) sfshal::pushEdge((uint8_t)(8 + b), (uint8_t)((v >> b) & 1), t);
}
ISR(PCINT1_vect) {  // A0..A5 (pins 14..19)
  uint32_t t = micros();
  uint8_t v = PINC, ch = (uint8_t)((v ^ sfshal::lastC) & PCMSK1);
  sfshal::lastC = v;
  for (uint8_t b = 0; ch; b++, ch >>= 1)
    if (ch & 1) sfshal::pushEdge((uint8_t)(14 + b), (uint8_t)((v >> b) & 1), t);
}
ISR(PCINT2_vect) {  // D2..D7
  uint32_t t = micros();
  uint8_t v = PIND, ch = (uint8_t)((v ^ sfshal::lastD) & PCMSK2);
  sfshal::lastD = v;
  for (uint8_t b = 0; ch; b++, ch >>= 1)
    if (ch & 1) sfshal::pushEdge(b, (uint8_t)((v >> b) & 1), t);
}

namespace sfshal {

// one pin's port, bit and mask register: 0 = PCINT0 (port B), 1 = PCINT1 (port C), 2 = PCINT2 (port D)
static void halCapture(uint8_t pin, uint8_t on) {
  if (pin < 2 || pin >= sfs::NPINS) return;  // (never the serial port)
  uint8_t port = pin < 8 ? 2 : pin < 14 ? 0 : 1;
  uint8_t m = (uint8_t)(1 << (port == 2 ? pin : port == 0 ? pin - 8 : pin - 14));
  volatile uint8_t* mask = port == 0 ? &PCMSK0 : port == 1 ? &PCMSK1 : &PCMSK2;
  uint8_t ie = port == 0 ? _BV(PCIE0) : port == 1 ? _BV(PCIE1) : _BV(PCIE2);
  uint8_t sreg = SREG;
  cli();
  if (on) {
    // (only this pin's bit of the last level: a change of another pin that is pending is not lost)
    if (port == 0) lastB = (uint8_t)((lastB & ~m) | (PINB & m));
    else if (port == 1) lastC = (uint8_t)((lastC & ~m) | (PINC & m));
    else lastD = (uint8_t)((lastD & ~m) | (PIND & m));
    *mask |= m;
    PCICR |= ie;
  } else {
    *mask &= (uint8_t)~m;
    if (!*mask) PCICR &= (uint8_t)~ie;
  }
  SREG = sreg;
}

// ---- the 64-bit clock (only the loop calls it: no locking needed) ----
static sfs::ClockExt clock64 = {0, 0};
static uint64_t halNowUs() { return clock64.extend(micros()); }

// ---- pins (the core's numbers are the board's: D0..D13 = 0..13, A0..A5 = 14..19) ----
static uint8_t halRead(uint8_t pin) { return digitalRead(pin) == HIGH ? 1 : 0; }
static void halWrite(uint8_t pin, uint8_t level) { digitalWrite(pin, level ? HIGH : LOW); }
static void halMode(uint8_t pin, uint8_t mode) {
  // (digitalWrite on an input sets the level the pin will have as an output: the core writes the inactive level before HWM_OUT)
  pinMode(pin, mode == sfs::HWM_OUT ? OUTPUT : mode == sfs::HWM_IN_PULLUP ? INPUT_PULLUP : INPUT);
}

// ---- the 74HC595 chain: fast bit-banging through the port registers (only the loop writes these ports; the interrupts only read PINx). With the
// default pins all three lines are on port B, about 10 us for a chain of three. ----
struct FastPin {
  volatile uint8_t* out;
  uint8_t mask;
};
static FastPin srData, srClock, srLatch;
static bool srEnabled = false;
static FastPin fastPin(uint8_t pin) {
  FastPin f;
  f.out = portOutputRegister(digitalPinToPort(pin));
  f.mask = digitalPinToBitMask(pin);
  return f;
}
static inline void fastSet(const FastPin& f, bool high) {
  if (high) *f.out |= f.mask;
  else *f.out &= (uint8_t)~f.mask;
}
static void halSrSetup(uint8_t n) {
  srEnabled = false;
  if (!n) {
    // the chain's pins become plain inputs; OE's own pull-up resistor (10k to 5V) keeps the outputs disabled
    pinMode(sfs::SR_OE, INPUT);
    pinMode(sfs::SR_LATCH, INPUT);
    pinMode(sfs::SR_CLOCK, INPUT);
    pinMode(sfs::SR_DATA, INPUT);
    return;
  }
  digitalWrite(sfs::SR_OE, HIGH);  // (disabled until the first image is latched)
  pinMode(sfs::SR_OE, OUTPUT);
  digitalWrite(sfs::SR_LATCH, LOW);
  pinMode(sfs::SR_LATCH, OUTPUT);
  digitalWrite(sfs::SR_CLOCK, LOW);
  pinMode(sfs::SR_CLOCK, OUTPUT);
  digitalWrite(sfs::SR_DATA, LOW);
  pinMode(sfs::SR_DATA, OUTPUT);
  srData = fastPin(sfs::SR_DATA);
  srClock = fastPin(sfs::SR_CLOCK);
  srLatch = fastPin(sfs::SR_LATCH);
}
// img[n-1] first, most significant bit first: img[0] ends up in the register next to the board (bit b = output Qb, QA = 0)
static void halSrWrite(const uint8_t* img, uint8_t n) {
  for (int8_t i = (int8_t)n - 1; i >= 0; i--)
    for (int8_t b = 7; b >= 0; b--) {
      fastSet(srData, (img[i] >> b) & 1);
      fastSet(srClock, true);
      fastSet(srClock, false);
    }
  fastSet(srLatch, true);
  fastSet(srLatch, false);
  if (!srEnabled) {
    srEnabled = true;
    digitalWrite(sfs::SR_OE, LOW);
  }
}

// ---- serial ----
static void halPrint(const char* s) {
  Serial.write((const uint8_t*)s, strlen(s));
  Serial.write('\n');
}
static uint8_t halTxFree() {
  int n = Serial.availableForWrite();
  return (uint8_t)(n < 0 ? 0 : n > 255 ? 255 : n);
}

// ---- EEPROM (update: a byte that did not change is not written again) ----
static void halCfgRead(uint8_t* dst, uint16_t n) {
  for (uint16_t i = 0; i < n; i++) dst[i] = EEPROM.read(i);
}
static void halCfgWrite(const uint8_t* src, uint16_t n) {
  for (uint16_t i = 0; i < n; i++) EEPROM.update(i, src[i]);
}

static const sfs::Hw hw = {halRead, halWrite, halMode, halPrint, halTxFree, halNowUs, halCfgRead, halCfgWrite, halCapture, halSrSetup, halSrWrite};

// hand the captured edges to the core, with their 64-bit times
static void drainEdges(sfs::Core& core) {
  while (ringTail != ringHead) {
    uint8_t t = ringTail;
    uint8_t pin = ring[t].pin, level = ring[t].level;
    uint32_t us = ring[t].us;
    ringTail = (uint8_t)((t + 1) & (RING_SIZE - 1));
    core.onEdge(pin, level, sfs::extendFrom(halNowUs(), us));  // (now is later than the edge: the clock was read after the entry)
  }
  if (ringLost) {
    ringLost = 0;
    core.captureLost();
  }
}

}  // namespace sfshal

#endif
