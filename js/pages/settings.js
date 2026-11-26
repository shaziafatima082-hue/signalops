/* =====================================================
   settings.js  -  Page: Settings
   Profile, theme, dashboard & notification preferences,
   date/time, per-service configuration, data tools.
   Saved in LocalStorage (settings) and IndexedDB (data).
   ===================================================== */
import { initShell } from "../ui/shell.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import { settings } from "../core/settings.js";
import { $, $$, esc, downloadFile } from "../core/utils.js";
import { fmtDateTime } from "../core/format.js";
import { confirmDialog } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";

const form = () => $("#settings-form");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function boot() {
  try { await initShell(); } catch (error) { toast.error("Could not load data", error.message); return; }

  fillForm();
  renderServiceConfig();
  bindTheme();
  bindForm();
  bindData();
  bindScrollSpy();
  showStorageInfo();
  bus.on("theme:changed", markTheme);
}

// ------------------------------------------------------------ form <-> settings object
function fillForm() {
  const s = settings.get(), f = form();
  f.name.value = s.name; f.email.value = s.email; f.role.value = s.role;
  f.compact.checked = s.compact; f.reduceMotion.checked = s.reduceMotion;
  f.defaultRange.value = s.defaultRange; f.refreshSeconds.value = String(s.refreshSeconds);
  f.toasts.checked = s.toasts; f.sound.checked = s.sound; f.browserNotif.checked = s.browserNotif; f.minSeverity.value = s.minSeverity;
  f.timeFormat.value = s.timeFormat; f.dateFormat.value = s.dateFormat; f.timezone.value = s.timezone;
  markTheme(); updatePreview();
}

function readForm() {
  const f = form();
  return {
    name: f.name.value.trim() || "Demo User", email: f.email.value.trim(), role: f.role.value,
    compact: f.compact.checked, reduceMotion: f.reduceMotion.checked,
    defaultRange: f.defaultRange.value, refreshSeconds: Number(f.refreshSeconds.value),
    toasts: f.toasts.checked, sound: f.sound.checked, browserNotif: f.browserNotif.checked, minSeverity: f.minSeverity.value,
    timeFormat: f.timeFormat.value, dateFormat: f.dateFormat.value, timezone: f.timezone.value,
  };
}

function updatePreview() { $("#datetime-preview").textContent = fmtDateTime(Date.now(), { ...settings.get(), ...readForm() }); }

function bindForm() {
  const f = form();
  f.addEventListener("input", updatePreview);
  f.email.addEventListener("input", () => { f.email.classList.remove("is-invalid"); $('[data-error-for="email"]').textContent = ""; });

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = readForm();
    if (data.email && !EMAIL.test(data.email)) {
      f.email.classList.add("is-invalid");
      $('[data-error-for="email"]').textContent = "Please enter a valid email address.";
      f.email.focus();
      return;
    }
    if (data.browserNotif && "Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    if (data.browserNotif && (!("Notification" in window) || Notification.permission !== "granted")) {
      data.browserNotif = false; f.browserNotif.checked = false;
      toast.warning("Browser notifications not allowed", "Allow notifications in your browser to use this option.");
    }
    settings.set(data);
    toast.success("Settings saved");
    const saved = $("#settings-saved");
    saved.hidden = false;
    setTimeout(() => { saved.hidden = true; }, 2000);
  });
}

// ------------------------------------------------------------ theme (applies instantly)
function markTheme() { $$("[data-theme-choice]").forEach((b) => b.classList.toggle("active", b.dataset.themeChoice === settings.get().theme)); }
function bindTheme() { $$("[data-theme-choice]").forEach((b) => b.addEventListener("click", () => settings.set({ theme: b.dataset.themeChoice }))); }

// ------------------------------------------------------------ per-service configuration
function renderServiceConfig() {
  $("#service-config-tbody").innerHTML = store.services.map((s) => `
    <tr data-id="${s.id}">
      <td><strong>${esc(s.name)}</strong></td>
      <td><label class="switch"><input type="checkbox" data-field="monitoring" ${s.status !== "maintenance" ? "checked" : ""} aria-label="Monitor ${esc(s.name)}"><span class="switch-track"></span></label></td>
      <td><input type="number" min="1" step="10" data-field="warnMs" value="${s.warnMs}" aria-label="Warning response time for ${esc(s.name)}"></td>
      <td><input type="number" min="0.1" step="0.1" data-field="errorLimit" value="${s.errorLimit}" aria-label="Error limit for ${esc(s.name)}"></td>
    </tr>`).join("");

  $("#service-config-tbody").addEventListener("change", (e) => {
    const input = e.target, field = input.dataset.field;
    if (!field) return;
    const svc = store.getService(input.closest("tr").dataset.id);
    if (field === "monitoring") {
      store.setServiceStatus(svc.id, input.checked ? "healthy" : "maintenance");
      return toast.info(input.checked ? "Monitoring on" : "Monitoring off (maintenance)", svc.name);
    }
    const value = Number(input.value);
    if (!Number.isFinite(value) || value <= 0) { input.value = svc[field]; return toast.error("Invalid number", "Enter a number greater than 0."); }
    svc[field] = value;
    store.saveServices();
    toast.success("Service updated", `${svc.name}: ${field === "warnMs" ? "warning at" : "error limit"} ${value}`);
  });
}

// ------------------------------------------------------------ data tools
function bindData() {
  $("#export-all").addEventListener("click", () => {
    downloadFile("signalops-export.json", JSON.stringify(store.exportAll(), null, 2), "application/json");
    toast.success("Export downloaded", "signalops-export.json");
  });

  $("#reset-demo").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Reset demo data?", message: "All incidents, logs, rules and notifications will be replaced with fresh demo data. Your settings stay.", confirmText: "Reset data" });
    if (!ok) return;
    try { await store.resetAll(); toast.success("Demo data reset", "Reloading..."); setTimeout(() => location.reload(), 700); }
    catch (error) { toast.error("Reset failed", error.message); }
  });
}

async function showStorageInfo() {
  let usage = "";
  try { const est = await navigator.storage?.estimate?.(); if (est?.usage) usage = ` · about ${(est.usage / 1048576).toFixed(2)} MB used`; } catch { /* not available */ }
  $("#storage-info").textContent = `Stored in this browser: ${store.logs.length} logs, ${store.incidents.length} incidents, ${store.postmortems.length} postmortems, ${store.rules.length} rules${usage}.`;
}

// ------------------------------------------------------------ left menu highlights the section you are reading
function bindScrollSpy() {
  const links = $$("#settings-nav a");
  const sections = links.map((a) => $(a.getAttribute("href")));
  const observer = new IntersectionObserver((entries) => {
    entries.filter((en) => en.isIntersecting).forEach((en) => links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${en.target.id}`)));
  }, { rootMargin: "-15% 0px -70% 0px" });
  sections.forEach((s) => s && observer.observe(s));
}

boot();
