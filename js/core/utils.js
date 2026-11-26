/* =====================================================
   utils.js  -  Small helper functions (no app state here)
   ===================================================== */

/** Short for document.querySelector */
export const $ = (selector, root = document) => root.querySelector(selector);
/** Short for querySelectorAll, returns a real Array (so .map/.filter work) */
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/** Escape text before putting it inside HTML (prevents XSS bugs) */
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** Wait for some milliseconds (use with await) */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Run fn only after the user stops calling it for `wait` ms (good for search boxes) */
export function debounce(fn, wait = 200) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); };
}

// ---------- Random helpers (used by the simulation) ----------
export const rand = (min, max) => Math.random() * (max - min) + min;
export const randInt = (min, max) => Math.floor(rand(min, max + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const uid = (prefix = "id") => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const hex = (len) => Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join("");

/** weighted({A: 80, B: 20}) -> "A" most of the time */
export function weighted(weights) {
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (const [key, w] of Object.entries(weights)) { if ((r -= w) <= 0) return key; }
  return Object.keys(weights)[0];
}

// ---------- Number / text formatting ----------
export const formatMs = (ms) => `${Math.round(ms).toLocaleString("en-US")} ms`;
export const formatPct = (n, digits = 1) => `${Number(n).toFixed(digits)}%`;
export const formatNum = (n) => Math.round(n).toLocaleString("en-US");

/** 125000 -> "2 min 5 s" */
export function formatDuration(ms) {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(totalSec / 86400), h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60), s = totalSec % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min`;
  return `${s} s`;
}

/** timestamp -> "5 min ago" */
export function timeAgo(ts) {
  const diff = Date.now() - ts;
  if (diff < 10_000) return "just now";
  if (diff < 60_000) return `${Math.round(diff / 1000)} s ago`;
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)} h ago`;
  return `${Math.round(diff / 86_400_000)} d ago`;
}

// ---------- Files: CSV / download / clipboard ----------
/** Turn an array of objects into CSV text. */
export function toCSV(rows, columns) {
  const cols = columns || Object.keys(rows[0] || {});
  const quote = (v) => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => quote(r[c])).join(","))].join("\n");
}

/** Make the browser download a text file. */
export function downloadFile(filename, content, mime = "text/plain") {
  const bom = mime.includes("csv") ? "﻿" : ""; // helps Excel read UTF-8
  const blob = new Blob([bom + content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Copy text to clipboard (with a fallback for older browsers). */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = Object.assign(document.createElement("textarea"), { value: text });
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy"); ta.remove(); return ok;
  }
}

export const params = () => new URLSearchParams(location.search);
export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
