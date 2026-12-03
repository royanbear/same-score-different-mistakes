// Shared data loading. Serve the repo root (python -m http.server) so ../exports is reachable.
// Field definitions: exports/README.md

const EXPORTS = "../exports";

export const GROUPS = ["both_correct", "both_wrong", "only_A_correct", "only_B_correct"];

/** Load predictions + sprite for one experiment. labelSet: "original" | "audit" */
export async function loadExperiment(name, labelSet = "original") {
  const file = labelSet === "audit" ? "predictions_audit.json" : "predictions.json";
  const { meta, records } = await d3.json(`${EXPORTS}/${name}/${file}`);
  const sprite = await loadImage(`${EXPORTS}/${name}/${meta.image.file}`);
  return { meta, records, sprite };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Draw one test image from the sprite into a canvas. */
export function drawThumb(canvas, sprite, meta, index) {
  const { cols, size } = meta.image;
  canvas.width = canvas.height = size;
  canvas.getContext("2d").drawImage(
    sprite, (index % cols) * size, Math.floor(index / cols) * size, size, size, 0, 0, size, size);
}
