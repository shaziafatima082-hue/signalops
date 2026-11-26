/* =====================================================
   shell.js  -  Everything shared by ALL pages:
   sidebar, theme button, global search, notification
   bell, critical banner, toasts, and starting the
   simulation. Every page calls   await initShell()   first.
   ===================================================== */
import { settings } from "../core/settings.js";
import { store } from "../core/store.js";
import { bus } from "../core/events.js";
import * as simulation from "../core/simulation.js";
import { evaluateRules } from "../core/alerts.js";
import { ALERT_RANK } from "../core/config.js";
import { $, $$, esc, debounce, timeAgo } from "../core/utils.js";
import { initials } from "./components.js";
import { toast } from "./toast.js";
import { initOverlays } from "./overlays.js";

export async function initShell() {
  settings.apply();
  initOverlays();
  bindSidebar();
  bindTopbar();
  applyProfile();

  await store.init();          // loads (or creates) the data - may throw an Error

  bindSearch();
  bindNotifications();
  bindAlertsAndBanner();
  bus.on("settings:changed", ({ prev, next }) => {
    applyProfile();
    if (prev.refreshSeconds !== next.refreshSeconds) simulation.start();
  });
  bus.on("sim:state", ({ running }) => {
    const el = $("#live-indicator");
    el.classList.toggle("paused", !running);
    $(".live-text", el).textContent = running ? "Live" : "Paused";
  });

  evaluateRules({ silent: true }); // first check: records alerts but no pop-ups
  simulation.start();
  return { store, settings };
}

// ---------------------------------------------------------------- sidebar
function bindSidebar() {
  const app = $("#app"), button = $("#sidebar-toggle"), backdrop = $("#sidebar-backdrop");
  const mobile = window.matchMedia("(max-width: 900px)");

  const closeMobile = () => { app.classList.remove("is-mobile-open"); backdrop.hidden = true; };
  const applyCollapsed = () => {
    const collapsed = settings.get().sidebarCollapsed && !mobile.matches;
    app.classList.toggle("is-collapsed", collapsed);
    button.setAttribute("aria-expanded", String(!collapsed));
  };

  button.addEventListener("click", () => {
    if (mobile.matches) {
      const open = !app.classList.contains("is-mobile-open");
      app.classList.toggle("is-mobile-open", open);
      backdrop.hidden = !open;
    } else {
      settings.set({ sidebarCollapsed: !settings.get().sidebarCollapsed });
      applyCollapsed();
    }
  });
  backdrop.addEventListener("click", closeMobile);
  $$(".sidebar a").forEach((a) => a.addEventListener("click", closeMobile));
  mobile.addEventListener("change", () => { closeMobile(); applyCollapsed(); });
  applyCollapsed();
}

// ---------------------------------------------------------------- topbar
function bindTopbar() {
  $("#theme-toggle").addEventListener("click", () => {
    settings.set({ theme: settings.get().theme === "dark" ? "light" : "dark" });
  });
  $("#profile-btn").addEventListener("click", () => { location.href = "settings.html#profile"; });
  $("#critical-banner-close").addEventListener("click", () => { $("#critical-banner").hidden = true; });
}

function applyProfile() {
  const { name } = settings.get();
  $("#profile-name").textContent = name;
  $("#profile-avatar").textContent = initials(name);
}

// ---------------------------------------------------------------- global search
const PAGES = [
  ["Dashboard", "index.html"], ["Services", "services.html"], ["Dependency Map", "dependency-map.html"],
  ["Incidents", "incidents.html"], ["Postmortem Reports", "postmortems.html"], ["Logs Explorer", "logs.html"],
  ["Alert Rules", "alerts.html#rules"], ["Notifications", "alerts.html#notifications"],
  ["Analytics", "analytics.html"], ["Reports", "reports.html"], ["Settings", "settings.html"],
];

