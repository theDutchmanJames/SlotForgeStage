// SlotForge Stage board - the logic of the sketch (docs/slotforge-stage/PROTOCOL.md, "SFSTAGE" protocol 1), the same on every board.
//
// Pure C++11: no Arduino.h, no AVR registers, no heap, no String, no STL, no exceptions. It talks to the board only through sfs::Hw (a struct of function
// pointers), so the same code runs on a Mega 2560 (board_mega.h), an Uno or Nano (board_uno.h), an ESP32 (board_esp32.h) and on a desktop
// (tools/stagehost/test.cpp: a simulated clock, pins, shift register and config store). The board is chosen before this file is included:
// STAGE_BOARD_UNO (the ATmega328P), STAGE_BOARD_ESP32, else a Mega.
//
// What is in here: the pin tables of the three boards, the two lanes (L, R) with ten beam roles and ten output roles each, the configuration (pins,
// inverts, lockouts, options) saved in the EEPROM / NVS, the command parser, the beams (every edge, block and clear, with its microsecond time, a glitch
// filter and a lockout per beam), the Christmas tree run by the board itself (full / pro, handicap offsets, ambers that stay lit, a red light for a car
// that leaves before its green), lane power, launch relays, win lights, bulb and output tests, finder mode, the keep-alive safe state, the 250 ms clock
// tick, five buttons (stop, a call button per lane, next pair, swap lanes; stop cuts the lane power on the board itself), a check code and a number on
// every line it sends, the last events once more when the app missed one, a warning for a beam that keeps switching,
// and the outputs (direct pins, or bits Q0..Q31 of a chain of 74HC595 shift registers).
//
// Names: Arduino.h and the AVR headers define many short macros (B0, B1, bit(), min(), INPUT, HIGH, ...), so everything here has a prefix or a long name.
#ifndef SFSTAGE_CORE_H
#define SFSTAGE_CORE_H

#include <stdint.h>
#include <string.h>
#if defined(__AVR__)
#include <avr/pgmspace.h>
#endif

#define SFSTAGE_FW_VERSION "1.2.1"
#define SFSTAGE_PROTO_VERSION 1

