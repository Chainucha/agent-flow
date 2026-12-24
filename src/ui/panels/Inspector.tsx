// Right sidebar: details of the selected node. Shows only what Orca reported; missing values are
// marked unavailable, inferred ones are labelled as inferred.
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AgentRecord, FlowState, GateRecord, TaskRecord } from '../../shared/model.ts'
import { actionsFor, whyNoActions, type EntityAction } from '../actions/entity-actions.ts'
import { useActionRunner } from '../actions/use-action-runner.tsx'
import { estimateCostUsd } from '../../shared/pricing.ts'
import { CostEstimate } from '../components/CostEstimate.tsx'
import { Icon } from '../components/Icon.tsx'
import { Button, Chip, clock, Duration, EmptyState, StatusText, Tabs, Value } from '../components/primitives.tsx'
import { isAbout, nextAttention } from '../graph/attention.ts'
import { closeInspector, onShowQuestion, requestFocus } from '../state/focus.ts'
import { agentName } from '../graph/agent-name.ts'
import { agentKindLabel, agentStatus, asksYou, failureOf, formatTokens, shortModel, taskStatus } from '../graph/status.ts'
import type { EntityRef } from '../graph/types.ts'
import { useApp, useFlowView, useViewState } from '../state/app-context.tsx'
import { useKept } from '../state/kept.ts'
import { GitPanel } from '../lazy.tsx'
import { ScrollArea } from '../components/ui/ScrollArea.tsx'
import { openAttention, useAttention } from './AttentionButton.tsx'
import { DecisionCard } from './inspector/DecisionCard.tsx'
import { FailureCard } from './inspector/FailureCard.tsx'
import { FullText } from './inspector/FullText.tsx'
import { OutputPanel } from './inspector/OutputPanel.tsx'
import { preloadChat } from '../chat/LazyAgentChat.tsx'
import { FINISHED_CARD } from '../graph/finished.ts'
import { FinishedCardPanel } from './FinishedCardPanel.tsx'

type Tab = 'overview' | 'output' | 'activity' | 'git' | 'controls'

/** `compact`: the 420 px panel, where the Inspector covers the board and there is no History tab. */
export function Inspector({ compact = false }: { compact?: boolean }) {
  const { viewStore } = useApp()
  const { mode } = useFlowView()
  const { selectedId } = useViewState()
  // The Finished card whose list is open, and the row opened from it. The list stays mounted behind
  // that row, so going back finds the same filters.
  const [list, setList] = useState<{ cardId: string; openedId: string | null } | null>(null)
  const isCard = mode === 'live' && Boolean(selectedId?.startsWith(FINISHED_CARD))
  const current = isCard ? (list?.cardId === selectedId ? list : { cardId: selectedId!, openedId: null }) : list && list.openedId === selectedId && selectedId ? list : null
  if (current !== list) setList(current)
  return (
    <>
      {current ? (
        <FinishedCardPanel
          key={current.cardId}
          cardId={current.cardId}
          hidden={!isCard}
          openedId={current.openedId}
          compact={compact}
          onOpen={(id) => {
            setList({ cardId: current.cardId, openedId: id })
            viewStore.set({ selectedId: id })
          }}
        />
      ) : null}
      {isCard ? null : <EntityInspector onBack={current ? () => viewStore.set({ selectedId: current.cardId }) : undefined} />}
    </>
  )
}

