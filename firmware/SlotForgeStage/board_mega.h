// SlotForge Stage - the board side of an Arduino Mega 2560: the 64-bit clock, the edge capture of the fast pins, the pins, the serial port, the EEPROM
// and the (optional) 74HC595 chain, handed to the core (stage_core.h) as an sfs::Hw. A Mega drives every bulb and relay from its own pins; the chain
// (O sr 1..4, pins D44 data, D45 clock, D46 latch, D47 output enable) is there for builds that want it.
//
// Edge capture: an interrupt takes micros() (4 us steps) and the pin's level and puts them in a ring buffer (64 entries, lock-free: the interrupts write
// the head, the loop reads the tail; AVR interrupts do not nest, so there is one writer at a time). The loop hands the edges to the core with their
// 64-bit time.
//   PCINT0: D53=PB0 D52=PB1 D51=PB2 D50=PB3 D10=PB4 D11=PB5 D12=PB6 D13=PB7
//   PCINT1: D15=PJ0 (PCINT9) D14=PJ1 (PCINT10)   (PCINT8 is PE0 = D0, the serial port: never)
//   PCINT2: A8..A15 = PK0..PK7
//   INT:    D2=PE4 D3=PE5 D18=PD3 D19=PD2 D20=PD1 D21=PD0 (attachInterrupt CHANGE)
// Only beams are captured; a beam on any other pin is read in the loop (the app warns about it).
#ifndef SFSTAGE_HAL_MEGA_H
#define SFSTAGE_HAL_MEGA_H

#if !defined(__AVR_ATmega2560__)
#error "SlotForge Stage (Mega): choose the board Arduino Mega or Mega 2560 (Tools > Board)"
#endif

#include <Arduino.h>
#include <EEPROM.h>
#include <avr/interrupt.h>
#include <avr/io.h>
#include "stage_core.h"

namespace sfshal {

// ---- the ring buffer of edges ----
static const uint8_t RING_SIZE = 64;  // (a power of two)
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
static volatile uint8_t lastB = 0, lastJ = 0, lastK = 0;
static const uint8_t PIN_OF_PB[8] = {53, 52, 51, 50, 10, 11, 12, 13};

}  // namespace sfshal

ISR(PCINT0_vect) {
  uint32_t t = micros();
  uint8_t v = PINB, ch = (uint8_t)((v ^ sfshal::lastB) & PCMSK0);
  sfshal::lastB = v;
  for (uint8_t b = 0; ch; b++, ch >>= 1)
    if (ch & 1) sfshal::pushEdge(sfshal::PIN_OF_PB[b], (uint8_t)((v >> b) & 1), t);
}
ISR(PCINT1_vect) {
  uint32_t t = micros();
  uint8_t v = PINJ, en = (uint8_t)((PCMSK1 >> 1) & 0x03);  // PCINT9 -> PJ0, PCINT10 -> PJ1
  uint8_t ch = (uint8_t)((v ^ sfshal::lastJ) & en);
  sfshal::lastJ = v;
  if (ch & 0x01) sfshal::pushEdge(15, (uint8_t)(v & 1), t);
  if (ch & 0x02) sfshal::pushEdge(14, (uint8_t)((v >> 1) & 1), t);
}
ISR(PCINT2_vect) {
  uint32_t t = micros();
  uint8_t v = PINK, ch = (uint8_t)((v ^ sfshal::lastK) & PCMSK2);
  sfshal::lastK = v;
  for (uint8_t b = 0; ch; b++, ch >>= 1)
    if (ch & 1) sfshal::pushEdge((uint8_t)(62 + b), (uint8_t)((v >> b) & 1), t);
}

