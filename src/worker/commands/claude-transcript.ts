// Reads a Claude Code transcript (.jsonl) into the inspector's conversation shape. Files can be
// huge, so they are read backwards, only as far as the messages asked for; every text is redacted
// before it leaves the worker.
import { open, stat, type FileHandle } from 'node:fs/promises'
import { redactAndTruncate, redactJson, truncate } from '../../shared/redact.ts'
import { callId, type AgentOutput, type ConversationBlock, type ConversationMessage, type ImageRef } from './transcript.ts'

const READ_CHUNK = 1024 * 1024
/** How far back one call looks for messages. */
const MAX_SCAN_BYTES = 48 * 1024 * 1024
const KEEP_MESSAGES = 160
const TEXT_LIMIT = 4000
const TOOL_LIMIT = 1500

/** What was last read from a transcript's tail, so the next poll reads only what was appended. */
type Tail = { size: number; mtimeMs: number; end: number; messages: ConversationMessage[]; truncated: boolean; output: AgentOutput }
/** `starts`: where each message handed out begins in the file, so "load earlier" goes straight there. */
type FileState = { tail: Tail | null; starts: Map<string, number> }
const files = new Map<string, FileState>()
const MAX_FILES = 24
const MAX_STARTS = 2000

function stateOf(path: string): FileState {
  const state = files.get(path) ?? { tail: null, starts: new Map() }
  files.delete(path)
  files.set(path, state)
  if (files.size > MAX_FILES) files.delete(files.keys().next().value as string)
  return state
}

function rememberStarts(starts: Map<string, number>, batch: Batch): void {
  batch.messages.forEach((message, i) => {
    starts.delete(message.id)
    starts.set(message.id, batch.starts[i])
  })
  for (const id of starts.keys()) {
    if (starts.size <= MAX_STARTS) break
    starts.delete(id)
  }
}

function conversation(messages: ConversationMessage[], truncated: boolean): AgentOutput {
  return { kind: 'conversation', source: 'claude transcript', provider: 'claude', messages, truncated }
}

/** Forgets cached tails (tests). */
export function clearTranscriptCache(): void {
  files.clear()
  images.clear()
  imageBytes = 0
}

/**
 * The newest messages, or with `beforeId` the batch just before that message. Polling the newest
 * messages again reads only the bytes appended since the last call, and nothing at all (the same
 * answer object) when the file did not change.
 */
export async function readClaudeTranscript(path: string, options: { beforeId?: string } = {}): Promise<AgentOutput | null> {
  let info: { size: number; mtimeMs: number }
  try {
    info = await stat(path)
  } catch {
    files.delete(path)
    return null
  }
  const { size, mtimeMs } = info
  const state = stateOf(path)
  const { tail } = state
  if (!options.beforeId && tail && tail.size === size && tail.mtimeMs === mtimeMs) return tail.output
  // Replaced by a shorter file: what was known about it no longer holds.
  if (tail && size < tail.size) state.starts.clear()

  const handle = await open(path, 'r')
  try {
    if (options.beforeId) {
      const start = state.starts.get(options.beforeId)
      const batch = start !== undefined && start <= size && (await isLineStart(handle, start)) ? await readBack(handle, start) : await readBack(handle, size, { beforeId: options.beforeId })
      if (!batch) return null
      rememberStarts(state.starts, batch)
      return conversation(batch.messages, batch.more)
    }
    const appended = tail && size > tail.size && size - tail.end <= MAX_SCAN_BYTES ? tail : null
    const batch = await readBack(handle, size, { from: appended?.end })
    if (!batch) return null
    rememberStarts(state.starts, batch)
    if (appended && !batch.messages.length) {
      state.tail = { ...appended, size, mtimeMs, end: batch.end }
      return appended.output
    }
    const all = appended && !batch.more ? [...appended.messages, ...batch.messages] : batch.messages
    const messages = all.slice(-KEEP_MESSAGES)
    const truncated = batch.more || all.length > messages.length || Boolean(appended?.truncated)
    const output = conversation(messages, truncated)
    state.tail = { size, mtimeMs, end: batch.end, messages, truncated, output }
    return output
  } finally {
    await handle.close()
  }
}

/**
 * Messages in file order with where each starts. `more`: older ones exist (or were too far back to
 * look for). `end` is where the next incremental read must start: just after the last complete
 * line (a trailing line that is not valid JSON yet is read again next time).
 */
type Batch = { messages: ConversationMessage[]; starts: number[]; more: boolean; end: number }

/**
 * The newest messages that end before `end`: at most KEEP_MESSAGES, none that start before `from` (a
 * line start). With `beforeId`, the ones before that message; null when it was not found in reach.
 */
