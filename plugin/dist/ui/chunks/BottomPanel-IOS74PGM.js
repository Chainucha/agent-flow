import {
  agentName,
  formatElapsed
} from "./chunk-QOFJOEVB.js";
import {
  Button,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  ScrollArea,
  Segmented,
  Tabs,
  __toESM,
  formatTokens,
  newRequestId,
  require_jsx_runtime,
  require_react,
  require_react_dom,
  timeAgo,
  useApp,
  useFlowView,
  useNow,
  useViewState
} from "./chunk-ZX4XOOAA.js";

// src/ui/panels/BottomPanel.tsx
var import_react5 = __toESM(require_react(), 1);
var import_react_dom = __toESM(require_react_dom(), 1);

// src/ui/graph/event-text.ts
var WORDING = {
  "agent.created": { text: "Started", status: "running" },
  "agent.started": { text: "Started", status: "running" },
  "agent.status_changed": { text: "Changed state", status: "ready" },
  "agent.completed": { text: "Finished", status: "done", result: true },
  "agent.failed": { text: "Failed", status: "failed", result: true, error: true },
  "subagent.spawned": { text: "Subagent started", status: "running" },
  "subagent.completed": { text: "Subagent finished", status: "done", result: true },
  "task.created": { text: "Task added", status: "ready" },
  "task.assigned": { text: "Task assigned", status: "ready" },
  "task.started": { text: "Task started", status: "running" },
  "task.updated": { text: "Task changed", status: "ready" },
  "task.completed": { text: "Finished", status: "done", result: true },
  "task.failed": { text: "Failed", status: "failed", result: true, error: true },
  "task.blocked": { text: "Task blocked", status: "blocked", result: true, error: true },
  "task.retried": { text: "Trying again", status: "running" },
  "review.started": { text: "Review started", status: "review" },
  "review.completed": { text: "Review finished", status: "done", result: true },
  "test.started": { text: "Tests started", status: "review" },
  "test.completed": { text: "Tests finished", status: "done", result: true },
  "worktree.created": { text: "Worktree added", status: "ready" },
  "worktree.updated": { text: "Worktree changed", status: "ready" },
  "worktree.removed": { text: "Worktree removed", status: "ready" },
  "message.sent": { text: "Message sent", status: "ready" },
  "tool.called": { text: "Used a tool", status: "ready" },
  "orchestration.started": { text: "Run started", status: "running" },
  "orchestration.completed": { text: "Run finished", status: "done", result: true },
  "command.executed": { text: "Your action worked", status: "ready" },
  "command.failed": { text: "Your action failed", status: "failed", result: true, error: true }
};
var STATE_WORDING = {
  working: { text: "Working", status: "running" },
  waiting: { text: "Waiting for input", status: "waiting" },
  blocked: { text: "Blocked", status: "blocked", result: true },
  idle: { text: "Idle", status: "idle" },
  done: { text: "Finished", status: "done", result: true },
  failed: { text: "Failed", status: "failed", result: true }
};
var NEW_STATE = /:\s*(?:[\w ]+→\s*)?(\w+)(?:\s*\([^)]*\))?\s*$/;
function wordingOf(event) {
  const words = WORDING[event.kind];
  switch (event.kind) {
    case "agent.status_changed":
      return STATE_WORDING[NEW_STATE.exec(event.summary)?.[1].toLowerCase() ?? ""] ?? words;
    // One kind covers both endings; the summary says which it was.
    case "subagent.completed":
      return / failed$/.test(event.summary) ? { text: "Subagent failed", status: "failed", result: true } : words;
    case "orchestration.completed":
      return event.summary.startsWith("Run failed") ? { text: "Run failed", status: "failed", result: true } : words;
    case "tool.called":
      return event.summary ? { ...words, text: `Used ${event.summary}` } : words;
    default:
      return words;
  }
}
function eventText(event, state) {
  const { text } = wordingOf(event);
  const why = reason(event, state);
  return why ? `${text}: ${why}` : text;
}
function isError(event) {
  return wordingOf(event).error === true;
}
function reason(event, state) {
  switch (event.kind) {
    case "command.failed":
      return after(event.summary, ": ");
    case "task.blocked":
      return after(event.summary, "Decision gate: ");
    case "task.failed":
    case "agent.failed": {
      const task = state.tasks[state.agents[event.entityId]?.taskId ?? event.entityId];
      return task?.state === "FAILED" && task.result?.message?.trim().split("\n")[0] || null;
    }
    default:
      return null;
  }
}
function after(text, mark) {
  const at = text.indexOf(mark);
  return at >= 0 && text.slice(at + mark.length).trim() || null;
}
function nameFromSummary({ summary }) {
  return (summary.includes("\u2192") ? summary.replace(NEW_STATE, "") : summary).trim() || "Unknown agent";
}
var MESSAGE_TYPE = { worker_done: "Done", escalation: "Needs help", question: "Question", handoff: "Handoff" };
function messageTypeText(type) {
  const words = type.replaceAll("_", " ").trim();
  return MESSAGE_TYPE[type] ?? (words ? words[0].toUpperCase() + words.slice(1) : "Message");
}

