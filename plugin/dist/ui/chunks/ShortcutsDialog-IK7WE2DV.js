import {
  setSingleKeys,
  useSingleKeys
} from "./chunk-LWSZLW4W.js";
import {
  Dialog,
  Switch,
  __toESM,
  require_jsx_runtime
} from "./chunk-6TGZTV57.js";

// src/ui/dialogs/ShortcutsDialog.tsx
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var CTRL = /Mac/.test(navigator.platform) ? "\u2318" : "Ctrl";
var GROUPS = [
  {
    title: "Anywhere",
    shortcuts: [
      { keys: ["n"], does: "Go to the next thing that needs you", single: true },
      { keys: ["/"], does: "Find an agent", single: true },
      { keys: ["?"], does: "Show this list", single: true },
      { keys: ["Esc"], does: "Close what is open" }
    ]
  },
  {
    title: "On the board",
    shortcuts: [
      { keys: ["1"], does: "Hierarchy: who started whom", single: true },
      { keys: ["2"], does: "Workflow: how the tasks depend on each other", single: true },
      { keys: ["f"], does: "Fit everything on the screen", single: true },
      { keys: ["l"], does: "Arrange the cards again", single: true },
      { keys: ["\u2191", "\u2193", "\u2190", "\u2192"], does: "Move from card to card" },
      { keys: ["Enter"], does: "Open the card" },
      { keys: [CTRL, "A"], does: "Select every card" }
    ]
  },
  {
    title: "When an agent asks something",
    shortcuts: [
      { keys: ["1", "2", "3"], does: "Go to that answer", single: true },
      { keys: ["Enter"], does: "Give the answer" }
    ]
  }
];
function ShortcutsDialog({ onClose }) {
  const singleKeys = useSingleKeys();
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Dialog, { title: "Keyboard shortcuts", onClose, children: [
    GROUPS.map(({ title, shortcuts }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "af-keys", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h4", { children: title }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dl", { children: shortcuts.map(({ keys, does, single }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { "data-off": single && !singleKeys || void 0, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: keys.map((key) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("kbd", { children: key }, key)) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", { children: [
          does,
          single && !singleKeys ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-muted", children: " (off)" }) : null
        ] })
      ] }, does)) })
    ] }, title)),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Switch, { checked: singleKeys, onChange: setSingleKeys, label: "Use shortcuts of a single key" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-muted af-small", children: "Turn this off if you control the computer by voice, or press keys by accident. Everything here can also be clicked. The browser dashboard and Orca each remember their own choice." })
  ] });
}
export {
  ShortcutsDialog
};
