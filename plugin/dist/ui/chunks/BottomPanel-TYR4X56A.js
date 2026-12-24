import {
  LoadingRows,
  Messages,
  MoreButton,
  NothingMatches,
  PAGE,
  attentionItems,
  bucketOf,
  entryMatches,
  formatElapsed,
  groupTimeline,
  isError,
  isFailureOf,
  messageRows,
  openSection,
  singleRow,
  timelineEntries,
  useRowKeys
} from "./chunk-7DVVD6BK.js";
import "./chunk-6PJPV3GT.js";
import "./chunk-ME2I4Y7J.js";
import "./chunk-Q467LZXU.js";
import "./chunk-FQMBGCPI.js";
import {
  newRequestId,
  useApp,
  useFlowView,
  useViewState
} from "./chunk-PQMF7QKD.js";
import {
  Button,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  STATUS_LABEL,
  ScrollArea,
  Segmented,
  Tabs,
  __toESM,
  formatTokens,
  require_jsx_runtime,
  require_react,
  require_react_dom,
  taskStatus,
  useNow
} from "./chunk-43EGSGKT.js";

// src/ui/panels/BottomPanel.tsx
var import_react3 = __toESM(require_react(), 1);
var import_react_dom = __toESM(require_react_dom(), 1);

// src/ui/graph/open-errors.ts
var OPEN = "open:";
var TOGETHER_MS = 5 * 6e4;
function errorEvents(events, state, now) {
  const errors = events.filter(isError);
  const tasks = errors.filter((event) => event.kind === "task.failed");
  const withItsTask = (event) => tasks.some((task) => task.entityId === state.agents[event.entityId]?.taskId && isFailureOf(task, event.entityId, state) && Math.abs(task.ts - event.ts) <= TOGETHER_MS);
  const recorded = errors.filter((event) => event.kind !== "agent.failed" || !withItsTask(event));
  if (now === null) return recorded;
  const missing = attentionItems(state, now).flatMap((item) => isRecorded(item, events, state) ? [] : asEvent(item, state) ?? []);
  return [...recorded, ...missing];
}
function newErrors(errors, before, state) {
  const ids = new Set(before.map((event) => event.id));
  const failed = new Set(before.map((event) => whoFailed(event, state)));
  return errors.filter((event) => {
    if (ids.has(event.id) || ids.has(event.id.slice(OPEN.length))) return false;
    const who = whoFailed(event, state);
    const once = event.id.startsWith(OPEN) || event.kind === "task.failed" || Boolean(state.agents[who ?? ""]?.taskId);
    return who === null || !once || !failed.has(who);
  });
}
function whoFailed({ kind, entityId, targetId }, state) {
  if (kind === "agent.failed") return entityId;
  return kind === "task.failed" ? targetId ?? state.tasks[entityId]?.assigneeAgentId ?? entityId : null;
}
function isRecorded({ kind, selectId, agentId, covers }, events, state) {
  if (kind === "gate") return events.some((event) => event.id === selectId);
  const who = agentId ?? selectId;
  const taskId = kind === "failed-task" ? selectId : state.agents[selectId]?.taskId;
  return events.some((event) => {
    if (event.kind === "agent.failed") return event.entityId === who || covers.includes(event.entityId);
    return event.kind === "task.failed" && event.entityId === taskId && isFailureOf(event, who, state);
  });
}
function asEvent({ kind, selectId, agentId, since, title }, state) {
  const event = { id: OPEN + selectId, seq: 0, ts: since ?? 0, source: "cli-poll" };
  switch (kind) {
    case "failed-task":
      return { ...event, kind: "task.failed", entityId: selectId, targetId: agentId, runId: state.tasks[selectId].runId, summary: title };
    case "failed-agent":
      return { ...event, kind: "agent.failed", entityId: selectId, runId: state.agents[selectId].runId, summary: title };
    case "gate": {
      const gate = state.gates[selectId.slice("gate:".length)];
      const task = state.tasks[gate.taskId ?? ""];
      return task ? { ...event, kind: "task.blocked", entityId: task.id, runId: task.runId, summary: `Decision gate: ${gate.question ?? gate.id}` } : null;
    }
    // A question from an agent at work is not an error.
    case "blocked":
      return null;
  }
}

