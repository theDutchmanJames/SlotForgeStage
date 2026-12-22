// The SlotForge sketch's logic (firmware/SlotForge/slotforge_core.h) run on a desktop against a fake board: a simulated clock, pin levels, an EEPROM
// array and the lines the board sends. Built and run by tools/megahost/run.cts (npm run megatest), once as a Mega and once with -DSFM_BOARD_UNO as an Uno
// or Nano (1.1.0). It checks the logic and the protocol, not the AVR side (board_mega.h, board_uno.h: the interrupts) - that needs the Arduino IDE and a board.
#include "slotforge_core.h"

#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

// ---- the fake board ----
static uint64_t g_now;
static uint8_t g_in[sfm::SFM_NPINS];    // the level outside drives an input to (1 = idle, pulled up)
static uint8_t g_out[sfm::SFM_NPINS];   // the level last written
static uint8_t g_mode[sfm::SFM_NPINS];  // 0xFF = never set
static uint8_t g_cap[sfm::SFM_NPINS];
static uint8_t g_ee[1024];
static uint8_t g_txFree = 63;
static std::vector<std::string> g_lines;
struct WriteRec { uint8_t pin, level, modeBefore; };
static std::vector<WriteRec> g_writes;
static sfm::Core* g_core = 0;

static uint8_t fRead(uint8_t p) { return g_mode[p] == sfm::MODE_OUT ? g_out[p] : g_in[p]; }
static void fWrite(uint8_t p, uint8_t l) { g_writes.push_back(WriteRec{p, l, g_mode[p]}); g_out[p] = l; }
static void fMode(uint8_t p, uint8_t m) { g_mode[p] = m; }
static void fPrint(const char* s) { g_lines.push_back(s); }
static uint8_t fTxFree() { return g_txFree; }
static uint64_t fNow() { return g_now; }
static void fEeRead(uint16_t a, uint8_t* d, uint16_t n) { memcpy(d, g_ee + a, n); }
static void fEeWrite(uint16_t a, const uint8_t* s, uint16_t n) { memcpy(g_ee + a, s, n); }
static void fCapture(uint8_t p, uint8_t on) { g_cap[p] = on; }
static const sfm::Hw HW = {fRead, fWrite, fMode, fPrint, fTxFree, fNow, fEeRead, fEeWrite, fCapture};

// a Mega after reset; keepEeprom = the EEPROM of the previous one (else blank, as a new board: every byte 0xFF)
static void boot(bool keepEeprom = false, uint64_t startUs = 0) {
  g_now = startUs;
  memset(g_out, 0, sizeof g_out);
  memset(g_mode, 0xFF, sizeof g_mode);
  memset(g_cap, 0, sizeof g_cap);
  if (!keepEeprom) memset(g_ee, 0xFF, sizeof g_ee);
  g_txFree = 63;
  g_lines.clear();
  g_writes.clear();
  delete g_core;
  g_core = new sfm::Core();
  g_core->begin(&HW);
}
static void resetInputs() { memset(g_in, 1, sizeof g_in); }
static void poll() { g_core->poll(); }
// time passes, the loop running every 100 us
static void runTo(uint64_t us) {
  while (g_now < us) {
    g_now = g_now + 100 > us ? us : g_now + 100;
    poll();
  }
}
static void runMs(double ms) { runTo(g_now + (uint64_t)(ms * 1000)); }
static void send(const char* cmd) {
  for (const char* c = cmd; *c; c++) g_core->onByte(*c);
  g_core->onByte('\n');
  poll();
}
// an input changes now (an interrupt delivers it at once on a captured pin, the loop reads it on the next poll otherwise)
static void setIn(uint8_t p, uint8_t l) {
  g_in[p] = l;
  if (g_cap[p]) g_core->onEdge(p, l, g_now);
  poll();
}
static std::vector<std::string> take() {
  std::vector<std::string> v = g_lines;
  g_lines.clear();
  return v;
}
static bool has(const std::vector<std::string>& v, const std::string& s) {
  for (size_t i = 0; i < v.size(); i++) if (v[i] == s) return true;
  return false;
}
static int countPrefix(const std::vector<std::string>& v, const std::string& p) {
  int n = 0;
  for (size_t i = 0; i < v.size(); i++) if (v[i].compare(0, p.size(), p) == 0) n++;
  return n;
}
static std::vector<std::string> withPrefix(const std::vector<std::string>& v, const std::string& p) {
  std::vector<std::string> o;
  for (size_t i = 0; i < v.size(); i++) if (v[i].compare(0, p.size(), p) == 0) o.push_back(v[i]);
  return o;
}
static std::string lastQ(const std::vector<std::string>& v) {
  std::string q;
  for (size_t i = 0; i < v.size(); i++) if (v[i].compare(0, 2, "Q ") == 0) q = v[i];
  return q;
}
static std::string join(const std::vector<std::string>& v) {
  std::string s;
  for (size_t i = 0; i < v.size(); i++) s += (i ? " | " : "") + v[i];
  return s;
}
// every line but the ticks and the Q lines
static std::vector<std::string> noTicks(const std::vector<std::string>& v) {
  std::vector<std::string> o;
  for (size_t i = 0; i < v.size(); i++) if (v[i].compare(0, 2, "T ") != 0 && v[i].compare(0, 2, "Q ") != 0) o.push_back(v[i]);
  return o;
}

