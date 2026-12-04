#!/usr/bin/env python3
"""Convert the frozen exports into Boxer's dataset format (our code, not Boxer's).

    python3 tools/boxer/convert_data.py            # convert datasets whose sources changed
    python3 tools/boxer/convert_data.py --force    # regenerate everything

Read-only on the project: reads exports/<dataset>/predictions.json (only `records`,
`meta.class_names` and `meta.label_set`) and exports/<dataset>/sprite.png. Never reads
meta.models (it describes the training manipulations), the `group` field,
predictions_audit.json, or anything under analysis/.

Output (gitignored), per dataset, in tools/boxer/local/site/:
    data/<dataset>/results.csv     id, actual, ModelA_CNN, ModelB_MLP        (class names)
    data/<dataset>/features.csv    id, sample_id, test_index, confidence_A, confidence_B, image
    data/<dataset>/manifest.json   datasetName, classes, classifiers, features
    data/<dataset>/conversion.json provenance: source hashes, converter hash, counts
    img/<dataset>/<index:05d>.png  28x28 tile from sprite.png

Format verified against the BoxerRelease parser (client/src/store.ts, changedDataset) and the
official example datasets (iris; CIFAR flowers uses the same `image` URL feature).
"""
from __future__ import annotations

import argparse
import csv
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from boxer_common import (CLASSIFIER_COLUMNS, DATASETS, EXPORTS_DIR, SITE_DIR, fail,  # noqa: E402
                          read_json, sha256_file)

CONVERTER_FILE = Path(__file__).resolve()
TILE = 28
SPRITE_COLS = 100


def source_stamp(dataset: str) -> dict:
    """Hashes that decide whether the generated files are up to date."""
    src = EXPORTS_DIR / dataset
    return {
        "predictions.json": sha256_file(src / "predictions.json"),
        "sprite.png": sha256_file(src / "sprite.png"),
        "converter": sha256_file(CONVERTER_FILE),
    }


def is_current(dataset: str) -> bool:
    stamp_file = SITE_DIR / "data" / dataset / "conversion.json"
    if not stamp_file.is_file():
        return False
    try:
        stamp = read_json(stamp_file)
    except ValueError:
        return False
    if stamp.get("sources") != source_stamp(dataset):
        return False
    n = stamp.get("records", -1)
    data_ok = all((SITE_DIR / "data" / dataset / f).is_file() for f in ("results.csv", "features.csv", "manifest.json"))
    img_dir = SITE_DIR / "img" / dataset
    return data_ok and img_dir.is_dir() and sum(1 for _ in img_dir.glob("*.png")) == n


def convert(dataset: str) -> dict:
    try:
        from PIL import Image
    except ImportError:
        fail("Pillow is required (pip install pillow; it is already listed in requirements.txt).")

    src = EXPORTS_DIR / dataset
    payload = read_json(src / "predictions.json")
    meta, records = payload["meta"], payload["records"]
    if meta.get("label_set") != "original":
        fail(f"{dataset}: expected the original recorded labels, found label_set={meta.get('label_set')!r}.")
    names = [str(c) for c in meta["class_names"]]   # the only other meta field used

    # Build in a temporary sibling, then swap in, so an interrupted run never leaves a mix.
    tmp_data = SITE_DIR / "data" / f".{dataset}.tmp"
    tmp_img = SITE_DIR / "img" / f".{dataset}.tmp"
    for d in (tmp_data, tmp_img):
        shutil.rmtree(d, ignore_errors=True)
        d.mkdir(parents=True)

    with open(tmp_data / "results.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "actual", *CLASSIFIER_COLUMNS.values()])
        for r in records:   # original record order
            w.writerow([r["id"], names[r["label"]], *(names[r[k]] for k in CLASSIFIER_COLUMNS)])

    with open(tmp_data / "features.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "sample_id", "test_index", "confidence_A", "confidence_B", "image"])
        for r in records:
            # Relative URL: resolved against the Boxer page, i.e. served from the same origin.
            w.writerow([r["id"], r["id"], r["index"], repr(float(r["cA"])), repr(float(r["cB"])),
                        f"img/{dataset}/{r['index']:05d}.png"])

    manifest = {
        "datasetName": dataset,
        "classes": names,
        "classifiers": list(CLASSIFIER_COLUMNS.values()),
        "features": {
            "sample_id": {"type": "nominal",
                          "description": "stable sample ID (the id field of exports/<dataset>/predictions.json)"},
            "test_index": {"type": "nominal",
                           "description": "position in the official test set and in sprite.png"},
            "confidence_A": {"type": "ratio", "bounds": [0.0, 1.0],
                             "description": "Model A (CNN) score for its own predicted class; uncalibrated"},
            "confidence_B": {"type": "ratio", "bounds": [0.0, 1.0],
                             "description": "Model B (MLP) score for its own predicted class; uncalibrated"},
            "image": {"type": "nominal", "description": "28x28 test image (shown by the Focus Item view)"},
        },
    }
    (tmp_data / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    with Image.open(src / "sprite.png") as sprite:
        sprite.load()
        for r in records:
            i = r["index"]
            x, y = (i % SPRITE_COLS) * TILE, (i // SPRITE_COLS) * TILE
            sprite.crop((x, y, x + TILE, y + TILE)).save(tmp_img / f"{i:05d}.png", optimize=True)

    stamp = {"dataset": dataset, "records": len(records), "sources": source_stamp(dataset),
             "note": "Generated by tools/boxer/convert_data.py. Do not edit; rerun setup instead."}
    (tmp_data / "conversion.json").write_text(json.dumps(stamp, indent=2), encoding="utf-8")

    for tmp, final in ((tmp_data, SITE_DIR / "data" / dataset), (tmp_img, SITE_DIR / "img" / dataset)):
        shutil.rmtree(final, ignore_errors=True)
        tmp.rename(final)
    return stamp


def ensure(force: bool = False, quiet: bool = False) -> list[str]:
    """Convert every dataset that is missing or outdated. Returns the converted names."""
    done = []
    for ds in DATASETS:
        for f in ("predictions.json", "sprite.png"):
            if not (EXPORTS_DIR / ds / f).is_file():
                fail(f"Missing exports/{ds}/{f}. Run this from a complete clone of the repository.")
        if not force and is_current(ds):
            if not quiet:
                print(f"  ✓ {ds}: converted data is up to date (source hashes unchanged)")
            continue
        print(f"  … {ds}: converting 10,000 records and extracting images", flush=True)
        stamp = convert(ds)
        print(f"  ✓ {ds}: wrote {stamp['records']:,} records and {stamp['records']:,} images")
        done.append(ds)
    return done


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--force", action="store_true", help="regenerate even if the sources are unchanged")
    args = ap.parse_args()
    SITE_DIR.mkdir(parents=True, exist_ok=True)
    ensure(force=args.force)
