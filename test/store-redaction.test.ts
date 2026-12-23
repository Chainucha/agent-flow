// Whatever people and agents write reaches every view, the dashboard and the history on disk through
// the store, so no adapter may put a secret in it.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AgentsAdapter } from '../src/worker/adapters/agents-adapter.ts'
import { CodexSubagentsAdapter } from '../src/worker/adapters/codex-subagents-adapter.ts'
import { OrchestrationAdapter } from '../src/worker/adapters/orchestration-adapter.ts'
import { SessionsAdapter } from '../src/worker/adapters/sessions-adapter.ts'
import { SubagentAdapter } from '../src/worker/adapters/subagent-adapter.ts'
import { SubagentFilesAdapter } from '../src/worker/adapters/subagent-files-adapter.ts'
import { makeContext, type FakeContext } from './helpers/fake-context.ts'
import { INBOX, makeAgent, RAW_TASK, tempDir, WORKER_LIST, WORKER_SHOW } from './helpers/fixtures.ts'

/** Writes a file that last changed `secondsAgo`, so the next write is always seen as a change. */
async function put(path: string, text: string, secondsAgo = 0) {
  await writeFile(path, text)
  const at = Date.now() / 1000 - secondsAgo
  await utimes(path, at, at)
}

const SECRET = 'sk-abcdefghijklmnopqrstuvwx'
const TEXT = `use api_key=${SECRET}`
/** Any piece long enough to be of use, so a secret cut in half counts too. */
const LEAK = 'abcdefgh'

function assertClean({ ctx }: FakeContext, says: RegExp) {
  const { state, events } = ctx.store.snapshot()
  const everything = JSON.stringify({ state, events })
  assert.match(everything, says, 'the text did arrive')
  assert.ok(!everything.includes(LEAK), everything.slice(Math.max(0, everything.indexOf(LEAK) - 200), everything.indexOf(LEAK) + 60))
}