// src/ui/graph/timeline-groups.ts
var BUCKETS = ["recent", "hour", "today", "yesterday", "older"];
var MIN = 6e4;
function timelineEntries(events, state) {
  const names = /* @__PURE__ */ new Map();
  const nameOf = (agent) => {
    const name = names.get(agent.id) ?? agentName(agent, state);
    names.set(agent.id, name);
    return name;
  };
  return events.map((event) => {
    const { status, result = false } = wordingOf(event);
    const owner = ownerOf(event, state, nameOf);
    const agent = state.agents[event.entityId];
    const task = state.tasks[event.entityId];
    const subagentId = agent?.role === "subagent" || event.kind.startsWith("subagent.") ? event.entityId : null;
    const about = event.entityId === owner.id ? null : task ? { name: task.displayName ?? task.title, selectId: task.id } : agent ? { name: nameOf(agent), selectId: agent.id } : null;
    return { event, text: eventText(event, state), status, result, owner, about, subagentId };
  }).sort((a, b) => b.event.ts - a.event.ts || b.event.seq - a.event.seq);
}
function ownerOf(event, state, nameOf) {
  const { entityId } = event;
  const target = state.agents[event.targetId ?? ""];
  const task = state.tasks[entityId];
  const worker = task ? target ?? state.agents[task.assigneeAgentId ?? ""] : void 0;
  const agent = state.agents[entityId] ?? worker ?? (event.kind.startsWith("subagent.") ? target : void 0);
  if (agent) {
    const top = topParent(agent, state);
    return { id: top.id, name: nameOf(top), selectId: top.id };
  }
  if (task) return { id: task.id, name: task.displayName ?? task.title, selectId: task.id };
  const worktree = state.worktrees[entityId];
  if (worktree) return { id: worktree.id, name: worktree.name, selectId: worktree.id };
  const run = state.runs[entityId];
  if (run) return { id: run.id, name: run.objective, selectId: null };
  if (event.kind.startsWith("command.")) return { id: "you", name: "You", selectId: null };
  return { id: entityId, name: nameFromSummary(event), selectId: null };
}
function topParent(agent, state) {
  const seen = /* @__PURE__ */ new Set();
  let top = agent;
  while (top.role === "subagent" && top.parentId && state.agents[top.parentId] && !seen.has(top.id)) {
    seen.add(top.id);
    top = state.agents[top.parentId];
  }
  return top;
}
function entryMatches(entry, query) {
  const q = query.trim().toLowerCase();
  return !q || [entry.owner.name, entry.text, entry.about?.name].some((value) => value?.toLowerCase().includes(q));
}
function bucketOf(ts, now) {
  if (now - ts <= 5 * MIN) return "recent";
  if (now - ts <= 60 * MIN) return "hour";
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  if (ts >= day.getTime()) return "today";
  day.setDate(day.getDate() - 1);
  return ts >= day.getTime() ? "yesterday" : "older";
}
function groupTimeline(entries, now) {
  const groups = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const bucket = bucketOf(entry.event.ts, now);
    const key = `${bucket}:${entry.owner.id}`;
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { bucket, entries: [entry] });
  }
  return [...groups].map(([key, group]) => ({ key, ...group, owner: group.entries[0].owner, ...headline(group.entries) })).sort((a, b) => BUCKETS.indexOf(a.bucket) - BUCKETS.indexOf(b.bucket) || b.ts - a.ts);
}
function singleRow(entry, now) {
  return { key: entry.event.id, bucket: bucketOf(entry.event.ts, now), owner: entry.owner, entries: [entry], ...headline([entry]) };
}
function headline(entries) {
  const own = entries.filter((entry) => !entry.subagentId);
  const subagents = subagentSummary(entries.filter((entry) => entry.subagentId));
  const ending = own.find((entry, i) => entry.result && (entry.status !== "blocked" || i === 0));
  const main = ending ?? own[0];
  if (!main) return subagents;
  if (!subagents) return { ts: main.event.ts, text: main.text, status: main.status };
  return { ts: ending ? ending.event.ts : Math.max(main.event.ts, subagents.ts), text: `${main.text} \xB7 ${subagents.text}`, status: main.status };
}
function subagentSummary(entries) {
  if (!entries.length) return null;
  const last = /* @__PURE__ */ new Map();
  for (const entry of entries) if (!last.has(entry.subagentId)) last.set(entry.subagentId, entry);
  const { ts } = entries[0].event;
  if (last.size === 1) {
    const [only] = entries;
    return { ts, text: only.about ? `${only.text}: ${only.about.name}` : only.text, status: only.status };
  }
  const statuses = [...last.values()].map((entry) => entry.status);
  const failed = statuses.filter((status) => status === "failed").length;
  const finished = statuses.filter((status) => status === "done").length;
  const counts = [[failed, "failed"], [finished, "finished"], [statuses.length - failed - finished, "started"]];
  const [first, ...rest] = counts.filter(([n]) => n > 0);
  const text = [`${first[0]} ${first[0] === 1 ? "subagent" : "subagents"} ${first[1]}`, ...rest.map(([n, word]) => `${n} ${word}`)].join(", ");
  return { ts, text, status: failed ? "failed" : finished ? "done" : "running" };
}