namespace sfs {

// Text the sketch sends is kept in flash on an AVR (an Uno or Nano has 2 KB of RAM, and a literal string would be copied into it); elsewhere it is an
// ordinary string. SFS_F("...") marks such a text; LineBuf::str, emit and emitError take it. Never pass a plain "..." where a FlashStr is wanted.
struct FlashStr;
#if defined(__AVR__)
#define SFS_F(s) (reinterpret_cast<const sfs::FlashStr*>(PSTR(s)))
#define SFS_PROGMEM PROGMEM
inline char flashByte(const char* p) { return (char)pgm_read_byte(p); }
inline const char* flashPtr(const char* const* p) { return reinterpret_cast<const char*>(pgm_read_word(p)); }
#else
#define SFS_F(s) (reinterpret_cast<const sfs::FlashStr*>(s))
#define SFS_PROGMEM
inline char flashByte(const char* p) { return *p; }
inline const char* flashPtr(const char* const* p) { return *p; }
#endif

// ---- the boards ----
// Pin codes: a direct pin is its board number (Mega D0-D53 = 0-53, A0-A15 = 54-69; Uno/Nano D0-D13 = 0-13, A0-A5 = 14-19; ESP32 GPIOn = n); bit n of the
// 74HC595 chain is 0x80 + n (Q0 = output QA of the register next to the board); 0xFF = no pin.
static const uint8_t NOPIN = 0xFF, QBASE = 0x80, SR_MAX = 4, Q_MAX = 32;
#if defined(STAGE_BOARD_UNO)
static const uint8_t NPINS = 20, APIN0 = 14, MAX_D = 13, MAX_A = 5;
static const uint8_t SR_DATA = 11, SR_CLOCK = 12, SR_LATCH = 10, SR_OE = 9, SR_DEFAULT = 3;
static const uint8_t RES_US = 4;
#ifndef SFS_BOARD_NAME
#define SFS_BOARD_NAME "uno"
#endif
#define SFS_STORE "eeprom"
#elif defined(STAGE_BOARD_ESP32)
static const uint8_t NPINS = 40;
static const uint8_t SR_DATA = 15, SR_CLOCK = 2, SR_LATCH = 12, SR_OE = 4, SR_DEFAULT = 3;
static const uint8_t RES_US = 1;
#define SFS_BOARD_NAME "esp32"
#define SFS_STORE "nvs"
#else
static const uint8_t NPINS = 70, APIN0 = 54, MAX_D = 53, MAX_A = 15;
static const uint8_t SR_DATA = 44, SR_CLOCK = 45, SR_LATCH = 46, SR_OE = 47, SR_DEFAULT = 0;
static const uint8_t RES_US = 4;
#define SFS_BOARD_NAME "mega"
#define SFS_STORE "eeprom"
#endif

#if defined(STAGE_BOARD_ESP32)
// a classic ESP32 (DevKit / WROOM-32): GPIO 6-11 are the flash, 1 and 3 the USB serial port, 0 the BOOT button; 34-39 are inputs only (no pull-ups:
// a beam there needs a sensor with its own pull-up); 2, 12 and 15 are strapping pins, used as outputs only (a pull-up on GPIO12 at reset would
// select 1.8 V flash and the board would not start). By default 2, 12, 15 and 4 drive the 74HC595 chain.
static const uint64_t E32_USABLE = (1ULL << 2) | (1ULL << 4) | (1ULL << 5) | (1ULL << 12) | (1ULL << 13) | (1ULL << 14) | (1ULL << 15) | (1ULL << 16) |
                               (1ULL << 17) | (1ULL << 18) | (1ULL << 19) | (1ULL << 21) | (1ULL << 22) | (1ULL << 23) | (1ULL << 25) | (1ULL << 26) |
                               (1ULL << 27) | (1ULL << 32) | (1ULL << 33) | (1ULL << 34) | (1ULL << 35) | (1ULL << 36) | (1ULL << 39);
static const uint64_t E32_IN_ONLY = (1ULL << 34) | (1ULL << 35) | (1ULL << 36) | (1ULL << 39);
static const uint64_t E32_OUT_ONLY = (1ULL << 2) | (1ULL << 12) | (1ULL << 15);
inline bool pinExists(uint8_t p) { return p < NPINS && ((E32_USABLE >> p) & 1ULL); }
inline bool pinCanIn(uint8_t p) { return pinExists(p) && !((E32_OUT_ONLY >> p) & 1ULL); }
inline bool pinCanOut(uint8_t p) { return pinExists(p) && !((E32_IN_ONLY >> p) & 1ULL); }
inline bool pinFast(uint8_t p) { return pinCanIn(p); }  // (every GPIO has an interrupt)
#else
// D0/D1 are the USB serial port. D13: the bootloader blinks its LED for about a second after every reset, so no relay or lamp there.
inline bool pinExists(uint8_t p) { return p >= 2 && p < NPINS; }
inline bool pinCanIn(uint8_t p) { return pinExists(p); }
inline bool pinCanOut(uint8_t p) { return pinExists(p) && p != 13; }
#if defined(STAGE_BOARD_UNO)
inline bool pinFast(uint8_t p) { return pinExists(p); }  // (every pin of the ATmega328P has a pin-change interrupt)
#else
// Mega - PCINT0: D10-D13, D50-D53; PCINT1: D14, D15; PCINT2: A8-A15; INT: D2, D3, D18-D21. Other pins are read in the loop.
inline bool pinFast(uint8_t p) { return p == 2 || p == 3 || (p >= 10 && p <= 15) || (p >= 18 && p <= 21) || (p >= 50 && p <= 53) || (p >= 62 && p <= 69); }
#endif
#endif
inline bool pinIsSr(uint8_t p) { return p == SR_DATA || p == SR_CLOCK || p == SR_LATCH || p == SR_OE; }

// ---- numbers ----
inline uint8_t fmtU32(uint32_t v, char* out) {
  char t[10];
  uint8_t n = 0;
  do { t[n++] = (char)('0' + v % 10); v /= 10; } while (v);
  for (uint8_t i = 0; i < n; i++) out[i] = t[n - 1 - i];
  out[n] = 0;
  return n;
}
// a 64-bit number: 32-bit arithmetic below 2^32 (the first 71 minutes of microseconds: much cheaper on an AVR), else one 64-bit division per 9 digits
inline uint8_t fmtU64(uint64_t v, char* out) {
  if (v <= 0xFFFFFFFFULL) return fmtU32((uint32_t)v, out);
  uint64_t hi = v / 1000000000ULL;
  uint32_t lo = (uint32_t)(v - hi * 1000000000ULL), div = 100000000UL;
  uint8_t n = fmtU64(hi, out);
  for (uint8_t i = 0; i < 9; i++) {
    out[n++] = (char)('0' + (lo / div) % 10);
    div /= 10;
  }
  out[n] = 0;
  return n;
}
// a decimal number of 1..9 digits, nothing else
inline bool parseU32(const char* s, uint32_t& v) {
  if (!s || !*s) return false;
  v = 0;
  uint8_t n = 0;
  for (; *s; s++) {
    if (*s < '0' || *s > '9' || ++n > 9) return false;
    v = v * 10 + (uint32_t)(*s - '0');
  }
  return true;
}
inline bool parse01(const char* s, uint8_t& v) {
  if (!s || (s[0] != '0' && s[0] != '1') || s[1]) return false;
  v = (uint8_t)(s[0] - '0');
  return true;
}
inline char lowerCh(char c) { return (c >= 'A' && c <= 'Z') ? (char)(c + 32) : c; }
// s equals the flash text p, case ignored
inline bool eqP(const char* s, const char* p) {
  for (;; s++, p++) {
    char f = flashByte(p);
    if (lowerCh(*s) != lowerCh(f)) return false;
    if (!f) return true;
  }
}
inline bool eqF(const char* s, const FlashStr* f) { return eqP(s, reinterpret_cast<const char*>(f)); }

// a pin's name: "D2", "A8", "IO13", "Q5", "-"; out needs 6 bytes
inline uint8_t pinName(uint8_t code, char* out) {
  if (code == NOPIN) { out[0] = '-'; out[1] = 0; return 1; }
  if (code & QBASE) { out[0] = 'Q'; return (uint8_t)(1 + fmtU32((uint32_t)(code & 0x7F), out + 1)); }
#if defined(STAGE_BOARD_ESP32)
  out[0] = 'I';
  out[1] = 'O';
  return (uint8_t)(2 + fmtU32(code, out + 2));
#else
  if (code >= APIN0) { out[0] = 'A'; return (uint8_t)(1 + fmtU32((uint32_t)(code - APIN0), out + 1)); }
  out[0] = 'D';
  return (uint8_t)(1 + fmtU32(code, out + 1));
#endif
}
// "-" -> NOPIN; "Q5" -> 0x85; Mega/Uno "D2", "A8"; ESP32 "IO13", "GPIO13", "G13", "D13" (case ignored). Only names the board has.
inline bool parsePin(const char* s, uint8_t& code) {
  if (!s || !*s) return false;
  if (s[0] == '-' && !s[1]) { code = NOPIN; return true; }
  uint32_t n;
  char c = lowerCh(s[0]);
  if (c == 'q') {
    if (!parseU32(s + 1, n) || n >= Q_MAX) return false;
    code = (uint8_t)(QBASE + n);
    return true;
  }
#if defined(STAGE_BOARD_ESP32)
  const char* d = s;
  if (lowerCh(d[0]) == 'g' && lowerCh(d[1]) == 'p' && lowerCh(d[2]) == 'i' && lowerCh(d[3]) == 'o') d += 4;
  else if (lowerCh(d[0]) == 'i' && lowerCh(d[1]) == 'o') d += 2;
  else if (c == 'g' || c == 'd') d += 1;
  else return false;
  if (!parseU32(d, n) || n >= NPINS || !pinExists((uint8_t)n)) return false;
  code = (uint8_t)n;
  return true;
#else
  if ((c != 'd' && c != 'a') || !parseU32(s + 1, n)) return false;
  if (c == 'd') {
    if (n > MAX_D) return false;
    code = (uint8_t)n;
  } else {
    if (n > MAX_A) return false;
    code = (uint8_t)(APIN0 + n);
  }
  return pinExists(code);  // (D0/D1, the serial port, are no pins of ours)
#endif
}

// micros() runs over after 71.6 minutes on an AVR: this keeps a 64-bit clock. extend() must be called at least once per 71 minutes (the loop does).
struct ClockExt {
  uint32_t last;
  uint32_t high;
  uint64_t extend(uint32_t now) {
    if (now < last) high++;
    last = now;
    return ((uint64_t)high << 32) | now;
  }
};
// the 64-bit time of an earlier 32-bit reading (an edge an interrupt timestamped, a pending change), given the 64-bit time now (less than 71 minutes later)
inline uint64_t extendFrom(uint64_t now64, uint32_t earlier32) { return now64 - (uint32_t)((uint32_t)now64 - earlier32); }

// ---- lanes and roles (the names are the protocol's) ----
static const uint8_t NLANES = 2, NROLES = 10, NIN = NLANES * NROLES, NOUT = NLANES * NROLES, NFN = NIN + NOUT;
enum InRole { IN_PRESTAGE, IN_STAGE, IN_START, IN_GUARD, IN_S60, IN_S330, IN_S660, IN_S1000, IN_TRAPIN, IN_FINISH };
enum OutRole { OUT_PRESTAGE, OUT_STAGE, OUT_AMBER1, OUT_AMBER2, OUT_AMBER3, OUT_GREEN, OUT_RED, OUT_WIN, OUT_POWER, OUT_LAUNCH };
static const uint8_t NBULBS = 7;  // OUT_PRESTAGE..OUT_RED: the bulbs of a lane's half of the tree

static const char NM_PRESTAGE[] SFS_PROGMEM = "prestage";
static const char NM_STAGE[] SFS_PROGMEM = "stage";
static const char NM_START[] SFS_PROGMEM = "start";
static const char NM_GUARD[] SFS_PROGMEM = "guard";
static const char NM_S60[] SFS_PROGMEM = "s60";
static const char NM_S330[] SFS_PROGMEM = "s330";
static const char NM_S660[] SFS_PROGMEM = "s660";
static const char NM_S1000[] SFS_PROGMEM = "s1000";
static const char NM_TRAPIN[] SFS_PROGMEM = "trapIn";
static const char NM_FINISH[] SFS_PROGMEM = "finish";
static const char NM_AMBER1[] SFS_PROGMEM = "amber1";
static const char NM_AMBER2[] SFS_PROGMEM = "amber2";
static const char NM_AMBER3[] SFS_PROGMEM = "amber3";
static const char NM_GREEN[] SFS_PROGMEM = "green";
static const char NM_RED[] SFS_PROGMEM = "red";
static const char NM_WIN[] SFS_PROGMEM = "win";
static const char NM_POWER[] SFS_PROGMEM = "power";
static const char NM_LAUNCH[] SFS_PROGMEM = "launch";
static const char* const IN_NAMES[NROLES] SFS_PROGMEM = {NM_PRESTAGE, NM_STAGE, NM_START, NM_GUARD, NM_S60, NM_S330, NM_S660, NM_S1000, NM_TRAPIN, NM_FINISH};
static const char* const OUT_NAMES[NROLES] SFS_PROGMEM = {NM_PRESTAGE, NM_STAGE, NM_AMBER1, NM_AMBER2, NM_AMBER3, NM_GREEN, NM_RED, NM_WIN, NM_POWER, NM_LAUNCH};
inline int8_t findName(const char* s, const char* const* table, uint8_t n) {
  for (uint8_t i = 0; i < n; i++)
    if (eqP(s, flashPtr(&table[i]))) return (int8_t)i;
  return -1;
}
// ---- the buttons: a contact between the pin and GND, always pulled up ----
enum Button { BTN_STOP, BTN_CALLL, BTN_CALLR, BTN_NEXT, BTN_SWAP };
static const uint8_t NBTN = 5;
static const char NM_STOP[] SFS_PROGMEM = "stop";
static const char NM_CALLL[] SFS_PROGMEM = "callL";
static const char NM_CALLR[] SFS_PROGMEM = "callR";
static const char NM_NEXT[] SFS_PROGMEM = "next";
static const char NM_SWAP[] SFS_PROGMEM = "swap";
static const char* const BTN_NAMES[NBTN] SFS_PROGMEM = {NM_STOP, NM_CALLL, NM_CALLR, NM_NEXT, NM_SWAP};
static const uint32_t PRESS_US = 5000, RELEASE_US = 30000;  // a press counts after this long, a release after that long (a contact bounces)
// "L"/"1" -> 0, "R"/"2" -> 1
inline bool parseLane(const char* s, uint8_t& lane) {
  if (!s || !s[0] || s[1]) return false;
  char c = lowerCh(s[0]);
  if (c == 'l' || c == '1') { lane = 0; return true; }
  if (c == 'r' || c == '2') { lane = 1; return true; }
  return false;
}
// a set of lanes: "0" none, "L", "R", "LR" (or "RL") both -> bits 1, 2, 3
inline bool parseMask(const char* s, uint8_t& m) {
  if (!s || !*s) return false;
  if (s[0] == '0' && !s[1]) { m = 0; return true; }
  m = 0;
  for (; *s; s++) {
    char c = lowerCh(*s);
    if (c == 'l') m |= 1;
    else if (c == 'r') m |= 2;
    else return false;
  }
  return true;
}

// ---- the configuration, saved in the EEPROM (address 0) / NVS ----
static const uint16_t CFG_MAGIC = 0x5453;  // "ST"
static const uint8_t CFG_VERSION = 2;  // (2: stageUs)
// function numbers: inputs 0..19 = lane * 10 + InRole, outputs 20..39 = 20 + lane * 10 + OutRole
struct Config {
  uint16_t magic;
  uint8_t version;
  uint8_t sr;                 // 74HC595s in the chain (0..4); 0 = none (the four chain pins are free)
  uint8_t pin[NFN];           // the pin code of each function (NOPIN: not fitted)
  uint8_t flags[NFN];         // bit 0: inverted (a beam active HIGH, an output active LOW)
  uint16_t lockoutMs[NIN];    // a beam ignores a new block this long after a reported block
  uint16_t glitchUs;          // an edge counts once the level has stayed this long (its time is still the edge's)
  uint16_t stageUs;           // the same for the staging beams (prestage, stage, guard): a flicker while a car stands there is no red light
  uint16_t safeMs;            // no keep-alive for this long = safe state (0 = never)
  uint16_t launchMaxMs;       // a launch relay lets go after this long at the latest (0 = only at the finish or when told)
  uint8_t stageBulbs;         // 1: the prestage/stage bulbs follow their beams on the board
  uint8_t check;              // a checksum of every byte before it (must stay the last field)
};
static_assert(sizeof(Config) == 134, "the saved configuration must have the same bytes on every board and on a desktop");
inline uint8_t configCheck(const Config& c) {
  const uint8_t* b = (const uint8_t*)&c;
  uint8_t s = 0x5A;
  for (uint16_t i = 0; i + 1 < sizeof(Config); i++) s = (uint8_t)(((s << 1) | (s >> 7)) ^ b[i]);
  return s;
}
static const uint16_t LOCKOUT_DEFAULT = 300, LOCKOUT_MAX = 60000, GLITCH_DEFAULT = 100, GLITCH_MAX = 10000, STAGE_DEFAULT = 2000, STAGE_FILTER_MAX = 20000;
static const uint16_t SAFE_DEFAULT = 3000, SAFE_MIN = 1000, SAFE_MAX = 60000, LAUNCH_DEFAULT = 10000, LAUNCH_MIN = 100, LAUNCH_MAX = 60000;
// staging beams follow the car as it creeps: no lockout; the timing beams take the first block of a car
inline bool stagingRole(uint8_t role) { return role == IN_PRESTAGE || role == IN_STAGE || role == IN_GUARD; }
inline uint16_t lockoutDefault(uint8_t role) { return stagingRole(role) ? 0 : LOCKOUT_DEFAULT; }
inline void configDefaults(Config& c) {
  memset(&c, 0, sizeof(c));
  c.magic = CFG_MAGIC;
  c.version = CFG_VERSION;
  c.sr = SR_DEFAULT;
  memset(c.pin, NOPIN, sizeof(c.pin));
  for (uint8_t i = 0; i < NIN; i++) c.lockoutMs[i] = lockoutDefault((uint8_t)(i % NROLES));
  c.glitchUs = GLITCH_DEFAULT;
  c.stageUs = STAGE_DEFAULT;
  c.safeMs = SAFE_DEFAULT;
  c.launchMaxMs = LAUNCH_DEFAULT;
  c.stageBulbs = 1;
}
// The buttons (sketch 1.2) are saved behind the rest with a check of their own, so a board that is updated from 1.1 keeps its pins.
// function numbers NFN..NFN + 4 = the buttons
struct Buttons {
  uint8_t pin[NBTN];
  uint8_t inv;    // bit b: button b opens its contact when pressed (NC), so a broken wire counts as pressed
  uint8_t zero;
  uint8_t check;
};
struct Store {
  Config c;
  Buttons b;
};
static_assert(sizeof(Store) == 142, "the saved buttons must sit right behind the configuration");
inline uint8_t buttonsCheck(const Buttons& b) {
  uint8_t s = 0xA7;
  for (uint8_t i = 0; i < NBTN; i++) s = (uint8_t)(((s << 1) | (s >> 7)) ^ b.pin[i]);
  return (uint8_t)(s ^ (uint8_t)(b.inv * 3));
}
inline void buttonsDefaults(Buttons& b) {
  memset(&b, 0, sizeof(b));
  memset(b.pin, NOPIN, sizeof(b.pin));
}
// tree limits
static const uint32_t AMBER_MIN = 100, AMBER_MAX = 5000, PRO_MIN = 100, PRO_MAX = 5000, OTHER_MAX = 10000, OFFSET_MAX = 60000000UL;
static const uint32_t TEST_MIN_MS = 20, TEST_MAX_MS = 10000, TICK_US = 250000;
// a beam that keeps switching (a loose wire, an input that floats, a sensor on its threshold): this many changes in a window, two windows long, is reported
// (N); this many in one window and its interrupt is switched off until it is quiet, so it cannot crowd out the other beams (the loop still reads it)
static const uint32_t NOISE_WINDOW_US = 250000;
static const uint8_t NOISE_EDGES = 20, NOISE_QUIET = 5, NOISE_FLOOD = 200;
#ifndef SFS_SPIN_US
#define SFS_SPIN_US 1500  // a tree step due this close is waited for in a tight loop, so the bulb switches within a few microseconds of its time
#endif

// ---- the hardware, as the core sees it ----
const uint8_t HWM_IN = 0, HWM_IN_PULLUP = 1, HWM_OUT = 2;  // (plain numbers, not an enum: they mix with uint8_t in ?: without a warning)
struct Hw {
  uint8_t (*readPin)(uint8_t pin);                    // a direct pin: 0 = low, 1 = high
  void (*writePin)(uint8_t pin, uint8_t level);       // (also before setMode(HWM_OUT): the level the pin starts with)
  void (*setMode)(uint8_t pin, uint8_t mode);         // HWM_IN, HWM_IN_PULLUP (an ESP32 GPIO 34-39 has no pull-up: plain input), HWM_OUT
  void (*printLine)(const char* text);                // writes text and '\n'; only called when txFree() has room for both
  uint8_t (*txFree)(void);                            // bytes the serial port takes now without blocking (at most 255)
  uint64_t (*nowUs)(void);                            // microseconds since reset, 64-bit
  void (*cfgRead)(uint8_t* dst, uint16_t n);          // the saved configuration (n bytes; never saved: anything, e.g. 0xFF)
  void (*cfgWrite)(const uint8_t* src, uint16_t n);
  void (*capture)(uint8_t pin, uint8_t on);           // timestamp this pin's edges in an interrupt (fast pins only); they come back as Core::onEdge
  void (*srSetup)(uint8_t nRegs);                     // the 74HC595 chain: n registers (0 = none: its pins become plain inputs). Outputs stay disabled (OE high)...
  void (*srWrite)(const uint8_t* img, uint8_t nRegs); // ...until the first srWrite has latched img (img[i] bit b = Q(8i+b)); then OE goes low
};

// CRC-8 (polynomial 0x07, start 0) of a line, sent with it
inline uint8_t crc8(const char* s, uint8_t n) {
  uint8_t c = 0;
  while (n--) {
    c ^= (uint8_t)*s++;
    for (uint8_t i = 0; i < 8; i++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1);
  }
  return c;
}
inline char hexDigit(uint8_t v) { return (char)(v < 10 ? '0' + v : 'A' + v - 10); }
inline uint8_t hexValue(char c) { return c >= '0' && c <= '9' ? (uint8_t)(c - '0') : c >= 'A' && c <= 'F' ? (uint8_t)(c - 'A' + 10) : 0xFF; }

// a line being built
struct LineBuf {
  char b[80];
  uint8_t n;
  LineBuf() : n(0) { b[0] = 0; }
  void ch(char c) { if (n < (uint8_t)(sizeof(b) - 1)) { b[n++] = c; b[n] = 0; } }
  void str(const char* s) { while (*s) ch(*s++); }
  void str(const FlashStr* f) { strP(reinterpret_cast<const char*>(f)); }
  void strP(const char* p) { for (char c = flashByte(p); c; c = flashByte(++p)) ch(c); }
  void num(uint32_t v) { char t[11]; fmtU32(v, t); str(t); }
  void num64(uint64_t v) { char t[21]; fmtU64(v, t); str(t); }
  void pin(uint8_t code) { char t[7]; pinName(code, t); str(t); }
  void lane(uint8_t l) { ch(l ? 'R' : 'L'); }
  void mask(uint8_t m) { if (!m) ch('0'); if (m & 1) ch('L'); if (m & 2) ch('R'); }
  void sp() { ch(' '); }
};

class Core {
 public:
  // ---- the sketch calls these ----
  void begin(const Hw* h);
  void onByte(char c);                                   // a byte from the serial port
  void onEdge(uint8_t pin, uint8_t level, uint64_t us);  // an edge an interrupt timestamped (ignored unless the pin is captured)
  void poll();                                           // every loop
  void captureLost() { capLost = resync = true; }        // the interrupt buffer ran over

