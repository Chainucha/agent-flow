// Which agents the hierarchy draws, and which card each one hangs from. The canvas draws from this and
// the Inspector lists from it, so the number on a Finished card always equals the rows in its list.
import type { AgentRecord, FlowState } from '../../shared/model.ts'
import type { Filters } from '../state/view-store.ts'
import { finishedAgents, type Finished } from './finished.ts'
import { visibleAgents } from './visibility.ts'

export type BoardOptions = {
  /** Off in a replay: there nothing is live, so the whole run would count as finished. */
  foldFinished?: boolean
  /** The agent or task a person has open; it stays on the board after it ends. */
  keepId?: string | null
}

export type Members = {
  agents: AgentRecord[]
  finished: ReadonlyMap<string, Finished>
  /** Card id → the agents that hang from it. */
  children: ReadonlyMap<string, AgentRecord[]>
}

export function boardMembers(state: FlowState, filters: Filters, now: number, { foldFinished = true, keepId = null }: BoardOptions = {}): Members {
  const finished = foldFinished ? finishedAgents(state, now, keepId) : null
  const agents = visibleAgents(state, filters, now, finished, keepId)
  const visible = new Set(agents.map((agent) => agent.id))
  const children = new Map<string, AgentRecord[]>()
  for (const agent of agents) {
    const parent = parentNodeId(agent, state, visible)
    if (!parent) continue
    const list = children.get(parent)
    if (list) list.push(agent)
    else children.set(parent, [agent])
  }
  return { agents, finished: finished ?? new Map(), children }
}

/** The finished agents that share the card `finished:<nodeId>`. A Claude workflow run folds into a card of its own. */
export function finishedMembers({ children, finished }: Members, nodeId: string): AgentRecord[] {
  return (children.get(nodeId) ?? []).filter((agent) => finished.has(agent.id) && !(agent.workflowId && agent.parentId === nodeId))
}

/** The card an agent hangs from: another agent, its run's lead or team, or its worktree. Null: not drawn, or on its own. */
export function parentNodeId(agent: AgentRecord, state: FlowState, visible: ReadonlySet<string>): string | null {
  if (agent.role === 'lead') return null
  const parentShown = agent.parentId !== null && visible.has(agent.parentId)
  if (agent.role === 'worker' && agent.runId) {
    const lead = `lead:${agent.runId}`
    if (!visible.has(lead)) return null
    // A worker that coordinates workers of its own.
    if (parentShown && agent.parentId !== lead) return agent.parentId
    const team = teamName(agent, state)
    return team ? `${teamPrefix(agent.runId)}${team}` : lead
  }
  if (agent.role === 'subagent' && parentShown) return agent.parentId
  return `ws:${agent.worktreePath ?? agent.workspaceId ?? 'unknown'}`
}

export const teamPrefix = (runId: string | null) => `team:${runId}:`

/** Team = the person's label for the account, else the account email. Unknown accounts: no team. */
function teamName(agent: AgentRecord, state: FlowState): string | null {
  const account = agent.account
  if (!account) return null
  const labels = state.labels.accountTeams
  return (account.accountId && labels[account.accountId]) || account.label || null
}
