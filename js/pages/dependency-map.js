/* =====================================================
   dependency-map.js  -  Page: Dependency Map
   Draws the service graph with SVG (no library).
   Each service = a node, each dependency = an arrow.
   If a service is Down/Degraded, the services that
   depend on it are highlighted in red.
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { STATUS_LABEL } from "../core/config.js";
import { $, esc, formatMs, formatPct } from "../core/utils.js";
import { showError } from "../ui/components.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const NODE_W = 140, NODE_H = 54;
let selected = null, signature = "";

/** Create an SVG element with attributes in one line. */
function svg(tag, attrs = {}, text) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  if (text !== undefined) el.textContent = text;
  return el;
}

async function boot() {
  try { await initShell(); } catch (error) { showError("services-error", error); return; }
  draw();
  $("#map-reset").addEventListener("click", () => { selected = null; draw(); showDetails(); });
  bus.on("tick", () => { const sig = signatureOf(); if (sig !== signature) draw(); else updateSubtitles(); showDetails(); });
  bus.on("services:changed", draw);
}

const signatureOf = () => store.services.map((s) => s.id + s.status).join("|");

/** Which services are affected by problems, and which edges should glow red. */
function impact() {
  const problems = store.services.filter((s) => s.isProblem);
  const affected = new Set();
  problems.forEach((p) => store.impactedBy(p.id).forEach((s) => affected.add(s.id)));
  return { problemIds: new Set(problems.map((p) => p.id)), affected };
}

function draw() {
  signature = signatureOf();
  const edgesLayer = $("#map-edges"), nodesLayer = $("#map-nodes");
  edgesLayer.innerHTML = ""; nodesLayer.innerHTML = "";
  const { problemIds, affected } = impact();
  const related = selected ? new Set([selected, ...store.getService(selected).dependsOn, ...store.dependentsOf(selected).map((s) => s.id)]) : null;

  // arrows: from a service down to each service it depends on
  for (const from of store.services) {
    for (const toId of from.dependsOn) {
      const to = store.getService(toId);
      if (!to) continue;
      const x1 = from.x, y1 = from.y + NODE_H / 2, x2 = to.x, y2 = to.y - NODE_H / 2, mid = (y1 + y2) / 2;
      const path = svg("path", { d: `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2 - 4}`, class: "map-edge", "marker-end": "url(#arrow)" });
      if (affected.has(from.id) && (problemIds.has(toId) || affected.has(toId))) path.classList.add("highlight");
      if (related) path.classList.add(selected === from.id || selected === toId ? "active" : "dim");
      edgesLayer.appendChild(path);
    }
  }

  // nodes
  for (const s of store.services) {
    const g = svg("g", { class: `map-node status-${s.status}`, transform: `translate(${s.x}, ${s.y})`, tabindex: 0, role: "button", "aria-label": `${s.name}, ${STATUS_LABEL[s.status]}`, "data-id": s.id });
    g.appendChild(svg("rect", { x: -NODE_W / 2, y: -NODE_H / 2, width: NODE_W, height: NODE_H }));
    g.appendChild(svg("text", { y: -4 }, s.name.length > 20 ? s.name.slice(0, 19) + "…" : s.name));
    g.appendChild(svg("text", { y: 14, class: "node-sub", "data-sub": s.id }, subtitle(s)));
    if (affected.has(s.id) && !s.isProblem) g.classList.add("impacted");
    if (selected === s.id) g.classList.add("selected");
    if (related && !related.has(s.id)) g.classList.add("dim");
    g.addEventListener("click", () => select(s.id));
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(s.id); } });
    nodesLayer.appendChild(g);
  }
  showDetails();
}

const subtitle = (s) => `${STATUS_LABEL[s.status]} · ${s.status === "maintenance" ? "—" : formatMs(s.responseTime)}`;
function updateSubtitles() { store.services.forEach((s) => { const t = document.querySelector(`[data-sub="${s.id}"]`); if (t) t.textContent = subtitle(s); }); }

function select(id) { selected = selected === id ? null : id; draw(); }

function chips(list) {
  return list.length ? list.map((s) => `<span class="chip">${esc(s.name)}</span>`).join("") : '<span class="muted">None</span>';
}

function showDetails() {
  const s = selected && store.getService(selected);
  $("#map-detail-empty").hidden = !!s;
  $("#map-detail-body").hidden = !s;
  if (!s) return;
  $("#md-name").textContent = s.name;
  const pill = $("#md-status"); pill.className = `status-pill ${s.status}`; pill.textContent = STATUS_LABEL[s.status];
  $("#md-uptime").textContent = formatPct(s.uptime, 2);
  $("#md-response").textContent = formatMs(s.responseTime);
  $("#md-errors").textContent = formatPct(s.errorRate);
  $("#md-depends-on").innerHTML = chips(s.dependsOn.map((d) => store.getService(d)).filter(Boolean));
  $("#md-used-by").innerHTML = chips(store.dependentsOf(s.id));

  const downstream = store.impactedBy(s.id);
  $("#md-impact").textContent = s.isProblem
    ? `${s.name} is ${STATUS_LABEL[s.status]}. ${downstream.length ? `${downstream.length} dependent service(s) may be affected: ${downstream.map((d) => d.name).join(", ")}.` : "No other service depends on it."}`
    : downstream.length ? `If ${s.name} fails, ${downstream.length} service(s) would be affected.` : "No other service depends on it.";
  $("#md-open-service").href = `services.html?service=${s.id}`;
}

boot();
