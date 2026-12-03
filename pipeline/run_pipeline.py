"""Part 1 end to end: prepare data, train/tune A and B on validation, freeze, export.

Usage:
    python run_pipeline.py                      # all experiments
    python run_pipeline.py mnist_diagnostic     # just one
"""
import hashlib
import json
import sys
import time

import joblib
import numpy as np
import torch
from PIL import Image

from config import AUDIT_KEY_DIR, AUDIT_N, MODEL_DIR, DATASETS, EXPERIMENTS, OUT_DIR, SEED
from data import (apply_manipulation, load_dataset, make_audit_labels,
                  stratified_split, test_ids)
from models import cnn_predict_proba, mlp_predict_proba, train_cnn, train_mlp

GROUPS = {(True, True): "both_correct", (False, False): "both_wrong",
          (True, False): "only_A_correct", (False, True): "only_B_correct"}


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def build_records(ids, y, probs_a, probs_b):
    pa, pb = probs_a.argmax(1), probs_b.argmax(1)
    recs = []
    for i in range(len(ids)):
        recs.append({
            "id": ids[i],
            "index": i,                       # position in sprite.png / test set
            "label": int(y[i]),               # recorded label
            "predA": int(pa[i]), "predB": int(pb[i]),
            "cA": round(float(probs_a[i, pa[i]]), 4),   # score for A's own predicted class
            "cB": round(float(probs_b[i, pb[i]]), 4),
            "group": GROUPS[(bool(pa[i] == y[i]), bool(pb[i] == y[i]))],
            "scoresA": [round(float(v), 4) for v in probs_a[i]],
            "scoresB": [round(float(v), 4) for v in probs_b[i]],
        })
    return recs


def group_counts(recs):
    out = {g: 0 for g in GROUPS.values()}
    for r in recs:
        out[r["group"]] += 1
    return out


def write_json(path, obj):
    path.write_text(json.dumps(obj, separators=(",", ":")))
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_csv(path, recs):
    cols = ["id", "index", "label", "predA", "predB", "cA", "cB", "group"]
    lines = [",".join(cols + [f"sA_{k}" for k in range(10)] + [f"sB_{k}" for k in range(10)])]
    for r in recs:
        lines.append(",".join([str(r[c]) for c in cols]
                              + [str(v) for v in r["scoresA"]] + [str(v) for v in r["scoresB"]]))
    path.write_text("\n".join(lines) + "\n")


def write_sprite(path, x, cols=100):
    n, h, w = x.shape
    rows = int(np.ceil(n / cols))
    sheet = np.zeros((rows * h, cols * w), dtype=np.uint8)
    for i in range(n):
        r, c = divmod(i, cols)
        sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = x[i]
    Image.fromarray(sheet, mode="L").save(path, optimize=True)


def diagnostics(exp, y, probs_a, probs_b, names):
    pa, pb = probs_a.argmax(1), probs_b.argmax(1)
    recall = lambda p, c: float((p[y == c] == c).mean())
    d = {"per_class_recall": {
        "A": {names[c]: round(recall(pa, c), 4) for c in range(10)},
        "B": {names[c]: round(recall(pb, c), 4) for c in range(10)}}}
    ma = exp["manip_A"]
    if ma and ma["type"] == "remove_class":
        c = ma["cls"]
        mask = y == c
        wrong = mask & (pa != c)
        d["A_remove_class"] = {
            "class": names[c],
            "A_recall": round(recall(pa, c), 4), "B_recall": round(recall(pb, c), 4),
            "A_mean_recall_other_classes": round(float(np.mean([recall(pa, k) for k in range(10) if k != c])), 4),
            "A_wrong_predicted_as": {names[k]: int((pa[wrong] == k).sum()) for k in range(10) if (pa[wrong] == k).any()},
            "A_mean_cA_on_wrong": round(float(probs_a[wrong].max(1).mean()), 4) if wrong.any() else None,
            "A_predicts_class_when_not_true": int(((pa == c) & ~mask).sum()),
        }
    mb = exp["manip_B"]
    if mb and mb["type"] == "flip_pair":
        a, b = mb["pair"]
        pair_mask = (y == a) | (y == b)
        conf = lambda p, s, t: int(((y == s) & (p == t)).sum())
        d["B_flip_pair"] = {
            "pair": [names[a], names[b]],
            f"A_{a}_as_{b}": conf(pa, a, b), f"A_{b}_as_{a}": conf(pa, b, a),
            f"B_{a}_as_{b}": conf(pb, a, b), f"B_{b}_as_{a}": conf(pb, b, a),
            "B_mean_cB_correct_in_pair": round(float(probs_b[pair_mask & (pb == y)].max(1).mean()), 4),
            "B_mean_cB_correct_other": round(float(probs_b[~pair_mask & (pb == y)].max(1).mean()), 4),
            "A_mean_cA_correct_in_pair": round(float(probs_a[pair_mask & (pa == y)].max(1).mean()), 4),
            "A_mean_cA_correct_other": round(float(probs_a[~pair_mask & (pa == y)].max(1).mean()), 4),
        }
    return d


