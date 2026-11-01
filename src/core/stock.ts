import { weightAmount } from './units'

export interface Quantity {
  count: number
  weightTicals: number
}

export function remaining(dropped: Quantity, sold: Quantity[]): Quantity {
  return {
    count: dropped.count - sold.reduce((a, s) => a + s.count, 0),
    weightTicals: dropped.weightTicals - sold.reduce((a, s) => a + s.weightTicals, 0)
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
