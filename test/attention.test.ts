import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { emptyState, type AgentRecord, type FlowState, type TaskRecord } from '../src/shared/model.ts'
import { attentionItems, nextAttention, RECENT_FAILURE_MS, type AttentionItem } from '../src/ui/graph/attention.ts'
import { makeAgent, makeRun, makeTask } from './helpers/fixtures.ts'

const NOW = 1_800_000_000_000

describe('attentionItems', () => {
  it('lists blocked agents, open gates and recent failures, most urgent first', () => {
    const state = emptyState()
    state.runs.r1 = makeRun('r1', { state: 'active' })
    state.agents.a = makeAgent('a', { title: 'Blocked one', live: true, state: 'blocked', stateSince: NOW - 1000 })
    state.agents.b = makeAgent('b', { live: true, state: 'waiting' })
    state.agents.c = makeAgent('c', { title: 'Crashed', live: false, state: 'failed', endedAt: NOW - 60_000 })
    state.agents.old = makeAgent('old', { live: false, state: 'failed', endedAt: NOW - RECENT_FAILURE_MS - 1 })
    state.tasks.t1 = makeTask('t1', { runId: 'r1', title: 'Build', state: 'FAILED', completedAt: NOW - 5000, result: { outcome: 'failed', message: 'tests broke\nmore', filesModified: [], raw: null } })
    state.tasks.t2 = makeTask('t2', { runId: 'r1', title: 'Decide', state: 'BLOCKED' })
    state.gates.g1 = { id: 'g1', taskId: 't2', question: 'Ship it?', status: 'pending', resolution: null, createdAt: NOW - 2000 }
    state.gates.g2 = { id: 'g2', taskId: 't2', question: 'Old', status: 'resolved', resolution: 'yes', createdAt: NOW - 9000 }
    const items = attentionItems(state, NOW)
    assert.deepEqual(items.map((i) => [i.kind, i.selectId]), [['blocked', 'a'], ['gate', 'gate:g1'], ['failed-task', 't1'], ['failed-agent', 'c']])
    assert.equal(items[0].detail, 'Needs your answer')
    assert.equal(items[1].detail, 'Decision: Ship it?')
    assert.equal(items[2].detail, 'Failed: tests broke')
  })

  it('opens a decision on the question itself, also when Orca named no task for it', () => {
    const state = emptyState()
    state.tasks.t = makeTask('t', { title: 'Decide', assigneeAgentId: 'w' })
    const gate = (id: string, taskId: string | null) => ({ id, taskId, question: `${id}?`, status: 'pending', resolution: null, createdAt: NOW })
    state.gates = { g1: gate('g1', 't'), g2: gate('g2', 't'), g3: gate('g3', null), g4: gate('g4', 'unknown') }
    assert.deepEqual(attentionItems(state, NOW).map((i) => [i.selectId, i.title, i.agentId]), [['gate:g1', 'Decide', 'w'], ['gate:g2', 'Decide', 'w'], ['gate:g3', 'Decision', null], ['gate:g4', 'Decision', null]])
  })

  describe('a failed task and the worker that failed at it', () => {
    const failure = (task: Partial<TaskRecord> = {}, worker: Partial<AgentRecord> = {}) => {
      const state = emptyState()
      state.runs.r1 = makeRun('r1')
      state.tasks.t = makeTask('t', { runId: 'r1', title: 'Write tests', state: 'FAILED', completedAt: NOW - 5000, assigneeAgentId: 'w', ...task })
      state.agents.w = makeAgent('w', { role: 'worker', runId: 'r1', taskId: 't', dispatchId: '1', title: 'Tester', live: false, state: 'failed', endedAt: NOW - 6000, ...worker })
      return state
    }
    const list = (state: FlowState) => attentionItems(state, NOW).map((i) => [i.kind, i.selectId, i.detail])

    it('are one item: the task, naming the worker', () => {
      assert.deepEqual(list(failure()), [['failed-task', 't', 'Tester failed']])
      const result = { outcome: 'failed', message: 'tests broke\nmore', filesModified: [], raw: null }
      assert.deepEqual(list(failure({ result })), [['failed-task', 't', 'Tester failed: tests broke']])
      assert.deepEqual(list(failure({ assigneeAgentId: null })), [['failed-task', 't', 'Tester failed']], 'known from the worker’s side only')
    })

    it('do not repeat the task’s title when the worker has no name of its own', () => {
      assert.deepEqual(list(failure({}, { title: null })), [['failed-task', 't', 'Task failed']])
    })

    it('are the worker alone when the task is not one to act on', () => {
      assert.deepEqual(list(failure({ state: 'RETRYING' })), [['failed-agent', 'w', 'Agent failed']])
      const over = failure()
      over.runs.r1 = makeRun('r1', { state: 'failed' })
      assert.deepEqual(list(over), [['failed-agent', 'w', 'Agent failed']])
    })

    it('say nothing about a worker that did not fail itself', () => {
      assert.deepEqual(list(failure({}, { state: 'working', live: true })), [['failed-task', 't', 'Task failed']])
    })
  })

  it('ignores failures of finished runs and live agents that are only waiting', () => {
    const state = emptyState()
    state.runs.r1 = makeRun('r1', { state: 'completed' })
    state.tasks.t1 = makeTask('t1', { runId: 'r1', state: 'FAILED', completedAt: NOW - 5000 })
    state.agents.b = makeAgent('b', { live: true, state: 'waiting' })
    assert.deepEqual(attentionItems(state, NOW), [])
  })
})

describe('nextAttention', () => {
  const item = (selectId: string, covers: string[] = []) => ({ kind: 'blocked', selectId, covers }) as unknown as AttentionItem
  const items = [item('a'), item('gate:g'), item('t', ['worker'])]
  const next = (list: AttentionItem[], open: string | null) => nextAttention(list, open)?.selectId ?? null

  it('goes round, and starts with the most urgent', () => {
    assert.deepEqual(['a', 'gate:g', 't', null, 'answered'].map((open) => next(items, open)), ['gate:g', 't', 'a', 'a', 'a'])
  })
  it('counts the worker of a failed task as that task', () => {
    assert.equal(next(items, 'worker'), 'a')
    assert.equal(next([item('t', ['worker'])], 'worker'), null)
  })
  it('is nothing when only the open one is left, or none', () => {
    assert.deepEqual([next([item('a')], 'a'), next([], 'a'), next([], null)], [null, null, null])
  })
})