// src/ui/panels/bottom/History.tsx
var import_react = __toESM(require_react(), 1);

// src/ui/graph/compare-runs.ts
var OK = /* @__PURE__ */ new Set(["DONE", "MERGED", "APPROVED"]);
var SPEED_THRESHOLD = 0.25;
var keyOf = (task) => (task.displayName ?? task.title).trim().toLowerCase().replace(/\s+/g, " ");
function duration(task) {
  return task.createdAt != null && task.completedAt != null ? Math.max(0, task.completedAt - task.createdAt) : null;
}
function side(task) {
  return task ? { state: task.state, durationMs: duration(task), retries: task.retryCount } : null;
}
function changeOf(a, b) {
  if (!a) return "added";
  if (!b) return "removed";
  if (a.state === "FAILED" && OK.has(b.state)) return "fixed";
  if (OK.has(a.state) && b.state === "FAILED") return "broke";
  if (taskStatus(a) !== taskStatus(b)) return "changed";
  if (a.durationMs != null && b.durationMs != null) {
    const diff = b.durationMs - a.durationMs;
    if (Math.abs(diff) >= 3e4 && Math.abs(diff) / Math.max(a.durationMs, 1) >= SPEED_THRESHOLD) return diff > 0 ? "slower" : "faster";
  }
  return "same";
}
function earlierFirst([a, b]) {
  const at = ({ run, savedAt }) => run.startedAt ?? run.endedAt ?? savedAt ?? 0;
  return at(a) <= at(b) ? [a, b] : [b, a];
}
function compareRuns(a, b) {
  const byKey = (tasks) => {
    const map = /* @__PURE__ */ new Map();
    for (const task of [...tasks].sort((x, y) => (x.createdAt ?? 0) - (y.createdAt ?? 0))) map.set(keyOf(task), task);
    return map;
  };
  const left = byKey(a.tasks);
  const right = byKey(b.tasks);
  const names = [.../* @__PURE__ */ new Set([...left.keys(), ...right.keys()])];
  const rows = names.map((key) => {
    const ta = left.get(key);
    const tb = right.get(key);
    const sa = side(ta);
    const sb = side(tb);
    return { name: (tb ?? ta).displayName ?? (tb ?? ta).title, a: sa, b: sb, change: changeOf(sa, sb) };
  });
  const order = { broke: 0, fixed: 1, changed: 2, slower: 3, faster: 4, added: 5, removed: 6, same: 7 };
  return rows.sort((x, y) => order[x.change] - order[y.change] || x.name.localeCompare(y.name));
}
function runTotals(record) {
  const { run, tasks, agents } = record;
  const known = agents.filter((agent) => agent.tokens != null);
  const ongoing = run.state === "active" && run.endedAt == null;
  const end = run.endedAt ?? (ongoing ? record.savedAt ?? null : null);
  return {
    tasks: tasks.length,
    done: tasks.filter((t) => OK.has(t.state)).length,
    failed: tasks.filter((t) => t.state === "FAILED").length,
    durationMs: run.startedAt != null && end != null ? Math.max(0, end - run.startedAt) : null,
    ongoing,
    tokens: known.length ? known.reduce((sum, agent) => sum + (agent.tokens ?? 0), 0) : null
  };
}