namespace sfshal {

// the external interrupts (attachInterrupt's handlers, inside the interrupt)
static void edgeD2() { uint32_t t = micros(); pushEdge(2, (uint8_t)((PINE >> 4) & 1), t); }
static void edgeD3() { uint32_t t = micros(); pushEdge(3, (uint8_t)((PINE >> 5) & 1), t); }
static void edgeD18() { uint32_t t = micros(); pushEdge(18, (uint8_t)((PIND >> 3) & 1), t); }
static void edgeD19() { uint32_t t = micros(); pushEdge(19, (uint8_t)((PIND >> 2) & 1), t); }
static void edgeD20() { uint32_t t = micros(); pushEdge(20, (uint8_t)((PIND >> 1) & 1), t); }
static void edgeD21() { uint32_t t = micros(); pushEdge(21, (uint8_t)(PIND & 1), t); }

static void halCapture(uint8_t pin, uint8_t on) {
  void (*isr)() = 0;
  switch (pin) {
    case 2: isr = edgeD2; break;
    case 3: isr = edgeD3; break;
    case 18: isr = edgeD18; break;
    case 19: isr = edgeD19; break;
    case 20: isr = edgeD20; break;
    case 21: isr = edgeD21; break;
    default: break;
  }
  if (isr) {
    if (on) attachInterrupt(digitalPinToInterrupt(pin), isr, CHANGE);
    else detachInterrupt(digitalPinToInterrupt(pin));
    return;
  }
  uint8_t sreg = SREG;
  cli();
  if ((pin >= 50 && pin <= 53) || (pin >= 10 && pin <= 13)) {
    uint8_t m = (uint8_t)(1 << (pin >= 50 ? 53 - pin : pin - 6));
    if (on) {
      lastB = (uint8_t)((lastB & ~m) | (PINB & m));  // (only this pin's bit: a change of another pin that is pending is not lost)
      PCMSK0 |= m;
      PCICR |= _BV(PCIE0);
    } else {
      PCMSK0 &= (uint8_t)~m;
      if (!PCMSK0) PCICR &= (uint8_t)~_BV(PCIE0);
    }
  } else if (pin == 14 || pin == 15) {
    uint8_t jbit = (uint8_t)(1 << (pin == 15 ? 0 : 1)), mbit = (uint8_t)(jbit << 1);  // PJ0 = PCINT9, PJ1 = PCINT10
    if (on) {
      lastJ = (uint8_t)((lastJ & ~jbit) | (PINJ & jbit));
      PCMSK1 |= mbit;
      PCICR |= _BV(PCIE1);
    } else {
      PCMSK1 &= (uint8_t)~mbit;
      if (!(PCMSK1 & 0x06)) PCICR &= (uint8_t)~_BV(PCIE1);
    }
  } else if (pin >= 62 && pin <= 69) {
    uint8_t m = (uint8_t)(1 << (pin - 62));
    if (on) {
      lastK = (uint8_t)((lastK & ~m) | (PINK & m));
      PCMSK2 |= m;
      PCICR |= _BV(PCIE2);
    } else {
      PCMSK2 &= (uint8_t)~m;
      if (!PCMSK2) PCICR &= (uint8_t)~_BV(PCIE2);
    }
  }
  SREG = sreg;
}

// ---- the 64-bit clock (only the loop calls it: no locking needed) ----
static sfs::ClockExt clock64 = {0, 0};
static uint64_t halNowUs() { return clock64.extend(micros()); }

// ---- pins ----
static uint8_t halRead(uint8_t pin) { return digitalRead(pin) == HIGH ? 1 : 0; }
static void halWrite(uint8_t pin, uint8_t level) { digitalWrite(pin, level ? HIGH : LOW); }
static void halMode(uint8_t pin, uint8_t mode) {
  // (digitalWrite on an input sets the level the pin will have as an output: the core writes the inactive level before HWM_OUT)
  pinMode(pin, mode == sfs::HWM_OUT ? OUTPUT : mode == sfs::HWM_IN_PULLUP ? INPUT_PULLUP : INPUT);
}

// ---- the 74HC595 chain: fast bit-banging through the port registers (only the loop writes these ports; the interrupts only read PINx) ----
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
