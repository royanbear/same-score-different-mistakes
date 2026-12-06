# Evaluation

- `walkthrough_protocol.md`: session outline, prompts and notes template
- `sessions/`: one `session_XX.md` per walkthrough (anonymized reviewers)
- `cases/`: documented comparison cases, one Markdown file each, with screenshots in `cases/screenshots/`. Include unsuccessful or ambiguous cases.

Implementation correctness checks (counts, linked selections, displayed scores) live with the code. Data checks are in `pipeline/verify_outputs.py`; the [dashboard check](../web/tests/visml_verify_checks.py) verifies the linked Fashion-MNIST selections, gallery order, displayed scores, and detail panels described in the author cases.
