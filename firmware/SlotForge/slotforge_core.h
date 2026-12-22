// SlotForge Mega, Nano and Uno - the logic of the sketch (docs/slotforge-mega/PROTOCOL.md, protocol 1), the same on the three boards.
//
// Pure C++: no Arduino.h, no AVR registers, no heap, no String. It talks to the board only through sfm::Hw (a struct of function pointers), so the same
// code runs on a Mega (board_mega.h fills Hw), on an Uno or Nano (board_uno.h) and on a desktop (tools/megahost/test.cpp fills it with a simulated clock,
// pins and EEPROM). (1.1.0) The board is chosen before this file is included: SFM_BOARD_UNO for an Uno or Nano (the ATmega328P), else a Mega.
//
// What is in here: the pin table (the board's digital numbers: on a Mega D0-D53 = 0-53, A0-A15 = 54-69; on an Uno or Nano D0-D13 = 0-13, A0-A5 = 14-19), the roles, the layout saved in the EEPROM, the command
// parser, the state machine (Timing's wishes M/V/L, the central call, the lane call latch, the yellow button, the safe state, the outputs and the light
// state with its overlays, Q on every change), the passes of the sensors with a blackout per pin, the debounce of the buttons, finder mode, the output test,
// the 250 ms tick and the "ms.uuu" timestamps of a 64-bit microsecond clock.
//
// Names: Arduino.h and the AVR headers define many short macros (B0, B1, bit(), min(), INPUT, HIGH, PB0, ...), so everything here has a prefix or a long name.
#ifndef SFMEGA_CORE_H
#define SFMEGA_CORE_H

#include <stdint.h>
#include <string.h>
#if defined(__AVR__)
#include <avr/pgmspace.h>
#endif

#define SFMEGA_FW_VERSION "1.2.0"
#define SFMEGA_PROTO_VERSION 1

