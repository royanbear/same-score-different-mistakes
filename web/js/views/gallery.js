// Linked instance gallery: one card per record of the current subset, paginated.
// Only the current page is rendered.

import {
  GROUP_COLORS, GROUP_LABELS, PAGE_SIZE, SORTS, fmtInt, fmtScore,
} from "../config.js";
import { drawThumb } from "../data.js";
import { sortRecords } from "../filters.js";

/**
 * @param container DOM element
 * @param handlers  {onPage(page), onSort(sort), onOpen(record)}
 * @param options   {idPrefix, idleText, zeroText} — lets several galleries coexist
 *                  (element ids are prefixed) and adapts the empty-state wording.
 */
export function createGallery(container, handlers, options = {}) {
  const root = d3.select(container);
  const {
    idPrefix = "",
    idleText = "Select a class, brush a region, or click a density bin to inspect a subset. " +
      "Matching images appear here with both models' predictions.",
    zeroText = "No instances match the current selection. Loosen a filter or clear the selection.",
  } = options;

  const bar = root.append("div").attr("class", "gallery-bar");
  const info = bar.append("div").attr("class", "gallery-info");
  const controls = bar.append("div").attr("class", "gallery-controls");
  const sortLabel = controls.append("label").attr("class", "control");
  sortLabel.append("span").text("Sort by");
  const sortSel = sortLabel.append("select").attr("id", `${idPrefix}gallery-sort`).attr("aria-label", "Sort gallery");
  sortSel.selectAll("option").data(SORTS).join("option").attr("value", (d) => d.id).text((d) => d.label);
  sortSel.on("change", () => handlers.onSort(sortSel.property("value")));
  const pager = controls.append("div").attr("class", "pager");
  const prev = pager.append("button").attr("type", "button").attr("class", "btn btn-sm").attr("id", `${idPrefix}page-prev`)
    .text("Previous");
  const pageText = pager.append("span").attr("class", "page-text");
  const next = pager.append("button").attr("type", "button").attr("class", "btn btn-sm").attr("id", `${idPrefix}page-next`)
    .text("Next");

  const grid = root.append("div").attr("class", "gallery-grid");
  const empty = root.append("div").attr("class", "gallery-empty").attr("hidden", true);

  // Sorting 10k records is cheap but not free: reuse the sorted list until the
  // subset or the sort order changes.
  let sortedFor = { records: null, sort: null, out: null };

  /**
   * records: the subset to show, or null when nothing is selected or filtered.
   * label:   short description of where the subset comes from.
   */
  function update({ meta, sprite, records, label, state }) {
    sortSel.property("value", state.gallerySort);

    if (records === null) {
      grid.selectAll(".card").remove();
      bar.classed("is-idle", true);
      info.text("No active selection");
      pageText.text("");
      prev.property("disabled", true);
      next.property("disabled", true);
      empty.attr("hidden", null).attr("class", "gallery-empty")
        .text(idleText);
      return;
    }
    bar.classed("is-idle", false);

    if (sortedFor.records !== records || sortedFor.sort !== state.gallerySort) {
      sortedFor = { records, sort: state.gallerySort, out: sortRecords(records, state.gallerySort) };
    }
    const sorted = sortedFor.out;
    const total = sorted.length;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(state.galleryPage, pages - 1);
    const start = page * PAGE_SIZE;
    const items = sorted.slice(start, start + PAGE_SIZE);

    info.html("");
    info.append("strong").text(total
      ? `${fmtInt(start + 1)}–${fmtInt(start + items.length)} of ${fmtInt(total)}`
      : "0 instances");
    info.append("span").attr("class", "gallery-source").text(label);
    pageText.text(total ? `Page ${fmtInt(page + 1)} of ${fmtInt(pages)}` : "");
    prev.property("disabled", page <= 0).on("click", () => handlers.onPage(page - 1));
    next.property("disabled", page >= pages - 1 || !total).on("click", () => handlers.onPage(page + 1));

    empty.attr("hidden", total ? true : null).attr("class", "gallery-empty is-zero")
      .text(zeroText);

    const names = meta.class_names;
    grid.selectAll(".card").data(items, (r) => r.id).join(
      (enter) => {
        const c = enter.append("button").attr("type", "button").attr("class", "card-inst");
        c.classed("card", true);
        c.append("canvas").attr("class", "inst-img").each(function (r) { drawThumb(this, sprite, meta, r.index); });
        const body = c.append("div").attr("class", "inst-body");
        const top = body.append("div").attr("class", "inst-top");
        top.append("span").attr("class", "badge")
          .style("--badge", (r) => GROUP_COLORS[r.group])
          .text((r) => GROUP_LABELS[r.group]);
        body.append("div").attr("class", "inst-id").text((r) => r.id);
        const lab = body.append("div").attr("class", "inst-label");
        lab.append("span").attr("class", "k").text("Recorded");
        lab.append("span").attr("class", "v").text((r) => names[r.label]);
        for (const m of ["A", "B"]) {
          const row = body.append("div").attr("class", "inst-pred");
          row.append("span").attr("class", "k").text(m);
          row.append("span").attr("class", (r) => `mark ${r[`pred${m}`] === r.label ? "ok" : "bad"}`)
            .attr("title", (r) => (r[`pred${m}`] === r.label ? "Correct" : "Incorrect"))
            .text((r) => (r[`pred${m}`] === r.label ? "✓" : "✗"));
          row.append("span").attr("class", "v").text((r) => names[r[`pred${m}`]]);
          row.append("span").attr("class", "score").text((r) => fmtScore(r[`c${m}`]));
        }
        return c;
      },
      (update) => update,
      (exit) => exit.remove(),
    )
      .attr("aria-label", (r) => `Open details for ${r.id}`)
      .on("click", (_, r) => handlers.onOpen(r));
    grid.selectAll(".card").order();
  }

  return { update };
}
