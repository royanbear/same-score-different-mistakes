// Confusion-matrix computation over the immutable prediction records.
// Pure functions: no DOM, no state. Used by the view and by the validation tests.

/**
 * Build one model's confusion matrix.
 *   cells[r][p] counts records whose recorded label is r and whose prediction
 *   (record[predKey]) is p. Every record lands in exactly one cell.
 * @param records   original prediction records
 * @param nClasses  number of classes (meta.class_names.length)
 * @param predKey   "predA" | "predB"
 * @returns {{cells, rowTotals, colTotals, total, correct, incorrect, accuracy, maxCount}}
 *   each cell: {recordedLabel, predictedLabel, count, rowPercentage, sampleIds}
 *   rowPercentage = count / rowTotal × 100 (0 when the row is empty)
 */
export function computeMatrix(records, nClasses, predKey) {
  const ids = Array.from({ length: nClasses }, () => Array.from({ length: nClasses }, () => []));
  for (const r of records) ids[r.label][r[predKey]].push(r.id);

  const rowTotals = ids.map((row) => row.reduce((s, c) => s + c.length, 0));
  const colTotals = Array.from({ length: nClasses }, (_, p) => ids.reduce((s, row) => s + row[p].length, 0));
  const cells = ids.map((row, r) => row.map((sampleIds, p) => ({
    recordedLabel: r,
    predictedLabel: p,
    count: sampleIds.length,
    rowPercentage: rowTotals[r] ? (sampleIds.length / rowTotals[r]) * 100 : 0,
    sampleIds,
  })));
  const total = rowTotals.reduce((a, b) => a + b, 0);
  const correct = cells.reduce((s, row, r) => s + row[r].count, 0);
  return {
    cells, rowTotals, colTotals, total, correct,
    incorrect: total - correct,
    accuracy: total ? correct / total : NaN,
    maxCount: Math.max(0, ...cells.flat().map((c) => c.count)),
  };
}

/** Both models' matrices for one dataset. */
export function computeMatrices(records, nClasses) {
  return { A: computeMatrix(records, nClasses, "predA"), B: computeMatrix(records, nClasses, "predB") };
}
