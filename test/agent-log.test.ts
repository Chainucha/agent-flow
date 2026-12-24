import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { FlowEvent } from '../src/shared/events.ts'
import { emptyState } from '../src/shared/model.ts'
import { agentLog } from '../src/ui/graph/agent-log.ts'
import { makeAgent, makeMessage, makeTask } from './helpers/fixtures.ts'

it('the log puts states, tools and messages of one agent in one order, in plain words', () => {
  const state = emptyState()
  state.agents.lead = makeAgent('lead', { title: 'Coordinator' })
  state.agents.w = makeAgent('w', { title: 'Fix login', taskId: 't' })
  state.agents.other = makeAgent('other', { title: 'Other' })
  state.tasks.t = makeTask('t', { title: 'Login', assigneeAgentId: 'w' })
  state.messages.push(makeMessage('m1', { fromAgentId: 'w', toAgentId: 'lead', type: 'worker_done', subject: 'All green', createdAt: 5 }), makeMessage('m2', { fromAgentId: 'lead', toAgentId: 'other', type: 'handoff', createdAt: 6 }))
  state.toolCalls.push({ id: 'c1', agentId: 'w', terminalId: null, tool: 'Bash', summary: 'npm test', at: 4, phase: 'finished' }, { id: 'c2', agentId: 'other', terminalId: null, tool: 'Read', summary: 'a.ts', at: 4, phase: 'started' }, { id: 'c3', agentId: 'w', terminalId: null, tool: 'Edit', summary: 'Edit', at: 7, phase: 'started' })
  const event = (seq: number, extra: Partial<FlowEvent>): FlowEvent => ({ id: `e${seq}`, seq, ts: seq, kind: 'agent.status_changed', source: 'hook', entityId: 'w', runId: null, summary: '', ...extra }) as FlowEvent
  const events = [
    event(1, { kind: 'task.assigned', entityId: 't', targetId: 'w', summary: 'Login assigned' }),
    event(3, { summary: 'Fix login: waiting → working' }),
    event(5, { id: 'message:m1', kind: 'message.sent', targetId: 'lead', summary: 'worker_done: All green' })
  ]
  assert.deepEqual(agentLog(events, 'w', state).map(({ text, detail }) => [text, detail]), [
    ['Using Edit', null],
    ['Done, to Coordinator', 'All green'],
    ['Used Bash', 'npm test'],
    ['Working', null],
    ['Task assigned', 'Login']
  ])
  assert.deepEqual(agentLog(events.slice(0, 1), null, state).map((entry) => entry.text), ['Task assigned'], 'a task nobody has shows only its events')
})
