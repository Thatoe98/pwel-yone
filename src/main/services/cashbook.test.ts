import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { getBusinessSettings, getCashBook, getPayableSlips, listBalances, saveBusinessSettings } from './cashbook'
import { createDropoff } from './dropoffs'
import { createMerchant, createProduct } from './masterdata'
import { recordPayment, voidPayment } from './payments'
import { issueSlip, voidSlip } from './slips'

let db: Db
let merchantId: number
let slipId: number

beforeEach(() => {
  db = openDb(':memory:', path.resolve(__dirname, '../db/migrations')).db
  merchantId = createMerchant(db, { name: 'ဦးမောင်' })
  const rice = createProduct(db, { name: 'ဆန်' })
  const dropoffId = createDropoff(db, {
    date: '2026-11-01',
    merchantId,
    vehicleNo: '1A/2345',
    carFee: 187500,
    workerFee: 7500,
    lines: [{ productId: rice, count: 150, weightTicals: 75000, merchantPrice: 6400 }]
  })
  slipId = issueSlip(db, { dropoffId, date: '2026-11-01', prices: {} })
})

describe('cash book', () => {
  it('slip 0486 scenario: slip on the left, two payments on the right, balance 0', () => {
    recordPayment(db, { date: '2026-11-02', slipId, method: 'cash', amount: 2_000_000 })
    let book = getCashBook(db, merchantId)
    expect(book.slips[0]).toMatchObject({ net: 4_365_000, paid: 2_000_000, remaining: 2_365_000, status: 'partly_paid', vehicleNo: '1A/2345' })
    expect(book.balance).toBe(2_365_000)
    expect(getPayableSlips(db, merchantId)).toHaveLength(1)

    recordPayment(db, { date: '2026-11-03', slipId, method: 'MAB', amount: 2_365_000 })
    book = getCashBook(db, merchantId)
    expect(book.slips[0]?.status).toBe('paid')
    expect(book.payments.map((p) => p.amount)).toEqual([2_000_000, 2_365_000])
    expect(book.slipsTotal).toBe(4_365_000)
    expect(book.paymentsTotal).toBe(4_365_000)
    expect(book.balance).toBe(0)
    expect(getPayableSlips(db, merchantId)).toHaveLength(0)
  })

  it('date range filters rows but the balance stays overall', () => {
    recordPayment(db, { date: '2026-11-02', slipId, method: 'cash', amount: 1_000_000 })
    const book = getCashBook(db, merchantId, { from: '2026-11-02', to: '2026-11-30' })
    expect(book.slips).toHaveLength(0)
    expect(book.payments).toHaveLength(1)
    expect(book.balance).toBe(3_365_000)
  })

  it('voided slips and payments stay visible but do not count', () => {
    const { id } = recordPayment(db, { date: '2026-11-02', slipId, method: 'cash', amount: 1_000_000 })
    voidPayment(db, id)
    expect(getCashBook(db, merchantId).balance).toBe(4_365_000)
    expect(getCashBook(db, merchantId).payments).toHaveLength(1)
    voidSlip(db, slipId, 'wrong')
    const book = getCashBook(db, merchantId)
    expect(book.slips[0]?.voided).toBe(true)
    expect(book.slipsTotal).toBe(0)
    expect(book.balance).toBe(0)
  })

  it('lists balances largest first and stores business settings', () => {
    createMerchant(db, { name: 'ဒေါ်မြ' })
    expect(listBalances(db).map((b) => b.balance)).toEqual([4_365_000, 0])
    saveBusinessSettings(db, { businessName: 'ပွဲရုံ', businessAddress: 'မန္တလေး', businessPhone: '09' })
    expect(getBusinessSettings(db).businessName).toBe('ပွဲရုံ')
    expect(getCashBook(db, merchantId).header.businessAddress).toBe('မန္တလေး')
  })
})
