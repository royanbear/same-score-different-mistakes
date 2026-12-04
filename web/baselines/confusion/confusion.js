// Confusion Matrices reference view: two coordinated 10 × 10 heatmaps (Model A,
// Model B) of recorded label × predicted label, with cell inspection through the
// shared gallery and instance detail dialog.
//
// Deliberately a conventional baseline: no correctness groups overview, no
// paired scores, no binning or brushing, no set operations between models.

import { MODEL_LABELS, fmtInt, fmtPct } from "../../js/config.js";
import { createGallery } from "../../js/views/gallery.js";
import { hideTooltip, moveTooltip, showTooltip, tooltipRows } from "../../js/tooltip.js";
import { computeMatrices } from "./matrix.js";
import { createConfusionStore } from "./confusionState.js";

const MODELS = ["A", "B"];
const MODEL_TITLES = { A: "Model A — CNN", B: "Model B — MLP" };
// Single-hue sequential ramp (light slate → deep navy), perceptually ordered.
const RAMP = d3.interpolateLab("#EEF2F7", "#0B2545");
const NONZERO_FLOOR = 0.1;   // smallest nonzero value still reads as filled
// Cell text: white or black, whichever contrasts more with the cell (WCAG ratio);
// black rather than dark gray keeps mid-ramp cells at ≥ 4.5:1.
const TEXT_LIGHT = "#FFFFFF", TEXT_DARK = "#000000", TEXT_ZERO = "#64748B";
// Symmetric-log constants: the scale is ~linear below c and logarithmic above.
const SYMLOG_C = { counts: 1, row: 0.1 };
const GAP = 36;              // px between the two matrices

/**
 * @param container DOM element (the tab panel)
 * @param deps      {detail} — the shared instance detail dialog
 */
