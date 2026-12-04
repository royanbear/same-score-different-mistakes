# tools/boxer: run the original Boxer locally

These scripts install and serve the **original, unmodified Boxer** (Gleicher et al., 2020) as a
separate local application and convert our two frozen datasets into its format. Boxer is a
reference system for the evaluation; it is not part of our dashboard and is never embedded in it.
What Boxer is, its license and its limitations are covered in
[`web/baselines/boxer/README.md`](../../web/baselines/boxer/README.md). The task script is in
[`web/baselines/boxer/walkthrough.md`](../../web/baselines/boxer/walkthrough.md).

## Quick start

From the repository root:

```bash
pip install -r requirements.txt            # only Pillow is needed for these tools
python3 tools/boxer/setup_boxer.py         # first time: download, verify, convert, validate (~10 s)
python3 tools/boxer/serve_boxer.py         # http://127.0.0.1:8765/  (Ctrl+C to stop)
```

Then in Boxer: click the round **+** button (top left), paste one of these URLs into **Enter Custom
Dataset URL**, and click **Load**:

```
http://127.0.0.1:8765/data/fmnist_natural/
http://127.0.0.1:8765/data/mnist_diagnostic/
```

The dashboard's **Open Boxer ↗** entry (next to its tabs) shows the URL for the dataset currently
selected in the dashboard, copies it, and opens Boxer in a new tab.

## Files

| File | What it does |
|---|---|
| `setup_boxer.py` | One-command setup. Checks dependencies; downloads the pinned Boxer build and verifies each file's SHA-256; adds the upstream LICENSE and README; converts both datasets; validates; prints the next steps. Rerunning it skips every step that is already up to date. |
| `convert_data.py` | Converts `exports/<dataset>/predictions.json` and `sprite.png` into Boxer's format. Reruns only when a source file or the converter itself has changed (hash stamp in `conversion.json`). |
| `serve_boxer.py` | Static server for the Boxer build plus the converted data, bound to `127.0.0.1` only. Directory listings are disabled. |
| `validate_boxer.py` | Data checks (no browser needed). With `--browser`, it also drives the real Boxer UI in headless Chrome. |
| `boxer_common.py` | Shared paths and the pinned upstream revision with its file hashes. |

Everything generated goes to `tools/boxer/local/`, which is gitignored:

```
tools/boxer/local/
├── downloads/                  cached upstream archive, LICENSE, README
└── site/                       the directory that serve_boxer.py serves
    ├── index.html, css/, js/, favicon.ico, reset.css, .nojekyll   unmodified Boxer build
    ├── BOXER_LICENSE, BOXER_README.md                             upstream license and README
    ├── BOXER_UPSTREAM.json                                        pinned revision + file hashes
    ├── data/<dataset>/results.csv, features.csv, manifest.json, conversion.json
    └── img/<dataset>/00000.png … 09999.png                        28×28 tiles (20,000 files)
```

Nothing in `tools/boxer/local/` should be committed. To start over, delete the folder and rerun the setup.

## Dependencies

- **Python 3.8+** and **Pillow** (already listed in `requirements.txt`). Everything else comes from the standard library.
- **Internet, first run only.** The setup downloads the archive from `codeload.github.com` and the license and readme from `raw.githubusercontent.com`. Later runs use the cached copy in `local/downloads/`.
- **Google Chrome or Chromium, optional.** Needed only for `validate_boxer.py --browser`. It is found automatically on macOS, Windows and Linux; otherwise pass `--chrome /path/to/chrome` or set `CHROME`.

The tools do not install packages, change global settings, or need a browser extension.

## Pinned upstream

| | |
|---|---|
| Repository | https://github.com/uwgraphics/BoxerRelease |
| Build used | `gh-pages` branch, commit `6fdb1e093bc5e73c6f5a13a6f1c63c1c9b532244` (deploy of `a8387d8`) |
| Source commit | `a8387d8770a21cc1e12082254b1a0c0e647cbf87` (master); LICENSE and README taken from here |
| License | MIT, © 2021 UW Graphics Group (kept as `local/site/BOXER_LICENSE`) |

This is the official prebuilt distribution. It is not rebuilt from source and no file is
changed. The setup refuses an archive whose file list or hashes differ from those in
`boxer_common.py`.

**Offline or restricted network.** Download
`https://codeload.github.com/uwgraphics/BoxerRelease/tar.gz/6fdb1e093bc5e73c6f5a13a6f1c63c1c9b532244`
on another machine, then run:

```bash
python3 tools/boxer/setup_boxer.py --archive /path/to/BoxerRelease-6fdb1e0.tar.gz
```