describe('no secret reaches the store', () => {
  for (const [name, input] of [
    ['description', { description: TEXT, prompt: TEXT, subagent_type: TEXT }],
    ['prompt', { prompt: TEXT }],
    ['a prompt cut in the middle of the secret', { prompt: `${'x'.repeat(100)} ${SECRET}` }]
  ] as const) {
    it(`Claude subagent, from the tool hook: ${name}`, () => {
      const fake = makeContext()
      const adapter = new SubagentAdapter(fake.ctx)
      const event = { agent: 'claude', workspaceId: null, terminalId: 't1', tool: 'Agent', callId: 'c1', input }
      adapter.onToolBefore(event)
      adapter.onToolAfter(event)
      assertClean(fake, /subagent: (use api_key=|x)/)
    })
  }

  it('a tool call cut in the middle of the secret', () => {
    const fake = makeContext()
    new SubagentAdapter(fake.ctx).onToolBefore({ agent: 'claude', workspaceId: null, tool: 'Bash', callId: 'c1', input: { command: `echo ${'x'.repeat(135)} ${SECRET}` } })
    assertClean(fake, /echo x/)
  })

  it('Claude subagent, from its files', async () => {
    const { dir, cleanup } = await tempDir()
    try {
      const run = join(dir, 'projects', '-proj', 'sess-1', 'subagents', 'workflows', 'wf_1')
      await mkdir(run, { recursive: true })
      const meta = join(run, 'agent-x1.meta.json')
      await put(join(run, 'agent-x1.jsonl'), '{"timestamp":"2026-11-22T06:00:00.000Z"}\n', 5)
      await put(meta, JSON.stringify({ description: TEXT, agentType: TEXT, workflowPhase: TEXT, toolUseId: 'toolu_1' }), 5)
      const fake = makeContext()
      fake.ctx.now = () => Date.now()
      const parent = makeAgent('term:p', { sessionId: 'sess-1', agent: 'claude', live: true, lastSeenAt: Date.now() })
      fake.ctx.store.upsertAgent(parent.id, Date.now(), parent, () => parent)
      const adapter = new SubagentFilesAdapter(fake.ctx, () => [dir])
      await adapter.scan()
      await put(meta, JSON.stringify({ description: TEXT, toolUseId: 'toolu_1', finished: true }))
      await adapter.scan()
      assert.ok(fake.ctx.store.hasEvent('subagent.completed', 'sub:toolu_1'))
      assertClean(fake, /api_key=/)
    } finally {
      await cleanup()
    }
  })

  it('Codex subagent', async () => {
    const { dir, cleanup } = await tempDir()
    try {
      const day = join(dir, 'sessions', '2026', '12', '12')
      await mkdir(day, { recursive: true })
      const id = '01a1ed32-8198-7153-8bbd-f6e8b81f1a68'
      const payload = { id, parent_thread_id: 'parent', agent_path: `/root/${TEXT}`, agent_nickname: TEXT, source: { subagent: { thread_spawn: { agent_role: TEXT } } } }
      const rollout = join(day, `rollout-2026-12-12T12-47-52-${id}.jsonl`)
      const first = JSON.stringify({ type: 'session_meta', payload })
      await put(rollout, `${first}\n`, 5)
      const fake = makeContext()
      fake.ctx.now = () => Date.now()
      const parent = makeAgent('term:c', { sessionId: 'parent', agent: 'codex', live: true, lastSeenAt: Date.now() })
      fake.ctx.store.upsertAgent(parent.id, Date.now(), parent, () => parent)
      const adapter = new CodexSubagentsAdapter(fake.ctx, () => [dir])
      await adapter.scan()
      await put(rollout, `${first}\n${JSON.stringify({ type: 'event_msg', payload: { type: 'task_complete' } })}\n`)
      await adapter.scan()
      assert.ok(fake.ctx.store.hasEvent('subagent.completed', `sub:codex:${id}`))
      assertClean(fake, /api_key=/)
    } finally {
      await cleanup()
    }
  })

  it('an agent’s title and task, from Orca', async () => {
    const workspace = { id: 'ws1', name: 'shop', path: '/fx/shop', branch: 'main', hostId: 'local', kind: 'worktree', status: { state: 'active', terminalCount: 1 } }
    const fake = makeContext({
      host: {
        'workspace.list': () => ({ workspaces: [workspace] }),
        'agents.list': () => ({ agents: [{ terminalId: 't1', title: TEXT, agent: 'claude', state: 'working', stateStartedAt: 1, task: { title: TEXT } }] })
      }
    })
    const adapter = new AgentsAdapter(fake.ctx)
    await adapter.scan()
    adapter.onStatus({ workspaceId: null, paneKey: 'p2', terminalId: 't2', title: TEXT, state: 'working', receivedAt: 1 })
    assertClean(fake, /api_key=/)
  })

  it('a session’s title', async () => {
    const fake = makeContext({ host: { 'agent.listSessions': () => ({ sessions: [{ sessionId: 's1', title: TEXT, agent: 'claude', totalTokens: 5, messageCount: 1 }] }) } })
    const agent = makeAgent('a', { sessionId: 's1' })
    fake.ctx.store.upsertAgent('a', 1, agent, () => agent)
    await new SessionsAdapter(fake.ctx).refresh()
    assertClean(fake, /api_key=/)
  })

  it('a run’s goal, its tasks, results, messages and questions', async () => {
    const task = { ...RAW_TASK, task_title: TEXT, display_name: TEXT, spec: TEXT, result: JSON.stringify({ outcome: 'succeeded', message: `${'x'.repeat(3980)} ${SECRET}` }) }
    const fake = makeContext({
      cli: {
        'orchestration run-list': { runs: [{ id: 'run_1', objective: TEXT }] },
        'orchestration task-list': { tasks: [task, { ...task, id: 'task_2', status: 'dispatched', result: null }] },
        'orchestration worker-list': WORKER_LIST,
        'orchestration worker-show': WORKER_SHOW,
        'orchestration inbox': { messages: [{ ...INBOX.messages[0], subject: TEXT, body: TEXT }] },
        'orchestration gate-list': { gates: [{ id: 'g1', task_id: 'task_2', question: TEXT, status: 'pending' }] }
      }
    })
    const adapter = new OrchestrationAdapter(fake.ctx)
    await adapter.poll()
    assertClean(fake, /api_key=/)
    assert.ok(!adapter.fullTextFor('result:task_1')!.includes(LEAK), 'the full text a person can open')
  })
})
