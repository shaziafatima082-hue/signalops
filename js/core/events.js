/* =====================================================
   events.js  -  A tiny "event bus".
   One part of the app says  bus.emit("tick")
   and any other part listening with bus.on("tick", fn)
   is told. This keeps modules independent of each other.
   ===================================================== */

const target = new EventTarget();

export const bus = {
  /** Listen to an event. Returns a function that stops listening. */
  on(name, handler) {
    const wrapped = (e) => handler(e.detail);
    target.addEventListener(name, wrapped);
    return () => target.removeEventListener(name, wrapped);
  },
  /** Announce an event, optionally with data. */
  emit(name, detail) {
    target.dispatchEvent(new CustomEvent(name, { detail }));
  },
};
