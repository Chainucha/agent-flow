// What a person calls an agent, in every list, card, menu and announcement: what it is doing, or the
// label they gave it. Never an id, and never just the kind of AI, because the logo already says that.
import type { AgentRecord, FlowState } from '../../shared/model.ts'
import { agentKindLabel } from './status.ts'

/** The name for lists and sentences. A label from settings comes before the agent's own name, so ten "Backend" agents stay apart. */
export function agentName(agent: AgentRecord, state: FlowState): string {
  const own = ownName(agent, state)
  if (agent.role === 'lead') return own ? `Lead: ${own}` : 'Lead orchestrator'
  const label = roleLabel(agent, state)
  if (label) return own && own !== label ? `${label}: ${own}` : label
  return own ?? unnamed(agent)
}

/** The name on a card, which has a second line for the rest. */
export function cardTitle(agent: AgentRecord, state: FlowState): string {
  if (agent.role === 'lead') return 'Lead orchestrator'
  return roleLabel(agent, state) ?? ownName(agent, state) ?? unnamed(agent)
}

/** What the agent itself is called or asked to do; null when Orca reported nothing that says so. */
export function ownName(agent: AgentRecord, state: FlowState): string | null {
  const first = (...values: (string | null | undefined)[]) => values.find((value) => value?.trim() && !namesOnlyTheKind(value, agent)) ?? null
  if (agent.role === 'lead') return first(state.runs[agent.runId ?? '']?.objective, agent.description)
  // A subagent's description says what it was asked to do. Its task is its parent's, so that is no name for it.
  if (agent.role === 'subagent') return first(agent.description, agent.title, subagentTypeWorthPrinting(agent))
  const task = agent.taskId ? state.tasks[agent.taskId] : undefined
  return first(agent.title, agent.description, task?.displayName, task?.title)
}

/** A subagent's type when it tells something: "Explore" does, "general-purpose" does not. */
export function subagentTypeWorthPrinting(agent: AgentRecord): string | null {
  const type = agent.subagentType?.trim()
  return type && type !== 'general-purpose' && type !== 'workflow-subagent' && !namesOnlyTheKind(type, agent) ? type : null
}

/** The person's label for this model, worker name or kind of agent. Subagents share their parent's kind and model, so they get none. */
export function roleLabel(agent: AgentRecord, state: FlowState): string | null {
  if (agent.role === 'subagent') return null
  const roles = state.labels.agentRoles
  return (agent.model && roles[agent.model]) || (agent.title && roles[agent.title]) || (agent.agent && roles[agent.agent]) || null
}

/** "claude", "Claude Code", "Codex subagent", "Subagent": titles that stand in for a missing name. */
function namesOnlyTheKind(value: string, agent: AgentRecord): boolean {
  const rest = value.trim().toLowerCase().replace(/(^| )(code|cli|agent|subagent)$/, '')
  return rest === '' || rest === agent.agent?.toLowerCase() || rest === agentKindLabel(agent.agent).toLowerCase()
}

function unnamed(agent: AgentRecord): string {
  return agent.role === 'subagent' ? 'Untitled subagent' : 'Untitled agent'
}