// src/ui/panels/bottom/History.tsx
var import_react2 = __toESM(require_react(), 1);

// src/ui/graph/compare-runs.ts
var OK = /* @__PURE__ */ new Set(["DONE", "MERGED", "APPROVED"]);
var BAD = /* @__PURE__ */ new Set(["FAILED", "CANCELLED", "BLOCKED"]);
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
  if (BAD.has(a.state) && OK.has(b.state)) return "fixed";
  if (OK.has(a.state) && BAD.has(b.state)) return "broke";
  if (a.state !== b.state) return "changed";
  if (a.durationMs != null && b.durationMs != null) {
    const diff = b.durationMs - a.durationMs;
    if (Math.abs(diff) >= 3e4 && Math.abs(diff) / Math.max(a.durationMs, 1) >= SPEED_THRESHOLD) return diff > 0 ? "slower" : "faster";
  }
  return "same";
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
    failed: tasks.filter((t) => BAD.has(t.state)).length,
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
  removed: { label: "Not in B", tone: "muted" },
  same: { label: "Same", tone: "muted" }
};
function CompareRunsDialog({ a, b, onClose }) {
  const rows = compareRuns(a, b);
  const ta = runTotals(a);
  const tb = runTotals(b);
  const changed = rows.filter((r) => r.change !== "same").length;
  const cell = (side2) => side2 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-dot", "data-status": side2.state === "DONE" || side2.state === "MERGED" || side2.state === "APPROVED" ? "done" : side2.state === "FAILED" || side2.state === "CANCELLED" ? "failed" : side2.state === "BLOCKED" ? "blocked" : "running" }),
    " ",
    side2.state.toLowerCase(),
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
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Chip, { tone: "accent", children: "A" }),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("b", { title: a.run.objective, children: a.run.objective }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-muted", children: total(ta) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Chip, { tone: "accent", children: "B" }),
        " ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("b", { title: b.run.objective, children: b.run.objective }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "af-muted", children: total(tb) })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "af-muted af-small", children: [
      rows.length,
      " tasks matched by name \xB7 ",
      changed,
      " differ"
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "af-compare-table", role: "table", "aria-label": "Tasks in run A and run B", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { role: "row", className: "head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "columnheader", children: "Task" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "columnheader", children: "A" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { role: "columnheader", children: "B" }),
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

// src/ui/state/use-row-keys.ts
var import_react = __toESM(require_react(), 1);
function useRowKeys(keys, onEmptied) {
  const element = (0, import_react.useRef)(null);
  const [active, setActive] = (0, import_react.useState)(null);
  const focused = (0, import_react.useRef)(null);
  const wanted = (0, import_react.useRef)(null);
  const current = active !== null && keys.includes(active) ? active : keys[0];
  const focus = (key) => {
    const control = [...element.current?.querySelectorAll("[data-row]") ?? []].find((el) => el.dataset.row === key);
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: "nearest" });
  };
  (0, import_react.useLayoutEffect)(() => {
    if (wanted.current !== null && keys.includes(wanted.current)) {
      const key = wanted.current;
      wanted.current = null;
      focus(key);
      return;
    }
    const last = focused.current;
    if (!last) return;
    const index = keys.indexOf(last.key);
    if (index >= 0) {
      last.index = index;
      return;
    }
    focused.current = null;
    if (keys.length) focus(keys[Math.min(last.index, keys.length - 1)]);
    else onEmptied?.();
  });
  return {
    list: {
      ref: (0, import_react.useCallback)((el) => void (element.current = el), []),
      onKeyDown: (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const key = rowOf(event.target);
        const next = key === null ? null : nextRow(keys, key, event.key);
        if (next === null) return;
        event.preventDefault();
        event.stopPropagation();
        focus(next);
      },
      onFocus: (event) => {
        const key = rowOf(event.target);
        if (key === null) return;
        focused.current = { key, index: keys.indexOf(key) };
        setActive(key);
      },
      onBlur: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focused.current = null;
      }
    },
    control: (key) => ({ "data-row": key, tabIndex: key === current ? 0 : -1 }),
    focusRow: (key) => {
      if (keys.includes(key)) focus(key);
      else wanted.current = key;
    }
  };
}
function rowOf(target) {
  return target instanceof Element ? target.closest("[data-row]")?.dataset.row ?? null : null;
}
function nextRow(keys, from, pressed) {
  const at = keys.indexOf(from);
  if (at < 0) return null;
  switch (pressed) {
    case "ArrowDown":
      return keys[Math.min(at + 1, keys.length - 1)];
    case "ArrowUp":
      return keys[Math.max(at - 1, 0)];
    case "Home":
      return keys[0];
    case "End":
      return keys[keys.length - 1];
    default:
      return null;
  }
}

