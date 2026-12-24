import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { emptyState, type AgentRecord, type FlowState } from '../src/shared/model.ts'
import { buildActivity } from '../src/ui/graph/activity.ts'
import { buildHierarchy } from '../src/ui/graph/build-hierarchy.ts'
import { defaultView, type ViewState } from '../src/ui/state/view-store.ts'
import { buildWorkflow } from '../src/ui/graph/build-workflow.ts'
import { makeAgent, makeRun, makeTask } from './helpers/fixtures.ts'

const NOW = 1_000_000
const WF = 'wf_abc12345xyz'
const GROUP = `workflow:parent:${WF}`

/** One standalone parent agent with a workflow run under it; `live` toggles the whole run. */
function scenario(live: boolean, extra: Partial<AgentRecord>[] = []): FlowState {
  const state = emptyState()
  const member = (id: string, phase: string, startedAt: number) => makeAgent(id, { role: 'subagent', parentId: 'parent', workflowId: WF, workflowPhase: phase, title: `${phase}: ${id}`, live, state: live ? 'working' : 'done', startedAt, lastSeenAt: NOW })
  state.agents.parent = makeAgent('parent', { role: 'agent', live: true, state: 'working', lastSeenAt: NOW, worktreePath: '/wt' })
  // Deliberately out of order: Verify first, Review members in reverse start order.
  state.agents.v1 = member('v1', 'Verify', NOW - 100)
  state.agents.r2 = member('r2', 'Review', NOW - 500)
  state.agents.r1 = member('r1', 'Review', NOW - 900)
  state.agents.plain = makeAgent('plain', { role: 'subagent', parentId: 'parent', live, state: live ? 'working' : 'done', startedAt: NOW - 50, lastSeenAt: NOW })
  for (const agent of extra) state.agents[agent.id!] = makeAgent(agent.id!, agent)
  return state
}

function build(state: FlowState, collapsed: ViewState['collapsed'] = {}) {
  const view = defaultView(false)
  view.filters = { ...view.filters, activeOnly: false }
  view.collapsed = collapsed
  return buildHierarchy(state, view, buildActivity([], NOW), NOW)
}

describe('workflow runs in the hierarchy view', () => {
  it('groups subagents that share a workflowId under one node per run', () => {
    const { nodes } = build(scenario(true))
    const group = nodes.find((node) => node.id === GROUP)
    assert.ok(group, 'one group node per workflow')
    assert.equal(group.data.title, 'Workflow wf_abc12')
    assert.equal(group.data.groupKind, 'workflow')
    assert.equal(group.data.childCount, 3)
    assert.equal(group.data.status, 'running')
    assert.equal(group.data.live, true)
    // Subagents outside the run still hang off the parent directly.
    assert.ok(nodes.some((node) => node.id === 'plain'))
  })

  it('orders members by phase of first appearance, then by start time, and summarises the phases', () => {
    const { nodes } = build(scenario(true))
    const group = nodes.find((node) => node.id === GROUP)!
    assert.equal(group.data.subtitle, 'Review 2 · Verify 1')
    const members = nodes.filter((node) => ['r1', 'r2', 'v1'].includes(node.id)).map((node) => node.id)
    assert.deepEqual(members, ['r1', 'r2', 'v1'])
    // The group comes before its members, as the parent does for its children.
    assert.ok(nodes.findIndex((node) => node.id === GROUP) < nodes.findIndex((node) => node.id === 'r1'))
  })

  it('rewires member edges to the group and the group to the parent', () => {
    const { edges } = build(scenario(true))
    const parentToGroup = edges.find((e) => e.source === 'parent' && e.target === GROUP)
    assert.ok(parentToGroup, 'parent → group edge')
    assert.equal(parentToGroup.data?.category, 'hierarchy')
    for (const id of ['r1', 'r2', 'v1']) {
      assert.ok(edges.some((e) => e.source === GROUP && e.target === id), `group → ${id}`)
      assert.ok(!edges.some((e) => e.source === 'parent' && e.target === id), `no parent → ${id}`)
    }
    assert.ok(edges.some((e) => e.source === 'parent' && e.target === 'plain'), 'plain subagent still attaches to the parent')
  })

  it('collapses by default once the run has finished; an explicit choice wins', () => {
    const done = scenario(false)
    const folded = build(done)
    const group = folded.nodes.find((node) => node.id === GROUP)!
    assert.equal(group.data.collapsed, true)
    assert.equal(group.data.status, 'done')
    assert.ok(!folded.nodes.some((node) => node.id === 'r1'), 'members hidden while collapsed')
    assert.ok(folded.edges.some((e) => e.source === 'parent' && e.target === GROUP), 'the folded group still hangs off the parent')

    const opened = build(done, { [GROUP]: false })
    assert.equal(opened.nodes.find((node) => node.id === GROUP)!.data.collapsed, false)
    assert.ok(opened.nodes.some((node) => node.id === 'r1'))

    const running = build(scenario(true), { [GROUP]: true })
    assert.equal(running.nodes.find((node) => node.id === GROUP)!.data.collapsed, true, 'a running run can be folded by hand')
  })

  it('keeps a finished run as one folded card rather than inside the Finished group', () => {
    const { nodes } = build(scenario(false))
    assert.ok(nodes.some((node) => node.id === GROUP))
    assert.ok(!nodes.some((node) => node.data.groupKind === 'finished'))
  })
})

describe('the workflow view', () => {
  it('draws no running line at a task that waits for the person', () => {
    const state = emptyState()
    state.runs.r = makeRun('r')
    state.agents['lead:r'] = makeAgent('lead:r', { role: 'lead', runId: 'r', live: true, state: 'working' })
    state.agents.w = makeAgent('w', { role: 'worker', runId: 'r', taskId: 't', live: true, state: 'working', worktreePath: '/wt' })
    state.tasks.t = makeTask('t', { runId: 'r', state: 'RUNNING', assigneeAgentId: 'w' })
    const view = defaultView(false)
    view.filters = { ...view.filters, activeOnly: false }
    const lines = () => buildWorkflow(state, view, buildActivity([], NOW), NOW).edges.filter((e) => e.source === 't' || e.target === 't').map((e) => e.data!.status)
    assert.ok(lines().length > 0 && lines().every((status) => status === 'running'))
    state.agents.w.state = 'blocked'
    assert.ok(!lines().includes('running'), String(lines()))
  })
})
