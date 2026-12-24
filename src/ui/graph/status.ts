import type { AgentRecord, FlowState, TaskRecord } from '../../shared/model.ts'
import type { FlowNodeData, VisualStatus } from './types.ts'

export function agentStatus(agent: AgentRecord): VisualStatus {
  switch (agent.state) {
    case 'working':
      return agent.live ? 'running' : 'unknown'
    case 'waiting':
      return 'waiting'
    case 'blocked':
      return 'blocked'
    case 'done':
      return agent.outcome === 'cancellation' ? 'cancelled' : 'done'
    case 'failed':
      return 'failed'
    case 'idle':
      return 'idle'
    default:
      return 'unknown'
  }
}

export function taskStatus(task: Pick<TaskRecord, 'state'>): VisualStatus {
  switch (task.state) {
    case 'RUNNING':
      return 'running'
    case 'REVIEW':
      return 'review'
    case 'TESTING':
      return 'testing'
    case 'READY':
    case 'PENDING':
      return 'ready'
    case 'RETRYING':
      return 'running'
    case 'BLOCKED':
      return 'blocked'
    case 'FAILED':
      return 'failed'
    case 'CANCELLED':
      return 'cancelled'
    case 'APPROVED':
    case 'MERGED':
    case 'DONE':
      return 'done'
  }
}

/** A blocked agent waits for the person's answer. A blocked task waits for other tasks. */
export const asksYou = (agent: Pick<AgentRecord, 'live' | 'state'>) => agent.live && agent.state === 'blocked'

const CLOSED: readonly TaskRecord['state'][] = ['DONE', 'APPROVED', 'MERGED', 'CANCELLED', 'FAILED']

/**
 * What failed, when this agent's page should offer a way on: its task, or the agent itself with the task still open.
 * A subagent and an earlier attempt carry the task too, but it is not theirs to fail.
 */
export function failureOf(agent: AgentRecord, task: TaskRecord | undefined): 'task' | 'agent' | null {
  if (!task) return agent.state === 'failed' ? 'agent' : null
  if (task.assigneeAgentId !== agent.id) return null
  // An agent that still runs may be on its way to a second result.
  if (task.state === 'FAILED') return agent.live ? null : 'task'
  return agent.state === 'failed' && !CLOSED.includes(task.state) ? 'agent' : null
}

export const STATUS_LABEL: Record<VisualStatus, string> = {
  running: 'Running',
  waiting: 'Waiting',
  ready: 'Ready',
  blocked: 'Blocked',
  failed: 'Failed',
  review: 'In review',
  testing: 'Testing',
  done: 'Done',
  cancelled: 'Cancelled',
  idle: 'Idle',
  unknown: 'Unknown'
}

/** Animated statuses per the spec: running, review, testing. */
export function isAnimatedStatus(status: VisualStatus): boolean {
  return status === 'running' || status === 'review' || status === 'testing'
}

export function isFinished(status: VisualStatus): boolean {
  return status === 'done' || status === 'cancelled' || status === 'failed'
}

export const AGENT_LABEL: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  antigravity: 'Antigravity',
  gemini: 'Gemini',
  opencode: 'OpenCode',
  opencode2: 'OpenCode',
  cursor: 'Cursor',
  copilot: 'Copilot',
  grok: 'Grok',
  kiro: 'Kiro',
  devin: 'Devin',
  droid: 'Droid'
}

export function agentKindLabel(kind: string | null): string {
  if (!kind) return 'Agent'
  return AGENT_LABEL[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1)
}

/** Orca agent id → brand mark. Antigravity is Google's agent IDE, so it borrows the Gemini mark. */
export const AGENT_BRAND: Record<string, string> = {
  claude: 'claude',
  codex: 'openai',
  openai: 'openai',
  gemini: 'googlegemini',
  antigravity: 'googlegemini',
  cursor: 'cursor',
  copilot: 'githubcopilot',
  windsurf: 'windsurf',
  mistral: 'mistralai',
  ollama: 'ollama',
  amp: 'amp'
}

/** The kind as text, only where the logo cannot tell it: a borrowed mark, or a letter (Kiro and Kimi are both "K"). */
export function kindWorthPrinting(kind: string | null): string | null {
  if (!kind) return null
  const id = kind.toLowerCase()
  return AGENT_BRAND[id] && id !== 'antigravity' ? null : agentKindLabel(kind)
}

/** "claude-opus-5-5" → "Opus 5.5"; unknown ids pass through. */
export function shortModel(model: string | null): string | null {
  if (!model) return null
  const claude = /^claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2})(?!\d))?/i.exec(model)
  if (claude) return `${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}${claude[3] ? '.' + claude[3] : ''}`
  return model.length > 24 ? model.slice(0, 23) + '…' : model
}

type Span = { since: number | null; until: number | null }
const UNKNOWN: Span = { since: null, until: null }

