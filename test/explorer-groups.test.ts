// The sidebar's groups: every agent in exactly one, and the number that needs the person equal to the toolbar's.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { emptyState, type AgentRecord, type FlowState, type GateRecord } from '../src/shared/model.ts'
import { buildRawGraph } from '../src/ui/graph/build-graph.ts'
import { agentGroups, type AgentRow } from '../src/ui/graph/agent-groups.ts'
import { attentionItems } from '../src/ui/graph/attention.ts'
import { defaultView } from '../src/ui/state/view-store.ts'
import { makeAgent, makeRun, makeTask } from './helpers/fixtures.ts'

const NOW = 1_800_000_000_000
const MIN = 60_000

const live = (id: string, extra: Partial<AgentRecord> = {}) => makeAgent(id, { live: true, state: 'working', startedAt: NOW - 10 * MIN, stateSince: NOW - 5 * MIN, lastSeenAt: NOW, worktreePath: '/fx/shop', ...extra })
const gone = (id: string, extra: Partial<AgentRecord> = {}) => live(id, { live: false, state: 'done', stateSince: NOW - 30 * MIN, ...extra })
const sub = (id: string, parentId: string, extra: Partial<AgentRecord> = {}) => live(id, { role: 'subagent', parentId, ...extra })

function stateOf(...agents: AgentRecord[]): FlowState {
  const state = emptyState()
  for (const a of agents) state.agents[a.id] = a
  return state
}
const group = (state: FlowState, extra: Partial<Parameters<typeof agentGroups>[1]> = {}) => agentGroups(state, { search: '', runId: 'all', projectKey: 'all', now: NOW, ...extra })
const ids = (rows: AgentRow[]): unknown[] => rows.map((row) => (row.subagents.length ? [row.id, ...ids(row.subagents)] : row.id))
const summary = (state: FlowState, extra = {}) => {
  const g = group(state, extra)
  return { attention: g.attention.map((r) => r.item.selectId), working: ids(g.working), waiting: ids(g.waiting), finished: g.finished.map((r) => r.id) }
}

