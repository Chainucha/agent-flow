import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_TIMELINE } from '../src/shared/events.ts'
import { emptyState } from '../src/shared/model.ts'
import { fitSnapshot, PANEL_SNAPSHOT_BUDGET } from '../src/worker/transport/snapshot-budget.ts'
import { makeAgent, makeEvent, makeMessage, makeTask } from './helpers/fixtures.ts'

describe('fitSnapshot', () => {
  it('returns a small snapshot unchanged', () => {
    const snapshot = { state: emptyState(), events: [makeEvent('e1')] }
    assert.equal(fitSnapshot(snapshot), snapshot)
  })

  it('trims events, message bodies and task text until it fits the budget', () => {
    const state = emptyState()
    for (let i = 0; i < 200; i++) state.tasks[`t${i}`] = makeTask(`t${i}`, { spec: 'x'.repeat(5000) })
    state.messages = Array.from({ length: 200 }, (_, i) => makeMessage(`m${i}`, { body: 'y'.repeat(3000) }))
    const events = Array.from({ length: 1000 }, (_, i) => makeEvent(`e${i}`, { summary: 'z'.repeat(200) }))
    const budget = 300 * 1024
    const fitted = fitSnapshot({ state, events }, budget)
    assert.ok(Buffer.byteLength(JSON.stringify(fitted)) <= budget)
    assert.equal(Object.keys(fitted.state.tasks).length, 200, 'tasks are kept, only their text shrinks')
    assert.ok(fitted.events.length < 1000)
  })

  it('drops the oldest finished subagents when agents alone exceed the budget', () => {
    const state = emptyState()
    const add = (id: string, o: Parameters<typeof makeAgent>[1]) => (state.agents[id] = makeAgent(id, { description: 'd'.repeat(300), state: 'done', live: false, ...o }))
    add('lead', { role: 'lead', lastSeenAt: 1 })
    add('parent', { lastSeenAt: 1 })
    add('live', { role: 'subagent', parentId: 'parent', live: true, state: 'working', lastSeenAt: 1 })
    add('asking', { state: 'blocked', lastSeenAt: 1 })
    add('worker', { role: 'worker', runId: 'run_1', lastSeenAt: 1 })
    for (let i = 0; i < 600; i++) add(`s${i}`, { role: 'subagent', parentId: 'parent', lastSeenAt: 100 + i })
    const budget = 300 * 1024
    const { state: fitted } = fitSnapshot({ state, events: [] }, budget)
    assert.ok(Buffer.byteLength(JSON.stringify({ state: fitted, events: [] })) <= budget)
    for (const id of ['lead', 'parent', 'live', 'asking', 'worker', 's599']) assert.ok(fitted.agents[id], `${id} is kept`)
    assert.equal(fitted.agents.s0, undefined)
    assert.equal(Object.keys(state.agents).length, 605, 'the store itself is untouched')
  })

  it('three days of finished subagents and a full timeline fit the panel, with every live agent', () => {
    const state = emptyState()
    const filled = { description: 'd'.repeat(300), title: 't'.repeat(100), worktreePath: '/home/person/projects/some-repository/worktrees/feature', branch: 'feature/some-branch', model: 'claude-sonnet-5-6' }
    for (let i = 0; i < 20; i++) state.agents[`live${i}`] = makeAgent(`live${i}`, { ...filled, live: true, state: 'working' })
    for (let i = 0; i < 130; i++) state.agents[`s${i}`] = makeAgent(`s${i}`, { ...filled, role: 'subagent', parentId: `live${i % 20}`, live: false, state: 'done', lastSeenAt: i })
    const events = Array.from({ length: MAX_TIMELINE }, (_, i) => makeEvent(`subagent.spawned:e${i}`, { summary: 'z'.repeat(200) }))
    const fitted = fitSnapshot({ state, events })
    assert.ok(Buffer.byteLength(JSON.stringify(fitted)) <= PANEL_SNAPSHOT_BUDGET)
    assert.equal(Object.values(fitted.state.agents).filter((agent) => agent.live).length, 20)
    assert.equal(Object.keys(fitted.state.agents).length, 150, 'no finished subagent has to go either')
  })

  it('drops finished tasks last and keeps open ones', () => {
    const state = emptyState()
    for (let i = 0; i < 900; i++) state.tasks[`t${i}`] = makeTask(`t${i}`, { state: i % 9 ? 'DONE' : 'RUNNING', completedAt: i })
    const budget = 200 * 1024
    const fitted = fitSnapshot({ state, events: [] }, budget)
    assert.ok(Buffer.byteLength(JSON.stringify(fitted)) <= budget)
    assert.equal(Object.values(fitted.state.tasks).filter((t) => t.state === 'RUNNING').length, 100)
  })
})
