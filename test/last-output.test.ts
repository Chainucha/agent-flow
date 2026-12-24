import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LastOutputs, type Output } from '../src/ui/chat/last-output.ts'

const lines = (text: string): Output => ({ kind: 'lines', source: 'terminal', lines: [text], truncated: false })

test('an agent gets back only its own last output, and nothing before it was ever shown', () => {
  const last = new LastOutputs()
  last.set('a', { output: lines('from a'), version: 'v1' })
  last.set('b', { output: lines('from b'), version: 'v9' })
  assert.deepEqual(last.get('a'), { output: lines('from a'), version: 'v1' })
  last.set('a', { output: lines('newer from a'), version: 'v2' })
  assert.deepEqual(last.get('a'), { output: lines('newer from a'), version: 'v2' })
  assert.deepEqual(last.get('b')?.output, lines('from b'))
  assert.equal(last.get('c'), null)
})

test('only the agents shown most recently are kept', () => {
  const last = new LastOutputs(2)
  for (const id of ['a', 'b', 'a', 'c']) last.set(id, { output: lines(id), version: null })
  assert.deepEqual(['a', 'b', 'c'].map((id) => last.get(id) !== null), [true, false, true])
})