// src/ui/panels/bottom/ListParts.tsx
var import_jsx_runtime2 = __toESM(require_jsx_runtime(), 1);
var PAGE = 20;
function MoreButton({ total, limit, onMore, next }) {
  if (total <= limit) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    Button,
    {
      variant: "ghost",
      className: "af-list-more",
      onClick: () => {
        next();
        onMore();
      },
      children: [
        "Show ",
        Math.min(PAGE, total - limit),
        " more"
      ]
    }
  );
}
function NothingMatches({ query, onClearFilter }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "af-empty", role: "status", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: query.trim() ? `Nothing matches \u201C${query.trim()}\u201D.` : "No results yet." }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { onClick: onClearFilter, children: query.trim() ? "Clear filter" : "Show all changes" })
  ] });
}
function LoadingRows({ label }) {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "af-list-loading", "aria-busy": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "af-sr-only", children: label }),
    [62, 48, 70, 54].map((width) => /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("i", { style: { width: `${width}%` } }, width))
  ] });
}

// src/ui/panels/bottom/History.tsx
var import_jsx_runtime3 = __toESM(require_jsx_runtime(), 1);
function History({ query, onClearFilter, limit, onMore }) {
  const { client, toast, viewStore, openDialog } = useApp();
  const flow = useFlowView();
  const [runs, setRuns] = (0, import_react2.useState)("loading");
  const [picked, setPicked] = (0, import_react2.useState)([]);
  const togglePick = (id) => setPicked((list2) => list2.includes(id) ? list2.filter((x) => x !== id) : [...list2.slice(-1), id]);
  const list = (0, import_react2.useCallback)(async () => {
    setRuns("loading");
    const response = await client.transport.command({ requestId: newRequestId(), kind: "history.list", params: {} });
    setRuns(response.ok ? response.result : "failed");
  }, [client]);
  (0, import_react2.useEffect)(() => void list(), [list]);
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
    if (a && b) openDialog((close) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(CompareRunsDialog, { a, b, onClose: close }));
  };
  const replay = async (runId) => {
    const record = await load(runId);
    if (!record) return;
    client.enterReplay(record);
    viewStore.setFilters({ runId });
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
  if (runs === "loading") return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(LoadingRows, { label: "Loading history\u2026" });
  if (runs === "failed")
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "af-empty", role: "alert", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "Couldn\u2019t load history." }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { onClick: () => void list(), children: "Try again" })
    ] });
  if (!runs.length) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(EmptyState, { icon: "history", title: "No saved runs yet", children: "Agent Flow saves each orchestration run as it changes, so finished runs can be replayed later." });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "af-section af-compare-bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "af-muted", children: picked.length === 0 ? "Pick two runs to compare them." : picked.length === 1 ? "Pick one more run." : "2 runs picked." }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { size: "sm", variant: picked.length === 2 ? "primary" : void 0, disabled: picked.length !== 2, onClick: () => void compare(), children: "Compare" }),
      picked.length ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { size: "sm", variant: "ghost", onClick: () => setPicked([]), children: "Clear" }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "af-list", ...keys.list, children: shown.map((run) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { className: "af-list-run", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "af-compare-pick", title: "Pick for comparison", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { type: "checkbox", ...keys.control(run.id), checked: picked.includes(run.id), onChange: () => togglePick(run.id), "aria-label": `Compare: ${run.objective}` }),
        picked.includes(run.id) ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("b", { children: picked.indexOf(run.id) === 0 ? "A" : "B" }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "af-dot", "data-status": run.state === "completed" ? "done" : run.state === "failed" ? "failed" : run.state === "active" ? "running" : "idle" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "what", title: run.objective, children: run.objective }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "when", children: [
        run.taskCount,
        " tasks \xB7 ",
        run.startedAt ? new Date(run.startedAt).toLocaleDateString() : "\u2014"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { size: "sm", icon: "play", ...keys.control(run.id), disabled: flow.mode === "replay" && flow.replay?.runId === run.id, onClick: () => void replay(run.id), children: "Replay" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Button, { size: "sm", icon: "download", ...keys.control(run.id), onClick: () => void exportRun(run.id), children: "Export" })
    ] }, run.id)) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].id) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "af-list-note", children: "Agent Flow keeps the last 60 runs." })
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

