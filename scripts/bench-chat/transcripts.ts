// Made-up Claude Code transcripts for the chat benchmark, shaped like real ones: short agent steps,
// tool results from a few bytes to tens of kilobytes, screenshots, and the bookkeeping lines
// (attachments, request copies) that make up much of a real file. Same bytes on every run.
import { createWriteStream } from 'node:fs'
import { once } from 'node:events'

const WORDS = 'the build reads config from src and writes output to dist then runs tests for every module with cache enabled while worker waits on queue until next poll returns results for agent session file path error value index table user request response'.split(' ')
/** A secret in every tenth tool result: the benchmark fails if one ever shows up in an answer. */
export const FAKE_SECRET = 'benchsecretvalue0123456789'

function random(seed: number): () => number {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Transcript = { path: string; bytes: number; messages: number }

export async function writeTranscript(path: string, targetBytes: number, seed = 1): Promise<Transcript> {
  const next = random(seed)
  const words = (n: number) => Array.from({ length: n }, () => WORDS[Math.floor(next() * WORDS.length)]).join(' ')
  const code = (chars: number) => {
    let out = ''
    for (let i = 1; out.length < chars; i++) out += `${i}\t  const ${WORDS[i % WORDS.length]} = await load("${words(2)}", { retries: ${i % 5} }) // ${words(4)}\n`
    return out.slice(0, chars)
  }
  const base64 = (chars: number) => {
    const block = Array.from({ length: 1024 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[Math.floor(next() * 64)]).join('')
    return block.repeat(Math.ceil(chars / 1024)).slice(0, chars)
  }
  const file = createWriteStream(path)
  let bytes = 0
  let messages = 0
  let at = Date.UTC(2026, 0, 1)
  let previous: string | null = null
  const write = async (entry: Record<string, unknown>) => {
    const line = JSON.stringify(entry) + '\n'
    bytes += Buffer.byteLength(line)
    if (!file.write(line)) await once(file, 'drain')
  }
  const say = async (type: 'user' | 'assistant', content: unknown) => {
    const uuid = `00000000-0000-4000-8000-${String(messages++).padStart(12, '0')}`
    await write({ parentUuid: previous, isSidechain: false, type, message: type === 'assistant' ? { model: 'claude-opus-5-6', role: type, content } : { role: type, content }, uuid, timestamp: new Date((at += 4000)).toISOString() })
    previous = uuid
  }
  // Bigger files have more pictures in them, not just more messages (as on the machine this was modelled on).
  const imageEvery = targetBytes > 10e6 ? 14 : 30
  for (let step = 0; bytes < targetBytes; step++) {
    if (step % 25 === 0) await say('user', `Please ${words(30)}`)
    if (step % 3 === 0) await say('assistant', [{ type: 'thinking', thinking: words(60) }])
    if (step % 4 === 0) await say('assistant', [{ type: 'text', text: `### Step ${step}\n\n${words(50)}\n\n- **${words(3)}**: ${words(12)}\n- \`${words(1)}\` ${words(10)}\n\n\`\`\`ts\n${code(400)}\n\`\`\`\n\n| a | b |\n| - | - |\n| ${words(2)} | ${words(2)} |` }])
    const id = `toolu_${step}`
    await say('assistant', [{ type: 'tool_use', id, name: step % 2 ? 'Bash' : 'Read', input: { command: `npm run ${words(3)}`, description: words(6) } }])
    const roll = next()
    const size = roll < 0.6 ? 300 : roll < 0.93 ? 4000 : 45_000
    const output = (step % 10 === 0 ? `API_TOKEN=${FAKE_SECRET}\n` : '') + code(size)
    if (step % imageEvery === 5) await say('user', [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text: 'screenshot' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: base64(120_000 + Math.floor(next() * 900_000)) } }] }])
    else await say('user', [{ type: 'tool_result', tool_use_id: id, content: output }])
    if (step % 2 === 0) await write({ type: 'attachment', attachment: { type: 'hook', text: words(120) }, uuid: `a${step}`, timestamp: new Date(at).toISOString() })
    if (step % 6 === 0) await write({ type: 'api-request-blob', data: base64(18_000), requestId: `r${step}` })
  }
  file.end()
  await once(file, 'finish')
  return { path, bytes, messages }
}

/** One more agent reply, as Claude Code would append it. */
export function replyLine(n: number): string {
  return JSON.stringify({ parentUuid: null, type: 'assistant', message: { role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'text', text: `Appended reply ${n}` }] }, uuid: `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`, timestamp: new Date(Date.UTC(2026, 5, 1) + n * 1000).toISOString() }) + '\n'
}
