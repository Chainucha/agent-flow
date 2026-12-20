// Last resort for a snapshot that is still too big after its text was shortened: leave out the
// oldest finished records. Only the panel's copy shrinks; the worker's store, run history and the
// browser dashboard keep everything.
import type { FlowSnapshot } from '../../shared/events.ts'
import type { AgentRecord, FlowState, TaskRecord } from '../../shared/model.ts'

const FINISHED_TASK = new Set<TaskRecord['state']>(['DONE', 'MERGED', 'FAILED', 'CANCELLED'])

/** Size of one `"id":{…},` entry in the serialized snapshot. */
const entryBytes = (id: string, value: unknown) => Buffer.byteLength(JSON.stringify(id)) + Buffer.byteLength(JSON.stringify(value)) + 2

/** Agents that must stay: live or waiting for the person, run leads, and every ancestor of those. */
function protectedAgents(state: FlowState): Set<string> {
  const keep = new Set<string>()
  for (const agent of Object.values(state.agents)) {
    if (!agent.live && agent.role !== 'lead' && agent.state !== 'blocked' && agent.state !== 'waiting') continue
    let current: AgentRecord | undefined = agent
    while (current && !keep.has(current.id)) {
      keep.add(current.id)
      current = current.parentId ? state.agents[current.parentId] : undefined
    }
  }
  return keep
}

/** Subagents go first, then agents outside runs; run workers last, because run totals count them. */
const dropRank = (agent: AgentRecord) => (agent.role === 'subagent' ? 0 : agent.runId ? 2 : 1)

/** Leaves out finished agents, then finished tasks, oldest first, until `excess` bytes are gone. */
export function dropOldest(snapshot: FlowSnapshot, excess: number): FlowSnapshot {
  const { state } = snapshot
  const agents = { ...state.agents }
  const tasks = { ...state.tasks }
  let left = excess

  const keep = protectedAgents(state)
  const oldAgents = Object.values(agents)
    .filter((agent) => !keep.has(agent.id))
    .sort((a, b) => dropRank(a) - dropRank(b) || a.lastSeenAt - b.lastSeenAt)
  for (const agent of oldAgents) {
    if (left <= 0) break
    left -= entryBytes(agent.id, agent)
    delete agents[agent.id]
  }

  const oldTasks = Object.values(tasks)
    .filter((task) => FINISHED_TASK.has(task.state))
    .sort((a, b) => (a.completedAt ?? a.createdAt ?? 0) - (b.completedAt ?? b.createdAt ?? 0))
  for (const task of oldTasks) {
    if (left <= 0) break
    left -= entryBytes(task.id, task)
    delete tasks[task.id]
  }
  return { ...snapshot, state: { ...state, agents, tasks } }
}
