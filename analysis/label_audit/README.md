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

Put the script (e.g. `rank_candidates.py`) and its results (`results.json`) in this folder.
