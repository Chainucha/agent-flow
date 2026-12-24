// A stand-in dashboard server for the fixture walkthrough: serves the real built UI (plugin/dist/ui) with
// test data, records every command the UI sends, and can push a live-output notice on demand.
// Loopback only, random port, test token; it never talks to Orca or any agent.
import { createServer, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { applyPatch, type FlowDelta, type FlowEvent } from '../../src/shared/events.ts'
import type { GateRecord } from '../../src/shared/model.ts'
import { TEAM_AGENTS } from '../../src/shared/prompt-actions/agents.ts'
import { denseFixture, FIXTURE_PNG, fixtureConversation, fixtureHistory, fixtureState, fixtureSubagents, realFixture } from './fixture-data.ts'

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

export type Recorded = { kind: string; params: Record<string, unknown>; confirmed: boolean }

export async function startFixtureServer(uiDir: string, options: { data?: 'small' | 'dense' | 'real' } = {}) {
  const now = Date.now()
  const { state, events } = options.data === 'dense' ? denseFixture(now) : options.data === 'real' ? realFixture(now) : { state: fixtureState(now), events: [] as FlowEvent[] }
  const history = fixtureHistory(now)
  const commands: Recorded[] = []
  const streams = new Set<ServerResponse>()
  const extraReplies: string[] = []
  const root = resolve(uiDir)
  /** The star prompt shows only after /__test/star-on (it would cover other steps). */
  let starOn = false
  /** Pretend a newer release exists after /__test/update-on. */
  let updateOn = false
  /** The blocked worker asks a chat-session question instead (read-only), after /__test/chat-question. */
  let chatQuestion = false
  /** Nothing under /api answers until then, after /__test/outage?ms=…, as when Orca is closed. */
  let outageUntil = 0
  const initiallyLive = new Set(Object.values(state.agents).filter((a) => a.live).map((a) => a.id))
  const initialState = new Map(Object.values(state.agents).map((a) => [a.id, a.state]))
  /** The live worker "writes" a reply: the next read includes it, and views are told at once. */
  const streamReply = (text: string) => {
    extraReplies.push(text)
    for (const stream of streams) stream.write(`event: output\ndata: ${JSON.stringify({ agentId: 'w_live' })}\n\n`)
  }

  /** One ordered live update. */
  const push = (patches: FlowDelta['patches']) => {
    for (const patch of patches) applyPatch(state, patch)
    const delta: FlowDelta = { fromSeq: state.seq, toSeq: state.seq + 1, patches, events: [] }
    state.seq += 1
    for (const stream of streams) stream.write(`event: delta\ndata: ${JSON.stringify(delta)}\n\n`)
  }
  const putGate = (value: GateRecord) => {
    const task = state.tasks[value.taskId ?? '']
    push([{ entity: 'gate', id: value.id, value }, ...(task ? [{ entity: 'task' as const, id: task.id, value: { ...task, gateIds: [...new Set([...task.gateIds, value.id])] } }] : [])])
  }

  const answer = (kind: string, params: Record<string, unknown>): unknown => {
    switch (kind) {
      case 'gate.resolve': {
        const gate = state.gates[String(params.gateId)]
        // The real worker hears of it with its next look at Orca, not at once.
        if (gate) setTimeout(() => putGate({ ...gate, status: 'resolved', resolution: String(params.resolution) }), 1200)
        return { done: true }
      }
      case 'history.list':
        return history.list
      case 'history.load':
        return history.records[String(params.runId) as keyof typeof history.records] ?? null
      case 'agent.readOutput':
        return params.agentId === 'w_live' ? { ...fixtureConversation(extraReplies), version: `fx${String(extraReplies.length).padStart(8, '0')}` } : { kind: 'lines', source: 'terminal', lines: ['[Test fixture] no output for this agent'], truncated: false, version: 'fx00000000' }
      case 'update.check':
        return { current: '0.1.5', latest: updateOn ? '0.1.6' : null, newer: updateOn, releaseUrl: 'https://github.com/SokpisethNhoeun/agent-flow/releases/tag/v0.1.6', pluginKey: 'sokpisethnhoeun.agent-flow' }
      case 'update.run':
        return { updated: false, approveCommand: 'orca plugin update sokpisethnhoeun.agent-flow --approve ap1-0000000000000000test', reason: 'The new version asks for more access, so Orca needs your approval.' }
      case 'agent.pending':
        if (params.agentId !== 'w_block') return { pending: null }
        if (chatQuestion)
          return { pending: { kind: 'question', title: 'Asks you a question', detail: null, choices: [], target: null, answer: { can: false, why: 'Orca does not let plugins answer chat sessions. Answer it in the chat in Orca.' }, questions: [
            { question: '[Test fixture] Which database?', header: 'Database', multiSelect: false, options: [{ label: 'Postgres', description: 'Relational, with migrations' }, { label: 'SQLite', description: 'One file, no server' }] }
          ] } }
        return { pending: { kind: 'menu', title: 'Do you want to proceed?', detail: 'Bash command\nnpm run docs:build\nBuild the docs', questions: [], choices: [{ key: '1', label: 'Yes', risky: false }, { key: '2', label: "Yes, and don't ask again for npm run commands", risky: true }, { key: '3', label: 'No, and tell Claude what to do differently (esc)', risky: false }], target: { kind: 'terminal', fingerprint: '0123456789abcdef' }, answer: { can: true } } }
      case 'agent.answer':
        return { answered: true, message: 'Answered: Yes' }
      case 'team.agents':
        return { agents: TEAM_AGENTS.map(({ id }) => (id === 'claude' ? { id, available: true, accounts: 2, note: '2 Orca accounts' } : id === 'codex' || id === 'antigravity' ? { id, available: true, accounts: 0, note: 'Installed; uses its own login' } : { id, available: false, accounts: 0, note: 'No account in Orca and not found on this computer' })) }
      case 'team.launch':
        return { terminalId: 'term_fx' }
      case 'star.visit':
        return { show: starOn, url: 'https://github.com/SokpisethNhoeun/agent-flow' }
      case 'agent.attach':
        return params.done === true ? { attachmentId: crypto.randomUUID(), bytes: Math.floor(String(params.chunk).length * 0.75) } : { received: Number(params.offset) + String(params.chunk).length }
      case 'agent.image':
        return { mediaType: 'image/png', total: FIXTURE_PNG.length, chunk: Number(params.offset ?? 0) === 0 ? FIXTURE_PNG : '' }
      case 'dashboard.info':
        return { enabled: true, url: null }
      case 'worktree.inspect':
        return { branch: 'fx/branch', ahead: 0, behind: 0, files: [] }
      default:
        return { done: true }
    }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    // Test-only endpoints for the walkthrough process (this server runs in its own process).
    if (url.pathname === '/__test/commands') return json(res, commands)
    if (url.pathname === '/__test/reply' && req.method === 'POST') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      streamReply(String((JSON.parse(Buffer.concat(chunks).toString('utf8')) as { text?: unknown }).text ?? ''))
      return json(res, { ok: true })
    }
    if (url.pathname === '/__test/update-on' && req.method === 'POST') {
      updateOn = true
      return json(res, { ok: true })
    }
    if (url.pathname === '/__test/chat-question' && req.method === 'POST') {
      chatQuestion = true
      return json(res, { ok: true })
    }
    if (url.pathname === '/__test/star-on' && req.method === 'POST') {
      starOn = true
      return json(res, { ok: true })
    }
    // A decision opens (`task`: the task it belongs to, if Orca said so), or gets its `answer` in the coordinator.
    if (url.pathname === '/__test/gate' && req.method === 'POST') {
      const [id, taskId, question, resolution] = ['id', 'task', 'question', 'answer'].map((key) => url.searchParams.get(key))
      const gate = state.gates[id!] ?? { id: id!, taskId, question, createdAt: Date.now() - 60_000 }
      putGate({ ...gate, status: resolution === null ? 'pending' : 'resolved', resolution })
      return json(res, { ok: true })
    }
    // The browser dashboard loses its controls, or gets them back with ?on=1.
    if (url.pathname === '/__test/controls' && req.method === 'POST') {
      push([{ entity: 'capabilities', id: 'capabilities', value: { ...state.capabilities, dashboardControls: url.searchParams.get('on') === '1' } }])
      return json(res, { ok: true })
    }
    if (url.pathname === '/__test/outage' && req.method === 'POST') {
      outageUntil = Date.now() + Number(url.searchParams.get('ms'))
      for (const stream of streams) stream.end()
      return json(res, { ok: true })
    }
    if (url.pathname.startsWith('/api/') && Date.now() < outageUntil) return void req.socket.destroy()
    // One agent changes state (e.g. becomes blocked), as a single live update.
    if (url.pathname === '/__test/agent-state' && req.method === 'POST') {
      const agent = state.agents[url.searchParams.get('id') ?? '']
      const next = url.searchParams.get('state') as typeof agent.state | null
      if (!agent || !next) return json(res, { ok: false })
      const value = { ...agent, state: next, live: next !== 'done' && next !== 'failed', stateSince: Date.now(), version: agent.version + 1 }
      state.agents[agent.id] = value
      // As the real worker does: the change is also an event for the timeline.
      const event: FlowEvent = { id: `live_${state.seq}`, seq: state.seq, ts: Date.now(), kind: next === 'done' ? 'agent.completed' : next === 'failed' ? 'agent.failed' : 'agent.status_changed', source: 'host-event', entityId: agent.id, runId: agent.runId, summary: `${agent.title ?? 'Agent'}: ${agent.state} → ${next}` }
      events.push(event)
      const delta = { fromSeq: state.seq, toSeq: state.seq + 1, patches: [{ entity: 'agent' as const, id: agent.id, value }], events: [event] }
      state.seq += 1
      for (const stream of streams) stream.write(`event: delta\ndata: ${JSON.stringify(delta)}\n\n`)
      return json(res, { ok: true })
    }
    // The live worker spawns `n` sub-agents at once (a big box for the layout worker).
    if (url.pathname === '/__test/grow' && req.method === 'POST') {
      const n = Math.min(400, Number(url.searchParams.get('n') ?? 80))
      const added = fixtureSubagents('w_live', n, Object.keys(state.agents).length, Date.now())
      for (const agent of added) state.agents[agent.id] = agent
      const delta = { fromSeq: state.seq, toSeq: state.seq + 1, patches: added.map((agent) => ({ entity: 'agent' as const, id: agent.id, value: agent })), events: [] }
      state.seq += 1
      for (const stream of streams) stream.write(`event: delta\ndata: ${JSON.stringify(delta)}\n\n`)
      return json(res, { ok: true, added: n })
    }
    // Every live agent goes idle at once (as real agents do between turns): one ordered delta.
    // ...and /__test/live brings the originally live ones back to work.
    if ((url.pathname === '/__test/idle' || url.pathname === '/__test/live') && req.method === 'POST') {
      const live = url.pathname === '/__test/live'
      const patches = Object.values(state.agents)
        .filter((agent) => (live ? initiallyLive.has(agent.id) && !agent.live : agent.live))
        .map((agent) => {
          // Coming back restores each agent's own state (working, blocked…), not a blanket "working".
          const value = { ...agent, live, state: live ? initialState.get(agent.id)! : ('idle' as const), version: agent.version + 1 }
          state.agents[agent.id] = value
          return { entity: 'agent' as const, id: agent.id, value }
        })
      const delta = { fromSeq: state.seq, toSeq: state.seq + 1, patches, events: [] }
      state.seq += 1
      for (const stream of streams) stream.write(`event: delta\ndata: ${JSON.stringify(delta)}\n\n`)
      return json(res, { ok: true, changed: patches.length })
    }
    if (url.pathname === '/api/snapshot') return json(res, { state, events })
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      res.write('event: hello\ndata: {}\n\n')
      streams.add(res)
      req.on('close', () => streams.delete(res))
      return
    }
    if (url.pathname === '/api/command' && req.method === 'POST') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      // The strictest real limit: Orca's panel frame refuses messages over 66 560 bytes (the dashboard
      // allows 128 KiB), so a request too big for the panel fails here too.
      if (Buffer.concat(chunks).length > 66_560) return json(res, { ok: false, error: { code: 'too_large', message: 'Request body too large.' } })
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { kind: string; params?: Record<string, unknown>; confirmed?: boolean }
      commands.push({ kind: body.kind, params: body.params ?? {}, confirmed: body.confirmed === true })
      // Orca says no to whatever says so in its text.
      if (JSON.stringify(body.params ?? {}).includes('[refuse this]')) return json(res, { ok: false, error: { code: 'action_failed', message: '[Test fixture] Orca is busy. Try again.' } })
      const result = answer(body.kind, body.params ?? {})
      return json(res, result === null ? { ok: false, error: { code: 'not_found', message: 'No such saved run.' } } : { ok: true, result })
    }
    const name = url.pathname === '/' ? 'dashboard.html' : url.pathname.slice(1)
    const file = resolve(root, name)
    if (!file.startsWith(root + sep) || name.endsWith('.br')) return void res.writeHead(404).end()
    try {
      const data = await readFile(file)
      res.writeHead(200, { 'Content-Type': MIME[extname(name)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const port = (server.address() as { port: number }).port
  return {
    url: `http://127.0.0.1:${port}/#token=fixture-test-token`,
    origin: `http://127.0.0.1:${port}`,
    commands,
    streamReply,
    async stop() {
      for (const stream of streams) stream.end()
      await new Promise<void>((done) => server.close(() => done()))
    }
  }
}

function json(res: ServerResponse, value: unknown) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(value))
}

export const UI_DIR = join(process.cwd(), 'plugin', 'dist', 'ui')
