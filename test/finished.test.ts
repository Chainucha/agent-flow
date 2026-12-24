import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { emptyState, type AgentRecord, type FlowState } from '../src/shared/model.ts'
import { buildRawGraph } from '../src/ui/graph/build-graph.ts'
import { agentItems, bundleSubagents, filterFinished, groupByTime, isBundle, type FinishedItem } from '../src/ui/graph/finished-items.ts'
import { finishedAgents, finishedTask, outcomeSummary } from '../src/ui/graph/finished.ts'
import { assignProjects } from '../src/ui/graph/group-projects.ts'
import { boardMembers, finishedMembers } from '../src/ui/graph/members.ts'
import { cardLabel } from '../src/ui/graph/status.ts'
import { defaultView, type ViewState } from '../src/ui/state/view-store.ts'
import { makeAgent, makeRun, makeTask } from './helpers/fixtures.ts'

const NOW = new Date(2026, 6, 15, 15, 0, 0).getTime()
const SEC = 1000
const MIN = 60 * SEC
const HOUR = 60 * MIN

/** An agent that last changed `ago` ms before NOW. */
const agent = (id: string, ago: number, extra: Partial<AgentRecord> = {}) => makeAgent(id, { role: 'agent', live: false, state: 'done', stateSince: NOW - ago, endedAt: null, lastSeenAt: NOW - ago, worktreePath: '/fx/shop', ...extra })
const sub = (id: string, parentId: string, ago: number, extra: Partial<AgentRecord> = {}) => agent(id, ago, { role: 'subagent', parentId, ...extra })
function stateOf(...agents: AgentRecord[]): FlowState {
  const state = emptyState()
  for (const a of agents) state.agents[a.id] = a
  return state
}
const finishedIds = (state: FlowState, keepId?: string) => [...finishedAgents(state, NOW, keepId).keys()].sort()

