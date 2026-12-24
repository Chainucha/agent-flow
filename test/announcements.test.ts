import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyState, type FlowState } from '../src/shared/model.ts'
import { announcements, summarize } from '../src/ui/graph/announcements.ts'
import { makeAgent, makeTask } from './helpers/fixtures.ts'

test('announces blocked (urgent), failed, finished and open decisions; ignores routine changes', () => {
  const prev = emptyState()
  prev.agents.a = makeAgent('a', { title: 'Worker A', live: true, state: 'working' })
  prev.agents.b = makeAgent('b', { title: 'Worker B', live: true, state: 'working' })
  prev.agents.c = makeAgent('c', { title: 'Worker C', live: true, state: 'working', tokens: 1 })
  prev.agents.s = makeAgent('s', { role: 'subagent', title: 'Sub', live: true, state: 'working' })
  prev.tasks.t = makeTask('t', { title: 'Build', state: 'RUNNING' })
  const next = structuredClone(prev)
  next.agents.a = { ...prev.agents.a, state: 'blocked' }
  next.agents.b = { ...prev.agents.b, state: 'done', live: false }
  next.agents.c = { ...prev.agents.c, tokens: 999 }
  next.agents.s = { ...prev.agents.s, state: 'failed' }
  next.tasks.t = { ...prev.tasks.t, state: 'FAILED' }
  next.gates.g = { id: 'g', taskId: 't', question: 'Ship it?', status: 'pending', resolution: null, createdAt: 1 }
  assert.deepEqual(announcements(prev, next), [
    { text: 'Worker A is blocked and needs you.', urgent: true },
    { text: 'Worker B finished.', urgent: false },
    { text: 'Task Build failed.', urgent: false },
    { text: 'Decision needed: Ship it?', urgent: true }
  ])
  assert.deepEqual(announcements(next, next), [], 'no change, nothing to say')
})

test('announces one failure once, whichever of the task and its worker is heard of first', () => {
  const start = emptyState()
  start.agents.w = makeAgent('w', { role: 'worker', title: 'Tester', live: true, state: 'working', taskId: 't', dispatchId: '1' })
  start.tasks.t = makeTask('t', { title: 'Write tests', state: 'RUNNING', assigneeAgentId: 'w' })
  const change = (from: FlowState, agent: boolean, task: boolean): FlowState => {
    const next = structuredClone(from)
    if (agent) Object.assign(next.agents.w, { state: 'failed', live: false })
    if (task) next.tasks.t.state = 'FAILED'
    return next
  }
  const said = (...states: FlowState[]) => states.slice(1).flatMap((next, i) => announcements(states[i], next).map((a) => a.text))
  const both = change(start, true, true)
  assert.deepEqual(said(start, both), ['Task Write tests failed.'])
  assert.deepEqual(said(start, change(start, true, false), both), ['Tester failed.'])
  assert.deepEqual(said(start, change(start, false, true), both), ['Task Write tests failed.'])

  // The task fails again: the first worker's failure is an old one.
  const again = structuredClone(both)
  again.tasks.t = { ...again.tasks.t, state: 'RUNNING', assigneeAgentId: 'w2' }
  again.agents.w2 = makeAgent('w2', { role: 'worker', title: 'Second', live: true, state: 'working', taskId: 't', dispatchId: '2', retryOfDispatchId: '1' })
  assert.deepEqual(said(again, change(again, false, true)), ['Task Write tests failed.'])
})

test('summarizes bursts', () => {
  const few = [{ text: 'A failed.', urgent: false }]
  assert.equal(summarize(few), 'A failed.')
  const many = [{ text: 'A failed.', urgent: false }, { text: 'B is blocked and needs you.', urgent: true }, { text: 'C finished.', urgent: false }, { text: 'D finished.', urgent: false }]
  assert.equal(summarize(many), '4 updates: 1 need you, 1 failed, 2 finished.')
})
