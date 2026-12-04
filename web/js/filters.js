// Reusable, side-effect-free filtering and selection over the immutable records.
//
// Filters (AND across types, OR within a type) produce the *filtered* records.
// The direct selection (brush, bin or point) is applied on top of those to give
// the *selected* records. Records themselves are never modified.

import { GROUPS } from "./config.js";
import { binIndex } from "./binning.js";

// ---- Filters ------------------------------------------------------------------

export const FILTERS = {
  classes: (s) => {
    if (!s.selectedClasses.length) return null;
    const set = new Set(s.selectedClasses);
    return (r) => set.has(r.label);           // recorded label, never the prediction
  },
  groups: (s) => {
    if (!s.selectedGroups.length) return null;
    const set = new Set(s.selectedGroups);
    return (r) => set.has(r.group);
  },
  confA: (s) => (s.minConfA > 0 ? (r) => r.cA >= s.minConfA : null),
  confB: (s) => (s.minConfB > 0 ? (r) => r.cB >= s.minConfB : null),
};

/** Build one predicate from the active filters, or null if nothing is active. */
export function buildPredicate(state, { ignore = [] } = {}) {
  const preds = Object.entries(FILTERS)
    .filter(([key]) => !ignore.includes(key))
    .map(([, make]) => make(state))
    .filter(Boolean);
  if (!preds.length) return null;
  return (r) => preds.every((p) => p(r));
}

/** Return the records passing all active filters (a new array; records untouched). */
export function filterRecords(records, state, options) {
  const pred = buildPredicate(state, options);
  return pred ? records.filter(pred) : records.slice();
}

/** True if any filter (other than those ignored) is active. */
export function hasActiveFilters(state, options) {
  return buildPredicate(state, options) !== null;
}

// ---- Direct selection ------------------------------------------------------------

/** Brush rectangle test on the original cA/cB values (bounds inclusive). */
export const inBrush = (b) => (r) =>
  r.group === b.group && r.cA >= b.x0 && r.cA <= b.x1 && r.cB >= b.y0 && r.cB <= b.y1;

/** Predicate for the active direct selection, or null if there is none. */
export function selectionPredicate(state) {
  if (state.brush) return inBrush(state.brush);
  if (state.selectedBin) {
    const { group, i, j } = state.selectedBin;
    return (r) => r.group === group && binIndex(r.cA) === i && binIndex(r.cB) === j;
  }
  if (state.selectedSampleIds.length) {
    const ids = new Set(state.selectedSampleIds);
    return (r) => ids.has(r.id);
  }
  return null;
}

/** Selected records (subset of `filtered`), or null when no direct selection is
 *  active. An active selection that matches nothing returns []. */
export function selectRecords(filtered, state) {
  const pred = selectionPredicate(state);
  return pred ? filtered.filter(pred) : null;
}

// ---- Aggregation -------------------------------------------------------------------

/** Split records by correctness group: {group: records[]} for every group. */
export function groupRecords(records) {
  const out = Object.fromEntries(GROUPS.map((g) => [g, []]));
  for (const r of records) out[r.group].push(r);
  return out;
}

/** Counts per recorded class and group: rows[cls] = {total, counts: {group: n}}. */
export function classGroupCounts(records, nClasses) {
  const rows = Array.from({ length: nClasses }, (_, cls) => ({
    cls, total: 0, counts: Object.fromEntries(GROUPS.map((g) => [g, 0])),
  }));
  for (const r of records) {
    rows[r.label].total += 1;
    rows[r.label].counts[r.group] += 1;
  }
  return rows;
}

/** Summary statistics for a set of records, computed from predictions. */
export function summarize(records) {
  const n = records.length;
  let correctA = 0, correctB = 0;
  const counts = Object.fromEntries(GROUPS.map((g) => [g, 0]));
  for (const r of records) {
    if (r.predA === r.label) correctA += 1;
    if (r.predB === r.label) correctB += 1;
    counts[r.group] += 1;
  }
  return {
    n,
    accA: n ? correctA / n : NaN,
    accB: n ? correctB / n : NaN,
    counts,
    exactlyOne: counts.only_A_correct + counts.only_B_correct,
    bothWrong: counts.both_wrong,
  };
}

// ---- Gallery sorting ------------------------------------------------------------------

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Highest score among the model predictions that are wrong; −1 if both are right. */
export const wrongConfidence = (r) =>
  Math.max(r.predA !== r.label ? r.cA : -1, r.predB !== r.label ? r.cB : -1);

const SORT_KEYS = {
  cA: (r) => r.cA,
  cB: (r) => r.cB,
  diff: (r) => Math.abs(r.cA - r.cB),
  wrongConf: wrongConfidence,
};

/** Sorted copy; descending by the chosen key, Sample ID as deterministic tie-breaker. */
export function sortRecords(records, sort) {
  const key = SORT_KEYS[sort];
  const out = records.slice();
  if (!key) return out.sort(byId);
  return out.sort((a, b) => key(b) - key(a) || byId(a, b));
}