function EntityInspector({ onBack }: { onBack?: () => void }) {
  const { viewStore, client } = useApp()
  const { state, events } = useFlowView()
  const view = useViewState()
  const [tab, setTab] = useState<Tab>('overview')
  const entity = useMemo(() => resolveEntity(view.selectedId, state), [view.selectedId, state])
  // A blocked agent and a decision open on their question, a failed task on its reason. Only the person moves the tab, never a change of state.
  useEffect(() => setTab((t) => questionTab(view.selectedId, state) ?? (t === 'output' || t === 'git' ? t : 'overview')), [view.selectedId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onShowQuestion(() => setTab((t) => questionTab(viewStore.get().selectedId, client.getView().state) ?? t)), [viewStore, client])
  // Someone who opened this because it needed them goes on to the next one, also after they have dealt with it.
  const needing = useAttention()
  const needed = needing.some((item) => isAbout(item, view.selectedId))
  const [cameFor, setCameFor] = useState<string | null>(null)
  if (needed && cameFor !== view.selectedId) setCameFor(view.selectedId)
  const next = view.selectedId && cameFor === view.selectedId ? nextAttention(needing, view.selectedId) : null
  // Selecting something usually leads to its chat: fetch the chat code in the background.
  useEffect(() => {
    if (view.selectedId) preloadChat()
  }, [view.selectedId])

  if (!entity) {
    return (
      <>
        <div className="af-panel-head">
          <span className="grow">Inspector</span>
        </div>
        <EmptyState icon="eye" title="Nothing selected">
          Click a node to see its task, output, activity, worktree and controls. Right-click a node for quick actions.
        </EmptyState>
      </>
    )
  }
  const agent = entity.type === 'agent' ? state.agents[entity.id] : undefined
  const task = state.tasks[(entity.type === 'task' ? entity.id : entity.type === 'gate' ? state.gates[entity.id].taskId : agent?.taskId) ?? '']
  const worktreePath = agent?.worktreePath ?? (task?.assigneeAgentId ? state.agents[task.assigneeAgentId]?.worktreePath : undefined) ?? (entity.type === 'worktree' ? (state.worktrees[entity.id]?.path ?? entity.id) : undefined)
  const outputAgent = agent ?? (task?.assigneeAgentId ? state.agents[task.assigneeAgentId] : undefined)
  const title = agent ? agentName(agent, state) : task ? task.displayName ?? task.title : entity.type === 'worktree' ? (state.worktrees[entity.id]?.name ?? entity.id) : entity.type === 'gate' ? 'Decision' : entity.id
  const related = new Set([entity.id, agent?.taskId, task?.id, task?.assigneeAgentId].filter(Boolean) as string[])
  const relatedEvents = events.filter((event) => related.has(event.entityId) || (event.targetId && related.has(event.targetId)))

  return (
    <>
      <div className="af-panel-head">
        {onBack ? <Button size="sm" variant="ghost" icon="collapseLeft" aria-label="Back to the finished list" autoFocus onClick={onBack}>Back</Button> : null}
        <span className="grow" title={title}>{title}</span>
        {next ? <Button size="sm" variant={needed ? undefined : 'primary'} aria-label={`Next that needs you: ${next.title}`} title={`${next.title}: ${next.detail} (n)`} onClick={() => openAttention(viewStore, next)}>Next</Button> : null}
        <Button size="sm" iconOnly variant="ghost" icon="close" aria-label="Close inspector" onClick={() => closeInspector(viewStore)} />
      </div>
      <Tabs<Tab>
        fill
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Info', icon: 'eye', title: 'Overview' },
          { id: 'output', label: 'Chat', icon: 'message', title: 'Conversation, output and prompt' },
          { id: 'activity', label: 'Log', icon: 'history', title: `Activity: ${relatedEvents.length} events`, badge: relatedEvents.length || undefined },
          { id: 'git', label: 'Git', icon: 'branch' },
          { id: 'controls', label: 'Actions', icon: 'settings', title: 'Controls' }
        ]}
      />
      {/* The chat tab scrolls inside its own thread; the other tabs scroll here. */}
      {tab === 'output' ? (
        <div className="af-scroll af-scroll-chat">{outputAgent ? <OutputPanel agent={outputAgent} /> : <EmptyState icon="terminal" title="No output source">Output is available for agents and for tasks that have a worker.</EmptyState>}</div>
      ) : (
      <ScrollArea className="af-scroll">
        {tab === 'overview' ? <Overview entity={entity} state={state} onChat={outputAgent ? () => setTab('output') : undefined} /> : null}
        {tab === 'activity' ? <Activity events={relatedEvents} agent={agent} state={state} /> : null}
        {tab === 'git' ? (worktreePath ? <GitPanel path={worktreePath} /> : <EmptyState icon="branch" title="No worktree">Orca did not report a worktree for this item.</EmptyState>) : null}
        {tab === 'controls' ? <Controls entity={entity} state={state} /> : null}
      </ScrollArea>
      )}
    </>
  )
}