  // ---- read-only views (the host test) ----
  const Config& config() const { return S.c; }
  bool isStopped() const { return halted; }
  bool isSafe() const { return safe; }
  char treeState() const { return tstate; }
  bool outOn(uint8_t lane, uint8_t role) const { return ((outOnBits >> (lane * NROLES + role)) & 1UL) != 0; }  // as last driven (assigned or not)
  bool beamBlocked(uint8_t lane, uint8_t role) const { return (ist[lane * NROLES + role] & I_REP) != 0; }

 private:
  enum { I_RAW = 1, I_REP = 2, I_PEND = 4, I_HIDE = 8, I_LOCK = 16, I_CAPT = 32, I_NOISY = 64, I_HOT = 128 };
  enum { EV_G = 0x20, EV_RL = 0x22, EV_TS = 0x24, EV_TA = 0x25, EV_BTN = 0x30, EV_BLOCK = 0x80, TAIL = 6 };  // (TAIL: " *SSCC", the check behind a line)
  enum { T_FREE = 0, T_FN = 1, T_RAW = 2, T_BULBS = 3 };
  enum { STEP_NONE = 0xFF, STEP_GREEN = 4 };
#if defined(STAGE_BOARD_UNO)
  enum { NTESTS = 4, NEV = 16, OUTQ = 256, LINE_IN = 64, MAXF = 11 };  // (2 KB of RAM: the dump waits for room in the queue)
#elif defined(STAGE_BOARD_ESP32)
  enum { NTESTS = 4, NEV = 32, OUTQ = 1024, LINE_IN = 64, MAXF = 11 };
#else
  enum { NTESTS = 4, NEV = 24, OUTQ = 512, LINE_IN = 64, MAXF = 11 };
#endif
  struct Test {
    uint8_t kind;  // T_*
    uint8_t id;    // T_FN: output number 0..19; T_RAW: a pin code
    uint32_t end;  // (low 32 bits of the clock: a test lasts at most 10 s)
  };

  const Hw* hw;
  Store S;
  uint8_t pinFn[NPINS];          // a direct pin -> its function (0xFF: none)
  uint8_t ist[NIN];              // I_* bits per beam: RAW the pin level, REP blocked (filtered), PEND a change waiting for the glitch time
  uint32_t pendT[NIN];           // when the pending change began (low 32 bits)
  uint32_t lastBlk[NIN];         // when the last reported block was (low 32 bits; I_LOCK while its lockout runs)
  uint8_t edgeN[NIN];            // level changes in this window (N)
  uint32_t noiseT;               // when the window began
  uint32_t noiseSaid;            // the beams the app was told keep switching (N)
  // the buttons
  uint8_t btnRaw, btnOn;         // bit b: its contact now / pressed (filtered)
  uint32_t btnT[NBTN];           // when the contact last changed (low 32 bits)
  bool halted;                   // the stop button was pressed: no lane power, no launch, no tree until RESUME
  uint8_t finderLvl[(NPINS + 7) / 8];
  // the last events (X, TS, TA, G, RL), for AGAIN
  uint8_t evCode[NEV];           // a beam 0..19 (+ EV_BLOCK), or EV_* (+ the lane)
  uint32_t evT[NEV];
  uint8_t evHead, evN, againN;   // the next place, how many there are, how many AGAIN still sends
  bool againEnd;                 // its end (A.) is still to be sent
  uint8_t seq;                   // the number of the next line
  // the tree
  char tstate;                   // 'i' idle, 'r' running, 'd' done (every running lane green or red)
  uint8_t tpro, tstay, launchMask, powerMask;
  uint32_t amberUs, proUs;
  uint64_t t0;
  uint8_t step[NLANES];          // STEP_NONE: not in this run; 0 waiting; 1-3 amber (pro: 1 = all three); 4 green
  bool red[NLANES], greenNow[NLANES];
  uint8_t leaveIn[NLANES];       // the beam whose leave is a red light before green (0xFF: none), and whether a block (start) or a clear leaves
  bool leaveOnBlock[NLANES];
  uint64_t due[NLANES], greenAt[NLANES];  // the next step; the green (scheduled, then as lit)
  // the outputs
  uint8_t wantPower, launchOn, win;
  uint8_t pcBulb[NLANES];        // bulbs the PC lit (B)
  uint32_t launchT[NLANES];
  uint32_t outOnBits;            // the logical state of the 20 outputs as last driven
  uint32_t outLvlBits;           // the level last written to each direct output pin
  bool forceOut;
  uint8_t srLast[SR_MAX];
  Test tests[NTESTS];
  // the rest
  bool safe, kaSeen, finder, capLost, resync, outLost, cfgEmpty, wantHello, dirty, qValid;
  uint8_t qPower, qLaunch, qWin, qTest;
  char qTree;
  bool qSafe, qHalt;
  uint64_t lastKa, nextTick, nextFinder;
  char line[LINE_IN];
  uint8_t lineLen;
  bool lineBad;
  char outq[OUTQ];
  uint16_t qHead, qTail;
  uint8_t txMax;                 // the most room the serial port ever had: its buffer when empty
  int8_t dumpAt;                 // -1: no dump running
  uint8_t beamAt;                // 0..19: BEAM lines still to send after HELLO; 0xFF none

  // ---- small helpers ----
  bool inv(uint8_t fn) const { return (S.c.flags[fn] & 1) != 0; }
  bool blockedLevel(uint8_t fn, uint8_t lv) const { return inv(fn) ? lv != 0 : lv == 0; }
  bool inBlocked(uint8_t lane, uint8_t role) const { uint8_t f = (uint8_t)(lane * NROLES + role); return S.c.pin[f] != NOPIN && (ist[f] & I_REP); }
  bool running(uint8_t l) const { return step[l] != STEP_NONE; }
  uint16_t filterUs(uint8_t i) const { return stagingRole((uint8_t)(i % NROLES)) ? S.c.stageUs : S.c.glitchUs; }
  uint8_t freeMode(uint8_t p) const { return finder && pinCanIn(p) ? HWM_IN_PULLUP : HWM_IN; }
  bool srOwns(uint8_t p) const { return S.c.sr && pinIsSr(p); }
  int8_t fnOfPin(uint8_t code) const {
    for (uint8_t f = 0; f < NFN; f++) if (S.c.pin[f] == code) return (int8_t)f;
    for (uint8_t i = 0; i < NBTN; i++) if (S.b.pin[i] == code) return (int8_t)(NFN + i);
    return -1;
  }
  bool btnLevel(uint8_t i) const { return (hw->readPin(S.b.pin[i]) ? 1 : 0) == ((S.b.inv >> i) & 1); }  // (its contact says: pressed)
  bool blockedOut() const { return safe || halted; }
  bool anyTest() const { for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].kind != T_FREE) return true; return false; }
  bool rawTested(uint8_t code) const { for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].kind == T_RAW && tests[i].id == code) return true; return false; }
  bool fnTested(uint8_t o) const { for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].kind == T_FN && tests[i].id == o) return true; return false; }
  bool bulbTest() const { for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].kind == T_BULBS) return true; return false; }

  uint16_t queueUsed() const { return (uint16_t)((qHead + OUTQ - qTail) % OUTQ); }
  uint16_t queueFree() const { return (uint16_t)(OUTQ - 1 - queueUsed()); }
  void emit(const char* s);
  void emit(const FlashStr* f) { LineBuf b; b.str(f); emit(b.b); }
  void emitError(const FlashStr* a, const char* b = 0) { LineBuf l; l.str(SFS_F("E ")); l.str(a); if (b) l.str(b); emit(l.b); }
  void emitError(const char* a, const FlashStr* b) { LineBuf l; l.str(SFS_F("E ")); l.str(a); l.str(b); emit(l.b); }
  void event(uint8_t code, uint64_t t);
  void emitEvent(uint8_t code, uint64_t t);
  void emitNoise(uint8_t i);
  void noiseCheck(uint64_t now);
  void sendLine(const char* s, uint8_t n);
  void emitHello();
  void emitBeam(uint8_t fn);
  void emitQ();
  void flush();

  void loadConfig();
  bool pinOkFor(uint8_t fn, uint8_t code) const;
  void attach(uint8_t fn);
  void detach(uint8_t fn);
  void freePins();
  void inputLevel(uint8_t i, uint8_t lv, uint64_t t);
  void confirm(uint8_t i, uint64_t t);
  void leaveCheck(uint8_t lane, uint64_t t);
  bool stepTree(uint64_t now);
  void treeDoneCheck();
  void treeStop();
  void enterSafe();
  void enterStop(uint64_t t);
  void btnAttach(uint8_t i);
  void btnDetach(uint8_t i);
  void btnPoll(uint64_t now);
  bool refused();
  void endTest(uint8_t i);
  void endTests();
  bool startTest(uint8_t kind, uint8_t id, uint32_t ms, uint64_t now);
  void finderInit();
  void finderScan(uint64_t now);
  bool finderPin(uint8_t p) const { return pinCanIn(p) && !srOwns(p) && !(pinFn[p] >= NIN && pinFn[p] < NFN) && !rawTested(p); }
  bool outWanted(uint8_t o) const;
  void refresh();
  void dumpStep();
  void tick(uint64_t now);
  void command(uint64_t now);
  void cmdTree(char** f, uint8_t nf, uint64_t now);
  void cmdTest(char** f, uint8_t nf, uint64_t now);
  void cmdIn(char** f, uint8_t nf);
  void cmdOut(char** f, uint8_t nf);
  void cmdBtn(char** f, uint8_t nf);
  void cmdOption(char** f, uint8_t nf);
  void cmdForget();
};

