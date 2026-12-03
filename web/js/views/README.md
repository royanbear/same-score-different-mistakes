# Views

One ES module per view, each exporting a function such as `export function render(container, data, state)`.

Planned:
- `overview.js`: class-level overview of the four correctness groups
- `pairedScatter.js`: four facets of (cA, cB) with fixed 0–1 axes, a diagonal, brushing and count bins
- `rowPairs.js`: alternative design, one row per instance with A and B on a shared score axis
- `gallery.js`: linked images with both labels and exact scores

Keep shared selection and filter state in one place (e.g. `js/state.js`) so the views stay linked.
