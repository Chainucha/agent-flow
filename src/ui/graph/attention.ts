// What needs the person right now: blocked agents (permission prompts), open decision gates and
// recent failures. Only real reported state counts; nothing is guessed.
import type { AgentRecord, FlowState, TaskRecord } from '../../shared/model.ts'
import { agentName } from './agent-name.ts'
import { currentAgents } from './attempts.ts'

export type AttentionKind = 'blocked' | 'gate' | 'failed-task' | 'failed-agent'

export type AttentionItem = {
  kind: AttentionKind
  /** The node / entity to select. */
  selectId: string
  /** The agent it is about, if any: its logo, and what a search finds the item by. */
  agentId: string | null
  /** Agents that need no row of their own because of this item. A worker that failed at a task is in the task's. */
  covers: string[]
  title: string
  detail: string
  since: number | null
}

/** Failures older than this are history, not something to act on. */
export const RECENT_FAILURE_MS = 2 * 60 * 60 * 1000

/** When the agent last changed state. A resumed agent can still carry the end time of its earlier turn. */
export function lastChangeAt(agent: AgentRecord): number {
  return Math.max(agent.endedAt ?? 0, agent.stateSince ?? 0) || agent.lastSeenAt
}

const ORDER: Record<AttentionKind, number> = { blocked: 0, gate: 1, 'failed-task': 2, 'failed-agent': 3 }

export function attentionItems(state: FlowState, now: number): AttentionItem[] {
  const items: AttentionItem[] = []
  const recent = (at: number | null) => at !== null && now - at <= RECENT_FAILURE_MS
  // Failures in finished runs are history (the run's report shows them).
  const failedTasks = Object.values(state.tasks).filter((task) => task.state === 'FAILED' && recent(failedAt(task)) && state.runs[task.runId]?.state === 'active')
  const failedWorkers: AgentRecord[] = []
  for (const agent of currentAgents(state)) {
    const name = agentName(agent, state)
    if (agent.live && agent.state === 'blocked') {
      items.push({ kind: 'blocked', selectId: agent.id, agentId: agent.id, covers: [agent.id], title: name, detail: 'Needs your answer', since: agent.stateSince })
    } else if (agent.state === 'failed' && agent.role !== 'subagent' && recent(lastChangeAt(agent))) {
      if (failedTasks.some((task) => ranTask(agent, task))) failedWorkers.push(agent)
      else items.push({ kind: 'failed-agent', selectId: agent.id, agentId: agent.id, covers: [agent.id], title: name, detail: 'Agent failed', since: lastChangeAt(agent) })
    }
  }
  for (const gate of Object.values(state.gates)) {
    if (gate.status !== 'pending') continue
    const task = gate.taskId ? state.tasks[gate.taskId] : undefined
    items.push({ kind: 'gate', selectId: `gate:${gate.id}`, agentId: task?.assigneeAgentId ?? null, covers: [], title: task ? task.displayName ?? task.title : 'Decision', detail: gate.question ? `Decision: ${gate.question}` : 'Waiting for a decision', since: gate.createdAt })
  }
  for (const task of failedTasks) {
    const workers = failedWorkers.filter((agent) => ranTask(agent, task))
    const worker = workers.find((agent) => agent.id === task.assigneeAgentId) ?? workers[0]
    const title = task.displayName ?? task.title
    // A worker without a name of its own goes by its task's.
    const name = worker ? agentName(worker, state) : title
    const message = task.result?.message?.split('\n')[0].slice(0, 120)
    const who = name === title ? null : `${name} failed`
    items.push({ kind: 'failed-task', selectId: task.id, agentId: worker?.id ?? task.assigneeAgentId, covers: workers.map((agent) => agent.id), title, detail: message ? `${who ?? 'Failed'}: ${message}` : who ?? 'Task failed', since: failedAt(task) })
  }
  return items.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (b.since ?? 0) - (a.since ?? 0))
}

/** The item after the one that is open, round and round; the most urgent one when another thing is open. Null when nothing else needs the person. */
export function nextAttention(items: AttentionItem[], openId: string | null): AttentionItem | null {
  const at = items.findIndex((item) => isAbout(item, openId))
  const next = items[(at + 1) % items.length]
  return !next || isAbout(next, openId) ? null : next
}

export const isAbout = (item: AttentionItem, id: string | null) => item.selectId === id || item.covers.includes(id ?? '')

const failedAt = (task: TaskRecord) => task.completedAt ?? task.createdAt
const ranTask = (agent: AgentRecord, task: TaskRecord) => agent.taskId === task.id || agent.id === task.assigneeAgentId
