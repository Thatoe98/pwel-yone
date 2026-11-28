import { commissionOf } from './money'
import { weightAmount } from './units'

export interface SlipLineInput {
  /** weight goods are priced per viss; count-only goods per unit */
  pricingBasis: 'weight' | 'count'
  count: number
  weightTicals: number
  price: number
  /** flat amount agreed with the merchant (e.g. a discount); null/undefined = price x quantity */
  amountOverride?: number | null
}

export interface SlipInput {
  lines: SlipLineInput[]
  carFee: number
  workerFee: number
  miscFee: number
  commissionBp: number
}

export interface SlipTotals {
  lineAmounts: number[]
  goodsTotal: number
  commission: number
  deductions: number
  net: number
}

export function lineAmount(l: SlipLineInput): number {
  if (l.amountOverride != null) return l.amountOverride
  return l.pricingBasis === 'weight' ? weightAmount(l.price, l.weightTicals) : l.price * l.count
}

export function computeSlip(input: SlipInput): SlipTotals {
  const lineAmounts = input.lines.map(lineAmount) // rounded per line
  const goodsTotal = lineAmounts.reduce((a, b) => a + b, 0)
  const commission = commissionOf(goodsTotal, input.commissionBp)
  const deductions = input.carFee + input.workerFee + input.miscFee + commission
  return { lineAmounts, goodsTotal, commission, deductions, net: goodsTotal - deductions }
}

/** One non-voided slip per drop-off. */
export function canIssueSlip(
  existing: { dropoffId: number; voided: boolean }[],
  dropoffId: number
): boolean {
  return !existing.some((s) => s.dropoffId === dropoffId && !s.voided)
}
