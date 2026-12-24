// Codex subagents (spawn_agent) for every Codex session, from the rollout files Codex itself writes:
// <codex home>/sessions/YYYY/MM/DD/rollout-<time>-<thread id>.jsonl. A spawned agent is its own
// rollout file whose first line (`session_meta`) names the parent thread:
//   payload.parent_thread_id, payload.source.subagent.thread_spawn.{parent_thread_id, depth, agent_path, agent_nickname}
// `payload.id` is the child's thread id (also in the file name); the parent's thread id is the
// `sessionId` Orca reports for that Codex agent. The parent's own spawn_agent call carries the task
// only as an encrypted blob, so the title is the task name (`agent_path` tail) and the nickname.
// A turn ends with an `event_msg` of type task_complete (or turn_aborted); send_input starts a new
// one (task_started), so a finished child can come back to life. Read-only.
import { open, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentRecord } from '../../shared/model.ts'
import { redactNullable, truncate } from '../../shared/redact.ts'
import { SUBAGENT_RETENTION_MS } from '../../shared/retention.ts'
import { newAgent, type WorkerContext } from '../context.ts'
import { SUBAGENT_LIVENESS } from './subagent-files-adapter.ts'

const { ACTIVE_WRITE_MS, OPEN_TOOL_MS, RECENT_SESSION_MS } = SUBAGENT_LIVENESS
/** Children land in the day folder they were spawned in; a parent rarely runs longer than this. */
const MAX_DAYS = 7
const HEAD_BYTES = 16 * 1024
const TAIL_BYTES = 64 * 1024
const MAX_HEAD_CACHE = 5000
const ROLLOUT_NAME = /^rollout-.*-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/

/** What a child rollout's first line says about itself; null when the file is not a subagent's. */
type ChildMeta = { threadId: string; parentThreadId: string; taskName: string | null; nickname: string | null; role: string | null; depth: number | null; startedAt: number | null }

type Progress = { finished: boolean; aborted: boolean; openTool: boolean }

export class CodexSubagentsAdapter {
  /** rollout path → its session_meta reading (never changes once written). */
  private heads = new Map<string, ChildMeta | null>()
  private seenMtime = new Map<string, number>()
  private progressCache = new Map<string, { mtime: number; progress: Progress }>()
  /** subagent node id → its rollout file. */
  private transcripts = new Map<string, string>()

  constructor(
    private readonly ctx: WorkerContext,
    private readonly codexHomes: () => string[]
  ) {}

  transcriptFor(agentId: string): string | null {
    return this.transcripts.get(agentId) ?? null
  }

  async scan(): Promise<void> {
    const now = this.ctx.now()
    const agents = Object.values(this.ctx.store.read().agents)
    const parents = agents.filter((a) => a.sessionId && a.role !== 'subagent' && a.agent === 'codex' && (a.live || now - a.lastSeenAt < RECENT_SESSION_MS))
    if (!parents.length) return
    // thread id → node id, for parents and (nested) for the children found so far.
    const nodeByThread = new Map<string, AgentRecord>()
    for (const parent of parents) nodeByThread.set(parent.sessionId!, parent)
    const children: { path: string; meta: ChildMeta }[] = []
    for (const root of this.sessionRoots()) for (const path of await recentRollouts(root)) {
      const meta = await this.headOf(path)
      if (meta) children.push({ path, meta })
    }
    // Shallow first, so a depth-2 child finds its depth-1 parent in this same pass.
    children.sort((a, b) => (a.meta.depth ?? 1) - (b.meta.depth ?? 1) || (a.meta.startedAt ?? 0) - (b.meta.startedAt ?? 0))
    for (const { path, meta } of children) {
      const parent = nodeByThread.get(meta.parentThreadId)
      if (!parent) continue
      const node = await this.upsert(path, meta, parent, now)
      if (node) nodeByThread.set(meta.threadId, node)
    }
  }

  private sessionRoots(): string[] {
    return [...new Set([join(homedir(), '.codex'), ...this.codexHomes()].map((home) => join(home, 'sessions')))]
  }

