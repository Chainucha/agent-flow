import {
  ProjectResolver,
  useProjectList
} from "./chunk-HN2DOHH4.js";
import {
  followRow
} from "./chunk-ME2I4Y7J.js";
import {
  newRequestId,
  useApp,
  useFlowView,
  useViewState
} from "./chunk-KC6JVGEQ.js";
import {
  Button,
  Chip,
  EmptyState,
  __toESM,
  agentKindLabel,
  agentStatus,
  isAnimatedStatus,
  isFinished,
  kindWorthPrinting,
  require_jsx_runtime,
  require_react,
  shortModel,
  taskAsksYou,
  taskStanding,
  taskStatus,
  timeAgo,
  useNow
} from "./chunk-6TGZTV57.js";

// src/ui/graph/agent-name.ts
function agentName(agent, state) {
  const own = ownName(agent, state);
  if (agent.role === "lead") return own ? `Lead: ${own}` : "Lead orchestrator";
  const label = roleLabel(agent, state);
  if (label) return own && own !== label ? `${label}: ${own}` : label;
  return own ?? unnamed(agent);
}
function cardTitle(agent, state) {
  if (agent.role === "lead") return "Lead orchestrator";
  return roleLabel(agent, state) ?? ownName(agent, state) ?? unnamed(agent);
}
function ownName(agent, state) {
  const first = (...values) => values.find((value) => value?.trim() && !namesOnlyTheKind(value, agent)) ?? null;
  if (agent.role === "lead") return first(state.runs[agent.runId ?? ""]?.objective, agent.description);
  if (agent.role === "subagent") return first(agent.description, agent.title, subagentTypeWorthPrinting(agent));
  const task = agent.taskId ? state.tasks[agent.taskId] : void 0;
  return first(agent.title, agent.description, task?.displayName, task?.title);
}
function subagentTypeWorthPrinting(agent) {
  const type = agent.subagentType?.trim();
  return type && type !== "general-purpose" && type !== "workflow-subagent" && !namesOnlyTheKind(type, agent) ? type : null;
}
function roleLabel(agent, state) {
  if (agent.role === "subagent") return null;
  const roles = state.labels.agentRoles;
  return agent.model && roles[agent.model] || agent.title && roles[agent.title] || agent.agent && roles[agent.agent] || null;
}
function namesOnlyTheKind(value, agent) {
  const rest = value.trim().toLowerCase().replace(/(^| )(code|cli|agent|subagent)$/, "");
  return rest === "" || rest === agent.agent?.toLowerCase() || rest === agentKindLabel(agent.agent).toLowerCase();
}
function unnamed(agent) {
  return agent.role === "subagent" ? "Untitled subagent" : "Untitled agent";
}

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
function isFailureOf({ targetId, ts }, workerId, { agents }) {
  if (targetId === workerId) return true;
  const startedAt = agents[workerId]?.startedAt ?? null;
  if (!targetId) return startedAt === null || ts >= startedAt;
  const before = agents[targetId]?.startedAt ?? null;
  return startedAt !== null && before !== null && before < startedAt && ts >= startedAt;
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
      const last = task?.assigneeAgentId;
      if (last && (event.kind === "agent.failed" ? event.entityId !== last : !isFailureOf(event, last, state))) return null;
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

// src/ui/state/view-store.ts
var CLOSED_AT_FIRST = /* @__PURE__ */ new Set(["finished", "projects", "runs", "tasks", "resources"]);
function isSectionClosed(panels, id) {
  return panels.closedSections?.[id] ?? CLOSED_AT_FIRST.has(id);
}
var COMPACT_VIEWS = ["agents", "board", "activity"];
function layoutKey(view) {
  return view.groupByProject ? `${view.mode}:projects` : view.mode;
}
function defaultView(compact) {
  return {
    mode: "hierarchy",
    selectedId: null,
    collapsed: {},
    filters: { search: "", runId: "all", showFinished: true, showIdle: true, showToolCalls: false, activeOnly: true, projectKey: "all" },
    panels: { left: !compact, right: !compact, bottom: false, leftWidth: 260, rightWidth: 380, bottomHeight: 220, closedSections: {} },
    bottomTab: "timeline",
    positions: {},
    layoutRevision: 0,
    groupByProject: true,
    boxSizes: {},
    // One card fills Orca's side panel; a list answers "who needs me?" there.
    compactView: compact ? "agents" : "board"
  };
}
var ViewStore = class {
  constructor(compact, persistence) {
    this.persistence = persistence;
    this.state = defaultView(compact);
  }
  state;
  listeners = /* @__PURE__ */ new Set();
  saveTimer = null;
  async hydrate() {
    const saved = await this.persistence?.load().catch(() => null);
    if (!saved) return;
    this.state = {
      ...this.state,
      ...saved.mode === "hierarchy" || saved.mode === "workflow" ? { mode: saved.mode } : {},
      collapsed: saved.collapsed ?? this.state.collapsed,
      // Not the search: a word forgotten since yesterday would make the board look empty.
      filters: { ...this.state.filters, ...saved.filters ?? {}, search: "" },
      panels: { ...this.state.panels, ...saved.panels ?? {} },
      positions: saved.positions ?? {},
      groupByProject: saved.groupByProject ?? this.state.groupByProject,
      boxSizes: saved.boxSizes ?? {},
      ...COMPACT_VIEWS.includes(saved.compactView) ? { compactView: saved.compactView } : {}
    };
    this.emit();
  }
  get = () => this.state;
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  set(partial) {
    const next = typeof partial === "function" ? partial(this.state) : partial;
    this.state = { ...this.state, ...next };
    this.emit();
    this.scheduleSave();
  }
  setFilters(partial) {
    this.set((s) => ({ filters: { ...s.filters, ...partial } }));
  }
  setPanels(partial) {
    this.set((s) => ({ panels: { ...s.panels, ...partial } }));
  }
  /** `current` is what the node shows now (it may come from a default, not an explicit choice). */
  toggleCollapsed(id, current) {
    this.set((s) => ({ collapsed: { ...s.collapsed, [id]: !(current ?? s.collapsed[id] ?? false) } }));
  }
  savePositions(key, positions) {
    this.set((s) => ({ positions: { ...s.positions, [key]: { ...s.positions[key] ?? {}, ...positions } } }));
  }
  saveBoxSize(projectKey, size) {
    this.set((s) => ({ boxSizes: { ...s.boxSizes, [projectKey]: size } }));
  }
  /** Auto-layout: forget manual positions and box sizes for the current view. Returns what puts them back, or null when there were none. */
  resetLayout() {
    const key = layoutKey(this.state);
    const before = this.state.positions[key] ?? {};
    const sizes = this.state.groupByProject ? this.state.boxSizes : {};
    const moved = Object.keys(before).length > 0;
    const sized = Object.keys(sizes).length > 0;
    const apply = (cards, boxSizes) => this.set((s) => ({ ...moved ? { positions: { ...s.positions, [key]: cards } } : {}, ...sized ? { boxSizes } : {}, layoutRevision: s.layoutRevision + 1 }));
    apply({}, {});
    return moved || sized ? () => apply(before, sizes) : null;
  }
  emit() {
    for (const listener of this.listeners) listener();
  }
  scheduleSave() {
    if (!this.persistence) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      const { mode, collapsed, filters, panels, positions, groupByProject, boxSizes, compactView } = this.state;
      this.persistence.save({ mode, collapsed, filters, panels, positions, groupByProject, boxSizes, compactView });
    }, 600);
  }
};
function localStoragePersistence(key) {
  return {
    async load() {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    save(view) {
      try {
        localStorage.setItem(key, JSON.stringify(view));
      } catch {
      }
    }
  };
}

// src/ui/panels/bottom/ListParts.tsx
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var PAGE = 20;
function MoreButton({ total, limit, onMore, next }) {
  if (total <= limit) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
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
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "af-empty", role: "status", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: query.trim() ? `Nothing matches \u201C${query.trim()}\u201D.` : "No results yet." }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, { onClick: onClearFilter, children: query.trim() ? "Clear filter" : "Show all changes" })
  ] });
}
function LoadingRows({ label, rows = 4 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "af-list-loading", "aria-busy": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "af-sr-only", children: label }),
    [62, 48, 70, 54, 66, 44].slice(0, rows).map((width) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("i", { style: { width: `${width}%` } }, width))
  ] });
}

