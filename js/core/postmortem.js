/* =====================================================
   postmortem.js  -  Builds a structured report from a
   resolved incident (summary, root cause, impact,
   timeline, resolution, preventive actions, lessons).
   ===================================================== */
import { Postmortem } from "./models.js";
import { INCIDENT_LABEL } from "./config.js";
import { formatDuration, formatNum } from "./utils.js";

const ACTIONS = {
  payment: ["Add alerting on database connection pool usage", "Increase the connection pool limit and add a circuit breaker", "Run a load test before each release"],
  database: ["Add replica health checks to the failover runbook", "Review disk latency alerts", "Practice a failover drill every quarter"],
  email: ["Add a second SMTP provider as a fallback", "Queue emails and retry automatically", "Alert when delivery rate drops"],
  auth: ["Automate signing-key rotation", "Add a test that checks key age on every node"],
};
const DEFAULT_ACTIONS = ["Add monitoring for this failure mode", "Document the fix in the runbook", "Review the change process that led to the problem"];
const LESSONS = [
  "Early detection reduced the time to resolution.",
  "Clear ownership (an assigned engineer) made the response faster.",
  "Runbooks should be updated right after every incident.",
];

export function buildPostmortem(incident, service) {
  const resolvedAt = incident.resolvedAt || Date.now();
  const durationMs = resolvedAt - incident.createdAt;
  const requests = incident.impactedRequests || 0;
  const rootCause = incident.rootCause || "Root cause was not recorded.";
  const peak = { critical: 38, high: 18, medium: 9, low: 4 }[incident.severity] ?? 5;

  return new Postmortem({
    id: `PM-${incident.id.replace("INC-", "")}`,
    incidentId: incident.id,
    title: incident.title,
    service: incident.service,
    severity: incident.severity,
    createdAt: Date.now(),
    detectedAt: incident.createdAt,
    resolvedAt,
    durationMs,
    summary: `${service?.name || incident.service} had a ${incident.severity}-severity incident: ${incident.title.toLowerCase()}. ${incident.description} It lasted ${formatDuration(durationMs)} and affected about ${formatNum(requests)} simulated requests.`,
    rootCause,
    impact: { requests, users: Math.round(requests * 0.12), peakErrorRate: peak },
    timeline: incident.history.map((h) => ({
      ts: h.ts, text: h.text,
      type: /resolved/i.test(h.text) ? "ok" : /detected|created/i.test(h.text) ? "error" : "info",
    })),
    resolution: incident.notes || "Resolution notes were not recorded.",
    preventiveActions: ACTIONS[incident.service] || DEFAULT_ACTIONS,
    lessons: LESSONS,
  });
}

export const statusText = (s) => INCIDENT_LABEL[s] || s;
