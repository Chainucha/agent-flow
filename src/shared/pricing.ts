// Rough cost estimates from token totals. Orca reports only a total token count per agent (no
// input/output split, no cache figures), so the estimate blends public list prices at an assumed
// 80% input / 20% output mix. Prices are USD per million tokens; snapshot of 2026-12.

export type ModelPrice = { input: number; output: number }

/** Blend ratio: agentic sessions are dominated by input (context re-sent every turn). */
export const INPUT_SHARE = 0.8

// Keys are model families; a model id matches when it equals the key or starts with `${key}-`.
// Longer keys win, so 'claude-opus-4-5' beats 'claude-opus-4'. Date suffixes are stripped first.
export const PRICES: Record<string, ModelPrice> = {
  // Anthropic (first-party API list prices)
  'claude-fable-5-2': { input: 8, output: 40 },
  'claude-mythos-5-2': { input: 8, output: 40 },
  'claude-fable-5-1': { input: 10, output: 50 },
  'claude-mythos-5-1': { input: 10, output: 50 },
  'claude-fable-5': { input: 10, output: 50 },
  'claude-mythos-5': { input: 10, output: 50 },
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-opus-4-7': { input: 5, output: 25 },
  'claude-opus-4-6': { input: 5, output: 25 },
  'claude-opus-4-5': { input: 5, output: 25 },
  'claude-opus-4-1': { input: 15, output: 75 },
  'claude-opus-4': { input: 15, output: 75 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-sonnet-4-5': { input: 3, output: 15 },
  'claude-sonnet-4': { input: 3, output: 15 },
  'claude-3-7-sonnet': { input: 3, output: 15 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-3-5-haiku': { input: 0.8, output: 4 },

  // OpenAI — list prices as last published; entries marked CHECK were not re-verified for 2026-12.
  'gpt-5-2': { input: 1.75, output: 14 }, // CHECK: price at launch, may have moved
  'gpt-5-1': { input: 1.25, output: 10 },
  'gpt-5-mini': { input: 0.25, output: 2 },
  'gpt-5-nano': { input: 0.05, output: 0.4 },
  'gpt-5-pro': { input: 15, output: 120 },
  'gpt-5': { input: 1.25, output: 10 }, // also covers gpt-5-codex (same list price)
  'gpt-4-1-mini': { input: 0.4, output: 1.6 },
  'gpt-4-1-nano': { input: 0.1, output: 0.4 },
  'gpt-4-1': { input: 2, output: 8 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4o': { input: 2.5, output: 10 },
  'o4-mini': { input: 1.1, output: 4.4 },
  'o3-pro': { input: 20, output: 80 },
  'o3': { input: 2, output: 8 },

  // Google Gemini — standard tier, prompts up to 200k tokens (longer prompts cost more).
  'gemini-3-pro': { input: 2, output: 12 }, // CHECK: launch price
  'gemini-3-flash': { input: 0.5, output: 3 }, // CHECK: unverified
  'gemini-2-5-pro': { input: 1.25, output: 10 },
  'gemini-2-5-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-2-5-flash': { input: 0.3, output: 2.5 },
  'gemini-2-0-flash': { input: 0.1, output: 0.4 }
}

const FAMILIES = Object.keys(PRICES).sort((a, b) => b.length - a.length)

/** Lowercase, drop provider prefixes and date / variant suffixes, unify '.' and '_' to '-'. */
export function normalizeModelId(model: string): string {
  let id = model.trim().toLowerCase()
  id = id.replace(/^(models\/|publishers\/[^/]+\/models\/|[a-z]{2}\.)?anthropic\./, '').replace(/^models\//, '')
  id = id.replace(/\[.*?\]/g, '').replace(/[._]/g, '-')
  id = id.replace(/@\d{8}$/, '').replace(/-\d{8}$/, '').replace(/-(latest|preview)$/, '')
  return id
}

export function priceFor(model: string | null | undefined): ModelPrice | null {
  if (!model) return null
  const id = normalizeModelId(model)
  const family = FAMILIES.find((key) => id === key || id.startsWith(`${key}-`))
  return family ? PRICES[family] : null
}

/** One blended $/M figure for a model, or null when the model is unknown. */
export function blendedPricePerMillion(model: string | null | undefined): number | null {
  const price = priceFor(model)
  if (!price) return null
  // Round away binary noise (0.8*4 + 0.2*20 is 7.199999…) so callers see list-price-like figures.
  return Math.round((price.input * INPUT_SHARE + price.output * (1 - INPUT_SHARE)) * 1e6) / 1e6
}

/** Estimated USD for `tokens` total tokens on `model`; null when either is unknown. */
export function estimateCostUsd(tokens: number | null | undefined, model: string | null | undefined): number | null {
  if (tokens == null || !Number.isFinite(tokens) || tokens < 0) return null
  const perMillion = blendedPricePerMillion(model)
  if (perMillion == null) return null
  return (tokens / 1_000_000) * perMillion
}

/** `~$1.23`; amounts under a cent show as `<$0.01` so a tiny run does not read as free. */
export function formatCostUsd(usd: number): string {
  if (usd < 0.01) return '<$0.01'
  return `~$${usd < 10 ? usd.toFixed(2) : usd < 1000 ? usd.toFixed(1) : Math.round(usd).toLocaleString('en-US')}`
}
