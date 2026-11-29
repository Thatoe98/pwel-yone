import { describe, expect, it } from 'vitest'
import { percentToBp } from './money'
import { computeSlip, leftToSplit, type SlipPart } from './slip'
import { fromTicals, multiplyWeight } from './units'

const noFees = { carFee: 0, workerFee: 0, miscFee: 0 }
const weight = (viss: number, price: number): SlipPart => ({
  pricingBasis: 'weight',
  count: 0,
  weightTicals: viss * 100,
  price
})
const pieces = (count: number, price: number): SlipPart => ({ pricingBasis: 'count', count, weightTicals: 0, price })

describe('one lot at several prices', () => {
  it('adds the parts: 1000 viss = 500 + 200 + 300 at three prices', () => {
    const t = computeSlip({
      items: [{ commissionBp: 500, parts: [weight(500, 6400), weight(200, 6000), weight(300, 5500)] }],
      ...noFees
    })
    expect(t.partAmounts).toEqual([[3_200_000, 1_200_000, 1_650_000]])
    expect(t.itemTotals).toEqual([6_050_000])
    expect(t).toMatchObject({ goodsTotal: 6_050_000, commission: 302_500, net: 5_747_500 })
  })
  it('tells how much of the lot is still to be split', () => {
    const lot = { count: 150, weightTicals: 100_000 }
    expect(leftToSplit('weight', [weight(500, 1), weight(400, 1)], lot)).toBe(10_000)
    expect(leftToSplit('weight', [weight(500, 1), weight(500, 1)], lot)).toBe(0)
    expect(leftToSplit('weight', [weight(900, 1), weight(200, 1)], lot)).toBe(-10_000)
    expect(leftToSplit('count', [pieces(100, 1), pieces(20, 1)], lot)).toBe(30)
  })
})

describe('commission per item', () => {
  it('uses each item percentage and rounds per item', () => {
    const t = computeSlip({
      items: [
        { commissionBp: 500, parts: [pieces(1, 1010)] }, // 50.5 -> 51
        { commissionBp: 300, parts: [pieces(1, 1050)] }, // 31.5 -> 32
        { commissionBp: 0, parts: [pieces(1, 999)] }
      ],
      ...noFees
    })
    expect(t.itemCommissions).toEqual([51, 32, 0])
    expect(t.commission).toBe(83)
    expect(t.deductions).toBe(83)
  })
  it('takes one shared percentage on the goods total, so slips issued earlier keep their totals', () => {
    const item = { commissionBp: 500, parts: [pieces(1, 1010)] }
    const t = computeSlip({ items: [item, item], ...noFees })
    expect(t.commission).toBe(101) // 5% of 2,020; item by item it would be 102
  })
  it('rounds once per item, not per price part', () => {
    const t = computeSlip({ items: [{ commissionBp: 500, parts: [pieces(1, 10), pieces(1, 10)] }], ...noFees })
    expect(t.commission).toBe(1)
  })
})

describe('typed commission percentage', () => {
  it('becomes basis points', () => {
    expect(percentToBp('5')).toBe(500)
    expect(percentToBp('2.5')).toBe(250)
    expect(percentToBp(' 0.05 ')).toBe(5)
    expect(percentToBp('0')).toBe(0)
    expect(percentToBp('100')).toBe(10000)
  })
  it('rejects what is not a percentage with at most two decimals', () => {
    for (const bad of ['', 'abc', '-1', '2.555', '100.01', '5.', '.5']) expect(percentToBp(bad)).toBeNaN()
  })
})

describe('count x weight of one', () => {
  it('567 bags of 11 viss 25 = 6378 viss 75', () => {
    expect(fromTicals(multiplyWeight(567, 1125))).toEqual({ viss: 6378, ticals: 75 })
  })
  it('needs whole non-negative numbers', () => {
    expect(() => multiplyWeight(1.5, 100)).toThrow()
    expect(() => multiplyWeight(2, -1)).toThrow()
  })
})
