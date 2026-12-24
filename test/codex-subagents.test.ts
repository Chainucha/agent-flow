import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { appendFile, mkdir, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CodexSubagentsAdapter, readProgress } from '../src/worker/adapters/codex-subagents-adapter.ts'
import { makeContext } from './helpers/fake-context.ts'
import { makeAgent, tempDir } from './helpers/fixtures.ts'

const PARENT = '01a1e7a4-a156-7403-bfaa-bf3882b5f739'
const CHILD = '01a1ed32-8198-7153-8bbd-f6e8b81f1a68'
const PLAIN = '01a1ed32-0000-7153-8bbd-f6e8b81f1a68'

const line = (type: string, payload: unknown, ts = '2026-12-12T05:47:52.605Z') => JSON.stringify({ timestamp: ts, type, payload })

/** The first line Codex writes for a spawned agent's rollout, as seen on disk (base_instructions trimmed). */
function childMeta(overrides: Record<string, unknown> = {}) {
  return line('session_meta', {
    session_id: PARENT,
    id: CHILD,
    parent_thread_id: PARENT,
    timestamp: '2026-12-12T05:47:52.605Z',
    cwd: '/repo',
    originator: 'orca_desktop',
    cli_version: '0.169.0',
    source: { subagent: { thread_spawn: { parent_thread_id: PARENT, depth: 1, agent_path: '/root/luna_memory_finish', agent_nickname: 'Popper', agent_role: null } } },
    thread_source: 'subagent',
    agent_nickname: 'Popper',
    agent_path: '/root/luna_memory_finish',
    model_provider: 'openai',
    base_instructions: 'x',
    ...overrides
  })
}

