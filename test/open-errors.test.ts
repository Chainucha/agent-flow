import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorEvents } from '../src/ui/graph/open-errors.ts'
import { emptyState } from '../src/shared/model.ts'
import { makeAgent, makeEvent, makeRun, makeTask } from './helpers/fixtures.ts'

const NOW = 10_000_000
const failedRun = () => {
  const state = emptyState()
  state.runs.r = makeRun('r')
  state.agents.w = makeAgent('w', { title: 'Worker', role: 'worker', runId: 'r', taskId: 't', state: 'failed', endedAt: NOW - 60_000 })
  state.tasks.t = makeTask('t', { title: 'Tests', runId: 'r', state: 'FAILED', assigneeAgentId: 'w', completedAt: NOW - 60_000 })
  return state
}
const facts = (events: ReturnType<typeof errorEvents>) => events.map(({ kind, entityId, ts, runId }) => [kind, entityId, ts, runId])

test('a failure nobody saw happen is listed as long as it needs the person', () => {
  const state = failedRun()
  assert.deepEqual(facts(errorEvents([], state, NOW)), [['task.failed', 't', NOW - 60_000, 'r']], 'the task and its worker are one failure')
  assert.deepEqual(errorEvents([], state, null), [], 'not in a replay')
  assert.deepEqual(errorEvents([], state, NOW + 3 * 60 * 60 * 1000), [], 'not when it is history')
})

test('a recorded failure is listed once, and an earlier attempt does not hide the new one', () => {
  const state = failedRun()
  for (const entityId of ['t', 'w']) {
    const seen = makeEvent('e', { kind: entityId === 't' ? 'task.failed' : 'agent.failed', entityId, ts: NOW - 58_000 })
    assert.deepEqual(errorEvents([seen], state, NOW), [seen])
  }
  const earlier = makeEvent('e', { kind: 'task.failed', entityId: 't', ts: NOW - 600_000 })
  assert.equal(errorEvents([earlier], state, NOW).length, 2)
})

test('an open decision is listed, a question from an agent at work is not', () => {
  const state = emptyState()
  state.runs.r = makeRun('r')
  state.tasks.t = makeTask('t', { title: 'Tests', runId: 'r', state: 'BLOCKED' })
  state.gates.g = { id: 'g', taskId: 't', question: 'Which database?', status: 'pending', resolution: null, createdAt: NOW - 5 }
  state.agents.a = makeAgent('a', { live: true, state: 'blocked' })
  assert.deepEqual(errorEvents([], state, NOW).map((event) => [event.kind, event.entityId, event.summary]), [['task.blocked', 't', 'Decision gate: Which database?']])
})
