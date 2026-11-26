/* =====================================================
   alerts.js  -  Page: Alerts
   3 tabs: Alert rules (IF metric > value THEN alert),
   Notifications (read/unread) and Alert history.
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { AlertRule } from "../core/models.js";
import { METRICS } from "../core/config.js";
import { $, $$, esc, uid, timeAgo } from "../core/utils.js";
import { fmtDateTime } from "../core/format.js";
import { settings } from "../core/settings.js";
import { sevPill, fillSelect, bindSegmented, bindTabs } from "../ui/components.js";
import { openModal, closeModal, confirmDialog } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";

let editingId = null, notifFilter = "all";
const THEN = { critical: "Generate Critical alert", high: "Generate High alert", warning: "Generate Warning", info: "Generate Info alert" };

async function boot() {
  try { await initShell(); } catch (error) { $("#rule-list").innerHTML = `<p class="muted">${esc(error.message)}</p>`; return; }

  fillSelect($("#rule-service"), [{ value: "all", label: "All services" }, ...store.services.map((s) => ({ value: s.id, label: s.name }))]);

  bindTabs($("#alert-tabs"), (name) => { $$(".tab-panel").forEach((p) => { p.hidden = p.dataset.panel !== name; }); });
  bindSegmented($("#notif-filter"), "filter", notifFilter, (f) => { notifFilter = f; renderNotifications(); });

  bindRules();
  bindNotifications();
  renderRules(); renderNotifications(); renderHistory();

  bus.on("rules:changed", renderRules);
  bus.on("notifications:changed", () => { renderNotifications(); renderHistory(); renderRules(); });
}

// ------------------------------------------------------------ RULES
const ruleText = (r) => {
  const m = METRICS[r.metric];
  return `<b>IF</b> ${esc(m.label)} ${esc(r.operator)} ${esc(r.threshold)}${esc(m.unit)}<br><b>THEN</b> ${esc(THEN[r.severity])}`;
};

function renderRules() {
  $("#rules-empty").hidden = store.rules.length > 0;
  $("#rule-list").innerHTML = store.rules.map((r) => {
    const fired = store.alertHistory.filter((h) => h.ruleId === r.id).length;
    return `<article class="rule-card ${r.enabled ? "" : "disabled"}" data-id="${r.id}">
      <div class="rule-card-head"><h3>${esc(r.name)}</h3>
        <label class="switch" title="Enable or disable"><input type="checkbox" data-toggle ${r.enabled ? "checked" : ""} aria-label="Enable rule ${esc(r.name)}"><span class="switch-track"></span></label></div>
      <div class="rule-expression">${ruleText(r)}</div>
      <p class="muted">Applies to: ${r.service === "all" ? "All services" : esc(store.serviceName(r.service))} · Fired ${fired} time${fired === 1 ? "" : "s"}</p>
      <div class="rule-card-actions"><button class="btn btn-ghost btn-sm" type="button" data-edit>Edit</button><button class="btn btn-ghost btn-sm" type="button" data-delete>Delete</button></div>
    </article>`;
  }).join("");
}

function bindRules() {
  $("#new-rule-btn").addEventListener("click", () => openRuleForm());

  $("#rule-list").addEventListener("click", async (e) => {
    const card = e.target.closest(".rule-card");
    if (!card) return;
    const rule = store.rules.find((r) => r.id === card.dataset.id);
    if (e.target.closest("[data-edit]")) openRuleForm(rule);
    if (e.target.closest("[data-delete]")) {
      const ok = await confirmDialog({ title: "Delete rule?", message: `"${rule.name}" will be removed permanently.`, confirmText: "Delete" });
      if (ok) { store.deleteRule(rule.id); toast.success("Rule deleted", rule.name); }
    }
  });
  $("#rule-list").addEventListener("change", (e) => {
    if (!e.target.matches("[data-toggle]")) return;
    const rule = store.rules.find((r) => r.id === e.target.closest(".rule-card").dataset.id);
    store.saveRule(new AlertRule({ ...rule, enabled: e.target.checked }));
    toast.info(e.target.checked ? "Rule enabled" : "Rule disabled", rule.name);
  });

  $("#rule-form").addEventListener("submit", saveRule);
}

function clearErrors() {
  $$("#rule-form .field-error").forEach((el) => { el.textContent = ""; });
  $$("#rule-form .is-invalid").forEach((el) => el.classList.remove("is-invalid"));
}

function openRuleForm(rule) {
  editingId = rule?.id ?? null;
  clearErrors();
  $("#rule-modal-title").textContent = rule ? "Edit alert rule" : "New alert rule";
  const r = rule || new AlertRule({ threshold: "" });
  $("#rule-name").value = r.name; $("#rule-metric").value = r.metric; $("#rule-operator").value = r.operator;
  $("#rule-threshold").value = r.threshold; $("#rule-severity").value = r.severity;
  $("#rule-service").value = r.service; $("#rule-enabled").checked = r.enabled;
  openModal("rule-modal");
}

function saveRule(e) {
  e.preventDefault();
  clearErrors();
  const name = $("#rule-name").value.trim();
  const thresholdText = $("#rule-threshold").value.trim();
  const threshold = Number(thresholdText);
  let valid = true;
  if (!name) { valid = false; $("#rule-name").classList.add("is-invalid"); $('[data-error-for="name"]').textContent = "Please give the rule a name."; }
  if (thresholdText === "" || !Number.isFinite(threshold) || threshold < 0) { valid = false; $("#rule-threshold").classList.add("is-invalid"); $('[data-error-for="threshold"]').textContent = "Enter a number (0 or more)."; }
  if (!valid) return;

  const rule = new AlertRule({
    id: editingId || uid("rule"), name, metric: $("#rule-metric").value, operator: $("#rule-operator").value,
    threshold, severity: $("#rule-severity").value, service: $("#rule-service").value, enabled: $("#rule-enabled").checked,
  });
  store.saveRule(rule);
  closeModal("rule-modal");
  toast.success(editingId ? "Rule updated" : "Rule created", name);
}

// ------------------------------------------------------------ NOTIFICATIONS
function renderNotifications() {
  const unread = store.unreadCount;
  $("#tab-count-unread").textContent = unread;
  const list = store.notifications.filter((n) => notifFilter === "all" || (notifFilter === "unread" ? !n.read : n.read));
  $("#notifs-empty").hidden = list.length > 0;
  $("#notif-page-list").innerHTML = list.map((n) => `
    <li class="notif-item ${esc(n.severity)} ${n.read ? "" : "unread"}" data-id="${n.id}" data-link="${esc(n.link || "")}">
      <div class="notif-body"><div class="notif-title">${esc(n.title)} ${sevPill(n.severity)}</div>
        <div class="notif-text">${esc(n.message)}</div><div class="notif-time">${esc(fmtDateTime(n.ts))} · ${timeAgo(n.ts)}</div></div>
      <button class="btn btn-ghost btn-sm" type="button" data-toggle-read>${n.read ? "Mark unread" : "Mark read"}</button>
    </li>`).join("");
  updateBrowserButton();
}

function bindNotifications() {
  $("#notif-page-list").addEventListener("click", (e) => {
    const li = e.target.closest(".notif-item");
    if (!li) return;
    const n = store.notifications.find((x) => x.id === li.dataset.id);
    if (e.target.closest("[data-toggle-read]")) { store.markRead(n.id, !n.read); return; }
    store.markRead(n.id, true);
    if (li.dataset.link) location.href = li.dataset.link;
  });
  $("#mark-all-read").addEventListener("click", () => { store.markAllRead(); toast.success("All notifications marked as read"); });
  $("#clear-notifs").addEventListener("click", async () => {
    if (!store.notifications.length) return;
    const ok = await confirmDialog({ title: "Clear all notifications?", message: "This removes every notification. Alert history is kept.", confirmText: "Clear all" });
    if (ok) { store.clearNotifications(); toast.success("Notifications cleared"); }
  });
  $("#browser-notif-btn").addEventListener("click", enableBrowserNotifications);
}

function updateBrowserButton() {
  const btn = $("#browser-notif-btn");
  const granted = "Notification" in window && Notification.permission === "granted" && settings.get().browserNotif;
  btn.lastChild.textContent = granted ? " Browser notifications on" : " Enable browser notifications";
}

async function enableBrowserNotifications() {
  if (!("Notification" in window)) return toast.error("Not supported", "This browser does not support notifications.");
  if (Notification.permission === "denied") return toast.warning("Blocked", "Notifications are blocked. Allow them in your browser's site settings.");
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission === "granted") {
    settings.set({ browserNotif: true });
    new Notification("SignalOps", { body: "Browser notifications are on." });
    toast.success("Browser notifications enabled");
  } else toast.warning("Permission not given", "You can enable it later.");
  updateBrowserButton();
}

// ------------------------------------------------------------ HISTORY
function renderHistory() {
  $("#history-empty").hidden = store.alertHistory.length > 0;
  $("#alert-history-tbody").innerHTML = store.alertHistory.slice(0, 100).map((h) => `
    <tr><td>${esc(fmtDateTime(h.ts))}</td><td>${esc(h.ruleName)}</td><td>${esc(store.serviceName(h.serviceId))}</td><td>${sevPill(h.severity)}</td><td>${esc(h.details)}</td></tr>`).join("");
}

boot();