namespace sfm {

// (1.1.0) Text the sketch sends is kept in flash on the boards (an Uno or Nano has 2 KB of RAM, and a literal string would be copied into it); on a desktop
// it is an ordinary string. SFM_F("...") marks such a text; LineBuf::str, emit, emitAt and emitError take it.
struct FlashStr;
#if defined(__AVR__)
#define SFM_F(s) (reinterpret_cast<const sfm::FlashStr*>(PSTR(s)))
inline char flashByte(const char* p) { return (char)pgm_read_byte(p); }
#else
#define SFM_F(s) (reinterpret_cast<const sfm::FlashStr*>(s))
inline char flashByte(const char* p) { return *p; }
#endif

// ---- the pins ----
#if defined(SFM_BOARD_UNO)
// an Uno or Nano: D0..D13 are 0..13, A0..A5 are 14..19 (the Nano's A6 and A7 read analog only: not used). Eight lanes at most (the guide's layout B).
static const uint8_t SFM_NPINS = 20;
static const uint8_t SFM_PIN_A0 = 14;
static const uint8_t SFM_MAX_LANE = 8;
static const uint8_t SFM_MAX_D = 13, SFM_MAX_A = 5;
#ifndef SFM_BOARD_NAME
#define SFM_BOARD_NAME "uno"
#endif
#else
static const uint8_t SFM_NPINS = 70;  // D0..D53 are 0..53, A0..A15 are 54..69
static const uint8_t SFM_PIN_A0 = 54;
static const uint8_t SFM_MAX_LANE = 16;
static const uint8_t SFM_MAX_D = 53, SFM_MAX_A = 15;
#define SFM_BOARD_NAME "mega"
#endif

inline bool pinIsSerial(uint8_t p) { return p < 2; }  // D0/D1: the USB serial port
// D13: the bootloader drives it and blinks its LED for about a second after every reset (and every port open), so a relay or a lamp there would pulse: no output on it
inline bool pinNoOutput(uint8_t p) { return p == 13; }
// (1.0.1) a sensor pass counts only once the pin has stayed active this long (its time is still the first edge): a spike on a long sensor wire, from a relay
// or a motor, is not a lap or a jump start. A guide blade through a beam is active for milliseconds.
static const uint32_t SFM_GLITCH_US = 100;
// (1.2.0) a finish-line beam that stays broken this long is a car standing on it: B <lane> 1, and B <lane> 0 when it is clear again (Timing's pit stops)
static const uint32_t SFM_HELD_US = 250000UL;
// the fast pins: a pin-change or external interrupt timestamps their edges (Mega - PCINT0: D10-D13, D50-D53; PCINT1: D14, D15; PCINT2: A8-A15; INT: D2, D3,
// D18-D21. Uno or Nano: every pin, D2-D13 and A0-A5, has a pin-change interrupt)
inline bool pinIsFast(uint8_t p) {
#if defined(SFM_BOARD_UNO)
  return p >= 2 && p < SFM_NPINS;
#else
  return p == 2 || p == 3 || (p >= 10 && p <= 15) || (p >= 18 && p <= 21) || (p >= 50 && p <= 53) || (p >= 62 && p <= 69);
#endif
}
// the pins the guide puts its relay modules on: while Find a wire listens, a free pin gets its pull-up so buttons and beams to GND can be heard, never these
// (a pull-up on a relay module's input could pull the relay in). Mega: D24, D25. Uno or Nano: A4, A5 (layout A) and D6, D7 (layout B).
inline bool pinIsGuideRelay(uint8_t p) {
#if defined(SFM_BOARD_UNO)
  return p == 18 || p == 19 || p == 6 || p == 7;
#else
  return p == 24 || p == 25;
#endif
}

// ---- numbers and timestamps ----
inline uint8_t fmtU32(uint32_t v, char* out) {
  char t[10];
  uint8_t n = 0;
  do { t[n++] = (char)('0' + v % 10); v /= 10; } while (v);
  for (uint8_t i = 0; i < n; i++) out[i] = t[n - 1 - i];
  out[n] = 0;
  return n;
}
inline uint8_t fmtU64(uint64_t v, char* out) {
  if (v <= 0xFFFFFFFFULL) return fmtU32((uint32_t)v, out);
  char t[20];
  uint8_t n = 0;
  do { t[n++] = (char)('0' + (uint8_t)(v % 10)); v /= 10; } while (v);
  for (uint8_t i = 0; i < n; i++) out[i] = t[n - 1 - i];
  out[n] = 0;
  return n;
}
// microseconds -> "ms.uuu" (12345678 -> "12345.678"); out needs 25 bytes
inline uint8_t fmtTime(uint64_t us, char* out) {
  uint64_t ms;
  uint16_t frac;
  if (us <= 0xFFFFFFFFULL) {  // (the first 71 minutes: 32-bit arithmetic, much cheaper on the AVR)
    uint32_t u = (uint32_t)us;
    ms = u / 1000;
    frac = (uint16_t)(u - (uint32_t)ms * 1000);
  } else {
    ms = us / 1000;
    frac = (uint16_t)(us - ms * 1000);
  }
  uint8_t n = fmtU64(ms, out);
  out[n++] = '.';
  out[n++] = (char)('0' + frac / 100);
  out[n++] = (char)('0' + (frac / 10) % 10);
  out[n++] = (char)('0' + frac % 10);
  out[n] = 0;
  return n;
}
// a pin's name: "D2", "A8"; out needs 4 bytes
inline uint8_t pinName(uint8_t p, char* out) {
  if (p >= SFM_PIN_A0) { out[0] = 'A'; return (uint8_t)(1 + fmtU32((uint32_t)(p - SFM_PIN_A0), out + 1)); }
  out[0] = 'D';
  return (uint8_t)(1 + fmtU32(p, out + 1));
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
// "D2" / "A8" (or d2 / a8) -> 0..69
inline bool parsePin(const char* s, uint8_t& p) {
  if (!s) return false;
  char c = s[0];
  if (c >= 'a' && c <= 'z') c = (char)(c - 32);
  uint32_t n;
  if ((c != 'D' && c != 'A') || !parseU32(s + 1, n)) return false;
  if (c == 'D') { if (n > SFM_MAX_D) return false; p = (uint8_t)n; }
  else { if (n > SFM_MAX_A) return false; p = (uint8_t)(SFM_PIN_A0 + n); }
  return true;
}

// micros() runs over after 71.6 minutes: this keeps a 64-bit clock. extend() must be called at least once per 71 minutes (the loop does, thousands of times a second).
struct ClockExt {
  uint32_t last;
  uint32_t high;
  void reset() { last = 0; high = 0; }
  uint64_t extend(uint32_t now) {
    if (now < last) high++;
    last = now;
    return ((uint64_t)high << 32) | now;
  }
};
// the 64-bit time of an earlier 32-bit micros() reading (an edge an interrupt timestamped), given the 64-bit time now (less than 71 minutes later)
inline uint64_t extendFrom(uint64_t now64, uint32_t earlier32) { return now64 - (uint32_t)((uint32_t)now64 - earlier32); }

// ---- the roles (the codes are the protocol's) ----
enum Role {
  ROLE_NONE = 0,
  ROLE_FINISH = 1,
  ROLE_SECTOR1 = 2,
  ROLE_SECTOR2 = 3,
  ROLE_CENTRAL = 4,
  ROLE_YELLOW_BTN = 5,
  ROLE_LANE_CALL = 6,
  ROLE_RELAY_A = 10,
  ROLE_RELAY_B = 11,
  ROLE_GREENS = 20,
  ROLE_YELLOWS = 21,
  ROLE_RED = 22,
  ROLE_RED_FLAGS = 23,
  ROLE_YELLOW_FLAGS = 24
};
inline bool roleIsSensor(uint8_t r) { return r >= ROLE_FINISH && r <= ROLE_SECTOR2; }
inline bool roleIsButton(uint8_t r) { return r >= ROLE_CENTRAL && r <= ROLE_LANE_CALL; }
inline bool roleIsInput(uint8_t r) { return r >= ROLE_FINISH && r <= ROLE_LANE_CALL; }
inline bool roleIsOutput(uint8_t r) { return r == ROLE_RELAY_A || r == ROLE_RELAY_B || (r >= ROLE_GREENS && r <= ROLE_YELLOW_FLAGS); }
inline bool roleIsValid(uint8_t r) { return r == ROLE_NONE || roleIsInput(r) || roleIsOutput(r); }
inline bool roleHasLane(uint8_t r) { return roleIsSensor(r) || r == ROLE_LANE_CALL; }
// the arg a role keeps (lane 1-16, red 1-5, else 0); false = not valid for the role
inline bool roleArg(uint8_t r, uint32_t argIn, uint8_t& argOut) {
  if (roleHasLane(r)) { if (argIn < 1 || argIn > SFM_MAX_LANE) return false; argOut = (uint8_t)argIn; return true; }
  if (r == ROLE_RED) { if (argIn < 1 || argIn > 5) return false; argOut = (uint8_t)argIn; return true; }
  argOut = 0;  // (no arg: whatever was sent is ignored)
  return true;
}

// ---- the layout saved in the EEPROM (address 0) ----
static const uint16_t SFM_EE_MAGIC = 0x4D53;  // "SM"
static const uint8_t SFM_EE_VERSION = 1;
struct Layout {
  uint16_t magic;
  uint8_t version;
  uint8_t pad;  // (keeps the 16-bit fields even: the same bytes on the AVR and on a desktop)
  uint8_t role[SFM_NPINS];
  uint8_t arg[SFM_NPINS];
  uint8_t flags[SFM_NPINS];  // bit 0: inverted (an input active HIGH, an output active LOW)
  uint16_t blackoutMs;       // a sensor pin ignores a new pass for this long after a pass
  uint16_t safeMs;           // no keep-alive for this long = safe state (0 = never)
  uint16_t debounceMs;       // buttons
  uint8_t flash;             // bit 0: the yellow lights flash at 2 Hz; bit 1 (1.2.0): the red flag lights do, for a red flag, a call and the safe state
  uint8_t check;             // a checksum of every byte before it (must stay the last field)
};
static_assert(sizeof(Layout) == 12 + 3 * SFM_NPINS, "the EEPROM image must have the same size everywhere (222 bytes on a Mega, 72 on an Uno or Nano)");
inline uint8_t layoutCheck(const Layout& l) {
  const uint8_t* b = (const uint8_t*)&l;
  uint8_t s = 0x5A;
  for (uint16_t i = 0; i + 1 < sizeof(Layout); i++) s = (uint8_t)(((s << 1) | (s >> 7)) ^ b[i]);
  return s;
}
inline void layoutDefaults(Layout& l) {
  memset(&l, 0, sizeof(l));
  l.magic = SFM_EE_MAGIC;
  l.version = SFM_EE_VERSION;
  l.blackoutMs = 300;
  l.safeMs = 3000;
  l.debounceMs = 20;
  l.flash = 0;
}
// option limits (out of range = refused with E)
static const uint16_t SFM_BLACKOUT_MAX = 60000, SFM_SAFE_MIN = 1000, SFM_SAFE_MAX = 60000, SFM_DEBOUNCE_MAX = 1000;
static const uint16_t SFM_TEST_MIN_MS = 20, SFM_TEST_MAX_MS = 3000;
static const uint32_t SFM_TICK_US = 250000, SFM_FLASH_US = 250000;
static const uint8_t SFM_FLASH_YELLOW = 1, SFM_FLASH_RED = 2;

// ---- the hardware, as the core sees it ----
const uint8_t MODE_IN = 0, MODE_IN_PULLUP = 1, MODE_OUT = 2; // (plain numbers, not an enum: they mix with uint8_t in ?: without a warning)
struct Hw {
  uint8_t (*readPin)(uint8_t pin);                               // 0 = low, 1 = high
  void (*writePin)(uint8_t pin, uint8_t level);                  // (also before setMode(MODE_OUT): the level the pin starts with)
  void (*setMode)(uint8_t pin, uint8_t mode);                    // MODE_IN, MODE_IN_PULLUP, MODE_OUT
  void (*printLine)(const char* text);                           // writes text and '\n'; only called when txFree() has room for both
  uint8_t (*txFree)(void);                                       // bytes the serial port takes now without blocking
  uint64_t (*nowUs)(void);                                       // microseconds since reset, 64-bit
  void (*eeRead)(uint16_t addr, uint8_t* dst, uint16_t n);
  void (*eeWrite)(uint16_t addr, const uint8_t* src, uint16_t n);
  void (*capture)(uint8_t pin, uint8_t on);                      // timestamp this pin's edges in an interrupt (fast pins only); they come back as Core::onEdge
};

// a line being built
struct LineBuf {
  char b[48];
  uint8_t n;
  LineBuf() : n(0) { b[0] = 0; }
  void ch(char c) { if (n < (uint8_t)(sizeof(b) - 1)) { b[n++] = c; b[n] = 0; } }
  void str(const char* s) { while (*s) ch(*s++); }
  void str(const FlashStr* f) { const char* p = reinterpret_cast<const char*>(f); for (char c = flashByte(p); c; c = flashByte(++p)) ch(c); }
  void num(uint32_t v) { char t[11]; fmtU32(v, t); str(t); }
  void time(uint64_t us) { char t[25]; fmtTime(us, t); str(t); }
  void pin(uint8_t p) { char t[5]; pinName(p, t); str(t); }
  void sp() { ch(' '); }
};

class Core {
 public:
  // ---- the sketch calls these ----
  void begin(const Hw* h);
  void onByte(char c);                                // a byte from the serial port
  void onEdge(uint8_t pin, uint8_t level, uint64_t us);  // an edge an interrupt timestamped (ignored unless the pin is captured)
  void poll();                                        // every loop
  void captureLost() { capLost = true; }              // the interrupt buffer ran over

  // ---- read-only views (the host test) ----
  const Layout& layout() const { return L; }
  bool powerOn() const { return effPower != 0; }
  bool fullOn() const { return effFull != 0; }
  char lights() const { return effLights; }
  char cause() const { return effCause; }
  bool isSafe() const { return safe; }

 private:
  enum { ST_LVL = 1, ST_CLEAR = 2, ST_PASSED = 4, ST_CAND = 8, ST_STABLE = 16, ST_FLVL = 32, ST_CAPT = 64, ST_PEND = 128 };
#if defined(SFM_BOARD_UNO)
  enum { NTESTS = 4, OUTQ = 256, LINEMAX = 48 };  // (an Uno or Nano: 2 KB of RAM. 256 bytes are eight lanes crossing at once; the settings list waits for room)
#else
  enum { NTESTS = 4, OUTQ = 384, LINEMAX = 48 };
#endif
  struct Test {
    uint8_t pin;   // 0xFF = free
    uint8_t bare;  // a pin without a role, made an output for the test only
    uint64_t end;
  };

  const Hw* hw;
  Layout L;
  uint8_t st[SFM_NPINS];   // ST_* bits per pin
  uint64_t tl[SFM_NPINS];  // a sensor's last pass, a button's last change of its raw level
  uint64_t tp[SFM_NPINS];  // a sensor's pass waiting for SFM_GLITCH_US (ST_PEND): when it began
  uint32_t tb[SFM_NPINS];  // (1.2.0) when a sensor's beam last broke (the low 32 bits of the clock: only the time since is needed, and that is far below 71 minutes)
  uint8_t heldBits[(SFM_NPINS + 7) / 8];  // (1.2.0) a finish-line beam reported as held (B 1), until it is clear again (B 0)
  uint8_t act[SFM_NPINS];  // the pins with a role
  uint8_t nAct;
  uint32_t blackoutUs, debounceUs;
  // Timing's wishes
  uint8_t wantPower, wantFull;
  char wantLights;
  // the Mega's own state
  bool centralHeld, centralLatch, yellowHeld, safe, kaSeen, finder, capLost, outLost, eeEmpty, wantHello, dirty, flashOn, effRedFlag;
  uint16_t laneLatch;  // bit n-1: lane n's call is latched
  uint64_t lastKa, nextTick, nextFinder, nextFlash;
  // the outputs as they are, and as last reported
  uint8_t effPower, effFull;
  char effLights, effCause;
  bool qValid;
  uint8_t qPower, qFull;
  char qLights, qCause;
  Test tests[NTESTS];
  char line[LINEMAX];
  uint8_t lineLen;
  bool lineBad;
  char outq[OUTQ];
  uint16_t qHead, qTail;
  int16_t dumpAt;  // -1: no dump running

  // ---- small helpers ----
  bool inverted(uint8_t p) const { return (L.flags[p] & 1) != 0; }
  bool activeLevel(uint8_t p, uint8_t lv) const { return inverted(p) ? lv != 0 : lv == 0; }
  bool stableActive(uint8_t p) const { return activeLevel(p, (st[p] & ST_STABLE) ? 1 : 0); }
  bool stopped() const { return centralHeld || centralLatch || laneLatch != 0 || safe; }
  void setFlash(uint8_t bit, bool on) { L.flash = (uint8_t)(on ? (L.flash | bit) : (L.flash & (uint8_t)~bit)); }
  void optionsChanged() { blackoutUs = (uint32_t)L.blackoutMs * 1000UL; debounceUs = (uint32_t)L.debounceMs * 1000UL; dirty = true; }
  int8_t testSlot(uint8_t p) const { for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].pin == p) return (int8_t)i; return -1; }
  bool anyTest() const { for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].pin != 0xFF) return true; return false; }

  uint16_t queueUsed() const { return (uint16_t)((qHead + OUTQ - qTail) % OUTQ); }
  uint16_t queueFree() const { return (uint16_t)(OUTQ - 1 - queueUsed()); }
  void emit(const char* s);
  void emit(const FlashStr* f) { LineBuf b; b.str(f); emit(b.b); }
  void emitAt(const FlashStr* prefix, uint64_t t) { LineBuf b; b.str(prefix); b.sp(); b.time(t); emit(b.b); }
  void emitError(const FlashStr* a, const char* b = 0) { LineBuf l; l.str(SFM_F("E ")); l.str(a); if (b) l.str(b); emit(l.b); }
  void emitError(const char* a, const FlashStr* b) { LineBuf l; l.str(SFM_F("E ")); l.str(a); l.str(b); emit(l.b); }
  void emitQ();
  void flush();

  void loadLayout();
  void configure(uint8_t p, uint64_t now);
  void rebuildActive();
  void sensorLevel(uint8_t p, uint8_t lv, uint64_t t);
  void sensorPass(uint8_t p, uint64_t t);
  bool isHeld(uint8_t p) const { return (heldBits[p >> 3] >> (p & 7)) & 1; }
  void setHeld(uint8_t p, bool on) { if (on) heldBits[p >> 3] |= (uint8_t)(1u << (p & 7)); else heldBits[p >> 3] &= (uint8_t)~(1u << (p & 7)); }
  void emitHeld(uint8_t p, uint8_t on, uint64_t t);
  void buttonPoll(uint8_t p, uint64_t now);
  void updateHeld(uint64_t t);
  void stopTrack();
  void endTest(uint8_t slot);
  void finderInit();
  void finderScan(uint64_t now);
  bool finderPin(uint8_t p) const { return !pinIsSerial(p) && !roleIsOutput(L.role[p]) && testSlot(p) < 0; }
  // the mode of a pin with no role: a plain input (no pull-up: a pull-up on the input of a relay module can pull it in, and Relay A is the track power).
  // Only while Find a wire listens does a free pin get its pull-up, so buttons and beams to GND can be heard, never the guide's relay pins (pinIsGuideRelay).
  uint8_t freeMode(uint8_t p) const { return finder && !pinIsGuideRelay(p) ? MODE_IN_PULLUP : MODE_IN; }
  void freePins();
  void compute(uint64_t now);
  bool outputOn(uint8_t p, uint8_t r) const;
  void refresh();
  void dumpStep();
  void tick(uint64_t now);
  void command(uint64_t now);
  void cmdPin(char** a, uint8_t na, uint64_t now);
  void cmdTest(char** a, uint8_t na, uint64_t now);
  void cmdOption(char** a, uint8_t na);
};