export function createConfusionView(container, { detail }) {
  const store = createConfusionStore();
  const root = d3.select(container);

  // ---- A + B: heading and model performance ------------------------------------------
  const head = root.append("section").attr("class", "card cm-head");
  const titles = head.append("div").attr("class", "cm-titles");
  titles.append("h2").text("Confusion Matrices");
  titles.append("p").attr("class", "card-sub")
    .text("Compare each model's predictions against the recorded labels. Select a cell to inspect the corresponding test instances.");
  const perf = head.append("div").attr("class", "stats cm-perf");

  // ---- C + D: controls and matrices ------------------------------------------------------
  const main = root.append("section").attr("class", "card cm-main").attr("aria-label", "Confusion matrices");
  const toolbar = main.append("div").attr("class", "cm-toolbar");
  const modeCtl = toolbar.append("div").attr("class", "segmented").attr("role", "group").attr("aria-label", "Cell values");
  const modeBtns = modeCtl.selectAll("button").data([["counts", "Counts"], ["row", "Row-normalized %"]]).join("button")
    .attr("type", "button").attr("data-mode", (d) => d[0]).text((d) => d[1])
    .on("click", (_, d) => store.setMode(d[0]));
  const legend = toolbar.append("div").attr("class", "cm-legend");
  const clearBtn = toolbar.append("button").attr("type", "button").attr("class", "btn btn-sm").attr("id", "cm-clear")
    .text("Clear Selection").on("click", () => store.clearSelection());

  const wrap = main.append("div").attr("class", "cm-matrices");
  const mats = Object.fromEntries(MODELS.map((m) => {
    const el = wrap.append("div").attr("class", "cm-matrix").attr("data-model", m);
    const h = el.append("div").attr("class", "cm-matrix-head");
    h.append("h3").text(MODEL_TITLES[m]);
    const sub = h.append("span").attr("class", "cm-matrix-sub");
    const svg = el.append("svg").attr("class", "cm-svg").attr("role", "img")
      .attr("aria-label", `${MODEL_TITLES[m]} confusion matrix`);
    const g = svg.append("g").attr("class", "cm-plot");
    const gCells = g.append("g").attr("class", "cm-cells");
    const gDiag = g.append("g").attr("class", "cm-diag");
    const gHover = g.append("g").attr("class", "cm-hover");
    const gSel = g.append("g").attr("class", "cm-selmarks");
    const gx = svg.append("g").attr("class", "axis cm-axis cm-x");
    const gy = svg.append("g").attr("class", "axis cm-axis cm-y");
    const xTitle = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").text("Predicted Label");
    const yTitle = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle").text("Recorded Label");
    svg.on("pointerleave", () => { hover = null; drawHover(); hideTooltip(); });
    return [m, { el, sub, svg, g, gCells, gDiag, gHover, gSel, gx, gy, xTitle, yTitle }];
  }));
  main.append("p").attr("class", "note cm-note").text(
    "Rows are recorded labels, columns are predicted labels; the diagonal holds correct predictions. " +
    "Both matrices share one color scale per mode. The scale is symmetric-logarithmic so that small " +
    "error counts stay visible next to large diagonal counts; the printed numbers are exact.");

  // ---- E + F: selection summary and gallery -------------------------------------------
  const selCard = root.append("section").attr("class", "card cm-selection").attr("aria-labelledby", "cm-sel-title");
  const selHead = selCard.append("div").attr("class", "card-head");
  selHead.append("h2").attr("id", "cm-sel-title").text("Selected Instances");
  const summary = selCard.append("div").attr("class", "cm-summary");
  const galleryEl = selCard.append("div").attr("class", "cm-gallery");
  const gallery = createGallery(galleryEl.node(), {
    onPage: (p) => store.setPage(p),
    onSort: (s) => store.setSort(s),
    onOpen: (r) => detail.open(r, data.meta, data.sprite),
  }, {
    idPrefix: "cm-",
    idleText: "Select a cell in either confusion matrix to see its test instances here.",
    zeroText: "This cell contains no test instances.",
  });

  // ---- State -----------------------------------------------------------------------------
  let data = null;          // {meta, records, sprite, byId}
  let matrices = null;      // {A, B}
  const matrixCache = new Map();
  let active = false;
  let geo = null;
  let hover = null;         // {model, r, p}
  let frame = 0;
  let selRecords = { key: null, records: null };

  store.subscribe(() => schedule());
  new ResizeObserver(() => { if (active && data) { geo = null; schedule(); } }).observe(wrap.node());

  function schedule() {
    if (!active || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; render(); });
  }

  /** New dataset (or first load). Matrices are computed once per dataset. */
  function setData(d) {
    data = d;
    if (!matrixCache.has(d.meta.experiment)) {
      matrixCache.set(d.meta.experiment, computeMatrices(d.records, d.meta.class_names.length));
    }
    matrices = matrixCache.get(d.meta.experiment);
    geo = null;
    hover = null;
    selRecords = { key: null, records: null };
    schedule();
  }

  function setActive(on) {
    active = on;
    if (!on) { hover = null; hideTooltip(); return; }
    geo = null;
    schedule();
  }

  // ---- Rendering -------------------------------------------------------------------------

  function render() {
    if (!data) return;
    const state = store.getState();
    if (!geo) layout();
    renderPerf();
    modeBtns.classed("is-on", (d) => d[0] === state.mode).attr("aria-pressed", (d) => d[0] === state.mode);
    clearBtn.property("disabled", !state.selectedCell);
    const scale = colorScale(state.mode);
    renderLegend(state.mode, scale);
    for (const m of MODELS) drawMatrix(m, state, scale);
    drawHover();
    renderSummary(state);
    renderGallery(state);
  }

  function layout() {
    const names = data.meta.class_names;
    const W = wrap.node().clientWidth;
    const mw = Math.max(300, (W - GAP) / 2);
    const labelW = Math.ceil(d3.max(names, (n) => measure(n, 11)));
    const left = labelW + 30;                       // tick labels + rotated axis title
    const cell = Math.max(26, Math.min(54, Math.floor((mw - left - 6) / names.length)));
    const rotate = labelW > cell - 6;               // rotate predicted labels when they do not fit
    const bottom = (rotate ? Math.ceil(labelW * Math.sin(Math.PI / 4)) + 10 : 18) + 26;
    const size = cell * names.length;
    geo = { cell, size, left, top: 6, bottom, rotate, width: left + size + 6, height: 6 + size + bottom };
    wrap.style("grid-template-columns", `repeat(2, ${geo.width}px)`).style("column-gap", `${GAP}px`);
    for (const m of MODELS) drawFrame(m);
  }

  function drawFrame(m) {
    const { cell, size, left, top, width, height, rotate } = geo;
    const names = data.meta.class_names;
    const M = mats[m];
    M.svg.attr("width", width).attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);
    M.g.attr("transform", `translate(${left},${top})`);
    const band = d3.scaleBand(d3.range(names.length), [0, size]);
    M.gx.attr("transform", `translate(${left},${top + size})`)
      .call(d3.axisBottom(band).tickFormat((i) => names[i]).tickSize(3).tickSizeOuter(0))
      .call((g) => g.select(".domain").remove());
    M.gx.selectAll(".tick text")
      .attr("transform", rotate ? "rotate(-45)" : null)
      .attr("text-anchor", rotate ? "end" : "middle")
      .attr("dx", rotate ? "-0.4em" : null).attr("dy", rotate ? "0.5em" : "0.9em");
    M.gy.attr("transform", `translate(${left},${top})`)
      .call(d3.axisLeft(band).tickFormat((i) => names[i]).tickSize(3).tickSizeOuter(0))
      .call((g) => g.select(".domain").remove());
    M.xTitle.attr("x", left + size / 2).attr("y", height - 6);
    M.yTitle.attr("transform", `translate(11,${top + size / 2}) rotate(-90)`);
    // Subtle outline on the diagonal (correct predictions), drawn above the cells.
    M.gDiag.selectAll("rect").data(d3.range(names.length)).join("rect")
      .attr("x", (i) => i * cell + 0.5).attr("y", (i) => i * cell + 0.5).attr("width", cell - 1).attr("height", cell - 1);
  }

  /** Shared scale for the current mode: same domain for both matrices. */
  function colorScale(mode) {
    const max = mode === "counts" ? Math.max(matrices.A.maxCount, matrices.B.maxCount) : 100;
    const t = d3.scaleSymlog().constant(SYMLOG_C[mode]).domain([0, max]).range([0, 1]).clamp(true);
    const tt = (v) => (v > 0 ? NONZERO_FLOOR + (1 - NONZERO_FLOOR) * t(v) : 0);
    return { max, t: tt, color: (v) => (v > 0 ? RAMP(tt(v)) : "#FFFFFF") };
  }

  const cellValue = (c, mode) => (mode === "counts" ? c.count : c.rowPercentage);
  function formatValue(c, mode) {
    if (mode === "counts") return fmtInt(c.count);
    if (c.count === 0) return "0%";
    if (c.rowPercentage < 0.05) return "<0.1%";
    return `${c.rowPercentage.toFixed(1)}%`;
  }

  function drawMatrix(m, state, scale) {
    const M = mats[m];
    const { cell } = geo;
    const flat = matrices[m].cells.flat();
    const sel = state.selectedCell;
    const g = M.gCells.selectAll("g.cm-cell").data(flat, (c) => `${c.recordedLabel},${c.predictedLabel}`).join((enter) => {
      const e = enter.append("g").attr("class", "cm-cell");
      e.append("rect").attr("class", "cm-rect");
      e.append("text").attr("class", "cm-val").attr("text-anchor", "middle").attr("dy", "0.35em");
      return e;
    });
    g.attr("transform", (c) => `translate(${c.predictedLabel * cell},${c.recordedLabel * cell})`)
      .attr("data-r", (c) => c.recordedLabel).attr("data-p", (c) => c.predictedLabel).attr("data-count", (c) => c.count)
      .classed("is-diag", (c) => c.recordedLabel === c.predictedLabel)
      .classed("is-zero", (c) => c.count === 0)
      .on("pointerenter", (e, c) => { hover = { model: m, r: c.recordedLabel, p: c.predictedLabel }; drawHover(); showCellTooltip(e, m, c); })
      .on("pointermove", moveTooltip)
      .on("click", (_, c) => store.toggleCell(m, c.recordedLabel, c.predictedLabel));
    g.select("rect.cm-rect").attr("width", cell).attr("height", cell)
      .attr("fill", (c) => scale.color(cellValue(c, state.mode)));
    const fs = cell >= 44 ? 11 : cell >= 34 ? 10 : 9;
    g.select("text.cm-val").attr("x", cell / 2).attr("y", cell / 2).style("font-size", `${fs}px`)
      .attr("fill", (c) => (c.count === 0 ? TEXT_ZERO : textOn(scale.color(cellValue(c, state.mode)))))
      .text((c) => formatValue(c, state.mode));

    // Selection marks: solid outline on the selected cell, dashed outline on the
    // same coordinates in the other matrix (comparison only — sets are not combined).
    const marks = [];
    if (sel) marks.push({ kind: sel.model === m ? "active" : "corresponding", r: sel.r, p: sel.p });
    M.gSel.selectAll("rect").data(marks).join("rect")
      .attr("class", (d) => `cm-mark ${d.kind}`)
      .attr("x", (d) => d.p * cell + (d.kind === "active" ? 1.25 : 1)).attr("y", (d) => d.r * cell + (d.kind === "active" ? 1.25 : 1))
      .attr("width", (d) => cell - (d.kind === "active" ? 2.5 : 2))
      .attr("height", (d) => cell - (d.kind === "active" ? 2.5 : 2));
    M.el.classed("has-active", Boolean(sel && sel.model === m));
    M.sub.text(`${data.meta.models[m].name} · ${fmtPct(matrices[m].accuracy)} accuracy`);
  }

  /** Hover: row + column guides in the hovered matrix, dashed cell in the other. */
  function drawHover() {
    if (!geo) return;
    const { cell, size } = geo;
    for (const m of MODELS) {
      const M = mats[m];
      let shapes = [];
      if (hover && hover.model === m) {
        shapes = [
          { cls: "row", x: 0, y: hover.r * cell, w: size, h: cell },
          { cls: "col", x: hover.p * cell, y: 0, w: cell, h: size },
          { cls: "cell", x: hover.p * cell, y: hover.r * cell, w: cell, h: cell },
        ];
      } else if (hover) {
        shapes = [{ cls: "twin", x: hover.p * cell + 2, y: hover.r * cell + 2, w: cell - 4, h: cell - 4 }];
      }
      M.gHover.selectAll("rect").data(shapes).join("rect")
        .attr("class", (d) => `cm-h ${d.cls}`).attr("x", (d) => d.x).attr("y", (d) => d.y).attr("width", (d) => d.w).attr("height", (d) => d.h);
      M.gy.selectAll(".tick").classed("is-hl", (i) => hover !== null && i === hover.r);
      M.gx.selectAll(".tick").classed("is-hl", (i) => hover !== null && i === hover.p);
    }
  }

  function showCellTooltip(e, m, c) {
    const names = data.meta.class_names;
    showTooltip(e, (tip) => {
      const t = document.createElement("div");
      t.className = "tooltip-title";
      t.textContent = MODEL_TITLES[m];
      tip.appendChild(t);
      const correct = c.recordedLabel === c.predictedLabel;
      tooltipRows(tip, [
        ["Recorded label", names[c.recordedLabel]],
        ["Predicted label", names[c.predictedLabel]],
        ["Instances", fmtInt(c.count)],
        ["Within-class percentage", `${c.rowPercentage.toFixed(2)}%`],
        ["Classification", correct ? "Correct" : "Incorrect"],
      ]);
      const h = document.createElement("div");
      h.className = "tooltip-hint";
      h.textContent = "Click to inspect these instances";
      tip.appendChild(h);
    });
  }

  function renderPerf() {
    if (perf.attr("data-for") === data.meta.experiment) return;
    perf.attr("data-for", data.meta.experiment).html("");
    const stat = (label, value, note) => {
      const s = perf.append("div").attr("class", "stat");
      s.append("div").attr("class", "stat-label").text(label);
      s.append("div").attr("class", "stat-value").text(value);
      s.append("div").attr("class", "stat-note").text(note);
    };
    stat("Test instances", fmtInt(matrices.A.total), "recorded labels");
    for (const m of MODELS) {
      const mx = matrices[m];
      stat(`${MODEL_LABELS[m]} accuracy`, fmtPct(mx.accuracy),
        `${data.meta.models[m].name} · ${fmtInt(mx.correct)} correct, ${fmtInt(mx.incorrect)} incorrect`);
    }
  }

  function renderLegend(mode, scale) {
    const W = 180, H = 8;
    const ticks = mode === "counts"
      ? [0, 1, 10, 100, 1000].filter((v) => v < scale.max * 0.6).concat(scale.max)
      : [0, 0.1, 1, 10, 100];
    const x = (v) => scale.t(v) * W;
    legend.html("");
    legend.append("span").attr("class", "legend-label")
      .text(mode === "counts" ? "Instances (symmetric log scale)" : "% of recorded class (symmetric log scale)");
    const PAD = 18;   // room for centered end ticks such as "1,134" and "100%"
    const svg = legend.append("svg").attr("width", W + 2 * PAD).attr("height", H + 16);
    const g = svg.append("g").attr("transform", `translate(${PAD},1)`);
    const steps = 60;
    g.selectAll("rect").data(d3.range(steps)).join("rect")
      .attr("x", (i) => (i / steps) * W).attr("width", W / steps + 0.4).attr("height", H)
      .attr("fill", (i) => (i === 0 ? "#FFFFFF" : RAMP(NONZERO_FLOOR + (1 - NONZERO_FLOOR) * (i / steps))));
    g.append("rect").attr("class", "cm-legend-frame").attr("width", W).attr("height", H);
    g.selectAll("text").data(ticks).join("text").attr("class", "legend-tick")
      .attr("x", x).attr("y", H + 11).attr("text-anchor", "middle")
      .text((v) => (mode === "counts" ? fmtInt(v) : `${v}%`));
  }

  function renderSummary(state) {
    summary.html("");
    const sel = state.selectedCell;
    summary.classed("is-active", Boolean(sel));
    if (!sel) {
      summary.append("p").attr("class", "summary-empty").text("Select a cell in either matrix to inspect the corresponding test instances.");
      return;
    }
    const names = data.meta.class_names;
    const other = sel.model === "A" ? "B" : "A";
    const c = matrices[sel.model].cells[sel.r][sel.p];
    const oc = matrices[other].cells[sel.r][sel.p];
    const correct = sel.r === sel.p;
    const line = summary.append("div").attr("class", "cm-sel-line");
    line.append("strong").text(`Selected: ${MODEL_TITLES[sel.model]}`);
    line.append("span").text(`Recorded ${names[sel.r]} → Predicted ${names[sel.p]}`);
    line.append("span").attr("class", `cm-tag ${correct ? "ok" : "bad"}`).text(correct ? "Correct" : "Incorrect");
    const stats = summary.append("div").attr("class", "stats cm-sel-stats");
    const stat = (label, value, note) => {
      const s = stats.append("div").attr("class", "stat");
      s.append("div").attr("class", "stat-label").text(label);
      s.append("div").attr("class", "stat-value").text(value);
      s.append("div").attr("class", "stat-note").text(note);
    };
    stat("Selected instances", fmtInt(c.count), `${MODEL_TITLES[sel.model]}`);
    stat("Within recorded class", `${c.rowPercentage.toFixed(2)}%`, `${fmtInt(c.count)} of ${fmtInt(matrices[sel.model].rowTotals[sel.r])} recorded ${names[sel.r]}`);
    stat(`Corresponding ${MODEL_TITLES[other].replace(" — ", " (")}) cell`, fmtInt(oc.count), `Recorded ${names[sel.r]} → Predicted ${names[sel.p]}`);
    summary.append("p").attr("class", "cm-sel-note").text(
      "Each model's cells are counted separately. The two cells at the same position can contain different " +
      "test instances; the smaller cell is not necessarily a subset of the larger one.");
  }

  function renderGallery(state) {
    const sel = state.selectedCell;
    const key = sel ? `${data.meta.experiment}:${sel.model}:${sel.r}:${sel.p}` : null;
    if (selRecords.key !== key) {
      const ids = sel ? matrices[sel.model].cells[sel.r][sel.p].sampleIds : null;
      selRecords = { key, records: ids ? ids.map((id) => data.byId.get(id)) : null };
    }
    const names = data.meta.class_names;
    const label = sel ? `${MODEL_TITLES[sel.model]} · Recorded ${names[sel.r]} → Predicted ${names[sel.p]}` : "";
    gallery.update({ meta: data.meta, sprite: data.sprite, records: selRecords.records, label,
      state: { galleryPage: state.galleryPage, gallerySort: state.gallerySort } });
  }

  return {
    store,
    setData,
    setActive,
    /** Escape: clear the cell selection. Returns true if something was cleared. */
    handleEscape() { if (!store.getState().selectedCell) return false; store.clearSelection(); return true; },
    /** Read-only access for debugging and validation. */
    get matrices() { return matrices; },
  };
}

/** Higher-contrast text color for a background (WCAG relative luminance). */
function textOn(bg) {
  const { r, g, b } = d3.rgb(bg);
  const lin = (u) => { u /= 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return 1.05 / (L + 0.05) >= (L + 0.05) / 0.05 ? TEXT_LIGHT : TEXT_DARK;
}

let mctx;
function measure(text, size) {
  mctx ??= document.createElement("canvas").getContext("2d");
  mctx.font = `${size}px ` + getComputedStyle(document.body).fontFamily;
  return mctx.measureText(text).width;
}
