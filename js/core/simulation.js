/* =====================================================
   simulation.js  -  The fake "live monitoring" engine.
   setInterval() calls tick() every few seconds. Each tick:
     1. moves every service's numbers a little
     2. sometimes a healthy service starts to struggle
     3. writes a few new log lines
     4. checks alert rules
     5. saves, then tells the pages (bus "tick")
   Nothing here talks to a real server.
   ===================================================== */
import { store } from "./store.js";
import { bus } from "./events.js";
import { settings } from "./settings.js";
import { evaluateRules } from "./alerts.js";
import { dailyFactor } from "./history.js";
import { makeLog, randomLevel } from "./loggen.js";
import { rand, randInt, clamp, pick } from "./utils.js";

let timer = null, busy = false;

export function start() {
  stop();
  const seconds = Number(settings.get().refreshSeconds);
  bus.emit("sim:state", { running: seconds > 0 });
  if (seconds > 0) timer = setInterval(tick, seconds * 1000);
}
export function stop() { if (timer) clearInterval(timer); timer = null; }
export const isRunning = () => timer !== null;

// Move `current` a part of the way towards `target`, plus a little noise
const ease = (current, target, amount = 0.35) => current + (target - current) * amount;

export async function tick() {
  if (busy || document.hidden || !store.ready) return;
  busy = true;
  try {
    const seconds = Number(settings.get().refreshSeconds) || 5;
    updateMetrics(seconds);
    maybeStartProblem();
    writeLogs();
    evaluateRules();
    await store.saveServices();
    bus.emit("tick", { ts: Date.now() });
  } finally { busy = false; }
}

function updateMetrics(seconds) {
  const now = new Date(), traffic = dailyFactor(now.getHours() + now.getMinutes() / 60);

  for (const s of store.services) {
    s.lastChecked = Date.now();
    if (s.status === "maintenance") { s.rpm = 0; continue; }

    // 1) where should the numbers be heading, given the status?
    let resp, err, cpuAdd = 0, memAdd = 0, rpmFactor = 1;
    if (s.status === "degraded") { resp = s.baseResponse * 3.6 * rand(0.85, 1.2); err = rand(4.5, 9); cpuAdd = 28; memAdd = 14; }
    else if (s.status === "down") { resp = rand(4500, 6500); err = rand(55, 90); cpuAdd = -18; rpmFactor = 0.15; }
    else { resp = s.baseResponse * rand(0.9, 1.15); err = Math.max(0.05, s.baseError * rand(0.6, 1.6)); }

    // 2) ease towards it
    s.responseTime = clamp(ease(s.responseTime, resp), 1, 30000);
    s.errorRate = clamp(ease(s.errorRate, err), 0, 100);
    s.rpm = Math.round(ease(s.rpm, s.baseRpm * traffic * rpmFactor * rand(0.93, 1.07), 0.5));
    s.cpu = clamp(ease(s.cpu, s.baseCpu + cpuAdd + rand(-6, 6), 0.25), 2, 99);
    s.memory = clamp(ease(s.memory, s.baseMemory + memAdd + rand(-2, 2), 0.15), 5, 99);

    // 3) uptime slowly drops while unhealthy and recovers while healthy
    if (s.status === "down") s.uptime -= 0.004;
    else if (s.status === "degraded") s.uptime -= 0.001;
    else s.uptime = Math.min(99.99, s.uptime + 0.0004);
    s.uptime = clamp(s.uptime, 80, 100);

    // 4) keep the last 30 response times (used for sparklines)
    s.responseHistory.push(Math.round(s.responseTime));
    if (s.responseHistory.length > 30) s.responseHistory.shift();
  }

  // Active incidents slowly accumulate "affected requests"
  for (const inc of store.incidents.filter((i) => i.isActive)) {
    const svc = store.getService(inc.service);
    if (svc) inc.impactedRequests += Math.round((svc.rpm * (svc.errorRate / 100) * seconds) / 60);
  }
}

// Now and then a healthy service starts struggling, and monitoring opens an incident.
function maybeStartProblem() {
  if (Math.random() > 0.004) return;
  if (store.services.filter((s) => s.isProblem).length >= 4) return;
  const candidates = store.services.filter((s) => s.status === "healthy" && !store.activeIncidentsFor(s.id).length && s.id !== "api-gateway");
  if (!candidates.length) return;
  const svc = pick(candidates);
  const reasons = ["Elevated latency detected", "Error rate spike detected", "Connection timeouts detected"];
  const reason = pick(reasons);
  store.createIncident({
    title: `${svc.name}: ${reason.toLowerCase()}`, description: `${reason} by automatic monitoring.`,
    severity: pick(["medium", "medium", "high"]), service: svc.id, auto: true,
  });
}

function writeLogs() {
  const entries = [];
  const count = randInt(1, 3) + store.services.filter((s) => s.isProblem).length;
  for (let i = 0; i < count; i++) {
    // services with more traffic or in trouble write more logs
    const pool = store.services.filter((s) => s.status !== "maintenance");
    const svc = Math.random() < 0.5 && pool.some((s) => s.isProblem) ? pick(pool.filter((s) => s.isProblem)) : pick(pool);
    entries.push(makeLog(svc, randomLevel(svc.status), Date.now() - randInt(0, 2000)));
  }
  store.addLogs(entries);
}
