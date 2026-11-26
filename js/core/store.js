/* =====================================================
   store.js  -  The app's "brain": holds all data in
   memory, saves it to IndexedDB, and tells the rest of
   the app when something changes (through the bus).
   Pages never touch the database directly; they ask the
   store.
   ===================================================== */
import { db } from "./db.js";
import { bus } from "./events.js";
import { fetchSeed } from "./api.js";
import { Service, Incident, LogEntry, AlertRule, AlertNotification, Postmortem } from "./models.js";
import { buildPostmortem } from "./postmortem.js";
import { makeLog, randomLevel } from "./loggen.js";
import { fmtMetric } from "./format.js";
import { LIFECYCLE, LIMITS, METRICS, STORAGE_KEYS, STATUS_LABEL } from "./config.js";
import { uid, sleep, rand, randInt } from "./utils.js";

const MIN = 60000;

export const store = {
  services: [], incidents: [], logs: [], rules: [], notifications: [],
  alertHistory: [], postmortems: [], events: [], engineers: [], ready: false,

  // ---------------------------------------------------------------- loading
  async init() {
    if (this.ready) return;
    await sleep(250); // tiny delay so skeleton loaders are visible
    if (!(await db.get("meta", "seeded"))) await this.seed();
    await this.load();
    this.ready = true;
  },

  async load() {
    const [services, incidents, logs, rules, notifications, history, postmortems, events, eng] = await Promise.all([
      db.getAll("services"), db.getAll("incidents"), db.getAll("logs"), db.getAll("rules"), db.getAll("notifications"),
      db.getAll("alertHistory"), db.getAll("postmortems"), db.getAll("events"), db.get("meta", "engineers"),
    ]);
    this.services = services.map((d) => new Service(d));
    this.incidents = incidents.map((d) => new Incident(d)).sort((a, b) => b.createdAt - a.createdAt);
    this.logs = logs.map((d) => new LogEntry(d)).sort((a, b) => a.ts - b.ts);
    this.rules = rules.map((d) => new AlertRule(d));
    this.notifications = notifications.map((d) => new AlertNotification(d)).sort((a, b) => b.ts - a.ts);
    this.alertHistory = history.sort((a, b) => b.ts - a.ts);
    this.postmortems = postmortems.map((d) => new Postmortem(d)).sort((a, b) => b.resolvedAt - a.resolvedAt);
    this.events = events.sort((a, b) => b.ts - a.ts);
    this.engineers = eng?.value || [];
  },

  /** First visit only: read data/seed.json and fill the database. */
  async seed() {
    const seed = await fetchSeed();
    const now = Date.now();

    const services = seed.services.map((s) => new Service({
      ...s, lastChecked: now,
      responseHistory: Array.from({ length: 30 }, (_, i) => Math.round(s.baseResponse * rand(0.9, 1.15) * (i > 24 ? s.responseTime / s.baseResponse : 1))),
    }));

    const incidents = seed.incidents.map((d) => {
      const createdAt = now - d.createdMinutesAgo * MIN;
      const resolvedAt = d.resolvedMinutesAgo != null ? now - d.resolvedMinutesAgo * MIN : null;
      const inc = new Incident({
        id: d.id, title: d.title, description: d.description, severity: d.severity, service: d.service,
        engineer: d.engineer, status: d.status, createdAt, resolvedAt, notes: d.notes, rootCause: d.rootCause,
        impactedRequests: d.impactedRequests, closedAt: d.status === "closed" && resolvedAt ? resolvedAt + 20 * MIN : null,
        history: [],
      });
      inc.history = seedHistory(inc, now);
      inc.updatedAt = inc.history.at(-1).ts;
      return inc;
    });

    const postmortems = incidents.filter((i) => !i.isActive).map((i) => buildPostmortem(i, services.find((s) => s.id === i.service)));
    const rules = seed.rules.map((r) => new AlertRule(r));

    const notifications = seed.notifications.map((n) => new AlertNotification({ ...n, id: uid("ntf"), ts: now - n.minutesAgo * MIN, source: "rule" }));
    const alertHistory = notifications.map((n) => ({
      id: uid("alt"), ts: n.ts, ruleId: n.ruleId, ruleName: n.title, serviceId: n.serviceId, severity: n.severity, details: n.message,
    }));

    // Recent events = the latest incident history lines
    const events = incidents.flatMap((i) => i.history.map((h) => ({ id: uid("ev"), ts: h.ts, text: `${i.id}: ${h.text}`, level: /resolved|closed/i.test(h.text) ? "ok" : /detected/i.test(h.text) ? "error" : "info" })))
      .sort((a, b) => b.ts - a.ts).slice(0, 30);

    // ~350 logs over the last 24 hours
    const logs = [];
    for (let i = 0; i < 350; i++) {
      const service = services[randInt(0, services.length - 1)];
      const ts = now - Math.floor(rand(0, 24 * 60) * MIN);
      const status = ts > now - 90 * MIN ? service.status : "healthy"; // problems are recent
      logs.push(makeLog(service, randomLevel(status), ts));
    }

    await Promise.all([
      db.putMany("services", services), db.putMany("incidents", incidents), db.putMany("postmortems", postmortems),
      db.putMany("rules", rules), db.putMany("notifications", notifications), db.putMany("alertHistory", alertHistory),
      db.putMany("events", events), db.putMany("logs", logs),
      db.put("meta", { id: "engineers", value: seed.engineers }),
    ]);
    await db.put("meta", { id: "seeded", value: true });
  },

  // ---------------------------------------------------------------- services
  getService(id) { return this.services.find((s) => s.id === id); },
  serviceName(id) { return this.getService(id)?.name || id; },
  dependentsOf(id) { return this.services.filter((s) => s.dependsOn.includes(id)); },

  /** Everything that (directly or indirectly) depends on this service. */
  impactedBy(id) {
    const seen = new Set(), queue = [id];
    while (queue.length) {
      for (const dep of this.dependentsOf(queue.shift())) {
        if (!seen.has(dep.id)) { seen.add(dep.id); queue.push(dep.id); }
      }
    }
    return [...seen].map((x) => this.getService(x));
  },

  saveServices() { return db.putMany("services", this.services); },

  setServiceStatus(id, status, reason = "") {
    const s = this.getService(id);
    if (!s || s.status === status) return;
    s.status = status;
    if (reason) s.lastIssue = reason;
    const level = { healthy: "INFO", degraded: "WARN", down: "CRITICAL", maintenance: "INFO" }[status];
    const text = status === "healthy" ? `${s.name} recovered and is healthy again` : status === "maintenance" ? `${s.name} entered maintenance mode` : `${s.name} is now ${STATUS_LABEL[status]}${reason ? `: ${reason}` : ""}`;
    this.addLogs([makeLog(s, level, Date.now())].map((l) => ({ ...l, message: text })));
    this.addEvent(text, status === "down" ? "error" : status === "degraded" ? "warn" : "ok");
    db.put("services", s);
    bus.emit("services:changed", { id, status });
  },

  /** Dashboard numbers. */
  summary() {
    const s = this.services, count = (st) => s.filter((x) => x.status === st).length;
    const live = s.filter((x) => x.status !== "maintenance");
    const rpmSum = live.reduce((a, x) => a + x.rpm, 0) || 1;
    const ok = live.filter((x) => x.status !== "down");
    const okRpm = ok.reduce((a, x) => a + x.rpm, 0) || 1;
    const active = this.incidents.filter((i) => i.isActive);
    return {
      total: s.length, healthy: count("healthy"), degraded: count("degraded"), down: count("down"), maintenance: count("maintenance"),
      activeIncidents: active.length, criticalIncidents: active.filter((i) => i.severity === "critical").length,
      uptime: live.reduce((a, x) => a + x.uptime, 0) / (live.length || 1),
      avgResponse: ok.reduce((a, x) => a + x.responseTime * x.rpm, 0) / okRpm,
      errorRate: live.reduce((a, x) => a + x.errorRate * x.rpm, 0) / rpmSum,
    };
  },

  // ---------------------------------------------------------------- logs & events
  addLogs(list) {
    if (!list.length) return;
    const entries = list.map((l) => (l instanceof LogEntry ? l : new LogEntry(l)));
    this.logs.push(...entries);
    if (this.logs.length > LIMITS.logs) db.removeMany("logs", this.logs.splice(0, this.logs.length - LIMITS.logs).map((l) => l.id));
    db.putMany("logs", entries);
    bus.emit("logs:added", entries);
  },

  addEvent(text, level = "info") {
    const ev = { id: uid("ev"), ts: Date.now(), text, level };
    this.events.unshift(ev);
    if (this.events.length > LIMITS.events) db.removeMany("events", this.events.splice(LIMITS.events).map((e) => e.id));
    db.put("events", ev);
    bus.emit("events:changed", ev);
  },

  // ---------------------------------------------------------------- incidents
  nextIncidentId() {
    const max = this.incidents.reduce((m, i) => Math.max(m, parseInt(i.id.replace("INC-", ""), 10) || 0), 1000);
    return `INC-${max + 1}`;
  },
  getIncident(id) { return this.incidents.find((i) => i.id === id); },
  activeIncidentsFor(serviceId) { return this.incidents.filter((i) => i.isActive && i.service === serviceId); },

  createIncident({ title, description = "", severity = "medium", service, engineer = "", auto = false }) {
    const inc = new Incident({ id: this.nextIncidentId(), title, description, severity, service, engineer, auto, status: "detected" });
    inc.addHistory(auto ? "Incident automatically detected by monitoring" : "Incident created manually", "status", auto ? "System" : "You");
    if (engineer) inc.addHistory(`Assigned to ${engineer}`, "assign", "You");

    // A serious incident changes the service's health
    const svc = this.getService(service);
    if (svc && svc.status === "healthy") {
      if (severity === "critical") this.setServiceStatus(service, "down", title);
      else if (severity !== "low") this.setServiceStatus(service, "degraded", title);
    }

    this.incidents.unshift(inc);
    db.put("incidents", inc);
    this.addEvent(`${inc.id} created: ${title}`, severity === "critical" ? "error" : "warn");

    let notification = null;
    if (severity === "critical" || severity === "high") {
      notification = this.addNotification(new AlertNotification({
        id: uid("ntf"), title: `${severity === "critical" ? "Critical" : "High"} incident ${inc.id}`,
        message: `${title} (${this.serviceName(service)})`, severity, serviceId: service, source: "incident", link: `incidents.html?incident=${inc.id}`,
      }));
    }
    bus.emit("incidents:changed", { id: inc.id });
    bus.emit("incident:created", { incident: inc, notification });
    return inc;
  },

  /** changes = { status?, engineer?, notes? } */
  updateIncident(id, changes) {
    const inc = this.getIncident(id);
    if (!inc) return null;

    if (changes.engineer !== undefined && changes.engineer !== inc.engineer) {
      inc.addHistory(changes.engineer ? `Assigned to ${changes.engineer}` : "Unassigned", "assign", "You");
      inc.engineer = changes.engineer;
    }
    if (changes.notes !== undefined && changes.notes !== inc.notes) {
      if (changes.notes.trim()) inc.addHistory("Resolution notes updated", "note", "You");
      inc.notes = changes.notes;
    }
    if (changes.status && changes.status !== inc.status) {
      const wasActive = inc.isActive;
      inc.status = changes.status;
      const label = changes.status[0].toUpperCase() + changes.status.slice(1);
      inc.addHistory(changes.status === "resolved" ? `Resolved: ${inc.notes || "no notes added"}` : `Status changed to ${label}`, "status", "You");
      if (changes.status === "resolved") {
        inc.resolvedAt = Date.now();
        this.makePostmortem(inc);
        this.restoreServiceIfClear(inc.service);
        this.addEvent(`${inc.id} resolved`, "ok");
      } else if (changes.status === "closed") {
        inc.closedAt = Date.now();
        if (!inc.resolvedAt) { inc.resolvedAt = Date.now(); this.makePostmortem(inc); this.restoreServiceIfClear(inc.service); }
        this.addEvent(`${inc.id} closed`, "info");
      } else if (!wasActive) { inc.resolvedAt = null; inc.closedAt = null; } // re-opened
      else this.addEvent(`${inc.id} is now ${label}`, "info");
    }
    db.put("incidents", inc);
    bus.emit("incidents:changed", { id });
    return inc;
  },

  /** When no active incident is left for a service, mark it healthy again. */
  restoreServiceIfClear(serviceId) {
    const svc = this.getService(serviceId);
    if (svc && svc.isProblem && !this.activeIncidentsFor(serviceId).length) this.setServiceStatus(serviceId, "healthy");
  },

  makePostmortem(inc) {
    const pm = buildPostmortem(inc, this.getService(inc.service));
    const i = this.postmortems.findIndex((p) => p.incidentId === inc.id);
    if (i >= 0) { pm.rootCause = this.postmortems[i].rootCause; pm.preventiveActions = this.postmortems[i].preventiveActions; this.postmortems[i] = pm; }
    else this.postmortems.unshift(pm);
    db.put("postmortems", pm);
    bus.emit("postmortems:changed");
  },

  updatePostmortem(id, patch) {
    const pm = this.postmortems.find((p) => p.id === id);
    if (!pm) return;
    Object.assign(pm, patch);
    db.put("postmortems", pm);
    bus.emit("postmortems:changed");
  },

  // ---------------------------------------------------------------- alerts
  addNotification(n) {
    this.notifications.unshift(n);
    if (this.notifications.length > LIMITS.notifications) db.removeMany("notifications", this.notifications.splice(LIMITS.notifications).map((x) => x.id));
    db.put("notifications", n);
    bus.emit("notifications:changed");
    return n;
  },

  fireAlert(rule, service, value, { silent = false } = {}) {
    const m = METRICS[rule.metric];
    const n = this.addNotification(new AlertNotification({
      id: uid("ntf"), title: rule.name, severity: rule.severity, serviceId: service.id, ruleId: rule.id, source: "rule",
      message: `${m.label} is ${fmtMetric(rule.metric, value)} on ${service.name} (rule: ${rule.operator} ${rule.threshold}${m.unit})`,
    }));
    const entry = { id: uid("alt"), ts: n.ts, ruleId: rule.id, ruleName: rule.name, serviceId: service.id, severity: rule.severity, details: n.message };
    this.alertHistory.unshift(entry);
    if (this.alertHistory.length > LIMITS.alertHistory) this.alertHistory.length = LIMITS.alertHistory;
    db.put("alertHistory", entry);
    this.addEvent(`Alert: ${rule.name} on ${service.name}`, rule.severity === "critical" ? "error" : "warn");
    bus.emit("alert:fired", { notification: n, rule, service, silent });
  },

  markRead(id, read = true) {
    const n = this.notifications.find((x) => x.id === id);
    if (n && n.read !== read) { n.read = read; db.put("notifications", n); bus.emit("notifications:changed"); }
  },
  markAllRead() {
    const unread = this.notifications.filter((n) => !n.read);
    unread.forEach((n) => { n.read = true; });
    if (unread.length) { db.putMany("notifications", unread); bus.emit("notifications:changed"); }
  },
  clearNotifications() {
    db.clear("notifications"); this.notifications = []; bus.emit("notifications:changed");
  },
  get unreadCount() { return this.notifications.filter((n) => !n.read).length; },

  saveRule(rule) {
    const i = this.rules.findIndex((r) => r.id === rule.id);
    if (i >= 0) this.rules[i] = rule; else this.rules.push(rule);
    db.put("rules", rule);
    bus.emit("rules:changed");
  },
  deleteRule(id) {
    this.rules = this.rules.filter((r) => r.id !== id);
    db.remove("rules", id);
    bus.emit("rules:changed");
  },

  // ---------------------------------------------------------------- reset / export
  async resetAll() {
    await db.clearAll();
    [STORAGE_KEYS.cooldowns, STORAGE_KEYS.range, STORAGE_KEYS.serviceView].forEach((k) => localStorage.removeItem(k));
    this.ready = false;
  },

  exportAll() {
    return {
      exportedAt: new Date().toISOString(), note: "Simulated data from SignalOps",
      services: this.services, incidents: this.incidents, postmortems: this.postmortems,
      rules: this.rules, notifications: this.notifications, alertHistory: this.alertHistory, logs: this.logs,
    };
  },
};

/** Builds the timeline of a seeded incident (Detected -> Acknowledged -> ...). */
function seedHistory(inc, now) {
  const steps = LIFECYCLE.slice(0, LIFECYCLE.indexOf(inc.status) + 1);
  const pre = steps.filter((s) => s !== "resolved" && s !== "closed");
  const end = inc.resolvedAt ?? now;
  const text = {
    detected: "Incident detected by monitoring", acknowledged: `Acknowledged by ${inc.engineer || "on-call engineer"}`,
    investigating: "Investigation started", identified: `Root cause identified: ${inc.rootCause || "see notes"}`,
    resolved: `Resolved: ${inc.notes || "fix applied"}`, closed: "Incident closed",
  };
  return steps.map((st) => {
    let ts;
    if (st === "resolved") ts = inc.resolvedAt;
    else if (st === "closed") ts = inc.closedAt || inc.resolvedAt + 20 * MIN;
    else ts = inc.createdAt + ((end - inc.createdAt) * pre.indexOf(st)) / Math.max(pre.length, 1) * (inc.resolvedAt ? 0.9 : 1);
    return { ts: Math.round(ts), type: "status", text: text[st], by: st === "detected" ? "System" : inc.engineer || "System" };
  });
}
