/* =====================================================
   loggen.js  -  Makes fake (but realistic) log lines.
   Messages are picked from templates. {ms}, {n}, {pct}
   and {service} are replaced with random numbers/names.
   ===================================================== */
import { LogEntry } from "./models.js";
import { pick, randInt, hex, uid, weighted } from "./utils.js";

const GENERIC = {
  INFO: ["Request completed successfully", "Health check passed", "Configuration reloaded", "Scheduled job finished in {ms} ms", "Connection established"],
  WARN: ["High response time detected ({ms} ms)", "Retry attempt {n} of 3", "Connection pool at {pct}% capacity", "Memory usage above {pct}%"],
  ERROR: ["Upstream timeout after {ms} ms", "Request failed with HTTP 503", "Unhandled exception in worker thread", "Failed to connect to dependency"],
  CRITICAL: ["{service} unavailable", "Health check failed 3 consecutive times", "Service crashed and is restarting"],
};

const SPECIFIC = {
  auth: { INFO: ["Authentication successful", "Token refreshed for user session"], WARN: ["Multiple failed login attempts detected", "Token validation latency above 300 ms"], ERROR: ["Token validation failed: signature mismatch", "Identity provider did not respond"], CRITICAL: ["Authentication service unavailable"] },
  payment: { INFO: ["Payment authorised", "Refund processed successfully"], WARN: ["High payment gateway latency ({ms} ms)", "Retry attempt {n} of 3 for card charge"], ERROR: ["Payment service timeout", "Database connection timeout while saving transaction"], CRITICAL: ["Payment gateway unavailable"] },
  database: { INFO: ["Database connection restored", "Checkpoint completed", "Replica in sync"], WARN: ["Slow query detected ({ms} ms)", "Connection pool at {pct}% capacity"], ERROR: ["Deadlock detected, transaction rolled back", "Too many connections"], CRITICAL: ["Primary database unreachable"] },
  "api-gateway": { INFO: ["Route table refreshed", "Request routed to upstream"], WARN: ["High API response time ({ms} ms)", "Rate limit nearly reached for a client"], ERROR: ["502 Bad Gateway from upstream", "Upstream connection reset"], CRITICAL: ["API Gateway cannot reach any upstream"] },
  email: { INFO: ["Email queued for delivery", "SMTP connection established"], WARN: ["SMTP provider slow to respond ({ms} ms)"], ERROR: ["SMTP connection refused", "Email delivery failed after {n} retries"], CRITICAL: ["Email provider unreachable"] },
  search: { INFO: ["Index refreshed", "Search query served from cache"], WARN: ["Index replica lagging by {n} s", "Slow search query ({ms} ms)"], ERROR: ["Search shard unavailable", "Query timed out"], CRITICAL: ["Search cluster red status"] },
  storage: { INFO: ["File uploaded successfully", "Thumbnail generated"], WARN: ["Upload slower than expected ({ms} ms)", "Disk usage at {pct}%"], ERROR: ["File upload failed: checksum mismatch"], CRITICAL: ["Storage volume not mounted"] },
};

const SUCCESS_CODE = { INFO: [200, 201, 204], WARN: [200, 429], ERROR: [500, 502, 504], CRITICAL: [503] };

/** How likely each level is, depending on the service's status. */
export function levelWeights(status) {
  switch (status) {
    case "degraded": return { INFO: 45, WARN: 30, ERROR: 22, CRITICAL: 3 };
    case "down": return { INFO: 5, WARN: 15, ERROR: 40, CRITICAL: 40 };
    case "maintenance": return { INFO: 100 };
    default: return { INFO: 86, WARN: 11, ERROR: 3 };
  }
}
export const randomLevel = (status) => weighted(levelWeights(status));

export function makeLog(service, level, ts = Date.now()) {
  const pool = SPECIFIC[service.id]?.[level] || GENERIC[level];
  const message = pick(pool)
    .replace("{ms}", randInt(300, 4500)).replace("{n}", randInt(1, 3))
    .replace("{pct}", randInt(78, 97)).replace("{service}", service.name);
  return new LogEntry({
    id: uid("log"), ts, level, service: service.id, message,
    meta: {
      requestId: `req_${hex(10)}`, traceId: `trace-${hex(16)}`,
      host: `${service.id}-${randInt(1, 4)}.prod.internal`,
      durationMs: level === "INFO" ? randInt(8, 240) : randInt(400, 5000),
      statusCode: pick(SUCCESS_CODE[level]),
    },
  });
}
