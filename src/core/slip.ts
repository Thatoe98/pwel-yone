import { commissionOf } from './money'
import { weightAmount } from './units'

/** One price part of an item: a lot sold at one price is a single part. */
export interface SlipPart {
  /** weight goods are priced per viss; count-only goods per unit */
  pricingBasis: 'weight' | 'count'
  count: number
  weightTicals: number
  price: number
  /** flat amount agreed with the merchant (e.g. a discount); null/undefined = price x quantity */
  amountOverride?: number | null
}

/** One product row of the slip. Commission is a percentage per item. */
export interface SlipItem {
  commissionBp: number
  parts: SlipPart[]
}

export interface SlipInput {
  items: SlipItem[]
  carFee: number
  workerFee: number
  miscFee: number
}

export interface SlipTotals {
  /** amount of every part, grouped by item */
  partAmounts: number[][]
  itemTotals: number[]
  itemCommissions: number[]
  goodsTotal: number
  commission: number
  deductions: number
  net: number
}

export function lineAmount(l: SlipPart): number {
  if (l.amountOverride != null) return l.amountOverride
  return l.pricingBasis === 'weight' ? weightAmount(l.price, l.weightTicals) : l.price * l.count
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)

export function computeSlip(input: SlipInput): SlipTotals {
  const partAmounts = input.items.map((i) => i.parts.map(lineAmount)) // rounded per line
  const itemTotals = partAmounts.map(sum)
  const itemCommissions = input.items.map((item, i) => commissionOf(itemTotals[i] as number, item.commissionBp))
  const goodsTotal = sum(itemTotals)
  // one shared percentage is taken on the goods total, as on the paper slip; different ones item by item
  const rates = new Set(input.items.map((i) => i.commissionBp))
  const commission = rates.size === 1 ? commissionOf(goodsTotal, input.items[0]!.commissionBp) : sum(itemCommissions)
  const deductions = input.carFee + input.workerFee + input.miscFee + commission
  return { partAmounts, itemTotals, itemCommissions, goodsTotal, commission, deductions, net: goodsTotal - deductions }
}

/**
 * How much of a lot the price parts do not cover yet (negative = too much), in the unit the item
 * is priced by. A slip is always for the full drop-off quantity, so this must be 0 to save.
 */
export function leftToSplit(
  basis: SlipPart['pricingBasis'],
  parts: Pick<SlipPart, 'count' | 'weightTicals'>[],
  lot: { count: number; weightTicals: number }
): number {
  const key = basis === 'weight' ? 'weightTicals' : 'count'
  return lot[key] - sum(parts.map((p) => p[key]))
}

/** One non-voided slip per drop-off. */
export function canIssueSlip(
  existing: { dropoffId: number; voided: boolean }[],
  dropoffId: number
): boolean {
  return !existing.some((s) => s.dropoffId === dropoffId && !s.voided)
}
