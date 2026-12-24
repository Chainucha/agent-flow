// The sidebar's agent lists: who needs the person, who is working, who waits, and who has finished.
// Each agent is in exactly one of them, the first that fits.
import type { AgentRecord, FlowState } from '../../shared/model.ts'
import type { Filters } from '../state/view-store.ts'
import { agentFacts, matchesWords, searchText, type AgentFacts } from './agent-facts.ts'
import { currentAgents } from './attempts.ts'
import { attentionItems, type AttentionItem } from './attention.ts'
import { finishedAgents } from './finished.ts'
import { agentItems, type FinishedItem } from './finished-items.ts'
import { leadStatus } from './node-data.ts'
import { ProjectResolver } from './projects.ts'
import { agentStatus } from './status.ts'
import type { VisualStatus } from './types.ts'

export type AttentionRow = { key: string; item: AttentionItem; /** Null for a task without an agent. */ agentKind: string | null }

export type AgentRow = {
  id: string
  agentKind: string | null
  status: VisualStatus
  name: string
  print: AgentFacts['print']
  effort: string | null
  since: number
  /** Its unfinished subagents. Always empty in a search, where each match has a row of its own. */
  subagents: AgentRow[]
}

export type AgentGroups = {
  attention: AttentionRow[]
  working: AgentRow[]
  waiting: AgentRow[]
  finished: FinishedItem[]
  /** Everything that needs the person, also what a search hides. */
  needYou: number
  /** Agents in each group, subagents included. */
  counts: { attention: number; working: number; waiting: number; finished: number }
}

type Options = Pick<Filters, 'search' | 'runId' | 'projectKey'> & { now: number; replay?: boolean }

export function agentGroups(state: FlowState, { search, runId, projectKey, now, replay = false }: Options): AgentGroups {
  const resolver = new ProjectResolver(state)
  // Not narrowed by run or project: it always equals the number in the toolbar.
  const needed = replay ? [] : attentionItems(state, now)
  const attention = attentionRows(needed, state, resolver, search)
  const inAttention = new Set(needed.map((item) => item.selectId))
  // In a replay nothing is live, and how long ago it ended says nothing.
  const finished = finishedAgents(state, replay ? Infinity : now)

  const shown = currentAgents(state).filter((agent) => !inAttention.has(agent.id) && (runId === 'all' || (agent.runId ?? rootOf(agent, state).runId) === runId))
  const facts = new Map(shown.map((agent) => [agent.id, agentFacts(agent, state, resolver)]))
  const matching = shown.filter((agent) => {
    const { project, text } = facts.get(agent.id)!
    return (projectKey === 'all' || project.key === projectKey) && matchesWords(text, search)
  })

  const busy = busyAgents(state)
  const rowOf = (agent: AgentRecord): AgentRow => {
    const { name, print } = facts.get(agent.id)!
    return { id: agent.id, agentKind: agent.agent, status: busy.has(agent.id) ? 'running' : agent.role === 'lead' ? leadStatus(agent, state) : agentStatus(agent), name, print, effort: agent.effort, since: agent.stateSince ?? agent.startedAt ?? agent.lastSeenAt, subagents: [] }
  }
  const active = matching.filter((agent) => !finished.has(agent.id) && (agent.role !== 'lead' || state.runs[agent.runId ?? '']?.state === 'active')).sort(byRunThenStart(state))
  const rows = new Map(active.map((agent) => [agent.id, rowOf(agent)]))
  const top: AgentRow[] = []
  const nested = { working: 0, waiting: 0 }
  for (const agent of active) {
    const row = rows.get(agent.id)!
    const parent = search.trim() || agent.role !== 'subagent' ? undefined : rows.get(rootOf(agent, state).id)
    if (!parent || parent === row) {
      top.push(row)
      continue
    }
    parent.subagents.push(row)
    nested[parent.status === 'running' ? 'working' : 'waiting']++
  }
  const working = top.filter((row) => row.status === 'running')
  const waiting = top.filter((row) => row.status !== 'running')
  const done = agentItems(matching, finished, state)
  return { needYou: needed.length, attention, working, waiting, finished: done, counts: { attention: attention.length, working: working.length + nested.working, waiting: waiting.length + nested.waiting, finished: done.length } }
}

function attentionRows(items: AttentionItem[], state: FlowState, resolver: ProjectResolver, search: string): AttentionRow[] {
  const seen = new Map<string, number>()
  return items.flatMap((item) => {
    const agent = state.agents[item.selectId] ?? state.agents[state.tasks[item.selectId]?.assigneeAgentId ?? '']
    if (!matchesWords(searchText(agent, state, resolver, [item.title, item.detail]), search)) return []
    // Two open decisions can belong to one task.
    const n = seen.get(item.selectId) ?? 0
    seen.set(item.selectId, n + 1)
    return [{ key: `${item.selectId}#${n}`, item, agentKind: agent?.agent ?? null }]
  })
}

/** Agents at work, and everyone above them: a parent that finished its own reply still has helpers running. */
function busyAgents(state: FlowState): Set<string> {
  const busy = new Set<string>()
  for (const agent of Object.values(state.agents)) {
    if (!agent.live || agent.state !== 'working') continue
    for (let at: AgentRecord | undefined = agent; at && !busy.has(at.id); at = at.parentId ? state.agents[at.parentId] : undefined) busy.add(at.id)
    if (agent.runId) busy.add(`lead:${agent.runId}`)
  }
  return busy
}

/** The agent a chain of subagents started from. */
function rootOf(agent: AgentRecord, state: FlowState): AgentRecord {
  let at = agent
  for (let steps = 0; at.role === 'subagent' && at.parentId && state.agents[at.parentId] && steps < 20; steps++) at = state.agents[at.parentId]
  return at
}

/** Newest first, with a run's lead directly above its workers. It never changes with an agent's state, so rows keep their order. */
function byRunThenStart(state: FlowState): (a: AgentRecord, b: AgentRecord) => number {
  const runStart = (agent: AgentRecord) => (agent.runId ? state.runs[agent.runId]?.startedAt : null) ?? agent.startedAt ?? 0
  return (a, b) =>
    runStart(b) - runStart(a) ||
    (a.runId ?? '').localeCompare(b.runId ?? '') ||
    Number(b.role === 'lead') - Number(a.role === 'lead') ||
    (a.startedAt ?? 0) - (b.startedAt ?? 0) ||
    a.id.localeCompare(b.id)
}
