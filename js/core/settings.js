/* =====================================================
   settings.js  -  User settings saved in LocalStorage.
   LocalStorage keeps small key/value text data in the
   browser, even after you close the tab.
   ===================================================== */
import { STORAGE_KEYS, RANGES } from "./config.js";
import { bus } from "./events.js";

export const DEFAULTS = {
  name: "Demo User", email: "", role: "Site Reliability Engineer",
  theme: "dark", compact: false, reduceMotion: false, sidebarCollapsed: false,
  defaultRange: "24h", refreshSeconds: 5,
  toasts: true, sound: false, browserNotif: false, minSeverity: "info",
  timeFormat: "12", dateFormat: "dmy", timezone: "local",
  widgets: { "response-chart": true, "error-chart": true, "service-health": true, "incident-summary": true, "recent-events": true },
};

let cache = null;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || "{}");
    return { ...DEFAULTS, ...saved, widgets: { ...DEFAULTS.widgets, ...(saved.widgets || {}) } };
  } catch { return { ...DEFAULTS, widgets: { ...DEFAULTS.widgets } }; }
}

export const settings = {
  get() { return (cache ??= load()); },

  /** Merge changes, save, apply to the page and tell everyone. */
  set(patch) {
    const prev = this.get();
    cache = { ...prev, ...patch, widgets: { ...prev.widgets, ...(patch.widgets || {}) } };
    try { localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(cache)); } catch { /* storage full/blocked */ }
    this.apply();
    bus.emit("settings:changed", { prev, next: cache });
    if (prev.theme !== cache.theme) bus.emit("theme:changed", cache.theme);
    return cache;
  },

  /** Put theme / compact / animation choices on the <html> tag (CSS reads them). */
  apply() {
    const s = this.get(), root = document.documentElement;
    root.setAttribute("data-theme", s.theme);
    root.setAttribute("data-compact", String(s.compact));
    root.setAttribute("data-reduce-motion", String(s.reduceMotion));
  },
};

// The selected time range (1h / 6h / 24h / 7d) is shared between pages
export function getRange() {
  const saved = localStorage.getItem(STORAGE_KEYS.range);
  return RANGES[saved] ? saved : settings.get().defaultRange;
}
export function setRange(key) {
  try { localStorage.setItem(STORAGE_KEYS.range, key); } catch { /* ignore */ }
}
