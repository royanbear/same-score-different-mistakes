// Class-level overview: one horizontal 100% stacked bar per recorded class,
// split into the four correctness groups.

import { GROUP_COLORS, GROUP_LABELS, STACK_ORDER, fmtInt, fmtPct } from "../config.js";
import { classGroupCounts } from "../filters.js";
import { hideTooltip, moveTooltip, showTooltip, tooltipRows } from "../tooltip.js";

const ROW_H = 26;
const BAR_PAD = 0.28;
const MARGIN = { top: 22, right: 58, bottom: 4 };

/**
 * @param container DOM element
 * @param handlers  {onClassClick(cls, additive), onSegmentClick(cls, group)}
 */
export function createOverview(container, { onClassClick, onSegmentClick }) {
  const root = d3.select(container);

  const legend = root.append("div").attr("class", "legend").attr("aria-label", "Correctness groups");
  for (const g of STACK_ORDER) {
    const item = legend.append("span").attr("class", "legend-item");
    item.append("span").attr("class", "swatch").style("background", GROUP_COLORS[g]);
    item.append("span").text(GROUP_LABELS[g]);
  }

  const svg = root.append("svg").attr("class", "overview-chart");
  const gGrid = svg.append("g").attr("class", "grid");
  const gAxis = svg.append("g").attr("class", "axis x-axis");
  const gRows = svg.append("g").attr("class", "rows");

  let last = null;
  new ResizeObserver(() => last && draw(last)).observe(container);

  function update(args) { last = args; draw(args); }

  function draw({ meta, records, state }) {
    const names = meta.class_names;
    const rows = classGroupCounts(records, names.length);

    // Label column width from the longest class name.
    const labelW = Math.ceil(d3.max(names, (n) => measure(n))) + 18;
    const width = Math.max(280, container.clientWidth);
    const innerW = width - labelW - MARGIN.right;
    const height = MARGIN.top + ROW_H * names.length + MARGIN.bottom;
    svg.attr("width", width).attr("height", height).attr("viewBox", `0 0 ${width} ${height}`);

    const x = d3.scaleLinear([0, 1], [labelW, labelW + innerW]);
    const y = d3.scaleBand(d3.range(names.length), [MARGIN.top, MARGIN.top + ROW_H * names.length])
      .paddingInner(BAR_PAD).paddingOuter(BAR_PAD / 2);

    const ticks = [0, 0.25, 0.5, 0.75, 1];
    gAxis.attr("transform", `translate(0,${MARGIN.top - 6})`)
      .call(d3.axisTop(x).tickValues(ticks).tickFormat(d3.format(".0%")).tickSize(0).tickPadding(4))
      .call((g) => g.select(".domain").remove());
    gGrid.selectAll("line").data(ticks).join("line")
      .attr("x1", x).attr("x2", x)
      .attr("y1", MARGIN.top - 4).attr("y2", MARGIN.top + ROW_H * names.length);

    // Selection model: OR within classes, OR within groups, AND between them.
    const selC = new Set(state.selectedClasses);
    const selG = new Set(state.selectedGroups);
    const hasSel = selC.size > 0 || selG.size > 0;
    const rowActive = (cls) => selC.size === 0 || selC.has(cls);
    const segSelected = (cls, g) => rowActive(cls) && (selG.size === 0 || selG.has(g));

    const segs = rows.flatMap((row) => {
      let acc = 0;
      return STACK_ORDER.map((g) => {
        const count = row.counts[g];
        const pct = row.total ? count / row.total : 0;
        const seg = { cls: row.cls, group: g, count, pct, total: row.total, x0: acc, x1: acc + pct };
        acc += pct;
        return seg;
      });
    });

    const rowSel = gRows.selectAll("g.row").data(rows, (d) => d.cls).join((enter) => {
      const g = enter.append("g").attr("class", "row");
      g.append("rect").attr("class", "label-hit");
      g.append("text").attr("class", "class-label").attr("text-anchor", "end").attr("dy", "0.35em");
      g.append("rect").attr("class", "bar-bg");
      g.append("g").attr("class", "segs");
      g.append("rect").attr("class", "sel-outline");
      g.append("text").attr("class", "row-total").attr("dy", "0.35em");
      return g;
    });

    rowSel.classed("is-selected", (d) => selC.has(d.cls))
      .classed("is-dimmed", (d) => selC.size > 0 && !selC.has(d.cls))
      .attr("transform", (d) => `translate(0,${y(d.cls)})`);

    const bh = y.bandwidth();

    rowSel.select("rect.label-hit")
      .attr("x", 0).attr("y", -(y.step() - bh) / 2).attr("width", labelW - 4).attr("height", y.step())
      .attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", (d) => `Select class ${names[d.cls]}`)
      .attr("aria-pressed", (d) => selC.has(d.cls))
      .on("click", (e, d) => onClassClick(d.cls, e.shiftKey || e.metaKey || e.ctrlKey))
      .on("keydown", (e, d) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClassClick(d.cls); } });

    rowSel.select("text.class-label")
      .attr("x", labelW - 10).attr("y", bh / 2).text((d) => names[d.cls]);

    rowSel.select("rect.bar-bg")
      .attr("x", x(0)).attr("y", 0).attr("width", innerW).attr("height", bh);

    rowSel.select("text.row-total")
      .attr("x", x(1) + 8).attr("y", bh / 2).text((d) => `n=${fmtInt(d.total)}`);

    rowSel.select("g.segs").selectAll("rect.seg")
      .data((row) => segs.filter((s) => s.cls === row.cls), (d) => d.group)
      .join("rect")
      .attr("class", "seg")
      .attr("x", (d) => x(d.x0))
      .attr("y", 0)
      .attr("width", (d) => Math.max(0, x(d.x1) - x(d.x0)))
      .attr("height", bh)
      .attr("fill", (d) => GROUP_COLORS[d.group])
      .classed("is-dimmed", (d) => hasSel && !segSelected(d.cls, d.group))
      .classed("is-selected", (d) => selG.size > 0 && segSelected(d.cls, d.group) && d.count > 0)
      .on("click", (_, d) => onSegmentClick(d.cls, d.group))
      .on("pointerenter", (e, d) => showTooltip(e, (tip) => {
        const h = document.createElement("div");
        h.className = "tooltip-title";
        h.innerHTML = `<span class="swatch" style="background:${GROUP_COLORS[d.group]}"></span>`;
        h.append(`${names[d.cls]} · ${GROUP_LABELS[d.group]}`);
        tip.appendChild(h);
        tooltipRows(tip, [
          ["Instances", fmtInt(d.count)],
          ["Share of class", fmtPct(d.pct, 1)],
          ["Class size", fmtInt(d.total)],
        ]);
        const hint = document.createElement("div");
        hint.className = "tooltip-hint";
        hint.textContent = "Click: select class and group · Shift-click a label to add classes";
        tip.appendChild(hint);
      }))
      .on("pointermove", moveTooltip)
      .on("pointerleave", hideTooltip);

    // Whole-row outline for selected classes when no group is selected; with a
    // group selection the selected segments carry their own outline (.seg.is-selected).
    rowSel.select("rect.sel-outline")
      .attr("display", (row) => (selC.has(row.cls) && selG.size === 0 ? null : "none"))
      .attr("x", x(0) - 1).attr("y", -1.5)
      .attr("width", innerW + 2).attr("height", bh + 3);
  }

  return { update };
}

// Text width at the overview label font, for sizing the label column.
let ctx;
function measure(text) {
  ctx ??= document.createElement("canvas").getContext("2d");
  ctx.font = "500 12px " + getComputedStyle(document.body).fontFamily;
  return ctx.measureText(text).width;
}
