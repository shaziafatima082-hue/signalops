/* =====================================================
   dashboard.js  -  Page: Dashboard (index.html)
   Metric cards, 2 charts, service health, incidents,
   events feed, time range, widget customisation.
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { settings, getRange, setRange } from "../core/settings.js";
import { RANGES, STATUS_RANK, SEVERITY_RANK } from "../core/config.js";
import { $, $$, esc, timeAgo, formatMs, formatPct } from "../core/utils.js";
import { fmtTime } from "../core/format.js";
import { statusPill, sevPill, bindSegmented, showError, hideError } from "../ui/components.js";
import { createChart, chartsAvailable, chartFallback, ds, setSeries, labelsFor, COLORS } from "../ui/charts.js";
import { seriesFor, liveValue } from "../core/history.js";
import { openModal, closeModal } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";

let range = getRange();
const charts = {};
let previous = null;
const grid = $("#metric-grid");
grid.classList.add("is-loading"); // shows skeleton shimmer until data is ready

async function boot() {
  hideError("dashboard-error");
  try { await initShell(); }
  catch (error) { grid.classList.remove("is-loading"); showError("dashboard-error", error); return; }

  grid.classList.remove("is-loading");
  bindSegmented($("#time-range"), "range", range, (r) => { range = r; setRange(r); updateCharts(); });
  setupWidgets();
  renderMetrics(); renderHealth(); renderIncidents(); renderEvents();
  buildCharts();

  bus.on("tick", onTick);
  bus.on("incidents:changed", () => { renderIncidents(); renderMetrics(); });
  bus.on("events:changed", renderEvents);
  bus.on("services:changed", renderHealth);
}

// ------------------------------------------------------------ metric cards
function setMetric(id, text, trend = "", trendClass = "") {
  const value = $(`#metric-${id}`);
  if (value.textContent !== text) {
    value.textContent = text;
    value.classList.remove("bump"); void value.offsetWidth; value.classList.add("bump"); // restart the flash animation
  }
  const t = $(`#trend-${id}`);
  t.textContent = trend; t.className = `metric-trend ${trendClass}`;
}

function renderMetrics() {
  const m = store.summary();
  const pct = (n) => `${Math.round((n / m.total) * 100)}% of services`;
  const delta = (now, before, unit) => {
    if (before === undefined) return ["", ""];
    const d = now - before;
    if (Math.abs(d) < 0.005) return ["no change", ""];
    return [`${d > 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(unit === "ms" ? 0 : 2)} ${unit}`, d > 0 ? "up" : "down"];
  };

  setMetric("total-services", m.total, m.maintenance ? `${m.maintenance} in maintenance` : "all monitored");
  setMetric("healthy-services", m.healthy, pct(m.healthy));
  setMetric("degraded-services", m.degraded, m.degraded ? "needs attention" : "none");
  setMetric("down-services", m.down, m.down ? "action required" : "none");
  setMetric("active-incidents", m.activeIncidents, `${m.criticalIncidents} critical`);
  setMetric("system-uptime", formatPct(m.uptime, 2), "simulated");
  setMetric("avg-response", formatMs(m.avgResponse), ...delta(m.avgResponse, previous?.avgResponse, "ms"));
  setMetric("error-rate", formatPct(m.errorRate), ...delta(m.errorRate, previous?.errorRate, "pp"));
  previous = m;
}

// ------------------------------------------------------------ lists
function renderHealth() {
  const list = [...store.services].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name));
  $("#health-list").innerHTML = list.map((s) => `
    <li data-id="${s.id}" tabindex="0"><span class="dot dot-${s.status}"></span>
      <span class="health-name">${esc(s.name)}</span><span class="health-meta">${formatMs(s.responseTime)}</span>${statusPill(s.status)}</li>`).join("");
}
$("#health-list").addEventListener("click", (e) => { const li = e.target.closest("li[data-id]"); if (li) location.href = `services.html?service=${li.dataset.id}`; });

function renderIncidents() {
  const active = store.incidents.filter((i) => i.isActive)
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.createdAt - a.createdAt).slice(0, 5);
  $("#incident-summary-list").innerHTML = active.map((i) => `
    <li>${sevPill(i.severity)}<a href="incidents.html?incident=${i.id}">${esc(i.title)}</a><span class="muted">${timeAgo(i.createdAt)}</span></li>`).join("");
  $("#incident-summary-list").hidden = !active.length;
  $("#incident-summary-empty").hidden = active.length > 0;
}

function renderEvents() {
  const cls = { error: "t-error", warn: "t-warn", ok: "t-ok", info: "" };
  $("#events-feed").innerHTML = store.events.slice(0, 8).map((e) => `
    <li class="${cls[e.level] || ""}">${esc(e.text)}<time>${fmtTime(e.ts)} · ${timeAgo(e.ts)}</time></li>`).join("") || '<li class="muted">No events yet</li>';
}

// ------------------------------------------------------------ charts
function buildCharts() {
  if (!chartsAvailable()) return chartFallback();
  const r = RANGES[range];
  const a = seriesFor({ metric: "responseTime", span: r.ms, points: r.points });
  const b = seriesFor({ metric: "errorRate", span: r.ms, points: r.points });
  charts.response = createChart($("#chart-response"), { labels: labelsFor(a.timestamps, r.ms), datasets: [ds("Avg response (ms)", a.values, COLORS.primary)], yTitle: "ms" });
  charts.errors = createChart($("#chart-errors"), { labels: labelsFor(b.timestamps, r.ms), datasets: [ds("Error rate (%)", b.values, COLORS.danger)], yTitle: "%" });
  $("#response-chart-sub").textContent = `avg ms · ${r.label}`;
}

function updateCharts() {
  const r = RANGES[range];
  const a = seriesFor({ metric: "responseTime", span: r.ms, points: r.points });
  const b = seriesFor({ metric: "errorRate", span: r.ms, points: r.points });
  setSeries(charts.response, labelsFor(a.timestamps, r.ms), [a.values]);
  setSeries(charts.errors, labelsFor(b.timestamps, r.ms), [b.values]);
  $("#response-chart-sub").textContent = `avg ms · ${r.label}`;
}

// The newest point of each chart follows the live simulation
function onTick() {
  renderMetrics(); renderHealth();
  for (const [chart, metric] of [[charts.response, "responseTime"], [charts.errors, "errorRate"]]) {
    if (!chart) continue;
    const data = chart.data.datasets[0].data;
    data[data.length - 1] = liveValue(metric);
    chart.update("none");
  }
}

// ------------------------------------------------------------ customise widgets
function applyWidgets() {
  const visible = settings.get().widgets;
  $$(".widget[data-widget]").forEach((w) => { w.hidden = visible[w.dataset.widget] === false; });
}

function setupWidgets() {
  applyWidgets();
  $("#customize-btn").addEventListener("click", () => {
    const visible = settings.get().widgets;
    $$("[data-widget-toggle]").forEach((box) => { box.checked = visible[box.dataset.widgetToggle] !== false; });
    openModal("widgets-modal");
  });
  $("#widgets-save").addEventListener("click", () => {
    const widgets = {};
    $$("[data-widget-toggle]").forEach((box) => { widgets[box.dataset.widgetToggle] = box.checked; });
    settings.set({ widgets });
    applyWidgets();
    closeModal("widgets-modal");
    toast.success("Dashboard updated", "Your widget choice was saved.");
  });
}

boot();