describe('the sidebar groups', () => {
  it('put each agent in the first group that fits', () => {
    const state = stateOf(live('blocked', { state: 'blocked' }), live('busy'), live('idle', { state: 'idle' }), gone('just', { stateSince: NOW - MIN }), gone('old'))
    assert.deepEqual(summary(state), { attention: ['blocked'], working: ['busy'], waiting: ['idle', 'just'], finished: ['old'] })
  })

  it('keep working subagents under the agent they started from, at any depth, and count them', () => {
    const g = group(stateOf(live('p'), sub('a', 'p'), sub('b', 'a')))
    assert.deepEqual(ids(g.working), [['p', 'a', 'b']])
    assert.equal(g.counts.working, 3)
  })

  it('call a parent working while its subagents are, even after its own reply', () => {
    const state = stateOf(gone('p'), sub('a', 'p'))
    assert.deepEqual(summary(state).working, [['p', 'a']])
    assert.equal(group(state).working[0].status, 'running')
  })

  it('list a subagent by itself when its parent needs the person', () => {
    assert.deepEqual(summary(stateOf(live('p', { state: 'blocked' }), sub('a', 'p'))), { attention: ['p'], working: ['a'], waiting: [], finished: [] })
  })

  it('show the lead of an active run, not of a past one', () => {
    const state = stateOf(live('lead:r1', { role: 'lead', runId: 'r1', live: false, state: 'unknown' }), live('w', { role: 'worker', runId: 'r1' }), live('lead:r2', { role: 'lead', runId: 'r2', live: false, state: 'done' }))
    state.runs = { r1: makeRun('r1'), r2: makeRun('r2', { state: 'completed' }) }
    assert.deepEqual(summary(state).working, ['lead:r1', 'w'])
    assert.deepEqual(summary(state).waiting, [])
  })

  it('say of a lead what its card says, and put it in that group', () => {
    const lead = (runId: string, extra: Partial<AgentRecord> = {}) => live(`lead:${runId}`, { role: 'lead', runId, live: false, state: 'unknown', ...extra })
    const state = stateOf(lead('r1'), live('w', { role: 'worker', runId: 'r1', live: false, state: 'unknown', taskId: 't' }), lead('r2', { live: true, state: 'waiting' }))
    state.runs = { r1: makeRun('r1'), r2: makeRun('r2') }
    state.tasks = { t: makeTask('t', { runId: 'r1', state: 'RUNNING' }) }
    const g = group(state)
    assert.deepEqual([ids(g.working), ids(g.waiting)], [['lead:r1'], ['w', 'lead:r2']])
    const view = defaultView(false)
    const cards = buildRawGraph(state, [], { ...view, filters: { ...view.filters, activeOnly: false } }, NOW).nodes
    for (const row of [...g.working, ...g.waiting]) assert.equal(row.status, cards.find((card) => card.id === row.id)!.data.status, row.id)
  })

  it('leave out an attempt that a retry replaced, whatever its state, as the board does', () => {
    for (const extra of [{}, { state: 'blocked' }, { live: false, state: 'failed', stateSince: NOW - MIN }, { live: false, state: 'done', attempt: 'over', stateSince: NOW - 30 * MIN }] as Partial<AgentRecord>[]) {
      const state = stateOf(live('dispatch:1', { role: 'worker', runId: 'r1', dispatchId: '1', ...extra }), live('dispatch:2', { role: 'worker', runId: 'r1', dispatchId: '2', retryOfDispatchId: '1' }))
      state.runs = { r1: makeRun('r1') }
      assert.deepEqual(summary(state), { attention: [], working: ['dispatch:2'], waiting: [], finished: [] })
      assert.deepEqual(attentionItems(state, NOW), [], 'and the toolbar does not count it either')
    }
  })

  it('list exactly what the toolbar counts, also with a run or project chosen', () => {
    const state = stateOf(live('blocked', { state: 'blocked' }), live('x'))
    state.runs = { run_1: makeRun('run_1') }
    state.tasks = { t: makeTask('t', { state: 'FAILED', completedAt: NOW - MIN, assigneeAgentId: 'x' }) }
    const gate = (id: string, question: string): GateRecord => ({ id, taskId: 't', question, status: 'pending', resolution: null, createdAt: NOW })
    state.gates = { g1: gate('g1', 'Which date?'), g2: gate('g2', 'Which name?') }
    for (const filter of [{}, { runId: 'other' }, { projectKey: 'other' }]) {
      const rows = group(state, filter).attention
      assert.deepEqual(rows.map((r) => r.item), attentionItems(state, NOW))
      assert.equal(new Set(rows.map((r) => r.item.selectId)).size, rows.length, 'two decisions on one task are two rows')
    }
  })

  it('list a failure once: under its task, where a search for the worker finds it too', () => {
    const state = stateOf(live('w', { role: 'worker', runId: 'run_1', taskId: 't', title: 'Tester', live: false, state: 'failed', stateSince: NOW - MIN }), live('x'))
    state.runs = { run_1: makeRun('run_1') }
    state.tasks = { t: makeTask('t', { title: 'Write tests', state: 'FAILED', completedAt: NOW - MIN, assigneeAgentId: 'w' }) }
    assert.deepEqual(summary(state), { attention: ['t'], working: ['x'], waiting: [], finished: [] })
    assert.deepEqual(summary(state, { search: 'tester' }), { attention: ['t'], working: [], waiting: [], finished: [] })
    assert.equal(group(state).needYou, attentionItems(state, NOW).length)
    state.agents.w0 = { ...state.agents.w, id: 'w0', title: 'First try' }
    assert.deepEqual(summary(state, { search: 'first try' }), { attention: ['t'], working: [], waiting: [], finished: [] }, 'an earlier try that no retry replaced, too')
    delete state.agents.w0
    state.tasks.t.state = 'RETRYING'
    assert.deepEqual(summary(state).attention, ['w'], 'without a failed task the worker has its own row')
  })

  it('keep a worker in its own group while its task waits for a decision, and find the decision by its name', () => {
    const state = stateOf(live('w', { role: 'worker', runId: 'run_1', taskId: 't', title: 'Tester' }))
    state.tasks = { t: makeTask('t', { title: 'Write tests', state: 'BLOCKED', assigneeAgentId: 'w' }) }
    state.gates = { g: { id: 'g', taskId: 't', question: 'Which date?', status: 'pending', resolution: null, createdAt: NOW } }
    assert.deepEqual(summary(state), { attention: ['gate:g'], working: ['w'], waiting: [], finished: [] })
    assert.deepEqual(group(state, { search: 'tester' }).attention.map((r) => [r.item.selectId, r.agentKind]), [['gate:g', state.agents.w.agent]])
  })

  it('follow the run and the project; a worker of the run brings its subagents', () => {
    const state = stateOf(live('w', { role: 'worker', runId: 'r1' }), sub('a', 'w'), live('other'))
    state.runs = { r1: makeRun('r1') }
    assert.deepEqual(summary(state, { runId: 'r1' }).working, [['w', 'a']])
    assert.deepEqual(summary(state, { projectKey: 'nowhere' }).working, [])
  })

  it('list every match of a search by itself, by any word a person knows about it', () => {
    const state = stateOf(live('p', { title: 'Review billing', branch: 'fix/tax' }), sub('a', 'p', { description: 'Read the refund rules', model: 'claude-opus-5-6' }), gone('old', { title: 'Refund email' }))
    assert.deepEqual(summary(state, { search: 'refund' }), { attention: [], working: ['a'], waiting: [], finished: ['old'] })
    assert.deepEqual(summary(state, { search: 'OPUS rules' }).working, ['a'])
    assert.deepEqual(summary(state, { search: 'fix/tax' }).working, ['p'])
  })

  it('find an agent by the task it works on, as the board does', () => {
    const state = stateOf(live('w', { taskId: 't' }), live('x'))
    state.tasks.t = makeTask('t', { title: 'Session API', assigneeAgentId: 'w' })
    assert.deepEqual(summary(state, { search: 'session' }).working, ['w'])
  })

  it('keep their order while agents change state', () => {
    const agents = [live('a', { startedAt: NOW - 3 * MIN }), live('b', { startedAt: NOW - 2 * MIN }), live('c', { startedAt: NOW - MIN })]
    const before = summary(stateOf(...agents)).working
    const after = summary(stateOf(...agents.map((x) => ({ ...x, stateSince: NOW, lastSeenAt: NOW + 1 })).reverse())).working
    assert.deepEqual(before, ['c', 'b', 'a'])
    assert.deepEqual(after, before)
  })

  it('call nothing working or urgent in a replay, and a worker with an open task not finished', () => {
    const state = stateOf(live('b', { state: 'blocked', live: false }), live('w', { live: false }), live('open', { role: 'worker', live: false, taskId: 't' }))
    state.tasks = { t: makeTask('t', { state: 'RUNNING' }) }
    assert.deepEqual(summary(state, { replay: true }), { attention: [], working: [], waiting: ['open'], finished: ['b', 'w'] })
  })
})
