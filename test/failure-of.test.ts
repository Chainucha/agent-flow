// Which agent's page says that something failed, and offers a way on.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { AgentRecord, TaskRecord } from '../src/shared/model.ts'
import { failureOf } from '../src/ui/graph/status.ts'
import { makeAgent, makeTask } from './helpers/fixtures.ts'

const of = (agent: Partial<AgentRecord>, task: Partial<TaskRecord> | null) => failureOf(makeAgent('w', { taskId: 't', live: false, ...agent }), task ? makeTask('t', { assigneeAgentId: 'w', ...task }) : undefined)

it('a failed task is said on the page of the worker that has it', () => {
  assert.equal(of({ state: 'failed' }, { state: 'FAILED' }), 'task')
  assert.equal(of({ state: 'done' }, { state: 'FAILED' }), 'task')
  assert.equal(of({ state: 'waiting', live: true }, { state: 'FAILED' }), null, 'it may still go on')
})

it('not on the page of its subagents or of an earlier attempt', () => {
  for (const state of ['done', 'failed'] as const) assert.equal(of({ state }, { state: 'FAILED', assigneeAgentId: 'other' }), null)
})

it('an agent that failed with its task still open is said to have failed itself', () => {
  assert.equal(of({ state: 'failed' }, { state: 'RUNNING' }), 'agent')
  assert.equal(of({ state: 'failed', live: true }, { state: 'RUNNING' }), 'agent')
  assert.equal(of({ state: 'failed' }, { state: 'DONE' }), null)
  assert.equal(of({ state: 'failed' }, null), 'agent')
  assert.equal(of({ state: 'working' }, { state: 'RUNNING' }), null)
})
