(function (root: any, factory: () => unknown) {
  // any: globalThis, where the module is set as EditorData
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditorData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';
  async function choices(api: SF.Api, entity: SF.Entity, kind = 'page'): Promise<unknown[] | void> {
    if (!api.editorRead) return api.list(entity);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const items = [];
        let cursor = null;
        do {
          const page: any = await api.editorRead(kind, entity, { cursor }); // any: wire data (a page of db:editor-read: its items and the cursor of the next)
          items.push(...page.items);
          cursor = page.next;
        } while (cursor);
        return items;
      } catch (error: unknown) {
        if (
          attempt === 2 ||
          !(
            (error as Error & { code?: string }).code === 'CATALOGUE_CHANGED' ||
            /catalogue changed/i.test((error as Error & { code?: string }).message)
          )
        )
          throw error;
      }
    }
  }
  function needed(ed: SF.LayoutEditing) {
    const images = new Set<string>(),
      rows = new Set<string>(),
      charts = new Set<string>();
    const scan = (value: any) => {
      // any: a part of the draft, walked by its fields
      if (!value || typeof value !== 'object') return;
      if (typeof value.imageSet === 'string' && value.imageSet && value.imageSet !== 'none') images.add(value.imageSet);
      if (typeof value.chartDesign === 'string') charts.add(value.chartDesign);
      if (value.type === 'leaderboard' && value.opt?.design) rows.add(value.opt.design);
      if (value.kind === 'component' && value.component === 'leaderboard' && value.options?.design) rows.add(value.options.design);
      for (const v of Object.values(value)) if (typeof v === 'object') scan(v);
    };
    scan(ed.draft);
    for (const id of rows) scan(ed.rowDesigns?.find((r: SF.RowDesign) => r.id === id));
    return { images, track: [...charts].some(id => ed.chartDesigns?.find((c: SF.ChartDesign) => c.id === id)?.style === 'track') };
  }
  async function refresh(api: SF.Api, ed: any) {
    // any: the layout editor's working state (SF.LayoutEditing): its lists and its preview loads are set here, then read as set
    if (!api.editorRead) return false;
    ed.previewLoads ||= new Map();
    const loads = ed.previewLoads,
      before = ed.previewVersion || 0;
    const load = async <T>(key: string, fetch: () => T | Promise<T>, apply: (value: T) => void) => {
      if (loads.has(key)) {
        await loads.get(key);
        return;
      }
      const task = Promise.resolve()
        .then(fetch)
        .then(value => {
          if (ed.previewLoads !== loads) return;
          apply(value);
          ed.previewVersion = (ed.previewVersion || 0) + 1;
        })
        .catch(error => {
          loads.delete(key);
          throw error;
        });
      loads.set(key, task);
      await task;
    };
    const dependencies = needed(ed);
    for (const id of dependencies.images) {
      if (!ed.imageSets.some((s: SF.ImageSet) => s.id === id)) continue;
      await load(
        'image:' + id,
        () => api.getRecord!('imagesets', id),
        (row: SF.ImageSet | null) => {
          if (row) ed.imageSets = ed.imageSets.map((s: SF.ImageSet) => (s.id === id ? row : s));
        }
      );
    }
    const id = ed.previewTrackId;
    if (dependencies.track && id && ed.previewTracks.some((t: SF.Track) => t.id === id))
      await load(
        'track:' + id,
        () => api.editorRead!('track', 'tracks', id),
        (row: Partial<SF.Track> | null) => {
          if (row) ed.previewTracks = ed.previewTracks.map((t: SF.Track) => (t.id === id ? { ...t, ...row } : t));
        }
      );
    return ed.previewLoads === loads && (ed.previewVersion || 0) !== before;
  }
  async function load(api: SF.Api, ed: any, raceTrackId: string | undefined) {
    // any: the layout editor's working state, as refresh
    ed.classDefs = await api.list('raceclasses');
    ed.rowDesigns = await api.list('rowdesigns');
    ed.chartDesigns = await api.list('chartdesigns');
    ed.customWidgets = await api.list('customwidgets');
    ed.previewTracks = await choices(api, 'tracks');
    ed.imageSets = await choices(api, 'imagesets');
    ed.teams = await choices(api, 'teams');
    const sample = (entity: SF.Entity) => (api.editorRead ? api.editorRead('sample', entity) : api.list(entity));
    ed.drivers = await sample('drivers');
    ed.cars = await sample('slotcars');
    const teams = await sample('teams');
    ed.teams = ed.teams.map((t: SF.Team) => ({ ...t, ...teams.find((s: SF.Team) => s.id === t.id) }));
    if (ed.previewTrackId === undefined)
      ed.previewTrackId =
        (
          ed.previewTracks.find((t: SF.Track) => t.id === raceTrackId && (t.hasTrackDesign || t.trackDesign)) ||
          ed.previewTracks.find((t: SF.Track) => t.hasTrackDesign || t.trackDesign)
        )?.id || '';
    ed.previewLoads = new Map();
    await refresh(api, ed);
  }
  async function setupHistory(api: SF.Api, kind: string, options: Record<string, unknown> = {}) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        let cursor = null,
          first;
        const items = [];
        do {
          const page: any = await api.editorRead!(kind, kind === 'rival-laps' ? 'laps' : 'sessions', { ...options, cursor }); // any: wire data (a page of db:editor-read)
          first ||= page;
          items.push(...page.items);
          cursor = page.next;
        } while (cursor);
        return { ...first, items, next: null };
      } catch (error: unknown) {
        if (
          attempt === 2 ||
          !(
            (error as Error & { code?: string }).code === 'CATALOGUE_CHANGED' ||
            /catalogue changed/i.test((error as Error & { code?: string }).message)
          )
        )
          throw error;
      }
    }
  }
  return { choices, needed, refresh, load, setupHistory };
});
