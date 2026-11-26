/* =====================================================
   postmortems.js  -  Page: Postmortem Reports
   Shows the structured report made when an incident is
   resolved. You can edit it and export CSV or PDF.
   (PDF = browser print dialog -> "Save as PDF"; the
   @media print rules in responsive.css clean up the page.)
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { $, esc, formatDuration, formatNum, toCSV, downloadFile, params, debounce } from "../core/utils.js";
import { fmtDateTime } from "../core/format.js";
import { openModal, closeModal } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";

let currentId = null, search = "";

async function boot() {
  try { await initShell(); } catch (error) { $("#pm-list").innerHTML = `<li class="muted">${esc(error.message)}</li>`; return; }

  $("#pm-search").addEventListener("input", debounce((e) => { search = e.target.value; renderList(); }, 150));
  $("#pm-list").addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) select(b.dataset.id); });
  $("#pm-edit").addEventListener("click", openEdit);
  $("#pm-form").addEventListener("submit", saveEdit);
  $("#pm-csv").addEventListener("click", exportCSV);
  $("#pm-pdf").addEventListener("click", exportPDF);
  bus.on("postmortems:changed", () => { renderList(); if (currentId) fillView(); });

  renderList();
  const p = params();
  const wanted = store.postmortems.find((x) => x.id === p.get("pm") || x.incidentId === p.get("incident"));
  if (wanted) select(wanted.id);
  else if (window.innerWidth > 900 && store.postmortems.length) select(store.postmortems[0].id);
}

function renderList() {
  const q = search.trim().toLowerCase();
  const list = store.postmortems.filter((p) => !q || `${p.id} ${p.title} ${p.incidentId} ${store.serviceName(p.service)}`.toLowerCase().includes(q));
  $("#pm-count").textContent = store.postmortems.length;
  $("#pm-empty").hidden = store.postmortems.length > 0;
  $("#pm-list").innerHTML = list.map((p) => `
    <li><button type="button" data-id="${p.id}" class="${p.id === currentId ? "active" : ""}">
      <span class="report-item-title">${esc(p.title)}</span>
      <span class="report-item-meta">${esc(p.incidentId)} · ${esc(store.serviceName(p.service))} · ${formatDuration(p.durationMs)}</span>
    </button></li>`).join("") || (store.postmortems.length ? '<li class="muted">No reports match your search.</li>' : "");
}

function select(id) {
  currentId = id;
  renderList();
  fillView();
  $("#pm-view").hidden = false;
  $("#pm-placeholder").hidden = true;
  if (window.innerWidth <= 900) $("#pm-view").scrollIntoView({ behavior: "smooth" });
}

const current = () => store.postmortems.find((p) => p.id === currentId);

function fillView() {
  const p = current();
  if (!p) return;
  $("#pm-title").textContent = `Incident: ${p.title}`;
  $("#pm-meta").innerHTML = `
    <span class="sev-pill ${esc(p.severity)}">${esc(p.severity)}</span>
    <span class="chip">${esc(p.incidentId)}</span>
    <span class="chip">${esc(store.serviceName(p.service))}</span>
    <span class="chip">Report ${esc(p.id)}</span>`;
  $("#pm-summary").textContent = p.summary;
  $("#pm-root-cause").textContent = p.rootCause;
  const stat = (label, value) => `<div class="stat"><span class="stat-label">${label}</span><span class="stat-value">${esc(value)}</span></div>`;
  $("#pm-impact").innerHTML = [
    stat("Requests affected", `${formatNum(p.impact.requests)} (simulated)`), stat("Estimated users", formatNum(p.impact.users)),
    stat("Peak error rate", `${p.impact.peakErrorRate}%`), stat("Detection", fmtDateTime(p.detectedAt)),
    stat("Resolution", fmtDateTime(p.resolvedAt)), stat("Duration", formatDuration(p.durationMs)),
  ].join("");
  $("#pm-timeline").innerHTML = p.timeline.map((t) => `<li class="${t.type === "ok" ? "t-ok" : t.type === "error" ? "t-error" : ""}">${esc(t.text)}<time>${esc(fmtDateTime(t.ts))}</time></li>`).join("") || '<li class="muted">No timeline recorded.</li>';
  $("#pm-resolution").textContent = p.resolution;
  const items = (list) => list.map((x) => `<li>${esc(x)}</li>`).join("") || '<li class="muted">None recorded.</li>';
  $("#pm-actions").innerHTML = items(p.preventiveActions);
  $("#pm-lessons").innerHTML = items(p.lessons);
}

// ------------------------------------------------------------ edit
function openEdit() {
  const p = current();
  $("#pm-f-root").value = p.rootCause;
  $("#pm-f-resolution").value = p.resolution;
  $("#pm-f-actions").value = p.preventiveActions.join("\n");
  $("#pm-f-lessons").value = p.lessons.join("\n");
  openModal("pm-edit-modal");
}

function saveEdit(e) {
  e.preventDefault();
  const lines = (id) => $(id).value.split("\n").map((l) => l.trim()).filter(Boolean);
  store.updatePostmortem(currentId, {
    rootCause: $("#pm-f-root").value.trim() || "Root cause was not recorded.",
    resolution: $("#pm-f-resolution").value.trim() || "Resolution notes were not recorded.",
    preventiveActions: lines("#pm-f-actions"), lessons: lines("#pm-f-lessons"),
  });
  closeModal("pm-edit-modal");
  toast.success("Report saved");
}

// ------------------------------------------------------------ export
function exportCSV() {
  const p = current();
  const rows = [
    ["Report", p.id], ["Incident", p.incidentId], ["Title", p.title], ["Service", store.serviceName(p.service)], ["Severity", p.severity],
    ["Detected", fmtDateTime(p.detectedAt)], ["Resolved", fmtDateTime(p.resolvedAt)], ["Duration", formatDuration(p.durationMs)],
    ["Summary", p.summary], ["Root cause", p.rootCause], ["Requests affected (simulated)", p.impact.requests],
    ["Resolution", p.resolution], ["Preventive actions", p.preventiveActions.join(" | ")], ["Lessons learned", p.lessons.join(" | ")],
    ...p.timeline.map((t) => ["Timeline " + fmtDateTime(t.ts), t.text]),
  ].map(([field, value]) => ({ field, value }));
  downloadFile(`${p.id}.csv`, toCSV(rows, ["field", "value"]), "text/csv");
  toast.success("CSV downloaded", `${p.id}.csv`);
}

function exportPDF() {
  const p = current();
  const previous = document.title;
  document.title = `${p.id} Postmortem - ${p.title}`; // becomes the suggested PDF file name
  window.addEventListener("afterprint", () => { document.title = previous; }, { once: true });
  toast.info("Choose “Save as PDF”", "In the print window, set the destination to Save as PDF.");
  setTimeout(() => window.print(), 400);
}

boot();