// src/ui/panels/bottom/Messages.tsx
var import_react2 = __toESM(require_react(), 1);

// src/ui/state/use-row-keys.ts
var import_react = __toESM(require_react(), 1);
function useRowKeys(keys) {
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
    const list = element.current;
    if (last.section) followRow(last.key, last.section);
    else if (list?.closest(".af-side")) {
      list.tabIndex = -1;
      list.focus({ preventScroll: true });
    } else if (keys.length) focus(keys[Math.min(last.index, keys.length - 1)]);
  });
  (0, import_react.useLayoutEffect)(
    () => () => {
      const last = focused.current;
      if (last?.section) queueMicrotask(() => followRow(last.key, last.section));
    },
    []
  );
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
        focused.current = { key, index: keys.indexOf(key), section: event.currentTarget.closest(".af-side-section") };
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

// src/ui/panels/bottom/Messages.tsx
var import_jsx_runtime2 = __toESM(require_jsx_runtime(), 1);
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
  if (!messages.length) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(EmptyState, { icon: "message", title: "No agent messages", children: "Messages between the lead and its workers (handoffs, results, questions) appear here." });
  if (!rows.length) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(NothingMatches, { query, onClearFilter });
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("ul", { className: "af-list", ...keys.list, children: shown.map(({ m, type, who }) => {
      const open = Boolean(opened[m.id]);
      const textId = `af-message-${m.id}`;
      const agentId = [m.fromAgentId, m.toAgentId].find((id) => id && state.agents[id]);
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("li", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "af-event-row", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("button", { type: "button", className: "af-list-main message", ...keys.control(m.id), "aria-expanded": open, "aria-controls": open ? textId : void 0, onClick: () => onOpen(m.id, open ? 0 : 1), title: `${who}
${new Date(m.createdAt).toLocaleString()}
${m.type}`, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Chip, { title: m.type, tone: m.type === "worker_done" ? "success" : m.type === "escalation" || m.type === "question" ? "warning" : "accent", children: type }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "who", children: who }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "what", children: m.subject ?? m.body }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "when", children: timeAgo(m.createdAt) })
        ] }) }),
        open ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "af-list-text", id: textId, children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(MessageText, { message: m }),
          agentId ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Button, { size: "sm", ...keys.control(m.id), onClick: () => viewStore.set({ selectedId: agentId }), children: "Go to agent" }) : null
        ] }) : null
      ] }, m.id);
    }) }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(MoreButton, { total: rows.length, limit, onMore, next: () => keys.focusRow(rows[limit].m.id) })
  ] });
}
function MessageText({ message }) {
  const { client } = useApp();
  const [full, setFull] = (0, import_react2.useState)(null);
  const [failed, setFailed] = (0, import_react2.useState)(false);
  const cut = message.body?.endsWith("\u2026") ?? false;
  (0, import_react2.useEffect)(() => {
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
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    message.subject ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("b", { children: message.subject }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { children: full ?? message.body ?? "This message has no more text." }),
    failed ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "af-muted", children: "Couldn\u2019t load the rest of this message." }) : null
  ] });
}

// src/ui/graph/attempts.ts
function currentAgents(state) {
  const agents = Object.values(state.agents);
  const replaced = new Set(agents.map((agent) => agent.retryOfDispatchId));
  return agents.filter((agent) => !agent.dispatchId || !replaced.has(agent.dispatchId));
}