// ======================================================================================================================================================
inline void Core::begin(const Hw* h) {
  memset(this, 0, sizeof(*this));  // (a plain class: no virtuals, no constructors)
  hw = h;
  memset(pinFn, 0xFF, sizeof(pinFn));
  for (uint8_t l = 0; l < NLANES; l++) { step[l] = STEP_NONE; leaveIn[l] = 0xFF; }
  tstate = 'i';
  dumpAt = -1;
  beamAt = 0xFF;
  loadConfig();
  // every output inactive before it becomes an output: lane power off, launch relays off, every bulb off. The chain stays disabled (OE high) until
  // its first image is latched by refresh().
  hw->srSetup(S.c.sr);
  for (uint8_t p = 0; p < NPINS; p++)
    if (pinExists(p) && !srOwns(p)) hw->setMode(p, HWM_IN);
  for (uint8_t f = 0; f < NFN; f++) attach(f);
  for (uint8_t i = 0; i < NBTN; i++) btnAttach(i);
  forceOut = true;
  refresh();
  uint64_t now = hw->nowUs();
  nextTick = now + TICK_US;
  emitHello();
  if (cfgEmpty) emit(SFS_F("I config empty"));
  beamAt = 0;
  flush();
}

inline void Core::emitHello() {
  LineBuf b;
  b.str(SFS_F("HELLO SFSTAGE " SFSTAGE_FW_VERSION " "));
  b.num(SFSTAGE_PROTO_VERSION);
  b.str(SFS_F(" " SFS_BOARD_NAME " lanes=2 pins="));
  b.num(NPINS);
  b.str(SFS_F(" q="));
  b.num(Q_MAX);
  b.str(SFS_F(" res="));
  b.num(RES_US);
  b.str(SFS_F(" store=" SFS_STORE " chk=1"));
  emit(b.b);
  qValid = false;  // (the state follows)
}

// is code a pin this function may have (NOPIN always may)
inline bool Core::pinOkFor(uint8_t fn, uint8_t code) const {
  if (code == NOPIN) return true;
  if (code & QBASE) return fn >= NIN && (code & 0x7F) < 8 * S.c.sr;
  if (srOwns(code)) return false;
  return fn < NIN ? pinCanIn(code) : pinCanOut(code);
}

inline void Core::loadConfig() {
  hw->cfgRead((uint8_t*)&S, sizeof(S));
  bool buttons = S.b.check == buttonsCheck(S.b);
  if (!buttons) buttonsDefaults(S.b);
  if (S.c.magic != CFG_MAGIC || S.c.version != CFG_VERSION || S.c.check != configCheck(S.c)) {
    configDefaults(S.c);
    buttonsDefaults(S.b);
    cfgEmpty = true;
    return;
  }
  // a saved configuration is checked again, as if each function came in an IN / OUT command
  if (S.c.sr > SR_MAX) S.c.sr = SR_DEFAULT;
  for (uint8_t f = 0; f < NFN; f++) {
    S.c.flags[f] &= 1;
    bool ok = pinOkFor(f, S.c.pin[f]);
    for (uint8_t g = 0; ok && g < f; g++)
      if (S.c.pin[f] != NOPIN && S.c.pin[g] == S.c.pin[f]) ok = false;
    if (!ok) { S.c.pin[f] = NOPIN; S.c.flags[f] = 0; }
  }
  for (uint8_t i = 0; i < NIN; i++)
    if (S.c.lockoutMs[i] > LOCKOUT_MAX) S.c.lockoutMs[i] = lockoutDefault((uint8_t)(i % NROLES));
  if (S.c.glitchUs > GLITCH_MAX) S.c.glitchUs = GLITCH_DEFAULT;
  if (S.c.stageUs > STAGE_FILTER_MAX) S.c.stageUs = STAGE_DEFAULT;
  if (S.c.safeMs != 0 && (S.c.safeMs < SAFE_MIN || S.c.safeMs > SAFE_MAX)) S.c.safeMs = SAFE_DEFAULT;
  if (S.c.launchMaxMs != 0 && (S.c.launchMaxMs < LAUNCH_MIN || S.c.launchMaxMs > LAUNCH_MAX)) S.c.launchMaxMs = LAUNCH_DEFAULT;
  if (S.c.stageBulbs > 1) S.c.stageBulbs = 1;
  for (uint8_t i = 0; i < NBTN; i++) {
    uint8_t p = S.b.pin[i];
    if (p == NOPIN) continue;
    if (p & QBASE || srOwns(p) || !pinCanIn(p) || fnOfPin(p) != (int8_t)(NFN + i)) S.b.pin[i] = NOPIN;  // (the first with a pin has it)
  }
}

// set a function's pin up (its pin is in S.c.pin)
inline void Core::attach(uint8_t fn) {
  uint8_t code = S.c.pin[fn];
  if (code == NOPIN) return;
  dirty = true;
  forceOut = true;
  if (fn < NIN) {
    // a beam: pulled up (a sensor that pulls the line LOW when the beam is broken), unless inverted (active HIGH: it needs its own pull-down)
    ist[fn] = 0;
    edgeN[fn] = 0;
    pinFn[code] = fn;
    hw->setMode(code, inv(fn) ? HWM_IN : HWM_IN_PULLUP);
    if (pinFast(code)) { hw->capture(code, 1); ist[fn] |= I_CAPT; }  // (capture first, then read: an edge in between only repeats the level read)
    uint8_t lv = hw->readPin(code) ? 1 : 0;
    if (lv) ist[fn] |= I_RAW;
    if (blockedLevel(fn, lv)) ist[fn] |= I_REP;  // (a car already on the beam: blocked from now, reported as BEAM, not as an edge)
    return;
  }
  if (code & QBASE) return;  // (a chain bit: refresh() sets it)
  uint8_t o = (uint8_t)(fn - NIN), off = inv(fn) ? 1 : 0;
  pinFn[code] = fn;
  hw->writePin(code, off);  // inactive first, so a relay never blips
  hw->setMode(code, HWM_OUT);
  if (off) outLvlBits |= (1UL << o);
  else outLvlBits &= ~(1UL << o);
}

inline void Core::detach(uint8_t fn) {
  uint8_t code = S.c.pin[fn];
  if (code == NOPIN) return;
  dirty = true;
  forceOut = true;
  if (fn < NIN) {
    if (ist[fn] & I_CAPT) hw->capture(code, 0);
    ist[fn] = 0;
    edgeN[fn] = 0;
  }
  if (code & QBASE) return;
  if (fn >= NIN) hw->writePin(code, inv(fn) ? 1 : 0);  // (switched off before it lets go)
  pinFn[code] = 0xFF;
  hw->setMode(code, freeMode(code));
}

// ---- the buttons ----
inline void Core::btnAttach(uint8_t i) {
  uint8_t code = S.b.pin[i], bit = (uint8_t)(1u << i);
  btnRaw = (uint8_t)(btnRaw & ~bit);
  btnOn = (uint8_t)(btnOn & ~bit);
  if (code == NOPIN) return;
  pinFn[code] = (uint8_t)(NFN + i);
  hw->setMode(code, HWM_IN_PULLUP);
  btnT[i] = (uint32_t)hw->nowUs();
  // (pressed already: only stop counts, after its filter as always; a call that is held down at the start is no call)
  if (i != BTN_STOP && btnLevel(i)) { btnRaw |= bit; btnOn |= bit; }
}
inline void Core::btnDetach(uint8_t i) {
  uint8_t code = S.b.pin[i];
  if (code == NOPIN) return;
  pinFn[code] = 0xFF;
  hw->setMode(code, freeMode(code));
  // (a stop stays until RESUME, also when its button gets another pin; a button that was down counts as let go)
  if (btnOn & (1u << i)) event((uint8_t)(EV_BTN + i), hw->nowUs());
  btnOn = (uint8_t)(btnOn & ~(1u << i));
}
inline void Core::btnPoll(uint64_t now) {
  for (uint8_t i = 0; i < NBTN; i++) {
    if (S.b.pin[i] == NOPIN) continue;
    uint8_t bit = (uint8_t)(1u << i);
    bool on = btnLevel(i);
    if (on != ((btnRaw & bit) != 0)) {
      btnRaw ^= bit;
      btnT[i] = (uint32_t)now;
    }
    if (((btnRaw ^ btnOn) & bit) && (uint32_t)((uint32_t)now - btnT[i]) >= (on ? PRESS_US : RELEASE_US)) {
      btnOn ^= bit;
      uint64_t t = extendFrom(now, btnT[i]);
      if (on && i == BTN_STOP) enterStop(now);
      event((uint8_t)(EV_BTN + i + (on ? EV_BLOCK : 0)), t);
    }
  }
}

// the pins without a function: plain inputs (no pull-up: a pull-up on the input of a relay module can pull it in); while finder mode listens they get
// their pull-ups, so beams and buttons to GND can be heard
inline void Core::freePins() {
  for (uint8_t p = 0; p < NPINS; p++)
    if (pinExists(p) && pinFn[p] == 0xFF && !srOwns(p) && !rawTested(p)) hw->setMode(p, freeMode(p));
}

// ---- the beams ----
inline void Core::onEdge(uint8_t pin, uint8_t level, uint64_t us) {
  if (pin >= NPINS) return;
  uint8_t f = pinFn[pin];
  if (f >= NIN || !(ist[f] & I_CAPT)) return;
  inputLevel(f, level ? 1 : 0, us);
}

// beam i has level lv from time t. A change counts once the level has stayed filterUs (confirm, with the time of its edge); a change back sooner was
// a glitch (a spike on a long sensor wire, from a relay or a motor) and nothing is reported.
inline void Core::inputLevel(uint8_t i, uint8_t lv, uint64_t t) {
  uint8_t s = ist[i];
  if (((s & I_RAW) ? 1 : 0) == lv) return;
  uint16_t filter = filterUs(i);
  if (edgeN[i] < 255) edgeN[i]++;
  s ^= I_RAW;
  if (s & I_PEND) {
    s = (uint8_t)(s & ~I_PEND);
    ist[i] = s;
    if ((uint32_t)((uint32_t)t - pendT[i]) >= filter) {  // (it lasted: it counts, ended before the loop looked)
      confirm(i, extendFrom(t, pendT[i]));
      s = ist[i];
    }
  }
  bool b = blockedLevel(i, lv);
  if (b != ((s & I_REP) != 0)) {
    if (filter == 0) {
      ist[i] = s;
      confirm(i, t);
      return;
    }
    s |= I_PEND;
    pendT[i] = (uint32_t)t;
  }
  ist[i] = s;
}

// beam i changed (blocked <-> clear) at time t: X, unless the block falls in the beam's lockout (then that block and its clear are not reported)
inline void Core::confirm(uint8_t i, uint64_t t) {
  uint8_t s = (uint8_t)(ist[i] ^ I_REP), lane = (uint8_t)(i / NROLES), role = (uint8_t)(i % NROLES);
  bool blocked = (s & I_REP) != 0;
  if (role == IN_PRESTAGE || role == IN_STAGE) dirty = true;  // (the staging bulbs follow the beams)
  if (blocked) {
    uint32_t lock = (uint32_t)S.c.lockoutMs[i] * 1000UL;
    if ((s & I_LOCK) && (uint32_t)((uint32_t)t - lastBlk[i]) < lock) {
      ist[i] = (uint8_t)(s | I_HIDE);
      return;
    }
    s = (uint8_t)(s & ~I_HIDE);
    if (lock) {
      s |= I_LOCK;
      lastBlk[i] = (uint32_t)t;
    }
    ist[i] = s;
  } else {
    bool hidden = (s & I_HIDE) != 0;
    ist[i] = (uint8_t)(s & ~I_HIDE);
    if (hidden) return;
  }
  event(blocked ? (uint8_t)(i | EV_BLOCK) : i, t);
  if (leaveIn[lane] == i && blocked == leaveOnBlock[lane]) leaveCheck(lane, t);
  if (role == IN_FINISH && blocked && (launchOn & (1 << lane))) {  // (a launch relay lets go at the finish line)
    launchOn = (uint8_t)(launchOn & ~(1 << lane));
    dirty = true;
  }
}

