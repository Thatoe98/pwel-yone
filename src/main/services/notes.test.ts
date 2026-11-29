import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '../db/connection'
import { getCashBook, getPayableSlips } from './cashbook'
import { createDropoff } from './dropoffs'
import { createMerchant, createProduct } from './masterdata'
import { recordPayment, voidPayment } from './payments'
import { getRangeReport } from './reports'
import { getSlipView, issueSlip, listSlips } from './slips'

const migrations = path.resolve(__dirname, '../db/migrations')
const DAY = '2026-11-02'
const NOTE = 'ဦးလှ မှ ဒေါ်မြ သို့'
let db: Db
let merchantId: number
let slipId: number

beforeEach(() => {
  db = openDb(':memory:', migrations).db
  merchantId = createMerchant(db, { name: 'ဦးမောင်', commissionBp: 500 })
  const rice = createProduct(db, { name: 'ဆန်' })
  const dropoffId = createDropoff(db, {
    date: DAY,
    merchantId,
    lines: [{ productId: rice, count: 150, weightTicals: 75000, merchantPrice: 6400 }]
  })
  slipId = issueSlip(db, { dropoffId, date: DAY, prices: {} })
  recordPayment(db, { date: DAY, slipId, method: 'KBZ', amount: 2_000_000, note: `  ${NOTE} ` })
  recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 1000 })
  voidPayment(db, recordPayment(db, { date: DAY, slipId, method: 'cash', amount: 5, note: 'မှားယွင်း' }).id)
})

const expected = [{ date: DAY, amount: 2_000_000, method: 'KBZ', note: NOTE }]

describe('payment note appears wherever the slip is seen', () => {
  it('on the slip itself', () => {
    expect(getSlipView(db, slipId).paymentNotes).toEqual(expected)
  })
  it('in the issued slips list', () => {
    expect(listSlips(db)[0]!.paymentNotes).toEqual(expected)
  })
  it('in the cash book and the payment screen', () => {
    expect(getCashBook(db, merchantId).payments.map((p) => p.note)).toEqual([NOTE, '', 'မှားယွင်း'])
    expect(getPayableSlips(db, merchantId)[0]!.paymentNotes).toEqual(expected)
  })
  it('in the summary and profit reports', () => {
    const report = getRangeReport(db, DAY, DAY)
    expect(report.payments.map((p) => p.note).sort()).toEqual(['', NOTE])
    expect(report.slips[0]!.paymentNotes).toEqual(expected)
    expect(report.profits[0]!.paymentNotes).toEqual(expected)
  })
})
