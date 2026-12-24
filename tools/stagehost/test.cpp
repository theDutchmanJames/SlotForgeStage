// The SlotForge Stage sketch's logic (firmware/SlotForgeStage/stage_core.h) run on a desktop against a fake board: a simulated clock, pin levels, a
// 74HC595 chain, a config store and the lines the board sends. Built and run by tools/stagehost/run.cts (npm run stagetest), once per board: as a Mega,
// with -DSTAGE_BOARD_UNO as an Uno / Nano, and with -DSTAGE_BOARD_ESP32 as an ESP32. It checks the logic and the protocol, not the board files
// (board_*.h: the interrupts, the registers) - that needs the Arduino IDE and a board.
//
// Plain C++11 without the STL (so it also compiles with a bare cross compiler for a syntax check).
#include "stage_core.h"

#include <stdio.h>
#include <string.h>

using namespace sfs;

// ---- the fake board ----
static uint64_t g_now;
static unsigned g_calls;          // nowUs() calls since the harness last called into the core: every call after the first moves the clock 1 us on,
                                  // so the core's busy wait for a tree step ends (as on a real board, where time passes while it waits)
static uint8_t g_in[NPINS];       // the level outside drives an input to (1 = idle, pulled up)
static uint8_t g_out[NPINS];      // the level last written
static uint8_t g_mode[NPINS];     // 0xFF = never set
static uint8_t g_cap[NPINS];
static uint8_t g_cfg[256];
static uint8_t g_txFree = 63;
static uint8_t g_sr[SR_MAX];      // what the chain shows (after the latch)
static uint8_t g_srRegs = 0;      // srSetup(n)
static bool g_srOn = false;       // OE low: the chain's outputs enabled
static char g_srLog[64];          // "S3 W W ..." (setup, write)
struct WriteRec {
  uint8_t pin, level, modeBefore;
};
static WriteRec g_writes[512];
static int g_nwrites;
#if defined(__AVR__)
static const int MAXLINES = 64;  // (only for a syntax check with a cross compiler)
#else
static const int MAXLINES = 1024;
#endif
static char g_lines[MAXLINES][100];
static int g_nlines;
static Core g_core;

static uint8_t fRead(uint8_t p) { return g_mode[p] == HWM_OUT ? g_out[p] : g_in[p]; }
static void fWrite(uint8_t p, uint8_t l) {
  if (g_nwrites < 512) { g_writes[g_nwrites].pin = p; g_writes[g_nwrites].level = l; g_writes[g_nwrites].modeBefore = g_mode[p]; g_nwrites++; }
  g_out[p] = l;
}
static void fMode(uint8_t p, uint8_t m) { g_mode[p] = m; }
static int g_badTail = 0;          // lines without a right check behind them, or whose number does not follow the last one
static int g_seq = 0;
static char g_lastRaw[128];
static void fPrint(const char* s) {
  size_t n = strlen(s);
  strncpy(g_lastRaw, s, 127);
  char c[3] = "";
  if (n > 6) {
    uint8_t k = crc8(s, (uint8_t)(n - 2));
    snprintf(c, 3, "%02X", (unsigned)k);
    char q[5];
    snprintf(q, 5, " *%02X", (unsigned)(g_seq & 255));
    if (strcmp(c, s + n - 2) || strncmp(q, s + n - 6, 4)) g_badTail++;
    n -= 6;
  } else g_badTail++;
  g_seq++;
  if (g_nlines < MAXLINES) { if (n > 99) n = 99; memcpy(g_lines[g_nlines], s, n); g_lines[g_nlines][n] = 0; g_nlines++; }
}
static uint8_t fTxFree() { return g_txFree; }
static uint64_t fNow() {
  if (g_calls++ > 0) g_now += 1;
  return g_now;
}
static void fCfgRead(uint8_t* d, uint16_t n) { memcpy(d, g_cfg, n); }
static void fCfgWrite(const uint8_t* s, uint16_t n) { memcpy(g_cfg, s, n); }
static void fCapture(uint8_t p, uint8_t on) { g_cap[p] = on; }
static void fSrSetup(uint8_t n) {
  g_srRegs = n;
  g_srOn = false;
  size_t k = strlen(g_srLog);
  if (k + 4 < sizeof(g_srLog)) { g_srLog[k] = 'S'; g_srLog[k + 1] = (char)('0' + n); g_srLog[k + 2] = ' '; g_srLog[k + 3] = 0; }
}
static void fSrWrite(const uint8_t* img, uint8_t n) {
  memset(g_sr, 0, sizeof(g_sr));
  memcpy(g_sr, img, n);
  g_srOn = true;
  size_t k = strlen(g_srLog);
  if (k + 3 < sizeof(g_srLog)) { g_srLog[k] = 'W'; g_srLog[k + 1] = ' '; g_srLog[k + 2] = 0; }
}
static const Hw HW = {fRead, fWrite, fMode, fPrint, fTxFree, fNow, fCfgRead, fCfgWrite, fCapture, fSrSetup, fSrWrite};

static void resetInputs() { memset(g_in, 1, sizeof(g_in)); }
// a board after reset; keepCfg = the store of the previous one (else blank, as a new board: every byte 0xFF)
static void boot(bool keepCfg = false, uint64_t startUs = 0) {
  g_now = startUs;
  g_calls = 0;
  memset(g_out, 0, sizeof(g_out));
  memset(g_mode, 0xFF, sizeof(g_mode));
  memset(g_cap, 0, sizeof(g_cap));
  memset(g_sr, 0, sizeof(g_sr));
  g_srRegs = 0;
  g_srOn = false;
  g_srLog[0] = 0;
  if (!keepCfg) memset(g_cfg, 0xFF, sizeof(g_cfg));
  g_txFree = 63;
  g_nlines = 0;
  g_nwrites = 0;
  g_seq = 0;
  g_core.begin(&HW);
}
static void poll() { g_calls = 0; g_core.poll(); }
// time passes, the loop running every 100 us
static void runTo(uint64_t us) {
  while (g_now < us) {
    g_now = g_now + 100 > us ? us : g_now + 100;
    poll();
  }
}
static void runMs(double ms) { runTo(g_now + (uint64_t)(ms * 1000)); }
static void send(const char* cmd) {
  g_calls = 0;
  for (const char* c = cmd; *c; c++) g_core.onByte(*c);
  g_core.onByte('\n');
  poll();
}
// an input changes now (an interrupt delivers it at once on a captured pin, the loop reads it on the next poll otherwise)
static void setIn(uint8_t p, uint8_t l) {
  g_in[p] = l;
  if (g_cap[p]) g_core.onEdge(p, l, g_now);
  poll();
}
static uint8_t pinOf(const char* name) {
  uint8_t c = NOPIN;
  parsePin(name, c);
  return c;
}
static void take() { g_nlines = 0; }
static bool isTick(const char* s) { return s[0] == 'T' && s[1] == ' '; }
static bool has(const char* s) {
  for (int i = 0; i < g_nlines; i++) if (!strcmp(g_lines[i], s)) return true;
  return false;
}
static int count(const char* prefix) {
  int n = 0;
  for (int i = 0; i < g_nlines; i++) if (!strncmp(g_lines[i], prefix, strlen(prefix))) n++;
  return n;
}
static const char* first(const char* prefix) {
  for (int i = 0; i < g_nlines; i++) if (!strncmp(g_lines[i], prefix, strlen(prefix))) return g_lines[i];
  return "";
}
static const char* last(const char* prefix) {
  for (int i = g_nlines - 1; i >= 0; i--) if (!strncmp(g_lines[i], prefix, strlen(prefix))) return g_lines[i];
  return "";
}
static int indexOf(const char* s) {
  for (int i = 0; i < g_nlines; i++) if (!strcmp(g_lines[i], s)) return i;
  return -1;
}
// "prefix <t>"
static const char* at(const char* prefix, uint64_t t) {
  static char b[8][100];
  static int k = 0;
  char* o = b[k++ & 7];
  char n[24];
  fmtU64(t, n);
  snprintf(o, 100, "%s %s", prefix, n);
  return o;
}
#if defined(__AVR__)
static char g_join[256];
#else
static char g_join[4096];
#endif
static const char* join() {
  g_join[0] = 0;
  for (int i = 0; i < g_nlines; i++) {
    if (isTick(g_lines[i])) continue;
    if (strlen(g_join) + strlen(g_lines[i]) + 4 >= sizeof(g_join)) break;
    if (g_join[0]) strcat(g_join, " | ");
    strcat(g_join, g_lines[i]);
  }
  return g_join;
}