const started = line('event_msg', { type: 'task_started', turn_id: 't1' })
const call = line('response_item', { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"ls"}', call_id: 'call_1' })
const output = line('response_item', { type: 'function_call_output', call_id: 'call_1', output: 'a\nb' })
const complete = line('event_msg', { type: 'task_complete', turn_id: 't1', last_agent_message: 'Done: token=abcdefghijklmnopqrstuvwxyz0123' })

async function setup(lines: string[], fileId = CHILD) {
  const { dir, cleanup } = await tempDir()
  const home = join(dir, 'codex-home')
  const day = join(home, 'sessions', '2026', '12', '12')
  await mkdir(day, { recursive: true })
  const path = join(day, `rollout-2026-12-12T12-47-52-${fileId}.jsonl`)
  await writeFile(path, lines.join('\n') + '\n')
  const fake = makeContext()
  fake.ctx.now = () => Date.now()
  const parent = makeAgent('term:c', { sessionId: PARENT, agent: 'codex', live: true, state: 'working', lastSeenAt: Date.now(), title: 'Codex lead', runId: 'run_1', branch: 'main' })
  fake.ctx.store.upsertAgent(parent.id, Date.now(), parent, () => parent)
  const adapter = new CodexSubagentsAdapter(fake.ctx, () => [home])
  return { adapter, fake, cleanup, path }
}

describe('CodexSubagentsAdapter', () => {
  it('a spawn_agent child rollout becomes a working subagent under the Codex parent whose sessionId it names', async () => {
    const { adapter, fake, cleanup, path } = await setup([childMeta(), started, call])
    try {
      await adapter.scan()
      const sub = fake.ctx.store.read().agents[`sub:codex:${CHILD}`]
      assert.ok(sub, 'subagent node keyed by the child thread id')
      assert.equal(sub.parentId, 'term:c')
      assert.equal(sub.role, 'subagent')
      assert.equal(sub.agent, 'codex')
      assert.equal(sub.sessionId, CHILD)
      assert.equal(sub.title, 'luna_memory_finish (Popper)')
      assert.equal(sub.spawnDepth, 1)
      assert.equal(sub.runId, 'run_1')
      assert.equal(sub.branch, 'main')
      assert.equal(sub.state, 'working')
      assert.equal(sub.live, true)
      assert.equal(sub.outcome, null)
      assert.equal(sub.startedAt, Date.parse('2026-12-12T05:47:52.605Z'))
      assert.equal(adapter.transcriptFor(sub.id), path)
      assert.ok(fake.ctx.store.events().some((e) => e.kind === 'subagent.spawned' && e.entityId === sub.id && e.targetId === 'term:c'))
    } finally {
      await cleanup()
    }
  })

  it('a task_complete at the end of the child rollout marks the subagent done', async () => {
    const { adapter, fake, cleanup, path } = await setup([childMeta(), started, call])
    try {
      await adapter.scan()
      assert.equal(fake.ctx.store.read().agents[`sub:codex:${CHILD}`].state, 'working')
      await appendFile(path, output + '\n' + complete + '\n')
      const later = Date.now() / 1000 + 2
      await utimes(path, later, later)
      await adapter.scan()
      const sub = fake.ctx.store.read().agents[`sub:codex:${CHILD}`]
      assert.equal(sub.state, 'done')
      assert.equal(sub.outcome, 'success')
      assert.equal(sub.live, false)
      assert.ok(sub.endedAt)
      assert.ok(fake.ctx.store.events().some((e) => e.kind === 'subagent.completed' && e.entityId === sub.id))
    } finally {
      await cleanup()
    }
  })

  it('a quiet child whose last turn is still open is not live, but a trailing open tool call keeps it live', async () => {
    const { adapter, fake, cleanup, path } = await setup([childMeta(), started, call, output])
    try {
      const old = Date.now() / 1000 - 10 * 60
      await utimes(path, old, old)
      await adapter.scan()
      let sub = fake.ctx.store.read().agents[`sub:codex:${CHILD}`]
      assert.equal(sub.live, false)
      assert.equal(sub.state, 'unknown')
      await appendFile(path, line('response_item', { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"npm test"}', call_id: 'call_2' }) + '\n')
      await utimes(path, old + 1, old + 1)
      await adapter.scan()
      sub = fake.ctx.store.read().agents[`sub:codex:${CHILD}`]
      assert.equal(sub.live, true, 'running a long tool writes nothing meanwhile')
      assert.equal(sub.state, 'working')
    } finally {
      await cleanup()
    }
  })

  it('an unknown rollout older than subagents are kept is left alone', async () => {
    const { adapter, fake, cleanup, path } = await setup([childMeta(), started, complete])
    try {
      const days = (n: number) => Date.now() / 1000 - n * 24 * 60 * 60
      await utimes(path, days(3.1), days(3.1))
      await adapter.scan()
      assert.equal(fake.ctx.store.read().agents[`sub:codex:${CHILD}`], undefined)
      await utimes(path, days(2.9), days(2.9))
      await adapter.scan()
      assert.equal(fake.ctx.store.read().agents[`sub:codex:${CHILD}`]?.state, 'done')
    } finally {
      await cleanup()
    }
  })

  it('a plain session rollout (no parent_thread_id) creates nothing', async () => {
    const plainMeta = line('session_meta', { session_id: PLAIN, id: PLAIN, timestamp: '2026-12-12T05:47:52.605Z', cwd: '/repo', originator: 'codex-tui', source: 'cli', model_provider: 'openai', base_instructions: 'x' })
    const { adapter, fake, cleanup } = await setup([plainMeta, started, call, output, complete], PLAIN)
    try {
      await adapter.scan()
      const subs = Object.values(fake.ctx.store.read().agents).filter((a) => a.role === 'subagent')
      assert.equal(subs.length, 0)
      assert.equal(fake.ctx.store.events().filter((e) => e.kind === 'subagent.spawned').length, 0)
    } finally {
      await cleanup()
    }
  })

  it('a child whose parent thread is not a known Codex agent is skipped', async () => {
    const { adapter, fake, cleanup } = await setup([childMeta({ parent_thread_id: PLAIN, source: { subagent: { thread_spawn: { parent_thread_id: PLAIN, depth: 1 } } } }), started])
    try {
      await adapter.scan()
      assert.equal(Object.values(fake.ctx.store.read().agents).filter((a) => a.role === 'subagent').length, 0)
    } finally {
      await cleanup()
    }
  })

  it('readProgress: send_input after task_complete reopens the turn; turn_aborted counts as finished', () => {
    assert.deepEqual(readProgress([started, call, output, complete]), { finished: true, aborted: false, openTool: false })
    assert.deepEqual(readProgress([started, complete, started, call]), { finished: false, aborted: false, openTool: true })
    assert.deepEqual(readProgress([started, line('event_msg', { type: 'turn_aborted' })]), { finished: true, aborted: true, openTool: false })
    assert.deepEqual(readProgress(['not json', '']), { finished: false, aborted: false, openTool: false })
  })
})
