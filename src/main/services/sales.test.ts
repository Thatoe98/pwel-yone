import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { closeDay } from './closing'
import { createDropoff } from './dropoffs'
import { createMerchant, createProduct } from './masterdata'
import { getDaySales, saveDaySales } from './sales'

let db: Db
let lotId: number

beforeEach(() => {
  db = openDb(':memory:', path.resolve(__dirname, '../db/migrations')).db
  const merchantId = createMerchant(db, { name: 'ဦးမောင်' })
  const rice = createProduct(db, { name: 'ဆန်' })
  const dropoffId = createDropoff(db, {
    date: '2026-11-01',
    merchantId,
    vehicleNo: '1A/2345',
    lines: [{ productId: rice, count: 150, weightTicals: 75000, merchantPrice: 6400 }]
  })
  lotId = getDaySales(db, '2026-11-01').rows.find((r) => r.dropoffId === dropoffId)!.lotId
})

describe('daily sales', () => {
  it('shows a lot with full stock before any sale', () => {
    const day = getDaySales(db, '2026-11-01')
    expect(day.rows).toHaveLength(1)
    expect(day.rows[0]).toMatchObject({ openingCount: 150, openingWeightTicals: 75000, amount: 0 })
    expect(day.total).toBe(0)
  })

  it('saves a sale, computes amount per viss and carries remaining to the next day', () => {
    saveDaySales(db, '2026-11-01', [
      { lotId, soldCount: 50, soldWeightTicals: 25000, sellingPrice: 6700, countedRemaining: 100 }
    ])
    const d1 = getDaySales(db, '2026-11-01')
    expect(d1.rows[0]).toMatchObject({ amount: 1_675_000, countedRemaining: 100 })
    expect(d1.total).toBe(1_675_000)
    const d2 = getDaySales(db, '2026-11-02')
    expect(d2.rows[0]).toMatchObject({ openingCount: 100, openingWeightTicals: 50000, soldCount: 0 })
  })

  it('re-saving a day replaces that lot\'s row; an empty entry removes it', () => {
    saveDaySales(db, '2026-11-02', [{ lotId, soldCount: 10, soldWeightTicals: 5000, sellingPrice: 6800 }])
    saveDaySales(db, '2026-11-02', [{ lotId, soldCount: 20, soldWeightTicals: 10000, sellingPrice: 6800 }])
    expect(getDaySales(db, '2026-11-02').rows[0]).toMatchObject({ soldCount: 20, amount: 680_000 })
    saveDaySales(db, '2026-11-02', [{ lotId, soldCount: 0, soldWeightTicals: 0, sellingPrice: 0 }])
    expect(getDaySales(db, '2026-11-02').rows[0]).toMatchObject({ soldCount: 0, amount: 0 })
  })

  it('hides a sold-out lot on later days but keeps it on the day it sold out', () => {
    saveDaySales(db, '2026-11-02', [{ lotId, soldCount: 150, soldWeightTicals: 75000, sellingPrice: 6700 }])
    expect(getDaySales(db, '2026-11-02').rows).toHaveLength(1)
    expect(getDaySales(db, '2026-11-03').rows).toHaveLength(0)
  })

  it('rejects a sale before the drop-off date, a missing price and bad numbers', () => {
    expect(() => saveDaySales(db, '2026-10-31', [{ lotId, soldCount: 1, soldWeightTicals: 100, sellingPrice: 6700 }])).toThrow(expect.objectContaining({ code: 'SALE_BEFORE_DROPOFF' }))
    expect(() => saveDaySales(db, '2026-11-01', [{ lotId, soldCount: 1, soldWeightTicals: 100, sellingPrice: 0 }])).toThrow(expect.objectContaining({ code: 'PRICE_MISSING' }))
    expect(() => saveDaySales(db, '2026-11-01', [{ lotId, soldCount: 1.5, soldWeightTicals: 100, sellingPrice: 1 }])).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })

  it('a failed save leaves nothing half-saved', () => {
    expect(() =>
      saveDaySales(db, '2026-11-01', [
        { lotId, soldCount: 10, soldWeightTicals: 5000, sellingPrice: 6700 },
        { lotId: 9999, soldCount: 1, soldWeightTicals: 1, sellingPrice: 1 }
      ])
    ).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }))
    expect(getDaySales(db, '2026-11-01').rows[0]?.soldCount).toBe(0)
  })

  it('rejects writes to a closed day', () => {
    closeDay(db, '2026-11-01')
    expect(() => saveDaySales(db, '2026-11-01', [{ lotId, soldCount: 1, soldWeightTicals: 100, sellingPrice: 6700 }])).toThrow(expect.objectContaining({ code: 'DAY_CLOSED' }))
  })
})
