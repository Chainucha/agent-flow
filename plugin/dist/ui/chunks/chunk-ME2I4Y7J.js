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
var QUESTION = "agent-flow:show-question";
function showQuestion(toAnswer) {
  window.dispatchEvent(new Event(QUESTION));
  requestAnimationFrame(() => {
    const decision = shown(".af-decision");
    (toAnswer && decision?.querySelector("textarea") || decision)?.focus();
  });
}
function onShowQuestion(listener) {
  window.addEventListener(QUESTION, listener);
  return () => window.removeEventListener(QUESTION, listener);
}
function goOnInInspector() {
  requestAnimationFrame(
    () => requestAnimationFrame(() => {
      if (document.activeElement === document.body) shown(".af-side.right [role=tab][data-state=active]")?.focus();
    })
  );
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
    (sidebarRow(id) ?? shown(`.react-flow__node[data-id="${CSS.escape(id)}"]`) ?? shown(".af-side-section > h3 button"))?.focus({ preventScroll: true });
    givingBack = false;
  });
}
var shown = (selector) => [...document.querySelectorAll(selector)].find((el) => el.getClientRects().length);
var sidebarRow = (id) => shown(`.af-side-section [data-row="${CSS.escape(id)}"]`);
function followRow(key, section) {
  const row = sidebarRow(key);
  const header = () => (section.isConnected ? section : document).querySelector("h3 button[aria-expanded]");
  const target = row ?? (section.isConnected || document.activeElement === document.body ? header() : null);
  target?.focus({ preventScroll: true });
  if (target?.matches(":focus-visible")) target.scrollIntoView({ block: "nearest" });
}

export {
  requestFocus,
  onFocusRequest,
  showQuestion,
  onShowQuestion,
  goOnInInspector,
  isGivingFocusBack,
  closeInspector,
  followRow
};