// ======================================================================================================================================================
inline void Core::begin(const Hw* h) {
  memset(this, 0, sizeof(*this));  // (a plain class: no virtuals, no constructors)
  hw = h;
  for (uint8_t i = 0; i < NTESTS; i++) tests[i].pin = 0xFF;
  dumpAt = -1;
  wantLights = '0';
  effLights = '0';
  effRedFlag = false;
  effCause = '-';
  loadLayout();
  optionsChanged();
  uint64_t now = hw->nowUs();
  // Relay A off, Relay B off (reduced), lights off: every output is written inactive before it becomes an output
  for (uint8_t p = 2; p < SFM_NPINS; p++) configure(p, now);
  rebuildActive();
  compute(now);
  refresh();
  nextTick = now + SFM_TICK_US;
  LineBuf b;
  b.str(SFM_F("HELLO SFMEGA " SFMEGA_FW_VERSION " "));
  b.num(SFMEGA_PROTO_VERSION);
  b.str(SFM_F(" " SFM_BOARD_NAME));  // (1.1.0) the board: mega, uno or nano
  emit(b.b);
  if (eeEmpty) emit(SFM_F("E EEPROM empty"));
  flush();
}

inline void Core::loadLayout() {
  hw->eeRead(0, (uint8_t*)&L, sizeof(L));
  if (L.magic != SFM_EE_MAGIC || L.version != SFM_EE_VERSION || L.check != layoutCheck(L)) {
    layoutDefaults(L);
    eeEmpty = true;
    return;
  }
  // a saved layout is checked again, as if each pin came in a P command
  for (uint8_t p = 0; p < SFM_NPINS; p++) {
    uint8_t a;
    L.flags[p] &= 1;
    if (pinIsSerial(p) || !roleIsValid(L.role[p]) || !roleArg(L.role[p], L.arg[p], a) || (pinNoOutput(p) && roleIsOutput(L.role[p]))) { L.role[p] = 0; L.arg[p] = 0; L.flags[p] = 0; }
    else L.arg[p] = a;
  }
  if (L.blackoutMs > SFM_BLACKOUT_MAX) L.blackoutMs = 300;
  if (L.safeMs != 0 && (L.safeMs < SFM_SAFE_MIN || L.safeMs > SFM_SAFE_MAX)) L.safeMs = 3000;
  if (L.debounceMs > SFM_DEBOUNCE_MAX) L.debounceMs = 20;
  if (L.flash > (SFM_FLASH_YELLOW | SFM_FLASH_RED)) L.flash = 0;
}

