// Entry point: wires the data loader, the shared state and the views.
//
// Data flow: store (state.js) → derived data (filters.js) → views.
//   original records → filtered records (filters) → selected records (brush/bin/point)
// Views never modify data; they call state actions on interaction. State changes
// are batched into one render per animation frame, and each view is updated only
// when its inputs changed.

import { DATASETS, GROUP_LABELS, fmt2, fmtInt } from "./config.js";
import { loadExperiment } from "./data.js";
import { formatBinRange } from "./binning.js";
import { buildPredicate, filterRecords, hasActiveFilters, selectRecords } from "./filters.js";
import * as S from "./state.js";
import { createSummary } from "./views/summary.js";
import { createOverview } from "./views/overview.js";
import { createFilterPanel } from "./views/filterPanel.js";
import { createPairedScatter } from "./views/pairedScatter.js";
import { createGallery } from "./views/gallery.js";
import { createDetail } from "./views/detail.js";

const { store } = S;

const select = d3.select("#dataset");
select.selectAll("option").data(DATASETS).join("option")
  .attr("value", (d) => d.id).text((d) => d.label);

const status = d3.select("#status");
const summary = createSummary(document.getElementById("summary"));
const overview = createOverview(document.getElementById("overview-chart"), {
  onClassClick: S.toggleClass,
  onSegmentClick: S.toggleClassGroup,
});
const filterPanel = createFilterPanel(document.getElementById("filter-panel"), {
  toggleClass: S.toggleClassFilter,
  clearClasses: () => S.setClasses([]),
  toggleGroup: S.toggleGroupFilter,
  clearGroups: () => S.setGroups([]),
  setThreshold: S.setThreshold,
  clearSelection: S.clearSelection,
  clearFilters: S.clearFilters,
});
const scatter = createPairedScatter(document.getElementById("paired-chart"), {
  onBrush: S.setBrush,
  onBinClick: S.selectBin,
  onPointClick: S.selectPoint,
  onClearSelection: S.clearSelection,
  onModeChange: S.setDisplayMode,
});
const gallery = createGallery(document.getElementById("gallery-body"), {
  onPage: S.setGalleryPage,
  onSort: S.setGallerySort,
  onOpen: (r) => detail.open(r, current.meta, current.sprite),
});
const detail = createDetail();

// ---- Data loading ------------------------------------------------------------------

const cache = new Map();   // dataset id → frozen {meta, records, sprite, byId}
let current = null;
let loadToken = 0;

/** Freeze the loaded records so no view can modify them. */
function freezeDataset({ meta, records, sprite }) {
  for (const r of records) Object.freeze(r);
  const byId = new Map(records.map((r) => [r.id, r]));
  return Object.freeze({ meta: Object.freeze(meta), records: Object.freeze(records), sprite, byId });
}

async function loadDataset(id) {
  const token = ++loadToken;
  document.body.classList.add("is-loading");
  status.attr("hidden", null).attr("class", "status").text("Loading dataset…");
  try {
    if (!cache.has(id)) cache.set(id, freezeDataset(await loadExperiment(id)));
    if (token !== loadToken) return;   // a newer request superseded this one
    current = cache.get(id);
    status.attr("hidden", true);
    rendered = null;
    renderAll(store.getState());
  } catch (err) {
    if (token !== loadToken) return;
    console.error(err);
    status.attr("class", "status is-error").text(
      `Could not load "${id}". Serve the repository root (python -m http.server 8000) and open /web/.`);
  } finally {
    if (token === loadToken) document.body.classList.remove("is-loading");
  }
}

// ---- Invariants ----------------------------------------------------------------------

// Runs inside every state update, before subscribers are notified, so stale
// selections never reach the views.
store.setNormalizer((next, prev) => {
  if (!current || next.dataset !== current.meta.experiment || next.dataset !== prev.dataset) return next;
  // A brush or bin in a group the group filter now excludes is dropped.
  const groups = next.selectedGroups;
  if (groups.length) {
    if (next.brush && !groups.includes(next.brush.group)) next.brush = null;
    if (next.selectedBin && !groups.includes(next.selectedBin.group)) next.selectedBin = null;
  }
  // Clicked instances that the new filters exclude are dropped (no stale ids).
  if (next.selectedSampleIds.length && S.filterKey(next) !== S.filterKey(prev)) {
    const pred = buildPredicate(next);
    if (pred) next.selectedSampleIds = next.selectedSampleIds.filter((id) => pred(current.byId.get(id)));
  }
  return next;
});

// ---- Derived data (memoized) -----------------------------------------------------------

const memo = {};
function memoize(name, key, compute) {
  if (memo[name]?.key !== key) memo[name] = { key, value: compute() };
  return memo[name].value;
}

