// What a blocked or waiting agent is asking, from its transcript (the pending tool call) and its
// terminal screen (the menu to answer). Answering presses the choice's key, after checking the same
// menu is still on screen. Orca chat sessions are read-only unless a local build supplies `chat`
// (Orca's plugin API cannot answer them; see local-chat/index.ts).
import { createHash } from 'node:crypto'
import type { AgentRecord } from '../../shared/model.ts'
import { RISKY_CHOICE, type PendingQuestion, type PendingRequest } from '../../shared/pending.ts'
import { redactAndTruncate } from '../../shared/redact.ts'
import type { WorkerContext } from '../context.ts'
import { chatSessionIdFromPaneKey, isChatOnly } from '../agents/chat-session.ts'
import { parseScreenMenu, SCREEN_LINES, type ScreenMenu } from './screen-choices.ts'
import { openToolUses, type OpenToolUse } from './transcript-pending.ts'

const VERIFY_AFTER_MS = 700

type Deps = {
  ctx: WorkerContext
  transcriptPath: (agent: AgentRecord) => Promise<string | null>
  sleep?: (ms: number) => Promise<void>
  /** Local builds only: reads and answers chat-session prompts. */
  chat?: ChatSupport | null
}

/** What a local build provides for chat sessions (never present in the published plugin). */
export type ChatSupport = {
  read: (sessionId: string) => Promise<PendingRequest | null>
  answer: (sessionId: string, itemId: string, revision: number, optionIds: string[], confirmed: boolean, log: (line: string) => void, sleep?: (ms: number) => Promise<void>) => Promise<{ ok: true; answered: boolean; message: string } | { ok: false; code: string; message: string }>
}

async function readScreen(ctx: WorkerContext, agent: AgentRecord): Promise<{ menu: ScreenMenu | null; error: string | null }> {
  if (!agent.terminalId || !ctx.orca.host.has('terminal.read')) return { menu: null, error: null }
  try {
    const result = await ctx.orca.host.call('terminal.read', { terminalId: agent.terminalId, maxLines: SCREEN_LINES })
    return { menu: parseScreenMenu(result.lines), error: null }
  } catch (error) {
    return { menu: null, error: (error as Error).message }
  }
}

/** What the tool would act on: the command, the file, the address… */
function subjectOf(tool: OpenToolUse): string | null {
  const pick = ['command', 'file_path', 'path', 'url', 'pattern', 'query', 'description', 'prompt'].map((key) => tool.input[key]).find((v) => typeof v === 'string' && v.trim())
  return typeof pick === 'string' ? pick : null
}

/** A terminal wraps long text wherever its window ends. */
const squeeze = (text: string) => text.replace(/\s+/g, '')

/**
 * How much of the prompt on screen is about this call: 0 when it does not show all of it, since calls often start or
 * end alike. A subagent's prompt can contain its parent's Agent call, which never asks by itself.
 */
function mentioned(tool: OpenToolUse, prompt: string): number {
  if (tool.name === 'Agent' || tool.name === 'Task') return 0
  const asked = tool.name === 'AskUserQuestion' && Array.isArray(tool.input.questions) ? (tool.input.questions as Record<string, unknown>[]).map((q) => String(q?.question ?? '')) : []
  const path = tool.input.file_path ?? tool.input.path
  const names = [...asked, subjectOf(tool) ?? tool.name.split('__').pop()!, ...(typeof path === 'string' ? [path.split(/[\\/]/).pop()!] : [])].map(squeeze)
  return Math.max(0, ...names.map((name) => (prompt.includes(name) ? name.length : 0)))
}

/** `text` with the terminal's line breaks inside `part` undone, so that a secret cut in two is still seen as one. */
function unwrap(text: string, part: string): string {
  const wanted = squeeze(part)
  const start = wanted ? squeeze(text).indexOf(wanted) : -1
  if (start < 0) return text
  const at = [...text.matchAll(/\S/g)].map((match) => match.index)
  return text.slice(0, at[start]) + part.trim() + text.slice(at[start + wanted.length - 1] + 1)
}