// set a pin up for its role (never D0/D1)
inline void Core::configure(uint8_t p, uint64_t now) {
  if (pinIsSerial(p)) return;
  if (st[p] & ST_CAPT) hw->capture(p, 0);
  st[p] = 0;
  uint8_t r = L.role[p];
  if (roleIsOutput(r)) {
    hw->writePin(p, inverted(p) ? 1 : 0);  // inactive first, so Relay A never blips
    hw->setMode(p, MODE_OUT);
    dirty = true;
    return;
  }
  // an input: pulled up, unless it is an inverted (active HIGH) input, which needs its own pull-down; a pin with no role: freeMode
  hw->setMode(p, r == ROLE_NONE ? freeMode(p) : inverted(p) ? MODE_IN : MODE_IN_PULLUP);
  if (roleIsSensor(r)) {
    if (pinIsFast(p)) { hw->capture(p, 1); st[p] |= ST_CAPT; }  // (capture first, then read: an edge in between only repeats the level read)
    uint8_t lv = hw->readPin(p) ? 1 : 0;
    if (lv) st[p] |= ST_LVL;
    if (!activeLevel(p, lv)) st[p] |= ST_CLEAR;  // (a beam broken at start-up counts only after it was clear)
    tb[p] = (uint32_t)now;  // (a car already on the beam: held from now)
    setHeld(p, false);
  } else if (roleIsButton(r)) {
    // the debounced level starts at "released": a button already pushed in is reported once the debounce time has passed
    if (!inverted(p)) st[p] |= ST_CAND | ST_STABLE;
    tl[p] = now;
  }
  if (finder && hw->readPin(p)) st[p] |= ST_FLVL;
}

