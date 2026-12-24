import assert from 'node:assert/strict'
import { it } from 'node:test'
import { shortModel } from '../src/ui/graph/status.ts'

it('a model name leaves out the date Anthropic puts in some ids', () => {
  assert.deepEqual(['claude-opus-5-6', 'claude-opus-4-20250514', 'claude-opus-4-1-20250805', 'claude-haiku-5', 'gpt-5.5-codex', null].map(shortModel), ['Opus 5.6', 'Opus 4', 'Opus 4.1', 'Haiku 5', 'gpt-5.5-codex', null])
})
