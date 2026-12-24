// The AI behind an agent, shown with its bare brand mark (Simple Icons paths) in brand color;
// agents without a published mark get a monogram. Trademarks belong to their owners.
import { memo } from 'react'
import { AGENT_BRAND, agentKindLabel } from '../graph/status.ts'
import { BRAND_LOGOS, type BrandLogo } from './brand-logos.ts'

const MONOGRAM: Record<string, { text: string; color: string }> = {
  opencode: { text: 'OC', color: '#4b5563' },
  opencode2: { text: 'OC', color: '#4b5563' },
  kiro: { text: 'K', color: '#7c3aed' },
  grok: { text: 'X', color: '#111827' },
  devin: { text: 'D', color: '#0f766e' },
  droid: { text: 'F', color: '#ea580c' },
  qwen: { text: 'Q', color: '#6d28d9' },
  'qwen-code': { text: 'Q', color: '#6d28d9' },
  kimi: { text: 'K', color: '#111827' },
  pi: { text: 'π', color: '#0369a1' }
}

/** The mark's own color, or the theme's text color for marks that would sink into a dark card (under 3:1). */
export function logoColor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.125 ? 'var(--af-fg)' : hex
}

export function brandFor(agent: string | null | undefined): BrandLogo | null {
  if (!agent) return null
  const slug = AGENT_BRAND[agent.toLowerCase()]
  return slug ? BRAND_LOGOS[slug] ?? null : null
}

/** `decorative`: the text beside it already names the kind, so screen readers skip the mark. */
export const AgentLogo = memo(function AgentLogo({ agent, size = 32, decorative }: { agent: string | null | undefined; size?: number; radius?: number; decorative?: boolean }) {
  const label = agent ? agentKindLabel(agent) : 'Unknown agent'
  const naming = decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label }
  const brand = brandFor(agent)
  if (brand) {
    return (
      <span className="af-logo" title={label} {...naming} style={{ width: size, height: size, color: logoColor(brand.hex) }}>
        <svg viewBox="0 0 24 24" width={size * 0.86} height={size * 0.86} fill="currentColor" aria-hidden>
          <path d={brand.path} />
        </svg>
      </span>
    )
  }
  const mono = (agent && MONOGRAM[agent.toLowerCase()]) || { text: (agent ?? '?').slice(0, 2).toUpperCase(), color: '#64748b' }
  return (
    <span className="af-logo mono" title={label} {...naming} style={{ width: size, height: size, color: logoColor(mono.color), fontSize: size * (mono.text.length > 1 ? 0.42 : 0.56) }}>
      {mono.text}
    </span>
  )
})