describe('when an agent counts as finished', () => {
  it('1. a lead never does; it follows its run', () => {
    assert.deepEqual(finishedIds(stateOf(agent('lead:r', 9 * HOUR, { role: 'lead' }))), [])
  })

  it('2. a live agent never does, whatever its state', () => {
    assert.deepEqual(finishedIds(stateOf(agent('a', HOUR, { live: true, state: 'idle' }), agent('b', HOUR, { live: true, state: 'working' }))), [])
  })

  it('3. an agent stays while a helper of its own is live, at any depth', () => {
    const state = stateOf(agent('top', HOUR), sub('mid', 'top', HOUR), sub('low', 'mid', HOUR, { live: true, state: 'working' }), sub('other', 'top', HOUR))
    assert.deepEqual(finishedIds(state), ['other'])
  })

  it('4. an agent that needs the person stays for two hours', () => {
    assert.deepEqual(finishedIds(stateOf(agent('new', HOUR, { state: 'failed' }), agent('old', 3 * HOUR, { state: 'failed' }))), ['old'])
    assert.deepEqual(finishedIds(stateOf(agent('new', HOUR, { state: 'blocked' }), agent('old', 3 * HOUR, { state: 'blocked' }))), ['old'])
  })

  it('5. a subagent is finished at once, a failed one too: its parent deals with it', () => {
    assert.deepEqual(finishedIds(stateOf(agent('p', 0, { live: true }), sub('done', 'p', SEC), sub('failed', 'p', SEC, { state: 'failed' }))), ['done', 'failed'])
  })

  it('6. any other agent waits five minutes after its last reply', () => {
    const at = (ago: number) => finishedIds(stateOf(agent('a', ago)))
    assert.deepEqual(at(4 * MIN + 59 * SEC), [])
    assert.deepEqual(at(5 * MIN), ['a'])
  })

  it('takes the later of the two times: a resumed agent can keep the end time of its earlier turn', () => {
    assert.deepEqual(finishedIds(stateOf(agent('a', MIN, { endedAt: NOW - 3 * HOUR }))), [])
  })

  it('7. unknown and not live is finished; right after a restart a subagent gets a minute to come back', () => {
    const lost = (ago: number) => finishedIds(stateOf(agent('p', 0, { live: true }), sub('s', 'p', ago, { state: 'unknown' })))
    assert.deepEqual(lost(59 * SEC), [])
    assert.deepEqual(lost(60 * SEC), ['s'])
  })

  it('8. a worker with an open task is finished after three days without any sign of it, and only then', () => {
    const DAY = 24 * HOUR
    const open = (ago: number, extra: Partial<AgentRecord> = {}) => {
      // Orca's worker list still names it, so "last seen" is always now.
      const state = stateOf(agent('w', ago, { role: 'worker', runId: 'r', taskId: 't', state: 'unknown', stateSince: null, startedAt: NOW - ago, lastSeenAt: NOW, ...extra }))
      state.runs.r = makeRun('r')
      state.tasks.t = makeTask('t', { runId: 'r', state: 'RUNNING', createdAt: NOW - ago })
      return state
    }
    assert.deepEqual(finishedIds(open(3 * DAY - MIN)), [])
    assert.deepEqual([...finishedAgents(open(3 * DAY), NOW)], [['w', { at: NOW - 3 * DAY, outcome: 'ended' }]])
    assert.deepEqual(finishedIds(open(9 * DAY, { live: true })), [])
    assert.deepEqual(finishedIds(open(9 * DAY, { startedAt: null }), 'w'), [], 'the open one stays')

    const signs: [string, (state: FlowState) => void][] = [
      ['a message', (state) => state.messages.push({ id: 'm', runId: 'r', fromHandle: null, toHandle: null, fromAgentId: 'w', toAgentId: null, type: 'heartbeat', subject: null, body: null, taskId: null, createdAt: NOW - DAY })],
      ['a tool call', (state) => state.toolCalls.push({ id: 'c', agentId: 'w', terminalId: null, tool: 'Bash', summary: '', at: NOW - DAY, phase: 'finished' })],
      ['a helper', (state) => (state.agents.s = sub('s', 'w', DAY))]
    ]
    for (const [name, add] of signs) {
      const state = open(9 * DAY)
      add(state)
      assert.ok(!finishedIds(state).includes('w'), name)
    }
    const items = agentItems(Object.values(open(30 * DAY).agents), finishedAgents(open(30 * DAY), NOW), open(30 * DAY))
    assert.deepEqual(items.map((i) => [i.id, i.outcome]), [['w', 'ended']], 'and it can be looked up')
  })

  it('the agent a person has open stays, with the agents above it', () => {
    const state = stateOf(agent('p', HOUR), sub('open', 'p', HOUR), sub('other', 'p', HOUR))
    assert.deepEqual(finishedIds(state, 'open'), ['other'])
  })

  it('outcomes: done, failed, stopped, ended', () => {
    const state = stateOf(agent('done', HOUR), agent('failed', 3 * HOUR, { state: 'failed' }), agent('stopped', HOUR, { state: 'done', outcome: 'cancellation' }), agent('aborted', HOUR, { state: 'done', outcome: 'aborted' }), agent('ended', HOUR, { state: 'unknown' }), agent('idle', HOUR, { state: 'idle' }))
    const finished = finishedAgents(state, NOW)
    assert.deepEqual(Object.fromEntries([...finished].map(([id, info]) => [id, info.outcome])), { done: 'done', failed: 'failed', stopped: 'stopped', aborted: 'stopped', ended: 'ended', idle: 'ended' })
    assert.equal(outcomeSummary(finished.values()), '1 done · 1 failed · 2 stopped · 2 ended')
  })

  it('a failed task waits two hours for the person, unless its run is over', () => {
    const failed = (ago: number) => makeTask('t', { runId: 'r', state: 'FAILED', completedAt: NOW - ago })
    const active = makeRun('r', { state: 'active' })
    assert.equal(finishedTask(failed(HOUR), active, NOW), null)
    assert.equal(finishedTask(failed(3 * HOUR), active, NOW)?.outcome, 'failed')
    assert.equal(finishedTask(failed(HOUR), makeRun('r', { state: 'failed' }), NOW)?.outcome, 'failed')
    assert.equal(finishedTask(makeTask('t', { runId: 'r', state: 'RUNNING' }), active, NOW), null)
  })
})

/** A live agent with 3 finished helpers and a live one, a finished agent next to it, and one alone. */
function board(): FlowState {
  const state = stateOf(
    agent('p', 0, { live: true, state: 'working', title: 'Review the billing API' }),
    sub('s1', 'p', 10 * MIN, { title: 'Find callers', branch: 'main' }),
    sub('s2', 'p', 20 * MIN, { title: 'Run tests', state: 'failed' }),
    sub('s3', 'p', 30 * MIN, { title: 'Read the docs' }),
    sub('s4', 'p', 0, { title: 'Still going', live: true, state: 'working' }),
    agent('x', HOUR, { title: 'Alone and done' })
  )
  state.projects.shop = { id: 'shop', name: 'shop', path: '/fx/shop', kind: 'git', hostId: 'local', hidden: false }
  return state
}

function draw(state: FlowState, options = {}, change: (view: ViewState) => void = () => {}) {
  const view = defaultView(false)
  view.filters = { ...view.filters, activeOnly: false }
  change(view)
  return buildRawGraph(state, [], view, NOW, options)
}
const ids = (graph: ReturnType<typeof draw>) => graph.nodes.map((n) => n.id).sort()

