import { weightAmount } from './units'

export interface Quantity {
  count: number
  weightTicals: number
}

/** What is left of a lot: dropped off, minus sales, plus signed stock adjustments (no-sale changes). */
export function remaining(dropped: Quantity, sold: Quantity[], adjustments: Quantity[] = []): Quantity {
  const sum = (xs: Quantity[], k: keyof Quantity): number => xs.reduce((a, x) => a + x[k], 0)
  return {
    count: dropped.count - sum(sold, 'count') + sum(adjustments, 'count'),
    weightTicals: dropped.weightTicals - sum(sold, 'weightTicals') + sum(adjustments, 'weightTicals')
  }
}

/** Sales amount to buyers: per viss for weight goods (rounded per line), per unit for count goods. */
export function saleAmount(
  basis: 'weight' | 'count',
  soldCount: number,
  soldTicals: number,
  price: number
): number {
  return basis === 'weight' ? weightAmount(price, soldTicals) : price * soldCount
}

/** Counted minus calculated; non-zero is highlighted in the UI (no loss accounting). */
export function countDifference(calculatedCount: number, countedCount: number): number {
  return countedCount - calculatedCount
}

/** Markup per drop-off = total sales to buyers minus slip goods total. */
export function markup(salesAmounts: number[], slipGoodsTotal: number): number {
  return salesAmounts.reduce((a, b) => a + b, 0) - slipGoodsTotal
}
