// View settings: which columns (or, in a grid, which rows) of a table are shown. Pure, so it can be tested without a screen.
// A table has a list of columns [{ key, on }]: on is whether the column is shown until the person changes it. What the person changed is kept as an
// overrides map { key: true | false }; a column that is not in it has its default, so a column that is new later (an extra field) shows up by itself.
const ViewSetLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): ViewSet is set on it
  const isOn = (col: SF.ViewColumn, saved: Record<string, boolean> | null | undefined) =>
    saved && typeof saved[col.key] === 'boolean' ? saved[col.key] : !!col.on;
  // the keys that are shown, in the order of the columns; never none at all (then the defaults are shown)
  function keys(cols: any, saved: Record<string, boolean> | null | undefined) {
    // any: the columns; manager.ts passes a list that is null (in its type) when the table has no View settings, and checks that first
    const k = cols.filter((c: SF.ViewColumn) => isOn(c, saved)).map((c: SF.ViewColumn) => c.key);
    if (k.length) return k;
    const d = cols.filter((c: SF.ViewColumn) => c.on).map((c: SF.ViewColumn) => c.key);
    return d.length ? d : cols.slice(0, 1).map((c: SF.ViewColumn) => c.key);
  }
  // The overrides after turning one column on or off. The last column that is shown cannot be turned off. An override that says what the default says is dropped.
  function set(saved: Record<string, boolean> | null | undefined, cols: SF.ViewColumn[], key: string, on: boolean) {
    const col = cols.find((c: SF.ViewColumn) => c.key === key);
    if (!col) return { ...(saved || {}) };
    const next = { ...(saved || {}) };
    if (!on && isOn(col, next) && keys(cols, next).length <= 1) return next;
    if (!!on === !!col.on) delete next[key];
    else next[key] = !!on;
    return next;
  }
  // settings.viewSettings[a][b]...: read without failing when a step is missing
  const get = (all: unknown, path: string[]) =>
    path.reduce((o: any, k: string) => (o && typeof o === 'object' ? o[k] : undefined), all) || {}; // any: a step of the nested view settings, read by its key
  // a copy of all with value at path (the steps on the way are copied too, the rest is shared)
  function put(all: any, path: string[], value: unknown) {
    // any: the nested view settings, copied step by step on the way to the value
    const root = { ...(all || {}) };
    let o = root;
    path.slice(0, -1).forEach((k: string) => {
      o[k] = { ...(o[k] && typeof o[k] === 'object' ? o[k] : {}) };
      o = o[k];
    });
    o[path[path.length - 1]] = value;
    return root;
  }
  const api = { isOn, keys, set, get, put };
  root.ViewSet = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ViewSet: typeof ViewSetLib;