// src/ui/panels/bottom/Messages.tsx
var import_react3 = __toESM(require_react(), 1);
var import_jsx_runtime4 = __toESM(require_jsx_runtime(), 1);
function messageRows(messages, state, query) {
  const name = (id, handle) => id && state.agents[id] ? agentName(state.agents[id], state) : handle ?? "Unknown agent";
  const q = query.trim().toLowerCase();
  return messages.map((m) => ({ m, type: messageTypeText(m.type), who: `${name(m.fromAgentId, m.fromHandle)} to ${name(m.toAgentId, m.toHandle)}` })).filter(({ m, type, who }) => [type, who, m.subject, m.body].some((value) => value?.toLowerCase().includes(q))).reverse();
}
function Messages({ state, messages, query, onClearFilter, limit, onMore, opened, onOpen }) {
  const { viewStore } = useApp();
  const rows = messageRows(messages, state, query);
  const shown = rows.slice(0, limit);
  const keys = useRowKeys(shown.map(({ m }) => m.id));
  if (!messages.length) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(EmptyState, { icon: "message", title: "No agent messages", children: "Messages between the lead and its workers (handoffs, results, questions) appear here." });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("ul", { className: "af-list", ...keys.list, children: shown.map(({ m, type, who }) => {
      const open = Boolean(opened[m.id]);
      const textId = `af-message-${m.id}`;
      const agentId = [m.fromAgentId, m.toAgentId].find((id) => id && state.agents[id]);
      return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("li", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "af-event-row", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("button", { type: "button", className: "af-list-main message", ...keys.control(m.id), "aria-expanded": open, "aria-controls": open ? textId : void 0, onClick: () => onOpen(m.id, open ? 0 : 1), title: `${who}
${new Date(m.createdAt).toLocaleString()}
${m.type}`, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Chip, { title: m.type, tone: m.type === "worker_done" ? "success" : m.type === "escalation" || m.type === "question" ? "warning" : "accent", children: type }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "who", children: who }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "what", children: m.subject ?? m.body }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "when", children: timeAgo(m.createdAt) })
        ] }) }),
        open ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "af-list-text", id: textId, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(MessageText, { message: m }),
          agentId ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(Button, { size: "sm", ...keys.control(m.id), onClick: () => viewStore.set({ selectedId: agentId }), children: "Go to agent" }) : null
        ] }) : null
      ] }, m.id);
    }) }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].m.id) })
  ] });
}
function MessageText({ message }) {
  const { client } = useApp();
  const [full, setFull] = (0, import_react3.useState)(null);
  const [failed, setFailed] = (0, import_react3.useState)(false);
  const cut = message.body?.endsWith("\u2026") ?? false;
  (0, import_react3.useEffect)(() => {
    if (!cut) return;
    let gone = false;
    void client.transport.command({ requestId: newRequestId(), kind: "entity.detail", params: { key: `message:${message.id}` } }).then((response) => {
      if (gone) return;
      const text = response.ok ? response.result.text : void 0;
      if (text) setFull(text);
      else setFailed(true);
    });
    return () => {
      gone = true;
    };
  }, [client, cut, message.id]);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    message.subject ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("b", { children: message.subject }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { children: full ?? message.body ?? "This message has no more text." }),
    failed ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "af-muted", children: "Couldn\u2019t load the rest of this message." }) : null
  ] });
}