// src/ui/graph/attention.ts
var RECENT_FAILURE_MS = 2 * 60 * 60 * 1e3;
function lastChangeAt(agent) {
  return Math.max(agent.endedAt ?? 0, agent.stateSince ?? 0) || agent.lastSeenAt;
}
var ORDER = { blocked: 0, gate: 1, "failed-task": 2, "failed-agent": 3 };
function attentionItems(state, now) {
  const items = [];
  const recent = (at) => at !== null && now - at <= RECENT_FAILURE_MS;
  const failedTasks = Object.values(state.tasks).filter((task) => task.state === "FAILED" && recent(failedAt(task)) && state.runs[task.runId]?.state === "active");
  const failedWorkers = [];
  for (const agent of currentAgents(state)) {
    const name = agentName(agent, state);
    if (agent.live && agent.state === "blocked") {
      items.push({ kind: "blocked", selectId: agent.id, agentId: agent.id, covers: [agent.id], title: name, detail: "Needs your answer", since: agent.stateSince });
    } else if (agent.state === "failed" && agent.role !== "subagent" && recent(lastChangeAt(agent))) {
      if (failedTasks.some((task) => ranTask(agent, task))) failedWorkers.push(agent);
      else items.push({ kind: "failed-agent", selectId: agent.id, agentId: agent.id, covers: [agent.id], title: name, detail: "Agent failed", since: lastChangeAt(agent) });
    }
  }
  for (const gate of Object.values(state.gates)) {
    if (gate.status !== "pending") continue;
    const task = gate.taskId ? state.tasks[gate.taskId] : void 0;
    items.push({ kind: "gate", selectId: `gate:${gate.id}`, agentId: task?.assigneeAgentId ?? null, covers: [], title: task ? task.displayName ?? task.title : "Decision", detail: gate.question ? `Decision: ${gate.question}` : "Waiting for a decision", since: gate.createdAt });
  }
  for (const task of failedTasks) {
    const workers = failedWorkers.filter((agent) => ranTask(agent, task));
    const worker = workers.find((agent) => agent.id === task.assigneeAgentId) ?? workers[0];
    const title = task.displayName ?? task.title;
    const name = worker ? agentName(worker, state) : title;
    const message = task.result?.message?.split("\n")[0].slice(0, 120);
    const who = name === title ? null : `${name} failed`;
    items.push({ kind: "failed-task", selectId: task.id, agentId: worker?.id ?? task.assigneeAgentId, covers: workers.map((agent) => agent.id), title, detail: message ? `${who ?? "Failed"}: ${message}` : who ?? "Task failed", since: failedAt(task) });
  }
  return items.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (b.since ?? 0) - (a.since ?? 0));
}
function nextAttention(items, openId) {
  const at = items.findIndex((item2) => isAbout(item2, openId));
  const next = items[(at + 1) % items.length];
  return !next || isAbout(next, openId) ? null : next;
}
var isAbout = (item2, id) => item2.selectId === id || item2.covers.includes(id ?? "");
var failedAt = (task) => task.completedAt ?? task.createdAt;
var ranTask = (agent, task) => agent.taskId === task.id || agent.id === task.assigneeAgentId;

// src/ui/panels/explorer-data.ts
var import_react3 = __toESM(require_react(), 1);