// something that happened at time t: sent, and kept among the last ones in case the app asks for them again
inline void Core::event(uint8_t code, uint64_t t) {
  evCode[evHead] = code;
  evT[evHead] = (uint32_t)t;
  evHead = (uint8_t)((evHead + 1) % NEV);
  if (evN < NEV) evN++;
  if (againN && againN < NEV) againN++;  // (AGAIN is under way: it still sends the ones it had to)
  emitEvent(code, t);
}
inline void Core::emitEvent(uint8_t code, uint64_t t) {
  LineBuf b;
  uint8_t i = (uint8_t)(code & 0x7F);
  if (i < NIN) {
    b.str(SFS_F("X "));
    b.lane((uint8_t)(i / NROLES));
    b.sp();
    b.strP(flashPtr(&IN_NAMES[i % NROLES]));
    b.str((code & EV_BLOCK) ? SFS_F(" b") : SFS_F(" c"));
  } else if (i >= EV_BTN) {
    b.str(SFS_F("C "));
    b.strP(flashPtr(&BTN_NAMES[i - EV_BTN]));
    b.str((code & EV_BLOCK) ? SFS_F(" 1") : SFS_F(" 0"));
  } else if (i == EV_TS || i == EV_TA) {
    b.str(i == EV_TS ? SFS_F("TS") : SFS_F("TA"));
  } else {
    b.str(i < EV_RL ? SFS_F("G ") : SFS_F("RL "));
    b.lane((uint8_t)(i & 1));
  }
  b.sp();
  b.num64(t);
  emit(b.b);
}
inline void Core::emitNoise(uint8_t i) {
  if (queueFree() < 24) return;  // (no room: noiseCheck sends it as soon as there is, never dropped and forgotten)
  if (ist[i] & I_NOISY) noiseSaid |= 1UL << i;
  else noiseSaid &= ~(1UL << i);
  LineBuf b;
  b.str(SFS_F("N "));
  b.lane((uint8_t)(i / NROLES));
  b.sp();
  b.strP(flashPtr(&IN_NAMES[i % NROLES]));
  b.str((ist[i] & I_NOISY) ? SFS_F(" 1") : SFS_F(" 0"));
  emit(b.b);
}
// beams that keep switching: found per window, their interrupt off while they flood
inline void Core::noiseCheck(uint64_t now) {
  uint32_t now32 = (uint32_t)now;
  bool end = (uint32_t)(now32 - noiseT) >= NOISE_WINDOW_US;
  if (end) {
    noiseT = now32;
    // (an event is forgotten after 36 minutes: its 32-bit time would mean another moment after 71)
    if (evN && (uint32_t)(now32 - evT[(uint8_t)((evHead + NEV - evN) % NEV)]) >= 0x80000000UL) {
      if (againN == evN) againN--;
      evN--;
    }
  }
  for (uint8_t i = 0; i < NIN; i++) {
    if (S.c.pin[i] == NOPIN) continue;
    uint8_t n = edgeN[i], was = ist[i];
    if (n >= NOISE_FLOOD) {
      ist[i] |= I_NOISY;
      if (was & I_CAPT) { hw->capture(S.c.pin[i], 0); ist[i] = (uint8_t)(ist[i] & ~I_CAPT); }
    }
    if (end) {
      edgeN[i] = 0;
      if (n >= NOISE_EDGES) ist[i] |= (was & I_HOT) ? (uint8_t)I_NOISY : (uint8_t)I_HOT;
      else {
        ist[i] = (uint8_t)(ist[i] & ~I_HOT);
        if (n <= NOISE_QUIET && (was & I_NOISY)) {
          ist[i] = (uint8_t)(ist[i] & ~I_NOISY);
          if (!(was & I_CAPT) && pinFast(S.c.pin[i])) {
            hw->capture(S.c.pin[i], 1);
            ist[i] |= I_CAPT;
            inputLevel(i, hw->readPin(S.c.pin[i]) ? 1 : 0, now);
          }
        }
      }
    }
    if (((ist[i] & I_NOISY) != 0) != (((noiseSaid >> i) & 1) != 0)) emitNoise(i);
  }
}

// the car of a lane left at time t: before its green, a red light (only the red bulb of that lane burns, and its green never comes). Also when the
// tree is done: a leave in the last moment before the green (the staging filter, and the SFS_SPIN_US the loop waits for the step) is only known when the
// green is already lit; the green, the launch relay and the power at green then go off again.
inline void Core::leaveCheck(uint8_t lane, uint64_t t) {
  if (tstate == 'i' || !running(lane) || red[lane] || t < t0 || t >= greenAt[lane]) return;
  uint8_t bit = (uint8_t)(1 << lane);
  red[lane] = true;
  greenNow[lane] = false;
  launchOn = (uint8_t)(launchOn & ~bit);
  if (powerMask & bit) wantPower = (uint8_t)(wantPower & ~bit);
  dirty = true;
  event((uint8_t)(EV_RL + lane), t);
  treeDoneCheck();
}

// ---- the tree ----
// the steps due by now; true when a bulb changed
inline bool Core::stepTree(uint64_t now) {
  bool changed = false;
  for (uint8_t l = 0; l < NLANES; l++) {
    if (!running(l) || red[l]) continue;
    while (step[l] < STEP_GREEN && now >= due[l]) {
      changed = true;
      if (tpro) step[l] = step[l] == 0 ? 1 : (uint8_t)STEP_GREEN;
      else step[l]++;
      if (step[l] == STEP_GREEN) {
        uint8_t bit = (uint8_t)(1 << l);
        greenNow[l] = true;
        if (launchMask & bit) { launchOn |= bit; launchT[l] = (uint32_t)now; }
        if ((powerMask & bit) && !blockedOut()) wantPower |= bit;
      } else due[l] = (tpro || step[l] >= 3) ? greenAt[l] : due[l] + amberUs;
    }
  }
  if (changed) {
    dirty = true;
    treeDoneCheck();
  }
  return changed;
}

inline void Core::treeDoneCheck() {
  if (tstate != 'r') return;
  for (uint8_t l = 0; l < NLANES; l++)
    if (running(l) && !red[l] && step[l] != STEP_GREEN) return;
  tstate = 'd';
}

// the sequence stops: ambers and greens off, launch relays off; a red stays lit
inline void Core::treeStop() {
  for (uint8_t l = 0; l < NLANES; l++) {
    step[l] = STEP_NONE;
    greenNow[l] = false;
    leaveIn[l] = 0xFF;
  }
  launchOn = 0;
  tstate = 'i';
  dirty = true;
}

// no keep-alive: lane power off, launch relays off, the tree stopped, both reds lit, until the next keep-alive
inline void Core::enterSafe() {
  safe = true;
  wantPower = 0;
  pcBulb[0] = pcBulb[1] = 0;  // (a green the app lit goes out too)
  endTests();
  if (tstate == 'r') event(EV_TA, hw->nowUs());
  treeStop();  // (a green already lit goes out too: only the reds burn)
  dirty = true;
  emit(SFS_F("S 1"));
}

// the stop button: lane power off, launch relays off, the tree stopped, both reds lit, until the app says RESUME (the button let go first). The board does
// this by itself, so it also works when the app hangs.
inline void Core::enterStop(uint64_t t) {
  halted = true;
  wantPower = 0;
  pcBulb[0] = pcBulb[1] = 0;
  endTests();
  if (tstate == 'r') event(EV_TA, t);
  treeStop();
  refresh();  // (at once: before anything is sent)
}
// nothing is switched on in the safe state, or after the stop button
inline bool Core::refused() {
  if (safe) emitError(SFS_F("refused: safe state"));
  else if (halted) emitError(SFS_F("refused: stop button"));
  return blockedOut();
}

// ---- tests ----
inline void Core::endTest(uint8_t i) {
  if (tests[i].kind == T_RAW && !(tests[i].id & QBASE)) {
    uint8_t p = tests[i].id;
    tests[i].kind = T_FREE;
    hw->writePin(p, 0);
    hw->setMode(p, freeMode(p));
    if (finder) {
      finderLvl[p >> 3] &= (uint8_t)~(1u << (p & 7));
      if (hw->readPin(p)) finderLvl[p >> 3] |= (uint8_t)(1u << (p & 7));
    }
  }
  tests[i].kind = T_FREE;
  dirty = true;
}
inline void Core::endTests() {
  for (uint8_t i = 0; i < NTESTS; i++)
    if (tests[i].kind != T_FREE) endTest(i);
}
inline bool Core::startTest(uint8_t kind, uint8_t id, uint32_t ms, uint64_t now) {
  int8_t k = -1;
  for (uint8_t i = 0; i < NTESTS; i++)
    if (tests[i].kind == kind && tests[i].id == id) k = (int8_t)i;
  for (uint8_t i = 0; k < 0 && i < NTESTS; i++)
    if (tests[i].kind == T_FREE) k = (int8_t)i;
  if (k < 0) { emitError(SFS_F("busy: too many tests at once")); return false; }
  if (tests[k].kind == T_FREE && kind == T_RAW && !(id & QBASE)) {  // (a pin with no function: an output for the test only)
    hw->writePin(id, 0);
    hw->setMode(id, HWM_OUT);
    hw->writePin(id, 1);
  }
  tests[k].kind = kind;
  tests[k].id = id;
  tests[k].end = (uint32_t)now + ms * 1000UL;
  dirty = true;
  return true;
}

// ---- finder mode ----
inline void Core::finderInit() {
  for (uint8_t p = 0; p < NPINS; p++) {
    finderLvl[p >> 3] &= (uint8_t)~(1u << (p & 7));
    if (finderPin(p) && hw->readPin(p)) finderLvl[p >> 3] |= (uint8_t)(1u << (p & 7));
  }
}
inline void Core::finderScan(uint64_t now) {
  nextFinder = now + 2000;  // (every 2 ms: a bouncing contact gives a few reports, not hundreds)
  for (uint8_t p = 0; p < NPINS; p++) {
    if (!finderPin(p)) continue;
    uint8_t lv = hw->readPin(p) ? 1 : 0, was = (finderLvl[p >> 3] >> (p & 7)) & 1;
    if (lv == was) continue;
    if (queueFree() < 16) return;  // (the rest next time)
    finderLvl[p >> 3] ^= (uint8_t)(1u << (p & 7));
    LineBuf b;
    b.str(SFS_F("F "));
    b.pin(p);
    b.sp();
    b.num(lv);
    emit(b.b);
  }
}

// ---- outputs ----
// output o (lane * 10 + OutRole) is on
inline bool Core::outWanted(uint8_t o) const {
  uint8_t lane = (uint8_t)(o / NROLES), role = (uint8_t)(o % NROLES), bit = (uint8_t)(1 << lane), st = step[lane];
  bool on = fnTested(o), lit = running(lane) && !red[lane];
  if (role < NBULBS && (((pcBulb[lane] >> role) & 1) || bulbTest())) on = true;
  switch (role) {
    case OUT_PRESTAGE: return on || (S.c.stageBulbs && inBlocked(lane, IN_PRESTAGE));
    case OUT_STAGE: return on || (S.c.stageBulbs && inBlocked(lane, IN_STAGE));
    case OUT_AMBER1:
    case OUT_AMBER2:
    case OUT_AMBER3: {
      uint8_t k = (uint8_t)(role - OUT_AMBER1 + 1);
      if (!lit || st == 0 || st >= STEP_GREEN) return on;
      return on || tpro || (tstay ? st >= k : st == k);  // (pro: all three at once; full: one after another, or adding up when they stay lit)
    }
    case OUT_GREEN: return on || (lit && st == STEP_GREEN);
    case OUT_RED: return on || red[lane] || blockedOut();
    case OUT_WIN: return on || bulbTest() || (win & bit);
    case OUT_POWER: return !blockedOut() && (on || (wantPower & bit));
    case OUT_LAUNCH: return !blockedOut() && (on || (launchOn & bit));
    default: return false;
  }
}

