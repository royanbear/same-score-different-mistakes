# Formative walkthrough protocol

Qualitative sessions with 2–3 reviewers who have experience interpreting classifiers. There are no timed trials, no accuracy scoring and no significance tests.

## Session outline (~40 min)
1. **Intro (5 min).** Explain the two models, the four correctness groups and the paired-score view. Reviewers do not see the audit key.
2. **Open exploration (20–30 min), thinking aloud.** Suggested prompts:
   - Explore one class you find interesting. What differs between A's and B's mistakes?
   - Find an error that only one model makes and explain what might cause it.
   - Find an instance where the two scores disagree strongly. What do you make of it?
   - Do you see anything that might be a label problem rather than a model mistake?
   - (Optional) Try the same question in the confusion matrices or Boxer. What extra steps did it take?
3. **Debrief (5–10 min).** What was useful, what was confusing, and what would you change?

## Notes template
Copy into `sessions/session_XX.md`:

```
Reviewer: R1 (background: …)   Date:   Dataset/experiment:
| Time | Sample IDs | View state (filters, brush, thresholds) | Observation / explanation | Uncertain? | Suggested change |
|------|------------|------------------------------------------|---------------------------|------------|------------------|
```

Mark which findings came from the reviewer and which were prompted or prepared by us.