// src/ui/graph/agent-facts.ts
function agentFacts(agent, state, resolver) {
  const name = agentName(agent, state);
  const task = state.tasks[agent.taskId ?? ""];
  return { name, ...placeAndModel(agent, state, resolver), text: searchText(agent, state, resolver, [name, agent.description, agent.subagentType, task?.title, task?.displayName]) };
}
function placeAndModel(agent, state, resolver) {
  const project = projectOf(agent, state, resolver);
  return {
    project: { key: project.key, name: project.name },
    print: { kind: kindWorthPrinting(agent?.agent ?? null), project: project.path || project.source === "rule" ? project.name : null, model: shortModel(agent?.model ?? null) }
  };
}
function searchText(agent, state, resolver, names) {
  return [...names, projectOf(agent, state, resolver).name, agent?.branch, agent?.model, shortModel(agent?.model ?? null), agent?.account?.label, agent?.agent && agentKindLabel(agent.agent)].filter(Boolean).join("\n").toLowerCase();
}
function matchesWords(text, query) {
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
function projectOf(agent, state, resolver) {
  const place = agent && !agent.worktreePath && !agent.projectId && agent.parentId ? state.agents[agent.parentId] : agent;
  return resolver.resolve(place?.worktreePath, place?.repoRoot, place?.projectId);
}

// src/ui/graph/finished.ts
var OUTCOMES = [
  { id: "done", word: "done", status: "done" },
  { id: "failed", word: "failed", status: "failed" },
  { id: "stopped", word: "stopped", status: "cancelled" },
  { id: "ended", word: "ended", status: "unknown" }
];
var REPLY_PAUSE_MS = 5 * 60 * 1e3;
var LOST_SUBAGENT_MS = 60 * 1e3;
var ABANDONED_MS = 3 * 24 * 60 * 60 * 1e3;
function finishedAgents(state, now, keepId = null) {
  const finished = /* @__PURE__ */ new Map();
  const open = [keepId];
  for (const agent of Object.values(state.agents)) {
    const info = ended(agent, state, now);
    if (info) finished.set(agent.id, info);
    else if (agent.role !== "lead") open.push(agent.id);
  }
  const seen = /* @__PURE__ */ new Set();
  for (const id of open) {
    let agent = id ? state.agents[id] : void 0;
    while (agent && !seen.has(agent.id)) {
      seen.add(agent.id);
      finished.delete(agent.id);
      agent = agent.parentId ? state.agents[agent.parentId] : void 0;
    }
  }
  return finished;
}
function ended(agent, state, now) {
  if (agent.role === "lead" || agent.live) return null;
  const at = workEndedAt(agent, state);
  if (at === null) return abandoned(agent, state, now);
  const quiet = now - at;
  if (agent.role === "subagent") {
    if (agent.state === "unknown" && quiet < LOST_SUBAGENT_MS) return null;
  } else if (quiet < REPLY_PAUSE_MS || hasFailed(agent) && quiet <= RECENT_FAILURE_MS) return null;
  if (agent.attempt !== "over" && (agent.state === "blocked" || agent.state === "waiting") && now - agent.lastSeenAt <= RECENT_FAILURE_MS) return null;
  return { at, outcome: agentOutcome(agent) };
}
function workEndedAt(agent, state) {
  const at = lastChangeAt(agent);
  const task = agent.role === "worker" && (agent.attempt ?? "open") === "open" ? state.tasks[agent.taskId ?? ""] : void 0;
  if (!task) return at;
  const run = state.runs[task.runId];
  if (isFinished(taskStatus(task)) || run?.state === "completed" || run?.state === "failed") return Math.max(at, task.completedAt ?? 0);
  return null;
}
function abandoned(agent, state, now) {
  if (!Number.isFinite(now)) return null;
  const signs = [agent.stateSince, agent.endedAt, agent.startedAt, state.tasks[agent.taskId ?? ""]?.createdAt];
  const latest = () => Math.max(...signs.map((at2) => at2 ?? 0));
  if (now - latest() < ABANDONED_MS) return null;
  for (const message of state.messages) if (message.fromAgentId === agent.id || message.toAgentId === agent.id) signs.push(message.createdAt);
  for (const call of state.toolCalls) if (call.agentId === agent.id) signs.push(call.at);
  for (const helper of Object.values(state.agents)) if (helper.parentId === agent.id) signs.push(lastChangeAt(helper));
  const at = latest();
  return at > 0 && now - at >= ABANDONED_MS ? { at, outcome: "ended" } : null;
}
var hasFailed = (agent) => agent.state === "failed" || agent.attempt === "failed";
function agentOutcome(agent) {
  if (hasFailed(agent)) return "failed";
  if (agent.outcome === "cancellation" || agent.outcome === "aborted") return "stopped";
  return agent.state === "done" ? "done" : "ended";
}
function finishedTask(task, run, now) {
  const status = taskStatus(task);
  if (!isFinished(status)) return null;
  const at = task.completedAt ?? run?.endedAt ?? task.createdAt ?? now;
  if (status === "failed" && run?.state === "active" && now - at <= RECENT_FAILURE_MS) return null;
  return { at, outcome: status === "failed" ? "failed" : status === "cancelled" ? "stopped" : "done" };
}
var OLD_RUN_MS = 2 * 60 * 60 * 1e3;
function oldRuns(state, now, keepId = null, finished = finishedAgents(state, now, keepId)) {
  const old = /* @__PURE__ */ new Set();
  for (const run of Object.values(state.runs)) {
    if ((run.state === "completed" || run.state === "failed") && run.endedAt !== null && now - run.endedAt > OLD_RUN_MS) old.add(run.id);
  }
  for (const agent of Object.values(state.agents)) if (agent.runId && agent.role !== "lead" && !finished.has(agent.id)) old.delete(agent.runId);
  const kept = keepId ? (state.agents[keepId] ?? state.tasks[keepId])?.runId : null;
  if (kept) old.delete(kept);
  return old;
}
var FINISHED_GROUP_MIN = 2;
var FINISHED_CARD = "finished:";
var finishedCardId = (parentNodeId) => `${FINISHED_CARD}${parentNodeId}`;
function outcomeSummary(items) {
  const counts = /* @__PURE__ */ new Map();
  for (const { outcome } of items) counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
  return OUTCOMES.filter(({ id }) => counts.has(id)).map(({ id, word }) => `${counts.get(id)} ${word}`).join(" \xB7 ");
}

// src/ui/graph/finished-items.ts
function agentItems(agents, finished, state) {
  const resolver = new ProjectResolver(state);
  const items = [];
  for (const agent of agents) {
    const info = finished.get(agent.id);
    if (info) items.push(item(agent.id, agentName(agent, state), agent, info, state, resolver, [agent.description, agent.subagentType]));
  }
  return items.sort((a, b) => b.at - a.at);
}
function taskItems(tasks, state) {
  const resolver = new ProjectResolver(state);
  return [...tasks].map(([task, info]) => item(task.id, task.displayName ?? task.title, task.assigneeAgentId ? state.agents[task.assigneeAgentId] : void 0, info, state, resolver, [task.title])).sort((a, b) => b.at - a.at);
}
function item(id, name, agent, info, state, resolver, more) {
  const { project, print } = placeAndModel(agent, state, resolver);
  const parent = agent?.role === "subagent" && agent.parentId ? state.agents[agent.parentId] : void 0;
  return {
    id,
    name,
    detail: [print.kind, print.project, print.model].filter(Boolean).join(" \xB7 "),
    agentKind: agent?.agent ?? null,
    project,
    parent: parent ? { id: parent.id, name: agentName(parent, state), agentKind: parent.agent } : null,
    outcome: info.outcome,
    at: info.at,
    text: searchText(agent, state, resolver, [name, ...more])
  };
}
var HOUR_MS = 60 * 60 * 1e3;
function filterFinished(items, { query = "", projectKey = "all", time = "any", result = "any" }, now) {
  const since = time === "hour" ? now - HOUR_MS : time === "today" ? startOfDay(now) : time === "3days" ? now - 72 * HOUR_MS : -Infinity;
  return items.filter(
    (row) => row.at >= since && (projectKey === "all" || row.project.key === projectKey) && (result === "any" || (result === "other" ? row.outcome === "stopped" || row.outcome === "ended" : row.outcome === result)) && matchesWords(row.text, query)
  );
}
var isBundle = (row) => "items" in row;
function bundleSubagents(items) {
  const byParent = /* @__PURE__ */ new Map();
  for (const row of items) if (row.parent) byParent.set(row.parent.id, [...byParent.get(row.parent.id) ?? [], row]);
  return items.flatMap((row) => {
    const siblings = row.parent ? byParent.get(row.parent.id) : [];
    if (siblings.length < 2) return [row];
    return siblings[0] === row ? [{ id: `subagents-of:${row.parent.id}`, parent: row.parent, at: row.at, items: siblings }] : [];
  });
}
function groupByTime(items, now) {
  const today = startOfDay(now);
  const yesterday = startOfDay(today - 1);
  const groups = [];
  for (const row of items) {
    const title = row.at > now - HOUR_MS ? "Last hour" : row.at >= today ? "Earlier today" : row.at >= yesterday ? "Yesterday" : "Older";
    const last = groups[groups.length - 1];
    if (last?.title === title) last.items.push(row);
    else groups.push({ title, items: [row] });
  }
  return groups;
}
function startOfDay(ts) {
  return new Date(ts).setHours(0, 0, 0, 0);
}

// src/ui/graph/activity.ts
var ACTIVE_WINDOW_MS = 15e3;
function buildActivity(events, now) {
  const pairs = /* @__PURE__ */ new Map();
  const touched = /* @__PURE__ */ new Map();
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (now - event.ts > ACTIVE_WINDOW_MS || event.ts > now + 5e3) continue;
    touched.set(event.entityId, Math.max(touched.get(event.entityId) ?? 0, event.seq));
    if (event.targetId) {
      touched.set(event.targetId, Math.max(touched.get(event.targetId) ?? 0, event.seq));
      pairs.set(`${event.entityId}\u2192${event.targetId}`, Math.max(pairs.get(`${event.entityId}\u2192${event.targetId}`) ?? 0, event.seq));
      pairs.set(`${event.targetId}\u2192${event.entityId}`, Math.max(pairs.get(`${event.targetId}\u2192${event.entityId}`) ?? 0, event.seq));
    }
  }
  return { pairs, touched };
}
function pairActivity(index, a, b) {
  return index.pairs.get(`${a}\u2192${b}`) ?? 0;
}

