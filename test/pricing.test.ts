import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blendedPricePerMillion, estimateCostUsd, formatCostUsd, normalizeModelId, priceFor } from '../src/shared/pricing.ts'

test('blends 80% input / 20% output for known models', () => {
  // Opus 5.5: $4 in, $20 out → 0.8*4 + 0.2*20 = 7.2
  assert.equal(blendedPricePerMillion('claude-opus-5-5'), 7.2)
  assert.ok(Math.abs(blendedPricePerMillion('claude-haiku-5-5')! - 0.18) < 1e-9)
  assert.equal(blendedPricePerMillion('gpt-5'), 3)
  assert.equal(blendedPricePerMillion('gemini-2.5-pro'), 3)
})

test('unknown or missing models give null', () => {
  assert.equal(blendedPricePerMillion('llama-3-70b'), null)
  assert.equal(blendedPricePerMillion(null), null)
  assert.equal(blendedPricePerMillion(''), null)
  assert.equal(estimateCostUsd(1000, 'mystery-model'), null)
  assert.equal(estimateCostUsd(null, 'claude-opus-5-5'), null)
  assert.equal(estimateCostUsd(-5, 'claude-opus-5-5'), null)
})

test('matches by family prefix and ignores date suffixes and provider prefixes', () => {
  assert.equal(priceFor('claude-opus-5-5-20260401'), priceFor('claude-opus-5-5'))
  assert.equal(priceFor('us.anthropic.claude-sonnet-5-5'), priceFor('claude-sonnet-5-5'))
  assert.equal(priceFor('claude-opus-4-5@20251101'), priceFor('claude-opus-4-5'))
  assert.equal(priceFor('claude-sonnet-4-6[1m]'), priceFor('claude-sonnet-4-6'))
  assert.equal(priceFor('gpt-5-codex'), priceFor('gpt-5'))
  assert.equal(priceFor('models/gemini-2.5-flash-preview'), priceFor('gemini-2-5-flash'))
})

test('longer family keys win over shorter ones', () => {
  // 'claude-opus-4' must not swallow 'claude-opus-4-5', and gpt-5-mini is not gpt-5.
  assert.notEqual(priceFor('claude-opus-4-5'), priceFor('claude-opus-4'))
  assert.equal(priceFor('claude-opus-4-5')?.input, 5)
  assert.equal(priceFor('claude-opus-4')?.input, 15)
  assert.equal(priceFor('gpt-5-mini')?.input, 0.25)
  // The bare key still matches exactly, not just as a prefix of something longer.
  assert.equal(priceFor('gpt-5')?.input, 1.25)
})

test('normalizes ids predictably', () => {
  assert.equal(normalizeModelId(' Claude-Opus-5-5-20260401 '), 'claude-opus-5-5')
  assert.equal(normalizeModelId('gemini-2.5-pro'), 'gemini-2-5-pro')
  assert.equal(normalizeModelId('eu.anthropic.claude-haiku-4-5'), 'claude-haiku-4-5')
})

test('estimates and formats cost', () => {
  // 1M tokens of Opus 5.5 at the blended $7.20/M
  assert.equal(estimateCostUsd(1_000_000, 'claude-opus-5-5'), 7.2)
  assert.equal(estimateCostUsd(0, 'claude-opus-5-5'), 0)
  assert.equal(formatCostUsd(0.004), '<$0.01')
  assert.equal(formatCostUsd(1.234), '~$1.23')
  assert.equal(formatCostUsd(12.34), '~$12.3')
  assert.equal(formatCostUsd(1234.5), '~$1,235')
})