def run(exp_name):
    exp = EXPERIMENTS[exp_name]
    ds = exp["dataset"]
    names = DATASETS[ds]["class_names"]
    out = OUT_DIR / exp_name
    mdir = MODEL_DIR / exp_name
    out.mkdir(parents=True, exist_ok=True)
    mdir.mkdir(parents=True, exist_ok=True)
    log(f"=== {exp_name} ({ds}) ===")

    D = load_dataset(ds)
    tr_idx, va_idx = stratified_split(D["y_train"])
    x_tr, y_tr = D["x_train"][tr_idx], D["y_train"][tr_idx]
    x_va, y_va = D["x_train"][va_idx], D["y_train"][va_idx]

    xa, ya, log_a = apply_manipulation(x_tr, y_tr, exp["manip_A"], SEED + 1)
    xb, yb, log_b = apply_manipulation(x_tr, y_tr, exp["manip_B"], SEED + 2)
    log(f"train A n={len(ya)} manip={log_a}")
    log(f"train B n={len(yb)} manip={log_b}")

    cnn, cnn_info = train_cnn(xa, ya, x_va, y_va, log)
    torch.save(cnn.state_dict(), mdir / "model_A_cnn.pt")
    mlp, mlp_info = train_mlp(xb, yb, x_va, y_va, log)
    joblib.dump(mlp, mdir / "model_B_mlp.joblib")

    # Test predictions are computed once, after both models are frozen.
    pA = cnn_predict_proba(cnn, D["x_test"])
    pB = mlp_predict_proba(mlp, D["x_test"])
    y = D["y_test"]
    ids = test_ids(ds, len(y))
    np.savez_compressed(mdir / "test_probs.npz", ids=np.array(ids),
                        y=y, probs_A=pA, probs_B=pB)

    acc_a = float((pA.argmax(1) == y).mean())
    acc_b = float((pB.argmax(1) == y).mean())
    log(f"TEST accuracy A={acc_a:.4f} B={acc_b:.4f}")

    recs = build_records(ids, y, pA, pB)
    meta = {
        "experiment": exp_name, "dataset": ds, "class_names": names,
        "n": len(recs), "image": {"file": "sprite.png", "cols": 100, "size": 28},
        "models": {
            "A": {"name": "SmallCNN (PyTorch)", "test_accuracy": round(acc_a, 4),
                  "selected_on_val": cnn_info["selected"], "train_manipulation": log_a},
            "B": {"name": "MLPClassifier (scikit-learn)", "test_accuracy": round(acc_b, 4),
                  "selected_on_val": mlp_info["selected"], "train_manipulation": log_b},
        },
        "group_counts": group_counts(recs),
        "label_set": "original",
    }
    write_sprite(out / "sprite.png", D["x_test"])
    manifest = {"predictions.json": write_json(out / "predictions.json", {"meta": meta, "records": recs})}
    write_csv(out / "predictions.csv", recs)
    write_json(mdir / "training_log.json", {"A": cnn_info, "B": mlp_info,
                                           "split": {"train": len(tr_idx), "val": len(va_idx), "seed": SEED}})
    diag = diagnostics(exp, y, pA, pB, names)
    write_json(out / "diagnostics.json", diag)

    if exp["make_audit"]:
        y_aud, aud_idx = make_audit_labels(y, AUDIT_N, 10, SEED + 3)
        recs_a = build_records(ids, y_aud, pA, pB)          # same predictions, altered labels
        meta_a = dict(meta, label_set="audit", group_counts=group_counts(recs_a))
        manifest["predictions_audit.json"] = write_json(out / "predictions_audit.json",
                                                        {"meta": meta_a, "records": recs_a})
        AUDIT_KEY_DIR.mkdir(parents=True, exist_ok=True)
        write_json(AUDIT_KEY_DIR / "audit_key.json", {
            "note": "Scoring only. Do not show to reviewers or load in the UI.",
            "altered": [{"id": ids[i], "original_label": int(y[i]), "audit_label": int(y_aud[i])}
                        for i in aud_idx]})
    write_json(out / "manifest_sha256.json", manifest)
    log(f"group counts: {meta['group_counts']}")
    log(f"done -> {out}")


if __name__ == "__main__":
    for name in (sys.argv[1:] or list(EXPERIMENTS)):
        run(name)
