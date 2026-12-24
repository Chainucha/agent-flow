import {
  Button,
  ConfirmDialog,
  Dialog,
  TooltipProvider,
  __toESM,
  require_jsx_runtime,
  require_react
} from "./chunk-6TGZTV57.js";

// src/shared/prompt-actions/agents.ts
var TEAM_AGENTS = [
  { id: "claude", label: "Claude", binaries: ["claude"] },
  { id: "codex", label: "Codex", binaries: ["codex"] },
  { id: "antigravity", label: "Antigravity (agy)", binaries: ["agy", "antigravity"] },
  { id: "gemini", label: "Gemini", binaries: ["gemini"] },
  { id: "cursor", label: "Cursor", binaries: ["cursor-agent"] },
  { id: "opencode", label: "OpenCode", binaries: ["opencode"] },
  { id: "copilot", label: "Copilot", binaries: ["copilot"] }
];
var TEAM_AGENT_IDS = TEAM_AGENTS.map((agent) => agent.id);
var isLocalHost = (hostId) => hostId === null || hostId === "local";

// src/shared/commands.ts
var DESTRUCTIVE_COMMANDS = /* @__PURE__ */ new Set(["agent.stop", "task.cancel", "team.launch"]);
function newRequestId() {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return "req_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// src/ui/state/app-context.tsx
var import_react = __toESM(require_react(), 1);
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var AppContext = (0, import_react.createContext)(null);
var ToastContext = (0, import_react.createContext)({ toasts: [], dismiss: () => {
} });
var useToasts = () => (0, import_react.useContext)(ToastContext);
function AppProvider({ client, viewStore, surface, children }) {
  const [toasts, setToasts] = (0, import_react.useState)([]);
  const [confirm, setConfirm] = (0, import_react.useState)(null);
  const [manual, setManual] = (0, import_react.useState)(null);
  const [dialog, setDialog] = (0, import_react.useState)(null);
  const counter = (0, import_react.useRef)(0);
  const inFlight = (0, import_react.useRef)(/* @__PURE__ */ new Set());
  const toast = (0, import_react.useCallback)((text, tone = "running", action) => {
    const id = ++counter.current;
    setToasts((list) => [...list.filter((t) => t.action || t.text !== text).slice(-4), { id, tone, text, action }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), action ? 15e3 : tone === "failed" ? 9e3 : 5e3);
  }, []);
  const runCommand = (0, import_react.useCallback)(
    async (kind, params, confirmSpec) => {
      const key = `${kind}:${JSON.stringify(params)}`;
      if (inFlight.current.has(key)) return null;
      const needsConfirm = DESTRUCTIVE_COMMANDS.has(kind) || Boolean(confirmSpec);
      if (needsConfirm) {
        const spec = confirmSpec ?? { title: "Confirm", message: "Run this action?", label: "Continue", danger: true };
        const ok = await new Promise((resolve) => setConfirm({ ...spec, resolve }));
        setConfirm(null);
        if (!ok) return null;
      }
      inFlight.current.add(key);
      try {
        const response = await client.transport.command({ requestId: newRequestId(), kind, params, confirmed: needsConfirm });
        if (response.ok) toast(`${labelFor(kind)}: done`, "done");
        else if (response.manual) setManual(response.manual);
        else toast(`${labelFor(kind)}: ${response.error.message}`, "failed");
        return response;
      } finally {
        inFlight.current.delete(key);
      }
    },
    [client, toast]
  );
  const confirmAction = (0, import_react.useCallback)(async (spec) => {
    const ok = await new Promise((resolve) => setConfirm({ ...spec, resolve }));
    setConfirm(null);
    return ok;
  }, []);
  const openDialog = (0, import_react.useCallback)((render) => {
    const close = () => setDialog(null);
    setDialog(render(close));
  }, []);
  const shown = (0, import_react.useMemo)(() => ({ toasts, dismiss: (id) => setToasts((list) => list.filter((t) => t.id !== id)) }), [toasts]);
  const value = (0, import_react.useMemo)(() => ({ client, viewStore, surface, runCommand, toast, openDialog, confirmAction, showManual: setManual }), [client, viewStore, surface, runCommand, toast, openDialog, confirmAction]);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AppContext.Provider, { value, children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TooltipProvider, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ToastContext.Provider, { value: shown, children }),
    dialog,
    confirm ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ConfirmDialog, { title: confirm.title, message: confirm.message, confirmLabel: confirm.label, danger: confirm.danger, dismissLabel: confirm.dismiss, onConfirm: () => confirm.resolve(true), onCancel: () => confirm.resolve(false) }) : null,
    manual ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ManualStepDialog, { step: manual, onClose: () => setManual(null), onCopied: () => toast("Command copied", "done") }) : null
  ] }) });
}
function ManualStepDialog({ step, onClose, onCopied }) {
  const copy = () => {
    const area = document.getElementById("af-manual-cmd");
    area?.select();
    const done = document.execCommand?.("copy");
    if (done) onCopied();
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    Dialog,
    {
      title: "Run this in the Run\u2019s coordinator",
      onClose,
      footer: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { onClick: onClose, children: "Close" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { variant: "primary", icon: "copy", onClick: copy, children: "Copy command" })
      ] }),
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-note warn", children: step.reason }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", { id: "af-manual-cmd", className: "af-textarea", readOnly: true, rows: 5, value: step.command, onFocus: (e) => e.currentTarget.select() })
      ]
    }
  );
}
function useApp() {
  const value = (0, import_react.useContext)(AppContext);
  if (!value) throw new Error("AppProvider missing");
  return value;
}
function useFlowView() {
  const { client } = useApp();
  return (0, import_react.useSyncExternalStore)(client.subscribe, client.getView);
}
function useViewState() {
  const { client, viewStore } = useApp();
  const view = (0, import_react.useSyncExternalStore)(viewStore.subscribe, viewStore.get);
  const replaying = (0, import_react.useSyncExternalStore)(client.subscribe, () => client.getView().mode === "replay");
  const filters = (0, import_react.useMemo)(() => replaying && view.filters.activeOnly ? { ...view.filters, activeOnly: false } : view.filters, [view.filters, replaying]);
  return (0, import_react.useMemo)(() => filters === view.filters ? view : { ...view, filters }, [view, filters]);
}
var LABELS = {
  "terminal.focus": "Open terminal",
  "agent.prompt": "Send message",
  "agent.launch": "Launch agent",
  "team.launch": "Start agent team",
  "agent.answer": "Answer",
  "agent.resume": "Resume session",
  "agent.stop": "Stop agent",
  "task.create": "Create task",
  "task.update": "Update task",
  "task.cancel": "Cancel task",
  "task.retry": "Retry task",
  "task.dispatch": "Dispatch task",
  "gate.resolve": "Send answer",
  "worktree.create": "Create worktree",
  "worktree.open": "Open worktree",
  "dashboard.info": "Open full board",
  "dashboard.enable": "Turn on browser dashboard",
  "message.send": "Send message",
  "labels.update": "Save labels"
};
function labelFor(kind) {
  return LABELS[kind] ?? kind;
}

export {
  TEAM_AGENTS,
  isLocalHost,
  newRequestId,
  useToasts,
  AppProvider,
  useApp,
  useFlowView,
  useViewState
};