/** The tab that shows what the selected item needs from the person; null when it needs nothing. */
function questionTab(id: string | null, state: FlowState): Tab | null {
  const entity = resolveEntity(id, state)
  if (entity?.type === 'gate' || (entity?.type === 'task' && state.tasks[entity.id].state === 'FAILED')) return 'overview'
  const agent = entity?.type === 'agent' ? state.agents[entity.id] : undefined
  if (!agent) return null
  if (asksYou(agent)) return 'output'
  return failureOf(agent, state.tasks[agent.taskId ?? '']) ? 'overview' : null
}

function resolveEntity(id: string | null, state: FlowState): EntityRef | null {
  if (!id) return null
  if (state.agents[id]) return { type: 'agent', id }
  if (state.tasks[id]) return { type: 'task', id }
  if (id.startsWith('gate:') && state.gates[id.slice(5)]) return { type: 'gate', id: id.slice(5) }
  if (id.startsWith('wt:')) {
    const path = id.slice(3)
    const wt = Object.values(state.worktrees).find((w) => w.path === path)
    return { type: 'worktree', id: wt?.id ?? path }
  }
  if (state.worktrees[id]) return { type: 'worktree', id }
  return null
}

type OverviewProps = { state: FlowState; /** Undefined when there is no conversation to show. */ onChat?: () => void }

function Overview({ entity, state, onChat }: OverviewProps & { entity: EntityRef }) {
  if (entity.type === 'agent') return <AgentOverview agent={state.agents[entity.id]} state={state} onChat={onChat} />
  if (entity.type === 'task') return <TaskOverview task={state.tasks[entity.id]} state={state} onChat={onChat} />
  if (entity.type === 'gate') return <DecisionOverview gate={state.gates[entity.id]} state={state} />
  const wt = state.worktrees[entity.id] ?? Object.values(state.worktrees).find((w) => w.path === entity.id)
  return (
    <div className="af-section">
      <dl className="af-kv">
        <dt>Name</dt>
        <dd>{wt?.name ?? entity.id}</dd>
        <dt>Path</dt>
        <dd className="af-mono">{wt?.path ?? entity.id}</dd>
        <dt>Branch</dt>
        <dd><Value>{wt?.branch}</Value></dd>
        <dt>Project</dt>
        <dd><Value>{wt?.project}</Value></dd>
        <dt>Host</dt>
        <dd><Value>{wt?.hostId}</Value></dd>
        <dt>Terminals</dt>
        <dd><Value>{wt?.terminalCount}</Value></dd>
      </dl>
    </div>
  )
}

function DecisionOverview({ gate, state }: { gate: GateRecord; state: FlowState }) {
  const [action] = useActions({ type: 'gate', id: gate.id }, state)
  const task = state.tasks[gate.taskId ?? '']
  const worker = state.agents[task?.assigneeAgentId ?? '']
  return (
    <div className="af-section">
      <DecisionCard key={gate.id} gate={gate} action={action} />
      <dl className="af-kv">
        <dt>Task</dt>
        <dd><Value>{task ? (task.displayName ?? task.title) : gate.taskId}</Value></dd>
        <dt>Worker</dt>
        <dd><Value unavailable={task ? 'Not dispatched' : undefined}>{worker ? agentName(worker, state) : null}</Value></dd>
        <dt>Asked</dt>
        <dd><Value>{gate.createdAt ? new Date(gate.createdAt).toLocaleString() : null}</Value></dd>
      </dl>
    </div>
  )
}

/** Null: a fact that Orca did not report. Undefined: a fact this item does not have. */
type Fact = [name: string, value: ReactNode, title?: string]
const isKnown = ([, value]: Fact) => value !== null && value !== undefined && value !== ''
/** Facts to read letter by letter, or to copy. */
const IDS = new Set(['Model ID', 'Workflow', 'Worktree', 'Branch', 'Session', 'Dispatch', 'Run ID'])