static int fails = 0, passes = 0;
static void check(const char* name, bool ok, const std::string& extra = "") {
  printf("%s %s%s%s\n", ok ? "ok  " : "FAIL", name, extra.empty() || ok ? "" : "  -- ", ok ? "" : extra.c_str());
  if (ok) passes++;
  else fails++;
}

// the guide's outputs, used by several tests
static void outputs() {
  send("P D22 10 0 0");  // Relay A
  send("P D23 11 0 0");  // Relay B
  send("P D24 20 0 0");  // greens
  send("P D25 21 0 0");  // yellows
  send("P D26 22 1 0");  // reds 1..5 on D26..D30
  send("P D27 22 2 0");
  send("P D28 22 3 0");
  send("P D29 22 4 0");
  send("P D30 22 5 0");
  send("P D31 23 0 0");  // red flags
  send("P D32 24 0 0");  // yellow flags
}
static std::string reds() {
  std::string s;
  for (int p = 26; p <= 30; p++) s += (char)('0' + g_out[p]);
  return s;
}

#if defined(SFM_BOARD_UNO)
// (1.1.0) an Uno or Nano: the pins of the guide's chapter "The Arduino Uno R3 or Nano V3 instead of the Mega"; the logic is the Mega's (checked below as a Mega)
static int unoSuite() {
  resetInputs();
  {
    boot();
    std::vector<std::string> l = take();
    check("uno: HELLO says the board", !l.empty() && l[0] == "HELLO SFMEGA 1.2.0 1 uno", join(l));
    check("uno: 20 pins (D0-D13, A0-A5), the layout is 72 bytes in the EEPROM", sfm::SFM_NPINS == 20 && sizeof(sfm::Layout) == 72);
    send("P A5 1 1 0");
    send("P A6 1 1 0");
    send("P D14 1 1 0");
    send("P D13 10 0 0");
    l = take();
    check("uno: A5 is a pin, A6 and D14 are not, D13 takes no relay", !has(l, "E bad pin A5") && has(l, "E bad pin A6") && has(l, "E bad pin D14") && countPrefix(l, "E D13") == 1, join(l));
  }
  {  // layout A, step 3: lanes on A0/A1, central call D2, yellow D3, Relay A on A4, Relay B on A5
    boot();
    send("P A0 1 1 0");
    send("P A1 1 2 0");
    send("P D2 4 0 0");
    send("P D3 5 0 0");
    send("P A4 10 0 0");
    send("P A5 11 0 0");
    send("M 1");
    send("V 1");
    take();
    check("uno: the sensor pins are captured by an interrupt (every pin is fast)", g_cap[14] == 1 && g_cap[15] == 1);
    check("uno: Relay A on A4 and Relay B on A5 are outputs, pulled in by M 1 / V 1", g_mode[18] == sfm::MODE_OUT && g_mode[19] == sfm::MODE_OUT && g_out[18] == 1 && g_out[19] == 1);
    runTo(5000123);
    setIn(15, 0);
    runMs(0.2);
    std::vector<std::string> l = withPrefix(take(), "X ");
    check("uno: a pass on A1 is lane 2 with the interrupt's time", l.size() == 1 && l[0] == "X 2 0 5000.123", join(l));
    resetInputs();
    poll();
    setIn(2, 0);
    runMs(30);
    check("uno: the central call on D2 cuts the track (Relay A off) at once", g_out[18] == 0, lastQ(take()));
    resetInputs();
  }
  {  // layout B: lanes 7 and 8 on D8/D9; Find a wire never pulls up the guide's relay pins (A4, A5, D6, D7)
    boot();
    send("P D8 1 7 0");
    send("P D9 1 8 0");
    send("F 1");
    take();
    check("uno: lanes 7 and 8 on D8 and D9 are captured", g_cap[8] == 1 && g_cap[9] == 1);
    check("uno: Find a wire: a free pin gets its pull-up, the relay pins A4, A5, D6, D7 never", g_mode[4] == sfm::MODE_IN_PULLUP && g_mode[18] == sfm::MODE_IN && g_mode[19] == sfm::MODE_IN && g_mode[6] == sfm::MODE_IN && g_mode[7] == sfm::MODE_IN);
    send("F 0");
  }
  delete g_core;
  printf("\n%s: %d passed, %d failed\n", fails ? "FAILED" : "all passed", passes, fails);
  return fails ? 1 : 0;
}
#endif