  private async headOf(path: string): Promise<ChildMeta | null> {
    const cached = this.heads.get(path)
    if (cached !== undefined) return cached
    const meta = await readChildMeta(path)
    this.heads.set(path, meta)
    if (this.heads.size > MAX_HEAD_CACHE) this.heads.delete(this.heads.keys().next().value!)
    return meta
  }

  private async progressOf(path: string, mtime: number): Promise<Progress> {
    const cached = this.progressCache.get(path)
    if (cached && cached.mtime === mtime) return cached.progress
    const progress = readProgress(await tailLines(path))
    this.progressCache.set(path, { mtime, progress })
    if (this.progressCache.size > 500) this.progressCache.delete(this.progressCache.keys().next().value!)
    return progress
  }

  private async upsert(path: string, meta: ChildMeta, parent: AgentRecord, now: number): Promise<AgentRecord | null> {
    let mtime = 0
    try {
      mtime = (await stat(path)).mtimeMs
    } catch {
      return null
    }
    const id = `sub:codex:${meta.threadId}`
    this.transcripts.set(id, path)
    const existing = this.ctx.store.read().agents[id]
    // Older than subagents are kept: it would be dropped again at once, and come back on every scan.
    if (!existing && now - mtime > SUBAGENT_RETENTION_MS) return null
    const progress = await this.progressOf(path, mtime)
    const writing = now - mtime < ACTIVE_WRITE_MS
    const live = !progress.finished && (writing || (progress.openTool && now - mtime < OPEN_TOOL_MS))
    // Unchanged files only need a liveness refresh (a subagent goes quiet when its parent stops).
    if (this.seenMtime.get(id) === mtime && existing && existing.live === live) return existing
    this.seenMtime.set(id, mtime)
    const label = meta.taskName ?? meta.nickname ?? 'Codex subagent'
    const title = truncate(meta.nickname && meta.taskName ? `${meta.taskName} (${meta.nickname})` : label, 120)
    const node = this.ctx.store.upsertAgent(
      id,
      mtime,
      {
        role: 'subagent',
        agent: 'codex',
        parentId: existing?.parentId ?? parent.id,
        sessionId: meta.threadId,
        subagentType: meta.role ?? existing?.subagentType ?? 'codex',
        description: truncate(label, 300),
        title,
        spawnDepth: meta.depth ?? existing?.spawnDepth ?? null,
        runId: parent.runId,
        taskId: parent.taskId,
        workspaceId: parent.workspaceId,
        worktreePath: parent.worktreePath,
        branch: parent.branch,
        account: parent.account,
        state: progress.finished ? 'done' : live ? 'working' : 'unknown',
        outcome: progress.finished ? (progress.aborted ? 'aborted' : 'success') : null,
        live,
        startedAt: existing?.startedAt ?? meta.startedAt ?? mtime,
        stateSince: mtime,
        endedAt: progress.finished ? mtime : null,
        evidence: ['session-file']
      },
      () => newAgent(id, 'subagent', now)
    )
    if (!existing) {
      this.ctx.store.emit({ id: `subagent.file:${id}`, ts: node.startedAt ?? now, kind: 'subagent.spawned', source: 'session-file', entityId: id, targetId: parent.id, runId: parent.runId, summary: `${parent.title ?? 'Codex'} spawned subagent: ${label}` })
    } else if (progress.finished && existing.state !== 'done') {
      this.ctx.store.emit({ id: `subagent.done:${id}`, ts: mtime, kind: 'subagent.completed', source: 'session-file', entityId: id, targetId: parent.id, runId: parent.runId, summary: `Subagent ${label} finished` })
    }
    return node
  }
}

/** Rollout files of the newest MAX_DAYS day folders under <root>/YYYY/MM/DD. */
async function recentRollouts(root: string): Promise<string[]> {
  const list = async (dir: string) => (await readdir(dir).catch(() => [] as string[])).sort().reverse()
  const out: string[] = []
  let days = 0
  for (const year of await list(root)) {
    for (const month of await list(join(root, year))) {
      for (const day of await list(join(root, year, month))) {
        if (++days > MAX_DAYS) return out
        for (const name of await list(join(root, year, month, day))) if (ROLLOUT_NAME.test(name)) out.push(join(root, year, month, day, name))
      }
    }
  }
  return out
}

