/* =====================================================
   alerts.js  -  The alert rule engine.
   Every refresh we check each enabled rule against each
   service:   IF metric  operator  threshold  THEN alert
   A "cooldown" stops the same alert from repeating
   every few seconds.
   ===================================================== */
import { store } from "./store.js";
import { COOLDOWN_MS, STORAGE_KEYS } from "./config.js";

const compare = {
  ">": (a, b) => a > b,
  "<": (a, b) => a < b,
  ">=": (a, b) => a >= b,
  "<=": (a, b) => a <= b,
};

function loadCooldowns() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.cooldowns) || "{}"); } catch { return {}; }
}

/** Check all rules. silent=true means: create the records but don't pop up toasts. */
export function evaluateRules({ silent = false } = {}) {
  const cooldowns = loadCooldowns();
  const now = Date.now();
  let changed = false;

  for (const rule of store.rules) {
    if (!rule.enabled) continue;
    for (const service of store.services) {
      if (service.status === "maintenance") continue;
      if (rule.service !== "all" && rule.service !== service.id) continue;

      const value = service[rule.metric];
      if (!compare[rule.operator]?.(value, Number(rule.threshold))) continue;

      const key = `${rule.id}:${service.id}`;
      if (now - (cooldowns[key] || 0) < COOLDOWN_MS) continue; // fired recently

      cooldowns[key] = now; changed = true;
      store.fireAlert(rule, service, value, { silent });
    }
  }
  if (changed) { try { localStorage.setItem(STORAGE_KEYS.cooldowns, JSON.stringify(cooldowns)); } catch { /* ignore */ } }
}
