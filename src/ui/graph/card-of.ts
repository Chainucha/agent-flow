import type { FlowState } from '../../shared/model.ts'

/**
 * The card that stands for an agent, a task or a decision. In Hierarchy, tasks and decisions have no card of their
 * own: there it is the agent that has the task. Null when the board draws neither.
 */
export function cardOf(id: string, state: FlowState, drawn: (id: string) => boolean): string | null {
  if (drawn(id)) return id
  const taskId = id.startsWith('gate:') ? state.gates[id.slice('gate:'.length)]?.taskId : id
  const task = taskId ? state.tasks[taskId] : undefined
  if (!task) return null
  // An agent may name its task while the task names nobody.
  const worked = Object.values(state.agents).filter((agent) => agent.taskId === task.id).sort((a, b) => b.lastSeenAt - a.lastSeenAt)
  return [task.assigneeAgentId, ...worked.map((agent) => agent.id)].find((agentId) => agentId && drawn(agentId)) ?? null
}
