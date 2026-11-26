/* =====================================================
   toast.js  -  Small pop-up messages (bottom-right).
   toast({ title, message, type })
   type = success | error | warning | info | critical
   ===================================================== */
import { $, esc } from "../core/utils.js";

const MAX_VISIBLE = 4;

export function toast({ title = "", message = "", type = "info", duration = 5000 } = {}) {
  const container = $("#toast-container");
  if (!container) return;

  while (container.children.length >= MAX_VISIBLE) container.firstElementChild.remove();

  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.setAttribute("role", type === "error" || type === "critical" ? "alert" : "status");
  el.innerHTML = `<div class="toast-body">${title ? `<div class="toast-title">${esc(title)}</div>` : ""}${message ? `<div class="toast-message">${esc(message)}</div>` : ""}</div><button class="toast-close" type="button" aria-label="Dismiss">&times;</button>`;

  const remove = () => { el.classList.add("leaving"); setTimeout(() => el.remove(), 250); };
  el.querySelector(".toast-close").addEventListener("click", remove);
  container.appendChild(el);
  if (duration) setTimeout(remove, duration);
}

// Shortcuts: toast.success("Saved") etc.
toast.success = (title, message) => toast({ title, message, type: "success" });
toast.error = (title, message) => toast({ title, message, type: "error", duration: 7000 });
toast.info = (title, message) => toast({ title, message, type: "info" });
toast.warning = (title, message) => toast({ title, message, type: "warning" });
