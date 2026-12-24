// SlotForge Stage - the board side of a classic ESP32 (ESP32-WROOM-32 / DevKit V1, Arduino core "esp32" 2.x or 3.x): the microsecond clock, the edge
// capture, the pins, the serial port, the configuration in NVS (Preferences) and the 74HC595 chain, handed to the core (stage_core.h) as an sfs::Hw.
//
// Pins are GPIO numbers (IO13 in the protocol). Beams: 5, 13, 14, 16-19, 21-23, 25-27, 32, 33 (pull-up on the chip) and 34, 35, 36 (VP), 39 (VN) (inputs
// only, no pull-up: use a sensor module with its own pull-up, or a 10k resistor to 3V3). The tree, the win lights and the relays hang on a chain of
// 74HC595 shift registers (O sr, 3 by default = Q0..Q23), powered from 3V3 (a 74HC595 on 5V does not read 3.3 V reliably; a 74HCT595 on 5V does):
//   IO15 = DATA (595 pin 14)   IO2 = CLOCK (pin 11)   IO12 = LATCH (pin 12)   IO4 = OUTPUT ENABLE (pin 13, with 10k to 3V3)
// (2, 12 and 15 are strapping pins: as outputs to a 595 they are fine, but never put a pull-up on IO12, or the ESP32 will not start.)
//
// Edge capture: a GPIO interrupt on every beam (CHANGE) takes esp_timer_get_time() (1 us, 64-bit, never wraps) and the pin's level from the GPIO input
// registers and puts them in a ring buffer (128 entries) under a spinlock (portMUX: the interrupt and the loop may run on different cores). The handler
// and everything it touches are in IRAM / DRAM, so it also runs while the flash is busy (saving the configuration).
#ifndef SFSTAGE_HAL_ESP32_H
#define SFSTAGE_HAL_ESP32_H

#if !defined(ARDUINO_ARCH_ESP32)
#error "SlotForge Stage (ESP32): choose an ESP32 board, e.g. ESP32 Dev Module (Tools > Board)"
#endif

#include <Arduino.h>
#include <Preferences.h>
#include "esp_timer.h"
#include "soc/gpio_reg.h"
#include "soc/soc.h"

#if !CONFIG_IDF_TARGET_ESP32
#error "SlotForge Stage (ESP32): only the classic ESP32 (ESP32-WROOM-32, ESP32 Dev Module) is supported, not the S2, S3, C3 or C6"
#endif

#define STAGE_BOARD_ESP32
#include "stage_core.h"

