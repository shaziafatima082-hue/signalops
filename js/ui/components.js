/* =====================================================
   components.js  -  Small HTML-building helpers shared
   by many pages (pills, selects, empty/error states).
   ===================================================== */
import { STATUS_LABEL, INCIDENT_LABEL } from "../core/config.js";
import { esc, $, $$ } from "../core/utils.js";

/** "Healthy" / "Investigating" pill (works for service and incident statuses) */
export const statusPill = (status) => `<span class="status-pill ${esc(status)}">${esc(STATUS_LABEL[status] || INCIDENT_LABEL[status] || status)}</span>`;
export const sevPill = (severity) => `<span class="sev-pill ${esc(severity)}">${esc(severity)}</span>`;

export const initials = (name) => (String(name).trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2) || "?").toUpperCase();

/** Fill a <select>. options = [{ value, label }] */
export function fillSelect(select, options, selected) {
  select.innerHTML = options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
  if (selected !== undefined) select.value = selected;
}

/** Segmented buttons: highlights the active one and calls onChange(value). */
export function bindSegmented(container, attr, current, onChange) {
  const buttons = $$(`[data-${attr}]`, container);
  const mark = (value) => buttons.forEach((b) => b.classList.toggle("active", b.dataset[attr] === value));
  mark(current);
  buttons.forEach((b) => b.addEventListener("click", () => { mark(b.dataset[attr]); onChange(b.dataset[attr]); }));
  return mark;
}

/** Tabs: shows the matching [data-panel]. Returns a function to switch tabs from code. */
export function bindTabs(tabsEl, onChange) {
  const tabs = $$(".tab", tabsEl);
  const select = (name, fromUser = false) => {
    if (!tabs.some((t) => t.dataset.tab === name)) name = tabs[0].dataset.tab;
    tabs.forEach((t) => { const on = t.dataset.tab === name; t.classList.toggle("active", on); t.setAttribute("aria-selected", on); });
    if (fromUser) history.replaceState(null, "", `#${name}`);
    onChange(name);
  };
  tabs.forEach((t) => t.addEventListener("click", () => select(t.dataset.tab, true)));
  window.addEventListener("hashchange", () => select(location.hash.slice(1)));
  select(location.hash.slice(1));
  return select;
}

/** Show an error state box (with a Try again button that reloads the page). */
export function showError(id, error) {
  const box = $(`#${id}`);
  if (!box) { console.error(error); return; }
  const text = $("p", box);
  if (text && error?.message) text.textContent = error.message;
  box.hidden = false;
  const retry = $('[data-action="retry"]', box);
  if (retry) retry.onclick = () => location.reload();
  console.error(error);
}
export const hideError = (id) => { const box = $(`#${id}`); if (box) box.hidden = true; };

/** Show/hide helper */
export const setHidden = (el, hidden) => { if (el) el.hidden = hidden; };