describe('the Finished card', () => {
  it('stands for two or more finished agents under one parent; a single one keeps its card', () => {
    const graph = draw(board())
    assert.deepEqual(ids(graph), ['finished:p', 'p', 's4', 'ws:/fx/shop', 'x'])
    const { data } = graph.nodes.find((n) => n.id === 'finished:p')!
    assert.equal(data.title, 'Finished (3)')
    assert.equal(data.subtitle, '2 done · 1 failed')
    assert.equal(data.status, 'failed')
    assert.equal(data.collapsed, true)
    assert.equal(cardLabel(data), 'Finished (3): 2 done · 1 failed')
  })

  it('opens in place', () => {
    const graph = draw(board(), {}, (view) => (view.collapsed = { 'finished:p': false }))
    for (const id of ['s1', 's2', 's3']) assert.ok(graph.edges.some((e) => e.source === 'finished:p' && e.target === id), id)
  })

  it('sits in the project box of the agents inside it, and lights up when a search matches one of them', () => {
    const state = board()
    const graph = draw(state, {}, (view) => (view.filters.search = 'find callers'))
    const card = graph.nodes.find((n) => n.id === 'finished:p')!
    assert.equal(card.data.highlighted, true)
    assert.equal(assignProjects(graph, state).get(card.id)?.name, 'shop')
  })

  it('is not drawn in a replay, where nothing is live', () => {
    assert.deepEqual(ids(draw(board(), { foldFinished: false })), ['p', 's1', 's2', 's3', 's4', 'ws:/fx/shop', 'x'])
  })

  it('leaves the agent a person has open on the board, under All and under Active', () => {
    assert.ok(ids(draw(board(), { keepId: 's1' })).includes('s1'))
    const active = (keepId: string | null) => ids(draw(board(), { keepId }, (view) => (view.filters.activeOnly = true)))
    assert.deepEqual(active(null), ['p', 's4', 'ws:/fx/shop'])
    assert.deepEqual(active('x'), ['p', 's4', 'ws:/fx/shop', 'x'])
  })

  it('Active shows nothing when everything is idle', () => {
    const state = stateOf(agent('a', HOUR), sub('b', 'a', HOUR))
    assert.deepEqual(ids(draw(state, {}, (view) => (view.filters.activeOnly = true))), [])
  })

  it('a worktree with only finished agents starts closed; old subagents of an agent that left go with it', () => {
    assert.deepEqual(ids(draw(stateOf(agent('a', HOUR), agent('b', HOUR)))), ['ws:/fx/shop'])
    assert.deepEqual(ids(draw(stateOf(agent('a', 3 * HOUR), sub('b', 'a', 3 * HOUR)))), [])
  })

  it('Workflow folds finished tasks that nothing unfinished depends on', () => {
    const state = emptyState()
    state.runs.r = makeRun('r')
    state.agents['lead:r'] = makeAgent('lead:r', { role: 'lead', runId: 'r' })
    const task = (id: string, taskState: 'DONE' | 'FAILED' | 'RUNNING', deps: string[] = [], ago = HOUR) => (state.tasks[id] = makeTask(id, { runId: 'r', state: taskState, deps, completedAt: taskState === 'RUNNING' ? null : NOW - ago }))
    task('needed', 'DONE')
    task('running', 'RUNNING', ['needed'])
    task('old1', 'DONE')
    task('old2', 'FAILED', [], 3 * HOUR)
    task('failedNow', 'FAILED')
    const workflow = (options = {}) => draw(state, options, (view) => (view.mode = 'workflow'))
    assert.deepEqual(ids(workflow()), ['failedNow', 'finished:lead:r', 'lead:r', 'needed', 'running'])
    assert.equal(workflow().nodes.find((n) => n.id === 'finished:lead:r')!.data.title, 'Finished tasks (2)')
    assert.ok(ids(workflow({ keepId: 'old1' })).includes('old1'), 'the open task stays; one finished task alone keeps its card')
    assert.ok(!ids(workflow({ foldFinished: false })).some((id) => id.startsWith('finished:')))
  })

  it('counts exactly the agents its list shows', () => {
    const state = board()
    const members = boardMembers(state, { ...defaultView(false).filters, activeOnly: false }, NOW)
    assert.deepEqual(finishedMembers(members, 'p').map((a) => a.id).sort(), draw(state).nodes.find((n) => n.id === 'finished:p')!.data.foldedIds!.slice().sort())
  })
})

