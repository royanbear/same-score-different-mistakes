// One shared tooltip element for all views.

let el = null;

function ensure() {
  if (!el) {
    el = document.createElement("div");
    el.className = "tooltip";
    el.setAttribute("role", "tooltip");
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

/** Show the tooltip near the pointer. `content` is a DOM node or a builder fn(el). */
export function showTooltip(event, content) {
  const tip = ensure();
  tip.replaceChildren();
  if (typeof content === "function") content(tip);
  else tip.appendChild(content);
  tip.hidden = false;
  moveTooltip(event);
}

export function moveTooltip(event) {
  if (!el || el.hidden) return;
  const pad = 14;
  const { innerWidth: W, innerHeight: H } = window;
  const rect = el.getBoundingClientRect();
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  if (x + rect.width > W - 8) x = event.clientX - rect.width - pad;
  if (y + rect.height > H - 8) y = event.clientY - rect.height - pad;
  el.style.left = `${Math.max(8, x)}px`;
  el.style.top = `${Math.max(8, y)}px`;
}

export function hideTooltip() {
  if (el) el.hidden = true;
}

/** Helper: append a two-column key/value table to a tooltip. */
export function tooltipRows(parent, rows) {
  const table = document.createElement("table");
  for (const [k, v] of rows) {
    const tr = table.insertRow();
    tr.insertCell().textContent = k;
    tr.insertCell().textContent = v;
  }
  parent.appendChild(table);
  return table;
}
