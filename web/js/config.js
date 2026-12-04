// Shared configuration: datasets, correctness groups, colors and formatting.
// Every view imports from here so labels and colors are defined exactly once.

import { GROUPS } from "./data.js";

/** Experiments the dashboard can load (folder name in exports/ → display label). */
export const DATASETS = [
  { id: "fmnist_natural", label: "Fashion-MNIST (Natural Errors)" },
  { id: "mnist_diagnostic", label: "MNIST (Diagnostic)" },
];
export const DEFAULT_DATASET = DATASETS[0].id;

/** Canonical group order (from the data contract). Also the 2 × 2 panel order:
 *  top-left, top-right, bottom-left, bottom-right. */
export { GROUPS };
export const PANEL_ORDER = ["both_correct", "both_wrong", "only_A_correct", "only_B_correct"];

/** Segment order inside each stacked bar, left to right. Error groups start at the
 *  0% baseline so they are directly comparable across classes; Both Correct fills
 *  the remainder. Blue and purple are kept non-adjacent (they are close under
 *  protanopia). */
export const STACK_ORDER = ["only_A_correct", "only_B_correct", "both_wrong", "both_correct"];

export const GROUP_LABELS = {
  both_correct: "Both Correct",
  both_wrong: "Both Wrong",
  only_A_correct: "Only A Correct",
  only_B_correct: "Only B Correct",
};

export const GROUP_COLORS = {
  both_correct: "#D1D5DB",
  both_wrong: "#8B5CF6",
  only_A_correct: "#2563EB",
  only_B_correct: "#EA580C",
};

/** Scatter point fill: the group color, except Both Correct, whose light gray
 *  is darkened one step so its points read against the white plot surface. */
export const POINT_FILLS = { ...GROUP_COLORS, both_correct: "#9CA3AF" };

/** Outline for light marks that would otherwise vanish on a white surface. */
export const GROUP_OUTLINES = {
  both_correct: "#6B7280",
  both_wrong: null,
  only_A_correct: null,
  only_B_correct: null,
};

/** Density ramps (light tint → dark shade) around each group hue. */
export const DENSITY_RAMPS = {
  both_correct: ["#CBD0D8", "#111827"],
  both_wrong: ["#C4B5FD", "#2E1065"],
  only_A_correct: ["#93C5FD", "#172554"],
  only_B_correct: ["#FDBA74", "#5A1E0B"],
};

/** Model colors in the detail view (neutral, so they never read as a group). */
export const MODEL_COLORS = { A: "#1F2937", B: "#9CA3AF" };

export const MODEL_LABELS = { A: "Model A (CNN)", B: "Model B (MLP)" };

/** Paired-score view: fixed coordinate system shared by all four panels. */
export const SCORE_DOMAIN = [0, 1];
export const SCORE_TICKS = [0, 0.2, 0.4, 0.6, 0.8, 1];

/** Density binning: fixed grid in score space. */
export const N_BINS = 40;

/** Gallery. */
export const PAGE_SIZE = 24;
export const SORTS = [
  { id: "id", label: "Sample ID" },
  { id: "cA", label: "Highest Model A confidence" },
  { id: "cB", label: "Highest Model B confidence" },
  { id: "diff", label: "Largest |cA − cB|" },
  { id: "wrongConf", label: "Highest confidence among incorrect predictions" },
];

export const fmtInt = d3.format(",");
export const fmtPct = (v, digits = 2) => (Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : "–");
export const fmtScore = d3.format(".4f");
export const fmt2 = d3.format(".2f");
