import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDb } from './db/connection'
import { seedDemo } from './seed'
import { getMerchantBalance } from './services/payments'
import { getDaySales } from './services/sales'
import { getOverview } from './services/reports'
import { listDropoffsWaiting } from './services/slips'
import { listMerchants, seedProducts } from './services/masterdata'

describe('seedDemo', () => {
  it('builds demo data once', () => {
    const { db } = openDb(':memory:', path.resolve(__dirname, 'db/migrations'))
    seedProducts(db)
    expect(seedDemo(db)).toBe(true)
    expect(seedDemo(db)).toBe(false)
    const ms = listMerchants(db)
    expect(ms).toHaveLength(3)
    // slip 487: 150 bags @ 32,000 = 4,800,000, deductions 435,000, paid 2,000,000 → 2,365,000 owed
    expect(getMerchantBalance(db, ms[0]!.id)).toBe(2365000)
    expect(listDropoffsWaiting(db).length).toBeGreaterThan(0)
    // daily sales rows say whether the drop-off already has a slip (oil does, today's rice doesn't)
    const rows = getDaySales(db, '2999-12-31').rows
    expect(rows.some((r) => r.slipIssued)).toBe(true)
    expect(rows.some((r) => !r.slipIssued)).toBe(true)
    // remaining stock carries the product id and its counting unit
    const stock = getOverview(db, new Date().toISOString().slice(0, 10)).stock
    expect(stock.length).toBeGreaterThan(0)
    expect(stock.every((r) => r.productId > 0 && r.countUnit === 'အိတ်')).toBe(true)
  })
})