// src/ui/graph/node-data.ts
function agentNode(agent, state, extra = {}) {
  const kind = agent.role === "lead" ? "lead" : agent.role === "subagent" ? "subagent" : "agent";
  const chips = [];
  const details = agentDetails(agent);
  if (agent.failureCount > 0) chips.push({ label: `${agent.failureCount} failure${agent.failureCount > 1 ? "s" : ""}`, tone: "danger" });
  const workingSubagents = agent.live || agent.role === "subagent" ? 0 : liveSubagentsOf(agent.id, state);
  if (workingSubagents) chips.push({ label: `${workingSubagents} sub-agent${workingSubagents > 1 ? "s" : ""} working`, tone: "accent", title: "Its own reply is finished; sub-agents it started are still working" });
  const task = agent.taskId ? state.tasks[agent.taskId] : void 0;
  const title = cardTitle(agent, state);
  const subtitle = kind === "lead" ? state.runs[agent.runId ?? ""]?.objective ?? agent.description : kind === "subagent" ? distinct(title, subagentTypeWorthPrinting(agent)) : distinct(title, task?.displayName, task?.title, agent.description, ownName(agent, state));
  return {
    id: agent.id,
    type: kind,
    position: { x: 0, y: 0 },
    data: {
      kind,
      title,
      subtitle: subtitle ?? null,
      status: workingSubagents ? "running" : kind === "lead" ? leadStatus(agent, state) : agentStatus(agent),
      entity: { type: "agent", id: agent.id },
      live: agent.live,
      chips,
      details,
      // The status and the time are read together, "Waiting 6m", as in the lists. A finished one shows how long it ran.
      since: agent.live ? agent.stateSince ?? agent.startedAt : agent.startedAt,
      until: agent.live ? null : agent.endedAt,
      tokens: agent.tokens,
      progress: kind === "lead" ? runProgress(agent.runId, state) : null,
      childCount: 0,
      collapsible: false,
      collapsed: false,
      // Only a real reason; the status line already says "Failed".
      error: agent.state === "failed" && agent.outcome && !/^fail(ed|ure)?$/i.test(agent.outcome) ? agent.outcome : null,
      highlighted: false,
      dimmed: false,
      agentKind: agent.agent,
      ...extra
    }
  };
}
function taskNode(task, state, extra = {}) {
  const kind = task.kind === "review" ? "review" : task.kind === "test" ? "test" : "task";
  const owner = task.assigneeAgentId ? state.agents[task.assigneeAgentId] : void 0;
  const chips = [];
  const details = owner ? [{ icon: "agent", text: modelText(owner) ?? agentKindLabel(owner.agent), title: `Owner: ${agentName(owner, state)} (${[agentKindLabel(owner.agent), owner.model].filter(Boolean).join(", ")})` }] : [];
  if (owner?.branch) details.push({ icon: "branch", text: owner.branch, title: `Branch: ${owner.branch}`, mono: true });
  if (task.kind === "merge") chips.push({ label: "merge", tone: "muted", title: "Kind inferred from the title" });
  if (task.kind === "plan") chips.push({ label: "plan", tone: "muted", title: "Kind inferred from the title" });
  if (task.retryCount > 0) chips.push({ label: `retry \xD7${task.retryCount}`, tone: "warning" });
  if (task.deps.length) chips.push({ label: `after ${task.deps.length} task${task.deps.length > 1 ? "s" : ""}`, tone: "muted", title: `Starts after: ${task.deps.map((id) => state.tasks[id]?.displayName ?? state.tasks[id]?.title ?? id).join(", ")}` });
  return {
    id: task.id,
    type: kind,
    position: { x: 0, y: 0 },
    data: {
      kind,
      title: task.displayName ?? task.title,
      subtitle: task.displayName ? task.title : null,
      status: taskStanding(task, state).status,
      entity: { type: "task", id: task.id },
      live: Boolean(owner?.live),
      asksYou: taskAsksYou(task, state),
      chips,
      details,
      since: owner?.startedAt ?? task.createdAt,
      until: task.completedAt,
      tokens: owner?.tokens ?? null,
      progress: null,
      childCount: 0,
      collapsible: false,
      collapsed: false,
      error: task.state === "FAILED" ? task.result?.message ?? null : null,
      highlighted: false,
      dimmed: false,
      taskState: task.state,
      agentKind: owner?.agent ?? null,
      ...extra
    }
  };
}
function worktreeNode(id, path, worktree, status) {
  const name = worktree?.name ?? path.split("/").filter(Boolean).pop() ?? path;
  return {
    id,
    type: "worktree",
    position: { x: 0, y: 0 },
    data: {
      kind: "worktree",
      title: name,
      subtitle: worktree?.branch ?? null,
      status,
      entity: { type: "worktree", id: worktree?.id ?? path },
      live: false,
      chips: worktree?.project ? [{ label: worktree.project, tone: "muted" }] : [],
      since: null,
      until: null,
      tokens: null,
      progress: null,
      childCount: 0,
      collapsible: false,
      collapsed: false,
      error: null,
      highlighted: false,
      dimmed: false,
      path
    }
  };
}
function groupNode(id, kind, title, subtitle, status, extra = {}) {
  return {
    id,
    type: kind,
    position: { x: 0, y: 0 },
    data: {
      kind,
      title,
      subtitle,
      status,
      entity: { type: "team", id },
      live: false,
      chips: [],
      since: null,
      until: null,
      tokens: null,
      progress: null,
      childCount: 0,
      collapsible: true,
      collapsed: false,
      error: null,
      highlighted: false,
      dimmed: false,
      ...extra
    }
  };
}
function finishedNode(id, title, items, foldedIds, collapsed) {
  const has = (outcome) => items.some((item2) => item2.outcome === outcome);
  const status = has("failed") ? "failed" : OUTCOMES.find((o) => has(o.id))?.status ?? "done";
  return groupNode(id, "team", title, outcomeSummary(items), status, { childCount: items.length, collapsed, groupKind: "finished", foldedIds });
}
function agentDetails(agent) {
  const details = [];
  const model = modelText(agent);
  if (model) details.push({ icon: "model", text: model, title: [agentKindLabel(agent.agent), agent.model, agent.effort && `effort ${agent.effort}`].filter(Boolean).join(", ") });
  if (agent.branch) details.push({ icon: "branch", text: agent.branch, title: `Branch: ${agent.branch}`, mono: true });
  if (agent.account?.label) details.push({ icon: "account", text: agent.account.label, title: `Account (${agent.account.source === "session-file" ? "from session file" : agent.account.source})` });
  return details;
}
function modelText(agent) {
  const model = shortModel(agent.model);
  const effort = agent.effort && (model ? agent.effort : `${agent.effort} effort`);
  return [kindWorthPrinting(agent.agent), model, effort].filter(Boolean).join(" \xB7 ") || null;
}
function edge(source, target, category, status, activity, liveTarget, label = null) {
  const pulse = pairActivity(activity, source, target);
  return {
    id: `${category}:${source}->${target}`,
    source,
    target,
    type: "flow",
    data: { category, status, active: isAnimatedStatus(status) && liveTarget || pulse > 0, pulseKey: pulse, label }
  };
}
function aggregateStatus(statuses) {
  const order = ["failed", "blocked", "running", "review", "testing", "waiting", "ready", "unknown", "idle", "cancelled", "done"];
  for (const status of order) if (statuses.includes(status)) return status;
  return "unknown";
}
function distinct(title, ...values) {
  for (const value of values) if (value && value.trim() && value.trim() !== title.trim()) return value;
  return null;
}
function liveSubagentsOf(agentId, state) {
  let count = 0;
  for (const other of Object.values(state.agents)) if (other.role === "subagent" && other.parentId === agentId && other.live) count++;
  return count;
}
function leadStatus(agent, state) {
  const run = agent.runId ? state.runs[agent.runId] : void 0;
  if (agent.live) return agentStatus(agent);
  if (!run) return "unknown";
  return run.state === "active" ? "running" : run.state === "completed" ? "done" : run.state === "failed" ? "failed" : "idle";
}
function runProgress(runId, state) {
  if (!runId) return null;
  const tasks = Object.values(state.tasks).filter((task) => task.runId === runId);
  if (!tasks.length) return null;
  return { done: tasks.filter((task) => ["DONE", "MERGED", "APPROVED", "CANCELLED"].includes(task.state)).length, total: tasks.length };
}

