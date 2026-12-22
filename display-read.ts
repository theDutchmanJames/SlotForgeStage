'use strict';
const Compose = require('./renderer/widgetcompose');
// Follow the same explicit references consumed by Widgets.resolveOpt, Timing
// and ChartWidgets. Inline pictures/compositions stay in their owning document.
function read(
  source: { get(entity: string, id: string): { widgets?: unknown[]; [field: string]: unknown } | null | undefined }, // (a storage reader: race-read.ts jsonSource, or sqlite-dashboard.ts source)
  layouts: { widgets?: unknown[] }[] | null | undefined
) {
  const ids: Record<string, Set<string>> = {
      rowdesigns: new Set<string>(),
      chartdesigns: new Set<string>(),
      imagesets: new Set<string>(),
      teams: new Set<string>()
    },
    rows = [];
  const add = (entity: string, id?: unknown) => {
    if (typeof id === 'string' && id) ids[entity].add(id);
  };
  function widget(w: any, depth = 0) {
    // any: a widget as stored, checked here
    if (depth > 32) throw Error('Widget composition nesting is too deep.');
    if (!w || typeof w !== 'object') return;
    const o = w.opt || {};
    add('imagesets', o.imageSet);
    if (w.type === 'leaderboard') add('rowdesigns', o.design);
    if (w.type === 'racechart') add('chartdesigns', o.chartDesign);
    if (['teamname', 'teampicture'].includes(w.type)) add('teams', o.team);
    if (['textlane', 'textrace'].includes(w.type) && o.composition) {
      const visit = (n: any) => {
        // any: a node of a composition (renderer/widgetcompose.ts clean's result: a page script outside the main project, so its types cannot be imported here)
        if (!n) return;
        if (n.kind === 'component') widget({ type: n.component, opt: n.options }, depth + 1);
        for (const c of n.children || []) visit(c);
      };
      visit(Compose.clean(o.composition).root);
    }
  }
  for (const layout of layouts || []) for (const w of layout.widgets || []) widget(w);
  // A set iterator also visits newly discovered row references and terminates on
  // repeated/deleted IDs. Normal row editors disallow nested leaderboards.
  for (const id of ids.rowdesigns) {
    const row = source.get('rowdesigns', id);
    if (row) {
      rows.push(row);
      for (const w of row.widgets || []) widget(w);
    }
  }
  const selected = (entity: string) => [...ids[entity]].map(id => source.get(entity, id)).filter(Boolean);
  return {
    rowdesigns: rows,
    chartdesigns: selected('chartdesigns'),
    imagesets: selected('imagesets'),
    teamIds: [...ids.teams],
    chartIds: [...ids.chartdesigns]
  };
}
function charts(source: { get(entity: string, id: string): unknown }, ids: unknown) {
  if (!Array.isArray(ids) || ids.length > 4096 || ids.some(id => typeof id !== 'string' || !id)) throw Error('Invalid chart selection.');
  return [...new Set<string>(ids)].map(id => source.get('chartdesigns', id)).filter(Boolean);
}
module.exports = { read, charts };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
