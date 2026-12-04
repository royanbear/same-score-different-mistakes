# Reference views

Used in the evaluation for comparison. They read the same `exports/` files.

- `confusion/`: side-by-side interactive confusion matrices for A and B, with cells linked to instance details. Implemented as the "Confusion Matrices" tab of `web/index.html`; see `confusion/README.md`.
- `boxer/`: the original Boxer (Gleicher et al., 2020), unmodified, run as a separate local application (`tools/boxer/`) and opened from the dashboard's "Open Boxer ↗" entry (`boxer/launch.js`). See `boxer/README.md` for version, license and limitations and `boxer/walkthrough.md` for the task script.