async function readBack(handle: FileHandle, end: number, options: { from?: number; beforeId?: string } = {}): Promise<Batch | null> {
  const floor = options.from ?? Math.max(0, end - MAX_SCAN_BYTES)
  const batch: Batch = { messages: [], starts: [], more: options.from === undefined && floor > 0, end }
  let skipTo = options.beforeId
  await eachLineBack(handle, end, floor, options.from !== undefined || floor === 0, (line, start) => {
    if (start + line.length === end) {
      // No newline after it: still being written, unless it is complete already.
      const entry = parseLine(line)
      if (!entry) {
        batch.end = start
        return false
      }
    }
    if (skipTo) {
      if (line.includes(skipTo) && parseLine(line)?.uuid === skipTo) skipTo = undefined
      return false
    }
    // Most bytes belong to entries that are not messages: rule those out without parsing them.
    if (!line.includes('"user"') && !line.includes('"assistant"')) return false
    const entry = parseLine(line)
    const message = entry ? toMessage(entry) : null
    if (!message) return false
    if (batch.messages.length === KEEP_MESSAGES) {
      batch.more = true
      return true
    }
    batch.messages.push(message)
    batch.starts.push(start)
    return false
  })
  if (skipTo) return floor === 0 ? { messages: [], starts: [], more: false, end } : null
  batch.messages.reverse()
  batch.starts.reverse()
  return batch
}

function parseLine(line: Buffer): Record<string, unknown> | null {
  try {
    return JSON.parse(line.toString('utf8')) as Record<string, unknown>
  } catch {
    return null
  }
}

/** Calls `visit` with every line in [floor, end), last one first, until it returns true. */
async function eachLineBack(handle: FileHandle, end: number, floor: number, floorIsLineStart: boolean, visit: (line: Buffer, start: number) => boolean): Promise<void> {
  /** The pieces read so far of a line whose start is further back. */
  let pieces: Buffer[] = []
  for (let at = end; at > floor; ) {
    const start = Math.max(floor, at - READ_CHUNK)
    const chunk = Buffer.alloc(at - start)
    await handle.read(chunk, 0, chunk.length, start)
    let lineEnd = chunk.length
    while (lineEnd > 0) {
      const newline = chunk.lastIndexOf(0x0a, lineEnd - 1)
      if (newline < 0) break
      const piece = chunk.subarray(newline + 1, lineEnd)
      const line = pieces.length ? Buffer.concat([piece, ...pieces]) : piece
      pieces = []
      if (line.length && visit(line, start + newline + 1)) return
      lineEnd = newline
    }
    if (lineEnd > 0) pieces.unshift(chunk.subarray(0, lineEnd))
    at = start
  }
  if (pieces.length && floorIsLineStart) visit(Buffer.concat(pieces), floor)
}

async function isLineStart(handle: FileHandle, offset: number): Promise<boolean> {
  if (offset === 0) return true
  const { buffer, bytesRead } = await handle.read(Buffer.alloc(1), 0, 1, offset - 1)
  return bytesRead === 1 && buffer[0] === 0x0a
}

export function toMessage(entry: Record<string, unknown>): ConversationMessage | null {
  if (entry.type !== 'user' && entry.type !== 'assistant') return null
  const message = entry.message as { role?: string; content?: unknown } | undefined
  if (!message) return null
  const blocks: ConversationBlock[] = []
  const content = message.content
  if (typeof content === 'string') blocks.push({ type: 'text', text: redactAndTruncate(content, TEXT_LIMIT) })
  else if (Array.isArray(content)) {
    ;(content as Record<string, unknown>[]).forEach((raw, index) => {
      switch (raw?.type) {
        case 'image': {
          const image = imageRef(raw, `${entry.uuid}|${index}`)
          if (image) blocks.push({ type: 'image', image })
          break
        }
        case 'text':
          if (typeof raw.text === 'string' && raw.text.trim()) blocks.push({ type: 'text', text: redactAndTruncate(raw.text, TEXT_LIMIT) })
          break
        case 'thinking':
          if (typeof raw.thinking === 'string' && raw.thinking.trim()) blocks.push({ type: 'thinking', text: redactAndTruncate(raw.thinking, TEXT_LIMIT) })
          break
        case 'tool_use':
          blocks.push({ type: 'tool-call', name: String(raw.name ?? 'tool'), input: truncate(redactJson(raw.input ?? {}), TOOL_LIMIT), ...callId(raw.id) })
          break
        case 'tool_result': {
          const parts = Array.isArray(raw.content) ? (raw.content as Record<string, unknown>[]) : null
          const out = typeof raw.content === 'string' ? raw.content : parts ? parts.map((c) => (typeof c?.text === 'string' ? c.text : '')).filter(Boolean).join('\n') : JSON.stringify(raw.content ?? '')
          // Screenshots and other images a tool returned.
          const images = parts ? parts.map((c, j) => (c?.type === 'image' ? imageRef(c, `${entry.uuid}|${index}|${j}`) : null)).filter((x): x is ImageRef => Boolean(x)) : []
          blocks.push({ type: 'tool-result', output: redactAndTruncate(out, TOOL_LIMIT), isError: raw.is_error === true, ...callId(raw.tool_use_id), ...(images.length ? { images } : {}) })
          break
        }
      }
    })
  }
  if (!blocks.length) return null
  const ts = typeof entry.timestamp === 'string' ? Date.parse(entry.timestamp) : NaN
  const rawModel = (message as { model?: unknown }).model
  const model = entry.type === 'assistant' && typeof rawModel === 'string' && rawModel !== '<synthetic>' ? rawModel : null
  const effort = typeof entry.perTurnEffort === 'string' ? entry.perTurnEffort : typeof entry.effort === 'string' ? entry.effort : null
  return { id: String(entry.uuid ?? Math.random()), role: message.role ?? String(entry.type), ts: Number.isFinite(ts) ? ts : null, blocks, ...(model ? { model, effort } : {}) }
}

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

