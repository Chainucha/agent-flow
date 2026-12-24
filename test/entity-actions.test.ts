// Answering a decision: offered where it can work, on the decision itself and on the task that waits for it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { emptyState, type FlowState, type GateRecord } from '../src/shared/model.ts'
import { actionsFor, whyNoActions } from '../src/ui/actions/entity-actions.ts'
import { makeTask } from './helpers/fixtures.ts'

const gate = (id: string, extra: Partial<GateRecord> = {}): GateRecord => ({ id, taskId: 't', question: `${id}?`, status: 'pending', resolution: null, createdAt: 1, ...extra })

function stateWith(...gates: GateRecord[]): FlowState {
  const state = emptyState()
  for (const kind of ['gate.resolve', 'task.retry', 'task.cancel', 'task.dispatch', 'task.create'] as const) state.capabilities.commands[kind] = { available: true, mode: 'direct', reason: null }
  state.tasks.t = makeTask('t', { runId: 'r1', state: 'BLOCKED' })
  for (const g of gates) state.gates[g.id] = g
  return state
}
const answers = (state: FlowState, type: 'gate' | 'task', id: string, off: string | null = null) => actionsFor({ type, id }, state, off).filter((a) => a.kind === 'ui.gateDialog')

describe('answering a decision', () => {
  it('is offered on the decision, and first of all on its task', () => {
    const state = stateWith(gate('g'))
    assert.deepEqual(answers(state, 'gate', 'g').map((a) => [a.params, a.disabled]), [[{ gateId: 'g', runId: 'r1' }, false]])
    assert.deepEqual(actionsFor({ type: 'task', id: 't' }, state)[0].params, { gateId: 'g', runId: 'r1' })
  })

  it('is offered once per open decision of a task, with labels that differ', () => {
    const labels = answers(stateWith(gate('g1'), gate('g2'), gate('done', { status: 'resolved' }), gate('other', { taskId: 'x' })), 'task', 't').map((a) => a.label)
    assert.equal(labels.length, 2)
    assert.equal(new Set(labels).size, 2)
  })

  it('is not offered without a known task, or once it is answered', () => {
    const state = stateWith(gate('lost', { taskId: null }), gate('gone', { taskId: 'x' }), gate('done', { status: 'resolved' }))
    for (const id of ['lost', 'gone', 'done']) assert.deepEqual(answers(state, 'gate', id), [], id)
  })

  it('says why when Orca or the browser dashboard does not allow it', () => {
    const state = stateWith(gate('g'))
    const live = { mode: 'live', state } as const
    assert.equal(whyNoActions(live, 'orca'), null)
    assert.match(answers(state, 'gate', 'g', whyNoActions(live, 'http'))[0].reason ?? '', /^View-only browser dashboard/)
    state.capabilities.dashboardControls = true
    assert.equal(whyNoActions(live, 'http'), null)
    state.capabilities.commands['gate.resolve'] = { available: false, mode: 'unsupported', reason: 'The orca CLI was not found.' }
    for (const [type, id] of [['gate', 'g'], ['task', 't']] as const) assert.deepEqual(answers(state, type, id).map((a) => [a.disabled, a.reason]), [[true, 'The orca CLI was not found.']])
  })

  it('is off in a replay: the saved run may have gone on since', () => {
    const state = stateWith()
    state.tasks.t = makeTask('t', { runId: 'r1', state: 'FAILED' })
    const off = whyNoActions({ mode: 'replay', state }, 'orca')
    assert.match(off ?? '', /saved run/)
    const actions = actionsFor({ type: 'task', id: 't' }, state, off)
    assert.ok(actions.length > 0 && actions.every((a) => a.disabled && a.reason === off))
  })
})
