// Density binning over the fixed [0, 1] × [0, 1] score space.
//
// Bin k along an axis covers [k/n, (k+1)/n), except the last bin, which also
// includes 1. So every score in [0, 1] falls in exactly one bin (0 → bin 0,
// 1 → bin n−1) and no record is counted twice. Each bin keeps the complete list
// of its original records; nothing is sampled or approximated.

import { N_BINS } from "./config.js";

/** Bin index of a score along one axis. */
export function binIndex(v, n = N_BINS) {
  if (!(v > 0)) return 0;          // 0, negatives and NaN → first bin
  if (v >= 1) return n - 1;        // exactly 1 → last bin
  return Math.min(n - 1, Math.floor(v * n));
}

/** Score range of bin k: [lo, hi) — or [lo, hi] for the last bin. */
export function binRange(k, n = N_BINS) {
  return { lo: k / n, hi: (k + 1) / n, closed: k === n - 1 };
}

export const binKey = (i, j) => `${i},${j}`;

/** True if a record lies in bin (i, j): i along cA, j along cB. */
export function inBin(r, i, j, n = N_BINS) {
  return binIndex(r.cA, n) === i && binIndex(r.cB, n) === j;
}

/**
 * Bin records into an n × n grid.
 * @returns {{n, bins: Map<string, {i, j, key, records}>, list, max, total}}
 */
export function binRecords(records, n = N_BINS) {
  const bins = new Map();
  for (const r of records) {
    const i = binIndex(r.cA, n), j = binIndex(r.cB, n);
    const key = binKey(i, j);
    let b = bins.get(key);
    if (!b) bins.set(key, (b = { i, j, key, records: [] }));
    b.records.push(r);
  }
  const list = [...bins.values()];
  return { n, bins, list, max: d3.max(list, (b) => b.records.length) ?? 0, total: records.length };
}

/** Readable range text, e.g. "[0.950, 0.975)" or "[0.975, 1.000]". */
export function formatBinRange(k, n = N_BINS) {
  const { lo, hi, closed } = binRange(k, n);
  return `[${lo.toFixed(3)}, ${hi.toFixed(3)}${closed ? "]" : ")"}`;
}