// src/ui/panels/bottom/Timeline.tsx
var import_react4 = __toESM(require_react(), 1);
var import_jsx_runtime5 = __toESM(require_jsx_runtime(), 1);
function Timeline({ flow, now, held, query, onClearFilter, resultsOnly, limit, onMore, opened, onOpen }) {
  const { events, state } = flow;
  const entries = (0, import_react4.useMemo)(() => timelineEntries(events, state), [events, state]);
  const rows = (0, import_react4.useMemo)(() => groupTimeline(entries.filter((entry) => (!resultsOnly || entry.result) && entryMatches(entry, query)), now), [entries, resultsOnly, query, now]);
  const shown = rows.slice(0, limit);
  const keys = useRowKeys(shown.flatMap((row) => [row.key, ...openChanges(row, opened).map((entry) => changeKey(row, entry)), ...hasMoreChanges(row, opened) ? [moreKey(row)] : []]));
  if (!entries.length) return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(EmptyState, { icon: "history", title: "No events yet", children: "Status changes, task updates, handoffs and subagent spawns appear here as Orca reports them." });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_jsx_runtime5.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { ...keys.list, children: [...new Set(shown.map((row) => row.bucket))].map((bucket) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_react4.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("h4", { className: "af-list-head", children: bucketLabel(bucket, held ? now : null) }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("ul", { className: "af-list", children: shown.filter((row) => row.bucket === bucket).map((row) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(EventRow, { row, time: timeIn(bucket, row.ts), keys, changes: { opened, onOpen } }, row.key)) })
    ] }, bucket)) }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].key) })
  ] });
}
function Errors({ flow, now, query, onClearFilter, limit, onMore }) {
  const { events, state } = flow;
  const entries = (0, import_react4.useMemo)(() => timelineEntries(events.filter(isError), state), [events, state]);
  const rows = (0, import_react4.useMemo)(() => entries.filter((entry) => entryMatches(entry, query)).map((entry) => singleRow(entry, now)), [entries, query, now]);
  const shown = rows.slice(0, limit);
  const keys = useRowKeys(shown.map((row) => row.key));
  if (!entries.length) return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(EmptyState, { icon: "alert", title: "No failures or blockers" });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_jsx_runtime5.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("ul", { className: "af-list dated", ...keys.list, children: shown.map((row) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(EventRow, { row, time: dayAndTime(row.ts, now), keys }, row.key)) }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].key) })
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
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("li", { children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "af-event-row", "data-current": current, children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("button", { type: "button", className: "af-list-main", ...keys.control(key), "aria-current": current, onClick: select(owner.selectId), title: tooltip(owner.name, entries[0]), children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "when", children: time }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "af-dot", "data-status": row.status }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "who", children: owner.name }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "what", children: row.text })
      ] }),
      toggle && entries.length > 1 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("button", { type: "button", className: "af-list-toggle", ...keys.control(key), "aria-expanded": shown > 0, "aria-controls": shown ? changesId : void 0, "aria-label": `${entries.length} changes, ${owner.name}`, onClick: toggle, children: [
        entries.length,
        " changes ",
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(Icon, { name: "chevron", size: 12 })
      ] }) : null
    ] }),
    changes && shown ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("ul", { className: "af-list-changes", id: changesId, children: [
      openChanges(row, changes.opened).map((entry) => /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("button", { type: "button", ...keys.control(changeKey(row, entry)), onClick: select(entry.about?.selectId ?? owner.selectId), title: tooltip(owner.name, entry), children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "when", children: timeIn(row.bucket, entry.event.ts) }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "what", children: entry.text }),
        entry.about ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "about", children: entry.about.name }) : null
      ] }) }, entry.event.id)),
      hasMoreChanges(row, changes.opened) ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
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
${new Date(event.ts).toLocaleString()}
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
  if (new Date(ts).toDateString() === new Date(now).toDateString()) return hourMinute(ts);
  return `${bucketOf(ts, now) === "older" ? timeIn("older", ts) : BUCKET_LABEL.yesterday}, ${hourMinute(ts)}`;
}