int main() {
#if defined(SFM_BOARD_UNO)
  return unoSuite();
#else
  resetInputs();

  // ---- HELLO, reset state ----
  {
    boot();
    std::vector<std::string> l = take();
    check("reset: HELLO SFMEGA 1.2.0 1 mega first", !l.empty() && l[0] == "HELLO SFMEGA 1.2.0 1 mega", join(l));
    check("reset: a blank EEPROM says so", has(l, "E EEPROM empty"), join(l));
    poll();
    l = take();
    check("reset: then the state, all off, nothing in force", has(l, "Q 0 0 0 -"), join(l));
    send("?");
    l = take();
    check("?: HELLO again, then the current Q", l.size() >= 2 && l[0] == "HELLO SFMEGA 1.2.0 1 mega" && l[1] == "Q 0 0 0 -", join(l));
    send("M 0");
    send("M 0");
    l = take();
    check("Q only on a change", countPrefix(l, "Q ") == 0, join(l));
    check("pins with no role are plain inputs (no pull-up: it could pull a relay in), D0/D1 untouched", g_mode[5] == sfm::MODE_IN && g_mode[69] == sfm::MODE_IN && g_mode[0] == 0xFF && g_mode[1] == 0xFF);
  }

  // ---- P / W / D round trip through the EEPROM ----
  {
    boot();
    send("P D2 1 1 0");
    send("P A8 2 1 0");
    send("P D22 10 0 0");
    send("P D23 22 3 1");
    send("P D5 6 2 0");
    send("O blackout 250");
    send("O flash 1");
    send("O flashred 1");
    take();
    send("W");
    std::vector<std::string> l = take();
    check("W: E saved", has(l, "E saved"), join(l));
    boot(true);
    l = take();
    check("a saved layout: no 'EEPROM empty' after reset", !has(l, "E EEPROM empty") && l.size() >= 1 && l[0] == "HELLO SFMEGA 1.2.0 1 mega", join(l));
    send("D");
    runMs(5);
    l = noTicks(take());
    std::vector<std::string> want;
    want.push_back("P D2 1 1 0");
    want.push_back("P D5 6 2 0");
    want.push_back("P D22 10 0 0");
    want.push_back("P D23 22 3 1");
    want.push_back("P A8 2 1 0");
    want.push_back("O blackout 250");
    want.push_back("O safe 3000");
    want.push_back("O debounce 20");
    want.push_back("O flash 1");
    want.push_back("O flashred 1");
    want.push_back("D.");
    check("D: the saved layout and options, then D.", l == want, join(l));
    check("the saved layout is set up at reset: sensors on fast pins captured, outputs as outputs", g_cap[2] && g_cap[62] && !g_cap[5] && g_mode[22] == sfm::MODE_OUT && g_mode[23] == sfm::MODE_OUT);
    bool firstLow = false, firstHigh = false, sawA = false, sawB = false;
    for (size_t i = 0; i < g_writes.size(); i++) {
      if (g_writes[i].pin == 22 && !sawA) { sawA = true; firstLow = g_writes[i].level == 0 && g_writes[i].modeBefore != sfm::MODE_OUT; }
      if (g_writes[i].pin == 23 && !sawB) { sawB = true; firstHigh = g_writes[i].level == 1 && g_writes[i].modeBefore != sfm::MODE_OUT; }
    }
    check("an output gets its inactive level before it becomes an output (Relay A low; an inverted output high)", firstLow && firstHigh);
    bool relayOn = false;
    for (size_t i = 0; i < g_writes.size(); i++) if (g_writes[i].pin == 22 && g_writes[i].level) relayOn = true;
    check("Relay A is never switched on at reset", !relayOn);
    send("Z");
    send("D");
    runMs(5);
    l = noTicks(take());
    check("Z: every pin back to no role (not saved)", l.size() == 6 && l[0] == "O blackout 250" && g_mode[22] == sfm::MODE_IN && !g_cap[2], join(l));
    send("P D0 1 1 0");
    send("P D2 99 0 0");
    send("P D2 1 17 0");
    send("P D9 22 6 0");
    send("P X9 1 1 0");
    send("P D54 1 1 0");
    send("O safe 200");
    send("O nonsense 1");
    send("Q");
    l = take();
    check("bad P / O / commands are refused with E", countPrefix(l, "E ") == 9, join(l));
  }

  // ---- the central call held at power-up: the Mega comes up with the track off and says so ----
  {
    boot();
    send("P D4 4 0 0");
    send("W");
    g_in[4] = 0;
    boot(true);
    runMs(30);
    std::vector<std::string> l = take();
    check("a central call pushed in at power-up: C 0 after the debounce, the track stays off", countPrefix(l, "C 0 ") == 1 && lastQ(l) == "Q 0 0 S c", join(l));
    resetInputs();
  }

  // ---- a sensor pass ----
  {
    boot();
    send("P D2 1 1 0");
    take();
    runTo(5000123);
    setIn(2, 0);
    runMs(0.2);
    std::vector<std::string> l = withPrefix(take(), "X ");
    check("a pass on a fast pin: one X with the interrupt's time", l.size() == 1 && l[0] == "X 1 0 5000.123", join(l));
    runMs(5);
    setIn(2, 1);
    runMs(5);
    setIn(2, 0);  // a bounce 10 ms later
    runMs(5);
    setIn(2, 1);
    l = withPrefix(take(), "X ");
    check("the blackout suppresses a bounce", l.empty(), join(l));
    runTo(5600000);
    setIn(2, 0);
    runMs(0.2);
    l = withPrefix(take(), "X ");
    check("the next car after the blackout counts", l.size() == 1 && l[0] == "X 1 0 5600.000", join(l));
    runTo(6500000);  // a car stands in the beam past the blackout
    l = withPrefix(take(), "X ");
    check("a beam broken for long gives no second pass", l.empty(), join(l));
    setIn(2, 1);
    runTo(6600000);
    setIn(2, 0);
    runMs(0.2);
    l = withPrefix(take(), "X ");
    check("...the beam must be clear again first, then it counts", l.size() == 1 && l[0] == "X 1 0 6600.000", join(l));
    setIn(2, 1);
    // a polled (slow) pin
    send("P D30 1 2 0");
    take();
    check("a sensor on a slow pin is not captured", !g_cap[30]);
    runTo(7000000);
    g_in[30] = 0;
    runMs(1);
    l = withPrefix(take(), "X ");
    check("a pass on a slow pin is seen by the loop (within 0.1 ms here)", l.size() == 1 && (l[0] == "X 2 0 7000.100"), join(l));
    g_in[30] = 1;
    runMs(1);
    // sectors
    send("P A8 2 3 0");
    send("P A9 3 3 0");
    take();
    runTo(8000000);
    setIn(62, 0);
    runTo(8000250);
    setIn(63, 0);
    runMs(0.2);
    l = withPrefix(take(), "X ");
    check("end of sector 1 is s=1, end of sector 2 is s=2", l.size() == 2 && l[0] == "X 3 1 8000.000" && l[1] == "X 3 2 8000.250", join(l));
    resetInputs();
  }

  // ---- a spike is not a pass (1.0.1) ----
  {
    boot();
    send("P D2 1 1 0");
    take();
    runTo(3000000);
    setIn(2, 0);
    g_now += 5;  // 5 us: a spike from a relay on a long sensor wire
    setIn(2, 1);
    runMs(1);
    std::vector<std::string> l = withPrefix(take(), "X ");
    check("a 5 us spike on a fast pin is no pass", l.empty(), join(l));
    runTo(3002000);
    setIn(2, 0);
    runMs(2);
    l = withPrefix(take(), "X ");
    check("...and does not start the blackout: a car right after it counts, at its first edge", l.size() == 1 && l[0] == "X 1 0 3002.000", join(l));
    setIn(2, 1);
    runTo(4000000);
    setIn(2, 0);
    g_now += 150;  // a pass of 0.15 ms whose end reaches the core before the loop looked
    g_core->onEdge(2, 1, g_now);
    g_in[2] = 1;
    poll();
    l = withPrefix(take(), "X ");
    check("a pass longer than the filter counts even when it ended before the loop looked", l.size() == 1 && l[0] == "X 1 0 4000.000", join(l));
    resetInputs();
  }

  // ---- (1.2.0) a car standing on a finish-line beam: B 1 once it stayed broken 250 ms (with the time it broke), B 0 when it is clear again ----
  {
    boot();
    send("P D2 1 1 0");
    send("P D3 2 1 0");
    take();
    runTo(2000000);
    setIn(2, 0);
    runMs(30);
    setIn(2, 1);
    runMs(400);
    std::vector<std::string> l = withPrefix(take(), "B ");
    check("(1.2.0) a pass of 30 ms says nothing about standing", l.empty(), join(l));
    runTo(3000000);
    setIn(2, 0);
    runMs(249);
    l = take();
    check("(1.2.0) ...nor a beam broken 249 ms (its pass counted at once)", withPrefix(l, "B ").empty() && countPrefix(l, "X 1 0 3000.000") == 1, join(l));
    runMs(2);
    l = withPrefix(take(), "B ");
    check("(1.2.0) after 250 ms: B 1 with the time it broke", l.size() == 1 && l[0] == "B 1 1 3000.000", join(l));
    runMs(5);
    setIn(2, 1);  // the car is lifted off (inside the 300 ms blackout of its pass)
    runMs(1);
    l = withPrefix(take(), "B ");
    check("(1.2.0) clear again: B 0 with its time", l.size() == 1 && l[0] == "B 1 0 3256.000", join(l));
    runMs(20);
    setIn(2, 0);  // put back during the blackout: no pass, but it stands again
    runMs(300);
    l = take();
    check("(1.2.0) a car put back during the blackout: no pass, held again from when it broke", countPrefix(l, "X ") == 0 && withPrefix(l, "B ").size() == 1 && withPrefix(l, "B ")[0] == "B 1 1 3277.000", join(l));
    setIn(2, 1);
    runMs(1);
    take();
    runTo(6000000);
    setIn(3, 0);  // a sector beam that stays broken
    runMs(1000);
    l = take();
    check("(1.2.0) a sector beam never says B", withPrefix(l, "B ").empty() && countPrefix(l, "X 1 1 6000.000") == 1, join(l));
    resetInputs();
  }

  // ---- no relay or light on D13, junk bytes (1.0.1) ----
  {
    boot();
    send("P D13 10 0 0");
    std::vector<std::string> l = take();
    check("D13 refuses Relay A (the bootloader blinks it)", countPrefix(l, "E D13") == 1, join(l));
    send("P D13 1 1 0");
    l = take();
    check("...but takes a sensor", countPrefix(l, "E ") == 0, join(l));
    g_core->onByte(0);
    g_core->onByte('?');
    g_core->onByte('\n');
    poll();
    l = take();
    check("a NUL before a command is dropped: ? still answers", countPrefix(l, "HELLO SFMEGA") == 1, join(l));
  }

  // ---- the central call ----
  {
    boot();
    send("P D4 4 0 0");
    outputs();
    send("M 1");
    send("V 1");
    send("L G");
    take();
    check("M 1, V 1, L G: Relay A and B on, greens on", g_out[22] == 1 && g_out[23] == 1 && g_out[24] == 1 && reds() == "00000");
    runTo(2000000);
    setIn(4, 0);
    runMs(25);
    std::vector<std::string> l = take();
    check("central call in: C 0 with the time it was pushed", has(l, "C 0 2000.000"), join(l));
    check("...Relay A off, all reds and the red flags on, greens off", g_out[22] == 0 && reds() == "11111" && g_out[31] == 1 && g_out[24] == 0);
    check("...Q 0 1 S c", lastQ(l) == "Q 0 1 S c", join(l));
    send("M 1");
    l = take();
    check("M 1 is refused while the call is held", countPrefix(l, "E ") == 1 && g_out[22] == 0, join(l));
    send("R");
    send("M 1");
    l = take();
    check("R does not end a central call still pushed in", g_out[22] == 0 && countPrefix(l, "E ") == 1, join(l));
    runTo(3000000);
    setIn(4, 1);
    runMs(25);
    l = take();
    check("central call out: c 0, the track still off and red", has(l, "c 0 3000.000") && g_out[22] == 0 && reds() == "11111" && lastQ(l) == "Q 0 1 S l", join(l));
    send("M 1");
    check("...M 1 still refused before R", g_out[22] == 0);
    send("R");
    runMs(1);
    check("...R alone does not switch the track on", g_out[22] == 0 && reds() == "11111");
    send("M 1");
    send("L G");
    l = take();
    check("...R, M 1 and a light state: back on", g_out[22] == 1 && g_out[24] == 1 && reds() == "00000" && lastQ(l) == "Q 1 1 G -", join(l));
    send("t D22 100");
    l = take();
    check("an output test of Relay A while running is allowed (cause t while it runs)", lastQ(l) == "Q 1 1 G t", join(l));
    runMs(150);
    l = take();
    check("...and Q goes back when it ends", lastQ(l) == "Q 1 1 G -", join(l));
    setIn(4, 0);
    runMs(25);
    send("t D22 100");
    l = take();
    check("an output test of Relay A is refused while the central call is held", g_out[22] == 0 && countPrefix(l, "E ") == 1, join(l));
    resetInputs();
  }

  // ---- a lane call ----
  {
    boot();
    send("P D41 6 2 0");
    outputs();
    send("M 1");
    send("L G");
    take();
    runTo(1000000);
    setIn(41, 0);
    runMs(50);
    setIn(41, 1);
    runMs(50);
    std::vector<std::string> l = take();
    check("lane call: C 2 with its time, track off, red, latched after the button is let go", has(l, "C 2 1000.000") && g_out[22] == 0 && reds() == "11111" && lastQ(l) == "Q 0 0 S l", join(l));
    setIn(41, 0);
    runMs(5);
    setIn(41, 1);
    runMs(50);
    l = take();
    check("a press shorter than the debounce is ignored", countPrefix(l, "C ") == 0, join(l));
    send("M 1");
    l = take();
    check("M 1 refused while a lane call is latched", g_out[22] == 0 && countPrefix(l, "E ") == 1, join(l));
    send("R");
    send("M 1");
    send("L G");
    l = take();
    check("R, M 1, L G: back on", g_out[22] == 1 && g_out[24] == 1 && lastQ(l) == "Q 1 0 G -", join(l));
  }

  // ---- the yellow button ----
  {
    boot();
    send("P D3 5 0 0");
    outputs();
    send("M 1");
    send("V 1");
    send("L G");
    take();
    runTo(1000000);
    setIn(3, 0);
    runMs(25);
    std::vector<std::string> l = take();
    check("yellow in: Y 1, Relay B off, yellows and yellow flags over the greens, Relay A stays on", has(l, "Y 1 1000.000") && g_out[23] == 0 && g_out[22] == 1 && g_out[25] == 1 && g_out[32] == 1 && g_out[24] == 0 && lastQ(l) == "Q 1 0 Y y", join(l));
    send("V 1");
    check("...V 1 does not override the button", g_out[23] == 0);
    send("L 3");
    l = take();
    check("...the yellow button shows Y over G only (a countdown stays)", reds() == "11100" && g_out[25] == 0 && lastQ(l) == "Q 1 0 3 y", join(l));
    send("L G");
    send("O flash 1");
    runMs(1);
    int toggles = 0;
    uint8_t lastLvl = g_out[25];
    for (int i = 0; i < 100; i++) { runMs(10); if (g_out[25] != lastLvl) { toggles++; lastLvl = g_out[25]; } }
    check("flash 1: the yellow lights flash at 2 Hz (4 changes a second)", toggles == 4, std::to_string(toggles) + " changes");
    send("O flash 0");
    runMs(1);
    take();
    runTo(3000000);
    setIn(3, 1);
    runMs(25);
    l = take();
    check("yellow out: Y 0, Relay B back to Timing's wish, the greens back", has(l, "Y 0 3000.000") && g_out[23] == 1 && g_out[24] == 1 && g_out[25] == 0 && g_out[32] == 0 && lastQ(l) == "Q 1 1 G -", join(l));
  }

  // ---- (1.2.0) flashing red flag lights: for a red flag (L R), a call and the safe state; S (paused, finished) stays steady ----
  {
    boot();
    outputs();
    send("O flashred 1");
    send("L R");
    std::vector<std::string> l = take();
    check("(1.2.0) L R: all five reds and the red flags; Q says S, as an older Timing knows it", reds() == "11111" && g_out[31] == 1 && lastQ(l) == "Q 0 0 S -", join(l));
    int toggles = 0, bridge = 0;
    uint8_t lastLvl = g_out[31];
    for (int i = 0; i < 100; i++) { runMs(10); if (g_out[31] != lastLvl) { toggles++; lastLvl = g_out[31]; } if (reds() != "11111") bridge++; }
    check("(1.2.0) flashred 1: the red flag lights flash at 2 Hz, the five reds stay on", toggles == 4 && bridge == 0, std::to_string(toggles) + " changes");
    send("L S");
    toggles = 0;
    for (int i = 0; i < 100; i++) { runMs(10); if (g_out[31] != 1) toggles++; }
    check("(1.2.0) L S stays steady", toggles == 0);
    send("O flashred 0");
    send("L R");
    toggles = 0;
    for (int i = 0; i < 100; i++) { runMs(10); if (g_out[31] != 1) toggles++; }
    check("(1.2.0) flashred 0: L R is steady too", toggles == 0);
    take();
  }

  // ---- Timing's L / M / V ----
  {
    boot();
    outputs();
    take();
    send("L 3");
    check("L 3: reds 1-3", reds() == "11100" && g_out[24] == 0 && g_out[31] == 0);
    send("L 5");
    check("L 5: all five reds", reds() == "11111" && g_out[31] == 0);
    send("L A");
    check("L A: every bridge lamp, no flags", reds() == "11111" && g_out[24] == 1 && g_out[25] == 1 && g_out[31] == 0 && g_out[32] == 0);
    send("L S");
    check("L S: reds and red flags", reds() == "11111" && g_out[24] == 0 && g_out[25] == 0 && g_out[31] == 1);
    send("L Y");
    check("L Y: yellows and yellow flags", reds() == "00000" && g_out[25] == 1 && g_out[32] == 1 && g_out[31] == 0);
    send("L G");
    check("L G: greens", g_out[24] == 1 && g_out[25] == 0 && reds() == "00000");
    send("L 0");
    check("L 0: all off", g_out[24] == 0 && g_out[25] == 0 && g_out[31] == 0 && g_out[32] == 0 && reds() == "00000");
    send("M1");
    send("V 1");
    std::vector<std::string> l = take();
    check("M 1 / V 1 (also written M1): both relays on, Q 1 1 0 -", g_out[22] == 1 && g_out[23] == 1 && lastQ(l) == "Q 1 1 0 -", join(l));
    send("V 0");
    send("M 0");
    check("V 0 / M 0: both off", g_out[22] == 0 && g_out[23] == 0);
    send("L X");
    send("M 2");
    l = take();
    check("bad L / M values are refused", countPrefix(l, "E ") == 2, join(l));
    std::string longLine = "M 1";
    for (int i = 0; i < 80; i++) longLine += ' ';
    send(longLine.c_str());
    send("?");
    l = take();
    check("an over-long line is thrown away whole, the next line works", has(l, "E line too long") && g_out[22] == 0 && has(l, "HELLO SFMEGA 1.2.0 1 mega"), join(l));
  }

  // ---- keep-alive and the safe state ----
  {
    boot();
    outputs();
    send("M 1");
    send("L G");
    runMs(10000);
    std::vector<std::string> l = take();
    check("no safe state before the first keep-alive", countPrefix(l, "S ") == 0 && g_out[22] == 1, join(l));
    send("!");
    l = take();
    check("! is answered with K", has(l, "K"), join(l));
    runMs(2900);
    l = take();
    check("no safe state 2.9 s after a keep-alive", countPrefix(l, "S ") == 0 && g_out[22] == 1, join(l));
    runMs(200);
    l = take();
    check("3 s without a keep-alive: S 1, Relay A off, reds and red flags", has(l, "S 1") && g_out[22] == 0 && reds() == "11111" && g_out[31] == 1 && lastQ(l) == "Q 0 0 S s", join(l));
    send("M 1");
    check("M 1 refused in the safe state", g_out[22] == 0);
    take();
    send("!");
    l = take();
    check("the next !: S 0 and K", has(l, "S 0") && has(l, "K"), join(l));
    send("M 1");
    send("L G");
    check("...then Timing's state again: back on", g_out[22] == 1 && g_out[24] == 1);
    send("O safe 0");
    runMs(10000);
    l = take();
    check("O safe 0: never safe", countPrefix(l, "S ") == 0 && g_out[22] == 1, join(l));
  }

  // ---- finder mode ----
  {
    boot();
    send("P D22 10 0 0");
    send("P D4 4 0 0");
    send("F 1");
    take();
    setIn(40, 0);
    runMs(30);
    setIn(62, 0);
    runMs(30);
    setIn(4, 0);
    runMs(30);
    setIn(40, 1);
    runMs(30);
    std::vector<std::string> l = withPrefix(take(), "F ");
    check("finder: every input pin, assigned or not, reports its changes", l.size() == 4 && l[0] == "F D40 0" && l[1] == "F A8 0" && l[2] == "F D4 0" && l[3] == "F D40 1", join(l));
    g_in[22] = 0;
    runMs(30);
    l = withPrefix(take(), "F ");
    check("finder: outputs are not reported", l.empty(), join(l));
    send("F 0");
    setIn(41, 0);
    runMs(30);
    l = withPrefix(take(), "F ");
    check("F 0: finder off", l.empty(), join(l));
    resetInputs();
  }

  // ---- output test ----
  {
    boot();
    send("P D2 1 1 0");
    send("P D4 4 0 0");
    send("P D22 10 0 0");
    take();
    send("t D2 100");
    send("t D4 100");
    send("t D0 100");
    send("t D1 100");
    std::vector<std::string> l = take();
    check("t refused for input pins and D0/D1", countPrefix(l, "E ") == 4 && g_mode[2] != sfm::MODE_OUT && g_mode[0] == 0xFF, join(l));
    send("t D22 100");
    check("t on Relay A: active at once", g_out[22] == 1);
    runMs(90);
    check("...still active at 90 ms", g_out[22] == 1);
    runMs(20);
    check("...back to off after 100 ms", g_out[22] == 0);
    send("t D40 200");
    check("t on a pin with no role: an output for the test, driven high", g_mode[40] == sfm::MODE_OUT && g_out[40] == 1);
    runMs(210);
    check("...back to a plain input afterwards (no role: no pull-up)", g_mode[40] == sfm::MODE_IN && g_out[40] == 0);
    send("t D41 5");
    runMs(15);
    check("t shorter than 20 ms is made 20 ms", g_mode[41] == sfm::MODE_OUT);
    runMs(10);
    check("...and ends", g_mode[41] == sfm::MODE_IN);
    send("F 1");
    check("Find a wire: the free pins get their pull-up, never D24/D25 (the guide's relay pins)", g_mode[41] == sfm::MODE_IN_PULLUP && g_mode[25] == sfm::MODE_IN && (g_mode[24] == sfm::MODE_IN || g_mode[24] == sfm::MODE_OUT));
    send("F 0");
    check("...and lose it when it stops", g_mode[41] == sfm::MODE_IN);
    take();
    send("P D43 23 0 1");
    send("t D43 50");
    check("t on an inverted output drives it low", g_out[43] == 0);
    runMs(60);
    check("...and back high", g_out[43] == 1);
  }

  // ---- inverted flags ----
  {
    boot();
    g_in[3] = 0;  // an active-HIGH sensor, beam clear
    send("P D3 1 4 1");
    check("an inverted input has no pull-up", g_mode[3] == sfm::MODE_IN);
    take();
    runTo(1000000);
    setIn(3, 1);
    runMs(0.2);
    std::vector<std::string> l = withPrefix(take(), "X ");
    check("an inverted sensor counts on a HIGH level", l.size() == 1 && l[0] == "X 4 0 1000.000", join(l));
    send("P D22 10 0 1");
    check("an inverted Relay A rests HIGH", g_out[22] == 1 && g_mode[22] == sfm::MODE_OUT);
    send("M 1");
    check("...and is pulled in LOW", g_out[22] == 0);
    g_in[7] = 0;
    send("P D7 4 0 1");
    take();
    runTo(2000000);
    setIn(7, 1);
    runMs(25);
    l = take();
    check("an inverted central call is pushed in on HIGH", has(l, "C 0 2000.000") && g_out[22] == 1, join(l));
    resetInputs();
  }

  // ---- the tick ----
  {
    boot();
    take();
    runTo(1000050);
    std::vector<std::string> l = withPrefix(take(), "T ");
    check("a tick every 250 ms", l.size() == 4 && l[0] == "T 250.000" && l[1] == "T 500.000" && l[2] == "T 750.000" && l[3] == "T 1000.000", join(l));
  }

  // ---- a full serial port: lines wait, their times do not change ----
  {
    boot();
    send("P D2 1 1 0");
    take();
    runTo(2000000);
    take();
    g_txFree = 0;
    setIn(2, 0);
    runMs(3);
    check("with the TX buffer full nothing is written", g_lines.empty());
    g_txFree = 63;
    runMs(1);
    std::vector<std::string> l = withPrefix(take(), "X ");
    check("...and the pass comes later with its own time", l.size() == 1 && l[0] == "X 1 0 2000.000", join(l));
    resetInputs();
  }

  // ---- the clock: micros() past its 32-bit wrap, formatting ----
  {
    sfm::ClockExt c;
    c.reset();
    uint64_t a = c.extend(0xFFFFFF00UL), b = c.extend(0x10), d = c.extend(0x20);
    check("micros() extended across the wrap", a == 0xFFFFFF00ULL && b == 0x100000010ULL && d == 0x100000020ULL);
    check("an edge from before the wrap, seen after it", sfm::extendFrom(0x100000010ULL, 0xFFFFFFF0UL) == 0xFFFFFFF0ULL && sfm::extendFrom(0x100000010ULL, 0x8UL) == 0x100000008ULL);
    char t[32];
    sfm::fmtTime(0, t);
    std::string s0 = t;
    sfm::fmtTime(12345678, t);
    std::string s1 = t;
    sfm::fmtTime(4294967296ULL + 16, t);
    std::string s2 = t;
    sfm::fmtTime(5000000000123ULL, t);
    std::string s3 = t;
    sfm::fmtTime(1005, t);
    std::string s4 = t;
    check("timestamps ms.uuu", s0 == "0.000" && s1 == "12345.678" && s2 == "4294967.312" && s3 == "5000000000.123" && s4 == "1.005", s0 + " " + s1 + " " + s2 + " " + s3 + " " + s4);
    boot(false, 4294900000ULL);  // the board has been on for 71.58 minutes
    send("P D2 1 1 0");
    take();
    runTo(4295000000ULL);
    setIn(2, 0);
    runMs(0.2);
    std::vector<std::string> l = withPrefix(take(), "X ");
    check("a pass after 71.6 minutes keeps counting up", l.size() == 1 && l[0] == "X 1 0 4295000.000", join(l));
    resetInputs();
  }

  delete g_core;
  printf("\n%s: %d passed, %d failed\n", fails ? "FAILED" : "all passed", passes, fails);
  return fails ? 1 : 0;
#endif
}
