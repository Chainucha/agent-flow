import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyState, type FlowState } from '../src/shared/model.ts'
import { actionsFor } from '../src/ui/actions/entity-actions.ts'
import { batchActionsFor, batchConfirm } from '../src/ui/actions/batch-actions.ts'
import { makeAgent, makeTask } from './helpers/fixtures.ts'

function stateWithCaps(): FlowState {
  const state = emptyState()
  for (const kind of ['agent.stop', 'task.retry', 'task.cancel', 'terminal.focus'] as const) state.capabilities.commands[kind] = { available: true, mode: 'direct', reason: null }
  state.agents.w1 = makeAgent('w1', { title: 'Worker: API', role: 'worker', dispatchId: 'd1', live: true, taskId: 't1' })
  state.agents.w2 = makeAgent('w2', { role: 'worker', dispatchId: 'd2', live: false, taskId: 't2' })
  state.agents.a1 = makeAgent('a1', { role: 'agent', live: true })
  state.tasks.t1 = makeTask('t1', { runId: 'r1', state: 'RUNNING' })
  state.tasks.t2 = makeTask('t2', { runId: 'r1', state: 'FAILED' })
  state.tasks.t3 = makeTask('t3', { runId: 'r1', state: 'DONE' })
  return state
}

const byId = (list: ReturnType<typeof batchActionsFor>) => Object.fromEntries(list.map((a) => [a.id, a.commands]))

test('keeps only eligible targets and never retries one task twice', () => {
  const state = stateWithCaps()
  const result = byId(batchActionsFor([{ type: 'agent', id: 'w1' }, { type: 'agent', id: 'w2' }, { type: 'agent', id: 'a1' }, { type: 'task', id: 't2' }, { type: 'task', id: 't3' }], state, null))
  assert.deepEqual(result.stop, [{ kind: 'agent.stop', params: { agentId: 'w1' }, name: 'Worker: API' }], 'only the live orchestration worker; plain agents cannot be stopped')
  assert.deepEqual(result.retry.map((c) => c.params.taskId), ['t2'], 't2 from its worker and its card counts once; the done t3 would start a new session')
  assert.deepEqual(result.cancel.map((c) => c.params.taskId), ['t2'])
})

test('view-only dashboard offers nothing', () => {
  const result = batchActionsFor([{ type: 'agent', id: 'w1' }, { type: 'task', id: 't2' }], stateWithCaps(), 'View-only.')
  assert.ok(result.every((a) => a.commands.length === 0))
  assert.ok(result.every((a) => a.reason?.startsWith('View-only')))
})

test('confirmation text names the count', () => {
  const [stop] = batchActionsFor([{ type: 'agent', id: 'w1' }], stateWithCaps(), null)
  assert.equal(batchConfirm(stop).title, 'Stop 1 worker?')
  assert.equal(batchConfirm(stop).danger, true)
})

test('retry takes failed, cancelled and blocked tasks, never one that is done or still going', () => {
  const state = stateWithCaps()
  const states = ['FAILED', 'CANCELLED', 'BLOCKED', 'DONE', 'MERGED', 'RUNNING', 'READY'] as const
  for (const s of states) state.tasks[s] = makeTask(s, { runId: 'r1', state: s })
  const retry = byId(batchActionsFor(states.map((id) => ({ type: 'task', id })), state, null)).retry
  assert.deepEqual(retry.map((c) => c.params.taskId), ['FAILED', 'CANCELLED', 'BLOCKED'])
})

test('a done task is not retried through the worker that did it, but its own menu still can', () => {
  const state = stateWithCaps()
  state.agents.w3 = makeAgent('w3', { role: 'worker', dispatchId: 'd3', live: false, taskId: 't3' })
  const retry = batchActionsFor([{ type: 'agent', id: 'w3' }, { type: 'task', id: 't3' }], state, null).find((a) => a.id === 'retry')!
  assert.deepEqual(retry.commands, [])
  assert.match(retry.reason!, /finished task .* its own menu/)
  assert.equal(actionsFor({ type: 'task', id: 't3' }, state).find((a) => a.id === 'retry')!.disabled, false)
})

test('each confirmation names what it acts on: the first three, then how many more', () => {
  const state = stateWithCaps()
  const ids = ['a', 'b', 'c', 'd', 'e']
  for (const id of ids) state.tasks[id] = makeTask(id, { runId: 'r1', state: 'FAILED', title: `Task ${id}` })
  const messages = (n: number) => batchActionsFor(ids.slice(0, n).map((id) => ({ type: 'task', id })), state, null).filter((a) => a.commands.length).map((a) => batchConfirm(a).message)
  for (const message of messages(1)) assert.ok(message.startsWith('“Task a”. '), message)
  for (const message of messages(3)) assert.ok(message.startsWith('“Task a”, “Task b” and “Task c”. '), message)
  for (const message of messages(5)) assert.ok(message.startsWith('“Task a”, “Task b”, “Task c” and 2 more. '), message)
  assert.equal(messages(5).length, 2, 'retry and cancel')
  const [stop] = batchActionsFor([{ type: 'agent', id: 'w1' }], state, null)
  assert.ok(batchConfirm(stop).message.startsWith('“Worker: API”. '))
})

test('cancelling tasks has no second button that also says only "Cancel"', () => {
  const cancel = batchActionsFor([{ type: 'task', id: 't2' }], stateWithCaps(), null).find((a) => a.id === 'cancel')!
  assert.deepEqual([batchConfirm(cancel).label, batchConfirm(cancel).dismiss], ['Cancel 1 task', 'Go back'])
})
