"""Sanity checks on the exported files. Run after run_pipeline.py."""
import hashlib
import json
import sys

import numpy as np
from PIL import Image

from config import AUDIT_KEY_DIR, AUDIT_N, MODEL_DIR, EXPERIMENTS, OUT_DIR
from data import load_dataset

ok = True


def check(cond, msg):
    global ok
    print(("PASS " if cond else "FAIL ") + msg)
    ok &= bool(cond)


for name, exp in EXPERIMENTS.items():
    out = OUT_DIR / name
    if not (out / "predictions.json").exists():
        print(f"skip {name} (not run)")
        continue
    print(f"--- {name}")
    P = json.loads((out / "predictions.json").read_text())
    recs, meta = P["records"], P["meta"]
    D = load_dataset(exp["dataset"])
    npz = np.load(MODEL_DIR / name / "test_probs.npz")

    check(len(recs) == 10000 == meta["n"], "10,000 records")
    check(len({r["id"] for r in recs}) == len(recs), "unique ids")
    check(all(r["label"] == int(D["y_test"][r["index"]]) for r in recs), "labels match official test set")
    check(all(r["predA"] == int(np.argmax(npz["probs_A"][r["index"]])) and
              r["predB"] == int(np.argmax(npz["probs_B"][r["index"]])) for r in recs),
          "predicted labels match frozen probabilities")
    check(all(abs(r["cA"] - max(r["scoresA"])) < 1e-4 and abs(r["cB"] - max(r["scoresB"])) < 1e-4
              for r in recs), "cA/cB = score of own predicted class")
    regroup = {(True, True): "both_correct", (False, False): "both_wrong",
               (True, False): "only_A_correct", (False, True): "only_B_correct"}
    check(all(r["group"] == regroup[(r["predA"] == r["label"], r["predB"] == r["label"])] for r in recs),
          "correctness groups consistent")
    counts = {g: sum(r["group"] == g for r in recs) for g in regroup.values()}
    check(counts == meta["group_counts"] and sum(counts.values()) == 10000, f"group counts {counts}")
    acc_a = np.mean([r["predA"] == r["label"] for r in recs])
    check(abs(acc_a - meta["models"]["A"]["test_accuracy"]) < 1e-4, f"accuracy A {acc_a:.4f}")
    img = np.array(Image.open(out / "sprite.png"))
    check(img.shape == (2800, 2800), "sprite 100x100 tiles of 28px")
    j = 4321
    r_, c_ = divmod(j, 100)
    check(np.array_equal(img[r_*28:(r_+1)*28, c_*28:(c_+1)*28], D["x_test"][j]), "sprite tile matches image")
    man = json.loads((out / "manifest_sha256.json").read_text())
    for f, h in man.items():
        check(hashlib.sha256((out / f).read_bytes()).hexdigest() == h, f"sha256 {f}")

    if exp["make_audit"]:
        A = json.loads((out / "predictions_audit.json").read_text())["records"]
        key = json.loads((AUDIT_KEY_DIR / "audit_key.json").read_text())["altered"]
        diff = [a for a, r in zip(A, recs) if a["label"] != r["label"]]
        check(len(diff) == AUDIT_N == len(key), f"{AUDIT_N} altered labels")
        check({d["id"] for d in diff} == {k["id"] for k in key}, "audit key matches altered ids")
        check(all(a["predA"] == r["predA"] and a["scoresB"] == r["scoresB"] for a, r in zip(A, recs)),
              "audit copy keeps predictions unchanged")

print("ALL PASS" if ok else "SOME CHECKS FAILED")
sys.exit(0 if ok else 1)