inline void Core::rebuildActive() {
  nAct = 0;
  for (uint8_t p = 2; p < SFM_NPINS; p++) if (L.role[p] != ROLE_NONE) act[nAct++] = p;
}

// ---- inputs ----
inline void Core::onEdge(uint8_t pin, uint8_t level, uint64_t us) {
  if (pin >= SFM_NPINS || !(st[pin] & ST_CAPT)) return;
  sensorLevel(pin, level ? 1 : 0, us);
}

// a sensor pin has this level at time t: a pass begins when it becomes active, the beam was clear since the last pass and the blackout is over; it counts
// once the pin has stayed active SFM_GLITCH_US (here when it ends later than that, else in poll())
inline void Core::sensorLevel(uint8_t p, uint8_t lv, uint64_t t) {
  uint8_t s = st[p];
  if (((s & ST_LVL) ? 1 : 0) == lv) return;
  s ^= ST_LVL;
  if (!activeLevel(p, lv)) {
    if (isHeld(p)) { setHeld(p, false); emitHeld(p, 0, t); }  // (1.2.0) the car that stood on the beam has gone
    if (s & ST_PEND) {
      s = (uint8_t)(s & ~ST_PEND);
      if (t - tp[p] >= SFM_GLITCH_US) { st[p] = s; sensorPass(p, tp[p]); s = st[p]; }  // (long enough: a pass, ended before the loop looked)
    }
    st[p] = (uint8_t)(s | ST_CLEAR);
    return;
  }
  tb[p] = (uint32_t)t;  // (1.2.0) the beam broke: held once it stays broken SFM_HELD_US, a pass or not (a car put back during the blackout too)
  if ((s & ST_CLEAR) && (!(s & ST_PASSED) || t - tl[p] >= blackoutUs)) {
    s = (uint8_t)((s & ~ST_CLEAR) | ST_PEND);
    tp[p] = t;
  }
  st[p] = s;
}

// (1.2.0) a finish-line beam held (1) or clear again (0): B <lane> <1|0> <ms>
inline void Core::emitHeld(uint8_t p, uint8_t on, uint64_t t) {
  if (L.role[p] != ROLE_FINISH) return;
  LineBuf b;
  b.str(SFM_F("B "));
  b.num(L.arg[p]);
  b.str(on ? SFM_F(" 1 ") : SFM_F(" 0 "));
  b.time(t);
  emit(b.b);
}

// the pass of a sensor that began at time t: X
inline void Core::sensorPass(uint8_t p, uint64_t t) {
  st[p] = (uint8_t)((st[p] & ~ST_CLEAR) | ST_PASSED);
  tl[p] = t;
  uint8_t r = L.role[p];
  LineBuf b;
  b.str(SFM_F("X "));
  b.num(L.arg[p]);
  b.sp();
  b.num((uint32_t)(r - ROLE_FINISH));  // finish 0, end of sector 1 -> 1, end of sector 2 -> 2
  b.sp();
  b.time(t);
  emit(b.b);
}

inline void Core::buttonPoll(uint8_t p, uint64_t now) {
  uint8_t lv = hw->readPin(p) ? 1 : 0, s = st[p];
  if (((s & ST_CAND) ? 1 : 0) != lv) { s ^= ST_CAND; tl[p] = now; }
  if (((s & ST_CAND) ? 1 : 0) != ((s & ST_STABLE) ? 1 : 0) && now - tl[p] >= debounceUs) {
    s ^= ST_STABLE;
    st[p] = s;
    // (the event carries the time the level first changed, not the end of the debounce)
    if (L.role[p] == ROLE_LANE_CALL) {
      if (activeLevel(p, lv)) {
        uint8_t lane = L.arg[p];
        laneLatch |= (uint16_t)(1u << (lane - 1));
        stopTrack();
        LineBuf b;
        b.str(SFM_F("C "));
        b.num(lane);
        b.sp();
        b.time(tl[p]);
        emit(b.b);
      }
    } else updateHeld(tl[p]);
    return;
  }
  st[p] = s;
}

// the central call and the yellow button: held while any of their pins is (debounced) pushed in
inline void Core::updateHeld(uint64_t t) {
  bool c = false, y = false;
  for (uint8_t i = 0; i < nAct; i++) {
    uint8_t p = act[i], r = L.role[p];
    if (r == ROLE_CENTRAL && stableActive(p)) c = true;
    if (r == ROLE_YELLOW_BTN && stableActive(p)) y = true;
  }
  if (c != centralHeld) {
    centralHeld = c;
    if (c) { centralLatch = true; stopTrack(); emitAt(SFM_F("C 0"), t); }
    else emitAt(SFM_F("c 0"), t);  // (the track stays off: centralLatch holds it until R)
    dirty = true;
  }
  if (y != yellowHeld) {
    yellowHeld = y;
    emitAt(y ? SFM_F("Y 1") : SFM_F("Y 0"), t);
    dirty = true;
  }
}

// a call or the safe state: Timing's power and light wishes are dropped, so the track stays off and red until Timing sends R, M 1 and a light state again
inline void Core::stopTrack() {
  wantPower = 0;
  wantLights = 'S';
  for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].pin != 0xFF) endTest(i);
  dirty = true;
}

inline void Core::endTest(uint8_t i) {
  uint8_t p = tests[i].pin;
  tests[i].pin = 0xFF;
  if (tests[i].bare) {
    hw->writePin(p, inverted(p) ? 1 : 0);
    hw->setMode(p, L.role[p] == ROLE_NONE ? freeMode(p) : MODE_IN_PULLUP);
    if (finder) { st[p] &= (uint8_t)~ST_FLVL; if (hw->readPin(p)) st[p] |= ST_FLVL; }
  }
  dirty = true;
}

