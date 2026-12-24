import {
  AgentLogo
} from "./chunk-YCFW5ACY.js";
import {
  Select
} from "./chunk-Q467LZXU.js";
import "./chunk-FQMBGCPI.js";
import {
  useApp,
  useFlowView
} from "./chunk-PQMF7QKD.js";
import {
  Button,
  Dialog,
  Field,
  MultiSelect,
  __toESM,
  agentKindLabel,
  require_jsx_runtime,
  require_react
} from "./chunk-43EGSGKT.js";

// src/ui/dialogs/ActionDialogs.tsx
var import_react = __toESM(require_react(), 1);
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var agentOptions = (agents) => agents.map((a) => ({ value: a, label: agentKindLabel(a), icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(AgentLogo, { agent: a, size: 14, decorative: true }) }));
var AGENTS = ["claude", "codex", "antigravity", "gemini", "opencode", "cursor"];
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
function CoordinatorNote({ kind }) {
  const { state } = useFlowView();
  const cap = state.capabilities.commands[kind];
  if (!cap || cap.mode !== "coordinator") return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-note warn", children: cap.reason });
}
function useSend(onClose) {
  const { runCommand } = useApp();
  const [busy, setBusy] = (0, import_react.useState)(false);
  const [refused, setRefused] = (0, import_react.useState)(null);
  const send = async (kind, params) => {
    setBusy(true);
    setRefused(null);
    try {
      const response = await runCommand(kind, params);
      if (response?.ok || response?.manual) onClose();
      else if (response) setRefused(response.error.message);
    } finally {
      setBusy(false);
    }
  };
  return { send, busy, refused };
}
function Footer({ onClose, onSubmit, label, disabled, busy, refused }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    refused ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-form-hint", "data-refused": true, children: refused }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { onClick: onClose, children: "Cancel" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { variant: "primary", onClick: onSubmit, disabled: disabled || busy, children: label })
  ] });
}
function RetryDialog({ taskId, runId, mode, onClose }) {
  const form = useSend(onClose);
  const { state } = useFlowView();
  const task = state.tasks[taskId];
  const last = task?.assigneeAgentId ? state.agents[task.assigneeAgentId] : void 0;
  const [agent, setAgent] = (0, import_react.useState)(last?.agent ?? "claude");
  const [model, setModel] = (0, import_react.useState)(last?.model ?? "");
  const [effort, setEffort] = (0, import_react.useState)(last?.effort ?? "");
  const [worktree, setWorktree] = (0, import_react.useState)("new-child");
  const ids = (0, import_react.useId)();
  const pickAgent = (next) => {
    const same = next === last?.agent;
    setAgent(next);
    setModel(same && last.model || "");
    setEffort(same && last.effort || "");
  };
  const known = [...new Set(Object.values(state.agents).flatMap((a) => a.agent === agent && a.model ? [a.model] : []))].sort();
  const kind = mode === "retry" ? "task.retry" : "task.dispatch";
  const submit = () => void form.send(kind, { taskId, runId, agent, ...model ? { model } : {}, ...model && effort ? { effort } : {}, worktree });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Dialog, { title: `${mode === "retry" ? "Retry" : "Dispatch"}: ${task?.displayName ?? task?.title ?? taskId}`, onClose, footer: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Footer, { ...form, onClose, onSubmit: submit, label: mode === "retry" ? "Retry" : "Dispatch" }), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CoordinatorNote, { kind }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Agent", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Select, { ariaLabel: "Agent", value: agent, onChange: pickAgent, options: agentOptions([.../* @__PURE__ */ new Set([agent, ...AGENTS])]) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Model", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: "af-input", value: model, onChange: (e) => setModel(e.target.value.trim()), placeholder: `Default of ${agentKindLabel(agent)}`, list: `${ids}models`, "aria-describedby": `${ids}hint` }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("datalist", { id: `${ids}models`, children: known.map((id) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", { value: id }, id)) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Effort", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Select, { ariaLabel: "Effort", value: model ? effort : "", onChange: setEffort, disabled: !model, options: [{ value: "", label: "Default" }, ...EFFORTS.map((e) => ({ value: e, label: e }))] }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "af-field-hint", id: `${ids}hint`, children: "Write the full id of a model, or leave it empty for the default. The effort can be set once a model is named." }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Worktree", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      Select,
      {
        ariaLabel: "Worktree",
        value: worktree,
        onChange: setWorktree,
        options: [
          { value: "new-child", label: "New child worktree", hint: "Isolated branch for this attempt" },
          { value: "current", label: "Coordinator\u2019s worktree", hint: "Works in the same checkout" }
        ]
      }
    ) })
  ] });
}
function TaskDialog({ runId, deps, onClose }) {
  const form = useSend(onClose);
  const { state } = useFlowView();
  const [title, setTitle] = (0, import_react.useState)("");
  const [spec, setSpec] = (0, import_react.useState)("");
  const [selectedDeps, setSelectedDeps] = (0, import_react.useState)(deps);
  const runTasks = Object.values(state.tasks).filter((task) => task.runId === runId);
  const submit = () => void form.send("task.create", { runId, title, spec, deps: selectedDeps });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Dialog, { title: "New task", onClose, footer: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Footer, { ...form, onClose, onSubmit: submit, label: "Create task", disabled: !title.trim() || !spec.trim() }), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CoordinatorNote, { kind: "task.create" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Title", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: "af-input", value: title, maxLength: 200, onChange: (e) => setTitle(e.target.value) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Spec and acceptance criteria", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", { className: "af-textarea", rows: 8, value: spec, maxLength: 6e4, onChange: (e) => setSpec(e.target.value) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Depends on", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(MultiSelect, { ariaLabel: "Depends on", placeholder: "No dependencies", values: selectedDeps, onChange: setSelectedDeps, options: runTasks.map((task) => ({ value: task.id, label: task.displayName ?? task.title })) }) })
  ] });
}
function LaunchDialog({ workspaceId, onClose }) {
  const form = useSend(onClose);
  const [agent, setAgent] = (0, import_react.useState)("claude");
  const [prompt, setPrompt] = (0, import_react.useState)("");
  const submit = () => void form.send("agent.launch", { workspaceId, agent, ...prompt.trim() ? { prompt } : {} });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Dialog, { title: "Launch agent", onClose, footer: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Footer, { ...form, onClose, onSubmit: submit, label: "Launch" }), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-note", children: "Orca starts the agent with your usual settings and the account Orca has selected for it." }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Agent", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Select, { ariaLabel: "Agent", value: agent, onChange: setAgent, options: agentOptions(AGENTS) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "First prompt (optional)", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", { className: "af-textarea", rows: 5, value: prompt, onChange: (e) => setPrompt(e.target.value) }) })
  ] });
}
function MessageDialog({ runId, to, onClose }) {
  const form = useSend(onClose);
  const [subject, setSubject] = (0, import_react.useState)("");
  const [body, setBody] = (0, import_react.useState)("");
  const submit = () => void form.send("message.send", { runId, to, subject, body });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Dialog, { title: `Message ${to}`, onClose, footer: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Footer, { ...form, onClose, onSubmit: submit, label: "Send", disabled: !subject.trim() || !body.trim() }), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CoordinatorNote, { kind: "message.send" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Subject", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", { className: "af-input", value: subject, maxLength: 200, onChange: (e) => setSubject(e.target.value) }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Message", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", { className: "af-textarea", rows: 6, value: body, onChange: (e) => setBody(e.target.value) }) })
  ] });
}
function GateDialog({ gateId, runId, onClose }) {
  const form = useSend(onClose);
  const { state } = useFlowView();
  const gate = state.gates[gateId];
  const [resolution, setResolution] = (0, import_react.useState)("");
  const submit = () => void form.send("gate.resolve", { gateId, runId, resolution });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Dialog, { title: "Answer decision", onClose, footer: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Footer, { ...form, onClose, onSubmit: submit, label: "Send answer", disabled: !resolution.trim() }), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CoordinatorNote, { kind: "gate.resolve" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-pre", children: gate?.question ?? gateId }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Field, { label: "Your answer", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", { className: "af-textarea", rows: 4, value: resolution, onChange: (e) => setResolution(e.target.value) }) })
  ] });
}
export {
  GateDialog,
  LaunchDialog,
  MessageDialog,
  RetryDialog,
  TaskDialog
};