// src/ui/dialogs/CompareRunsDialog.tsx
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var CHANGE = {
  broke: { label: "Now failing", tone: "danger" },
  fixed: { label: "Fixed", tone: "success" },
  changed: { label: "Changed", tone: "accent" },
  slower: { label: "Slower", tone: "warning" },
  faster: { label: "Faster", tone: "success" },
  added: { label: "New", tone: "accent" },
  removed: { label: "Not any more", tone: "muted" },
  same: { label: "Same", tone: "muted" }
};
function CompareRunsDialog({ runs, onClose }) {
  const [a, b] = earlierFirst(runs);
  const rows = compareRuns(a, b);
  const ta = runTotals(a);
  const tb = runTotals(b);
  const changed = rows.filter((r) => r.change !== "same").length;
  const cell = (side2) => side2 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-dot", "data-status": taskStatus(side2) }),
    " ",
    STATUS_LABEL[taskStatus(side2)],
    side2.durationMs != null ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "af-muted", children: [
      " \xB7 ",
      formatElapsed(side2.durationMs)
    ] }) : null,
    side2.retries ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "af-muted", children: [
      " \xB7 ",
      side2.retries,
      " retr",
      side2.retries === 1 ? "y" : "ies"
    ] }) : null
  ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-muted", children: "\u2014" });
  const total = (t) => `${t.done}/${t.tasks} done${t.failed ? ` \xB7 ${t.failed} failed` : ""} \xB7 ${t.durationMs != null ? `${formatElapsed(t.durationMs)}${t.ongoing ? " so far" : ""}` : "time not recorded"} \xB7 ${formatTokens(t.tokens) ? `${formatTokens(t.tokens)} tokens` : "tokens not reported"}`;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Dialog, { title: "Compare runs", onClose, wide: true, footer: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { variant: "primary", onClick: onClose, children: "Close" }), children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "af-compare-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Chip, { tone: "accent", children: "Earlier" }),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-muted", children: when(a) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("b", { title: a.run.objective, children: a.run.objective }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-muted", children: total(ta) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Chip, { tone: "accent", children: "Later" }),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-muted", children: when(b) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("b", { title: b.run.objective, children: b.run.objective }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-muted", children: total(tb) })
      ] })
    ] }),
    a.run.startedAt === null || b.run.startedAt === null ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-note warn", children: "Orca did not report when both runs started, so which one came first is a guess." }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "af-muted af-small", children: [
      rows.length,
      " tasks, matched by name \xB7 ",
      changed,
      " differ"
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "af-compare-table", role: "table", "aria-label": "Tasks in the earlier and the later run", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { role: "row", className: "head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "columnheader", children: "Task" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "columnheader", children: "Earlier" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "columnheader", children: "Later" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "columnheader", children: "Change" })
      ] }),
      rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { role: "row", className: row.change === "same" ? "same" : "", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "cell", title: row.name, children: row.name }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "cell", children: cell(row.a) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "cell", children: cell(row.b) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "cell", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Chip, { tone: CHANGE[row.change].tone, children: CHANGE[row.change].label }) })
      ] }, row.name))
    ] })
  ] });
}
var when = (run) => run.run.startedAt ? new Date(run.run.startedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "time not recorded";

// src/ui/panels/bottom/History.tsx
var import_jsx_runtime2 = __toESM(require_jsx_runtime(), 1);
function History({ query, onClearFilter, limit, onMore }) {
  const { client, toast, viewStore, openDialog } = useApp();
  const flow = useFlowView();
  const [runs, setRuns] = (0, import_react.useState)("loading");
  const [picked, setPicked] = (0, import_react.useState)([]);
  const togglePick = (id) => setPicked((list2) => list2.includes(id) ? list2.filter((x) => x !== id) : [...list2.slice(-1), id]);
  const list = (0, import_react.useCallback)(async () => {
    setRuns("loading");
    const response = await client.transport.command({ requestId: newRequestId(), kind: "history.list", params: {} });
    setRuns(response.ok ? response.result : "failed");
  }, [client]);
  (0, import_react.useEffect)(() => void list(), [list]);
  const q = query.trim().toLowerCase();
  const rows = Array.isArray(runs) ? runs.filter((run) => run.objective.toLowerCase().includes(q)) : [];
  const shown = rows.slice(0, limit);
  const keys = useRowKeys(shown.map((run) => run.id));
  const load = async (runId) => {
    const response = await client.transport.command({ requestId: newRequestId(), kind: "history.load", params: { runId } });
    if (!response.ok) {
      toast(response.error.message, "failed");
      return null;
    }
    return response.result;
  };
  const compare = async () => {
    if (picked.length !== 2) return;
    const [a, b] = await Promise.all(picked.map(load));
    if (a && b) openDialog((close) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(CompareRunsDialog, { runs: [a, b], onClose: close }));
  };
  const replay = async (runId) => {
    const record = await load(runId);
    if (!record) return;
    client.enterReplay(record);
    viewStore.setFilters({ runId });
    viewStore.set({ compactView: "board" });
  };
  const exportRun = async (runId) => {
    const record = await load(runId);
    if (!record) return;
    const summary = summarize(record);
    const blob = new Blob([summary], { type: "text/markdown" });
    const name = `agent-flow-${runId}.md`;
    const frame = globalThis.orca;
    if (frame?.files) await frame.files.saveAs({ suggestedName: name, mimeType: "text/markdown", data: summary });
    else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  };
  if (runs === "loading") return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(LoadingRows, { label: "Loading history\u2026" });
  if (runs === "failed")
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "af-empty", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "Couldn\u2019t load history." }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { onClick: () => void list(), children: "Try again" })
    ] });
  if (!runs.length) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(EmptyState, { icon: "history", title: "No saved runs yet", children: "Agent Flow saves each orchestration run as it changes, so finished runs can be replayed later." });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "af-section af-compare-bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "af-muted", children: picked.length === 0 ? "Pick two runs to compare them." : picked.length === 1 ? "Pick one more run." : "2 runs picked." }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: picked.length === 2 ? "primary" : void 0, disabled: picked.length !== 2, onClick: () => void compare(), children: "Compare" }),
      picked.length ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", variant: "ghost", onClick: () => setPicked([]), children: "Clear" }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { className: "af-list", ...keys.list, children: shown.map((run) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { className: "af-list-run", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("label", { className: "af-compare-pick", title: "Pick for comparison", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("input", { type: "checkbox", ...keys.control(run.id), checked: picked.includes(run.id), onChange: () => togglePick(run.id), "aria-label": `Compare: ${run.objective}` }) }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "af-dot", "data-status": run.state === "completed" ? "done" : run.state === "failed" ? "failed" : run.state === "active" ? "running" : "idle" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "what", title: run.objective, children: run.objective }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "when", children: [
        run.taskCount,
        " tasks \xB7 ",
        run.startedAt ? new Date(run.startedAt).toLocaleDateString() : "\u2014"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", icon: "play", ...keys.control(run.id), disabled: flow.mode === "replay" && flow.replay?.runId === run.id, onClick: () => void replay(run.id), children: "Replay" }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", icon: "download", ...keys.control(run.id), onClick: () => void exportRun(run.id), children: "Export" })
    ] }, run.id)) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].id) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("p", { className: "af-list-note", children: [
      "Agent Flow keeps the last 60 runs. Agents outside a run are in",
      " ",
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: "af-link", onClick: () => openSection(viewStore, "finished"), children: "Finished" }),
      ", in the list of agents."
    ] })
  ] });
}
function summarize(record) {
  const lines = [`# ${record.run.objective}`, "", `Run \`${record.run.id}\` \xB7 ${record.run.state} \xB7 saved ${new Date(record.savedAt).toLocaleString()}`, "", "## Tasks", ""];
  for (const task of record.tasks) lines.push(`- **${task.displayName ?? task.title}** \u2014 ${task.state}${task.result?.outcome ? ` (${task.result.outcome})` : ""}${task.retryCount ? `, ${task.retryCount} retries` : ""}`);
  lines.push("", "## Agents", "");
  for (const agent of record.agents) lines.push(`- ${agent.role}: ${agent.title ?? agent.id}${agent.agent ? ` \xB7 ${agent.agent}` : ""}${agent.model ? ` \xB7 ${agent.model}` : ""}${agent.effort ? ` (${agent.effort})` : ""} \u2014 ${agent.state}`);
  lines.push("", "## Timeline", "");
  for (const event of [...record.events].sort((a, b) => a.ts - b.ts)) lines.push(`- ${new Date(event.ts).toISOString()} \`${event.kind}\` ${event.summary}`);
  return lines.join("\n") + "\n";
}

