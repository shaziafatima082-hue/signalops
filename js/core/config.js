/* =====================================================
   config.js  -  Constants used everywhere.
   Keeping them in one place avoids typing mistakes
   like "Degraded" vs "degraded" in many files.
   ===================================================== */

export const DB_NAME = "signalops-db";

export const STORAGE_KEYS = {
  settings: "signalops.settings",
  range: "signalops.range",
  cooldowns: "signalops.cooldowns",
  serviceView: "signalops.serviceView",
};

export const STATUSES = ["healthy", "degraded", "down", "maintenance"];
export const STATUS_LABEL = { healthy: "Healthy", degraded: "Degraded", down: "Down", maintenance: "Maintenance" };
export const STATUS_RANK = { down: 0, degraded: 1, maintenance: 2, healthy: 3 }; // for sorting: worst first

export const SEVERITIES = ["critical", "high", "medium", "low"];
export const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };

// Alert severities are a little different from incident severities
export const ALERT_SEVERITIES = ["critical", "high", "warning", "info"];
export const ALERT_RANK = { info: 1, warning: 2, high: 3, critical: 4 };

// Incident lifecycle: Detected -> ... -> Closed
export const LIFECYCLE = ["detected", "acknowledged", "investigating", "identified", "resolved", "closed"];
export const ACTIVE_STATUSES = ["detected", "acknowledged", "investigating", "identified"];
export const INCIDENT_LABEL = {
  detected: "Detected", acknowledged: "Acknowledged", investigating: "Investigating",
  identified: "Identified", resolved: "Resolved", closed: "Closed",
};

export const LOG_LEVELS = ["INFO", "WARN", "ERROR", "CRITICAL"];

// Time ranges: how long, and how many chart points
export const RANGES = {
  "1h": { ms: 3600e3, points: 60, label: "last hour" },
  "6h": { ms: 6 * 3600e3, points: 72, label: "last 6 hours" },
  "24h": { ms: 24 * 3600e3, points: 96, label: "last 24 hours" },
  "7d": { ms: 7 * 24 * 3600e3, points: 84, label: "last 7 days" },
};

// What an alert rule can watch
export const METRICS = {
  errorRate: { label: "Error rate", unit: "%" },
  responseTime: { label: "Response time", unit: " ms" },
  uptime: { label: "Uptime", unit: "%" },
  cpu: { label: "CPU usage", unit: "%" },
  memory: { label: "Memory usage", unit: "%" },
};

export const LIMITS = { logs: 1500, notifications: 100, events: 100, alertHistory: 200 };
export const COOLDOWN_MS = 15 * 60 * 1000; // same alert can't repeat for 15 minutes
