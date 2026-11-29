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

/** Commission in basis points (500 = 5%), rounded half up. */
export function commissionOf(goodsTotal: number, commissionBp: number): number {
  return divRoundHalfUp(goodsTotal * commissionBp, 10000)
}

/** A typed percentage ("2.5") as basis points (250). NaN unless 0..100 with at most two decimals. */
export function percentToBp(text: string): number {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim())
  if (!m) return NaN
  const bp = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
  return bp <= 10000 ? bp : NaN
}