// ---- finder mode ----
inline void Core::freePins() {
  for (uint8_t p = 2; p < SFM_NPINS; p++)
    if (L.role[p] == ROLE_NONE && testSlot(p) < 0) hw->setMode(p, freeMode(p));
}
inline void Core::finderInit() {
  for (uint8_t p = 2; p < SFM_NPINS; p++) {
    st[p] &= (uint8_t)~ST_FLVL;
    if (finderPin(p) && hw->readPin(p)) st[p] |= ST_FLVL;
  }
}
inline void Core::finderScan(uint64_t now) {
  uint32_t every = debounceUs < 2000 ? 2000 : debounceUs;  // (scanned every `debounce` ms: a bouncing contact gives one report, not twenty)
  nextFinder = now + every;
  for (uint8_t p = 2; p < SFM_NPINS; p++) {
    if (!finderPin(p)) continue;
    uint8_t lv = hw->readPin(p) ? 1 : 0;
    if (lv == ((st[p] & ST_FLVL) ? 1 : 0)) continue;
    if (queueFree() < 12) return;  // (the rest next time)
    st[p] ^= ST_FLVL;
    LineBuf b;
    b.str(SFM_F("F "));
    b.pin(p);
    b.sp();
    b.num(lv);
    emit(b.b);
  }
}

// ---- outputs ----
inline void Core::compute(uint64_t now) {
  bool stop = stopped();
  uint8_t pw = (!stop && wantPower) ? 1 : 0;
  uint8_t fu = (wantFull && !yellowHeld) ? 1 : 0;
  // (1.2.0) the red flag's red (L R), a call and the safe state look as S, but their red flag lights may flash; S itself (paused, finished) is steady
  bool rf = stop || wantLights == 'R';
  char lt = rf ? 'S' : (yellowHeld && wantLights == 'G') ? 'Y' : wantLights;
  bool blink = (lt == 'Y' && (L.flash & SFM_FLASH_YELLOW)) || (rf && (L.flash & SFM_FLASH_RED));
  char cs = centralHeld ? 'c' : (centralLatch || laneLatch) ? 'l' : safe ? 's' : yellowHeld ? 'y' : anyTest() ? 't' : '-';
  if (lt != effLights || rf != effRedFlag) {
    flashOn = true;
    nextFlash = now + SFM_FLASH_US;
    dirty = true;
  } else if (blink && now >= nextFlash) {
    flashOn = !flashOn;
    nextFlash += SFM_FLASH_US;
    if (nextFlash <= now) nextFlash = now + SFM_FLASH_US;
    dirty = true;
  } else if (!blink && !flashOn) {
    flashOn = true;
    dirty = true;
  }
  if (pw != effPower || fu != effFull) dirty = true;
  effPower = pw;
  effFull = fu;
  effLights = lt;
  effRedFlag = rf;
  effCause = cs;
}

inline bool Core::outputOn(uint8_t p, uint8_t r) const {
  char l = effLights;
  switch (r) {
    case ROLE_RELAY_A: return effPower != 0;
    case ROLE_RELAY_B: return effFull != 0;
    case ROLE_GREENS: return l == 'G' || l == 'A';
    case ROLE_YELLOWS: return (l == 'Y' && flashOn) || l == 'A';
    case ROLE_RED: return l == 'S' || l == 'A' || (l >= '1' && l <= '5' && L.arg[p] <= (uint8_t)(l - '0'));
    case ROLE_RED_FLAGS: return l == 'S' && flashOn;  // (flashOn is always true when nothing flashes)
    case ROLE_YELLOW_FLAGS: return l == 'Y' && flashOn;
    default: return false;
  }
}

inline void Core::refresh() {
  dirty = false;
  for (uint8_t i = 0; i < nAct; i++) {
    uint8_t p = act[i], r = L.role[p];
    if (!roleIsOutput(r)) continue;
    bool on = outputOn(p, r) || testSlot(p) >= 0;
    hw->writePin(p, (on != inverted(p)) ? 1 : 0);
  }
}

// ---- the serial line out: a queue, so a full TX buffer never blocks the loop (the times are taken at the event, not at the print) ----
inline void Core::emit(const char* s) {
  uint16_t n = (uint16_t)strlen(s);
  if (n + 1 > queueFree()) { outLost = true; return; }
  for (uint16_t i = 0; i < n; i++) { outq[qHead] = s[i]; qHead = (uint16_t)((qHead + 1) % OUTQ); }
  outq[qHead] = '\n';
  qHead = (uint16_t)((qHead + 1) % OUTQ);
}
inline void Core::flush() {
  while (qTail != qHead) {
    char b[LINEMAX + 1];
    uint8_t n = 0;
    uint16_t i = qTail;
    while (outq[i] != '\n') { if (n < LINEMAX) b[n++] = outq[i]; i = (uint16_t)((i + 1) % OUTQ); }
    b[n] = 0;
    if (hw->txFree() < n + 1) return;
    hw->printLine(b);
    qTail = (uint16_t)((i + 1) % OUTQ);
  }
}
inline void Core::emitQ() {
  LineBuf b;
  b.str(SFM_F("Q "));
  b.num(effPower);
  b.sp();
  b.num(effFull);
  b.sp();
  b.ch(effLights);
  b.sp();
  b.ch(effCause);
  emit(b.b);
  qValid = true;
  qPower = effPower;
  qFull = effFull;
  qLights = effLights;
  qCause = effCause;
}

inline void Core::dumpStep() {
  while (dumpAt >= 0 && queueFree() >= 32) {
    if (dumpAt < SFM_NPINS) {
      uint8_t p = (uint8_t)dumpAt++;
      if (L.role[p] == ROLE_NONE && L.flags[p] == 0) continue;
      LineBuf b;
      b.str(SFM_F("P "));
      b.pin(p);
      b.sp();
      b.num(L.role[p]);
      b.sp();
      b.num(L.arg[p]);
      b.sp();
      b.num(L.flags[p]);
      emit(b.b);
      continue;
    }
    LineBuf b;
    switch (dumpAt - SFM_NPINS) {
      case 0: b.str(SFM_F("O blackout ")); b.num(L.blackoutMs); break;
      case 1: b.str(SFM_F("O safe ")); b.num(L.safeMs); break;
      case 2: b.str(SFM_F("O debounce ")); b.num(L.debounceMs); break;
      case 3: b.str(SFM_F("O flash ")); b.num(L.flash & SFM_FLASH_YELLOW); break;
      case 4: b.str(SFM_F("O flashred ")); b.num((L.flash & SFM_FLASH_RED) ? 1 : 0); break;
      default: b.str(SFM_F("D.")); break;
    }
    emit(b.b);
    dumpAt = (dumpAt - SFM_NPINS >= 5) ? -1 : (int16_t)(dumpAt + 1);
  }
}