function derive(state) {
  const { records } = current;
  const ds = current.meta.experiment;
  const fKey = `${ds}|${S.filterKey(state)}`;
  const filtered = memoize("filtered", fKey, () => filterRecords(records, state));
  // The overview keeps showing every class (only thresholds apply) for context.
  const context = memoize("context", `${ds}|${state.minConfA}|${state.minConfB}`,
    () => filterRecords(records, state, { ignore: ["classes", "groups"] }));
  const selected = memoize("selected", `${fKey}|${S.selectionKey(state)}`, () => selectRecords(filtered, state));
  const filtersActive = hasActiveFilters(state);
  // What the summary and the gallery show: selection > filters > nothing.
  const subset = selected ?? (filtersActive ? filtered : null);
  return { filtered, context, selected, subset, filtersActive };
}

function describeFilters(state, meta) {
  const parts = [];
  if (state.selectedClasses.length) {
    parts.push(`Class ${state.selectedClasses.map((c) => meta.class_names[c]).join(" or ")}`);
  }
  if (state.selectedGroups.length) parts.push(state.selectedGroups.map((g) => GROUP_LABELS[g]).join(" or "));
  if (state.minConfA > 0) parts.push(`cA ≥ ${fmt2(state.minConfA)}`);
  if (state.minConfB > 0) parts.push(`cB ≥ ${fmt2(state.minConfB)}`);
  return parts.join(" · ");
}

function describeSelection(state) {
  if (state.brush) return `Brush in ${GROUP_LABELS[state.brush.group]}`;
  if (state.selectedBin) {
    const b = state.selectedBin;
    return `Bin cA ${formatBinRange(b.i)}, cB ${formatBinRange(b.j)} in ${GROUP_LABELS[b.group]}`;
  }
  if (state.selectedSampleIds.length) return `Instance ${state.selectedSampleIds.join(", ")}`;
  return "";
}

function describeSubset(state, meta) {
  const f = describeFilters(state, meta);
  const s = describeSelection(state);
  if (s) return f ? `${s} · within ${f}` : s;
  return f;
}

// ---- Rendering ---------------------------------------------------------------------------

let rendered = null;   // {state, derived} of the last render
let frame = 0;

function scheduleRender() {
  if (frame) return;
  frame = requestAnimationFrame(() => { frame = 0; renderAll(store.getState()); });
}

function renderAll(state) {
  if (!current || current.meta.experiment !== state.dataset) return;
  const { meta, records, sprite } = current;
  const d = derive(state);
  const prev = rendered;
  const changed = (k) => !prev || prev.d[k] !== d[k];
  const stateChanged = (...keys) => !prev || keys.some((k) => prev.state[k] !== state[k]);
  const text = describeSubset(state, meta);

  select.property("value", state.dataset);
  filterPanel.update({ meta, state });

  if (changed("subset") || !prev) summary.update({ all: records, subset: d.subset, text });

  if (changed("context") || stateChanged("selectedClasses", "selectedGroups")) {
    overview.update({ meta, records: d.context, state });
  }

  if (changed("filtered") || changed("selected") || stateChanged("displayMode", "brush", "selectedBin", "selectedSampleIds")) {
    scatter.update({ meta, sprite, filtered: d.filtered, selected: d.selected, state });
    d3.select("#paired-sub").text(d.filtersActive
      ? `Showing ${fmtInt(d.filtered.length)} of ${fmtInt(records.length)} instances · ${describeFilters(state, meta)}`
      : `Showing all ${fmtInt(records.length)} instances`);
  }

  if (changed("subset") || stateChanged("galleryPage", "gallerySort")) {
    gallery.update({ meta, sprite, records: d.subset, label: text, state });
  }

  rendered = { state, d };
}

store.subscribe((state, prev) => {
  if (state.dataset !== prev.dataset) loadDataset(state.dataset);
  else scheduleRender();
});

select.on("change", () => store.setDataset(select.property("value")));
d3.select("#reset").on("click", () => store.reset());
document.addEventListener("keydown", (e) => {
  // Escape closes the detail dialog first (native), otherwise clears the direct selection.
  if (e.key !== "Escape" || detail.isOpen() || e.target.closest("input, select, textarea")) return;
  if (S.hasDirectSelection(store.getState())) S.clearSelection();
});

// Debugging hook for the browser console (read-only access to state and data).
window.ssdm = {
  store,
  get data() { return current; },
  derived: () => (current ? derive(store.getState()) : null),
  filtered: () => (current ? derive(store.getState()).filtered : []),
  selected: () => (current ? derive(store.getState()).selected : null),
  /** Resolves after the pending render (if any) has run. */
  settled: () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
};

loadDataset(store.getState().dataset);
