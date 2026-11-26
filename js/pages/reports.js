/* =====================================================
   reports.js  -  Page: Reports
   Quick CSV exports + a small report builder with a
   preview you can export as CSV or PDF (print).
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { $, $$, esc, toCSV, downloadFile, formatDuration, formatNum, formatPct, formatMs } from "../core/utils.js";
import { fmtDateTime, fmtDate } from "../core/format.js";
import { toast } from "../ui/toast.js";

let lastRows = [], lastTitle = "";
const iso = (ts) => (ts ? new Date(ts).toISOString() : "");

async function boot() {
  try { await initShell(); } catch (error) { toast.error("Could not load data", error.message); return; }

  // default period = last 7 days
  const today = new Date(), weekAgo = new Date(Date.now() - 7 * 86400e3);
  $("#rep-to").value = today.toISOString().slice(0, 10);
  $("#rep-from").value = weekAgo.toISOString().slice(0, 10);

  $$("[data-export]").forEach((b) => b.addEventListener("click", () => quickExport(b.dataset.export)));
  $("#report-form").addEventListener("submit", (e) => { e.preventDefault(); generate(); });
  $("#rep-csv").addEventListener("click", exportCSV);
  $("#rep-pdf").addEventListener("click", () => {
    const prev = document.title; document.title = lastTitle;
    window.addEventListener("afterprint", () => { document.title = prev; }, { once: true });
    toast.info("Choose “Save as PDF”", "In the print window, set the destination to Save as PDF.");
    setTimeout(() => window.print(), 400);
  });
}

// ------------------------------------------------------------ quick CSV exports
const EXPORTS = {
  "incidents-csv": () => ({ file: "incidents.csv", rows: store.incidents.map((i) => ({ id: i.id, title: i.title, severity: i.severity, service: store.serviceName(i.service), status: i.status, engineer: i.engineer, created: iso(i.createdAt), resolved: iso(i.resolvedAt), durationMinutes: Math.round(i.duration() / 60000), affectedRequests: i.impactedRequests, rootCause: i.rootCause, notes: i.notes })) }),
  "services-csv": () => ({ file: "services.csv", rows: store.services.map((s) => ({ id: s.id, name: s.name, status: s.status, uptimePercent: s.uptime.toFixed(2), responseTimeMs: Math.round(s.responseTime), errorRatePercent: s.errorRate.toFixed(2), requestsPerMinute: s.rpm, cpuPercent: Math.round(s.cpu), memoryPercent: Math.round(s.memory), lastChecked: iso(s.lastChecked) })) }),
  "logs-csv": () => ({ file: "logs.csv", rows: store.logs.slice(-1000).reverse().map((l) => ({ timestamp: iso(l.ts), level: l.level, service: l.service, message: l.message, requestId: l.meta.requestId, host: l.meta.host })) }),
  "postmortems-csv": () => ({ file: "postmortems.csv", rows: store.postmortems.map((p) => ({ id: p.id, incident: p.incidentId, title: p.title, service: store.serviceName(p.service), severity: p.severity, detected: iso(p.detectedAt), resolved: iso(p.resolvedAt), durationMinutes: Math.round(p.durationMs / 60000), requestsAffected: p.impact.requests, rootCause: p.rootCause, resolution: p.resolution })) }),
};

function quickExport(kind) {
  const { file, rows } = EXPORTS[kind]();
  if (!rows.length) return toast.warning("Nothing to export", "There is no data for this report yet.");
  downloadFile(file, toCSV(rows), "text/csv");
  toast.success("CSV downloaded", `${file} (${rows.length} rows)`);
}

// ------------------------------------------------------------ report builder
function generate() {
  const from = new Date(`${$("#rep-from").value}T00:00:00`).getTime();
  const to = new Date(`${$("#rep-to").value}T23:59:59`).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return toast.error("Pick both dates");
  if (from > to) return toast.error("Invalid dates", "The From date must be before the To date.");
  const sections = $$('input[name="sections"]:checked').map((c) => c.value);
  if (!sections.length) return toast.warning("Select at least one section");

  const inRange = (ts) => ts >= from && ts <= to;
  const incidents = store.incidents.filter((i) => inRange(i.createdAt));
  const alerts = store.alertHistory.filter((a) => inRange(a.ts));
  const m = store.summary();
  const rows = [], html = [];
  lastTitle = `SignalOps report ${fmtDate(from)} to ${fmtDate(to)}`;

  html.push(`<header class="report-head"><p class="eyebrow">Summary report</p><h2>${esc(lastTitle)}</h2><p class="muted">Generated ${esc(fmtDateTime(Date.now()))}. All data is simulated.</p></header>`);

  if (sections.includes("overview")) {
    const stats = [["Total services", m.total], ["Healthy", m.healthy], ["Degraded", m.degraded], ["Down", m.down], ["Active incidents", m.activeIncidents], ["Uptime", formatPct(m.uptime, 2)], ["Avg response", formatMs(m.avgResponse)], ["Error rate", formatPct(m.errorRate)]];
    html.push(`<section class="report-section"><h3>Overview (current)</h3><div class="stat-grid">${stats.map(([l, v]) => `<div class="stat"><span class="stat-label">${l}</span><span class="stat-value">${esc(v)}</span></div>`).join("")}</div></section>`);
    stats.forEach(([l, v]) => rows.push({ section: "Overview", item: l, status: "", detail: v }));
  }
  if (sections.includes("services")) {
    html.push(`<section class="report-section"><h3>Services</h3><div class="table-wrap"><table class="table"><thead><tr><th>Service</th><th>Status</th><th>Uptime</th><th>Response</th><th>Errors</th></tr></thead><tbody>${store.services.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.status)}</td><td>${formatPct(s.uptime, 2)}</td><td>${formatMs(s.responseTime)}</td><td>${formatPct(s.errorRate)}</td></tr>`).join("")}</tbody></table></div></section>`);
    store.services.forEach((s) => rows.push({ section: "Services", item: s.name, status: s.status, detail: `uptime ${formatPct(s.uptime, 2)}; response ${formatMs(s.responseTime)}; errors ${formatPct(s.errorRate)}` }));
  }
  if (sections.includes("incidents")) {
    const body = incidents.length
      ? `<div class="table-wrap"><table class="table"><thead><tr><th>ID</th><th>Title</th><th>Severity</th><th>Status</th><th>Duration</th><th>Requests</th></tr></thead><tbody>${incidents.map((i) => `<tr><td>${i.id}</td><td>${esc(i.title)}</td><td>${esc(i.severity)}</td><td>${esc(i.status)}</td><td>${formatDuration(i.duration())}</td><td>${formatNum(i.impactedRequests)}</td></tr>`).join("")}</tbody></table></div>`
      : '<p class="muted">No incidents in this period.</p>';
    html.push(`<section class="report-section"><h3>Incidents (${incidents.length})</h3>${body}</section>`);
    incidents.forEach((i) => rows.push({ section: "Incidents", item: `${i.id} ${i.title}`, status: i.status, detail: `${i.severity}; ${store.serviceName(i.service)}; ${formatDuration(i.duration())}; ${i.impactedRequests} requests` }));
  }
  if (sections.includes("alerts")) {
    const body = alerts.length
      ? `<ul class="bullet-list">${alerts.slice(0, 50).map((a) => `<li>${esc(fmtDateTime(a.ts))}: ${esc(a.ruleName)} (${esc(a.severity)}) - ${esc(a.details)}</li>`).join("")}</ul>`
      : '<p class="muted">No alerts in this period.</p>';
    html.push(`<section class="report-section"><h3>Alerts (${alerts.length})</h3>${body}</section>`);
    alerts.forEach((a) => rows.push({ section: "Alerts", item: a.ruleName, status: a.severity, detail: `${fmtDateTime(a.ts)}; ${a.details}` }));
  }

  lastRows = rows;
  $("#report-preview-body").innerHTML = html.join("");
  $("#report-preview").hidden = false;
  $("#report-preview").scrollIntoView({ behavior: "smooth", block: "start" });
}

function exportCSV() {
  if (!lastRows.length) return toast.warning("Generate a preview first");
  downloadFile("signalops-report.csv", toCSV(lastRows, ["section", "item", "status", "detail"]), "text/csv");
  toast.success("CSV downloaded", "signalops-report.csv");
}

boot();
