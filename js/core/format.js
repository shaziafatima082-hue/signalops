/* =====================================================
   format.js  -  Date/time formatting that follows the
   user's Settings (12/24 hour, date style, time zone).
   Uses the built-in Intl.DateTimeFormat.
   Every function can also take a settings object, so the
   Settings page can show a live preview before saving.
   ===================================================== */
import { settings } from "./settings.js";
import { METRICS } from "./config.js";

const zone = (s) => (s.timezone === "UTC" ? "UTC" : undefined);

export function fmtTime(ts, withSeconds = true, s = settings.get()) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric", minute: "2-digit", second: withSeconds ? "2-digit" : undefined,
    hourCycle: s.timeFormat === "12" ? "h12" : "h23", timeZone: zone(s),
  }).format(ts);
}

export function fmtDate(ts, s = settings.get()) {
  const locale = s.dateFormat === "mdy" ? "en-US" : s.dateFormat === "iso" ? "en-CA" : "en-GB";
  const options = s.dateFormat === "iso"
    ? { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone(s) }
    : { year: "numeric", month: "short", day: "numeric", timeZone: zone(s) };
  return new Intl.DateTimeFormat(locale, options).format(ts);
}

export const fmtDateTime = (ts, s = settings.get()) => `${fmtDate(ts, s)}, ${fmtTime(ts, true, s)}`;

/** Short label for chart axes: time for short ranges, date + time for long ones. */
export function fmtChartLabel(ts, spanMs) {
  if (spanMs <= 36 * 3600e3) return fmtTime(ts, false);
  return `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: zone(settings.get()) }).format(ts)} ${fmtTime(ts, false)}`;
}

/** 8.4 + errorRate -> "8.4%" ; 1250 + responseTime -> "1,250 ms" */
export function fmtMetric(metric, value) {
  const unit = METRICS[metric]?.unit ?? "";
  if (metric === "responseTime") return `${Math.round(value).toLocaleString("en-US")}${unit}`;
  return `${Number(value).toFixed(1)}${unit}`;
}
