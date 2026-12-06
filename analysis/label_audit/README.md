# Label-audit ranking (supporting analysis)

Tests a candidate-ranking heuristic, not the visualization (proposal §4.4).

**Inputs**
- `exports/mnist_diagnostic/predictions_audit.json`: recorded labels include 100 altered ones
- `private/audit_key.json`: which IDs were altered and their original labels. **Scoring only.**

**Procedure**
1. Pool: instances where at least one model disagrees with the recorded label.
2. Rank by the highest `c` among the disagreeing models; break ties by `id`; keep scores ≥ 0.9.
3. With k qualifying, inspect m = min(100, k). Precision@m = planted mislabels in top m / m. Recovery = planted mislabels in top m / 100. If m = 0, recovery is 0 and precision is undefined.
4. Baseline: 1,000 fixed-seed random samples of size m from the unfiltered pool. Report mean precision and its spread.

## Reproduce the result

Run from the repository root with Python 3.8 or later. The script uses the standard library.

```bash
python analysis/label_audit/rank_candidates.py --output analysis/label_audit/results.json
```

Omit `--output` to print the aggregate JSON. The [committed result](results.json) records the input hashes, tie-break, threshold, inspection budget and random seed. The CSV hash uses LF line endings to match the Git version across platforms.

Of 546 candidates, 235 met the threshold. The top 100 contained 89 of the 100 planted changes, giving a precision@100 and recovery of 89%. In 1,000 draws of 100 candidates from the full disagreement pool, the mean was 18.308 hits (SD 3.403; central 95% of draws: 12–25). The seed was 3001. See the [evaluation notes](../../report/evaluation.md) for the corruption setup and the role of model agreement.
