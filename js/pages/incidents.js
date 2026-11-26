/* =====================================================
   incidents.js  -  Page: Incidents (incidents.html)
   Table with filters + sorting, "New incident" form with
   validation, and a side panel to change status, assign
   an engineer and write resolution notes.
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { LIFECYCLE, INCIDENT_LABEL, SEVERITY_RANK, ACTIVE_STATUSES } from "../core/config.js";
import { $, $$, esc, timeAgo, formatDuration, formatNum, params } from "../core/utils.js";
import { fmtDateTime } from "../core/format.js";
import { statusPill, sevPill, fillSelect, bindTabs, showError, hideError } from "../ui/components.js";
import { openModal, closeModal, openDrawer, confirmDialog } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";

const state = { tab: "active", search: "", severity: "all", status: "all", service: "all", sortKey: "created", sortDir: "desc" };
let openId = null, signature = "", justCreated = null, selectTab;

async function boot() {
  hideError("incidents-error");
  try { await initShell(); }
  catch (error) { $("#incident-tbody").innerHTML = ""; showError("incidents-error", error); return; }

  const services = store.services.map((s) => ({ value: s.id, label: s.name }));
  fillSelect($("#inc-filter-service"), [{ value: "all", label: "All services" }, ...services]);
  fillSelect($("#inc-filter-status"), [{ value: "all", label: "All statuses" }, ...LIFECYCLE.map((s) => ({ value: s, label: INCIDENT_LABEL[s] }))]);
  fillSelect($("#inc-service"), services);
  fillSelect($("#inc-engineer"), engineerOptions());
  fillSelect($("#id-engineer-select"), engineerOptions());
  fillSelect($("#id-status-select"), LIFECYCLE.map((s) => ({ value: s, label: INCIDENT_LABEL[s] })));

  selectTab = bindTabs($("#incident-tabs"), (name) => { state.tab = name; render(); });
  bindControls();
  bindForm();

  bus.on("incidents:changed", () => { render(); if (openId) refreshDrawerNumbers(); });
  bus.on("tick", onTick);
  openFromUrl();
}

const engineerOptions = () => [{ value: "", label: "Unassigned" }, ...store.engineers.map((e) => ({ value: e, label: e }))];

// ------------------------------------------------------------ filter + sort (Array methods)
function visibleIncidents() {
  const q = state.search.trim().toLowerCase();
  const dir = state.sortDir === "asc" ? 1 : -1;
  const compare = {
    id: (a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }),
    title: (a, b) => a.title.localeCompare(b.title),
    severity: (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
    status: (a, b) => LIFECYCLE.indexOf(a.status) - LIFECYCLE.indexOf(b.status),
    created: (a, b) => a.createdAt - b.createdAt,
  }[state.sortKey];

  return store.incidents
    .filter((i) => (state.tab === "active" ? i.isActive : !i.isActive))
    .filter((i) => state.severity === "all" || i.severity === state.severity)
    .filter((i) => state.status === "all" || i.status === state.status)
    .filter((i) => state.service === "all" || i.service === state.service)
    .filter((i) => !q || `${i.id} ${i.title} ${i.engineer} ${store.serviceName(i.service)}`.toLowerCase().includes(q))
    .sort((a, b) => compare(a, b) * dir);
}

function render() {
  $("#tab-count-active").textContent = store.incidents.filter((i) => i.isActive).length;
  $("#tab-count-history").textContent = store.incidents.filter((i) => !i.isActive).length;

  $$(".th-sort").forEach((b) => {
    b.classList.toggle("asc", b.dataset.sort === state.sortKey && state.sortDir === "asc");
    b.classList.toggle("desc", b.dataset.sort === state.sortKey && state.sortDir === "desc");
  });

  const list = visibleIncidents();
  $(".table-wrap", $("#incident-table").closest(".table-card")).hidden = list.length === 0;
  $("#incidents-empty").hidden = list.length > 0;
  $("#incident-tbody").innerHTML = list.map((i) => `
    <tr class="clickable ${i.id === justCreated ? "new-row" : ""}" data-id="${i.id}" tabindex="0">
      <td><strong>${i.id}</strong></td><td>${esc(i.title)}</td><td>${sevPill(i.severity)}</td>
      <td>${esc(store.serviceName(i.service))}</td><td>${statusPill(i.status)}</td>
      <td>${i.engineer ? esc(i.engineer) : '<span class="muted">Unassigned</span>'}</td>
      <td data-ts="${i.createdAt}" title="${esc(fmtDateTime(i.createdAt))}">${timeAgo(i.createdAt)}</td>
    </tr>`).join("");
  justCreated = null;
  signature = signatureOf();
}

const signatureOf = () => store.incidents.map((i) => `${i.id}${i.status}${i.engineer}`).join("|");

function onTick() {
  if (signatureOf() !== signature) render();
  else $$("#incident-tbody [data-ts]").forEach((td) => { td.textContent = timeAgo(Number(td.dataset.ts)); });
  if (openId) refreshDrawerNumbers();
}

// ------------------------------------------------------------ controls
function bindControls() {
  $("#inc-search").addEventListener("input", (e) => { state.search = e.target.value; render(); });
  $("#inc-filter-severity").addEventListener("change", (e) => { state.severity = e.target.value; render(); });
  $("#inc-filter-status").addEventListener("change", (e) => { state.status = e.target.value; render(); });
  $("#inc-filter-service").addEventListener("change", (e) => { state.service = e.target.value; render(); });

  $$(".th-sort").forEach((b) => b.addEventListener("click", () => {
    if (state.sortKey === b.dataset.sort) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
    else { state.sortKey = b.dataset.sort; state.sortDir = "asc"; }
    render();
  }));

  const tbody = $("#incident-tbody");
  tbody.addEventListener("click", (e) => { const tr = e.target.closest("tr[data-id]"); if (tr) openIncident(tr.dataset.id); });
  tbody.addEventListener("keydown", (e) => { if (e.key === "Enter") { const tr = e.target.closest("tr[data-id]"); if (tr) openIncident(tr.dataset.id); } });

  $("#new-incident-btn").addEventListener("click", () => openCreate());
  $("#id-save").addEventListener("click", saveChanges);
  $("#incident-drawer").addEventListener("drawer:closed", () => { openId = null; });
}

function openFromUrl() {
  const p = params();
  const id = p.get("incident"), newFor = p.get("new");
  if (id && store.getIncident(id)) {
    selectTab(store.getIncident(id).isActive ? "active" : "history");
    openIncident(id);
  } else if (newFor !== null) openCreate(newFor);
  if (id || newFor !== null) history.replaceState(null, "", location.pathname + location.hash);
}

// ------------------------------------------------------------ create form
function openCreate(serviceId) {
  $("#incident-form").reset();
  clearErrors();
  if (serviceId && store.getService(serviceId)) $("#inc-service").value = serviceId;
  openModal("incident-modal");
}

function clearErrors() {
  $$("#incident-form .field-error").forEach((el) => { el.textContent = ""; });
  $$("#incident-form .is-invalid").forEach((el) => el.classList.remove("is-invalid"));
}

function bindForm() {
  $("#incident-form").addEventListener("submit", (e) => {
    e.preventDefault();
    clearErrors();
    const form = e.target;
    const data = {
      title: form.title.value.trim(), description: form.description.value.trim(),
      severity: form.severity.value, service: form.service.value, engineer: form.engineer.value,
    };
    let valid = true;
    const fail = (field, message) => { valid = false; form[field].classList.add("is-invalid"); $(`[data-error-for="${field}"]`, form).textContent = message; };
    if (data.title.length < 3) fail("title", "Please enter a title (at least 3 characters).");
    if (!store.getService(data.service)) fail("service", "Please choose a service.");
    if (!valid) { $(".is-invalid", form)?.focus(); return; }

    const inc = store.createIncident(data);
    justCreated = inc.id;
    closeModal("incident-modal");
    selectTab("active");
    render();
    toast.success("Incident created", `${inc.id}: ${inc.title}`);
  });
  $("#inc-title").addEventListener("input", (e) => { e.target.classList.remove("is-invalid"); $('[data-error-for="title"]').textContent = ""; });
}

// ------------------------------------------------------------ details drawer
function openIncident(id) {
  openId = id;
  fillDrawer();
  openDrawer("incident-drawer");
}

function fillDrawer() {
  const i = store.getIncident(openId);
  if (!i) return;
  $("#id-title").textContent = i.title;
  $("#id-id").textContent = i.id;
  $("#id-description").textContent = i.description || "No description.";
  const pill = $("#id-status"); pill.className = `status-pill ${i.status}`; pill.textContent = INCIDENT_LABEL[i.status];
  const sev = $("#id-severity"); sev.className = `sev-pill ${i.severity}`; sev.textContent = i.severity;
  $("#id-service").textContent = store.serviceName(i.service);
  $("#id-created").textContent = fmtDateTime(i.createdAt);

  const current = LIFECYCLE.indexOf(i.status);
  $("#id-stepper").innerHTML = LIFECYCLE.map((s, n) => `<li class="${n < current ? "done" : n === current ? "current" : ""}">${INCIDENT_LABEL[s]}</li>`).join("");

  $("#id-status-select").value = i.status;
  $("#id-engineer-select").value = i.engineer;
  // an engineer who left the list (old data) should still be selectable
  if ($("#id-engineer-select").value !== i.engineer) { $("#id-engineer-select").add(new Option(i.engineer, i.engineer)); $("#id-engineer-select").value = i.engineer; }
  $("#id-notes").value = i.notes;

  const cls = (h) => (/resolved|closed/i.test(h.text) ? "t-ok" : /detected|created/i.test(h.text) ? "t-error" : "");
  $("#id-history").innerHTML = [...i.history].reverse().map((h) => `<li class="${cls(h)}">${esc(h.text)}<time>${esc(fmtDateTime(h.ts))} · ${esc(h.by)}</time></li>`).join("");

  const pm = store.postmortems.find((p) => p.incidentId === i.id);
  $("#id-postmortem").hidden = !pm;
  if (pm) $("#id-postmortem").href = `postmortems.html?incident=${i.id}`;
  refreshDrawerNumbers();
}

/** Only the numbers that change by themselves (so we never overwrite what you are typing). */
function refreshDrawerNumbers() {
  const i = store.getIncident(openId);
  if (!i) return;
  $("#id-duration").textContent = formatDuration(i.duration()) + (i.isActive ? " (ongoing)" : "");
  $("#id-impact").textContent = formatNum(i.impactedRequests);
}

async function saveChanges() {
  const i = store.getIncident(openId);
  const status = $("#id-status-select").value, notes = $("#id-notes").value, engineer = $("#id-engineer-select").value;

  const finishing = i.isActive && (status === "resolved" || status === "closed");
  if (finishing && !notes.trim()) {
    toast.error("Resolution notes needed", "Please write what fixed the problem before resolving.");
    $("#id-notes").focus();
    return;
  }
  if (finishing) {
    const ok = await confirmDialog({ title: "Resolve this incident?", message: `${i.id} will be marked ${INCIDENT_LABEL[status]} and a postmortem report will be created.`, confirmText: "Resolve", danger: false });
    if (!ok) return;
  }

  store.updateIncident(i.id, { status, engineer, notes });
  fillDrawer();
  toast.success("Incident updated", finishing ? `${i.id} resolved. A postmortem report was created.` : i.id);
}

boot();
