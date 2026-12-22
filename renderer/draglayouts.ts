// The six ready-made race screens of SlotForge Stage (UI-SPEC WP3, approved mockup layouts.html): Practice, Match race, Bracket, Eliminations, the
// Driver tree screen for the start line and the Audience scoreboard for a big screen. Places are given in percent of the page (16:9). A race setup
// without a layout of its own shows the one that fits the part of the event that is on (forStep).
const DragLayoutsLib = (function (root: any) {
  // any: the page's window or Node's globalThis; Widgets is read from it by name
  const node = typeof module !== 'undefined';
  const W = () => (node ? require!('./widgets.js') : root.Widgets);
  type Row = [string, number, number, number, number, (number | null)?, Record<string, unknown>?, Record<string, unknown>?];
  const L = 0,
    R = 1;
  const off = { showTitle: false };
  const LIST: { id: string; name: string; note: string; theme: string; second?: boolean; rows: Row[] }[] = [
    {
      id: 'practice',
      name: 'Practice',
      note: 'Test & Tune: one or two cars, the slip of every pass, the tyre set and the conditions.',
      theme: '',
      rows: [
        ['drtree', 2, 2, 14, 70],
        ['drname', 18, 2, 39, 13, L],
        ['drrunbar', 18, 17, 39, 18, L, { racer: false }],
        ['drrt', 18, 37, 39, 13, L, { racer: false }],
        ['drname', 59, 2, 39, 13, R],
        ['drrunbar', 59, 17, 39, 18, R, { racer: false }],
        ['drrt', 59, 37, 39, 13, R, { racer: false }],
        ['drslip', 18, 52, 25, 46],
        ['drhist', 45, 52, 26, 46, L, { rows: 7 }],
        ['drtyre', 73, 52, 25, 22, L],
        ['drwx', 73, 76, 25, 22],
        ['drstaging', 2, 76, 14, 22]
      ]
    },
    {
      id: 'match',
      name: 'Match race',
      note: 'Heads-up: the tree in the middle, a column per lane, the margin and the strip.',
      theme: '',
      rows: [
        ['drround', 2, 2, 34.5, 9.5],
        ['drnext', 63.5, 2, 34.5, 9.5, null, { rows: 2 }],
        ['drname', 2, 13, 34.5, 11, L],
        ['drname', 63.5, 13, 34.5, 11, R],
        ['drboard', 2, 26, 34.5, 25, null, { lanes: 'L' }, off],
        ['drboard', 63.5, 26, 34.5, 25, null, { lanes: 'R' }, off],
        ['drrt', 2, 53, 17, 12, L, { racer: false }],
        ['drrt', 81, 53, 17, 12, R, { racer: false }],
        ['drwin', 19.8, 53, 16.7, 12, null, { lanes: 'L', word: false }, off],
        ['drwin', 63.5, 53, 16.7, 12, null, { lanes: 'R', word: false }, off],
        ['drrunbar', 2, 67, 34.5, 12, L, { racer: false }, off],
        ['drrunbar', 63.5, 67, 34.5, 12, R, { racer: false }, off],
        ['drtree', 38.5, 2, 23, 63],
        ['drmov', 38.5, 67, 23, 12, null, { why: 'badge' }],
        ['drstrip', 2, 81, 96, 17]
      ]
    },
    {
      id: 'bracket',
      name: 'Bracket',
      note: 'Dial-ins: a tree per lane for the handicap start, ET vs dial-in, breakout calls.',
      theme: 'endurance',
      rows: [
        ['drround', 2, 2, 40, 10],
        ['drnext', 58, 2, 40, 10, null, { rows: 2 }],
        ['drtree', 2, 14, 18, 60, null, { lanes: 'L' }],
        ['drtree', 80, 14, 18, 60, null, { lanes: 'R' }],
        ['drdial', 22, 14, 27, 18, L],
        ['drdial', 51, 14, 27, 18, R],
        ['drrt', 22, 34, 27, 18, L, { racer: false }],
        ['drrt', 51, 34, 27, 18, R, { racer: false }],
        ['drpair', 22, 54, 56, 20, null, { splits: false }],
        ['drfoul', 2, 77, 60, 20, null, { empty: 'clear' }],
        ['drmov', 64, 77, 34, 20]
      ]
    },
    {
      id: 'eliminations',
      name: 'Eliminations',
      note: "Race day: the ladder board, the pair on the strip, next pairs and the round's low ET.",
      theme: 'nightrace',
      rows: [
        ['drround', 2, 2, 30, 10],
        ['drlow', 34, 2, 32, 10, null, { show: 'lowRound' }],
        ['drnext', 68, 2, 30, 10, null, { rows: 2, names: 'short' }],
        ['drladder', 2, 14, 60, 60],
        ['drpair', 64, 14, 34, 28],
        ['drboard', 64, 44, 34, 30],
        ['drfeed', 2, 77, 47, 20, null, { rows: 4 }],
        ['drstrip', 51, 77, 47, 20]
      ]
    },
    {
      id: 'drivertree',
      name: 'Driver tree screen',
      note: 'For a screen at the start line: a big tree with the left lane on the left, as the racers stand, the staging lights, the RT.',
      theme: '',
      second: true,
      rows: [
        ['drtree', 30, 3, 40, 94, null, {}, off],
        ['drname', 2, 3, 26, 30, L],
        ['drname', 72, 3, 26, 30, R],
        ['drstaging', 2, 36, 26, 28, null, { lanes: 'L' }],
        ['drstaging', 72, 36, 26, 28, null, { lanes: 'R' }],
        ['drrt', 2, 67, 26, 30, L, { racer: false }],
        ['drrt', 72, 67, 26, 30, R, { racer: false }]
      ]
    },
    {
      id: 'audience',
      name: 'Audience scoreboard',
      note: 'For a big screen in the room: large figures, the run feed, the low ET and the next pair.',
      theme: 'grandprix',
      second: true,
      rows: [
        ['drround', 2, 2.5, 30, 12],
        ['drlow', 34, 2.5, 32, 12, null, { show: 'lowRound' }],
        ['drnext', 68, 2.5, 30, 12, null, { rows: 2, names: 'short' }],
        ['drboard', 2, 16.5, 96, 54, null, {}, off],
        ['drfeed', 2, 73, 47, 24.5, null, { rows: 5 }],
        ['drmov', 51, 73, 22, 24.5],
        ['drlow', 75, 73, 23, 11.5, null, { show: 'topSpeed' }],
        ['drlow', 75, 86, 23, 11.5, null, { show: 'lowEt' }]
      ]
    }
  ];
  const H = 562.5;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  // a layout as the race screen and the Layout Editor want it (made afresh: the caller may change it)
  function make(id: string): SF.WidgetLayout {
    const d = LIST.find(x => x.id === id) || LIST[1];
    return {
      id: 'stage-' + d.id,
      name: d.name,
      note: d.note,
      ratioW: 16,
      ratioH: 9,
      guides: { v: [], h: [] },
      laneColors: [],
      widgetTheme: d.theme,
      widgets: d.rows.map(([type, x, y, w, h, lane, opt, more], i) => ({
        ...W().newWidget(type, lane ?? 0, r2(x * 10), r2((y * H) / 100)),
        id: `${d.id}-${i}`,
        w: r2(w * 10),
        h: r2((h * H) / 100),
        opt: { ...(opt || {}) },
        ...(more || {})
      }))
    } as SF.WidgetLayout;
  }
  // which one fits a part of the event (session.ts steps)
  const STEP: Record<string, string> = {
    testTune: 'practice',
    proxy: 'practice',
    qualifying: 'match',
    match: 'match',
    koth: 'match',
    ladder: 'eliminations',
    index: 'eliminations',
    bracket: 'bracket'
  };
  const forStep = (step: string | null | undefined) => STEP[step || ''] || 'match';
  const api = { LIST: LIST.map(({ id, name, note, theme, second }) => ({ id, name, note, theme, second: !!second })), make, forStep };
  root.DragLayouts = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DragLayouts: typeof DragLayoutsLib;
