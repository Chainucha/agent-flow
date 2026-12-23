import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { FlowEvent, FlowEventKind } from '../src/shared/events.ts'
import { emptyState, type FlowState } from '../src/shared/model.ts'
import { bucketOf, entryMatches, groupTimeline, timelineEntries } from '../src/ui/graph/timeline-groups.ts'
import { makeAgent, makeEvent, makeRun, makeTask } from './helpers/fixtures.ts'

const MIN = 60_000
const NOW = new Date(2026, 6, 28, 14, 32).getTime()

function world(): FlowState {
  const state = emptyState()
  state.agents.api = makeAgent('api', { role: 'worker', title: 'Session API', taskId: 't1' })
  state.agents.docs = makeAgent('docs', { role: 'worker', title: 'Update docs' })
  for (const id of ['s1', 's2', 's3']) state.agents[id] = makeAgent(id, { role: 'subagent', parentId: 'api', description: `Find callers ${id}` })
  state.agents.deep = makeAgent('deep', { role: 'subagent', parentId: 's1', description: 'Read one file' })
  state.tasks.t1 = makeTask('t1', { title: 'Build the API', assigneeAgentId: 'api' })
  return state
}
let seq = 0
const at = (minutesAgo: number, kind: FlowEventKind, entityId: string, more: Partial<FlowEvent> = {}) => makeEvent(`e${++seq}`, { seq, ts: NOW - minutesAgo * MIN, kind, entityId, ...more })
const rows = (events: FlowEvent[], state = world()) => groupTimeline(timelineEntries(events, state), NOW)
const lines = (events: FlowEvent[], state = world()) => rows(events, state).map((row) => `${row.bucket} | ${row.owner.name} | ${row.text} | ${row.entries.length}`)

test('an agent, its task and its subagents share one row in each stretch of time', () => {
  assert.deepEqual(
    lines([
      at(200, 'task.assigned', 't1'),
      at(40, 'agent.started', 'api'),
      at(30, 'subagent.spawned', 's1'),
      at(20, 'subagent.completed', 's1'),
      at(3, 'agent.status_changed', 'docs', { summary: 'Update docs: idle → working' }),
      at(2, 'task.completed', 't1'),
      at(1, 'message.sent', 'api')
    ]),
    ['recent | Session API | Finished | 2', 'recent | Update docs | Working | 1', 'hour | Session API | Started · Subagent finished: Find callers s1 | 3', 'today | Session API | Task assigned | 1']
  )
})

test('subagents are counted once each, by the last thing they did', () => {
  assert.deepEqual(
    lines([at(9, 'subagent.spawned', 's1'), at(9, 'subagent.spawned', 's2'), at(9, 'subagent.spawned', 's3'), at(9, 'subagent.spawned', 'deep'), at(8, 'subagent.completed', 's1'), at(7, 'subagent.completed', 's2', { summary: 'Subagent failed' })]),
    ['hour | Session API | 1 subagent failed, 1 finished, 2 started | 6']
  )
})

test('an ending is the news until something newer ends; a blocker only until the agent moves on', () => {
  const working = { summary: 'x: blocked → working' }
  const blocked = { summary: 'x: working → blocked' }
  assert.deepEqual(lines([at(4, 'agent.failed', 'docs'), at(3, 'agent.status_changed', 'docs', working)]), ['recent | Update docs | Failed | 2'])
  assert.deepEqual(lines([at(4, 'agent.failed', 'docs'), at(3, 'agent.completed', 'docs')]), ['recent | Update docs | Finished | 2'])
  assert.deepEqual(lines([at(4, 'agent.status_changed', 'docs', blocked), at(3, 'agent.status_changed', 'docs', working)]), ['recent | Update docs | Working | 2'])
  assert.deepEqual(lines([at(4, 'agent.status_changed', 'docs', working), at(3, 'agent.status_changed', 'docs', blocked)]), ['recent | Update docs | Blocked | 2'])
})

test('a row is timed by what it says, and the newest comes first', () => {
  const [first, second] = rows([at(4, 'agent.completed', 'docs'), at(3, 'task.started', 't1'), at(1, 'message.sent', 'docs')])
  assert.deepEqual([first.owner.name, second.owner.name, NOW - second.ts], ['Session API', 'Update docs', 4 * MIN])
})

test('a retried task stays with the worker its event names', () => {
  const state = world()
  state.tasks.t1.assigneeAgentId = 'docs'
  assert.deepEqual(lines([at(3, 'task.failed', 't1', { targetId: 'api' }), at(2, 'task.started', 't1')], state), ['recent | Update docs | Task started | 1', 'recent | Session API | Failed | 1'])
})

test('things without an agent still have a readable name, never an id', () => {
  const state = world()
  state.runs.run_9 = makeRun('run_9', { objective: 'Ship login' })
  assert.deepEqual(
    lines([at(1, 'orchestration.started', 'run_9'), at(2, 'command.executed', 'terminal.focus', { summary: 'terminal.focus: done' }), at(3, 'agent.completed', 'pane:7f', { summary: 'Old agent: working → done' })], state),
    ['recent | Ship login | Run started | 1', 'recent | You | Your action worked | 1', 'recent | Old agent | Finished | 1']
  )
})

test('the filter looks at the agent, the words, and the task or subagent', () => {
  const [entry] = timelineEntries([at(1, 'subagent.completed', 's2')], world())
  assert.deepEqual(['session', 'FINISHED', 'callers s2', ' ', 'deploy'].map((query) => entryMatches(entry, query)), [true, true, true, true, false])
})

test('days change at local midnight, but the last hour stays together', () => {
  const justAfterMidnight = new Date(2026, 6, 28, 0, 20).getTime()
  assert.equal(bucketOf(justAfterMidnight - 40 * MIN, justAfterMidnight), 'hour')
  assert.equal(bucketOf(justAfterMidnight - 90 * MIN, justAfterMidnight), 'yesterday')
  assert.equal(bucketOf(NOW - 6 * MIN, NOW), 'hour')
  assert.equal(bucketOf(NOW - 14 * 60 * MIN, NOW), 'today')
  assert.equal(bucketOf(NOW - 39 * 60 * MIN, NOW), 'older')
})