/**
 * How long an agent has run, or ran. A worker that died has no end time of its own: it ended when it failed. For one
 * that was only lost from sight no end is known; after a restart its last change is the restart.
 */
export function runTime(agent: AgentRecord, atWork = agent.live): Span {
  const { startedAt, endedAt, stateSince } = agent
  if (startedAt === null) return UNKNOWN
  if (atWork) return { since: startedAt, until: null }
  const end = [endedAt, agent.state === 'done' || agent.state === 'failed' ? stateSince : null].find((at) => at !== null && at >= startedAt)
  return end == null ? UNKNOWN : { since: startedAt, until: end }
}

/** The same for a task: from when its worker started, or else from when it was added. One that waits for the person: since it asked. */
export function taskTime(task: TaskRecord, state: Pick<FlowState, 'agents' | 'gates'>): Span {
  const owner = state.agents[task.assigneeAgentId ?? '']
  const since = owner?.startedAt ?? task.createdAt
  if (CLOSED.includes(task.state)) return task.completedAt === null ? UNKNOWN : { since, until: task.completedAt }
  if (!taskAsksYou(task, state)) return { since, until: null }
  if (owner && asksYou(owner)) return { since: owner.stateSince, until: null }
  const asked = task.gateIds.map((id) => state.gates[id]).filter((gate) => gate?.status === 'pending').map((gate) => gate.createdAt ?? Infinity)
  return { since: Number.isFinite(Math.min(...asked)) ? Math.min(...asked) : null, until: null }
}

export function formatDuration(ms: number): string {
  if (ms < 0) ms = 0
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

/** How long something has been going on, for a list that is redrawn each minute: "40m", and in words for screen readers. */
export function roughDuration(ms: number): { text: string; spoken: string } {
  const text = formatDuration(Math.max(ms, 60_000)).split(' ')[0]
  const n = parseInt(text, 10)
  const unit = { m: 'minute', h: 'hour', d: 'day' }[text.slice(-1)]
  return { text, spoken: `${n} ${unit}${n === 1 ? '' : 's'}` }
}

export function formatTokens(tokens: number | null): string | null {
  if (tokens == null) return null
  if (tokens < 1000) return `${tokens}`
  if (tokens < 1_000_000) return `${(tokens / 1000).toFixed(tokens < 10000 ? 1 : 0)}k`
  return `${(tokens / 1_000_000).toFixed(1)}M`
}

export const KIND_LABEL: Record<FlowNodeData['kind'], string> = {
  lead: 'Lead',
  team: 'Team',
  agent: 'Agent',
  subagent: 'Subagent',
  task: 'Task',
  review: 'Review',
  test: 'Testing',
  worktree: 'Worktree',
  blocker: 'Decision',
  project: 'Project'
}

/** Whether a task stands still until the person answers: its worker asks something, or a decision is open. */
export function taskAsksYou(task: TaskRecord, state: Pick<FlowState, 'agents' | 'gates'>): boolean {
  const worker = state.agents[task.assigneeAgentId ?? '']
  // Orca goes on calling the task running while its worker waits for an answer.
  if (worker && asksYou(worker) && !CLOSED.includes(task.state)) return true
  return task.state === 'BLOCKED' && task.gateIds.some((id) => state.gates[id]?.status === 'pending')
}

/** How a task stands, wherever it is named: its colour and its word. */
export function taskStanding(task: TaskRecord, state: Pick<FlowState, 'agents' | 'gates'>): { status: VisualStatus; label: string } {
  if (taskAsksYou(task, state)) return { status: 'blocked', label: 'Needs you' }
  const status = taskStatus(task)
  return { status, label: STATUS_LABEL[status] }
}

/** The state a card prints. What waits for the person says so; other blocked cards wait for something else. */
export function cardStatus(data: Pick<FlowNodeData, 'kind' | 'status'> & Partial<Pick<FlowNodeData, 'live' | 'asksYou'>>): string {
  const agent = data.kind === 'agent' || data.kind === 'subagent' || data.kind === 'lead'
  return data.asksYou || (agent && data.live && data.status === 'blocked') ? 'Needs you' : STATUS_LABEL[data.status]
}

/** What a card is called for screen readers and keyboard focus: "Agent Worker: API, Running, Claude". */
export function cardLabel(data: Pick<FlowNodeData, 'kind' | 'title' | 'status' | 'agentKind'> & Partial<Pick<FlowNodeData, 'groupKind' | 'subtitle' | 'live' | 'asksYou'>>): string {
  if (data.groupKind === 'finished') return `${data.title}: ${data.subtitle}`
  // Its title says what the kind says; the question is what tells two of them apart.
  if (data.kind === 'blocker') return `${KIND_LABEL.blocker}: ${data.subtitle ?? 'no question reported'}, ${cardStatus(data)}`
  return `${KIND_LABEL[data.kind]} ${data.title}, ${cardStatus(data)}${data.agentKind ? `, ${agentKindLabel(data.agentKind)}` : ''}`
}
