# Boxer (original system, run as a separate local application)

The second reference system in our evaluation is the **original Boxer**:

> Gleicher, M., Barve, A., Yu, X., and Heimerl, F. (2020). Boxer: Interactive Comparison of
> Classifier Results. *Computer Graphics Forum*, 39(3), 181–193. https://doi.org/10.1111/cgf.13972

We run the authors' public release unmodified, as a separate application in its own browser
tab, on our two frozen datasets. We did not reimplement it and did not write a
"Boxer-inspired" substitute. The dashboard only links to it: the **Open Boxer ↗** entry next to
the tabs opens a launch dialog. Boxer is not embedded in an iframe and does not replace either
existing tab.

- Setup, serving, validation, troubleshooting: [`tools/boxer/README.md`](../../../tools/boxer/README.md)
- Task script for walkthroughs: [`walkthrough.md`](walkthrough.md)

## What is ours and what is third-party

| Ours (in this repository) | Third-party (downloaded at setup, never committed) |
|---|---|
| `tools/boxer/*.py`: setup, converter, local server, validator | Boxer web application: `index.html`, `js/`, `css/`, `favicon.ico`, `reset.css`, `.nojekyll` |
| `web/baselines/boxer/launch.js`: the dashboard's launch dialog | Boxer's `LICENSE` and `README.md` (kept as `BOXER_LICENSE`, `BOXER_README.md`) |
| These documents | Fonts and icons that Boxer loads at runtime from Google Fonts and jsDelivr |
| Generated data in `tools/boxer/local/site/data/` and `img/` (gitignored) | Boxer's built-in example datasets, fetched by Boxer from GitHub |

## Upstream version

| | |
|---|---|
| Repository | https://github.com/uwgraphics/BoxerRelease |
| Build | official prebuilt `gh-pages` branch, commit `6fdb1e093bc5e73c6f5a13a6f1c63c1c9b532244` |
| Built from | master commit `a8387d8770a21cc1e12082254b1a0c0e647cbf87` |
| License | MIT License, Copyright (c) 2021 UW Graphics Group |
| Mode used | discrete multiclass features (two classifiers, ten classes) |

The setup verifies all ten files of the build against pinned SHA-256 hashes. This is the
current public release. **We have not tested the snapshot used for the 2020 paper**, which may
differ in views and behavior. Statements here describe the pinned release only.

## How our data appears in Boxer

| Boxer sees | Comes from |
|---|---|
| Classifiers `ModelA_CNN`, `ModelB_MLP` | `predA`, `predB` (class names) |
| Actual class | `label` (original recorded labels) |
| Feature `sample_id` | stable `id` (e.g. `mnist-test-01234`) |
| Feature `test_index` | `index`: position in the test set and in `sprite.png` |
| Features `confidence_A`, `confidence_B` | `cA`, `cB`: each model's score for its own predicted class, uncalibrated, bounds [0, 1] |
| Feature `image` | the 28×28 test image, shown in Focus Item |

We deliberately leave out the `group` field, the manipulation metadata (`meta.models`),
`diagnostics.json`, audit files and the private audit key.

**Boxer's `Id` is a row index, not our sample ID.** Boxer numbers instances by their row
(0–9,999) and shows that number in its `Id` column, in Instance List and Focus Item, and in
selection names such as "Instance #40". Our stable ID is the separate `sample_id` feature. The
rows keep the original record order, so for these two datasets `Id` = `test_index` = the
number in `sample_id` (Boxer `Id` 40 is `fmnist-test-00040`). Report `sample_id` in notes.

## Findings that shape the walkthrough

- **No dataset URL parameter.** Boxer never reads its page URL, so it cannot be opened directly on our data. The launch dialog gives the dataset URL to paste into Boxer's **+ → Enter Custom Dataset URL** field.
- **Automatic baseline classifiers.** For every discrete dataset Boxer adds *Oracle*, *Majority Classifier* and *Random Classifier* next to the real classifiers. They can be removed with the **Excluded classifiers** box in the top bar, with no source change. The exclusion stays in effect when the other dataset is loaded in the same tab, but not after a page reload.
- **Saved views are not shareable.** *Save Views* and *Reload Views* store the layout in the browser's own storage (IndexedDB via browserify-fs). The stored layout is local to one browser profile, with no file to commit or hand out. We therefore set up the starting state by hand (see the walkthrough) instead of shipping a saved configuration.
- **Default views.** In discrete mode the Views menu offers: Performance (Overall / Selection / Per Class), Feature Histogram, Confusion Matrix Grid, Pairwise Classifier Consensus, Cumulative Accuracy, Metrics Table, Metrics Parallel, Instance List and Focus Item. Instance List and Focus Item are not open by default.
- **Focus Item alert.** If Focus Item is in *Selection 1* mode when the selections are cleared (**Clear both** or **Reset history**), Boxer shows a native browser alert, "no selection". Clicking OK dismisses it. Switching Focus Item to **All** first avoids it.

## Known limitations of Boxer for our tasks

These describe what Boxer offers on our data. They are not claims about the quality of either system.

- **Confidence only through histogram bins.** `confidence_A` and `confidence_B` can be filtered only by clicking bins of the Feature Histogram (0.1 or 0.05 wide). There is no free threshold.
- **No paired view of the two confidences.** Discrete mode has no scatter plot, so `confidence_A` cannot be plotted against `confidence_B`. Each is a separate histogram.
- **One image at a time.** Focus Item shows a single instance's image, with Previous, Next and Random buttons. There is no image grid.
- **`sample_id` vs. row `Id`.** See above. Instance List has no search box: to locate a given `sample_id`, first narrow the selection, or sort by `Id`.
- **External font and icon dependencies.** The UI loads the Roboto font and Material Icons from Google Fonts, and the Material Design Icons font from jsDelivr. Without internet, icons show as words and some radio buttons disappear. Selections, counts and our data still work.
- **Default example dataset.** On every page load Boxer first tries to load its Iris example from raw.githubusercontent.com. Offline, this produces a "Dataset load failed … CORS extension" alert; click OK and load our data as usual.
- **Automatically generated baseline classifiers.** Oracle, Majority and Random appear unless excluded each session (see above), and they still appear in Focus Item's list of predictions.

## Verified behaviour (pinned release, our data)

`python3 tools/boxer/validate_boxer.py --browser` drives the real Boxer UI and reads every count
from Boxer's own Selection History. Last run: 37/37 checks passed on both datasets. The run
covered:
- loading through the + dialog;
- excluding the baselines;
- selections for A wrong and B wrong, ∩, − in both directions, ∪, ⊕;
- a recorded class combined with the operations;
- a confidence-bin selection;
- Instance List ordering;
- Focus Item images that match `sample_id`;
- resetting the workspace.