static int fails = 0, passes = 0;
static void check(const char* name, bool ok, const char* extra = "") {
  printf("%s %s%s%s\n", ok ? "ok  " : "FAIL", name, ok || !extra[0] ? "" : "  -- ", ok ? "" : extra);
  if (ok) passes++;
  else fails++;
}

// ---- the layout the tests use, per board ----
// beams: [lane][role] (0 = not fitted); outputs: [lane][role]
#if defined(STAGE_BOARD_UNO)
static const char* const IN_PINS[2][NROLES] = {{"A0", "A1", "D2", 0, "D4", 0, 0, 0, 0, "A2"}, {"A3", "A4", "D3", 0, 0, 0, 0, 0, 0, "A5"}};
static const char* const OUT_PINS[2][NROLES] = {{"Q0", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q16", "Q18"},
                                                {"Q8", "Q9", "Q10", "Q11", "Q12", "Q13", "Q14", "Q15", "Q17", "Q19"}};
static const char* BOARD = "uno";
#elif defined(STAGE_BOARD_ESP32)
static const char* const IN_PINS[2][NROLES] = {{"IO32", "IO33", "IO25", 0, "IO16", 0, 0, 0, 0, "IO26"}, {"IO27", "IO14", "IO13", 0, 0, 0, 0, 0, 0, "IO34"}};
static const char* const OUT_PINS[2][NROLES] = {{"Q0", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q16", "Q18"},
                                                {"Q8", "Q9", "Q10", "Q11", "Q12", "Q13", "Q14", "Q15", "Q17", "Q19"}};
static const char* BOARD = "esp32";
#else
// (the Mega: beams on fast pins, the 60 ft beam of lane L on a slow pin, D30, read in the loop; every output on its own pin)
static const char* const IN_PINS[2][NROLES] = {{"A8", "A9", "A10", 0, "D30", 0, 0, 0, 0, "A11"}, {"D50", "D51", "D52", 0, 0, 0, 0, 0, 0, "D53"}};
static const char* const OUT_PINS[2][NROLES] = {{"D32", "D33", "D34", "D35", "D36", "D37", "D38", "D39", "D40", "D41"},
                                                {"D22", "D23", "D24", "D25", "D26", "D27", "D28", "D29", "D42", "D43"}};
static const char* BOARD = "mega";
#endif
static const char* const LANE = "LR";
static const char* const INR[NROLES] = {"prestage", "stage", "start", "guard", "s60", "s330", "s660", "s1000", "trapIn", "finish"};
static const char* const OUTR[NROLES] = {"prestage", "stage", "amber1", "amber2", "amber3", "green", "red", "win", "power", "launch"};

static void layout() {
  char b[64];
  send("O stagefilter 100");  // (most tests are about something else: the staging beams as quick as the others; the filter has its own test)
  for (int l = 0; l < 2; l++)
    for (int r = 0; r < NROLES; r++) {
      if (IN_PINS[l][r]) { snprintf(b, sizeof(b), "IN %c %s %s", LANE[l], INR[r], IN_PINS[l][r]); send(b); }
      snprintf(b, sizeof(b), "OUT %c %s %s", LANE[l], OUTR[r], OUT_PINS[l][r]);
      send(b);
    }
}
static uint8_t inPin(int lane, int role) { return pinOf(IN_PINS[lane][role]); }
// the physical level of an output (a direct pin, or a bit of the chain while it is enabled)
static uint8_t outLevel(int lane, int role) {
  uint8_t c = pinOf(OUT_PINS[lane][role]);
  if (c & QBASE) { uint8_t q = (uint8_t)(c & 0x7F); return g_srOn ? (uint8_t)((g_sr[q >> 3] >> (q & 7)) & 1) : 0; }
  return g_out[c];
}
// the tree of a lane as 7 letters, prestage..red: "..A..G." style; '1' lit, '0' dark
static void bulbs(int lane, char* out) {
  for (int r = 0; r < NBULBS; r++) out[r] = (char)('0' + outLevel(lane, r));
  out[NBULBS] = 0;
}
static bool bulbsAre(int lane, const char* want) {
  char b[8];
  bulbs(lane, b);
  return !strcmp(b, want);
}
static const char* bulbStr(int lane) {
  static char b[2][8];
  bulbs(lane, b[lane]);
  return b[lane];
}
// a car on a beam (blocked) or off it, the sensor pulling the line low when blocked
static void beam(int lane, int role, bool blocked) { setIn(inPin(lane, role), blocked ? 0 : 1); }

static void suite() {
  resetInputs();
  char want[128];

  // ---- HELLO, an empty store, the state ----
  {
    boot();
    snprintf(want, sizeof(want), "HELLO SFSTAGE 1.2.1 1 %s lanes=2 pins=%d q=32 res=%d store=%s chk=1", BOARD, (int)NPINS, (int)RES_US, SFS_STORE);
    check("reset: HELLO SFSTAGE with the board and its capabilities first", g_nlines >= 1 && !strcmp(g_lines[0], want), join());
    check("reset: an empty store says so", has("I config empty"), join());
    poll();
    check("reset: then the state, all off", has("Q 0 0 0 i 0 0"), join());
    take();
    send("?");
    check("?: HELLO again and the state", g_nlines >= 2 && !strcmp(g_lines[0], want) && !strcmp(g_lines[1], "Q 0 0 0 i 0 0"), join());
    take();
    send("W 0");
    check("Q only on a change", count("Q ") == 0, join());
    check("the chain: the board's default number of 74HC595s", g_core.config().sr == SR_DEFAULT && g_srRegs == SR_DEFAULT);
    if (SR_DEFAULT) check("the chain: set up (outputs disabled) before its first image, then enabled", !strncmp(g_srLog, "S3 W", 4) && g_srOn, g_srLog);
  }

  // ---- configuration: IN / OUT / O, DUMP, SAVE, reset, FORGET ----
  {
    boot();
    layout();
    send("O glitch 150");
    send("O safe 2000");
    send("O launchmax 5000");
    send("IN L finish ");  // (too few fields)
    take();
    send("IN L finish x");
    send("IN X finish A0");
    send("IN L bogus A0");
    send("OUT L power -");
    send("OUT L power -");  // (unchanged: nothing)
    send("O glitch 10001");
    send("O nonsense 1");
    send("NOPE");
    send("P L 2");
    send("W LX");
    send("B L amber4 1");
    check("bad commands are refused with E", count("E ") == 9, join());
    check("...with their reason", has("E bad pin x") && has("E bad lane X") && has("E bad role bogus") && has("E unknown option nonsense") && has("E unknown command NOPE") &&
          has("E bad command: P <L|R|LR> <0|1>"), join());
    take();
    char b[64];
    snprintf(b, sizeof(b), "IN R stage %s", IN_PINS[0][1]);
    send(b);
    snprintf(b, sizeof(b), "E %s is in use", IN_PINS[0][1]);
    check("a pin in use by another function is refused", has(b), join());
    take();
    snprintf(b, sizeof(b), "OUT L power %s", OUT_PINS[0][8]);
    send(b);
    send("SAVE");
    check("SAVE: I saved", has("I saved"), join());
    boot(true);
    check("a saved configuration: no 'config empty' after reset", !has("I config empty"), join());
    poll();
    check("after HELLO the state of every fitted beam (BEAM)", count("BEAM ") == 9 && has("BEAM L stage c") && has("BEAM R finish c"), join());
    take();
    send("DUMP");
    runMs(20);
    snprintf(want, sizeof(want), "IN L prestage %s 0 0", IN_PINS[0][0]);
    bool a = has(want);
    snprintf(want, sizeof(want), "IN L finish %s 0 300", IN_PINS[0][9]);
    bool c = has(want);
    snprintf(want, sizeof(want), "OUT R green %s 0", OUT_PINS[1][5]);
    bool d = has(want);
    snprintf(want, sizeof(want), "O sr %d", (int)SR_DEFAULT);
    check("DUMP: 20 IN, 20 OUT, the options, D.", count("IN ") == 20 && count("OUT ") == 20 && a && c && d && has("IN L guard - 0 0") && has("O glitch 150") && has("O safe 2000") &&
          has("O launchmax 5000") && has("O stagebulbs 1") && has("O stagefilter 100") && has(want) && !strcmp(last(""), "D.") && g_nlines >= 46, join());
    check("the saved beams are set up at reset: inputs with pull-ups, captured on a fast pin", g_mode[inPin(0, 9)] == HWM_IN_PULLUP && g_cap[inPin(0, 9)] && g_cap[inPin(1, 1)]);
#if !defined(STAGE_BOARD_UNO) && !defined(STAGE_BOARD_ESP32)
    check("Mega: a beam on a slow pin (D30) is read in the loop, not captured", g_mode[30] == HWM_IN_PULLUP && !g_cap[30]);
    check("Mega: every output on its own pin, an output", g_mode[37] == HWM_OUT && g_mode[42] == HWM_OUT);
#endif
    take();
    send("FORGET");
    send("DUMP");
    runMs(20);
    check("FORGET: every function back to no pin, options back to their defaults (not saved)", has("I forgotten (not saved)") && has("IN L finish - 0 300") && has("O glitch 100") && has("O stagefilter 2000") &&
          g_mode[inPin(0, 9)] == HWM_IN && !g_cap[inPin(0, 9)], join());
    boot(true);
    check("...the saved configuration is still there after a reset", !has("I config empty"));
    g_cfg[10] ^= 0x55;  // (a damaged store)
    boot(true);
    check("a damaged store (checksum) is not used", has("I config empty"), join());
  }

  // ---- outputs: inactive before they become outputs; inverted outputs ----
  {
    boot();
    layout();
    char b[64];
    snprintf(b, sizeof(b), "OUT L red %s 1", OUT_PINS[0][6]);  // (an active-LOW red)
    send(b);
    send("SAVE");
    boot(true);
    uint8_t pw = pinOf(OUT_PINS[0][8]), rd = pinOf(OUT_PINS[0][6]);
    if (!(pw & QBASE)) {
      bool sawP = false, sawR = false, pOk = false, rOk = false, pOn = false;
      for (int i = 0; i < g_nwrites; i++) {
        if (g_writes[i].pin == pw && !sawP) { sawP = true; pOk = g_writes[i].level == 0 && g_writes[i].modeBefore != HWM_OUT; }
        if (g_writes[i].pin == rd && !sawR) { sawR = true; rOk = g_writes[i].level == 1 && g_writes[i].modeBefore != HWM_OUT; }
        if (g_writes[i].pin == pw && g_writes[i].level) pOn = true;
      }
      check("an output gets its inactive level before it becomes an output (lane power low; an inverted red high)", sawP && sawR && pOk && rOk);
      check("lane power is never switched on at reset", !pOn);
    } else {
      check("the chain: every bit inactive in the first image (an inverted red is 1), then enabled", g_srOn && g_sr[0] == (1 << 6) && g_sr[1] == 0 && g_sr[2] == 0, g_srLog);
    }
    check("an inverted output reads 1 when off", outLevel(0, 6) == 1);
    send("B L red 1");
    check("...and 0 when on", outLevel(0, 6) == 0);
    send("B L red 0");
  }

  // ---- the beams: every edge, the glitch filter, the lockout ----
  {
    boot();
    layout();
    take();
    uint8_t fin = inPin(0, 9);
    runTo(5000123);
    uint64_t t1 = g_now;
    setIn(fin, 0);
    runMs(0.2);
    check("a block: X with the interrupt's time (after the glitch time)", !strcmp(first("X "), at("X L finish b", t1)), join());
    take();
    runMs(2);
    uint64_t t2 = g_now;
    setIn(fin, 1);
    runMs(0.2);
    check("a clear: X ... c with its time", !strcmp(first("X "), at("X L finish c", t2)), join());
    take();
    runMs(50);  // a bounce within the lockout (300 ms after the block)
    setIn(fin, 0);
    runMs(1);
    setIn(fin, 1);
    runMs(1);
    check("lockout: a second block within 300 ms is not reported, nor its clear", count("X ") == 0, join());
    runTo(t1 + 400000);
    uint64_t t3 = g_now;
    setIn(fin, 0);
    runMs(1);
    check("...after the lockout the next block counts", !strcmp(first("X "), at("X L finish b", t3)), join());
    setIn(fin, 1);
    runMs(1);
    take();
    // the glitch filter (100 us): a spike of 50 us is nothing; a dip of 50 us during a block is nothing
    uint8_t st = inPin(1, 1);
    setIn(st, 0);
    g_now += 50;
    setIn(st, 1);
    runMs(1);
    check("glitch: a 50 us spike is not an edge", count("X ") == 0, join());
    uint64_t t4 = g_now;
    setIn(st, 0);
    runMs(1);
    g_now += 10;
    setIn(st, 1);
    g_now += 50;
    setIn(st, 0);
    runMs(1);
    check("glitch: a 50 us dip in a block is not a clear; the block has its first edge's time", count("X ") == 1 && !strcmp(first("X "), at("X R stage b", t4)), join());
    take();
    // a change that ends before the loop looked, but lasted long enough, still counts (with its own time)
    uint64_t t5 = g_now;
    g_in[st] = 1;
    g_core.onEdge(st, 1, g_now);
    g_now += 150;
    g_in[st] = 0;
    g_core.onEdge(st, 0, g_now);
    g_in[st] = 1;
    g_core.onEdge(st, 1, g_now + 20);  // (and a spike back of 20 us)
    g_now += 20;
    runMs(1);
    check("an edge drained late that lasted the glitch time counts with its time", !strcmp(first("X "), at("X R stage c", t5)) && count("X ") == 1, join());
    take();
    send("O stagefilter 0");
    uint64_t t6 = g_now;
    setIn(st, 0);
    check("a filter of 0: the edge counts at once", !strcmp(first("X "), at("X R stage b", t6)), join());
    setIn(st, 1);
    send("O stagefilter 100");
    take();
    // the lockout of a beam is its own: IN ... <lockoutMs>
    char b[64];
    snprintf(b, sizeof(b), "IN L finish %s 0 0", IN_PINS[0][9]);
    send(b);
    runMs(500);
    setIn(fin, 0);
    runMs(1);
    setIn(fin, 1);
    runMs(5);
    setIn(fin, 0);
    runMs(1);
    setIn(fin, 1);
    runMs(1);
    check("IN ... 0: no lockout, every block counts", count("X L finish b") == 2 && count("X L finish c") == 2, join());
#if !defined(STAGE_BOARD_UNO) && !defined(STAGE_BOARD_ESP32)
    take();
    runTo(9000000);
    uint64_t t7 = g_now;
    setIn(30, 0);
    runMs(1);
    check("Mega: a beam on a slow pin is read by the loop (its time: the poll that saw it)", !strcmp(first("X "), at("X L s60 b", t7)), join());
    setIn(30, 1);
    runMs(1);
#endif
  }

  // ---- 64-bit times: past 71.6 minutes (2^32 us) ----
  {
    boot(false, 5000000000ULL);
    layout();
    take();
    runTo(5000000123ULL);
    setIn(inPin(0, 9), 0);
    runMs(0.2);
    check("a time past 2^32 us is sent in full", !strcmp(first("X "), "X L finish b 5000000123"), join());
    setIn(inPin(0, 9), 1);
  }

  // ---- the staging bulbs follow the beams ----
  {
    boot();
    layout();
    beam(0, 0, true);
    runMs(1);
    check("prestage beam blocked: the prestage bulb of the lane", bulbsAre(0, "1000000") && bulbsAre(1, "0000000"), bulbStr(0));
    beam(0, 1, true);
    runMs(1);
    check("stage beam blocked: both staging bulbs", bulbsAre(0, "1100000"), bulbStr(0));
    send("O stagebulbs 0");
    check("O stagebulbs 0: the board leaves them to the PC", bulbsAre(0, "0000000"), bulbStr(0));
    send("B L stage 1");
    check("B: the PC lights a bulb", bulbsAre(0, "0100000"), bulbStr(0));
    send("B LR prestage 1");
    check("B LR: on both lanes", bulbsAre(0, "1100000") && bulbsAre(1, "1000000"));
    send("TREE CLEAR");
    send("O stagebulbs 1");
    beam(0, 0, false);
    beam(0, 1, false);
    runMs(1);
    check("TREE CLEAR puts the PC's bulbs out", bulbsAre(0, "0000000") && bulbsAre(1, "0000000"));
  }

  // ---- the full tree: one amber after another, 500 ms apart, then green ----
  {
    boot();
    layout();
    beam(0, 0, true);
    beam(0, 1, true);
    beam(1, 0, true);
    beam(1, 1, true);
    runTo(2000000);
    take();
    uint64_t t0 = g_now;
    send("TREE full 500 400 0 0 0");
    check("TREE: TS with the board's start time", !strcmp(first("TS "), at("TS", t0)) && has("Q 0 0 0 r 0 0"), join());
    check("amber 1 at once (both lanes)", bulbsAre(0, "1110000") && bulbsAre(1, "1110000"), bulbStr(0));
    runTo(t0 + 498000);  // (from 1.5 ms before a step the board waits for it in a tight loop)
    check("...still amber 1 at 498 ms", bulbsAre(0, "1110000"), bulbStr(0));
    runTo(t0 + 500100);
    check("amber 2 at 500 ms, amber 1 out", bulbsAre(0, "1101000"), bulbStr(0));
    runTo(t0 + 1000100);
    check("amber 3 at 1000 ms", bulbsAre(0, "1100100"), bulbStr(0));
    take();
    runTo(t0 + 1498000);
    check("no green yet at 1498 ms", count("G ") == 0 && bulbsAre(0, "1100100"), join());
    runTo(t0 + 1500100);
    check("green at 1500 ms, amber 3 out", bulbsAre(0, "1100010") && bulbsAre(1, "1100010"), bulbStr(0));
    check("G per lane with the time the green was switched (within 2 us of its time)", !strcmp(first("G L"), at("G L", t0 + 1500001)) && !strcmp(first("G R"), at("G R", t0 + 1500001)), join());
    check("tree done when both lanes are green", has("Q 0 0 0 d 0 0") && g_core.treeState() == 'd', join());
    take();
    beam(0, 1, false);  // lane L leaves after its green: not a red light
    runMs(1);
    check("a leave after the green is no red light", count("RL ") == 0 && has(at("X L stage c", t0 + 1500100)), join());
    runMs(3000);
    check("the green stays lit until TREE CLEAR", bulbsAre(1, "1100010"), bulbStr(1));
    send("TREE CLEAR");
    check("TREE CLEAR: tree idle, ambers and greens out", bulbsAre(1, "1100000") && has("Q 0 0 0 i 0 0"), join());
    beam(0, 0, false);
    beam(1, 0, false);
    beam(1, 1, false);
  }

  // ---- ambers that stay lit; the pro tree; handicap offsets; a lane not in the run ----
  {
    boot();
    layout();
    runTo(1000000);
    uint64_t t0 = g_now;
    send("TREE full 500 400 0 - 1");
    runTo(t0 + 1000100);
    check("ambersStayLit 1: the ambers add up", bulbsAre(0, "0011100"), bulbStr(0));
    check("a lane not in the run ('-') stays dark", bulbsAre(1, "0000000"), bulbStr(1));
    take();
    runTo(t0 + 1500100);
    check("...and all go out with the green", bulbsAre(0, "0000010") && count("G ") == 1 && !strcmp(first("G "), at("G L", t0 + 1500001)), join());
    send("TREE CLEAR");
    runTo(3000000);
    t0 = g_now;
    take();
    send("TREE pro 500 400 0 0 0");
    check("pro: the three ambers at once", bulbsAre(0, "0011100") && bulbsAre(1, "0011100"), bulbStr(0));
    runTo(t0 + 398000);
    check("...for 400 ms", bulbsAre(0, "0011100") && count("G ") == 0, bulbStr(0));
    runTo(t0 + 400100);
    check("pro: green at 400 ms, the ambers out", bulbsAre(0, "0000010") && !strcmp(first("G L"), at("G L", t0 + 400001)), join());
    send("TREE CLEAR");
    runTo(5000000);
    t0 = g_now;
    take();
    send("TREE pro 500 400 0 312500 0");  // (lane R a 0.3125 s handicap: it starts later)
    runTo(t0 + 400100);
    check("handicap: lane L green at 400 ms, lane R still amber", bulbsAre(0, "0000010") && bulbsAre(1, "0011100"), bulbStr(1));
    runTo(t0 + 712600);
    check("handicap: lane R green 312.5 ms later", bulbsAre(1, "0000010") && !strcmp(first("G R"), at("G R", t0 + 712501)) && !strcmp(first("G L"), at("G L", t0 + 400001)), join());
    send("TREE CLEAR");
    take();
    runTo(7000000);
    t0 = g_now;
    send("TREE full 500 400 250000 0 0");
    runTo(t0 + 100);
    check("handicap on the full tree: lane L dark until its offset, lane R amber 1", bulbsAre(0, "0000000") && bulbsAre(1, "0010000"), bulbStr(0));
    runTo(t0 + 250100);
    check("...lane L amber 1 at 250 ms", bulbsAre(0, "0010000"), bulbStr(0));
    runTo(t0 + 1750100);
    check("...lane L green at 1750 ms, lane R at 1500 ms", !strcmp(first("G R"), at("G R", t0 + 1500001)) && !strcmp(first("G L"), at("G L", t0 + 1750001)), join());
    send("TREE CLEAR");
  }

  // ---- red light: leaving before the green ----
  {
    boot();
    layout();
    beam(0, 1, true);
    beam(1, 1, true);
    runTo(2000000);
    uint64_t t0 = g_now;
    send("TREE full 500 400 0 0 0");
    runTo(t0 + 1200000);
    take();
    uint64_t tl = g_now;
    beam(0, 1, false);  // lane L leaves the stage beam during amber 3
    runMs(0.3);
    int ix = indexOf(at("X L stage c", tl)), ir = indexOf(at("RL L", tl));
    check("a leave before the green: X, then RL with the leave time", ix >= 0 && ir > ix, join());
    check("red light: only the red bulb of that lane burns", bulbsAre(0, "0000001") && bulbsAre(1, "0100100"), bulbStr(0));
    take();
    runTo(t0 + 1500100);
    check("the other lane still gets its green; the red lane never does", count("G ") == 1 && !strcmp(first("G "), at("G R", t0 + 1500001)) && bulbsAre(0, "0000001"), join());
    check("tree done (one green, one red)", g_core.treeState() == 'd');
    send("TREE CLEAR");
    check("TREE CLEAR puts the red out", bulbsAre(0, "0000000"), bulbStr(0));
    // the start beam as the leave beam (leave t): a block of the start beam before the green
    beam(1, 1, false);
    beam(0, 1, true);
    runTo(5000000);
    t0 = g_now;
    send("TREE pro 500 400 0 0 0 t");
    runMs(100);
    take();
    beam(0, 1, false);  // (leaving the stage beam is not the leave here)
    runMs(1);
    check("leave t: a stage clear is no red light", count("RL ") == 0, join());
    uint64_t ts = g_now;
    beam(0, 2, true);
    runMs(1);
    check("leave t: the start beam's block before the green is", !strcmp(first("RL "), at("RL L", ts)), join());
    beam(0, 2, false);
    send("TREE ABORT");
    check("TREE ABORT: TA, the tree stops, the red stays", !strcmp(first("TA "), at("TA", g_now)) && g_core.treeState() == 'i' && bulbsAre(0, "0000001") && bulbsAre(1, "0000000"), join());
    take();
    send("TREE ABORT");
    check("TREE ABORT when nothing runs: no TA", count("TA ") == 0, join());
    send("TREE CLEAR");
    // an edge that happened before the tree started is never a red light
    beam(0, 1, true);
    runMs(5);
    take();
    uint64_t tb = g_now;
    g_in[inPin(0, 1)] = 1;
    if (g_cap[inPin(0, 1)]) g_core.onEdge(inPin(0, 1), 1, tb);  // (the clear is in the capture buffer...)
    g_now += 20;
    send("TREE full 500 400 0 0 0");  // (...when the tree starts)
    runMs(1);
    check("a leave timestamped before the tree started is no red light", count("RL ") == 0 && has(at("X L stage c", tb)), join());
    send("TREE ABORT");
    send("TREE CLEAR");
  }

  // ---- both lanes red: TS is all the app has to time them, on a tree that runs across the 32-bit wrap of micros() ----
  {
    boot(false, 4294000000ULL);
    layout();
    beam(0, 1, true);
    beam(1, 1, true);
    runMs(5);
    uint64_t t0 = g_now;
    take();
    send("TREE full 500 400 0 250000 0 s LR LR");
    check("both red: TS gives the start of the tree", !strcmp(first("TS "), at("TS", t0)), join());
    runTo(t0 + 1400000);
    uint64_t tl = g_now;
    beam(0, 1, false);
    runTo(t0 + 1700000);
    uint64_t tr = g_now;
    beam(1, 1, false);
    runTo(t0 + 2500000);
    check("both red across 2^32 us: RL per lane with the full time, no G at all", tr > 0xFFFFFFFFULL && has(at("RL L", tl)) && has(at("RL R", tr)) && count("G ") == 0, join());
    check("both red: tree done, both reds, no launch relay, no power", g_core.treeState() == 'd' && bulbsAre(0, "0000001") && bulbsAre(1, "0000001") && !outLevel(0, 9) && !outLevel(1, 9) &&
          !outLevel(0, 8) && !outLevel(1, 8), join());
    send("TREE CLEAR");
  }
  {
    // (the wrap between the launch relay's start and its end)
    boot(false, 4294967296ULL - 500000);
    layout();
    send("O launchmax 1000");
    send("LAUNCH L 1");
    runMs(900);
    check("launchmax across 2^32 us: still on at 0.9 s", outLevel(0, 9) == 1);
    runMs(200);
    check("...off after 1 s", outLevel(0, 9) == 0);
    ClockExt c = {0, 0};
    uint64_t a = c.extend(0xFFFFFFF0UL), b = c.extend(0x10UL);
    check("the 64-bit clock over a wrap of micros(), and an edge from before it", b - a == 0x20 && extendFrom(b, 0xFFFFFFF8UL) == a + 8);
  }

  // ---- a leave in the last moment before a green both lanes share ----
  {
    boot();
    layout();
    beam(0, 1, true);
    beam(1, 1, true);
    runTo(1000000);
    uint64_t t0 = g_now;
    send("TREE pro 500 400 0 0 0 s LR LR");
    runTo(t0 + 398400);
    take();
    // the car leaves 1 ms before the green, while the loop waits for the step: the edge is handed over after the green
    uint64_t tl = t0 + 399000;
    runTo(t0 + 400000);
    check("the tree is done, both green", g_core.treeState() == 'd' && count("G ") == 2 && outLevel(0, 9) == 1, join());
    g_in[inPin(0, 1)] = 1;
    g_core.onEdge(inPin(0, 1), 1, tl);
    runMs(1);
    check("a leave just before the green, seen after it, is a red light", has(at("RL L", tl)) && bulbsAre(0, "0000001"), join());
    check("...its launch relay and power go off again, the other lane runs on", !outLevel(0, 9) && !outLevel(0, 8) && outLevel(1, 9) && outLevel(1, 8) && bulbsAre(1, "0100010"), bulbStr(1));
    take();
    beam(1, 1, false);
    runMs(1);
    check("a leave after the green stays none", count("RL ") == 0, join());
    send("TREE CLEAR");
  }

  // ---- lost edges, a full queue ----
  {
    boot();
    layout();
    beam(0, 1, true);
    runMs(5);
    take();
    g_in[inPin(0, 1)] = 1;  // (the clear did not fit in the capture buffer)
    runMs(50);
    check("a lost edge: the beam still reads blocked", g_core.beamBlocked(0, 1) && count("X ") == 0, join());
    g_core.captureLost();
    runMs(1);
    check("after lost edges the pins are read again", !g_core.beamBlocked(0, 1) && has("E capture buffer full: edges lost") && count("X L stage c") == 1, join());
    // nothing goes out for a while: the state and HELLO are kept until there is room
    runMs(300);
    g_txFree = 0;
    for (int i = 0; i < 600; i++) send("!");  // (more than the queue of any board holds)
    send("P L 1");
    send("?");
    take();
    g_txFree = 63;
    runMs(5);
    check("a full queue: the Q line and HELLO come when there is room", has("Q L 0 0 i 0 0") && count("HELLO ") == 1 && count("BEAM ") == 9, join());
    send("TREE pro 500 400 0 0 0");
    take();
    send("SAVE");
    check("SAVE is refused while the tree runs (an EEPROM write stops the loop)", has("E refused: tree running") && !has("I saved"), join());
    send("TREE ABORT");
  }

  // ---- TREE: bad parameters, refusals ----
  {
    boot();
    layout();
    take();
    send("TREE");
    send("TREE slow 500 400 0 0 0");
    send("TREE full 50 400 0 0 0");
    send("TREE full 500 0 0 0 0");  // (full: the pro delay may be anything up to 10 s)
    send("TREE ABORT");
    send("TREE pro 500 50 0 0 0");
    send("TREE pro 500 400 - - 0");
    send("TREE pro 500 400 0 60000001 0");
    send("TREE pro 500 400 0 0 2");
    send("TREE pro 500 400 0 0 0 x");
    send("TREE pro 500 400 0 0 0 s LX");
    check("TREE: bad parameters are refused with E, a good full tree starts", count("E ") == 9 && count("TS ") == 1 && has("E bad tree mode slow") && has("E bad amberMs 50") &&
          has("E bad proDelayMs 50") && has("E bad command: no lane in the run") && has("E bad offset 60000001") && has("E bad ambersStayLit 2") && has("E bad leave x") &&
          has("E bad launch LX"), join());
    take();
    send("TREE pro 500 400 0 0 0");
    send("TREE pro 500 400 0 0 0");
    send("TEST BULBS 500");
    char b[64];
    snprintf(b, sizeof(b), "OUT L win %s", OUT_PINS[0][7]);
    send(b);
    send("IN L guard -");
    check("while the tree runs: a second TREE, tests and pin changes are refused", has("E refused: tree running, send TREE ABORT first") && count("E refused: tree running") == 4 && count("TS ") == 1,
          join());
    send("TREE ABORT");
  }

  // ---- launch relays, power at green, lane power, win lights ----
  {
    boot();
    layout();
    send("P LR 1");
    check("P LR 1: lane power on both lanes", outLevel(0, 8) == 1 && outLevel(1, 8) == 1 && has("Q LR 0 0 i 0 0"), join());
    runTo(1000000);
    uint64_t t0 = g_now;
    take();
    send("TREE pro 500 400 0 0 0 s L R");  // (launch relay on lane L, power at green on lane R)
    check("power at green: that lane's power off when the tree starts", outLevel(1, 8) == 0 && outLevel(0, 8) == 1, join());
    runTo(t0 + 400100);
    check("at the green: lane L's launch relay pulls in, lane R's power comes on", outLevel(0, 9) == 1 && outLevel(1, 9) == 0 && outLevel(1, 8) == 1 && has("Q LR L 0 d 0 0"), join());
    beam(0, 9, true);
    runMs(1);
    check("the launch relay lets go at the finish line", outLevel(0, 9) == 0, join());
    beam(0, 9, false);
    send("TREE CLEAR");
    send("O launchmax 1000");
    send("LAUNCH R 1");
    check("LAUNCH R 1: the launch relay by hand", outLevel(1, 9) == 1);
    runMs(1100);
    check("...lets go after launchmax", outLevel(1, 9) == 0);
    send("LAUNCH LR 1");
    send("LAUNCH L 0");
    check("LAUNCH L 0", outLevel(0, 9) == 0 && outLevel(1, 9) == 1);
    send("LAUNCH R 0");
    send("W R");
    check("W R: the win light of lane R", outLevel(1, 7) == 1 && outLevel(0, 7) == 0);
    take();
    send("W 0");
    check("W 0: win lights off", outLevel(1, 7) == 0 && has("Q LR 0 0 i 0 0"), join());
    send("P L 0");
    check("P L 0", outLevel(0, 8) == 0 && outLevel(1, 8) == 1);
    // a red light with power at green: the power never comes
    send("P R 0");
    beam(1, 1, true);
    runTo(5000000);
    t0 = g_now;
    send("TREE pro 500 400 0 0 0 s 0 R");
    runMs(100);
    beam(1, 1, false);
    runTo(t0 + 500000);
    check("power at green and a red light: that lane's power stays off", outLevel(1, 8) == 0 && bulbsAre(1, "0000001"), bulbStr(1));
    send("TREE CLEAR");
  }

  // ---- tests: bulbs, one output, a free pin ----
  {
    boot();
    layout();
    take();
    send("TEST BULBS 500");
    check("TEST BULBS: every bulb and both win lights, not the relays", bulbsAre(0, "1111111") && bulbsAre(1, "1111111") && outLevel(0, 7) && outLevel(1, 7) && !outLevel(0, 8) && !outLevel(0, 9) &&
          has("Q 0 0 0 i 0 1"), join());
    runMs(510);
    check("...for its time", bulbsAre(0, "0000000") && !outLevel(0, 7) && has("Q 0 0 0 i 0 0"), join());
    send("TEST R power 100");
    check("TEST R power: that output only", outLevel(1, 8) == 1 && outLevel(0, 8) == 0);
    send("TEST OFF");
    check("TEST OFF ends it", outLevel(1, 8) == 0);
    take();
    char b[64];
    snprintf(b, sizeof(b), "TEST PIN %s 100", IN_PINS[0][1]);
    send(b);
    snprintf(b, sizeof(b), "E %s is a beam: not tested", IN_PINS[0][1]);
    check("TEST PIN on a beam is refused", has(b), join());
#if defined(STAGE_BOARD_UNO) || defined(STAGE_BOARD_ESP32)
    send("TEST PIN Q23 100");
    check("TEST PIN on a chain bit with no function: on for the test", g_srOn && (g_sr[2] & 0x80));
    runMs(110);
    check("...off after", !(g_sr[2] & 0x80));
    send("TEST PIN Q24 100");
    check("TEST PIN past the chain is refused", has("E Q24 is not on the 74HC595 chain (O sr)"), join());
#else
    send("TEST PIN D5 100");
    check("TEST PIN on a free pin: an output for the test, driven high", g_mode[5] == HWM_OUT && g_out[5] == 1);
    runMs(110);
    check("...then a plain input again", g_mode[5] == HWM_IN && g_out[5] == 0);
    send("TEST PIN D13 100");
    check("TEST PIN D13 is refused (the bootloader blinks it)", has("E D13 cannot be an output"), join());
#endif
    send("TEST PIN Q0 100");  // (a chain bit with a function: that function)
  }

  // ---- finder mode ----
  {
    boot();
    layout();
    take();
#if defined(STAGE_BOARD_UNO)
    uint8_t fp = 5;  // D5
    const char* fpn = "F D5 0";
#elif defined(STAGE_BOARD_ESP32)
    uint8_t fp = 17;
    const char* fpn = "F IO17 0";
#else
    uint8_t fp = 5;
    const char* fpn = "F D5 0";
#endif
    send("F 1");
    check("F 1: a free pin gets its pull-up while the finder listens", g_mode[fp] == HWM_IN_PULLUP);
    g_in[fp] = 0;
    runMs(5);
    check("F 1: a pin that changes is reported", has(fpn), join());
    g_in[fp] = 1;
    runMs(5);
    send("F 0");
    check("F 0: the free pin is a plain input again", g_mode[fp] == HWM_IN);
    take();
    g_in[fp] = 0;
    runMs(5);
    check("F 0: nothing reported", count("F ") == 0, join());
    g_in[fp] = 1;
  }

  // ---- the keep-alive and the safe state ----
  {
    boot();
    layout();
    runMs(5000);
    take();
    check("no safe state before the first keep-alive", !g_core.isSafe());
    send("O safe 2000");
    send("!");
    check("!: K", has("K"), join());
    send("P LR 1");
    beam(0, 1, true);
    beam(1, 1, true);
    runMs(10);
    uint64_t t0 = g_now;
    send("TREE full 1000 400 0 0 0");  // (green at 3 s: still running when the safe state comes after 2 s)
    take();
    runTo(t0 + 1980000);
    check("no safe state while the keep-alive is younger than O safe", !g_core.isSafe() && count("S ") == 0, join());
    runTo(t0 + 2000100);
    check("no keep-alive for 2 s: S 1, the tree stopped (TA), power off, both reds", has("S 1") && count("TA ") == 1 && g_core.isSafe() && outLevel(0, 8) == 0 && outLevel(1, 8) == 0 &&
          bulbsAre(0, "0100001") && bulbsAre(1, "0100001") && has("Q 0 0 0 i 1 0"), join());
    take();
    send("P L 1");
    send("LAUNCH L 1");
    send("TREE full 500 400 0 0 0");
    send("TEST L power 100");
    check("in the safe state: power, launch, a tree and relay tests are refused", count("E refused: safe state") == 4 && outLevel(0, 8) == 0, join());
    send("TEST BULBS 100");
    check("...a bulb test is allowed", has("Q 0 0 0 i 1 1"), join());
    send("TEST OFF");
    take();
    send("!");
    check("the next keep-alive ends it: S 0, K, reds out, power stays off until asked", has("S 0") && has("K") && !g_core.isSafe() && bulbsAre(0, "0100000") && outLevel(0, 8) == 0, join());
    send("O safe 0");
    take();
    runMs(10000);
    check("O safe 0: never safe", !g_core.isSafe() && count("S ") == 0, join());
    beam(0, 1, false);
    beam(1, 1, false);
  }

  {
    boot();
    layout();
    send("!");
    send("B LR green 1");
    check("the app lights a green", bulbsAre(0, "0000010"), bulbStr(0));
    runMs(3100);
    check("the safe state puts it out", g_core.isSafe() && bulbsAre(0, "0000001") && bulbsAre(1, "0000001"), bulbStr(0));
    send("!");
    check("...and it does not come back by itself", bulbsAre(0, "0000000") && bulbsAre(1, "0000000"), bulbStr(0));
  }

  // ---- the line in: long lines, noise, case, fields ----
  {
    boot();
    take();
    char lng[100];
    memset(lng, 'x', 80);
    lng[80] = 0;
    send(lng);
    check("a line too long is thrown away whole", has("E line too long") && count("E ") == 1, join());
    take();
    g_core.onByte(0);
    g_core.onByte((char)0xFF);
    send("w l");
    check("control bytes are dropped; commands and lanes in any case", count("E ") == 0 && has("Q 0 0 L i 0 0"), join());
    take();
    send("TREE pro 500 400 0 0 0 s 0 0 extra more");
    check("too many fields", has("E too many fields"), join());
    take();
    send("   ");
    send("");
    check("an empty line is nothing", g_nlines == 0 || count("E ") == 0, join());
  }

  // ---- the clock tick ----
  {
    boot();
    take();
    runMs(1000);
    int n = 0;
    for (int i = 0; i < g_nlines; i++) if (isTick(g_lines[i])) n++;
    check("T every 250 ms", n == 4 && !strcmp(first("T "), at("T", 250000)), first("T "));
    g_txFree = 10;
    take();
    runMs(500);
    check("no tick while the serial port has no room (it would arrive late)", count("T ") == 0);
    g_txFree = 63;
    runMs(1);
    check("...the tick comes once there is room", count("T ") == 1);
  }

  // ---- the staging filter, the check behind every line, AGAIN, a beam that keeps switching ----
  {
    boot();
    layout();
    send("O stagefilter 2000");
    beam(0, 0, true);
    beam(0, 1, true);
    runMs(5);
    take();
    send("TREE pro 500 400 0 - 0 s");
    runMs(100);
    beam(0, 1, false);  // (a flicker of 1 ms while the car stands there)
    runMs(1);
    beam(0, 1, true);
    runMs(20);
    check("staging filter: a flicker of 1 ms before the green is no red light", count("RL ") == 0 && count("X L stage") == 0, join());
    uint64_t t = g_now;
    beam(0, 1, false);
    runMs(3);
    check("staging filter: a car that really leaves is a red light, at the moment it left", has(at("X L stage c", t)) && has(at("RL L", t)), join());
    take();
    uint64_t t2 = g_now;
    beam(0, 9, true);
    runMs(1);
    beam(0, 9, false);
    runMs(1);
    check("staging filter: the finish keeps its own, short filter (a pass of 1 ms counts)", has(at("X L finish b", t2)), join());

    take();
    send("AGAIN");
    runMs(5);
    check("AGAIN: the last events once more, oldest first, with their own times", has(at("RL L", t)) && has(at("X L finish b", t2)) && count("TS ") == 1 &&
          indexOf(at("RL L", t)) < indexOf(at("X L finish b", t2)), join());
    check("AGAIN: each once, then the state and A. as its end", count("X L finish b") == 1 && count("Q ") == 1 && count("A.") == 1 && !strcmp(last(""), "A."), join());

    take();
    send("AGAIN");
    uint64_t t9 = g_now;
    beam(1, 0, true);  // (something happens while the answer goes out)
    runMs(5);
    check("AGAIN: something that happens meanwhile makes it skip nothing", has(at("RL L", t)) && has(at("X L finish b", t2)) && has(at("X R prestage b", t9)), join());
    beam(1, 0, false);
    runMs(5);

    take();
    send("W L *00");
    check("a command with a wrong check is not done", has("E damaged command, not done") && count("Q ") == 0, join());
    take();
    char b[32] = "W L";
    snprintf(b + 3, 8, " *%02X", (unsigned)crc8("W L", 3));
    send(b);
    check("...with the right one it is", count("E ") == 0 && !strncmp(first("Q "), "Q 0 0 L", 7), join());
    send("W 0");
    check("...and without one too (typed by hand)", !strncmp(last("Q "), "Q 0 0 0", 7), join());

    take();
    uint8_t p = inPin(1, 9);
    for (int i = 0; i < 40; i++) { setIn(p, (uint8_t)(i & 1)); runMs(20); }  // (50 changes a second)
    check("noise: 12 changes per window is not noise", count("N ") == 0, join());
    for (int i = 0; i < 100; i++) { setIn(p, (uint8_t)(i & 1)); runMs(8); }
    check("noise: a beam that keeps switching is named, once", count("N ") == 1 && has("N R finish 1"), join());
    check("noise: at this rate it keeps its interrupt", pinFast(p) == (g_cap[p] != 0));
    for (int i = 0; i < 600; i++) { setIn(p, (uint8_t)(i & 1)); runMs(0.3); }
    check("noise: a flood loses its interrupt; the others keep theirs", !g_cap[p] && g_cap[inPin(0, 9)]);
    setIn(p, 1);
    take();
    runMs(600);
    check("noise: quiet again: said, and its interrupt is back", has("N R finish 0") && g_cap[p], join());
    // the queue is full while it starts: said when there is room again
    g_txFree = 0;
    send("DUMP");
    runMs(50);
    for (int i = 0; i < 20; i++) { beam(0, 0, true); runMs(4); beam(0, 0, false); runMs(4); }
    for (int i = 0; i < 100; i++) { setIn(p, (uint8_t)(i & 1)); beam(0, 0, (i & 1) != 0); runMs(8); }
    take();
    g_txFree = 63;
    for (int i = 0; i < 30; i++) { setIn(p, (uint8_t)(i & 1)); runMs(8); }
    check("noise: with a full queue it is said as soon as there is room, once", count("N R finish 1") == 1, join());
    setIn(p, 1);
    beam(0, 0, false);
    runMs(700);
    take();
    uint64_t t3 = g_now;
    beam(1, 9, true);
    runMs(1);
    check("...and the beam times as before", has(at("X R finish b", t3)), join());
  }
  {
    boot();
    layout();
    beam(0, 9, true);
    runMs(1);
    beam(0, 9, false);
    runMs(1);
    g_now += 40ULL * 60 * 1000000;
    runMs(1000);
    take();
    send("AGAIN");
    runMs(5);
    check("AGAIN: events of long ago are forgotten, not sent with a wrong time", count("X ") == 0 && count("A.") == 1, join());
  }
  check("every line has its number and a right check behind it", g_badTail == 0, g_lastRaw);
  check("the check: CRC-8 of \"123456789\" is F4 (as in the app)", crc8("123456789", 9) == 0xF4);
}

// ---- the boards' own pins ----
static void boardSuite() {
  resetInputs();
#if defined(STAGE_BOARD_UNO)
  boot();
  take();
  send("IN L stage D10");
  send("IN L stage D1");
  send("IN L stage A6");
  send("OUT L power D13");
  send("IN L stage Q3");
  send("OUT L green Q24");
  check("uno: the chain's pins (D9-D12), D1, A6, D13 for an output, Q on an input, Q24 are refused", count("E ") == 6 && has("E D10 drives the 74HC595 chain (O sr 0 frees it)") && has("E bad pin D1") &&
        has("E bad pin A6") && has("E D13 cannot be an output") && has("E Q3 is an output of the 74HC595 chain") && has("E Q24 is not on the 74HC595 chain (O sr)"), join());
  check("uno: every beam pin is captured (every pin has a pin-change interrupt)", sfs::pinFast(19) && sfs::pinFast(2));
  send("OUT L green Q5");
  take();
  send("O sr 0");
  check("uno: O sr 0 while a Q bit is in use is refused", has("E Q5 is in use: free it first"), "");
  send("OUT L green -");
  send("O sr 0");
  check("uno: O sr 0 frees the chain's pins", g_srRegs == 0 && g_mode[10] == HWM_IN);
  take();
  send("IN L stage D10");
  send("OUT L green Q0");
  check("uno: ...D10 may be a beam now, Q0 is not on a chain", count("E ") == 1 && has("E Q0 is not on the 74HC595 chain (O sr)"), "");
  send("IN L stage -");
  send("O sr 2");
  send("OUT L green Q15");
  send("B L green 1");
  check("uno: O sr 2, Q15 = bit 7 of the second register", g_srRegs == 2 && g_srOn && g_sr[1] == 0x80 && g_sr[0] == 0);
#elif defined(STAGE_BOARD_ESP32)
  boot();
  take();
  send("OUT L power IO34");
  send("IN L stage IO12");
  send("IN L stage IO0");
  send("IN L stage IO6");
  send("IN L stage IO15");
  send("IN L stage IO40");
  check("esp32: IO34 no output, IO0, IO6, IO40 no pin, IO12 and IO15 drive the chain", count("E ") == 6 && has("E IO34 cannot be an output") && has("E IO12 drives the 74HC595 chain (O sr 0 frees it)") &&
        has("E bad pin IO0") && has("E bad pin IO6") && has("E IO15 drives the 74HC595 chain (O sr 0 frees it)") && has("E bad pin IO40"), join());
  take();
  send("IN L stage GPIO33");
  send("IN L prestage d32");
  send("IN R finish G39");
  send("DUMP");
  runMs(20);
  check("esp32: GPIO33, d32, G39 are names of IO33, IO32, IO39", has("IN L stage IO33 0 0") && has("IN L prestage IO32 0 0") && has("IN R finish IO39 0 300"), "");
  check("esp32: every GPIO beam is captured", g_cap[33] && g_cap[39]);
  send("O sr 0");
  send("OUT L power IO12");
  check("esp32: with no chain IO12 may be an output", g_mode[12] == HWM_OUT);
  take();
  send("IN L start IO15");
  check("esp32: ...but IO15 (a strapping pin) never a beam", has("E IO15 cannot be an input"), join());
#else
  boot();
  take();
  send("IN L stage D0");
  send("IN L stage D54");
  send("IN L stage A16");
  send("OUT L power D13");
  send("OUT L power Q0");
  check("mega: D0, D54, A16, D13 for an output and Q0 without a chain are refused", count("E ") == 5 && has("E bad pin D0") && has("E bad pin D54") && has("E bad pin A16") && has("E D13 cannot be an output") &&
        has("E Q0 is not on the 74HC595 chain (O sr)"), "");
  check("mega: the fast pins", sfs::pinFast(62) && sfs::pinFast(2) && sfs::pinFast(53) && !sfs::pinFast(22) && !sfs::pinFast(4));
  send("O sr 1");
  send("OUT L power Q0");
  send("P L 1");
  check("mega: O sr 1 (D44-D47): the chain works on a Mega too", g_srRegs == 1 && g_srOn && g_sr[0] == 1);
  take();
  send("IN L stage D44");
  check("mega: ...and its pins are taken", has("E D44 drives the 74HC595 chain (O sr 0 frees it)"), "");
#endif
}

// the buttons (sketch 1.2)
static void buttonSuite() {
#if defined(STAGE_BOARD_ESP32)
  const char *ps = "IO25", *pc = "IO26", *pn = "IO27", *beam = "IO32";
#elif defined(STAGE_BOARD_UNO)
  const char *ps = "D8", *pc = "D2", *pn = "D3", *beam = "A1";
#else
  const char *ps = "D19", *pc = "D20", *pn = "D21", *beam = "A9";
#endif
  char cmd[64];
  uint8_t S = pinOf(ps), Cc = pinOf(pc), N = pinOf(pn);
  resetInputs();
  boot();
  snprintf(cmd, 64, "IN L stage %s", beam); send(cmd);
  take();
  snprintf(cmd, 64, "BTN stop %s", ps); send(cmd);
  snprintf(cmd, 64, "BTN callL %s", pc); send(cmd);
  snprintf(cmd, 64, "BTN next %s", pn); send(cmd);
  runMs(20);
  check("buttons: fitted, pulled up, nothing pressed", count("E ") == 0 && g_mode[S] == HWM_IN_PULLUP && !g_core.isStopped(), join());
  take();
  snprintf(cmd, 64, "BTN swap %s", ps); send(cmd);
  snprintf(cmd, 64, "BTN swap %s", beam); send(cmd);
  snprintf(cmd, 64, "IN R stage %s", ps); send(cmd);
  send("BTN swap Q0");
  send("BTN horn D5");
  snprintf(cmd, 64, "TEST PIN %s 100", ps); send(cmd);
  check("buttons: a pin has one job, no chain bit, no other names, no test", count("E ") == 6, join());
  // stop
  send("!");
  send("P LR 1");
  check("stop: the power is on before it", g_core.outOn(0, OUT_POWER) && g_core.outOn(1, OUT_POWER));
  send("TREE full 500 400 0 0 0 s LR 0");
  runMs(700);
  take();
  uint64_t t = g_now;
  setIn(S, 0);
  runMs(3);
  check("stop: a spike of 3 ms is no press", !g_core.isStopped());
  setIn(S, 1); runMs(2); setIn(S, 0);
  t = g_now;
  runMs(6);
  check("stop: power, launch and tree off within 6 ms, both reds on", g_core.isStopped() && !g_core.outOn(0, OUT_POWER) && !g_core.outOn(1, OUT_POWER) && g_core.treeState() == 'i' &&
        g_core.outOn(0, OUT_RED) && g_core.outOn(1, OUT_RED) && count("TA ") == 1 && has("H 1"), join());
  snprintf(cmd, 64, "C stop 1 %lu", (unsigned long)t);
  check("stop: reported with the time of the press", count("C stop 1 ") == 1, join());
  take();
  send("P LR 1"); send("LAUNCH L 1"); send("TREE pro 500 400 0 0 0"); send("TEST L power 200"); send("RESUME");
  check("stop: nothing goes on, and no resume while it is pressed", count("E refused: stop button") == 5 && has("E refused: stop button still pressed") && !g_core.outOn(0, OUT_POWER), join());
  setIn(S, 1); runMs(5); setIn(S, 0); runMs(3); setIn(S, 1);
  runMs(20);
  check("stop: a bounce is no release", count("C stop 0") == 0);
  runMs(20);
  check("stop: released, and still off", count("C stop 0") == 1 && g_core.isStopped(), join());
  take();
  send("RESUME");
  check("stop: RESUME, the power stays off until the app asks", has("H 0") && !g_core.isStopped() && !g_core.outOn(0, OUT_POWER), join());
  send("P L 1");
  check("stop: and then it works again", g_core.outOn(0, OUT_POWER));
  // the others
  take();
  setIn(Cc, 0); runMs(10); setIn(Cc, 1); runMs(40);
  setIn(N, 0); runMs(10);
  check("lane call and next: reported once each, nothing else happens", count("C callL 1 ") == 1 && count("C callL 0 ") == 1 && count("C next 1 ") == 1 && g_core.outOn(0, OUT_POWER), join());
  send("AGAIN"); runMs(20);
  check("buttons are among the last events", count("C callL 1 ") == 2, join());
  // saved, and there again after a reset; NC: a broken wire stops
  setIn(N, 1);
  runMs(40);
  snprintf(cmd, 64, "BTN stop %s 1", ps); send(cmd);
  runMs(10);
  check("stop with an NC contact: open is pressed", g_core.isStopped());
  setIn(S, 0); runMs(40); send("RESUME");
  check("stop with an NC contact: closed is released", !g_core.isStopped());
  send("SAVE");
  boot(true);
  take();
  send("DUMP"); runMs(200);
  snprintf(cmd, 64, "BTN stop %s 1", ps);
  check("buttons are saved", has(cmd) && has("BTN swap - 0") && count("BTN ") == 5 && has("D."), join());
  setIn(S, 1);
  boot(true);
  runMs(10);
  check("a stop button that is pressed at the start stops", g_core.isStopped());
  take();
  send("FORGET");
  send("P LR 1");
  check("FORGET does not end a stop; the button that was down counts as let go", g_core.isStopped() && has("E refused: stop button") && count("C stop 0") == 1 && !has("H 0"), join());
  take();
  send("?");
  runMs(50);
  check("...and HELLO is followed by it, also without a stop button", has("H 1"), join());
  send("RESUME");
  check("...RESUME ends it", !g_core.isStopped() && has("H 0"), join());
  // a board that was saved by 1.1: the pins stay, no buttons
  for (int i = 134; i < 142; i++) g_cfg[i] = 0xFF;
  boot(true);
  runMs(10);
  check("an update from sketch 1.1 keeps the pins", g_core.config().pin[IN_STAGE] == pinOf(beam) && !g_core.isStopped() && !has("I config empty"));
  boot(true);
  take();
  send("DUMP"); runMs(200);
  check("...and has no buttons yet", has("BTN stop - 0") && has("BTN next - 0"), join());
  resetInputs();
}

int main() {
  printf("SlotForge Stage core %s on %s\n", SFSTAGE_FW_VERSION, BOARD);
  suite();
  boardSuite();
  buttonSuite();
  printf("\n%s: %d passed, %d failed\n", fails ? "FAILED" : "all passed", passes, fails);
  return fails ? 1 : 0;
}
