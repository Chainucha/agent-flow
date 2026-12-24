// The keys of a question card: a number points at a choice, and never answers by itself.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PendingRequest } from '../src/shared/pending.ts'
import { choiceForKey, choiceLabel } from '../src/ui/chat/pending/choice-keys.ts'

const menu: PendingRequest = {
  kind: 'permission',
  title: 'Wants to use Bash',
  detail: 'npm test',
  questions: [],
  choices: [{ key: '1', label: 'Yes', risky: false }, { key: '2', label: 'Yes, and don’t ask again', risky: true }, { key: '3', label: 'No (esc)', risky: false }],
  target: { kind: 'terminal', fingerprint: 'abc' },
  answer: { can: true }
}

test('a number names the choice that shows it, any other key names none', () => {
  assert.deepEqual(['1', '2', '3', '4', '0', 'Escape', 'Enter', 'l', ''].map((key) => choiceForKey(key, menu)), [0, 1, 2, -1, -1, -1, -1, -1, -1])
})

test('a card in the Orca chat shows no numbers, so numbers are not its keys', () => {
  assert.equal(choiceForKey('1', { ...menu, target: { kind: 'chat', itemId: 'i', revision: 1 } }), -1)
  assert.equal(choiceForKey('1', { ...menu, target: null }), -1)
})

test('a label does not promise a terminal key that does something else here', () => {
  assert.equal(choiceLabel('No, and tell Claude what to do differently (esc)'), 'No, and tell Claude what to do differently')
  assert.equal(choiceLabel('Yes, allow all edits during this session (shift+tab)'), 'Yes, allow all edits during this session')
  assert.equal(choiceLabel('Yes, allow reading from docs (escaped)'), 'Yes, allow reading from docs (escaped)')
  assert.equal(choiceLabel('Use (esc) in the text'), 'Use (esc) in the text')
})
