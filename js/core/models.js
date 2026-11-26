/* =====================================================
   models.js  -  Classes that describe our data.
   A class is a blueprint: `new Incident({...})` makes
   one incident object that also has helper methods.
   IndexedDB stores plain objects, so when we load data
   back we rebuild class instances with `new Class(data)`.
   ===================================================== */
import { ACTIVE_STATUSES } from "./config.js";

export class Service {
  constructor(data = {}) {
    Object.assign(this, {
      id: "", name: "", description: "", status: "healthy",
      uptime: 99.9, responseTime: 100, errorRate: 0.5, rpm: 1000, cpu: 40, memory: 50,
      baseResponse: 100, baseError: 0.5, baseRpm: 1000, baseCpu: 40, baseMemory: 50,
      warnMs: 500, errorLimit: 2, dependsOn: [], x: 0, y: 0,
      lastIssue: "", lastChecked: Date.now(), responseHistory: [],
    }, data);
  }
  get isProblem() { return this.status === "degraded" || this.status === "down"; }
}

export class Incident {
  constructor(data = {}) {
    Object.assign(this, {
      id: "", title: "", description: "", severity: "medium", service: "", engineer: "",
      status: "detected", createdAt: Date.now(), updatedAt: Date.now(), resolvedAt: null, closedAt: null,
      notes: "", rootCause: "", impactedRequests: 0, auto: false, history: [],
    }, data);
  }
  get isActive() { return ACTIVE_STATUSES.includes(this.status); }
  /** How long the incident lasted (or has been running so far). */
  duration(now = Date.now()) { return (this.resolvedAt ?? now) - this.createdAt; }
  addHistory(text, type = "update", by = "System") {
    this.history.push({ ts: Date.now(), type, text, by });
    this.updatedAt = Date.now();
  }
}

export class LogEntry {
  constructor(data = {}) {
    Object.assign(this, { id: "", ts: Date.now(), level: "INFO", service: "", message: "", meta: {} }, data);
  }
}

export class AlertRule {
  constructor(data = {}) {
    Object.assign(this, { id: "", name: "", metric: "errorRate", operator: ">", threshold: 5, severity: "warning", service: "all", enabled: true }, data);
  }
}

export class AlertNotification {
  constructor(data = {}) {
    Object.assign(this, { id: "", ts: Date.now(), title: "", message: "", severity: "info", read: false, serviceId: "", ruleId: "", source: "rule", link: "" }, data);
  }
}

export class Postmortem {
  constructor(data = {}) {
    Object.assign(this, {
      id: "", incidentId: "", title: "", service: "", severity: "medium",
      createdAt: Date.now(), detectedAt: 0, resolvedAt: 0, durationMs: 0,
      summary: "", rootCause: "", impact: { requests: 0, users: 0, peakErrorRate: 0 },
      timeline: [], resolution: "", preventiveActions: [], lessons: [],
    }, data);
  }
}