function imageRef(raw: Record<string, unknown>, ref: string): ImageRef | null {
  const source = raw.source as { type?: string; media_type?: string; data?: string } | undefined
  if (source?.type !== 'base64' || typeof source.data !== 'string' || !IMAGE_TYPES.has(source.media_type ?? '')) return null
  return { ref, mediaType: source.media_type!, bytes: Math.floor((source.data.length * 3) / 4) }
}

/** Recently opened images, so the chunked transfer of one image scans the file only once. */
const images = new Map<string, { mediaType: string; data: string }>()
let imageBytes = 0
const IMAGE_CACHE_BYTES = 24 * 1024 * 1024

function cacheImage(key: string, image: { mediaType: string; data: string }): void {
  images.set(key, image)
  imageBytes += image.data.length
  while (imageBytes > IMAGE_CACHE_BYTES && images.size > 1) {
    const [oldest, value] = images.entries().next().value as [string, { data: string }]
    images.delete(oldest)
    imageBytes -= value.data.length
  }
}

/** The base64 data of one image, found by its ref (`<entry uuid>|<block>[|<tool-result part>]`). */
export async function readClaudeImage(path: string, ref: string): Promise<{ mediaType: string; data: string } | null> {
  const [uuid, blockText, partText] = ref.split('|')
  if (!uuid || blockText === undefined) return null
  const key = `${path}\0${ref}`
  const cached = images.get(key)
  if (cached) return cached
  const handle = await open(path, 'r')
  let entry: Record<string, unknown> | null = null
  try {
    // The conversation it belongs to was read before, so usually its place in the file is known.
    const start = files.get(path)?.starts.get(uuid)
    if (start !== undefined) entry = parseLine(await lineAt(handle, start))
    if (entry?.uuid !== uuid) {
      entry = null
      const { size } = await handle.stat()
      const floor = Math.max(0, size - MAX_SCAN_BYTES)
      await eachLineBack(handle, size, floor, floor === 0, (line) => {
        if (!line.includes(uuid)) return false
        const candidate = parseLine(line)
        if (candidate?.uuid !== uuid) return false
        entry = candidate
        return true
      })
    }
  } finally {
    await handle.close()
  }
  const content = (entry?.message as { content?: unknown } | undefined)?.content
  let block = Array.isArray(content) ? (content as Record<string, unknown>[])[Number(blockText)] : undefined
  if (partText !== undefined) block = Array.isArray(block?.content) ? (block.content as Record<string, unknown>[])[Number(partText)] : undefined
  const source = block?.source as { type?: string; media_type?: string; data?: string } | undefined
  if (source?.type !== 'base64' || typeof source.data !== 'string' || !IMAGE_TYPES.has(source.media_type ?? '')) return null
  const image = { mediaType: source.media_type!, data: source.data }
  cacheImage(key, image)
  return image
}

async function lineAt(handle: FileHandle, start: number): Promise<Buffer> {
  const pieces: Buffer[] = []
  for (let at = start; ; ) {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(READ_CHUNK), 0, READ_CHUNK, at)
    const newline = buffer.subarray(0, bytesRead).indexOf(0x0a)
    pieces.push(buffer.subarray(0, newline < 0 ? bytesRead : newline))
    if (newline >= 0 || bytesRead === 0) return Buffer.concat(pieces)
    at += bytesRead
  }
}
