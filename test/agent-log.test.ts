import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { FlowEvent } from '../src/shared/events.ts'
import { emptyState } from '../src/shared/model.ts'
import { agentLog } from '../src/ui/graph/agent-log.ts'
import { makeAgent, makeMessage, makeTask } from './helpers/fixtures.ts'

const event = (seq: number, extra: Partial<FlowEvent>): FlowEvent => ({ id: `e${seq}`, seq, ts: seq, kind: 'agent.status_changed', source: 'hook', entityId: 'w', runId: null, summary: '', ...extra }) as FlowEvent

it('the log puts states, tools and messages of one agent in one order, in plain words', () => {
  const state = emptyState()
  state.agents.lead = makeAgent('lead', { title: 'Coordinator' })
  state.agents.w = makeAgent('w', { title: 'Fix login', taskId: 't', live: true, state: 'working' })
  state.agents.other = makeAgent('other', { title: 'Other' })
  state.tasks.t = makeTask('t', { title: 'Login', assigneeAgentId: 'w' })
  state.messages.push(makeMessage('m1', { fromAgentId: 'w', toAgentId: 'lead', type: 'worker_done', subject: 'All green', createdAt: 5 }), makeMessage('m2', { fromAgentId: 'lead', toAgentId: 'other', type: 'handoff', createdAt: 6 }))
  state.toolCalls.push({ id: 'c1', agentId: 'w', terminalId: null, tool: 'Bash', summary: 'npm test', at: 4, phase: 'finished' }, { id: 'c2', agentId: 'other', terminalId: null, tool: 'Read', summary: 'a.ts', at: 4, phase: 'started' }, { id: 'c3', agentId: 'w', terminalId: null, tool: 'Edit', summary: 'Edit', at: 7, phase: 'started' })
  const events = [
    event(1, { kind: 'task.assigned', entityId: 't', targetId: 'w', summary: 'Login assigned' }),
    event(3, { summary: 'Fix login: waiting → working' }),
    event(5, { id: 'message:m1', kind: 'message.sent', targetId: 'lead', summary: 'worker_done: All green' })
  ]
  assert.deepEqual(agentLog(events, { id: 'w', agent: state.agents.w, task: state.tasks.t }, state).map(({ text, detail }) => [text, detail]), [
    ['Using Edit', null],
    ['Done, to Coordinator', 'All green'],
    ['Used Bash', 'npm test'],
    ['Working', null],
    ['Task assigned', 'Login']
  ])
  assert.deepEqual(agentLog(events, { id: 't', task: state.tasks.t }, state).map(({ text, detail }) => [text, detail]), [
    ['Done, Fix login to Coordinator', 'All green'],
    ['Working', 'Fix login'],
    ['Task assigned', null]
  ], 'a task: what its worker did, by name')
  state.agents.w.state = 'waiting'
  assert.equal(agentLog(events, { id: 'w', agent: state.agents.w }, state)[0].text, 'Used Edit', 'nobody is using a tool any more')
})

it('a subagent and an earlier attempt do not get the states of the agent that has their task now', () => {
  const state = emptyState()
  state.tasks.t = makeTask('t', { title: 'Login', assigneeAgentId: 'second' })
  for (const id of ['first', 'second']) state.agents[id] = makeAgent(id, { title: id, taskId: 't' })
  state.agents.sub = makeAgent('sub', { title: 'sub', role: 'subagent', parentId: 'second', taskId: 't' })
  const events = [
    event(1, { kind: 'task.assigned', entityId: 't', targetId: 'first' }),
    event(2, { entityId: 'first', summary: 'first: working → failed' }),
    event(3, { kind: 'task.assigned', entityId: 't', targetId: 'second' }),
    event(4, { entityId: 'second', summary: 'second: waiting → working' }),
    event(5, { kind: 'subagent.spawned', entityId: 'sub', targetId: 'second' }),
    event(6, { kind: 'task.completed', entityId: 't' })
  ]
  const says = (id: string) => agentLog(events, { id, agent: state.agents[id], task: state.tasks.t }, state).map((entry) => entry.text)
  assert.deepEqual(says('first'), ['Failed', 'Task assigned'])
  assert.deepEqual(says('second'), ['Finished', 'Subagent started', 'Working', 'Task assigned'])
  assert.deepEqual(says('sub'), ['Subagent started'])
})
