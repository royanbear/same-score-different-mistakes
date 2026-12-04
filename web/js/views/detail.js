// Instance detail: a modal dialog with the enlarged image, both predictions and
// a grouped horizontal bar chart of the full ten-class score vectors.
// Uses the native <dialog> element, so Escape closes it.

import {
  GROUP_COLORS, GROUP_LABELS, MODEL_COLORS, MODEL_LABELS, fmtScore,
} from "../config.js";
import { drawThumb } from "../data.js";

export function createDetail() {
  const dialog = d3.select("body").append("dialog").attr("class", "detail").attr("aria-labelledby", "detail-title");
  const head = dialog.append("div").attr("class", "detail-head");
  const title = head.append("h2").attr("id", "detail-title");
  head.append("button").attr("type", "button").attr("class", "btn btn-sm detail-close")
    .attr("aria-label", "Close").text("Close")
    .on("click", () => dialog.node().close());
  const body = dialog.append("div").attr("class", "detail-body");

  // Click on the backdrop closes the dialog.
  dialog.on("click", (e) => { if (e.target === dialog.node()) dialog.node().close(); });

  function open(r, meta, sprite) {
    const names = meta.class_names;
    title.text(r.id);
    body.html("");

    const left = body.append("div").attr("class", "detail-left");
    left.append("canvas").attr("class", "detail-img").each(function () { drawThumb(this, sprite, meta, r.index); });
    left.append("span").attr("class", "badge").style("--badge", GROUP_COLORS[r.group]).text(GROUP_LABELS[r.group]);
    const facts = left.append("table").attr("class", "facts");
    const rows = [
      ["Recorded label", names[r.label]],
      [MODEL_LABELS.A, `${names[r.predA]} · ${fmtScore(r.cA)} ${r.predA === r.label ? "✓" : "✗"}`],
      [MODEL_LABELS.B, `${names[r.predB]} · ${fmtScore(r.cB)} ${r.predB === r.label ? "✓" : "✗"}`],
      ["|cA − cB|", fmtScore(Math.abs(r.cA - r.cB))],
      ["Test index", String(r.index)],
    ];
    for (const [k, v] of rows) {
      const tr = facts.append("tr");
      tr.append("th").text(k);
      tr.append("td").text(v);
    }

    const right = body.append("div").attr("class", "detail-right");
    right.append("h3").text("Ten-class score vectors");
    const lg = right.append("div").attr("class", "legend");
    for (const m of ["A", "B"]) {
      const it = lg.append("span").attr("class", "legend-item");
      it.append("span").attr("class", "swatch").style("background", MODEL_COLORS[m]);
      it.append("span").text(MODEL_LABELS[m]);
    }
    lg.append("span").attr("class", "legend-item muted").text("R = recorded · A/B = predicted by model");
    scoreChart(right.append("div").node(), r, names);
    right.append("p").attr("class", "note")
      .text("Scores are softmax / predict_proba outputs and are not calibrated.");

    dialog.node().showModal();
    dialog.node().querySelector(".detail-close").focus();
  }

  return { open, close: () => dialog.node().close(), isOpen: () => dialog.node().open };
}

function scoreChart(el, r, names) {
  const W = 480, labelW = 120, valueW = 64, rowH = 26, bar = 9;
  const H = names.length * rowH + 22;
  const x = d3.scaleLinear([0, 1], [labelW, W - valueW]);
  const svg = d3.select(el).append("svg").attr("class", "score-chart")
    .attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H);

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  svg.append("g").attr("class", "grid").selectAll("line").data(ticks).join("line")
    .attr("x1", x).attr("x2", x).attr("y1", 0).attr("y2", names.length * rowH);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${names.length * rowH})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.format(".2f")).tickSize(3))
    .call((g) => g.select(".domain").remove());

  const rows = svg.selectAll("g.srow").data(names.map((n, c) => c)).join("g").attr("class", "srow")
    .attr("transform", (c) => `translate(0,${c * rowH})`);
  rows.filter((c) => c === r.label).append("rect").attr("class", "recorded-row")
    .attr("x", 0).attr("y", 0).attr("width", W).attr("height", rowH);

  rows.append("text").attr("class", (c) => `cls${c === r.label ? " is-recorded" : ""}`)
    .attr("x", labelW - 34).attr("y", rowH / 2).attr("dy", "0.35em").attr("text-anchor", "end")
    .text((c) => names[c]);
  // Markers: R = recorded class, A / B = each model's predicted class.
  rows.append("text").attr("class", "marks").attr("x", labelW - 6).attr("y", rowH / 2).attr("dy", "0.35em")
    .attr("text-anchor", "end")
    .text((c) => [c === r.label ? "R" : "", c === r.predA ? "A" : "", c === r.predB ? "B" : ""].filter(Boolean).join(" "));

  for (const [k, m] of [[0, "A"], [1, "B"]]) {
    const scores = m === "A" ? r.scoresA : r.scoresB;
    const pred = m === "A" ? r.predA : r.predB;
    const y0 = rowH / 2 - bar - 0.5 + k * (bar + 1);
    rows.append("rect").attr("class", `sbar sbar-${m}`)
      .attr("x", x(0)).attr("y", y0).attr("height", bar)
      .attr("width", (c) => Math.max(scores[c] > 0 ? 1 : 0, x(scores[c]) - x(0)))
      .attr("fill", MODEL_COLORS[m])
      .attr("stroke", (c) => (c === pred ? "#111827" : "none"));
    rows.append("text").attr("class", "sval").attr("x", W - valueW + 4).attr("y", y0 + bar / 2).attr("dy", "0.35em")
      .text((c) => `${m} ${scores[c].toFixed(4)}`);
  }
}
