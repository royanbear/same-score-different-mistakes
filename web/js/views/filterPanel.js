// Filter panel: class and group multi-select, confidence thresholds, active
// filter chips. Built once; update() only syncs control values to the state.

import { GROUP_COLORS, GROUP_LABELS, PANEL_ORDER, fmt2 } from "../config.js";
import { formatBinRange } from "../binning.js";

/**
 * @param container DOM element
 * @param actions   {toggleClass, clearClasses, toggleGroup, clearGroups, setThreshold,
 *                   clearSelection, clearFilters}
 */
export function createFilterPanel(container, actions) {
  const root = d3.select(container);

  // --- A. Classes
  const classSec = section("Recorded class", "Any of the selected classes");
  const classWrap = classSec.append("div").attr("class", "chip-row");
  const classAll = classWrap.append("button").attr("type", "button").attr("class", "chip-btn all")
    .text("All Classes").on("click", actions.clearClasses);

  // --- B. Groups
  const groupSec = section("Correctness group", "Any of the selected groups");
  const groupWrap = groupSec.append("div").attr("class", "chip-row");
  const groupAll = groupWrap.append("button").attr("type", "button").attr("class", "chip-btn all")
    .text("All Groups").on("click", actions.clearGroups);
  const groupBtns = groupWrap.selectAll("button.group").data(PANEL_ORDER).join("button")
    .attr("type", "button").attr("class", "chip-btn group")
    .on("click", (_, g) => actions.toggleGroup(g));
  groupBtns.append("span").attr("class", "swatch").style("background", (g) => GROUP_COLORS[g]);
  groupBtns.append("span").text((g) => GROUP_LABELS[g]);

  // --- C/D. Thresholds
  const thrSec = section("Minimum confidence", "Keep instances with score ≥ threshold");
  const sliders = Object.fromEntries(["A", "B"].map((m) => {
    const row = thrSec.append("div").attr("class", "slider-row");
    row.append("label").attr("for", `thr-${m}`).text(`Model ${m} (c${m})`);
    const range = row.append("input").attr("type", "range").attr("id", `thr-${m}`)
      .attr("min", 0).attr("max", 1).attr("step", 0.01).attr("value", 0)
      .attr("aria-label", `Model ${m} minimum confidence`)
      .on("input", function () { actions.setThreshold(m, this.value); });
    const num = row.append("input").attr("type", "number").attr("class", "num")
      .attr("min", 0).attr("max", 1).attr("step", 0.01).attr("value", "0.00")
      .attr("aria-label", `Model ${m} minimum confidence value`)
      .on("change", function () { this.value = fmt2(actions.setThreshold(m, this.value)); })
      .on("keydown", function (e) {
        if (e.key === "Enter") this.value = fmt2(actions.setThreshold(m, this.value));
      });
    return [m, { range, num }];
  }));

  // --- E. Active filters
  const activeSec = root.append("div").attr("class", "fp-section fp-active");
  const activeHead = activeSec.append("div").attr("class", "fp-head");
  activeHead.append("h3").text("Active filters");
  activeHead.append("button").attr("type", "button").attr("class", "btn btn-sm")
    .attr("id", "clear-filters").text("Clear Filters").on("click", actions.clearFilters);
  const chipBox = activeSec.append("div").attr("class", "chip-row active-chips");

  function section(title, sub) {
    const s = root.append("div").attr("class", "fp-section");
    const h = s.append("div").attr("class", "fp-head");
    h.append("h3").text(title);
    h.append("span").attr("class", "fp-sub").text(sub);
    return s;
  }

  let builtFor = null;

  function update({ meta, state }) {
    // Class buttons depend on the dataset's class names: rebuild only on dataset change.
    if (builtFor !== meta.experiment) {
      builtFor = meta.experiment;
      classWrap.selectAll("button.cls").data(meta.class_names).join("button")
        .attr("type", "button").attr("class", "chip-btn cls")
        .text((d) => d)
        .on("click", (_, d) => actions.toggleClass(meta.class_names.indexOf(d)));
    }
    const selC = new Set(state.selectedClasses);
    classWrap.selectAll("button.cls")
      .classed("is-on", (_, i) => selC.has(i)).attr("aria-pressed", (_, i) => selC.has(i));
    classAll.classed("is-on", selC.size === 0).attr("aria-pressed", selC.size === 0);

    const selG = new Set(state.selectedGroups);
    groupBtns.classed("is-on", (g) => selG.has(g)).attr("aria-pressed", (g) => selG.has(g));
    groupAll.classed("is-on", selG.size === 0).attr("aria-pressed", selG.size === 0);

    for (const [m, key] of [["A", "minConfA"], ["B", "minConfB"]]) {
      const v = state[key];
      const { range, num } = sliders[m];
      if (+range.property("value") !== v) range.property("value", v);
      // Do not overwrite the number box while the user is typing in it.
      if (document.activeElement !== num.node()) num.property("value", fmt2(v));
      range.classed("is-active", v > 0);
    }

    renderChips(meta, state);
  }

  function renderChips(meta, state) {
    const chips = [];
    for (const c of state.selectedClasses) {
      chips.push({ key: `c${c}`, text: `Class: ${meta.class_names[c]}`, remove: () => actions.toggleClass(c) });
    }
    for (const g of state.selectedGroups) {
      chips.push({ key: `g${g}`, text: GROUP_LABELS[g], swatch: GROUP_COLORS[g], remove: () => actions.toggleGroup(g) });
    }
    if (state.minConfA > 0) chips.push({ key: "tA", text: `cA ≥ ${fmt2(state.minConfA)}`, remove: () => actions.setThreshold("A", 0) });
    if (state.minConfB > 0) chips.push({ key: "tB", text: `cB ≥ ${fmt2(state.minConfB)}`, remove: () => actions.setThreshold("B", 0) });
    if (state.brush) {
      const b = state.brush;
      chips.push({ key: "brush", kind: "selection", swatch: GROUP_COLORS[b.group],
        text: `Brush: cA ${fmt2(b.x0)}–${fmt2(b.x1)}, cB ${fmt2(b.y0)}–${fmt2(b.y1)}`, remove: actions.clearSelection });
    }
    if (state.selectedBin) {
      const b = state.selectedBin;
      chips.push({ key: "bin", kind: "selection", swatch: GROUP_COLORS[b.group],
        text: `Bin: cA ${formatBinRange(b.i)}, cB ${formatBinRange(b.j)}`, remove: actions.clearSelection });
    }
    if (state.selectedSampleIds.length) {
      chips.push({ key: "pt", kind: "selection", text: `Instance: ${state.selectedSampleIds.join(", ")}`, remove: actions.clearSelection });
    }

    const sel = chipBox.selectAll(".chip").data(chips, (d) => d.key).join((enter) => {
      const c = enter.append("span").attr("class", "chip");
      c.append("span").attr("class", "swatch");
      c.append("span").attr("class", "chip-text");
      c.append("button").attr("type", "button").attr("class", "chip-x").text("×");
      return c;
    });
    sel.classed("is-selection", (d) => d.kind === "selection");
    sel.select(".swatch").style("display", (d) => (d.swatch ? null : "none")).style("background", (d) => d.swatch);
    sel.select(".chip-text").text((d) => d.text);
    sel.select(".chip-x").attr("aria-label", (d) => `Remove ${d.text}`).on("click", (_, d) => d.remove());
    chipBox.selectAll(".chip-empty").data(chips.length ? [] : [0]).join("span")
      .attr("class", "chip-empty").text("None. Showing all instances.");
    root.select("#clear-filters").property("disabled", chips.length === 0);
  }

  return { update };
}