The LICENSE and README must still be downloaded once, or placed in `tools/boxer/local/downloads/`
as `BOXER_LICENSE` and `BOXER_README.md`.

## Converted format

`results.csv`:
- One row per test instance, in the original record order.
- Columns `id,actual,ModelA_CNN,ModelB_MLP`. Values are class names.

`features.csv`:
- Same `id` column and the same row order.
- `sample_id`: the stable ID, identical to `id`.
- `test_index`: position in the official test set and in `sprite.png`.
- `confidence_A`, `confidence_B`: each model's score for its *own predicted class*. They are uncalibrated, declared as ratio features with bounds `[0, 1]`, and written at full stored precision.
- `image`: relative URL of the 28×28 tile.

`manifest.json` lists the classes, the two classifiers and the feature types.

The converter reads only `records` (fields `id`, `index`, `label`, `predA`, `predB`, `cA`, `cB`),
`meta.class_names` and `meta.label_set`, and requires `meta.label_set == "original"`. It never
reads or writes:
- the `group` field or `meta.models` (the training manipulations);
- `diagnostics.json` or `predictions_audit.json`;
- anything under `analysis/`.

The data validator checks for such leaks.

## Validation

```bash
python3 tools/boxer/validate_boxer.py              # data checks (~3 s)
python3 tools/boxer/validate_boxer.py --browser    # + drives the real Boxer UI in headless Chrome (~80 s)
python3 tools/boxer/validate_boxer.py --browser --screenshots DIR
```

The data checks, for each dataset:
- 10,000 rows, unique IDs, original order, and identical IDs and order in both CSVs.
- Labels, predictions and confidences equal to the JSON, with confidences in `[0, 1]`.
- Every tile pixel-identical to its crop of the sprite.
- Manifest contents, no leaked fields or files.
- Correctness sets computed from the CSVs (A wrong, B wrong, both wrong, only A or only B correct, at least one wrong, exactly one wrong) equal to the same sets computed from the JSON.

The browser mode:
- Loads both datasets through Boxer's own **+ → Enter Custom Dataset URL** dialog.
- Excludes Boxer's automatic baseline classifiers.
- Builds the selections with Boxer's own controls: Performance segments, ∩ − ∪ ⊕, class bars, confidence histogram bins.
- Reads the counts from Boxer's Selection History.
- Checks Instance List ordering and Focus Item images, then resets the workspace.

The test-only expected counts live in `validate_boxer.py`. Nothing in the application or the
converted data depends on them.

`setup_boxer.py` runs the data checks automatically (skip with `--skip-validate`).

## Ports and servers

- The default address is `http://127.0.0.1:8765/`.
- Port already in use by **this** Boxer server (checked through its `BOXER_UPSTREAM.json`): `serve_boxer.py` prints the URLs and exits. Nothing is restarted.
- Port in use by **another program**: it prints that program (from `lsof`) and exits without stopping anything. Choose another port with `python3 tools/boxer/serve_boxer.py --port 8775`, and open the dashboard with a matching override: `http://localhost:8000/web/?boxer=http://127.0.0.1:8775/`. The override accepts only `127.0.0.1` or `localhost` addresses.
- `--open` also opens Boxer in the default browser; `--verbose` logs every request.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Boxer shows *"Dataset load failed. Please make sure turn on the CORS extension"* when it opens | Boxer tries to download its built-in example (Iris) from GitHub at startup. If there is no internet access, that download fails. Click **OK**; our datasets load normally afterwards. **Do not** install a CORS extension. |
| Icons show as words (e.g. `close`, `add`) or radio buttons are missing | Boxer loads its fonts and icons from Google Fonts and jsDelivr. Without internet it still works, but these controls look degraded. |
| "Dataset load failed" after pasting our URL | The URL must be exactly `http://127.0.0.1:8765/data/<dataset>/` (with the trailing slash), and Boxer must be open at the **same** address, `http://127.0.0.1:8765/`. The online demo at uwgraphics.github.io cannot read local data (browser security), and neither can a page opened via `localhost` while the data URL says `127.0.0.1`, or the other way round. |
| Setup says *checksum mismatch* | The downloaded archive is not the pinned build (corrupt or changed). Delete `tools/boxer/local/downloads/` and rerun the setup. |
| `validate_boxer.py --browser` times out starting Chrome on Apple Silicon | Usually an x86 Python running under Rosetta. The script already starts Chrome natively (`arch -arm64`); if it still fails, pass `--chrome` explicitly or use a native Python. |
| A native "no selection" alert in Boxer | Boxer's Focus Item shows this when it is in *Selection 1* mode and the selection is cleared. Click OK; switch Focus Item to **All** before using **Clear both** or **Reset history**. |
