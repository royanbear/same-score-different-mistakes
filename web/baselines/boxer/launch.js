// "Open Boxer ↗": launch dialog for the original Boxer, which runs as a separate local
// application (tools/boxer/serve_boxer.py). Boxer is never embedded and this module never
// changes the dashboard's state.
//
// Boxer (BoxerRelease, gh-pages 6fdb1e0) has no URL parameter for loading a custom dataset
// (its client never reads the page URL), so the dialog gives the dataset URL to paste into
// Boxer's own "Enter Custom Dataset URL" field.

import { DATASETS } from "../../js/config.js";

const DEFAULT_ORIGIN = "http://127.0.0.1:8765/";
const MARKER = "BOXER_UPSTREAM.json";   // written by tools/boxer/setup_boxer.py

/** Boxer origin; ?boxer=http://127.0.0.1:8775/ overrides it when serve_boxer.py runs on another port. */
function boxerOrigin() {
  const p = new URLSearchParams(location.search).get("boxer");
  if (p && /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(p)) return p.endsWith("/") ? p : `${p}/`;
  return DEFAULT_ORIGIN;
}

export const boxerDatasetUrl = (datasetId, origin = boxerOrigin()) => `${origin}data/${datasetId}/`;

/**
 * @param nav        element that holds the tab list; the entry is appended after it
 * @param getDataset () => current dataset id (read when the dialog opens)
 */
export function createBoxerLauncher(nav, { getDataset }) {
  const origin = boxerOrigin();
  const button = d3.select(nav).append("button")
    .attr("type", "button").attr("class", "tab tab-external").attr("id", "open-boxer")
    .attr("aria-haspopup", "dialog")
    .attr("title", "Open the original Boxer (Gleicher et al., 2020) as a separate application")
    .html('Open Boxer <span class="ext" aria-hidden="true">↗</span>');

  const dialog = d3.select("body").append("dialog").attr("class", "boxer-launch").attr("aria-labelledby", "boxer-title");
  const form = dialog.append("div").attr("class", "boxer-body");
  const head = form.append("div").attr("class", "boxer-head");
  head.append("h2").attr("id", "boxer-title").text("Open Boxer (reference application)");
  head.append("button").attr("type", "button").attr("class", "btn btn-sm").attr("aria-label", "Close").text("Close")
    .on("click", () => dialog.node().close());
  form.append("p").attr("class", "boxer-intro").html(
    "Boxer (Gleicher et al., 2020) is the original classifier-comparison system, run locally and unmodified. " +
    "It opens in a <strong>new browser tab</strong>; this dashboard stays open with its current state.");
  const status = form.append("p").attr("class", "boxer-status").attr("role", "status");

  const ds = form.append("div").attr("class", "boxer-dataset");
  ds.append("div").attr("class", "boxer-label").text("Selected dataset");
  const dsName = ds.append("div").attr("class", "boxer-ds-name");
  const urlRow = ds.append("div").attr("class", "boxer-url-row");
  const urlInput = urlRow.append("input").attr("type", "text").attr("readonly", true).attr("id", "boxer-url")
    .attr("aria-label", "Boxer dataset URL").on("focus", function () { this.select(); });
  const copyBtn = urlRow.append("button").attr("type", "button").attr("class", "btn btn-sm").attr("id", "boxer-copy")
    .text("Copy URL").on("click", () => copy(urlInput.property("value")).then((ok) => flash(ok)));

  const steps = form.append("ol").attr("class", "boxer-steps");
  steps.append("li").html("Click <strong>Open Boxer</strong> (the dataset URL is copied for you).");
  steps.append("li").html("In Boxer, click the round <strong>+</strong> button at the top left.");
  steps.append("li").html("Paste the URL into <strong>Enter Custom Dataset URL</strong> and click <strong>Load</strong>.");
  steps.append("li").attr("class", "boxer-note").html(
    "If Boxer says <em>“Dataset load failed … CORS extension”</em> when it first opens, click OK: its built-in " +
    "example dataset could not be downloaded. No extension is needed for our data.");

  const actions = form.append("div").attr("class", "boxer-actions");
  const openLink = actions.append("a").attr("class", "btn btn-primary").attr("id", "boxer-open")
    .attr("href", origin).attr("target", "_blank").attr("rel", "noopener noreferrer")
    .html('Open Boxer <span aria-hidden="true">↗</span>')
    .on("click", () => { copy(urlInput.property("value")); });
  // Plain text, not a link: the guide includes researcher-only notes, and static servers
  // usually serve .md files as downloads.
  actions.append("span").attr("class", "boxer-guide")
    .html("Facilitator guide: <code>web/baselines/boxer/walkthrough.md</code>");

  button.on("click", open);
  dialog.on("click", (e) => { if (e.target === dialog.node()) dialog.node().close(); });   // backdrop

  function open() {
    const id = getDataset();
    const meta = DATASETS.find((d) => d.id === id);
    dsName.text(meta ? meta.label : id);
    urlInput.property("value", boxerDatasetUrl(id, origin));
    copyBtn.text("Copy URL");
    checkServer();
    dialog.node().showModal();
  }

  async function checkServer() {
    status.attr("class", "boxer-status").text("Checking the local Boxer server…");
    openLink.classed("is-disabled", false);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 2500);
    try {
      // no-cors: an opaque response still proves that the server answered.
      await fetch(`${origin}${MARKER}`, { mode: "no-cors", cache: "no-store", signal: ctl.signal });
      status.attr("class", "boxer-status is-ok").text(`Boxer is running at ${origin}`);
    } catch {
      status.attr("class", "boxer-status is-off").html(
        `Boxer is not reachable at ${origin}. From the repository root, run<br>` +
        "<code>python3 tools/boxer/setup_boxer.py</code> (first time only), then " +
        "<code>python3 tools/boxer/serve_boxer.py</code>, and reopen this dialog.");
    } finally {
      clearTimeout(timer);
    }
  }

  function flash(ok) {
    copyBtn.text(ok ? "Copied" : "Press ⌘/Ctrl+C");
    if (!ok) urlInput.node().select();
  }

  return { open, isOpen: () => dialog.node().open };
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
