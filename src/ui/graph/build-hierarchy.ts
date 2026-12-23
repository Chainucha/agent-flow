// Mode A: who works for whom. Lead → teams (by account label) → agents → subagents.
// Standalone agents (not in a Run) group under their worktree.
import type { AgentRecord, FlowState } from '../../shared/model.ts'
import type { ViewState } from '../state/view-store.ts'
import type { ActivityIndex } from './activity.ts'
import { agentName } from './agent-name.ts'
import { FINISHED_GROUP_MIN, finishedCardId } from './finished.ts'
import { boardMembers, finishedMembers, teamPrefix, type BoardOptions } from './members.ts'
import { agentNode, aggregateStatus, edge, finishedNode, groupNode } from './node-data.ts'
import { agentKindLabel, agentStatus } from './status.ts'
import type { FlowEdge, FlowNode, Graph } from './types.ts'
import { matchesSearch } from './visibility.ts'

export function buildHierarchy(state: FlowState, view: ViewState, activity: ActivityIndex, now: number, options: BoardOptions = {}): Graph {
  const nodes: FlowNode[] = []
  const edges: FlowEdge[] = []
  const members = boardMembers(state, view.filters, now, options)
  const { agents, finished, children } = members
  const search = view.filters.search

  const addAgent = (agent: AgentRecord, parentId: string, parentLive = true) => {
    const kids = children.get(agent.id) ?? []
    const collapsed = Boolean(view.collapsed[agent.id])
    const node = agentNode(agent, state, { childCount: kids.length, collapsible: kids.length > 0, collapsed })
    decorate(node, search, agent.title, agent.description, agent.model, agent.account?.label, agent.branch, agent.agent, agentKindLabel(agent.agent), agent.subagentType)
    nodes.push(node)
    edges.push(edge(parentId, agent.id, agent.role === 'subagent' ? 'hierarchy' : 'assignment', agentStatus(agent), activity, agent.live && parentLive))
    if (!collapsed) addChildren(agent.id, agent.live)
  }

  /** A match inside a closed card would stay hidden, so the card itself lights up. */
  const hiddenText = (hidden: AgentRecord[]) => hidden.flatMap((agent) => [agentName(agent, state), agent.description, agent.model, agent.branch])

  /**
   * Everything that hangs from one card. Two or more finished agents share a "Finished (N)" card, so active
   * work stays readable. Subagents of one Claude Workflow run (Review → Verify…) share a card of their own.
   */
  const addChildren = (parentId: string, parentLive = true) => {
    const folded = finishedMembers(members, parentId)
    const fold = folded.length >= FINISHED_GROUP_MIN ? new Set(folded) : null
    const runs = new Map<string, AgentRecord[]>()
    for (const kid of children.get(parentId) ?? []) {
      if (fold?.has(kid)) continue
      if (kid.workflowId && kid.parentId === parentId) push(runs, kid.workflowId, kid)
      else addAgent(kid, parentId, parentLive)
    }
    for (const [workflowId, run] of runs) {
      const groupId = `workflow:${parentId}:${workflowId}`
      const ordered = orderByPhase(run)
      const live = ordered.some((member) => member.live)
      // A finished run folds to one card by itself, so it never joins the "Finished (N)" group.
      const collapsed = isCollapsed(view, groupId, !live)
      const group = groupNode(groupId, 'team', `Workflow ${workflowId.slice(0, 8)}`, phaseSummary(ordered), aggregateStatus(ordered.map(agentStatus)), { childCount: ordered.length, collapsed, live, groupKind: 'workflow' })
      decorate(group, search, workflowId, ...ordered.map((member) => member.workflowPhase))
      nodes.push(group)
      edges.push(edge(parentId, groupId, 'hierarchy', group.data.status, activity, live && parentLive))
      if (!collapsed) for (const member of ordered) addAgent(member, groupId, live)
    }
    if (!fold) return
    const groupId = finishedCardId(parentId)
    const collapsed = isCollapsed(view, groupId, true)
    const infos = folded.map((agent) => finished.get(agent.id)!)
    const group = finishedNode(groupId, `Finished (${folded.length})`, infos, folded.map((agent) => agent.id), collapsed)
    decorate(group, search, ...hiddenText(folded))
    nodes.push(group)
    edges.push(edge(parentId, groupId, 'hierarchy', 'done', activity, false))
    if (!collapsed) for (const agent of folded) addAgent(agent, groupId)
  }

  // Runs: Lead → (team) → workers.
  for (const lead of agents.filter((agent) => agent.role === 'lead')) {
    const workers = agents.filter((agent) => agent.role === 'worker' && agent.runId === lead.runId)
    const leadCollapsed = isCollapsed(view, lead.id, !view.filters.activeOnly && state.runs[lead.runId ?? '']?.state !== 'active' && view.filters.runId === 'all')
    const leadNode = agentNode(lead, state, { childCount: workers.length, collapsible: workers.length > 0, collapsed: leadCollapsed })
    decorate(leadNode, search, lead.description, state.runs[lead.runId ?? '']?.objective)
    nodes.push(leadNode)
    if (leadCollapsed) continue
    // The lead's own subagents (a coordinator can delegate too), and workers with no known account.
    addChildren(lead.id, lead.live)
    const prefix = teamPrefix(lead.runId)
    for (const [teamId, team] of children) {
      if (!teamId.startsWith(prefix)) continue
      const name = teamId.slice(prefix.length)
      const collapsed = Boolean(view.collapsed[teamId])
      const teamNode = groupNode(teamId, 'team', name, teamSummary(name, team), aggregateStatus(team.map(agentStatus)), {
        childCount: team.length,
        collapsed,
        live: team.some((member) => member.live)
      })
      decorate(teamNode, search, name)
      nodes.push(teamNode)
      edges.push(edge(lead.id, teamId, 'hierarchy', teamNode.data.status, activity, teamNode.data.live))
      if (!collapsed) addChildren(teamId)
    }
  }

  // Agents outside any Run, grouped by worktree.
  for (const [groupId, group] of children) {
    if (!groupId.startsWith('ws:')) continue
    const key = groupId.slice(3)
    const worktree = Object.values(state.worktrees).find((w) => w.path === key || w.id === key)
    // Nothing left but finished agents: it starts closed.
    const collapsed = isCollapsed(view, groupId, group.every((member) => finished.has(member.id)))
    const node = groupNode(groupId, 'team', worktree?.name ?? (key === 'unknown' ? 'Unattributed agents' : key.split('/').pop() ?? key), worktree?.branch ?? 'Agents outside an orchestration run', aggregateStatus(group.map(agentStatus)), {
      childCount: group.length,
      collapsed,
      live: group.some((member) => member.live),
      groupKind: 'workspace'
    })
    decorate(node, search, worktree?.name, worktree?.branch, key, ...(collapsed ? hiddenText(group) : []))
    nodes.push(node)
    if (!collapsed) addChildren(groupId)
  }

  // Verified agent-to-agent communication (orchestration messages), shown while recent.
  const shown = new Set(nodes.map((node) => node.id))
  for (const message of state.messages.slice(-80)) {
    if (!message.fromAgentId || !message.toAgentId || !shown.has(message.fromAgentId) || !shown.has(message.toAgentId)) continue
    if (now - message.createdAt > 60_000) continue
    const e = edge(message.fromAgentId, message.toAgentId, 'message', 'running', activity, false, message.type)
    e.id = `message:${message.id}`
    if (!edges.some((existing) => existing.id === e.id)) edges.push(e)
  }
  return { nodes, edges }
}

