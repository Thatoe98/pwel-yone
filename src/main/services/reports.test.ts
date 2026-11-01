import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { createDropoff } from './dropoffs'
import { createMerchant, createProduct } from './masterdata'
import { recordPayment } from './payments'
import { getOverview, getRangeReport } from './reports'
import { getDaySales, saveDaySales } from './sales'
import { issueSlip } from './slips'

let db: Db
let merchantId: number
let rice: number

beforeEach(() => {
  db = openDb(':memory:', path.resolve(__dirname, '../db/migrations')).db
  merchantId = createMerchant(db, { name: 'ဦးမောင်' })
  rice = createProduct(db, { name: 'ဆန်' })
})

function dropRice(date: string): number {
  const id = createDropoff(db, {
    date,
    merchantId,
    vehicleNo: '1A/2345',
    carFee: 187500,
    workerFee: 7500,
    lines: [{ productId: rice, count: 150, weightTicals: 75000, merchantPrice: 6400 }]
  })
  return getDaySales(db, date).rows.find((r) => r.dropoffId === id)!.lotId
}

describe('reports', () => {
  it('range report: slip 0486 figures, sales, payments, per product and markup', () => {
    const lotId = dropRice('2026-11-01')
    saveDaySales(db, '2026-11-01', [{ lotId, soldCount: 100, soldWeightTicals: 50000, sellingPrice: 6700 }])
    saveDaySales(db, '2026-11-02', [{ lotId, soldCount: 50, soldWeightTicals: 25000, sellingPrice: 6800 }])
    const slipId = issueSlip(db, { dropoffId: getDaySales(db, '2026-11-01').rows[0]!.dropoffId, date: '2026-11-02', prices: {} })
    recordPayment(db, { date: '2026-11-03', slipId, method: 'cash', amount: 2_000_000 })

    const r = getRangeReport(db, '2026-11-01', '2026-11-03')
    expect(r.dropoffs).toHaveLength(1)
    expect(r.salesTotal).toBe(3_350_000 + 1_700_000)
    expect(r.slips[0]).toMatchObject({ goodsTotal: 4_800_000, commission: 240_000, fees: 195_000, net: 4_365_000 })
    expect(r.commissionTotal).toBe(240_000)
    expect(r.feesTotal).toBe(195_000)
    expect(r.paymentsTotal).toBe(2_000_000)
    expect(r.perProduct[0]).toMatchObject({ receivedCount: 150, soldCount: 150, soldAmount: 5_050_000, averagePrice: 6733 })
    expect(r.perMerchant[0]).toMatchObject({ slipsNet: 4_365_000, paid: 2_000_000, balance: 2_365_000 })
    expect(r.profits[0]).toMatchObject({ salesTotal: 5_050_000, markup: 250_000, profit: 490_000, soldOut: true })
    expect(r.markupTotal).toBe(250_000)
  })

  it('daily report only includes that day', () => {
    const lotId = dropRice('2026-11-01')
    saveDaySales(db, '2026-11-01', [{ lotId, soldCount: 10, soldWeightTicals: 5000, sellingPrice: 6700 }])
    saveDaySales(db, '2026-11-02', [{ lotId, soldCount: 20, soldWeightTicals: 10000, sellingPrice: 6700 }])
    const r = getRangeReport(db, '2026-11-02', '2026-11-02')
    expect(r.salesTotal).toBe(670_000)
    expect(r.dropoffs).toHaveLength(0)
  })

  it('markup is not counted until the drop-off is sold out', () => {
    const lotId = dropRice('2026-11-01')
    saveDaySales(db, '2026-11-01', [{ lotId, soldCount: 10, soldWeightTicals: 5000, sellingPrice: 6700 }])
    issueSlip(db, { dropoffId: getDaySales(db, '2026-11-01').rows[0]!.dropoffId, date: '2026-11-01', prices: {} })
    const r = getRangeReport(db, '2026-11-01', '2026-11-01')
    expect(r.profits[0]?.soldOut).toBe(false)
    expect(r.markupTotal).toBe(0)
  })

  it('overview: stock on hand, waiting for slip with % sold, outstanding balances', () => {
    const lotId = dropRice('2026-11-01')
    saveDaySales(db, '2026-11-01', [{ lotId, soldCount: 30, soldWeightTicals: 15000, sellingPrice: 6700 }])
    let o = getOverview(db, '2026-11-04')
    expect(o.stock[0]).toMatchObject({ remainingCount: 120, remainingWeightTicals: 60000, daysSinceDropoff: 3 })
    expect(o.waiting[0]).toMatchObject({ daysSinceDropoff: 3, percentSold: 20 })
    expect(o.outstanding).toHaveLength(0)

    issueSlip(db, { dropoffId: getDaySales(db, '2026-11-01').rows[0]!.dropoffId, date: '2026-11-04', prices: {} })
    o = getOverview(db, '2026-11-04')
    expect(o.waiting).toHaveLength(0)
    expect(o.outstanding[0]).toMatchObject({ balance: 4_365_000, oldestUnpaidDate: '2026-11-04' })
  })
})