function bindSearch() {
  const input = $("#global-search"), box = $("#global-search-results");
  let focusIndex = -1;

  const links = () => $$("a.search-item", box);
  const close = () => { box.hidden = true; focusIndex = -1; };

  const run = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) return close();
    const group = (title, items) => items.length ? `<div class="search-group-title">${title}</div>${items.join("")}` : "";
    const item = (href, text, sub = "") => `<a class="search-item" href="${href}"><span>${esc(text)}</span>${sub ? `<span class="muted">${esc(sub)}</span>` : ""}</a>`;

    const pages = PAGES.filter(([label]) => label.toLowerCase().includes(q)).map(([l, h]) => item(h, l));
    const services = store.services.filter((s) => `${s.name} ${s.description} ${s.status}`.toLowerCase().includes(q)).slice(0, 5).map((s) => item(`services.html?service=${s.id}`, s.name, s.status));
    const incidents = store.incidents.filter((i) => `${i.id} ${i.title} ${i.engineer}`.toLowerCase().includes(q)).slice(0, 5).map((i) => item(`incidents.html?incident=${i.id}`, `${i.id} · ${i.title}`, i.status));
    const logCount = store.logs.filter((l) => l.message.toLowerCase().includes(q)).length;
    const logs = logCount ? [item(`logs.html?q=${encodeURIComponent(input.value.trim())}`, `Search ${logCount} log lines for "${input.value.trim()}"`)] : [];

    const html = group("Pages", pages) + group("Services", services) + group("Incidents", incidents) + group("Logs", logs);
    box.innerHTML = html || '<div class="search-group-title">No results</div>';
    box.hidden = false; focusIndex = -1;
  };

  input.addEventListener("input", debounce(run, 150));
  input.addEventListener("focus", run);
  input.addEventListener("keydown", (e) => {
    const items = links();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      focusIndex = (focusIndex + (e.key === "ArrowDown" ? 1 : -1) + items.length) % (items.length || 1);
      items.forEach((a, i) => a.classList.toggle("focused", i === focusIndex));
    } else if (e.key === "Enter") {
      (items[focusIndex] || items[0])?.click();
    } else if (e.key === "Escape") { close(); input.blur(); }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) close(); });
  // press "/" anywhere to jump to search
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
  });
}

// ---------------------------------------------------------------- notification bell
function bindNotifications() {
  const button = $("#notif-btn"), panel = $("#notif-panel"), badge = $("#notif-badge"), list = $("#notif-panel-list");

  const render = () => {
    const unread = store.unreadCount;
    badge.hidden = unread === 0;
    badge.textContent = unread > 99 ? "99+" : unread;
    list.innerHTML = store.notifications.slice(0, 6).map((n) => `
      <li class="notif-item ${esc(n.severity)} ${n.read ? "" : "unread"}" data-id="${n.id}" data-link="${esc(n.link || "alerts.html#notifications")}">
        <div class="notif-body"><div class="notif-title">${esc(n.title)}</div><div class="notif-text">${esc(n.message)}</div><div class="notif-time">${timeAgo(n.ts)}</div></div>
      </li>`).join("") || '<li class="notif-item"><div class="notif-body muted">No notifications yet</div></li>';
  };

  button.addEventListener("click", (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
    render();
  });
  document.addEventListener("click", (e) => { if (!panel.hidden && !e.target.closest(".dropdown-wrap")) panel.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") panel.hidden = true; });

  list.addEventListener("click", (e) => {
    const li = e.target.closest(".notif-item[data-id]");
    if (!li) return;
    store.markRead(li.dataset.id);
    location.href = li.dataset.link;
  });
  $("#notif-mark-all").addEventListener("click", () => store.markAllRead());

  bus.on("notifications:changed", render);
  render();
}

// ---------------------------------------------------------------- toasts, banner, sound, browser notifications
function bindAlertsAndBanner() {
  bus.on("alert:fired", ({ notification, silent }) => { if (!silent) announce(notification); });
  bus.on("incident:created", ({ notification }) => { if (notification) announce(notification); });
}

function announce(n) {
  const s = settings.get();
  if (ALERT_RANK[n.severity] < ALERT_RANK[s.minSeverity]) return;

  if (s.toasts) toast({ title: n.title, message: n.message, type: n.severity === "critical" || n.severity === "high" ? "error" : n.severity === "warning" ? "warning" : "info" });

  if (n.severity === "critical") {
    $("#critical-banner-text").textContent = `Critical: ${n.title}. ${n.message}`;
    $("#critical-banner-link").href = n.link || "alerts.html#notifications";
    $("#critical-banner").hidden = false;
    if (s.sound) beep();
  }
  if (s.browserNotif && "Notification" in window && Notification.permission === "granted") {
    new Notification(`SignalOps: ${n.title}`, { body: n.message });
  }
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = "sine"; osc.frequency.value = 880; gain.gain.value = 0.05;
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.25);
  } catch { /* audio not allowed yet */ }
}
