// The worker's half of the chat: what `agent.readOutput` costs, through the real command router.
import { appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { AgentRecord } from '../../src/shared/model.ts'
import type { CommandResponse } from '../../src/shared/commands.ts'
import { FAKE_SECRET, replyLine, type Transcript } from './transcripts.ts'
import type { Row } from './report.ts'

/** How long one `orca` call takes; measured on a Windows laptop with Orca 1.4 (450 ms idle, about 1 s busy). */
const CLI_MS = 450

type Block = { type: string; image?: { ref: string }; images?: { ref: string }[] }
type Conversation = { messages: { id: string; blocks: Block[] }[]; truncated: boolean }

async function load(src: string) {
  const at = (path: string) => import(pathToFileURL(join(src, path)).href)
  const [{ CommandRouter }, { clearTranscriptCache }, { FlowStore }, { IdentityIndex }, { newAgent }] = await Promise.all([at('worker/commands/router.ts'), at('worker/commands/claude-transcript.ts'), at('worker/state/store.ts'), at('worker/state/identity-index.ts'), at('worker/context.ts')])
  let request = 0
  const makeRouter = (agent: Partial<AgentRecord>, options: { path?: string; cli?: unknown }) => {
    const store = new FlowStore(0)
    store.upsertAgent('a1', 1, agent, () => newAgent('a1', 'agent', 1))
    const ctx = { orca: { host: { has: (method: string) => method === 'terminal.read' }, log: () => undefined }, store, cli: options.cli ?? { path: null }, identity: new IdentityIndex(), now: Date.now, log: () => undefined }
    const router = new CommandRouter({ ctx, settings: () => ({ actAsCoordinator: false }), refresh: () => undefined, claudeTranscriptPath: async () => options.path ?? null, noteOutputInterest: () => undefined })
    const read = async (params: Record<string, unknown> = {}): Promise<{ took: number; result: Conversation; bytes: number }> => {
      // What a change notice does: the next read is a real one, not the short-lived shared answer.
      router.invalidateOutput('a1')
      const start = performance.now()
      const response = (await router.handle({ requestId: `bench_${String(++request).padStart(8, '0')}`, kind: 'agent.readOutput', params: { agentId: 'a1', ...params } })) as CommandResponse
      const took = performance.now() - start
      if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`)
      const text = JSON.stringify(response.result)
      if (text.includes(FAKE_SECRET)) throw new Error('A secret left the worker unredacted.')
      return { took, result: response.result as Conversation, bytes: text.length }
    }
    /** Every picture of the messages in view, asked for at once as the chat does. */
    const pictures = async (page: Conversation): Promise<{ took: number; count: number }> => {
      const refs = page.messages.flatMap((m) => m.blocks.flatMap((b) => [...(b.image ? [b.image] : []), ...(b.images ?? [])])).map((image) => image.ref)
      const start = performance.now()
      const answers = await Promise.all(refs.map((ref) => router.handle({ requestId: `bench_${String(++request).padStart(8, '0')}`, kind: 'agent.image', params: { agentId: 'a1', ref } }) as Promise<CommandResponse>))
      const took = performance.now() - start
      if (answers.some((answer) => !answer.ok)) throw new Error('A picture could not be read.')
      return { took, count: refs.length }
    }
    return { read, pictures }
  }
  return { makeRouter, clearTranscriptCache: clearTranscriptCache as () => void }
}

export async function benchTranscript(src: string, file: Transcript, runs: number): Promise<{ rows: Row[]; newest: Conversation; older: Conversation }> {
  const { makeRouter, clearTranscriptCache } = await load(src)
  const agent = { agent: 'claude', sessionId: 's1' }
  const samples: Record<string, number[]> = { cold: [], repeat: [], append: [], earlier: [], deep: [], lost: [], pictures: [] }
  let newest!: Conversation
  let older!: Conversation
  let deep!: Conversation
  let bytes = 0
  let count = 0
  // One uncounted round first, so every side is measured with warm code and a warm file cache.
  for (let run = -1; run < runs; run++) {
    const keep = (name: string, took: number) => void (run >= 0 && samples[name].push(took))
    clearTranscriptCache()
    const { read, pictures } = makeRouter(agent, { path: file.path })
    const cold = await read()
    keep('cold', cold.took)
    newest = cold.result
    bytes = cold.bytes
    const shown = await pictures(cold.result)
    keep('pictures', shown.took)
    count = shown.count
    keep('repeat', (await read()).took)
    await appendFile(file.path, replyLine(run + 1))
    const appended = await read()
    keep('append', appended.took)
    if (appended.result.messages.at(-1)?.id === newest.messages.at(-1)?.id) throw new Error('The appended reply is missing.')
    const first = await read({ before: newest.messages[0].id })
    keep('earlier', first.took)
    older = first.result
    deep = older
    for (let page = 0; page < 3 && deep.truncated; page++) {
      const next = await read({ before: deep.messages[0].id })
      deep = next.result
      if (page === 2 || !deep.truncated) keep('deep', next.took)
    }
    clearTranscriptCache()
    keep('lost', (await read({ before: newest.messages[0].id })).took)
  }
  const group = `Worker, Claude transcript of ${(file.bytes / 1048576).toFixed(0)} MB, ${file.messages} messages`
  return {
    newest,
    older,
    rows: [
      { group, name: 'open (nothing remembered)', samples: samples.cold, note: `${newest.messages.length} messages, ${Math.round(bytes / 1024)} KB answer` },
      { group, name: 'all pictures in view', samples: samples.pictures, note: `${count} pictures` },
      { group, name: 'open again, unchanged', samples: samples.repeat, note: '' },
      { group, name: 'refresh after one new reply', samples: samples.append, note: '' },
      { group, name: 'load earlier, 1st page', samples: samples.earlier, note: `${older.messages.length} messages` },
      ...(samples.deep.length ? [{ group, name: 'load earlier, 4th page or last', samples: samples.deep, note: `${deep.messages.length} messages` }] : []),
      { group, name: 'load earlier, nothing remembered', samples: samples.lost, note: '' }
    ]
  }
}

/** `worker-read` as Orca answers it: the newest page without a cursor, only newer messages with one, and always a cursor. */
function orcaCli(total: { messages: number }) {
  let calls = 0
  const message = (i: number) => ({ id: `w${i}`, role: i % 2 ? 'assistant' : 'user', timestamp: i, blocks: [{ type: 'text', text: `message ${i}` }] })
  return {
    calls: () => calls,
    cli: {
      path: 'orca',
      run: async (args: string[]) => {
        calls++
        await new Promise((resolve) => setTimeout(resolve, CLI_MS))
        const value = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
        const limit = Math.min(50, Number(value('--limit') ?? 40))
        const cursor = value('--cursor')
        const from = cursor === undefined ? Math.max(0, total.messages - limit) : Number(cursor)
        const to = Math.min(total.messages, from + limit)
        return { ok: true, result: { source: 'transcript', provider: 'claude', transcript: { messages: Array.from({ length: to - from }, (_, i) => message(from + i)), nextCursor: String(to), limited: cursor === undefined ? from > 0 : to < total.messages } } }
      }
    }
  }
}

export async function benchOrchestrationWorker(src: string, runs: number): Promise<Row[]> {
  const { makeRouter } = await load(src)
  const open: number[] = []
  const again: number[] = []
  let openCalls = 0
  let againCalls = 0
  for (let run = 0; run < runs; run++) {
    const total = { messages: 400 }
    const fake = orcaCli(total)
    const { read } = makeRouter({ dispatchId: `ctx_${run}` }, { cli: fake.cli })
    open.push((await read()).took)
    openCalls = fake.calls()
    total.messages++
    const next = await read()
    if (next.result.messages.at(-1)?.id !== 'w400') throw new Error('The new message is missing.')
    again.push(next.took)
    againCalls = fake.calls() - openCalls
  }
  const group = `Worker, orchestration worker through the orca CLI (stand-in, ${CLI_MS} ms a call)`
  return [
    { group, name: 'open', samples: open, note: `${openCalls} CLI call${openCalls === 1 ? '' : 's'}` },
    { group, name: 'refresh after one new message', samples: again, note: `${againCalls} CLI call${againCalls === 1 ? '' : 's'}` }
  ]
}
