// Mode B: how work flows. Run lead → tasks (dependency DAG, parent tasks) → worktrees,
// with open decisions as blocker nodes. Kinds (review/test/merge) are inferred from titles.
import type { FlowState, TaskRecord } from '../../shared/model.ts'
import type { ViewState } from '../state/view-store.ts'
import type { ActivityIndex } from './activity.ts'
import { agentNode, edge, finishedNode, taskNode, worktreeNode } from './node-data.ts'
import { isFinished, taskStanding, taskStatus } from './status.ts'
import type { FlowEdge, FlowNode, Graph, VisualStatus } from './types.ts'
import { matchesSearch, visibleTasks } from './visibility.ts'
import { isCollapsed } from './build-hierarchy.ts'
import { FINISHED_GROUP_MIN, finishedCardId, finishedTask, oldRuns, type Finished } from './finished.ts'
import type { BoardOptions } from './members.ts'

/**
 * The finished tasks of a run that nothing unfinished depends on; dependency chains into live work stay
 * drawn. `tasks` are the run's tasks the view shows.
 */
export function foldableTasks(tasks: TaskRecord[], state: FlowState, now: number, keepId: string | null = null): Map<TaskRecord, Finished> {
  const neededBy = new Set(tasks.filter((t) => !isFinished(taskStatus(t))).flatMap((t) => [...t.deps, ...(t.parentId ? [t.parentId] : [])]))
  const out = new Map<TaskRecord, Finished>()
  for (const task of tasks) {
    if (task.id === keepId || neededBy.has(task.id)) continue
    const info = finishedTask(task, state.runs[task.runId], now)
    if (info) out.set(task, info)
  }
  return out
}

export function buildWorkflow(state: FlowState, view: ViewState, activity: ActivityIndex, now: number, { foldFinished = true, keepId = null }: BoardOptions = {}): Graph {
  const nodes: FlowNode[] = []
  const edges: FlowEdge[] = []
  const old = foldFinished && view.filters.runId === 'all' && !view.filters.activeOnly ? oldRuns(state, now, keepId) : null
  const tasks = visibleTasks(state, view.filters, keepId).filter((task) => !old?.has(task.runId))
  const byRun = new Map<string, TaskRecord[]>()
  for (const task of tasks) {
    const list = byRun.get(task.runId)
    if (list) list.push(task)
    else byRun.set(task.runId, [task])
  }
  const search = view.filters.search

  for (const [runId, runTasks] of byRun) {
    const leadId = `lead:${runId}`
    const lead = state.agents[leadId]
    const collapsed = isCollapsed(view, leadId, !view.filters.activeOnly && state.runs[runId]?.state !== 'active' && view.filters.runId === 'all')
    if (lead) {
      const node = agentNode(lead, state, { childCount: runTasks.length, collapsible: true, collapsed })
      highlight(node, search, state.runs[runId]?.objective)
      nodes.push(node)
    }
    if (collapsed) continue
    const foldable = foldFinished ? foldableTasks(runTasks, state, now, keepId) : new Map<TaskRecord, Finished>()
    let shownTasks = runTasks
    if (foldable.size >= FINISHED_GROUP_MIN) {
      const groupId = finishedCardId(leadId)
      const groupCollapsed = isCollapsed(view, groupId, true)
      const folded = [...foldable.keys()]
      const group = finishedNode(groupId, `Finished tasks (${folded.length})`, [...foldable.values()], folded.map((t) => t.id), groupCollapsed)
      highlight(group, search, ...folded.flatMap((t) => [t.title, t.displayName]))
      nodes.push(group)
      if (lead) edges.push(edge(leadId, groupId, 'hierarchy', 'done', activity, false))
      if (groupCollapsed) shownTasks = runTasks.filter((t) => !foldable.has(t))
    }
    const ids = new Set(shownTasks.map((task) => task.id))
    for (const task of shownTasks) {
      const owner = task.assigneeAgentId ? state.agents[task.assigneeAgentId] : undefined
      const node = taskNode(task, state)
      highlight(node, search, task.title, task.displayName, owner?.title, owner?.model, owner?.agent)
      nodes.push(node)
      const { status } = taskStanding(task, state)
      const liveOwner = Boolean(owner?.live)
      const deps = task.deps.filter((dep) => ids.has(dep))
      if (deps.length) {
        for (const dep of deps) {
          const depTask = state.tasks[dep]
          const category = task.kind === 'review' ? 'review' : task.kind === 'test' ? 'testing' : task.kind === 'merge' ? 'merge' : 'dependency'
          edges.push(edge(dep, task.id, category, depEdgeStatus(depTask, task, state), activity, liveOwner))
        }
      } else if (task.parentId && ids.has(task.parentId)) {
        edges.push(edge(task.parentId, task.id, 'hierarchy', status, activity, liveOwner))
      } else if (lead) {
        edges.push(edge(leadId, task.id, 'assignment', status, activity, liveOwner, 'delegate'))
      }
      // Blockers: open decisions.
      for (const gateId of task.gateIds) {
        const gate = state.gates[gateId]
        if (!gate || gate.status !== 'pending') continue
        const blockerId = `gate:${gateId}`
        nodes.push({
          id: blockerId,
          type: 'blocker',
          position: { x: 0, y: 0 },
          data: {
            kind: 'blocker',
            title: 'Decision needed',
            subtitle: gate.question,
            status: 'blocked',
            entity: { type: 'gate', id: gateId },
            live: false,
            asksYou: true,
            chips: [],
            since: gate.createdAt,
            until: null,
            tokens: null,
            progress: null,
            childCount: 0,
            collapsible: false,
            collapsed: false,
            error: null,
            highlighted: false,
            dimmed: Boolean(search.trim()),
            runId,
            taskId: task.id
          }
        })
        edges.push(edge(blockerId, task.id, 'blocker', 'blocked', activity, false))
      }
      // Worktree the task's worker runs in.
      if (owner?.worktreePath) {
        const wtId = `wt:${owner.worktreePath}`
        if (!nodes.some((n) => n.id === wtId)) {
          const worktree = Object.values(state.worktrees).find((w) => w.path === owner.worktreePath)
          const wtNode = worktreeNode(wtId, owner.worktreePath, worktree, 'idle')
          highlight(wtNode, search, worktree?.branch, owner.worktreePath)
          nodes.push(wtNode)
        }
        edges.push(edge(task.id, wtId, 'worktree', status === 'running' ? 'running' : status === 'done' ? 'done' : 'ready', activity, liveOwner))
      }
    }
  }
  // Worktree node status: busiest task using it.
  for (const node of nodes) {
    if (node.type !== 'worktree') continue
    const incoming = edges.filter((e) => e.target === node.id).map((e) => e.data?.status ?? 'idle')
    node.data.status = incoming.includes('running') ? 'running' : incoming.every((s) => s === 'done') && incoming.length ? 'done' : 'ready'
  }
  return { nodes, edges }
}

function depEdgeStatus(dep: TaskRecord | undefined, task: TaskRecord, state: FlowState): VisualStatus {
  if (!dep) return 'ready'
  const depStatus = taskStatus(dep)
  if (depStatus === 'failed') return 'failed'
  if (depStatus === 'cancelled') return 'cancelled'
  if (depStatus !== 'done') return 'blocked'
  return taskStanding(task, state).status
}

function highlight(node: FlowNode, search: string, ...values: (string | null | undefined)[]): void {
  if (!search.trim()) return
  const hit = matchesSearch(search, node.data.title, node.data.subtitle, ...values)
  node.data.highlighted = hit
  node.data.dimmed = !hit
}
