// Estimated spend for an agent. Orca never reports cost, so this is tokens x a blended public list
// price and is always labelled as an estimate. Renders nothing when there is no basis for one.
import { estimateCostUsd, formatCostUsd } from '../../shared/pricing.ts'
import { Tip } from './ui/Controls.tsx'

export function CostEstimate({ tokens, model }: { tokens: number | null | undefined; model: string | null | undefined }) {
  const usd = estimateCostUsd(tokens, model)
  if (usd == null) return null
  const hint = `Estimated from ${tokens!.toLocaleString('en-US')} tokens at a blended public list price for ${model}. Orca does not report cost.`
  return (
    <Tip content={hint}>
      <span className="af-cost-estimate" tabIndex={0} aria-label={hint}>
        {formatCostUsd(usd)} <span className="af-muted">est.</span>
      </span>
    </Tip>
  )
}
