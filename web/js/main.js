import { GROUPS, drawThumb, loadExperiment } from "./data.js";

// Starter only: a summary table and a few thumbnails to show the data wiring works.
// Add each real view as a module in js/views/ and call it from here.

async function render(name) {
  const { meta, records, sprite } = await loadExperiment(name);

  const summary = d3.select("#summary").html("");
  summary.append("p").text(
    `${meta.n} test instances · A: ${meta.models.A.name} ${(meta.models.A.test_accuracy * 100).toFixed(2)}% · ` +
    `B: ${meta.models.B.name} ${(meta.models.B.test_accuracy * 100).toFixed(2)}%`);

  const table = summary.append("table");
  table.append("tr").selectAll("th").data(["Group", "Count"]).join("th").text(d => d);
  table.selectAll("tr.row").data(GROUPS).join("tr").attr("class", "row")
    .selectAll("td").data(g => [g, meta.group_counts[g]]).join("td").text(d => d);

  // Example: the 12 only-B-correct instances where A was most confident.
  const examples = records.filter(r => r.group === "only_B_correct")
    .sort((a, b) => d3.descending(a.cA, b.cA)).slice(0, 12);
  summary.append("p").text("Only B correct, highest cA:");
  const thumbs = summary.append("div").attr("class", "thumbs")
    .selectAll("div").data(examples).join("div").attr("class", "thumb");
  thumbs.append("canvas").each(function (r) { drawThumb(this, sprite, meta, r.index); });
  thumbs.append("div").text(r =>
    `${meta.class_names[r.label]} | A:${meta.class_names[r.predA]} ${r.cA.toFixed(2)} | B:${r.cB.toFixed(2)}`);
}

const select = d3.select("#experiment");
select.on("change", () => render(select.property("value")));
render(select.property("value"));