function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="af-kv">
      {facts.filter(isKnown).map(([name, value, title]) => (
        <Fragment key={name}>
          <dt>{name}</dt>
          <dd className={IDS.has(name) ? 'af-mono' : undefined} title={title}>{value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/** Ids and the like, below everything a person reads first. Once opened, it is open for every item. */
function MoreFacts({ facts, unknown = [] }: { facts: Fact[]; unknown?: Fact[] }) {
  const [open, setOpen] = useKept('more-facts', false)
  return (
    <details className="af-section af-more-facts" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>IDs and other details</summary>
      <Facts facts={facts} />
      {unknown.length ? <p className="af-unreported">Not available from Orca: {unknown.map(([name]) => name.toLowerCase()).join(', ')}.</p> : null}
    </details>
  )
}

const dateTime = (at: number | null | undefined) => (at ? new Date(at).toLocaleString() : null)
const ACCOUNT_SOURCE: Record<string, string> = { 'session-file': 'session file', 'launch-capture': 'captured at launch' }

function AgentOverview({ agent, state, onChat }: OverviewProps & { agent: AgentRecord }) {
  const { viewStore } = useApp()
  const task = agent.taskId ? state.tasks[agent.taskId] : undefined
  const run = agent.runId ? state.runs[agent.runId] : undefined
  const parent = agent.parentId ? state.agents[agent.parentId] : undefined
  const isSubagent = agent.role === 'subagent'
  // Same action as clicking the parent in the explorer: select it and ask the canvas to focus it.
  const jumpToParent = () => {
    if (!agent.parentId) return
    viewStore.set({ selectedId: agent.parentId })
    requestFocus(agent.parentId)
  }
  const actions = useActions({ type: 'agent', id: agent.id }, state)
  const failed = failureOf(agent, task)
  const cost = estimateCostUsd(agent.tokens, agent.model) != null
  const first: Fact[] = [
    ['Status', <><StatusText status={agentStatus(agent)} label={asksYou(agent) ? 'Needs you' : undefined} /> {agent.live ? <Chip tone="accent" title={`Evidence: ${agent.evidence.join(', ')}`}>live</Chip> : <Chip title="No live runtime evidence right now">not live</Chip>}</>],
    ['Task', task?.title],
    // Said only when it is not what the agent's own status says: a task that went on to another worker, or an agent that waits.
    ['Task status', task && taskStatus(task) !== agentStatus(agent) ? <StatusText status={taskStatus(task)} /> : undefined],
    ['Depends on', task ? dependsOn(task, state) : undefined],
    ['Phase', (isSubagent && agent.workflowPhase) || undefined],
    ['Outcome', agent.outcome ?? undefined],
    ['Failures', agent.failureCount || undefined],
    ['Model', shortModel(agent.model)],
    ['Effort', agent.effort],
    ['Duration', agent.startedAt ? <Duration since={agent.startedAt} until={agent.live ? null : agent.endedAt} /> : null],
    ['Tokens', formatTokens(agent.tokens)],
    ['Cost', cost ? <CostEstimate tokens={agent.tokens} model={agent.model} /> : null],
    ['Account', agent.account ? (agent.account.label ?? agent.account.accountId) : null],
    ['Branch', agent.branch],
    ['Run', run?.objective],
    ['Parent', parent && agentName(parent, state)]
  ]
  const rest: Fact[] = [
    ['Role', `${agent.role}${agent.subagentType ? ` · ${agent.subagentType}` : ''}`],
    ['Agent', agent.agent ? agentKindLabel(agent.agent) : null],
    ['Model ID', agent.model ?? undefined],
    ['Account from', agent.account ? (ACCOUNT_SOURCE[agent.account.source] ?? agent.account.source) : undefined],
    ['Messages', agent.messageCount],
    ['Workflow', isSubagent && agent.workflowId ? agent.workflowId.slice(0, 8) : undefined, agent.workflowId ?? undefined],
    ['Depth', isSubagent && typeof agent.spawnDepth === 'number' ? agent.spawnDepth : undefined],
    ['Worktree', agent.worktreePath],
    ['Session', agent.sessionId],
    ['Dispatch', agent.dispatchId ? `${agent.dispatchId}${agent.retryOfDispatchId ? ` (retry of ${agent.retryOfDispatchId})` : ''}` : undefined],
    ...(task ? taskDetails(task) : [])
  ]
  return (
    <>
      {failed ? (
        <div className="af-section">
          <FailureCard title={failed === 'task' ? 'Its task failed' : 'This agent failed'} reason={failed === 'task' ? failureReason(task) : null} actions={actions.filter((action) => ['retry', 'resume'].includes(action.id))} onChat={onChat} />
        </div>
      ) : null}
      {isSubagent && agent.parentId ? (
        <div className="af-section af-overview-actions">
          <Button size="sm" icon="arrowUp" onClick={jumpToParent} disabled={!parent} title={parent ? `Select ${agentName(parent, state)}` : 'Parent agent is no longer known'}>
            Jump to parent
          </Button>
        </div>
      ) : null}
      <div className="af-section">
        <Facts facts={first} />
      </div>
      {agent.description && agent.role === 'subagent' ? (
        <div className="af-section">
          <h4>Brief</h4>
          <div className="af-pre">{agent.description}</div>
        </div>
      ) : null}
      {task ? <TaskText task={task} reasonShown={failed === 'task'} /> : null}
      <MoreFacts facts={rest} unknown={[...first, ...rest].filter(([, value]) => value === null || value === '')} />
    </>
  )
}

const dependsOn = (task: TaskRecord, state: FlowState) => task.deps.map((dep) => state.tasks[dep]?.displayName ?? state.tasks[dep]?.title ?? dep).join(', ') || undefined

/** Said about a task under "details", on its own page and on its worker's. */
function taskDetails(task: TaskRecord): Fact[] {
  return [
    ['Task kind', <>{task.kind} {task.kind !== 'task' ? <span className="af-muted">(inferred from title)</span> : null}</>],
    ['Task in Orca', task.orcaStatus],
    ['Attempts', `${task.dispatchIds.length}${task.retryCount ? ` (${task.retryCount} retr${task.retryCount > 1 ? 'ies' : 'y'})` : ''}`],
    ['Task created', dateTime(task.createdAt)],
    ['Task completed', dateTime(task.completedAt) ?? undefined],
    ['Run ID', task.runId]
  ]
}

function TaskOverview({ task, state, onChat }: OverviewProps & { task: TaskRecord }) {
  const owner = task.assigneeAgentId ? state.agents[task.assigneeAgentId] : undefined
  const details = taskDetails(task)
  const actions = useActions({ type: 'task', id: task.id }, state)
  return (
    <>
      {task.state === 'FAILED' ? (
        <div className="af-section">
          <FailureCard title="This task failed" reason={failureReason(task)} actions={actions.filter((action) => action.id === 'retry')} onChat={onChat} />
        </div>
      ) : null}
      <div className="af-section">
        <Facts
          facts={[
            ['Status', <StatusText status={taskStatus(task)} />],
            ['Title', task.displayName && task.displayName !== task.title ? task.title : undefined],
            ['Worker', owner ? `${agentName(owner, state)} · ${agentKindLabel(owner.agent)}` : <span className="af-unavailable">Not dispatched</span>],
            ['Depends on', dependsOn(task, state)],
            ['Run', state.runs[task.runId]?.objective]
          ]}
        />
      </div>
      <TaskText task={task} reasonShown={task.state === 'FAILED'} />
      <MoreFacts facts={details} unknown={details.filter(([, value]) => value === null)} />
    </>
  )
}

const failureReason = (task: TaskRecord | undefined) => (task?.result?.message ? { text: task.result.message, detailKey: `result:${task.id}` } : null)

/** What the task gave, and what it asked for. `reasonShown`: why it failed is in the card at the top. */
function TaskText({ task, reasonShown }: { task: TaskRecord; reasonShown: boolean }) {
  return (
    <>
      {task.result && (!reasonShown || task.result.filesModified.length) ? (
        <div className="af-section">
          <h4>Result {task.result.outcome ? <Chip tone={task.result.outcome === 'succeeded' ? 'success' : 'danger'}>{task.result.outcome}</Chip> : null}</h4>
          {task.result.message && !reasonShown ? <FullText key={`result:${task.id}`} preview={task.result.message} detailKey={`result:${task.id}`} bare /> : null}
          {task.result.filesModified.length ? (
            <>
              <h4 style={{ marginTop: 8 }}>Files modified</h4>
              <div className="af-pre">{task.result.filesModified.join('\n')}</div>
            </>
          ) : null}
        </div>
      ) : null}
      {task.spec ? <FullText key={`task:${task.id}`} title="Spec and acceptance criteria" preview={task.spec} detailKey={`task:${task.id}`} /> : null}
    </>
  )
}

function Activity({ events, agent, state }: { events: ReturnType<typeof useFlowView>['events']; agent: AgentRecord | undefined; state: FlowState }) {
  const tools = agent ? state.toolCalls.filter((call) => call.agentId === agent.id).slice(-60).reverse() : []
  const messages = agent ? state.messages.filter((m) => m.fromAgentId === agent.id || m.toAgentId === agent.id).slice(-40).reverse() : []
  return (
    <>
      <div className="af-section">
        <h4>Events</h4>
        {events.length ? (
          [...events].reverse().slice(0, 150).map((event) => (
            <div key={event.id} className="af-timeline-row" style={{ gridTemplateColumns: 'auto 1fr', padding: '2px 0' }}>
              <span className="af-muted">{clock(event.ts)}</span>
              <span className="sum" title={event.summary}>{event.summary}</span>
            </div>
          ))
        ) : (
          <div className="af-muted">No events recorded yet.</div>
        )}
      </div>
      {agent ? (
        <div className="af-section">
          <h4>Tool calls <span className="af-muted">(Orca hooks)</span></h4>
          {tools.length ? (
            tools.map((call) => (
              <div key={`${call.id}-${call.phase}`} style={{ display: 'flex', gap: 6, padding: '2px 0' }}>
                <span className="af-muted af-small">{clock(call.at)}</span>
                <Chip tone={call.phase === 'started' ? 'accent' : 'muted'}>{call.tool}</Chip>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={call.summary}>{call.summary}</span>
              </div>
            ))
          ) : (
            <div className="af-muted">None seen. Orca reports tool calls for agents in Orca terminals on this machine.</div>
          )}
        </div>
      ) : null}
      {messages.length ? (
        <div className="af-section">
          <h4>Messages</h4>
          {messages.map((m) => (
            <div key={m.id} style={{ marginBottom: 8 }}>
              <div>
                <Icon name="message" size={12} /> <b>{m.type}</b> <span className="af-muted af-small">{clock(m.createdAt)}</span>
              </div>
              <div>{m.subject}</div>
              {m.body ? <div className="af-pre" style={{ maxHeight: 140 }}>{m.body}</div> : null}
            </div>
          ))}
        </div>
      ) : null}
    </>
  )
}

function useActions(entity: EntityRef, state: FlowState): EntityAction[] {
  const { client } = useApp()
  return actionsFor(entity, state, whyNoActions(useFlowView(), client.transport.kind))
}

function Controls({ entity, state }: { entity: EntityRef; state: FlowState }) {
  const runAction = useActionRunner()
  const actions = useActions(entity, state)
  if (!actions.length) return <EmptyState icon="settings" title="No controls">Orca offers no plugin controls for this item.</EmptyState>
  return (
    <div className="af-section" style={{ display: 'grid', gap: 10 }}>
      {actions.map((action) => (
        <div key={action.id} style={{ display: 'grid', gap: 4 }}>
          <Button icon={action.icon} variant={action.danger ? 'danger' : 'default'} disabled={action.disabled} onClick={() => runAction(action)} style={{ justifyContent: 'flex-start' }}>
            {action.label}
            {action.viaCoordinator && !action.disabled ? <Chip tone="warning">coordinator</Chip> : null}
          </Button>
          {action.reason ? <div className="af-muted af-small">{action.reason}</div> : null}
        </div>
      ))}
    </div>
  )
}