// src/ui/graph/agent-groups.ts
function agentGroups(state, { search, runId, projectKey, now, replay = false }) {
  const resolver = new ProjectResolver(state);
  const needed = replay ? [] : attentionItems(state, now);
  const attention = attentionRows(needed, state, resolver, search);
  const inAttention = new Set(needed.flatMap((item2) => item2.covers));
  const finished = finishedAgents(state, replay ? Infinity : now);
  const shown = currentAgents(state).filter((agent) => !inAttention.has(agent.id) && (runId === "all" || (agent.runId ?? rootOf(agent, state).runId) === runId));
  const facts = new Map(shown.map((agent) => [agent.id, agentFacts(agent, state, resolver)]));
  const matching = shown.filter((agent) => {
    const { project, text } = facts.get(agent.id);
    return (projectKey === "all" || project.key === projectKey) && matchesWords(text, search);
  });
  const busy = busyAgents(state);
  const rowOf2 = (agent) => {
    const { name, print } = facts.get(agent.id);
    return { id: agent.id, agentKind: agent.agent, status: busy.has(agent.id) ? "running" : agent.role === "lead" ? leadStatus(agent, state) : agentStatus(agent), name, print, effort: agent.effort, since: agent.stateSince ?? agent.startedAt ?? agent.lastSeenAt, subagents: [] };
  };
  const active = matching.filter((agent) => !finished.has(agent.id) && (agent.role !== "lead" || state.runs[agent.runId ?? ""]?.state === "active")).sort(byRunThenStart(state));
  const rows = new Map(active.map((agent) => [agent.id, rowOf2(agent)]));
  const top = [];
  const nested = { working: 0, waiting: 0 };
  for (const agent of active) {
    const row = rows.get(agent.id);
    const parent = search.trim() || agent.role !== "subagent" ? void 0 : rows.get(rootOf(agent, state).id);
    if (!parent || parent === row) {
      top.push(row);
      continue;
    }
    parent.subagents.push(row);
    nested[parent.status === "running" ? "working" : "waiting"]++;
  }
  const working = top.filter((row) => row.status === "running");
  const waiting = top.filter((row) => row.status !== "running");
  const done = agentItems(matching, finished, state);
  return { needYou: needed.length, attention, working, waiting, finished: done, counts: { attention: attention.length, working: working.length + nested.working, waiting: waiting.length + nested.waiting, finished: done.length } };
}
function attentionRows(items, state, resolver, search) {
  return items.flatMap((item2) => {
    const agent = state.agents[item2.agentId ?? ""];
    const names = [item2.agentId ?? "", ...item2.covers].flatMap((id) => state.agents[id] ? agentName(state.agents[id], state) : []);
    if (!matchesWords(searchText(agent, state, resolver, [item2.title, item2.detail, ...names]), search)) return [];
    return [{ item: item2, agentKind: agent?.agent ?? null }];
  });
}
function busyAgents(state) {
  const busy = /* @__PURE__ */ new Set();
  for (const agent of Object.values(state.agents)) {
    if (!agent.live || agent.state !== "working") continue;
    for (let at = agent; at && !busy.has(at.id); at = at.parentId ? state.agents[at.parentId] : void 0) busy.add(at.id);
    if (agent.runId) busy.add(`lead:${agent.runId}`);
  }
  return busy;
}
function rootOf(agent, state) {
  let at = agent;
  for (let steps = 0; at.role === "subagent" && at.parentId && state.agents[at.parentId] && steps < 20; steps++) at = state.agents[at.parentId];
  return at;
}
function byRunThenStart(state) {
  const runStart = (agent) => (agent.runId ? state.runs[agent.runId]?.startedAt : null) ?? agent.startedAt ?? 0;
  return (a, b) => runStart(b) - runStart(a) || (a.runId ?? "").localeCompare(b.runId ?? "") || Number(b.role === "lead") - Number(a.role === "lead") || (a.startedAt ?? 0) - (b.startedAt ?? 0) || a.id.localeCompare(b.id);
}