namespace sfshal {

// ---- the ring buffer of edges ----
static const uint16_t RING_SIZE = 128;  // (a power of two)
struct EdgeEv {
  uint8_t pin;
  uint8_t level;
  uint64_t us;
};
static EdgeEv ring[RING_SIZE];  // (guarded by ringMux: the spinlock is also the memory barrier between the cores)
static uint16_t ringHead = 0, ringTail = 0;
static bool ringLost = false;
static portMUX_TYPE ringMux = portMUX_INITIALIZER_UNLOCKED;

static void IRAM_ATTR onPinEdge(void* arg) {
  uint8_t pin = (uint8_t)(uintptr_t)arg;
  uint64_t t = (uint64_t)esp_timer_get_time();
  uint8_t level = (uint8_t)(pin < 32 ? (REG_READ(GPIO_IN_REG) >> pin) & 1U : (REG_READ(GPIO_IN1_REG) >> (pin - 32)) & 1U);
  portENTER_CRITICAL_ISR(&ringMux);
  uint16_t h = ringHead, n = (uint16_t)((h + 1) & (RING_SIZE - 1));
  if (n == ringTail) ringLost = true;
  else {
    ring[h].pin = pin;
    ring[h].level = level;
    ring[h].us = t;
    ringHead = n;
  }
  portEXIT_CRITICAL_ISR(&ringMux);
}

static void halCapture(uint8_t pin, uint8_t on) {
  if (!sfs::pinCanIn(pin)) return;
  if (on) attachInterruptArg(digitalPinToInterrupt(pin), onPinEdge, (void*)(uintptr_t)pin, CHANGE);
  else detachInterrupt(digitalPinToInterrupt(pin));
}

// ---- the clock: esp_timer is 64-bit microseconds since boot ----
static uint64_t halNowUs() { return (uint64_t)esp_timer_get_time(); }

// ---- pins ----
static uint8_t halRead(uint8_t pin) { return digitalRead(pin) == HIGH ? 1 : 0; }
static void halWrite(uint8_t pin, uint8_t level) { digitalWrite(pin, level ? HIGH : LOW); }
static void halMode(uint8_t pin, uint8_t mode) {
  if (mode == sfs::HWM_OUT) pinMode(pin, OUTPUT);
  else if (mode == sfs::HWM_IN_PULLUP && pin < 34) pinMode(pin, INPUT_PULLUP);  // (GPIO 34-39 have no pull-up)
  else pinMode(pin, INPUT);
}

// ---- the 74HC595 chain (digitalWrite: slow enough for a 74HC595 on 3.3 V; about 30 us for a chain of three) ----
static bool srEnabled = false;
static void halSrSetup(uint8_t n) {
  srEnabled = false;
  if (!n) {
    // the chain's pins become plain inputs; OE's own pull-up resistor (10k to 3V3) keeps the outputs disabled
    pinMode(sfs::SR_OE, INPUT);
    pinMode(sfs::SR_LATCH, INPUT);
    pinMode(sfs::SR_CLOCK, INPUT);
    pinMode(sfs::SR_DATA, INPUT);
    return;
  }
  // disabled until the first image is latched. An input first: a pin that was never set up ignores digitalWrite (Arduino core 3.x and later), and
  // would come up LOW, which enables the chain with whatever is in it
  pinMode(sfs::SR_OE, INPUT);
  digitalWrite(sfs::SR_OE, HIGH);
  pinMode(sfs::SR_OE, OUTPUT);
  digitalWrite(sfs::SR_LATCH, LOW);
  pinMode(sfs::SR_LATCH, OUTPUT);
  digitalWrite(sfs::SR_CLOCK, LOW);
  pinMode(sfs::SR_CLOCK, OUTPUT);
  digitalWrite(sfs::SR_DATA, LOW);
  pinMode(sfs::SR_DATA, OUTPUT);
}
// img[n-1] first, most significant bit first: img[0] ends up in the register next to the board (bit b = output Qb, QA = 0)
static void halSrWrite(const uint8_t* img, uint8_t n) {
  for (int i = (int)n - 1; i >= 0; i--)
    for (int b = 7; b >= 0; b--) {
      digitalWrite(sfs::SR_DATA, ((img[i] >> b) & 1) ? HIGH : LOW);
      digitalWrite(sfs::SR_CLOCK, HIGH);
      digitalWrite(sfs::SR_CLOCK, LOW);
    }
  digitalWrite(sfs::SR_LATCH, HIGH);
  digitalWrite(sfs::SR_LATCH, LOW);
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

// ---- the configuration in NVS (namespace "sfstage", key "cfg"); never saved: 0xFF, so the core starts with an empty configuration ----
static Preferences prefs;
static void halCfgRead(uint8_t* dst, uint16_t n) {
  memset(dst, 0xFF, n);
  if (!prefs.begin("sfstage", true)) return;  // (read-only; fails when nothing was ever saved)
  size_t have = prefs.getBytesLength("cfg");  // (one saved by an older sketch is shorter)
  if (have && have <= n) prefs.getBytes("cfg", dst, have);
  prefs.end();
}
static void halCfgWrite(const uint8_t* src, uint16_t n) {
  if (!prefs.begin("sfstage", false)) return;
  prefs.putBytes("cfg", src, n);
  prefs.end();
}

static const sfs::Hw hw = {halRead, halWrite, halMode, halPrint, halTxFree, halNowUs, halCfgRead, halCfgWrite, halCapture, halSrSetup, halSrWrite};

// hand the captured edges to the core
static void drainEdges(sfs::Core& core) {
  for (;;) {
    EdgeEv e;
    bool got = false, lost = false;
    portENTER_CRITICAL(&ringMux);
    if (ringTail != ringHead) {
      e = ring[ringTail];
      ringTail = (uint16_t)((ringTail + 1) & (RING_SIZE - 1));
      got = true;
    }
    lost = ringLost;
    ringLost = false;
    portEXIT_CRITICAL(&ringMux);
    if (lost) core.captureLost();
    if (!got) return;
    core.onEdge(e.pin, e.level, e.us);
  }
}

}  // namespace sfshal

#endif