// the clock tick: printed straight away when nothing waits before it, so its time is as close to its sending as it can be
inline void Core::tick(uint64_t now) {
  if (now < nextTick || qTail != qHead || hw->txFree() < 24) return;
  LineBuf b;
  b.str(SFM_F("T "));
  b.time(now);
  hw->printLine(b.b);
  nextTick += SFM_TICK_US;
  if (nextTick <= now) nextTick = now + SFM_TICK_US;  // (late by more than a tick: no burst of catch-up ticks)
}

inline void Core::poll() {
  uint64_t now = hw->nowUs();
  // the inputs (captured sensors come in through onEdge)
  for (uint8_t i = 0; i < nAct; i++) {
    uint8_t p = act[i], r = L.role[p];
    if (roleIsSensor(r)) {
      if (!(st[p] & ST_CAPT)) sensorLevel(p, hw->readPin(p) ? 1 : 0, now);
      // a pass still active SFM_GLITCH_US after it began counts now (a captured pin is read again: its end may still be in the capture buffer)
      if ((st[p] & ST_PEND) && now - tp[p] >= SFM_GLITCH_US && ((st[p] & ST_CAPT) == 0 || activeLevel(p, hw->readPin(p) ? 1 : 0))) {
        st[p] = (uint8_t)(st[p] & ~ST_PEND);
        sensorPass(p, tp[p]);
      }
      // (1.2.0) a finish-line beam broken SFM_HELD_US without a break: a car stands on it (B 1, with the time it broke)
      if (r == ROLE_FINISH && !isHeld(p) && activeLevel(p, (st[p] & ST_LVL) ? 1 : 0)) {
        uint32_t since = (uint32_t)now - tb[p];
        if (since >= SFM_HELD_US) { setHeld(p, true); emitHeld(p, 1, now - since); }
      }
    }
    else if (roleIsButton(r)) buttonPoll(p, now);
  }
  // the keep-alive
  if (kaSeen && !safe && L.safeMs && now - lastKa >= (uint64_t)L.safeMs * 1000) {
    safe = true;
    stopTrack();
    emit(SFM_F("S 1"));
  }
  for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].pin != 0xFF && now >= tests[i].end) endTest(i);
  if (finder && now >= nextFinder) finderScan(now);
  // the outputs, then what Timing hears
  compute(now);
  if (dirty) refresh();
  if (wantHello) {
    wantHello = false;
    LineBuf b;
    b.str(SFM_F("HELLO SFMEGA " SFMEGA_FW_VERSION " "));
    b.num(SFMEGA_PROTO_VERSION);
    b.str(SFM_F(" " SFM_BOARD_NAME));
    emit(b.b);
    emitQ();
  } else if (!qValid || qPower != effPower || qFull != effFull || qLights != effLights || qCause != effCause) emitQ();
  if (capLost && queueFree() > 40) { capLost = false; emit(SFM_F("E capture buffer full: edges lost")); }
  if (outLost && queueFree() > 40) { outLost = false; emit(SFM_F("E serial queue full: lines lost")); }
  dumpStep();
  flush();
  tick(now);
}

// ---- the serial line in ----
inline void Core::onByte(char c) {
  if (c == '\r') return;
  if (c != '\n' && (c < 0x20 || c > 0x7E)) return;  // (1.0.1: a NUL or other control byte, from a board that did not reset when the port opened, never spoils a command)
  if (c == '\n') {
    if (lineBad) emit(SFM_F("E line too long"));
    else if (lineLen) { line[lineLen] = 0; command(hw->nowUs()); }
    lineLen = 0;
    lineBad = false;
    return;
  }
  if (lineBad) return;
  if (lineLen >= LINEMAX - 1) { lineBad = true; return; }  // (an over-long line is thrown away whole, never run cut short)
  line[lineLen++] = c;
}

inline void Core::command(uint64_t now) {
  // split into fields; "M1" is taken as "M 1"
  char* f[7];
  uint8_t nf = 0;
  char* s = line;
  while (*s) {
    while (*s == ' ') s++;
    if (!*s) break;
    if (nf == 7) { emitError(SFM_F("too many fields")); return; }
    f[nf++] = s;
    while (*s && *s != ' ') s++;
    if (*s) *s++ = 0;
  }
  if (!nf) return;
  char cmd = f[0][0];
  char* a[7];
  uint8_t na = 0;
  if (f[0][1]) a[na++] = f[0] + 1;
  for (uint8_t i = 1; i < nf; i++) a[na++] = f[i];
  uint32_t v = 0;
  bool v01 = na == 1 && parseU32(a[0], v) && v <= 1;
  switch (cmd) {
    case '?':
      wantHello = true;
      memset(heldBits, 0, sizeof(heldBits));  // (1.2.0) a beam still held is said again (B 1, with the time it broke), as after a reset
      break;
    case '!':
      kaSeen = true;
      lastKa = now;
      if (safe) { safe = false; emit(SFM_F("S 0")); dirty = true; }
      emit(SFM_F("K"));
      break;
    case 'M':
      if (!v01) { emitError(SFM_F("bad value: M 0|1")); break; }
      if (v && stopped()) { emitError(centralHeld ? SFM_F("refused: the central call is pushed in") : safe ? SFM_F("refused: safe state") : SFM_F("refused: track stopped, send R first")); break; }
      wantPower = (uint8_t)v;
      break;
    case 'V':
      if (!v01) { emitError(SFM_F("bad value: V 0|1")); break; }
      wantFull = (uint8_t)v;
      break;
    case 'L': {
      char l = na == 1 && !a[0][1] ? a[0][0] : 0;
      if (l >= 'a' && l <= 'z') l = (char)(l - 32);
      if (!((l >= '0' && l <= '5') || l == 'G' || l == 'Y' || l == 'S' || l == 'R' || l == 'A')) { emitError(SFM_F("bad value: L 0-5|G|Y|S|R|A")); break; }
      wantLights = l;
      break;
    }
    case 'R':
      laneLatch = 0;
      if (!centralHeld) centralLatch = false;  // (a central call still pushed in stays in force)
      dirty = true;
      break;
    case 'F':
      if (!v01) { emitError(SFM_F("bad value: F 0|1")); break; }
      finder = v != 0;
      freePins();  // (the free pins get their pull-ups while the finder listens, and lose them after)
      if (finder) { finderInit(); nextFinder = now; }
      break;
    case 't': cmdTest(a, na, now); break;
    case 'P': cmdPin(a, na, now); break;
    case 'W':
      L.magic = SFM_EE_MAGIC;
      L.version = SFM_EE_VERSION;
      L.pad = 0;
      L.check = layoutCheck(L);
      hw->eeWrite(0, (const uint8_t*)&L, sizeof(L));
      eeEmpty = false;
      emit(SFM_F("E saved"));
      break;
    case 'D': dumpAt = 0; break;
    case 'Z':
      for (uint8_t i = 0; i < NTESTS; i++) if (tests[i].pin != 0xFF) endTest(i);
      for (uint8_t p = 2; p < SFM_NPINS; p++) {
        if (L.role[p] == ROLE_NONE && L.flags[p] == 0) continue;
        L.role[p] = 0; L.arg[p] = 0; L.flags[p] = 0;
        configure(p, now);
      }
      rebuildActive();
      updateHeld(now);
      dirty = true;
      break;
    case 'O': cmdOption(a, na); break;
    default: {
      char t[2] = {cmd, 0};
      emitError(SFM_F("unknown command "), t);
    }
  }
}

