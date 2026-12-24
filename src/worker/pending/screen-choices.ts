// Finds the numbered menu an agent CLI shows at the bottom of its terminal while it waits
// ("Do you want to proceed?  ❯ 1. Yes  2. Yes, and don't ask again  3. No").
import { stripAnsi } from '../../shared/redact.ts'

export type ScreenMenu = {
  question: string | null
  /** Everything the prompt says above its choices, one line each. */
  context: string
  /** The context without the question; empty when the question is all of it. */
  subject: string
  choices: { key: string; label: string }[]
}

const OPTION = /^(?:[❯›>▶●○◉◯]\s*)?(?:\[[ x✓]\]\s*)?([1-9])[.)]\s+(.+?)$/
/** Hints may follow the menu (e.g. "Esc to cancel"); anything longer means the menu is old output. */
const MAX_LINES_AFTER = 6
const MAX_QUESTION_LINES = 3
/** Without a border above it, a prompt is the paragraph over the choices and this many more. */
const MORE_PARAGRAPHS = 2
const BORDER = /^[╭┌├]?[─━═]{3,}/
/** "Working… (12s · esc to interrupt)" changes every second and is not part of the prompt. */
const CLOCK = /\b\d+s\b.*\binterrupt\b/i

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
  for (let i = first - 1; i >= 0 && questionLines.length < MAX_QUESTION_LINES; i--) {
    if (!lines[i]) {
      if (questionLines.length) break
      continue
    }
    questionLines.unshift(lines[i])
  }
  const question = questionLines.join(' ').trim() || null
  const choices = found.map((option) => ({ key: String(option.key), label: option.label }))
  const above = promptAbove(rawLines, lines, first)
  return { question, context: above.join('\n'), subject: above.slice(0, -questionLines.length || undefined).join('\n'), choices }
}

/** The prompt's own lines above the choices: from its top border, or the last few paragraphs when it has none. */
function promptAbove(rawLines: string[], lines: string[], first: number): string[] {
  let top = first
  while (top > 0 && !BORDER.test(stripAnsi(rawLines[top - 1]).trim())) top--
  if (top === 0) {
    top = first
    for (let paragraphs = 0; top > 0; top--) {
      if (lines[top - 1] && !lines[top] && ++paragraphs > MORE_PARAGRAPHS) break
    }
  }
  return lines.slice(top, first).filter((line) => line && !CLOCK.test(line))
}
