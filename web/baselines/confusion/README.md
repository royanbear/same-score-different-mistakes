# Confusion Matrices (reference view)

A conventional baseline used in the evaluation. It shows each model's confusion
matrix side by side and lets the user open the test instances behind any cell.
It is the "Confusion Matrices" tab of the same page as the Model Comparison
dashboard (`web/index.html`).

## Purpose

Confusion matrices are the standard way to see *which* classes a model confuses.
Comparing two of them side by side is the obvious baseline for the question the
main dashboard answers: where do two classifiers with similar accuracy fail? The
view is meant to be a fair, well-built version of that baseline, not a weakened one.

## Files

| File | Role |
|---|---|
| `matrix.js` | Pure computation of both matrices from the prediction records (no DOM). |
| `confusionState.js` | This view's own interaction state (mode, selected cell, gallery page and sort). |
| `confusion.js` | The view: summary, controls, the two heatmaps, tooltip, selection summary, gallery. |

Shared with the dashboard (not duplicated): the data loader and its cache
(`js/data.js`, `js/main.js`), the linked gallery (`js/views/gallery.js`, created
with the id prefix `cm-`), the instance detail dialog (`js/views/detail.js`, one
instance for the whole page), the tooltip (`js/tooltip.js`) and formatting
helpers (`js/config.js`).

## Computation

Input: the records of `exports/<dataset>/predictions.json` (the original
recorded labels). `predictions_audit.json` and the private audit key are never
loaded. Nothing is hardcoded: every value comes from the records at load time,
once per dataset.

For model *M* ∈ {A, B}, with recorded label *r* and predicted label *p*:

```
cell[M][r][p].sampleIds     = ids of records with label = r and pred_M = p
cell[M][r][p].count         = |sampleIds|
rowTotal[M][r]              = Σ_p count[M][r][p]          (= instances recorded as r)
cell[M][r][p].rowPercentage = count / rowTotal × 100       (0 if rowTotal = 0)
correct[M]                  = Σ_r count[M][r][r]
accuracy[M]                 = correct / total
```

Each cell is `{recordedLabel, predictedLabel, count, rowPercentage, sampleIds}`.
Every record falls in exactly one cell of each matrix, so each nonempty row of
row percentages sums to 100%.

## Visual encoding

- **Axes**: x = Predicted Label, y = Recorded Label, classes in index order. Both
  matrices have identical size, ordering and cell geometry. Fashion-MNIST
  predicted labels are rotated 45° when they do not fit a cell; MNIST digits
  stay horizontal.
- **Cell values** are printed in every cell: integer counts, or row percentages
  with one decimal (`<0.1%` for nonzero values under 0.05%, `0%` for empty cells).
  The tooltip gives the percentage to two decimals.
- **Color**: one sequential hue (light slate `#EEF2F7` → navy `#0B2545`,
  interpolated in CIELAB). Not a rainbow, and no hue change.
- **Shared scale**: in each mode both matrices use the same scale and the same
  domain: `[0, max cell count over both matrices]` for counts, `[0, 100]` for
  row percentages.
- **Nonlinear scale (symmetric log)**: `t(v) = log(1 + v/c) / log(1 + max/c)`
  with `c = 1` (counts) or `c = 0.1` (percentages). The color is
  `ramp(0.1 + 0.9·t(v))` for v > 0, and white for v = 0.
  - *Rationale*: diagonal cells hold ~900–1,100 instances while most errors hold
    1–100. On a linear scale every off-diagonal cell would be nearly white, which
    hides exactly the differences being compared. A symmetric log stays defined
    at 0 (a plain log does not) and spreads small counts apart, while the
    printed numbers keep the exact values readable.
  - The 0.1 floor keeps a single-instance cell visibly different from an empty one.
- **Legend**: a gradient with ticks placed by the same scale function (counts:
  0, 1, 10, 100, [1,000,] max; percentages: 0, 0.1, 1, 10, 100%).
- **Text contrast**: each cell's text is white or black, whichever has the
  higher WCAG contrast with that cell's color. The minimum over all nonzero
  cells is ≥ 4.5:1 in every mode and dataset.
- **Diagonal**: a thin gray outline marks the correct-prediction cells.

## Interactions

| Action | Result |
|---|---|
| Counts / Row-normalized % | Switches the printed values, the colors and the legend in both matrices. |
| Hover a cell | Tooltip with model, recorded class, predicted class, instance count, within-class percentage, and Correct/Incorrect. The row and column are outlined and their tick labels emphasized. The same coordinates in the other matrix get a dashed outline. |
| Click a cell | Selects that model's cell: amber solid outline on the cell, amber dashed outline on the corresponding cell of the other matrix. The selection summary and the gallery update. |
| Click the selected cell again, **Clear Selection** or **Esc** | Clears the selection. |
| Click another cell | Replaces the selection (there is only ever one selected cell). |
| Click an empty cell | Selects it; the gallery shows "This cell contains no test instances." |
| Gallery | Same component as the dashboard (24 per page, five sort orders), with its own page and sort state. Click an image to open the detail dialog. |
| Reset All (header) | On this tab: clears the selection and returns to counts. It does not touch the dashboard. |
| Dataset selector | Shared by both tabs. Switching clears the cell selection (the counts/percent mode is kept). |

The **selection summary** reports the selected model and cell, its count and
within-class percentage, and the count in the other model's cell at the same
position. It notes that the two cells are counted separately and can contain
different test instances. The corresponding cell is shown for reference only;
the two cells are never combined.

**Tab independence**: the two tabs have separate stores (`js/state.js` and
`confusionState.js`). Brushes, bins, filters and selected points stay on the
dashboard, and the selected cell stays here; each is preserved when switching
tabs. Data is loaded once per dataset and shared; switching tabs does not
reload it. `#confusion` in the URL opens this tab directly.

## Deliberate exclusions (baseline boundaries)

To keep this a conventional confusion-matrix baseline, the view does **not** have:

- paired confidence scatterplots, confidence brushing or density binning;
- the four-group correctness overview (both correct / only A / only B / both wrong);
- set operations between the models' cells (intersection, difference, union);
- automatic weakness detection, ranking of cells, or recommendations.

A selected cell's gallery cards still show both models' predictions and the
correctness badge. That comes from the shared gallery component, which is the
standard instance-detail drill-down that any interactive confusion matrix offers.

## Reproducing the validation

Serve the repository root and open the tab:

```
python -m http.server 8000      # from the repository root
open http://localhost:8000/web/#confusion
```

In the browser console, the debug hook exposes the computed matrices:

```js
const m = ssdm.confusion.matrices;          // {A, B} for the loaded dataset
[m.A.correct, m.A.incorrect, m.A.accuracy]  // Fashion-MNIST: 9016, 984, 0.9016
m.B.cells[4][9].count                       // MNIST: 84 (Model B, recorded 4 → predicted 9)
```

The independent check recomputes all 400 cells (100 cells × 2 models × 2
datasets) from the raw `predictions.json` without app code. It compares counts,
printed values in both modes, row percentages, row sums, sample-id sets and cell
colors. Expected totals:

| Dataset | Model A correct / incorrect | Model B correct / incorrect |
|---|---|---|
| Fashion-MNIST | 9,016 / 984 (90.16%) | 8,905 / 1,095 (89.05%) |
| MNIST | 9,884 / 116 (98.84%) | 9,612 / 388 (96.12%) |

MNIST spot checks: 4→9 A = 3, B = 84; 9→4 A = 7, B = 103; 7→2 A = 28;
7→7 A = 981, B = 1,000.