// src/ui/panels/BottomPanel.tsx
var import_jsx_runtime6 = __toESM(require_jsx_runtime(), 1);
var TAB_LABEL = { timeline: "Timeline", messages: "Messages", errors: "Errors", history: "History" };
var PANEL_ID = "af-bottom-list";
var startOf = (list, query = "") => ({ list, query, limit: PAGE, opened: {}, scrolled: false, keyboard: false });
function BottomPanel() {
  const { viewStore } = useApp();
  const live = useFlowView();
  const view = useViewState();
  const { bottomTab: tab, filters: { runId }, panels: { bottom: open } } = view;
  const now = useNow(true, 3e4);
  const list = !open ? "closed" : tab === "history" ? tab : `${tab} ${runId} ${live.replay?.runId ?? ""}`;
  const [stored, setReading] = (0, import_react5.useState)(() => startOf(list));
  const reading = stored.list === list ? stored : startOf(list);
  if (reading !== stored) setReading(reading);
  const update = (change) => setReading((r) => ({ ...r, ...change }));
  const [resultsOnly, setResultsOnly] = (0, import_react5.useState)(false);
  const body = (0, import_react5.useRef)(null);
  const field = (0, import_react5.useRef)(null);
  const inReading = open && live.mode === "live" && (reading.scrolled || reading.keyboard || reading.limit > PAGE || Object.values(reading.opened).some(Boolean));
  const [kept, setKept] = (0, import_react5.useState)(null);
  const held = inReading && kept?.list === list ? kept : null;
  if (inReading && !held) setKept({ list, flow: live, now });
  else if (!inReading && kept) setKept(null);
  const shown = held ?? { flow: live, now };
  const eventsIn = (flow) => runId === "all" ? flow.events : flow.events.filter((event) => event.runId === runId || !event.runId);
  const messagesIn = (flow) => runId === "all" ? flow.state.messages : flow.state.messages.filter((message) => message.runId === runId);
  const errors = eventsIn(live).filter(isError);
  const waiting = held ? countNew() : 0;
  function countNew() {
    if (tab === "messages") {
      const seen2 = new Set(shown.flow.state.messages.map((message) => message.id));
      return messageRows(messagesIn(live).filter((message) => !seen2.has(message.id)), live.state, reading.query).length;
    }
    const seen = new Set(shown.flow.events.map((event) => event.id));
    const added = (tab === "errors" ? errors : eventsIn(live)).filter((event) => !seen.has(event.id));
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
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "af-bottom-bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
        Tabs,
        {
          label: "What happened",
          panelId: open ? PANEL_ID : void 0,
          value: open ? tab : null,
          onChange: (bottomTab) => viewStore.set((s) => ({ bottomTab, panels: { ...s.panels, bottom: true } })),
          tabs: [
            { id: "timeline", label: TAB_LABEL.timeline },
            { id: "messages", label: TAB_LABEL.messages, badge: messagesIn(live).length || void 0 },
            { id: "errors", label: TAB_LABEL.errors, badge: errors.length || void 0 },
            { id: "history", label: TAB_LABEL.history }
          ]
        }
      ),
      open ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "af-bottom-tools", children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "af-search", children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Icon, { name: "search", size: 13 }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("input", { ref: field, type: "search", className: "af-input", placeholder: `Filter ${TAB_LABEL[tab].toLowerCase()}`, "aria-label": `Filter ${TAB_LABEL[tab].toLowerCase()}`, value: reading.query, onChange: (e) => restart(e.target.value) })
        ] }),
        tab === "timeline" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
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
        waiting ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(Button, { size: "sm", variant: "primary", icon: "arrowUp", title: "Show what happened since you started reading", onClick: showNew, children: [
          waiting,
          " new"
        ] }) : null
      ] }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Button, { size: "sm", iconOnly: true, variant: "ghost", icon: "down", className: "af-bottom-toggle", title: open ? "Close panel" : "Open panel", onClick: () => viewStore.setPanels({ bottom: !open }) })
    ] }),
    open ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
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
        children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(ScrollArea, { ref: body, className: "af-scroll", children: tab === "history" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(History, { ...listProps }) : !live.loaded ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(LoadingRows, { label: "Connecting to Orca\u2026" }) : tab === "messages" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Messages, { ...listProps, ...openProps, state: shown.flow.state, messages: messagesIn(shown.flow) }) : tab === "errors" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Errors, { ...listProps, flow: { events: eventsIn(shown.flow), state: shown.flow.state }, now: shown.now }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(Timeline, { ...listProps, ...openProps, flow: { events: eventsIn(shown.flow), state: shown.flow.state }, now: shown.now, held: held !== null, resultsOnly }) })
      },
      list
    ) : null
  ] });
}
export {
  BottomPanel
};