// src/ui/panels/bottom/Timeline.tsx
var import_react2 = __toESM(require_react(), 1);
var import_jsx_runtime3 = __toESM(require_jsx_runtime(), 1);
function Timeline({ flow, now, held, query, onClearFilter, resultsOnly, limit, onMore, opened, onOpen }) {
  const { events, state } = flow;
  const entries = (0, import_react2.useMemo)(() => timelineEntries(events, state), [events, state]);
  const rows = (0, import_react2.useMemo)(() => groupTimeline(entries.filter((entry) => (!resultsOnly || entry.result) && entryMatches(entry, query)), now), [entries, resultsOnly, query, now]);
  const shown = rows.slice(0, limit);
  const keys = useRowKeys(shown.flatMap((row) => [row.key, ...openChanges(row, opened).map((entry) => changeKey(row, entry)), ...hasMoreChanges(row, opened) ? [moreKey(row)] : []]));
  if (!entries.length) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EmptyState, { icon: "history", title: "No events yet", children: "Status changes, task updates, handoffs and subagent spawns appear here as Orca reports them." });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { ...keys.list, children: [...new Set(shown.map((row) => row.bucket))].map((bucket) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_react2.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h4", { className: "af-list-head", children: bucketLabel(bucket, held ? now : null) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "af-list", children: shown.filter((row) => row.bucket === bucket).map((row) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EventRow, { row, time: timeIn(bucket, row.ts), keys, changes: { opened, onOpen } }, row.key)) })
    ] }, bucket)) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].key) })
  ] });
}
function Errors({ flow, now, query, onClearFilter, limit, onMore }) {
  const { events, state } = flow;
  const entries = (0, import_react2.useMemo)(() => timelineEntries(events, state), [events, state]);
  const rows = (0, import_react2.useMemo)(() => entries.filter((entry) => entryMatches(entry, query)).map((entry) => singleRow(entry, now)), [entries, query, now]);
  const shown = rows.slice(0, limit);
  const keys = useRowKeys(shown.map((row) => row.key));
  if (!entries.length) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EmptyState, { icon: "check", title: "No failures", children: "Failed agents and tasks appear here, and tasks that wait for a decision." });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "af-list dated", ...keys.list, children: shown.map((row) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EventRow, { row, time: dayAndTime(row.ts, now), keys }, row.key)) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].key) })
  ] });
}
function EventRow({ row, time, keys, changes }) {
  const { viewStore } = useApp();
  const { selectedId } = useViewState();
  const { key, owner, entries } = row;
  const shown = changes?.opened[key] ?? 0;
  const toggle = changes ? () => changes.onOpen(key, shown ? 0 : PAGE) : void 0;
  const select = (id) => id ? () => viewStore.set({ selectedId: id }) : toggle;
  const current = owner.selectId !== null && owner.selectId === selectedId || void 0;
  const changesId = `af-changes-${key}`;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "af-event-row", "data-current": current, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", className: "af-list-main", ...keys.control(key), "aria-current": current, onClick: select(owner.selectId), title: tooltip(owner.name, entries[0]), children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "when", children: time }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "af-dot", "data-status": row.status }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "who", children: owner.name }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "what", children: row.text })
      ] }),
      toggle && entries.length > 1 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", className: "af-list-toggle", ...keys.control(key), "aria-expanded": shown > 0, "aria-controls": shown ? changesId : void 0, "aria-label": `${entries.length} changes, ${owner.name}`, onClick: toggle, children: [
        entries.length,
        " changes ",
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "chevron", size: 12 })
      ] }) : null
    ] }),
    changes && shown ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("ul", { className: "af-list-changes", id: changesId, children: [
      openChanges(row, changes.opened).map((entry) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", ...keys.control(changeKey(row, entry)), onClick: select(entry.about?.selectId ?? owner.selectId), title: tooltip(owner.name, entry), children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "when", children: timeIn(row.bucket, entry.event.ts) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "what", children: entry.text }),
        entry.about ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "about", children: entry.about.name }) : null
      ] }) }, entry.event.id)),
      hasMoreChanges(row, changes.opened) ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
        "button",
        {
          type: "button",
          ...keys.control(moreKey(row)),
          onClick: () => {
            keys.focusRow(changeKey(row, entries[shown]));
            changes.onOpen(key, shown + PAGE);
          },
          children: [
            "Show ",
            Math.min(PAGE, entries.length - shown),
            " more changes"
          ]
        }
      ) }) : null
    ] }) : null
  ] });
}
var openChanges = (row, opened) => row.entries.slice(0, opened[row.key] ?? 0);
var hasMoreChanges = (row, opened) => Boolean(opened[row.key]) && opened[row.key] < row.entries.length;
var changeKey = (row, entry) => `${row.key}/${entry.event.id}`;
var moreKey = (row) => `${row.key}/more`;
function tooltip(name, { event }) {
  return `${name}
${event.ts ? new Date(event.ts).toLocaleString() : "Orca did not report when"}
${event.summary}
${event.kind}, from ${event.source}`;
}
var BUCKET_LABEL = { recent: "Last 5 minutes", hour: "Last hour", today: "Earlier today", yesterday: "Yesterday", older: "Older" };
function bucketLabel(bucket, before) {
  return before !== null && (bucket === "recent" || bucket === "hour") ? `${BUCKET_LABEL[bucket]} before ${hourMinute(before)}` : BUCKET_LABEL[bucket];
}
function hourMinute(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function timeIn(bucket, ts) {
  return bucket === "older" ? new Date(ts).toLocaleDateString([], { day: "numeric", month: "short" }) : hourMinute(ts);
}
function dayAndTime(ts, now) {
  if (!ts) return "No time";
  if (new Date(ts).toDateString() === new Date(now).toDateString()) return hourMinute(ts);
  return `${bucketOf(ts, now) === "older" ? timeIn("older", ts) : BUCKET_LABEL.yesterday}, ${hourMinute(ts)}`;
}

// src/ui/panels/BottomPanel.tsx
var import_jsx_runtime4 = __toESM(require_jsx_runtime(), 1);
var TAB_LABEL = { timeline: "Timeline", messages: "Messages", errors: "Errors", history: "History" };
var PANEL_ID = "af-bottom-list";
var startOf = (list, query = "") => ({ list, query, limit: PAGE, opened: {}, scrolled: false, keyboard: false });
function BottomPanel({ whole }) {
  const { viewStore } = useApp();
  const live = useFlowView();
  const view = useViewState();
  const { bottomTab: tab, filters: { runId }, panels } = view;
  const open = whole || panels.bottom;
  const now = useNow(true, 3e4);
  const list = !open ? "closed" : tab === "history" ? tab : `${tab} ${runId} ${live.replay?.runId ?? ""}`;
  const [stored, setReading] = (0, import_react3.useState)(() => startOf(list));
  const reading = stored.list === list ? stored : startOf(list);
  if (reading !== stored) setReading(reading);
  const update = (change) => setReading((r) => ({ ...r, ...change }));
  const [resultsOnly, setResultsOnly] = (0, import_react3.useState)(false);
  const body = (0, import_react3.useRef)(null);
  const field = (0, import_react3.useRef)(null);
  const inReading = open && tab !== "history" && live.mode === "live" && (reading.scrolled || reading.keyboard || reading.limit > PAGE || Object.values(reading.opened).some(Boolean));
  const [kept, setKept] = (0, import_react3.useState)(null);
  const held = inReading && kept?.list === list ? kept : null;
  if (inReading && !held) setKept({ list, flow: live, now });
  else if (!inReading && kept) setKept(null);
  const shown = held ?? { flow: live, now };
  const inRun = (events) => runId === "all" ? events : events.filter((event) => event.runId === runId || !event.runId);
  const eventsIn = (flow) => inRun(flow.events);
  const errorsIn = (at) => inRun(errorEvents(at.flow.events, at.flow.state, at.flow.mode === "live" ? at.now : null));
  const messagesIn = (flow) => runId === "all" ? flow.state.messages : flow.state.messages.filter((message) => message.runId === runId);
  const errors = errorsIn({ flow: live, now });
  const waiting = held ? countNew() : 0;
  function countNew() {
    if (tab === "messages") {
      const seen2 = new Set(shown.flow.state.messages.map((message) => message.id));
      return messageRows(messagesIn(live).filter((message) => !seen2.has(message.id)), live.state, reading.query).length;
    }
    const seen = new Set(shown.flow.events.map((event) => event.id));
    const added = tab === "errors" ? newErrors(errors, errorsIn(shown), live.state) : eventsIn(live).filter((event) => !seen.has(event.id));
    return timelineEntries(added, live.state).filter((entry) => (tab === "errors" || !resultsOnly || entry.result) && entryMatches(entry, reading.query)).length;
  }
  const restart = (query = reading.query) => {
    setReading(startOf(list, query));
    setKept(null);
    body.current?.scrollTo({ top: 0 });
  };
  const showNew = () => {
    (0, import_react_dom.flushSync)(() => restart());
    body.current?.querySelector("[data-row]")?.focus({ preventScroll: true });
  };
  const clearFilter = () => {
    setResultsOnly(false);
    restart("");
    field.current?.focus();
  };
  const listProps = { query: reading.query, onClearFilter: clearFilter, limit: reading.limit, onMore: () => update({ limit: reading.limit + PAGE }) };
  const openProps = { opened: reading.opened, onOpen: (key, rows) => setReading((r) => ({ ...r, opened: { ...r.opened, [key]: rows } })) };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "af-bottom-bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
        Tabs,
        {
          label: "What happened",
          panelId: open ? PANEL_ID : void 0,
          value: open ? tab : null,
          onChange: (bottomTab) => viewStore.set((s) => ({ bottomTab, panels: whole ? s.panels : { ...s.panels, bottom: true } })),
          tabs: [
            { id: "timeline", label: TAB_LABEL.timeline },
            { id: "messages", label: TAB_LABEL.messages, badge: messagesIn(live).length || void 0 },
            { id: "errors", label: TAB_LABEL.errors, badge: errors.length || void 0 },
            { id: "history", label: TAB_LABEL.history }
          ]
        }
      ),
      open ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "af-bottom-tools", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "af-search", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Icon, { name: "search", size: 13 }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("input", { ref: field, type: "search", className: "af-input", placeholder: `Filter ${TAB_LABEL[tab].toLowerCase()}`, "aria-label": `Filter ${TAB_LABEL[tab].toLowerCase()}`, value: reading.query, onChange: (e) => restart(e.target.value) })
        ] }),
        tab === "timeline" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          Segmented,
          {
            ariaLabel: "Which changes",
            value: resultsOnly ? "results" : "all",
            onChange: (value) => {
              setResultsOnly(value === "results");
              restart();
            },
            options: [
              { value: "all", label: "All changes" },
              { value: "results", label: "Results only", title: "Finished, failed, blocked, and review and test results" }
            ]
          }
        ) : null,
        waiting ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(Button, { size: "sm", variant: "primary", icon: "arrowUp", title: "Show what happened since you started reading", onClick: showNew, children: [
          waiting,
          " new"
        ] }) : null
      ] }) : null,
      whole ? null : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Button, { size: "sm", iconOnly: true, variant: "ghost", icon: "down", className: "af-bottom-toggle", title: open ? "Close panel" : "Open panel", onClick: () => viewStore.setPanels({ bottom: !open }) })
    ] }),
    open ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "div",
      {
        id: PANEL_ID,
        role: "tabpanel",
        "aria-label": TAB_LABEL[tab],
        className: "af-bottom-body",
        onScrollCapture: () => {
          const scrolled = (body.current?.scrollTop ?? 0) > 0;
          if (scrolled !== reading.scrolled) update({ scrolled });
        },
        onFocus: (e) => update({ keyboard: e.target.matches(":focus-visible") }),
        onBlur: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) update({ keyboard: false });
        },
        children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ScrollArea, { ref: body, className: "af-scroll", children: tab === "history" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(History, { ...listProps }) : !live.loaded ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(LoadingRows, { label: "Connecting to Orca\u2026" }) : tab === "messages" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Messages, { ...listProps, ...openProps, state: shown.flow.state, messages: messagesIn(shown.flow) }) : tab === "errors" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Errors, { ...listProps, flow: { events: errorsIn(shown), state: shown.flow.state }, now: shown.now }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Timeline, { ...listProps, ...openProps, flow: { events: eventsIn(shown.flow), state: shown.flow.state }, now: shown.now, held: held !== null, resultsOnly }) })
      },
      list
    ) : null
  ] });
}
export {
  BottomPanel
};