// src/ui/graph/visibility.ts
var STANDALONE_STALE_MS = 2 * 60 * 60 * 1e3;
var ACTIVE_STATES = /* @__PURE__ */ new Set(["working", "waiting", "blocked"]);
function isActiveAgent(agent) {
  return agent.live && ACTIVE_STATES.has(agent.state);
}
function visibleAgents(state, filters, now, finished = null, keepId = null) {
  if (filters.activeOnly) return activeAgentsWithAncestors(state, filters, keepId);
  const old = finished && filters.runId === "all" ? oldRuns(state, now, keepId, finished) : null;
  const shown = currentAgents(state).filter((agent) => {
    if (filters.runId !== "all" && agent.runId !== filters.runId) return false;
    if (agent.runId && old?.has(agent.runId)) return false;
    const status = agentStatus(agent);
    if (!filters.showFinished && agent.role !== "lead" && isFinished(status) && status !== "failed") return false;
    if (agent.role === "agent" && !agent.runId && !agent.live) {
      if (!filters.showIdle) return false;
      if (now - agent.lastSeenAt > STANDALONE_STALE_MS && (!finished || finished.has(agent.id))) return false;
    }
    if (agent.role === "lead" && filters.runId === "all" && !filters.showFinished) {
      const run = state.runs[agent.runId ?? ""];
      if (run && run.state !== "active") return false;
    }
    return true;
  });
  if (!finished) return shown;
  const ids = new Set(shown.map((agent) => agent.id));
  const stays = (agent, depth = 0) => {
    if (!ids.has(agent.id) || depth > 20) return false;
    const end = agent.role === "subagent" ? finished.get(agent.id) : void 0;
    if (!end || now - end.at <= STANDALONE_STALE_MS) return true;
    const parent = agent.parentId ? state.agents[agent.parentId] : void 0;
    return Boolean(parent && stays(parent, depth + 1));
  };
  return shown.filter((agent) => stays(agent));
}
function activeAgentsWithAncestors(state, filters, keepId) {
  const keep = /* @__PURE__ */ new Map();
  for (const agent of Object.values(state.agents)) {
    if (!isActiveAgent(agent) && agent.id !== keepId || agent.role === "lead") continue;
    if (filters.runId !== "all" && agent.runId !== filters.runId) continue;
    let cursor = agent;
    while (cursor && !keep.has(cursor.id)) {
      keep.set(cursor.id, cursor);
      cursor = cursor.parentId ? state.agents[cursor.parentId] : void 0;
    }
    const lead = agent.runId ? state.agents[`lead:${agent.runId}`] : void 0;
    if (lead) keep.set(lead.id, lead);
  }
  return [...keep.values()];
}
var ACTIVE_TASK_STATES = /* @__PURE__ */ new Set(["RUNNING", "REVIEW", "TESTING", "BLOCKED", "RETRYING"]);
function visibleTasks(state, filters, keepId = null) {
  return Object.values(state.tasks).filter((task) => {
    if (filters.runId !== "all" && task.runId !== filters.runId) return false;
    if (task.id === keepId) return true;
    if (filters.activeOnly) {
      const owner = task.assigneeAgentId ? state.agents[task.assigneeAgentId] : void 0;
      return ACTIVE_TASK_STATES.has(task.state) || Boolean(owner && isActiveAgent(owner));
    }
    if (!filters.showFinished) {
      const status = taskStatus(task);
      if (isFinished(status) && status !== "failed") return false;
    }
    return true;
  });
}
function matchesSearch(search, ...values) {
  return search.trim() !== "" && matchesWords(values.filter(Boolean).join("\n").toLowerCase(), search);
}

