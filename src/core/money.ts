/** Integer-kyat helpers. Never use floats for money. */

/** Divide integers, rounding half up (negatives round half away from zero). */
export function divRoundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
    throw new RangeError('divRoundHalfUp needs integers and a positive denominator')
  }
  const sign = numerator < 0 ? -1 : 1
  const n = Math.abs(numerator)
  return sign * Math.floor((2 * n + denominator) / (2 * denominator))
}

/** Commission in basis points (500 = 5%). Rounded once, on the goods total. */
export function commissionOf(goodsTotal: number, commissionBp: number): number {
  return divRoundHalfUp(goodsTotal * commissionBp, 10000)
}
