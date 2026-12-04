// Centralized application state.
//
// One store holds every filter, selection and view setting. State objects are
// frozen and replaced on each change (never mutated), and subscribers receive
// (next, prev) so views can react to exactly what changed. The loaded records
// are kept separately (see main.js) and never modified.
//
// Three data levels are derived from this state (see filters.js):
//   1. original records   – all 10,000, immutable
//   2. filtered records   – class, group and confidence-threshold filters (AND)
//   3. selected records   – the direct selection (brush, density bin or point)
//                           applied to the filtered records

import { DEFAULT_DATASET } from "./config.js";

/** Defaults. Reset All restores all of these; dataset switching too. */
export const DEFAULT_SELECTION = Object.freeze({
  // Filters
  selectedClasses: Object.freeze([]),   // recorded-label indices; empty = all classes (OR within)
  selectedGroups: Object.freeze([]),    // correctness groups; empty = all groups (OR within)
  minConfA: 0,                          // keep cA >= minConfA
  minConfB: 0,                          // keep cB >= minConfB
  // Direct selection: at most one of these is set at a time.
  brush: null,                          // {group, x0, x1, y0, y1} in score units (inclusive)
  selectedBin: null,                    // {group, i, j} on the density grid
  selectedSampleIds: Object.freeze([]), // ids picked by clicking a point
  // View settings
  displayMode: "points",                // "points" | "density"
  galleryPage: 0,
  gallerySort: "id",
});

const FILTER_FIELDS = ["selectedClasses", "selectedGroups", "minConfA", "minConfB"];
const SELECTION_FIELDS = ["brush", "selectedBin", "selectedSampleIds"];
const NO_SELECTION = { brush: null, selectedBin: null, selectedSampleIds: [] };

export const filterKey = (s) => JSON.stringify(FILTER_FIELDS.map((k) => s[k]));
export const selectionKey = (s) => JSON.stringify(SELECTION_FIELDS.map((k) => s[k]));

export function hasDirectSelection(s) {
  return Boolean(s.brush || s.selectedBin || s.selectedSampleIds.length);
}

function freeze(state) {
  for (const key of Object.keys(state)) {
    const v = state[key];
    if (v && typeof v === "object" && !Object.isFrozen(v)) Object.freeze(v);
  }
  return Object.freeze(state);
}

export function createStore(initial = {}) {
  let state = freeze({ dataset: DEFAULT_DATASET, ...DEFAULT_SELECTION, ...initial });
  const listeners = new Set();
  let normalize = (next) => next;
  let notifying = false;

  function set(next) {
    if (notifying) {   // guard against circular updates from inside a listener
      console.error("state: update requested while notifying; ignored", next);
      return;
    }
    const prev = state;
    next = normalize({ ...next }, prev);
    // Any change to filters or the direct selection starts the gallery at page 1.
    if (filterKey(next) !== filterKey(prev) || selectionKey(next) !== selectionKey(prev)
        || next.dataset !== prev.dataset || next.gallerySort !== prev.gallerySort) {
      next.galleryPage = 0;
    }
    state = freeze(next);
    notifying = true;
    try { for (const fn of listeners) fn(state, prev); } finally { notifying = false; }
  }

  return {
    getState: () => state,
    /** Merge a partial update into the state and notify subscribers. */
    update(patch) { set({ ...state, ...patch }); },
    /** Restore all filters, selections and view settings; keep the dataset. */
    reset() { set({ ...DEFAULT_SELECTION, dataset: state.dataset }); },
    /** Switch dataset. Clears every dataset-specific filter and selection. */
    setDataset(dataset) {
      set({ ...DEFAULT_SELECTION, dataset, displayMode: state.displayMode, gallerySort: state.gallerySort });
    },
    /** Install a function (next, prev) → next that repairs derived invariants,
     *  e.g. dropping selected ids that the new filters exclude. */
    setNormalizer(fn) { normalize = fn; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

export const store = createStore();

// ---- Actions ----------------------------------------------------------------

const sameArray = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const toggleIn = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v].sort());

/** Overview class label. Plain click: select only this class (click again to
 *  clear). Additive (Shift/Cmd/Ctrl): add or remove it from a multi-selection. */
export function toggleClass(cls, additive = false) {
  const s = store.getState();
  if (additive) return store.update({ selectedClasses: toggleIn(s.selectedClasses, cls) });
  store.update({ selectedClasses: sameArray(s.selectedClasses, [cls]) ? [] : [cls] });
}

/** Overview segment: select this class + group. Clicking it again clears both. */
export function toggleClassGroup(cls, group) {
  const s = store.getState();
  const isSame = sameArray(s.selectedClasses, [cls]) && sameArray(s.selectedGroups, [group]);
  store.update({ selectedClasses: isSame ? [] : [cls], selectedGroups: isSame ? [] : [group] });
}

/** Filter panel: multi-select toggles (OR within a filter type). */
export const toggleClassFilter = (cls) =>
  store.update({ selectedClasses: toggleIn(store.getState().selectedClasses, cls) });
export const toggleGroupFilter = (g) =>
  store.update({ selectedGroups: toggleIn(store.getState().selectedGroups, g) });
export const setClasses = (classes) => store.update({ selectedClasses: [...classes].sort() });
export const setGroups = (groups) => store.update({ selectedGroups: [...groups] });

/** model: "A" | "B"; value clamped to [0, 1] and rounded to 0.01. */
export function setThreshold(model, value) {
  const v = Math.round(Math.min(1, Math.max(0, Number(value) || 0)) * 100) / 100;
  store.update(model === "A" ? { minConfA: v } : { minConfB: v });
  return v;
}

/** Replace the direct selection with a brush ({group, x0, x1, y0, y1}) or clear it (null). */
export function setBrush(brush) {
  store.update({ ...NO_SELECTION, brush });
}

/** Select a density bin; selecting the same bin again clears it. */
export function selectBin(bin) {
  const cur = store.getState().selectedBin;
  const same = cur && bin && cur.group === bin.group && cur.i === bin.i && cur.j === bin.j;
  store.update({ ...NO_SELECTION, selectedBin: same ? null : bin });
}

/** Select one instance by clicking its point; clicking it again clears it. */
export function selectPoint(id) {
  const cur = store.getState().selectedSampleIds;
  store.update({ ...NO_SELECTION, selectedSampleIds: cur.length === 1 && cur[0] === id ? [] : [id] });
}

export const clearSelection = () => store.update({ ...NO_SELECTION });

/** Clear every filter and the direct selection; keep view settings. */
export function clearFilters() {
  store.update({
    selectedClasses: [], selectedGroups: [], minConfA: 0, minConfB: 0, ...NO_SELECTION,
  });
}

export const setDisplayMode = (mode) => store.update({ displayMode: mode });
export const setGalleryPage = (page) => store.update({ galleryPage: page });
export const setGallerySort = (sort) => store.update({ gallerySort: sort });
