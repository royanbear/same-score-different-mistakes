// Summary strip: overall dataset statistics vs. statistics of the current subset
// (the direct selection if one is active, otherwise the filtered records).

import { GROUP_COLORS, GROUP_LABELS, MODEL_LABELS, fmtInt, fmtPct } from "../config.js";
import { summarize } from "../filters.js";

export function createSummary(container) {
  const root = d3.select(container);

  function block(title, cls) {
    const b = root.append("div").attr("class", `summary-block ${cls}`);
    const h = b.append("div").attr("class", "summary-head");
    h.append("h2").text(title);
    const sub = h.append("span").attr("class", "summary-sub");
    const stats = b.append("div").attr("class", "stats");
    return { b, sub, stats };
  }

  const overall = block("Dataset", "is-overall");
  overall.sub.text("all test instances");
  const current = block("Current selection", "is-filtered");

  function card(parent, label, value, note, swatchGroups = []) {
    const c = parent.append("div").attr("class", "stat");
    const l = c.append("div").attr("class", "stat-label");
    for (const g of swatchGroups) {
      l.append("span").attr("class", "swatch").style("background", GROUP_COLORS[g]);
    }
    l.append("span").text(label);
    c.append("div").attr("class", "stat-value").text(value);
    c.append("div").attr("class", "stat-note").text(note ?? " ");
  }

  let overallFor = null;

  /**
   * all:    every record
   * subset: records to summarize, or null when nothing is filtered or selected
   * text:   description of the subset
   */
  function update({ all, subset, text }) {
    if (overallFor !== all) {   // dataset statistics change only with the dataset
      overallFor = all;
      const o = summarize(all);
      overall.stats.html("");
      card(overall.stats, `${MODEL_LABELS.A} accuracy`, fmtPct(o.accA), `${fmtInt(o.counts.both_correct + o.counts.only_A_correct)} correct`);
      card(overall.stats, `${MODEL_LABELS.B} accuracy`, fmtPct(o.accB), `${fmtInt(o.counts.both_correct + o.counts.only_B_correct)} correct`);
      card(overall.stats, "Test instances", fmtInt(o.n));
      card(overall.stats, "Exactly one correct", fmtInt(o.exactlyOne),
        `${fmtInt(o.counts.only_A_correct)} only A · ${fmtInt(o.counts.only_B_correct)} only B`,
        ["only_A_correct", "only_B_correct"]);
      card(overall.stats, GROUP_LABELS.both_wrong, fmtInt(o.bothWrong), fmtPct(o.bothWrong / o.n), ["both_wrong"]);
    }

    current.stats.html("");
    current.b.classed("is-active", subset !== null);
    if (subset === null) {
      current.sub.text("");
      current.stats.append("div").attr("class", "summary-empty")
        .text("Select a class, brush a region, or click a density bin to inspect a subset.");
      return;
    }
    current.sub.text(text).attr("title", text);
    const f = summarize(subset);
    const n = all.length;
    card(current.stats, "Instances", fmtInt(f.n), `${fmtPct(f.n / n, 1)} of dataset`);
    card(current.stats, "Model A accuracy", fmtPct(f.accA), "within selection");
    card(current.stats, "Model B accuracy", fmtPct(f.accB), "within selection");
    card(current.stats, "Exactly one correct", fmtInt(f.exactlyOne),
      `${fmtInt(f.counts.only_A_correct)} only A · ${fmtInt(f.counts.only_B_correct)} only B`,
      ["only_A_correct", "only_B_correct"]);
    card(current.stats, GROUP_LABELS.both_wrong, fmtInt(f.bothWrong), f.n ? fmtPct(f.bothWrong / f.n) : "–", ["both_wrong"]);
  }

  return { update };
}
