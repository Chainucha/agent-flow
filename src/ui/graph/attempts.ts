import type { AgentRecord, FlowState } from '../../shared/model.ts'

/** Every agent, without the attempts that a retry replaced: Orca can keep such an attempt open for good. */
export function currentAgents(state: FlowState): AgentRecord[] {
  const agents = Object.values(state.agents)
  const replaced = new Set(agents.map((agent) => agent.retryOfDispatchId))
  return agents.filter((agent) => !agent.dispatchId || !replaced.has(agent.dispatchId))
}
