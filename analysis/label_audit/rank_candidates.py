#!/usr/bin/env python3
"""Reproduce Team 6's MNIST planted-label audit (proposal §4.4).

From the repository root:
  python analysis/label_audit/rank_candidates.py
  python analysis/label_audit/rank_candidates.py --output analysis/label_audit/results.json

The ranking uses only the audit labels and frozen model predictions. The scoring
key is read after candidate selection. The output contains aggregate results.
"""
import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path
from statistics import mean, pstdev

AUDIT = "exports/mnist_diagnostic/predictions_audit.json"
ORIGINAL = "exports/mnist_diagnostic/predictions.csv"
KEY = "analysis/label_audit/private/audit_key.json"
COMMIT = "e2ba9eef1784694878e0021145379746859cc8fb"
MASK32 = (1 << 32) - 1


class XorShift32:
    """Reproduce the published baseline, independent of Python RNG versions."""
    def __init__(self, seed):
        if not 1 <= seed <= MASK32:
            raise ValueError("seed must be in 1..4294967295")
        self.state = seed

    def draw_index(self, size):
        x = self.state
        x ^= (x << 13) & MASK32
        x ^= x >> 17
        x ^= (x << 5) & MASK32
        self.state = x & MASK32
        return (self.state * size) >> 32


def candidate_score(row):
    """Use only top-class scores of models that disagree with the audit label."""
    label = row["label"]
    scores = [row[f"c{m}"] for m in "AB" if row[f"pred{m}"] != label]
    return max(scores) if scores else None


def ranked(pool, threshold):
    return sorted((pair for pair in pool if pair[0] >= threshold),
                  key=lambda pair: (-pair[0], pair[1]))


def verify_inputs(records, original_raw, altered_records):
    """Scoring-time only: validate the key and frozen prediction alignment."""
    original_rows = list(csv.DictReader(io.StringIO(original_raw.decode("utf-8"))))
    original = {r["id"]: r for r in original_rows}
    altered = {r["id"]: (r["original_label"], r["audit_label"]) for r in altered_records}
    if len(original) != len(original_rows) or len(altered) != len(altered_records):
        raise ValueError("Duplicate IDs in original predictions or scoring key")
    if len(original) != len(records) or set(original) != {r["id"] for r in records}:
        raise ValueError("Audit and original exports contain different test IDs")
    observed = {}
    for r in records:
        o = original[r["id"]]
        if any(int(o[f]) != r[f] for f in ("index", "predA", "predB")):
            raise ValueError("Predicted classes/indices changed between frozen exports")
        if any(float(o[f]) != r[f] for f in ("cA", "cB")):
            raise ValueError("Prediction scores changed between frozen exports")
        if int(o["label"]) != r["label"]:
            observed[r["id"]] = (int(o["label"]), r["label"])
    if observed != altered or len(altered) != 100:
        raise ValueError("The scoring key does not match the 100 frozen label changes")
    return frozenset(altered)


def simulate(pool, planted, budget, draws, seed):
    rng = XorShift32(seed)
    hits = []
    flags = [sample in planted for _, sample in pool]
    for _ in range(draws):
        selected = set()
        while len(selected) < budget:
            selected.add(rng.draw_index(len(flags)))
        hits.append(sum(flags[i] for i in selected))
    ordered = sorted(hits)
    central = [ordered[min(draws - 1, draws * 25 // 1000)],
               ordered[max(0, (draws * 975 + 999) // 1000 - 1)]]
    return {"draws": draws, "seed": seed, "rng": "xorshift32",
            "pool_order": "frozen JSON order", "sample_without_replacement": True,
            "mean_hits": mean(hits), "sd_hits_population": pstdev(hits),
            "empirical_central_95pct_hits": central,
            "expected_hits_uniform_exact": budget * sum(flags) / len(flags) if flags else 0.0,
            "mean_precision": mean(hits) / budget if budget else None,
            "sd_precision_population": pstdev(hits) / budget if budget else None}


def run(read, threshold=0.90, budget=100, draws=1000, seed=3001):
    if not 0 <= threshold <= 1 or budget < 1 or draws < 1:
        raise ValueError("Threshold must be in [0, 1]; budget and draws must be positive")
    audit_raw = read(AUDIT)
    audit = json.loads(audit_raw)
    records = audit["records"]
    if len(records) != audit["meta"]["n"] or len({r["id"] for r in records}) != len(records):
        raise ValueError("Missing or duplicate test IDs in frozen export")
    if audit["meta"].get("experiment") != "mnist_diagnostic" or audit["meta"].get("label_set") != "audit":
        raise ValueError("This must be the frozen MNIST diagnostic audit export")
    if any(not math.isfinite(r[f]) or not 0 <= r[f] <= 1 for r in records for f in ("cA", "cB")):
        raise ValueError("Frozen prediction scores must be finite in [0, 1]")
    pool = [(s, r["id"]) for r in records if (s := candidate_score(r)) is not None]
    selected = ranked(pool, threshold)
    top = selected[:budget]
    m = len(top)
    key_raw = read(KEY)  # deliberately after ranking
    original_raw = read(ORIGINAL)  # original labels also isolated from ranking
    planted = verify_inputs(records, original_raw, json.loads(key_raw)["altered"])
    hits = sum(sample in planted for _, sample in top)
    return {
        "reference_commit": COMMIT, "input_sha256": {
            AUDIT: hashlib.sha256(audit_raw).hexdigest(),
            ORIGINAL: hashlib.sha256(original_raw.replace(b"\r\n", b"\n")).hexdigest(),
            KEY: hashlib.sha256(key_raw).hexdigest(),
        },
        "dataset": "MNIST diagnostic / test with planted label alterations",
        "test_records": len(records), "planted_label_changes": len(planted),
        "score_rule": "maximum top-class score among models disagreeing with audit label",
        "tie_break": "ascending lexical sample ID", "threshold_inclusive": threshold,
        "candidate_pool": len(pool), "above_or_equal_threshold": len(selected),
        "inspection_budget_cap": budget, "inspected_m": m, "planted_changes_found": hits,
        "precision_at_m": hits / m if m else None, "recovery": hits / len(planted),
        "sample_random_baseline": simulate(pool, planted, m, draws, seed),
        "limitation": "Measures recovery of planted changes under this benchmark, not real label quality or UI usability.",
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2], help="repository root")
    ap.add_argument("--output", type=Path, help="write JSON here instead of stdout")
    ap.add_argument("--threshold", type=float, default=.90)
    ap.add_argument("--budget", type=int, default=100)
    ap.add_argument("--draws", type=int, default=1000)
    ap.add_argument("--seed", type=int, default=3001)
    a = ap.parse_args()
    data = run(lambda path: (a.repo / path).read_bytes(), a.threshold, a.budget, a.draws, a.seed)
    rendered = json.dumps(data, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
    if a.output:
        a.output.write_bytes(rendered.encode("utf-8"))
    else:
        print(rendered, end="")


if __name__ == "__main__":
    main()
