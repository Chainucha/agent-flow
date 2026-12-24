// Finds the numbered menu an agent CLI shows at the bottom of its terminal while it waits
// ("Do you want to proceed?  ❯ 1. Yes  2. Yes, and don't ask again  3. No").
import { stripAnsi } from '../../shared/redact.ts'

export type ScreenMenu = {
  /** Every line of the prompt above its choices, without empty ones. */
  lines: PromptLine[]
  /** How many of `lines`, from the first or the last on, are the question itself: "Do you want to proceed?" */
  question: { from: 'first' | 'last'; count: number } | null
  /** The prompt's first line was not found: it may say more than `lines`. */
  cut: boolean
  /** What makes this prompt another one: its words, or everything read above the choices when it is cut. */
  identity: string
  /** `said`: all that stands with the choice, also what may only describe it. */
  choices: { key: string; label: string; said: string }[]
}

/** `full`: the text reaches the right edge, where a terminal breaks a long word in two. */
export type PromptLine = { text: string; full: boolean }

/** How much of the terminal is read: prompts show long commands whole. */
export const SCREEN_LINES = 400

const OPTION = /^(?:[❯›>▶●○◉◯]\s*)?(?:\[[ x✓]\]\s*)?([1-9])[.)]\s+(.+?)$/
/** Hints may follow the menu (e.g. "Esc to cancel"); anything longer means the menu is old output. */
const MAX_LINES_AFTER = 6
/** Without a known start, a prompt is the paragraph over the choices and this many more. */
const MORE_PARAGRAPHS = 2
/** Prompts keep a margin on the right. */
const MARGIN = 6
// These three are looked for at the edge of the window: prompts indent the commands they show.
const BORDER = /^(?:[╭┌][─━═]|[─━═]{3})/
const BOX_END = /^[╰└]/
/** What an agent is doing: it blinks, and "(12s · esc to interrupt)" counts on. */
const BULLET = /^[•◦●○◉∙·✢✳✶✻✽⏺\u2800-\u28ff]\s*/
const CLOCK = /\b\d+s\b.*\binterrupt\b/i
/** How Codex starts a prompt; it draws no border. */
const OPENER = /^would you like to (?:run the following command|make the following edits|grant these permissions)\?$/i

/** A line as text: without the sides of a box around it, and empty where it only draws one. */
function clean(line: string): string {
  return /^[\s│┃║╭╮╰╯─━═┌┐└┘├┤]*$/.test(line) ? '' : line.replace(/^\s*[│┃║]|[│┃║]$/g, '').trim()
}

export function parseScreenMenu(rawLines: string[]): ScreenMenu | null {
  const raw = rawLines.map((line) => stripAnsi(line).trimEnd())
  const lines = raw.map(clean)
  // The last option line must be close to the bottom of the screen.
  let last = lines.length - 1
  for (let seen = 0; last >= 0 && !OPTION.test(lines[last]); last--) if (lines[last] && ++seen > MAX_LINES_AFTER) return null
  if (last < 0) return null
  // Walk up through the options; lines that are not options (wrapped text, descriptions) are skipped.
  const found: { key: number; at: number }[] = []
  for (let i = last; i >= 0 && i >= last - 40; i--) {
    const key = Number(OPTION.exec(lines[i])?.[1])
    if (!key) continue
    if (found.length && key !== found[0].key - 1) break
    found.unshift({ key, at: i })
    if (key === 1) break
  }
  if (found.length < 2 || found[0].key !== 1) return null

  const width = Math.max(...raw.map((line) => line.length))
  const ends = raw.map((line) => line.replace(/\s*[│┃║]$/, '').length)
  /** The terminal broke line `i` because the next word did not fit. */
  const wraps = (i: number) => Boolean(lines[i] && lines[i + 1]) && ends[i] + 1 + lines[i + 1].split(/\s/, 1)[0].length > width - MARGIN
  const choices = found.map(({ key, at }) => {
    let label = OPTION.exec(lines[at])![2].trim()
    let said = label
    for (let i = at, same = true; lines[i + 1] && !OPTION.test(lines[i + 1]); i++) {
      said += ` ${lines[i + 1]}`
      if ((same &&= wraps(i))) label = said
    }
    return { key: String(key), label, said }
  })

  const first = found[0].at
  const border = borderAbove(raw, first)
  const opener = border === null ? openerAbove(lines, first) : null
  const start = border ?? opener?.at ?? null
  const shown = indexes(start ?? lastParagraphs(lines, first), first).filter((i) => lines[i])
  let question: ScreenMenu['question'] = null
  if (opener) question = { from: 'first', count: opener.count }
  else if (lines[shown.at(-1)!]?.endsWith('?')) {
    // A paragraph of its own may be a long question. In the prompt's only paragraph, the other lines are the command.
    let top = shown.at(-1)!
    while (wraps(top - 1)) top--
    question = { from: 'last', count: lines[top - 1] || top === start ? 1 : shown.at(-1)! - top + 1 }
  }
  return {
    lines: shown.map((i) => ({ text: lines[i], full: ends[i] >= width - MARGIN })),
    question,
    cut: start === null,
    identity: indexes(start ?? 0, first).filter((i) => lines[i] && !(BULLET.test(raw[i]) && CLOCK.test(raw[i]))).map((i) => (BULLET.test(raw[i]) ? raw[i].replace(BULLET, '') : lines[i])).join('\n'),
    choices
  }
}

const indexes = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)

/** The line under the prompt's top border. */
function borderAbove(raw: string[], first: number): number | null {
  for (let i = first - 1; i >= 0; i--) {
    // A box that ends above the choices holds something else, like the agent's start-up banner.
    if (BOX_END.test(raw[i])) return null
    if (BORDER.test(raw[i])) return i + 1
  }
  return null
}

/** The highest one: showing an older prompt too is better than hiding a part of this one. */
function openerAbove(lines: string[], first: number): { at: number; count: number } | null {
  for (let at = 0; at < first; at++)
    for (let count = 1; count <= 4 && at + count < first && lines[at + count - 1]; count++)
      if (!lines[at + count] && OPENER.test(lines.slice(at, at + count).join(' '))) return { at, count }
  return null
}

function lastParagraphs(lines: string[], first: number): number {
  let top = first
  for (let paragraphs = 0; top > 0; top--) if (lines[top - 1] && !lines[top] && ++paragraphs > MORE_PARAGRAPHS) break
  return top
}
