import {
  __toESM,
  agentKindLabel,
  require_react
} from "./chunk-V5FA3QE5.js";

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
var FAILED = /* @__PURE__ */ new Set(["FAILED", "CANCELLED"]);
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
  cardTitle,
  ownName,
  subagentTypeWorthPrinting,
  estimateCostUsd,
  formatCostUsd,
  summarizeRun,
  formatElapsed,
  useRowKeys
};