// P <pin> <role> <arg> [<flags>]
inline void Core::cmdPin(char** a, uint8_t na, uint64_t now) {
  uint8_t p, arg;
  uint32_t role, argIn, flags = 0;
  if (na < 3 || na > 4) { emitError(SFM_F("bad command: P <pin> <role> <arg> <flags>")); return; }
  if (!parsePin(a[0], p)) { emitError(SFM_F("bad pin "), a[0]); return; }
  if (pinIsSerial(p)) { emitError(a[0], SFM_F(" is the serial port")); return; }
  if (pinNoOutput(p) && parseU32(a[1], role) && role <= 255 && roleIsOutput((uint8_t)role)) { emitError(a[0], SFM_F(" blinks while the board starts: no relay or light on it")); return; }
  if (!parseU32(a[1], role) || role > 255 || !roleIsValid((uint8_t)role)) { emitError(SFM_F("bad role "), a[1]); return; }
  if (!parseU32(a[2], argIn) || !roleArg((uint8_t)role, argIn, arg)) { emitError(SFM_F("bad arg "), a[2]); return; }
  if (na == 4 && (!parseU32(a[3], flags) || flags > 255)) { emitError(SFM_F("bad flags "), a[3]); return; }
  flags &= 1;
  if (L.role[p] == role && L.arg[p] == arg && L.flags[p] == flags) return;  // (unchanged: Relay A is not touched)
  int8_t t = testSlot(p);
  if (t >= 0) tests[t].pin = 0xFF;  // (the pin is set up anew just below)
  L.role[p] = (uint8_t)role;
  L.arg[p] = arg;
  L.flags[p] = (uint8_t)flags;
  configure(p, now);
  rebuildActive();
  updateHeld(now);
  dirty = true;
}

// t <pin> <ms>
inline void Core::cmdTest(char** a, uint8_t na, uint64_t now) {
  uint8_t p;
  uint32_t ms;
  if (na != 2) { emitError(SFM_F("bad command: t <pin> <ms>")); return; }
  if (!parsePin(a[0], p)) { emitError(SFM_F("bad pin "), a[0]); return; }
  if (pinIsSerial(p)) { emitError(a[0], SFM_F(" cannot be tested (serial port)")); return; }
  uint8_t r = L.role[p];
  if (roleIsInput(r)) { emitError(a[0], SFM_F(" is an input: not tested")); return; }
  if (!parseU32(a[1], ms)) { emitError(SFM_F("bad value "), a[1]); return; }
  if (r == ROLE_RELAY_A && stopped()) { emitError(a[0], SFM_F(" is Relay A and the track is stopped: not tested")); return; }
  if (ms < SFM_TEST_MIN_MS) ms = SFM_TEST_MIN_MS;
  if (ms > SFM_TEST_MAX_MS) ms = SFM_TEST_MAX_MS;
  int8_t i = testSlot(p);
  if (i < 0) {
    for (uint8_t k = 0; k < NTESTS; k++) if (tests[k].pin == 0xFF) { i = (int8_t)k; break; }
    if (i < 0) { emitError(SFM_F("busy: too many tests at once")); return; }
    tests[i].pin = p;
    tests[i].bare = r == ROLE_NONE;
    if (tests[i].bare) {
      hw->writePin(p, inverted(p) ? 1 : 0);
      hw->setMode(p, MODE_OUT);
      hw->writePin(p, inverted(p) ? 0 : 1);
    }
  }
  tests[i].end = now + (uint64_t)ms * 1000;
  dirty = true;
}

// O <key> <value>
inline void Core::cmdOption(char** a, uint8_t na) {
  uint32_t v;
  if (na != 2) { emitError(SFM_F("bad command: O <key> <value>")); return; }
  bool ok = parseU32(a[1], v);
  if (!strcmp(a[0], "blackout")) { if (!ok || v > SFM_BLACKOUT_MAX) { emitError(SFM_F("bad value "), a[1]); return; } L.blackoutMs = (uint16_t)v; }
  else if (!strcmp(a[0], "safe")) { if (!ok || (v != 0 && (v < SFM_SAFE_MIN || v > SFM_SAFE_MAX))) { emitError(SFM_F("bad value "), a[1]); return; } L.safeMs = (uint16_t)v; }
  else if (!strcmp(a[0], "debounce")) { if (!ok || v > SFM_DEBOUNCE_MAX) { emitError(SFM_F("bad value "), a[1]); return; } L.debounceMs = (uint16_t)v; }
  else if (!strcmp(a[0], "flash")) { if (!ok || v > 1) { emitError(SFM_F("bad value "), a[1]); return; } setFlash(SFM_FLASH_YELLOW, v != 0); }
  else if (!strcmp(a[0], "flashred")) { if (!ok || v > 1) { emitError(SFM_F("bad value "), a[1]); return; } setFlash(SFM_FLASH_RED, v != 0); }
  else { emitError(SFM_F("unknown option "), a[0]); return; }
  optionsChanged();
}

}  // namespace sfm

#endif
