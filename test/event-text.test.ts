import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { FlowEventKind } from '../src/shared/events.ts'
import { emptyState } from '../src/shared/model.ts'
import { eventText, isError, messageTypeText, nameFromSummary } from '../src/ui/graph/event-text.ts'
import { makeAgent, makeEvent, makeTask } from './helpers/fixtures.ts'

const say = (kind: FlowEventKind, summary = '', state = emptyState()) => eventText(makeEvent('e', { kind, summary }), state)

test('a state change says the new state, from both summary styles', () => {
  assert.equal(say('agent.status_changed', 'Fix login: waiting → working'), 'Working')
  assert.equal(say('agent.status_changed', 'Fix login: working → waiting'), 'Waiting for input')
  assert.equal(say('agent.status_changed', 'Fix: the login: working → blocked (interruption)'), 'Blocked')
  assert.equal(say('agent.status_changed', 'Fix login: idle'), 'Idle')
  assert.equal(say('agent.status_changed', 'shop-web: stopped'), 'Changed state')
  assert.equal(say('agent.status_changed', ''), 'Changed state')
})

test('one kind that covers two endings tells them apart', () => {
  assert.equal(say('subagent.completed', 'Subagent Find callers finished'), 'Subagent finished')
  assert.equal(say('subagent.completed', 'Subagent Find callers failed'), 'Subagent failed')
  assert.equal(say('orchestration.completed', 'Run failed: Move billing'), 'Run failed')
  assert.equal(say('orchestration.completed', 'Run completed: Move billing'), 'Run finished')
})

test('a failure gives its reason when Orca reported one', () => {
  const state = emptyState()
  state.tasks.x = makeTask('x', { state: 'FAILED', result: { outcome: 'failed', message: '3 tests still fail\nmore', filesModified: [], raw: null } })
  state.agents.w = makeAgent('w', { taskId: 'x' })
  assert.equal(say('task.failed', 'Tests: RUNNING → FAILED', state), 'Failed: 3 tests still fail')
  assert.equal(eventText(makeEvent('e', { kind: 'agent.failed', entityId: 'w' }), state), 'Failed: 3 tests still fail')
  assert.equal(say('task.failed', 'Tests: RUNNING → FAILED'), 'Failed')
  assert.equal(say('task.blocked', 'Decision gate: Which date format?'), 'Task blocked: Which date format?')
  assert.equal(say('command.failed', 'agent.prompt: The agent is gone.'), 'Your action failed: The agent is gone.')
})

test('no raw name reaches the screen', () => {
  assert.equal(say('command.executed', 'terminal.focus: done'), 'Your action worked')
  assert.equal(say('tool.called', 'Bash'), 'Used Bash')
  assert.deepEqual(['worker_done', 'escalation', 'status_update', ''].map(messageTypeText), ['Done', 'Needs help', 'Status update', 'Message'])
})

test('the Errors tab lists failures and blockers', () => {
  const kinds: FlowEventKind[] = ['agent.failed', 'task.failed', 'task.blocked', 'command.failed', 'task.completed', 'agent.status_changed']
  assert.deepEqual(kinds.map((kind) => isError(makeEvent('e', { kind, summary: 'x: working → blocked' }))), [true, true, true, true, false, false])
})

test('something Orca no longer reports keeps the name its event had', () => {
  assert.equal(nameFromSummary(makeEvent('e', { summary: 'Fix: the login: working → done (success)' })), 'Fix: the login')
  assert.equal(nameFromSummary(makeEvent('e', { summary: 'Task created: Update docs' })), 'Task created: Update docs')
})