const MAX_TITLE = 200
const MAX_DETAIL = 4000

/**
 * What the choices are about, in the terminal's words: they are what gets allowed. The transcript can only name the
 * tool, because another agent in the same terminal may ask for something that looks like one of its calls.
 */
function detailOf(menu: ScreenMenu, tool: OpenToolUse | null): string | null {
  const inTitle = !tool && (menu.question?.length ?? 0) <= MAX_TITLE
  const text = inTitle ? menu.subject : tool ? menu.context.replace(/(?:^|\n)[^\n]*\?$/, '') : menu.context
  const said = redactAndTruncate(unwrap(text, (tool && subjectOf(tool)) ?? ''), MAX_DETAIL)
  return [said, menu.cut ? 'This may not be the whole question. Check the agent’s terminal.' : ''].filter(Boolean).join('\n\n') || null
}

type Asked = { tool: OpenToolUse | null; menu: ScreenMenu | null; error: string | null; fingerprint: string | null }

/**
 * What the agent asks right now. Of several open calls it is the one the terminal shows; a prompt that shows none of
 * them (a subagent's, say) speaks for itself. The fingerprint tells prompts apart that use the same words.
 */
async function readAsked(deps: Deps, agent: AgentRecord): Promise<Asked> {
  const path = await deps.transcriptPath(agent)
  const tools = path ? await openToolUses(path) : []
  const { menu, error } = await readScreen(deps.ctx, agent)
  if (!menu) return { tool: tools.at(-1) ?? null, menu, error, fingerprint: null }
  const prompt = squeeze(menu.context)
  const [best] = tools.map((tool) => ({ tool, score: mentioned(tool, prompt) })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score)
  const tool = best?.tool ?? null
  const fingerprint = createHash('sha1').update(JSON.stringify([menu.question, menu.choices, tool?.id ?? null, menu.identity])).digest('hex').slice(0, 16)
  return { tool, menu, error, fingerprint }
}

function questionsOf(tool: OpenToolUse): PendingQuestion[] {
  const list = Array.isArray(tool.input.questions) ? (tool.input.questions as Record<string, unknown>[]) : []
  return list.slice(0, 4).map((q) => ({
    id: null,
    question: redactAndTruncate(String(q.question ?? ''), 600),
    header: typeof q.header === 'string' ? redactAndTruncate(q.header, 40) : null,
    multiSelect: q.multiSelect === true,
    options: (Array.isArray(q.options) ? (q.options as Record<string, unknown>[]) : []).slice(0, 6).map((o) => ({ id: null, label: redactAndTruncate(String(o.label ?? ''), 120), description: typeof o.description === 'string' ? redactAndTruncate(o.description, 300) : null }))
  }))
}

const redacted = (text: string | null) => (text ? redactAndTruncate(text, 600) : null)

export async function readPending(deps: Deps, agent: AgentRecord): Promise<PendingRequest | null> {
  const { ctx } = deps
  if (!agent.live || (agent.state !== 'blocked' && agent.state !== 'waiting')) return null
  const chatSession = isChatOnly(agent) ? chatSessionIdFromPaneKey(agent.paneKey) : null
  if (chatSession && deps.chat) {
    try {
      const fromChat = await deps.chat.read(chatSession)
      if (fromChat) return fromChat
    } catch (error) {
      ctx.log(`agent.pending: chat session not readable: ${(error as Error).message}`)
    }
  }
  const { tool, menu, error, fingerprint } = await readAsked(deps, agent)
  // Waiting with no open tool call and no menu: the agent simply waits for the next message.
  if (!tool && !menu) return null
  const kind = tool?.name === 'AskUserQuestion' ? 'question' : tool ? 'permission' : 'menu'
  const choices = (menu?.choices ?? []).map((choice) => ({ ...choice, label: redactAndTruncate(choice.label, 160), risky: RISKY_CHOICE.test(choice.label) }))
  const title = kind === 'question' ? 'Asks you a question' : kind === 'permission' ? `Wants to use ${tool!.name}` : redactAndTruncate(menu?.question ?? 'Waiting for your choice', MAX_TITLE)
  let answer: PendingRequest['answer'] = { can: true }
  if (!choices.length) {
    answer = isChatOnly(agent)
      ? { can: false, why: deps.chat ? 'Orca did not report this question as waiting in the chat yet. Answer it in Orca if it stays.' : 'Orca does not let plugins answer chat sessions. Answer it in the chat in Orca.' }
      : !agent.terminalId
        ? { can: false, why: 'Orca reports no terminal for this agent, so the choices cannot be read here.' }
        : { can: false, why: error ? `Orca did not let Agent Flow read the terminal: ${redactAndTruncate(error, 160)}` : 'The choices are not on the agent’s screen. Answer it in its terminal.' }
  } else if (!ctx.orca.host.has('terminal.sendText')) answer = { can: false, why: 'This Orca does not let plugins type into terminals.' }
  return {
    kind,
    title,
    detail: kind === 'question' ? null : menu ? detailOf(menu, tool) : redacted(subjectOf(tool!)),
    questions: tool && kind === 'question' ? questionsOf(tool) : [],
    choices,
    target: fingerprint ? { kind: 'terminal', fingerprint } : null,
    answer
  }
}

