import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyState } from '../src/shared/model.ts'
import { agentNode } from '../src/ui/graph/node-data.ts'
import { makeAgent } from './helpers/fixtures.ts'

const time = (agent: Parameters<typeof makeAgent>[1]) => {
  const { since, until } = agentNode(makeAgent('a', { startedAt: 1000, ...agent }), emptyState()).data
  return { since, until }
}

test('a live card counts from when the agent entered the state it shows', () => {
  assert.deepEqual(time({ live: true, state: 'waiting', stateSince: 5000 }), { since: 5000, until: null })
  assert.deepEqual(time({ live: true, state: 'working', stateSince: null }), { since: 1000, until: null })
})

test('a finished card shows how long the agent ran', () => {
  assert.deepEqual(time({ live: false, state: 'done', stateSince: 9000, endedAt: 9000 }), { since: 1000, until: 9000 })
})
