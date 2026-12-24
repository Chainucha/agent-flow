import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyState } from '../src/shared/model.ts'
import { cardOf } from '../src/ui/graph/card-of.ts'
import { makeAgent, makeTask } from './helpers/fixtures.ts'

test('what is open is marked on its own card, or on the card of the agent that has the task', () => {
  const state = emptyState()
  state.agents.worker = makeAgent('worker')
  state.agents.first = makeAgent('first', { taskId: 'lost', lastSeenAt: 1 })
  state.agents.second = makeAgent('second', { taskId: 'lost', lastSeenAt: 2 })
  state.tasks.docs = makeTask('docs', { assigneeAgentId: 'worker' })
  state.tasks.lost = makeTask('lost')
  state.tasks.waiting = makeTask('waiting')
  state.gates.g = { id: 'g', taskId: 'docs', question: 'Ship it?', status: 'pending', resolution: null, createdAt: 1 }
  const on = (...cards: string[]) => (id: string) => cardOf(id, state, (each) => cards.includes(each))

  const hierarchy = on('worker', 'first', 'second')
  assert.equal(hierarchy('worker'), 'worker')
  assert.equal(hierarchy('docs'), 'worker')
  assert.equal(hierarchy('gate:g'), 'worker')
  assert.equal(hierarchy('lost'), 'second', 'the newest agent that worked on it')
  assert.equal(hierarchy('waiting'), null)
  assert.equal(hierarchy('gone'), null)

  assert.equal(on('worker', 'docs', 'gate:g')('docs'), 'docs', 'Workflow has a card for the task')
  assert.equal(on()('docs'), null, 'the filter hides the agent')
})
