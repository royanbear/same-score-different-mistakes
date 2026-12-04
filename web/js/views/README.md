# Views

One ES module per view. Each exports a `create…(container, handlers)` factory that
builds its DOM once and returns `{ update(args) }`; `main.js` calls `update` only
when that view's inputs change. Views never filter or modify records: they call
actions from `js/state.js`, and `main.js` passes them derived data.

| Module | View |
|---|---|
| `summary.js` | Dataset statistics vs. current selection statistics |
| `overview.js` | Class-level 100% stacked bars of the four correctness groups |
| `filterPanel.js` | Class / group multi-select, cA / cB thresholds, active-filter chips |
| `pairedScatter.js` | Four (cA, cB) panels: points or 40 × 40 density bins, brushing, bin and point selection |
| `gallery.js` | Paginated, sortable instance cards for the current subset |
| `detail.js` | Modal with the enlarged image and both ten-class score vectors |

Shared modules: `js/config.js` (labels, colors, constants), `js/state.js` (store and
actions), `js/filters.js` (filters, selection, aggregation, sorting),
`js/binning.js` (density grid), `js/tooltip.js`.

Data levels: original records → filtered records (class, group, thresholds; AND
across types, OR within) → selected records (brush, bin or clicked point).

Planned: `rowPairs.js` (alternative design, one row per instance with A and B on a
shared score axis).
