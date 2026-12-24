import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyState } from '../src/shared/model.ts'
import { agentNode, taskNode } from '../src/ui/graph/node-data.ts'
import { runTime } from '../src/ui/graph/status.ts'
import { makeAgent, makeRun, makeTask } from './helpers/fixtures.ts'

const UNKNOWN = { since: null, until: null }

test('the time of an agent stops when it ends, also when nobody recorded the end', () => {
  const agent = (extra: Parameters<typeof makeAgent>[1]) => makeAgent('a', { startedAt: 100, live: false, state: 'failed', endedAt: null, stateSince: null, ...extra })
  assert.deepEqual(runTime(agent({ live: true, state: 'working', stateSince: 300 })), { since: 100, until: null })
  assert.deepEqual(runTime(agent({ endedAt: 400, stateSince: 900 })), { since: 100, until: 400 })
  assert.deepEqual(runTime(agent({ stateSince: 500 })), { since: 100, until: 500 }, 'it died: the last change')
  assert.deepEqual(runTime(agent({ endedAt: 50, stateSince: 500 })), { since: 100, until: 500 }, 'an end from an earlier turn is not the end of this one')
  assert.deepEqual(runTime(agent({})), UNKNOWN, 'no clock that counts on')
  assert.deepEqual(runTime(agent({ startedAt: null, endedAt: 400 })), UNKNOWN)
})

test('cards: time in the state while live, how long it ran after, and the lead of an active run counts on', () => {
  const state = emptyState()
  state.runs.r = makeRun('r')
  const span = (extra: Parameters<typeof makeAgent>[1]) => {
    const { since, until } = agentNode(makeAgent('a', { startedAt: 100, endedAt: null, stateSince: 300, ...extra }), state).data
    return { since, until }
  }
  assert.deepEqual(span({ live: true, state: 'waiting' }), { since: 300, until: null })
  assert.deepEqual(span({ live: false, state: 'failed' }), { since: 100, until: 300 })
  assert.deepEqual(span({ live: false, state: 'unknown', role: 'lead', runId: 'r' }), { since: 100, until: null })
})

test('a closed task without an end time shows none', () => {
  const span = (extra: Parameters<typeof makeTask>[1]) => {
    const { since, until } = taskNode(makeTask('t', { createdAt: 100, completedAt: null, ...extra }), emptyState()).data
    return { since, until }
  }
  assert.deepEqual(span({ state: 'FAILED' }), UNKNOWN)
  assert.deepEqual(span({ state: 'FAILED', completedAt: 200 }), { since: 100, until: 200 })
  assert.deepEqual(span({ state: 'RUNNING' }), { since: 100, until: null })
})
