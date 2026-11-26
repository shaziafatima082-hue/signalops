/* =====================================================
   services.js  -  Page: Services (services.html)
   Grid/list of service cards, filters, sorting and the
   details side panel (drawer).
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { STORAGE_KEYS, STATUS_RANK, STATUSES } from "../core/config.js";
import { $, $$, esc, timeAgo, formatMs, formatPct, formatNum, params } from "../core/utils.js";
import { fmtTime } from "../core/format.js";
import { statusPill, sevPill, bindSegmented, showError, hideError } from "../ui/components.js";
import { createChart, chartsAvailable, ds, COLORS } from "../ui/charts.js";
import { openDrawer, closeDrawer, confirmDialog } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";

const state = { status: "all", search: "", sort: "name", view: localStorage.getItem(STORAGE_KEYS.serviceView) || "grid" };
let signature = "", openId = null, drawerChart = null;
const gridEl = $("#service-grid");

async function boot() {
  hideError("services-error");
  try { await initShell(); }
  catch (error) { gridEl.innerHTML = ""; showError("services-error", error); return; }

  bindControls();
  render();
  bus.on("tick", update);
  bus.on("services:changed", render);
  bus.on("incidents:changed", () => { render(); if (openId) fillDrawer(); });

  const wanted = params().get("service");
  if (wanted && store.getService(wanted)) openService(wanted);
}

// ------------------------------------------------------------ filtering + sorting (Array methods)
function visibleServices() {
  const q = state.search.trim().toLowerCase();
  return store.services
    .filter((s) => state.status === "all" || s.status === state.status)
    .filter((s) => !q || `${s.name} ${s.description}`.toLowerCase().includes(q))
    .sort((a, b) => {
      switch (state.sort) {
        case "status": return STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name);
        case "response": return b.responseTime - a.responseTime;
        case "errors": return b.errorRate - a.errorRate;
        case "uptime": return a.uptime - b.uptime;
        default: return a.name.localeCompare(b.name);
      }
    });
}

// ------------------------------------------------------------ rendering
function sparkline(s) {
  const h = s.responseHistory, max = Math.max(...h, 1), min = Math.min(...h);
  const points = h.map((v, i) => `${(i / (h.length - 1 || 1)) * 120},${32 - ((v - min) / (max - min || 1)) * 28}`).join(" ");
  return `<svg class="spark spark-${s.status}" viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}"/></svg>`;
}

function recentIncidents(id) {
  return store.incidents.filter((i) => i.service === id && Date.now() - i.createdAt < 7 * 86400e3).length;
}

function cardHTML(s) {
  const n = recentIncidents(s.id);
  return `<article class="service-card status-${s.status}" data-id="${s.id}" tabindex="0" role="button" aria-label="Open ${esc(s.name)} details">
    <div class="service-card-head"><span class="service-name">${esc(s.name)}</span>${statusPill(s.status)}</div>
    <div class="service-metrics">
      <div><span>Uptime</span><b data-f="uptime">${formatPct(s.uptime, 2)}</b></div>
      <div><span>Response</span><b data-f="resp" class="${s.responseTime > s.warnMs ? "over" : ""}">${formatMs(s.responseTime)}</b></div>
      <div><span>Errors</span><b data-f="err" class="${s.errorRate > s.errorLimit ? "over" : ""}">${formatPct(s.errorRate)}</b></div>
    </div>
    <div class="service-spark" data-f="spark">${sparkline(s)}</div>
    <div class="service-card-foot"><span data-f="checked">Checked ${timeAgo(s.lastChecked)}</span><span>${n} recent incident${n === 1 ? "" : "s"}</span></div>
  </article>`;
}

function render() {
  // counters + chips
  STATUSES.forEach((st) => { $(`#count-${st}`).textContent = store.services.filter((s) => s.status === st).length; });
  $("#count-all").textContent = store.services.length;
  $$("[data-status-filter]").forEach((b) => b.classList.toggle("active", b.dataset.statusFilter === state.status));

  const list = visibleServices();
  gridEl.classList.toggle("list-view", state.view === "list");
  $("#services-empty").hidden = list.length > 0;
  gridEl.hidden = list.length === 0;
  gridEl.innerHTML = list.map(cardHTML).join("");
  signature = list.map((s) => s.id + s.status).join("|");
}

/** On each tick only patch the numbers (cheap, no flicker). Rebuild if order/status changed. */
function update() {
  const list = visibleServices();
  if (list.map((s) => s.id + s.status).join("|") !== signature) render();
  else {
    for (const s of list) {
      const card = gridEl.querySelector(`[data-id="${s.id}"]`);
      if (!card) continue;
      $('[data-f="uptime"]', card).textContent = formatPct(s.uptime, 2);
      const resp = $('[data-f="resp"]', card), err = $('[data-f="err"]', card);
      resp.textContent = formatMs(s.responseTime); resp.classList.toggle("over", s.responseTime > s.warnMs);
      err.textContent = formatPct(s.errorRate); err.classList.toggle("over", s.errorRate > s.errorLimit);
      $('[data-f="spark"]', card).innerHTML = sparkline(s);
      $('[data-f="checked"]', card).textContent = `Checked ${timeAgo(s.lastChecked)}`;
    }
  }
  if (openId) fillDrawer(true);
}

