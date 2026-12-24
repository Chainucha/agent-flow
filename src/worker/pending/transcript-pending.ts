// The tool calls a Claude transcript ends with whose results are not written yet: the agent is
// running them, or waiting for the person to allow or answer one of them.
import { open } from 'node:fs/promises'

const TAIL_BYTES = 256 * 1024

export type OpenToolUse = { id: string; name: string; input: Record<string, unknown> }

type Block = { type?: string; id?: unknown; name?: unknown; input?: unknown; tool_use_id?: unknown }

/** In the order they were made. One message can make several calls, and each result is written when it is there. */
export async function openToolUses(path: string): Promise<OpenToolUse[]> {
  const uses: OpenToolUse[] = []
  const answered = new Set<unknown>()
  let message: unknown
  for (const line of (await readTail(path)).reverse()) {
    let entry: { type?: string; message?: { id?: unknown; content?: unknown } }
    try {
      entry = JSON.parse(line)
    } catch {
      continue // a partial first line of the tail
    }
    if (entry.type !== 'assistant' && entry.type !== 'user') continue
    const blocks: Block[] = Array.isArray(entry.message?.content) ? entry.message.content : []
    if (entry.type === 'user') {
      const results = blocks.filter((block) => block?.type === 'tool_result')
      // The person wrote something: calls before that are over.
      if (!results.length) break
      for (const result of results) answered.add(result.tool_use_id)
      continue
    }
    // The agent writes its next message only when it has every result of the one before.
    message ??= entry.message?.id
    if (entry.message?.id !== message) break
    const open = blocks.filter((block) => block?.type === 'tool_use' && !answered.has(block.id))
    uses.unshift(...open.map(({ id, name, input }) => ({ id: String(id), name: typeof name === 'string' ? name : 'tool', input: input && typeof input === 'object' ? (input as Record<string, unknown>) : {} })))
  }
  return uses
}

async function readTail(path: string): Promise<string[]> {
  let handle
  try {
    handle = await open(path, 'r')
    const { size } = await handle.stat()
    const start = Math.max(0, size - TAIL_BYTES)
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(size - start), 0, size - start, start)
    return buffer.subarray(0, bytesRead).toString('utf8').trimEnd().split('\n')
  } catch {
    return []
  } finally {
    await handle?.close()
  }
}
