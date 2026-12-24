// src/ui/state/focus.ts
var EVENT = "agent-flow:focus-node";
function requestFocus(nodeId) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: nodeId }));
}
function onFocusRequest(listener) {
  const handler = (event) => listener(event.detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
var givingBack = false;
var isGivingFocusBack = () => givingBack;
function closeInspector(viewStore) {
  const id = viewStore.get().selectedId;
  viewStore.set({ selectedId: null });
  if (!id) return;
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return;
    givingBack = true;
    (sidebarRow(id) ?? shown(`.react-flow__node[data-id="${CSS.escape(id)}"]`))?.focus({ preventScroll: true });
    givingBack = false;
  });
}
var shown = (selector) => [...document.querySelectorAll(selector)].find((el) => el.getClientRects().length);
function sidebarRow(id) {
  const name = CSS.escape(id);
  return shown(`.af-side-section :is([data-row="${name}"], [data-row^="${name}#"])`);
}
function followRow(key, section) {
  const row = sidebarRow(key.replace(/#\d+$/, ""));
  const header = () => (section.isConnected ? section : document).querySelector("h3 button[aria-expanded]");
  const target = row ?? (section.isConnected || document.activeElement === document.body ? header() : null);
  target?.focus({ preventScroll: true });
  if (target?.matches(":focus-visible")) target.scrollIntoView({ block: "nearest" });
}

export {
  requestFocus,
  onFocusRequest,
  isGivingFocusBack,
  closeInspector,
  followRow
};
