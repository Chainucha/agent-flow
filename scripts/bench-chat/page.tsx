// Runs inside the headless browser: two agents with a conversation each, the real output panel, and
// a stand-in for the worker that answers after a fixed delay.
import 'bench-src/ui/styles/app.css'
import 'bench-src/ui/styles/chat.css'
import 'bench-src/ui/styles/ui.css'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { emptyState, type AgentRecord } from 'bench-src/shared/model.ts'
import { newAgent } from 'bench-src/worker/context.ts'
import { OutputPanel } from 'bench-src/ui/panels/inspector/OutputPanel.tsx'
import { preloadChat } from 'bench-src/ui/chat/LazyAgentChat.tsx'
import { toThread } from 'bench-src/ui/chat/conversation-to-thread.ts'
import { AppProvider } from 'bench-src/ui/state/app-context.tsx'
import { FlowClient } from 'bench-src/ui/state/flow-client.ts'
import { localStoragePersistence, ViewStore } from 'bench-src/ui/state/view-store.ts'

type Message = { id: string; role: string; ts: number | null; blocks: { type: string; text?: string }[] }
type Page = { kind: string; messages: Message[]; truncated: boolean }

const ANSWER_MS = 100
const data = (window as unknown as { benchData: { newest: Page; older: Page; runs: number } }).benchData
/** Fresh objects each time, as from a real answer. */
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

const extra: Record<string, Message[]> = { a: [], b: [] }
const agents: Record<string, AgentRecord> = {}
for (const id of ['a', 'b']) agents[id] = { ...newAgent(id, 'agent', Date.now()), agent: 'claude', title: `Agent ${id}`, sessionId: id, live: true, state: 'idle' }
const own = (id: string, page: Page): Page => ({ ...copy(page), messages: copy(page.messages).map((m) => ({ ...m, id: `${id}-${m.id}`, blocks: m.blocks.map((b, i) => (i === 0 && b.type === 'text' ? { ...b, text: `**${id}** ${b.text}` } : b)) })) })

let handlers!: { output?: (id: string) => void; delta: (delta: unknown) => void }
let seq = 0
const transport = {
  kind: 'http' as const,
  snapshot: async () => ({ state: { ...emptyState(), agents }, events: [] }),
  subscribe: (h: typeof handlers) => ((handlers = h), () => undefined),
  command: async ({ kind, params }: { kind: string; params: { agentId: string; before?: string; since?: string } }) => {
    if (kind !== 'agent.readOutput') return { ok: true, result: {} }
    await sleep(ANSWER_MS)
    if (params.before) return { ok: true, result: { ...own(params.agentId, data.older), source: 'claude transcript' } }
    const version = `v${extra[params.agentId].length}`
    if (params.since === version) return { ok: true, result: { unchanged: true, version } }
    const page = own(params.agentId, data.newest)
    return { ok: true, result: { ...page, source: 'claude transcript', messages: [...page.messages, ...copy(extra[params.agentId])].slice(-160), push: true, version } }
  }
}

let show!: (id: string | null) => void
function Stage() {
  const [id, setId] = useState<string | null>(null)
  show = (next) => flushSync(() => setId(next))
  return id ? <OutputPanel agent={agents[id]} /> : null
}

const rows = () => document.querySelectorAll('.af-chat-row').length
const elements = () => document.querySelectorAll('.af-chat *').length
const shown = (id: string) => [...document.querySelectorAll('.af-md strong')].some((el) => el.textContent === id)
const earlierButton = () => document.querySelector<HTMLButtonElement>('.af-chat-earlier')

/** From `act` until `done` holds and that frame is painted. */
async function timed(act: () => void, done: () => boolean): Promise<number> {
  const start = performance.now()
  act()
  while (!done()) {
    if (performance.now() - start > 20_000) throw new Error('Nothing changed on screen for 20 s.')
    await new Promise((next) => requestAnimationFrame(next))
  }
  return painted(start)
}

function painted(start: number): Promise<number> {
  return new Promise((next) =>
    requestAnimationFrame(() => {
      const channel = new MessageChannel()
      channel.port1.onmessage = () => next(performance.now() - start)
      channel.port2.postMessage(null)
    })
  )
}

function type(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

async function runBench() {
  const client = new FlowClient(transport as never)
  client.start()
  const viewStore = new ViewStore(false, localStoragePersistence('bench'))
  preloadChat()
  await sleep(500)
  createRoot(document.getElementById('root')!).render(
    <AppProvider client={client} viewStore={viewStore} surface="dashboard">
      <Stage />
    </AppProvider>
  )
  await sleep(100)
  const samples: Record<string, number[]> = { open: [], back: [], append: [], earlier: [], tick: [], find: [], convert: [] }
  const notes: Record<string, string> = {}
  let replies = 0
  for (let run = -1; run < data.runs; run++) {
    const keep = (name: string, took: number) => void (run >= 0 && samples[name].push(took))
    // A first open of an agent this page has not shown yet.
    const fresh = `f${run + 1}`
    agents[fresh] = { ...agents.a, id: fresh, sessionId: fresh }
    extra[fresh] = []
    show(null)
    await sleep(50)
    keep('open', await timed(() => show(fresh), () => shown(fresh)))
    notes.open = `${data.newest.messages.length} messages, ${rows()} turns, ${elements()} elements`
    await timed(() => show('a'), () => shown('a'))
    await sleep(ANSWER_MS + 100)
    await timed(() => show('b'), () => shown('b'))
    await sleep(ANSWER_MS + 100)
    let mixed = 0
    keep('back', await timed(() => show('a'), () => {
      if (shown('b')) mixed++
      return shown('a') && !shown('b')
    }))
    if (mixed) notes.back = `the other agent's messages were still shown ${mixed} time(s)`
    await sleep(ANSWER_MS + 100)

    const text = `Fresh reply ${++replies}.`
    extra.a.push({ id: `extra-${replies}`, role: 'assistant', ts: Date.now(), blocks: [{ type: 'text', text }] })
    keep('append', await timed(() => handlers.output?.('a'), () => document.querySelector('.af-chat')!.textContent!.includes(text)))
    await sleep(100)

    const input = await openFind()
    let value = ''
    for (const letter of 'con') {
      const start = performance.now()
      type(input, (value += letter))
      keep('find', await painted(start))
      await sleep(250)
    }
    notes.find = `"c", "co", "con"; ${rows()} turns match "con"`
    document.querySelector<HTMLButtonElement>('.af-find button')!.click()
    await sleep(300)

    const before = elements()
    keep('earlier', await timed(() => earlierButton()!.click(), () => elements() > before * 1.3))
    notes.earlier = `${before} elements, then ${elements()}`
    await sleep(100)
    // Another agent's state changes, which happens every few seconds while agents work.
    const other = { ...agents.b, version: ++seq + 1, messageCount: seq }
    const start = performance.now()
    flushSync(() => handlers.delta({ fromSeq: seq - 1, toSeq: seq, patches: [{ entity: 'agent', id: 'b', value: other }], events: [] }))
    keep('tick', await painted(start))

    const page = copy(data.newest.messages)
    const convert = performance.now()
    toThread(page as never, 'working')
    keep('convert', performance.now() - convert)
  }
  return { samples, notes, answerMs: ANSWER_MS }
}

async function openFind(): Promise<HTMLInputElement> {
  document.querySelector<HTMLButtonElement>('button[aria-label="Find in output"], button[title="Find in output"]')!.click()
  await sleep(50)
  return document.querySelector<HTMLInputElement>('.af-find input')!
}

;(window as unknown as { runBench: typeof runBench }).runBench = runBench
