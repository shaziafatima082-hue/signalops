/* =====================================================
   charts.js  -  Helpers around Chart.js so every chart
   looks the same and follows the dark/light theme.
   ===================================================== */
import { bus } from "../core/events.js";
import { fmtChartLabel } from "../core/format.js";

export const COLORS = { primary: "#38bdf8", ok: "#22c55e", warn: "#f59e0b", danger: "#ef4444", purple: "#8b5cf6", orange: "#f97316" };
const registry = new Set();

export const chartsAvailable = () => typeof window.Chart !== "undefined";
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** One dataset (one line or one set of bars). */
export function ds(label, data, color = COLORS.primary, { fill = true, bar = false } = {}) {
  return bar
    ? { label, data, backgroundColor: rgba(color, 0.75), borderRadius: 4 }
    : { label, data, borderColor: color, backgroundColor: rgba(color, 0.14), fill, tension: 0.35, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2 };
}

/** timestamps -> readable axis labels */
export const labelsFor = (timestamps, span) => timestamps.map((t) => fmtChartLabel(t, span));

/** Colour axes/legend from the current theme. Safe if some option objects are missing. */
function themeOptions(chart) {
  const text = css("--text-muted"), grid = css("--grid-line"), o = chart.options;
  const x = o.scales?.x, y = o.scales?.y;
  if (x) { (x.ticks ??= {}).color = text; (x.grid ??= {}).color = "transparent"; }
  if (y) { (y.ticks ??= {}).color = text; (y.grid ??= {}).color = grid; }
  if (o.plugins?.legend) (o.plugins.legend.labels ??= {}).color = text;
}

export function createChart(canvas, { type = "line", labels, datasets, yTitle = "", legend = false, yMin, yMax } = {}) {
  if (!chartsAvailable() || !canvas) return null;
  const chart = new window.Chart(canvas, {
    type,
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: { duration: 400 },
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { display: legend, labels: {} }, tooltip: { padding: 10 } },
      scales: {
        x: { ticks: { maxTicksLimit: 8, maxRotation: 0 }, grid: {} },
        y: { beginAtZero: yMin === undefined, min: yMin, max: yMax, ticks: {}, grid: {}, title: { display: !!yTitle, text: yTitle } },
      },
    },
  });
  themeOptions(chart); chart.update("none");
  registry.add(chart);
  const originalDestroy = chart.destroy.bind(chart);
  chart.destroy = () => { registry.delete(chart); originalDestroy(); };
  return chart;
}

/** Replace the data of an existing chart. values = array of arrays (one per dataset). */
export function setSeries(chart, labels, valuesList, mode) {
  if (!chart) return;
  chart.data.labels = labels;
  valuesList.forEach((values, i) => { if (chart.data.datasets[i]) chart.data.datasets[i].data = values; });
  chart.update(mode);
}

/** Show a message instead of a chart (when Chart.js could not load). */
export function chartFallback() {
  document.querySelectorAll(".chart-box").forEach((box) => { box.innerHTML = '<p class="muted">Charts could not be loaded. Chart.js needs an internet connection (CDN).</p>'; });
}

// When the theme changes, re-colour all charts
bus.on("theme:changed", () => { registry.forEach((c) => { themeOptions(c); c.update("none"); }); });