export type AnswerResult = { answered: boolean; message: string }

/** Presses `key` if the menu with `fingerprint` is still on screen, then checks it went away. */
type Answered = { ok: true; result: AnswerResult } | { ok: false; code: string; message: string }

/** Local builds: answers a chat session's waiting question or approval with option ids. */
export async function answerChat(deps: Deps, agent: AgentRecord, itemId: string, revision: number, optionIds: string[], confirmed: boolean): Promise<Answered> {
  const sessionId = chatSessionIdFromPaneKey(agent.paneKey)
  if (!sessionId) return { ok: false, code: 'unsupported', message: 'This agent is not an Orca chat session.' }
  if (!deps.chat) return { ok: false, code: 'unsupported', message: 'Orca does not let plugins answer chat sessions. Answer it in the chat in Orca.' }
  try {
    const result = await deps.chat.answer(sessionId, itemId, revision, optionIds, confirmed, (line) => deps.ctx.log(line), deps.sleep)
    return result.ok ? { ok: true, result: { answered: result.answered, message: result.message } } : result
  } catch (error) {
    return { ok: false, code: (error as { code?: string }).code ?? 'action_failed', message: `Orca did not take the answer: ${redactAndTruncate((error as Error).message, 200)}` }
  }
}

export async function answerPending(deps: Deps, agent: AgentRecord, key: string, fingerprint: string, confirmed: boolean): Promise<Answered> {
  const { ctx } = deps
  if (!agent.terminalId || !ctx.orca.host.has('terminal.sendText')) return { ok: false, code: 'unsupported', message: 'Agent Flow can answer only agents running in a terminal.' }
  const before = await readAsked(deps, agent)
  if (!before.menu || before.fingerprint !== fingerprint) return { ok: false, code: 'stale', message: 'The agent’s question changed or was already answered. Look again before choosing.' }
  const choice = before.menu.choices.find((c) => c.key === key)
  if (!choice) return { ok: false, code: 'invalid_params', message: 'That choice is not on the agent’s screen.' }
  if (RISKY_CHOICE.test(choice.label) && !confirmed) return { ok: false, code: 'confirmation_required', message: 'Confirm this choice first: it keeps allowing similar actions.' }
  const sent = await ctx.orca.host.call('terminal.sendText', { terminalId: agent.terminalId, text: key, enter: false })
  if (!sent.accepted) return { ok: false, code: 'action_failed', message: 'Orca did not accept the key for that terminal.' }
  await (deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))))(VERIFY_AFTER_MS)
  const after = await readAsked(deps, agent)
  const gone = after.fingerprint !== fingerprint
  return { ok: true, result: { answered: gone, message: gone ? `Answered: ${redactAndTruncate(choice.label, 80)}` : 'Key sent, but the question is still on screen. Check the agent’s terminal.' } }
}
