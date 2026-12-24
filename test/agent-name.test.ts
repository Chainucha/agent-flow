import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { emptyState, type AgentRecord } from '../src/shared/model.ts'
import { AgentLogo } from '../src/ui/components/AgentLogo.tsx'
import { buildActivity } from '../src/ui/graph/activity.ts'
import { agentName } from '../src/ui/graph/agent-name.ts'
import { attentionItems } from '../src/ui/graph/attention.ts'
import { buildHierarchy } from '../src/ui/graph/build-hierarchy.ts'
import { agentNode, taskNode } from '../src/ui/graph/node-data.ts'
import { cardLabel, kindWorthPrinting } from '../src/ui/graph/status.ts'
import { defaultView } from '../src/ui/state/view-store.ts'
import { makeAgent, makeRun, makeTask } from './helpers/fixtures.ts'

const state = emptyState()
state.runs.r = makeRun('r', { objective: 'Ship the settings page' })
state.tasks.short = makeTask('short', { title: 'Write the migration tests for billing', displayName: 'Migration tests' })
state.tasks.long = makeTask('long', { title: 'Trim the bundle' })
const agent = (extra: Partial<AgentRecord> = {}) => makeAgent('ag_1', { agent: 'claude', ...extra })
const subagent = (extra: Partial<AgentRecord> = {}) => makeAgent('sub_1', { role: 'subagent', agent: 'claude', ...extra })
const name = (record: AgentRecord) => agentName(record, state)

describe('agentName', () => {
  it('takes the first thing that says what the agent does', () => {
    const all = { title: 'Fix flaky upload test', description: 'Retry the upload twice', taskId: 'short' }
    assert.equal(name(agent(all)), 'Fix flaky upload test')
    assert.equal(name(agent({ ...all, title: null })), 'Retry the upload twice')
    assert.equal(name(agent({ taskId: 'short' })), 'Migration tests')
    assert.equal(name(agent({ taskId: 'long' })), 'Trim the bundle')
    assert.equal(name(agent({ title: '  ' })), 'Untitled agent')
  })

  it('does not take the kind of AI for a name', () => {
    for (const title of ['Claude', 'claude', 'Claude Code', 'Agent']) assert.equal(name(agent({ title, taskId: 'long' })), 'Trim the bundle', title)
    assert.equal(name(agent({ agent: 'codex', title: 'codex' })), 'Untitled agent')
    assert.equal(name(agent({ title: 'Claude billing review' })), 'Claude billing review')
  })

  it('names a subagent by its brief, then its title, then its type', () => {
    const all = { title: 'Review: find callers', description: 'Find callers of refund()', subagentType: 'Explore' }
    assert.equal(name(subagent(all)), 'Find callers of refund()')
    assert.equal(name(subagent({ ...all, description: null })), 'Review: find callers')
    assert.equal(name(subagent({ title: 'Subagent', subagentType: 'Explore' })), 'Explore')
    assert.equal(name(subagent({ title: 'Subagent', subagentType: 'general-purpose' })), 'Untitled subagent')
    assert.equal(name(subagent({ agent: 'codex', title: 'Codex subagent', subagentType: 'codex' })), 'Untitled subagent')
  })

  it('does not name a subagent after the task it shares with its parent', () => {
    assert.equal(name(subagent({ taskId: 'long' })), 'Untitled subagent')
  })

  it('puts a label from settings first and keeps the own name, so agents with one label stay apart', () => {
    const labelled = { ...state, labels: { ...state.labels, agentRoles: { claude: 'Backend' } } }
    assert.equal(agentName(agent({ title: 'Trim the bundle' }), labelled), 'Backend: Trim the bundle')
    assert.equal(agentName(agent(), labelled), 'Backend')
    assert.equal(agentName(subagent({ description: 'Find callers' }), labelled), 'Find callers')
  })

  it('names a lead by what its run is for', () => {
    assert.equal(name(agent({ role: 'lead', title: 'Lead orchestrator', runId: 'r' })), 'Lead: Ship the settings page')
    assert.equal(name(agent({ role: 'lead', title: 'Lead orchestrator' })), 'Lead orchestrator')
  })

  it('is what the attention menu shows for an agent without a title', () => {
    const blocked = { ...state, agents: { ag_1: agent({ live: true, state: 'blocked', taskId: 'long' }) } }
    assert.deepEqual(attentionItems(blocked, 0).map((item) => item.title), ['Trim the bundle'])
  })
})

