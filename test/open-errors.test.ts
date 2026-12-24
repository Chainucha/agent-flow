import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyState } from '../src/shared/model.ts'
import { errorEvents, newErrors } from '../src/ui/graph/open-errors.ts'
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

test('a recorded failure is listed once, whatever the clocks say', () => {
  const state = failedRun()
  for (const seen of [makeEvent('e', { kind: 'task.failed', entityId: 't', ts: NOW - 58_000 }), makeEvent('e', { kind: 'agent.failed', entityId: 'w', ts: NOW - 70_000 })]) {
    assert.deepEqual(errorEvents([seen], state, NOW), [seen])
    // The run ends, and the worker's terminal closes later: now it is the agent that failed, with a newer time.
    const ended = { ...state, runs: { r: makeRun('r', { state: 'failed' }) }, agents: { w: { ...state.agents.w, stateSince: NOW - 1000 } } }
    assert.deepEqual(errorEvents([seen], ended, NOW), [seen])
  }
})

test('the failure of an earlier attempt does not hide the new one', () => {
  const events = [makeEvent('e1', { kind: 'task.failed', entityId: 't', ts: 1 }), makeEvent('e2', { kind: 'task.assigned', entityId: 't', targetId: 'w', ts: 2 })]
  assert.deepEqual(errorEvents(events, failedRun(), NOW).map((event) => event.id), ['e1', 'open:t'])
})

test('every open decision is listed, a question from an agent at work is not', () => {
  const state = emptyState()
  state.runs.r = makeRun('r')
  state.tasks.t = makeTask('t', { title: 'Tests', runId: 'r', state: 'BLOCKED' })
  const gate = (id: string, question: string) => ({ id, taskId: 't', question, status: 'pending', resolution: null, createdAt: null })
  state.gates = { a: gate('a', 'Which database?'), b: gate('b', 'Which port?') }
  state.agents.a = makeAgent('a', { live: true, state: 'blocked' })
  const recorded = makeEvent('gate:b', { kind: 'task.blocked', entityId: 't', ts: NOW, summary: 'Decision gate: Which port?' })
  assert.deepEqual(errorEvents([recorded], state, NOW).map((event) => event.summary), ['Decision gate: Which port?', 'Decision gate: Which database?'])
})

test('a failure whose record is dropped while someone reads is not new', () => {
  const state = failedRun()
  const before = errorEvents([makeEvent('e', { kind: 'task.failed', entityId: 't', ts: NOW - 58_000 })], state, NOW)
  assert.deepEqual(newErrors(errorEvents([], state, NOW), before), [])
  assert.equal(newErrors([makeEvent('f', { kind: 'task.failed', entityId: 't' })], before).length, 1, 'the task failed again')
})

test('a worker and its task that fail together are one row', () => {
  const state = failedRun()
  const agent = makeEvent('a', { kind: 'agent.failed', entityId: 'w', ts: NOW - 70_000 })
  const task = makeEvent('t', { kind: 'task.failed', entityId: 't', ts: NOW - 60_000 })
  assert.deepEqual(errorEvents([agent, task], state, NOW), [task])
  assert.deepEqual(errorEvents([{ ...agent, ts: NOW - 3_600_000 }, task], state, NOW).length, 2, 'an hour apart are two')
})