// drive every output: a direct pin is written only when its level changes (so a tree step costs a few microseconds), the chain once per change
inline void Core::refresh() {
  dirty = false;
  uint8_t img[SR_MAX] = {0, 0, 0, 0};
  uint32_t on = 0;
  for (uint8_t o = 0; o < NOUT; o++) {
    uint8_t f = (uint8_t)(NIN + o), code = S.c.pin[f];
    bool w = outWanted(o);
    if (w) on |= (1UL << o);
    if (code == NOPIN) continue;
    uint8_t lvl = (w != inv(f)) ? 1 : 0;
    if (code & QBASE) {
      uint8_t q = (uint8_t)(code & 0x7F);
      if (q < 8 * S.c.sr && lvl) img[q >> 3] |= (uint8_t)(1u << (q & 7));
    } else if (forceOut || ((outLvlBits >> o) & 1UL) != lvl) {
      hw->writePin(code, lvl);
      if (lvl) outLvlBits |= (1UL << o);
      else outLvlBits &= ~(1UL << o);
    }
  }
  for (uint8_t i = 0; i < NTESTS; i++)  // (a chain bit with no function, tested: on)
    if (tests[i].kind == T_RAW && (tests[i].id & QBASE)) {
      uint8_t q = (uint8_t)(tests[i].id & 0x7F);
      if (q < 8 * S.c.sr) img[q >> 3] |= (uint8_t)(1u << (q & 7));
    }
  outOnBits = on;
  if (S.c.sr && (forceOut || memcmp(img, srLast, S.c.sr) != 0)) {
    hw->srWrite(img, S.c.sr);
    memcpy(srLast, img, sizeof(srLast));
  }
  forceOut = false;
}

// ---- the serial line out: a queue, so a full TX buffer never blocks the loop (the times are taken at the event, not at the print) ----
inline void Core::emit(const char* s) {
  uint16_t n = (uint16_t)strlen(s);
  if (n + 1 > queueFree()) { outLost = true; return; }
  for (uint16_t i = 0; i < n; i++) { outq[qHead] = s[i]; qHead = (uint16_t)((qHead + 1) % OUTQ); }
  outq[qHead] = '\n';
  qHead = (uint16_t)((qHead + 1) % OUTQ);
}
// a line goes out with its number and its check behind it (" *SSCC", both in hexadecimal), so the app sees a line that was damaged or lost on the way
inline void Core::sendLine(const char* s, uint8_t n) {
  char b[sizeof(LineBuf::b) + TAIL];
  if (n > sizeof(LineBuf::b) - 1) n = (uint8_t)(sizeof(LineBuf::b) - 1);
  memcpy(b, s, n);
  b[n++] = ' ';
  b[n++] = '*';
  b[n++] = hexDigit((uint8_t)(seq >> 4));
  b[n++] = hexDigit((uint8_t)(seq & 15));
  uint8_t c = crc8(b, n);
  b[n++] = hexDigit((uint8_t)(c >> 4));
  b[n++] = hexDigit((uint8_t)(c & 15));
  b[n] = 0;
  seq++;
  hw->printLine(b);
}
inline void Core::flush() {
  while (qTail != qHead) {
    char b[sizeof(LineBuf::b)];
    uint8_t n = 0;
    uint16_t i = qTail;
    while (outq[i] != '\n') { if (n < sizeof(b) - 1) b[n++] = outq[i]; i = (uint16_t)((i + 1) % OUTQ); }
    b[n] = 0;
    // (room for the whole line; or, for a line longer than the serial port's buffer (63 bytes on an AVR), an empty buffer: the port then waits a few
    // hundred microseconds for the rest, rarely - a HELLO, a long message)
    uint8_t room = hw->txFree();
    if (room > txMax) txMax = room;
    if (room < n + TAIL + 1 && room < txMax) return;
    sendLine(b, n);
    qTail = (uint16_t)((i + 1) % OUTQ);
  }
}
inline void Core::emitQ() {
  uint8_t pw = (uint8_t)(((outOnBits >> OUT_POWER) & 1) | (((outOnBits >> (NROLES + OUT_POWER)) & 1) << 1));
  uint8_t ln = (uint8_t)(((outOnBits >> OUT_LAUNCH) & 1) | (((outOnBits >> (NROLES + OUT_LAUNCH)) & 1) << 1));
  uint8_t tst = anyTest() ? 1 : 0;
  if (qValid && pw == qPower && ln == qLaunch && win == qWin && tstate == qTree && safe == qSafe && tst == qTest && halted == qHalt) return;
  if (queueFree() < 28) return;  // (no room: the state is sent as soon as there is, never dropped and forgotten)
  LineBuf b;
  b.str(SFS_F("Q "));
  b.mask(pw);
  b.sp();
  b.mask(ln);
  b.sp();
  b.mask(win);
  b.sp();
  b.ch(tstate);
  b.sp();
  b.num(safe ? 1 : 0);
  b.sp();
  b.num(tst);
  emit(b.b);
  if (halted != qHalt || (!qValid && (halted || S.b.pin[BTN_STOP] != NOPIN))) emit(halted ? SFS_F("H 1") : SFS_F("H 0"));
  qHalt = halted;
  qValid = true;
  qPower = pw;
  qLaunch = ln;
  qWin = win;
  qTree = tstate;
  qSafe = safe;
  qTest = tst;
}
inline void Core::emitBeam(uint8_t fn) {
  LineBuf b;
  b.str(SFS_F("BEAM "));
  b.lane((uint8_t)(fn / NROLES));
  b.sp();
  b.strP(flashPtr(&IN_NAMES[fn % NROLES]));
  b.str((ist[fn] & I_REP) ? SFS_F(" b") : SFS_F(" c"));
  emit(b.b);
}

inline void Core::dumpStep() {
  while (dumpAt >= 0 && queueFree() >= 40) {
    LineBuf b;
    if (dumpAt < (int8_t)NFN) {
      uint8_t f = (uint8_t)dumpAt, lane = (uint8_t)((f % NIN) / NROLES), role = (uint8_t)(f % NROLES);
      b.str(f < NIN ? SFS_F("IN ") : SFS_F("OUT "));
      b.lane(lane);
      b.sp();
      b.strP(flashPtr(f < NIN ? &IN_NAMES[role] : &OUT_NAMES[role]));
      b.sp();
      b.pin(S.c.pin[f]);
      b.sp();
      b.num(S.c.flags[f] & 1);
      if (f < NIN) { b.sp(); b.num(S.c.lockoutMs[f]); }
    } else {
      switch (dumpAt - NFN) {
        case 0: b.str(SFS_F("O glitch ")); b.num(S.c.glitchUs); break;
        case 1: b.str(SFS_F("O safe ")); b.num(S.c.safeMs); break;
        case 2: b.str(SFS_F("O launchmax ")); b.num(S.c.launchMaxMs); break;
        case 3: b.str(SFS_F("O stagebulbs ")); b.num(S.c.stageBulbs); break;
        case 4: b.str(SFS_F("O sr ")); b.num(S.c.sr); break;
        case 5: b.str(SFS_F("O stagefilter ")); b.num(S.c.stageUs); break;
        case 6: case 7: case 8: case 9: case 10: {
          uint8_t i = (uint8_t)(dumpAt - NFN - 6);
          b.str(SFS_F("BTN "));
          b.strP(flashPtr(&BTN_NAMES[i]));
          b.sp();
          b.pin(S.b.pin[i]);
          b.sp();
          b.num((S.b.inv >> i) & 1);
          break;
        }
        default: b.str(SFS_F("D.")); break;
      }
    }
    emit(b.b);
    dumpAt = (dumpAt - NFN >= 6 + NBTN) ? (int8_t)-1 : (int8_t)(dumpAt + 1);
  }
}

// the clock tick: printed straight away when nothing waits before it, so its time is as close to its sending as it can be
inline void Core::tick(uint64_t now) {
  if (now < nextTick || qTail != qHead || hw->txFree() < 24 + TAIL) return;
  LineBuf b;
  b.str(SFS_F("T "));
  b.num64(now);
  sendLine(b.b, b.n);
  nextTick += TICK_US;
  if (nextTick <= now) nextTick = now + TICK_US;  // (late by more than a tick: no burst of catch-up ticks)
}

inline void Core::poll() {
  uint64_t now = hw->nowUs();
  uint32_t now32 = (uint32_t)now;
  // edges were lost: a captured beam whose level the core has wrong would stay wrong until its next edges, so the pins are read again
  if (resync) {
    resync = false;
    for (uint8_t i = 0; i < NIN; i++)
      if (ist[i] & I_CAPT) inputLevel(i, hw->readPin(S.c.pin[i]) ? 1 : 0, now);
  }
  btnPoll(now);
  noiseCheck(now);
  // the beams (captured ones come in through onEdge)
  for (uint8_t i = 0; i < NIN; i++) {
    uint8_t p = S.c.pin[i];
    if (p == NOPIN) continue;
    if (!(ist[i] & I_CAPT)) inputLevel(i, hw->readPin(p) ? 1 : 0, now);
    uint8_t s = ist[i];
    // a change still there filterUs after it began counts now (a captured pin is read again: its edge back may still be in the capture buffer)
    if ((s & I_PEND) && (uint32_t)(now32 - pendT[i]) >= filterUs(i) && (!(s & I_CAPT) || (hw->readPin(p) ? 1 : 0) == ((s & I_RAW) ? 1 : 0))) {
      ist[i] = (uint8_t)(s & ~I_PEND);
      confirm(i, extendFrom(now, pendT[i]));
    }
    if ((ist[i] & I_LOCK) && (uint32_t)(now32 - lastBlk[i]) >= (uint32_t)S.c.lockoutMs[i] * 1000UL) ist[i] = (uint8_t)(ist[i] & ~I_LOCK);
  }
  // the keep-alive
  if (kaSeen && !safe && S.c.safeMs && now - lastKa >= (uint64_t)S.c.safeMs * 1000ULL) enterSafe();
  // a launch relay lets go after launchmax at the latest
  for (uint8_t l = 0; l < NLANES; l++)
    if ((launchOn & (1 << l)) && S.c.launchMaxMs && (uint32_t)(now32 - launchT[l]) >= (uint32_t)S.c.launchMaxMs * 1000UL) {
      launchOn = (uint8_t)(launchOn & ~(1 << l));
      dirty = true;
    }
  for (uint8_t i = 0; i < NTESTS; i++)
    if (tests[i].kind != T_FREE && (int32_t)(now32 - tests[i].end) >= 0) endTest(i);
  if (finder && now >= nextFinder) finderScan(now);
  // the tree: a step due within SFS_SPIN_US is waited for here, then its bulbs are written and the green's time is read right after
  if (tstate == 'r') {
    uint64_t d = 0;
    bool any = false;
    for (uint8_t l = 0; l < NLANES; l++)
      if (running(l) && !red[l] && step[l] < STEP_GREEN && (!any || due[l] < d)) { d = due[l]; any = true; }
    if (any && d > now && d - now <= SFS_SPIN_US)
      while (now < d) now = hw->nowUs();
    if (stepTree(now)) {
      refresh();
      uint64_t t = hw->nowUs();
      for (uint8_t l = 0; l < NLANES; l++) {
        if (!greenNow[l]) continue;
        greenNow[l] = false;
        greenAt[l] = t;
        event((uint8_t)(EV_G + l), t);
      }
    }
  }
  if (dirty) refresh();
  // what the PC hears
  if (wantHello && queueFree() >= sizeof(LineBuf::b)) {
    wantHello = false;
    emitHello();
    beamAt = 0;
  }
  while (beamAt < NIN && queueFree() >= 40) {
    if (S.c.pin[beamAt] != NOPIN) {
      emitBeam(beamAt);
      if (ist[beamAt] & I_NOISY) emitNoise(beamAt);
    }
    beamAt++;
  }
  if (beamAt >= NIN) beamAt = 0xFF;
  emitQ();
  if (capLost && queueFree() > 40) { capLost = false; emit(SFS_F("E capture buffer full: edges lost")); }
  if (outLost && queueFree() > 40) { outLost = false; emit(SFS_F("E serial queue full: lines lost")); }
  for (; againN && queueFree() >= 40; againN--) {  // (oldest first)
    uint8_t k = (uint8_t)((evHead + NEV - againN) % NEV);
    emitEvent(evCode[k], extendFrom(now, evT[k]));
  }
  if (againEnd && !againN && queueFree() >= 40) { againEnd = false; emit(SFS_F("A.")); }
  dumpStep();
  flush();
  tick(now);
}

