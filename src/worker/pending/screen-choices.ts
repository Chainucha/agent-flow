// Finds the numbered menu an agent CLI shows at the bottom of its terminal while it waits
// ("Do you want to proceed?  ❯ 1. Yes  2. Yes, and don't ask again  3. No").
import { stripAnsi } from '../../shared/redact.ts'

export type ScreenMenu = {
  question: string | null
  /** Everything the prompt says above its choices, one line each. */
  context: string
  /** The context without the question; empty when the question is all of it. */
  subject: string
  /** The prompt's first line was not found: it may say more than `context`. */
  cut: boolean
  /** What makes this prompt another one: its words, or everything read above the choices when they may be cut. */
  identity: string
  choices: { key: string; label: string }[]
}

const OPTION = /^(?:[❯›>▶●○◉◯]\s*)?(?:\[[ x✓]\]\s*)?([1-9])[.)]\s+(.+?)$/
/** Hints may follow the menu (e.g. "Esc to cancel"); anything longer means the menu is old output. */
const MAX_LINES_AFTER = 6
const MAX_QUESTION_LINES = 3
/** Without a border above it, a prompt is the paragraph over the choices and this many more. */
const MORE_PARAGRAPHS = 2
/** At the edge of the window only: a command may contain lines like these, and prompts indent it. */
const BORDER = /^[╭┌]?[─━═]{3,}/
const BOX_END = /^[╰└]/
/** How a prompt without a border starts (Codex: "Would you like to run the following command?"). */
const OPENER = /^(?:would you like to|do you want to|allow)\b.*\?$/i
/** Agents blink these in front of what they are doing. */
const BULLET = /^[•◦●○◉∙·✢✳✶✻✽⏺\u2800-\u28ff]\s*/
/** "Working… (12s · esc to interrupt)" changes every second and is not part of the prompt. */
const CLOCK = /\b\d+s\b.*\binterrupt\b/i

/** How much of the terminal is read. */
export const SCREEN_LINES = 60

/** Box-drawing borders and padding removed, so a line can be read as text. */
function clean(line: string): string {
  return stripAnsi(line).replace(/[│┃║╭╮╰╯─━═┌┐└┘├┤]/g, ' ').trim()
}

export function parseScreenMenu(rawLines: string[]): ScreenMenu | null {
  const lines = rawLines.map(clean)
  let end = lines.length - 1
  while (end >= 0 && !lines[end]) end--
  // The last option line must be close to the bottom of the screen.
  let last = -1
  for (let i = end, seen = 0; i >= 0 && seen <= MAX_LINES_AFTER; i--) {
    if (!lines[i]) continue
    if (OPTION.test(lines[i])) {
      last = i
      break
    }
    seen++
  }
  if (last < 0) return null
  // Walk up through the options; lines that are not options (wrapped text, descriptions) are skipped.
  const found: { key: number; label: string }[] = []
  let first = last
  for (let i = last; i >= 0 && i >= last - 40; i--) {
    const match = OPTION.exec(lines[i])
    if (!match) continue
    const key = Number(match[1])
    if (found.length && key !== found[0].key - 1) break
    found.unshift({ key, label: match[2].trim() })
    first = i
    if (key === 1) break
  }
  if (found.length < 2 || found[0].key !== 1) return null
  const questionLines: string[] = []
  let questionTop = first
  for (let i = first - 1; i >= 0 && questionLines.length < MAX_QUESTION_LINES; i--) {
    if (!lines[i]) {
      if (questionLines.length) break
      continue
    }
    questionLines.unshift(lines[i])
    questionTop = i
  }
  const question = questionLines.join(' ').trim() || null
  const choices = found.map((option) => ({ key: String(option.key), label: option.label }))
  const start = promptStart(rawLines, lines, first, questionTop)
  const top = start ?? lastParagraphs(lines, first)
  const said = (from: number) => lines.slice(from, first).filter((line) => line && !CLOCK.test(line))
  const above = said(top)
  // Shorter than what was asked for: the terminal has nothing above it.
  const cut = start === null && (top > 0 || rawLines.length >= SCREEN_LINES)
  return {
    question,
    context: above.join('\n'),
    subject: above.slice(0, -questionLines.length || undefined).join('\n'),
    cut,
    identity: (cut ? said(0).map((line) => line.replace(BULLET, '')) : above).join('\n'),
    choices
  }
}

/** The first line of the prompt above the choices, or null when nothing on the screen marks it. */
function promptStart(rawLines: string[], lines: string[], first: number, questionTop: number): number | null {
  for (let i = first - 1; i >= 0; i--) {
    const raw = stripAnsi(rawLines[i])
    // A box that ends above the choices holds something else, like the agent's start-up banner.
    if (BOX_END.test(raw)) break
    if (BORDER.test(raw)) return i + 1
  }
  // The highest one: showing an older line too is better than hiding a part of the command.
  const opener = lines.findIndex((line, i) => i < questionTop && OPENER.test(line))
  return opener < 0 ? null : opener
}

function lastParagraphs(lines: string[], first: number): number {
  let top = first
  for (let paragraphs = 0; top > 0; top--) {
    if (lines[top - 1] && !lines[top] && ++paragraphs > MORE_PARAGRAPHS) break
  }
  return top
}
