/* =====================================================
   history.js  -  Creates believable chart data for any
   time range. The numbers are "pseudo-random but
   repeatable": the same time bucket always gives the
   same value, so charts don't change every refresh.
   ===================================================== */
import { store } from "./store.js";
import { clamp } from "./utils.js";

const BASE = { responseTime: "baseResponse", errorRate: "baseError", rpm: "baseRpm", cpu: "baseCpu", memory: "baseMemory" };

// Turn a string into a number, then a number into a repeatable random generator (mulberry32)
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function seeded(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Traffic is higher in the afternoon (peak ~14:00) and lower at night. */
export const dailyFactor = (hourFloat) => 1 + 0.35 * Math.sin(((hourFloat - 8) / 24) * 2 * Math.PI);

function pickServices(serviceId) {
  return serviceId === "all" ? store.services.filter((s) => s.status !== "maintenance") : [store.getService(serviceId)].filter(Boolean);
}

function pointValue(metric, s, ts, step) {
  const d = new Date(ts), f = dailyFactor(d.getHours() + d.getMinutes() / 60);
  const r = seeded(hash(s.id + metric + Math.floor(ts / step)))();
  const base = s[BASE[metric]];
  switch (metric) {
    case "rpm": return base * f * (0.9 + r * 0.2);
    case "responseTime": return base * (0.9 + 0.1 * f) * (0.85 + r * 0.3);
    case "errorRate": return base * (1.2 - 0.2 * f) * (0.6 + r * 0.8);
    case "cpu": return clamp(base * (0.75 + 0.25 * f) * (0.9 + r * 0.2), 2, 98);
    default: return clamp(base * (0.95 + 0.05 * f) * (0.98 + r * 0.04), 2, 98);
  }
}

/**
 * seriesFor({ metric, serviceId, span, points, end })
 * -> { timestamps: [...], values: [...] }
 * The last few points show today's problems (a degraded service looks worse at the end).
 */
export function seriesFor({ metric, serviceId = "all", span, points, end = Date.now() }) {
  const list = pickServices(serviceId);
  const step = span / points;
  const live = Math.abs(end - Date.now()) < 120000;
  const timestamps = [], values = [];
  for (let i = 0; i < points; i++) {
    const ts = end - span + step * (i + 1);
    const recent = live && i >= points * 0.92;
    const vals = list.map((s) => {
      let v = pointValue(metric, s, ts, step);
      if (recent && s.status === "degraded") { if (metric === "responseTime") v *= 3.2; if (metric === "errorRate") v += 5; if (metric === "cpu" || metric === "memory") v += 15; }
      if (recent && s.status === "down") { if (metric === "responseTime") v *= 12; if (metric === "errorRate") v += 50; if (metric === "rpm") v *= 0.1; }
      return v;
    });
    timestamps.push(ts);
    values.push(aggregate(metric, vals));
  }
  if (live && values.length) values[values.length - 1] = liveValue(metric, serviceId);
  return { timestamps, values };
}

function aggregate(metric, vals) {
  if (!vals.length) return 0;
  const sum = vals.reduce((a, b) => a + b, 0);
  return metric === "rpm" ? sum : sum / vals.length;
}

/** The value right now (from the live simulation). */
export function liveValue(metric, serviceId = "all") {
  const list = pickServices(serviceId);
  if (metric === "uptime") return aggregate("uptime", list.map((s) => s.uptime));
  return aggregate(metric, list.map((s) => s[metric]));
}

/** Daily uptime % for the last `days` days. */
export function uptimeSeries({ serviceId = "all", days = 7, end = Date.now() }) {
  const list = pickServices(serviceId), day = 86400e3, timestamps = [], values = [];
  for (let i = days - 1; i >= 0; i--) {
    const ts = end - i * day;
    const vals = list.map((s) => clamp(s.uptime + (seeded(hash(s.id + "up" + Math.floor(ts / day)))() - 0.5) * 0.4, 90, 100));
    timestamps.push(ts); values.push(i === 0 ? liveValue("uptime", serviceId) : aggregate("uptime", vals));
  }
  return { timestamps, values };
}

/** Requests per hour of the day (0-23), to see peak traffic hours. */
export function peakHours(serviceId = "all") {
  const list = pickServices(serviceId);
  return Array.from({ length: 24 }, (_, h) => Math.round(list.reduce((sum, s) => sum + s.baseRpm * 60 * dailyFactor(h) * (0.92 + seeded(hash(s.id + "peak" + h))() * 0.16), 0)));
}
