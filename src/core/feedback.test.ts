import { describe, expect, it } from 'vitest'
import { nextRoundText } from './round'
import { computeSlip } from './slip'
import { remaining } from './stock'

const line = { pricingBasis: 'weight' as const, count: 150, weightTicals: 75000, price: 6400 }
const fees = { carFee: 187500, workerFee: 7500, miscFee: 0 }
const slipWith = (amountOverride: number | null) =>
  computeSlip({ items: [{ commissionBp: 500, parts: [{ ...line, amountOverride }] }], ...fees })

describe('flat line amount', () => {
  it('replaces price x quantity and commission follows the new goods total', () => {
    const t = slipWith(4_700_000)
    expect(t).toMatchObject({ partAmounts: [[4_700_000]], goodsTotal: 4_700_000, commission: 235_000, net: 4_270_000 })
  })
  it('null means calculate (slip 0486)', () => {
    expect(slipWith(null).net).toBe(4_365_000)
  })
  it('zero is a real flat amount', () => {
    expect(slipWith(0).goodsTotal).toBe(0)
  })
})

describe('stock adjustments', () => {
  it('adds signed changes to what is left after sales', () => {
    const left = remaining(
      { count: 150, weightTicals: 75000 },
      [{ count: 50, weightTicals: 25000 }],
      [
        { count: -10, weightTicals: -5000 },
        { count: 2, weightTicals: 0 }
      ]
    )
    expect(left).toEqual({ count: 92, weightTicals: 45000 })
  })
})

describe('next round number', () => {
  it('counts up the last number and keeps the text around it', () => {
    expect(nextRoundText('No. 1')).toBe('No. 2')
    expect(nextRoundText('9')).toBe('10')
    expect(nextRoundText('A-009')).toBe('A-010')
    expect(nextRoundText('3 (က)')).toBe('4 (က)')
  })
  it('keeps Burmese digits', () => {
    expect(nextRoundText('အမှတ် ၉')).toBe('အမှတ် ၁၀')
  })
  it('suggests 1 for the first delivery and nothing when there is no number', () => {
    expect(nextRoundText('')).toBe('1')
    expect(nextRoundText('ပထမ')).toBe('')
  })
})