// ---- the serial line in ----
inline void Core::onByte(char c) {
  if (c == '\r') return;
  if (c != '\n' && (c < 0x20 || c > 0x7E)) return;  // (a NUL or other control byte, from a board that did not reset when the port opened, never spoils a command)
  if (c == '\n') {
    if (lineBad) emit(SFS_F("E line too long"));
    else if (lineLen) {
      line[lineLen] = 0;
      // a check behind a command (" *CC", the CRC-8 of what is before it): when it is there it must be right
      bool good = true;
      if (lineLen > 4 && line[lineLen - 4] == ' ' && line[lineLen - 3] == '*') {
        uint8_t n = (uint8_t)(lineLen - 4), c = crc8(line, n), h = hexValue(line[lineLen - 2]), l = hexValue(line[lineLen - 1]);
        good = h < 16 && l < 16 && c == (uint8_t)((h << 4) | l);
        line[n] = 0;
      }
      if (good) command(hw->nowUs());
      else emit(SFS_F("E damaged command, not done"));
    }
    lineLen = 0;
    lineBad = false;
    return;
  }
  if (lineBad) return;
  if (lineLen >= LINE_IN - 1) { lineBad = true; return; }  // (an over-long line is thrown away whole, never run cut short)
  line[lineLen++] = c;
}

inline void Core::command(uint64_t now) {
  char* f[MAXF];
  uint8_t nf = 0;
  char* s = line;
  while (*s) {
    while (*s == ' ') s++;
    if (!*s) break;
    if (nf == MAXF) { emitError(SFS_F("too many fields")); return; }
    f[nf++] = s;
    while (*s && *s != ' ') s++;
    if (*s) *s++ = 0;
  }
  if (!nf) return;
  const char* c = f[0];
  uint8_t v = 0, m = 0;
  if (eqF(c, SFS_F("?"))) {
    wantHello = true;
  } else if (eqF(c, SFS_F("!"))) {
    kaSeen = true;
    lastKa = now;
    if (safe) { safe = false; emit(SFS_F("S 0")); dirty = true; }
    emit(SFS_F("K"));
  } else if (eqF(c, SFS_F("AGAIN"))) {
    againN = evN;
    againEnd = true;
    qValid = false;  // (and the state once more)
  } else if (eqF(c, SFS_F("TREE"))) {
    cmdTree(f, nf, now);
  } else if (eqF(c, SFS_F("P")) || eqF(c, SFS_F("LAUNCH"))) {
    // P <L|R|LR> <0|1>: lane power; LAUNCH <L|R|LR> <0|1>: launch relay
    bool launch = c[0] != 'P' && c[0] != 'p';
    if (nf != 3 || !parseMask(f[1], m) || !m || !parse01(f[2], v)) { emitError(launch ? SFS_F("bad command: LAUNCH <L|R|LR> <0|1>") : SFS_F("bad command: P <L|R|LR> <0|1>")); return; }
    if (v && refused()) return;
    if (launch) {
      launchOn = v ? (uint8_t)(launchOn | m) : (uint8_t)(launchOn & ~m);
      for (uint8_t l = 0; l < NLANES; l++)
        if (v && (m & (1 << l))) launchT[l] = (uint32_t)now;
    } else wantPower = v ? (uint8_t)(wantPower | m) : (uint8_t)(wantPower & ~m);
    dirty = true;
  } else if (eqF(c, SFS_F("RESUME"))) {
    // (a stop button that is still pressed keeps the strip off)
    if (halted && ((btnRaw | btnOn) & (1u << BTN_STOP))) { emitError(SFS_F("refused: stop button still pressed")); return; }
    halted = false;
    dirty = true;
  } else if (eqF(c, SFS_F("BTN"))) {
    cmdBtn(f, nf);
  } else if (eqF(c, SFS_F("W"))) {
    if (nf != 2 || !parseMask(f[1], m)) { emitError(SFS_F("bad command: W <0|L|R|LR>")); return; }
    win = m;
    dirty = true;
  } else if (eqF(c, SFS_F("B"))) {
    // B <L|R|LR> <bulb> <0|1>: the PC lights or puts out a bulb (on top of what the board shows itself)
    int8_t r = nf == 4 ? findName(f[2], OUT_NAMES, NBULBS) : -1;
    if (nf != 4 || !parseMask(f[1], m) || !m || r < 0 || !parse01(f[3], v)) { emitError(SFS_F("bad command: B <L|R|LR> <bulb> <0|1>")); return; }
    for (uint8_t l = 0; l < NLANES; l++)
      if (m & (1 << l)) pcBulb[l] = v ? (uint8_t)(pcBulb[l] | (1u << r)) : (uint8_t)(pcBulb[l] & ~(1u << r));
    dirty = true;
  } else if (eqF(c, SFS_F("TEST"))) {
    cmdTest(f, nf, now);
  } else if (eqF(c, SFS_F("F"))) {
    if (nf != 2 || !parse01(f[1], v)) { emitError(SFS_F("bad command: F <0|1>")); return; }
    finder = v != 0;
    freePins();  // (the free pins get their pull-ups while the finder listens, and lose them after)
    if (finder) { finderInit(); nextFinder = now; }
  } else if (eqF(c, SFS_F("IN"))) {
    cmdIn(f, nf);
  } else if (eqF(c, SFS_F("OUT"))) {
    cmdOut(f, nf);
  } else if (eqF(c, SFS_F("O"))) {
    cmdOption(f, nf);
  } else if (eqF(c, SFS_F("DUMP"))) {
    dumpAt = 0;
  } else if (eqF(c, SFS_F("SAVE"))) {
    if (tstate == 'r') { emitError(SFS_F("refused: tree running")); return; }  // (an EEPROM write stops the loop for up to half a second)
    S.c.magic = CFG_MAGIC;
    S.c.version = CFG_VERSION;
    S.c.check = configCheck(S.c);
    S.b.zero = 0;
    S.b.check = buttonsCheck(S.b);
    hw->cfgWrite((const uint8_t*)&S, sizeof(S));
    cfgEmpty = false;
    emit(SFS_F("I saved"));
  } else if (eqF(c, SFS_F("FORGET"))) {
    cmdForget();
  } else {
    emitError(SFS_F("unknown command "), c);
  }
}

// TREE <full|pro> <amberMs> <proDelayMs> <offsetL_us|-> <offsetR_us|-> <ambersStayLit 0|1> [<leave s|p|t> [<launch 0|L|R|LR> [<powerAtGreen 0|L|R|LR>]]]
// TREE ABORT | TREE CLEAR
inline void Core::cmdTree(char** f, uint8_t nf, uint64_t now) {
  if (nf == 2 && eqF(f[1], SFS_F("ABORT"))) {
    bool was = tstate == 'r';
    treeStop();
    if (was) event(EV_TA, now);
    return;
  }
  if (nf == 2 && eqF(f[1], SFS_F("CLEAR"))) {
    bool was = tstate == 'r';
    treeStop();
    if (was) event(EV_TA, now);
    red[0] = red[1] = false;
    pcBulb[0] = pcBulb[1] = 0;
    win = 0;
    return;
  }
  if (nf < 7 || nf > 10) { emitError(SFS_F("bad command: TREE <full|pro> <amber> <pro> <offL> <offR> <stay> [...]")); return; }
  uint8_t pro, stay, lm = 0, pm = 0, leave = IN_STAGE;
  bool leaveBlock = false;
  uint32_t a, p, off[NLANES];
  bool run[NLANES];
  if (eqF(f[1], SFS_F("full"))) pro = 0;
  else if (eqF(f[1], SFS_F("pro"))) pro = 1;
  else { emitError(SFS_F("bad tree mode "), f[1]); return; }
  if (!parseU32(f[2], a) || a > OTHER_MAX || (!pro && (a < AMBER_MIN || a > AMBER_MAX))) { emitError(SFS_F("bad amberMs "), f[2]); return; }
  if (!parseU32(f[3], p) || p > OTHER_MAX || (pro && (p < PRO_MIN || p > PRO_MAX))) { emitError(SFS_F("bad proDelayMs "), f[3]); return; }
  for (uint8_t l = 0; l < NLANES; l++) {
    const char* o = f[4 + l];
    run[l] = !(o[0] == '-' && !o[1]);
    off[l] = 0;
    if (run[l] && (!parseU32(o, off[l]) || off[l] > OFFSET_MAX)) { emitError(SFS_F("bad offset "), o); return; }
  }
  if (!run[0] && !run[1]) { emitError(SFS_F("bad command: no lane in the run")); return; }
  if (!parse01(f[6], stay)) { emitError(SFS_F("bad ambersStayLit "), f[6]); return; }
  if (nf > 7) {
    char k = (char)(f[7][1] ? 0 : lowerCh(f[7][0]));
    if (k == 's') leave = IN_STAGE;
    else if (k == 'p') leave = IN_PRESTAGE;
    else if (k == 't') { leave = IN_START; leaveBlock = true; }
    else { emitError(SFS_F("bad leave "), f[7]); return; }
  }
  if (nf > 8 && !parseMask(f[8], lm)) { emitError(SFS_F("bad launch "), f[8]); return; }
  if (nf > 9 && !parseMask(f[9], pm)) { emitError(SFS_F("bad powerAtGreen "), f[9]); return; }
  if (refused()) return;
  if (tstate == 'r') { emitError(SFS_F("refused: tree running, send TREE ABORT first")); return; }
  endTests();
  tpro = pro;
  tstay = stay;
  amberUs = a * 1000UL;
  proUs = p * 1000UL;
  launchMask = lm;
  powerMask = pm;
  t0 = now;
  launchOn = 0;
  wantPower = (uint8_t)(wantPower & ~pm);  // (a lane powered at its green has no power until then)
  win = 0;
  pcBulb[0] = pcBulb[1] = 0;
  for (uint8_t l = 0; l < NLANES; l++) {
    red[l] = false;
    greenNow[l] = false;
    if (!run[l]) { step[l] = STEP_NONE; leaveIn[l] = 0xFF; continue; }
    step[l] = 0;
    due[l] = t0 + off[l];
    greenAt[l] = due[l] + (pro ? proUs : 3UL * amberUs);
    // the beam whose leave is a red light; a lane without it falls back to its stage beam, then its prestage beam
    uint8_t in = (uint8_t)(l * NROLES + leave);
    bool blk = leaveBlock;
    if (S.c.pin[in] == NOPIN) { in = (uint8_t)(l * NROLES + IN_STAGE); blk = false; }
    if (S.c.pin[in] == NOPIN) in = (uint8_t)(l * NROLES + IN_PRESTAGE);
    leaveIn[l] = S.c.pin[in] == NOPIN ? (uint8_t)0xFF : in;
    leaveOnBlock[l] = blk;
  }
  tstate = 'r';
  dirty = true;
  event(EV_TS, t0);
}