/** "4 agents", then the account when the person's label hides it. The count comes first: a long email is what gets cut. */
function teamSummary(team: string, members: AgentRecord[]): string {
  const account = members[0]?.account?.label
  return `${members.length} agent${members.length === 1 ? '' : 's'}${account && account !== team ? ` · ${account}` : ''}`
}

/** Members by phase in order of first appearance (by start time), then by start time within a phase. */
function orderByPhase(members: AgentRecord[]): AgentRecord[] {
  const byStart = [...members].sort((a, b) => (a.startedAt ?? Infinity) - (b.startedAt ?? Infinity))
  const phases = phaseOrder(byStart)
  return byStart.sort((a, b) => phases.indexOf(phaseOf(a)) - phases.indexOf(phaseOf(b)))
}

/** "Review 4 · Verify 2": phase counts in first-appearance order. */
function phaseSummary(ordered: AgentRecord[]): string {
  return phaseOrder(ordered)
    .map((phase) => `${phase} ${ordered.filter((member) => phaseOf(member) === phase).length}`)
    .join(' · ')
}

function phaseOrder(members: AgentRecord[]): string[] {
  return [...new Set(members.map(phaseOf))]
}

function phaseOf(agent: AgentRecord): string {
  return agent.workflowPhase ?? 'Other'
}

/** Explicit choice wins; otherwise finished runs start collapsed so active work stands out. */
export function isCollapsed(view: ViewState, id: string, byDefault: boolean): boolean {
  return view.collapsed[id] ?? byDefault
}

function decorate(node: FlowNode, search: string, ...values: (string | null | undefined)[]): void {
  if (!search.trim()) return
  const hit = matchesSearch(search, node.data.title, node.data.subtitle, ...values)
  node.data.highlighted = hit
  node.data.dimmed = !hit
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}
