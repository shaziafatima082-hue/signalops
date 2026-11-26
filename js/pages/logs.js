/* =====================================================
   logs.js  -  Page: Logs Explorer
   A small search/filter engine written by hand with
   Array methods: filter() + sort() + slice().
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { LOG_LEVELS } from "../core/config.js";
import { $, $$, esc, debounce, copyText, toCSV, downloadFile, params, formatNum } from "../core/utils.js";
import { fmtDateTime } from "../core/format.js";
import { fillSelect, showError, hideError } from "../ui/components.js";
import { toast } from "../ui/toast.js";

const PAGE = 100;
const state = { q: "", service: "all", levels: new Set(LOG_LEVELS), from: null, to: null, order: "desc", limit: PAGE, live: false };
const expanded = new Set();
let filtered = [];

async function boot() {
  hideError("logs-error");
  try { await initShell(); }
  catch (error) { $("#log-list").innerHTML = ""; showError("logs-error", error); return; }

  fillSelect($("#log-service"), [{ value: "all", label: "All services" }, ...store.services.map((s) => ({ value: s.id, label: s.name }))]);

  // filters can come from the URL: logs.html?service=payment&q=timeout
  const p = params();
  if (p.get("q")) { state.q = p.get("q"); $("#log-search").value = state.q; }
  if (p.get("service") && store.getService(p.get("service"))) { state.service = p.get("service"); $("#log-service").value = state.service; }

  bindControls();
  refresh();

  bus.on("logs:added", (entries) => {
    if (!state.live) return;
    refresh(new Set(entries.map((l) => l.id)));
  });
}

// ------------------------------------------------------------ the search/filter engine
function applyFilters() {
  const q = state.q.trim().toLowerCase();
  filtered = store.logs
    .filter((l) => state.levels.has(l.level))
    .filter((l) => state.service === "all" || l.service === state.service)
    .filter((l) => state.from === null || l.ts >= state.from)
    .filter((l) => state.to === null || l.ts <= state.to)
    .filter((l) => !q || `${l.message} ${store.serviceName(l.service)} ${l.meta.requestId}`.toLowerCase().includes(q));
  filtered.sort((a, b) => (state.order === "desc" ? b.ts - a.ts : a.ts - b.ts));
}

function highlight(text, q) {
  q = q.trim();
  if (!q) return esc(text);
  const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
  return text.split(re).map((part, i) => (i % 2 ? `<mark class="hl">${esc(part)}</mark>` : esc(part))).join(""); // odd pieces = matches
}

function rowHTML(l, fresh) {
  const name = store.serviceName(l.service);
  const open = expanded.has(l.id);
  return `<div class="log-row lvl-${l.level} ${open ? "expanded" : ""} ${fresh ? "is-new" : ""}" role="listitem" data-id="${l.id}">
    <div class="log-row-main" tabindex="0" role="button" aria-expanded="${open}">
      <span class="log-time">${esc(fmtDateTime(l.ts))}</span>
      <span class="log-level ${l.level}">[${l.level}]</span>
      <span class="log-service">${esc(name)}</span>
      <span class="log-message">${highlight(l.message, state.q)}</span>
      <button class="icon-btn log-copy" type="button" data-copy aria-label="Copy log message"><svg class="icon" aria-hidden="true"><use href="assets/icons.svg#i-copy"/></svg></button>
    </div>
    <div class="log-details"><dl>
      <dt>Timestamp</dt><dd>${esc(new Date(l.ts).toISOString())}</dd>
      <dt>Level</dt><dd>${l.level}</dd><dt>Service</dt><dd>${esc(name)}</dd>
      <dt>Host</dt><dd>${esc(l.meta.host)}</dd><dt>Request ID</dt><dd>${esc(l.meta.requestId)}</dd>
      <dt>Trace ID</dt><dd>${esc(l.meta.traceId)}</dd><dt>Duration</dt><dd>${l.meta.durationMs} ms</dd>
      <dt>Status code</dt><dd>${l.meta.statusCode}</dd><dt>Message</dt><dd>${esc(l.message)}</dd>
    </dl></div>
  </div>`;
}

function refresh(freshIds = new Set()) {
  applyFilters();
  const shown = filtered.slice(0, state.limit);
  $("#log-list").innerHTML = shown.map((l) => rowHTML(l, freshIds.has(l.id))).join("");
  $("#log-list").hidden = shown.length === 0;
  $("#logs-empty").hidden = shown.length > 0;
  $("#log-count").textContent = `Showing ${formatNum(shown.length)} of ${formatNum(filtered.length)} matching logs (${formatNum(store.logs.length)} total)`;
  const more = $("#log-more");
  more.hidden = filtered.length <= state.limit;
  more.textContent = `Load more (${formatNum(filtered.length - state.limit)} left)`;
}

// ------------------------------------------------------------ controls
function dateValue(input) { const t = new Date(input.value).getTime(); return Number.isNaN(t) ? null : t; }

function resetFilters() {
  Object.assign(state, { q: "", service: "all", levels: new Set(LOG_LEVELS), from: null, to: null, limit: PAGE });
  $("#log-search").value = ""; $("#log-service").value = "all"; $("#log-from").value = ""; $("#log-to").value = "";
  $$(".level-chip").forEach((c) => c.classList.add("active"));
  refresh();
}

function bindControls() {
  $("#log-search").addEventListener("input", debounce((e) => { state.q = e.target.value; state.limit = PAGE; refresh(); }, 200));
  $("#log-service").addEventListener("change", (e) => { state.service = e.target.value; state.limit = PAGE; refresh(); });
  $("#log-from").addEventListener("change", (e) => { state.from = dateValue(e.target); state.limit = PAGE; refresh(); });
  $("#log-to").addEventListener("change", (e) => { state.to = dateValue(e.target); state.limit = PAGE; refresh(); });

  $$(".level-chip").forEach((chip) => chip.addEventListener("click", () => {
    const on = chip.classList.toggle("active");
    on ? state.levels.add(chip.dataset.level) : state.levels.delete(chip.dataset.level);
    state.limit = PAGE; refresh();
  }));

  $("#log-live").addEventListener("change", (e) => {
    state.live = e.target.checked;
    toast.info(state.live ? "Live tail on" : "Live tail off", state.live ? "New logs appear as they arrive." : "");
    if (state.live) refresh();
  });
  $("#log-sort").addEventListener("click", (e) => {
    state.order = state.order === "desc" ? "asc" : "desc";
    e.target.textContent = state.order === "desc" ? "Newest first" : "Oldest first";
    refresh();
  });
  $("#log-clear").addEventListener("click", resetFilters);
  $("#logs-empty-clear").addEventListener("click", resetFilters);
  $("#log-more").addEventListener("click", () => { state.limit += PAGE; refresh(); });

  $("#log-export").addEventListener("click", () => {
    if (!filtered.length) return toast.warning("Nothing to export", "No logs match the current filters.");
    const rows = filtered.map((l) => ({ timestamp: new Date(l.ts).toISOString(), level: l.level, service: l.service, message: l.message, requestId: l.meta.requestId, host: l.meta.host, statusCode: l.meta.statusCode }));
    downloadFile("signalops-logs.csv", toCSV(rows), "text/csv");
    toast.success("CSV downloaded", `${rows.length} log lines`);
  });

  // one listener for all rows (event delegation)
  const list = $("#log-list");
  list.addEventListener("click", async (e) => {
    const row = e.target.closest(".log-row");
    if (!row) return;
    if (e.target.closest("[data-copy]")) {
      const l = store.logs.find((x) => x.id === row.dataset.id);
      const ok = await copyText(`[${new Date(l.ts).toISOString()}] [${l.level}] ${l.service}: ${l.message}`);
      ok ? toast.success("Copied", l.message) : toast.error("Could not copy");
      return;
    }
    if (!e.target.closest(".log-row-main")) return;
    const open = row.classList.toggle("expanded");
    open ? expanded.add(row.dataset.id) : expanded.delete(row.dataset.id);
    $(".log-row-main", row).setAttribute("aria-expanded", open);
  });
  list.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.classList.contains("log-row-main")) e.target.click(); });
}

boot();