// TEST BULBS <ms> | TEST PIN <pin> <ms> | TEST <L|R> <output> <ms> | TEST OFF
inline void Core::cmdTest(char** f, uint8_t nf, uint64_t now) {
  uint32_t ms;
  if (nf == 2 && eqF(f[1], SFS_F("OFF"))) { endTests(); return; }
  if (nf < 3 || nf > 4) { emitError(SFS_F("bad command: TEST BULBS <ms> | PIN <pin> <ms> | <L|R> <output> <ms> | OFF")); return; }
  if (!parseU32(f[nf - 1], ms)) { emitError(SFS_F("bad ms "), f[nf - 1]); return; }
  if (ms < TEST_MIN_MS) ms = TEST_MIN_MS;
  if (ms > TEST_MAX_MS) ms = TEST_MAX_MS;
  if (tstate == 'r') { emitError(SFS_F("refused: tree running")); return; }
  if (nf == 3) {
    if (!eqF(f[1], SFS_F("BULBS"))) { emitError(SFS_F("bad command: TEST BULBS <ms>")); return; }
    startTest(T_BULBS, 0, ms, now);
    return;
  }
  int8_t fn = -1;
  if (eqF(f[1], SFS_F("PIN"))) {
    uint8_t code;
    if (!parsePin(f[2], code) || code == NOPIN) { emitError(SFS_F("bad pin "), f[2]); return; }
    if (code & QBASE) {
      if ((code & 0x7F) >= 8 * S.c.sr) { emitError(f[2], SFS_F(" is not on the 74HC595 chain (O sr)")); return; }
    } else if (srOwns(code)) { emitError(f[2], SFS_F(" drives the 74HC595 chain")); return; }
    else if (!pinCanOut(code)) { emitError(f[2], SFS_F(" cannot be an output")); return; }
    fn = fnOfPin(code);
    if (fn >= (int8_t)NFN) { emitError(f[2], SFS_F(" is a button: not tested")); return; }
    if (fn >= 0 && fn < (int8_t)NIN) { emitError(f[2], SFS_F(" is a beam: not tested")); return; }
    if (fn < 0) { startTest(T_RAW, code, ms, now); return; }
  } else {
    uint8_t lane;
    int8_t r = findName(f[2], OUT_NAMES, NROLES);
    if (!parseLane(f[1], lane) || r < 0) { emitError(SFS_F("bad command: TEST <L|R> <output> <ms>")); return; }
    fn = (int8_t)(NIN + lane * NROLES + r);
  }
  uint8_t o = (uint8_t)(fn - NIN), role = (uint8_t)(o % NROLES);
  if ((role == OUT_POWER || role == OUT_LAUNCH) && refused()) return;
  startTest(T_FN, o, ms, now);
}

// IN <L|R> <role> <pin|-> [<inv 0|1> [<lockoutMs>]]
inline void Core::cmdIn(char** f, uint8_t nf) {
  uint8_t lane, code, iv = 0;
  uint32_t lock = 0;
  if (nf < 4 || nf > 6) { emitError(SFS_F("bad command: IN <L|R> <role> <pin|-> [<inv> [<lockoutMs>]]")); return; }
  int8_t r = findName(f[2], IN_NAMES, NROLES);
  if (!parseLane(f[1], lane)) { emitError(SFS_F("bad lane "), f[1]); return; }
  if (r < 0) { emitError(SFS_F("bad role "), f[2]); return; }
  if (!parsePin(f[3], code)) { emitError(SFS_F("bad pin "), f[3]); return; }
  if (nf > 4 && !parse01(f[4], iv)) { emitError(SFS_F("bad inv "), f[4]); return; }
  if (nf > 5 && (!parseU32(f[5], lock) || lock > LOCKOUT_MAX)) { emitError(SFS_F("bad lockoutMs "), f[5]); return; }
  uint8_t fn = (uint8_t)(lane * NROLES + r);
  if (code != NOPIN) {
    if (code & QBASE) { emitError(f[3], SFS_F(" is an output of the 74HC595 chain")); return; }
    if (srOwns(code)) { emitError(f[3], SFS_F(" drives the 74HC595 chain (O sr 0 frees it)")); return; }
    if (!pinCanIn(code)) { emitError(f[3], SFS_F(" cannot be an input")); return; }
    int8_t other = fnOfPin(code);
    if (other >= 0 && other != (int8_t)fn) { emitError(f[3], SFS_F(" is in use")); return; }
  }
  if (tstate == 'r') { emitError(SFS_F("refused: tree running")); return; }
  if (nf > 5) S.c.lockoutMs[fn] = (uint16_t)lock;
  if (S.c.pin[fn] == code && (S.c.flags[fn] & 1) == iv) return;  // (unchanged: the beam keeps its state)
  for (uint8_t i = 0; i < NTESTS; i++)
    if (tests[i].kind == T_RAW && tests[i].id == code) endTest(i);
  detach(fn);
  S.c.pin[fn] = code;
  S.c.flags[fn] = iv;
  attach(fn);
  if (code != NOPIN) emitBeam(fn);
}

// OUT <L|R> <role> <pin|-> [<inv 0|1>]
inline void Core::cmdOut(char** f, uint8_t nf) {
  uint8_t lane, code, iv = 0;
  if (nf < 4 || nf > 5) { emitError(SFS_F("bad command: OUT <L|R> <role> <pin|-> [<inv>]")); return; }
  int8_t r = findName(f[2], OUT_NAMES, NROLES);
  if (!parseLane(f[1], lane)) { emitError(SFS_F("bad lane "), f[1]); return; }
  if (r < 0) { emitError(SFS_F("bad role "), f[2]); return; }
  if (!parsePin(f[3], code)) { emitError(SFS_F("bad pin "), f[3]); return; }
  if (nf > 4 && !parse01(f[4], iv)) { emitError(SFS_F("bad inv "), f[4]); return; }
  uint8_t fn = (uint8_t)(NIN + lane * NROLES + r);
  if (code != NOPIN) {
    if (code & QBASE) {
      if ((code & 0x7F) >= 8 * S.c.sr) { emitError(f[3], SFS_F(" is not on the 74HC595 chain (O sr)")); return; }
    } else {
      if (srOwns(code)) { emitError(f[3], SFS_F(" drives the 74HC595 chain (O sr 0 frees it)")); return; }
      if (!pinCanOut(code)) { emitError(f[3], SFS_F(" cannot be an output")); return; }
    }
    int8_t other = fnOfPin(code);
    if (other >= 0 && other != (int8_t)fn) { emitError(f[3], SFS_F(" is in use")); return; }
  }
  if (tstate == 'r') { emitError(SFS_F("refused: tree running")); return; }
  if (S.c.pin[fn] == code && (S.c.flags[fn] & 1) == iv) return;  // (unchanged: the output is not touched)
  for (uint8_t i = 0; i < NTESTS; i++)
    if ((tests[i].kind == T_RAW && tests[i].id == code) || (tests[i].kind == T_FN && tests[i].id == fn - NIN)) endTest(i);
  detach(fn);
  S.c.pin[fn] = code;
  S.c.flags[fn] = iv;
  attach(fn);
}

// BTN <stop|callL|callR|next|swap> <pin|-> [<inv 0|1>]
inline void Core::cmdBtn(char** f, uint8_t nf) {
  uint8_t code, iv = 0;
  int8_t i = nf == 3 || nf == 4 ? findName(f[1], BTN_NAMES, NBTN) : -1;
  if (i < 0) { emitError(SFS_F("bad command: BTN <button> <pin|-> [<inv>]")); return; }
  if (!parsePin(f[2], code)) { emitError(SFS_F("bad pin "), f[2]); return; }
  if (nf > 3 && !parse01(f[3], iv)) { emitError(SFS_F("bad inv "), f[3]); return; }
  if (code != NOPIN) {
    if (code & QBASE || srOwns(code) || !pinCanIn(code)) { emitError(f[2], SFS_F(" cannot be an input")); return; }
    int8_t other = fnOfPin(code);
    if (other >= 0 && other != (int8_t)(NFN + i)) { emitError(f[2], SFS_F(" is in use")); return; }
  }
  if (tstate == 'r') { emitError(SFS_F("refused: tree running")); return; }
  if (S.b.pin[i] == code && ((S.b.inv >> i) & 1) == iv) return;  // (unchanged)
  for (uint8_t k = 0; k < NTESTS; k++)
    if (tests[k].kind == T_RAW && tests[k].id == code) endTest(k);
  btnDetach((uint8_t)i);
  S.b.pin[i] = code;
  S.b.inv = (uint8_t)((S.b.inv & ~(1u << i)) | (iv << i));
  btnAttach((uint8_t)i);
}

// O <key> <value>
inline void Core::cmdOption(char** f, uint8_t nf) {
  uint32_t v;
  if (nf != 3) { emitError(SFS_F("bad command: O <key> <value>")); return; }
  bool ok = parseU32(f[2], v);
  const char* k = f[1];
  if (eqF(k, SFS_F("glitch"))) {
    if (!ok || v > GLITCH_MAX) { emitError(SFS_F("bad value "), f[2]); return; }
    S.c.glitchUs = (uint16_t)v;
  } else if (eqF(k, SFS_F("stagefilter"))) {
    if (!ok || v > STAGE_FILTER_MAX) { emitError(SFS_F("bad value "), f[2]); return; }
    S.c.stageUs = (uint16_t)v;
  } else if (eqF(k, SFS_F("safe"))) {
    if (!ok || (v != 0 && (v < SAFE_MIN || v > SAFE_MAX))) { emitError(SFS_F("bad value "), f[2]); return; }
    S.c.safeMs = (uint16_t)v;
  } else if (eqF(k, SFS_F("launchmax"))) {
    if (!ok || (v != 0 && (v < LAUNCH_MIN || v > LAUNCH_MAX))) { emitError(SFS_F("bad value "), f[2]); return; }
    S.c.launchMaxMs = (uint16_t)v;
  } else if (eqF(k, SFS_F("stagebulbs"))) {
    if (!ok || v > 1) { emitError(SFS_F("bad value "), f[2]); return; }
    S.c.stageBulbs = (uint8_t)v;
    dirty = true;
  } else if (eqF(k, SFS_F("sr"))) {
    if (!ok || v > SR_MAX) { emitError(SFS_F("bad value "), f[2]); return; }
    if (v == S.c.sr) return;
    if (tstate == 'r') { emitError(SFS_F("refused: tree running")); return; }
    for (uint8_t fn = 0; fn < NFN + NBTN; fn++) {
      uint8_t code = fn < NFN ? S.c.pin[fn] : S.b.pin[fn - NFN];
      if (code == NOPIN) continue;
      if (((code & QBASE) && (code & 0x7F) >= 8 * v) || (v && !(code & QBASE) && pinIsSr(code))) {
        char t[7];
        pinName(code, t);
        emitError(t, SFS_F(" is in use: free it first"));
        return;
      }
    }
    for (uint8_t i = 0; i < NTESTS; i++)
      if (tests[i].kind == T_RAW && ((tests[i].id & QBASE) || pinIsSr(tests[i].id))) endTest(i);
    S.c.sr = (uint8_t)v;
    hw->srSetup(S.c.sr);
    memset(srLast, 0, sizeof(srLast));
    if (!S.c.sr) freePins();  // (the four chain pins are free inputs again)
    forceOut = true;
    dirty = true;
  } else {
    emitError(SFS_F("unknown option "), k);
  }
}

// FORGET: every function back to no pin, every option to its default (not saved until SAVE). After the stop button the power still waits for RESUME
inline void Core::cmdForget() {
  if (tstate == 'r') { emitError(SFS_F("refused: tree running")); return; }
  endTests();
  for (uint8_t fn = 0; fn < NFN; fn++) detach(fn);
  for (uint8_t i = 0; i < NBTN; i++) btnDetach(i);
  buttonsDefaults(S.b);
  btnRaw = btnOn = 0;
  uint8_t oldSr = S.c.sr;
  configDefaults(S.c);
  if (S.c.sr != oldSr) {
    hw->srSetup(S.c.sr);
    memset(srLast, 0, sizeof(srLast));
  }
  freePins();
  forceOut = true;
  dirty = true;
  emit(SFS_F("I forgotten (not saved)"));
}

}  // namespace sfs

#endif
