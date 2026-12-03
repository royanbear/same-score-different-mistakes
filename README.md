# Same Score, Different Mistakes

Interactive Comparison of Where Two Classifiers Fail

A course project for DS-GA 3001: Visualization for Machine Learning.

Team: Xiang Chen, Chengzhi He, and Ruoyan Xiong

## Project Status

| Component | Status |
|---|---|
| Models and prediction export (`pipeline/`, `exports/`) | Done: models trained, frozen and exported; checks pass |
| Interactive interface (`web/`) | Starter page loads the exports; views not yet built |
| Reference views: confusion matrices, Boxer (`web/baselines/`) | Not started |
| Label-audit analysis (`analysis/`) | Audit copy and key ready; ranking not yet written |
| Formative walkthroughs (`evaluation/`) | Protocol template ready; no sessions yet |
| Presentation and report (`report/`) | Not started |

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
│   └── baselines/          confusion matrices, Boxer or Boxer-inspired baseline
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
- [ ] Build the interactive prototype (overview, paired-score view, gallery)
- [ ] Build reference views (confusion matrices, Boxer)
- [ ] Label-audit ranking and random baseline
- [ ] Run formative walkthroughs and document cases
- [ ] Prepare the final presentation and report

## References

- Ren et al. (2016). Squares: Supporting Interactive Performance Analysis for Multiclass Classifiers.
- Gleicher et al. (2020). Boxer: Interactive Comparison of Classifier Results.
- Görtler et al. (2022). Neo: Generalizing Confusion Matrix Visualization to Hierarchical and Multi-Output Labels.
- LeCun et al. (1998). Gradient-Based Learning Applied to Document Recognition.
- Xiao et al. (2017). Fashion-MNIST: A Novel Image Dataset for Benchmarking Machine Learning Algorithms.
