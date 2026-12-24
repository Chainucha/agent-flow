// WCAG contrast of the theme's own fallback colors (the browser dashboard; inside Orca, Orca's
// theme supplies the neutrals). Text needs 4.5:1, status dots, borders and edges 3:1.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AgentLogo } from '../src/ui/components/AgentLogo.tsx'

const css = readFileSync(new URL('../src/ui/styles/app.css', import.meta.url), 'utf8')
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of block.matchAll(/--(af-[a-z-]+):\s*(?:var\(--orca-[a-z-]+,\s*)?(#[0-9a-f]{6})/gi)) out[m[1]] = m[2].toLowerCase()
  return out
}
const light = tokens(css.slice(0, darkStart))
const dark = { ...light, ...tokens(css.slice(darkStart, css.indexOf('}\n}', darkStart))) }

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Same as CSS color-mix(in srgb, a <share>, b). */
function mix(a: string, b: string, share: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return '#' + [1, 3, 5].map((i) => Math.round(channel(a, i) * share + channel(b, i) * (1 - share)).toString(16).padStart(2, '0')).join('')
}

const tailwind = readFileSync(new URL('../src/ui/styles/tailwind.css', import.meta.url), 'utf8')
const ringMix = css.match(/--af-focus: color-mix\(in srgb, var\(--(af-[a-z-]+)\) (\d+)%, var\(--(af-[a-z-]+)\)\);/)
const ui = readFileSync(new URL('../src/ui/styles/ui.css', import.meta.url), 'utf8')
const chat = readFileSync(new URL('../src/ui/styles/chat.css', import.meta.url), 'utf8')

const STATUSES = ['running', 'review', 'blocked', 'failed', 'done', 'ready', 'cancelled', 'waiting']

for (const [name, theme] of [['light', light], ['dark', dark]] as const) {
  test(`${name}: status text colors are readable on cards (4.5:1)`, () => {
    for (const status of STATUSES) {
      const fg = theme[`af-${status}-text`]
      assert.ok(fg, `missing --af-${status}-text`)
      const ratio = contrast(fg, theme['af-card'])
      assert.ok(ratio >= 4.5, `${name} ${status} text ${fg} on ${theme['af-card']}: ${ratio.toFixed(2)}`)
    }
  })
  test(`${name}: status dots, borders and edges stand out (3:1)`, () => {
    for (const status of STATUSES) {
      const ratio = contrast(theme[`af-${status}`], theme['af-card'])
      assert.ok(ratio >= 3, `${name} ${status} ${theme[`af-${status}`]} on card: ${ratio.toFixed(2)}`)
    }
  })
  test(`${name}: body and muted text are readable`, () => {
    for (const bg of ['af-bg', 'af-card', 'af-popover']) {
      assert.ok(contrast(theme['af-fg'], theme[bg]) >= 4.5, `fg on ${bg}`)
      assert.ok(contrast(theme['af-muted-fg'], theme[bg]) >= 4.5, `muted on ${bg}: ${contrast(theme['af-muted-fg'], theme[bg]).toFixed(2)}`)
    }
    // Chips, notes and the header of a project box.
    for (const bg of [theme['af-muted'], mix('#6366f1', theme['af-card'], 0.1)]) assert.ok(contrast(theme['af-muted-fg'], bg) >= 4.5, `muted on ${bg}: ${contrast(theme['af-muted-fg'], bg).toFixed(2)}`)
  })
  test(`${name}: every word on a selected or hovered list row is readable`, () => {
    const rowRules = [...css.matchAll(/^\.af-(?:list|event)-row\[(?:aria-current='true'|data-current)\] :is\([^)]*\) \{ color: var\(--(af-[a-z-]+)\); \}/gm)]
    assert.equal(rowRules.length, 2)
    for (const [, text] of rowRules) assert.ok(contrast(theme[text], theme['af-accent']) >= 4.5, `${name}: --${text} on a selected row`)
    const hovered = mix(theme['af-accent'], theme['af-card'], 0.5)
    const ratio = contrast(theme['af-muted-fg'], hovered)
    assert.ok(ratio >= 4.5, `${name}: muted text on a hovered row: ${ratio.toFixed(2)}`)
  })
  test(`${name}: agent logos stand out on cards (3:1)`, () => {
    for (const agent of ['claude', 'codex', 'gemini', 'antigravity', 'cursor', 'copilot', 'mistral', 'amp', 'opencode', 'kiro', 'grok', 'devin', 'droid', 'qwen', 'kimi', 'pi', 'something-new']) {
      const color = renderToStaticMarkup(createElement(AgentLogo, { agent })).match(/[;"]color:([^;"]+)/)?.[1] ?? ''
      const ratio = contrast(color === 'var(--af-fg)' ? theme['af-fg'] : color, theme['af-card'])
      assert.ok(ratio >= 3, `${name} ${agent} ${color}: ${ratio.toFixed(2)}`)
    }
  })
  test(`${name}: the status pill of a chat is readable on its own tint (4.5:1)`, () => {
    const pill = chat.match(/^\.af-chat-status \{.* 14%, transparent\); color: color-mix\(in srgb, var\(--st-text, var\(--af-muted-fg\)\) (\d+)%, var\(--af-fg\)\)/m)
    assert.ok(pill, 'the pill mixes its colours another way now')
    for (const status of STATUSES) {
      const ratio = contrast(mix(theme[`af-${status}-text`], theme['af-fg'], Number(pill[1]) / 100), mix(theme[`af-${status}`], theme['af-card'], 0.14))
      assert.ok(ratio >= 4.5, `${name} ${status}: ${ratio.toFixed(2)}`)
    }
  })
  test(`${name}: every coloured label is readable on its own tint (4.5:1)`, () => {
    const labels = [...css.matchAll(/^\.af-chip\.([a-z]+) \{ background: color-mix\(in srgb, var\(--(af-[a-z]+)\) (\d+)%, transparent\); color: color-mix\(in srgb, var\(--(af-[a-z-]+)\) (\d+)%, var\(--af-fg\)\); \}/gm)]
    assert.equal(labels.length, 4, 'the labels mix their colours another way now')
    for (const [, tone, tint, share, text, strength] of labels) {
      // On a card, in a dialog, and in a list row that is selected.
      for (const bg of ['af-card', 'af-popover', 'af-accent']) {
        const ratio = contrast(mix(theme[text], theme['af-fg'], Number(strength) / 100), mix(theme[tint], theme[bg], Number(share) / 100))
        assert.ok(ratio >= 4.5, `${name} ${tone} on ${bg}: ${ratio.toFixed(2)}`)
      }
    }
  })
  test(`${name}: a switch that is off can be seen, and so can its knob (3:1)`, () => {
    const off = ui.match(/^\.af-ui-switch \{.*background: color-mix\(in srgb, var\(--af-muted-fg\) (\d+)%, var\(--af-card\)\)/m)
    assert.ok(off, 'the switch mixes its colours another way now')
    const track = mix(theme['af-muted-fg'], theme['af-card'], Number(off[1]) / 100)
    for (const other of [theme['af-card'], '#ffffff']) assert.ok(contrast(track, other) >= 3, `${name} ${track} against ${other}: ${contrast(track, other).toFixed(2)}`)
  })
  test(`${name}: keyboard focus stands out (3:1)`, () => {
    assert.match(tailwind, /\[data-slot\]:focus-visible \{ outline: 2px solid var\(--color-ring\);/)
    assert.match(tailwind, /--color-ring: var\(--af-focus\);/)
    assert.ok(ringMix, 'missing --af-focus mix in app.css')
    const ring = mix(theme[ringMix[1]], theme[ringMix[3]], Number(ringMix[2]) / 100)
    for (const bg of ['af-bg', 'af-card', 'af-popover', 'af-accent']) assert.ok(contrast(ring, theme[bg]) >= 3, `${name} focus ring ${ring} on ${bg}: ${contrast(ring, theme[bg]).toFixed(2)}`)
  })
}