describe('the kind of AI on cards', () => {
  const lines = (record: AgentRecord) => {
    const { title, subtitle, details } = agentNode(record, state).data
    return [title, subtitle, ...(details ?? []).map((d) => d.text)]
  }

  it('leaves the kind to the logo', () => {
    assert.deepEqual(lines(agent({ title: 'Trim the bundle', model: 'claude-opus-5-5', effort: 'high' })), ['Trim the bundle', null, 'Opus 5.5 · high'])
    assert.deepEqual(lines(agent({ title: 'Trim the bundle', effort: 'high' })), ['Trim the bundle', null, 'high effort'])
    assert.deepEqual(lines(subagent({ description: 'Find callers', subagentType: 'Explore' })), ['Find callers', 'Explore'])
    assert.deepEqual(lines(subagent({ description: 'Find callers', subagentType: 'general-purpose' })), ['Find callers', null])
  })

  it('prints it where the logo cannot tell', () => {
    assert.equal(kindWorthPrinting('claude'), null)
    assert.equal(kindWorthPrinting('codex'), null)
    assert.equal(kindWorthPrinting('kiro'), 'Kiro')
    assert.equal(kindWorthPrinting('kimi'), 'Kimi')
    assert.equal(kindWorthPrinting('antigravity'), 'Antigravity')
    assert.deepEqual(lines(agent({ agent: 'kiro', title: 'Trim the bundle' })), ['Trim the bundle', null, 'Kiro'])
  })

  it('shows the model of a task owner, and the kind only when no model is known', () => {
    const owned = (owner: Partial<AgentRecord>) => taskNode(makeTask('t', { assigneeAgentId: 'ag_1' }), { ...state, agents: { ag_1: agent(owner) } }).data.details?.[0].text
    assert.equal(owned({ model: 'claude-opus-5-5' }), 'Opus 5.5')
    assert.equal(owned({}), 'Claude')
  })

  it('counts the agents on a team card and adds the account a label hides', () => {
    const account = { accountId: 'acc', label: 'work@example.com', provider: 'claude', source: 'config' as const }
    const team = (accountTeams: Record<string, string>) => {
      const flow = emptyState()
      flow.labels.accountTeams = accountTeams
      flow.runs.r = makeRun('r', { state: 'active' })
      flow.agents['lead:r'] = makeAgent('lead:r', { role: 'lead', runId: 'r' })
      for (const id of ['a', 'b']) flow.agents[id] = makeAgent(id, { role: 'worker', agent: 'claude', runId: 'r', account, live: true, state: 'working' })
      return buildHierarchy(flow, defaultView(false), buildActivity([], 0), 0).nodes.find((node) => node.type === 'team')?.data
    }
    assert.equal(team({})?.subtitle, '2 agents')
    assert.equal(team({ acc: 'Team A' })?.title, 'Team A')
    assert.equal(team({ acc: 'Team A' })?.subtitle, '2 agents · work@example.com')
  })

  it('still says it to screen readers, by the name people know', () => {
    assert.equal(cardLabel({ kind: 'agent', title: 'Worker: docs', status: 'blocked', live: true, agentKind: null }), 'Agent Worker: docs, Needs you')
    assert.equal(cardLabel({ kind: 'task', title: 'Update docs', status: 'blocked', live: true, agentKind: null }), 'Task Update docs, Blocked')
    assert.equal(cardLabel({ kind: 'agent', title: 'Worker: API', status: 'running', agentKind: 'codex' }), 'Agent Worker: API, Running, Codex')
    const logo = (props: Parameters<typeof AgentLogo>[0]) => renderToStaticMarkup(createElement(AgentLogo, props))
    assert.match(logo({ agent: 'codex' }), /role="img" aria-label="Codex"/)
    assert.match(logo({ agent: 'kiro' }), /role="img" aria-label="Kiro"/)
    assert.match(logo({ agent: 'codex', decorative: true }), /^<span[^>]*aria-hidden="true"/)
    assert.doesNotMatch(logo({ agent: 'codex', decorative: true }), /role="img"/)
  })

  it('says when a task or a decision waits for the person', () => {
    const state = emptyState()
    state.runs.r = makeRun('r')
    state.agents.w = makeAgent('w', { live: true, state: 'blocked' })
    state.tasks.asks = makeTask('asks', { title: 'Asks', state: 'BLOCKED', assigneeAgentId: 'w' })
    state.tasks.waits = makeTask('waits', { title: 'Waits', state: 'BLOCKED', deps: ['asks'] })
    state.tasks.decide = makeTask('decide', { title: 'Decide', state: 'BLOCKED', gateIds: ['g'] })
    state.gates.g = { id: 'g', taskId: 'decide', question: 'Which format?', status: 'pending', resolution: null, createdAt: 1 }
    const says = () => Object.values(state.tasks).map((task) => cardLabel(taskNode(task, state).data))
    assert.deepEqual(says(), ['Task Asks, Needs you', 'Task Waits, Blocked', 'Task Decide, Needs you'])
    state.gates.g.status = 'resolved'
    assert.equal(says()[2], 'Task Decide, Blocked')
    for (const task of ['asks', 'waits']) state.tasks[task] = { ...state.tasks[task], state: 'RUNNING' }
    assert.deepEqual(says().slice(0, 2), ['Task Asks, Needs you', 'Task Waits, Running'], 'Orca says running while the worker waits for an answer')
    state.tasks.asks.state = 'DONE'
    assert.equal(says()[0], 'Task Asks, Done')
    assert.equal(cardLabel({ kind: 'blocker', title: 'Decision needed', subtitle: 'Which format?', status: 'blocked', asksYou: true, agentKind: null }), 'Decision: Which format?, Needs you')
  })
})
