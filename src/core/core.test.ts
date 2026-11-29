import { describe, it, expect } from 'vitest'
import { computeSlip, canIssueSlip } from './slip'
import { slipStatus, slipRemaining, merchantBalance } from './ledger'
import { toTicals, fromTicals, weightAmount } from './units'
import { divRoundHalfUp, commissionOf } from './money'
import { remaining, markup, countDifference, saleAmount } from './stock'

const slip0486 = () =>
  computeSlip({
    items: [{ commissionBp: 500, parts: [{ pricingBasis: 'weight', count: 150, weightTicals: 75000, price: 6400 }] }],
    carFee: 187500,
    workerFee: 7500,
    miscFee: 0
  })

describe('units', () => {
  it('converts viss + ticals', () => {
    expect(toTicals(750, 0)).toBe(75000)
    expect(toTicals(2, 50)).toBe(250)
    expect(fromTicals(250)).toEqual({ viss: 2, ticals: 50 })
    expect(() => toTicals(1, 100)).toThrow()
  })
  it('rounds line amounts half up', () => {
    expect(weightAmount(6400, 75000)).toBe(4_800_000)
    expect(weightAmount(1, 50)).toBe(1)
    expect(weightAmount(1, 49)).toBe(0)
  })
})

describe('money', () => {
  it('rounds half up', () => {
    expect(divRoundHalfUp(5, 2)).toBe(3)
    expect(divRoundHalfUp(4, 3)).toBe(1)
    expect(commissionOf(4_800_000, 500)).toBe(240_000)
  })
})

describe('slip', () => {
  it('golden test: slip 0486', () => {
    const t = slip0486()
    expect(t.goodsTotal).toBe(4_800_000)
    expect(t.commission).toBe(240_000)
    expect(t.deductions).toBe(435_000)
    expect(t.net).toBe(4_365_000)
  })
  it('count-only line = price x count', () => {
    const t = computeSlip({
      items: [{ commissionBp: 500, parts: [{ pricingBasis: 'count', count: 10, weightTicals: 0, price: 2500 }] }],
      carFee: 0,
      workerFee: 0,
      miscFee: 0
    })
    expect(t.goodsTotal).toBe(25_000)
  })
  it('rounds per line, not on totals', () => {
    const t = computeSlip({
      items: [
        {
          commissionBp: 0,
          parts: [
            { pricingBasis: 'weight', count: 1, weightTicals: 50, price: 1 },
            { pricingBasis: 'weight', count: 1, weightTicals: 50, price: 1 }
          ]
        }
      ],
      carFee: 0,
      workerFee: 0,
      miscFee: 0
    })
    expect(t.partAmounts).toEqual([[1, 1]])
    expect(t.goodsTotal).toBe(2)
  })
  it('one slip per drop-off unless voided', () => {
    expect(canIssueSlip([{ dropoffId: 1, voided: false }], 1)).toBe(false)
    expect(canIssueSlip([{ dropoffId: 1, voided: true }], 1)).toBe(true)
    expect(canIssueSlip([{ dropoffId: 1, voided: false }], 2)).toBe(true)
  })
})

describe('payments and cash book', () => {
  it('payment test: slip 0486 two payments', () => {
    const net = slip0486().net
    expect(slipStatus(net, [])).toBe('unpaid')
    expect(slipStatus(net, [2_000_000])).toBe('partly_paid')
    expect(slipRemaining(net, [2_000_000])).toBe(2_365_000)
    expect(slipStatus(net, [2_000_000, 2_365_000])).toBe('paid')
    expect(slipRemaining(net, [2_000_000, 2_365_000])).toBe(0)
  })
  it('merchant balance ignores voided slips', () => {
    const slips = [
      { net: 4_365_000, voided: false },
      { net: 999, voided: true }
    ]
    expect(merchantBalance(slips, [2_000_000])).toBe(2_365_000)
  })
})

describe('stock and markup', () => {
  it('remaining and count difference', () => {
    const left = remaining({ count: 150, weightTicals: 75000 }, [
      { count: 50, weightTicals: 25000 },
      { count: 20, weightTicals: 10000 }
    ])
    expect(left).toEqual({ count: 80, weightTicals: 40000 })
    expect(countDifference(80, 78)).toBe(-2)
  })
  it('sale amount: per viss for weight goods, per unit for count goods, rounded per line', () => {
    expect(saleAmount('weight', 50, 25000, 6700)).toBe(1_675_000)
    expect(saleAmount('weight', 0, 333, 1001)).toBe(3333) // 3333.33 -> 3333
    expect(saleAmount('count', 12, 0, 2500)).toBe(30_000)
  })
  it('markup = sales minus slip goods total', () => {
    expect(markup([2_500_000, 2_600_000], 4_800_000)).toBe(300_000)
  })
})
