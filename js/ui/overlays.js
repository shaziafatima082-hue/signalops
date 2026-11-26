/* =====================================================
   overlays.js  -  Modals, drawers (side panels) and the
   confirmation dialog.
   Opening/closing = adding/removing the `hidden`
   attribute or the `.open` class. CSS does the animation.
   ===================================================== */
import { $, $$ } from "../core/utils.js";

let lastFocused = null;

export function openModal(id) {
  const modal = $(`#${id}`);
  if (!modal) return;
  lastFocused = document.activeElement;
  modal.hidden = false;
  document.body.classList.add("no-scroll");
  // move keyboard focus to the first field (accessibility)
  setTimeout(() => $("input, select, textarea, button.btn-primary", modal)?.focus(), 30);
}

export function closeModal(id) {
  const modal = typeof id === "string" ? $(`#${id}`) : id;
  if (!modal) return;
  modal.hidden = true;
  if (!$$(".modal-overlay").some((m) => !m.hidden)) document.body.classList.remove("no-scroll");
  lastFocused?.focus?.();
}

export function openDrawer(id) {
  const drawer = $(`#${id}`), backdrop = $(`#${id}-backdrop`);
  if (!drawer) return;
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  if (backdrop) backdrop.hidden = false;
}

export function closeDrawer(id) {
  const drawer = typeof id === "string" ? $(`#${id}`) : id;
  if (!drawer) return;
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  const backdrop = $(`#${drawer.id}-backdrop`);
  if (backdrop) backdrop.hidden = true;
  drawer.dispatchEvent(new CustomEvent("drawer:closed"));
}

/**
 * Ask "Are you sure?". Returns a Promise<boolean>:
 *   if (await confirmDialog({ message: "Delete?" })) { ... }
 */
export function confirmDialog({ title = "Are you sure?", message = "", confirmText = "Confirm", danger = true } = {}) {
  return new Promise((resolve) => {
    const modal = $("#confirm-modal"), ok = $("#confirm-ok"), cancel = $("#confirm-cancel");
    $("#confirm-title").textContent = title;
    $("#confirm-message").textContent = message;
    ok.textContent = confirmText;
    ok.className = `btn ${danger ? "btn-danger" : "btn-primary"}`;
    const finish = (value) => { ok.onclick = cancel.onclick = null; closeModal(modal); resolve(value); };
    ok.onclick = () => finish(true);
    cancel.onclick = () => finish(false);
    modal._cancel = () => finish(false);
    openModal("confirm-modal");
    cancel.focus();
  });
}

/** Wire up close buttons, backdrops and the Escape key (called once by the shell). */
export function initOverlays() {
  document.addEventListener("click", (e) => {
    const closeBtn = e.target.closest("[data-close-modal]");
    if (closeBtn) { const m = closeBtn.closest(".modal-overlay"); m._cancel ? m._cancel() : closeModal(m); return; }

    if (e.target.classList.contains("modal-overlay")) { e.target._cancel ? e.target._cancel() : closeModal(e.target); return; }

    const drawerClose = e.target.closest("[data-close-drawer]");
    if (drawerClose) { closeDrawer(drawerClose.closest(".drawer")); return; }

    if (e.target.classList.contains("drawer-backdrop")) closeDrawer(e.target.id.replace("-backdrop", ""));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const openModalEl = $$(".modal-overlay").find((m) => !m.hidden);
    if (openModalEl) { openModalEl._cancel ? openModalEl._cancel() : closeModal(openModalEl); return; }
    const openDrawerEl = $$(".drawer.open")[0];
    if (openDrawerEl) closeDrawer(openDrawerEl);
  });
}
