import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyState } from '../src/shared/model.ts'
import { eventText } from '../src/ui/graph/event-text.ts'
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

/** `first` failed at the task, and `w` has it now. */
const secondTry = (first: number, second: number) => {
  const state = failedRun()
  state.agents.first = makeAgent('first', { title: 'First', role: 'worker', runId: 'r', taskId: 't', state: 'failed', startedAt: first, endedAt: second, attempt: 'over' })
  state.agents.w = { ...state.agents.w, startedAt: second }
  return state
}

test('the failure of an earlier attempt does not hide the new one, and does not get its reason', () => {
  const state = secondTry(NOW - 900_000, NOW - 500_000)
  state.tasks.t.result = { outcome: 'failed', message: 'New reason' } as never
  const earlier = makeEvent('e1', { kind: 'task.failed', entityId: 't', targetId: 'first', ts: NOW - 600_000 })
  const events = errorEvents([earlier], state, NOW)
  assert.deepEqual(events.map((event) => [event.id, eventText(event, state)]), [['e1', 'Failed'], ['open:t', 'Failed: New reason']])
  const nameless = { ...earlier, targetId: null }
  assert.equal(errorEvents([nameless], state, NOW).length, 2)
})

test('a worker that fails at once is one row, though its assignment is recorded after its failure', () => {
  const at = NOW - 60_000
  const state = secondTry(NOW - 900_000, at - 2000)
  for (const targetId of [null, 'w', 'first']) {
    const failed = makeEvent('e1', { kind: 'task.failed', entityId: 't', targetId, ts: at })
    const events = [failed, makeEvent('e2', { kind: 'agent.failed', entityId: 'w', ts: at }), makeEvent('e3', { kind: 'task.assigned', entityId: 't', targetId: 'w', ts: at })]
    assert.deepEqual(errorEvents(events, state, NOW), [failed], String(targetId))
  }
})

test('two workers that fail at one task within minutes are two failures', () => {
  const state = secondTry(NOW - 300_000, NOW - 200_000)
  const events = [makeEvent('a', { kind: 'agent.failed', entityId: 'first', ts: NOW - 210_000 }), makeEvent('t', { kind: 'task.failed', entityId: 't', targetId: 'w', ts: NOW - 60_000 })]
  assert.deepEqual(errorEvents(events, state, NOW), events)
})

test('a worker that failed is listed once while another one has its task', () => {
  const state = secondTry(NOW - 300_000, NOW - 200_000)
  delete state.agents.first.attempt
  state.tasks.t.state = 'RUNNING'
  state.agents.w = { ...state.agents.w, live: true, state: 'working', endedAt: null }
  const events = [makeEvent('t', { kind: 'task.failed', entityId: 't', targetId: 'first', ts: NOW - 210_000 }), makeEvent('r', { kind: 'task.retried', entityId: 't', targetId: 'w', ts: NOW - 200_000 })]
  assert.deepEqual(errorEvents(events, state, NOW), [events[0]])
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

test('a failure that only changes its row while someone reads is not new', () => {
  const state = failedRun()
  const task = makeEvent('t1', { kind: 'task.failed', entityId: 't', targetId: 'w', ts: NOW - 58_000 })
  const agent = makeEvent('a1', { kind: 'agent.failed', entityId: 'w', ts: NOW - 59_000 })
  const before = errorEvents([task], state, NOW)
  assert.deepEqual(newErrors(errorEvents([], state, NOW), before, state), [], 'its record was dropped')
  assert.deepEqual(newErrors(errorEvents([agent, task], state, NOW), [agent], state), [], 'from the worker to its task')
  const ended = { ...state, runs: { r: makeRun('r', { state: 'failed' }) } }
  assert.deepEqual(newErrors(errorEvents([], ended, NOW), errorEvents([], state, NOW), ended), [], 'its run ended')
  assert.equal(newErrors([task, { ...task, id: 't2', targetId: 'w2' }], before, state).length, 1, 'another worker failed at it')
  const chat = (id: string) => makeEvent(id, { kind: 'agent.failed', entityId: 'chat' })
  assert.equal(newErrors([chat('c1'), chat('c2')], [chat('c1')], state).length, 1, 'an agent someone talks to failed again')
})

test('a worker and its task that fail together are one row', () => {
  const state = failedRun()
  const agent = makeEvent('a', { kind: 'agent.failed', entityId: 'w', ts: NOW - 70_000 })
  const task = makeEvent('t', { kind: 'task.failed', entityId: 't', ts: NOW - 60_000 })
  assert.deepEqual(errorEvents([agent, task], state, NOW), [task])
  assert.deepEqual(errorEvents([{ ...agent, ts: NOW - 3_600_000 }, task], state, NOW).length, 2, 'an hour apart are two')
})
