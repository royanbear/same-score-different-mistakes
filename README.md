# Same Score, Different Mistakes

Interactive Comparison of Where Two Classifiers Fail

A course project for DS-GA 3001: Visualization for Machine Learning.

Team: Xiang Chen, Chengzhi He, and Ruoyan Xiong

## Project Status

| Component | Status |
|---|---|
| Models and prediction export (`pipeline/`, `exports/`) | Done: models trained, frozen and exported; checks pass |
| Interactive interface (`web/`) | Linked class overview, paired-score plots and gallery available with a [browser check](web/tests/visml_verify_checks.py) |
| Reference views: confusion matrices, Boxer (`web/baselines/`, `tools/boxer/`) | Confusion Matrices tab done; original Boxer runs as a separate local app (see [Boxer reference application](#boxer-reference-application)) |
| Label-audit analysis (`analysis/`) | [Ranking and fixed-seed baseline](analysis/label_audit/README.md) reproduced on the frozen MNIST audit export |
| Formative walkthroughs (`evaluation/`) | [Two author-selected cases](evaluation/cases/) documented. External reviewer sessions pending |
| Presentation and report (`report/`) | [Evaluation section and figure](report/README.md) available for integration |

## Overview

Two classifiers can achieve similar overall accuracy while making mistakes on different examples. Our project explores an interactive visualization that connects model comparisons to individual test instances, allowing analysts to examine shared errors, model-specific errors, and prediction confidence.

The project builds on ideas from Squares and Boxer, with a focus on comparing both models' predictions for the same instance.

## Research Focus

What differences in two classifiers' errors can analysts discover through a joint, instance-level view of correctness and prediction confidence?

## Repository Structure

```
same-score-different-mistakes/
├── README.md               this file
├── requirements.txt        Python dependencies
│
├── data/                   raw datasets (not committed; see data/README.md)
│   └── raw/{fashion,mnist}/
│
├── pipeline/               Python: data prep, training, export, checks
│   ├── config.py           all settings (seeds, manipulations, tuning grids)
│   ├── data.py             loading, splits, manipulations, audit labels
│   ├── models.py           model A (PyTorch CNN), model B (sklearn MLP)
│   ├── run_pipeline.py     end to end: train → freeze → export
│   └── verify_outputs.py   consistency checks on the exports
│
├── models/                 frozen models, test scores, training logs (one folder per experiment)
│
├── exports/                ★ data the web UI reads (format: exports/README.md)
│   ├── fmnist_natural/     Fashion-MNIST, natural errors
│   └── mnist_diagnostic/   MNIST with planted weaknesses + audit copy
│
├── web/                    D3.js interface
│   ├── index.html
│   ├── css/
│   ├── js/                 data.js (loader), main.js, views/ (one file per view)
│   └── baselines/          confusion matrices; Boxer launch dialog and walkthrough
│
├── tools/
│   └── boxer/              setup, conversion, server and validation for the original Boxer
│
├── analysis/               offline analyses that are not part of the UI
│   └── label_audit/        candidate ranking, Precision@m, random baseline
│       └── private/        audit answer key (scoring only; never load in UI)
│
├── evaluation/             qualitative evaluation
│   ├── walkthrough_protocol.md
│   ├── sessions/           one notes file per walkthrough
│   └── cases/              documented comparison cases and screenshots
│
├── docs/                   proposal, design notes, sketches
├── report/                 final report, slides, figures
└── logs/                   run logs
```

## Quick Start

```bash
pip install -r requirements.txt

# Check the committed exports (no training needed)
cd pipeline && python verify_outputs.py

# Run the interface (serve from the repo root so web/ can reach exports/)
cd .. && python -m http.server 8000
# open http://localhost:8000/web/
```

To retrain from scratch, place the raw files as described in `data/README.md` and run `python pipeline/run_pipeline.py` (about 20 minutes on a laptop CPU). This **overwrites** `exports/` and `models/`, so do it only on purpose: the exports are frozen for evaluation.

## Boxer reference application

The evaluation uses the **original Boxer** as a second reference system, unmodified, next to our dashboard:

> Gleicher, M., Barve, A., Yu, X., and Heimerl, F. (2020). Boxer: Interactive Comparison of Classifier Results. *Computer Graphics Forum*, 39(3), 181–193. https://doi.org/10.1111/cgf.13972

**Version.**
- Repository: [uwgraphics/BoxerRelease](https://github.com/uwgraphics/BoxerRelease).
- Revision: the official prebuilt `gh-pages` build, pinned to commit `6fdb1e093bc5e73c6f5a13a6f1c63c1c9b532244` (built from master `a8387d8`).
- License: MIT, © 2021 UW Graphics Group.
- Mode: discrete multiclass features.
- We have not tested the snapshot used for the 2020 paper. Everything below describes this release only.

**Our code versus third-party code.**
- In this repository: `tools/boxer/` (setup, conversion, server, validation), `web/baselines/boxer/launch.js` (the dashboard's launch dialog) and the documentation.
- Boxer itself: downloaded by the setup into `tools/boxer/local/` (gitignored), verified against pinned SHA-256 hashes, and never modified or committed.
- The converted data and the 20,000 image tiles are also generated there and are not committed.

**Install and convert** (Python 3.8+ and Pillow; internet on the first run only):

```bash
python3 tools/boxer/setup_boxer.py     # download + verify Boxer, convert both datasets, validate; rerun is a no-op
```

The converter turns `exports/<dataset>/predictions.json` and `sprite.png` into Boxer's
`results.csv` (`id, actual, ModelA_CNN, ModelB_MLP`) and `features.csv` (`id, sample_id,
test_index, confidence_A, confidence_B, image`). It writes one 28×28 PNG per instance and keeps
the record order. It uses only the recorded labels, the predictions and the confidences: no
groups, manipulation metadata, diagnostics or audit files.

**Serve.**

```bash
python3 tools/boxer/serve_boxer.py     # http://127.0.0.1:8765/ (local only); Ctrl+C to stop
```

The server never stops other programs. If port 8765 is taken, it says by what. Then use
`--port 8775` and open the dashboard as `http://localhost:8000/web/?boxer=http://127.0.0.1:8775/`.

**Open it from the dashboard.**
- Click **Open Boxer ↗** next to the tabs.
- The dialog shows whether Boxer is running, plus the dataset URL for the dataset selected in the dashboard, with a copy button.
- **Open Boxer** opens Boxer in a new tab; the dashboard keeps its state.
- Boxer has no URL parameter for datasets, so loading takes one paste.

**Load both datasets in Boxer.**
1. Click the round **+** button (top left).
2. Paste a URL into **Enter Custom Dataset URL** and click **Load**:
   - `http://127.0.0.1:8765/data/fmnist_natural/`
   - `http://127.0.0.1:8765/data/mnist_diagnostic/`
3. Optionally, use **Excluded classifiers** to hide Boxer's automatic Oracle, Majority and Random classifiers.

The task script for walkthroughs, with separate facilitator, participant and researcher parts, is
[`web/baselines/boxer/walkthrough.md`](web/baselines/boxer/walkthrough.md).

**Validate.**

```bash
python3 tools/boxer/validate_boxer.py             # converted files vs. the frozen JSON (counts, IDs, labels, confidences, images, no leakage)
python3 tools/boxer/validate_boxer.py --browser   # also drives the real Boxer UI in headless Chrome and reads the counts back
```

**Known limitations** (of Boxer on our data, see [`web/baselines/boxer/README.md`](web/baselines/boxer/README.md)):
- **Confidence filtering.** Only through Feature Histogram bins; there is no free threshold.
- **No paired view.** Discrete mode has no view of `confidence_A` against `confidence_B`.
- **One image at a time.** Focus Item shows a single instance's image.
- **Row ids.** Boxer's `Id` column is a row index (0–9,999); our stable ID is the separate `sample_id` feature.
- **External fonts and icons.** They come from Google Fonts and jsDelivr. Offline, icons show as words.
- **Default example dataset.** On each page load Boxer first tries to load its Iris example from GitHub. Offline, it shows a "Dataset load failed … CORS extension" alert: click OK, no extension is needed.
- **Baseline classifiers.** Boxer adds Oracle, Majority and Random classifiers automatically. They must be excluded again after every page reload.

**Troubleshooting.** See [`tools/boxer/README.md`](tools/boxer/README.md#troubleshooting). It covers
the startup alert, degraded icons, data URLs that do not load (use `127.0.0.1` for both Boxer and
the data), checksum errors, and port conflicts.

## Current Results (frozen)

| Experiment | Model A (CNN) | Model B (MLP) | Both correct | Both wrong | Only A correct | Only B correct |
|---|---|---|---|---|---|---|
| fmnist_natural | 90.16% | 89.05% | 8552 | 631 | 464 | 353 |
| mnist_diagnostic | 98.84% | 96.12% | 9553 | 57 | 331 | 59 |

MNIST diagnostic manipulations, applied to the training split only: model A has 90% of digit 7 removed, and model B has 20% of labels flipped between 4 and 9. Both weaknesses appear in the test predictions (see `exports/mnist_diagnostic/diagnostics.json`).

## Working Together

- **Where to put things.** Code goes in the folder for its component. New views go in `web/js/views/`, one file per view. New offline analyses get their own subfolder in `analysis/`. Notes go in `evaluation/` or `docs/`.
- **`exports/` is the shared contract.** The web UI and analyses only read from it. If you need a new field, change `pipeline/` and re-export rather than editing the JSON by hand, then run `verify_outputs.py`.
- **Keep the audit key private.** Never fetch `analysis/label_audit/private/` from the UI or show it to reviewers.
- **Branches.** Work on a branch (e.g. `web/paired-scatter`, `analysis/label-audit`) and open a pull request into `main`. Keep large generated files out of commits unless they belong to `exports/` or `models/`.

## Next Steps

- [x] Train classifiers and export predictions
- [ ] Sketch alternatives for displaying both models' confidence
- [x] Build the interactive prototype (overview, paired-score view, gallery)
- [x] Build reference views (confusion matrices, original Boxer as a local app)
- [x] Label-audit ranking and random baseline
- [ ] Run formative walkthroughs and document cases
- [ ] Prepare the final presentation and report

## References

- Ren et al. (2016). Squares: Supporting Interactive Performance Analysis for Multiclass Classifiers.
- Gleicher, M., Barve, A., Yu, X., and Heimerl, F. (2020). Boxer: Interactive Comparison of Classifier Results. Computer Graphics Forum, 39(3), 181–193. https://doi.org/10.1111/cgf.13972
- Görtler et al. (2022). Neo: Generalizing Confusion Matrix Visualization to Hierarchical and Multi-Output Labels.
- LeCun et al. (1998). Gradient-Based Learning Applied to Document Recognition.
- Xiao et al. (2017). Fashion-MNIST: A Novel Image Dataset for Benchmarking Machine Learning Algorithms.
