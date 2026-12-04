// Interaction state of the confusion-matrix reference view.
// Independent of the Model Comparison store (js/state.js): nothing selected here
// affects the main dashboard and vice versa. Same conventions: frozen state,
// replaced on every change, subscribers get (next, prev).

export const CM_DEFAULTS = Object.freeze({
  mode: "counts",        // "counts" | "row"  (row-normalized percentages)
  selectedCell: null,    // {model: "A"|"B", r, p}
  galleryPage: 0,
  gallerySort: "id",
});

export function createConfusionStore() {
  let state = Object.freeze({ ...CM_DEFAULTS });
  const listeners = new Set();
  const cellKey = (c) => (c ? `${c.model}:${c.r}:${c.p}` : "");

  function set(next) {
    const prev = state;
    // A new selection or sort order starts the gallery at page 1.
    if (cellKey(next.selectedCell) !== cellKey(prev.selectedCell) || next.gallerySort !== prev.gallerySort) {
      next = { ...next, galleryPage: 0 };
    }
    if (next.selectedCell) Object.freeze(next.selectedCell);
    state = Object.freeze(next);
    for (const fn of listeners) fn(state, prev);
  }

  const store = {
    getState: () => state,
    update(patch) { set({ ...state, ...patch }); },
    /** Reset All while this view is active, and on dataset switches. */
    reset() { set({ ...CM_DEFAULTS }); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // ---- Actions
    /** Select a cell; clicking the selected cell again clears it. */
    toggleCell(model, r, p) {
      const c = state.selectedCell;
      const same = c && c.model === model && c.r === r && c.p === p;
      set({ ...state, selectedCell: same ? null : { model, r, p } });
    },
    clearSelection() { set({ ...state, selectedCell: null }); },
    setMode(mode) { set({ ...state, mode }); },
    setPage(galleryPage) { set({ ...state, galleryPage }); },
    setSort(gallerySort) { set({ ...state, gallerySort }); },
  };
  return store;
}