// ------------------------------------------------------------ controls
function bindControls() {
  $("#svc-search").addEventListener("input", (e) => { state.search = e.target.value; render(); });
  $("#svc-sort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
  $$("[data-status-filter]").forEach((b) => b.addEventListener("click", () => { state.status = b.dataset.statusFilter; render(); }));
  bindSegmented($("#view-toggle"), "view", state.view, (v) => { state.view = v; localStorage.setItem(STORAGE_KEYS.serviceView, v); render(); });
  $("#services-clear").addEventListener("click", () => { state.status = "all"; state.search = ""; $("#svc-search").value = ""; render(); });

  gridEl.addEventListener("click", (e) => { const c = e.target.closest(".service-card"); if (c) openService(c.dataset.id); });
  gridEl.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { const c = e.target.closest(".service-card"); if (c) { e.preventDefault(); openService(c.dataset.id); } } });

  $("#sd-deps").addEventListener("click", (e) => { const b = e.target.closest("[data-open]"); if (b) openService(b.dataset.open); });
  $("#sd-create-incident").addEventListener("click", () => { location.href = `incidents.html?new=${openId}`; });
  $("#service-drawer").addEventListener("drawer:closed", () => { openId = null; drawerChart?.destroy(); drawerChart = null; });
  $("#sd-maintenance").addEventListener("click", toggleMaintenance);
}

async function toggleMaintenance() {
  const s = store.getService(openId);
  const entering = s.status !== "maintenance";
  const ok = await confirmDialog({
    title: entering ? "Start maintenance?" : "End maintenance?",
    message: entering ? `${s.name} will be marked as under maintenance and will not trigger alerts.` : `${s.name} will be marked healthy again.`,
    confirmText: entering ? "Start maintenance" : "End maintenance", danger: false,
  });
  if (!ok) return;
  store.setServiceStatus(s.id, entering ? "maintenance" : "healthy");
  toast.success(entering ? "Maintenance started" : "Maintenance ended", s.name);
}

// ------------------------------------------------------------ details drawer
function openService(id) {
  openId = id;
  drawerChart?.destroy(); drawerChart = null;
  fillDrawer();
  openDrawer("service-drawer");
}

function fillDrawer(onlyNumbers = false) {
  const s = store.getService(openId);
  if (!s) return;
  const pill = $("#sd-status");
  pill.className = `status-pill ${s.status}`;
  pill.textContent = s.status[0].toUpperCase() + s.status.slice(1);
  $("#sd-uptime").textContent = formatPct(s.uptime, 2);
  $("#sd-response").textContent = formatMs(s.responseTime);
  $("#sd-errors").textContent = formatPct(s.errorRate);
  $("#sd-rpm").textContent = formatNum(s.rpm);
  $("#sd-checked").textContent = `Checked ${fmtTime(s.lastChecked)}`;

  // chart of the last 30 checks
  const labels = s.responseHistory.map((_, i) => `${s.responseHistory.length - 1 - i}`);
  if (chartsAvailable()) {
    if (!drawerChart) drawerChart = createChart($("#sd-chart"), { labels, datasets: [ds("Response (ms)", s.responseHistory, s.status === "healthy" ? COLORS.primary : COLORS.warn)] });
    else { drawerChart.data.labels = labels; drawerChart.data.datasets[0].data = [...s.responseHistory]; drawerChart.update("none"); }
  }
  if (onlyNumbers) return;

  $("#sd-title").textContent = s.name;
  $("#sd-description").innerHTML = `${esc(s.description)}${s.lastIssue ? `<br><strong>Recent issue:</strong> ${esc(s.lastIssue)}` : ""}`;
  $("#sd-deps").innerHTML = s.dependsOn.map((d) => `<button class="chip" type="button" data-open="${d}">${esc(store.serviceName(d))}</button>`).join("") || '<span class="muted">No dependencies</span>';

  const incs = store.incidents.filter((i) => i.service === s.id).slice(0, 4);
  $("#sd-incidents").innerHTML = incs.map((i) => `<li>${sevPill(i.severity)}<a href="incidents.html?incident=${i.id}">${esc(i.title)}</a>${statusPill(i.status)}</li>`).join("") || '<li class="muted">No incidents recorded.</li>';

  const logs = store.logs.filter((l) => l.service === s.id).slice(-5).reverse();
  $("#sd-logs").innerHTML = logs.map((l) => `<li>[${l.level}] ${esc(l.message)}</li>`).join("") || '<li class="muted">No logs yet.</li>';
  $("#sd-view-logs").href = `logs.html?service=${s.id}`;
  $("#sd-maintenance").textContent = s.status === "maintenance" ? "End maintenance" : "Start maintenance";
}

boot();
