#!/usr/bin/env python3
"""Check both frozen exports and the Fashion-MNIST case walkthrough.

From the repository root:
  python web/tests/visml_verify_checks.py --data-only
  python -m pip install playwright
  python -m playwright install chromium
  python web/tests/visml_verify_checks.py

For an offline run, pass --d3-file /path/to/d3.min.js. Use --chromium PATH
to run an existing Chromium browser, or --screenshots DIRECTORY to save
the two case detail panels.
"""
import argparse
import csv
import functools
import json
import threading
from collections import Counter
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
GROUPS = ("both_correct", "both_wrong", "only_A_correct", "only_B_correct")
CASES = [
    ("only_B_correct", "#EA580C", "fmnist-test-04803", 144, 1),
    ("only_A_correct", "#2563EB", "fmnist-test-07910", 93, 2),
]

def check_data(repo, dataset):
    path = repo / "exports" / dataset
    obj = json.loads((path / "predictions.json").read_text(encoding="utf-8"))
    meta, records = obj["meta"], obj["records"]
    with (path / "predictions.csv").open(encoding="utf-8", newline="") as f:
        csv_rows = list(csv.DictReader(f))
    rows = {row["id"]: row for row in csv_rows}
    assert len(rows) == len(csv_rows), f"Duplicate CSV IDs in {dataset}"
    assert len(rows) == len(records) == meta["n"], dataset
    assert len({r["id"] for r in records}) == len(records), "Duplicate JSON IDs"
    counts = Counter()
    for r in records:
        row = rows[r["id"]]
        for k in ("index", "label", "predA", "predB"):
            assert r[k] == int(row[k]), (r["id"], k)
        a, b = r["predA"] == r["label"], r["predB"] == r["label"]
        group = ("both_correct" if b else "only_A_correct") if a else ("only_B_correct" if b else "both_wrong")
        assert r["group"] == row["group"] == group, r["id"]
        counts[group] += 1
        for m in ("A", "B"):
            score = r[f"c{m}"]
            vec = r[f"scores{m}"]
            assert score == float(row[f"c{m}"]) == vec[r[f"pred{m}"]], r["id"]
            assert vec == [float(row[f"s{m}_{i}"]) for i in range(len(meta["class_names"]))], (r["id"], m)
    assert dict(counts) == meta["group_counts"], (dataset, counts)
    print(dataset, len(records), dict(counts))
    return obj, counts

def check_ui(args, obj, counts):
    from playwright.sync_api import sync_playwright, expect
    names, records = obj["meta"]["class_names"], obj["records"]
    def key(r):
        return (-max(r["cA"] if r["predA"] != r["label"] else -1,
                     r["cB"] if r["predB"] != r["label"] else -1), r["id"])

    class QuietHandler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass
    handler = functools.partial(QuietHandler, directory=str(args.repo))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(**({"executable_path": args.chromium} if args.chromium else {}))
            page = browser.new_page(viewport={"width": 1440, "height": 1000})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            if args.d3_file:
                page.route("https://cdn.jsdelivr.net/npm/d3@7", lambda route:
                           route.fulfill(path=args.d3_file, content_type="application/javascript"))
            page.goto(f"http://127.0.0.1:{server.server_port}/web/")
            page.get_by_label("Dataset", exact=True).select_option("fmnist_natural")
            page.get_by_role("button", name="Reset All").click()
            for group in GROUPS:
                expect(page.locator(f'#paired-chart [data-group="{group}"] .panel-count')).to_have_text(
                    f"n = {counts[group]:,}")
            for model, model_group, model_name in [("A","only_A_correct","CNN"), ("B","only_B_correct","MLP")]:
                label = f"Model {model} ({model_name}) accuracy"
                n_correct = counts["both_correct"] + counts[model_group]
                card = page.locator("#summary .is-overall .stat").filter(has=page.get_by_text(label, exact=True))
                expect(card.locator(".stat-value")).to_have_text(f"{100*n_correct/len(records):.2f}%")

            shirt = names.index("Shirt")
            row = page.locator("#overview-chart g.row").filter(
                has=page.get_by_role("button", name="Select class Shirt", exact=True))
            gallery = page.locator("#gallery-body")
            cards = gallery.locator(".card-inst")
            sort = gallery.locator("#gallery-sort")
            for idx, (group, fill, case_id, count, zero_rank) in enumerate(CASES):
                expected = sorted((r for r in records if r["label"]==shirt and r["group"]==group), key=key)
                assert len(expected) == count and expected[zero_rank]["id"] == case_id, case_id
                row.locator(f'rect.seg[fill="{fill}"]').click()
                if idx == 0:
                    sort.select_option("wrongConf")
                expect(sort).to_have_value("wrongConf")
                expect(gallery.locator(".gallery-info")).to_contain_text(f"of {count:,}")
                expect(page.locator(f'#paired-chart [data-group="{group}"] .panel-count')).to_have_text(f"n = {count:,}")
                expect(cards.nth(zero_rank)).to_have_attribute("aria-label", f"Open details for {case_id}")
                for i, card in enumerate(cards.all()):
                    expect(card.locator(".inst-id")).to_have_text(expected[i]["id"])
                    for k, model in enumerate(("A","B")):
                        expect(card.locator(".inst-pred .score").nth(k)).to_have_text(f'{expected[i][f"c{model}"]:.4f}')
                cards.nth(zero_rank).click()
                dialog = page.get_by_role("dialog")
                expect(dialog).to_be_visible()
                expect(dialog.locator("#detail-title")).to_have_text(case_id)
                r = expected[zero_rank]
                expected_facts = {
                    "Recorded label": names[r["label"]],
                    **{f"Model {m} ({family})": f'{names[r[f"pred{m}"]]} · {r[f"c{m}"]:.4f} ' +
                      ("✓" if r[f"pred{m}"] == r["label"] else "✗")
                      for m, family in (("A", "CNN"), ("B", "MLP"))},
                    "Test index": str(r["index"]),
                }
                for fact, value in expected_facts.items():
                    target = dialog.get_by_role("row").filter(has=page.get_by_role("rowheader", name=fact, exact=True)).get_by_role("cell")
                    expect(target).to_have_text(value)
                if args.screenshots:
                    args.screenshots.mkdir(parents=True, exist_ok=True)
                    dialog.screenshot(path=str(args.screenshots / f"{case_id}.png"))
                page.keyboard.press("Escape")
                expect(dialog).to_be_hidden()
                print(f"PASS {group}: {case_id} gallery rank {zero_rank+1}/{count}; predictions and scores match.")
            page.get_by_role("button", name="Reset All").click()
            expect(gallery.locator(".gallery-info")).to_have_text("No active selection")
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", nargs="?", type=Path, default=REPO_ROOT,
                        help="repository to check (default: this checkout)")
    parser.add_argument("--data-only", action="store_true")
    parser.add_argument("--d3-file", type=Path)
    parser.add_argument("--chromium")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    fmnist, counts = check_data(args.repo, "fmnist_natural")
    check_data(args.repo, "mnist_diagnostic")
    if not args.data_only:
        check_ui(args, fmnist, counts)
    print("PASS frozen predictions" if args.data_only else "PASS frozen predictions and dashboard walkthrough")
if __name__ == "__main__": main()