describe('the Finished list', () => {
  const row = (id: string, ago: number, extra: Partial<FinishedItem> = {}): FinishedItem => ({ id, name: id, detail: '', agentKind: 'claude', project: { key: 'shop', name: 'shop' }, parent: null, outcome: 'done', at: NOW - ago, text: id, ...extra })

  it('is newest first and found by any word a person knows about it', () => {
    const state = board()
    const items = agentItems(Object.values(state.agents), finishedAgents(state, NOW), state)
    assert.deepEqual(items.map((i) => i.id), ['s1', 's2', 's3', 'x'])
    const find = (query: string) => filterFinished(items, { query }, NOW).map((i) => i.id)
    assert.deepEqual(find('CALLERS find'), ['s1'])
    assert.deepEqual(find('main'), ['s1'], 'by branch')
    assert.deepEqual(find('shop'), ['s1', 's2', 's3', 'x'], 'by project')
    assert.deepEqual(find('nothing like this'), [])
  })

  it('filters by time, result and project together', () => {
    const items = [row('now', 5 * MIN), row('morning', 5 * HOUR, { outcome: 'failed' }), row('yesterday', 20 * HOUR, { outcome: 'stopped' }), row('old', 90 * HOUR, { outcome: 'ended', project: { key: 'api', name: 'api' } })]
    const pick = (filter: Parameters<typeof filterFinished>[1]) => filterFinished(items, filter, NOW).map((i) => i.id)
    assert.deepEqual(pick({ time: 'hour' }), ['now'])
    assert.deepEqual(pick({ time: 'today' }), ['now', 'morning'])
    assert.deepEqual(pick({ time: '3days' }), ['now', 'morning', 'yesterday'])
    assert.deepEqual(pick({ result: 'failed' }), ['morning'])
    assert.deepEqual(pick({ result: 'other' }), ['yesterday', 'old'])
    assert.deepEqual(pick({ projectKey: 'api' }), ['old'])
    assert.deepEqual(pick({ projectKey: 'api', result: 'done' }), [])
  })

  it('puts two or more subagents of one parent in one row, where the newest of them was', () => {
    const of = (id: string) => ({ parent: { id, name: id, agentKind: 'claude' } })
    const rows = bundleSubagents([row('a', 1 * MIN), row('b', 2 * MIN, of('p')), row('c', 3 * MIN, of('q')), row('d', 4 * MIN, of('p'))])
    assert.deepEqual(rows.map((r) => (isBundle(r) ? [r.parent.id, ...r.items.map((i) => i.id)] : r.id)), ['a', ['p', 'b', 'd'], 'c'])
  })

  it('groups by the calendar day of the person', () => {
    const groups = groupByTime([row('a', 5 * MIN), row('b', 2 * HOUR), row('c', 16 * HOUR), row('d', 40 * HOUR)], NOW)
    assert.deepEqual(groups.map((g) => [g.title, g.items.map((i) => i.id)]), [['Last hour', ['a']], ['Earlier today', ['b']], ['Yesterday', ['c']], ['Older', ['d']]])
  })
})

describe('old runs leave the board', () => {
  const setup = (endedAgo: number | null, run: Partial<Parameters<typeof makeRun>[1]> = {}, worker: Partial<AgentRecord> = {}) => {
    const ago = endedAgo ?? 9 * HOUR
    const state = stateOf(agent('lead:r', ago, { role: 'lead', runId: 'r', state: 'unknown' }), agent('w', ago, { role: 'worker', runId: 'r', taskId: 't', parentId: 'lead:r', attempt: 'over', ...worker }))
    state.runs.r = makeRun('r', { state: 'completed', endedAt: endedAgo === null ? null : NOW - endedAgo, ...run })
    state.tasks.t = makeTask('t', { runId: 'r', state: 'DONE', assigneeAgentId: 'w', completedAt: NOW - ago })
    return state
  }
  const cards = (state: FlowState, filters: Partial<ViewState['filters']> = {}, options = {}) =>
    (['hierarchy', 'workflow'] as const).map((mode) => {
      const view = defaultView(false)
      return buildRawGraph(state, [], { ...view, mode, filters: { ...view.filters, activeOnly: false, ...filters } }, NOW, options).nodes.some((node) => node.id === 'lead:r')
    })

  it('in both views, completed or failed', () => {
    assert.deepEqual(cards(setup(3 * HOUR)), [false, false])
    assert.deepEqual(cards(setup(3 * HOUR, { state: 'failed' })), [false, false])
  })

  it('not before two hours, and not while the run is open or has no end time', () => {
    assert.deepEqual(cards(setup(HOUR)), [true, true])
    assert.deepEqual(cards(setup(3 * HOUR, { state: 'active' })), [true, true])
    assert.deepEqual(cards(setup(null)), [true, true])
  })

  it('not while one of its agents still works', () => {
    assert.deepEqual(cards(setup(3 * HOUR, {}, { live: true, state: 'working', attempt: 'open' })), [true, true])
  })

  it('and come back when picked in the run list, opened, or replayed', () => {
    assert.deepEqual(cards(setup(3 * HOUR), { runId: 'r' }), [true, true])
    for (const keepId of ['lead:r', 'w', 't']) assert.deepEqual(cards(setup(3 * HOUR), {}, { keepId }), [true, true], keepId)
    assert.deepEqual(cards(setup(3 * HOUR), {}, { foldFinished: false }), [true, true])
  })
})
