// The Log tab: everything Orca reported about one agent or task, in one order, in plain words.
import type { FlowEvent } from '../../shared/events.ts'
import type { AgentRecord, FlowState, MessageRecord, TaskRecord } from '../../shared/model.ts'
import { agentName } from './agent-name.ts'
import { messageTypeText } from './event-text.ts'
import { timelineEntries } from './timeline-groups.ts'
import type { VisualStatus } from './types.ts'

export type LogEntry = {
  id: string
  ts: number
  status: VisualStatus
  text: string
  /** The task, subagent, command or subject it is about. */
  detail: string | null
  /** The raw facts behind the words, for the tooltip. */
  raw: string
  /** Its text can be read in full. */
  message: MessageRecord | null
}

/** Whose log it is: an agent and the task it has, or a task and the agent that has it. Anything else goes by its id. */
export type LogSubject = { id: string; agent?: AgentRecord; task?: TaskRecord }

/** Newest first. */
export function agentLog(events: readonly FlowEvent[], { id, agent, task }: LogSubject, state: FlowState): LogEntry[] {
  const name = (agentId: string | null, handle: string | null) => (agentId && state.agents[agentId] ? agentName(state.agents[agentId], state) : (handle ?? 'unknown agent'))
  const names = (event: FlowEvent, who: string) => event.entityId === who || event.targetId === who
  const worker = agent?.id ?? task?.assigneeAgentId ?? null
  // Subagents and earlier attempts carry the task too. What happened to it is the story of the agent that has it now.
  const ofAgent = (event: FlowEvent) => names(event, agent!.id) || (task?.assigneeAgentId === agent!.id && event.entityId === task.id && !event.targetId)
  const ofItem = (event: FlowEvent) => names(event, id) || (task !== undefined && names(event, task.id)) || (worker !== null && names(event, worker))
  const messages = state.messages.filter((m) => (worker !== null && (m.fromAgentId === worker || m.toAgentId === worker)) || (!agent && task !== undefined && m.taskId === task.id))
  // A message is listed as itself, not also as the event that it was sent.
  const listed = new Set(messages.map((m) => `message:${m.id}`))
  const atWork = agent?.live && agent.state === 'working'
  return [
    ...timelineEntries(events.filter((event) => !listed.has(event.id) && (agent ? ofAgent(event) : ofItem(event))), state).map(({ event, text, status, about, owner }): LogEntry => {
      // On the page of a task, what its worker did carries the worker's name.
      const other = about ?? (event.entityId === owner.id ? owner : null)
      return { id: event.id, ts: event.ts, status, text, detail: other && other.selectId !== id ? other.name : null, raw: `${event.summary}\n${event.kind}, from ${event.source}`, message: null }
    }),
    ...state.toolCalls.filter((call) => agent && call.agentId === agent.id).map((call): LogEntry => {
      // Stopped in the middle of a call: Orca never says that the call ended.
      const using = call.phase === 'started' && atWork
      return { id: `tool:${call.id}`, ts: call.at, status: using ? 'running' : 'ready', text: `${using ? 'Using' : 'Used'} ${call.tool}`, detail: call.summary === call.tool ? null : call.summary, raw: call.summary, message: null }
    }),
    ...messages.map((m): LogEntry => {
      const from = name(m.fromAgentId, m.fromHandle)
      const to = name(m.toAgentId, m.toHandle)
      const who = !agent ? `${from} to ${to}` : m.fromAgentId === agent.id ? `to ${to}` : `from ${from}`
      return { id: `message:${m.id}`, ts: m.createdAt, status: m.type === 'escalation' || m.type === 'question' ? 'blocked' : 'ready', text: `${messageTypeText(m.type)}, ${who}`, detail: m.subject ?? m.body, raw: m.type, message: m }
    })
  ].sort((a, b) => b.ts - a.ts)
}