// src/ui/panels/explorer-data.ts
var SECTIONS = [
  { id: "attention", title: "Needs you", icon: "alert" },
  { id: "working", title: "Working", icon: "play" },
  { id: "waiting", title: "Waiting", icon: "history" },
  { id: "finished", title: "Finished", icon: "check" },
  { id: "projects", title: "Projects", icon: "folder" },
  { id: "runs", title: "Runs", icon: "flow" },
  { id: "tasks", title: "Tasks", icon: "task" },
  { id: "resources", title: "Accounts and models", icon: "account" }
];
var sectionTitle = (id) => SECTIONS.find((section) => section.id === id).title;
function useAgentGroups() {
  const { state, mode } = useFlowView();
  const { search, runId, projectKey } = useViewState().filters;
  const now = useNow(true, 3e4);
  return (0, import_react3.useMemo)(() => agentGroups(state, { search, runId, projectKey, now, replay: mode === "replay" }), [state, search, runId, projectKey, now, mode]);
}
function useBoardLists() {
  const { state } = useFlowView();
  const { filters } = useViewState();
  const projects = useProjectList();
  return (0, import_react3.useMemo)(() => {
    const found = (...names) => matchesWords(names.join("\n").toLowerCase(), filters.search.trim());
    return {
      projects: projects.filter((p) => found(p.name)),
      runs: Object.values(state.runs).filter((run) => found(run.objective)).sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || (b.startedAt ?? 0) - (a.startedAt ?? 0)),
      tasks: visibleTasks(state, filters).filter((task) => found(task.displayName, task.title)),
      accounts: Object.values(state.accounts),
      models: modelsInUse(state, filters.runId)
    };
  }, [projects, state, filters]);
}
function useSectionFolds() {
  const { viewStore } = useApp();
  const { panels, filters } = useViewState();
  const search = filters.search.trim();
  const [folded, setFolded] = (0, import_react3.useState)({ search: "", ids: [] });
  if (!search) return (id) => ({ open: !isSectionClosed(panels, id), onOpen: (open) => viewStore.setPanels({ closedSections: { ...viewStore.get().panels.closedSections, [id]: !open } }) });
  const ids = folded.search === search ? folded.ids : [];
  return (id) => ({ open: !ids.includes(id), onOpen: (open) => setFolded({ search, ids: open ? ids.filter((x) => x !== id) : [...ids, id] }) });
}
function modelsInUse(state, runId) {
  const count = /* @__PURE__ */ new Map();
  for (const agent of Object.values(state.agents)) if (agent.live && agent.model && (runId === "all" || agent.runId === runId)) count.set(agent.model, (count.get(agent.model) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
function sectionCounts({ counts }, lists) {
  return { ...counts, projects: lists.projects.length, runs: lists.runs.length, tasks: lists.tasks.length, resources: lists.accounts.length + lists.models.length };
}
function setSidebarOpen(viewStore, open) {
  viewStore.setPanels({ left: open });
  requestAnimationFrame(() => document.querySelector(`.af-side.left [aria-label="${open ? "Collapse" : "Expand"} sidebar"]`)?.focus());
}
function showHistory(viewStore, compact) {
  viewStore.set((s) => compact ? { bottomTab: "history", compactView: "activity", selectedId: null } : { bottomTab: "history", panels: { ...s.panels, bottom: true } });
}
function openSection(viewStore, id) {
  viewStore.set((s) => ({ compactView: "agents", panels: { ...s.panels, left: true, closedSections: { ...s.panels.closedSections, [id]: false } } }));
  requestAnimationFrame(() => {
    const section = document.getElementById(`af-section-${id}`);
    section?.scrollIntoView({ block: "start" });
    section?.querySelector("button")?.focus({ preventScroll: true });
  });
}

// src/shared/pricing.ts
var INPUT_SHARE = 0.8;
var PRICES = {
  // Anthropic (first-party API list prices)
  "claude-fable-5-2": { input: 8, output: 40 },
  "claude-mythos-5-2": { input: 8, output: 40 },
  "claude-fable-5-1": { input: 10, output: 50 },
  "claude-mythos-5-1": { input: 10, output: 50 },
  "claude-fable-5": { input: 10, output: 50 },
  "claude-mythos-5": { input: 10, output: 50 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-opus-4-7": { input: 5, output: 25 },
  "claude-opus-4-6": { input: 5, output: 25 },
  "claude-opus-4-5": { input: 5, output: 25 },
  "claude-opus-4-1": { input: 15, output: 75 },
  "claude-opus-4": { input: 15, output: 75 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-sonnet-4-6": { input: 3, output: 15 },
  "claude-sonnet-4-5": { input: 3, output: 15 },
  "claude-sonnet-4": { input: 3, output: 15 },
  "claude-3-7-sonnet": { input: 3, output: 15 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-haiku-4-5": { input: 1, output: 5 },
  "claude-3-5-haiku": { input: 0.8, output: 4 },
  // OpenAI — list prices as last published; entries marked CHECK were not re-verified for 2026-12.
  "gpt-5-2": { input: 1.75, output: 14 },
  // CHECK: price at launch, may have moved
  "gpt-5-1": { input: 1.25, output: 10 },
  "gpt-5-mini": { input: 0.25, output: 2 },
  "gpt-5-nano": { input: 0.05, output: 0.4 },
  "gpt-5-pro": { input: 15, output: 120 },
  "gpt-5": { input: 1.25, output: 10 },
  // also covers gpt-5-codex (same list price)
  "gpt-4-1-mini": { input: 0.4, output: 1.6 },
  "gpt-4-1-nano": { input: 0.1, output: 0.4 },
  "gpt-4-1": { input: 2, output: 8 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4o": { input: 2.5, output: 10 },
  "o4-mini": { input: 1.1, output: 4.4 },
  "o3-pro": { input: 20, output: 80 },
  "o3": { input: 2, output: 8 },
  // Google Gemini — standard tier, prompts up to 200k tokens (longer prompts cost more).
  "gemini-3-pro": { input: 2, output: 12 },
  // CHECK: launch price
  "gemini-3-flash": { input: 0.5, output: 3 },
  // CHECK: unverified
  "gemini-2-5-pro": { input: 1.25, output: 10 },
  "gemini-2-5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2-5-flash": { input: 0.3, output: 2.5 },
  "gemini-2-0-flash": { input: 0.1, output: 0.4 }
};
var FAMILIES = Object.keys(PRICES).sort((a, b) => b.length - a.length);
function normalizeModelId(model) {
  let id = model.trim().toLowerCase();
  id = id.replace(/^(models\/|publishers\/[^/]+\/models\/|[a-z]{2}\.)?anthropic\./, "").replace(/^models\//, "");
  id = id.replace(/\[.*?\]/g, "").replace(/[._]/g, "-");
  id = id.replace(/@\d{8}$/, "").replace(/-\d{8}$/, "").replace(/-(latest|preview)$/, "");
  return id;
}
function priceFor(model) {
  if (!model) return null;
  const id = normalizeModelId(model);
  const family = FAMILIES.find((key) => id === key || id.startsWith(`${key}-`));
  return family ? PRICES[family] : null;
}
function blendedPricePerMillion(model) {
  const price = priceFor(model);
  if (!price) return null;
  return Math.round((price.input * INPUT_SHARE + price.output * (1 - INPUT_SHARE)) * 1e6) / 1e6;
}
function estimateCostUsd(tokens, model) {
  if (tokens == null || !Number.isFinite(tokens) || tokens < 0) return null;
  const perMillion = blendedPricePerMillion(model);
  if (perMillion == null) return null;
  return tokens / 1e6 * perMillion;
}
function formatCostUsd(usd) {
  if (usd < 0.01) return "<$0.01";
  return `~$${usd < 10 ? usd.toFixed(2) : usd < 1e3 ? usd.toFixed(1) : Math.round(usd).toLocaleString("en-US")}`;
}

// src/ui/graph/run-summary.ts
var DONE = /* @__PURE__ */ new Set(["DONE", "MERGED", "APPROVED"]);
var FAILED = /* @__PURE__ */ new Set(["FAILED"]);
var RUNNING = /* @__PURE__ */ new Set(["RUNNING", "REVIEW", "TESTING", "RETRYING"]);
function summarizeRun(state, runId, now) {
  const run = state.runs[runId];
  if (!run) return null;
  const tasks = Object.values(state.tasks).filter((t) => t.runId === runId);
  const agents = Object.values(state.agents).filter((a) => a.runId === runId);
  let tokens = null;
  let costUsd = null;
  let missing = 0;
  const accounts = /* @__PURE__ */ new Set();
  for (const agent of agents) {
    if (agent.tokens == null) missing++;
    else tokens = (tokens ?? 0) + agent.tokens;
    const cost = estimateCostUsd(agent.tokens, agent.model);
    if (cost != null) costUsd = (costUsd ?? 0) + cost;
    const label = agent.account?.label;
    if (label) accounts.add(label);
  }
  const end = run.endedAt ?? (run.state === "active" ? now : null);
  return {
    elapsedMs: run.startedAt != null && end != null ? Math.max(0, end - run.startedAt) : null,
    total: tasks.length || run.taskCount,
    done: tasks.filter((t) => DONE.has(t.state)).length,
    failed: tasks.filter((t) => FAILED.has(t.state)).length,
    running: tasks.filter((t) => RUNNING.has(t.state)).length,
    agents: agents.length,
    tokens,
    tokensPartial: tokens != null && missing > 0,
    costUsd,
    accounts: [...accounts].sort()
  };
}
function formatElapsed(ms) {
  if (ms == null) return null;
  const minutes = Math.floor(ms / 6e4);
  if (minutes < 1) return `${Math.max(1, Math.round(ms / 1e3))}s`;
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export {
  agentName,
  isError,
  isFailureOf,
  messageTypeText,
  timelineEntries,
  entryMatches,
  bucketOf,
  groupTimeline,
  singleRow,
  attentionItems,
  nextAttention,
  isAbout,
  estimateCostUsd,
  formatCostUsd,
  summarizeRun,
  formatElapsed,
  OUTCOMES,
  finishedAgents,
  finishedTask,
  oldRuns,
  FINISHED_GROUP_MIN,
  FINISHED_CARD,
  finishedCardId,
  outcomeSummary,
  agentItems,
  taskItems,
  filterFinished,
  isBundle,
  bundleSubagents,
  groupByTime,
  buildActivity,
  agentNode,
  taskNode,
  worktreeNode,
  groupNode,
  finishedNode,
  edge,
  aggregateStatus,
  isActiveAgent,
  visibleAgents,
  visibleTasks,
  matchesSearch,
  layoutKey,
  ViewStore,
  localStoragePersistence,
  SECTIONS,
  sectionTitle,
  useAgentGroups,
  useBoardLists,
  useSectionFolds,
  sectionCounts,
  setSidebarOpen,
  showHistory,
  openSection,
  useRowKeys,
  PAGE,
  MoreButton,
  NothingMatches,
  LoadingRows,
  messageRows,
  Messages,
  MessageText
};
