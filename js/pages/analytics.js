/* =====================================================
   analytics.js  -  Page: Analytics
   7 Chart.js charts. Pick a service, a quick range
   (1h/6h/24h/7d) or your own dates, and all charts update.
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { RANGES } from "../core/config.js";
import { getRange, setRange } from "../core/settings.js";
import { $, clamp } from "../core/utils.js";
import { fmtDate } from "../core/format.js";
import { fillSelect, bindSegmented, showError } from "../ui/components.js";
import { createChart, chartsAvailable, chartFallback, ds, setSeries, labelsFor, COLORS } from "../ui/charts.js";
import { seriesFor, uptimeSeries, peakHours } from "../core/history.js";
import { toast } from "../ui/toast.js";

const DAY = 86400e3;
let range = getRange(), custom = null, serviceId = "all", markRange;
const charts = {};

async function boot() {
  try { await initShell(); } catch (error) { showError("analytics-error", error); return; }
  fillSelect($("#an-service"), [{ value: "all", label: "All services" }, ...store.services.map((s) => ({ value: s.id, label: s.name }))]);

  markRange = bindSegmented($("#time-range"), "range", range, (r) => {
    range = r; custom = null; setRange(r);
    $("#an-from").value = ""; $("#an-to").value = "";
    refresh();
  });
  $("#an-service").addEventListener("change", (e) => { serviceId = e.target.value; refresh(); });
  $("#an-apply").addEventListener("click", applyDates);

  if (!chartsAvailable()) return chartFallback();
  build();
  bus.on("tick", () => { if (!custom) refresh("none"); });
}

function window_() {
  if (custom) return { span: custom.end - custom.start, end: custom.end, points: custom.span <= 2 * DAY ? 72 : clamp(Math.round(custom.span / (6 * 3600e3)), 24, 120) };
  const r = RANGES[range];
  return { span: r.ms, end: Date.now(), points: r.points };
}

function applyDates() {
  const from = $("#an-from").value, to = $("#an-to").value;
  if (!from || !to) return toast.warning("Pick both dates", "Choose a From and a To date.");
  const start = new Date(`${from}T00:00:00`).getTime();
  const end = Math.min(new Date(`${to}T23:59:59`).getTime(), Date.now());
  if (start >= end) return toast.error("Invalid dates", "The From date must be before the To date, and not in the future.");
  if (end - start < 3600e3) return toast.error("Range too short", "Please choose at least one hour.");
  custom = { start, end, span: end - start };
  markRange(""); // un-highlight the quick range buttons
  refresh();
  toast.success("Date range applied");
}

function data() {
  const w = window_();
  const get = (metric) => seriesFor({ metric, serviceId, span: w.span, points: w.points, end: w.end });
  const days = clamp(Math.ceil(w.span / DAY), 7, 60);
  const up = uptimeSeries({ serviceId, days, end: w.end });
  return { w, response: get("responseTime"), rpm: get("rpm"), errors: get("errorRate"), cpu: get("cpu"), memory: get("memory"), uptime: up, peak: peakHours(serviceId) };
}

function build() {
  const d = data(), L = (s) => labelsFor(s.timestamps, d.w.span);
  const line = (id, label, s, color, yTitle, extra = {}) => { charts[id] = createChart($(`#chart-an-${id}`), { labels: L(s), datasets: [ds(label, s.values, color)], yTitle, ...extra }); };
  line("response", "Response time (ms)", d.response, COLORS.primary, "ms");
  line("rpm", "Requests per minute", d.rpm, COLORS.ok, "req/min");
  line("errors", "Error rate (%)", d.errors, COLORS.danger, "%");
  line("cpu", "CPU (%)", d.cpu, COLORS.orange, "%", { yMin: 0, yMax: 100 });
  line("memory", "Memory (%)", d.memory, COLORS.purple, "%", { yMin: 0, yMax: 100 });
  charts.uptime = createChart($("#chart-an-uptime"), { type: "bar", labels: d.uptime.timestamps.map((t) => fmtDate(t)), datasets: [ds("Uptime (%)", d.uptime.values, COLORS.ok, { bar: true })], yTitle: "%", yMin: 90, yMax: 100 });
  charts.peak = createChart($("#chart-an-peak"), { type: "bar", labels: d.peak.map((_, h) => `${String(h).padStart(2, "0")}:00`), datasets: [ds("Requests", d.peak, COLORS.primary, { bar: true })], yTitle: "requests / hour" });
}

function refresh(mode) {
  if (!charts.response) return;
  const d = data(), L = (s) => labelsFor(s.timestamps, d.w.span);
  setSeries(charts.response, L(d.response), [d.response.values], mode);
  setSeries(charts.rpm, L(d.rpm), [d.rpm.values], mode);
  setSeries(charts.errors, L(d.errors), [d.errors.values], mode);
  setSeries(charts.cpu, L(d.cpu), [d.cpu.values], mode);
  setSeries(charts.memory, L(d.memory), [d.memory.values], mode);
  setSeries(charts.uptime, d.uptime.timestamps.map((t) => fmtDate(t)), [d.uptime.values], mode);
  setSeries(charts.peak, d.peak.map((_, h) => `${String(h).padStart(2, "0")}:00`), [d.peak], mode);
}

boot();