type SessionMeta = {
  id?: string
  parent_thread_id?: string
  timestamp?: string
  agent_nickname?: string
  agent_path?: string
  source?: string | { subagent?: { thread_spawn?: { parent_thread_id?: string; depth?: number; agent_path?: string | null; agent_nickname?: string | null; agent_role?: string | null }; other?: string } }
}

/** The first line of a rollout, when it is a subagent's `session_meta`; null for a plain session or a file not yet written. */
async function readChildMeta(path: string): Promise<ChildMeta | null> {
  let first: string
  try {
    const handle = await open(path, 'r')
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
      first = buffer.subarray(0, bytesRead).toString('utf8').split('\n')[0]
    } finally {
      await handle.close()
    }
  } catch {
    return null
  }
  let entry: { type?: string; payload?: SessionMeta }
  try {
    entry = JSON.parse(first) as typeof entry
  } catch {
    return null
  }
  if (entry.type !== 'session_meta' || !entry.payload) return null
  const p = entry.payload
  const sub = typeof p.source === 'object' && p.source ? p.source.subagent : undefined
  const spawn = sub?.thread_spawn
  const parentThreadId = str(p.parent_thread_id) ?? str(spawn?.parent_thread_id)
  const threadId = str(p.id) ?? ROLLOUT_NAME.exec(path.split('/').pop() ?? '')?.[1] ?? null
  if (!parentThreadId || !threadId) return null
  const agentPath = str(p.agent_path) ?? str(spawn?.agent_path)
  const startedAt = p.timestamp ? Date.parse(p.timestamp) : NaN
  return {
    threadId,
    parentThreadId,
    taskName: redactNullable(agentPath?.split('/').filter(Boolean).pop()),
    nickname: redactNullable(str(p.agent_nickname) ?? str(spawn?.agent_nickname)),
    role: redactNullable(str(spawn?.agent_role) ?? str(sub?.other)),
    depth: typeof spawn?.depth === 'number' ? spawn.depth : null,
    startedAt: Number.isFinite(startedAt) ? startedAt : null
  }
}

/**
 * The child's last turn: finished when its newest turn event is task_complete / turn_aborted (a later
 * task_started reopens it); an open tool call is a function_call (or custom_tool_call) with no output yet.
 */
export function readProgress(lines: string[]): Progress {
  let finished = false
  let aborted = false
  const pending = new Set<string>()
  for (const line of lines) {
    if (!line) continue
    let entry: { type?: string; payload?: { type?: string; call_id?: string } }
    try {
      entry = JSON.parse(line) as typeof entry
    } catch {
      continue
    }
    const kind = entry.payload?.type
    if (entry.type === 'event_msg') {
      if (kind === 'task_started') finished = aborted = false
      else if (kind === 'task_complete') (finished = true), (aborted = false)
      else if (kind === 'turn_aborted') finished = aborted = true
    } else if (entry.type === 'response_item' && entry.payload?.call_id) {
      if (kind === 'function_call' || kind === 'custom_tool_call') pending.add(entry.payload.call_id)
      else if (kind === 'function_call_output' || kind === 'custom_tool_call_output') pending.delete(entry.payload.call_id)
    }
  }
  return { finished, aborted, openTool: !finished && pending.size > 0 }
}

async function tailLines(path: string): Promise<string[]> {
  try {
    const handle = await open(path, 'r')
    try {
      const size = (await handle.stat()).size
      const start = Math.max(0, size - TAIL_BYTES)
      const buffer = Buffer.alloc(size - start)
      await handle.read(buffer, 0, buffer.length, start)
      const lines = buffer.toString('utf8').split('\n')
      if (start > 0) lines.shift()
      return lines
    } finally {
      await handle.close()
    }
  } catch {
    return []
  }
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null
}
