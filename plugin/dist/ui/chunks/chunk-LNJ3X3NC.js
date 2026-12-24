import {
  __toESM,
  isTypingTarget,
  require_react
} from "./chunk-43EGSGKT.js";

// src/ui/state/shortcuts.ts
var import_react = __toESM(require_react(), 1);
var SAVED = "agent-flow:single-keys";
var chosen = true;
var listeners = /* @__PURE__ */ new Set();
function singleKeys() {
  try {
    const saved = localStorage.getItem(SAVED);
    return saved === null ? chosen : saved === "on";
  } catch {
    return chosen;
  }
}
function setSingleKeys(on) {
  chosen = on;
  try {
    localStorage.setItem(SAVED, on ? "on" : "off");
  } catch {
  }
  for (const listener of listeners) listener();
}
function subscribe(listener) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
var useSingleKeys = () => (0, import_react.useSyncExternalStore)(subscribe, singleKeys);
function useKeyHint() {
  const on = useSingleKeys();
  return (key) => on ? ` (${key})` : "";
}
function shortcutKey(event) {
  const alone = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
  return alone && !event.defaultPrevented && singleKeys() && !isTypingTarget(event.target) && !keyboardTaken() ? event.key : null;
}
var keyboardTaken = () => Boolean(document.querySelector("[role=dialog]:not(.af-star), [role=menu], [role=listbox]"));

export {
  setSingleKeys,
  useSingleKeys,
  useKeyHint,
  shortcutKey
};
