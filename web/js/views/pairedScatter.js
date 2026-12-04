// Paired confidence comparison: four coordinated (cA, cB) panels, one per
// correctness group, in a 2 × 2 grid with an identical, fixed [0, 1] coordinate
// system.
//
// Rendering: marks are drawn on a <canvas> (points, or density bins); axes,
// grid, diagonal, selection outlines and the d3.brush live in an SVG on top.
// Hover and click resolve against the data directly (Delaunay nearest point, or
// the bin under the pointer), so the brush overlay never blocks them: a press
// that moves less than CLICK_TOLERANCE pixels is a click, anything else a brush.

import {
  DENSITY_RAMPS, GROUP_COLORS, GROUP_LABELS, GROUP_OUTLINES, N_BINS, PANEL_ORDER, POINT_FILLS,
  SCORE_DOMAIN, SCORE_TICKS, fmt2, fmtInt, fmtPct, fmtScore,
} from "../config.js";
import { binIndex, binKey, binRecords, formatBinRange } from "../binning.js";
import { drawThumb } from "../data.js";
import { groupRecords } from "../filters.js";
import { hideTooltip, moveTooltip, showTooltip, tooltipRows } from "../tooltip.js";

const MARGIN = { top: 6, right: 10, bottom: 34, left: 44 };
const HEAD_H = 22;
const ROW_GAP = 10;
const GAP = 16;              // px between the two columns
const EDGE_PAD = 5;          // keeps points at exactly 0 or 1 fully inside the frame
const POINT_R = 1.8;
const POINT_ALPHA = 0.45;
const DIM_ALPHA = 0.16;       // context marks while a selection is active
const SEL_ALPHA = 0.9;
const HOVER_RADIUS = 10;     // px
const CLICK_TOLERANCE = 3;   // px of pointer travel that still counts as a click
const MIN_INNER = 220;
const MAX_INNER = 420;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * @param container DOM element
 * @param handlers  {onBrush(brush|null), onBinClick(bin), onPointClick(id),
 *                   onClearSelection(), onModeChange(mode)}
 */
