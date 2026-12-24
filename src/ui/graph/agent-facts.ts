// What a list row says about an agent, and the text a person can find it by. Live and finished rows share it.
import type { AgentRecord, FlowState } from '../../shared/model.ts'
import { agentName } from './agent-name.ts'
import type { ProjectResolver } from './projects.ts'
import { agentKindLabel, kindWorthPrinting, shortModel } from './status.ts'

export type AgentFacts = {
  name: string
  project: { key: string; name: string }
  /** Parts of the second line; null when unknown, or not worth printing. */
  print: { kind: string | null; project: string | null; model: string | null }
  /** Everything a person may type to find it, in lower case. */
  text: string
}

export function agentFacts(agent: AgentRecord, state: FlowState, resolver: ProjectResolver): AgentFacts {
  const name = agentName(agent, state)
  const task = state.tasks[agent.taskId ?? '']
  return { name, ...placeAndModel(agent, state, resolver), text: searchText(agent, state, resolver, [name, agent.description, agent.subagentType, task?.title, task?.displayName]) }
}

/** `agent` is undefined for a task that nobody has. */
export function placeAndModel(agent: AgentRecord | undefined, state: FlowState, resolver: ProjectResolver): Pick<AgentFacts, 'project' | 'print'> {
  const project = projectOf(agent, state, resolver)
  return {
    project: { key: project.key, name: project.name },
    print: { kind: kindWorthPrinting(agent?.agent ?? null), project: project.path || project.source === 'rule' ? project.name : null, model: shortModel(agent?.model ?? null) }
  }
}

export function searchText(agent: AgentRecord | undefined, state: FlowState, resolver: ProjectResolver, names: (string | null | undefined)[]): string {
  return [...names, projectOf(agent, state, resolver).name, agent?.branch, agent?.model, shortModel(agent?.model ?? null), agent?.account?.label, agent?.agent && agentKindLabel(agent.agent)].filter(Boolean).join('\n').toLowerCase()
}

/** Every word of the query must appear somewhere. No words match everything. */
export function matchesWords(text: string, query: string): boolean {
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}

/** A subagent without a place of its own works where its parent does. */
function projectOf(agent: AgentRecord | undefined, state: FlowState, resolver: ProjectResolver) {
  const place = agent && !agent.worktreePath && !agent.projectId && agent.parentId ? state.agents[agent.parentId] : agent
  return resolver.resolve(place?.worktreePath, place?.repoRoot, place?.projectId)
}
