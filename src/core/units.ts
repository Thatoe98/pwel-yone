/** Weight is integer ticals (ကျပ်သား). 1 viss (ပိဿာ) = 100 ticals. */
import { divRoundHalfUp } from './money'

export const TICALS_PER_VISS = 100

export function toTicals(viss: number, ticals: number): number {
  if (![viss, ticals].every(Number.isInteger) || viss < 0 || ticals < 0 || ticals >= TICALS_PER_VISS) {
    throw new RangeError('viss must be >= 0 and ticals 0..99 (integers)')
  }
  return viss * TICALS_PER_VISS + ticals
}

export function fromTicals(totalTicals: number): { viss: number; ticals: number } {
  if (!Number.isInteger(totalTicals) || totalTicals < 0) {
    throw new RangeError('ticals must be a non-negative integer')
  }
  return { viss: Math.floor(totalTicals / TICALS_PER_VISS), ticals: totalTicals % TICALS_PER_VISS }
}

/** amount = round(pricePerViss * ticals / 100), half up. */
export function weightAmount(pricePerViss: number, ticals: number): number {
  return divRoundHalfUp(pricePerViss * ticals, TICALS_PER_VISS)
}

/** Total weight of "count" equal units, e.g. 567 bags of 11 viss 25. */
export function multiplyWeight(count: number, perUnitTicals: number): number {
  if (![count, perUnitTicals].every((n) => Number.isInteger(n) && n >= 0)) {
    throw new RangeError('count and ticals must be non-negative integers')
  }
  return count * perUnitTicals
}