export function createPairedScatter(container, handlers) {
  const root = d3.select(container);

  // ---- Toolbar: display mode, density legend, selection readout -------------
  const toolbar = root.append("div").attr("class", "scatter-toolbar");
  const modeCtl = toolbar.append("div").attr("class", "segmented").attr("role", "group")
    .attr("aria-label", "Display mode");
  const modeBtns = modeCtl.selectAll("button").data([["points", "Points"], ["density", "Density"]]).join("button")
    .attr("type", "button").attr("data-mode", (d) => d[0]).text((d) => d[1])
    .on("click", (_, d) => handlers.onModeChange(d[0]));
  const legend = toolbar.append("div").attr("class", "density-legend");
  const selInfo = toolbar.append("div").attr("class", "selection-info");

  const grid = root.append("div").attr("class", "scatter-grid");

  const panels = PANEL_ORDER.map((group) => {
    const el = grid.append("div").attr("class", "panel").attr("data-group", group);
    const head = el.append("div").attr("class", "panel-head");
    head.append("span").attr("class", "swatch").style("background", GROUP_COLORS[group]);
    head.append("span").attr("class", "panel-title").text(GROUP_LABELS[group]);
    const count = head.append("span").attr("class", "panel-count");

    const plot = el.append("div").attr("class", "plot");
    const canvas = plot.append("canvas").node();
    const svg = plot.append("svg");
    const inner = svg.append("g").attr("class", "inner");
    const gGrid = inner.append("g").attr("class", "grid");
    const frame = inner.append("rect").attr("class", "frame");
    const diag = inner.append("line").attr("class", "diagonal");
    const gBrush = inner.append("g").attr("class", "brush");
    const binOutline = inner.append("rect").attr("class", "bin-outline").attr("display", "none");
    const gSel = inner.append("g").attr("class", "sel-rings");
    const hover = inner.append("circle").attr("class", "hover-ring").attr("r", 5).attr("display", "none");
    const hoverBin = inner.append("rect").attr("class", "hover-bin").attr("display", "none");
    const gx = svg.append("g").attr("class", "axis x-axis");
    const gy = svg.append("g").attr("class", "axis y-axis");
    const xLabel = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
      .text("Model A Confidence (cA)");
    const yLabel = svg.append("text").attr("class", "axis-title").attr("text-anchor", "middle")
      .text("Model B Confidence (cB)");
    const empty = plot.append("div").attr("class", "empty-state").attr("hidden", true);

    const p = { group, el, count, plot, canvas, svg, inner, gGrid, frame, diag, gBrush, binOutline,
      gSel, hover, hoverBin, gx, gy, xLabel, yLabel, empty,
      recs: [], coords: null, delaunay: null, bins: null, selBins: null, brush: null, down: null };
    bindPointer(p);
    return p;
  });

  // ---- Geometry (shared by all four panels) ----------------------------------
  let geo = null;            // {inner, outerW, outerH, x, y}
  let last = null;           // last update() arguments
  let cache = { filtered: null, selected: null, mode: null };
  let p0meta = null;         // {meta, sprite} of the current dataset, for tooltips

  function layout() {
    const width = container.clientWidth;
    const fromWidth = (width - GAP) / 2 - MARGIN.left - MARGIN.right;
    // Fit both rows in the viewport once the card is scrolled to the top: subtract
    // the card's own chrome above (title, toolbar) and below (note) the grid.
    const card = container.closest(".card") ?? container;
    const c = card.getBoundingClientRect(), g = grid.node().getBoundingClientRect();
    const chrome = (g.top - c.top) + (c.bottom - g.bottom) + 16;
    const avail = window.innerHeight - chrome;
    const fromHeight = (avail - ROW_GAP) / 2 - HEAD_H - MARGIN.top - MARGIN.bottom;
    const inner = Math.floor(Math.max(MIN_INNER, Math.min(MAX_INNER, fromWidth, fromHeight)));
    return { inner, outerW: inner + MARGIN.left + MARGIN.right, outerH: inner + MARGIN.top + MARGIN.bottom };
  }

  const relayout = () => {
    if (!last) return;
    if (!geo || layout().inner !== geo.inner) { geo = null; draw(last); }
  };
  new ResizeObserver(relayout).observe(container);
  window.addEventListener("resize", relayout);

  function update(args) { last = args; draw(args); }

  function draw({ meta, sprite, filtered, selected, state }) {
    p0meta = { meta, sprite };
    const resized = !geo;
    if (resized) {
      const g = layout();
      geo = {
        ...g,
        // Identical scales for every panel: fixed domain, never rescaled by filtering.
        x: d3.scaleLinear(SCORE_DOMAIN, [EDGE_PAD, g.inner - EDGE_PAD]),
        y: d3.scaleLinear(SCORE_DOMAIN, [g.inner - EDGE_PAD, EDGE_PAD]),
      };
      grid.style("grid-template-columns", `repeat(2, ${geo.outerW}px)`).style("column-gap", `${GAP}px`)
        .style("row-gap", `${ROW_GAP}px`);
    }

    const mode = state.displayMode;
    const dataChanged = filtered !== cache.filtered;
    const selChanged = selected !== cache.selected;
    const modeChanged = mode !== cache.mode;
    cache = { filtered, selected, mode };

    modeBtns.classed("is-on", (d) => d[0] === mode).attr("aria-pressed", (d) => d[0] === mode);
    root.classed("mode-density", mode === "density");

    const byGroup = dataChanged || resized ? groupRecords(filtered) : null;
    const selByGroup = selected ? groupRecords(selected) : null;
    const selIds = selected ? new Set(selected.map((r) => r.id)) : null;

    for (const p of panels) {
      if (resized) drawFrame(p);
      if (byGroup) {
        p.recs = byGroup[p.group];
        p.bins = binRecords(p.recs);
        p.coords = new Float64Array(p.recs.length * 2);
        p.recs.forEach((r, i) => { p.coords[2 * i] = geo.x(r.cA); p.coords[2 * i + 1] = geo.y(r.cB); });
        p.delaunay = p.recs.length ? new d3.Delaunay(p.coords) : null;
      }
      if (byGroup || selChanged || resized) p.selBins = selByGroup ? binRecords(selByGroup[p.group]) : null;
    }

    // Shared count scale across the four panels (log, since counts are very skewed).
    const maxCount = d3.max(panels, (p) => p.bins.max) || 1;
    const color = densityColor(maxCount);
    if (mode === "density") renderLegend(maxCount, color); else legend.html("");

    const groupFiltered = state.selectedGroups.length > 0;
    for (const p of panels) {
      const n = p.recs.length;
      const excluded = groupFiltered && !state.selectedGroups.includes(p.group);
      const nSel = selByGroup ? selByGroup[p.group].length : null;
      p.count.text(nSel === null ? `n = ${fmtInt(n)}` : `${fmtInt(nSel)} selected / ${fmtInt(n)}`);
      p.el.classed("is-empty", n === 0).classed("is-excluded", excluded)
        .classed("has-selection", nSel > 0);

      if (mode === "points") drawPoints(p, selIds);
      else drawDensity(p, color, Boolean(selected));
      drawSelectionMarks(p, state);
      syncBrush(p, state);

      p.empty.attr("hidden", n ? true : null)
        .text(excluded ? "Group not in current selection" : "No instances match the current filters");
    }
    renderSelectionInfo(meta, state, selected);
    if (modeChanged) clearHover();
  }

  function drawFrame(p) {
    const { inner, outerW, outerH, x, y } = geo;
    p.plot.style("width", `${outerW}px`).style("height", `${outerH}px`);
    p.svg.attr("width", outerW).attr("height", outerH);
    p.inner.attr("transform", `translate(${MARGIN.left},${MARGIN.top})`);
    p.empty.style("left", `${MARGIN.left}px`).style("top", `${MARGIN.top}px`)
      .style("width", `${inner}px`).style("height", `${inner}px`);

    p.frame.attr("width", inner).attr("height", inner);
    p.gGrid.selectAll("line.gx").data(SCORE_TICKS).join("line").attr("class", "gx")
      .attr("x1", x).attr("x2", x).attr("y1", 0).attr("y2", inner);
    p.gGrid.selectAll("line.gy").data(SCORE_TICKS).join("line").attr("class", "gy")
      .attr("y1", y).attr("y2", y).attr("x1", 0).attr("x2", inner);
    p.diag.attr("x1", x(0)).attr("y1", y(0)).attr("x2", x(1)).attr("y2", y(1));

    p.gx.attr("transform", `translate(${MARGIN.left},${MARGIN.top + inner})`)
      .call(d3.axisBottom(x).tickValues(SCORE_TICKS).tickFormat(d3.format(".1f")).tickSize(4).tickSizeOuter(0))
      .call((g) => g.select(".domain").remove());
    p.gy.attr("transform", `translate(${MARGIN.left},${MARGIN.top})`)
      .call(d3.axisLeft(y).tickValues(SCORE_TICKS).tickFormat(d3.format(".1f")).tickSize(4).tickSizeOuter(0))
      .call((g) => g.select(".domain").remove());
    p.xLabel.attr("x", MARGIN.left + inner / 2).attr("y", outerH - 4);
    p.yLabel.attr("transform", `translate(11,${MARGIN.top + inner / 2}) rotate(-90)`);

    const dpr = window.devicePixelRatio || 1;
    p.canvas.width = Math.round(inner * dpr);
    p.canvas.height = Math.round(inner * dpr);
    Object.assign(p.canvas.style, {
      width: `${inner}px`, height: `${inner}px`, left: `${MARGIN.left}px`, top: `${MARGIN.top}px`,
    });

    // (Re)create the brush for the new extent; brush.move restores it in syncBrush().
    p.brush = d3.brush().extent([[0, 0], [inner, inner]])
      .on("start", (e) => onBrushStart(p, e))
      .on("end", (e) => onBrushEnd(p, e));
    p.gBrush.call(p.brush).call(p.brush.move, null);
  }

  function ctxFor(p) {
    const dpr = window.devicePixelRatio || 1;
    const ctx = p.canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, geo.inner, geo.inner);
    return ctx;
  }

  function drawPoints(p, selIds) {
    const ctx = ctxFor(p);
    const fill = POINT_FILLS[p.group];
    const outline = GROUP_OUTLINES[p.group];
    ctx.fillStyle = fill;
    ctx.strokeStyle = outline ?? fill;
    ctx.lineWidth = 0.75;
    const dot = (i) => {
      ctx.beginPath();
      ctx.arc(p.coords[2 * i], p.coords[2 * i + 1], POINT_R, 0, 2 * Math.PI);
      ctx.fill();
      if (outline) ctx.stroke();
    };
    // One pass per alpha level; within a pass each point is filled separately so
    // overlapping points accumulate opacity and dense regions stay visible.
    ctx.globalAlpha = selIds ? DIM_ALPHA : POINT_ALPHA;
    for (let i = 0; i < p.recs.length; i++) if (!selIds || !selIds.has(p.recs[i].id)) dot(i);
    if (selIds) {
      ctx.globalAlpha = SEL_ALPHA;
      ctx.strokeStyle = "#111827";
      ctx.lineWidth = 0.6;
      for (let i = 0; i < p.recs.length; i++) {
        if (!selIds.has(p.recs[i].id)) continue;
        ctx.beginPath();
        ctx.arc(p.coords[2 * i], p.coords[2 * i + 1], POINT_R + 0.4, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function binRect(i, j) {
    const { x, y } = geo;
    const x0 = x(i / N_BINS), x1 = x((i + 1) / N_BINS);
    const y0 = y((j + 1) / N_BINS), y1 = y(j / N_BINS);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function drawDensity(p, color, hasSelection) {
    const ctx = ctxFor(p);
    const fillBins = (bins, alpha) => {
      ctx.globalAlpha = alpha;
      for (const b of bins.list) {   // empty bins are never in the list → transparent
        const r = binRect(b.i, b.j);
        ctx.fillStyle = color(p.group, b.records.length);
        ctx.fillRect(r.x, r.y, r.w + 0.3, r.h + 0.3);
      }
    };
    fillBins(p.bins, hasSelection ? 0.25 : 1);
    if (hasSelection && p.selBins) fillBins(p.selBins, 1);
    ctx.globalAlpha = 1;
  }

  /** Persistent marks for the direct selection: selected bin, clicked points. */
  function drawSelectionMarks(p, state) {
    const b = state.selectedBin;
    if (b && b.group === p.group) {
      const r = binRect(b.i, b.j);
      p.binOutline.attr("display", null).attr("x", r.x - 1).attr("y", r.y - 1)
        .attr("width", r.w + 2).attr("height", r.h + 2);
    } else p.binOutline.attr("display", "none");

    const ids = new Set(state.selectedSampleIds);
    const pts = ids.size ? p.recs.filter((r) => ids.has(r.id)) : [];
    p.gSel.selectAll("circle").data(pts, (r) => r.id).join("circle")
      .attr("r", 5).attr("cx", (r) => geo.x(r.cA)).attr("cy", (r) => geo.y(r.cB));
  }

  // ---- Brushing ------------------------------------------------------------------

  /** Keep each panel's brush rectangle in step with the state (e.g. after Reset). */
  function syncBrush(p, state) {
    const b = state.brush;
    const want = b && b.group === p.group
      ? [[geo.x(b.x0), geo.y(b.y1)], [geo.x(b.x1), geo.y(b.y0)]] : null;
    const cur = d3.brushSelection(p.gBrush.node());
    const same = want === cur || (want && cur && want.flat().every((v, k) => Math.abs(v - cur.flat()[k]) < 0.5));
    if (!same) p.gBrush.call(p.brush.move, want);   // programmatic: no sourceEvent, ignored below
    p.el.classed("is-brushed", Boolean(want));
  }

  function onBrushStart(p, e) {
    if (!e.sourceEvent) return;
    clearHover();
    p.down = pointerXY(p, e.sourceEvent);
    // Starting a brush in one panel clears the others.
    for (const q of panels) if (q !== p && d3.brushSelection(q.gBrush.node())) q.gBrush.call(q.brush.move, null);
  }

  function onBrushEnd(p, e) {
    if (!e.sourceEvent) return;
    const up = pointerXY(p, e.sourceEvent);
    const down = p.down ?? up;
    p.down = null;
    if (Math.hypot(up[0] - down[0], up[1] - down[1]) < CLICK_TOLERANCE) {
      handleClick(p, up);
      return;
    }
    if (!e.selection) return handlers.onBrush(null);
    const [[px0, py0], [px1, py1]] = e.selection;
    const { x, y } = geo;
    // Pixel rectangle → score rectangle; records are then tested on their own cA/cB.
    handlers.onBrush({
      group: p.group,
      x0: clamp01(x.invert(px0)), x1: clamp01(x.invert(px1)),
      y0: clamp01(y.invert(py1)), y1: clamp01(y.invert(py0)),
    });
  }

  function pointerXY(p, ev) {
    return d3.pointer(ev, p.inner.node());
  }

  // ---- Click and hover -----------------------------------------------------------

  function nearestPoint(p, mx, my) {
    if (!p.delaunay) return -1;
    const i = p.delaunay.find(mx, my);
    return Math.hypot(p.coords[2 * i] - mx, p.coords[2 * i + 1] - my) <= HOVER_RADIUS ? i : -1;
  }

  function binAt(p, mx, my) {
    const { x, y, inner } = geo;
    if (mx < 0 || my < 0 || mx > inner || my > inner) return null;
    const i = binIndex(clamp01(x.invert(mx))), j = binIndex(clamp01(y.invert(my)));
    return p.bins.bins.get(binKey(i, j)) ?? { i, j, records: [] };
  }

  function handleClick(p, [mx, my]) {
    if (last.state.displayMode === "density") {
      const b = binAt(p, mx, my);
      if (b && b.records.length) handlers.onBinClick({ group: p.group, i: b.i, j: b.j });
      else handlers.onClearSelection();
    } else {
      const i = nearestPoint(p, mx, my);
      if (i >= 0) handlers.onPointClick(p.recs[i].id);
      else handlers.onClearSelection();
    }
  }

  function bindPointer(p) {
    p.svg.on("pointermove", (event) => {
      if (event.buttons || !geo || !last) return;            // dragging a brush
      const [mx, my] = pointerXY(p, event);
      if (last.state.displayMode === "density") hoverDensity(p, event, mx, my);
      else hoverPoint(p, event, mx, my);
    }).on("pointerleave", clearHover);
  }

  let hovered = null;  // {p, key}

  function hoverPoint(p, event, mx, my) {
    const i = nearestPoint(p, mx, my);
    if (i < 0) return clearHover();
    const r = p.recs[i];
    p.hover.attr("display", null).attr("cx", p.coords[2 * i]).attr("cy", p.coords[2 * i + 1]);
    if (hovered?.key !== r.id) {
      clearHover();
      hovered = { p, key: r.id };
      p.hover.attr("display", null);
      showTooltip(event, (tip) => buildPointTooltip(tip, r, p0meta.meta, p0meta.sprite));
    } else moveTooltip(event);
  }

  function hoverDensity(p, event, mx, my) {
    const b = binAt(p, mx, my);
    if (!b || !b.records.length) return clearHover();
    const key = `${p.group}:${b.i},${b.j}`;
    const r = binRect(b.i, b.j);
    if (hovered?.key !== key) {
      clearHover();
      hovered = { p, key };
      p.hoverBin.attr("display", null).attr("x", r.x).attr("y", r.y).attr("width", r.w).attr("height", r.h);
      showTooltip(event, (tip) => {
        const t = document.createElement("div");
        t.className = "tooltip-title";
        t.innerHTML = `<span class="swatch" style="background:${GROUP_COLORS[p.group]}"></span>`;
        t.append(GROUP_LABELS[p.group]);
        tip.appendChild(t);
        tooltipRows(tip, [
          ["cA range", formatBinRange(b.i)],
          ["cB range", formatBinRange(b.j)],
          ["Instances", fmtInt(b.records.length)],
          ["Share of panel", fmtPct(b.records.length / p.recs.length, 1)],
        ]);
        const h = document.createElement("div");
        h.className = "tooltip-hint";
        h.textContent = "Click to select this bin";
        tip.appendChild(h);
      });
    } else moveTooltip(event);
  }

  function clearHover() {
    if (hovered) {
      hovered.p.hover.attr("display", "none");
      hovered.p.hoverBin.attr("display", "none");
    }
    hovered = null;
    hideTooltip();
  }

  // ---- Legend and selection readout ---------------------------------------------

  function densityColor(maxCount) {
    const t = maxCount > 1 ? d3.scaleLog([1, maxCount], [0, 1]).clamp(true) : () => 1;
    const ramps = Object.fromEntries(PANEL_ORDER.map((g) => [g, d3.interpolateLab(...DENSITY_RAMPS[g])]));
    return (group, count) => ramps[group](t(count));
  }

  function renderLegend(maxCount, color) {
    const W = 150, BAR = 5;
    const sx = maxCount > 1 ? d3.scaleLog([1, maxCount], [0, W]) : () => W;
    // Powers of ten, dropping any that would collide with the max label.
    const ticks = [1, 10, 100, 1000, 10000].filter((v) => v < maxCount && sx(maxCount) - sx(v) > 46).concat(maxCount);
    legend.html("");
    legend.append("span").attr("class", "legend-label").text("Instances per bin (log scale)");
    const svg = legend.append("svg").attr("width", W + 16).attr("height", 4 * (BAR + 1) + 14);
    const g = svg.append("g").attr("transform", "translate(8,1)");
    const steps = d3.range(0, 1.0001, 1 / 40);
    PANEL_ORDER.forEach((grp, k) => {
      g.selectAll(null).data(steps.slice(0, -1)).join("rect")
        .attr("x", (s) => s * W).attr("width", W / 40 + 0.5)
        .attr("y", k * (BAR + 1)).attr("height", BAR)
        .attr("fill", (s) => color(grp, maxCount > 1 ? Math.pow(maxCount, s + 1 / 80) : 1));
    });
    const ty = 4 * (BAR + 1) + 10;
    g.selectAll("text").data(ticks).join("text").attr("class", "legend-tick")
      .attr("x", (v) => sx(v)).attr("y", ty).attr("text-anchor", (v, k) => (k === 0 ? "start" : k === ticks.length - 1 ? "end" : "middle"))
      .text((v) => fmtInt(v));
  }

  function renderSelectionInfo(meta, state, selected) {
    selInfo.html("");
    let text = null;
    if (state.brush) {
      const b = state.brush;
      text = `Brush · ${GROUP_LABELS[b.group]} · cA ${fmt2(b.x0)}–${fmt2(b.x1)} · cB ${fmt2(b.y0)}–${fmt2(b.y1)}`;
    } else if (state.selectedBin) {
      const b = state.selectedBin;
      text = `Bin · ${GROUP_LABELS[b.group]} · cA ${formatBinRange(b.i)} · cB ${formatBinRange(b.j)}`;
    } else if (state.selectedSampleIds.length) {
      text = `Instance · ${state.selectedSampleIds.join(", ")}`;
    }
    if (!text) {
      selInfo.classed("is-active", false).append("span").attr("class", "hint")
        .text(state.displayMode === "density"
          ? "Drag to brush · click a bin to select it"
          : "Drag to brush · click a point to select it");
      return;
    }
    selInfo.classed("is-active", true);
    selInfo.append("span").attr("class", "sel-text").text(text);
    selInfo.append("strong").attr("class", "sel-count").text(`${fmtInt(selected.length)} selected`);
    selInfo.append("button").attr("type", "button").attr("class", "btn btn-sm").attr("id", "clear-selection")
      .text("Clear selection").on("click", handlers.onClearSelection);
  }

  return { update };
}

function buildPointTooltip(tip, r, meta, sprite) {
  const names = meta.class_names;
  const wrap = document.createElement("div");
  wrap.className = "tooltip-point";
  const canvas = document.createElement("canvas");
  canvas.className = "thumb";
  drawThumb(canvas, sprite, meta, r.index);
  wrap.appendChild(canvas);

  const body = document.createElement("div");
  const title = document.createElement("div");
  title.className = "tooltip-title";
  title.innerHTML = `<span class="swatch" style="background:${GROUP_COLORS[r.group]}"></span>`;
  title.append(GROUP_LABELS[r.group]);
  body.appendChild(title);
  tooltipRows(body, [
    ["Sample ID", r.id],
    ["Recorded label", names[r.label]],
    ["Model A", `${names[r.predA]} · ${fmtScore(r.cA)}${r.predA === r.label ? "" : " ✗"}`],
    ["Model B", `${names[r.predB]} · ${fmtScore(r.cB)}${r.predB === r.label ? "" : " ✗"}`],
  ]);
  const h = document.createElement("div");
  h.className = "tooltip-hint";
  h.textContent = "Click to select · drag to brush";
  body.appendChild(h);
  wrap.appendChild(body);
  tip.appendChild(wrap);
}
